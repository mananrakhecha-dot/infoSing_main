import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT token from memory
let accessToken: string | null = null;
let tokenChangeCallback: ((token: string | null) => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  tokenChangeCallback?.(token);
}

export function getAccessToken(): string | null {
  return accessToken;
}

// Register a single listener that fires whenever the access token changes.
// Used by useSocket to reconnect with a fresh token after a silent refresh.
// Only one listener is supported — calling this again replaces the previous one.
export function onAccessTokenChange(cb: (token: string | null) => void): void {
  tokenChangeCallback = cb;
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let isRefreshing = false;
let refreshQueue: Array<(token: string) => void> = [];

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Skip auto-refresh for endpoints where a 401 means the wrong
    // credentials/token were provided, not an expired access token:
    //  - /auth/refresh  — prevents infinite retry loop
    //  - /auth/login    — wrong password: show the error toast, don't silently reload
    //  - /auth/register — wrong body: propagate error directly
    //  - /sign/*        — signing ceremony uses a different JWT; signer may not be logged in
    const url = original.url ?? '';
    const skipRefresh =
      url.includes('/auth/refresh') ||
      url === '/auth/login' ||
      url === '/auth/register' ||
      url.startsWith('/sign/');

    if (error.response?.status === 401 && !original._retry && !skipRefresh) {
      if (isRefreshing) {
        return new Promise((resolve) => {
          refreshQueue.push((token) => {
            original.headers.Authorization = `Bearer ${token}`;
            resolve(api(original));
          });
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const res = await api.post('/auth/refresh');
        const newToken = res.data.accessToken;
        setAccessToken(newToken);
        refreshQueue.forEach((cb) => cb(newToken));
        refreshQueue = [];
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch {
        setAccessToken(null);
        window.location.href = '/login';
        return Promise.reject(error);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;

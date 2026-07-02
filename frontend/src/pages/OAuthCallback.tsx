import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { setAccessToken } from '../api/client';
import { authApi } from '../api/auth';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import { Spinner } from '../components/ui/Spinner';

export default function OAuthCallback() {
  const navigate  = useNavigate();
  const { refreshUser } = useAuth();
  const handled   = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const params = new URLSearchParams(window.location.search);
    const token  = params.get('token');
    const error  = params.get('error');

    // Clear sensitive data from URL without triggering a navigation
    window.history.replaceState({}, '', '/oauth/callback');

    if (error || !token) {
      const msg =
        error === 'google_cancelled'       ? 'Google sign-in was cancelled.' :
        error === 'google_email_unverified' ? 'Your Google email is not verified.' :
        'Google sign-in failed. Please try again.';
      toast.error(msg);
      navigate('/login', { replace: true });
      return;
    }

    setAccessToken(token);
    refreshUser().then(() => {
      navigate('/home', { replace: true });
    }).catch(() => {
      setAccessToken(null);
      toast.error('Session could not be established. Please log in.');
      navigate('/login', { replace: true });
    });
  }, [navigate, refreshUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-3">
        <Spinner size={8} />
        <p className="text-sm text-gray-500">Signing you in with Google…</p>
      </div>
    </div>
  );
}

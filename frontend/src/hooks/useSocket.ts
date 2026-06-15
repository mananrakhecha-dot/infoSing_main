import { useEffect, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import { getAccessToken } from "../api/client";

let globalSocket: Socket | null = null;

function getSocket(): Socket {
  // Get the current JWT access token
  const token = getAccessToken();

  if (!globalSocket || !globalSocket.connected) {
    globalSocket = io("/", {
      withCredentials: true,
      transports: ["websocket", "polling"],
      // ← Send JWT token with every connection
      auth: {
        token: token,
      },
    });
  }

  return globalSocket;
}

// Call this after login to create a fresh authenticated socket
export function resetSocket(): void {
  if (globalSocket) {
    globalSocket.disconnect();
    globalSocket = null;
  }
}

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    socketRef.current = getSocket();

    // Handle auth errors from server
    socketRef.current.on("connect_error", (err) => {
      console.error("[Socket] Connection error:", err.message);
    });

    return () => {
      // Don't disconnect global socket on unmount
    };
  }, []);

  const joinEnvelope = useCallback((envelopeId: string) => {
    socketRef.current?.emit("join:envelope", envelopeId);
  }, []);

  const joinDashboard = useCallback((userId: string) => {
    socketRef.current?.emit("join:dashboard", userId);
  }, []);

  const on = useCallback((event: string, handler: (...args: any[]) => void) => {
    socketRef.current?.on(event, handler);
    return () => {
      socketRef.current?.off(event, handler);
    };
  }, []);

  return { joinEnvelope, joinDashboard, on, socket: socketRef };
}

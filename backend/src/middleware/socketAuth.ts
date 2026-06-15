import jwt from "jsonwebtoken";
import { Socket } from "socket.io";
import { query } from "../db/pool";

interface SocketUser {
  userId: string;
  email: string;
  role: string;
}

declare module "socket.io" {
  interface Socket {
    user?: SocketUser;
  }
}

export function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void,
): void {
  try {
    const token = socket.handshake.auth?.token as string;

    if (!token) {
      return next(new Error("Authentication required — no token provided"));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(new Error("Server configuration error"));
    }

    const decoded = jwt.verify(token, secret) as SocketUser;

    socket.user = {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (err) {
    next(new Error("Authentication failed — invalid or expired token"));
  }
}

export async function canJoinEnvelopeRoom(
  socket: Socket,
  envelopeId: string,
): Promise<boolean> {
  if (!socket.user) return false;

  const { userId } = socket.user;

  const { rows } = await query(
    `SELECT 1 FROM envelopes e
     WHERE e.id = $1
     AND (
       e.sender_id = $2
       OR EXISTS (
         SELECT 1 FROM envelope_recipients r
         WHERE r.envelope_id = e.id
         AND r.user_email = (
           SELECT email FROM users WHERE id = $2
         )
       )
     )`,
    [envelopeId, userId],
  );

  return rows.length > 0;
}

export function canJoinDashboardRoom(socket: Socket, userId: string): boolean {
  if (!socket.user) return false;
  return socket.user.userId === userId;
}

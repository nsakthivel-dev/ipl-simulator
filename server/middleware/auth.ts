import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { eq, and, gt } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { sessions, users } from '../db/schema.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-ipl-strategy-secret-key-2026';
export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME || 'ipl_session';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  preferences: {
    soundEnabled: boolean;
    sfxVolume: number;
    ambienceVolume: number;
    autoSave: boolean;
    fastSimSpeed: 'normal' | 'fast';
  };
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signSessionToken(userId: string, sessionId: string): string {
  return jwt.sign({ userId, sessionId }, JWT_SECRET, { expiresIn: '14d' });
}

export async function verifyRequestUser(token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; sessionId: string };
    const db = await getDb();
    const tokenHash = hashToken(token);
    const sessionRows = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, decoded.sessionId), eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())));
    if (sessionRows.length === 0) return null;

    const userRows = await db.select().from(users).where(eq(users.id, decoded.userId));
    const u = userRows[0];
    if (!u) return null;

    return {
      id: u.id,
      email: u.email,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      preferences: u.preferences,
    };
  } catch {
    return null;
  }
}

export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
  const token = req.cookies?.[SESSION_COOKIE] || bearer;
  req.user = (await verifyRequestUser(token)) || undefined;
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

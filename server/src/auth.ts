import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config';

const COOKIE = 'consoul_admin';
const TTL_MS = 12 * 60 * 60 * 1000;

interface Session {
  token: string;
  expiresAt: number;
}

const sessions = new Map<string, Session>();

function sign(payload: string) {
  return crypto.createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
}

export function createAdminSession() {
  const token = crypto.randomBytes(32).toString('base64url');
  const sig = sign(token);
  const value = `${token}.${sig}`;
  sessions.set(token, { token, expiresAt: Date.now() + TTL_MS });
  return { value, maxAge: TTL_MS };
}

export function verifyAdminSession(cookieValue: string | undefined): boolean {
  if (!cookieValue) return false;
  const [token, sig] = cookieValue.split('.');
  if (!token || !sig) return false;
  const expected = sign(token);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

export function clearAdminSession(cookieValue: string | undefined) {
  if (!cookieValue) return;
  const [token] = cookieValue.split('.');
  if (token) sessions.delete(token);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const value = req.cookies?.[COOKIE];
  if (!verifyAdminSession(value)) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin login required.' });
  }
  return next();
}

export function adminCookieName() {
  return COOKIE;
}

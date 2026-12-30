import crypto from 'crypto';
import { db, type User } from './db';

export const SESSION_COOKIE_NAME = 'session_token';
export const PROD_SESSION_COOKIE_NAME = '__Host-session_token';
export const LEGACY_USER_ID_COOKIE = 'userId';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function getSessionCookieName(nodeEnv = process.env.NODE_ENV): string {
  return nodeEnv === 'production' ? PROD_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getSessionCookieOptions(
  maxAge = SESSION_TTL_SECONDS,
  nodeEnv = process.env.NODE_ENV
) {
  return {
    httpOnly: true,
    secure: nodeEnv === 'production',
    sameSite: 'strict' as const,
    maxAge,
    path: '/',
  };
}

export async function createSessionForUser(
  userId: string,
  ttlSeconds = SESSION_TTL_SECONDS,
  now = Date.now()
): Promise<{ token: string; expiresAt: number }> {
  await db.deleteExpiredSessions(now);
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = now + ttlSeconds * 1000;
  await db.createSession(tokenHash, userId, expiresAt);
  return { token, expiresAt };
}

export async function resolveSessionUser(
  token: string | undefined,
  now = Date.now()
): Promise<User | null> {
  if (!token || token.length < 32) {
    return null;
  }
  const tokenHash = hashSessionToken(token);
  return db.findUserBySessionTokenHash(tokenHash, now);
}

export async function revokeSessionToken(token: string | undefined): Promise<void> {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  await db.deleteSession(tokenHash);
}

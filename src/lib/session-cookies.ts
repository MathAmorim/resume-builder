import { cookies } from 'next/headers';
import { type User } from './db';
import {
  SESSION_COOKIE_NAME,
  LEGACY_USER_ID_COOKIE,
  SESSION_TTL_SECONDS,
  getSessionCookieOptions,
  createSessionForUser,
  resolveSessionUser,
  revokeSessionToken,
} from './session';

export async function createSessionCookie(userId: string): Promise<void> {
  const { token } = await createSessionForUser(userId, SESSION_TTL_SECONDS);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  cookieStore.delete(LEGACY_USER_ID_COOKIE);
}

export async function getAuthenticatedUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
  return resolveSessionUser(sessionCookie?.value);
}

export async function destroySessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
  await revokeSessionToken(sessionCookie?.value);
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(LEGACY_USER_ID_COOKIE);
}

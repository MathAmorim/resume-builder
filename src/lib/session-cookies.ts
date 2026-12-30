import { cookies } from 'next/headers';
import { type User } from './db';
import {
  LEGACY_USER_ID_COOKIE,
  SESSION_TTL_SECONDS,
  getSessionCookieName,
  getSessionCookieOptions,
  createSessionForUser,
  resolveSessionUser,
  revokeSessionToken,
} from './session';

export async function createSessionCookie(userId: string): Promise<void> {
  const cookieStore = await cookies();
  const cookieName = getSessionCookieName();
  const existingToken = cookieStore.get(cookieName)?.value;
  if (existingToken) {
    await revokeSessionToken(existingToken);
  }

  const { token } = await createSessionForUser(userId, SESSION_TTL_SECONDS);
  cookieStore.set(cookieName, token, getSessionCookieOptions());
  cookieStore.set(LEGACY_USER_ID_COOKIE, '', getSessionCookieOptions(0));
}

export async function getAuthenticatedUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(getSessionCookieName());
  return resolveSessionUser(sessionCookie?.value);
}

export async function destroySessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const cookieName = getSessionCookieName();
  const sessionCookie = cookieStore.get(cookieName);
  await revokeSessionToken(sessionCookie?.value);
  cookieStore.set(cookieName, '', getSessionCookieOptions(0));
  cookieStore.set(LEGACY_USER_ID_COOKIE, '', getSessionCookieOptions(0));
}

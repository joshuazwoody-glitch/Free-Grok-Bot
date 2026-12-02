import type { Context, MiddlewareHandler } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import { db, now } from '../db.js';
import { env } from '../env.js';
import { sha256, token } from './ids.js';
import type { User } from '../types.js';
import { readCookieValue, readSessionCookie } from './session-cookie.js';

const COOKIE = 'teammates_session';
/** Session cookie name before the rename; still accepted so existing sign-ins survive the upgrade. */
const LEGACY_COOKIE = 'grokbot_session';
const TTL_MS = 30 * 24 * 3600 * 1000;

export type AuthVars = { Variables: { user: User } };

export function createSession(c: Context, userId: string) {
  const t = token();
  db.prepare('INSERT INTO auth_sessions(token,user_id,created_at,expires_at) VALUES (?,?,?,?)').run(sha256(t), userId, now(), now() + TTL_MS);
  setCookie(c, COOKIE, t, { httpOnly: true, secure: env.secureCookies, sameSite: 'Lax', path: '/', maxAge: TTL_MS / 1000 });
}

export function destroySession(c: Context) {
  for (const name of [COOKIE, LEGACY_COOKIE]) {
    const t = readCookieValue(c.req.header('cookie'), name);
    if (t) db.prepare('DELETE FROM auth_sessions WHERE token IN (?,?)').run(sha256(t), t);
    deleteCookie(c, name, { path: '/' });
  }
}

export function userFromToken(t: string | undefined): User | null {
  if (!t) return null;
  const hashed = sha256(t);
  const r = db
    .prepare('SELECT s.token AS session_token, u.* FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token IN (?,?) AND s.expires_at>?')
    .get(hashed, t, now()) as any;
  if (!r) return null;
  // Upgrade pre-hash sessions on first successful use; the raw token is never retained afterwards.
  if (r.session_token === t) {
    db.prepare('UPDATE auth_sessions SET token=? WHERE token=?').run(hashed, t);
  }
  return { id: r.id, email: r.email, name: r.name, avatarUrl: r.avatar_url };
}

export function userFromCookieHeader(cookieHeader: string | undefined): User | null {
  return userFromToken(readSessionCookie(cookieHeader, COOKIE, LEGACY_COOKIE));
}

export const requireUser: MiddlewareHandler<AuthVars> = async (c, next) => {
  const u = userFromCookieHeader(c.req.header('cookie'));
  if (!u) return c.json({ error: 'unauthenticated' }, 401);
  c.set('user', u);
  await next();
};

import test from 'node:test';
import assert from 'node:assert/strict';

process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { Hono } = await import('hono');
const { db } = await import('../db.js');
const { createSession, destroySession, userFromCookieHeader, userFromToken } = await import('./auth.js');
const { readCookieValue } = await import('./session-cookie.js');
const { sha256, token } = await import('./ids.js');

function seedUser() {
  const now = Date.now();
  db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('auth-session-user', 'auth-session@example.test', 'Auth Session', now);
}

test('new session tokens are hashed at rest but raw cookies authenticate', async () => {
  seedUser();
  const app = new Hono();
  app.get('/login', (c) => { createSession(c, 'auth-session-user'); return c.text('ok'); });
  const response = await app.request('/login');
  const cookie = response.headers.get('set-cookie') ?? '';
  const raw = readCookieValue(cookie, 'teammates_session');
  assert.ok(raw);
  const stored = db.prepare('SELECT token FROM auth_sessions WHERE user_id=?').get('auth-session-user').token;
  assert.equal(stored, sha256(raw));
  assert.notEqual(stored, raw);
  assert.equal(userFromCookieHeader(`teammates_session=${raw}`)?.id, 'auth-session-user');
});

test('legacy plaintext session tokens are upgraded after successful authentication', () => {
  const raw = token();
  const now = Date.now();
  db.prepare('INSERT INTO auth_sessions(token,user_id,created_at,expires_at) VALUES (?,?,?,?)')
    .run(raw, 'auth-session-user', now, now + 60_000);
  assert.equal(userFromToken(raw)?.id, 'auth-session-user');
  assert.equal(db.prepare('SELECT token FROM auth_sessions WHERE user_id=?').get('auth-session-user').token, sha256(raw));
});

test('logout deletes the hashed session record using the raw browser cookie', async () => {
  const app = new Hono();
  app.get('/logout', (c) => { destroySession(c); return c.text('ok'); });
  const login = new Hono();
  login.get('/login', (c) => { createSession(c, 'auth-session-user'); return c.text('ok'); });
  const response = await login.request('/login');
  const cookie = response.headers.get('set-cookie') ?? '';
  const raw = readCookieValue(cookie, 'teammates_session');
  assert.ok(raw);
  const before = db.prepare('SELECT 1 FROM auth_sessions WHERE token=?').get(sha256(raw));
  assert.ok(before);
  await app.request('/logout', { headers: { cookie: `teammates_session=${raw}` } });
  assert.equal(db.prepare('SELECT 1 FROM auth_sessions WHERE token=?').get(sha256(raw)), undefined);
});

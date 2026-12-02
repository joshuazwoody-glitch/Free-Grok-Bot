import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';

process.env.XAI_API_KEY ??= 'test-xai-key';
process.env.COMPOSIO_API_KEY ??= 'test-composio-key';
process.env.ORGO_API_KEY ??= 'test-orgo-key';
process.env.SESSION_SECRET ??= 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { requireUser, userFromCookieHeader } = await import('./auth.js');

test('authentication middleware rejects missing session cookies', async () => {
  const app = new Hono();
  app.use('*', requireUser);
  app.get('/private', (c) => c.json({ secret: true }));
  const response = await app.request('/private');
  assert.equal(response.status, 401);
});

test('authentication middleware rejects malformed session cookies without throwing', async () => {
  const app = new Hono();
  app.use('*', requireUser);
  app.get('/private', (c) => c.json({ secret: true }));
  const response = await app.request('/private', { headers: { cookie: 'teammates_session=%E0%A4%A' } });
  assert.equal(response.status, 401);
});

test('raw cookie authentication rejects malformed input without throwing in upgrade handlers', () => {
  assert.equal(userFromCookieHeader('teammates_session=%ZZ'), null);
});

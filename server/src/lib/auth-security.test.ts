import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { requireUser, userFromCookieHeader } from './auth.js';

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

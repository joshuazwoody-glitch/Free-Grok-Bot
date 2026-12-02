import test from 'node:test';
import assert from 'node:assert/strict';

process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { db } = await import('../db.js');
const { findOwnedBot } = await import('./ownership.js');

function seed(suffix) {
  const now = Date.now();
  for (const id of ['tenant-a', 'tenant-b'].map((id) => id + '-' + suffix)) {
    db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run(id, id + '@example.test', id, now);
    db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('bot-' + id, id, id, now, now);
  }
}

test('a user can resolve only a Bot in their own tenant', () => {
  seed('ownership');
  assert.equal(findOwnedBot('tenant-a-ownership', 'bot-tenant-a-ownership').user_id, 'tenant-a-ownership');
  assert.equal(findOwnedBot('tenant-a-ownership', 'bot-tenant-b-ownership'), null);
  assert.equal(findOwnedBot('tenant-b-ownership', 'bot-tenant-a-ownership'), null);
});

test('missing user or Bot identifiers fail closed', () => {
  seed('missing');
  assert.equal(findOwnedBot(undefined, 'bot-tenant-a-missing'), null);
  assert.equal(findOwnedBot('tenant-a-missing', undefined), null);
  assert.equal(findOwnedBot('tenant-a-missing', 'does-not-exist'), null);
});

test('authenticated Bot API lookup rejects missing sessions and cross-tenant Bot IDs', async () => {
  const { Hono } = await import('hono');
  const { requireUser } = await import('./auth.js');
  const now = Date.now();
  const userA = 'tenant-a-http';
  const userB = 'tenant-b-http';
  for (const id of [userA, userB]) {
    db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run(id, id + '@example.test', id, now);
    db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('bot-' + id, id, id, now, now);
  }
  db.prepare('INSERT INTO auth_sessions(token,user_id,created_at,expires_at) VALUES (?,?,?,?)').run('session-a', userA, now, now + 60_000);

  const app = new Hono();
  app.use('/private/*', requireUser);
  app.get('/private/bots/:id', (c) => {
    const bot = findOwnedBot(c.get('user').id, c.req.param('id'));
    return bot ? c.json({ id: bot.id }) : c.json({ error: 'not found' }, 404);
  });

  const noSession = await app.request('/private/bots/bot-' + userA);
  assert.equal(noSession.status, 401);
  const malformed = await app.request('/private/bots/bot-' + userA, { headers: { cookie: 'teammates_session=%E0%A4%A' } });
  assert.equal(malformed.status, 401);
  const own = await app.request('/private/bots/bot-' + userA, { headers: { cookie: 'teammates_session=session-a' } });
  assert.equal(own.status, 200);
  const foreign = await app.request('/private/bots/bot-' + userB, { headers: { cookie: 'teammates_session=session-a' } });
  assert.equal(foreign.status, 404);
});

test('config router authenticates every route and hides another tenant Bot', async () => {
  const { configApi } = await import('../routes-config.js');
  const now = Date.now();
  const userA = 'tenant-a-config';
  const userB = 'tenant-b-config';
  for (const id of [userA, userB]) {
    db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run(id, id + '@example.test', id, now);
    db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('bot-' + id, id, id, now, now);
  }
  db.prepare('INSERT INTO auth_sessions(token,user_id,created_at,expires_at) VALUES (?,?,?,?)').run('config-session-a', userA, now, now + 60_000);

  const unregistered = await configApi.request('/future-admin-route');
  assert.equal(unregistered.status, 401);

  const unauthenticated = await configApi.request('/bots/bot-' + userA + '/settings');
  assert.equal(unauthenticated.status, 401);

  const own = await configApi.request('/bots/' + 'bot-' + userA + '/settings', {
    headers: { cookie: 'teammates_session=config-session-a' },
  });
  assert.equal(own.status, 200);

  const foreign = await configApi.request('/bots/' + 'bot-' + userB + '/settings', {
    headers: { cookie: 'teammates_session=config-session-a' },
  });
  assert.equal(foreign.status, 404);
});

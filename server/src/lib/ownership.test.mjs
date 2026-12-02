import test from 'node:test';
import assert from 'node:assert/strict';

process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { db } = await import('../db.js');
const { findOwnedBot } = await import('./ownership.js');

function seed() {
  const now = Date.now();
  for (const id of ['tenant-a', 'tenant-b']) {
    db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run(id, id + '@example.test', id, now);
    db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('bot-' + id, id, id, now, now);
  }
}

test('a user can resolve only a Bot in their own tenant', () => {
  seed();
  assert.equal(findOwnedBot('tenant-a', 'bot-tenant-a').user_id, 'tenant-a');
  assert.equal(findOwnedBot('tenant-a', 'bot-tenant-b'), null);
  assert.equal(findOwnedBot('tenant-b', 'bot-tenant-a'), null);
});

test('missing user or Bot identifiers fail closed', () => {
  seed();
  assert.equal(findOwnedBot(undefined, 'bot-tenant-a'), null);
  assert.equal(findOwnedBot('tenant-a', undefined), null);
  assert.equal(findOwnedBot('tenant-a', 'does-not-exist'), null);
});

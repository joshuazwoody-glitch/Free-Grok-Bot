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

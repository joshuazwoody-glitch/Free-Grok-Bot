import test from 'node:test';
import assert from 'node:assert/strict';

// This suite uses an isolated in-memory database and mocked Orgo methods.
// It never provisions, wakes, or deletes a real cloud computer.
process.env.BOT_SHELL_RUNTIME = 'orgo';
process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.ORGO_MAX_BOT_COMPUTERS = '2';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { db } = await import('./db.js');
const { orgo } = await import('./orgo.js');
const { ensureBotComputer, screenFor, botComputerState, deleteBotComputer, botBrowserCleanupCommand } = await import('./computer.js');

function seed(userId, botIds) {
  db.prepare('DELETE FROM users').run();
  db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)')
    .run(userId, userId + '@example.test', 'Test User', Date.now());
  const insert = db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)');
  for (const botId of botIds) insert.run(botId, userId, botId, Date.now(), Date.now());
}

function mockProvider(t, { createComputer, deleteComputer } = {}) {
  const create = t.mock.method(orgo, 'createComputer', createComputer ?? (async (name, key) => ({
    id: 'pc-' + key,
    name,
    status: 'running',
  })));
  t.mock.method(orgo, 'getComputer', async (id) => ({ id, name: id, status: 'running' }));
  t.mock.method(orgo, 'bash', async () => ({ success: true, output: 'ok', exit_code: 0 }));
  t.mock.method(orgo, 'getComputer', async (id) => ({ id, name: 'test-computer', status: 'running' }));
  if (deleteComputer) t.mock.method(orgo, 'deleteComputer', deleteComputer);
  return create;
}

test('each Bot receives its own computer and viewer target; legacy shared VM is untouched', async (t) => {
  seed('user-isolation', ['bot-alpha', 'bot-beta']);
  const create = mockProvider(t);

  // A pre-existing shared computer is retained for an explicit future migration.
  db.prepare("INSERT INTO computers(user_id,orgo_id,status,updated_at) VALUES (?,?,?,?)")
    .run('user-isolation', 'legacy-shared-pc', 'running', Date.now());

  const [alpha, beta] = await Promise.all([
    ensureBotComputer('user-isolation', 'bot-alpha'),
    ensureBotComputer('user-isolation', 'bot-beta'),
  ]);

  assert.notEqual(alpha, beta);
  assert.equal(create.mock.callCount(), 2);
  assert.equal(botComputerState('user-isolation', 'bot-alpha').orgoId, alpha);
  assert.equal(botComputerState('user-isolation', 'bot-beta').orgoId, beta);
  assert.deepEqual(await screenFor('user-isolation', 'bot-alpha'), { computerId: alpha, screenId: 'default', runtime: 'orgo' });
  assert.deepEqual(await screenFor('user-isolation', 'bot-beta'), { computerId: beta, screenId: 'default', runtime: 'orgo' });
  assert.equal(db.prepare('SELECT orgo_id FROM computers WHERE user_id=?').get('user-isolation').orgo_id, 'legacy-shared-pc');
});

test('concurrent provisioning enforces the per-user cap without creating an extra VM', async (t) => {
  seed('user-cap', ['bot-one', 'bot-two', 'bot-three']);
  const create = mockProvider(t);

  const results = await Promise.allSettled([
    ensureBotComputer('user-cap', 'bot-one'),
    ensureBotComputer('user-cap', 'bot-two'),
    ensureBotComputer('user-cap', 'bot-three'),
  ]);

  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
  assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
  assert.equal(create.mock.callCount(), 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bot_computers WHERE user_id=? AND orgo_id IS NOT NULL").get('user-cap').n, 2);
});

test('failed provider deletion preserves the Bot computer record for safe retry', async (t) => {
  seed('user-delete-fail', ['bot-delete-fail']);
  mockProvider(t, {
    deleteComputer: async () => { throw new Error('provider unavailable'); },
  });
  const id = await ensureBotComputer('user-delete-fail', 'bot-delete-fail');

  await assert.rejects(deleteBotComputer('user-delete-fail', 'bot-delete-fail'), /provider unavailable/);
  assert.equal(botComputerState('user-delete-fail', 'bot-delete-fail').orgoId, id);
});

test('successful provider deletion removes only the selected Bot computer record', async (t) => {
  seed('user-delete-ok', ['bot-delete-a', 'bot-delete-b']);
  const deleted = [];
  mockProvider(t, {
    deleteComputer: async (id) => { deleted.push(id); },
  });
  const [a, b] = await Promise.all([
    ensureBotComputer('user-delete-ok', 'bot-delete-a'),
    ensureBotComputer('user-delete-ok', 'bot-delete-b'),
  ]);

  await deleteBotComputer('user-delete-ok', 'bot-delete-a');
  assert.deepEqual(deleted, [a]);
  assert.equal(botComputerState('user-delete-ok', 'bot-delete-a'), null);
  assert.equal(botComputerState('user-delete-ok', 'bot-delete-b').orgoId, b);
});

test('browser cleanup is scoped to one validated Bot profile and safely quoted', () => {
  const command = botBrowserCleanupCommand('bot-alpha', true);
  assert.ok(command.includes('user-data-dir=/root/teammates/profile[s]/bot-alpha'));
  assert.ok(command.includes("'/root/teammates/profiles/bot-alpha'/Singleton*"));
  assert.equal(command.includes('bot-beta'), false);
  assert.throws(() => botBrowserCleanupCommand("bot-alpha'; touch /tmp/owned; echo '", true), /Invalid Bot ID/);
});

test('coalesces concurrent provisioning requests for the same Bot into one computer', async (t) => {
  seed('user-same-bot', ['bot-same']);
  const create = mockProvider(t, {
    createComputer: async (name, key) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { id: 'pc-' + key, name, status: 'running' };
    },
  });
  const ids = await Promise.all(Array.from({ length: 8 }, () => ensureBotComputer('user-same-bot', 'bot-same')));
  assert.equal(new Set(ids).size, 1);
  assert.equal(create.mock.callCount(), 1);
});

test('a failed provider create releases its capacity reservation for a later Bot', async (t) => {
  seed('user-create-fail', ['bot-fails', 'bot-recovers']);
  mockProvider(t, {
    createComputer: async (name, key) => {
      if (key.includes('bot-fails')) throw new Error('provider unavailable');
      return { id: 'pc-' + key, name, status: 'running' };
    },
  });
  await assert.rejects(ensureBotComputer('user-create-fail', 'bot-fails'), /provider unavailable/);
  const recovered = await ensureBotComputer('user-create-fail', 'bot-recovers');
  assert.ok(recovered);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bot_computers WHERE user_id=? AND orgo_id IS NOT NULL').get('user-create-fail').n, 1);
});

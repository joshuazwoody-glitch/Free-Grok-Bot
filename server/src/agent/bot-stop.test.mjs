import test from 'node:test';
import assert from 'node:assert/strict';

process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { db } = await import('./db.js');
const { appendRow, getRow } = await import('./store.js');
const { isBotStopping, resumeBot, stopBotAndWait } = await import('./agent/loop.js');

test('stop drains the Bot and expires its pending approval before resuming', async () => {
  const now = Date.now();
  db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('stop-user', 'stop@example.test', 'Stop Test', now);
  db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('stop-bot', 'stop-user', 'Stop Bot', now, now);

  const call = appendRow('stop-bot', 'tool-call', {
    type: 'tool-call', callId: 'call-stop', name: 'shell', label: 'Run command', status: 'awaiting-approval', args: { command: 'echo test' },
  });
  const card = appendRow('stop-bot', 'card', {
    type: 'card', card: 'approval', approvalId: 'approval-stop', title: 'Allow shell?', detail: 'command: echo test',
    tool: 'shell', status: 'pending',
  });
  db.prepare('INSERT INTO approvals(id,bot_id,row_seq,call_id,tool,status,created_at) VALUES (?,?,?,?,?,?,?)')
    .run('approval-stop', 'stop-bot', card.seq, 'call-stop', 'shell', 'pending', now);
  db.prepare('INSERT INTO pending_turns(bot_id,state) VALUES (?,?)').run('stop-bot', JSON.stringify({
    calls: [{ call_id: 'call-stop', name: 'shell', arguments: '{"command":"echo test"}', rowSeq: call.seq }],
    outputs: [], approvalId: 'approval-stop', depth: 0,
  }));

  await stopBotAndWait('stop-bot');

  assert.equal(isBotStopping('stop-bot'), true);
  assert.equal(db.prepare('SELECT status FROM approvals WHERE id=?').get('approval-stop').status, 'expired');
  assert.equal(getRow('stop-bot', card.seq).body.status, 'expired');
  assert.equal(getRow('stop-bot', call.seq).body.status, 'denied');
  assert.equal(db.prepare('SELECT 1 FROM pending_turns WHERE bot_id=?').get('stop-bot'), undefined);
  resumeBot('stop-bot');
  assert.equal(isBotStopping('stop-bot'), false);
});

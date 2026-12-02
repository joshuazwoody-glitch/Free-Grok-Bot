import test from 'node:test';
import assert from 'node:assert/strict';

process.env.XAI_API_KEY = 'test-xai-key';
process.env.COMPOSIO_API_KEY = 'test-composio-key';
process.env.ORGO_API_KEY = 'test-orgo-key';
process.env.ORGO_WORKSPACE_ID = 'test-workspace';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = ':memory:';

const { db } = await import('./db.js');
const { appendRow, clearConversation, getRow, updateRow } = await import('./store.js');

function seed(suffix) {
  const userId = 'user-' + suffix;
  const botId = 'bot-' + suffix;
  const now = Date.now();
  db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run(userId, userId + '@example.test', 'Test User', now);
  db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run(botId, userId, 'Test Bot', now, now);
  return botId;
}

test('delayed updates from a previous generation cannot overwrite a reused sequence after Fresh', () => {
  const botId = seed('fresh-generation');
  const old = appendRow(botId, 'message', { type: 'message', role: 'assistant', text: 'old call summary' });
  assert.equal(old.generation, 1);
  clearConversation(botId);
  const current = appendRow(botId, 'message', { type: 'message', role: 'user', text: 'new conversation' });
  assert.equal(current.seq, old.seq);
  assert.equal(current.generation, 2);

  const stale = updateRow(botId, old.seq, { type: 'message', role: 'assistant', text: 'stale result' }, old.generation);
  assert.equal(stale, null);
  assert.equal(getRow(botId, current.seq).body.text, 'new conversation');
});

test('delayed updates after Bot deletion safely do nothing', () => {
  const botId = seed('deleted-bot');
  const old = appendRow(botId, 'message', { type: 'message', role: 'assistant', text: 'old result' });
  db.prepare('DELETE FROM bots WHERE id=?').run(botId);
  assert.equal(updateRow(botId, old.seq, { type: 'message', role: 'assistant', text: 'late result' }, old.generation), null);
});

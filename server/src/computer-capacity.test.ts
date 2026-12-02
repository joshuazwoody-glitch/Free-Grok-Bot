import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBotComputerCapacity } from './computer-capacity.js';

test('allows provisioning below the configured per-user cap', () => {
  assert.doesNotThrow(() => assertBotComputerCapacity(0, 4));
  assert.doesNotThrow(() => assertBotComputerCapacity(3, 4));
});

test('blocks provisioning exactly at the cap and above it', () => {
  assert.throws(() => assertBotComputerCapacity(4, 4), /limit reached \(4\/4\)/);
  assert.throws(() => assertBotComputerCapacity(5, 4), /limit reached \(5\/4\)/);
});

test('rejects invalid capacity counts and limits', () => {
  assert.throws(() => assertBotComputerCapacity(-1, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(1.5, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(0, 0), /Invalid Bot computer limit/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { reserveBotComputerSlot } from './computer-capacity.js';

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE bot_computers (
      bot_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      orgo_id TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'absent',
      error TEXT,
      updated_at INTEGER NOT NULL
    );
    INSERT INTO bot_computers(bot_id,user_id,status,updated_at) VALUES
      ('bot-a','user-a','absent',0),
      ('bot-b','user-a','absent',0),
      ('bot-c','user-b','absent',0);
  `);
  return db;
}

test('only one independent caller can claim a Bot provisioning slot', () => {
  const db = makeDb();
  assert.deepEqual(reserveBotComputerSlot(db, 'user-a', 'bot-a', 2), { kind: 'reserved' });
  // This second call represents a different server process: there is no shared in-memory lock.
  assert.deepEqual(reserveBotComputerSlot(db, 'user-a', 'bot-a', 2), { kind: 'busy' });
  db.close();
});

test('an existing provider computer is returned rather than provisioned again', () => {
  const db = makeDb();
  db.prepare("UPDATE bot_computers SET orgo_id='pc-a', status='running' WHERE bot_id='bot-a'").run();
  assert.deepEqual(reserveBotComputerSlot(db, 'user-a', 'bot-a', 1), { kind: 'existing', orgoId: 'pc-a' });
  db.close();
});

test('IMMEDIATE reservation enforces the per-user cap across independent callers', () => {
  const db = makeDb();
  assert.deepEqual(reserveBotComputerSlot(db, 'user-a', 'bot-a', 1), { kind: 'reserved' });
  assert.throws(() => reserveBotComputerSlot(db, 'user-a', 'bot-b', 1), /limit reached \(1\/1\)/);
  assert.deepEqual(reserveBotComputerSlot(db, 'user-b', 'bot-c', 1), { kind: 'reserved' });
  db.close();
});

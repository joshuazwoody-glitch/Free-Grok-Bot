import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertBotComputerCapacity, reserveBotComputerSlot } from './computer-capacity.js';

test('allows provisioning below the configured per-user cap', () => {
  assert.doesNotThrow(() => assertBotComputerCapacity(0, 4));
  assert.doesNotThrow(() => assertBotComputerCapacity(3, 4));
});

test('blocks provisioning exactly at the cap and above it', () => {
  assert.throws(() => assertBotComputerCapacity(4, 4), (e) => String(e).includes('limit reached'));
  assert.throws(() => assertBotComputerCapacity(5, 4), (e) => String(e).includes('limit reached'));
});

test('rejects invalid capacity counts and limits', () => {
  assert.throws(() => assertBotComputerCapacity(-1, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(1.5, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(0, 0), /Invalid Bot computer limit/);
});

function makeDbs() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-computer-reservation-'));
  const file = path.join(dir, 'state.sqlite');
  const first = new Database(file);
  const second = new Database(file);
  first.pragma('journal_mode = WAL');
  first.exec(`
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
  return { first, second, close: () => { first.close(); second.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('separate SQLite connections cannot claim the same Bot provisioning slot twice', () => {
  const { first, second, close } = makeDbs();
  assert.deepEqual(reserveBotComputerSlot(first as any, 'user-a', 'bot-a', 2), { kind: 'reserved' });
  assert.deepEqual(reserveBotComputerSlot(second as any, 'user-a', 'bot-a', 2), { kind: 'busy' });
  close();
});

test('an existing provider computer is returned rather than provisioned again', () => {
  const { first, second, close } = makeDbs();
  first.prepare("UPDATE bot_computers SET orgo_id='pc-a', status='running' WHERE bot_id='bot-a'").run();
  assert.deepEqual(reserveBotComputerSlot(second as any, 'user-a', 'bot-a', 1), { kind: 'existing', orgoId: 'pc-a' });
  close();
});

test('IMMEDIATE reservations enforce the per-user cap across separate SQLite connections', () => {
  const { first, second, close } = makeDbs();
  assert.deepEqual(reserveBotComputerSlot(first as any, 'user-a', 'bot-a', 1), { kind: 'reserved' });
  assert.throws(() => reserveBotComputerSlot(second as any, 'user-a', 'bot-b', 1), (e) => String(e).includes('limit reached'));
  assert.deepEqual(reserveBotComputerSlot(second as any, 'user-b', 'bot-c', 1), { kind: 'reserved' });
  close();
});

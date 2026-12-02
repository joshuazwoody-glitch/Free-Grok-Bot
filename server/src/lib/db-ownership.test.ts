import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { botOwnershipGuardsSql } from './db-ownership.js';

function database() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE bots (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id));
    CREATE TABLE bot_computers (bot_id TEXT PRIMARY KEY, user_id TEXT NOT NULL);
    CREATE TABLE screens (bot_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, screen_id TEXT NOT NULL, last_used_at INTEGER NOT NULL);
    INSERT INTO users VALUES ('user-a'), ('user-b');
    INSERT INTO bots VALUES ('bot-a', 'user-a'), ('bot-b', 'user-b');
  `);
  db.exec(botOwnershipGuardsSql);
  return db;
}

test('accepts computer and screen records for the actual Bot owner', () => {
  const db = database();
  assert.doesNotThrow(() => db.prepare('INSERT INTO bot_computers(bot_id,user_id) VALUES (?,?)').run('bot-a', 'user-a'));
  assert.doesNotThrow(() => db.prepare('INSERT INTO screens(bot_id,user_id,screen_id,last_used_at) VALUES (?,?,?,?)').run('bot-a', 'user-a', 'default', 1));
  db.close();
});

test('rejects cross-user Bot computer inserts and owner reassignment', () => {
  const db = database();
  assert.throws(() => db.prepare('INSERT INTO bot_computers(bot_id,user_id) VALUES (?,?)').run('bot-a', 'user-b'), /bot computer owner mismatch/);
  db.prepare('INSERT INTO bot_computers(bot_id,user_id) VALUES (?,?)').run('bot-a', 'user-a');
  assert.throws(() => db.prepare('UPDATE bot_computers SET user_id=? WHERE bot_id=?').run('user-b', 'bot-a'), /bot computer owner mismatch/);
  db.close();
});

test('rejects cross-user legacy screen lease inserts and updates', () => {
  const db = database();
  assert.throws(() => db.prepare('INSERT INTO screens(bot_id,user_id,screen_id,last_used_at) VALUES (?,?,?,?)').run('bot-a', 'user-b', 'default', 1), /screen owner mismatch/);
  db.prepare('INSERT INTO screens(bot_id,user_id,screen_id,last_used_at) VALUES (?,?,?,?)').run('bot-a', 'user-a', 'default', 1);
  assert.throws(() => db.prepare('UPDATE screens SET user_id=? WHERE bot_id=?').run('user-b', 'bot-a'), /screen owner mismatch/);
  db.close();
});

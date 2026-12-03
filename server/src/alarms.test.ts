import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'free-grokbot-alarms-test-'));
process.env.DB_PATH = path.join(testDir, 'alarms.sqlite');
process.env.SESSION_SECRET = 'alarm-test-session-secret-long-enough';
const { db } = await import('./db.js');
const alarms = await import('./alarms.js');

db.exec(`
CREATE TABLE alarms (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  bot_id TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('alarm','timer')),
  due_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','fired','cancelled')),
  created_at INTEGER NOT NULL,
  fired_at INTEGER
);
CREATE INDEX alarms_due ON alarms(status, due_at);
`);
db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('alarm-user-a','alarm-a@example.invalid','A',Date.now());
db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('alarm-user-b','alarm-b@example.invalid','B',Date.now());
db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('alarm-bot-a','alarm-user-a','Bot A',Date.now(),Date.now());
db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('alarm-bot-b','alarm-user-a','Bot B',Date.now(),Date.now());
db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('alarm-bot-c','alarm-user-b','Bot C',Date.now(),Date.now());

test('creates bounded timers and rejects invalid durations', () => {
  const timer = alarms.createTimer('alarm-user-a','alarm-bot-a',60,'Tea');
  assert.equal(timer.kind,'timer');
  assert.equal(timer.label,'Tea');
  assert.ok(timer.dueAt >= Date.now() + 59_000 && timer.dueAt <= Date.now() + 61_000);
  assert.throws(() => alarms.createTimer('alarm-user-a','alarm-bot-a',0,'Zero'), /between 1 second and 24 hours/);
  assert.throws(() => alarms.createTimer('alarm-user-a','alarm-bot-a',86401,'Too long'), /between 1 second and 24 hours/);
  assert.throws(() => alarms.createTimer('alarm-user-a','alarm-bot-a',1.5,'Fraction'), /between 1 second and 24 hours/);
});

test('requires explicit timezone and limits alarms to the next 24 hours', () => {
  const due = new Date(Date.now()+60*60*1000).toISOString();
  const alarm = alarms.createAlarm('alarm-user-a','alarm-bot-a',due,'Meeting');
  assert.equal(alarm.kind,'alarm');
  assert.throws(() => alarms.createAlarm('alarm-user-a','alarm-bot-a',due.slice(0,19),'No timezone'), /ISO 8601/);
  assert.throws(() => alarms.createAlarm('alarm-user-a','alarm-bot-a',new Date(Date.now()+25*60*60*1000).toISOString(),'Too late'), /next 24 hours/);
  assert.throws(() => alarms.createAlarm('alarm-user-a','alarm-bot-a','not-a-date','Invalid'), /ISO 8601/);
});

test('alarms are scoped to their owner and Bot and can only cancel pending items', () => {
  const timer = alarms.createTimer('alarm-user-a','alarm-bot-a',300,'Private');
  assert.equal(alarms.listAlarms('alarm-user-a','alarm-bot-a').length,2);
  assert.equal(alarms.listAlarms('alarm-user-a','alarm-bot-b').length,0);
  assert.equal(alarms.listAlarms('alarm-user-b','alarm-bot-c').length,0);
  assert.equal(alarms.cancelAlarm('alarm-user-b','alarm-bot-a',timer.id),false);
  assert.equal(alarms.cancelAlarm('alarm-user-a','alarm-bot-b',timer.id),false);
  assert.equal(alarms.cancelAlarm('alarm-user-a','alarm-bot-a',timer.id),true);
  assert.equal(alarms.cancelAlarm('alarm-user-a','alarm-bot-a',timer.id),false);
  assert.equal(alarms.listAlarms('alarm-user-a','alarm-bot-a').some((item:any)=>item.id===timer.id),false);
});

test('cannot create reminders for a Bot owned by another user', () => {
  assert.throws(() => alarms.createTimer('alarm-user-b','alarm-bot-a',30,'Cross tenant'), /Bot not found/);
});

test.after(() => {
  db.close();
  fs.rmSync(testDir,{recursive:true,force:true});
});

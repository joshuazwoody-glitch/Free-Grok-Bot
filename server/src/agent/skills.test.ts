import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fgb-skill-authoring-'));
process.env.DB_PATH = path.join(dir, 'skills.sqlite');
process.env.SESSION_SECRET = 'skill-authoring-test-secret-long-enough';
const { db } = await import('../db.js');
const { saveBotSkill } = await import('./skills.js');

function seed() {
  db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('skill-user', 'skill@example.invalid', 'Skill User', Date.now());
  const insert = db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)');
  insert.run('bot-one', 'skill-user', 'One', Date.now(), Date.now());
  insert.run('bot-two', 'skill-user', 'Two', Date.now(), Date.now());
}
seed();

test('creates a reusable skill scoped to the requesting Bot', () => {
  const result = saveBotSkill('bot-one', { name: 'Research Brief', description: 'Repeatable source review', body: '1. Gather sources.\n2. Verify claims.' });
  assert.equal(result.created, true);
  assert.ok(result.id.startsWith('skill_'));
  const row = db.prepare('SELECT bot_id, name, body FROM skills WHERE id=?').get(result.id) as any;
  assert.equal(row.bot_id, 'bot-one');
  assert.equal(row.name, 'Research Brief');
  assert.match(row.body, /Verify claims/);
});

test('updates an existing same-name skill instead of creating duplicates', () => {
  const first = saveBotSkill('bot-one', { name: 'Code Review', body: 'Old process' });
  const next = saveBotSkill('bot-one', { name: '  code   review ', description: 'Updated', body: 'New verified process' });
  assert.equal(next.created, false);
  assert.equal(next.id, first.id);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM skills WHERE bot_id=? AND lower(name)=lower(?)').get('bot-one', 'Code Review') as any).n, 1);
  assert.equal((db.prepare('SELECT body FROM skills WHERE id=?').get(first.id) as any).body, 'New verified process');
});

test('same skill name on another Bot creates an independent skill', () => {
  const a = saveBotSkill('bot-one', { name: 'Build App', body: 'Bot one process' });
  const b = saveBotSkill('bot-two', { name: 'Build App', body: 'Bot two process' });
  assert.notEqual(a.id, b.id);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM skills WHERE lower(name)=lower(?)').get('Build App') as any).n, 2);
});

test('rejects empty, oversized, and invalid skill inputs', () => {
  assert.throws(() => saveBotSkill('bot-one', { name: '', body: 'steps' }), /name/);
  assert.throws(() => saveBotSkill('bot-one', { name: 'Empty', body: '  ' }), /reusable steps/);
  assert.throws(() => saveBotSkill('bot-one', { name: 'Large', body: 'x'.repeat(8001) }), /8,000/);\n  assert.throws(() => saveBotSkill('bot-one', { name: 'Long description', description: 'x'.repeat(241), body: 'steps' }), /240 characters/);
  assert.throws(() => saveBotSkill('../other', { name: 'Escape', body: 'steps' }), /Invalid Bot ID/);
});

test.after(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

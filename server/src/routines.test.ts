import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'free-grokbot-routine-runs-'));
process.env.DB_PATH = path.join(testDir, 'routine-runs.sqlite');
process.env.SESSION_SECRET = 'routine-run-test-session-secret-long-enough';
const { db } = await import('./db.js');
const { listRoutineRuns, setRoutineRunStatus } = await import('./routines.js');

const now = Date.now();
db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('routine-user-a','routine-a@example.invalid','A',now);
db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)').run('routine-user-b','routine-b@example.invalid','B',now);
db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('routine-bot-a','routine-user-a','Bot A',now,now);
db.prepare('INSERT INTO bots(id,user_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('routine-bot-b','routine-user-b','Bot B',now,now);
db.prepare('INSERT INTO routines(id,bot_id,name,prompt,schedule,created_at) VALUES (?,?,?,?,?,?)').run('routine-a','routine-bot-a','Daily summary','Summarize updates','0 8 * * 1-5',now);
db.prepare('INSERT INTO routines(id,bot_id,name,prompt,schedule,created_at) VALUES (?,?,?,?,?,?)').run('routine-b','routine-bot-b','Private routine','Private','0 9 * * 1-5',now);

test('routine run lifecycle records queued, running, approval wait, and completion', () => {
  db.prepare('INSERT INTO routine_runs(id,routine_id,bot_id,status,started_at) VALUES (?,?,?,?,?)').run('run-1','routine-a','routine-bot-a','queued',now);
  setRoutineRunStatus('run-1','running');
  assert.equal(listRoutineRuns('routine-a')[0].status,'running');
  setRoutineRunStatus('run-1','waiting_approval');
  assert.equal(listRoutineRuns('routine-a')[0].finishedAt,null);
  setRoutineRunStatus('run-1','completed');
  const run = listRoutineRuns('routine-a')[0];
  assert.equal(run.status,'completed');
  assert.ok(run.finishedAt !== null && run.finishedAt >= now);
  assert.equal(run.error,null);
});

test('failed runs retain a bounded error message', () => {
  db.prepare('INSERT INTO routine_runs(id,routine_id,bot_id,status,started_at) VALUES (?,?,?,?,?)').run('run-2','routine-a','routine-bot-a','running',now+1);
  setRoutineRunStatus('run-2','failed','model provider unavailable');
  const run = listRoutineRuns('routine-a')[0];
  assert.equal(run.status,'failed');
  assert.equal(run.error,'model provider unavailable');
  assert.ok(run.finishedAt);
});

test('history is limited to 20 newest runs and scoped to its routine', () => {
  for (let i=0;i<25;i++) {
    const id = 'run-list-'+i;
    db.prepare('INSERT INTO routine_runs(id,routine_id,bot_id,status,started_at) VALUES (?,?,?,?,?)')
      .run(id,'routine-a','routine-bot-a','completed',now+100+i);
  }
  db.prepare('INSERT INTO routine_runs(id,routine_id,bot_id,status,started_at) VALUES (?,?,?,?,?)').run('run-other','routine-b','routine-bot-b','completed',now+500);
  const rows = listRoutineRuns('routine-a') as any[];
  assert.equal(rows.length,20);
  assert.equal(rows[0].id,'run-list-24');
  assert.ok(rows.every((r) => r.routineId === 'routine-a'));
  assert.equal(listRoutineRuns('routine-b').length,1);
});

test.after(() => {
  db.close();
  fs.rmSync(testDir,{recursive:true,force:true});
});

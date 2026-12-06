import { Cron } from 'croner';
import { db, now } from './db.js';
import { newId } from './lib/ids.js';
import { appendRow } from './store.js';
import type { Routine } from './types.js';
import { isEventSchedule, setEventRoutineEnabled } from './triggers.js';

const jobs = new Map<string, Cron>();
let enqueueFn: ((botId: string, t: any) => void) | null = null;

export type RoutineRunStatus = 'queued' | 'running' | 'waiting_approval' | 'completed' | 'failed';
export interface RoutineRunRecord {
  id: string;
  routineId: string;
  status: RoutineRunStatus;
  startedAt: number;
  finishedAt: number | null;
  error: string | null;
}

export function initRoutines(enqueue: (botId: string, t: any) => void) {
  enqueueFn = enqueue;
  const all = db.prepare("SELECT * FROM routines WHERE enabled=1 AND schedule NOT LIKE 'event:%'").all() as any[];
  for (const r of all) scheduleRoutine({ id: r.id, botId: r.bot_id, name: r.name, prompt: r.prompt, schedule: r.schedule, timezone: r.timezone } as Routine);
  console.log(`[routines] scheduled ${jobs.size}`);
}

export function scheduleRoutine(r: Pick<Routine, 'id' | 'botId' | 'name' | 'prompt' | 'schedule' | 'timezone'>) {
  if (isEventSchedule(r.schedule)) { void setEventRoutineEnabled(r.id, true); return; }
  unscheduleRoutine(r.id);
  try {
    const job = new Cron(r.schedule, { timezone: r.timezone || 'UTC', protect: true }, () => { runRoutine(r.id); });
    jobs.set(r.id, job);
  } catch (e) {
    console.warn('[routines] bad schedule', r.id, r.schedule, (e as Error).message);
  }
}

export function unscheduleRoutine(id: string) {
  const row = db.prepare('SELECT schedule FROM routines WHERE id=?').get(id) as any;
  if (row && isEventSchedule(row.schedule)) void setEventRoutineEnabled(id, false);
  jobs.get(id)?.stop();
  jobs.delete(id);
}

/** Persist a run before enqueueing so a restart never makes a run invisible. */
export function runRoutine(id: string) {
  const r = db.prepare('SELECT * FROM routines WHERE id=?').get(id) as any;
  if (!r || !enqueueFn) return null;
  const runId = newId('run');
  const startedAt = now();
  db.prepare("INSERT INTO routine_runs(id,routine_id,bot_id,status,started_at) VALUES (?,?,?,'queued',?)")
    .run(runId, id, r.bot_id, startedAt);
  db.prepare('UPDATE routines SET last_run_at=? WHERE id=?').run(startedAt, id);
  appendRow(r.bot_id, 'event', { type: 'event', event: 'routine-run', text: `Running routine: ${r.name}`, ref: id });
  try {
    enqueueFn(r.bot_id, { type: 'routine', routineId: id, runId, name: r.name, prompt: r.prompt });
    return runId;
  } catch (error: any) {
    setRoutineRunStatus(runId, 'failed', String(error?.message ?? error));
    throw error;
  }
}

export function setRoutineRunStatus(runId: string, status: RoutineRunStatus, error?: string) {
  const finishedAt = status === 'completed' || status === 'failed' ? now() : null;
  db.prepare('UPDATE routine_runs SET status=?, finished_at=?, error=? WHERE id=?')
    .run(status, finishedAt, error ? String(error).slice(0, 1000) : null, runId);
}

export function listRoutineRuns(routineId: string): RoutineRunRecord[] {
  return db.prepare(
    'SELECT id, routine_id AS routineId, status, started_at AS startedAt, finished_at AS finishedAt, error FROM routine_runs WHERE routine_id=? ORDER BY started_at DESC LIMIT 20',
  ).all(routineId) as RoutineRunRecord[];
}

import { db, now as dbNow } from './db.js';
import { getLive } from './store.js';
import { suspendBotComputer } from './computer.js';
import { isBotBusy } from './agent/loop.js';
import { appEnv } from './env.js';

/**
 * Computer hibernation is Bot-scoped: suspend only that Bot's isolated Orgo computer
 * when its turn queue and viewer are idle. The next computer action wakes that Bot's PC.
 */

const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export const idleConfig = {
  idleMin: num(appEnv('IDLE_SUSPEND_MIN'), 20),
  sweepSec: num(appEnv('IDLE_SWEEP_SEC'), 60),
  /** Log decisions but never call suspend (for test servers sharing a real VM). */
  dryRun: appEnv('IDLE_DRY_RUN') === '1',
};

// ---------- viewer tracking (called from vnc.ts) ----------

const viewers = new Map<string, number>();
const lastBusy = new Map<string, number>();

export function viewerOpened(userId: string, botId: string) {
  viewers.set(botId, (viewers.get(botId) ?? 0) + 1);
  lastBusy.set(botId, Date.now());
  console.log(`[idle] viewer connected user=${userId} bot=${botId} (now ${viewers.get(botId)})`);
}

export function viewerClosed(userId: string, botId: string) {
  const n = Math.max(0, (viewers.get(botId) ?? 1) - 1);
  if (n) viewers.set(botId, n); else viewers.delete(botId);
  lastBusy.set(botId, Date.now());
  console.log(`[idle] viewer disconnected user=${userId} bot=${botId} (now ${n})`);
}

export const viewerCount = (botId: string) => viewers.get(botId) ?? 0;
export function viewerCountForUser(userId: string) {
  const ids = db.prepare('SELECT id FROM bots WHERE user_id=?').all(userId) as { id: string }[];
  return ids.reduce((total, bot) => total + viewerCount(bot.id), 0);
}

// ---------- decision logic (pure, unit-testable) ----------

export interface IdleDeps {
  now(): number;
  /** Computers we might suspend. */
  computers(): { userId: string; botId: string; status: string }[];
  /** Is this Bot queued or running? */
  anyTurnRunning(botId: string): boolean;
  viewers(botId: string): number;
  /** Latest activity timestamp from this Bot and its computer. */
  lastActivity(botId: string): number;
  suspend(userId: string, botId: string): Promise<void>;
  log(msg: string): void;
}

export type IdleDecision = { action: 'busy'; reason: string } | { action: 'wait'; idleMs: number } | { action: 'suspend'; idleMs: number };

export function createIdleWatcher(deps: IdleDeps, opts: { idleMs: number; dryRun?: boolean }) {
  const startedAt = deps.now();
  const busyAt = new Map<string, number>();
  const announced = new Set<string>();
  const inFlight = new Set<string>();

  function decide(botId: string): IdleDecision {
    const turns = deps.anyTurnRunning(botId);
    const v = deps.viewers(botId);
    if (turns || v > 0) {
      busyAt.set(botId, deps.now());
      announced.delete(botId);
      return { action: 'busy', reason: turns ? 'turn running' : `${v} viewer(s)` };
    }
    const last = Math.max(busyAt.get(botId) ?? startedAt, lastBusy.get(botId) ?? 0, deps.lastActivity(botId));
    const idleMs = deps.now() - last;
    return idleMs >= opts.idleMs ? { action: 'suspend', idleMs } : { action: 'wait', idleMs };
  }

  async function sweep(): Promise<Record<string, IdleDecision>> {
    const out: Record<string, IdleDecision> = {};
    for (const c of deps.computers()) {
      if (c.status !== 'running' || inFlight.has(c.botId)) continue;
      const d = decide(c.botId);
      out[c.botId] = d;
      if (d.action !== 'suspend') continue;
      const mins = Math.round(d.idleMs / 6000) / 10;
      if (opts.dryRun) {
        if (!announced.has(c.botId)) deps.log(`[idle] (dry run) would suspend computer for bot=${c.botId} after ${mins} min idle`);
        announced.add(c.botId);
        continue;
      }
      inFlight.add(c.botId);
      deps.log(`[idle] suspending computer for bot=${c.botId}: no turns or viewers for ${mins} min`);
      try {
        await deps.suspend(c.userId, c.botId);
      } catch (e: any) {
        deps.log(`[idle] suspend failed for bot=${c.botId}: ${e?.message ?? e}`);
        busyAt.set(c.botId, deps.now()); // back off a full window before retrying
      } finally {
        inFlight.delete(c.botId);
      }
    }
    return out;
  }

  return { decide, sweep };
}

// ---------- production wiring ----------

export function startIdleWatcher() {
  const watcher = createIdleWatcher(
    {
      now: dbNow,
      computers: () => (db.prepare("SELECT bot_id, user_id, status FROM bot_computers WHERE orgo_id IS NOT NULL").all() as any[]).map((r) => ({ botId: r.bot_id, userId: r.user_id, status: r.status })),
      anyTurnRunning: (botId) => isBotBusy(botId) || getLive(botId).isRunning,
      viewers: viewerCount,
      lastActivity: (botId) => {
        const b = db.prepare('SELECT updated_at t FROM bots WHERE id=?').get(botId) as any;
        const c = db.prepare('SELECT updated_at t FROM bot_computers WHERE bot_id=?').get(botId) as any;
        return Math.max(b?.t ?? 0, c?.t ?? 0);
      },
      suspend: (userId, botId) => suspendBotComputer(userId, botId, 'idle'),
      log: (m) => console.log(m),
    },
    { idleMs: idleConfig.idleMin * 60_000, dryRun: idleConfig.dryRun },
  );
  const timer = setInterval(() => { watcher.sweep().catch((e) => console.warn('[idle] sweep failed', e)); }, idleConfig.sweepSec * 1000);
  timer.unref?.();
  console.log(`[idle] hibernation after ${idleConfig.idleMin} min without turns or viewers${idleConfig.dryRun ? ' (dry run)' : ''}`);
  return { watcher, stop: () => clearInterval(timer) };
}

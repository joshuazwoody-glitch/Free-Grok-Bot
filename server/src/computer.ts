import { db, now } from './db.js';
import { env } from './env.js';
import { hub } from './lib/hub.js';
import { orgo, OrgoError } from './orgo.js';
import { getLive } from './store.js';
import type { ComputerState } from './types.js';

/**
 * One Orgo Linux computer per user (the "box"). Every bot gets its own Orgo screen
 * (separate X server) on that box, up to Orgo's 4-screen limit; past that, screens
 * are leased least-recently-used.
 */

const MAX_SCREENS = 4;
const inflight = new Map<string, Promise<string>>();
const botInflight = new Map<string, Promise<string>>();
const botSuspending = new Map<string, Promise<void>>();
const deletingBotComputers = new Set<string>();

/** Per-bot Chrome profiles and Library files live under this directory on the box. */
export const BOX_ROOT = '/root/teammates';
/**
 * pgrep/pkill pattern for a bot's Chrome processes, whichever box root they were started under.
 * "profile[s]" keeps the pattern from matching the shell command that contains it.
 */
export const chromeProfilePattern = (botId: string) => `user-data-dir=.*/profile[s]/${botId}`;

const linkedBoxes = new Set<string>();
/**
 * Boxes created before the rename keep their data in /root/grokbot. Point BOX_ROOT at it once per box
 * (a symlink, so nothing moves and running Chrome profiles stay intact).
 */
export async function linkLegacyBoxRoot(computerId: string): Promise<void> {
  if (linkedBoxes.has(computerId)) return;
  try {
    await orgo.bash(computerId, undefined, `if [ -d /root/grokbot ] && [ ! -e ${BOX_ROOT} ]; then ln -s /root/grokbot ${BOX_ROOT}; fi; echo ok`, 30);
    linkedBoxes.add(computerId);
  } catch { /* retried on the next call */ }
}

function rowFor(userId: string) {
  let r = db.prepare('SELECT * FROM computers WHERE user_id=?').get(userId) as any;
  if (!r) {
    db.prepare("INSERT INTO computers(user_id,status,updated_at) VALUES (?, 'absent', ?)").run(userId, now());
    r = db.prepare('SELECT * FROM computers WHERE user_id=?').get(userId);
  }
  return r;
}

function setStatus(userId: string, status: ComputerState['status'], extra: { orgoId?: string; error?: string | null } = {}) {
  db.prepare('UPDATE computers SET status=?, orgo_id=COALESCE(?, orgo_id), error=?, updated_at=? WHERE user_id=?').run(status, extra.orgoId ?? null, extra.error ?? null, now(), userId);
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
}

export interface BotComputerState {
  botId: string;
  orgoId: string | null;
  status: ComputerState['status'];
  error: string | null;
}

export function botComputerState(userId: string, botId: string): BotComputerState | null {
  const r = db.prepare('SELECT bot_id, orgo_id, status, error FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
  return r ? { botId: r.bot_id, orgoId: r.orgo_id, status: r.status, error: r.error } : null;
}

/** Aggregate Bot-owned computers for the existing global viewer/status store. */
export function computerState(userId: string): ComputerState {
  const bots = (db.prepare('SELECT bot_id, orgo_id, status, error FROM bot_computers WHERE user_id=? ORDER BY bot_id').all(userId) as any[])
    .map((r) => ({ botId: r.bot_id, orgoId: r.orgo_id, status: r.status, error: r.error })) as BotComputerState[];
  const priority: ComputerState['status'][] = ['creating', 'starting', 'resuming', 'suspending', 'running', 'error', 'stopped', 'suspended', 'absent'];
  const status = priority.find((s) => bots.some((b) => b.status === s)) ?? 'absent';
  const errors = bots.filter((b) => b.error).map((b) => b.error);
  return {
    status,
    orgoId: null,
    error: errors.length ? errors.join('; ').slice(0, 500) : null,
    screens: bots.filter((b) => b.orgoId).map((b) => ({ botId: b.botId, screenId: 'default' })),
    bots,
  };
}

let workspaceId = env.orgoWorkspaceId;
async function ensureWorkspace(): Promise<string> {
  if (workspaceId) return workspaceId;
  const ws = await orgo.workspaces();
  const list = Array.isArray(ws) ? ws : ws.workspaces ?? ws.projects ?? [];
  if (!list.length) throw new Error('No Orgo workspace available for this key');
  workspaceId = list[0].id;
  (env as any).orgoWorkspaceId = workspaceId;
  return workspaceId;
}

function mapStatus(s: string): ComputerState['status'] {
  if (s === 'running') return 'running';
  if (s === 'creating') return 'creating';
  if (s === 'suspended') return 'suspended';
  if (s === 'suspending') return 'suspending';
  if (s === 'resuming') return 'resuming';
  if (s === 'frozen' || s === 'stopped') return 'stopped';
  if (s === 'error') return 'error';
  return 'starting';
}

/** Make sure the user's box exists and is running. Returns the Orgo computer UUID. */
export function ensureComputer(userId: string): Promise<string> {
  const existing = inflight.get(userId);
  if (existing) return existing;
  const p = (async () => {
    await suspending.get(userId)?.catch(() => {});
    const r = rowFor(userId);
    try {
      if (!r.orgo_id) {
        await ensureWorkspace();
        setStatus(userId, 'creating');
        const user = db.prepare('SELECT email FROM users WHERE id=?').get(userId) as any;
        const name = `teammates-${(user?.email ?? userId).split('@')[0].replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 30)}-${userId.slice(-6)}`;
        const c = await orgo.createComputer(name, `teammates-box-${userId}`);
        setStatus(userId, mapStatus(c.status), { orgoId: c.id });
        await prepareBox(c.id);
        setStatus(userId, 'running', { orgoId: c.id });
        return c.id;
      }
      const c = await orgo.getComputer(r.orgo_id);
      if (c.status === 'running') {
        if (r.status !== 'running') setStatus(userId, 'running');
        return c.id;
      }
      if (c.status === 'suspended' || c.status === 'suspending' || c.asleep) {
        const t0 = Date.now();
        console.log(`[computer] resume user=${userId} computer=${c.id} (was ${c.status}${c.asleep ? `, asleep in ${c.asleep.where}` : ''})`);
        setStatus(userId, 'resuming');
        // Let an in-flight suspend settle first; resuming mid-suspend can be rejected.
        for (let i = 0; i < 40 && (await orgo.getComputer(c.id)).status === 'suspending'; i++) await new Promise((res) => setTimeout(res, 3000));
        await orgo.resume(c.id);
        await waitRunning(c.id);
        console.log(`[computer] resumed user=${userId} in ${Math.round((Date.now() - t0) / 1000)}s`);
      } else if (c.status === 'frozen' || c.status === 'stopped' || c.status === 'error') {
        setStatus(userId, 'starting');
        await orgo.start(c.id);
        await waitRunning(c.id);
      } else {
        setStatus(userId, mapStatus(c.status));
        await waitRunning(c.id);
      }
      setStatus(userId, 'running');
      return c.id;
    } catch (e: any) {
      if (e instanceof OrgoError && e.status === 404) {
        // Computer was deleted out from under us: forget it so the next call recreates it.
        db.prepare("UPDATE computers SET orgo_id=NULL, status='absent' WHERE user_id=?").run(userId);
        db.prepare('DELETE FROM screens WHERE user_id=?').run(userId);
      }
      setStatus(userId, 'error', { error: String(e?.message ?? e) });
      throw e;
    } finally {
      inflight.delete(userId);
    }
  })();
  inflight.set(userId, p);
  return p;
}

function botRowFor(userId: string, botId: string) {
  const bot = db.prepare('SELECT id, name FROM bots WHERE id=? AND user_id=?').get(botId, userId) as any;
  if (!bot) throw new Error('Bot not found');
  let row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
  if (!row) {
    db.prepare("INSERT INTO bot_computers(bot_id,user_id,status,updated_at) VALUES (?,?,'absent',?)").run(botId, userId, now());
    row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId);
  }
  return { bot, row };
}

function setBotStatus(userId: string, botId: string, status: ComputerState['status'], extra: { orgoId?: string | null; error?: string | null } = {}) {
  db.prepare('UPDATE bot_computers SET status=?, orgo_id=COALESCE(?, orgo_id), error=?, updated_at=? WHERE bot_id=? AND user_id=?')
    .run(status, extra.orgoId ?? null, extra.error ?? null, now(), botId, userId);
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
}

/** Atomically reserve capacity before creating a provider resource; no silent plan upgrades or shared fallback. */
function reserveBotComputerSlot(userId: string, botId: string) {
  const reserve = db.transaction(() => {
    const row = db.prepare(
      "SELECT COUNT(*) AS count FROM bot_computers WHERE user_id=? AND bot_id<>? AND (orgo_id IS NOT NULL OR status='creating')",
    ).get(userId, botId) as { count: number };
    const requested = row.count + 1;
    if (requested > env.orgoMaxBotComputers) {
      throw new Error(`Bot computer limit reached (${row.count}/${env.orgoMaxBotComputers}). No computer was created and no plan was upgraded. Increase ORGO_MAX_BOT_COMPUTERS only after checking your Orgo workspace capacity and costs.`);
    }
    db.prepare("UPDATE bot_computers SET status='creating', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?")
      .run(now(), botId, userId);
  });
  reserve.immediate();
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
}

/** Provision or wake exactly one persistent Orgo computer for this Bot. Never use the legacy shared box. */
export function ensureBotComputer(userId: string, botId: string): Promise<string> {
  if (deletingBotComputers.has(botId)) return Promise.reject(new Error('Bot computer is being deleted'));
  const existing = botInflight.get(botId);
  if (existing) return existing;
  const p = (async () => {
    await botSuspending.get(botId)?.catch(() => {});
    const { bot, row } = botRowFor(userId, botId);
    try {
      if (!row.orgo_id) {
        await ensureWorkspace();
        reserveBotComputerSlot(userId, botId);
        const safeName = String(bot.name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'bot';
        const c = await orgo.createComputer(`teammates-${safeName}-${botId.slice(-8)}`, `teammates-bot-${botId}`);
        setBotStatus(userId, botId, mapStatus(c.status), { orgoId: c.id });
        if (c.status !== 'running') await waitRunning(c.id);
        await prepareBox(c.id);
        setBotStatus(userId, botId, 'running', { orgoId: c.id });
        return c.id;
      }

      const c = await orgo.getComputer(row.orgo_id);
      if (c.status === 'running') {
        if (row.status !== 'running') setBotStatus(userId, botId, 'running');
        return c.id;
      }
      if (c.status === 'suspended' || c.status === 'suspending' || c.asleep) {
        setBotStatus(userId, botId, 'resuming');
        for (let i = 0; i < 40 && (await orgo.getComputer(c.id)).status === 'suspending'; i++) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
        await orgo.resume(c.id);
        await waitRunning(c.id);
      } else if (c.status === 'frozen' || c.status === 'stopped' || c.status === 'error') {
        setBotStatus(userId, botId, 'starting');
        await orgo.start(c.id);
        await waitRunning(c.id);
      } else {
        setBotStatus(userId, botId, mapStatus(c.status));
        await waitRunning(c.id);
      }
      setBotStatus(userId, botId, 'running');
      return c.id;
    } catch (e: any) {
      if (e instanceof OrgoError && e.status === 404) {
        db.prepare("UPDATE bot_computers SET orgo_id=NULL, status='absent', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?").run(now(), botId, userId);
      }
      setBotStatus(userId, botId, 'error', { error: String(e?.message ?? e) });
      throw e;
    } finally {
      botInflight.delete(botId);
    }
  })();
  botInflight.set(botId, p);
  return p;
}

/** Suspend one Bot's computer; callers must first confirm that Bot has no active work or viewers. */
/** Delete only this Bot's dedicated provider computer. Legacy shared computers are never touched. */
export async function deleteBotComputer(userId: string, botId: string): Promise<void> {
  deletingBotComputers.add(botId);
  try {
    await botInflight.get(botId)?.catch(() => {});
    await botSuspending.get(botId)?.catch(() => {});
    const state = botComputerState(userId, botId);
    if (state?.orgoId) {
      try {
        await orgo.deleteComputer(state.orgoId);
      } catch (e) {
        if (!(e instanceof OrgoError && e.status === 404)) throw e;
      }
    }
    db.prepare('DELETE FROM bot_computers WHERE bot_id=? AND user_id=?').run(botId, userId);
    hub.emit(userId, { type: 'computer', state: computerState(userId) });
  } finally {
    deletingBotComputers.delete(botId);
  }
}

export function suspendBotComputer(userId: string, botId: string, reason = 'manual'): Promise<void> {
  const existing = botSuspending.get(botId);
  if (existing) return existing;
  const p = (async () => {
    const state = botComputerState(userId, botId);
    if (!state?.orgoId) return;
    console.log(`[computer] suspend bot=${botId} computer=${state.orgoId} reason=${reason}`);
    setBotStatus(userId, botId, 'suspending');
    try {
      await orgo.suspend(state.orgoId);
      setBotStatus(userId, botId, 'suspended');
    } catch (e: any) {
      setBotStatus(userId, botId, 'running', { error: String(e?.message ?? e) });
      throw e;
    }
  })();
  botSuspending.set(botId, p);
  p.finally(() => botSuspending.delete(botId)).catch(() => {});
  return p;
}

async function waitRunning(id: string, timeoutMs = 240_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const c = await orgo.getComputer(id);
    if (c.status === 'running') return;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Timed out waiting for the computer to start');
}

/** First-boot setup: a profile dir for per-bot Chrome sessions. */
async function prepareBox(id: string) {
  try {
    await orgo.bash(id, undefined, `mkdir -p ${BOX_ROOT}/profiles ${BOX_ROOT}/files && (which google-chrome || which chromium || which chromium-browser || which firefox) 2>/dev/null`, 60);
  } catch { /* non-fatal */ }
}

/** Get (or lease) this bot's screen on the box. */
export async function screenFor(userId: string, botId: string): Promise<{ computerId: string; screenId: string }> {
  // Each Bot owns a separate Orgo computer and uses only that computer's default display.
  const computerId = await ensureBotComputer(userId, botId);
  return { computerId, screenId: 'default' };
}
/** Orgo's extra screens start as a bare X display (black); give them the normal desktop and wallpaper. */
async function prepareScreen(computerId: string, screenId: string) {
  try {
    const display = `:${screenId.replace('screen-', '')}`;
    // xfwm4's compositor paints over the root window, so run a desktop (wallpaper) on this display.
    // xfdesktop is single-instance per D-Bus session, hence a private session per screen.
    const pid = `/tmp/teammates-desktop-${display.slice(1)}.pid`;
    const legacyPid = `/tmp/grokbot-desktop-${display.slice(1)}.pid`; // desktops started before the rename
    await orgo.bash(
      computerId,
      screenId,
      `export DISPLAY=${display}; if { [ -f ${pid} ] && kill -0 $(cat ${pid}); } 2>/dev/null || { [ -f ${legacyPid} ] && kill -0 $(cat ${legacyPid}); } 2>/dev/null; then echo running; else ` +
        `(setsid nohup dbus-run-session -- xfdesktop --disable-wm-check >/tmp/teammates-desktop-${display.slice(1)}.log 2>&1 < /dev/null & echo $! > ${pid}); sleep 2; echo started; fi`,
      30,
    );
  } catch { /* cosmetic; ignore */ }
}

const suspending = new Map<string, Promise<void>>();

export function suspendComputer(userId: string, reason = 'manual'): Promise<void> {
  const existing = suspending.get(userId);
  if (existing) return existing;
  const p = (async () => {
    const r = rowFor(userId);
    if (!r.orgo_id) return;
    console.log(`[computer] suspend user=${userId} computer=${r.orgo_id} reason=${reason}`);
    setStatus(userId, 'suspending');
    try {
      await orgo.suspend(r.orgo_id);
      setStatus(userId, 'suspended');
      console.log(`[computer] suspended user=${userId}`);
    } catch (e: any) {
      console.warn(`[computer] suspend failed user=${userId}: ${e?.message ?? e}`);
      setStatus(userId, 'running', { error: String(e?.message ?? e) });
      throw e;
    }
  })();
  suspending.set(userId, p);
  p.finally(() => suspending.delete(userId)).catch(() => {});
  return p;
}

/** Refresh status from Orgo (cheap; used when the UI opens). */
export async function refreshComputer(userId: string): Promise<ComputerState> {
  const rows = db.prepare('SELECT bot_id, orgo_id, status FROM bot_computers WHERE user_id=? AND orgo_id IS NOT NULL').all(userId) as any[];
  for (const row of rows) {
    try {
      const c = await orgo.getComputer(row.orgo_id);
      const status = mapStatus(c.asleep ? 'suspended' : c.status);
      if (status !== row.status) setBotStatus(userId, row.bot_id, status);
    } catch (e: any) {
      if (e instanceof OrgoError && e.status === 404) {
        db.prepare("UPDATE bot_computers SET orgo_id=NULL, status='absent', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?")
          .run(now(), row.bot_id, userId);
      }
    }
  }
  return computerState(userId);
}

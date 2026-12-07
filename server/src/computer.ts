import { db, now } from './db.js';
import { env } from './env.js';
import { hub } from './lib/hub.js';
import { orgo, OrgoError } from './orgo.js';
import type { ComputerState } from './types.js';
import { reserveBotComputerSlot } from './computer-capacity.js';
import { removeBotSandbox, runInBotSandbox, stopBotSandbox } from './docker-sandbox.js';
import { ensureLocalBotDesktop, localDesktopPassword } from './local-desktop.js';

/**
 * Each autonomous Bot owns one persistent local Docker Sandbox microVM by default.
 * Existing Orgo records remain explicitly tagged as the legacy/cloud runtime. The old
 * per-user shared-computer table is deliberately left untouched for migration safety.
 */

const botInflight = new Map<string, Promise<string>>();
const botSuspending = new Map<string, Promise<void>>();
const deletingBotComputers = new Set<string>();

class BotComputerProvisioningInProgressError extends Error {
  constructor() { super('This Bot computer is already being provisioned by another server process. Retry shortly.'); }
}

/** Per-bot Chrome profiles and Library files live under this directory on the box. */
export const BOX_ROOT = '/root/teammates';
/**
 * pgrep/pkill pattern for a bot's Chrome processes, whichever box root they were started under.
 * "profile[s]" keeps the pattern from matching the shell command that contains it.
 */
export const chromeProfilePattern = (botId: string, root = BOX_ROOT) => `user-data-dir=${root}/profile[s]/${botId}`;
const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

export function botBrowserCleanupCommand(botId: string, clearSingletonLocks = false, runtime: 'orgo' | 'docker-sbx' = 'orgo'): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(botId)) throw new Error('Invalid Bot ID for browser cleanup');
  const profileRoot = runtime === 'docker-sbx' ? '.free-grok-bot/browser' : BOX_ROOT;
  const profile = `${profileRoot}/profiles/${botId}`;
  const cleanupLocks = clearSingletonLocks ? `rm -f -- ${shellQuote(profile)}/Singleton*` : '';
  return [
    'set -e',
    `pkill -f -- ${shellQuote(chromeProfilePattern(botId, profileRoot))} >/dev/null 2>&1 || true`,
    cleanupLocks,
    'echo __BOT_BROWSER_CLEANUP_COMPLETE__',
  ].filter(Boolean).join('; ');
}

/** Close only this Bot's Chrome processes; the dedicated VM and profile data remain intact. */
export async function terminateBotBrowser(userId: string, botId: string, clearSingletonLocks = false): Promise<void> {
  const state = botComputerState(userId, botId);
  if (!state || state.status !== 'running') return;
  const command = botBrowserCleanupCommand(botId, clearSingletonLocks, state.runtime);
  try {
    if (state.runtime === 'docker-sbx') {
      const result = await runInBotSandbox(botId, command, 30);
      if (result.exit_code !== 0 || !result.output.includes('__BOT_BROWSER_CLEANUP_COMPLETE__')) {
        throw new Error(result.output || 'Browser cleanup did not complete successfully.');
      }
      return;
    }
    if (!state.orgoId) return;
    const result = await orgo.bash(state.orgoId, 'default', command, 30);
    if (!result.success || result.exit_code !== 0 || !result.output.includes('__BOT_BROWSER_CLEANUP_COMPLETE__')) {
      throw new Error(result.output || 'Browser cleanup did not complete successfully.');
    }
  } catch (error) {
    if (error instanceof OrgoError && error.status === 404) {
      db.prepare("UPDATE bot_computers SET orgo_id=NULL,status='absent',error=NULL,updated_at=? WHERE bot_id=? AND user_id=?")
        .run(now(), botId, userId);
      hub.emit(userId, { type: 'computer', state: computerState(userId) });
      return;
    }
    throw error;
  }
}


export interface BotComputerState {
  botId: string;
  orgoId: string | null;
  runtime: 'orgo' | 'docker-sbx';
  sandboxName: string | null;
  desktopPort: number | null;
  status: ComputerState['status'];
  error: string | null;
}

export function botComputerState(userId: string, botId: string): BotComputerState | null {
  const r = db.prepare('SELECT bot_id, orgo_id, runtime, sandbox_name, desktop_port, status, error FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
  return r ? { botId: r.bot_id, orgoId: r.orgo_id, runtime: r.runtime, sandboxName: r.sandbox_name, desktopPort: r.desktop_port, status: r.status, error: r.error } : null;
}

/** Aggregate Bot-owned computers for the existing global viewer/status store. */
export function computerState(userId: string): ComputerState {
  const bots = (db.prepare('SELECT bot_id, orgo_id, runtime, sandbox_name, desktop_port, status, error FROM bot_computers WHERE user_id=? ORDER BY bot_id').all(userId) as any[])
    .map((r) => ({ botId: r.bot_id, orgoId: r.orgo_id, runtime: r.runtime, sandboxName: r.sandbox_name, desktopPort: r.desktop_port, status: r.status, error: r.error })) as BotComputerState[];
  const priority: ComputerState['status'][] = ['creating', 'starting', 'resuming', 'suspending', 'running', 'error', 'stopped', 'suspended', 'absent'];
  const status = priority.find((s) => bots.some((b) => b.status === s)) ?? 'absent';
  const errors = bots.filter((b) => b.error).map((b) => b.error);
  return {
    status,
    orgoId: null,
    error: errors.length ? errors.join('; ').slice(0, 500) : null,
    screens: bots.filter((b) => b.orgoId || b.sandboxName).map((b) => ({ botId: b.botId, screenId: 'default' })),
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

function botRowFor(userId: string, botId: string) {
  const bot = db.prepare('SELECT id, name FROM bots WHERE id=? AND user_id=?').get(botId, userId) as any;
  if (!bot) throw new Error('Bot not found');
  let row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
  if (!row) {
    // INSERT OR IGNORE handles two processes racing to create the same Bot's initial row.
    db.prepare("INSERT OR IGNORE INTO bot_computers(bot_id,user_id,runtime,status,updated_at) VALUES (?,?,?,'absent',?)").run(botId, userId, env.botShellRuntime, now());
    row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId);
  }
  return { bot, row };
}

function setBotStatus(userId: string, botId: string, status: ComputerState['status'], extra: { orgoId?: string | null; error?: string | null } = {}) {
  db.prepare('UPDATE bot_computers SET status=?, orgo_id=COALESCE(?, orgo_id), error=?, updated_at=? WHERE bot_id=? AND user_id=?')
    .run(status, extra.orgoId ?? null, extra.error ?? null, now(), botId, userId);
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
}


/** Provision or wake exactly one persistent local or legacy Orgo computer for this Bot. Never use the legacy shared box. */
export function ensureBotComputer(userId: string, botId: string): Promise<string> {
  if (deletingBotComputers.has(botId)) return Promise.reject(new Error('Bot computer is being deleted'));
  const existing = botInflight.get(botId);
  if (existing) return existing;
  const p = (async () => {
    await botSuspending.get(botId)?.catch(() => {});
    const { bot } = botRowFor(userId, botId);
    let row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
    try {
      if (row.runtime === 'docker-sbx') {
        setBotStatus(userId, botId, 'creating');
        const desktop = await ensureLocalBotDesktop(botId);
        db.prepare("UPDATE bot_computers SET runtime='docker-sbx', orgo_id=NULL, sandbox_name=?, desktop_port=?, status='running', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?")
          .run(desktop.sandboxName, desktop.hostPort, now(), botId, userId);
        hub.emit(userId, { type: 'computer', state: computerState(userId) });
        return desktop.sandboxName;
      }
      if (!row.orgo_id) {
        await ensureWorkspace();
        const reservation = reserveBotComputerSlot(db as any, userId, botId, env.orgoMaxBotComputers);
        if (reservation.kind === 'busy') throw new BotComputerProvisioningInProgressError();
        hub.emit(userId, { type: 'computer', state: computerState(userId) });
        if (reservation.kind === 'reserved') {
          const safeName = String(bot.name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'bot';
          const created = await orgo.createComputer(`teammates-${safeName}-${botId.slice(-8)}`, `teammates-bot-${botId}`);
          setBotStatus(userId, botId, mapStatus(created.status), { orgoId: created.id });
          if (created.status !== 'running') await waitRunning(created.id);
          await prepareBox(created.id);
          setBotStatus(userId, botId, 'running', { orgoId: created.id });
          return created.id;
        }
        // Another process completed the create after our first read. Continue by waking that VM.
        row = db.prepare('SELECT * FROM bot_computers WHERE bot_id=? AND user_id=?').get(botId, userId) as any;
      }
      if (!row?.orgo_id) throw new Error('Bot computer reservation completed without a provider computer ID');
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
      // Do not overwrite another process's in-progress reservation with an error state.
      if (e instanceof BotComputerProvisioningInProgressError) throw e;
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

/** Delete only this Bot's dedicated provider computer. Legacy shared computers are never touched. */
export async function deleteBotComputer(userId: string, botId: string): Promise<void> {
  deletingBotComputers.add(botId);
  try {
    await botInflight.get(botId)?.catch(() => {});
    await botSuspending.get(botId)?.catch(() => {});
    const state = botComputerState(userId, botId);
    if (state?.runtime === 'docker-sbx') {
      await removeBotSandbox(botId);
    }
    if (state?.runtime === 'orgo' && state.orgoId) {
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

/** Suspend one Bot's computer; callers must first confirm that Bot has no active work or viewers. */
export function suspendBotComputer(userId: string, botId: string, reason = 'manual'): Promise<void> {
  if (deletingBotComputers.has(botId)) return Promise.resolve();
  const existing = botSuspending.get(botId);
  if (existing) return existing;
  const p = (async () => {
    const state = botComputerState(userId, botId);
    if (state?.runtime === 'docker-sbx') {
      await stopBotSandbox(botId);
      db.prepare("UPDATE bot_computers SET status='stopped', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?").run(now(), botId, userId);
      hub.emit(userId, { type: 'computer', state: computerState(userId) });
      return;
    }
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

/** Get this Bot's isolated computer and its default display. */
export async function screenFor(userId: string, botId: string): Promise<{ computerId: string; screenId: string; runtime: 'orgo' | 'docker-sbx'; desktopPort?: number; vncPassword?: string }> {
  const computerId = await ensureBotComputer(userId, botId);
  const state = botComputerState(userId, botId);
  if (state?.runtime === 'docker-sbx' && state.desktopPort) {
    return { computerId, screenId: 'default', runtime: 'docker-sbx', desktopPort: state.desktopPort, vncPassword: localDesktopPassword(botId) };
  }
  return { computerId, screenId: 'default', runtime: 'orgo' };
}
/** Refresh legacy Orgo status; local sandbox status is refreshed on the next Bot computer action. */
export async function refreshComputer(userId: string): Promise<ComputerState> {
  const rows = db.prepare("SELECT bot_id, orgo_id, status FROM bot_computers WHERE user_id=? AND runtime='orgo' AND orgo_id IS NOT NULL").all(userId) as any[];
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

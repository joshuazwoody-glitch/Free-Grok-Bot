import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { db, now } from './db.js';
import { env } from './env.js';
import './db-config.js';
import { newId } from './lib/ids.js';
import { hub } from './lib/hub.js';
import { findOwnedBot } from './lib/ownership.js';
import { requireUser, type AuthVars } from './lib/auth.js';
import { listRoutines, listTasks } from './store.js';
import { BOX_ROOT, botComputerState, computerState, ensureBotComputer, terminateBotBrowser } from './computer.js';
import { orgo } from './orgo.js';
import { configureAgentXaiKey, isBotStopping, resumeBot, runInBotQueue, stopBotAndWait } from './agent/loop.js';
import { configureVoiceXaiKey } from './voice.js';
import { configureComposioKey } from './composio.js';
import { consolidateBot, historySize, maybeCompact, memoryConfig } from './agent/memory.js';
import { idleConfig, viewerCount, viewerCountForUser } from './idle.js';
import { loadHistory } from './store.js';
import type { LibraryFile, Memory, Skill } from './types.js';

/**
 * Bot settings, skills, library, computer controls and memory maintenance.
 * Mounted next to routes.ts in index.ts; every path here needs a signed-in user.
 */
export const configApi = new Hono<AuthVars>();

configApi.use('*', requireUser);

const ownBot = findOwnedBot;

const toMemory = (m: any): Memory => ({ id: m.id, botId: m.bot_id, text: m.text, createdAt: m.created_at, source: m.source === 'learned' ? 'learned' : 'chat' });
const toSkill = (s: any): Skill => ({ id: s.id, botId: s.bot_id, name: s.name, description: s.description ?? '', body: s.body, createdAt: s.created_at, updatedAt: s.updated_at ?? s.created_at });
const listSkills = (botId: string) => (db.prepare('SELECT * FROM skills WHERE bot_id=? ORDER BY created_at ASC').all(botId) as any[]).map(toSkill);


/* ---------- local provider setup ---------- */

configApi.get('/providers/status', (c) => c.json({
  xaiConfigured: !!env.xaiKey,
  composioConfigured: !!env.composioKey,
  orgoConfigured: !!(env.orgoKey && env.orgoWorkspaceId),
}));

function setEnvValue(source: string, key: string, value: string): string {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\// ---------- settings bundle ----------')}=.*import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { db, now } from './db.js';
import { env } from './env.js';
import './db-config.js';
import { newId } from './lib/ids.js';
import { hub } from './lib/hub.js';
import { findOwnedBot } from './lib/ownership.js';
import { requireUser, type AuthVars } from './lib/auth.js';
import { listRoutines, listTasks } from './store.js';
import { BOX_ROOT, botComputerState, computerState, ensureBotComputer, terminateBotBrowser } from './computer.js';
import { orgo } from './orgo.js';
import { configureAgentXaiKey, isBotStopping, resumeBot, runInBotQueue, stopBotAndWait } from './agent/loop.js';
import { configureVoiceXaiKey } from './voice.js';
import { configureComposioKey } from './composio.js';
import { consolidateBot, historySize, maybeCompact, memoryConfig } from './agent/memory.js';
import { idleConfig, viewerCount, viewerCountForUser } from './idle.js';
import { loadHistory } from './store.js';
import type { LibraryFile, Memory, Skill } from './types.js';

/**
 * Bot settings, skills, library, computer controls and memory maintenance.
 * Mounted next to routes.ts in index.ts; every path here needs a signed-in user.
 */
export const configApi = new Hono<AuthVars>();

configApi.use('*', requireUser);

const ownBot = findOwnedBot;

const toMemory = (m: any): Memory => ({ id: m.id, botId: m.bot_id, text: m.text, createdAt: m.created_at, source: m.source === 'learned' ? 'learned' : 'chat' });
const toSkill = (s: any): Skill => ({ id: s.id, botId: s.bot_id, name: s.name, description: s.description ?? '', body: s.body, createdAt: s.created_at, updatedAt: s.updated_at ?? s.created_at });
const listSkills = (botId: string) => (db.prepare('SELECT * FROM skills WHERE bot_id=? ORDER BY created_at ASC').all(botId) as any[]).map(toSkill);

, 'm');
  return pattern.test(source) ? source.replace(pattern, line) : `${source.trimEnd()}\\n${line}\\n`;
}

configApi.post('/providers/configure', async (c) => {
  const body = await c.req.json<{ xaiKey?: string; composioKey?: string; orgoKey?: string; orgoWorkspaceId?: string }>().catch(() => ({}));
  const values = {
    xaiKey: String(body.xaiKey ?? '').trim(),
    composioKey: String(body.composioKey ?? '').trim(),
    orgoKey: String(body.orgoKey ?? '').trim(),
    orgoWorkspaceId: String(body.orgoWorkspaceId ?? '').trim(),
  };
  if (!values.xaiKey || values.xaiKey.length > 4096 || /[\\r\\n]/.test(values.xaiKey)) {
    return c.json({ error: 'Enter a valid Grok (xAI) API key.' }, 400);
  }
  for (const [label, value] of [['Composio key', values.composioKey], ['Orgo key', values.orgoKey], ['Orgo workspace ID', values.orgoWorkspaceId]] as const) {
    if (value.length > 4096 || /[\\r\\n]/.test(value)) return c.json({ error: `${label} is invalid.` }, 400);
  }
  if (!!values.orgoKey !== !!values.orgoWorkspaceId) {
    return c.json({ error: 'Enter both the Orgo API key and workspace ID, or leave both blank.' }, 400);
  }

  // The local .env file is never returned to the browser. Restrict its permissions on POSIX;
  // on Windows it inherits the extracted folder's user-only ACL.
  const envPath = path.resolve(process.cwd(), '.env');
  let contents = '';
  try { contents = fs.readFileSync(envPath, 'utf8'); } catch { /* first run */ }
  contents = setEnvValue(contents, 'XAI_API_KEY', values.xaiKey);
  contents = setEnvValue(contents, 'COMPOSIO_API_KEY', values.composioKey);
  contents = setEnvValue(contents, 'ORGO_API_KEY', values.orgoKey);
  contents = setEnvValue(contents, 'ORGO_WORKSPACE_ID', values.orgoWorkspaceId);
  const tempPath = `${envPath}.tmp`;
  fs.writeFileSync(tempPath, contents, { encoding: 'utf8', mode: 0o600 });
  try { fs.chmodSync(tempPath, 0o600); } catch { /* Windows ACLs are inherited. */ }
  fs.renameSync(tempPath, envPath);

  process.env.XAI_API_KEY = values.xaiKey;
  process.env.COMPOSIO_API_KEY = values.composioKey;
  process.env.ORGO_API_KEY = values.orgoKey;
  process.env.ORGO_WORKSPACE_ID = values.orgoWorkspaceId;
  env.orgoKey = values.orgoKey;
  env.orgoWorkspaceId = values.orgoWorkspaceId;
  configureAgentXaiKey(values.xaiKey);
  configureVoiceXaiKey(values.xaiKey);
  configureComposioKey(values.composioKey);

  return c.json({ ok: true, status: { xaiConfigured: true, composioConfigured: !!values.composioKey, orgoConfigured: !!(values.orgoKey && values.orgoWorkspaceId) } });
});

// ---------- settings bundle ----------

configApi.get('/bots/:id/settings', (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const memories = (db.prepare('SELECT * FROM memories WHERE bot_id=? ORDER BY created_at DESC').all(b.id) as any[]).map(toMemory);
  const job = db.prepare('SELECT last_consolidated_at, last_result FROM memory_jobs WHERE bot_id=?').get(b.id) as any;
  const lastCompaction = db.prepare('SELECT method, items_before, items_after, chars_before, chars_after, created_at FROM compactions WHERE bot_id=? ORDER BY id DESC LIMIT 1').get(b.id) as any;
  return c.json({
    memories,
    skills: listSkills(b.id),
    routines: listRoutines(b.id),
    tasks: listTasks(b.id),
    memory: {
      lastConsolidatedAt: job?.last_consolidated_at ?? null,
      historyChars: historySize(b.id, loadHistory(b.id)),
      compactAtChars: memoryConfig.compactChars,
      lastCompaction: lastCompaction ?? null,
    },
  });
});

// ---------- skills ----------

function cleanSkill(p: any, partial = false): { name?: string; description?: string; body?: string } | string {
  const out: { name?: string; description?: string; body?: string } = {};
  if (p.name !== undefined || !partial) {
    const name = String(p.name ?? '').trim();
    if (!name) return 'Give the skill a name';
    out.name = name.slice(0, 80);
  }
  if (p.body !== undefined || !partial) {
    const body = String(p.body ?? '').trim();
    if (!body) return 'Write the steps for this skill';
    out.body = body.slice(0, 20_000);
  }
  if (p.description !== undefined) out.description = String(p.description).trim().slice(0, 300);
  return out;
}

configApi.get('/bots/:id/skills', (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  return b ? c.json({ skills: listSkills(b.id) }) : c.json({ error: 'not found' }, 404);
});

configApi.post('/bots/:id/skills', async (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const s = cleanSkill(await c.req.json().catch(() => ({})));
  if (typeof s === 'string') return c.json({ error: s }, 400);
  const id = newId('skl');
  db.prepare('INSERT INTO skills(id,bot_id,name,body,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id, b.id, s.name, s.body, s.description ?? '', now(), now());
  return c.json({ skill: toSkill(db.prepare('SELECT * FROM skills WHERE id=?').get(id)) });
});

const ownSkill = (userId: string, id: string) =>
  db.prepare('SELECT s.* FROM skills s JOIN bots b ON b.id=s.bot_id WHERE s.id=? AND b.user_id=?').get(id, userId) as any;

configApi.patch('/skills/:id', async (c) => {
  const cur = ownSkill(c.get('user').id, c.req.param('id'));
  if (!cur) return c.json({ error: 'not found' }, 404);
  const s = cleanSkill(await c.req.json().catch(() => ({})), true);
  if (typeof s === 'string') return c.json({ error: s }, 400);
  db.prepare('UPDATE skills SET name=?, body=?, description=?, updated_at=? WHERE id=?').run(s.name ?? cur.name, s.body ?? cur.body, s.description ?? cur.description ?? '', now(), cur.id);
  return c.json({ skill: toSkill(db.prepare('SELECT * FROM skills WHERE id=?').get(cur.id)) });
});

configApi.delete('/skills/:id', (c) => {
  const cur = ownSkill(c.get('user').id, c.req.param('id'));
  if (!cur) return c.json({ error: 'not found' }, 404);
  db.prepare('DELETE FROM skills WHERE id=?').run(cur.id);
  return c.json({ ok: true });
});

// ---------- memory maintenance ----------

/** Run consolidation now instead of waiting for the idle window. */
configApi.post('/bots/:id/memories/consolidate', async (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  try {
    return c.json(await consolidateBot(b.id));
  } catch (e: any) {
    return c.json({ error: e?.message ?? String(e) }, 502);
  }
});

/** Compact the stored history now (inside the bot's queue). `force` compacts even under the threshold. */
configApi.post('/bots/:id/compact', async (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const force = c.req.query('force') === '1';
  const before = loadHistory(b.id).length;
  const after = await runInBotQueue(b.id, async () => (await maybeCompact(b.id, loadHistory(b.id), { force })).length);
  return c.json({ itemsBefore: before, itemsAfter: after, compacted: after !== before });
});

// ---------- library: files under BOX_ROOT/files/<botId> on the bot's computer ----------

const LIB_ROOT = `${BOX_ROOT}/files`;

function safeRel(p: string | undefined): string | null {
  const rel = (p ?? '').replace(/^\/+|\/+$/g, '');
  if (!rel) return '';
  if (rel.split('/').some((s) => !s || s === '.' || s === '..') || /[\0\n\r]/.test(rel)) return null;
  return rel;
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Parse `ls -la --time-style=+%s` output. */
export function parseLs(out: string): LibraryFile[] {
  const files: LibraryFile[] = [];
  for (const line of out.split('\n')) {
    const m = line.match(/^([-dlcbps])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    let name = m[4];
    if (m[1] === 'l') name = name.replace(/ -> .*$/, '');
    if (name === '.' || name === '..') continue;
    files.push({ name, size: Number(m[2]), modifiedAt: Number(m[3]) * 1000, isDir: m[1] === 'd' });
  }
  return files.sort((a, b) => Number(b.isDir) - Number(a.isDir) || b.modifiedAt - a.modifiedAt);
}

/** The bot's computer id if it is awake (or `wake` is set), plus the bot's leased screen if it has one. */
async function boxFor(userId: string, botId: string, wake: boolean): Promise<{ computerId: string; screenId: string } | null> {
  const comp = botComputerState(userId, botId);
  let computerId: string | null = comp?.status === 'running' ? comp.orgoId : null;
  if (!computerId && wake) computerId = await ensureBotComputer(userId, botId);
  if (!computerId) return null;
  return { computerId, screenId: 'default' };
}

configApi.get('/bots/:id/files', async (c) => {
  const user = c.get('user');
  const b = ownBot(user.id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const rel = safeRel(c.req.query('path'));
  if (rel === null) return c.json({ error: 'bad path' }, 400);
  try {
    const box = await boxFor(user.id, b.id, c.req.query('wake') === '1');
    if (!box) return c.json({ status: 'asleep', path: rel, files: [] });
    const dir = `${LIB_ROOT}/${b.id}${rel ? `/${rel}` : ''}`;
    const r = await orgo.bash(box.computerId, box.screenId, `mkdir -p ${shq(`${LIB_ROOT}/${b.id}`)} && ls -la --time-style=+%s ${shq(dir)} 2>&1`, 30);
    if (r.exit_code !== 0) return c.json({ status: 'error', path: rel, files: [], error: (r.output ?? '').slice(0, 300) });
    return c.json({ status: 'ok', path: rel, files: parseLs(r.output ?? '') });
  } catch (e: any) {
    return c.json({ status: 'error', path: rel, files: [], error: String(e?.message ?? e).slice(0, 300) });
  }
});

configApi.post('/bots/:id/files/download', async (c) => {
  const user = c.get('user');
  const b = ownBot(user.id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const { path } = await c.req.json<{ path: string }>().catch(() => ({ path: '' }));
  const rel = safeRel(path);
  if (!rel) return c.json({ error: 'bad path' }, 400);
  try {
    const box = await boxFor(user.id, b.id, true);
    if (!box) return c.json({ error: 'computer unavailable' }, 409);
    const r: any = await orgo.exportFile(box.computerId, `${LIB_ROOT}/${b.id}/${rel}`);
    const url = r?.url ?? r?.file?.url ?? r?.download_url;
    if (!url) return c.json({ error: 'export returned no link' }, 502);
    return c.json({ url });
  } catch (e: any) {
    return c.json({ error: String(e?.message ?? e).slice(0, 300) }, 502);
  }
});

// ---------- computer: screens, reset, hibernation ----------

configApi.get('/computer/details', (c) => {
  const userId = c.get('user').id;
  const computers = db.prepare('SELECT bot_id, orgo_id, status, error, updated_at FROM bot_computers WHERE user_id=? ORDER BY updated_at DESC').all(userId) as any[];
  const legacy = db.prepare('SELECT status, error FROM computers WHERE user_id=?').get(userId) as any;
  return c.json({
    computer: computerState(userId),
    computers: computers.map((item) => ({ botId: item.bot_id, orgoId: item.orgo_id, status: item.status, error: item.error, updatedAt: item.updated_at })),
    capacity: {
      maxBotComputers: env.orgoMaxBotComputers,
      allocatedBotComputers: computers.filter((item) => !!item.orgo_id).length,
      note: 'This is an application safety cap, not a price quote or a guarantee of Orgo workspace capacity. Check your Orgo plan and billing before increasing it.',
    },
    legacySharedComputer: legacy ? { status: legacy.status, preserved: true } : null,
    hibernation: { idleMinutes: idleConfig.idleMin, viewers: viewerCountForUser(userId), dryRun: idleConfig.dryRun },
  });
});

/** Give a bot a clean screen: close its windows (default screen) or destroy its extra screen so a fresh one is made next time. */
configApi.post('/bots/:id/screen/reset', async (c) => {
  const user = c.get('user');
  const b = ownBot(user.id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const comp = botComputerState(user.id, b.id);
  if (!comp?.orgoId || comp.status !== 'running') return c.json({ error: 'Wake this Bot computer first' }, 409);
  if (viewerCount(b.id) > 0) return c.json({ error: 'Close this Bot desktop viewer before resetting its browser.' }, 409);
  if (isBotStopping(b.id)) return c.json({ error: 'This Bot is already stopping.' }, 409);
  try {
    await stopBotAndWait(b.id, () => terminateBotBrowser(user.id, b.id, true));
    console.log(`[computer] reset default display for bot ${b.id}`);
    hub.emit(user.id, { type: 'computer', state: computerState(user.id) });
    return c.json({ ok: true, screenId: 'default' });
  } catch (e: any) {
    return c.json({ error: String(e?.message ?? e).slice(0, 300) }, 502);
  } finally {
    resumeBot(b.id);
  }
});

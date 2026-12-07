import { Hono } from 'hono';
import { botSandboxWorkspace } from './docker-sandbox.js';
import { listLocalLibraryFiles, readLocalLibraryFile, safeLibraryRelativePath } from './local-library.js';
import { db, now } from './db.js';
import { env } from './env.js';
import './db-config.js';
import { newId } from './lib/ids.js';
import { hub } from './lib/hub.js';
import { findOwnedBot } from './lib/ownership.js';
import { requireUser, type AuthVars } from './lib/auth.js';
import { allLive, listRoutines, listTasks } from './store.js';
import { BOX_ROOT, botComputerState, computerState, ensureBotComputer, terminateBotBrowser } from './computer.js';
import { orgo } from './orgo.js';
import { isBotStopping, resumeBot, runInBotQueue, stopBotAndWait } from './agent/loop.js';
import { consolidateBot, historySize, maybeCompact, memoryConfig } from './agent/memory.js';
import { idleConfig, viewerCount, viewerCountForUser } from './idle.js';
import { loadHistory } from './store.js';
import type { LibraryFile, Memory, Skill } from './types.js';
import { modelProviderPublic, saveModelProvider, testModelProvider, testModelProviderKey, addModelProviderKey, listModelProviderKeys, removeModelProviderKey, setModelProviderKeyEnabled, isModelProviderId, type ModelProviderId } from './model-providers.js';
import { beginUpdate, checkForUpdate } from './update.js';

/**
 * Bot settings, skills, library, computer controls and memory maintenance.
 * Mounted next to routes.ts in index.ts; every path here needs a signed-in user.
 */
export const configApi = new Hono<AuthVars>();

// No config endpoint is public; protect every current and future route by default.
configApi.use('*', requireUser);

const ownBot = findOwnedBot;

const toMemory = (m: any): Memory => ({ id: m.id, botId: m.bot_id, text: m.text, createdAt: m.created_at, source: m.source === 'learned' ? 'learned' : 'chat' });
const toSkill = (s: any): Skill => ({ id: s.id, botId: s.bot_id, name: s.name, description: s.description ?? '', body: s.body, createdAt: s.created_at, updatedAt: s.updated_at ?? s.created_at });
const listSkills = (botId: string) => (db.prepare('SELECT * FROM skills WHERE bot_id=? ORDER BY created_at ASC').all(botId) as any[]).map(toSkill);


// ---------- local runtime diagnostics ----------

configApi.get('/diagnostics', async (c) => {
  const checks: { name: string; status: 'ok' | 'warning' | 'error'; detail: string }[] = [];
  try {
    const integrity = db.pragma('quick_check') as any[];
    checks.push({ name: 'Local database', status: integrity[0]?.quick_check === 'ok' ? 'ok' : 'error', detail: integrity[0]?.quick_check ?? 'No integrity result' });
  } catch (e: any) {
    checks.push({ name: 'Local database', status: 'error', detail: String(e?.message ?? e).slice(0, 160) });
  }
  const selected = modelProviderPublic(c.get('user').id);
  if (selected.provider === 'ollama') {
    try {
      const base = new URL(env.modelBaseUrl);
      base.pathname = '/api/tags'; base.search = '';
      const response = await fetch(base, { signal: AbortSignal.timeout(2500) });
      if (!response.ok) checks.push({ name: 'Ollama', status: 'error', detail: `Ollama returned HTTP ${response.status}` });
      else {
        const payload = await response.json() as { models?: { name?: string }[] };
        const names = (payload.models ?? []).map((m) => m.name).filter(Boolean) as string[];
        const found = names.some((name) => name === selected.model || name.startsWith(`${selected.model}:`));
        checks.push({ name: 'Ollama', status: 'ok', detail: `Connected · ${names.length} model(s) installed` });
        checks.push({ name: 'Selected model', status: found ? 'ok' : 'warning', detail: found ? selected.model : `${selected.model} not found in Ollama's installed models` });
      }
    } catch (e: any) {
      checks.push({ name: 'Ollama', status: 'error', detail: e?.name === 'TimeoutError' ? 'Timed out after 2.5 seconds' : 'Could not reach the configured Ollama server' });
    }
  } else {
    checks.push({ name: 'Model provider', status: selected.keyConfigured ? 'ok' : 'error', detail: selected.keyConfigured ? `${selected.provider} configured · ${selected.model}` : 'Selected provider has no saved API key' });
  }
  checks.push({ name: 'Connected apps', status: env.composioKey ? 'ok' : 'warning', detail: env.composioKey ? 'Composio is configured' : 'Composio is optional; connected-app features are unavailable' });
  checks.push({ name: 'Cloud Bot computers', status: env.orgoKey ? 'ok' : 'warning', detail: env.orgoKey ? 'Orgo is configured' : 'Orgo is optional; cloud Bot computers are unavailable' });
  return c.json({ checkedAt: now(), checks });
});

// ---------- encrypted model provider settings ----------

configApi.get('/model-provider', (c) => c.json(modelProviderPublic(c.get('user').id)));
configApi.post('/model-provider/keys', async (c) => {
  const body = await c.req.json().catch(() => ({})) as any;
  try {
    if (!isModelProviderId(body.provider)) return c.json({ error: 'Choose a supported provider' }, 400);
    const key = addModelProviderKey(c.get('user').id, body.provider, String(body.model ?? ''), String(body.apiKey ?? ''), String(body.accountId ?? ''));
    return c.json({ key, savedKeys: listModelProviderKeys(c.get('user').id) }, 201);
  } catch (e: any) { return c.json({ error: e?.message ?? 'Could not add provider key' }, 400); }
});
configApi.post('/model-provider/keys/:id/test', async (c) => {
  try { return c.json(await testModelProviderKey(c.get('user').id, c.req.param('id'))); }
  catch (e: any) { return c.json({ error: e?.message ?? 'Provider test failed' }, 502); }
});
configApi.delete('/model-provider/keys/:id', (c) => {
  const ok = removeModelProviderKey(c.get('user').id, c.req.param('id'));
  return ok ? c.json({ ok: true }) : c.json({ error: 'Provider key not found' }, 404);
});
configApi.patch('/model-provider/keys/:id', async (c) => {
  const body = await c.req.json().catch(() => ({})) as any;
  if (typeof body.enabled !== 'boolean') return c.json({ error: 'enabled must be true or false' }, 400);
  const ok = setModelProviderKeyEnabled(c.get('user').id, c.req.param('id'), body.enabled);
  return ok ? c.json({ ok: true, savedKeys: listModelProviderKeys(c.get('user').id) }) : c.json({ error: 'Provider key not found' }, 404);
});
configApi.put('/model-provider', async (c) => {
  const body = await c.req.json().catch(() => ({})) as any;
  if (!isModelProviderId(body.provider)) return c.json({ error: 'Choose a supported provider' }, 400);
  try {
    saveModelProvider(c.get('user').id, body.provider as ModelProviderId, String(body.model ?? ''), typeof body.apiKey === 'string' ? body.apiKey : undefined, body.clearKey === true, String(body.accountId ?? ''));
    return c.json(modelProviderPublic(c.get('user').id));
  } catch (e: any) { return c.json({ error: e?.message ?? 'Could not save provider settings' }, 400); }
});
configApi.post('/model-provider/test', async (c) => {
  try { return c.json(await testModelProvider(c.get('user').id)); }
  catch (e: any) { return c.json({ error: e?.message ?? 'Provider connection failed' }, 502); }
});


// ---------- verified Windows app updates ----------
configApi.get('/updates/check', async (c) => {
  try { return c.json(await checkForUpdate()); }
  catch (e: any) { return c.json({ error: e?.message ?? 'Could not check GitHub for updates' }, 502); }
});
configApi.post('/updates/install', async (c) => {
  const body = await c.req.json().catch(() => ({})) as any;
  const busyBots = allLive(c.get('user').id).filter((state) => state.isRunning || state.awaiting);
  if (busyBots.length) return c.json({ error: `Wait for ${busyBots.length} Bot task(s) to finish before updating. Your active work has not been interrupted.` }, 409);
  try {
    const latest = await checkForUpdate();
    if (!latest.updateAvailable) return c.json({ ok: true, upToDate: true, latestCommit: latest.latestCommit });
    if (body.commit !== latest.latestCommit) return c.json({ error: 'The GitHub version changed since the last check. Check for updates again.' }, 409);
    const result = beginUpdate(latest.latestCommit);
    return c.json({ ...result, latestCommit: latest.latestCommit });
  } catch (e: any) { return c.json({ error: e?.message ?? 'Could not start the update' }, 400); }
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



// ---------- portable Bot backup ----------
configApi.get('/bots/:id/export', (c) => {
  const b = ownBot(c.get('user').id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const rows = db.prepare('SELECT generation, seq, kind, body, created_at FROM rows WHERE bot_id=? ORDER BY generation ASC, seq ASC').all(b.id) as any[];
  const payload = {
    format: 'free-grok-bot-backup', version: 1, exportedAt: new Date().toISOString(),
    bot: { id: b.id, name: b.name, label: b.label, description: b.description, instructions: b.instructions, avatarShape: b.avatar_shape, avatarColor: b.avatar_color, mode: b.mode, effort: b.effort, isPrimary: Boolean(b.is_primary), pinned: Boolean(b.pinned) },
    conversations: rows.map((r) => ({ generation: r.generation, sequence: r.seq, kind: r.kind, body: JSON.parse(r.body), createdAt: r.created_at })),
    memories: db.prepare('SELECT text, created_at AS createdAt FROM memories WHERE bot_id=? ORDER BY created_at ASC').all(b.id),
    skills: db.prepare('SELECT name, description, body, created_at AS createdAt, updated_at AS updatedAt FROM skills WHERE bot_id=? ORDER BY created_at ASC').all(b.id),
    routines: db.prepare('SELECT name, prompt, schedule, timezone, enabled, created_at AS createdAt FROM routines WHERE bot_id=? ORDER BY created_at ASC').all(b.id),
    tasks: db.prepare('SELECT title, state, note, created_at AS createdAt, updated_at AS updatedAt FROM tasks WHERE bot_id=? ORDER BY created_at ASC').all(b.id),
  };
  const filename = `${String(b.name).replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48) || 'bot'}-backup.json`;
  c.header('Content-Disposition', `attachment; filename="${filename}"`);
  c.header('Cache-Control', 'no-store');
  return c.json(payload);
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

// ---------- library: files inside each Bot's isolated computer/workspace ----------

const LIB_ROOT = \`\${BOX_ROOT}/files\`;
const LOCAL_LIB_ROOT = '.free-grok-bot/files';
const safeRel = safeLibraryRelativePath;
const shq = (s: string) => \`'\${s.replace(/'/g, \`'\\\\''\`)}'\`;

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

async function boxFor(userId: string, botId: string, wake: boolean) {
  let comp = botComputerState(userId, botId);
  if ((!comp || comp.status !== 'running') && wake) {
    await ensureBotComputer(userId, botId);
    comp = botComputerState(userId, botId);
  }
  if (!comp || comp.status !== 'running') return null;
  if (comp.runtime === 'docker-sbx') return { runtime: 'docker-sbx' as const, computerId: null, screenId: 'default' };
  if (!comp.orgoId) return null;
  return { runtime: 'orgo' as const, computerId: comp.orgoId, screenId: 'default' };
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
    if (box.runtime === 'docker-sbx') {
      const root = \`\${botSandboxWorkspace(b.id)}/\${LOCAL_LIB_ROOT}\`;
      const files = await listLocalLibraryFiles(root, rel);
      return c.json({ status: 'ok', path: rel, files });
    }
    const dir = \`\${LIB_ROOT}/\${b.id}\${rel ? \`/\${rel}\` : ''}\`;
    const r = await orgo.bash(box.computerId!, box.screenId, \`mkdir -p \${shq(\`\${LIB_ROOT}/\${b.id}\`)} && ls -la --time-style=+%s \${shq(dir)} 2>&1\`, 30);
    if (r.exit_code !== 0) return c.json({ status: 'error', path: rel, files: [], error: (r.output ?? '').slice(0, 300) });
    return c.json({ status: 'ok', path: rel, files: parseLs(r.output ?? '') });
  } catch (e: any) {
    return c.json({ status: 'error', path: rel, files: [], error: String(e?.message ?? e).slice(0, 300) });
  }
});

configApi.get('/bots/:id/files/content', async (c) => {
  const user = c.get('user');
  const b = ownBot(user.id, c.req.param('id'));
  if (!b) return c.json({ error: 'not found' }, 404);
  const rel = safeRel(c.req.query('path'));
  if (!rel) return c.json({ error: 'bad path' }, 400);
  try {
    const box = await boxFor(user.id, b.id, true);
    if (!box) return c.json({ error: 'computer unavailable' }, 409);
    if (box.runtime === 'orgo') {
      const r: any = await orgo.exportFile(box.computerId!, \`\${LIB_ROOT}/\${b.id}/\${rel}\`);
      const url = r?.url ?? r?.file?.url ?? r?.download_url;
      if (!url) return c.json({ error: 'export returned no link' }, 502);
      return c.redirect(url, 302);
    }
    const root = \`\${botSandboxWorkspace(b.id)}/\${LOCAL_LIB_ROOT}\`;
    const data = await readLocalLibraryFile(root, rel);
    const filename = rel.split('/').at(-1)!.replace(/[\r\n"]/g, '_');
    return c.body(data, 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': \`attachment; filename="\${filename}"; filename*=UTF-8''\${encodeURIComponent(filename)}\`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
  } catch (e: any) {
    return c.json({ error: String(e?.message ?? e).slice(0, 300) }, 502);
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
    if (box.runtime === 'docker-sbx') {
      const url = \`/api/bots/\${encodeURIComponent(b.id)}/files/content?path=\${encodeURIComponent(rel)}\`;
      return c.json({ url });
    }
    const r: any = await orgo.exportFile(box.computerId!, \`\${LIB_ROOT}/\${b.id}/\${rel}\`);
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
  if (!comp || comp.status !== 'running') return c.json({ error: 'Wake this Bot computer first' }, 409);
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

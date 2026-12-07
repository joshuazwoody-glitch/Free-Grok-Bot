import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Reads TEAMMATES_<name>, falling back to the pre-rename GROKBOT_<name> so existing .env files keep working. */
export const appEnv = (name: string): string | undefined => process.env[`TEAMMATES_${name}`] ?? process.env[`GROKBOT_${name}`];

/** Default database file. Installs from before the rename keep using data/grokbot.db until it is renamed. */
function defaultDbPath(): string {
  const current = fileURLToPath(new URL('../../data/teammates.db', import.meta.url));
  const legacy = fileURLToPath(new URL('../../data/grokbot.db', import.meta.url));
  return !fs.existsSync(current) && fs.existsSync(legacy) ? legacy : current;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function localSessionSecret(): string {
  const path = fileURLToPath(new URL('../../data/session-secret', import.meta.url));
  fs.mkdirSync(new URL('../../data/', import.meta.url), { recursive: true });
  if (fs.existsSync(path)) return fs.readFileSync(path, 'utf8').trim();
  const secret = randomBytes(48).toString('hex');
  try {
    // Multiple test workers or server processes can initialize this module at once.
    // Create the secret atomically; if another process wins, read the file it created.
    fs.writeFileSync(path, secret, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    return secret;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return fs.readFileSync(path, 'utf8').trim();
  }
}
const modelProvider = process.env.MODEL_PROVIDER ?? (process.env.XAI_API_KEY ? 'xai' : process.env.GEMINI_API_KEY ? 'gemini' : 'ollama');
const modelBaseUrl = modelProvider === 'ollama'
  ? (process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434/v1')
  : modelProvider === 'gemini'
    ? (process.env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai/')
    : 'https://api.x.ai/v1';
const modelApiKey = modelProvider === 'ollama' ? 'ollama' : modelProvider === 'gemini' ? (process.env.GEMINI_API_KEY ?? '') : (process.env.XAI_API_KEY ?? '');
const modelName = modelProvider === 'ollama'
  ? (process.env.OLLAMA_MODEL ?? 'qwen3:4b')
  : modelProvider === 'gemini'
    ? (process.env.GEMINI_MODEL ?? 'gemini-2.5-flash')
    : (process.env.XAI_MODEL ?? 'grok-4.7');

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const isLoopbackUrl = (u: string) => {
  try { return LOOPBACK_HOSTS.has(new URL(u).hostname); } catch { return false; }
};

/** Interface to listen on. Loopback by default; set HOST=0.0.0.0 only behind auth (see SECURITY.md). */
const host = process.env.HOST ?? '127.0.0.1';
const serverUrl = process.env.SERVER_URL ?? `http://localhost:${process.env.PORT ?? 8787}`;

export const env = {
  port: Number(process.env.PORT ?? 8787),
  host,
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  /** Public URL of this server, used for OAuth callbacks. */
  serverUrl,
  modelProvider,
  modelBaseUrl,
  modelApiKey,
  modelName,
  xaiKey: process.env.XAI_API_KEY ?? '',
  xaiModel: process.env.XAI_MODEL ?? 'grok-4.7',
  composioKey: process.env.COMPOSIO_API_KEY ?? '',
  orgoKey: process.env.ORGO_API_KEY ?? '',
  /** Optional local Docker Sandboxes microVM for isolated per-Bot shell work. */
  botShellRuntime: process.env.BOT_SHELL_RUNTIME === 'orgo' ? 'orgo' : 'docker-sbx',
  sbxCliPath: process.env.SBX_CLI_PATH ?? 'sbx',
  /** Orgo workspace that holds every user's box. */
  orgoWorkspaceId: process.env.ORGO_WORKSPACE_ID ?? '',
  /** Orgo box size for new users. */
  orgoRamGb: Number(process.env.ORGO_RAM_GB ?? 8),
  orgoCpu: Number(process.env.ORGO_CPU ?? 2),
  /** Hard cap for Bot-owned Orgo computers per user; avoids silently consuming workspace capacity. */
  orgoMaxBotComputers: positiveInt(process.env.ORGO_MAX_BOT_COMPUTERS, 4),
  orgoResolution: process.env.ORGO_RESOLUTION ?? '1280x800x24',
  sessionSecret: process.env.SESSION_SECRET || localSessionSecret(),
  /**
   * Passwordless email sign-in for local testing. It lets anyone sign in as any email, so it only
   * turns on when the server listens on loopback and SERVER_URL is a localhost URL.
   */
  devLogin: process.env.DEV_LOGIN === '1' && LOOPBACK_HOSTS.has(host) && isLoopbackUrl(serverUrl),
  devLoginRequested: process.env.DEV_LOGIN === '1',
  /** Origins allowed to send state-changing requests and open the screen relay (the web app and this server). */
  trustedOrigins: [...new Set([process.env.APP_URL ?? 'http://localhost:5173', serverUrl].map((u) => { try { return new URL(u).origin; } catch { return ''; } }).filter(Boolean))],
  /**
   * Who may create an account: comma-separated emails and/or @domains. Unset means anyone, but only
   * while SERVER_URL is a localhost URL; a public server with no list accepts no new sign-ups, because
   * every account spends the owner's xAI, Orgo and Composio credits.
   */
  allowedEmails: (process.env.ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  openSignup: isLoopbackUrl(serverUrl),
  /** Mark cookies Secure when the server is reached over HTTPS. */
  secureCookies: serverUrl.startsWith('https://'),
  dbPath: process.env.DB_PATH ?? defaultDbPath(),
};

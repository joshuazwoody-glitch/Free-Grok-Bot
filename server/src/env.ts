import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

/** A persistent local-only session secret lets first launch work without hand-editing .env. */
function localSessionSecret(): string {
  const runtimeDir = path.resolve(process.cwd(), '.runtime');
  const secretPath = path.join(runtimeDir, 'session-secret');
  fs.mkdirSync(runtimeDir, { recursive: true });
  try {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 64) return existing;
  } catch { /* create it below */ }
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, secret, { encoding: 'utf8', mode: 0o600, flag: 'w' });
  try { fs.chmodSync(secretPath, 0o600); } catch { /* Windows ACLs are inherited from the private app folder. */ }
  return secret;
}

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
  appUrl: process.env.APP_URL ?? 'http://localhost:8787',
  /** Public URL of this server, used for OAuth callbacks. */
  serverUrl,
  /** Provider credentials are optional at boot; configure them from the in-app setup screen. */
  xaiKey: process.env.XAI_API_KEY ?? '',
  xaiModel: process.env.XAI_MODEL ?? 'grok-4.7',
  composioKey: process.env.COMPOSIO_API_KEY ?? '',
  orgoKey: process.env.ORGO_API_KEY ?? '',
  /** Orgo workspace holding each Bot's isolated computer. */
  orgoWorkspaceId: process.env.ORGO_WORKSPACE_ID ?? '',
  /** Orgo box size for new users. */
  orgoRamGb: Number(process.env.ORGO_RAM_GB ?? 8),
  orgoCpu: Number(process.env.ORGO_CPU ?? 2),
  /** Hard cap for Bot-owned Orgo computers per user; avoids silently consuming workspace capacity. */
  orgoMaxBotComputers: positiveInt(process.env.ORGO_MAX_BOT_COMPUTERS, 4),
  orgoResolution: process.env.ORGO_RESOLUTION ?? '1280x800x24',
  sessionSecret: process.env.SESSION_SECRET || localSessionSecret(),
  /**
   * Passwordless local sign-in is enabled by default only for a loopback-only installation.
   * It is disabled automatically if the server is configured to listen on a non-loopback host.
   * Set DEV_LOGIN=0 to require the configured Google/Composio sign-in flow instead.
   */
  devLogin: process.env.DEV_LOGIN !== '0' && LOOPBACK_HOSTS.has(host) && isLoopbackUrl(serverUrl),
  devLoginRequested: process.env.DEV_LOGIN !== '0',
  /** Origins allowed to send state-changing requests and open the screen relay (the web app and this server). */
  trustedOrigins: [...new Set([process.env.APP_URL ?? 'http://localhost:8787', serverUrl].map((u) => { try { return new URL(u).origin; } catch { return ''; } }).filter(Boolean))],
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

import { execFile as nodeExecFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { env } from './env.js';

const execFile = promisify(nodeExecFile);
const SAFE_BOT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function dockerSandboxName(botId: string): string {
  if (!SAFE_BOT_ID.test(botId)) throw new Error('Invalid Bot ID for local sandbox');
  const safe = botId.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const suffix = createHash('sha256').update(botId).digest('hex').slice(0, 12);
  return `fgb-${safe.slice(0, 42)}-${suffix}`;
}

export function botSandboxWorkspace(botId: string, root = path.resolve(path.dirname(env.dbPath), 'bot-workspaces')): string {
  if (!SAFE_BOT_ID.test(botId)) throw new Error('Invalid Bot ID for local sandbox workspace');
  const base = path.resolve(root);
  const workspace = path.resolve(base, botId);
  if (!workspace.startsWith(base + path.sep)) throw new Error('Invalid Bot workspace path');
  return workspace;
}

type CommandResult = { stdout: string; stderr: string };
type Runner = (file: string, args: string[], options: { timeout: number; maxBuffer: number; windowsHide: boolean }) => Promise<CommandResult>;

function dockerSandboxErrorMessage(error: any, cliPath: string): string {
  const message = String(error?.message ?? error ?? 'Docker Sandboxes command failed');
  if (error?.code === 'ENOENT' || /spawn .* ENOENT/i.test(message)) {
    return `Docker Sandboxes CLI "${cliPath}" was not found. Run installer.bat and choose the Docker Sandboxes setup option, or install Docker's sbx CLI and restart Free Grok Bot.`;
  }
  if (/not logged in|not authenticated|unauthori[sz]ed|login required|authentication required/i.test(message)) {
    return 'Docker Sandboxes is not signed in. Open a terminal and run: sbx login. Then restart Free Grok Bot.';
  }
  if (/policy.*(missing|not found|not initialized)|no network policy/i.test(message)) {
    return 'Docker Sandboxes has no network policy configured. Review the available policies with: sbx policy ls. Choose a policy deliberately, then retry.';
  }
  return message.slice(-6000);
}

const defaultRunner: Runner = async (file, args, options) => {
  try {
    const result = await execFile(file, args, { ...options, encoding: 'utf8' }) as { stdout: string; stderr: string };
    return { stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
  } catch (error: any) {
    const detail = [error?.stderr, error?.stdout, error?.message].filter(Boolean).join('\n').slice(-6000);
    const wrapped = new Error(detail || 'Docker Sandboxes command failed') as Error & { code?: number | string };
    wrapped.code = error?.code;
    throw wrapped;
  }
};

/**
 * Docker Sandboxes creates a real local microVM per Bot. Only that Bot's unique
 * workspace is bind-mounted; all other VM files, processes, Docker daemon and
 * network namespace remain inside its microVM.
 */
export function createDockerSandboxRuntime(runner: Runner = defaultRunner, workspaceRoot?: string) {
  const creating = new Map<string, Promise<void>>();
  const ready = new Set<string>();

  async function ensure(botId: string): Promise<{ name: string; workspace: string }> {
    const name = dockerSandboxName(botId);
    const workspace = botSandboxWorkspace(botId, workspaceRoot);
    await fs.mkdir(workspace, { recursive: true });
    if (ready.has(name)) return { name, workspace };
    let pending = creating.get(name);
    if (!pending) {
      pending = (async () => {
        try {
          await runner(env.sbxCliPath, ['--no-input', 'create', '--name', name, 'shell', workspace], {
            timeout: 180_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
          });
          ready.add(name);
        } catch (error: any) {
          // A previous server process may already have created this deterministic Bot sandbox.
          if (!/already exists|already created|name.*in use/i.test(String(error?.message ?? error))) throw error;
          await startExisting(name);
          ready.add(name);
        }
      })();
      creating.set(name, pending);
      pending.finally(() => creating.delete(name)).catch(() => {});
    }
    await pending;
    return { name, workspace };
  }

  async function startExisting(name: string): Promise<void> {
    try {
      await runner(env.sbxCliPath, ['--no-input', 'start', name], { timeout: 120_000, maxBuffer: 256 * 1024, windowsHide: true });
    } catch (error: any) {
      // Starting an already-running sandbox is harmless; other failures must be surfaced.
      if (!/already running|is running|not stopped/i.test(String(error?.message ?? error))) throw error;
    }
  }

  async function stop(botId: string): Promise<void> {
    const name = dockerSandboxName(botId);
    await creating.get(name)?.catch(() => {});
    try {
      await runner(env.sbxCliPath, ['--no-input', 'stop', name], { timeout: 60_000, maxBuffer: 256 * 1024, windowsHide: true });
    } catch (error: any) {
      if (!/not found|does not exist|no sandbox|already stopped/i.test(String(error?.message ?? error))) throw error;
    } finally {
      // A stopped sandbox is not ready for sbx exec; the next use must start it again.
      ready.delete(name);
    }
  }

  return {
    async run(botId: string, command: string, timeoutSeconds = 120): Promise<{ exit_code: number; output: string }> {
      if (typeof command !== 'string' || !command.trim()) throw new Error('A non-empty shell command is required');
      const timeout = Math.min(Math.max(Math.floor(timeoutSeconds), 1), 290) * 1000;
      let name: string;
      try {
        ({ name } = await ensure(botId));
      } catch (error: any) {
        return { exit_code: error?.code === 'ENOENT' ? 127 : 1, output: dockerSandboxErrorMessage(error, env.sbxCliPath) };
      }
      const args = ['--no-input', 'exec', '--no-progress', name, 'bash', '-lc', command];
      try {
        const result = await runner(env.sbxCliPath, args, {
          timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
        });
        return { exit_code: 0, output: [result.stdout, result.stderr].filter(Boolean).join('\n').slice(-20000) };
      } catch (error: any) {
        // Sandboxes can be stopped outside the app (or after a Windows sleep/reboot).
        // Recover once rather than leaving this Bot permanently broken until reinstall.
        if (/not running|stopped sandbox|sandbox.*stopped/i.test(String(error?.message ?? error))) {
          try {
            await startExisting(name);
            ready.add(name);
            const result = await runner(env.sbxCliPath, args, {
              timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
            });
            return { exit_code: 0, output: [result.stdout, result.stderr].filter(Boolean).join('\n').slice(-20000) };
          } catch (retryError: any) {
            error = retryError;
          }
        }
        const code = typeof error?.code === 'number' ? error.code : 1;
        return { exit_code: code, output: dockerSandboxErrorMessage(error, env.sbxCliPath).slice(-20000) };
      }
    },
    stop,
    async remove(botId: string): Promise<void> {
      const name = dockerSandboxName(botId);
      try { await stop(botId); } catch { /* stop may report already stopped */ }
      try {
        await runner(env.sbxCliPath, ['--no-input', 'rm', '--force', name], { timeout: 60_000, maxBuffer: 256 * 1024, windowsHide: true });
      } catch (error: any) {
        if (!/not found|does not exist|no sandbox/i.test(String(error?.message ?? error))) throw error;
      } finally {
        ready.delete(name);
      }
    },
  };
}

const runtime = createDockerSandboxRuntime();
export const runInBotSandbox = runtime.run;
export const stopBotSandbox = runtime.stop;
export const removeBotSandbox = runtime.remove;

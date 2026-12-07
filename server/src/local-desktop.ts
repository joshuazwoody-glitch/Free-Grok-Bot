import { createHmac } from 'node:crypto';
import { env } from './env.js';
import { ensureBotSandbox, publishBotSandboxPort, runInBotSandbox } from './docker-sandbox.js';

const DESKTOP_PORT = 6080;
const validBotId = (botId: string) => /^[A-Za-z0-9_-]{1,128}$/.test(botId);

export interface LocalDesktopState {
  sandboxName: string;
  hostPort: number;
  password: string;
}

export interface SandboxDesktopAdapter {
  ensureBotSandbox(botId: string): Promise<{ name: string; workspace: string }>;
  publishPort(botId: string, sandboxPort: number): Promise<number>;
  run(botId: string, command: string, timeoutSeconds?: number): Promise<{ exit_code: number; output: string }>;
}

export function localDesktopPassword(botId: string, secret = env.sessionSecret): string {
  if (!validBotId(botId)) throw new Error('Invalid Bot ID for local desktop');
  // x11vnc's classic VNC challenge-response uses the first eight password bytes.
  return createHmac('sha256', secret).update('free-grok-bot:vnc:').update(botId).digest('base64url').slice(0, 8);
}

function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

export function createLocalDesktopRuntime(adapter: SandboxDesktopAdapter) {
  const inflight = new Map<string, Promise<LocalDesktopState>>();

  async function ensure(botId: string): Promise<LocalDesktopState> {
    if (!validBotId(botId)) throw new Error('Invalid Bot ID for local desktop');
    const existing = inflight.get(botId);
    if (existing) return existing;
    const pending = (async () => {
      const sandbox = await adapter.ensureBotSandbox(botId);
      const password = localDesktopPassword(botId);
      const install = [
        'set -e',
        'if ! command -v Xvfb >/dev/null 2>&1 || ! command -v x11vnc >/dev/null 2>&1 || ! command -v websockify >/dev/null 2>&1 || ! command -v xdotool >/dev/null 2>&1 || ! command -v scrot >/dev/null 2>&1 || ! command -v chromium >/dev/null 2>&1; then',
        '  if ! command -v apt-get >/dev/null 2>&1; then echo "This Docker Sandbox image does not provide apt-get; cannot install the local desktop packages."; exit 42; fi',
        '  sudo apt-get update',
        '  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y xvfb xfce4 x11vnc websockify xdotool scrot dbus-x11 chromium',
        'fi',
        'command -v Xvfb >/dev/null && command -v x11vnc >/dev/null && command -v websockify >/dev/null && command -v xdotool >/dev/null && command -v scrot && command -v chromium',
      ].join('\n');
      const installed = await adapter.run(botId, install, 290);
      if (installed.exit_code !== 0) throw new Error(`Could not install local desktop packages in sandbox ${sandbox.name}: ${installed.output.slice(-4000)}`);

      const start = [
        'set -e',
        'mkdir -p "$HOME/.config/free-grok-bot" /tmp/free-grok-bot',
        'if ! pgrep -f "^Xvfb :99 " >/dev/null; then nohup Xvfb :99 -screen 0 1280x800x24 -ac > /tmp/free-grok-bot/xvfb.log 2>&1 < /dev/null & fi',
        'for i in $(seq 1 30); do [ -S /tmp/.X11-unix/X99 ] && break; sleep 1; done',
        '[ -S /tmp/.X11-unix/X99 ] || { echo "Xvfb display :99 did not start"; exit 43; }',
        'if ! pgrep -x xfce4-session >/dev/null; then nohup env DISPLAY=:99 dbus-launch --exit-with-session startxfce4 > /tmp/free-grok-bot/xfce.log 2>&1 < /dev/null & fi',
        `x11vnc -storepasswd ${shellQuote(password)} "$HOME/.config/free-grok-bot/vnc.pass" >/dev/null`,
        'chmod 600 "$HOME/.config/free-grok-bot/vnc.pass"',
        'if ! pgrep -x x11vnc >/dev/null; then nohup x11vnc -display :99 -rfbauth "$HOME/.config/free-grok-bot/vnc.pass" -rfbport 5900 -forever -shared -listen 0.0.0.0 -noxdamage -repeat > /tmp/free-grok-bot/x11vnc.log 2>&1 < /dev/null & fi',
        'if ! (echo > /dev/tcp/127.0.0.1/6080) >/dev/null 2>&1; then nohup websockify 0.0.0.0:6080 127.0.0.1:5900 > /tmp/free-grok-bot/websockify.log 2>&1 < /dev/null & fi',
        'for i in $(seq 1 20); do (echo > /dev/tcp/127.0.0.1/6080) >/dev/null 2>&1 && break; sleep 1; done',
        '(echo > /dev/tcp/127.0.0.1/6080) >/dev/null 2>&1 || { tail -40 /tmp/free-grok-bot/websockify.log; exit 44; }',
      ].join('\n');
      const started = await adapter.run(botId, start, 90);
      if (started.exit_code !== 0) throw new Error(`Could not start the local desktop in sandbox ${sandbox.name}: ${started.output.slice(-4000)}`);
      const hostPort = await adapter.publishPort(botId, DESKTOP_PORT);
      return { sandboxName: sandbox.name, hostPort, password };
    })();
    inflight.set(botId, pending);
    pending.finally(() => inflight.delete(botId)).catch(() => {});
    return pending;
  }

  return { ensure };
}

const runtime = createLocalDesktopRuntime({
  ensureBotSandbox,
  publishPort: publishBotSandboxPort,
  run: runInBotSandbox,
});

export const ensureLocalBotDesktop = runtime.ensure;
export const localDesktopWebSocketUrl = (hostPort: number) => {
  if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) throw new Error('Invalid local desktop port');
  return `ws://127.0.0.1:${hostPort}`;
};

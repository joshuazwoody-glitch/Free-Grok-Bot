import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDesktopRuntime, localDesktopPassword, localDesktopWebSocketUrl } from './local-desktop.js';

test('derives a unique, stable VNC password per Bot and rejects invalid IDs', () => {
  const a = localDesktopPassword('bot-alpha', 'test-secret');
  const again = localDesktopPassword('bot-alpha', 'test-secret');
  const b = localDesktopPassword('bot-beta', 'test-secret');
  assert.equal(a, again);
  assert.match(a, /^[A-Za-z0-9_-]{8}$/);
  assert.notEqual(a, b);
  assert.throws(() => localDesktopPassword('../escape', 'test-secret'), /Invalid Bot ID/);
});

test('provisions one isolated desktop and publishes only its websocket port', async () => {
  const calls: { type: string; botId?: string; command?: string; port?: number }[] = [];
  const runtime = createLocalDesktopRuntime({
    async ensureBotSandbox(botId) {
      calls.push({ type: 'ensure', botId });
      return { name: 'fgb-' + botId, workspace: '/tmp/' + botId };
    },
    async run(botId, command) {
      calls.push({ type: 'run', botId, command });
      return { exit_code: 0, output: 'ok' };
    },
    async publishPort(botId, port) {
      calls.push({ type: 'publish', botId, port });
      return 43123;
    },
  });
  const [a, b] = await Promise.all([runtime.ensure('bot-alpha'), runtime.ensure('bot-alpha')]);
  assert.deepEqual(a, b);
  assert.equal(a.sandboxName, 'fgb-bot-alpha');
  assert.equal(a.hostPort, 43123);
  assert.match(a.password, /^[A-Za-z0-9_-]{8}$/);
  assert.equal(calls.filter((call) => call.type === 'ensure').length, 1);
  assert.equal(calls.filter((call) => call.type === 'run').length, 2);
  assert.equal(calls.filter((call) => call.type === 'publish').length, 1);
  const install = calls.find((call) => call.type === 'run')?.command ?? '';
  assert.match(install, /xvfb xfce4 x11vnc websockify xdotool scrot dbus-x11/);
  const start = calls.filter((call) => call.type === 'run')[1].command ?? '';
  assert.match(start, /Xvfb :99/);
  assert.match(start, /x11vnc/);
  assert.match(start, /websockify 0\.0\.0\.0:6080 127\.0\.0\.1:5900/);
});

test('does not publish or report a desktop if bootstrap fails', async () => {
  let published = false;
  const runtime = createLocalDesktopRuntime({
    async ensureBotSandbox() { return { name: 'fgb-fail', workspace: '/tmp/fail' }; },
    async run() { return { exit_code: 42, output: 'apt-get unavailable' }; },
    async publishPort() { published = true; return 43123; },
  });
  await assert.rejects(runtime.ensure('bot-fail'), /apt-get unavailable/);
  assert.equal(published, false);
});

test('local websocket URLs are loopback-only and validate port values', () => {
  assert.equal(localDesktopWebSocketUrl(43123), 'ws://127.0.0.1:43123');
  assert.throws(() => localDesktopWebSocketUrl(0), /Invalid local desktop port/);
  assert.throws(() => localDesktopWebSocketUrl(65536), /Invalid local desktop port/);
});

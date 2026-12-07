import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { botSandboxWorkspace, createDockerSandboxRuntime, dockerSandboxName } from './docker-sandbox.js';

test('each Bot receives a deterministic, valid, distinct sandbox name', () => {
  const a = dockerSandboxName('bot_alpha_123');
  const b = dockerSandboxName('bot_beta_456');
  assert.match(a, /^[a-z0-9-]{2,63}$/);
  assert.notEqual(a, b);
  assert.throws(() => dockerSandboxName('../other-bot'), /Invalid Bot ID/);
});

test('workspace paths are isolated by Bot ID', () => {
  const root = path.join(os.tmpdir(), 'free-grok-bot-workspaces');
  const a = botSandboxWorkspace('bot_alpha', root);
  const b = botSandboxWorkspace('bot_beta', root);
  assert.notEqual(a, b);
  assert.ok(a.startsWith(root + path.sep));
  assert.throws(() => botSandboxWorkspace('../../escape', root), /Invalid Bot ID/);
});

test('creates a named microVM once and runs commands inside that Bot sandbox', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-test-'));
  const calls: { file: string; args: string[] }[] = [];
  const runner = async (file: string, args: string[]) => {
    calls.push({ file, args });
    return { stdout: args[1] === 'exec' ? 'isolated output' : 'created', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  const first = await runtime.run('bot_alpha', 'printf hello', 12);
  const second = await runtime.run('bot_alpha', 'printf again', 12);
  assert.equal(first.exit_code, 0);
  assert.match(first.output, /isolated output/);
  assert.equal(second.exit_code, 0);
  assert.equal(calls.filter((c) => c.args.includes('create')).length, 1);
  assert.equal(calls.filter((c) => c.args.includes('exec')).length, 2);
  assert.ok(calls.every((c) => c.file === 'sbx'));
  assert.ok(calls[0].args.includes(botSandboxWorkspace('bot_alpha', root)));
  assert.ok(calls[1].args.includes(dockerSandboxName('bot_alpha')));
  await fs.rm(root, { recursive: true, force: true });
});

test('does not pass command text through the host shell', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-args-'));
  const calls: string[][] = [];
  const runtime = createDockerSandboxRuntime(async (_file: string, args: string[]) => {
    calls.push(args);
    return { stdout: '', stderr: '' };
  }, root);
  const command = 'echo safe; printf "not host-expanded"';
  await runtime.run('bot_alpha', command);
  const execArgs = calls.find((args) => args.includes('exec'))!;
  assert.equal(execArgs.at(-1), command);
  await fs.rm(root, { recursive: true, force: true });
});


test('reports an actionable first-run error when the Docker Sandboxes CLI is missing', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-missing-'));
  const runtime = createDockerSandboxRuntime(async () => {
    const error: any = new Error('spawn sbx ENOENT');
    error.code = 'ENOENT';
    throw error;
  }, root);
  const result = await runtime.run('bot_missing_cli', 'printf hello');
  assert.equal(result.exit_code, 127);
  assert.match(result.output, /Docker Sandboxes CLI/);
  assert.match(result.output, /installer\.bat/);
  await fs.rm(root, { recursive: true, force: true });
});

test('reports a sign-in instruction when Docker Sandboxes authentication is missing', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-auth-'));
  const runtime = createDockerSandboxRuntime(async () => {
    throw new Error('not logged in: authentication required');
  }, root);
  const result = await runtime.run('bot_needs_login', 'printf hello');
  assert.equal(result.exit_code, 1);
  assert.match(result.output, /sbx login/);
  await fs.rm(root, { recursive: true, force: true });
});

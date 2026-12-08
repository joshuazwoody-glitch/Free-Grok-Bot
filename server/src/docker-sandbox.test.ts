import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { botSandboxWorkspace, createDockerSandboxRuntime, dockerSandboxName, parseSandboxPublishedPort } from './docker-sandbox.js';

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


test('wakes a stopped Bot sandbox through exec without unsupported start command', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-restart-'));
  const calls: string[][] = [];
  let created = false;
  const runner = async (_file: string, args: string[]) => {
    calls.push(args);
    if (args.includes('create')) {
      if (created) throw new Error('sandbox already exists');
      created = true;
    }
    return { stdout: '', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  assert.equal((await runtime.run('bot_restart', 'echo first')).exit_code, 0);
  await runtime.stop('bot_restart');
  assert.equal((await runtime.run('bot_restart', 'echo second')).exit_code, 0);
  assert.equal(calls.filter((args) => args.includes('create')).length, 2);
  assert.equal(calls.some((args) => args[0] === '--no-input' && args[1] === 'start'), false);
  assert.equal(calls.filter((args) => args.includes('exec')).length, 2);
  await fs.rm(root, { recursive: true, force: true });
});

test('removing a Bot sandbox invalidates its in-memory ready state', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-remove-'));
  const calls: string[][] = [];
  const runner = async (_file: string, args: string[]) => {
    calls.push(args);
    return { stdout: '', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  await runtime.run('bot_remove', 'echo before');
  await runtime.remove('bot_remove');
  assert.ok(calls.some((args) => args[1] === 'rm' && args.includes('--force')));
  assert.equal((await runtime.run('bot_remove', 'echo after')).exit_code, 0);
  assert.equal(calls.filter((args) => args.includes('create')).length, 2);
  await fs.rm(root, { recursive: true, force: true });
});


test('parses only loopback-published Docker Sandbox desktop ports', () => {
  assert.equal(parseSandboxPublishedPort('127.0.0.1:43123->6080/tcp4', 6080), 43123);
  assert.equal(parseSandboxPublishedPort(JSON.stringify([{ host_ip: '127.0.0.1', host_port: 43210, sandbox_port: 6080, protocol: 'tcp' }]), 6080), 43210);
  assert.equal(parseSandboxPublishedPort(JSON.stringify([{ host_ip: '0.0.0.0', host_port: 43210, sandbox_port: 6080, protocol: 'tcp' }]), 6080), null);
  assert.equal(parseSandboxPublishedPort('127.0.0.1:43123->5900/tcp4', 6080), null);
});


test('reuses a loopback-only published desktop port', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-port-existing-'));
  const calls: string[][] = [];
  const runner = async (_file: string, args: string[]) => {
    calls.push(args);
    if (args.includes('port') && args.includes('ls')) {
      return { stdout: JSON.stringify([{ host_ip: '127.0.0.1', host_port: 44321, sandbox_port: 6080, protocol: 'tcp' }]), stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  assert.equal(await runtime.publishPort('bot_port_existing', 6080), 44321);
  assert.equal(calls.some((args) => args.includes('publish')), false);
  await fs.rm(root, { recursive: true, force: true });
});

test('publishes a missing desktop port and requires an explicit loopback mapping', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-port-new-'));
  const calls: string[][] = [];
  let published = false;
  const runner = async (_file: string, args: string[]) => {
    calls.push(args);
    if (args.includes('publish')) published = true;
    if (args.includes('port') && args.includes('ls')) {
      return { stdout: published ? JSON.stringify([{ host_ip: '127.0.0.1', host_port: 45555, sandbox_port: 6080, protocol: 'tcp' }]) : '[]', stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  assert.equal(await runtime.publishPort('bot_port_new', 6080), 45555);
  const publish = calls.find((args) => args.includes('publish'))!;
  assert.equal(publish.at(-1), '6080');
  await fs.rm(root, { recursive: true, force: true });
});

test('refuses to accept a desktop port bound to a non-loopback interface', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fgb-sbx-port-public-'));
  const runner = async (_file: string, args: string[]) => {
    if (args.includes('port') && args.includes('ls')) {
      return { stdout: JSON.stringify([{ host_ip: '0.0.0.0', host_port: 45556, sandbox_port: 6080, protocol: 'tcp' }]), stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };
  const runtime = createDockerSandboxRuntime(runner as any, root);
  await assert.rejects(runtime.publishPort('bot_port_public', 6080), /could not be read/);
  await fs.rm(root, { recursive: true, force: true });
});

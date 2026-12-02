import test from 'node:test';
import assert from 'node:assert/strict';
import { BotQueue } from './bot-queue.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

test('serializes work for one Bot while allowing other Bots to run', async () => {
  const q = new BotQueue();
  const gate = deferred<void>();
  const order: string[] = [];
  q.enqueue('a', async () => { order.push('a:start'); await gate.promise; order.push('a:end'); }, () => {});
  q.enqueue('a', async () => { order.push('a:second'); }, () => {});
  q.enqueue('b', async () => { order.push('b'); }, () => {});
  await Promise.resolve();
  assert.deepEqual(order, ['a:start', 'b']);
  gate.resolve(undefined);
  while (q.isBusy('a')) await new Promise((r) => setImmediate(r));
  assert.deepEqual(order, ['a:start', 'b', 'a:end', 'a:second']);
});

test('stopAndDrain aborts active work and skips queued work before resolving', async () => {
  const q = new BotQueue();
  const gate = deferred<void>();
  let stopCalled = false;
  let queuedRan = false;
  q.enqueue('a', async () => { await gate.promise; }, () => {});
  q.enqueue('a', async () => { queuedRan = true; }, () => {});
  const stopping = q.stopAndDrain('a', () => { stopCalled = true; });
  assert.equal(q.enqueue('a', async () => {}, () => {}), false);
  gate.resolve(undefined);
  await stopping;
  assert.equal(stopCalled, true);
  assert.equal(queuedRan, false);
  assert.equal(q.isBusy('a'), false);
  q.resume('a');
  assert.equal(q.enqueue('a', async () => {}, () => {}), true);
});

test('cancelQueued invalidates work that has not started', async () => {
  const q = new BotQueue();
  const gate = deferred<void>();
  let queuedRan = false;
  q.enqueue('a', async () => { await gate.promise; }, () => {});
  q.enqueue('a', async () => { queuedRan = true; }, () => {});
  q.cancelQueued('a');
  gate.resolve(undefined);
  while (q.isBusy('a')) await new Promise((r) => setImmediate(r));
  assert.equal(queuedRan, false);
});

test('run rejects queued maintenance work invalidated by stop', async () => {
  const q = new BotQueue();
  const gate = deferred<void>();
  q.enqueue('a', async () => { await gate.promise; }, () => {});
  const maintenance = q.run('a', async () => 'should not run');
  const stopping = q.stopAndDrain('a', () => {});
  gate.resolve(undefined);
  await stopping;
  await assert.rejects(maintenance, /cancelled before it started/);
});

test('stopAndDrain awaits process cleanup before releasing the drain barrier', async () => {
  const q = new BotQueue();
  const workGate = deferred<void>();
  const cleanupGate = deferred<void>();
  let cleanupStarted = false;
  let workStarted = false;
  let workFinished = false;
  q.enqueue('a', async () => { workStarted = true; await workGate.promise; workFinished = true; }, () => {});
  await Promise.resolve();
  assert.equal(workStarted, true);
  const stopping = q.stopAndDrain('a', async () => {
    cleanupStarted = true;
    await cleanupGate.promise;
  });
  await Promise.resolve();
  assert.equal(cleanupStarted, true);
  assert.equal(workFinished, false);
  let settled = false;
  void stopping.then(() => { settled = true; });
  cleanupGate.resolve(undefined);
  await Promise.resolve();
  assert.equal(settled, false);
  workGate.resolve(undefined);
  await stopping;
  assert.equal(workFinished, true);
  assert.equal(q.isBusy('a'), false);
});

test('stopAndDrain still waits for active work before reporting cleanup failure', async () => {
  const q = new BotQueue();
  const gate = deferred<void>();
  let workStarted = false;
  q.enqueue('a', async () => { workStarted = true; await gate.promise; }, () => {});
  await Promise.resolve();
  assert.equal(workStarted, true);
  const stopping = q.stopAndDrain('a', async () => { throw new Error('browser cleanup failed'); });
  let settled = false;
  const rejected = assert.rejects(stopping, /browser cleanup failed/).then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  gate.resolve(undefined);
  await rejected;
  assert.equal(q.isBusy('a'), false);
  assert.equal(q.isStopping('a'), true);
});

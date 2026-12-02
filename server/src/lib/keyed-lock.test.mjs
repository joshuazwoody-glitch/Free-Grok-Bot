import test from 'node:test';
import assert from 'node:assert/strict';
import { withKeyedLock } from './keyed-lock.js';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

test('serializes overlapping work for the same key', async () => {
  const gate = deferred<void>();
  const order: string[] = [];
  const first = withKeyedLock('user-a', async () => {
    order.push('first:start');
    await gate.promise;
    order.push('first:end');
  });
  const second = withKeyedLock('user-a', async () => { order.push('second'); });
  await Promise.resolve();
  assert.deepEqual(order, ['first:start']);
  gate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first:start', 'first:end', 'second']);
});

test('allows different keys to proceed concurrently', async () => {
  const gate = deferred<void>();
  let secondStarted = false;
  const first = withKeyedLock('user-a', () => gate.promise);
  const second = withKeyedLock('user-b', () => { secondStarted = true; });
  await second;
  assert.equal(secondStarted, true);
  gate.resolve();
  await first;
});

test('releases a key after a failed operation', async () => {
  await assert.rejects(withKeyedLock('user-a', () => { throw new Error('failed'); }), /failed/);
  assert.equal(await withKeyedLock('user-a', () => 'recovered'), 'recovered');
});

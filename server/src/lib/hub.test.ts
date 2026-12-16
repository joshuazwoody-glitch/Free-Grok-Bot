import assert from 'node:assert/strict';
import test from 'node:test';
import { Hub } from './hub.js';

const event = { type: 'ping' } as const;

test('fans events out to every subscriber for the same user', () => {
  const hub = new Hub();
  const receivedA: string[] = [];
  const receivedB: string[] = [];
  hub.subscribe('user-a', (ev) => receivedA.push(ev.type));
  hub.subscribe('user-a', (ev) => receivedB.push(ev.type));

  hub.emit('user-a', event);

  assert.deepEqual(receivedA, ['ping']);
  assert.deepEqual(receivedB, ['ping']);
});

test('does not deliver events across users', () => {
  const hub = new Hub();
  let calls = 0;
  hub.subscribe('user-a', () => calls++);

  hub.emit('user-b', event);

  assert.equal(calls, 0);
});

test('tracks online state until the final listener unsubscribes', () => {
  const hub = new Hub();
  const offA = hub.subscribe('user-a', () => {});
  const offB = hub.subscribe('user-a', () => {});
  assert.equal(hub.isOnline('user-a'), true);

  offA();
  assert.equal(hub.isOnline('user-a'), true);
  offB();
  assert.equal(hub.isOnline('user-a'), false);
});

test('unsubscribe is idempotent', () => {
  const hub = new Hub();
  let calls = 0;
  const off = hub.subscribe('user-a', () => calls++);

  off();
  off();
  hub.emit('user-a', event);

  assert.equal(calls, 0);
  assert.equal(hub.isOnline('user-a'), false);
});

test('a stale unsubscribe cannot remove a later listener set', () => {
  const hub = new Hub();
  const oldOff = hub.subscribe('user-a', () => {});
  oldOff();
  let calls = 0;
  hub.subscribe('user-a', () => calls++);

  oldOff();
  hub.emit('user-a', event);

  assert.equal(calls, 1);
  assert.equal(hub.isOnline('user-a'), true);
});

test('listeners added during emission start receiving on the next event', () => {
  const hub = new Hub();
  let addedCalls = 0;
  let added = false;
  hub.subscribe('user-a', () => {
    if (!added) {
      added = true;
      hub.subscribe('user-a', () => addedCalls++);
    }
  });

  hub.emit('user-a', event);
  assert.equal(addedCalls, 0);
  hub.emit('user-a', event);
  assert.equal(addedCalls, 1);
});

test('listeners removed during emission still finish the current snapshot', () => {
  const hub = new Hub();
  const received: string[] = [];
  let offSecond = () => {};
  hub.subscribe('user-a', () => {
    received.push('first');
    offSecond();
  });
  offSecond = hub.subscribe('user-a', () => received.push('second'));

  hub.emit('user-a', event);
  assert.deepEqual(received, ['first', 'second']);

  received.length = 0;
  hub.emit('user-a', event);
  assert.deepEqual(received, ['first']);
});

test('a throwing listener does not interrupt other listeners', () => {
  const hub = new Hub();
  let delivered = false;
  hub.subscribe('user-a', () => {
    throw new Error('disconnected client');
  });
  hub.subscribe('user-a', () => {
    delivered = true;
  });

  assert.doesNotThrow(() => hub.emit('user-a', event));
  assert.equal(delivered, true);
});

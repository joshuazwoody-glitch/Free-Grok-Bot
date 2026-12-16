import test from 'node:test';
import assert from 'node:assert/strict';
import { ByteQueue, WatchFilter, VNC_FORWARD_BUFFER_LIMIT, exceedsBufferedLimit } from './vnc-buffer.js';

test('ByteQueue assembles fragmented handshake reads in order', async () => {
  const queue = new ByteQueue(32);
  const read = queue.read(5);
  assert.equal(queue.push(Buffer.from([1, 2])), true);
  assert.equal(queue.push(Buffer.from([3, 4, 5])), true);
  assert.deepEqual(await read, Buffer.from([1, 2, 3, 4, 5]));
});

test('ByteQueue rejects an over-limit peer and releases buffered memory', async () => {
  const queue = new ByteQueue(8);
  assert.equal(queue.push(Buffer.alloc(6, 1)), true);
  assert.equal(queue.push(Buffer.alloc(3, 2)), false);
  await assert.rejects(queue.read(1), /exceeded 8 bytes/);
  assert.equal(queue.takeAll().length, 0);
  assert.equal(queue.push(Buffer.from([1])), false);
});

test('ByteQueue validates read sizes', async () => {
  const queue = new ByteQueue(8);
  await assert.rejects(queue.read(9), /Invalid VNC byte queue read length/);
});

test('WatchFilter drops fragmented keyboard, pointer, and clipboard input', () => {
  const filter = new WatchFilter(64);
  const key = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0]);
  const pointer = Buffer.from([5, 0, 0, 0, 0, 0]);
  const clipboard = Buffer.from([6, 0, 0, 0, 0, 0, 0, 0]);
  const update = Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(filter.feed(key.subarray(0, 3)).length, 0);
  assert.equal(filter.feed(key.subarray(3)).length, 0);
  assert.equal(filter.feed(pointer).length, 0);
  assert.equal(filter.feed(clipboard).length, 0);
  assert.deepEqual(filter.feed(update), update);
  assert.equal(filter.failed, false);
});

test('WatchFilter fails closed on oversized partial messages', () => {
  const filter = new WatchFilter(16);
  assert.equal(filter.feed(Buffer.from([6, 0, 0, 0, 0, 0, 0, 32])).length, 0);
  assert.equal(filter.feed(Buffer.alloc(9)).length, 0);
  assert.equal(filter.failed, true);
  assert.equal(filter.feed(Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0])).length, 0);
});

test('WatchFilter fails closed on unknown RFB client message types', () => {
  const filter = new WatchFilter();
  assert.equal(filter.feed(Buffer.from([255])).length, 0);
  assert.equal(filter.failed, true);
});

test('forwarding guard bounds slow-consumer WebSocket buffers', () => {
  assert.equal(exceedsBufferedLimit(0, VNC_FORWARD_BUFFER_LIMIT), false);
  assert.equal(exceedsBufferedLimit(VNC_FORWARD_BUFFER_LIMIT - 1, 1), false);
  assert.equal(exceedsBufferedLimit(VNC_FORWARD_BUFFER_LIMIT, 1), true);
  assert.equal(exceedsBufferedLimit(Number.NaN, 1), true);
  assert.equal(exceedsBufferedLimit(0, -1), true);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { startEvents } from './events.ts';

class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  readyState = FakeEventSource.CONNECTING;
  onopen = null;
  onmessage = null;
  onerror = null;
  closed = false;
  constructor(url, init) { this.url = url; this.init = init; }
  open() { this.readyState = FakeEventSource.OPEN; this.onopen?.(new Event('open')); }
  fail() { this.onerror?.(new Event('error')); }
  close() { this.closed = true; this.readyState = FakeEventSource.CLOSED; }
}

function harness() {
  const sources = [];
  const timers = [];
  const calls = { set: [], bots: 0, computer: 0, rows: [], routines: [], events: [] };
  const state = {
    selectedBotId: 'bot-1',
    set: (value) => calls.set.push(value),
    loadBots: async () => { calls.bots++; },
    loadComputer: async () => { calls.computer++; },
    loadRows: async (id) => { calls.rows.push(id); },
    loadRoutines: async (id) => { calls.routines.push(id); },
    handleEvent: (event) => calls.events.push(event),
  };
  const schedule = (callback, delay) => {
    const timer = { callback, delay, cancelled: false };
    timers.push(timer);
    return timer;
  };
  const cancel = (timer) => { timer.cancelled = true; };
  const stop = startEvents({
    createEventSource: (url, init) => {
      const source = new FakeEventSource(url, init);
      sources.push(source);
      return source;
    },
    getStore: () => state,
    schedule,
    cancel,
    closedState: FakeEventSource.CLOSED,
  });
  return { sources, timers, calls, stop };
}

test('uses one credentialed stream and resyncs once after a reconnect', () => {
  const h = harness();
  assert.equal(h.sources.length, 1);
  assert.equal(h.sources[0].url, '/api/events');
  assert.deepEqual(h.sources[0].init, { withCredentials: true });

  h.sources[0].open();
  h.sources[0].onmessage?.({ data: '{"type":"ping"}' });
  assert.deepEqual(h.calls.events, [{ type: 'ping' }]);
  assert.equal(h.calls.bots, 0);

  h.sources[0].readyState = FakeEventSource.CLOSED;
  h.sources[0].fail();
  assert.equal(h.timers.length, 1);
  h.timers[0].callback();
  assert.equal(h.sources.length, 2);
  h.sources[1].open();

  assert.equal(h.calls.bots, 1);
  assert.equal(h.calls.computer, 1);
  assert.deepEqual(h.calls.rows, ['bot-1']);
  assert.deepEqual(h.calls.routines, ['bot-1']);
  h.stop();
});

test('leaves transient CONNECTING failures to native EventSource retry', () => {
  const h = harness();
  h.sources[0].fail();
  assert.equal(h.calls.set[0].sseConnected, false);
  assert.equal(h.timers.length, 0);
  assert.equal(h.sources.length, 1);
  h.stop();
});

test('ignores callbacks from an obsolete source after a CLOSED retry', () => {
  const h = harness();
  const old = h.sources[0];
  old.readyState = FakeEventSource.CLOSED;
  old.fail();
  h.timers[0].callback();
  const current = h.sources[1];

  old.open();
  old.onmessage?.({ data: '{"type":"ping"}' });
  old.fail();
  assert.equal(h.calls.set.length, 0);
  assert.equal(h.calls.events.length, 0);
  assert.equal(h.timers.length, 1);

  current.open();
  assert.equal(h.calls.set.length, 1);
  h.stop();
});

test('cleanup closes the active source and cancels a pending retry', () => {
  const h = harness();
  const source = h.sources[0];
  source.readyState = FakeEventSource.CLOSED;
  source.fail();
  const timer = h.timers[0];

  h.stop();
  assert.equal(source.closed, true);
  assert.equal(timer.cancelled, true);
  timer.callback();
  assert.equal(h.sources.length, 1);
});

test('repeated cleanup is safe', () => {
  const h = harness();
  h.stop();
  h.stop();
  assert.equal(h.sources[0].closed, true);
});

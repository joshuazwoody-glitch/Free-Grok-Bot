import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProviderStreamCompleted, IncompleteProviderStreamError, isIncompleteProviderStreamError } from './provider-stream.js';

test('accepts terminal stop and tool-call stream states', () => {
  assert.equal(assertProviderStreamCompleted('stop'), undefined);
  assert.equal(assertProviderStreamCompleted('tool_calls'), undefined);
});

test('does not treat a stream without a terminal marker as a completed response', () => {
  assert.throws(() => assertProviderStreamCompleted(undefined), IncompleteProviderStreamError);
  assert.throws(() => assertProviderStreamCompleted(null), /without a terminal finish reason/);
  assert.throws(() => assertProviderStreamCompleted(''), /without a terminal finish reason/);
});

test('treats output-limit termination as incomplete so safe fallback can be attempted', () => {
  let error: unknown;
  try { assertProviderStreamCompleted('length'); } catch (caught) { error = caught; }
  assert.ok(error instanceof IncompleteProviderStreamError);
  assert.equal(isIncompleteProviderStreamError(error), true);
  assert.equal(isIncompleteProviderStreamError({ code: 'ERR_PROVIDER_STREAM_INCOMPLETE' }), true);
  assert.equal(isIncompleteProviderStreamError(new Error('other failure')), false);
});

test('does not reinterpret content filtering as a retryable incomplete stream', () => {
  assert.equal(assertProviderStreamCompleted('content_filter'), undefined);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBoundedInteger } from './query-params.js';

test('uses the fallback for missing and malformed values', () => {
  assert.equal(parseBoundedInteger(undefined, 200, 1, 500), 200);
  assert.equal(parseBoundedInteger('abc', 200, 1, 500), 200);
  assert.equal(parseBoundedInteger('1.5', 200, 1, 500), 200);
  assert.equal(parseBoundedInteger('9007199254740992', 200, 1, 500), 200);
});

test('clamps values to the inclusive bounds', () => {
  assert.equal(parseBoundedInteger('-4', 200, 1, 500), 1);
  assert.equal(parseBoundedInteger('0', 200, 1, 500), 1);
  assert.equal(parseBoundedInteger('501', 200, 1, 500), 500);
  assert.equal(parseBoundedInteger('25', 200, 1, 500), 25);
});

test('supports an undefined fallback for optional cursors', () => {
  assert.equal(parseBoundedInteger(undefined, undefined, 1, Number.MAX_SAFE_INTEGER), undefined);
  assert.equal(parseBoundedInteger('bad', undefined, 1, Number.MAX_SAFE_INTEGER), undefined);
  assert.equal(parseBoundedInteger('42', undefined, 1, Number.MAX_SAFE_INTEGER), 42);
});

test('rejects non-positive and unsafe optional cursor values instead of clamping them', async () => {
  const { parsePositiveSafeInteger } = await import('./query-params.js');
  assert.equal(parsePositiveSafeInteger(undefined), undefined);
  assert.equal(parsePositiveSafeInteger(''), undefined);
  assert.equal(parsePositiveSafeInteger('abc'), undefined);
  assert.equal(parsePositiveSafeInteger('1.5'), undefined);
  assert.equal(parsePositiveSafeInteger('-4'), undefined);
  assert.equal(parsePositiveSafeInteger('0'), undefined);
  assert.equal(parsePositiveSafeInteger('9007199254740992'), undefined);
  assert.equal(parsePositiveSafeInteger('42'), 42);
});

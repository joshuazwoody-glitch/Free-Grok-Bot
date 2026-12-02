import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedVncOrigin } from './vnc-origin.js';

const TRUSTED = ['https://app.example.test', 'http://localhost:5173'];

test('rejects missing Origin on cookie-authenticated WebSocket upgrades', () => {
  assert.equal(isAllowedVncOrigin(undefined, TRUSTED), false);
});
test('accepts an exact configured same-origin value', () => {
  assert.equal(isAllowedVncOrigin('https://app.example.test', TRUSTED), true);
});
test('accepts an explicitly configured separate frontend origin', () => {
  assert.equal(isAllowedVncOrigin('http://localhost:5173', TRUSTED), true);
});
test('rejects a same-host origin with an unconfigured scheme', () => {
  assert.equal(isAllowedVncOrigin('http://app.example.test', TRUSTED), false);
});
test('rejects a different untrusted origin', () => {
  assert.equal(isAllowedVncOrigin('https://attacker.example', TRUSTED), false);
});
test('rejects malformed and opaque origins', () => {
  assert.equal(isAllowedVncOrigin('null', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('not a url', TRUSTED), false);
});

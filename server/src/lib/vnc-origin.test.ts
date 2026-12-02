import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedVncOrigin } from './vnc-origin.js';

test('rejects missing Origin on cookie-authenticated WebSocket upgrades', () => {
  assert.equal(isAllowedVncOrigin(undefined, 'localhost:8787', []), false);
});

test('accepts the exact same host origin', () => {
  assert.equal(isAllowedVncOrigin('http://localhost:8787', 'localhost:8787', []), true);
});

test('accepts an explicitly configured trusted origin', () => {
  assert.equal(isAllowedVncOrigin('https://app.example.test', 'api.example.test', ['https://app.example.test']), true);
});

test('rejects a different untrusted origin', () => {
  assert.equal(isAllowedVncOrigin('https://attacker.example', 'app.example', ['https://trusted.example']), false);
});

test('rejects malformed and opaque origins', () => {
  assert.equal(isAllowedVncOrigin('null', 'app.example', []), false);
  assert.equal(isAllowedVncOrigin('not a url', 'app.example', []), false);
});

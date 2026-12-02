import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedVncOrigin } from './vnc-origin.js';

test('accepts an explicitly trusted origin', () => {
  assert.equal(isAllowedVncOrigin('https://app.example.com', 'proxy.example.com', ['https://app.example.com']), true);
});

test('accepts same-host origin independent of trusted-origin list', () => {
  assert.equal(isAllowedVncOrigin('http://localhost:8787', 'localhost:8787', []), true);
});

test('rejects missing and malformed origins', () => {
  assert.equal(isAllowedVncOrigin(undefined, 'localhost:8787', []), false);
  assert.equal(isAllowedVncOrigin('', 'localhost:8787', []), false);
  assert.equal(isAllowedVncOrigin('not a URL', 'localhost:8787', []), false);
});

test('rejects hostile, credential-bearing, and non-http origins', () => {
  assert.equal(isAllowedVncOrigin('https://attacker.example', 'app.example.com', ['https://app.example.com']), false);
  assert.equal(isAllowedVncOrigin('https://user@app.example.com', 'app.example.com', []), false);
  assert.equal(isAllowedVncOrigin('file://app.example.com', 'app.example.com', []), false);
  assert.equal(isAllowedVncOrigin('https://app.example.com/path', 'app.example.com', []), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedVncOrigin } from './vnc-origin.js';

const TRUSTED = ['https://app.example.com', 'http://localhost:5173'];

test('accepts an explicitly trusted origin', () => {
  assert.equal(isAllowedVncOrigin('https://app.example.com', 'proxy.example.com', TRUSTED), true);
});

test('rejects missing and malformed origins', () => {
  assert.equal(isAllowedVncOrigin(undefined, 'localhost:8787', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('', 'localhost:8787', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('not a URL', 'localhost:8787', TRUSTED), false);
});

test('rejects same-host origins that are not explicitly trusted', () => {
  assert.equal(isAllowedVncOrigin('http://app.example.com', 'app.example.com', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('http://localhost:8787', 'localhost:8787', TRUSTED), false);
});

test('rejects hostile, credential-bearing, and non-http origins', () => {
  assert.equal(isAllowedVncOrigin('https://attacker.example', 'app.example.com', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('https://user@app.example.com', 'app.example.com', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('file://app.example.com', 'app.example.com', TRUSTED), false);
  assert.equal(isAllowedVncOrigin('https://app.example.com/path', 'app.example.com', TRUSTED), false);
});

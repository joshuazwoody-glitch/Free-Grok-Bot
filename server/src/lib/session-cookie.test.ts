import assert from 'node:assert/strict';
import test from 'node:test';
import { readCookieValue } from './session-cookie.js';

test('reads a cookie among unrelated cookies and whitespace', () => {
  assert.equal(readCookieValue('theme=dark; teammates_session=abc123; other=yes', 'teammates_session'), 'abc123');
});

test('decodes percent-encoded cookie values', () => {
  assert.equal(readCookieValue('teammates_session=token%2Fwith%20spaces', 'teammates_session'), 'token/with spaces');
});

test('matches the complete cookie name', () => {
  assert.equal(readCookieValue('not_teammates_session=wrong', 'teammates_session'), undefined);
});

test('returns undefined for absent headers or cookies', () => {
  assert.equal(readCookieValue(undefined, 'teammates_session'), undefined);
  assert.equal(readCookieValue('theme=dark', 'teammates_session'), undefined);
});

test('does not throw for malformed percent-encoding', () => {
  assert.equal(readCookieValue('teammates_session=%E0%A4%A', 'teammates_session'), undefined);
});

test('uses the first matching cookie value', () => {
  assert.equal(readCookieValue('teammates_session=first; teammates_session=second', 'teammates_session'), 'first');
});

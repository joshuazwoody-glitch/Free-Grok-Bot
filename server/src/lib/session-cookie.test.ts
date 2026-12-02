import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionTokenFromCookieHeader } from './session-cookie.js';

const CURRENT = 'teammates_session';
const LEGACY = 'grokbot_session';

test('returns null when no session cookie exists', () => {
  assert.equal(sessionTokenFromCookieHeader('theme=dark', CURRENT, LEGACY), null);
  assert.equal(sessionTokenFromCookieHeader(undefined, CURRENT, LEGACY), null);
});

test('matches exact cookie names rather than prefixes', () => {
  assert.equal(sessionTokenFromCookieHeader('teammates_session_extra=wrong', CURRENT, LEGACY), null);
});

test('decodes a valid percent-encoded session token', () => {
  assert.equal(sessionTokenFromCookieHeader('teammates_session=abc%2Fdef', CURRENT, LEGACY), 'abc/def');
});

test('malformed percent encoding is rejected instead of throwing', () => {
  assert.equal(sessionTokenFromCookieHeader('teammates_session=%E0%A4%A', CURRENT, LEGACY), null);
});

test('current cookie takes precedence over legacy cookie', () => {
  assert.equal(sessionTokenFromCookieHeader('grokbot_session=old; teammates_session=new', CURRENT, LEGACY), 'new');
});

test('invalid current cookie does not fall back to a legacy session', () => {
  assert.equal(sessionTokenFromCookieHeader('teammates_session=%ZZ; grokbot_session=old', CURRENT, LEGACY), null);
});

test('uses the first duplicate value for a cookie name', () => {
  assert.equal(sessionTokenFromCookieHeader('teammates_session=first; teammates_session=second', CURRENT, LEGACY), 'first');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { cookieValueFromHeader, sessionTokenFromCookieHeader } from './session-cookie.js';

const CURRENT = 'teammates_session';
const LEGACY = 'grokbot_session';

test('returns null when no session cookie exists', () => {
  assert.equal(sessionTokenFromCookieHeader('theme=dark', CURRENT, LEGACY), null);
  assert.equal(sessionTokenFromCookieHeader(undefined, CURRENT, LEGACY), null);
});

test('matches exact cookie names rather than prefixes', () => {
  assert.equal(cookieValueFromHeader('teammates_session_extra=wrong', CURRENT), null);
});

test('decodes a valid percent-encoded session token', () => {
  assert.equal(cookieValueFromHeader('teammates_session=abc%2Fdef', CURRENT), 'abc/def');
});

test('malformed percent encoding is rejected instead of throwing', () => {
  assert.equal(cookieValueFromHeader('teammates_session=%E0%A4%A', CURRENT), null);
  assert.equal(sessionTokenFromCookieHeader('teammates_session=%ZZ; grokbot_session=old', CURRENT, LEGACY), null);
});

test('current cookie takes precedence over legacy cookie', () => {
  assert.equal(sessionTokenFromCookieHeader('grokbot_session=old; teammates_session=new', CURRENT, LEGACY), 'new');
});

test('legacy cookie remains supported when current cookie is absent', () => {
  assert.equal(sessionTokenFromCookieHeader('grokbot_session=old', CURRENT, LEGACY), 'old');
});

test('uses the first duplicate value for a cookie name', () => {
  assert.equal(cookieValueFromHeader('teammates_session=first; teammates_session=second', CURRENT), 'first');
});

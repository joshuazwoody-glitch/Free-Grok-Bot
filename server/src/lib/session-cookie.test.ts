import test from 'node:test';
import assert from 'node:assert/strict';
import { readCookieValue, readSessionCookie } from './session-cookie.js';

test('reads an exact cookie name amid other cookies', () => {
  assert.equal(readCookieValue('theme=dark; teammates_session=abc123; other=yes', 'teammates_session'), 'abc123');
  assert.equal(readCookieValue('not_teammates_session=wrong', 'teammates_session'), undefined);
});

test('decodes valid values and ignores malformed percent encoding', () => {
  assert.equal(readCookieValue('teammates_session=token%2Fwith%20spaces', 'teammates_session'), 'token/with spaces');
  assert.equal(readCookieValue('teammates_session=%E0%A4%A', 'teammates_session'), undefined);
});

test('uses current cookie before legacy and falls back when current is malformed', () => {
  assert.equal(readSessionCookie('grokbot_session=legacy; teammates_session=current', 'teammates_session', 'grokbot_session'), 'current');
  assert.equal(readSessionCookie('teammates_session=%E0%A4%A; grokbot_session=legacy', 'teammates_session', 'grokbot_session'), 'legacy');
});

test('does not treat absent headers or cookies as authenticated values', () => {
  assert.equal(readSessionCookie(undefined, 'teammates_session', 'grokbot_session'), undefined);
  assert.equal(readCookieValue('theme=dark', 'teammates_session'), undefined);
});

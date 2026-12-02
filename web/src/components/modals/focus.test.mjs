import assert from 'node:assert/strict';
import test from 'node:test';
import { getFocusWrapTarget } from './focus.ts';

test('wraps Shift+Tab from the first or outside element to the last', () => {
  assert.equal(getFocusWrapTarget(0, 3, true), 2);
  assert.equal(getFocusWrapTarget(-1, 3, true), 2);
});

test('wraps Tab from the last or outside element to the first', () => {
  assert.equal(getFocusWrapTarget(2, 3, false), 0);
  assert.equal(getFocusWrapTarget(-1, 3, false), 0);
});

test('leaves ordinary in-dialog tab movement to the browser', () => {
  assert.equal(getFocusWrapTarget(1, 3, true), null);
  assert.equal(getFocusWrapTarget(1, 3, false), null);
});

test('does not select a target when the dialog has no focusable children', () => {
  assert.equal(getFocusWrapTarget(-1, 0, true), null);
  assert.equal(getFocusWrapTarget(-1, 0, false), null);
});

test('keeps focus on the only child for either Tab direction', () => {
  assert.equal(getFocusWrapTarget(0, 1, true), 0);
  assert.equal(getFocusWrapTarget(0, 1, false), 0);
});

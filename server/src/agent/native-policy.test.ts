import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeToolDefaultMode, nativeToolDecision } from './native-policy.js';

test('known low-risk native tools do not require approval', () => {
  for (const name of [
    'computer_screenshot',
    'recall',
    'list_event_triggers',
    'list_routines',
    'list_subagents',
    'stay_silent', 'ask_user', 'request_app_connection', 'create_task', 'update_task',
  ]) {
    assert.equal(nativeToolDefaultMode(name), 'always_allow', name);
    assert.equal(nativeToolDecision(name), 'allow', name);
  }
});

test('computer control, shell, browser, and state-changing tools require approval', () => {
  for (const name of [
    'computer_click', 'computer_type', 'computer_key', 'computer_scroll',
    'computer_drag', 'open_browser', 'save_file', 'shell', 'remember',
    'create_routine', 'create_event_routine', 'set_checkins', 'update_routine',
    'delete_routine', 'send_to_bot',
    'spawn_subagent', 'message_subagent', 'stop_subagent', 'create_group',
    'post_to_group', 'save_skill',
  ]) {
    assert.equal(nativeToolDefaultMode(name), 'needs_approval', name);
    assert.equal(nativeToolDecision(name), 'ask', name);
  }
});

test('explicit per-user policy overrides the native default', () => {
  assert.equal(nativeToolDecision('shell', 'always_allow'), 'allow');
  assert.equal(nativeToolDecision('computer_screenshot', 'needs_approval'), 'ask');
  assert.equal(nativeToolDecision('computer_screenshot', 'blocked'), 'block');
});

test('unknown future native tools and invalid saved modes fail closed', () => {
  assert.equal(nativeToolDefaultMode('new_powerful_tool'), 'needs_approval');
  assert.equal(nativeToolDecision('new_powerful_tool'), 'ask');
  assert.equal(nativeToolDecision('computer_screenshot', 'unexpected-mode'), 'ask');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeToolDefaultMode } from './native-policy.js';

test('known read-only native tools do not require approval', () => {
  for (const name of [
    'computer_screenshot',
    'recall',
    'list_event_triggers',
    'list_routines',
    'list_subagents',
    'stay_silent', 'ask_user', 'request_app_connection', 'create_task', 'update_task',
  ]) assert.equal(nativeToolDefaultMode(name), 'always_allow', name);
});

test('computer control, shell, browser, and state-changing tools require approval', () => {
  for (const name of [
    'computer_click', 'computer_type', 'computer_key', 'computer_scroll',
    'computer_drag', 'open_browser', 'save_file', 'shell', 'remember',
    'create_routine', 'create_event_routine', 'set_checkins', 'update_routine',
    'delete_routine', 'send_to_bot',
    'spawn_subagent', 'message_subagent', 'stop_subagent', 'create_group',
    'post_to_group', 'request_app_connection',
  ]) assert.equal(nativeToolDefaultMode(name), 'needs_approval', name);
});

test('unknown future native tools fail closed', () => {
  assert.equal(nativeToolDefaultMode('new_powerful_tool'), 'needs_approval');
});

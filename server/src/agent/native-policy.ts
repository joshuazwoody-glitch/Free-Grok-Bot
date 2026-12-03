/**
 * Default policy for first-party agent tools.
 *
 * Keep this allowlist intentionally small: a newly added native tool is gated
 * until its low-risk behavior has been reviewed and explicitly allowlisted.
 */
const NATIVE_TOOLS_WITHOUT_APPROVAL = new Set([
  'computer_screenshot',
  'recall',
  'list_event_triggers',
  'list_routines',
  'list_subagents',
  'stay_silent',
  // These tools only ask the user or maintain internal task bookkeeping.
  'ask_user',
  'request_app_connection',
  'create_task',
  'update_task',
  'create_alarm',
  'create_timer',
  'list_alarms',
  'cancel_alarm',
]);

export type NativeToolDefaultMode = 'always_allow' | 'needs_approval';
export type NativeToolDecision = 'allow' | 'ask' | 'block';
export type NativeToolSavedMode = NativeToolDefaultMode | 'blocked';

export function nativeToolDefaultMode(toolName: string): NativeToolDefaultMode {
  return NATIVE_TOOLS_WITHOUT_APPROVAL.has(toolName) ? 'always_allow' : 'needs_approval';
}

/**
 * Resolve the effective first-party policy. Invalid persisted values fail
 * closed rather than accidentally granting permission after a bad migration.
 */
export function nativeToolDecision(toolName: string, savedMode?: string): NativeToolDecision {
  const mode = savedMode ?? nativeToolDefaultMode(toolName);
  if (mode === 'blocked') return 'block';
  if (mode === 'needs_approval') return 'ask';
  if (mode === 'always_allow') return 'allow';
  return 'ask';
}

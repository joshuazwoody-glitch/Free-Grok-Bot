/**
 * Default policy for first-party agent tools.
 *
 * Keep this allowlist intentionally small: a newly added native tool is gated
 * until its read-only behavior has been reviewed and explicitly allowlisted.
 */
const READ_ONLY_NATIVE_TOOLS = new Set([
  'computer_screenshot',
  'recall',
  'list_event_triggers',
  'list_routines',
  'list_subagents',
  'stay_silent',
]);

export type NativeToolDefaultMode = 'always_allow' | 'needs_approval';

export function nativeToolDefaultMode(toolName: string): NativeToolDefaultMode {
  return READ_ONLY_NATIVE_TOOLS.has(toolName) ? 'always_allow' : 'needs_approval';
}

import { sha256 } from '../lib/ids.js';

export const MAX_APPROVAL_BATCH_ACTIONS = 25;
export const MAX_APPROVAL_DETAIL_CHARS = 16_000;

export type ApprovalDecision = 'allow' | 'always' | 'deny';
export function isApprovalDecision(value: unknown): value is ApprovalDecision {
  return value === 'allow' || value === 'always' || value === 'deny';
}

export type ApprovalBatchResult =
  | { valid: true; slugs: string[] }
  | { valid: false; reason: string };

/** Extract every action identity in a Composio batch without filtering or deduplicating entries. */
export function approvalBatchSlugs(toolName: string, args: any): ApprovalBatchResult {
  if (toolName !== 'COMPOSIO_MULTI_EXECUTE_TOOL') {
    return { valid: true, slugs: [toolName] };
  }

  const list = args?.tools ?? args?.tool_calls ?? args?.actions;
  if (!Array.isArray(list) || list.length === 0) {
    return { valid: false, reason: 'The batch action list is missing or empty.' };
  }
  if (list.length > MAX_APPROVAL_BATCH_ACTIONS) {
    return { valid: false, reason: `The batch contains ${list.length} actions; the safe approval limit is ${MAX_APPROVAL_BATCH_ACTIONS}. Split it into smaller batches.` };
  }

  const slugs = list.map((item: any) => {
    const candidates = [item?.tool_slug, item?.slug, item?.name, item?.tool];
    const identity = candidates.find((value) => typeof value === 'string' && value.trim().length > 0);
    return typeof identity === 'string' ? identity.trim() : '';
  });
  const invalid = slugs.findIndex((slug) => !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(slug));
  if (invalid !== -1) {
    return { valid: false, reason: `Batch action ${invalid + 1} has no valid inspectable tool identity; the entire batch was blocked.` };
  }
  return { valid: true, slugs };
}

/** Preserve order and duplicates: approval is valid only for the exact action sequence shown to the user. */
export function sameApprovalActions(expected: string[], actual: string[]): boolean {
  return expected.length === actual.length && expected.every((slug, index) => slug === actual[index]);
}

/** Bind an approval to the exact raw model arguments, not merely the action names. */
export function approvalArgsHash(argumentsJson: string): string {
  return sha256(argumentsJson);
}

const SENSITIVE_ARGUMENT_KEY = /(?:password|secret|api[_-]?key|authorization|cookie|credential|private[_-]?key|(?:access|refresh|session|auth)[_-]?token|^token$|bearer)/i;

function redactSensitiveArguments(value: any, depth = 0): any {
  if (depth > 12) return '[REDACTED: nesting limit]';
  if (Array.isArray(value)) return value.map((item) => redactSensitiveArguments(item, depth + 1));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    out[key] = SENSITIVE_ARGUMENT_KEY.test(key) ? '[REDACTED]' : redactSensitiveArguments(child, depth + 1);
  }
  return out;
}

export function redactArgumentsForDisplay(value: unknown): unknown {
  return redactSensitiveArguments(value);
}

/**
 * Show every action and its complete non-secret arguments. If the complete
 * disclosure is too large to present, throw so the caller blocks the action
 * rather than silently truncating something the user is being asked to approve.
 */
export function formatApprovalDetail(args: any, actions: { slug: string; decision: string }[]): string {
  if (!Array.isArray(actions) || actions.length === 0) return 'No inspectable actions; this request will not be approved.';
  const raw = args?.tools ?? args?.tool_calls ?? args?.actions;
  const inputs = Array.isArray(raw) ? raw : [args];
  const lines = actions.map((action, index) => {
    const item = inputs[index] ?? {};
    const input = item.arguments ?? item.args ?? (Array.isArray(raw) ? {} : item);
    const requirement = action.decision === 'ask' ? 'REQUIRES APPROVAL' : 'read-only / already allowed';
    const safeArguments = redactSensitiveArguments(input);
    const rendered = JSON.stringify(safeArguments, null, 2);
    return `${index + 1}. ${action.slug} — ${requirement}\nArguments:\n${rendered ?? 'null'}`;
  });
  const detail = `This approval covers exactly ${actions.length} action(s). Every action and its complete non-secret arguments are listed below. The batch is approved or denied as one unit.\n\n${lines.join('\n\n')}`;
  if (detail.length > MAX_APPROVAL_DETAIL_CHARS) {
    throw new Error(`Approval disclosure exceeds the safe display limit of ${MAX_APPROVAL_DETAIL_CHARS} characters. The action was blocked instead of hiding or truncating arguments.`);
  }
  return detail;
}

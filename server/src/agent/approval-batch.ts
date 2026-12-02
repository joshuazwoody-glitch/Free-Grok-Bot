export const MAX_APPROVAL_BATCH_ACTIONS = 25;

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

  const slugs = list.map((item: any) => String(item?.tool_slug ?? item?.slug ?? item?.name ?? item?.tool ?? '').trim());
  const missing = slugs.findIndex((slug) => !slug);
  if (missing !== -1) {
    return { valid: false, reason: `Batch action ${missing + 1} has no inspectable tool identity; the entire batch was blocked.` };
  }
  return { valid: true, slugs };
}

/** Preserve order and duplicates: approval is valid only for the exact action sequence shown to the user. */
export function sameApprovalActions(expected: string[], actual: string[]): boolean {
  return expected.length === actual.length && expected.every((slug, index) => slug === actual[index]);
}

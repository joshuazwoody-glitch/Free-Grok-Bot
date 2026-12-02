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

export function formatApprovalDetail(args: any, actions: { slug: string; decision: string }[]): string {
  if (!Array.isArray(actions) || actions.length === 0) return 'No inspectable actions; this request will not be approved.';
  const raw = args?.tools ?? args?.tool_calls ?? args?.actions;
  const inputs = Array.isArray(raw) ? raw : [args];
  const lines = actions.map((action, index) => {
    const item = inputs[index] ?? {};
    const input = item.arguments ?? item.args ?? item;
    const fields = Object.entries(input ?? {})
      .filter(([, value]) => value === null || ['string', 'number', 'boolean'].includes(typeof value))
      .slice(0, 6)
      .map(([key, value]) => `${key}: ${String(value).slice(0, 160)}`);
    const requirement = action.decision === 'ask' ? 'REQUIRES APPROVAL' : 'read-only / already allowed';
    return `${index + 1}. ${action.slug} — ${requirement}${fields.length ? `\n   ${fields.join('\n   ')}` : ''}`;
  });
  return `This approval covers exactly ${actions.length} action(s). Every action is listed below; the batch is approved or denied as one unit.\n\n${lines.join('\n\n')}`;
}

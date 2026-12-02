import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalBatchSlugs, MAX_APPROVAL_BATCH_ACTIONS, sameApprovalActions } from './approval-batch.js';

test('extracts every batch action identity in original order', () => {
  const result = approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', {
    tools: [
      { tool_slug: 'GITHUB_CREATE_ISSUE', arguments: { title: 'one' } },
      { slug: 'SLACK_SEND_MESSAGE', args: { text: 'two' } },
      { name: 'GMAIL_SEND_EMAIL', arguments: { to: 'three' } },
    ],
  });
  assert.deepEqual(result, { valid: true, slugs: ['GITHUB_CREATE_ISSUE', 'SLACK_SEND_MESSAGE', 'GMAIL_SEND_EMAIL'] });
});

test('does not silently filter an action with an unknown identity', () => {
  const result = approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', {
    tools: [{ tool_slug: 'GITHUB_CREATE_ISSUE' }, { arguments: { text: 'hidden action' } }],
  });
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.reason, /action 2/);
});

test('blocks empty, malformed, and oversized batches before approval', () => {
  assert.equal(approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [] }).valid, false);
  assert.equal(approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: 'not-an-array' }).valid, false);
  const oversized = Array.from({ length: MAX_APPROVAL_BATCH_ACTIONS + 1 }, (_, i) => ({ tool_slug: `APP_ACTION_${i}` }));
  const result = approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: oversized });
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.reason, /safe approval limit/);
});

test('compares the exact displayed and approved sequence, including duplicates', () => {
  assert.equal(sameApprovalActions(['A', 'B', 'A'], ['A', 'B', 'A']), true);
  assert.equal(sameApprovalActions(['A', 'B'], ['A', 'C']), false);
  assert.equal(sameApprovalActions(['A', 'B'], ['A']), false);
  assert.equal(sameApprovalActions(['A', 'A'], ['A', 'B']), false);
});

test('single actions retain their exact identity', () => {
  assert.deepEqual(approvalBatchSlugs('GITHUB_CREATE_ISSUE', {}), { valid: true, slugs: ['GITHUB_CREATE_ISSUE'] });
});

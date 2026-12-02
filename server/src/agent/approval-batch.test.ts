import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalArgsHash, approvalBatchSlugs, formatApprovalDetail, isApprovalDecision, redactArgumentsForDisplay, MAX_APPROVAL_BATCH_ACTIONS, MAX_APPROVAL_DETAIL_CHARS, sameApprovalActions } from './approval-batch.js';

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

test('approval detail displays every action identity without a truncation limit', () => {
  const actions = Array.from({ length: MAX_APPROVAL_BATCH_ACTIONS }, (_, i) => ({
    slug: `APP_ACTION_${i + 1}`,
    decision: i % 2 ? 'allow' : 'ask',
  }));
  const detail = formatApprovalDetail({ tools: actions.map((action) => ({ tool_slug: action.slug, arguments: { item: action.slug } })) }, actions);
  assert.match(detail, /exactly 25 action\(s\)/);
  for (const action of actions) assert.ok(detail.includes(action.slug), `missing displayed action ${action.slug}`);
  assert.ok(detail.includes('APP_ACTION_25'));
});

test('approval disclosure includes complete nested arguments and long command strings', () => {
  const command = 'echo safe && ' + 'x'.repeat(700);
  const detail = formatApprovalDetail({ command, nested: { recipient: 'owner@example.test' } }, [
    { slug: 'NATIVE_SHELL', decision: 'ask' },
  ]);
  assert.ok(detail.includes(command));
  assert.ok(detail.includes('"recipient": "owner@example.test"'));
});

test('approval disclosure redacts secret-like argument values but identifies the fields', () => {
  const detail = formatApprovalDetail({
    recipient: 'owner@example.test',
    max_tokens: 1200,
    api_key: 'do-not-display-this',
    nested: { accessToken: 'also-secret' },
  }, [{ slug: 'SEND_MESSAGE', decision: 'ask' }]);
  assert.ok(detail.includes('owner@example.test'));
  assert.ok(detail.includes('"max_tokens": 1200'));
  assert.ok(detail.includes('"api_key": "[REDACTED]"'));
  assert.ok(detail.includes('"accessToken": "[REDACTED]"'));
  assert.equal(detail.includes('do-not-display-this'), false);
  assert.equal(detail.includes('also-secret'), false);
});

test('approval disclosure fails closed rather than truncating large arguments', () => {
  assert.throws(
    () => formatApprovalDetail({ command: 'x'.repeat(MAX_APPROVAL_DETAIL_CHARS + 1) }, [{ slug: 'NATIVE_SHELL', decision: 'ask' }]),
    /blocked instead of hiding or truncating/,
  );
});

test('approval argument hash changes when any argument changes', () => {
  assert.equal(approvalArgsHash('{"to":"a@example.test"}'), approvalArgsHash('{"to":"a@example.test"}'));
  assert.notEqual(approvalArgsHash('{"to":"a@example.test"}'), approvalArgsHash('{"to":"b@example.test"}'));
});

test('only the three explicit approval decisions are accepted', () => {
  for (const value of ['allow', 'always', 'deny']) assert.equal(isApprovalDecision(value), true);
  for (const value of ['yes', 'true', 'approve', 'blocked', null, undefined, 1]) assert.equal(isApprovalDecision(value), false);
});

test('rejects object-valued, empty, oversized, and malformed action identities', () => {
  for (const item of [
    { tool_slug: { slug: 'GITHUB_CREATE_ISSUE' } },
    { tool_slug: '' },
    { tool_slug: 'GITHUB CREATE ISSUE' },
    { tool_slug: 'X'.repeat(201) },
  ]) {
    const result = approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [item] });
    assert.equal(result.valid, false);
  }
  assert.deepEqual(
    approvalBatchSlugs('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: '', slug: 'GITHUB_CREATE_ISSUE' }] }),
    { valid: true, slugs: ['GITHUB_CREATE_ISSUE'] },
  );
});

test('tool-call activity payloads redact credential values before reaching the browser', () => {
  const safe = redactArgumentsForDisplay({
    command: 'send a message',
    api_key: 'secret-value',
    nested: { access_token: 'access-secret', max_tokens: 800 },
  });
  assert.deepEqual(safe, {
    command: 'send a message',
    api_key: '[REDACTED]',
    nested: { access_token: '[REDACTED]', max_tokens: 800 },
  });
});

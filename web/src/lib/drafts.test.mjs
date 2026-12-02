import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftStore } from './drafts.ts';

test('keeps drafts isolated by Bot ID', () => {
  const drafts = createDraftStore();
  drafts.set('bot-a', 'first draft');
  drafts.set('bot-b', 'second draft');
  assert.equal(drafts.get('bot-a'), 'first draft');
  assert.equal(drafts.get('bot-b'), 'second draft');
});

test('returns an empty string for a Bot without a draft', () => {
  const drafts = createDraftStore();
  assert.equal(drafts.get('missing'), '');
});

test('empty text removes only the selected Bot draft', () => {
  const drafts = createDraftStore();
  drafts.set('bot-a', 'keep this');
  drafts.set('bot-b', 'clear this');
  drafts.set('bot-b', '');
  assert.equal(drafts.get('bot-a'), 'keep this');
  assert.equal(drafts.get('bot-b'), '');
});

test('successful-send cleanup can delete one Bot without affecting others', () => {
  const drafts = createDraftStore();
  drafts.set('bot-a', 'sent');
  drafts.set('bot-b', 'still composing');
  drafts.delete('bot-a');
  assert.equal(drafts.get('bot-a'), '');
  assert.equal(drafts.get('bot-b'), 'still composing');
});

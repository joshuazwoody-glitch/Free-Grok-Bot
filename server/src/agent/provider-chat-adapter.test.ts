import test from 'node:test';
import assert from 'node:assert/strict';
import { responsesInputToChat, UnsupportedChatAdapterContentError } from './provider-chat-adapter.js';

test('preserves user text and image content', () => {
  const messages = responsesInputToChat([{
    role: 'user',
    content: [
      { type: 'input_text', text: 'What is in this picture?' },
      { type: 'input_image', image_url: { url: 'data:image/png;base64,abc', detail: 'high' } },
    ],
  }]);
  assert.deepEqual(messages, [{
    role: 'user',
    content: [
      { type: 'text', text: 'What is in this picture?' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,abc', detail: 'high' } },
    ],
  }]);
});

test('preserves assistant tool calls and pairs them with tool results', () => {
  const messages = responsesInputToChat([
    { type: 'function_call', call_id: 'call_1', name: 'computer_screenshot', arguments: '{}' },
    { type: 'function_call', call_id: 'call_2', name: 'computer_click', arguments: '{"x":1}' },
    { type: 'function_call_output', call_id: 'call_1', output: 'screenshot captured' },
    { type: 'function_call_output', call_id: 'call_2', output: 'clicked' },
  ]);
  assert.equal(messages.length, 3);
  assert.equal(messages[0].role, 'assistant');
  assert.equal(messages[0].tool_calls.length, 2);
  assert.deepEqual(messages.slice(1), [
    { role: 'tool', tool_call_id: 'call_1', content: 'screenshot captured' },
    { role: 'tool', tool_call_id: 'call_2', content: 'clicked' },
  ]);
});

test('preserves images returned by multiple consecutive tool calls after all tool results', () => {
  const messages = responsesInputToChat([
    { type: 'function_call', call_id: 'call_1', name: 'computer_screenshot', arguments: '{}' },
    { type: 'function_call', call_id: 'call_2', name: 'browser_screenshot', arguments: '{}' },
    { type: 'function_call_output', call_id: 'call_1', output: [{ type: 'input_text', text: 'Desktop view' }, { type: 'input_image', image_url: 'data:image/png;base64,one' }] },
    { type: 'function_call_output', call_id: 'call_2', output: [{ type: 'input_text', text: 'Browser view' }, { type: 'input_image', image_url: { url: 'data:image/png;base64,two' } }] },
    { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'I can see both screens.' }] },
  ]);
  assert.deepEqual(messages.map((m: any) => m.role), ['assistant', 'tool', 'tool', 'user', 'assistant']);
  assert.equal(messages[1].content, 'Desktop view');
  assert.equal(messages[2].content, 'Browser view');
  assert.equal(messages[3].content.length, 3);
  assert.equal(messages[3].content[1].image_url.url, 'data:image/png;base64,one');
  assert.equal(messages[3].content[2].image_url.url, 'data:image/png;base64,two');
  assert.equal(messages[4].content, 'I can see both screens.');
});

test('flushes visual tool output before the next assistant tool-call round', () => {
  const messages = responsesInputToChat([
    { type: 'function_call_output', call_id: 'call_1', output: [{ type: 'input_image', image_url: 'data:image/png;base64,img' }] },
    { type: 'function_call', call_id: 'call_2', name: 'computer_click', arguments: '{}' },
  ]);
  assert.deepEqual(messages.map((m: any) => m.role), ['tool', 'user', 'assistant']);
});

test('fails explicitly instead of silently dropping unsupported audio or unknown content', () => {
  assert.throws(() => responsesInputToChat([{ role: 'user', content: [{ type: 'input_audio', data: '...' }] }]), UnsupportedChatAdapterContentError);
  assert.throws(() => responsesInputToChat([{ type: 'function_call_output', call_id: 'call_1', output: [{ type: 'mystery' }] }]), UnsupportedChatAdapterContentError);
});

test('validates tool call identity and preserves plain-string tool outputs', () => {
  assert.throws(() => responsesInputToChat([{ type: 'function_call', name: 'shell' }]), /invalid_function_call/);
  assert.throws(() => responsesInputToChat([{ type: 'function_call_output', output: 'done' }]), /tool_output_without_call_id/);
  assert.deepEqual(responsesInputToChat([{ type: 'function_call_output', call_id: 'call_1', output: 'done' }]), [
    { role: 'tool', tool_call_id: 'call_1', content: 'done' },
  ]);
});

test('preserves the original order of interleaved user text and images', () => {
  const messages = responsesInputToChat([{
    role: 'user',
    content: [
      { type: 'input_text', text: 'Before' },
      { type: 'input_image', image_url: 'data:image/png;base64,mid' },
      { type: 'input_text', text: 'After' },
    ],
  }]);
  assert.deepEqual(messages[0].content.map((part: any) => part.type === 'text' ? part.text : part.image_url.url), [
    'Before', 'data:image/png;base64,mid', 'After',
  ]);
});

test('rejects assistant-generated images instead of misrepresenting them as user input', () => {
  assert.throws(() => responsesInputToChat([{
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_image', image_url: 'data:image/png;base64,generated' }],
  }]), /assistant_output_image/);
});

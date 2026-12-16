export class UnsupportedChatAdapterContentError extends Error {
  readonly code = 'ERR_UNSUPPORTED_CHAT_ADAPTER_CONTENT';
  constructor(type: string) {
    super(`The selected Chat Completions adapter cannot preserve content type: ${type}`);
    this.name = 'UnsupportedChatAdapterContentError';
  }
}

function toChatImage(part: any): any {
  const raw = part?.image_url;
  const url = typeof raw === 'string' ? raw : raw?.url ?? part?.url;
  if (typeof url !== 'string' || !url) throw new UnsupportedChatAdapterContentError('image_without_url');
  const detail = part?.detail ?? (typeof raw === 'object' ? raw?.detail : undefined);
  return { type: 'image_url', image_url: { url, ...(detail ? { detail } : {}) } };
}

function textPart(part: any): string {
  if (typeof part?.text === 'string') return part.text;
  if (typeof part?.refusal === 'string') return part.refusal;
  return '';
}

function convertContent(content: any): { content: any; images: any[] } {
  if (!Array.isArray(content)) return { content: content ?? '', images: [] };
  const parts: any[] = [];
  const images: any[] = [];
  for (const part of content) {
    if (part?.type === 'input_text' || part?.type === 'output_text' || part?.type === 'text' || part?.type === 'refusal') {
      parts.push({ type: 'text', text: textPart(part) });
    } else if (part?.type === 'input_image' || part?.type === 'image_url') {
      const image = toChatImage(part);
      parts.push(image);
      images.push(image);
    } else {
      throw new UnsupportedChatAdapterContentError(String(part?.type ?? 'unknown'));
    }
  }
  return { content: parts, images };
}

function toolOutputContent(output: any): { text: string; images: any[] } {
  if (!Array.isArray(output)) {
    return { text: typeof output === 'string' ? output : JSON.stringify(output ?? ''), images: [] };
  }
  const text: string[] = [];
  const images: any[] = [];
  for (const part of output) {
    if (part?.type === 'input_text' || part?.type === 'output_text' || part?.type === 'text') {
      const value = textPart(part);
      if (value) text.push(value);
    } else if (part?.type === 'input_image' || part?.type === 'image_url') {
      images.push(toChatImage(part));
    } else {
      throw new UnsupportedChatAdapterContentError(String(part?.type ?? 'unknown_tool_output'));
    }
  }
  return { text: text.join('\n') || (images.length ? 'Tool returned visual content.' : ''), images };
}

/**
 * Convert Responses API history to Chat Completions without silently dropping
 * images. Tool-output images are placed in a synthetic user message after all
 * consecutive tool results, preserving the assistant tool-call/result protocol.
 */
export function responsesInputToChat(input: any[]): any[] {
  const messages: any[] = [];
  let pendingToolImages: any[] = [];

  const flushToolImages = () => {
    if (!pendingToolImages.length) return;
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: 'Visual evidence returned by the preceding tool calls:' },
        ...pendingToolImages,
      ],
    });
    pendingToolImages = [];
  };

  for (const item of input) {
    if (item?.type === 'function_call_output') {
      if (typeof item.call_id !== 'string' || !item.call_id) throw new UnsupportedChatAdapterContentError('tool_output_without_call_id');
      const converted = toolOutputContent(item.output);
      messages.push({ role: 'tool', tool_call_id: item.call_id, content: converted.text });
      for (const image of converted.images) pendingToolImages.push(image);
      continue;
    }

    flushToolImages();

    if (item?.role === 'system' || item?.role === 'user') {
      const converted = convertContent(item.content);
      messages.push({ role: item.role, content: converted.content });
      continue;
    }

    if (item?.type === 'message' && item.role === 'assistant') {
      if (Array.isArray(item.content) && item.content.some((part: any) => part?.type === 'output_image')) {
        throw new UnsupportedChatAdapterContentError('assistant_output_image');
      }
      const converted = convertContent(item.content);
      const content = Array.isArray(converted.content)
        ? converted.content.filter((part: any) => part.type === 'text').map((part: any) => part.text).join('')
        : converted.content;
      if (content) messages.push({ role: 'assistant', content });
      if (converted.images.length) {
        messages.push({
          role: 'user',
          content: [{ type: 'text', text: 'Visual output from the preceding assistant message:' }, ...converted.images],
        });
      }
      continue;
    }

    if (item?.type === 'function_call') {
      if (typeof item.call_id !== 'string' || !item.call_id || typeof item.name !== 'string' || !item.name) {
        throw new UnsupportedChatAdapterContentError('invalid_function_call');
      }
      const prev = messages[messages.length - 1];
      const toolCall = {
        id: item.call_id,
        type: 'function',
        function: { name: item.name, arguments: item.arguments ?? '{}' },
        ...(item.extra_content ? { extra_content: item.extra_content } : {}),
      };
      if (prev?.role === 'assistant' && prev.content === null && Array.isArray(prev.tool_calls)) prev.tool_calls.push(toolCall);
      else messages.push({ role: 'assistant', content: null, tool_calls: [toolCall] });
    }
  }

  flushToolImages();
  return messages;
}

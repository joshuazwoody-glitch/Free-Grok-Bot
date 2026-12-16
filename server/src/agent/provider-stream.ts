/**
 * Shared terminal-state checks for streamed provider responses.
 * A stream that ends without a terminal marker is not a completed answer.
 */
export class IncompleteProviderStreamError extends Error {
  readonly code = 'ERR_PROVIDER_STREAM_INCOMPLETE';

  constructor(reason: string) {
    super(reason);
    this.name = 'IncompleteProviderStreamError';
  }
}

export function assertProviderStreamCompleted(finishReason: unknown): asserts finishReason is string {
  if (typeof finishReason !== 'string' || !finishReason.trim()) {
    throw new IncompleteProviderStreamError('Provider stream ended without a terminal finish reason');
  }
  if (finishReason === 'length') {
    throw new IncompleteProviderStreamError('Provider stream reached its output limit before completing the response');
  }
}

export function isIncompleteProviderStreamError(error: unknown): boolean {
  return error instanceof IncompleteProviderStreamError ||
    Boolean(error && typeof error === 'object' && (error as any).code === 'ERR_PROVIDER_STREAM_INCOMPLETE');
}

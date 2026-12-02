/** In-memory drafts keyed by Bot ID, shared across Composer mounts. */
export function createDraftStore() {
  const drafts = new Map<string, string>();

  return {
    get(botId: string): string {
      return drafts.get(botId) ?? '';
    },
    set(botId: string, text: string): void {
      if (text) drafts.set(botId, text);
      else drafts.delete(botId);
    },
    delete(botId: string): void {
      drafts.delete(botId);
    },
  };
}

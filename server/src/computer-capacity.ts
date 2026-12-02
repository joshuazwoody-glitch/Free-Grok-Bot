/** Pure guard for the application's per-user Orgo computer reservation limit. */
export function assertBotComputerCapacity(allocated: number, limit: number): void {
  if (!Number.isSafeInteger(allocated) || allocated < 0) throw new Error('Invalid allocated Bot computer count');
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid Bot computer limit');
  if (allocated >= limit) {
    throw new Error(`Bot computer limit reached (${allocated}/${limit}). No computer was created and no plan was upgraded. Increase ORGO_MAX_BOT_COMPUTERS only after checking your Orgo workspace capacity and costs.`);
  }
}

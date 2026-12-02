/** Pure guard for the application's per-user Orgo computer reservation limit. */
export function assertBotComputerCapacity(allocated: number, limit: number): void {
  if (!Number.isSafeInteger(allocated) || allocated < 0) throw new Error('Invalid allocated Bot computer count');
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid Bot computer limit');
  if (allocated >= limit) {
    throw new Error(`Bot computer limit reached (${allocated}/${limit}). No computer was created and no plan was upgraded. Increase ORGO_MAX_BOT_COMPUTERS only after checking your Orgo workspace capacity and costs.`);
  }
}

type SqliteDb = {
  prepare(sql: string): { get(...params: any[]): any; run(...params: any[]): any };
  transaction<T>(fn: () => T): (() => T) & { immediate(): T };
};

export type BotComputerReservation =
  | { kind: 'reserved' }
  | { kind: 'busy' }
  | { kind: 'existing'; orgoId: string };

/**
 * Cross-process-safe allocation claim. SQLite's IMMEDIATE transaction serializes all
 * reservations, including separate Node processes sharing the same DB file. A second
 * process cannot start a second provider create for the same Bot while status=creating.
 */
export function reserveBotComputerSlot(db: SqliteDb, userId: string, botId: string, limit: number): BotComputerReservation {
  const reserve = db.transaction((): BotComputerReservation => {
    const target = db.prepare(
      'SELECT orgo_id, status FROM bot_computers WHERE bot_id=? AND user_id=?',
    ).get(botId, userId);
    if (!target) throw new Error('Bot computer record not found');
    if (target.orgo_id) return { kind: 'existing', orgoId: target.orgo_id };
    if (target.status === 'creating') return { kind: 'busy' };

    const allocated = db.prepare(
      "SELECT COUNT(*) AS count FROM bot_computers WHERE user_id=? AND bot_id<>? AND (orgo_id IS NOT NULL OR status='creating')",
    ).get(userId, botId) as { count: number };
    assertBotComputerCapacity(allocated.count, limit);
    db.prepare("UPDATE bot_computers SET status='creating', error=NULL, updated_at=? WHERE bot_id=? AND user_id=?")
      .run(Date.now(), botId, userId);
    return { kind: 'reserved' };
  });
  return reserve.immediate();
}

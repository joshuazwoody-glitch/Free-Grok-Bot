import { db } from '../db.js';

/** Resolve a Bot only inside the authenticated user's tenant. */
export function findOwnedBot(userId: string | undefined, botId: string | undefined): any | null {
  if (!userId || !botId) return null;
  return (db.prepare('SELECT * FROM bots WHERE id=? AND user_id=?').get(botId, userId) as any) ?? null;
}

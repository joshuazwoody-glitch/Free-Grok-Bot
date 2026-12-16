import { db, now } from '../db.js';
import { newId } from '../lib/ids.js';
import '../db-config.js';

export interface SavedBotSkill {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  created: boolean;
}

/**
 * Save reusable procedural knowledge for one Bot.
 * Names are unique per Bot (case-insensitive); updating never crosses Bot ownership.
 */
export function saveBotSkill(botId: string, input: { name: unknown; description?: unknown; body: unknown }): SavedBotSkill {
  if (typeof botId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(botId)) throw new Error('Invalid Bot ID');
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const body = typeof input.body === 'string' ? input.body.trim() : '';

  if (!name) throw new Error('Give the skill a name');
  if (name.length > 80) throw new Error('Skill names must be 80 characters or fewer');
  if (description.length > 240) throw new Error('Skill descriptions must be 240 characters or fewer');
  if (!body) throw new Error('Write the reusable steps for this skill');
  if (body.length > 8000) throw new Error('Skill instructions must be 8,000 characters or fewer');

  const timestamp = now();
  const save = db.transaction(() => {
    const existing = db.prepare('SELECT id, created_at FROM skills WHERE bot_id=? AND lower(name)=lower(?)').get(botId, name) as { id: string; created_at: number } | undefined;
    if (existing) {
      db.prepare('UPDATE skills SET name=?, description=?, body=?, updated_at=? WHERE id=? AND bot_id=?')
        .run(name, description, body, timestamp, existing.id, botId);
      return { id: existing.id, name, description, createdAt: existing.created_at, updatedAt: timestamp, created: false };
    }

    const id = newId('skill');
    db.prepare('INSERT INTO skills(id,bot_id,name,body,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, botId, name, body, description, timestamp, timestamp);
    return { id, name, description, createdAt: timestamp, updatedAt: timestamp, created: true };
  });
  return save.immediate();
}

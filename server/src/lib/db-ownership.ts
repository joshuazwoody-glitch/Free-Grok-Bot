export const botOwnershipGuardsSql = `
CREATE TRIGGER IF NOT EXISTS bot_computers_owner_insert
BEFORE INSERT ON bot_computers
WHEN NOT EXISTS (SELECT 1 FROM bots WHERE id=NEW.bot_id AND user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'bot computer owner mismatch');
END;
CREATE TRIGGER IF NOT EXISTS bot_computers_owner_update
BEFORE UPDATE OF bot_id, user_id ON bot_computers
WHEN NOT EXISTS (SELECT 1 FROM bots WHERE id=NEW.bot_id AND user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'bot computer owner mismatch');
END;
CREATE TRIGGER IF NOT EXISTS screens_owner_insert
BEFORE INSERT ON screens
WHEN NOT EXISTS (SELECT 1 FROM bots WHERE id=NEW.bot_id AND user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'screen owner mismatch');
END;
CREATE TRIGGER IF NOT EXISTS screens_owner_update
BEFORE UPDATE OF bot_id, user_id ON screens
WHEN NOT EXISTS (SELECT 1 FROM bots WHERE id=NEW.bot_id AND user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT, 'screen owner mismatch');
END;
`;

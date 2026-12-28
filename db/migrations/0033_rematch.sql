-- Parent-approved rematch state for both Arena (Duel/Tournament) and Co-op Raid Boss.
ALTER TABLE arena_rooms ADD COLUMN rematch_status TEXT NOT NULL DEFAULT 'NONE'
  CHECK (rematch_status IN ('NONE','REQUESTED','ACCEPTED','DECLINED'));
ALTER TABLE arena_rooms ADD COLUMN rematch_code TEXT;

ALTER TABLE raid_rooms ADD COLUMN rematch_status TEXT NOT NULL DEFAULT 'NONE'
  CHECK (rematch_status IN ('NONE','REQUESTED','ACCEPTED','DECLINED'));
ALTER TABLE raid_rooms ADD COLUMN rematch_code TEXT;

-- Buddy Partner & Friendship system
ALTER TABLE child_characters ADD COLUMN nickname TEXT;
ALTER TABLE child_characters ADD COLUMN friendship INTEGER NOT NULL DEFAULT 0 CHECK (friendship >= 0);

ALTER TABLE children ADD COLUMN buddy_character_id TEXT REFERENCES child_characters(id) ON DELETE SET NULL;
ALTER TABLE children ADD COLUMN buddy_pet_day TEXT;

CREATE TABLE buddy_treats (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  child_character_id TEXT NOT NULL REFERENCES child_characters(id) ON DELETE CASCADE,
  treat_kind TEXT NOT NULL CHECK (treat_kind IN ('BERRY','PUFF','CAKE')),
  points_used INTEGER NOT NULL CHECK (points_used > 0),
  day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_buddy_treats_child_day ON buddy_treats(child_id, day);

-- Co-op Raid Boss rooms: a parent and child team up (1-2 monsters each) against
-- one giant Raid Boss. Kept in its own table so existing arena_rooms rows and
-- CHECK constraints remain untouched.
CREATE TABLE raid_rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  parent_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  child_id TEXT REFERENCES children(id) ON DELETE SET NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('EASY','NORMAL','HARD')),
  prize INTEGER NOT NULL CHECK (prize BETWEEN 0 AND 200),
  stake TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('WAITING','PICKING','BATTLE','FINISHED','CANCELLED')),
  boss TEXT NOT NULL,
  parent_team TEXT NOT NULL,
  state TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  winner TEXT CHECK (winner IN ('TEAM','BOSS')),
  reward_points INTEGER NOT NULL DEFAULT 0,
  reward_day TEXT,
  xp_day TEXT,
  xp_awards TEXT,
  emotes TEXT,
  emote_seq INTEGER NOT NULL DEFAULT 0,
  weather TEXT,
  theme TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX idx_raid_rooms_open_code
ON raid_rooms(code)
WHERE status IN ('WAITING','PICKING','BATTLE');

CREATE INDEX idx_raid_rooms_parent ON raid_rooms(parent_user_id, created_at DESC);
CREATE INDEX idx_raid_rooms_child ON raid_rooms(child_id, created_at DESC);

DROP INDEX idx_point_transactions_reward_reference;

CREATE UNIQUE INDEX idx_point_transactions_reward_reference
ON point_transactions(reference_type, reference_id)
WHERE reference_type IN (
  'QUEST', 'STREAK', 'DEX_SET', 'ARENA', 'ARENA_ITEM',
  'ARENA_RANK', 'ACHIEVEMENT', 'ARENA_QUEST', 'RAID'
);

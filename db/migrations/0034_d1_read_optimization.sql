-- Indexes to eliminate full-table scans and drastically reduce D1 row reads.
CREATE INDEX IF NOT EXISTS idx_evolution_paths_to ON evolution_paths(to_character_id);
CREATE INDEX IF NOT EXISTS idx_characters_active_type_primary ON characters(is_active, type_primary, price DESC);
CREATE INDEX IF NOT EXISTS idx_characters_active_type_secondary ON characters(is_active, type_secondary);
CREATE INDEX IF NOT EXISTS idx_characters_external_id ON characters(external_id);
CREATE INDEX IF NOT EXISTS idx_characters_active_price ON characters(is_active, price);
CREATE INDEX IF NOT EXISTS idx_arena_rooms_code_created ON arena_rooms(code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_raid_rooms_code_created ON raid_rooms(code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_child_characters_child_char ON child_characters(child_id, character_id, status);

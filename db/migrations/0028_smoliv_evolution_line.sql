-- Smoliv is sold in the shop. Dolliv and Arboliva are unlocked through evolution.
INSERT OR IGNORE INTO characters (id, external_id, name, slug, type_primary, type_secondary, image_url, price, rarity) VALUES
  ('char_smoliv', '928', 'Smoliv', 'smoliv', 'Grass', 'Normal', 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/928.png', 350, 'COMMON'),
  ('char_dolliv', '929', 'Dolliv', 'dolliv', 'Grass', 'Normal', 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/929.png', 0, 'RARE'),
  ('char_arboliva', '930', 'Arboliva', 'arboliva', 'Grass', 'Normal', 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/930.png', 0, 'EPIC');

INSERT OR IGNORE INTO evolution_paths (id, from_character_id, to_character_id, point_cost) VALUES
  ('evo_smoliv_dolliv', 'char_smoliv', 'char_dolliv', 600),
  ('evo_dolliv_arboliva', 'char_dolliv', 'char_arboliva', 1000);

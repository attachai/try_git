export type MegaForm = {
  name: string;
  type_primary: string;
  type_secondary: string | null;
  attackBonus: number;
  defenseBonus: number;
};

function form(name: string, primary: string, secondary: string | null, attackBonus: number, defenseBonus: number): MegaForm {
  return { name: "Mega " + name, type_primary: primary, type_secondary: secondary, attackBonus, defenseBonus };
}

// Keyed by National Pokédex number. Bonuses are tuned for this game's battle engine.
const forms = new Map<string, readonly MegaForm[]>([
  ["3", [form("Venusaur", "Grass", "Poison", 10, 20)]],
  ["6", [form("Charizard X", "Fire", "Dragon", 10, 20), form("Charizard Y", "Fire", "Flying", 20, 10)]],
  ["9", [form("Blastoise", "Water", null, 15, 15)]],
  ["94", [form("Gengar", "Ghost", "Poison", 20, 10)]],
  ["150", [form("Mewtwo X", "Psychic", "Fighting", 10, 20), form("Mewtwo Y", "Psychic", null, 20, 10)]],
  ["282", [form("Gardevoir", "Psychic", "Fairy", 20, 10)]],
  ["448", [form("Lucario", "Fighting", "Steel", 20, 10), form("Lucario Z", "Fighting", "Steel", 10, 20)]],
]);

export function megaFormsFor(externalId?: string | null): readonly MegaForm[] {
  return externalId ? forms.get(externalId) ?? [] : [];
}

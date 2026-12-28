import catalog from "./mega-catalog.json";

const MEGA_ARTWORK_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/pokemon/other/official-artwork/";

export type MegaForm = {
  name: string;
  image_url: string;
  type_primary: string;
  type_secondary: string | null;
  attackBonus: number;
  defenseBonus: number;
};

// Keyed by National Pokédex number. Array order is used by MEGA action targets.
const forms = new Map<string, readonly MegaForm[]>(Object.entries(catalog).map(([dex, choices]) => [
  dex,
  choices.map(({ artworkId, ...form }) => ({ ...form, image_url: MEGA_ARTWORK_BASE + artworkId + ".png" })),
]));

export function megaFormsFor(externalId?: string | null): readonly MegaForm[] {
  return externalId ? forms.get(externalId) ?? [] : [];
}

import catalog from "./mega-catalog.json";

export type MegaForm = {
  name: string;
  type_primary: string;
  type_secondary: string | null;
  attackBonus: number;
  defenseBonus: number;
};

// Keyed by National Pokédex number. Array order is used by MEGA action targets.
const forms = new Map<string, readonly MegaForm[]>(Object.entries(catalog));

export function megaFormsFor(externalId?: string | null): readonly MegaForm[] {
  return externalId ? forms.get(externalId) ?? [] : [];
}

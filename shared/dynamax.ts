import dynamaxSpecies from "./dynamax-species.json";
import catalog from "./gigantamax-catalog.json";

export const MAX_TURNS = 3;
export const MAX_HP_MULTIPLIER = 1.5;
export const MAX_MOVE_POWER = 1.25;
export type MaxKind = "DYNAMAX" | "GIGANTAMAX";
export type MaxForm = { kind: MaxKind; target: number; turns: number; baseHp: number };

const artworkBase = "https://raw.githubusercontent.com/PokeAPI/sprites/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/pokemon/other/official-artwork/";
// Masters EX uses the Hisuian form. The collection holds one entry per species.
const hisuianElectrode = {
  name: "Dynamax Hisuian Electrode", type_primary: "Electric", type_secondary: "Grass", image_url: artworkBase + "10232.png",
};
const eligible = new Set(dynamaxSpecies.map(String));
const gigantamax = new Map(Object.entries(catalog).map(([dex, entries]) => [
  dex, entries.map(({ artworkId, ...entry }) => ({ ...entry, image_url: artworkBase + artworkId + ".png" })),
]));

const maxNames: Record<string, string> = {
  Normal: "Max Strike", Fire: "Max Flare", Water: "Max Geyser", Electric: "Max Lightning",
  Grass: "Max Overgrowth", Ice: "Max Hailstorm", Fighting: "Max Knuckle", Poison: "Max Ooze",
  Ground: "Max Quake", Flying: "Max Airstream", Psychic: "Max Mindstorm", Bug: "Max Flutterby",
  Rock: "Max Rockfall", Ghost: "Max Phantasm", Dragon: "Max Wyrmwind", Dark: "Max Darkness",
  Steel: "Max Steelspike", Fairy: "Max Starfall",
};

export function canDynamax(externalId?: string | null) {
  return eligible.has(externalId ?? "");
}

export function gigantamaxFormsFor(externalId?: string | null) {
  return gigantamax.get(externalId ?? "") ?? [];
}

export function gmaxForm(externalId: string | null | undefined, max: MaxForm | null | undefined) {
  return max?.kind === "GIGANTAMAX" ? gigantamaxFormsFor(externalId)[max.target] : undefined;
}

export function dynamaxAppearance(fighter: {
  external_id?: string | null; name: string; type_primary: string; type_secondary: string | null; image_url: string;
}) {
  return fighter.external_id === "101" ? hisuianElectrode : { ...fighter, name: "Dynamax " + fighter.name };
}

export function maxMoveFor(fighter: { external_id?: string | null; type_primary: string; maxForm?: MaxForm }) {
  const form = gmaxForm(fighter.external_id, fighter.maxForm);
  if (!form && fighter.external_id === "101") return { name: maxNames.Grass, type: "Grass" };
  return form ? { name: form.move, type: form.moveType }
    : { name: maxNames[fighter.type_primary] ?? maxNames.Normal, type: fighter.type_primary };
}

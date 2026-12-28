import { expect, it } from "vitest";
import { activeFighter, applyAction, fighterAppearance, makeTeam, startBattle, startNextStage } from "../shared/arena";
import { ALL_TYPES } from "../shared/battle";
import catalog from "../shared/mega-catalog.json";
import { megaFormsFor } from "../shared/mega";

it("makes all 96 distinct Mega forms available as actions for their 87 species", () => {
  const species = Object.keys(catalog);
  const names = new Set<string>();
  const images = new Set<string>();
  const opponent = { id: "opponent", name: "Opponent", rarity: "COMMON", image_url: "/base.png", type_primary: "Normal", type_secondary: null };
  expect(species).toHaveLength(87);
  for (const id of species) {
    const forms = megaFormsFor(id);
    expect(forms.length).toBeGreaterThan(0);
    expect(forms.length).toBeLessThanOrEqual(3);
    for (const [target, form] of forms.entries()) {
      expect(names.has(form.name), form.name).toBe(false);
      names.add(form.name);
      expect(images.has(form.image_url), form.name).toBe(false);
      images.add(form.image_url);
      expect(ALL_TYPES, form.name).toContain(form.type_primary);
      if (form.type_secondary) {
        expect(ALL_TYPES, form.name).toContain(form.type_secondary);
        expect(form.type_secondary, form.name).not.toBe(form.type_primary);
      }
      const ally = { ...opponent, id, name: "Base form", external_id: id };
      const state = startBattle(makeTeam([ally]), makeTeam([opponent]));
      const result = applyAction(state, "CHILD", "MEGA", () => 0.99, target);
      expect(activeFighter(result, "CHILD")).toMatchObject({
        id, name: form.name, type_primary: form.type_primary, type_secondary: form.type_secondary,
      });
      const transformed = activeFighter(result, "CHILD");
      expect(fighterAppearance(transformed).image_url).toBe(form.image_url);
      expect(fighterAppearance(transformed, false)).toMatchObject({ name: "Base form", image_url: ally.image_url });
      expect(fighterAppearance(activeFighter(startNextStage(result, makeTeam([opponent])), "CHILD")).image_url).toBe(ally.image_url);
    }
  }
  expect(names.size).toBe(96);
  expect(images.size).toBe(96);
  expect(megaFormsFor("678").map((form) => form.name)).toEqual(["Mega Meowstic"]);
  expect(megaFormsFor("801").map((form) => form.name)).toEqual(["Mega Magearna", "Mega Magearna (Original Color)"]);
  for (const id of ["25", "133", "382", "383", "1025"]) expect(megaFormsFor(id)).toHaveLength(0);
});

it("resolves artwork for previously saved Mega battles without a new stored field", () => {
  const saved = {
    id: "char_charizard", external_id: "6", name: "Mega Charizard Y",
    image_url: "/charizard.png", type_primary: "Fire", type_secondary: "Flying",
    stats: { hp: 100, atk: 30, def: 20, eva: 0, crit: 0 }, rarity: "EPIC",
    hp: 80, statuses: [], damageDealt: 0, guard: false,
    beforeMega: { name: "Charizard", type_primary: "Fire", type_secondary: "Flying", atk: 25, def: 18 },
  };
  expect(fighterAppearance(saved).image_url).toMatch(/\/10035\.png$/);
  expect(fighterAppearance(saved, false).image_url).toBe(saved.image_url);
});

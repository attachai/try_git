import { expect, it } from "vitest";
import { activeFighter, applyAction, makeTeam, startBattle } from "../shared/arena";
import { ALL_TYPES } from "../shared/battle";
import catalog from "../shared/mega-catalog.json";
import { megaFormsFor } from "../shared/mega";

it("makes all 96 distinct Mega forms available as actions for their 87 species", () => {
  const species = Object.keys(catalog);
  const names = new Set<string>();
  const opponent = { id: "opponent", name: "Opponent", rarity: "COMMON", image_url: "", type_primary: "Normal", type_secondary: null };
  expect(species).toHaveLength(87);
  for (const id of species) {
    const forms = megaFormsFor(id);
    expect(forms.length).toBeGreaterThan(0);
    expect(forms.length).toBeLessThanOrEqual(3);
    for (const [target, form] of forms.entries()) {
      expect(names.has(form.name), form.name).toBe(false);
      names.add(form.name);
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
    }
  }
  expect(names.size).toBe(96);
  expect(megaFormsFor("678").map((form) => form.name)).toEqual(["Mega Meowstic"]);
  expect(megaFormsFor("801").map((form) => form.name)).toEqual(["Mega Magearna", "Mega Magearna (Original Color)"]);
  for (const id of ["25", "133", "382", "383", "1025"]) expect(megaFormsFor(id)).toHaveLength(0);
});

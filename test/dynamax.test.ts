import { expect, it } from "vitest";
import { activeFighter, applyAction, fighterAppearance, makeTeam, startBattle, startNextStage } from "../shared/arena";
import { canDynamax, gigantamaxFormsFor } from "../shared/dynamax";
import dynamaxSpecies from "../shared/dynamax-species.json";
import gigantamaxCatalog from "../shared/gigantamax-catalog.json";

const steady = () => 0.99;
const monster = (id: string, type = "Normal") =>
  ({ id, external_id: id, name: "Base " + id, type_primary: type, type_secondary: null, image_url: "/base.png", rarity: "COMMON" });

function battle(id: string, type?: string) {
  const foe = makeTeam([monster("143")]);
  foe.fighters[0].hp = foe.fighters[0].stats.hp = 5000;
  return startBattle(makeTeam([monster(id, type), monster("25")]), foe);
}

it("supports 665 eligible species and all 34 documented Gigantamax entries", () => {
  expect(new Set(dynamaxSpecies).size).toBe(665);
  expect([888, 889, 890, 906, 1025].some((id) => canDynamax(String(id)))).toBe(false);
  expect(Object.keys(gigantamaxCatalog)).toHaveLength(32);
  const images = new Set<string>();
  for (const id of Object.keys(gigantamaxCatalog)) {
    expect(canDynamax(id)).toBe(true);
    for (const [target, form] of gigantamaxFormsFor(id).entries()) {
      const state = applyAction(battle(id), "CHILD", "GIGANTAMAX", steady, target);
      const fighter = activeFighter(state, "CHILD");
      expect(fighterAppearance(fighter)).toMatchObject(form);
      expect(fighterAppearance(fighter, true, null).image_url).toBe("/base.png");
      expect(state.events).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "max", move: form.name }),
        expect.objectContaining({ kind: "special", move: form.move, type: form.moveType }),
      ]));
      images.add(form.image_url);
    }
  }
  expect(images.size).toBe(34);
});

it("includes the four additional playable Masters EX species and shows Hisuian Electrode", () => {
  expect(["101", "286", "323", "604"].every(canDynamax)).toBe(true);
  const state = applyAction(battle("101", "Electric"), "CHILD", "DYNAMAX", steady);
  const fighter = activeFighter(state, "CHILD");
  expect(fighterAppearance(fighter)).toMatchObject({ name: "Dynamax Hisuian Electrode", type_secondary: "Grass", image_url: expect.stringMatching(/10232\.png$/) });
  expect(state.events).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "special", move: "Max Overgrowth", type: "Grass" })]));
  expect(fighterAppearance(fighter, true, null)).toMatchObject({ name: "Base 101", type_secondary: null });
});

it("spends the first of three turns on the Max Move and restores HP without healing", () => {
  const original = battle("25", "Electric");
  const base = activeFighter(original, "CHILD");
  base.hp = Math.floor(base.stats.hp / 2);
  const maxed = applyAction(original, "CHILD", "DYNAMAX", steady);
  const giant = activeFighter(maxed, "CHILD");
  expect(giant.stats.hp).toBe(Math.round(base.stats.hp * 1.5));
  expect(giant.hp).toBe(Math.ceil(base.hp * giant.stats.hp / base.stats.hp));
  expect(giant.maxForm?.turns).toBe(2);
  expect(maxed.events).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "special", move: "Max Lightning" })]));
  let state = applyAction(maxed, "PARENT", "GUARD", steady);
  expect(() => applyAction(state, "CHILD", "SPECIAL", steady)).toThrow("ระหว่างขยายร่าง");
  state = applyAction(state, "CHILD", "GUARD", steady);
  state = applyAction(state, "PARENT", "GUARD", steady);
  state = applyAction(state, "CHILD", "GUARD", steady);
  expect(activeFighter(state, "CHILD")).toMatchObject({ hp: base.hp, stats: { hp: base.stats.hp } });
  expect(activeFighter(state, "CHILD").maxForm).toBeUndefined();
  expect(state.events).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "maxEnd" })]));
});

it("prevents stacking Mega and Max, ends a switched form, and restores eligibility next round", () => {
  const charizard = battle("6", "Fire");
  const mega = applyAction(charizard, "CHILD", "MEGA", steady, 0);
  const afterMega = applyAction(mega, "PARENT", "GUARD", steady);
  expect(() => applyAction(afterMega, "CHILD", "DYNAMAX", steady)).toThrow("ทีมใช้การแปลงร่างไปแล้ว");
  const gmax = applyAction(charizard, "CHILD", "GIGANTAMAX", steady);
  const afterMax = applyAction(gmax, "PARENT", "GUARD", steady);
  expect(() => applyAction(afterMax, "CHILD", "MEGA", steady, 1)).toThrow("ทีมใช้การแปลงร่างไปแล้ว");
  const switched = applyAction(afterMax, "CHILD", "SWITCH", steady, 1);
  expect(switched.teams.CHILD.fighters[0].maxForm).toBeUndefined();
  expect(switched.teams.CHILD.fighters[0].stats.hp).toBe(charizard.teams.CHILD.fighters[0].stats.hp);
  expect(switched.teams.CHILD.maxUsed).toBe(true);
  const next = startNextStage(gmax, makeTeam([monster("12")]));
  expect(next.teams.CHILD.maxUsed).toBeUndefined();
  expect(activeFighter(next, "CHILD").maxForm).toBeUndefined();
  expect(() => applyAction(battle("890"), "CHILD", "DYNAMAX", steady)).toThrow("ตัวนี้ใช้ Dynamax ไม่ได้");
  expect(() => applyAction(battle("26"), "CHILD", "GIGANTAMAX", steady)).toThrow("เลือกร่าง Gigantamax ที่ใช้ได้");
  expect(() => applyAction(battle("892"), "CHILD", "GIGANTAMAX", steady)).toThrow("เลือกร่าง Gigantamax ที่ใช้ได้");
});

it("returns both teams to normal when the Max Move ends the fight", () => {
  const initial = battle("6", "Fire");
  activeFighter(initial, "PARENT").hp = 1;
  const ended = applyAction(initial, "CHILD", "GIGANTAMAX", steady);
  expect(ended.winner).toBe("CHILD");
  expect(activeFighter(ended, "CHILD").maxForm).toBeUndefined();
  expect(ended.events?.map(({ kind }) => kind)).toContain("max");
  expect(ended.events?.map(({ kind }) => kind).slice(-2)).toEqual(["maxEnd", "win"]);
});

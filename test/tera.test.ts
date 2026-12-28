import { expect, it } from "vitest";
import { activeFighter, applyAction, battleTypeMultiplier, fighterAppearance, makeTeam, specialCost, startBattle, startNextStage, transformationUsed } from "../shared/arena";
import { ALL_TYPES } from "../shared/battle";
import { STELLAR, TERA_TYPES } from "../shared/tera";

const steady = () => 0.99;
const battle = () => startBattle(makeTeam([
  { id: "6", external_id: "6", name: "Charizard", type_primary: "Fire", type_secondary: "Flying", image_url: "", rarity: "COMMON" },
  { id: "25", external_id: "25", name: "Pikachu", type_primary: "Electric", type_secondary: null, image_url: "", rarity: "COMMON" },
]), makeTeam([
  { id: "143", name: "Snorlax", type_primary: "Normal", type_secondary: null, image_url: "", rarity: "COMMON" },
]));

it("offers all 19 distinct Tera types and applies the selected defensive typing", () => {
  expect(TERA_TYPES).toEqual([...ALL_TYPES, STELLAR]);
  expect(new Set(TERA_TYPES).size).toBe(19);
  const initial = battle();
  const original = activeFighter(initial, "CHILD");
  for (const [index, type] of TERA_TYPES.entries()) {
    const next = applyAction(initial, "CHILD", "TERA", steady, index);
    const fighter = activeFighter(next, "CHILD");
    expect(next.turn).toBe("PARENT");
    expect(fighter).toMatchObject({ hp: original.hp, stats: original.stats, type_primary: "Fire", type_secondary: "Flying", tera: { type } });
    expect(next.events).toContainEqual(expect.objectContaining({ kind: "tera", side: "CHILD", index: 0, type }));
    expect(fighterAppearance(fighter)).toMatchObject(type === STELLAR
      ? { type_primary: "Fire", type_secondary: "Flying" }
      : { type_primary: type, type_secondary: null });
    expect(fighterAppearance(fighter, true, null, null)).toMatchObject({ type_primary: "Fire", type_secondary: "Flying" });
  }
  const steel = applyAction(initial, "CHILD", "TERA", steady, TERA_TYPES.indexOf("Steel"));
  expect(battleTypeMultiplier("Rock", original)).toBe(2);
  expect(battleTypeMultiplier("Rock", activeFighter(steel, "CHILD"))).toBe(0.7);
});

it("unlocks Tera Blast at the normal special cost and makes Stellar effective against a Tera defender", () => {
  const initial = battle();
  expect(() => applyAction(initial, "CHILD", "TERA_BLAST", steady)).toThrow("แปลงร่างเทราก่อน");
  let state = applyAction(initial, "CHILD", "TERA", steady, TERA_TYPES.indexOf(STELLAR));
  expect(battleTypeMultiplier("Rock", activeFighter(state, "CHILD"))).toBe(2);
  expect(battleTypeMultiplier(STELLAR, activeFighter(state, "PARENT"))).toBe(1);
  state = applyAction(state, "PARENT", "TERA", steady, TERA_TYPES.indexOf("Fairy"));
  expect(() => applyAction(state, "CHILD", "TERA_BLAST", steady)).toThrow("พลังไม่พอ");
  state.teams.CHILD.energy = specialCost(state);
  state = applyAction(state, "CHILD", "TERA_BLAST", steady);
  expect(state.events).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "special", move: "Tera Blast", type: STELLAR }),
    expect.objectContaining({ kind: "hit", multiplier: 2 }),
  ]));
  expect(state.teams.CHILD.energy).toBe(1); // One energy earned at the end of the turn.
  expect(activeFighter(state, "CHILD").tera?.boostedTypes).toEqual([STELLAR]);
});

it("boosts regular matching attacks repeatedly, and Stellar attacks once per move type", () => {
  function damageFor(type: string) {
    const initial = battle();
    const defender = activeFighter(initial, "PARENT");
    defender.hp = defender.stats.hp = 5000;
    let state = applyAction(initial, "CHILD", "TERA", steady, TERA_TYPES.indexOf(type));
    const damages: number[] = [];
    for (let turn = 0; turn < 2; turn++) {
      state = applyAction(state, "PARENT", "GUARD", steady);
      state = applyAction(state, "CHILD", "ATTACK", steady);
      damages.push(state.events!.filter(({ kind }) => kind === "hit").at(-1)!.amount!);
    }
    return { damages, form: activeFighter(state, "CHILD").tera };
  }
  const fire = damageFor("Fire");
  const steel = damageFor("Steel");
  const stellar = damageFor(STELLAR);
  expect(fire.damages[0]).toBeGreaterThan(steel.damages[0]);
  expect(fire.damages).toEqual([fire.damages[0], fire.damages[0]]);
  expect(stellar.damages).toEqual([fire.damages[0], steel.damages[0]]);
  expect(stellar.form?.boostedTypes).toEqual(["Fire"]);
});

it("shares the transformation quota, keeps Tera when switching, and resets it for the next fight", () => {
  const initial = battle();
  expect(() => applyAction(initial, "CHILD", "TERA", steady)).toThrow("เลือกธาตุเทรา");
  expect(() => applyAction(initial, "CHILD", "TERA", steady, 19)).toThrow("เลือกธาตุเทรา");
  for (const action of ["MEGA", "DYNAMAX", "GIGANTAMAX"] as const) {
    const transformed = applyAction(initial, "CHILD", action, steady, 0);
    const ready = applyAction(transformed, "PARENT", "GUARD", steady);
    expect(() => applyAction(ready, "CHILD", "TERA", steady, 0)).toThrow("ทีมใช้การแปลงร่างไปแล้ว");
  }
  const tera = applyAction(initial, "CHILD", "TERA", steady, 0);
  const ready = applyAction(tera, "PARENT", "GUARD", steady);
  for (const action of ["TERA", "MEGA", "DYNAMAX", "GIGANTAMAX"] as const) {
    expect(() => applyAction(ready, "CHILD", action, steady, 0)).toThrow("ทีมใช้การแปลงร่างไปแล้ว");
  }
  const switched = applyAction(ready, "CHILD", "SWITCH", steady, 1);
  expect(activeFighter(switched, "CHILD").tera).toBeUndefined();
  expect(switched.teams.CHILD.fighters[0].tera?.type).toBe(TERA_TYPES[0]);
  expect(transformationUsed(switched.teams.CHILD)).toBe(true);
  const next = startNextStage(switched, initial.teams.PARENT);
  expect(next.teams.CHILD.fighters[0].tera).toBeUndefined();
  expect(transformationUsed(next.teams.CHILD)).toBe(false);
});

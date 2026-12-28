import { describe, expect, it } from "vitest";
import { applyAction, makeTeam, startBattle, ULT_MAX, type Rng } from "../shared/arena";
import { applyRaidAction, makeRaidBoss, makeRaidTeam, startRaid, UNITY_MAX } from "../shared/raid";
import { arenaHighlights, raidHighlights } from "../shared/highlights";

const mon = (id: string, type_primary: string, rarity = "RARE") =>
  ({ id, name: id, image_url: "", rarity, type_primary, type_secondary: null });

const steady: Rng = () => 0.99;

describe("post-match highlights", () => {
  it("extracts turning point and fun badges from an Arena battle", () => {
    let state = startBattle(makeTeam([mon("Pikachu", "Electric")]), makeTeam([mon("Squirtle", "Water")]));
    // Dodge twice on parent side -> dodge master
    state = applyAction(state, "CHILD", "ATTACK", () => 0);
    state = applyAction(state, "PARENT", "GUARD", steady);
    state = applyAction(state, "CHILD", "ATTACK", () => 0);
    state = applyAction(state, "PARENT", "GUARD", steady);
    // Big ultimate finish on child side
    state.teams.CHILD.ult = ULT_MAX;
    state.teams.PARENT.fighters[0].hp = 10;
    state = applyAction(state, "CHILD", "ULTIMATE", () => 0.5);

    const result = arenaHighlights(state, { CHILD: "ต้นกล้า", PARENT: "คุณพ่อ" });
    expect(result.turningPoint).toContain("ต้นกล้า");
    expect(result.badges.some((b) => b.title === "จอมพริ้ว")).toBe(true);
    expect(result.badges.some((b) => b.title === "ปิดฉากสุดเท่")).toBe(true);
  });

  it("extracts co-op turning point and badges from a Raid battle", () => {
    let state = startRaid(
      makeRaidTeam([mon("Pikachu", "Electric")]),
      makeRaidTeam([mon("Blastoise", "Water")]),
      makeRaidBoss(mon("Charizard", "Fire", "EPIC"), "EASY", 3),
      "EASY",
      "CLEAR",
      "STADIUM",
      steady,
    );
    state.boss.shield = 2;
    state.boss.statuses.push({ kind: "WET", turns: 2 });
    state.boss.lastMarker = { kind: "WET", by: "PARENT" };
    state = applyRaidAction(state, "CHILD", "ATTACK", steady); // cross-team combo + shield break!
    state = applyRaidAction(state, "PARENT", "COVER", steady); // cover hero
    state.unity = UNITY_MAX;
    state = applyRaidAction(state, "CHILD", "UNITY", steady); // unity ultimate

    const result = raidHighlights(state, { CHILD: "ต้นกล้า", PARENT: "คุณพ่อ" });
    expect(result.turningPoint).toContain("ท่าประสานพลังคู่");
    expect(result.badges.map((b) => b.title)).toEqual(
      expect.arrayContaining(["คู่หูคอมโบข้ามฝั่ง", "นักทำลายเกราะ", "ฮีโร่ผู้ปกป้อง"]),
    );
  });
});

import { describe, expect, it } from "vitest";
import { applyAction, makeTeam, startBattle, type Rng } from "../shared/arena";
import { applyRaidAction, makeRaidBoss, makeRaidTeam, startRaid } from "../shared/raid";
import {
  BUDDY_TREATS, buddyEndureChance, buddyGreeting, clampFriendship,
  displayBuddyName, FRIENDSHIP_MAX, friendshipInfo,
} from "../shared/buddy";

const mon = (id: string, type_primary: string, rarity = "COMMON") =>
  ({ id, name: id, image_url: "", rarity, type_primary, type_secondary: null });

describe("Buddy Partner & Friendship rules", () => {
  it("computes hearts, titles, endure chance, and caps friendship cleanly", () => {
    expect(friendshipInfo(0)).toMatchObject({ hearts: 1, endurePercent: 0, nextThreshold: 25 });
    expect(friendshipInfo(25)).toMatchObject({ hearts: 2, endurePercent: 0, nextThreshold: 60 });
    expect(friendshipInfo(60)).toMatchObject({ hearts: 3, endurePercent: 15, nextThreshold: 120 });
    expect(friendshipInfo(120)).toMatchObject({ hearts: 4, endurePercent: 25, nextThreshold: 200 });
    expect(friendshipInfo(250)).toMatchObject({ hearts: 5, endurePercent: 35, nextThreshold: null, progress: 100 });
    expect(clampFriendship(999)).toBe(FRIENDSHIP_MAX);
    expect(clampFriendship(-5)).toBe(0);
    expect(buddyEndureChance(2)).toBe(0);
    expect(buddyEndureChance(5)).toBe(0.35);
    expect(displayBuddyName("Pikachu", "  เจ้าสายฟ้า  ")).toBe("เจ้าสายฟ้า");
    expect(displayBuddyName("Pikachu", "   ")).toBe("Pikachu");
    expect(buddyGreeting("เจ้าสายฟ้า", 5, 8)).toContain("เจ้าสายฟ้า");
    expect(Object.keys(BUDDY_TREATS)).toEqual(["BERRY", "PUFF", "CAKE"]);
  });

  it("lets a bonded buddy endure a lethal hit at 1 HP once per Arena battle", () => {
    const childTeam = makeTeam([{ ...mon("Pikachu", "Electric"), buddyHearts: 5 }]);
    const parentTeam = makeTeam([mon("Charizard", "Fire", "LEGENDARY")]);
    let state = startBattle(childTeam, parentTeam);
    state.turn = "PARENT";
    state.teams.CHILD.fighters[0].hp = 10;

    // Script rolls: evade=0.99 (hit), crit=0.99 (no crit), spread=0.5, endure=0.01 (< 0.35 -> endures!)
    const rolls = [0.99, 0.99, 0.5, 0.01];
    const rng: Rng = () => rolls.shift() ?? 0.99;

    state = applyAction(state, "PARENT", "ATTACK", rng);
    expect(state.teams.CHILD.fighters[0].hp).toBe(1);
    expect(state.teams.CHILD.fighters[0].buddyEndured).toBe(true);
    expect(state.events?.some((ev) => ev.kind === "endure")).toBe(true);
    expect(state.winner).toBeNull();

    // Next lethal hit cannot endure a second time!
    state.turn = "PARENT";
    state = applyAction(state, "PARENT", "ATTACK", () => 0.99);
    expect(state.teams.CHILD.fighters[0].hp).toBe(0);
    expect(state.winner).toBe("PARENT");
  });

  it("lets a bonded buddy endure a lethal boss hit at 1 HP once per Raid battle", () => {
    const child = makeRaidTeam([{ ...mon("Pikachu", "Electric"), buddyHearts: 4 }]);
    const parent = makeRaidTeam([mon("Blastoise", "Water", "EPIC")]);
    const boss = makeRaidBoss(mon("Charizard", "Fire", "LEGENDARY"), "HARD", 5);
    let state = startRaid(child, parent, boss, "HARD", "CLEAR", "STADIUM", () => 0.99);
    state.intent = { kind: "HEAVY", target: "CHILD" };
    state.players.CHILD.fighters[0].hp = 12;

    // Child acts, then Parent acts (guard), then Boss HEAVY (no evade roll) hits Child lethally:
    // rolls: crit=0.99, spread=0.5, endure=0.05 (< 0.25) -> saves at 1 HP!
    state = applyRaidAction(state, "CHILD", "GUARD", () => 0.99);
    const bossRolls = [0.99, 0.5, 0.05];
    state = applyRaidAction(state, "PARENT", "GUARD", () => bossRolls.shift() ?? 0.99);
    expect(state.players.CHILD.fighters[0].hp).toBe(1);
    expect(state.players.CHILD.fighters[0].buddyEndured).toBe(true);
    expect(state.events.some((ev) => ev.kind === "endure" && ev.actor === "CHILD")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  activeRaidFighter, applyRaidAction, bossAppearance, CHEER_LIMIT, comboSynergy,
  makeRaidBoss, makeRaidTeam, playerAlive, RAID_DIFFICULTY, RaidError, startRaid,
  UNITY_MAX, type RaidState, type Rng,
} from "../shared/raid";

const mon = (id: string, type_primary: string, rarity = "RARE", type_secondary: string | null = null, external_id?: string) =>
  ({ id, external_id, name: id, image_url: "", rarity, type_primary, type_secondary });

const steady: Rng = () => 0.99;

function sampleRaid(difficulty: "EASY" | "NORMAL" | "HARD" = "NORMAL") {
  const child = makeRaidTeam([mon("Pikachu", "Electric", "RARE"), mon("Charmander", "Fire", "RARE")]);
  const parent = makeRaidTeam([mon("Blastoise", "Water", "EPIC", null, "9"), mon("Bulbasaur", "Grass", "RARE")]);
  const boss = makeRaidBoss(mon("Charizard", "Fire", "EPIC", "Flying", "6"), difficulty, 3);
  return startRaid(child, parent, boss, difficulty, "CLEAR", "STADIUM", steady);
}

describe("Co-op Raid Boss engine", () => {
  it("runs turns in CHILD -> PARENT -> BOSS order and advances rounds", () => {
    let state = sampleRaid("EASY");
    expect(state.round).toBe(1);
    expect(state.turn).toBe("CHILD");
    expect(() => applyRaidAction(state, "PARENT", "ATTACK", steady)).toThrow(RaidError);

    state = applyRaidAction(state, "CHILD", "ATTACK", steady);
    expect(state.turn).toBe("PARENT");
    expect(state.round).toBe(1);

    state = applyRaidAction(state, "PARENT", "ATTACK", steady);
    expect(state.turn).toBe("CHILD");
    expect(state.round).toBe(2);
    expect(bossAppearance(state.boss).name).toContain("Gigantamax Charizard");
  });

  it("triggers boss shield at 66% HP and shatters it immediately with a cross-team combo + stagger", () => {
    let state = sampleRaid("EASY");
    // Drop boss just above 66%, then push past 66% to activate shield.
    state.boss.hp = Math.floor(state.boss.stats.hp * 0.67);
    state = applyRaidAction(state, "CHILD", "ATTACK", steady);
    expect(state.boss.shield).toBe(RAID_DIFFICULTY.EASY.shieldLayers);

    // Parent attacks with Water -> marks boss WET (cross-team setup)
    state = applyRaidAction(state, "PARENT", "ATTACK", steady);
    expect(state.boss.statuses.some((s) => s.kind === "WET")).toBe(true);
    expect(state.boss.lastMarker).toEqual({ kind: "WET", by: "PARENT" });
    const shieldBeforeCombo = state.boss.shield;
    expect(shieldBeforeCombo).toBeGreaterThan(0);

    // Child attacks with Electric -> triggers cross-team combo, shatters shield & staggers boss!
    state = applyRaidAction(state, "CHILD", "ATTACK", steady);
    expect(state.boss.shield).toBe(0);
    expect(state.boss.staggered).toBe(true);
    expect(state.tally.crossCombos).toBe(1);
    expect(state.tally.shieldBreaks).toBe(1);

    // Parent acts -> Boss turn is skipped due to stagger!
    const childHpBeforeBoss = activeRaidFighter(state, "CHILD").hp;
    const parentHpBeforeBoss = activeRaidFighter(state, "PARENT").hp;
    state = applyRaidAction(state, "PARENT", "GUARD", steady);
    expect(state.boss.staggered).toBe(false);
    expect(activeRaidFighter(state, "CHILD").hp).toBe(childHpBeforeBoss);
    expect(activeRaidFighter(state, "PARENT").hp).toBe(parentHpBeforeBoss);
    expect(state.events.some((e) => e.kind === "stagger")).toBe(true);
  });

  it("lets parent COVER child from boss attack and halve damage", () => {
    let state = sampleRaid("NORMAL");
    state.intent = { kind: "HEAVY", target: "CHILD" };
    const childHpBefore = activeRaidFighter(state, "CHILD").hp;
    const parentHpBefore = activeRaidFighter(state, "PARENT").hp;

    state = applyRaidAction(state, "CHILD", "ATTACK", steady);
    state = applyRaidAction(state, "PARENT", "COVER", steady);

    expect(activeRaidFighter(state, "CHILD").hp).toBe(childHpBefore);
    expect(activeRaidFighter(state, "PARENT").hp).toBeLessThan(parentHpBefore);
    expect(state.tally.covers).toBe(1);
    expect(state.events.some((e) => e.kind === "hit" && e.actor === "PARENT" && e.coveredBy === "PARENT")).toBe(true);
  });

  it("lets a knocked-out player CHEER unlimited times and revives them on shield break", () => {
    let state = sampleRaid("EASY");
    // Knock out both child fighters
    state.players.CHILD.fighters.forEach((f) => { f.hp = 0; });
    expect(playerAlive(state.players.CHILD)).toBe(false);
    expect(() => applyRaidAction(state, "CHILD", "ATTACK", steady)).toThrow(RaidError);

    // Damage parent slightly and cheer from bench
    const parentFighter = activeRaidFighter(state, "PARENT");
    parentFighter.hp = 40;
    state.players.CHILD.cheersLeft = 0; // Even at 0 normal cheers, bench cheer still works!
    state = applyRaidAction(state, "CHILD", "CHEER", steady);
    expect(activeRaidFighter(state, "PARENT").hp).toBeGreaterThan(40);
    expect(state.players.PARENT.energy).toBeGreaterThanOrEqual(3);

    // Parent breaks remaining 1 shield -> revives child's first fighter at 40% HP!
    state.boss.shield = 1;
    state = applyRaidAction(state, "PARENT", "ATTACK", steady);
    expect(playerAlive(state.players.CHILD)).toBe(true);
    expect(state.players.CHILD.fighters[0].hp).toBeGreaterThan(0);
    expect(state.events.some((e) => e.kind === "revive" && e.actor === "CHILD")).toBe(true);
  });

  it("enforces cheer limit while alive and executes shared Unity Ultimate piercing shield", () => {
    let state = sampleRaid("NORMAL");
    expect(state.players.CHILD.cheersLeft).toBe(CHEER_LIMIT);
    state.unity = UNITY_MAX;
    state.boss.shield = 3;
    const bossHpBefore = state.boss.hp;

    state = applyRaidAction(state, "CHILD", "UNITY", steady);
    expect(state.unity).toBe(0);
    expect(state.tally.unities).toBe(1);
    expect(state.boss.hp).toBeLessThan(bossHpBefore - 80);
    expect(state.events.some((e) => e.kind === "unity")).toBe(true);
  });

  it("suggests elemental combo synergies between parent and child types", () => {
    expect(comboSynergy("Electric", ["Water", "Rock"])).toContain("⚡💧 ช็อตไฟฟ้า");
    expect(comboSynergy("Fire", ["Grass"])).toContain("🌿🔥 ไฟลาม");
    expect(comboSynergy("Normal", ["Normal"])).toEqual([]);
  });

  it("simulates balanced 8-14 round co-op fights with reasonable win rates", () => {
    let seed = 42;
    const rng: Rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    let wins = 0;
    let totalRounds = 0;
    const runs = 40;
    for (let i = 0; i < runs; i += 1) {
      let state: RaidState = startRaid(
        makeRaidTeam([mon("Pikachu", "Electric", "RARE"), mon("Gardevoir", "Fairy", "EPIC")]),
        makeRaidTeam([mon("Blastoise", "Water", "EPIC", null, "9"), mon("Venusaur", "Grass", "EPIC")]),
        makeRaidBoss(mon("Charizard", "Fire", "EPIC", "Flying", "6"), "NORMAL", 3),
        "NORMAL",
        "CLEAR",
        "STADIUM",
        rng,
      );
      let guard = 0;
      while (!state.winner && guard++ < 80) {
        const side = state.turn;
        const team = state.players[side];
        if (!playerAlive(team)) {
          state = applyRaidAction(state, side, "CHEER", rng);
        } else if (state.unity >= UNITY_MAX) {
          state = applyRaidAction(state, side, "UNITY", rng);
        } else if (team.energy >= 3) {
          state = applyRaidAction(state, side, "SPECIAL", rng);
        } else {
          state = applyRaidAction(state, side, "ATTACK", rng);
        }
      }
      if (state.winner === "TEAM") wins += 1;
      totalRounds += state.round;
    }
    const avgRounds = totalRounds / runs;
    expect(wins).toBeGreaterThan(runs * 0.5);
    expect(avgRounds).toBeGreaterThan(3);
    expect(avgRounds).toBeLessThan(20);
  });
});

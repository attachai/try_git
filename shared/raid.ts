// Co-op Raid Boss battle engine: Parent + Child (2 monsters each) vs 1 Giant Raid Boss.
// Pure and deterministic: callers inject `rng`, so the Worker uses crypto randomness
// and unit tests can script every roll and simulate balance.
import { baseDamage, computeStats, type Stats } from "./battle";
import {
  battleTypeMultiplier, COMBOS, ENERGY_MAX, EVADE_CAP, EVENT_LIMIT, fighterAppearance,
  LOG_LIMIT, makeFighter, megaUsed, rollWeather, SMALL_TEAM_HP_BONUS, SPECIALS, specialCost,
  STATUS_INFO, teraUsed, THEMES, ULTIMATE_NAMES,
  WEATHER, WEATHER_KINDS, WEATHER_ROUNDS, weatherMultiplier,
  type Fighter, type Rng, type StatusKind, type ThemeKind, type WeatherKind,
} from "./arena";
import {
  canDynamax, dynamaxAppearance, gigantamaxFormsFor, MAX_HP_MULTIPLIER, MAX_MOVE_POWER,
  MAX_TURNS, maxMoveFor, type MaxForm,
} from "./dynamax";
import { megaFormsFor, type MegaForm } from "./mega";
import { teraAttackBoost, TERA_BLAST_POWER, TERA_TYPES } from "./tera";
import { buddyEndureChance } from "./buddy";
import { TYPE_ICON, TYPE_INFO } from "./types";

export type RaidPlayer = "CHILD" | "PARENT";
export type RaidActor = RaidPlayer | "BOSS";
export type RaidDifficulty = "EASY" | "NORMAL" | "HARD";
export type RaidAction =
  | "ATTACK" | "SPECIAL" | "GUARD" | "COVER" | "CHEER" | "UNITY"
  | "SWITCH" | "MEGA" | "DYNAMAX" | "GIGANTAMAX" | "TERA" | "TERA_BLAST";

export type BossIntent =
  | { kind: "ATTACK"; target: RaidPlayer }
  | { kind: "HEAVY"; target: RaidPlayer }
  | { kind: "SWEEP" };

export type RaidTeam = {
  fighters: Fighter[];
  active: number;
  energy: number;
  maxUsed?: boolean;
  cheersLeft: number;
  covering: boolean;
  damageDealt: number;
  combosTriggered: number;
  coversUsed: number;
  cheersUsed: number;
};

export type RaidBoss = Fighter & {
  shield: number;
  maxShield: number;
  shieldStage: number; // 0 = initial, 1 = 66% triggered, 2 = 33% triggered
  staggered: boolean;
  gmaxTarget?: number;
  lastMarker?: { kind: StatusKind; by: RaidPlayer } | null;
};

export type RaidEvent = {
  seq: number;
  kind:
    | "attack" | "special" | "unity" | "hit" | "miss" | "heal" | "status" | "buff" | "tick"
    | "guard" | "cover" | "cheer" | "paralyzed" | "faint" | "switch" | "revive"
    | "shieldUp" | "shieldHit" | "shieldBreak" | "stagger" | "bossIntent"
    | "weather" | "combo" | "mega" | "max" | "maxEnd" | "tera" | "endure" | "win" | "lose";
  actor: RaidActor;
  index?: number;
  target?: RaidActor;
  hp?: number;
  max?: number;
  shield?: number;
  amount?: number;
  crit?: boolean;
  multiplier?: number;
  guarded?: boolean;
  coveredBy?: RaidPlayer;
  type?: string;
  move?: string;
  status?: StatusKind;
  weather?: WeatherKind;
  combo?: string;
  crossTeam?: boolean;
  maxForm?: MaxForm;
  intent?: BossIntent;
};

export type RaidState = {
  round: number;
  turn: RaidPlayer;
  difficulty: RaidDifficulty;
  players: Record<RaidPlayer, RaidTeam>;
  boss: RaidBoss;
  unity: number;
  intent: BossIntent;
  weather: WeatherKind;
  weatherUntil?: number;
  theme?: ThemeKind;
  winner: "TEAM" | "BOSS" | null;
  log: string[];
  events: RaidEvent[];
  eventSeq: number;
  tally: {
    combos: number;
    crossCombos: number;
    shieldBreaks: number;
    covers: number;
    cheers: number;
    unities: number;
  };
};

export const RAID_TEAM_SIZE = 2;
export const UNITY_MAX = 100;
export const UNITY_ON_ATTACK = 12;
export const UNITY_ON_SPECIAL = 18;
export const UNITY_ON_GUARD = 10;
export const UNITY_ON_COVER = 15;
export const UNITY_ON_CHEER = 15;
export const UNITY_ON_COMBO = 20;
export const UNITY_ON_CROSS_COMBO = 30;
export const UNITY_ON_SHIELD_BREAK = 20;
export const UNITY_POWER_DUO = 2.8;
export const UNITY_POWER_SOLO = 2.2;
export const CHEER_LIMIT = 2;
export const CHEER_HEAL_RATE = 0.18;
export const CHEER_ENERGY = 2;
export const REVIVE_HP_RATE = 0.4;
export const SHIELD_DAMAGE_MULT = 0.5;
export const SHIELD_THRESHOLDS = [0.66, 0.33] as const;

export const RAID_DIFFICULTY: Record<RaidDifficulty, {
  label: string; stars: string; hpMult: number; atkScale: number; defScale: number; shieldLayers: number;
  rarities: readonly string[];
}> = {
  EASY: { label: "บอสฝึกหัด", stars: "★", hpMult: 3.3, atkScale: 0.78, defScale: 0.85, shieldLayers: 3, rarities: ["RARE", "EPIC"] },
  NORMAL: { label: "บอสยักษ์", stars: "★★", hpMult: 4.3, atkScale: 0.92, defScale: 0.95, shieldLayers: 4, rarities: ["EPIC", "LEGENDARY"] },
  HARD: { label: "บอสตำนาน", stars: "★★★", hpMult: 5.3, atkScale: 1.05, defScale: 1.05, shieldLayers: 4, rarities: ["LEGENDARY"] },
};

export const RAID_PINGS = [
  "💧 แปะน้ำให้แล้ว!",
  "🌿 แปะหญ้าให้แล้ว!",
  "⚡ ปิดคอมโบเลย!",
  "🛡️ ช่วยรับให้หน่อย!",
  "💥 ปล่อยท่าคู่กัน!",
  "🔥 สู้เขานะ!",
  "👏 เก่งมาก!",
  "😆 สนุกจัง!",
] as const;

export const RAID_STAKES = [
  "ชนะบอสได้กินไอติม 🍦",
  "ชนะบอสได้เล่านิทานเพิ่ม 1 เรื่อง 📖",
  "ชนะบอสลูกเลือกเมนูมื้อเย็น 🍛",
  "ชนะบอสได้เล่นต่ออีก 15 นาที ⏰",
  "ชนะบอสกอดกันแน่นๆ 10 วิ 🤗",
] as const;

const BAD_STATUSES: StatusKind[] = ["BURN", "POISON", "PARALYZE", "FREEZE", "FEAR", "CONFUSE", "WET", "GRASSY"];
const MARK_FROM: Partial<Record<string, StatusKind>> = { Water: "WET", Grass: "GRASSY" };
const DOT: Partial<Record<StatusKind, number>> = { BURN: 0.05, POISON: 0.04 };
const PARALYZE_SKIP = 0.25;
const BOSS_HEAVY_POWER = 1.45;
const BOSS_SWEEP_POWER = 0.82;

export class RaidError extends Error {}

type CharacterInfo = Omit<Fighter, "stats" | "hp" | "statuses" | "guard" | "damageDealt">;

export const otherPlayer = (side: RaidPlayer): RaidPlayer => (side === "CHILD" ? "PARENT" : "CHILD");
export const activeRaidFighter = (state: RaidState, side: RaidPlayer) => state.players[side].fighters[state.players[side].active];
export const playerAlive = (team: RaidTeam) => team.fighters.some((fighter) => fighter.hp > 0);
export const teamAlive = (state: RaidState) => playerAlive(state.players.CHILD) || playerAlive(state.players.PARENT);
export const raidHasUsedTransform = (team: RaidTeam) =>
  Boolean(team.maxUsed) || megaUsed(team as unknown as Parameters<typeof megaUsed>[0]) || teraUsed(team as unknown as Parameters<typeof teraUsed>[0]);

export function bossAppearance(boss: RaidBoss) {
  const gmax = gigantamaxFormsFor(boss.external_id);
  if (gmax.length > 0) return gmax[boss.gmaxTarget ?? 0] ?? gmax[0];
  if (canDynamax(boss.external_id)) return dynamaxAppearance(boss);
  return { name: "บอสยักษ์ " + boss.name, type_primary: boss.type_primary, type_secondary: boss.type_secondary, image_url: boss.image_url };
}

export function intentText(intent: BossIntent) {
  if (intent.kind === "SWEEP") return "🌊 บอสเตรียมกวาดโจมตีทั้งสองฝั่ง!";
  const who = intent.target === "CHILD" ? "ฝั่งลูก" : "ฝั่งผู้ปกครอง";
  return intent.kind === "HEAVY" ? "☄️ บอสกำลังชาร์จท่าใหญ่ใส่" + who + "!" : "⚔️ บอสเล็งโจมตี" + who;
}

export function makeRaidTeam(characters: CharacterInfo[], scale = 1): RaidTeam {
  const hpBonus = characters.length < RAID_TEAM_SIZE ? SMALL_TEAM_HP_BONUS : 1;
  const fighters = characters.map((character) => {
    const fighter = makeFighter(character, scale);
    fighter.stats.hp = Math.round(fighter.stats.hp * hpBonus);
    fighter.hp = fighter.stats.hp;
    return fighter;
  });
  return {
    fighters, active: 0, energy: 1, cheersLeft: CHEER_LIMIT, covering: false,
    damageDealt: 0, combosTriggered: 0, coversUsed: 0, cheersUsed: 0,
  };
}

export function makeRaidBoss(character: CharacterInfo, difficulty: RaidDifficulty, level: number): RaidBoss {
  const spec = RAID_DIFFICULTY[difficulty];
  const base = computeStats({ rarity: character.rarity, type_primary: character.type_primary, level });
  const stats: Stats = {
    hp: Math.round(base.hp * spec.hpMult),
    atk: Math.round(base.atk * spec.atkScale),
    def: Math.round(base.def * spec.defScale),
    eva: Math.max(4, Math.round(base.eva * 0.6)), // Bosses shouldn't frustrate kids with frequent dodges
    crit: Math.max(6, Math.round(base.crit * 0.7)),
  };
  const gmax = gigantamaxFormsFor(character.external_id);
  return {
    ...character,
    level,
    stats,
    hp: stats.hp,
    statuses: [],
    guard: false,
    damageDealt: 0,
    shield: 0,
    maxShield: spec.shieldLayers,
    shieldStage: 0,
    staggered: false,
    gmaxTarget: gmax.length > 0 ? 0 : undefined,
    lastMarker: null,
  };
}

export function rollBossIntent(state: Pick<RaidState, "round" | "players" | "boss">, rng: Rng): BossIntent {
  const aliveSides = (["CHILD", "PARENT"] as RaidPlayer[]).filter((side) => playerAlive(state.players[side]));
  const pickTarget = (): RaidPlayer => {
    if (aliveSides.length === 1) return aliveSides[0];
    return rng() < 0.5 ? "CHILD" : "PARENT";
  };
  const roll = rng();
  // Round 1 starts gentler with a single-target attack so parent & child get into rhythm.
  if (state.round === 1) return { kind: "ATTACK", target: pickTarget() };
  if (aliveSides.length === 2 && roll < 0.28) return { kind: "SWEEP" };
  if (roll < 0.62) return { kind: "HEAVY", target: pickTarget() };
  return { kind: "ATTACK", target: pickTarget() };
}

export function startRaid(
  child: RaidTeam,
  parent: RaidTeam,
  boss: RaidBoss,
  difficulty: RaidDifficulty,
  weather: WeatherKind = "CLEAR",
  theme?: ThemeKind,
  rng: Rng = Math.random,
): RaidState {
  const space = theme === "SPACE";
  const state: RaidState = {
    round: 1,
    turn: "CHILD",
    difficulty,
    players: { CHILD: child, PARENT: parent },
    boss,
    unity: 0,
    intent: { kind: "ATTACK", target: "CHILD" },
    weather: space ? "CLEAR" : weather,
    weatherUntil: space ? undefined : 1 + WEATHER_ROUNDS,
    theme,
    winner: null,
    log: [],
    events: [],
    eventSeq: 0,
    tally: { combos: 0, crossCombos: 0, shieldBreaks: 0, covers: 0, cheers: 0, unities: 0 },
  };
  state.intent = rollBossIntent(state, rng);
  const display = bossAppearance(boss);
  push(state, `🐉 บอสยักษ์ ${display.name} ปรากฏตัว! พ่อแม่และลูกร่วมมือกัน!`);
  push(state, intentText(state.intent));
  return state;
}

// Suggests which combo marks a player's types can pair with.
export function comboSynergy(myType: string, partnerTypes: string[]): string[] {
  const matches: string[] = [];
  for (const combo of COMBOS) {
    const markOwner = combo.needs === "WET" ? "Water"
      : combo.needs === "GRASSY" ? "Grass"
      : combo.needs === "BURN" ? "Fire"
      : combo.needs === "FREEZE" ? "Ice" : null;
    if (!markOwner) continue;
    if (myType === markOwner && partnerTypes.some((type) => combo.types.includes(type))) matches.push(combo.name);
    if (combo.types.includes(myType) && partnerTypes.includes(markOwner)) matches.push(combo.name);
  }
  return [...new Set(matches)];
}

const has = (fighter: Fighter, kind: StatusKind) => fighter.statuses.some((status) => status.kind === kind);

function push(state: RaidState, line: string) {
  state.log.push(line);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function emit(state: RaidState, event: Omit<RaidEvent, "seq">) {
  const seq = state.eventSeq + 1;
  state.eventSeq = seq;
  state.events = [...state.events, { ...event, seq }].slice(-EVENT_LIMIT);
}

function gainUnity(state: RaidState, amount: number) {
  state.unity = Math.min(UNITY_MAX, state.unity + amount);
}

function addStatus(fighter: Fighter, kind: StatusKind, turns: number) {
  const existing = fighter.statuses.find((status) => status.kind === kind);
  if (existing) existing.turns = Math.max(existing.turns, turns);
  else fighter.statuses.push({ kind, turns });
}

function effectiveAtk(fighter: Fighter) {
  let atk = fighter.stats.atk;
  if (has(fighter, "RAGE")) atk *= 1.2;
  if (has(fighter, "FEAR")) atk *= 0.8;
  if (has(fighter, "FREEZE")) atk *= 0.7;
  return atk;
}

function effectiveDef(fighter: Fighter) {
  let def = fighter.stats.def;
  if (has(fighter, "ARMOR")) def *= 1.5;
  if (has(fighter, "EXPOSED")) def *= 0.5;
  return def;
}

function effectiveEva(state: RaidState, fighter: Fighter) {
  if (has(fighter, "FREEZE")) return 0;
  let eva = fighter.stats.eva;
  if (state.theme === "SPACE") eva += 10;
  if (state.theme === "FOREST" && (fighter.type_primary === "Grass" || fighter.type_primary === "Bug")) eva += 8;
  if (has(fighter, "SWIFT")) eva += 15;
  if (has(fighter, "CONFUSE")) eva -= 10;
  return Math.max(0, Math.min(EVADE_CAP, eva));
}

const effectiveCrit = (fighter: Fighter) => (has(fighter, "CONFUSE") ? 0 : fighter.stats.crit);

function restoreMaxHp(fighter: Fighter) {
  if (!fighter.maxForm) return;
  const { baseHp } = fighter.maxForm;
  fighter.hp = fighter.hp > 0 ? Math.max(1, Math.floor(fighter.hp * baseHp / fighter.stats.hp)) : 0;
  fighter.stats.hp = baseHp;
  delete fighter.maxForm;
}

function endMax(state: RaidState, side: RaidPlayer) {
  const fighter = activeRaidFighter(state, side);
  if (!fighter.maxForm) return;
  restoreMaxHp(fighter);
  push(state, fighter.name + " กลับร่างปกติแล้ว");
  emit(state, { kind: "maxEnd", actor: side, index: state.players[side].active, hp: fighter.hp, max: fighter.stats.hp });
}

function startMax(state: RaidState, side: RaidPlayer, kind: MaxForm["kind"], target?: number) {
  const team = state.players[side];
  const fighter = activeRaidFighter(state, side);
  if (raidHasUsedTransform(team)) throw new RaidError("ฝั่งคุณใช้การแปลงร่างไปแล้ว");
  if (fighter.hp <= 0 || !canDynamax(fighter.external_id)) throw new RaidError("ตัวนี้ใช้ Dynamax ไม่ได้");
  const forms = gigantamaxFormsFor(fighter.external_id);
  const index = target ?? 0;
  if (kind === "GIGANTAMAX" && (!forms[index] || (target === undefined && forms.length > 1))) {
    throw new RaidError("เลือกร่าง Gigantamax ที่ใช้ได้");
  }
  team.maxUsed = true;
  fighter.maxForm = { kind, target: index, turns: MAX_TURNS, baseHp: fighter.stats.hp };
  fighter.stats.hp = Math.round(fighter.stats.hp * MAX_HP_MULTIPLIER);
  fighter.hp = Math.ceil(fighter.hp * fighter.stats.hp / fighter.maxForm.baseHp);
  const appearance = fighterAppearance(fighter);
  push(state, "☁️ " + appearance.name + " ขยายร่างยักษ์!");
  emit(state, { kind: "max", actor: side, index: team.active, hp: fighter.hp, max: fighter.stats.hp, move: appearance.name, maxForm: { ...fighter.maxForm } });
}

function megaEvolve(fighter: Fighter, form: MegaForm) {
  const { name, type_primary, type_secondary, stats } = fighter;
  fighter.beforeMega = { name, type_primary, type_secondary, atk: stats.atk, def: stats.def };
  fighter.name = form.name;
  fighter.type_primary = form.type_primary;
  fighter.type_secondary = form.type_secondary;
  stats.atk += Math.round(stats.atk * form.attackBonus / 100);
  stats.def += Math.round(stats.def * form.defenseBonus / 100);
}

function reviveDownedAllies(state: RaidState) {
  for (const side of ["CHILD", "PARENT"] as RaidPlayer[]) {
    const team = state.players[side];
    if (playerAlive(team)) continue;
    const hero = team.fighters[0];
    hero.hp = Math.max(1, Math.round(hero.stats.hp * REVIVE_HP_RATE));
    hero.statuses = [];
    team.active = 0;
    const who = side === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(state, `✨ เกราะแตก! ${hero.name} ของ${who}ฟื้นพลังกลับมาสู้ต่อ! (+${hero.hp} HP)`);
    emit(state, { kind: "revive", actor: side, index: 0, hp: hero.hp, max: hero.stats.hp, amount: hero.hp });
  }
}

function checkBossShieldThresholds(state: RaidState) {
  const boss = state.boss;
  if (boss.hp <= 0 || boss.shield > 0) return;
  const share = boss.hp / boss.stats.hp;
  const threshold = SHIELD_THRESHOLDS[boss.shieldStage];
  if (threshold !== undefined && share <= threshold) {
    boss.shieldStage += 1;
    boss.shield = boss.maxShield;
    push(state, `🛡️ บอสกางเกราะพลัง ${boss.shield} ชั้น! ใช้คอมโบหรือชนะทางธาตุเพื่อตีให้แตก!`);
    emit(state, { kind: "shieldUp", actor: "BOSS", shield: boss.shield });
  }
}

function breakBossShield(state: RaidState, reason: string) {
  const boss = state.boss;
  boss.shield = 0;
  boss.staggered = true;
  state.tally.shieldBreaks += 1;
  gainUnity(state, UNITY_ON_SHIELD_BREAK);
  push(state, `💥 เกราะบอสแตกกระจาย! (${reason}) บอสมึนข้ามตา 1 รอบ · พลังประสาน +${UNITY_ON_SHIELD_BREAK}`);
  emit(state, { kind: "shieldBreak", actor: "BOSS", shield: 0 });
  reviveDownedAllies(state);
}

function hitBoss(
  state: RaidState,
  side: RaidPlayer,
  special: (typeof SPECIALS)[string] | null,
  rng: Rng,
  opts: { unity?: boolean; attackType?: string; powerOverride?: number } = {},
) {
  const team = state.players[side];
  const attacker = activeRaidFighter(state, side);
  const partner = activeRaidFighter(state, otherPlayer(side));
  const boss = state.boss;
  const bossDisplay = bossAppearance(boss);
  const type = opts.attackType ?? attacker.type_primary;
  const icon = TYPE_ICON[type] ?? "";
  const unity = Boolean(opts.unity);

  const moveName = unity
    ? "ท่าประสานพลัง " + (ULTIMATE_NAMES[attacker.type_primary] ?? ULTIMATE_NAMES.Normal)
    : special ? special.name : "โจมตี";

  emit(state, {
    kind: unity ? "unity" : special ? "special" : "attack",
    actor: side,
    index: team.active,
    target: "BOSS",
    type,
    move: moveName,
  });

  if (!special && !unity && rng() * 100 < effectiveEva(state, boss)) {
    push(state, `${attacker.name} ⚔️ โจมตี → ${bossDisplay.name} หลบได้! 💨`);
    emit(state, { kind: "miss", actor: "BOSS" });
    return;
  }

  let multiplier = battleTypeMultiplier(type, boss);
  // In a duo Unity attack, pick the better matchup between both active partners!
  if (unity && playerAlive(state.players[otherPlayer(side)])) {
    const partnerMult = battleTypeMultiplier(partner.type_primary, boss);
    if (partnerMult > multiplier) multiplier = partnerMult;
  }

  const combo = COMBOS.find((entry) => entry.types.includes(type) && has(boss, entry.needs));
  const crossTeam = Boolean(combo && boss.lastMarker && boss.lastMarker.kind === combo.needs && boss.lastMarker.by !== side);
  const crit = rng() * 100 < effectiveCrit(attacker) || Boolean(combo?.crit);
  const def = special?.pierce || unity ? 0 : effectiveDef(boss);
  const baseAtk = unity && playerAlive(state.players[otherPlayer(side)])
    ? Math.round((effectiveAtk(attacker) + effectiveAtk(partner)) * 0.62)
    : effectiveAtk(attacker);

  let damage = baseDamage(baseAtk, def, multiplier, rng(), crit);
  if (unity) {
    const power = playerAlive(state.players[otherPlayer(side)]) ? UNITY_POWER_DUO : UNITY_POWER_SOLO;
    damage = Math.round(damage * power);
  } else if (special) {
    damage = Math.round(damage * (opts.powerOverride ?? special.power));
  }

  const field = weatherMultiplier(state.weather, type);
  const teraBoost = teraAttackBoost(attacker.tera, type);
  const comboMult = combo ? (crossTeam ? (combo.multiplier ?? 1) * 1.15 : (combo.multiplier ?? 1)) : 1;
  damage = Math.round(damage * field * comboMult * teraBoost);

  const shielded = boss.shield > 0 && !unity;
  if (shielded) damage = Math.max(5, Math.round(damage * SHIELD_DAMAGE_MULT));

  damage = Math.min(damage, boss.hp);
  boss.hp -= damage;
  attacker.damageDealt += damage;
  team.damageDealt += damage;

  if (!unity) {
    gainUnity(state, special ? UNITY_ON_SPECIAL : UNITY_ON_ATTACK);
    if (state.theme === "STADIUM" && (crit || multiplier >= 1.5)) gainUnity(state, 10);
  }

  const multText = multiplier >= 1.5 ? ` ได้เปรียบ ×${multiplier}!` : multiplier < 1 ? ` แพ้ทาง ×${multiplier}` : "";
  push(
    state,
    `${attacker.name} ${unity ? "💥 " + moveName + "!!" : special ? "🌟 " + icon + " " + moveName : "⚔️ โจมตี"}${multText}`
      + (combo ? (crossTeam ? ` 🤝 คอมโบแท็กทีม ${combo.name}!` : ` 🔗 คอมโบ ${combo.name}!`) : "")
      + (crit ? " คริติคอล! 💥" : "")
      + (shielded ? " (ติดเกราะบอส 🛡️)" : "")
      + ` → ${bossDisplay.name} −${damage} HP (${boss.hp}/${boss.stats.hp})`,
  );

  emit(state, {
    kind: "hit", actor: "BOSS", amount: damage, hp: boss.hp, max: boss.stats.hp,
    crit, multiplier, guarded: shielded, type,
  });

  if (combo) {
    team.combosTriggered += 1;
    state.tally.combos += 1;
    if (crossTeam) state.tally.crossCombos += 1;
    gainUnity(state, crossTeam ? UNITY_ON_CROSS_COMBO : UNITY_ON_COMBO);
    emit(state, { kind: "combo", actor: "BOSS", combo: combo.name, crossTeam });
    if (combo.consume) {
      boss.statuses = boss.statuses.filter((status) => status.kind !== combo.needs);
      if (boss.lastMarker?.kind === combo.needs) boss.lastMarker = null;
    }
    if (combo.burn && boss.hp > 0) {
      addStatus(boss, "BURN", 2);
      boss.lastMarker = { kind: "BURN", by: side };
    }
  }

  // Apply elemental mark for the partner to combo!
  const mark = MARK_FROM[type];
  if (mark && boss.hp > 0 && !combo) {
    addStatus(boss, mark, 2);
    boss.lastMarker = { kind: mark, by: side };
  }

  // Special status / heal effects
  if (special && !unity) {
    if (special.target && boss.hp > 0) {
      addStatus(boss, special.target.kind, special.target.turns);
      if (special.target.kind === "BURN" || special.target.kind === "FREEZE") {
        boss.lastMarker = { kind: special.target.kind, by: side };
      }
      const info = STATUS_INFO[special.target.kind];
      push(state, `${bossDisplay.name} ติด ${info.icon} ${info.label} ${special.target.turns} ตา`);
      emit(state, { kind: "status", actor: "BOSS", status: special.target.kind });
    }
    if (special.self) {
      addStatus(attacker, special.self.kind, special.self.turns);
      const info = STATUS_INFO[special.self.kind];
      push(state, `${attacker.name} ได้ ${info.icon} ${info.label}`);
      emit(state, { kind: "buff", actor: side, index: team.active, status: special.self.kind });
    }
    const healAmount = Math.round((special.drain ? damage * special.drain : 0) + (special.heal ? attacker.stats.hp * special.heal : 0));
    if (healAmount > 0) {
      const healed = Math.min(healAmount, attacker.stats.hp - attacker.hp);
      if (healed > 0) {
        attacker.hp += healed;
        push(state, `${attacker.name} ฟื้น +${healed} HP 💚`);
        emit(state, { kind: "heal", actor: side, index: team.active, amount: healed, hp: attacker.hp, max: attacker.stats.hp });
      }
    }
    if (special.cleanse) attacker.statuses = attacker.statuses.filter((status) => !BAD_STATUSES.includes(status.kind));
  }

  // Shield break logic
  if (boss.hp > 0 && boss.shield > 0) {
    if (combo) {
      breakBossShield(state, crossTeam ? "คอมโบแท็กทีม!" : "คอมโบธาตุ!");
    } else {
      const breakHits = unity ? 2 : (special || multiplier >= 1.5 ? 2 : 1);
      boss.shield = Math.max(0, boss.shield - breakHits);
      if (boss.shield === 0) {
        breakBossShield(state, "ตีเกราะแตก!");
      } else {
        emit(state, { kind: "shieldHit", actor: "BOSS", shield: boss.shield, amount: breakHits });
      }
    }
  }

  checkBossShieldThresholds(state);
}

function tickFighterStatuses(state: RaidState, actor: RaidActor) {
  const fighter = actor === "BOSS" ? state.boss : activeRaidFighter(state, actor);
  if (fighter.hp <= 0) return;
  for (const status of fighter.statuses) {
    const rate = DOT[status.kind];
    if (!rate) continue;
    const damage = Math.min(fighter.hp, Math.max(1, Math.round(fighter.stats.hp * rate)));
    fighter.hp -= damage;
    const info = STATUS_INFO[status.kind];
    const name = actor === "BOSS" ? bossAppearance(state.boss).name : fighter.name;
    push(state, `${name} ${info.icon} ${info.label} −${damage} HP (${fighter.hp}/${fighter.stats.hp})`);
    emit(state, {
      kind: "tick",
      actor,
      index: actor === "BOSS" ? undefined : state.players[actor].active,
      amount: damage,
      hp: fighter.hp,
      max: fighter.stats.hp,
      status: status.kind,
    });
  }
  fighter.statuses = fighter.statuses
    .map((status) => ({ ...status, turns: status.turns - 1 }))
    .filter((status) => status.turns > 0);
  if (actor === "BOSS" && state.boss.lastMarker && !has(state.boss, state.boss.lastMarker.kind)) {
    state.boss.lastMarker = null;
  }
  if (actor !== "BOSS" && state.theme === "BEACH" && fighterAppearance(fighter).type_primary === "Water" && fighter.hp > 0) {
    const healed = Math.min(Math.max(1, Math.round(fighter.stats.hp * 0.03)), fighter.stats.hp - fighter.hp);
    if (healed > 0) {
      fighter.hp += healed;
      push(state, `🌊 ${fighter.name} ฟื้น +${healed} HP 💚`);
      emit(state, { kind: "heal", actor, index: state.players[actor].active, amount: healed, hp: fighter.hp, max: fighter.stats.hp });
    }
  }
}

function replaceFaintedPlayer(state: RaidState, side: RaidPlayer) {
  const team = state.players[side];
  const fighter = team.fighters[team.active];
  if (fighter.hp > 0) return;
  endMax(state, side);
  push(state, `😵 ${fighter.name} หมดแรง!`);
  emit(state, { kind: "faint", actor: side, index: team.active });
  const next = team.fighters.findIndex((candidate) => candidate.hp > 0);
  if (next !== -1) {
    team.active = next;
    const who = side === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(state, `➡️ ${who} ส่ง ${team.fighters[next].name} ออกมาสู้ต่อ!`);
    emit(state, { kind: "switch", actor: side, index: next });
  } else {
    const who = side === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(state, `📣 ทีม${who}หมดแรงชั่วคราว แต่ยังกดเชียร์ช่วยคู่หูได้นะ!`);
  }
}

function bossHitTarget(state: RaidState, intended: RaidPlayer, power: number, special: (typeof SPECIALS)[string] | null, rng: Rng) {
  const boss = state.boss;
  const bossDisplay = bossAppearance(boss);
  let targetSide = intended;
  let coveredBy: RaidPlayer | undefined;

  // Check if partner is covering this player!
  const partnerSide = otherPlayer(intended);
  if (state.players[partnerSide].covering && playerAlive(state.players[partnerSide])) {
    targetSide = partnerSide;
    coveredBy = partnerSide;
    state.players[partnerSide].covering = false;
  }

  const team = state.players[targetSide];
  const defender = activeRaidFighter(state, targetSide);
  if (defender.hp <= 0) return;

  if (!special && !coveredBy && rng() * 100 < effectiveEva(state, defender)) {
    push(state, `${bossDisplay.name} โจมตี → ${defender.name} หลบได้! 💨`);
    emit(state, { kind: "miss", actor: targetSide, index: team.active });
    return;
  }

  const type = bossDisplay.type_primary;
  const multiplier = battleTypeMultiplier(type, defender);
  const crit = !coveredBy && rng() * 100 < effectiveCrit(boss);
  let damage = baseDamage(effectiveAtk(boss), effectiveDef(defender), multiplier, rng(), crit);
  damage = Math.round(damage * power * weatherMultiplier(state.weather, type));

  let guarded = false;
  if (coveredBy) {
    damage = Math.max(1, Math.round(damage * 0.5));
    guarded = true;
    const saver = coveredBy === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    const saved = intended === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(state, `🛡️ ${defender.name} (${saver}) กระโดดรับแทน${saved}! ลดดาเมจครึ่งหนึ่ง!`);
  } else if (defender.guard) {
    damage = Math.max(1, Math.round(damage * 0.5));
    defender.guard = false;
    guarded = true;
  }

  let endured = false;
  if (
    defender.buddyHearts && !defender.buddyEndured && defender.hp > 1 && damage >= defender.hp
    && rng() < buddyEndureChance(defender.buddyHearts)
  ) {
    damage = defender.hp - 1;
    defender.buddyEndured = true;
    endured = true;
  }
  damage = Math.min(damage, defender.hp);
  defender.hp -= damage;
  boss.damageDealt += damage;
  team.energy = Math.min(ENERGY_MAX, team.energy + 1);

  push(
    state,
    `${bossDisplay.name} ${special ? "☄️ " + special.name : "⚔️ โจมตี"} → ${defender.name} −${damage} HP (${defender.hp}/${defender.stats.hp})`
      + (guarded ? " 🛡️" : "") + (crit ? " คริติคอล! 💥" : ""),
  );
  emit(state, {
    kind: "hit", actor: targetSide, index: team.active, amount: damage, hp: defender.hp, max: defender.stats.hp,
    crit, multiplier, guarded, coveredBy, type,
  });
  if (endured) {
    push(state, `💖 ${defender.name} ฮึดสู้ทนไว้ที่ 1 HP เพื่อไม่ให้เทรนเนอร์เสียใจ!!`);
    emit(state, { kind: "endure", actor: targetSide, index: team.active, hp: defender.hp, max: defender.stats.hp });
  }

  if (special?.target && defender.hp > 0 && !coveredBy) {
    addStatus(defender, special.target.kind, special.target.turns);
    const info = STATUS_INFO[special.target.kind];
    push(state, `${defender.name} ติด ${info.icon} ${info.label} ${special.target.turns} ตา`);
    emit(state, { kind: "status", actor: targetSide, index: team.active, status: special.target.kind });
  }

  replaceFaintedPlayer(state, targetSide);
}

function resolveBossTurn(state: RaidState, rng: Rng) {
  const boss = state.boss;
  const bossDisplay = bossAppearance(boss);

  if (boss.staggered) {
    boss.staggered = false;
    push(state, `💫 ${bossDisplay.name} ยังมึนจากเกราะแตก ข้ามตานี้ไป!`);
    emit(state, { kind: "stagger", actor: "BOSS" });
  } else if (has(boss, "PARALYZE") && rng() < PARALYZE_SKIP) {
    push(state, `${bossDisplay.name} ⚡ ชา! ขยับไม่ได้`);
    emit(state, { kind: "paralyzed", actor: "BOSS" });
  } else {
    const intent = state.intent;
    const bossType = bossDisplay.type_primary;
    const special = SPECIALS[bossType] ?? SPECIALS.Normal;
    emit(state, {
      kind: intent.kind === "ATTACK" ? "attack" : "special",
      actor: "BOSS",
      type: bossType,
      move: intent.kind === "SWEEP" ? "คลื่นพลังยักษ์" : intent.kind === "HEAVY" ? special.name : undefined,
    });
    if (intent.kind === "SWEEP") {
      for (const side of ["CHILD", "PARENT"] as RaidPlayer[]) {
        if (playerAlive(state.players[side])) bossHitTarget(state, side, BOSS_SWEEP_POWER, null, rng);
      }
    } else {
      const target = playerAlive(state.players[intent.target]) ? intent.target : otherPlayer(intent.target);
      if (playerAlive(state.players[target])) {
        bossHitTarget(state, target, intent.kind === "HEAVY" ? BOSS_HEAVY_POWER : 1, intent.kind === "HEAVY" ? special : null, rng);
      }
    }
  }

  // Clear leftover covering / guard flags at end of boss turn.
  for (const side of ["CHILD", "PARENT"] as RaidPlayer[]) {
    state.players[side].covering = false;
    const active = activeRaidFighter(state, side);
    if (active) active.guard = false;
  }

  tickFighterStatuses(state, "BOSS");
  if (boss.hp <= 0) {
    finishRaid(state, "TEAM");
    return;
  }

  if (!teamAlive(state)) {
    finishRaid(state, "BOSS");
    return;
  }

  // Advance round, rotate weather, roll next intent.
  state.round += 1;
  if (state.weatherUntil && state.round >= state.weatherUntil) {
    state.weather = rollWeather(rng, state.weather, state.theme ? THEMES[state.theme].weather : WEATHER_KINDS);
    state.weatherUntil = state.round + WEATHER_ROUNDS;
    const field = WEATHER[state.weather];
    push(state, `🌦️ สภาพสนามเปลี่ยน! ${field.icon} ${field.label}`);
    emit(state, { kind: "weather", actor: "BOSS", weather: state.weather });
  }

  state.intent = rollBossIntent(state, rng);
  push(state, intentText(state.intent));
  emit(state, { kind: "bossIntent", actor: "BOSS", intent: state.intent });
  state.turn = "CHILD";
}

function finishRaid(state: RaidState, winner: "TEAM" | "BOSS") {
  endMax(state, "CHILD");
  endMax(state, "PARENT");
  state.winner = winner;
  if (winner === "TEAM") {
    push(state, "🏆 สำเร็จ!! พ่อแม่และลูกร่วมมือกันปราบบอสยักษ์ได้แล้ว!");
    emit(state, { kind: "win", actor: "CHILD" });
  } else {
    push(state, "💪 บอสแกร่งมาก! พักเติมพลังแล้วมาแก้มือกันใหม่นะ");
    emit(state, { kind: "lose", actor: "BOSS" });
  }
}

export function applyRaidAction(
  state: RaidState,
  side: RaidPlayer,
  action: RaidAction,
  rng: Rng,
  target?: number,
): RaidState {
  if (state.winner) throw new RaidError("การต่อสู้จบแล้ว");
  if (state.turn !== side) throw new RaidError("ยังไม่ถึงตาของคุณ");

  const next: RaidState = structuredClone(state);
  const team = next.players[side];
  const partnerSide = otherPlayer(side);
  const partnerTeam = next.players[partnerSide];
  const fighter = activeRaidFighter(next, side);
  const alive = playerAlive(team);

  // If this player has no living fighters, they can still CHEER for their partner!
  if (!alive && action !== "CHEER") {
    throw new RaidError("ทีมของคุณหมดแรงแล้ว กด 📣 เชียร์ เพื่อช่วยคู่หูนะ");
  }

  if (action === "TERA_BLAST" && !fighter.tera) throw new RaidError("แปลงร่างเทราก่อนใช้ Tera Blast");
  if (fighter.maxForm && (action === "SPECIAL" || action === "UNITY")) {
    throw new RaidError("ระหว่างขยายร่างให้ใช้ท่า Max หรือ Max Guard");
  }
  if ((action === "SPECIAL" || action === "TERA_BLAST") && team.energy < specialCost(next)) {
    throw new RaidError("พลังไม่พอ ต้องมี ⚡ " + specialCost(next));
  }
  if (action === "UNITY" && next.unity < UNITY_MAX) throw new RaidError("หลอดพลังประสานยังไม่เต็ม 100%");
  if (action === "COVER" && !playerAlive(partnerTeam)) throw new RaidError("คู่หูไม่ได้อยู่ในสนามตอนนี้");
  if (action === "CHEER") {
    if (!playerAlive(partnerTeam)) throw new RaidError("คู่หูไม่ได้อยู่ในสนามตอนนี้");
    if (alive && team.cheersLeft <= 0) throw new RaidError("ใช้คำสั่งเชียร์ครบโควตาแล้ว");
  }
  if (action === "SWITCH") {
    const bench = target === undefined ? undefined : team.fighters[target];
    if (!bench || target === team.active || bench.hp <= 0) throw new RaidError("เลือกตัวสำรองที่ยังสู้ได้");
  }

  fighter.guard = false;
  team.covering = false;

  if (action === "DYNAMAX" || action === "GIGANTAMAX") startMax(next, side, action, target);

  if (action === "CHEER") {
    if (alive) team.cheersLeft -= 1;
    team.cheersUsed += 1;
    next.tally.cheers += 1;
    const partnerFighter = activeRaidFighter(next, partnerSide);
    const healAmount = Math.max(1, Math.round(partnerFighter.stats.hp * CHEER_HEAL_RATE));
    const healed = Math.min(healAmount, partnerFighter.stats.hp - partnerFighter.hp);
    partnerFighter.hp += healed;
    partnerFighter.statuses = partnerFighter.statuses.filter((status) => !BAD_STATUSES.includes(status.kind));
    partnerTeam.energy = Math.min(ENERGY_MAX, partnerTeam.energy + CHEER_ENERGY);
    gainUnity(next, UNITY_ON_CHEER);
    const who = side === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    const to = partnerSide === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(next, `📣 ${who}ส่งเสียงเชียร์ให้${to}! ${partnerFighter.name} ฟื้น +${healed} HP · ⚡+${CHEER_ENERGY} · พลังประสาน +${UNITY_ON_CHEER}`);
    emit(next, { kind: "cheer", actor: side, target: partnerSide, index: partnerTeam.active, amount: healed, hp: partnerFighter.hp, max: partnerFighter.stats.hp });
  } else if (action === "TERA") {
    if (raidHasUsedTransform(team)) throw new RaidError("ฝั่งคุณใช้การแปลงร่างไปแล้ว");
    const type = target === undefined ? undefined : TERA_TYPES[target];
    if (!type || fighter.hp <= 0) throw new RaidError("เลือกธาตุเทราให้ตัวที่กำลังสู้");
    fighter.tera = { type, boostedTypes: [] };
    const label = TYPE_INFO[type]?.th ?? type;
    push(next, `💠 ${fighter.name} แปลงร่างเทราธาตุ${label}!`);
    emit(next, { kind: "tera", actor: side, index: team.active, type, move: "เทรา" + label });
  } else if (action === "MEGA") {
    if (raidHasUsedTransform(team)) throw new RaidError("ฝั่งคุณใช้การแปลงร่างไปแล้ว");
    const forms = megaFormsFor(fighter.external_id);
    if (fighter.hp <= 0 || forms.length === 0) throw new RaidError("ตัวนี้ใช้เมก้าวิวัฒนาการไม่ได้");
    const form = target === undefined ? (forms.length === 1 ? forms[0] : undefined) : forms[target];
    if (!form) throw new RaidError("เลือกร่างเมก้าที่ต้องการ");
    megaEvolve(fighter, form);
    push(next, `💎 เมก้าวิวัฒนาการเป็น ${fighter.name}!`);
    emit(next, { kind: "mega", actor: side, index: team.active, move: fighter.name, type: fighter.type_primary });
  } else if (action === "SWITCH") {
    endMax(next, side);
    team.active = target!;
    const who = side === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(next, `🔄 ${who} สลับส่ง ${team.fighters[target!].name} ลงสนาม!`);
    emit(next, { kind: "switch", actor: side, index: target! });
  } else if (has(fighter, "PARALYZE") && rng() < PARALYZE_SKIP) {
    push(next, `${fighter.name} ⚡ ชา! ขยับไม่ได้`);
    emit(next, { kind: "paralyzed", actor: side, index: team.active });
  } else if (action === "GUARD") {
    fighter.guard = true;
    team.energy = Math.min(ENERGY_MAX, team.energy + 1);
    gainUnity(next, UNITY_ON_GUARD);
    push(next, `${fighter.name} 🛡️ ตั้งรับ! (⚡ ${Math.min(ENERGY_MAX, team.energy + 1)})`);
    emit(next, { kind: "guard", actor: side, index: team.active });
  } else if (action === "COVER") {
    team.covering = true;
    team.coversUsed += 1;
    next.tally.covers += 1;
    team.energy = Math.min(ENERGY_MAX, team.energy + 1);
    gainUnity(next, UNITY_ON_COVER);
    const to = partnerSide === "CHILD" ? "ลูก" : "ผู้ปกครอง";
    push(next, `🤝 ${fighter.name} เตรียมกระโดดปกป้องฝั่ง${to}! (พลังประสาน +${UNITY_ON_COVER})`);
    emit(next, { kind: "cover", actor: side, target: partnerSide, index: team.active });
  } else if (action === "UNITY") {
    next.unity = 0;
    next.tally.unities += 1;
    hitBoss(next, side, SPECIALS[fighter.type_primary] ?? SPECIALS.Normal, rng, { unity: true });
  } else if (action === "TERA_BLAST" && fighter.tera) {
    team.energy -= specialCost(next);
    hitBoss(next, side, { name: "Tera Blast", power: TERA_BLAST_POWER }, rng, { attackType: fighter.tera.type });
  } else if (action === "SPECIAL") {
    team.energy -= specialCost(next);
    hitBoss(next, side, SPECIALS[fighter.type_primary] ?? SPECIALS.Normal, rng);
  } else if (fighter.maxForm) {
    const move = maxMoveFor(fighter);
    hitBoss(next, side, { name: move.name, power: MAX_MOVE_POWER }, rng, { attackType: move.type });
  } else {
    hitBoss(next, side, null, rng);
  }

  // End of this player's turn
  if (alive) {
    team.energy = Math.min(ENERGY_MAX, team.energy + 1);
    tickFighterStatuses(next, side);
    if (fighter.maxForm && --fighter.maxForm.turns <= 0) endMax(next, side);
    replaceFaintedPlayer(next, side);
  }

  if (next.boss.hp <= 0) {
    finishRaid(next, "TEAM");
    return next;
  }

  if (!teamAlive(next)) {
    finishRaid(next, "BOSS");
    return next;
  }

  if (side === "CHILD") {
    next.turn = "PARENT";
  } else {
    // Parent finished -> Boss immediately takes its turn and starts next round!
    resolveBossTurn(next, rng);
  }
  return next;
}

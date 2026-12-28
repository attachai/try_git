// Post-match highlights and fun superlative awards derived purely from BattleState / RaidState.
import type { BattleState, Side } from "./arena";
import { bossAppearance, type RaidState } from "./raid";

export type MatchBadge = { icon: string; title: string; detail: string };
export type MatchHighlights = {
  turningPoint: string | null;
  badges: MatchBadge[];
};

const SIDE_TH: Record<Side, string> = { CHILD: "ฝั่งลูก", PARENT: "ฝั่งผู้ปกครอง" };

export function arenaHighlights(state: BattleState, labels: Record<Side, string> = SIDE_TH): MatchHighlights {
  const events = state.events ?? [];
  const badges: MatchBadge[] = [];

  // 1. Turning point: biggest single hit recorded in events.
  let turningPoint: string | null = null;
  let bestHit: { amount: number; defenderSide: Side; defenderIndex: number; crit?: boolean; multiplier?: number; guarded?: boolean } | null = null;
  for (const ev of events) {
    if (ev.kind !== "hit" || !ev.amount) continue;
    if (!bestHit || ev.amount > bestHit.amount) {
      bestHit = {
        amount: ev.amount,
        defenderSide: ev.side,
        defenderIndex: ev.index,
        crit: ev.crit,
        multiplier: ev.multiplier,
        guarded: ev.guarded,
      };
    }
  }
  if (bestHit) {
    const attackerSide: Side = bestHit.defenderSide === "CHILD" ? "PARENT" : "CHILD";
    const defenderName = state.teams[bestHit.defenderSide].fighters[bestHit.defenderIndex]?.name ?? labels[bestHit.defenderSide];
    const tags: string[] = [];
    if (bestHit.crit) tags.push("คริติคอล!");
    if ((bestHit.multiplier ?? 1) >= 1.5) tags.push(`ได้เปรียบ ×${bestHit.multiplier}`);
    const suffix = tags.length ? ` (${tags.join(" · ")})` : "";
    turningPoint = `⚡ ช็อตเด็ด: ${labels[attackerSide]} ซัด ${defenderName} −${bestHit.amount} HP${suffix}`;
  }

  // 2. Comeback / clutch survivor (survived a hit at <=15% HP)
  const clutchHit = events.find((ev) => (ev.kind === "hit" || ev.kind === "tick") && ev.hp !== undefined && ev.hp > 0 && ev.max && ev.hp / ev.max <= 0.15);
  if (clutchHit) {
    const survivor = state.teams[clutchHit.side].fighters[clutchHit.index]?.name ?? labels[clutchHit.side];
    badges.push({ icon: "💖", title: "หนังเหนียวเฉียดตาย", detail: `${survivor} รอดชีวิตที่ HP ${clutchHit.hp}/${clutchHit.max}` });
  }

  // 3. Dodge master
  const dodges: Record<Side, number> = { CHILD: 0, PARENT: 0 };
  for (const ev of events) {
    if (ev.kind === "miss") dodges[ev.side] += 1;
  }
  const topDodgeSide: Side | null = dodges.CHILD >= dodges.PARENT ? (dodges.CHILD >= 2 ? "CHILD" : null) : (dodges.PARENT >= 2 ? "PARENT" : null);
  if (topDodgeSide) {
    badges.push({ icon: "💨", title: "จอมพริ้ว", detail: `${labels[topDodgeSide]} หลบการโจมตีได้ ${dodges[topDodgeSide]} ครั้ง` });
  }

  // 4. Combo master
  const childCombos = state.tally?.CHILD.combos ?? 0;
  const parentCombos = state.tally?.PARENT.combos ?? 0;
  if (childCombos + parentCombos > 0) {
    const side: Side = childCombos >= parentCombos ? "CHILD" : "PARENT";
    const count = Math.max(childCombos, parentCombos);
    badges.push({ icon: "🔗", title: "ปรมาจารย์คอมโบ", detail: `${labels[side]} ทำคอมโบธาตุ ${count} ครั้ง` });
  }

  // 5. Crit star
  const childCrits = state.tally?.CHILD.crits ?? 0;
  const parentCrits = state.tally?.PARENT.crits ?? 0;
  if (Math.max(childCrits, parentCrits) >= 2) {
    const side: Side = childCrits >= parentCrits ? "CHILD" : "PARENT";
    badges.push({ icon: "💥", title: "มือคริตัวจริง", detail: `${labels[side]} ตีติดคริติคอล ${Math.max(childCrits, parentCrits)} ครั้ง` });
  }

  // 6. Iron wall (blocked hits)
  const guards: Record<Side, number> = { CHILD: 0, PARENT: 0 };
  for (const ev of events) {
    if (ev.kind === "hit" && ev.guarded) guards[ev.side] += 1;
  }
  const topGuardSide: Side | null = guards.CHILD >= guards.PARENT ? (guards.CHILD >= 1 ? "CHILD" : null) : (guards.PARENT >= 1 ? "PARENT" : null);
  if (topGuardSide && badges.length < 4) {
    badges.push({ icon: "🛡️", title: "กำแพงเหล็ก", detail: `${labels[topGuardSide]} ตั้งรับลดดาเมจได้ ${guards[topGuardSide]} ครั้ง` });
  }

  // 7. Ultimate finisher
  if (state.finisher === "ULTIMATE" && state.winner && badges.length < 4) {
    badges.push({ icon: "🌟", title: "ปิดฉากสุดเท่", detail: `${labels[state.winner]} ปิดเกมด้วยท่าไม้ตาย!` });
  }

  // 8. Transformation highlight
  const transformed = events.find((ev) => ev.kind === "mega" || ev.kind === "max" || ev.kind === "tera");
  if (transformed && badges.length < 4) {
    badges.push({ icon: "✨", title: "พลังแปลงร่าง", detail: `${labels[transformed.side]} แปลงร่าง ${transformed.move ?? ""}`.trim() });
  }

  return { turningPoint, badges: badges.slice(0, 4) };
}

export function raidHighlights(state: RaidState, labels: { CHILD: string; PARENT: string }): MatchHighlights {
  const badges: MatchBadge[] = [];
  const bossName = bossAppearance(state.boss).name;

  // Turning point: biggest hit on the boss
  let turningPoint: string | null = null;
  let bestHit: { amount: number; crit?: boolean; multiplier?: number } | null = null;
  for (const ev of state.events) {
    if (ev.kind === "hit" && ev.actor === "BOSS" && ev.amount) {
      if (!bestHit || ev.amount > bestHit.amount) {
        bestHit = { amount: ev.amount, crit: ev.crit, multiplier: ev.multiplier };
      }
    }
  }
  if (state.tally.unities > 0 && bestHit) {
    turningPoint = `💥 ช็อตเด็ด: ท่าประสานพลังคู่ซัด ${bossName} สูงสุด −${bestHit.amount} HP!`;
  } else if (bestHit) {
    const extra = bestHit.crit ? " (คริติคอล!)" : (bestHit.multiplier ?? 1) >= 1.5 ? ` (ได้เปรียบ ×${bestHit.multiplier})` : "";
    turningPoint = `⚡ ช็อตเด็ด: ซัด ${bossName} หนักสุด −${bestHit.amount} HP${extra}`;
  }

  if (state.tally.crossCombos > 0) {
    badges.push({ icon: "🤝", title: "คู่หูคอมโบข้ามฝั่ง", detail: `ชงและปิดคอมโบร่วมกัน ${state.tally.crossCombos} ครั้ง` });
  }
  if (state.tally.shieldBreaks > 0) {
    badges.push({ icon: "💥", title: "นักทำลายเกราะ", detail: `ตีเกราะบอสแตกกระจาย ${state.tally.shieldBreaks} ครั้ง` });
  }
  if (state.tally.covers > 0) {
    const hero = state.players.PARENT.coversUsed >= state.players.CHILD.coversUsed ? labels.PARENT : labels.CHILD;
    badges.push({ icon: "🛡️", title: "ฮีโร่ผู้ปกป้อง", detail: `${hero} กระโดดรับดาเมจแทนคู่หู!` });
  }
  if (state.events.some((ev) => ev.kind === "revive")) {
    badges.push({ icon: "✨", title: "ปาฏิหาริย์ฟื้นชีพ", detail: "ตีเกราะแตกปลุกคู่หูกลับมาสู้ต่อ!" });
  }
  if (state.tally.cheers > 0 && badges.length < 4) {
    const cheerLeader = state.players.CHILD.cheersUsed >= state.players.PARENT.cheersUsed ? labels.CHILD : labels.PARENT;
    badges.push({ icon: "📣", title: "กองเชียร์พลังบวก", detail: `${cheerLeader} ส่งกำลังใจให้คู่หูตลอดเกม` });
  }

  return { turningPoint, badges: badges.slice(0, 4) };
}

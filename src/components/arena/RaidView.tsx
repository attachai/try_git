import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import {
  battleTypeMultiplier, COMBOS, fighterAppearance, megaUsed, SPECIALS, specialCost,
  STATUS_INFO, teraUsed, THEMES, ULTIMATE_NAMES, WEATHER,
} from "../../../shared/arena";
import {
  activeRaidFighter, bossAppearance, otherPlayer, playerAlive, RAID_PINGS, raidHasUsedTransform,
  UNITY_MAX, type RaidAction, type RaidEvent, type RaidPlayer,
} from "../../../shared/raid";
import { canDynamax, dynamaxAppearance, gigantamaxFormsFor, MAX_HP_MULTIPLIER, MAX_TURNS, maxMoveFor } from "../../../shared/dynamax";
import { megaFormsFor } from "../../../shared/mega";
import { TYPE_ICON } from "../../../shared/types";
import { TypeBadges, typeLabel } from "../TypeBadge";
import MegaArtwork from "../MegaArtwork";
import { BattleLog, BattleSoundToggle, BattleStatus } from "./BattleControls";
import { raidHighlights } from "../../../shared/highlights";
import PostMatchPanel from "./PostMatchPanel";
import TeraPicker from "./TeraPicker";
import RaidStage, { type RaidFx } from "./RaidStage";
import type { RaidViewData } from "./useRaidRoom";
import { buzz, sfx } from "./sound";

const EMPTY_FX: RaidFx = { screen: "", banner: null, sprite: {}, floats: [], beam: null, impact: null, speedlines: null, transform: null, unityCutin: null, confetti: false };
const EMOTE_FLOAT_MS = 2600;
const FLOAT_MS = 1300;
const EVENT_MS = 520;

type Props = { view: RaidViewData; onView: (view: RaidViewData) => void };

export default function RaidView({ view, onView }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [choosingSwitch, setChoosingSwitch] = useState(false);
  const [fx, setFx] = useState<RaidFx>(EMPTY_FX);
  const [playing, setPlaying] = useState(false);
  const lastSeq = useRef(view.state?.eventSeq ?? 0);
  const floatId = useRef(0);

  const state = view.state!;
  const me = view.room.my_side;
  const partner = otherPlayer(me);
  const myTeam = state.players[me];
  const partnerTeam = state.players[partner];
  const myFighter = activeRaidFighter(state, me);
  const myAlive = playerAlive(myTeam);
  const partnerAlive = playerAlive(partnerTeam);
  const myTurn = !state.winner && state.turn === me;
  const canAct = myTurn && !playing;
  const labels: Record<RaidPlayer, string> = {
    CHILD: view.room.child_name || "ลูก",
    PARENT: view.room.parent_name || "ผู้ปกครอง",
  };
  const partnerLabel = labels[partner];

  // Animate newly arrived raid events with sound & floats
  useLayoutEffect(() => {
    const pending = state.events.filter((ev) => ev.seq > lastSeq.current);
    if (pending.length === 0) return;
    lastSeq.current = state.eventSeq;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (state.winner === "TEAM") sfx.win();
      return;
    }

    const timers: number[] = [];
    let cancelled = false;
    const addFloat = (actor: RaidEvent["actor"], text: string, tone: string) => {
      const id = ++floatId.current;
      setFx((cur) => ({ ...cur, floats: [...cur.floats, { id, actor, text, tone }] }));
      timers.push(window.setTimeout(() => {
        setFx((cur) => ({ ...cur, floats: cur.floats.filter((f) => f.id !== id) }));
      }, FLOAT_MS));
    };

    const beamDir = (actor: RaidEvent["actor"]): "up-left" | "up-right" | "down" =>
      actor === "CHILD" ? "up-left" : actor === "PARENT" ? "up-right" : "down";

    const runEvent = (ev: RaidEvent) => {
      setFx((cur) => ({ ...cur, screen: "", banner: null, sprite: {}, beam: null, impact: null, speedlines: null, transform: null, unityCutin: null }));
      switch (ev.kind) {
        case "attack":
          sfx.swing();
          setFx((cur) => ({
            ...cur,
            sprite: { [ev.actor]: "lunge" },
            beam: { id: ev.seq, direction: beamDir(ev.actor), type: (ev.type ?? "Normal").toLowerCase(), intense: false },
          }));
          break;
        case "special":
          sfx.special();
          setFx((cur) => ({
            ...cur,
            sprite: { [ev.actor]: "charge" },
            screen: "flash flash-" + (ev.type ?? "Normal").toLowerCase(),
            beam: { id: ev.seq, direction: beamDir(ev.actor), type: (ev.type ?? "Normal").toLowerCase(), intense: true },
            banner: { text: "🌟 " + (ev.move ?? "ท่าพิเศษ") + "!", tone: "special" },
          }));
          break;
        case "unity":
          sfx.ultimate();
          buzz([60, 40, 80, 40, 120]);
          setFx((cur) => ({
            ...cur,
            screen: "shake crit-zoom flash flash-" + (ev.type ?? "Normal").toLowerCase(),
            speedlines: "ultimate",
            beam: { id: ev.seq, direction: beamDir(ev.actor), type: (ev.type ?? "Normal").toLowerCase(), intense: true },
            unityCutin: { move: ev.move ?? "ท่าประสานพลังคู่" },
          }));
          break;
        case "hit": {
          if (ev.crit) { sfx.crit(); buzz([40, 30, 60]); } else sfx.hit();
          const heavy = Boolean(ev.crit || (ev.multiplier ?? 1) >= 2) && !ev.guarded;
          setFx((cur) => ({
            ...cur,
            sprite: { [ev.actor]: ev.guarded ? "guard" : "hurt" },
            screen: heavy ? "shake crit-zoom" : ev.crit ? "shake" : "",
            speedlines: heavy ? "crit" : null,
            impact: { id: ev.seq, actor: ev.actor, type: (ev.type ?? "Normal").toLowerCase(), tone: ev.guarded ? "shield" : ev.crit ? "critical" : "hit" },
          }));
          addFloat(ev.actor, (ev.crit ? "คริติคอล " : "") + "−" + ev.amount, ev.crit ? "crit" : "damage");
          if (ev.coveredBy) addFloat(ev.actor, "🛡️ รับแทนคู่หู!", "shield");
          else if ((ev.multiplier ?? 1) >= 1.5) addFloat(ev.actor, "ได้เปรียบ ×" + ev.multiplier, "good");
          break;
        }
        case "miss":
          sfx.miss();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "dodge" } }));
          addFloat(ev.actor, "หลบได้ 💨", "miss");
          break;
        case "combo":
          sfx.combo();
          buzz([30, 30, 50]);
          setFx((cur) => ({
            ...cur,
            screen: "shake crit-zoom",
            speedlines: "combo",
            banner: { text: (ev.crossTeam ? "🤝 คอมโบแท็กทีม! " : "🔗 คอมโบ! ") + (ev.combo ?? ""), tone: "combo" },
          }));
          break;
        case "shieldUp":
          sfx.guard();
          setFx((cur) => ({ ...cur, banner: { text: `🛡️ บอสกางเกราะ ${ev.shield} ชั้น!`, tone: "shield" } }));
          break;
        case "shieldBreak":
          sfx.shieldBreak();
          buzz([50, 30, 80]);
          setFx((cur) => ({
            ...cur,
            screen: "shake crit-zoom",
            speedlines: "break",
            impact: { id: ev.seq, actor: "BOSS", type: "stellar", tone: "critical" },
            banner: { text: "💥 เกราะบอสแตก! บอสมึนข้ามตา!", tone: "break" },
          }));
          break;
        case "cover":
          sfx.cover();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "guard" } }));
          addFloat(ev.actor, "🛡️ พร้อมปกป้อง!", "shield");
          break;
        case "cheer":
          sfx.heal();
          setFx((cur) => ({ ...cur, sprite: { [ev.target ?? "CHILD"]: "heal" } }));
          if (ev.target) addFloat(ev.target, `📣 +${ev.amount ?? 0} HP · ⚡+2`, "heal");
          break;
        case "revive":
          sfx.win();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "enter" }, banner: { text: "✨ คู่หูฟื้นพลังกลับมาสู้ต่อ!", tone: "heal" } }));
          addFloat(ev.actor, "✨ ฟื้นคืนชีพ!", "heal");
          break;
        case "heal":
          sfx.heal();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "heal" } }));
          addFloat(ev.actor, `+${ev.amount ?? 0} 💚`, "heal");
          break;
        case "guard":
          sfx.guard();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "guard" } }));
          addFloat(ev.actor, "🛡️ ตั้งรับ", "shield");
          break;
        case "mega":
        case "max":
        case "tera": {
          const kind = ev.kind;
          sfx.ultimate();
          setFx((cur) => ({
            ...cur,
            sprite: { [ev.actor]: kind },
            screen: kind === "max" ? "shake" : "",
            speedlines: "ultimate",
            transform: { kind, name: ev.move ?? "แปลงร่าง!" },
          }));
          break;
        }
        case "endure":
          sfx.heal();
          buzz([40, 40, 80]);
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "heal" }, screen: "flash flash-fairy", banner: { text: "💖 ฮึดสู้ทนไว้ที่ 1 HP เพื่อเทรนเนอร์!!", tone: "heal" } }));
          addFloat(ev.actor, "💖 ทนไว้ที่ 1 HP!", "heal");
          break;
        case "faint":
          sfx.faint();
          setFx((cur) => ({ ...cur, sprite: { [ev.actor]: "faint" } }));
          break;
        case "win":
          sfx.win();
          setFx((cur) => ({ ...cur, confetti: true }));
          break;
        case "lose":
          sfx.lose();
          break;
      }
    };

    setPlaying(true);
    let delay = 0;
    for (const ev of pending) {
      timers.push(window.setTimeout(() => { if (!cancelled) runEvent(ev); }, delay));
      delay += ev.kind === "unity" ? 1300 : ev.kind === "shieldBreak" || ev.kind === "combo" ? 850 : EVENT_MS;
    }
    timers.push(window.setTimeout(() => {
      if (cancelled) return;
      setPlaying(false);
      setFx((cur) => ({ ...EMPTY_FX, confetti: cur.confetti, floats: cur.floats }));
    }, delay));

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [state.eventSeq]);

  // Co-op signal pings
  const [pings, setPings] = useState<{ id: number; side: RaidPlayer; text: string }[]>([]);
  const lastEmote = useRef(view.room.emote_seq);
  const pingId = useRef(0);
  function showPing(side: RaidPlayer, text: string) {
    const id = ++pingId.current;
    setPings((list) => [...list.slice(-3), { id, side, text }]);
    window.setTimeout(() => setPings((list) => list.filter((item) => item.id !== id)), EMOTE_FLOAT_MS);
  }
  useEffect(() => {
    for (const emote of view.emotes ?? []) {
      if (emote.seq <= lastEmote.current) continue;
      if (emote.side !== me) showPing(emote.side, emote.emoji);
    }
    lastEmote.current = Math.max(lastEmote.current, view.room.emote_seq);
  }, [view.room.emote_seq, me]);

  async function sendPing(text: string) {
    try {
      await api("/api/raid/rooms/" + view.room.code + "/emote", { method: "POST", body: JSON.stringify({ emoji: text }) });
      showPing(me, text);
    } catch { /* cooldown */ }
  }

  async function act(action: RaidAction, target?: number) {
    if (busy || !canAct) return;
    try {
      setBusy(true);
      setMessage("");
      setChoosingSwitch(false);
      const next = await api<RaidViewData>("/api/raid/rooms/" + view.room.code + "/action", {
        method: "POST",
        body: JSON.stringify({ version: view.room.version, action, target }),
      });
      onView(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ส่งคำสั่งไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const theme = state.theme ? THEMES[state.theme] : null;
  const field = WEATHER[state.weather ?? "CLEAR"];
  const bossDisplay = bossAppearance(state.boss);
  const maxMove = myFighter.maxForm ? maxMoveFor(myFighter) : null;
  const attackType = maxMove?.type ?? myFighter.type_primary;
  const advantage = battleTypeMultiplier(attackType, state.boss);
  const special = SPECIALS[myFighter.type_primary] ?? SPECIALS.Normal;
  const cost = specialCost(state);
  const energyShort = myTeam.energy < cost;
  const unityReady = state.unity >= UNITY_MAX;
  const readyCombo = COMBOS.find((combo) => combo.types.includes(myFighter.type_primary) && state.boss.statuses.some((s) => s.kind === combo.needs));
  const bench = myTeam.fighters.map((fighter, index) => ({ fighter, index })).filter(({ fighter, index }) => index !== myTeam.active && fighter.hp > 0);
  const forms = megaFormsFor(myFighter.external_id);
  const gmax = gigantamaxFormsFor(myFighter.external_id);
  const usedTransform = raidHasUsedTransform(myTeam);
  const readyMax = canDynamax(myFighter.external_id) && !usedTransform ? dynamaxAppearance(myFighter) : null;
  const effect = special.target ? STATUS_INFO[special.target.kind].label : special.self ? STATUS_INFO[special.self.kind].label
    : special.pierce ? "ทะลุเกราะ" : special.drain ? "ดูด HP" : special.heal ? "ฟื้น HP" : null;
  const bossTargetingPartner = (state.intent.kind === "ATTACK" || state.intent.kind === "HEAVY") && state.intent.target === partner;

  const turnStatus = playing
    ? "กำลังแสดงผลการต่อสู้..."
    : state.winner
      ? (state.winner === "TEAM" ? "🏆 ชนะบอสยักษ์แล้ว!" : "จบการต่อสู้")
      : canAct
        ? (myAlive ? "ตาของคุณ · ช่วยกันวางแผนแล้วเลือกท่าเลย!" : "ตาของคุณ · กด 📣 เชียร์ เพื่อช่วยคู่หู!")
        : `รอ${partnerLabel}เลือกท่า...`;

  return (
    <section className="panel arena-battle raid-battle">
      <div className="section-heading">
        <h2>🤝 ปราบบอสคู่ · รอบ {state.round}</h2>
        <BattleSoundToggle />
      </div>

      {view.room.stake && (
        <div className="raid-stake-banner">
          <strong>🎁 ข้อตกลงพิเศษรอบนี้:</strong> {view.room.stake}
        </div>
      )}

      <div className={"arena-field field-" + (state.weather ?? "CLEAR").toLowerCase()}>
        <span>{theme ? theme.icon + " " + theme.label + " · " : ""}{field.icon} {field.label}</span>
        <small>
          {field.boost.length ? "ช่วย " + field.boost.map((t) => TYPE_ICON[t]).join("") + " +20%" : "ไม่มีผลกับธาตุ"}
          {field.weaken.length ? " · กด " + field.weaken.map((t) => TYPE_ICON[t]).join("") + " −20%" : ""}
        </small>
      </div>

      <RaidStage
        state={state}
        me={me}
        labels={labels}
        fx={fx}
        reactions={pings.map((item) => (
          <span key={item.id} className={"raid-ping-toast " + (item.side === me ? "mine" : "partner")}>
            <strong>{labels[item.side]}:</strong> {item.text}
          </span>
        ))}
      />

      <BattleStatus text={turnStatus} ready={canAct && !busy} />

      {state.winner && !playing ? (
        <div className={"arena-result" + (state.winner === "TEAM" ? " win" : "")}>
          <strong>
            {state.winner === "TEAM"
              ? `🏆 พ่อแม่และลูกร่วมมือกันปราบ ${bossDisplay.name} สำเร็จ!!`
              : `💪 ${bossDisplay.name} แกร่งมาก! มาแก้มือกันใหม่นะ`}
          </strong>
          {state.winner === "TEAM" && view.room.stake && (
            <span className="raid-stake-won">🎉 ปลดล็อกข้อตกลงพิเศษ: {view.room.stake}</span>
          )}
          <div className="raid-summary-grid">
            <span>👦 {labels.CHILD}: <strong>{state.players.CHILD.damageDealt}</strong> ดาเมจ</span>
            <span>🧑 {labels.PARENT}: <strong>{state.players.PARENT.damageDealt}</strong> ดาเมจ</span>
            {state.tally.crossCombos > 0 && <span>🤝 คอมโบแท็กทีม: <strong>{state.tally.crossCombos}</strong> ครั้ง</span>}
            {state.tally.shieldBreaks > 0 && <span>💥 ตีเกราะแตก: <strong>{state.tally.shieldBreaks}</strong> ครั้ง</span>}
            {state.tally.covers > 0 && <span>🛡️ ปกป้องคู่หู: <strong>{state.tally.covers}</strong> ครั้ง</span>}
            {state.tally.unities > 0 && <span>⚡ ท่าประสานพลัง: <strong>{state.tally.unities}</strong> ครั้ง</span>}
          </div>
          {me === "CHILD" && view.xp_awards && view.xp_awards.length > 0 && (
            <ul className="xp-awards">
              {view.xp_awards.map((award) => (
                <li key={award.name}>
                  {award.name} +{award.gained} XP
                  {award.levels_gained > 0 && <strong> · เลเวลอัป! Lv.{award.level} 🎉</strong>}
                </li>
              ))}
            </ul>
          )}
          {me === "CHILD" && (
            <span>{view.room.reward_points > 0 ? `ได้ ⭐ +${view.room.reward_points} คะแนน` : "วันนี้รับรางวัล Arena/Raid ครบแล้ว"}</span>
          )}
          <PostMatchPanel
            endpointBase="/api/raid/rooms/"
            code={view.room.code}
            mySide={me}
            childName={view.room.child_name}
            rematchStatus={view.room.rematch_status ?? "NONE"}
            rematchCode={view.room.rematch_code ?? null}
            allowKeepTeam
            keepTeamLabel="ยอมรับ (สู้บอสตัวเดิม)"
            rerollLabel={view.room.rematch_status === "REQUESTED" ? "ยอมรับแก้มือ (สุ่มบอสใหม่)" : "ลุยต่อทันที (สุ่มบอสใหม่)"}
            highlights={raidHighlights(state, labels)}
            onUpdateCurrent={onView}
            onJumpToRematch={onView}
          />
        </div>
      ) : !state.winner ? (
        <>
          {canAct && readyCombo && myAlive && (
            <p className="arena-hint combo">
              🔗 คอมโบพร้อม! ตีบอสตอนนี้ได้ {readyCombo.name}{state.boss.shield > 0 ? " (ตีเกราะแตกทันที!)" : ""}
            </p>
          )}
          {canAct && unityReady && myAlive && (
            <p className="arena-hint combo">💥 หลอดพลังประสานเต็ม 100% แล้ว! กดปล่อยท่าประสานพลังคู่ได้เลย!</p>
          )}
          {canAct && bossTargetingPartner && myAlive && partnerAlive && (
            <p className="arena-hint good">
              🛡️ บอสกำลังเล็งฝั่ง{partnerLabel}! กด “ปกป้อง{partnerLabel}” เพื่อกระโดดรับแทนได้นะ
            </p>
          )}
          {canAct && !myAlive && (
            <p className="arena-hint good">
              📣 ทีมของคุณหมดแรงชั่วคราว แต่กด “เชียร์ส่งพลัง” ช่วย{partnerLabel}ได้ทุกตา! เมื่อตีเกราะบอสแตกจะได้ฟื้นกลับมาสู้ต่อ
            </p>
          )}

          <div className="battle-commands raid-commands" role="group" aria-label="เลือกคำสั่งปราบบอสคู่">
            {myAlive ? (
              <>
                <button className="battle-command command-attack" disabled={!canAct || busy} onClick={() => act("ATTACK")}>
                  <span className="command-icon" aria-hidden="true">{maxMove ? "☁️" : "⚔️"}</span>
                  <span><strong>{maxMove?.name ?? "โจมตี"}</strong><small>{maxMove ? "ท่า Max · ไม่พลาด" : "พลัง +1"} · ธาตุ ×{advantage}</small></span>
                </button>
                <button className="battle-command command-special" disabled={!canAct || busy || energyShort || !!maxMove} onClick={() => act("SPECIAL")}>
                  <span className="command-icon" aria-hidden="true">{TYPE_ICON[myFighter.type_primary] ?? "✨"}</span>
                  <span><strong>{special.name}</strong><small>{energyShort ? `ขาดพลัง ${cost - myTeam.energy}` : `ใช้ ⚡${cost}${effect ? " · " + effect : ""}`}</small></span>
                </button>
                <button className="battle-command command-guard" disabled={!canAct || busy} onClick={() => act("GUARD")}>
                  <span className="command-icon" aria-hidden="true">🛡️</span>
                  <span><strong>ตั้งรับ</strong><small>ลดดาเมจครึ่งหนึ่ง · ⚡+1</small></span>
                </button>
                <button className="battle-command command-cover" disabled={!canAct || busy || !partnerAlive} onClick={() => act("COVER")}>
                  <span className="command-icon" aria-hidden="true">🤝</span>
                  <span><strong>ปกป้อง{partnerLabel}</strong><small>รับดาเมจแทนคู่หูครึ่งเดียว · พลังประสาน +15</small></span>
                </button>
                <button className="battle-command command-cheer" disabled={!canAct || busy || !partnerAlive || myTeam.cheersLeft <= 0} onClick={() => act("CHEER")}>
                  <span className="command-icon" aria-hidden="true">📣</span>
                  <span><strong>เชียร์คู่หู ({myTeam.cheersLeft})</strong><small>ฮีลคู่หู +18% · ⚡+2 · ล้างสถานะ</small></span>
                </button>
                <button
                  className={"battle-command command-ultimate" + (unityReady && !maxMove ? " charged" : "")}
                  disabled={!canAct || busy || !unityReady || !!maxMove}
                  onClick={() => act("UNITY")}
                >
                  <span className="command-icon" aria-hidden="true">💥</span>
                  <span>
                    <strong>{unityReady ? "ท่าประสาน " + (ULTIMATE_NAMES[myFighter.type_primary] ?? "คู่หู") : "ท่าประสานพลังคู่"}</strong>
                    <small>{unityReady ? "ทะลุเกราะ! ปล่อยพร้อมคู่หู!" : `สะสมร่วมกัน ${state.unity}%`}</small>
                  </span>
                </button>

                {myFighter.tera && (
                  <button className="battle-command command-tera tera-blast" disabled={!canAct || busy || energyShort} onClick={() => act("TERA_BLAST")}>
                    <span className="command-icon" aria-hidden="true">{TYPE_ICON[myFighter.tera.type] ?? "💠"}</span>
                    <span><strong>Tera Blast</strong><small>{typeLabel(myFighter.tera.type)} · ×{battleTypeMultiplier(myFighter.tera.type, state.boss)}</small></span>
                  </button>
                )}

                {megaUsed(myTeam as unknown as Parameters<typeof megaUsed>[0]) ? (
                  <p className="mega-used">💎 ฝั่งคุณใช้เมก้าวิวัฒนาการแล้ว</p>
                ) : !usedTransform && forms.length > 0 ? (
                  <fieldset className="mega-commands">
                    <legend>💎 เมก้าวิวัฒนาการ</legend>
                    <p>ใช้ 1 เทิร์น · ฟรี (ฝั่งละ 1 ครั้ง)</p>
                    <div className="mega-options">
                      {forms.map((form, index) => (
                        <button className="battle-command command-mega" key={form.name} disabled={!canAct || busy} onClick={() => act("MEGA", index)}>
                          <MegaArtwork src={form.image_url} fallback={myFighter.image_url} />
                          <span>
                            <strong>{form.name}</strong>
                            <TypeBadges primary={form.type_primary} secondary={form.type_secondary} />
                            <small>โจมตี +{form.attackBonus}% · ป้องกัน +{form.defenseBonus}%</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                {teraUsed(myTeam as unknown as Parameters<typeof teraUsed>[0]) ? (
                  <p className="tera-used">💠 ฝั่งคุณใช้เทราแล้ว</p>
                ) : !usedTransform ? (
                  <TeraPicker key={myFighter.id} fighterName={myFighter.name} baseType={myFighter.type_primary} disabled={!canAct || busy} onSelect={(index) => act("TERA", index)} />
                ) : null}

                {myFighter.maxForm ? (
                  <p className="max-used" role="status">☁️ เหลืออีก {myFighter.maxForm.turns} ตาของคุณ</p>
                ) : myTeam.maxUsed ? (
                  <p className="max-used">☁️ ฝั่งคุณใช้ร่างยักษ์แล้ว</p>
                ) : readyMax ? (
                  <details className="max-commands">
                    <summary>☁️ {gmax.length ? "Dynamax / Gigantamax" : "Dynamax"}</summary>
                    <p>แปลงแล้วโจมตีทันที · HP ×{MAX_HP_MULTIPLIER} · รวม {MAX_TURNS} ตา</p>
                    <div className="mega-options">
                      <button className="battle-command command-max" disabled={!canAct || busy} onClick={() => act("DYNAMAX")}>
                        <span className="max-portrait"><MegaArtwork src={readyMax.image_url} fallback={myFighter.image_url} /></span>
                        <span><strong>{readyMax.name}</strong><small>{maxMoveFor(myFighter).name}</small></span>
                      </button>
                      {gmax.map((form, index) => (
                        <button className="battle-command command-max" key={form.name} disabled={!canAct || busy} onClick={() => act("GIGANTAMAX", index)}>
                          <span className="max-portrait"><MegaArtwork src={form.image_url} fallback={myFighter.image_url} /></span>
                          <span><strong>{form.name}</strong><small>{form.move}</small></span>
                        </button>
                      ))}
                    </div>
                  </details>
                ) : null}
              </>
            ) : (
              <button className="battle-command command-cheer raid-bench-cheer" disabled={!canAct || busy || !partnerAlive} onClick={() => act("CHEER")}>
                <span className="command-icon" aria-hidden="true">📣</span>
                <span><strong>เชียร์ส่งพลังจากขอบสนาม!</strong><small>ฟื้น HP ให้{partnerLabel} +18% · ⚡+2 · ล้างสถานะ · พลังประสาน +15</small></span>
              </button>
            )}
          </div>

          {myAlive && bench.length > 0 && (
            <div className="arena-secondary">
              <button disabled={!canAct || busy} aria-expanded={choosingSwitch} className={choosingSwitch ? "active" : ""} onClick={() => setChoosingSwitch(!choosingSwitch)}>
                🔄 สลับตัวสำรอง
              </button>
            </div>
          )}

          {choosingSwitch && canAct && (
            <div className="arena-bench-pick">
              {bench.map(({ fighter, index }) => {
                const edge = battleTypeMultiplier(fighter.type_primary, state.boss);
                return (
                  <button key={index} disabled={busy} onClick={() => act("SWITCH", index)}>
                    <MegaArtwork src={fighterAppearance(fighter).image_url} fallback={fighter.image_url} />
                    <span>
                      <strong>{fighter.name}</strong>
                      <small>❤️ {fighter.hp}/{fighter.stats.hp}</small>
                      {edge > 1 && <small className="arena-good">💪 ชนะทางบอส ×{edge}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : null}

      {message && <p className="feedback" role="alert">{message}</p>}

      <div className="raid-ping-bar" aria-label="ส่งสัญญาณแท็กทีม">
        {RAID_PINGS.map((ping) => (
          <button key={ping} type="button" onClick={() => sendPing(ping)}>{ping}</button>
        ))}
      </div>

      <BattleLog log={state.log} />
    </section>
  );
}

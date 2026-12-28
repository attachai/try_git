import { useEffect, useRef, useState } from "react";
import { usePlayback } from "./usePlayback";
import BattleStage from "./BattleStage";
import { BattleCommands, BattleLog, BattleSoundToggle, BattleStatus } from "./BattleControls";
import { sfx } from "./sound";
import { api } from "../../lib/api";
import MegaArtwork from "../MegaArtwork";
import {
  activeFighter, COMBOS, EMOTES, fighterAppearance, ITEMS, other, THEMES, ULT_MAX, ultOf,
  WEATHER, weatherMultiplier,
  type Action, type Side,
} from "../../../shared/arena";
import { typeMultiplier } from "../../../shared/battle";
import { maxMoveFor } from "../../../shared/dynamax";
import { TYPE_ICON } from "../../../shared/types";
import { TOURNAMENT_STAGES } from "../../../shared/progression";
import { arenaHighlights } from "../../../shared/highlights";
import PostMatchPanel from "./PostMatchPanel";
import type { RoomResults, RoomView } from "./useRoom";

const EMOTE_FLOAT_MS = 2200;
// Intro beats: the VS reveal, a 3-2-1 countdown, then FIGHT!
const INTRO: { text: string; ms: number }[] = [
  { text: "VS", ms: 1400 }, { text: "3", ms: 600 }, { text: "2", ms: 600 }, { text: "1", ms: 600 }, { text: "FIGHT!", ms: 700 },
];
const introKey = (code: string, stage: number) => "frg.arenaIntro." + code + (stage > 1 ? "." + stage : "");
const SIDE_LABEL: Record<Side, string> = { CHILD: "ลูก", PARENT: "ผู้ปกครอง" };

function Results({ results }: { results: RoomResults }) {
  const { rp } = results;
  return (
    <div className="arena-results">
      {rp.limited ? (
        <span className="muted">🎖️ วันนี้นับแรงก์ครบ 5 ห้องแล้ว</span>
      ) : (
        <span className={"arena-rp" + (rp.delta > 0 ? " up" : rp.delta < 0 ? " down" : "")}>
          🎖️ แรงก์ {rp.delta === 0 ? "คงเดิม" : (rp.delta > 0 ? "+" : "") + rp.delta + " RP"} ({rp.after} RP){rp.delta === 0 && rp.before > 0 ? " · กันตกแรงก์ 🛡️" : ""}
        </span>
      )}
      {results.rank_ups.map((rank) => (
        <strong key={rank.key} className="arena-rank-up">🎉 ขึ้นแรงก์ {rank.icon} {rank.label}!{rank.bonus ? " +" + rank.bonus + " แต้ม" : ""}</strong>
      ))}
      {results.achievements.map((entry) => (
        <span key={entry.code} className="arena-unlock">🏅 ปลดล็อก {entry.icon} {entry.label}{entry.points ? " +" + entry.points : ""}</span>
      ))}
      {results.quests.map((quest) => (
        <span key={quest.code} className="arena-unlock quest">📋 ภารกิจสำเร็จ: {quest.label} +{quest.points}</span>
      ))}
    </div>
  );
}

type Props = { view: RoomView; onView: (view: RoomView) => void };

export default function BattleView({ view, onView }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const state = view.state!;
  const me = view.room.my_side;
  const foe = other(me);
  const myFighter = activeFighter(state, me);
  const foeFighter = activeFighter(state, foe);
  const autoPlays = me === "PARENT" && view.room.auto_parent;
  const myTurn = state.turn === me && !state.winner && !autoPlays;
  const theme = state.theme ? THEMES[state.theme] : null;
  const attackType = myFighter.maxForm ? maxMoveFor(myFighter).type : myFighter.type_primary;
  const foeAttackType = foeFighter.maxForm ? maxMoveFor(foeFighter).type : foeFighter.type_primary;
  const advantage = typeMultiplier(attackType, fighterAppearance(foeFighter));
  const { display, fx, playing, log, skip } = usePlayback(state, me);
  const [intro, setIntro] = useState(() => {
    if (state.round !== 1 || (state.eventSeq ?? 0) > 0) return -1;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return -1;
    try { return sessionStorage.getItem(introKey(view.room.code, view.room.stage)) ? -1 : 0; } catch { return 0; }
  });
  const canAct = myTurn && !playing && intro < 0;
  const finished = Boolean(state.winner) && !playing;
  const [choosingSwitch, setChoosingSwitch] = useState(false);
  const myTeam = state.teams[me];
  const bench = myTeam.fighters.map((fighter, index) => ({ fighter, index })).filter(({ fighter, index }) => index !== myTeam.active && fighter.hp > 0);
  const item = myTeam.item && !myTeam.item.used ? ITEMS[myTeam.item.kind] : null;
  const field = WEATHER[state.weather ?? "CLEAR"];
  const fieldBonus = weatherMultiplier(state.weather, myFighter.type_primary);
  // A combo my current monster can land right now.
  const readyCombo = COMBOS.find((combo) => combo.types.includes(myFighter.type_primary) && foeFighter.statuses.some((status) => status.kind === combo.needs));

  function finishIntro() {
    try { sessionStorage.setItem(introKey(view.room.code, view.room.stage), "1"); } catch { /* shows again next time */ }
    setIntro(-1);
  }

  // Intro: step through the beats once per room per device.
  useEffect(() => {
    if (intro < 0) return;
    if (intro >= INTRO.length) {
      finishIntro();
      return;
    }
    if (INTRO[intro].text === "FIGHT!") sfx.fight(); else if (intro > 0) sfx.count();
    const timer = window.setTimeout(() => setIntro(intro + 1), INTRO[intro].ms);
    return () => window.clearTimeout(timer);
  }, [intro]);

  // Emoji reactions: show the other side's new ones, and mine right away when sent.
  const [emoteFloats, setEmoteFloats] = useState<{ id: number; side: Side; emoji: string; x: number }[]>([]);
  const lastEmote = useRef(view.room.emote_seq);
  const emoteId = useRef(0);
  function floatEmote(side: Side, emoji: string) {
    const id = ++emoteId.current;
    setEmoteFloats((list) => [...list, { id, side, emoji, x: 15 + Math.round(Math.random() * 70) }]);
    window.setTimeout(() => setEmoteFloats((list) => list.filter((item) => item.id !== id)), EMOTE_FLOAT_MS);
  }
  useEffect(() => {
    for (const emote of view.emotes ?? []) {
      if (emote.seq <= lastEmote.current) continue;
      if (emote.side !== me) floatEmote(emote.side, emote.emoji);
    }
    lastEmote.current = Math.max(lastEmote.current, view.room.emote_seq);
  }, [view.room.emote_seq]);
  async function sendEmote(emoji: string) {
    try {
      await api("/api/arena/rooms/" + view.room.code + "/emote", { method: "POST", body: JSON.stringify({ emoji }) });
      floatEmote(me, emoji);
    } catch { /* too fast or room closed: ignore */ }
  }

  async function act(action: Action, target?: number) {
    if (busy || !canAct) return;
    try {
      setBusy(true);
      setMessage("");
      setChoosingSwitch(false);
      const next = await api<RoomView>("/api/arena/rooms/" + view.room.code + "/action", {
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

  const won = state.winner === me;
  const tournament = view.room.mode === "TOURNAMENT";
  const stage = TOURNAMENT_STAGES[view.room.stage - 1];
  const nextStage = TOURNAMENT_STAGES[view.room.stage];
  // A won tournament round: the room stays open until the child moves on.
  const roundWon = tournament && state.winner === "CHILD" && view.room.status === "BATTLE";
  const celebrate = finished && Boolean(view.results && (view.results.rank_ups.length || view.results.achievements.length));
  useEffect(() => { if (celebrate) sfx.fanfare(); }, [celebrate]);

  async function nextRound() {
    if (busy) return;
    try {
      setBusy(true);
      setMessage("");
      onView(await api<RoomView>("/api/arena/rooms/" + view.room.code + "/next", { method: "POST", body: "{}" }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ไปรอบต่อไปไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const turnStatus = intro >= 0 ? "กำลังเข้าสนาม" : playing ? "กำลังแสดงผลการต่อสู้" : state.winner ? "จบการต่อสู้"
    : autoPlays ? "ระบบกำลังเล่นแทนคุณ" : canAct ? "ตาของคุณ · เลือกท่าได้เลย" : "รอ" + SIDE_LABEL[state.turn] + "เลือกท่า";

  return (
    <section className="panel arena-battle">
      <div className="section-heading">
        <h2>⚔️ {tournament ? "ยก" : "รอบ"} {state.round}</h2>
        <BattleSoundToggle />
      </div>

      {tournament && stage && (
        <div className="arena-stage-track" aria-label={"ทัวร์นาเมนต์ รอบที่ " + view.room.stage + " จาก " + TOURNAMENT_STAGES.length}>
          {TOURNAMENT_STAGES.map((entry, index) => (
            <span key={entry.label} className={index + 1 < view.room.stage || (roundWon && index + 1 === view.room.stage) ? "cleared" : index + 1 === view.room.stage ? "current" : ""}>
              {entry.icon} {entry.label}
            </span>
          ))}
        </div>
      )}

      <div className={"arena-field field-" + (state.weather ?? "CLEAR").toLowerCase()}>
        <span>{theme ? theme.icon + " " + theme.label + " · " : ""}{field.icon} {field.label}</span>
        <small>
          {field.boost.length ? "ช่วย " + field.boost.map((type) => TYPE_ICON[type]).join("") + " +20%" : "ไม่มีผลกับธาตุ"}
          {field.weaken.length ? " · กด " + field.weaken.map((type) => TYPE_ICON[type]).join("") + " −20%" : ""}
          {state.weatherUntil ? " · เปลี่ยนในอีก " + Math.max(1, state.weatherUntil - state.round) + " รอบ" : ""}
        </small>
        {theme && <small className="arena-theme-rule">📜 {theme.rule}</small>}
      </div>

      <BattleStage state={state} me={me} labels={SIDE_LABEL} display={display} fx={fx} playing={playing} canAct={canAct}
        intro={intro >= 0 && intro < INTRO.length && (
          <div className="arena-intro" aria-live="assertive">
            {intro === 0 ? (
              <div className="arena-intro-vs">
                <div className="intro-team foe">{state.teams[foe].fighters.map((f, i) => <img key={i} src={f.image_url} alt={f.name} />)}</div>
                <strong>VS</strong>
                {tournament && stage && <small className="arena-intro-stage">🏟️ {stage.label} ({view.room.stage}/{TOURNAMENT_STAGES.length})</small>}
                <div className="intro-team mine">{state.teams[me].fighters.map((f, i) => <img key={i} src={f.image_url} alt={f.name} />)}</div>
              </div>
            ) : (
              <strong key={intro} className={"arena-intro-count" + (INTRO[intro].text === "FIGHT!" ? " fight" : "")}>{INTRO[intro].text}</strong>
            )}
          </div>
        )}
        reactions={emoteFloats.map((item) => (
          <span key={item.id} className={"arena-emote " + (item.side === me ? "mine" : "foe")} style={{ left: item.x + "%" }}>{item.emoji}</span>
        ))}
      />

      {state.round === 1 && state.firstTurn && <p className="arena-first-turn">🎲 {state.firstTurn === me ? "คุณได้เริ่มก่อน" : SIDE_LABEL[state.firstTurn] + "ได้เริ่มก่อน"}</p>}
      <BattleStatus text={turnStatus} ready={canAct && !busy} onSkip={intro >= 0 ? finishIntro : playing ? skip : undefined} />

      {state.winner && !finished ? (
        null
      ) : roundWon ? (
        <div className="arena-result win">
          <strong>🏆 ชนะ{stage?.label}!</strong>
          <span>ต่อไป: {nextStage?.icon} {nextStage?.label} · ทีมฟื้น HP 60% · หลอดไม้ตายเก็บไว้</span>
          {me === "CHILD" ? (
            <button className="submit-button earn" disabled={busy} onClick={nextRound}>➡️ ไป{nextStage?.label}!</button>
          ) : (
            <span className="muted">รอ{view.room.child_name ?? "ลูก"}กดไปรอบต่อไป...</span>
          )}
        </div>
      ) : state.winner ? (
        <div className={"arena-result" + (won ? " win" : "")}>
          <strong>
            {tournament
              ? state.winner === "CHILD" ? "👑 แชมป์ทัวร์นาเมนต์!" : "💪 ตกรอบ" + (stage?.label ?? "") + (me === "CHILD" ? " เก่งมาก!" : "")
              : won ? "🏆 ชนะแล้ว!" : me === "CHILD" ? "💪 เกือบแล้ว! ลองใหม่นะ" : "🏆 ผู้ปกครองชนะ"}
          </strong>
          {view.mvp && <span>🏅 MVP: {view.mvp.name} ({view.mvp.damage} ดาเมจ)</span>}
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
          {me === "CHILD" && view.xp_awards?.length === 0 && <span className="muted">วันนี้รับ XP ครบ 5 ห้องแล้ว</span>}
          {me === "CHILD" && (
            <span>{view.room.reward_points > 0 ? "ได้ ⭐ +" + view.room.reward_points + " คะแนน" : "วันนี้รับรางวัล Arena ครบแล้ว"}</span>
          )}
          {view.results && <Results results={view.results} />}
          <PostMatchPanel
            endpointBase="/api/arena/rooms/"
            code={view.room.code}
            mySide={me}
            childName={view.room.child_name}
            rematchStatus={view.room.rematch_status ?? "NONE"}
            rematchCode={view.room.rematch_code ?? null}
            allowKeepTeam={!tournament}
            keepTeamLabel="ยอมรับ (ใช้ทีมเดิม)"
            rerollLabel={view.room.rematch_status === "REQUESTED" ? "ยอมรับแก้มือ (สุ่มทีมใหม่)" : "เปิดแก้มือทันที (สุ่มทีมใหม่)"}
            highlights={arenaHighlights(state, {
              CHILD: view.room.child_name || "ฝั่งลูก",
              PARENT: view.room.parent_name || "ฝั่งผู้ปกครอง",
            })}
            onUpdateCurrent={onView}
            onJumpToRematch={onView}
          />
        </div>
      ) : autoPlays ? (
        null
      ) : (
        <>
          {canAct && readyCombo && (
            <p className="arena-hint combo">🔗 คอมโบพร้อม! ตี {foeFighter.name} ตอนนี้ได้ {readyCombo.name}</p>
          )}
          {canAct && fieldBonus !== 1 && (
            <p className={"arena-hint" + (fieldBonus > 1 ? " good" : " bad")}>{field.icon} สนาม{fieldBonus > 1 ? "ช่วย" : "กด"} {myFighter.name} ×{fieldBonus}</p>
          )}
          {canAct && advantage !== 1 && (
            <p className={"arena-hint" + (advantage > 1 ? " good" : " bad")}>
              {advantage > 1 ? "💡 ได้เปรียบธาตุ ×" + advantage + " ตีแรงขึ้น!" : "⚠️ แพ้ทางธาตุ ×" + advantage + " ลองสลับตัวหรือตั้งรับ"}
            </p>
          )}
          {canAct && ultOf(state.teams[foe]) >= ULT_MAX && (
            <p className="arena-hint bad">⚠️ ไม้ตายของอีกฝ่ายพร้อมแล้ว! ตั้งรับจะลดความเสียหายครึ่งหนึ่ง</p>
          )}
          <BattleCommands state={state} side={me} disabled={!canAct || busy} onAction={act} />
          {(bench.length > 0 || item) && (
            <div className="arena-secondary">
              {bench.length > 0 && (
                <button disabled={!canAct || busy} aria-expanded={choosingSwitch} className={choosingSwitch ? "active" : ""} onClick={() => setChoosingSwitch(!choosingSwitch)}>
                  🔄 สลับตัว
                </button>
              )}
              {item && (
                <button disabled={!canAct || busy} onClick={() => act("ITEM")}>
                  {item.icon} {item.label} <small>{item.detail} · ⭐{item.price} จ่ายเมื่อใช้</small>
                </button>
              )}
            </div>
          )}
          {choosingSwitch && canAct && (
            <div className="arena-bench-pick">
              {bench.map(({ fighter, index }) => {
                const risk = typeMultiplier(foeAttackType, fighterAppearance(fighter));
                const edge = typeMultiplier(fighter.type_primary, fighterAppearance(foeFighter));
                return (
                  <button key={index} disabled={busy} onClick={() => act("SWITCH", index)}>
                    <MegaArtwork src={fighterAppearance(fighter).image_url} fallback={fighter.image_url} />
                    <span>
                      <strong>{fighter.name}</strong>
                      <small>❤️ {fighter.hp}/{fighter.stats.hp}</small>
                      {edge > 1 && <small className="arena-good">💪 ชนะทาง ×{edge}</small>}
                      {risk > 1 && <small className="arena-bad">⚠️ แพ้ทาง ×{risk}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
      {message && <p className="feedback" role="alert">{message}</p>}
      <div className="arena-emote-bar" aria-label="ส่งอีโมจิ">
        {EMOTES.map((emoji) => <button key={emoji} onClick={() => sendEmote(emoji)} aria-label={"ส่ง " + emoji}>{emoji}</button>)}
      </div>
      <BattleLog log={log} />
    </section>
  );
}

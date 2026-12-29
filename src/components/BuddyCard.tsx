import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import {
  BUDDY_NICKNAME_MAX, BUDDY_TREATS, buddyGreeting, displayBuddyName,
  TREAT_KINDS, type TreatKind,
} from "../../shared/buddy";
import { TypeBadges } from "./TypeBadge";
import { sfx } from "./arena/sound";

export type BuddyProfile = {
  child_character_id: string;
  character_id: string;
  external_id: string | null;
  name: string;
  nickname: string | null;
  image_url: string;
  rarity: string;
  type_primary: string;
  type_secondary: string | null;
  level: number;
  xp: number;
  friendship: number;
  hearts: number;
  title: string;
  endure_percent: number;
  next_threshold: number | null;
  progress: number;
};

type BuddyResponse = {
  day: string;
  points_balance: number;
  petted_today: boolean;
  treats_today: number;
  treats_limit: number;
  buddy: BuddyProfile | null;
  gained_friendship?: number;
  gained_xp?: number;
  levels_gained?: number;
  reaction?: string;
};

type OwnedOption = {
  child_character_id: string;
  name: string;
  nickname?: string | null;
  image_url: string;
  level: number;
};

type Props = {
  collection: OwnedOption[];
  refreshKey?: number;
  onChanged: () => Promise<void>;
  onGoShop: () => void;
};

function currentThaiHour() {
  const thai = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return thai.getUTCHours();
}

export default function BuddyCard({ collection, refreshKey = 0, onChanged, onGoShop }: Props) {
  const [data, setData] = useState<BuddyResponse | null>(null);
  const [showTreats, setShowTreats] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nicknameInput, setNicknameInput] = useState("");
  const [reaction, setReaction] = useState("");
  const [happyBurst, setHappyBurst] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const burstTimer = useRef<number | null>(null);

  useEffect(() => {
    api<BuddyResponse>("/api/buddy")
      .then(setData)
      .catch(() => undefined);
  }, [refreshKey]);

  useEffect(() => () => {
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
  }, []);

  function triggerHappy(text: string) {
    setReaction(text);
    setHappyBurst(false);
    window.requestAnimationFrame(() => setHappyBurst(true));
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setHappyBurst(false), 1200);
  }

  async function selectBuddy(childCharacterId: string) {
    if (busy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      const next = await api<BuddyResponse>("/api/buddy/select", {
        method: "POST",
        body: JSON.stringify({ childCharacterId }),
      });
      setData(next);
      setShowPicker(false);
      sfx.enter();
      triggerHappy("เย้! ได้เป็นคู่หูตัวโปรดแล้ว ลุยไปด้วยกันนะ! ✨");
      await onChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "ตั้งคู่หูไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function petBuddy() {
    if (busy || !data?.buddy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      const next = await api<BuddyResponse>("/api/buddy/pet", { method: "POST", body: "{}" });
      setData(next);
      sfx.heal();
      triggerHappy(next.reaction ?? "ดีใจจังเลย! ❤️");
      await onChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "ลูบหัวไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function feedTreat(kind: TreatKind) {
    if (busy || !data?.buddy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      const next = await api<BuddyResponse>("/api/buddy/treat", {
        method: "POST",
        body: JSON.stringify({ kind }),
      });
      setData(next);
      sfx.win();
      const extra = (next.levels_gained ?? 0) > 0 ? ` เลเวลอัปเป็น Lv.${next.buddy?.level}! 🎉` : "";
      triggerHappy((next.reaction ?? "อร่อยจัง!") + extra);
      await onChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "ป้อนขนมไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function saveNickname(event: FormEvent) {
    event.preventDefault();
    if (busy || !data?.buddy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      const next = await api<BuddyResponse>("/api/buddy/nickname", {
        method: "POST",
        body: JSON.stringify({ childCharacterId: data.buddy.child_character_id, nickname: nicknameInput.trim() || null }),
      });
      setData(next);
      setEditingName(false);
      triggerHappy("ชอบชื่อนี้จังเลย! 😊");
      await onChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "เปลี่ยนชื่อเล่นไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;

  const buddy = data.buddy;
  if (!buddy) {
    return (
      <section className="panel buddy-card buddy-empty">
        <div className="section-heading">
          <h2>❤️ คู่หูตัวโปรด</h2>
          <span>พามาอยู่หน้าแรก & ฮึดสู้ในสนาม</span>
        </div>
        {collection.length === 0 ? (
          <p className="muted">
            ยังไม่มีโปเกมอนเลย ไปปลดล็อกตัวแรกที่{" "}
            <button type="button" className="link-button inline" onClick={onGoShop}>ร้านค้า</button> แล้วมาตั้งเป็นคู่หูกันนะ!
          </p>
        ) : (
          <>
            <p className="muted">เลือกโปเกมอน 1 ตัวมาเป็นคู่หูประจำตัว ลูบหัวและป้อนขนมเพิ่มความสนิทได้ทุกวัน!</p>
            <div className="buddy-picker-grid">
              {collection.slice(0, 6).map((item) => (
                <button key={item.child_character_id} type="button" className="buddy-pick-chip" disabled={busy} onClick={() => selectBuddy(item.child_character_id)}>
                  <img src={item.image_url} alt="" />
                  <span>{displayBuddyName(item.name, item.nickname)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {errorMsg && <p className="feedback" role="alert">{errorMsg}</p>}
      </section>
    );
  }

  const shownName = displayBuddyName(buddy.name, buddy.nickname);
  const bubble = reaction || buddyGreeting(shownName, buddy.hearts, currentThaiHour());
  const treatsLeft = Math.max(0, data.treats_limit - data.treats_today);

  return (
    <section className={"panel buddy-card hearts-" + buddy.hearts}>
      <div className="buddy-top">
        <div className={"buddy-stage" + (happyBurst ? " happy" : "")}>
          <img src={buddy.image_url} alt={shownName} />
          {happyBurst && (
            <div className="buddy-hearts-float" aria-hidden="true">
              <span>💖</span><span>✨</span><span>❤️</span>
            </div>
          )}
        </div>

        <div className="buddy-info">
          <div className="buddy-name-row">
            <h2>{shownName}</h2>
            <span className="level-chip">Lv.{buddy.level}</span>
            {buddy.nickname && <small className="muted">({buddy.name})</small>}
          </div>
          <TypeBadges primary={buddy.type_primary} secondary={buddy.type_secondary} iconOnly />

          <div className="buddy-hearts-row" aria-label={`ความสนิท ${buddy.hearts} จาก 5 หัวใจ`}>
            <span className="buddy-hearts">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={i < buddy.hearts ? "on" : "off"}>{i < buddy.hearts ? "❤️" : "🤍"}</span>
              ))}
            </span>
            <strong>{buddy.title}</strong>
          </div>

          <div className="buddy-progress-wrap">
            <div className="buddy-progress-track">
              <span style={{ width: buddy.progress + "%" }} />
            </div>
            <small>
              {buddy.next_threshold
                ? `ความสนิท ${buddy.friendship}/${buddy.next_threshold}`
                : `ความสนิทเต็ม ${buddy.friendship} 💖`}
            </small>
          </div>

          <p className="buddy-perk">
            {buddy.endure_percent > 0
              ? `💖 พลังความผูกพัน: มีโอกาส ${buddy.endure_percent}% ฮึดสู้รอดที่ 1 HP ในสนาม Arena & Raid!`
              : "💡 เพิ่มถึง ❤️ 3 ดวง เพื่อปลดล็อกพลังฮึดสู้รอดที่ 1 HP ในสนาม!"}
          </p>
        </div>
      </div>

      <p className="buddy-bubble" role="status">💬 “{bubble}”</p>

      <div className="buddy-actions">
        <button type="button" className="buddy-action-btn pet" disabled={busy || data.petted_today} onClick={petBuddy}>
          {data.petted_today ? "✅ ลูบหัวแล้ววันนี้" : "🤚 ลูบหัว (ฟรี +8❤️)"}
        </button>
        <button
          type="button"
          className={"buddy-action-btn treat" + (showTreats ? " active" : "")}
          aria-expanded={showTreats}
          disabled={busy}
          onClick={() => { setShowTreats(!showTreats); setShowPicker(false); setEditingName(false); }}
        >
          🧁 ป้อนขนม ({treatsLeft}/{data.treats_limit})
        </button>
        <button
          type="button"
          className="buddy-action-btn subtle"
          disabled={busy}
          onClick={() => {
            setNicknameInput(buddy.nickname ?? "");
            setEditingName(!editingName);
            setShowTreats(false);
            setShowPicker(false);
          }}
        >
          ✏️ ชื่อเล่น
        </button>
        {collection.length > 1 && (
          <button
            type="button"
            className="buddy-action-btn subtle"
            disabled={busy}
            onClick={() => { setShowPicker(!showPicker); setShowTreats(false); setEditingName(false); }}
          >
            🔄 เปลี่ยนคู่หู
          </button>
        )}
      </div>

      {showTreats && (
        <div className="buddy-treats-tray">
          {TREAT_KINDS.map((kind) => {
            const treat = BUDDY_TREATS[kind];
            const cantAfford = data.points_balance < treat.price;
            return (
              <button
                key={kind}
                type="button"
                className="buddy-treat-item"
                disabled={busy || treatsLeft <= 0 || cantAfford}
                onClick={() => feedTreat(kind)}
              >
                <span className="buddy-treat-icon">{treat.icon}</span>
                <strong>{treat.label}</strong>
                <small>❤️+{treat.friendship} · XP+{treat.xp}</small>
                <span className="buddy-treat-price">⭐ {treat.price}</span>
              </button>
            );
          })}
          {treatsLeft <= 0 && <p className="muted">วันนี้ป้อนขนมครบ {data.treats_limit} ครั้งแล้ว พรุ่งนี้มาป้อนใหม่นะ 😋</p>}
        </div>
      )}

      {editingName && (
        <form className="buddy-nickname-form" onSubmit={saveNickname}>
          <input
            className="reason-input"
            value={nicknameInput}
            onChange={(e) => setNicknameInput(e.target.value)}
            maxLength={BUDDY_NICKNAME_MAX}
            placeholder={"ตั้งชื่อเล่นให้ " + buddy.name}
            autoFocus
          />
          <button type="submit" className="quest-button" disabled={busy}>บันทึก</button>
          <button type="button" className="link-button" onClick={() => setEditingName(false)}>ยกเลิก</button>
        </form>
      )}

      {showPicker && (
        <div className="buddy-picker-grid">
          {collection.map((item) => (
            <button
              key={item.child_character_id}
              type="button"
              className={"buddy-pick-chip" + (item.child_character_id === buddy.child_character_id ? " active" : "")}
              disabled={busy || item.child_character_id === buddy.child_character_id}
              onClick={() => selectBuddy(item.child_character_id)}
            >
              <img src={item.image_url} alt="" />
              <span>{displayBuddyName(item.name, item.nickname)}</span>
            </button>
          ))}
        </div>
      )}

      {errorMsg && <p className="feedback" role="alert">{errorMsg}</p>}
    </section>
  );
}

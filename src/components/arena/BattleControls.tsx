import { useState } from "react";
import { activeFighter, megaUsed, other, SPECIALS, specialCost, STATUS_INFO, ultOf, ULTIMATE_NAMES, ULT_MAX, type Action, type BattleState, type Side } from "../../../shared/arena";
import { typeMultiplier } from "../../../shared/battle";
import { megaFormsFor } from "../../../shared/mega";
import { TYPE_ICON } from "../../../shared/types";
import { TypeBadges } from "../TypeBadge";
import MegaArtwork from "../MegaArtwork";
import { isMuted, setMuted } from "./sound";

export function BattleSoundToggle() {
  const [muted, setMutedState] = useState(isMuted);
  return (
    <button type="button" className="arena-sound" aria-label={muted ? "เปิดเสียงการต่อสู้" : "ปิดเสียงการต่อสู้"}
      onClick={() => { setMuted(!muted); setMutedState(!muted); }}>
      <span aria-hidden="true">{muted ? "🔇" : "🔊"}</span>
    </button>
  );
}

export function BattleStatus({ text, ready, onSkip }: { text: string; ready: boolean; onSkip?: () => void }) {
  return (
    <div className={"battle-status" + (ready ? " ready" : "")}>
      <p role="status"><span aria-hidden="true" />{text}</p>
      {onSkip && <button type="button" onClick={onSkip}>ข้ามแอนิเมชัน</button>}
    </div>
  );
}

export function BattleCommands({ state, side, disabled, onAction }: {
  state: BattleState;
  side: Side;
  disabled: boolean;
  onAction: (action: Action, target?: number) => void;
}) {
  const team = state.teams[side];
  const fighter = activeFighter(state, side);
  const advantage = typeMultiplier(fighter.type_primary, activeFighter(state, other(side)));
  const special = SPECIALS[fighter.type_primary] ?? SPECIALS.Normal;
  const cost = specialCost(state);
  const energyShort = team.energy < cost;
  const ultimate = ultOf(team);
  const ultimateReady = ultimate >= ULT_MAX;
  const forms = megaFormsFor(fighter.external_id);
  const usedMega = megaUsed(team);
  const effect = special.target ? STATUS_INFO[special.target.kind].label : special.self ? STATUS_INFO[special.self.kind].label
    : special.pierce ? "ทะลุเกราะ" : special.drain ? "ดูด HP" : special.heal ? "ฟื้น HP" : null;

  return (
    <div className="battle-commands" role="group" aria-label="เลือกคำสั่งต่อสู้">
      <button className="battle-command command-attack" disabled={disabled} onClick={() => onAction("ATTACK")}>
        <span className="command-icon" aria-hidden="true">⚔️</span><span><strong>โจมตี</strong><small>พลัง +1 · ธาตุ ×{advantage}</small></span>
      </button>
      <button className="battle-command command-special" disabled={disabled || energyShort} onClick={() => onAction("SPECIAL")}>
        <span className="command-icon" aria-hidden="true">{TYPE_ICON[fighter.type_primary] ?? "✨"}</span>
        <span><strong>{special.name}</strong><small>{energyShort ? `ขาดพลัง ${cost - team.energy} · ใช้ ${cost}` : `ใช้ ${cost} พลัง · ไม่พลาด${effect ? ` · ${effect}` : ""}`}</small></span>
      </button>
      <button className="battle-command command-guard" disabled={disabled} onClick={() => onAction("GUARD")}>
        <span className="command-icon" aria-hidden="true">🛡️</span><span><strong>ตั้งรับ</strong><small>ลดความเสียหายครึ่งหนึ่ง · พลัง +1</small></span>
      </button>
      <button className={"battle-command command-ultimate" + (ultimateReady ? " charged" : "")} disabled={disabled || !ultimateReady} onClick={() => onAction("ULTIMATE")}>
        <span className="command-icon" aria-hidden="true">💥</span><span><strong>{ultimateReady ? ULTIMATE_NAMES[fighter.type_primary] ?? ULTIMATE_NAMES.Normal : "ท่าไม้ตาย"}</strong><small>{ultimateReady ? "ไม้ตายพร้อม · ไม่ใช้พลัง" : `สะสมพลังไม้ตาย ${ultimate}%`}</small></span>
      </button>
      {usedMega ? <p className="mega-used">💎 ทีมใช้เมก้าวิวัฒนาการแล้ว</p> : forms.length > 0 ? (
        <fieldset className="mega-commands">
          <legend>💎 เมก้าวิวัฒนาการ</legend>
          <p>เลือกได้ 1 ร่างต่อทีม · ใช้ 1 เทิร์น · ฟรี</p>
          <div className="mega-options">
            {forms.map((form, index) => (
              <button className="battle-command command-mega" key={form.name} disabled={disabled} onClick={() => onAction("MEGA", index)}>
                <MegaArtwork src={form.image_url} fallback={fighter.image_url} />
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
    </div>
  );
}

export function BattleLog({ log }: { log: string[] }) {
  const latest = log.at(-1);
  return (
    <details className="battle-log">
      <summary>บันทึกการต่อสู้{latest && <span className="battle-log-preview" role="status">{latest}</span>}</summary>
      <ol className="arena-log">
        {log.slice(-6).map((line, index) => <li key={log.length - 6 + index}>{line}</li>)}
      </ol>
    </details>
  );
}

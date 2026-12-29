import type { CSSProperties, ReactNode } from "react";
import { ENERGY_MAX, fighterAppearance, STATUS_INFO, THEMES } from "../../../shared/arena";
import {
  activeRaidFighter, bossAppearance, intentText, playerAlive, UNITY_MAX,
  type RaidActor, type RaidPlayer, type RaidState,
} from "../../../shared/raid";
import { STELLAR } from "../../../shared/tera";
import ArenaBackdropSvg from "./ArenaBackdropSvg";
import { ElementalBeam, ImpactSparks, SpeedLines, TransformBurst } from "./BattleVfx";
import MegaArtwork from "../MegaArtwork";
import { TypeBadges, typeLabel } from "../TypeBadge";

export type RaidFloat = { id: number; actor: RaidActor; text: string; tone: string };
export type RaidImpact = { id: number; actor: RaidActor; type: string; tone: "hit" | "critical" | "shield" };
export type RaidFx = {
  screen: string;
  banner: { text: string; tone: string } | null;
  sprite: Partial<Record<RaidActor, string>>;
  floats: RaidFloat[];
  beam: { id: number; direction: "up-left" | "up-right" | "down"; type: string; intense: boolean } | null;
  impact: RaidImpact | null;
  speedlines: "crit" | "ultimate" | "combo" | "break" | null;
  transform: { kind: "mega" | "max" | "tera"; name: string } | null;
  unityCutin: { move: string } | null;
  confetti: boolean;
};

const TERA_COLORS: Record<string, string> = {
  Normal: "#c2b6aa", Fire: "#f27550", Water: "#47acfd", Grass: "#74d766", Electric: "#ffe16a",
  Ice: "#9de7fa", Fighting: "#e45664", Poison: "#b678ed", Ground: "#d3a358", Flying: "#b8a8ff",
  Psychic: "#ff83b0", Bug: "#c0e065", Rock: "#c0a365", Ghost: "#9a78da", Dragon: "#9373ff",
  Dark: "#9e7bb8", Steel: "#a9c5dc", Fairy: "#ffa6da", Stellar: "#aeeef8",
};

type Props = {
  state: RaidState;
  me: RaidPlayer;
  labels: Record<RaidPlayer, string>;
  fx: RaidFx;
  reactions?: ReactNode;
};

function AllyCard({ state, side, mine, label, sprite, floats, impact }: {
  state: RaidState;
  side: RaidPlayer;
  mine: boolean;
  label: string;
  sprite?: string;
  floats: RaidFloat[];
  impact?: RaidImpact;
}) {
  const team = state.players[side];
  const fighter = activeRaidFighter(state, side);
  const alive = playerAlive(team);
  const tera = fighter.tera?.type ?? null;
  const maxForm = fighter.maxForm ?? null;
  const mega = !!fighter.beforeMega;
  const identity = fighterAppearance(fighter, mega, maxForm, tera);
  const percent = Math.max(0, Math.round((fighter.hp / fighter.stats.hp) * 100));
  const isTurn = !state.winner && state.turn === side;
  const statusAuras = fighter.statuses.map((s) => " aura-" + s.kind.toLowerCase()).join("");

  return (
    <div
      className={
        "raid-ally"
        + (mine ? " mine" : "")
        + (isTurn ? " turn" : "")
        + (!alive ? " downed" : "")
        + (team.covering ? " covering" : "")
        + (mega ? " is-mega" : "")
        + (maxForm ? " is-max" : "")
      }
      data-tera={tera ?? undefined}
      style={tera ? { "--tera-color": TERA_COLORS[tera] } as CSSProperties : undefined}
    >
      <div className="raid-ally-head">
        <span className="arena-owner">{label}{mine ? " (คุณ)" : ""}</span>
        {isTurn && <span className="raid-turn-pill">ถึงตา!</span>}
        {team.covering && <span className="raid-cover-pill">🛡️ ปกป้องคู่หู</span>}
      </div>
      <div className={"arena-sprite raid-ally-sprite" + (alive ? " is-alive" : "") + (fighter.guard || team.covering ? " aura-guard" : "") + ((fighter.buddyHearts ?? 0) >= 2 ? " aura-buddy" : "") + statusAuras + (sprite ? " fx-" + sprite : "")}>
        <MegaArtwork src={identity.image_url} fallback={fighter.image_url} />
        {(fighter.buddyHearts ?? 0) >= 2 && <span className="buddy-stage-hearts" aria-hidden="true">💖</span>}
        {tera && <div className="tera-crystals" aria-hidden="true"><i /><i /><i /><i /><i /></div>}
        {maxForm && <span className="max-clouds" aria-hidden="true">● ● ●</span>}
        {impact && (
          <div key={impact.id} className={`battle-impact flash-${impact.type} impact-${impact.tone}`} aria-hidden="true">
            <i /><i /><i />
            <ImpactSparks type={impact.type} tone={impact.tone} />
          </div>
        )}
        <div className="battle-floats" aria-hidden="true">
          {floats.map((float) => <span key={float.id} className={"arena-float float-" + float.tone}>{float.text}</span>)}
        </div>
      </div>
      <div className="raid-ally-body">
        <div className="raid-ally-title">
          <strong>{identity.name}</strong>
          <TypeBadges primary={identity.type_primary} secondary={identity.type_secondary} iconOnly />
        </div>
        {tera && <span className="tera-badge">{tera === STELLAR ? "🌟 Stellar" : "💠 " + typeLabel(tera)}</span>}
        <div className="arena-hp" role="progressbar" aria-label={"พลังชีวิต " + identity.name} aria-valuemin={0} aria-valuenow={fighter.hp} aria-valuemax={fighter.stats.hp}>
          <span className="arena-hp-chip" style={{ width: percent + "%" }} />
          <span className={"arena-hp-fill" + (percent <= 25 ? " low" : percent <= 50 ? " mid" : "")} style={{ width: percent + "%" }} />
        </div>
        <div className="arena-fighter-bottom">
          <small>{alive ? `❤️ ${fighter.hp}/${fighter.stats.hp}` : "📣 รอฟื้น / เชียร์ได้"}</small>
          <span className="arena-energy" aria-label="พลังท่าพิเศษ">
            {Array.from({ length: ENERGY_MAX }, (_, i) => <span key={i} className={i < team.energy ? "on" : ""}>⚡</span>)}
          </span>
        </div>
        <div className="arena-statuses">
          {fighter.guard && <span>🛡️ ตั้งรับ</span>}
          {fighter.statuses.map((status) => (
            <span key={status.kind}>{STATUS_INFO[status.kind].icon} {STATUS_INFO[status.kind].label} {status.turns}</span>
          ))}
        </div>
        <div className="arena-bench">
          {team.fighters.map((member, idx) => (
            <span key={member.id + idx} className={(member.hp <= 0 ? "out" : "") + (idx === team.active ? " active" : "")}>
              {member.hp <= 0 ? "✗" : idx + 1}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function RaidStage({ state, me, labels, fx, reactions }: Props) {
  const boss = state.boss;
  const bossDisplay = bossAppearance(boss);
  const bossPct = Math.max(0, Math.round((boss.hp / boss.stats.hp) * 100));
  const unityPct = Math.min(100, Math.round((state.unity / UNITY_MAX) * 100));
  const theme = state.theme ? THEMES[state.theme] : null;
  const childFighter = activeRaidFighter(state, "CHILD");
  const parentFighter = activeRaidFighter(state, "PARENT");

  return (
    <div
      className={
        "arena-stage raid-stage "
        + fx.screen
        + " stage-" + (state.weather ?? "CLEAR").toLowerCase()
        + (state.theme ? " theme-" + state.theme.toLowerCase() : "")
        + (state.winner ? " battle-finished" : "")
      }
    >
      <div className="arena-scene" aria-hidden="true">
        <ArenaBackdropSvg theme={state.theme} />
        <span className="arena-ambient">
          {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
        </span>
      </div>
      <div className="arena-venue-badge" aria-hidden="true">
        <span>{theme?.icon ?? "🐉"}</span>
        <strong>{theme?.label ?? "รังบอสยักษ์"}</strong>
        <small>รอบ {state.round}</small>
      </div>
      <div className={"arena-weather weather-" + (state.weather ?? "CLEAR").toLowerCase()} aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} style={{ left: ((i * 29) % 100) + "%", animationDelay: ((i * 0.37) % 2).toFixed(2) + "s" }} />
        ))}
      </div>

      {fx.speedlines && <SpeedLines tone={fx.speedlines} />}
      {fx.transform && <TransformBurst kind={fx.transform.kind} name={fx.transform.name} />}
      {fx.beam && <ElementalBeam key={fx.beam.id} type={fx.beam.type} direction={fx.beam.direction} intense={fx.beam.intense} />}
      {fx.banner && <div className={"arena-banner-move raid-banner tone-" + fx.banner.tone}>{fx.banner.text}</div>}

      {fx.unityCutin && (
        <div className="arena-cutin raid-unity-cutin" aria-hidden="true">
          <span className="cutin-speed" />
          <div className="raid-unity-portraits">
            <MegaArtwork src={fighterAppearance(childFighter).image_url} fallback={childFighter.image_url} />
            <MegaArtwork src={fighterAppearance(parentFighter).image_url} fallback={parentFighter.image_url} />
          </div>
          <strong>💥 {fx.unityCutin.move}!!</strong>
        </div>
      )}

      {reactions}

      <div className={"raid-boss-zone" + (boss.shield > 0 ? " shielded" : "") + (boss.staggered ? " staggered" : "")}>
        {!state.winner && (
          <div className={"raid-intent intent-" + state.intent.kind.toLowerCase()} role="status">
            {boss.staggered ? "💫 บอสมึนจากเกราะแตก! ข้ามตาบอสรอบนี้!" : intentText(state.intent)}
          </div>
        )}
        <div className="raid-boss-card">
          <div
            className={
              "arena-sprite raid-boss-sprite is-max"
              + (boss.hp > 0 ? " is-alive" : "")
              + (boss.shield > 0 ? " aura-guard" : "")
              + boss.statuses.map((s) => " aura-" + s.kind.toLowerCase()).join("")
              + (fx.sprite.BOSS ? " fx-" + fx.sprite.BOSS : "")
            }
          >
            <MegaArtwork src={bossDisplay.image_url} fallback={boss.image_url} />
            <span className="max-clouds" aria-hidden="true">● ● ●</span>
            {fx.impact?.actor === "BOSS" && (
              <div key={fx.impact.id} className={`battle-impact flash-${fx.impact.type} impact-${fx.impact.tone}`} aria-hidden="true">
                <i /><i /><i />
                <ImpactSparks type={fx.impact.type} tone={fx.impact.tone} />
              </div>
            )}
            <div className="battle-floats" aria-hidden="true">
              {fx.floats.filter((f) => f.actor === "BOSS").map((float) => (
                <span key={float.id} className={"arena-float float-" + float.tone}>{float.text}</span>
              ))}
            </div>
          </div>
          <div className="raid-boss-info">
            <div className="arena-fighter-top">
              <strong>{bossDisplay.name} <span className="level-chip">Lv.{boss.level}</span></strong>
              <TypeBadges primary={bossDisplay.type_primary} secondary={bossDisplay.type_secondary} />
            </div>
            <div className="arena-hp raid-boss-hp" role="progressbar" aria-label={"พลังชีวิตบอส " + bossDisplay.name} aria-valuemin={0} aria-valuenow={boss.hp} aria-valuemax={boss.stats.hp}>
              <span className="arena-hp-chip" style={{ width: bossPct + "%" }} />
              <span className={"arena-hp-fill" + (bossPct <= 25 ? " low" : bossPct <= 50 ? " mid" : "")} style={{ width: bossPct + "%" }} />
            </div>
            <div className="raid-boss-meta">
              <small>❤️ {boss.hp}/{boss.stats.hp}</small>
              {boss.shield > 0 && (
                <span className="raid-shield-bar" aria-label={`เกราะบอสเหลือ ${boss.shield} จาก ${boss.maxShield} ชั้น`}>
                  เกราะ {Array.from({ length: boss.maxShield }, (_, i) => (
                    <span key={i} className={i < boss.shield ? "on" : "broken"}>🛡️</span>
                  ))}
                </span>
              )}
            </div>
            <div className="arena-statuses">
              {boss.statuses.map((status) => (
                <span key={status.kind}>{STATUS_INFO[status.kind].icon} {STATUS_INFO[status.kind].label} {status.turns}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={"raid-unity-bar" + (state.unity >= UNITY_MAX ? " ready" : "")} role="meter" aria-label="หลอดพลังประสานร่วมกัน" aria-valuemin={0} aria-valuenow={state.unity} aria-valuemax={UNITY_MAX}>
        <span>🤝 พลังประสาน</span>
        <span className="raid-unity-track"><span style={{ width: unityPct + "%" }} /></span>
        <strong>{state.unity >= UNITY_MAX ? "พร้อมปล่อยท่าคู่! 💥" : unityPct + "%"}</strong>
      </div>

      <div className="raid-allies">
        <AllyCard
          state={state}
          side="CHILD"
          mine={me === "CHILD"}
          label={labels.CHILD}
          sprite={fx.sprite.CHILD}
          floats={fx.floats.filter((f) => f.actor === "CHILD")}
          impact={fx.impact?.actor === "CHILD" ? fx.impact : undefined}
        />
        <AllyCard
          state={state}
          side="PARENT"
          mine={me === "PARENT"}
          label={labels.PARENT}
          sprite={fx.sprite.PARENT}
          floats={fx.floats.filter((f) => f.actor === "PARENT")}
          impact={fx.impact?.actor === "PARENT" ? fx.impact : undefined}
        />
      </div>

      {fx.confetti && (
        <div className="arena-confetti" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <span key={i} style={{ left: (i * 37) % 100 + "%", animationDelay: (i % 8) * 0.12 + "s" }}>
              {["🎉", "✨", "⭐", "🏆"][i % 4]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

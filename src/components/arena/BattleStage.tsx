import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ENERGY_MAX, fighterAppearance, other, STATUS_INFO, THEMES, ultOf, ULT_MAX, type BattleState, type Side, type Team } from "../../../shared/arena";
import MegaArtwork from "../MegaArtwork";
import { TypeBadges, typeLabel } from "../TypeBadge";
import { STELLAR } from "../../../shared/tera";
import ArenaBackdropSvg from "./ArenaBackdropSvg";
import { ElementalBeam, ImpactSparks, SpeedLines, TransformBurst } from "./BattleVfx";
import { sfx } from "./sound";
import type { Display, Float, Fx, Impact } from "./usePlayback";

type CardProps = {
  team: Team; side: Side; isTurn: boolean; mine: boolean; label: string;
  display: Display | null; sprite?: string; floats: Float[]; impact?: Impact;
};

const TERA_COLORS: Record<string, string> = {
  Normal: "#c2b6aa", Fire: "#f27550", Water: "#47acfd", Grass: "#74d766", Electric: "#ffe16a",
  Ice: "#9de7fa", Fighting: "#e45664", Poison: "#b678ed", Ground: "#d3a358", Flying: "#b8a8ff",
  Psychic: "#ff83b0", Bug: "#c0e065", Rock: "#c0a365", Ghost: "#9a78da", Dragon: "#9373ff",
  Dark: "#9e7bb8", Steel: "#a9c5dc", Fairy: "#ffa6da", Stellar: "#aeeef8",
};

function FighterCard({ team, side, isTurn, mine, label, display, sprite, floats, impact }: CardProps) {
  // While events play, show the fighter and HP of that moment instead of the final state.
  const active = display ? display.active[side] : team.active;
  const fighter = team.fighters[active];
  const mega = display ? display.mega[side][active] : !!fighter.beforeMega;
  const maxForm = display ? display.maxForms[side][active] : fighter.maxForm ?? null;
  const tera = display ? display.tera[side][active] : fighter.tera?.type ?? null;
  const identity = fighterAppearance(fighter, mega, maxForm, tera);
  const hp = display ? display.hp[side][active] : fighter.hp;
  const maxHp = display ? display.maxHp[side][active] : fighter.stats.hp;
  const percent = Math.round((hp / maxHp) * 100);
  const statusAuras = fighter.statuses.map((s) => " aura-" + s.kind.toLowerCase()).join("");
  const buddyClass = (fighter.buddyHearts ?? 0) >= 2 ? " aura-buddy" : "";
  return (
    <div className={"arena-fighter" + (mine ? " mine" : " foe") + (isTurn ? " turn" : "") + (mega ? " is-mega" : "") + (maxForm ? " is-max" : "")}
      data-tera={tera ?? undefined} style={tera ? { "--tera-color": TERA_COLORS[tera] } as CSSProperties : undefined}>
      <div className={"arena-sprite" + (hp > 0 ? " is-alive" : "") + (fighter.guard ? " aura-guard" : "") + buddyClass + statusAuras + (sprite ? " fx-" + sprite : "")} key={fighter.id + active}>
        <MegaArtwork src={identity.image_url} fallback={fighter.image_url} />
        {(fighter.buddyHearts ?? 0) >= 2 && <span className="buddy-stage-hearts" aria-hidden="true">{"💖"}</span>}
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
      <div className="arena-fighter-info">
        <div className="arena-fighter-top">
          <strong>{identity.name}{fighter.level ? <span className="level-chip">Lv.{fighter.level}</span> : null}</strong>
          <TypeBadges primary={identity.type_primary} secondary={identity.type_secondary} iconOnly />
          {tera && <span className="tera-badge">{tera === STELLAR ? "🌟 เทรา Stellar" : "💠 เทรา " + typeLabel(tera)}</span>}
          <span className="arena-owner">{label}</span>
        </div>
        <div className="arena-hp" role="progressbar" aria-label={"พลังชีวิต " + identity.name} aria-valuemin={0} aria-valuenow={hp} aria-valuemax={maxHp}>
          <span className="arena-hp-chip" style={{ width: percent + "%" }} />
          <span className={"arena-hp-fill" + (percent <= 25 ? " low" : percent <= 50 ? " mid" : "")} style={{ width: percent + "%" }} />
        </div>
        <div className="arena-fighter-bottom">
          <small>❤️ {hp}/{maxHp}</small>
          <span className="arena-energy" role="meter" aria-label="พลังท่าพิเศษ" aria-valuemin={0} aria-valuenow={team.energy} aria-valuemax={ENERGY_MAX}>
            {Array.from({ length: ENERGY_MAX }, (_, i) => <span key={i} className={i < team.energy ? "on" : ""}>⚡</span>)}
          </span>
        </div>
        <div className={"arena-ult" + (ultOf(team) >= ULT_MAX ? " ready" : "")} role="meter" aria-label="พลังไม้ตาย" aria-valuemin={0} aria-valuenow={ultOf(team)} aria-valuemax={ULT_MAX}>
          <span className="arena-ult-icon">💥</span>
          <span className="arena-ult-track"><span style={{ width: Math.round((ultOf(team) / ULT_MAX) * 100) + "%" }} /></span>
          <small>{ultOf(team) >= ULT_MAX ? "พร้อม!" : ultOf(team) + "%"}</small>
        </div>
        <div className="arena-statuses">
          {fighter.guard && <span title="ตั้งรับ">🛡️ ตั้งรับ</span>}
          {fighter.statuses.map((status) => (
            <span key={status.kind}>{STATUS_INFO[status.kind].icon} {STATUS_INFO[status.kind].label} {status.turns}</span>
          ))}
        </div>
        <div className="arena-bench">
          {team.fighters.map((member, index) => (
            <span key={member.id + index} className={((display ? display.hp[side][index] : member.hp) <= 0 ? "out" : "") + (index === active ? " active" : "")}>
              {(display ? display.hp[side][index] : member.hp) <= 0 ? "✗" : index + 1}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

type Props = {
  state: BattleState;
  me: Side;
  labels: Record<Side, string>;
  display: Display | null;
  fx: Fx;
  playing: boolean;
  canAct: boolean;
  intro?: ReactNode;
  reactions?: ReactNode;
};

export default function BattleStage({ state, me, labels, display, fx, playing, canAct, intro, reactions }: Props) {
  const foe = other(me);
  const theme = state.theme ? THEMES[state.theme] : null;
  const active = display?.active[me] ?? state.teams[me].active;
  const fighter = state.teams[me].fighters[active];
  const hp = display?.hp[me][active] ?? fighter.hp;
  const danger = !state.winner && hp > 0 && hp / fighter.stats.hp <= 0.25;
  useEffect(() => { if (danger) sfx.heartbeat(); }, [danger, active]);

  const cutinFighter = fx.cutin ? state.teams[fx.cutin.side].fighters[fx.cutin.index] : null;
  const cutinAppearance = cutinFighter && fx.cutin
    ? fighterAppearance(cutinFighter, display?.mega[fx.cutin.side][fx.cutin.index] ?? true,
      display ? display.maxForms[fx.cutin.side][fx.cutin.index] : cutinFighter.maxForm ?? null)
    : null;
  return (
    <div className={"arena-stage " + fx.screen + (danger ? " danger" : "") + " stage-" + (state.weather ?? "CLEAR").toLowerCase() + (state.theme ? " theme-" + state.theme.toLowerCase() : "") + (state.winner ? " battle-finished" : state.turn === me ? " turn-mine" : " turn-foe")}>
      <div className="arena-scene" aria-hidden="true">
        <ArenaBackdropSvg theme={state.theme} />
        <span className="arena-platform platform-foe" />
        <span className="arena-platform platform-mine" />
        <span className="arena-spotlight spotlight-foe" />
        <span className="arena-spotlight spotlight-mine" />
        <span className="arena-ambient">
          {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
        </span>
      </div>
      <div className="arena-venue-badge" aria-hidden="true">
        <span>{theme?.icon ?? "⚔️"}</span>
        <strong>{theme?.label ?? "สนามประลอง"}</strong>
        <small>รอบ {state.round}</small>
      </div>
      <div className={"arena-weather weather-" + (state.weather ?? "CLEAR").toLowerCase()} aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => <span key={i} style={{ left: ((i * 29) % 100) + "%", animationDelay: ((i * 0.37) % 2).toFixed(2) + "s" }} />)}
      </div>
      {state.theme && <div className={"arena-backdrop backdrop-" + state.theme.toLowerCase()} aria-hidden="true" />}
      {fx.field && (
        <div className={"arena-field-fx fx-field-" + fx.field.kind.toLowerCase() + (fx.field.side === me ? " on-me" : " on-foe")} aria-hidden="true">
          {fx.field.kind === "METEOR" && <span className="meteor">☄️</span>}
          {fx.field.kind === "LIGHTNING" && <span className="bolt">⚡</span>}
          {fx.field.kind === "RAINBOW" && <span className="rainbow">🌈</span>}
          {fx.field.kind === "GIFT" && <span className="gift">🎁</span>}
          {fx.field.kind === "LAVA" && <span className="lava" />}
          {fx.field.kind === "CHEER" && <span className="crowd">{"🙌📣🎉👏🙌📣🎉👏"}</span>}
        </div>
      )}
      {fx.speedlines && <SpeedLines tone={fx.speedlines} />}
      {fx.transform && <TransformBurst kind={fx.transform.kind} name={fx.transform.name} />}
      {fx.beam && <ElementalBeam key={fx.beam.id} type={fx.beam.type} direction={fx.beam.from === me ? "up" : "down"} intense={fx.beam.intense} />}
      {intro}
      {fx.cutin && (
        <div className={"arena-cutin cutin-" + fx.cutin.type + (fx.cutin.side === me ? " mine" : " foe")} aria-hidden="true">
          <span className="cutin-speed" />
          {cutinFighter && cutinAppearance && <MegaArtwork src={cutinAppearance.image_url} fallback={cutinFighter.image_url} />}
          <strong>💥 {fx.cutin.name}!!</strong>
        </div>
      )}
      {fx.commentary && <div key={fx.commentary.id} className={"arena-commentary tone-" + fx.commentary.tone}>{fx.commentary.text}</div>}
      {reactions}
      {fx.banner && <div className={"arena-banner-move move-" + fx.banner.type}>{fx.banner.text}</div>}
      {fx.projectile && <div className={"arena-projectile from-" + (fx.projectile.from === me ? "me" : "foe")}>{fx.projectile.icon}</div>}
      <FighterCard team={state.teams[foe]} side={foe} isTurn={state.turn === foe && !state.winner && !playing && !intro} mine={false} label={labels[foe]}
        display={display} sprite={fx.sprite[foe]} floats={fx.floats.filter((f) => f.side === foe)} impact={fx.impact?.side === foe ? fx.impact : undefined} />
      <div className="arena-vs">VS</div>
      <FighterCard team={state.teams[me]} side={me} isTurn={canAct} mine label={labels[me]}
        display={display} sprite={fx.sprite[me]} floats={fx.floats.filter((f) => f.side === me)} impact={fx.impact?.side === me ? fx.impact : undefined} />
      {fx.confetti && (
        <div className="arena-confetti" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => <span key={i} style={{ left: (i * 37) % 100 + "%", animationDelay: (i % 8) * 0.12 + "s" }}>{["🎉", "✨", "⭐", "🏆"][i % 4]}</span>)}
        </div>
      )}
    </div>
  );
}

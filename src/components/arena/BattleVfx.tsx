// Visual attack effects (signature elemental SVGs, forked lightning bolts, claw slashes,
// razor-leaf cyclones, ice crystals, radial sparks, anime speed-lines, and transformation bursts)
// rendered as lightweight SVG + CSS over BattleStage / RaidStage.
import type { CSSProperties } from "react";

const TYPE_PALETTE: Record<string, { main: string; glow: string; core: string; icon: string }> = {
  fire: { main: "#f97316", glow: "#ef4444", core: "#fef08a", icon: "🔥" },
  water: { main: "#38bdf8", glow: "#2563eb", core: "#e0f2fe", icon: "💧" },
  grass: { main: "#4ade80", glow: "#16a34a", core: "#dcfce7", icon: "🌿" },
  electric: { main: "#facc15", glow: "#eab308", core: "#fef9c3", icon: "⚡" },
  ice: { main: "#67e8f9", glow: "#06b6d4", core: "#ecfeff", icon: "❄️" },
  fighting: { main: "#fb7185", glow: "#e11d48", core: "#ffe4e6", icon: "🥊" },
  poison: { main: "#c084fc", glow: "#9333ea", core: "#f3e8ff", icon: "☠️" },
  ground: { main: "#f59e0b", glow: "#b45309", core: "#fef3c7", icon: "⛰️" },
  flying: { main: "#a5b4fc", glow: "#6366f1", core: "#eef2ff", icon: "🕊️" },
  psychic: { main: "#f472b6", glow: "#db2777", core: "#fce7f3", icon: "🔮" },
  bug: { main: "#a3e635", glow: "#65a30d", core: "#ecfccb", icon: "🐛" },
  rock: { main: "#d6d3d1", glow: "#78716c", core: "#f5f5f4", icon: "🪨" },
  ghost: { main: "#a78bfa", glow: "#6d28d9", core: "#ede9fe", icon: "👻" },
  dragon: { main: "#818cf8", glow: "#4338ca", core: "#e0e7ff", icon: "🐉" },
  dark: { main: "#64748b", glow: "#1e293b", core: "#cbd5e1", icon: "🌙" },
  steel: { main: "#cbd5e1", glow: "#64748b", core: "#f8fafc", icon: "⚙️" },
  fairy: { main: "#f9a8d4", glow: "#ec4899", core: "#fdf2f8", icon: "🧚" },
  stellar: { main: "#7dd3fc", glow: "#c084fc", core: "#fef08a", icon: "🌟" },
  normal: { main: "#e2e8f0", glow: "#94a3b8", core: "#ffffff", icon: "✨" },
};

export function paletteFor(type?: string) {
  return TYPE_PALETTE[(type ?? "normal").toLowerCase()] ?? TYPE_PALETTE.normal;
}

const SLASH_TYPES = new Set(["fighting", "rock", "ground", "steel", "normal", "dark"]);
const CYCLONE_TYPES = new Set(["grass", "bug", "flying"]);
const CRYSTAL_TYPES = new Set(["ice", "fairy", "stellar"]);
const WAVE_TYPES = new Set(["water", "poison"]);

export function ElementalBeam({
  type,
  direction,
  intense = false,
}: {
  type?: string;
  direction: "up" | "down" | "up-left" | "up-right";
  intense?: boolean;
}) {
  const key = (type ?? "normal").toLowerCase();
  const colors = paletteFor(key);
  const style = {
    "--vfx-main": colors.main,
    "--vfx-glow": colors.glow,
    "--vfx-core": colors.core,
  } as CSSProperties;

  return (
    <div className={`vfx-beam dir-${direction} type-${key}${intense ? " intense" : ""}`} style={style} aria-hidden="true">
      {key === "electric" ? (
        <svg className="vfx-bolt-svg" viewBox="0 0 220 220" preserveAspectRatio="none">
          <polyline
            className="vfx-bolt-glow"
            points="28,194 78,136 58,128 124,78 104,70 188,20"
            fill="none"
            strokeWidth={intense ? 15 : 10}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            className="vfx-bolt-glow"
            points="78,136 112,130 140,104"
            fill="none"
            strokeWidth={intense ? 7 : 5}
            strokeLinecap="round"
          />
          <polyline
            className="vfx-bolt-core"
            points="28,194 78,136 58,128 124,78 104,70 188,20"
            fill="none"
            strokeWidth={intense ? 6 : 4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : SLASH_TYPES.has(key) ? (
        <svg className="vfx-slash-svg" viewBox="0 0 220 220">
          <path className="vfx-slash-arc a1" d="M35 165 Q105 90 188 45" fill="none" strokeWidth={intense ? 14 : 9} strokeLinecap="round" />
          <path className="vfx-slash-arc a2" d="M55 188 Q125 112 202 68" fill="none" strokeWidth={intense ? 11 : 7} strokeLinecap="round" />
          <path className="vfx-slash-arc a3" d="M22 142 Q92 68 172 28" fill="none" strokeWidth={intense ? 9 : 6} strokeLinecap="round" />
        </svg>
      ) : WAVE_TYPES.has(key) ? (
        <svg className="vfx-wave-svg" viewBox="0 0 220 220" preserveAspectRatio="none">
          <path className="vfx-wave-path w1" d="M24 188 Q68 128 110 124 T192 32" fill="none" strokeWidth={intense ? 20 : 12} strokeLinecap="round" />
          <path className="vfx-wave-path w2" d="M34 196 Q84 148 122 134 T198 46" fill="none" strokeWidth={intense ? 10 : 6} strokeLinecap="round" />
          <circle className="vfx-wave-drop" cx="170" cy="48" r={intense ? 26 : 18} />
        </svg>
      ) : CYCLONE_TYPES.has(key) ? (
        <div className="vfx-cyclone">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="vfx-leaf" style={{ "--leaf-i": i } as CSSProperties}>{colors.icon}</span>
          ))}
          <span className="vfx-beam-ring r1" />
          <span className="vfx-beam-ring r2" />
        </div>
      ) : CRYSTAL_TYPES.has(key) ? (
        <div className="vfx-crystal-burst">
          <span className="vfx-beam-line" />
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} className="vfx-shard" style={{ "--shard-angle": `${i * 60}deg` } as CSSProperties} />
          ))}
          <span className="vfx-beam-orb">{colors.icon}</span>
        </div>
      ) : (
        <>
          <span className="vfx-beam-line" />
          <span className="vfx-beam-orb">{colors.icon}</span>
          <span className="vfx-beam-ring r1" />
          <span className="vfx-beam-ring r2" />
        </>
      )}
    </div>
  );
}

export function ImpactSparks({
  type,
  tone,
}: {
  type?: string;
  tone: "hit" | "critical" | "shield";
}) {
  const colors = paletteFor(type);
  const style = {
    "--vfx-main": tone === "shield" ? "#60a5fa" : colors.main,
    "--vfx-glow": tone === "shield" ? "#2563eb" : colors.glow,
    "--vfx-core": tone === "shield" ? "#dbeafe" : colors.core,
  } as CSSProperties;

  return (
    <div className={`vfx-sparks tone-${tone}`} style={style} aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} style={{ "--spark-angle": `${i * 45}deg` } as CSSProperties} />
      ))}
    </div>
  );
}

export function SpeedLines({ tone = "crit" }: { tone?: "crit" | "ultimate" | "combo" | "break" }) {
  return <div className={`vfx-speedlines tone-${tone}`} aria-hidden="true" />;
}

export function TransformBurst({
  kind,
  name,
}: {
  kind: "mega" | "max" | "tera";
  name: string;
}) {
  const icon = kind === "mega" ? "💎" : kind === "max" ? "☁️" : "💠";
  const label = kind === "mega" ? "MEGA EVOLUTION" : kind === "max" ? "DYNAMAX POWER" : "TERASTALLIZE";
  return (
    <div className={`vfx-transform kind-${kind}`} aria-hidden="true">
      <span className="vfx-transform-pillar" />
      <span className="vfx-transform-ring r1" />
      <span className="vfx-transform-ring r2" />
      <div className="vfx-transform-title">
        <small>{icon} {label}</small>
        <strong>{name}!</strong>
      </div>
    </div>
  );
}

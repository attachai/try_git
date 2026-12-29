// Lightweight illustrated SVG battleground scenery for each of the 6 Arena/Raid themes.
// Uses pure vector layers + CSS animations so it stays crisp on every screen size with zero image assets.
import type { ThemeKind } from "../../../shared/arena";

export default function ArenaBackdropSvg({ theme }: { theme?: ThemeKind }) {
  const kind = theme ?? "STADIUM";

  return (
    <div className={`arena-svg-bg svg-theme-${kind.toLowerCase()}`} aria-hidden="true">
      {kind === "VOLCANO" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="v-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1c0809" />
              <stop offset="55%" stopColor="#7c2d12" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
            <radialGradient id="v-glow" cx="50%" cy="62%" r="48%">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.85" />
              <stop offset="45%" stopColor="#f97316" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="600" height="320" fill="url(#v-sky)" />
          <ellipse cx="300" cy="190" rx="260" ry="110" fill="url(#v-glow)" className="svg-pulse" />
          {/* Distant jagged volcanic caldera */}
          <polygon points="0,210 85,105 155,150 245,62 310,62 385,148 475,92 600,195 600,320 0,320" fill="#2a0a0a" />
          <polygon points="245,62 276,80 310,62 332,126 290,115 268,142 232,118" fill="#fb923c" opacity="0.6" className="svg-pulse" />
          {/* Foreground basalt cliffs & glowing magma river */}
          <polygon points="0,235 160,195 270,225 430,188 600,228 600,320 0,320" fill="#1b0707" />
          <path d="M268 128 C255 168 310 185 288 228 C272 260 325 284 310 320" stroke="#fb923c" strokeWidth="14" strokeLinecap="round" fill="none" opacity="0.7" className="svg-pulse" />
          <path d="M268 128 C255 168 310 185 288 228 C272 260 325 284 310 320" stroke="#fef08a" strokeWidth="4" strokeLinecap="round" fill="none" />
          {/* Floating embers */}
          <g className="svg-embers" fill="#fde047">
            <circle cx="90" cy="240" r="3" />
            <circle cx="190" cy="210" r="2.5" />
            <circle cx="310" cy="180" r="3.5" />
            <circle cx="420" cy="220" r="2.5" />
            <circle cx="515" cy="195" r="3" />
          </g>
        </svg>
      )}

      {kind === "BEACH" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="b-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="52%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
            <linearGradient id="b-sea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
          </defs>
          <rect width="600" height="175" fill="url(#b-sky)" />
          <circle cx="490" cy="64" r="36" fill="#fef08a" opacity="0.95" />
          <circle cx="490" cy="64" r="56" fill="#fde047" opacity="0.28" className="svg-pulse" />
          {/* Distant tropical island */}
          <path d="M55 172 Q120 120 195 172 Z" fill="#15803d" opacity="0.72" />
          <path d="M400 172 Q465 135 535 172 Z" fill="#166534" opacity="0.62" />
          {/* Ocean & shimmering waves */}
          <rect y="168" width="600" height="82" fill="url(#b-sea)" />
          <g className="svg-waves" stroke="#e0f2fe" strokeWidth="3" strokeLinecap="round" opacity="0.55" fill="none">
            <path d="M20 186 Q60 179 100 186 T180 186 T260 186" />
            <path d="M310 198 Q355 191 400 198 T490 198 T580 198" />
            <path d="M80 218 Q130 211 180 218 T280 218 T380 218" />
          </g>
          {/* Golden shoreline */}
          <path d="M0 246 Q180 228 360 245 T600 236 L600 320 L0 320 Z" fill="#fcd34d" />
          <path d="M0 250 Q180 233 360 249 T600 241" stroke="#ffffff" strokeWidth="5" fill="none" opacity="0.75" />
          {/* Palm silhouette on left edge */}
          <path d="M36 270 Q54 195 66 132" stroke="#14532d" strokeWidth="9" fill="none" strokeLinecap="round" opacity="0.85" />
          <g fill="#166534" opacity="0.88" className="svg-sway">
            <path d="M66 132 Q25 112 4 134 Q36 130 66 138 Z" />
            <path d="M66 132 Q40 88 12 96 Q44 108 66 134 Z" />
            <path d="M66 132 Q98 92 134 108 Q96 116 66 134 Z" />
            <path d="M66 132 Q108 122 140 148 Q102 140 66 138 Z" />
          </g>
        </svg>
      )}

      {kind === "FOREST" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="f-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#052e16" />
              <stop offset="60%" stopColor="#166534" />
              <stop offset="100%" stopColor="#4d7c0f" />
            </linearGradient>
            <linearGradient id="f-ray" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#bbf7d0" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="600" height="320" fill="url(#f-sky)" />
          {/* Sunbeam god-rays */}
          <polygon points="80,0 165,0 265,320 145,320" fill="url(#f-ray)" className="svg-pulse" />
          <polygon points="320,0 410,0 530,320 400,320" fill="url(#f-ray)" className="svg-pulse" />
          {/* Layered forest canopy silhouettes */}
          <path d="M0 190 L45 105 L90 190 L135 88 L195 190 L245 112 L305 190 L370 95 L430 190 L485 108 L545 190 L600 120 L600 320 L0 320 Z" fill="#064e3b" opacity="0.72" />
          <path d="M0 245 Q150 205 310 232 T600 220 L600 320 L0 320 Z" fill="#14532d" />
          {/* Glowing fireflies */}
          <g className="svg-embers" fill="#bef264">
            <circle cx="115" cy="185" r="3.5" />
            <circle cx="235" cy="145" r="2.5" />
            <circle cx="355" cy="195" r="3" />
            <circle cx="470" cy="150" r="3.5" />
            <circle cx="535" cy="210" r="2.5" />
          </g>
        </svg>
      )}

      {kind === "SNOWPEAK" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="s-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="55%" stopColor="#1e3a5f" />
              <stop offset="100%" stopColor="#7dd3fc" />
            </linearGradient>
            <linearGradient id="s-aurora" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
              <stop offset="35%" stopColor="#34d399" stopOpacity="0.55" />
              <stop offset="68%" stopColor="#818cf8" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#e879f9" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="600" height="320" fill="url(#s-sky)" />
          {/* Shimmering Aurora Borealis */}
          <path d="M0 90 Q150 30 300 84 T600 62 L600 128 Q440 154 290 116 T0 135 Z" fill="url(#s-aurora)" className="svg-aurora" />
          {/* Snowy alpine peaks */}
          <polygon points="0,235 120,86 245,235" fill="#cbd5e1" />
          <polygon points="120,86 156,142 122,130 92,144" fill="#ffffff" />
          <polygon points="175,245 335,64 495,245" fill="#94a3b8" />
          <polygon points="335,64 388,136 346,120 300,140" fill="#f8fafc" />
          <polygon points="390,245 520,104 600,205 600,245" fill="#cbd5e1" />
          <polygon points="520,104 552,148 522,138 494,150" fill="#ffffff" />
          {/* Snow ground */}
          <path d="M0 232 Q200 212 390 230 T600 222 L600 320 L0 320 Z" fill="#e2e8f0" />
        </svg>
      )}

      {kind === "SPACE" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="sp-nebula" cx="32%" cy="38%" r="55%">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.52" />
              <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="sp-planet" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ede9fe" />
              <stop offset="48%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </radialGradient>
          </defs>
          <rect width="600" height="320" fill="#09091f" />
          <rect width="600" height="320" fill="url(#sp-nebula)" className="svg-pulse" />
          {/* Ringed planet */}
          <g transform="translate(475 78)">
            <ellipse rx="72" ry="16" fill="none" stroke="#c4b5fd" strokeWidth="6" opacity="0.55" transform="rotate(-18)" />
            <circle r="38" fill="url(#sp-planet)" />
            <path d="M-66 18 A72 16 -18 0 0 66 -18" fill="none" stroke="#e9d5ff" strokeWidth="4" opacity="0.8" />
          </g>
          {/* Twinkling starfield */}
          <g fill="#ffffff" className="svg-twinkle">
            <circle cx="52" cy="48" r="2" />
            <circle cx="132" cy="86" r="1.5" />
            <circle cx="215" cy="36" r="2.2" />
            <circle cx="295" cy="108" r="1.5" />
            <circle cx="365" cy="42" r="2" />
            <circle cx="88" cy="148" r="1.8" />
            <circle cx="540" cy="162" r="2" />
          </g>
          {/* Shooting star */}
          <line x1="110" y1="30" x2="210" y2="75" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" className="svg-shooting" />
          {/* Cosmic energy floor grid */}
          <ellipse cx="300" cy="295" rx="340" ry="78" fill="#1e1b4b" stroke="#6366f1" strokeWidth="2" opacity="0.85" />
        </svg>
      )}

      {kind === "STADIUM" && (
        <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="st-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="52%" stopColor="#1e3a8a" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id="st-beam" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fef9c3" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="600" height="320" fill="url(#st-sky)" />
          {/* Stadium floodlight beams */}
          <polygon points="78,24 108,24 260,260 20,260" fill="url(#st-beam)" className="svg-sweep-l" />
          <polygon points="492,24 522,24 580,260 340,260" fill="url(#st-beam)" className="svg-sweep-r" />
          {/* Stadium stands & glowing light strip */}
          <path d="M0 135 Q300 92 600 135 L600 205 L0 205 Z" fill="#1e293b" opacity="0.9" />
          <path d="M0 155 Q300 116 600 155" stroke="#fde047" strokeWidth="3" strokeDasharray="8 12" fill="none" opacity="0.75" className="svg-twinkle" />
          {/* Green championship pitch + iconic center Pokeball court */}
          <rect y="198" width="600" height="122" fill="#15803d" />
          <ellipse cx="300" cy="260" rx="220" ry="52" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="4" />
          <line x1="80" y1="260" x2="520" y2="260" stroke="rgba(255,255,255,0.45)" strokeWidth="4" />
          <ellipse cx="300" cy="260" rx="46" ry="15" fill="#15803d" stroke="rgba(255,255,255,0.75)" strokeWidth="4" />
          <ellipse cx="300" cy="260" rx="16" ry="5.5" fill="rgba(255,255,255,0.75)" />
        </svg>
      )}
    </div>
  );
}

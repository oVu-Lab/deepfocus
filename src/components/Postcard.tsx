import { useId, type ReactNode } from "react";
import type { BodyKind } from "../data/bodies";
import { getDestination, type Destination } from "../data/destinations";
import { useSave } from "../game/save";
import { UI } from "../i18n";

const TAU = Math.PI * 2;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface BodyMeta {
  code: string;
  seed: number;
  sky0: string;
  sky1: string;
  sky2: string;
  nebA: string;
  nebAx: string;
  nebAy: string;
  nebB: string;
  nebBx: string;
  nebBy: string;
  accent: string;
  stampBg: string;
  stampInk: string;
}

const META: Record<BodyKind, BodyMeta> = {
  earth: {
    code: "SOL-00",
    seed: 101,
    sky0: "#07101f",
    sky1: "#0c1d34",
    sky2: "#122b44",
    nebA: "#3a88b5",
    nebAx: "72%",
    nebAy: "42%",
    nebB: "#3ea88e",
    nebBx: "55%",
    nebBy: "14%",
    accent: "#8fd0ea",
    stampBg: "#1b3a52",
    stampInk: "#a8ddf0",
  },
  moon: {
    code: "SOL-01",
    seed: 207,
    sky0: "#060912",
    sky1: "#0e1526",
    sky2: "#182238",
    nebA: "#8ba6d6",
    nebAx: "66%",
    nebAy: "48%",
    nebB: "#6e7fa8",
    nebBx: "22%",
    nebBy: "26%",
    accent: "#cfdcf0",
    stampBg: "#252d3f",
    stampInk: "#d8e2f2",
  },
  mars: {
    code: "SOL-02",
    seed: 313,
    sky0: "#100914",
    sky1: "#21121a",
    sky2: "#331b1c",
    nebA: "#d87d52",
    nebAx: "68%",
    nebAy: "50%",
    nebB: "#8f4d5e",
    nebBx: "24%",
    nebBy: "22%",
    accent: "#e8a57e",
    stampBg: "#49241e",
    stampInk: "#f0b795",
  },
  belt: {
    code: "SOL-03",
    seed: 419,
    sky0: "#0a0c14",
    sky1: "#161822",
    sky2: "#241f22",
    nebA: "#c79a63",
    nebAx: "48%",
    nebAy: "52%",
    nebB: "#5a7491",
    nebBx: "80%",
    nebBy: "20%",
    accent: "#dec094",
    stampBg: "#332a22",
    stampInk: "#e5cb9f",
  },
  jupiter: {
    code: "SOL-04",
    seed: 521,
    sky0: "#0c0a14",
    sky1: "#1c1622",
    sky2: "#2d2022",
    nebA: "#d49b6a",
    nebAx: "76%",
    nebAy: "52%",
    nebB: "#7d6894",
    nebBx: "20%",
    nebBy: "28%",
    accent: "#e8c49b",
    stampBg: "#472f22",
    stampInk: "#f2d3ad",
  },
  saturn: {
    code: "SOL-05",
    seed: 631,
    sky0: "#0a0a16",
    sky1: "#161428",
    sky2: "#251e2c",
    nebA: "#d8ba84",
    nebAx: "58%",
    nebAy: "52%",
    nebB: "#6e629c",
    nebBx: "20%",
    nebBy: "24%",
    accent: "#edd6a7",
    stampBg: "#3b3022",
    stampInk: "#f0dcaf",
  },
  neptune: {
    code: "SOL-06",
    seed: 739,
    sky0: "#040a18",
    sky1: "#091834",
    sky2: "#0f274e",
    nebA: "#3c8ce0",
    nebAx: "66%",
    nebAy: "50%",
    nebB: "#48c2d6",
    nebBx: "32%",
    nebBy: "24%",
    accent: "#88cef2",
    stampBg: "#122b4f",
    stampInk: "#9ad8f8",
  },
  pluto: {
    code: "SOL-07",
    seed: 853,
    sky0: "#090710",
    sky1: "#171122",
    sky2: "#271b29",
    nebA: "#8aaad8",
    nebAx: "62%",
    nebAy: "52%",
    nebB: "#b57482",
    nebBx: "26%",
    nebBy: "28%",
    accent: "#dfccb9",
    stampBg: "#32222c",
    stampInk: "#ead9c8",
  },
};

const STAR_COLORS = ["#cfe0ff", "#edf3ff", "#ffe9c8", "#ffd0b0"];

function Sparkle({
  x,
  y,
  r,
  color = "#eef5ff",
  opacity = 0.85,
  twinkle = false,
}: {
  x: number;
  y: number;
  r: number;
  color?: string;
  opacity?: number;
  twinkle?: boolean;
}) {
  return (
    <g className={twinkle ? "postcard-twinkle" : undefined} opacity={opacity}>
      <circle cx={x} cy={y} r={r * 0.45} fill={color} />
      <path
        d={`M${x - r * 2.1} ${y} Q${x - r * 0.35} ${y} ${x} ${y - r * 2.1} Q${x + r * 0.35} ${y} ${x + r * 2.1} ${y} Q${x + r * 0.35} ${y} ${x} ${y + r * 2.1} Q${x - r * 0.35} ${y} ${x - r * 2.1} ${y} Z`}
        fill={color}
      />
    </g>
  );
}

function Sphere({
  id,
  cx,
  cy,
  r,
  c0,
  c1,
  c2,
  rimColor,
  rimOpacity = 0.45,
  shadowOpacity = 0.88,
  earthshine,
  children,
}: {
  id: string;
  cx: number;
  cy: number;
  r: number;
  c0: string;
  c1: string;
  c2: string;
  rimColor?: string;
  rimOpacity?: number;
  shadowOpacity?: number;
  earthshine?: string;
  children?: ReactNode;
}) {
  return (
    <g>
      <defs>
        <radialGradient id={`${id}b`} cx=".3" cy=".28" r=".86">
          <stop offset="0" stopColor={c0} />
          <stop offset=".54" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </radialGradient>
        <radialGradient id={`${id}s`} cx=".26" cy=".24" r=".96">
          <stop offset=".44" stopColor="#050811" stopOpacity="0" />
          <stop offset=".78" stopColor="#050811" stopOpacity={(shadowOpacity * 0.62).toFixed(2)} />
          <stop offset="1" stopColor="#04070f" stopOpacity={shadowOpacity.toFixed(2)} />
        </radialGradient>
        {rimColor && (
          <radialGradient id={`${id}r`} cx=".56" cy=".56" r=".58">
            <stop offset=".74" stopColor={rimColor} stopOpacity="0" />
            <stop offset=".94" stopColor={rimColor} stopOpacity={(rimOpacity * 0.65).toFixed(2)} />
            <stop offset="1" stopColor={rimColor} stopOpacity={rimOpacity.toFixed(2)} />
          </radialGradient>
        )}
        {earthshine && (
          <radialGradient id={`${id}es`} cx=".84" cy=".82" r=".55">
            <stop offset="0" stopColor={earthshine} stopOpacity=".24" />
            <stop offset=".6" stopColor={earthshine} stopOpacity=".06" />
            <stop offset="1" stopColor={earthshine} stopOpacity="0" />
          </radialGradient>
        )}
        <clipPath id={`${id}c`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}b)`} />
      <g clipPath={`url(#${id}c)`}>{children}</g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}s)`} />
      {earthshine && <circle cx={cx} cy={cy} r={r} fill={`url(#${id}es)`} />}
      {rimColor && <circle cx={cx} cy={cy} r={r} fill={`url(#${id}r)`} />}
    </g>
  );
}

function Freighter({
  x,
  y,
  scale = 1,
  rot = 0,
  plumeColor = "#9ad2f5",
}: {
  x: number;
  y: number;
  scale?: number;
  rot?: number;
  plumeColor?: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
      {/* Soft ion trail */}
      <path d="M-2 7.2 L-24 6.2 L-28 7.6 L-24 9 L-2 8.2 Z" fill={plumeColor} opacity=".16" />
      <path d="M-1 7.3 L-13 6.8 L-16 7.7 L-13 8.5 L-1 8.1 Z" fill={plumeColor} opacity=".45" />
      <ellipse cx="-1.5" cy="7.7" rx="2.4" ry="1.4" fill="#e6f5ff" opacity=".75" />
      {/* Hull lower wing / cargo pods */}
      <path d="M2 10 L14 14.5 L26 13.5 L30 10.5 Z" fill="#141c28" stroke="#314155" strokeWidth=".55" />
      {/* Main hull silhouette */}
      <path d="M0 5.5 L12 3.2 L34 4 L47 8.4 L34 12.2 L10 11.4 L0 9.6 Z" fill="#1a2433" stroke="#445870" strokeWidth=".65" />
      {/* Sunlit dorsal hull highlight */}
      <path d="M3 5.7 L13 3.8 L34 4.5 L45 8.1" fill="none" stroke="#a6c4df" strokeWidth=".6" opacity=".55" />
      {/* Upper bridge & antenna */}
      <path d="M11 3.4 L14 0.5 L25 0.5 L27 3.7 Z" fill="#222f42" stroke="#475c74" strokeWidth=".55" />
      <line x1="18" y1="0.5" x2="18" y2="-3.5" stroke="#758ca6" strokeWidth=".5" />
      <circle cx="18" cy="-3.8" r=".9" fill="#f5cf93" className="postcard-beacon" />
      {/* Warm cockpit & cabin portholes */}
      <rect x="30.5" y="6.3" width="6.2" height="2.2" rx="1" fill="#f7d398" opacity=".95" />
      <circle cx="25.5" cy="7.5" r=".75" fill="#f5cd8e" opacity=".75" />
      <circle cx="22.5" cy="7.5" r=".75" fill="#f5cd8e" opacity=".65" />
      <circle cx="19.5" cy="7.5" r=".75" fill="#f5cd8e" opacity=".55" />
      <rect x="16" y="1.4" width="5.5" height="1.2" rx=".5" fill="#f7d398" opacity=".65" />
    </g>
  );
}

function EarthScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}ehalo`} cx=".5" cy=".5" r=".5">
          <stop offset=".68" stopColor="#62b4e8" stopOpacity=".38" />
          <stop offset=".85" stopColor="#4696d4" stopOpacity=".14" />
          <stop offset="1" stopColor="#3c82c4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}aur1`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5ce6b8" stopOpacity="0" />
          <stop offset=".35" stopColor="#5ce6b8" stopOpacity=".58" />
          <stop offset=".7" stopColor="#64c2e8" stopOpacity=".42" />
          <stop offset="1" stopColor="#5ce6b8" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Distant Moon & transfer trajectory */}
      <path d="M52 44 Q122 22 184 56" fill="none" stroke="#9ecae8" strokeWidth=".65" strokeDasharray="2.5 3.5" opacity=".32" />
      <g transform="translate(46 44)">
        <circle cx="0" cy="0" r="10.5" fill="#c8d6eb" opacity=".09" />
        <circle cx="0" cy="0" r="6.2" fill="#cfd6e2" />
        <path d="M-1 -6 A6.2 6.2 0 1 1 -1 6 A4.2 6.2 0 1 0 -1 -6 Z" fill="#0d1729" opacity=".78" />
        <circle cx="-2.2" cy="-1.2" r="1.1" fill="#8b96a8" opacity=".5" />
      </g>

      {/* Outer atmospheric glow */}
      <circle cx="204" cy="108" r="88" fill={`url(#${uid}ehalo)`} />

      {/* Aurora Borealis ribbons dancing above North Pole */}
      <path d="M168 42 Q196 24 226 36 Q244 42 252 34" fill="none" stroke={`url(#${uid}aur1)`} strokeWidth="6" strokeLinecap="round" opacity=".55" />
      <path d="M174 36 Q204 20 234 31" fill="none" stroke={`url(#${uid}aur1)`} strokeWidth="2.4" strokeLinecap="round" opacity=".78" />

      {/* Earth globe */}
      <Sphere
        id={`${uid}esph`}
        cx={204}
        cy={108}
        r={64}
        c0="#75bce2"
        c1="#2b6496"
        c2="#10294b"
        rimColor="#9ce0ff"
        rimOpacity={0.55}
        shadowOpacity={0.86}
      >
        {/* Ocean depth shelf */}
        <ellipse cx="182" cy="88" rx="34" ry="26" fill="#4aa2cc" opacity=".28" />
        {/* Continents with sunlit emerald + warm ochre highlands */}
        <path
          d="M148 80 Q162 60 185 64 Q198 69 202 82 Q194 94 180 96 Q172 108 158 104 Q146 96 148 80 Z"
          fill="#558c6d"
          opacity=".92"
        />
        <path
          d="M158 75 Q172 67 186 73 Q182 84 168 85 Z"
          fill="#7fa877"
          opacity=".75"
        />
        <path
          d="M164 89 Q175 86 181 92 Q173 97 165 95 Z"
          fill="#b8a274"
          opacity=".58"
        />
        <path
          d="M206 112 Q222 102 238 110 Q250 124 242 144 Q228 154 214 142 Q200 130 206 112 Z"
          fill="#4a7d62"
          opacity=".9"
        />
        <path d="M214 116 Q228 110 237 120 Q230 132 218 128 Z" fill="#82a675" opacity=".55" />
        <path d="M214 64 Q232 54 248 64 Q252 76 238 82 Q222 80 214 64 Z" fill="#5e8d6e" opacity=".88" />
        {/* North polar cap */}
        <ellipse cx="204" cy="46" rx="28" ry="8" fill="#e8f3fa" opacity=".72" />
        {/* Swirling atmospheric cloud bands & cyclone */}
        <path d="M142 96 Q174 84 210 92 Q232 97 254 88" fill="none" stroke="#eff7ff" strokeWidth="4.2" strokeLinecap="round" opacity=".32" />
        <path d="M152 122 Q186 112 224 120 Q242 124 260 116" fill="none" stroke="#eff7ff" strokeWidth="3.6" strokeLinecap="round" opacity=".26" />
        <path d="M158 66 Q188 56 226 64" fill="none" stroke="#eff7ff" strokeWidth="3" strokeLinecap="round" opacity=".36" />
        <path d="M174 102 C180 96 190 98 189 105 C188 110 180 109 181 104" fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity=".48" />
        <path d="M222 136 Q236 132 248 138" fill="none" stroke="#eef6ff" strokeWidth="2.2" strokeLinecap="round" opacity=".25" />
        {/* Warm night-side city light clusters on the dark right-bottom hemisphere */}
        <g fill="#ffd894">
          <circle cx="236" cy="116" r="1.2" opacity=".85" />
          <circle cx="240" cy="120" r=".8" opacity=".7" />
          <circle cx="233" cy="122" r=".7" opacity=".6" />
          <circle cx="244" cy="126" r="1.1" opacity=".8" />
          <circle cx="241" cy="131" r=".7" opacity=".65" />
          <circle cx="229" cy="136" r=".95" opacity=".75" />
          <circle cx="234" cy="140" r=".65" opacity=".55" />
          <circle cx="248" cy="108" r=".8" opacity=".6" />
          <circle cx="225" cy="144" r=".75" opacity=".55" />
        </g>
      </Sphere>

      {/* Low Earth Orbit Station silhouette with solar wings */}
      <g transform="translate(114 58) rotate(-20)">
        <line x1="-16" y1="0" x2="16" y2="0" stroke="#7896b4" strokeWidth="1.1" />
        <rect x="-15" y="-5" width="7" height="10" rx=".6" fill="#234162" stroke="#6aa0cc" strokeWidth=".55" />
        <rect x="8" y="-5" width="7" height="10" rx=".6" fill="#234162" stroke="#6aa0cc" strokeWidth=".55" />
        <rect x="-3.5" y="-2.2" width="7" height="4.4" rx="1" fill="#c7d8e8" />
        <circle cx="0" cy="-4.2" r="1.1" fill="#f7cf8b" className="postcard-beacon" />
      </g>

      <Freighter x={34} y={142} scale={1.08} rot={-6} plumeColor="#86d6ff" />
    </g>
  );
}

function MoonScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}mhalo`} cx=".42" cy=".42" r=".56">
          <stop offset=".68" stopColor="#c9daf2" stopOpacity=".32" />
          <stop offset=".88" stopColor="#9ab6df" stopOpacity=".1" />
          <stop offset="1" stopColor="#9ab6df" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}mw`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#7a95c4" stopOpacity="0" />
          <stop offset=".45" stopColor="#9fb7de" stopOpacity=".14" />
          <stop offset=".72" stopColor="#d4c7b4" stopOpacity=".1" />
          <stop offset="1" stopColor="#7a95c4" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Diagonal Milky Way dust swath */}
      <path d="M-20 156 Q118 96 290 12" fill="none" stroke={`url(#${uid}mw)`} strokeWidth="52" strokeLinecap="round" />

      {/* Glowing Earthrise in upper-left sky */}
      <g transform="translate(66 50)">
        <circle cx="0" cy="0" r="22" fill="#6ab0e4" opacity=".16" />
        <Sphere id={`${uid}er`} cx={0} cy={0} r={14} c0="#85c8f0" c1="#3470a8" c2="#122d52" rimColor="#aee4ff" rimOpacity={0.6}>
          <path d="M-8 -4 Q-2 -9 4 -5 Q6 0 1 4 Q-6 5 -8 -4 Z" fill="#6d9f78" opacity=".85" />
          <path d="M2 5 Q8 2 11 7 Q8 12 2 10 Z" fill="#6d9f78" opacity=".8" />
          <path d="M-12 2 Q-2 -3 10 0 M-9 -7 Q0 -10 9 -7" fill="none" stroke="#ffffff" strokeWidth="1.5" opacity=".42" strokeLinecap="round" />
        </Sphere>
      </g>

      {/* Soft pearlescent moonlight corona */}
      <circle cx="204" cy="112" r="82" fill={`url(#${uid}mhalo)`} />

      {/* Luminous Pearl-Silver Moon */}
      <Sphere
        id={`${uid}msph`}
        cx={204}
        cy={112}
        r={62}
        c0="#eef1f6"
        c1="#bcc5d4"
        c2="#5e687c"
        rimColor="#e2ecff"
        rimOpacity={0.42}
        shadowOpacity={0.82}
        earthshine="#7ba9e6"
      >
        {/* Sculpted circular Lunar Maria (Imbrium, Serenitatis, Tranquillitatis, Crisium) */}
        <ellipse cx="182" cy="88" rx="22" ry="18" fill="#6b768d" opacity=".52" transform="rotate(-14 182 88)" />
        <ellipse cx="212" cy="92" rx="15" ry="13" fill="#66728a" opacity=".48" />
        <ellipse cx="222" cy="112" rx="18" ry="14" fill="#5f6c85" opacity=".54" transform="rotate(12 222 112)" />
        <ellipse cx="244" cy="98" rx="9" ry="7.5" fill="#637088" opacity=".5" />
        <ellipse cx="170" cy="118" rx="16" ry="12" fill="#707b92" opacity=".4" transform="rotate(18 170 118)" />
        {/* Bright Apennine highland mountain arc */}
        <path d="M196 76 Q204 88 197 104" fill="none" stroke="#f2f5fa" strokeWidth="2.2" strokeLinecap="round" opacity=".55" />

        {/* Tycho-style bright south-highland ray crater */}
        <g transform="translate(186 144)" opacity=".52">
          <line x1="0" y1="0" x2="-34" y2="-16" stroke="#f5f8ff" strokeWidth="1.1" />
          <line x1="0" y1="0" x2="-16" y2="-38" stroke="#f5f8ff" strokeWidth=".9" />
          <line x1="0" y1="0" x2="14" y2="-40" stroke="#f5f8ff" strokeWidth="1" />
          <line x1="0" y1="0" x2="34" y2="-22" stroke="#f5f8ff" strokeWidth=".8" />
          <line x1="0" y1="0" x2="26" y2="12" stroke="#f5f8ff" strokeWidth=".7" />
          <circle cx="0" cy="0" r="4.5" fill="#e6ecf5" />
          <circle cx=".8" cy=".8" r="3" fill="#8994a8" opacity=".6" />
        </g>

        {/* Refined sculptural craters with bright rims */}
        {[
          [166, 98, 8.5],
          [202, 74, 6],
          [228, 128, 9.5],
          [176, 130, 5.5],
          [214, 108, 4.5],
          [156, 114, 4],
          [238, 112, 5],
        ].map(([cx, cy, cr], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={cr} fill="#5c667a" opacity=".32" />
            <circle cx={cx - cr * 0.16} cy={cy - cr * 0.16} r={cr * 0.88} fill="none" stroke="#f4f7fc" strokeWidth=".9" opacity=".48" />
          </g>
        ))}
      </Sphere>

      {/* Tranquility Outpost perched gently on the upper lunar horizon */}
      <g transform="translate(178 52) rotate(-24)">
        <path d="M-8 3 L8 3 L6 0 L-6 0 Z" fill="#263144" />
        <path d="M-4.2 0 A4.2 4.2 0 0 1 4.2 0 Z" fill="#d9e7f7" opacity=".88" />
        <circle cx="0" cy="-1.6" r="1.4" fill="#ffe0a3" className="postcard-beacon" />
        <line x1="6" y1="1" x2="9" y2="-4.5" stroke="#9db6d4" strokeWidth=".7" />
        <circle cx="9.2" cy="-4.8" r="1.1" fill="#f7cb88" />
      </g>

      {/* Orbital relay arc */}
      <path d="M126 106 A78 24 -22 0 1 258 58" fill="none" stroke="#c8daf2" strokeWidth=".6" strokeDasharray="2 4" opacity=".28" />

      <Freighter x={32} y={146} scale={1.05} rot={-4} plumeColor="#b8d9f8" />
    </g>
  );
}

function MarsScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}mahalo`} cx=".42" cy=".42" r=".55">
          <stop offset=".68" stopColor="#e39264" stopOpacity=".3" />
          <stop offset=".88" stopColor="#c46a4a" stopOpacity=".1" />
          <stop offset="1" stopColor="#c46a4a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Phobos & Deimos orbital ellipses */}
      <ellipse cx="198" cy="108" rx="102" ry="30" fill="none" stroke="#e4a988" strokeWidth=".55" strokeDasharray="2.5 4" opacity=".22" transform="rotate(-16 198 108)" />

      {/* Outer dusty terracotta atmosphere glow */}
      <circle cx="198" cy="108" r="80" fill={`url(#${uid}mahalo)`} />

      {/* Mars Globe */}
      <Sphere
        id={`${uid}marsph`}
        cx={198}
        cy={108}
        r={59}
        c0="#e5a377"
        c1="#b46042"
        c2="#4c2321"
        rimColor="#f7be94"
        rimOpacity={0.5}
        shadowOpacity={0.86}
      >
        {/* Syrtis Major & Acidalia basalt plains */}
        <path d="M156 84 Q178 72 198 84 Q206 96 190 104 Q168 106 156 84 Z" fill="#6b3026" opacity=".45" />
        <path d="M204 114 Q224 104 244 116 Q248 134 230 140 Q210 136 204 114 Z" fill="#5c2721" opacity=".46" />
        <path d="M168 128 Q186 122 198 134 Q188 148 172 142 Z" fill="#733428" opacity=".36" />

        {/* Olympus Mons shield volcano */}
        <g transform="translate(166 78)">
          <circle cx="0" cy="0" r="10.5" fill="#d99468" opacity=".48" />
          <circle cx="0" cy="0" r="5.5" fill="#eab086" opacity=".55" />
          <circle cx="0" cy="0" r="2.2" fill="#692d22" opacity=".68" />
        </g>

        {/* Valles Marineris giant rift canyon */}
        <path d="M174 106 Q198 102 226 112" fill="none" stroke="#451916" strokeWidth="3.6" strokeLinecap="round" opacity=".68" />
        <path d="M176 104.5 Q199 100.5 225 110" fill="none" stroke="#f2ba8e" strokeWidth="1" strokeLinecap="round" opacity=".52" />

        {/* Swirling golden-peach dust storm veil */}
        <path d="M148 118 Q182 110 218 124 Q236 130 250 124" fill="none" stroke="#f5c99c" strokeWidth="5" strokeLinecap="round" opacity=".22" />
        <path d="M156 92 Q188 86 222 94" fill="none" stroke="#f5cfa6" strokeWidth="2.4" strokeLinecap="round" opacity=".18" />

        {/* Pearlescent North Polar Ice Cap */}
        <ellipse cx="198" cy="51" rx="22" ry="6.5" fill="#f7efe8" opacity=".78" />
        <ellipse cx="198" cy="50" rx="14" ry="3.6" fill="#ffffff" opacity=".55" />
      </Sphere>

      {/* Phobos (cratered potato moon) */}
      <g transform="translate(106 66)">
        <ellipse cx="0" cy="0" rx="7" ry="5.2" fill="#9a8378" transform="rotate(-18)" />
        <ellipse cx="1.8" cy="1.2" rx="5.6" ry="4.2" fill="#443230" opacity=".55" transform="rotate(-18)" />
        <circle cx="-2.2" cy="-1" r="1.8" fill="#5c4640" opacity=".7" />
        <circle cx="-2.6" cy="-1.3" r="1.4" fill="none" stroke="#d4bfb2" strokeWidth=".5" opacity=".5" />
      </g>

      {/* Deimos */}
      <circle cx="282" cy="54" r="2.6" fill="#d9c0ad" />
      <circle cx="282" cy="54" r="6" fill="#e5b08a" opacity=".16" />

      {/* Red Dust Relay beacon with subtle radio rings */}
      <g transform="translate(122 108)">
        <line x1="0" y1="-9" x2="0" y2="9" stroke="#9aa8ba" strokeWidth="1" />
        <rect x="-2.4" y="-3" width="4.8" height="6" rx=".8" fill="#323d4e" stroke="#7d90a6" strokeWidth=".5" />
        <circle cx="0" cy="-9.5" r="1.5" fill="#f7be7d" className="postcard-beacon" />
        <circle cx="0" cy="-9.5" r="5" fill="none" stroke="#f7be7d" strokeWidth=".55" opacity=".35" />
        <circle cx="0" cy="-9.5" r="9.5" fill="none" stroke="#f7be7d" strokeWidth=".45" opacity=".18" />
      </g>

      <Freighter x={28} y={148} scale={1.05} rot={-9} plumeColor="#9dd4f5" />
    </g>
  );
}

function BeltScene({ uid }: { uid: string }) {
  const R = rng(47);
  const rocks = Array.from({ length: 30 }, (_, i) => {
    const t = R();
    const x = 18 + t * 284;
    const y = 158 - t * 114 + (R() - 0.5) * 62;
    const isHero = i === 3 || i === 14 || i === 22;
    const isMid = !isHero && i % 4 === 0;
    const s = isHero ? 15 + R() * 11 : isMid ? 6.5 + R() * 4.5 : 1.8 + R() * 3.4;
    const n = isHero ? 14 : 10;
    const ax = 0.85 + R() * 0.35;
    const ay = 0.65 + R() * 0.25;
    const rot = R() * TAU;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const pts = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * TAU;
      const mod = 0.72 + 0.16 * Math.cos(2 * a + i) + 0.11 * Math.sin(3 * a + rot) + R() * 0.15;
      const lx = Math.cos(a) * s * ax * mod;
      const ly = Math.sin(a) * s * ay * mod;
      return `${(x + lx * cosR - ly * sinR).toFixed(1)},${(y + lx * sinR + ly * cosR).toFixed(1)}`;
    }).join(" ");
    const w = 82 + Math.round(R() * 44);
    const warm = i % 3 !== 0;
    const craters = isHero
      ? Array.from({ length: 3 }, () => ({
          cx: x + (R() - 0.5) * s * 0.8,
          cy: y + (R() - 0.5) * s * 0.55,
          cr: s * (0.14 + R() * 0.12),
        }))
      : [];
    return {
      key: i,
      x,
      y,
      s,
      isHero,
      pts,
      lit: warm ? `rgb(${w + 68},${w + 54},${w + 38})` : `rgb(${w + 48},${w + 54},${w + 64})`,
      mid: warm ? `rgb(${w + 16},${w + 6},${w - 4})` : `rgb(${w + 8},${w + 12},${w + 20})`,
      dark: `rgb(${Math.max(18, w - 46)},${Math.max(20, w - 46)},${Math.max(24, w - 40)})`,
      craters,
    };
  });

  return (
    <g>
      <defs>
        <linearGradient id={`${uid}zd`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#d4a46a" stopOpacity="0" />
          <stop offset=".35" stopColor="#d8aa72" stopOpacity=".16" />
          <stop offset=".68" stopColor="#a89078" stopOpacity=".12" />
          <stop offset="1" stopColor="#7292b8" stopOpacity="0" />
        </linearGradient>
        {rocks.map((r) => (
          <radialGradient key={r.key} id={`${uid}rk${r.key}`} cx="26%" cy="22%" r="88%">
            <stop offset="0%" stopColor={r.lit} />
            <stop offset="50%" stopColor={r.mid} />
            <stop offset="100%" stopColor={r.dark} />
          </radialGradient>
        ))}
      </defs>

      {/* Sweeping golden-amber zodiacal dust stream */}
      <path d="M-20 174 Q146 112 340 24" fill="none" stroke={`url(#${uid}zd)`} strokeWidth="68" strokeLinecap="round" />
      <path d="M18 164 Q166 102 316 32" fill="none" stroke="#f0d2a0" strokeWidth=".7" strokeDasharray="3 5" opacity=".24" />

      {/* Background & Midground asteroids */}
      {rocks
        .filter((r) => !r.isHero)
        .map((r) => (
          <polygon
            key={r.key}
            points={r.pts}
            fill={`url(#${uid}rk${r.key})`}
            stroke="rgba(255,238,210,0.18)"
            strokeWidth=".4"
            opacity=".9"
          />
        ))}

      {/* Driftwood Waystation nestled among the stones */}
      <g transform="translate(186 86) rotate(-14)">
        {/* Mooring cables */}
        <line x1="-22" y1="8" x2="-46" y2="26" stroke="#8b9ab0" strokeWidth=".55" strokeDasharray="2 2" opacity=".48" />
        <line x1="22" y1="-4" x2="48" y2="-16" stroke="#8b9ab0" strokeWidth=".55" strokeDasharray="2 2" opacity=".48" />
        {/* Truss & habitat modules */}
        <line x1="-26" y1="0" x2="26" y2="0" stroke="#788ba0" strokeWidth="1.8" />
        <rect x="-24" y="-7" width="8" height="14" rx=".8" fill="#1e3652" stroke="#6d9cc2" strokeWidth=".55" />
        <rect x="16" y="-7" width="8" height="14" rx=".8" fill="#1e3652" stroke="#6d9cc2" strokeWidth=".55" />
        <rect x="-9" y="-4.5" width="18" height="9" rx="2" fill="#232d3b" stroke="#5b6e84" strokeWidth=".7" />
        {/* Warm lantern windows */}
        <rect x="-5.5" y="-1.5" width="3.5" height="2.4" rx=".6" fill="#fad28f" />
        <rect x="1.5" y="-1.5" width="3.5" height="2.4" rx=".6" fill="#fad28f" />
        {/* Navigation beacons */}
        <circle cx="-26" cy="0" r="1.5" fill="#7be0d6" className="postcard-beacon" />
        <circle cx="26" cy="0" r="1.5" fill="#f7c47c" className="postcard-beacon" />
        <circle cx="0" cy="-9" r="1.2" fill="#f7d394" />
        <line x1="0" y1="-4.5" x2="0" y2="-8.5" stroke="#889cb3" strokeWidth=".6" />
      </g>

      {/* Sculpted Hero Asteroids */}
      {rocks
        .filter((r) => r.isHero)
        .map((r) => (
          <g key={r.key}>
            <polygon points={r.pts} fill={`url(#${uid}rk${r.key})`} stroke="rgba(255,240,214,0.28)" strokeWidth=".6" />
            {r.craters.map((c, ci) => (
              <g key={ci}>
                <circle cx={c.cx} cy={c.cy} r={c.cr} fill="rgba(12,14,20,0.48)" />
                <circle
                  cx={c.cx - c.cr * 0.22}
                  cy={c.cy - c.cr * 0.22}
                  r={c.cr * 0.78}
                  fill="none"
                  stroke="rgba(245,232,210,0.32)"
                  strokeWidth=".55"
                />
              </g>
            ))}
          </g>
        ))}

      {/* Mineral ice crystal glints */}
      <Sparkle x={112} y={118} r={2.2} color="#ffebd0" opacity={0.75} twinkle />
      <Sparkle x={252} y={56} r={1.8} color="#d6ecff" opacity={0.7} />

      <Freighter x={34} y={144} scale={1.08} rot={-14} plumeColor="#a3d8f4" />
    </g>
  );
}

function JupiterScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}jhalo`} cx=".46" cy=".46" r=".55">
          <stop offset=".72" stopColor="#e3bd8a" stopOpacity=".24" />
          <stop offset=".9" stopColor="#c99562" stopOpacity=".08" />
          <stop offset="1" stopColor="#c99562" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}grs`} cx=".45" cy=".45" r=".55">
          <stop offset="0" stopColor="#d97252" />
          <stop offset=".55" stopColor="#b85038" />
          <stop offset="1" stopColor="#8a3828" />
        </radialGradient>
      </defs>

      {/* Monumental Jupiter filling the right side for awe-inspiring scale */}
      <circle cx="232" cy="108" r="108" fill={`url(#${uid}jhalo)`} />

      <Sphere
        id={`${uid}jsph`}
        cx={232}
        cy={108}
        r={86}
        c0="#f0dcc0"
        c1="#c89a6e"
        c2="#5e3e2d"
        rimColor="#f7dfc0"
        rimOpacity={0.34}
        shadowOpacity={0.86}
      >
        <g transform="rotate(-7 232 108)">
          {/* Rich turbulent zonal cloud belts */}
          <rect x="132" y="20" width="200" height="16" fill="#6b5e68" opacity=".46" />
          <rect x="132" y="38" width="200" height="12" fill="#e8d3b3" opacity=".52" />
          <rect x="132" y="52" width="200" height="15" fill="#9c6848" opacity=".58" />
          <rect x="132" y="69" width="200" height="16" fill="#f4e4c9" opacity=".62" />
          <rect x="132" y="88" width="200" height="18" fill="#a86d49" opacity=".62" />
          <rect x="132" y="109" width="200" height="14" fill="#eedbc0" opacity=".58" />
          <rect x="132" y="126" width="200" height="16" fill="#966144" opacity=".56" />
          <rect x="132" y="145" width="200" height="13" fill="#e2cca9" opacity=".46" />
          <rect x="132" y="160" width="200" height="20" fill="#705a5c" opacity=".48" />

          {/* Wavy Kelvin-Helmholtz eddies & festoons */}
          <path d="M142 68 Q166 63 188 70 Q212 76 238 68 Q266 62 296 70" fill="none" stroke="#7c5646" strokeWidth="2.4" opacity=".42" />
          <path d="M144 107 Q172 114 198 106 Q226 98 256 108 Q280 114 304 106" fill="none" stroke="#f7ead4" strokeWidth="2.2" opacity=".45" />
          <path d="M148 125 Q176 120 206 128 Q236 135 266 126" fill="none" stroke="#6f4634" strokeWidth="2" opacity=".38" />

          {/* Great Red Spot with swirling collar & inner eye */}
          <g transform="translate(216 124)">
            <ellipse cx="0" cy="0" rx="22" ry="12.5" fill="#f3e2c8" opacity=".45" />
            <ellipse cx="0" cy="0" rx="17.5" ry="9.8" fill={`url(#${uid}grs)`} opacity=".92" />
            <path d="M-11 0 C-9 -5 9 -5 11 0 C9 5 -9 5 -11 0 Z" fill="none" stroke="#f2b290" strokeWidth="1.2" opacity=".62" />
            <ellipse cx="0" cy="0" rx="6" ry="3.2" fill="#e69170" opacity=".65" />
          </g>

          {/* Smaller white anticyclonic oval storms */}
          <ellipse cx="182" cy="144" rx="6.5" ry="3.6" fill="#f6ecdc" opacity=".72" />
          <ellipse cx="204" cy="147" rx="5" ry="2.8" fill="#f6ecdc" opacity=".64" />
          <ellipse cx="186" cy="80" rx="5.5" ry="3" fill="#f7eedf" opacity=".55" />

          {/* Crisp eclipse shadow cast by Ganymede on Jupiter's upper clouds! */}
          <circle cx="192" cy="64" r="3.4" fill="#09070d" opacity=".82" />
        </g>
      </Sphere>

      {/* Three Galilean Moons aligned on the equatorial plane */}
      {/* Io (sulfur gold) */}
      <g transform="translate(110 74)">
        <circle cx="0" cy="0" r="6.2" fill="#ebd284" />
        <circle cx="1.8" cy="1" r="5" fill="#825a2c" opacity=".4" />
        <circle cx="-1.5" cy="-1.2" r="1.2" fill="#c95b38" opacity=".7" />
      </g>
      {/* Europa (icy white with hairline cracks) */}
      <g transform="translate(68 62)">
        <circle cx="0" cy="0" r="4.8" fill="#dce7f4" />
        <path d="M-3 -1 L3 1.5 M-2 2.5 L2.5 -2" stroke="#8a6c58" strokeWidth=".45" opacity=".55" />
      </g>
      {/* Ganymede (casting the shadow!) */}
      <g transform="translate(148 54)">
        <circle cx="0" cy="0" r="3.6" fill="#c5beb6" />
      </g>

      {/* Stormwatch Observatory probe */}
      <g transform="translate(116 118) rotate(-18)">
        <ellipse cx="0" cy="0" rx="10" ry="3.2" fill="none" stroke="#8da6c2" strokeWidth="1" />
        <circle cx="0" cy="0" r="2.6" fill="#2c3a4c" stroke="#99b3ce" strokeWidth=".6" />
        <circle cx="0" cy="0" r="1.1" fill="#fad28f" className="postcard-beacon" />
      </g>

      <Freighter x={24} y={148} scale={0.92} rot={-5} plumeColor="#9dd4f5" />
    </g>
  );
}

function SaturnScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}shalo`} cx=".45" cy=".45" r=".55">
          <stop offset=".68" stopColor="#e8d09e" stopOpacity=".24" />
          <stop offset=".9" stopColor="#c8aa78" stopOpacity=".08" />
          <stop offset="1" stopColor="#c8aa78" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}ringf`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e8d8b2" stopOpacity=".9" />
          <stop offset=".42" stopColor="#f5e7c8" stopOpacity=".96" />
          <stop offset=".75" stopColor="#c8b088" stopOpacity=".72" />
          <stop offset="1" stopColor="#857058" stopOpacity=".4" />
        </linearGradient>
        <clipPath id={`${uid}tophalf`}>
          <rect x="0" y="0" width="320" height="104" />
        </clipPath>
        <clipPath id={`${uid}bothalf`}>
          <rect x="0" y="104" width="320" height="100" />
        </clipPath>
      </defs>

      {/* Hazy amber Titan in upper right */}
      <g transform="translate(274 44)">
        <circle cx="0" cy="0" r="16" fill="#e5a965" opacity=".18" />
        <Sphere id={`${uid}tit`} cx={0} cy={0} r={9.5} c0="#f0c888" c1="#c48646" c2="#5e3b22" rimColor="#ffdca0" rimOpacity={0.5} />
      </g>

      {/* Tiny Enceladus with icy cryovolcanic plume */}
      <g transform="translate(70 46)">
        <path d="M0 3 Q-4 12 -9 16 M0 3 Q0 13 -3 17" fill="none" stroke="#bce8ff" strokeWidth="1.2" strokeLinecap="round" opacity=".35" />
        <circle cx="0" cy="0" r="3.4" fill="#eef6ff" />
      </g>

      <circle cx="176" cy="104" r="64" fill={`url(#${uid}shalo)`} />

      {/* Rotated Saturn + Ring System */}
      <g transform="rotate(-19 176 104)">
        {/* Back half of rings (behind planet) */}
        <g clipPath={`url(#${uid}tophalf)`}>
          {/* F-ring */}
          <ellipse cx="176" cy="104" rx="116" ry="26" fill="none" stroke="#e8d8b4" strokeWidth=".9" opacity=".4" />
          {/* A-ring */}
          <ellipse cx="176" cy="104" rx="103" ry="23" fill="none" stroke={`url(#${uid}ringf)`} strokeWidth="10" opacity=".62" />
          {/* Cassini Division dark gap sits naturally between rx=103(w10 -> inner 98) and rx=83(w16 -> outer 91) */}
          {/* B-ring (brightest & densest) */}
          <ellipse cx="176" cy="104" rx="82" ry="18.2" fill="none" stroke={`url(#${uid}ringf)`} strokeWidth="15" opacity=".82" />
          {/* C-ring (translucent inner crepe ring) */}
          <ellipse cx="176" cy="104" rx="64" ry="14" fill="none" stroke="#b39c7d" strokeWidth="7" opacity=".32" />
          {/* Planet shadow cast across back-right rings */}
          <path d="M210 80 L286 76 L296 104 L216 104 Z" fill="#090812" opacity=".76" />
        </g>

        {/* Oblate Saturn globe */}
        <g transform="translate(176 104) scale(1 0.91) translate(-176 -104)">
          <Sphere
            id={`${uid}ssph`}
            cx={176}
            cy={104}
            r={44}
            c0="#f2e1ba"
            c1="#c9aa78"
            c2="#5e4936"
            rimColor="#f7e8c6"
            rimOpacity={0.36}
            shadowOpacity={0.85}
          >
            <rect x="124" y="64" width="104" height="8" fill="#8e949c" opacity=".28" />
            <rect x="124" y="76" width="104" height="9" fill="#f7ebd0" opacity=".38" />
            <rect x="124" y="88" width="104" height="8" fill="#a8865c" opacity=".34" />
            <rect x="124" y="100" width="104" height="10" fill="#f3e2be" opacity=".35" />
            <rect x="124" y="114" width="104" height="9" fill="#9c7a54" opacity=".32" />
            <rect x="124" y="128" width="104" height="10" fill="#e5cfa6" opacity=".24" />
            {/* Ring shadow cast subtly across Saturn's northern equator */}
            <path d="M132 100 Q176 112 220 100" fill="none" stroke="#181210" strokeWidth="4.2" opacity=".42" />
          </Sphere>
        </g>

        {/* Front half of rings (sweeping cleanly across the planet!) */}
        <g clipPath={`url(#${uid}bothalf)`}>
          <ellipse cx="176" cy="104" rx="116" ry="26" fill="none" stroke="#f0e2c2" strokeWidth="1" opacity=".52" />
          <ellipse cx="176" cy="104" rx="103" ry="23" fill="none" stroke={`url(#${uid}ringf)`} strokeWidth="10" opacity=".78" />
          <ellipse cx="176" cy="104" rx="82" ry="18.2" fill="none" stroke={`url(#${uid}ringf)`} strokeWidth="15" opacity=".94" />
          <ellipse cx="176" cy="104" rx="82" ry="18.2" fill="none" stroke="#fff7e6" strokeWidth="1.2" opacity=".5" />
          <ellipse cx="176" cy="104" rx="64" ry="14" fill="none" stroke="#baa382" strokeWidth="7" opacity=".42" />
        </g>

        {/* Sparkling ice-crystal glints along the sunlit ring edge */}
        <Sparkle x={88} y={114} r={2.2} color="#fff7e2" opacity={0.9} twinkle />
        <Sparkle x={122} y={122} r={1.6} color="#fff7e2" opacity={0.75} />
        <Sparkle x={242} y={119} r={1.8} color="#f5e6c8" opacity={0.7} />
      </g>

      {/* Ring-Edge Depot skimming above the ring plane */}
      <g transform="translate(82 110) rotate(-18)">
        <line x1="-11" y1="0" x2="11" y2="0" stroke="#a69b8a" strokeWidth="1" />
        <rect x="-4" y="-2.5" width="8" height="5" rx="1" fill="#2c3342" stroke="#b8a88d" strokeWidth=".6" />
        <circle cx="0" cy="0" r="1.2" fill="#fde0a1" className="postcard-beacon" />
      </g>

      <Freighter x={28} y={154} scale={0.96} rot={-6} plumeColor="#b8dcfa" />
    </g>
  );
}

function NeptuneScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}nhalo`} cx=".44" cy=".44" r=".55">
          <stop offset=".66" stopColor="#48a2f0" stopOpacity=".36" />
          <stop offset=".86" stopColor="#2c70d6" stopOpacity=".14" />
          <stop offset="1" stopColor="#1b4ca8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}beam`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe1a4" stopOpacity=".58" />
          <stop offset=".55" stopColor="#f5cb82" stopOpacity=".16" />
          <stop offset="1" stopColor="#f5cb82" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Frosty rose-silver Triton with nitrogen geyser wisps */}
      <g transform="translate(268 42)">
        <circle cx="0" cy="0" r="12" fill="#9bc6f0" opacity=".14" />
        <Sphere id={`${uid}tri`} cx={0} cy={0} r={6.8} c0="#e6dad8" c1="#a89aa6" c2="#45445e" rimColor="#d8eaff" rimOpacity={0.5} />
        <path d="M-2 -6 Q-6 -12 -11 -13" fill="none" stroke="#c7e6ff" strokeWidth=".9" opacity=".38" strokeLinecap="round" />
      </g>

      {/* Electric-azure atmospheric aura */}
      <circle cx="206" cy="108" r="82" fill={`url(#${uid}nhalo)`} />

      {/* Hair-thin Adams Ring back arc */}
      <g transform="rotate(-14 206 108)">
        <ellipse cx="206" cy="108" rx="88" ry="18" fill="none" stroke="#85c4f5" strokeWidth=".8" strokeDasharray="32 10 18 8" opacity=".28" />
      </g>

      {/* Neptune Globe */}
      <Sphere
        id={`${uid}nsph`}
        cx={206}
        cy={108}
        r={60}
        c0="#6eb6f2"
        c1="#2b5cc2"
        c2="#0d1e57"
        rimColor="#9ce0ff"
        rimOpacity={0.62}
        shadowOpacity={0.86}
      >
        {/* Deep banded cobalt currents */}
        <rect x="140" y="66" width="136" height="11" fill="#1b3f96" opacity=".4" />
        <rect x="140" y="88" width="136" height="12" fill="#4f95e6" opacity=".28" />
        <rect x="140" y="112" width="136" height="14" fill="#173482" opacity=".44" />
        <rect x="140" y="136" width="136" height="10" fill="#4689dc" opacity=".26" />

        {/* Great Dark Spot + companion methane bright cloud */}
        <ellipse cx="188" cy="104" rx="13.5" ry="7.8" fill="#0d1f59" opacity=".76" />
        <path d="M174 114 Q190 116 206 111" fill="none" stroke="#d8f2ff" strokeWidth="2.8" strokeLinecap="round" opacity=".68" />

        {/* Luminous high-altitude methane cirrus streaks (Scooter clouds) */}
        <path d="M156 80 Q186 73 224 78" fill="none" stroke="#dff4ff" strokeWidth="2.1" strokeLinecap="round" opacity=".5" />
        <path d="M168 128 Q200 122 238 128" fill="none" stroke="#dff4ff" strokeWidth="2.4" strokeLinecap="round" opacity=".44" />
        <path d="M178 144 Q202 140 226 144" fill="none" stroke="#c8ecff" strokeWidth="1.6" strokeLinecap="round" opacity=".36" />
      </Sphere>

      {/* Adams Ring front arc */}
      <g transform="rotate(-14 206 108)">
        <path d="M118 108 A88 18 0 0 0 294 108" fill="none" stroke="#9ad4ff" strokeWidth=".9" opacity=".42" />
      </g>

      {/* Deep Blue Beacon — slender orbital lighthouse spire casting a warm golden beam */}
      <g transform="translate(106 76)">
        {/* Sweeping warm lighthouse beam */}
        <polygon points="0,-12 -74,40 -52,66 0,-12" fill={`url(#${uid}beam)`} />
        {/* Lighthouse tower silhouette */}
        <line x1="0" y1="-16" x2="0" y2="18" stroke="#6f94bc" strokeWidth="1.4" />
        <path d="M-4 4 L4 4 L2 -11 L-2 -11 Z" fill="#1b2b44" stroke="#7aa4cf" strokeWidth=".6" />
        <line x1="-10" y1="6" x2="10" y2="6" stroke="#6f94bc" strokeWidth=".9" />
        <circle cx="0" cy="-12" r="5.5" fill="#ffe1a4" opacity=".28" className="postcard-beacon" />
        <circle cx="0" cy="-12" r="2.2" fill="#fff0c9" />
      </g>

      <Freighter x={34} y={146} scale={1.04} rot={-8} plumeColor="#7ce4ff" />
    </g>
  );
}

function PlutoScene({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}phaze`} cx=".5" cy=".5" r=".5">
          <stop offset=".76" stopColor="#88c2f5" stopOpacity=".46" />
          <stop offset=".88" stopColor="#6ea8e8" stopOpacity=".18" />
          <stop offset="1" stopColor="#5a88d4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}dsun`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff7e2" stopOpacity=".95" />
          <stop offset=".35" stopColor="#ffe1a8" stopOpacity=".36" />
          <stop offset="1" stopColor="#ffe1a8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Distant Sun as a dazzling tiny diamond star at the edge of the solar system */}
      <g transform="translate(48 40)">
        <circle cx="0" cy="0" r="18" fill={`url(#${uid}dsun)`} />
        <Sparkle x={0} y={0} r={4.2} color="#fff9eb" opacity={0.95} twinkle />
      </g>

      {/* Binary barycenter orbital arc linking Pluto & Charon */}
      <path d="M188 112 Q226 78 260 62" fill="none" stroke="#c8b6be" strokeWidth=".6" strokeDasharray="2 3.5" opacity=".32" />

      {/* Ethereal sky-blue nitrogen atmosphere haze surrounding Pluto */}
      <circle cx="182" cy="112" r="68" fill={`url(#${uid}phaze)`} />

      {/* Pluto Globe */}
      <Sphere
        id={`${uid}psph`}
        cx={182}
        cy={112}
        r={52}
        c0="#e8d8c2"
        c1="#b08c72"
        c2="#4c3536"
        rimColor="#9cd2ff"
        rimOpacity={0.65}
        shadowOpacity={0.82}
      >
        {/* Dark reddish-brown Cthulhu Macula equatorial band */}
        <path d="M128 112 Q150 100 170 116 Q168 136 144 142 Q128 134 128 112 Z" fill="#5e322e" opacity=".68" />
        <path d="M206 118 Q224 110 236 126 Q230 146 210 144 Z" fill="#592f2c" opacity=".52" />

        {/* Iconic Tombaugh Regio Heart (creamy nitrogen-ice glacier) */}
        <g>
          <path
            d="M188 138 C156 118 158 92 174 88 C182 86 187 93 188 99 C189 93 195 86 204 88 C220 92 220 118 188 138 Z"
            fill="#f4ead9"
            opacity=".88"
          />
          {/* Subtle convection cell lines in left Sputnik Planitia lobe */}
          <path
            d="M172 98 L178 106 L172 115 M178 106 L186 108 L184 120 M166 108 L174 114"
            fill="none"
            stroke="#d4c2aa"
            strokeWidth=".85"
            opacity=".55"
          />
          {/* Softer right lobe transition */}
          <path
            d="M190 100 C196 92 210 94 212 108 C210 120 198 128 189 134 Z"
            fill="#e8d9c4"
            opacity=".48"
          />
        </g>

        {/* Northern icy frost cap */}
        <ellipse cx="182" cy="64" rx="22" ry="6" fill="#f0e8df" opacity=".42" />
      </Sphere>

      {/* Large binary companion Charon with Mordor Macula reddish north cap */}
      <g transform="translate(260 62)">
        <circle cx="0" cy="0" r="24" fill="#9eb2d4" opacity=".1" />
        <Sphere id={`${uid}cha`} cx={0} cy={0} r={16} c0="#d4ccc6" c1="#8f8685" c2="#3f3a40" rimColor="#cad8ec" rimOpacity={0.35}>
          {/* Reddish Mordor Macula north pole */}
          <ellipse cx="0" cy="-12" rx="13" ry="6.5" fill="#7a423a" opacity=".72" />
          <path d="M-12 2 Q0 -2 12 4" fill="none" stroke="#595054" strokeWidth="1.2" opacity=".55" />
          <circle cx="-5" cy="4" r="2.6" fill="#635a5e" opacity=".45" />
        </Sphere>
      </g>

      {/* Heart Glacier Outpost warm lantern buoy */}
      <g transform="translate(114 108)">
        <line x1="0" y1="-6" x2="0" y2="7" stroke="#9aa6bc" strokeWidth=".9" />
        <polygon points="0,-5 4,0 0,5 -4,0" fill="#2c2432" stroke="#c8b4a0" strokeWidth=".65" />
        <circle cx="0" cy="0" r="1.5" fill="#ffd999" className="postcard-beacon" />
        <circle cx="0" cy="0" r="6" fill="none" stroke="#ffd999" strokeWidth=".45" opacity=".32" />
      </g>

      <Freighter x={30} y={148} scale={1} rot={-6} plumeColor="#b5d8fa" />
    </g>
  );
}

function rgbHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

function getPostcardMeta(dest: Destination): BodyMeta {
  if (dest.solBodyId && META[dest.solBodyId]) return META[dest.solBodyId];
  const rimHex = rgbHex(dest.atmosphere.rim);
  const glowHex = rgbHex(dest.atmosphere.glow);
  const isFrontier = dest.sector === "frontier";
  return {
    code: dest.code,
    seed: dest.seed,
    sky0: isFrontier ? "#090714" : "#060a14",
    sky1: isFrontier ? "#140f24" : "#0e1526",
    sky2: isFrontier ? "#1f1632" : "#152035",
    nebA: rimHex,
    nebAx: "68%",
    nebAy: "44%",
    nebB: glowHex,
    nebBx: "26%",
    nebBy: "28%",
    accent: dest.atmosphere.accent,
    stampBg: isFrontier ? "#261d36" : "#182235",
    stampInk: dest.atmosphere.accent,
  };
}

function ExoPlanetScene({ uid, dest }: { uid: string; dest: Destination }) {
  const rim = rgbHex(dest.atmosphere.rim);
  const glow = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}exoh`} cx=".42" cy=".46" r=".58">
          <stop offset=".62" stopColor={rim} stopOpacity=".36" />
          <stop offset=".88" stopColor={glow} stopOpacity=".12" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}exob`} cx=".26" cy=".42" r=".78">
          <stop offset="0" stopColor="#ffe4cc" />
          <stop offset=".38" stopColor={rim} />
          <stop offset=".6" stopColor="#4c9bb5" />
          <stop offset=".8" stopColor="#141e33" />
          <stop offset="1" stopColor="#080c16" />
        </radialGradient>
        <clipPath id={`${uid}exoc`}>
          <circle cx="196" cy="106" r="58" />
        </clipPath>
      </defs>
      {/* Distant crimson dwarf star on left horizon */}
      <circle cx="64" cy="64" r="24" fill={rim} opacity=".18" />
      <circle cx="64" cy="64" r="10" fill={rim} opacity=".7" />
      <circle cx="64" cy="64" r="4.5" fill="#fff0df" />
      {/* Exoplanet halo & tidally-locked body */}
      <circle cx="196" cy="106" r="78" fill={`url(#${uid}exoh)`} />
      <circle cx="196" cy="106" r="58" fill={`url(#${uid}exob)`} />
      <g clipPath={`url(#${uid}exoc)`}>
        <path d="M188 46 Q204 78 192 108 Q182 138 198 168" fill="none" stroke="#9ee2ee" strokeWidth="6" opacity=".32" strokeLinecap="round" />
        <path d="M164 82 Q196 74 226 88" fill="none" stroke="#ffead6" strokeWidth="2.4" opacity=".28" strokeLinecap="round" />
        <path d="M158 118 Q192 112 232 126" fill="none" stroke="#b6e8f2" strokeWidth="2.8" opacity=".26" strokeLinecap="round" />
      </g>
      <circle cx="196" cy="106" r="58" fill="none" stroke="#ffd8be" strokeWidth="1.1" opacity=".45" />
      <Freighter x={32} y={146} scale={1.04} rot={-6} plumeColor="#ffd8b4" />
    </g>
  );
}

function BinaryScene({ uid, dest }: { uid: string; dest: Destination }) {
  const warm = rgbHex(dest.atmosphere.rim);
  const cool = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}bina`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff9eb" />
          <stop offset=".28" stopColor="#ffd99a" />
          <stop offset=".6" stopColor={warm} stopOpacity=".46" />
          <stop offset="1" stopColor={warm} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}binb`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#f4fbff" />
          <stop offset=".32" stopColor="#a8d8ff" />
          <stop offset=".62" stopColor={cool} stopOpacity=".48" />
          <stop offset="1" stopColor={cool} stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Shared orbital dance ellipse */}
      <ellipse cx="182" cy="102" rx="88" ry="28" fill="none" stroke="#e4cfa6" strokeWidth=".85" strokeDasharray="3 4" opacity=".32" transform="rotate(-14 182 102)" />
      {/* Tidal light bridge */}
      <path d="M150 112 Q188 98 224 88" fill="none" stroke="#e8dcc8" strokeWidth="4" opacity=".16" strokeLinecap="round" />
      {/* Amber Giant */}
      <circle cx="144" cy="112" r="54" fill={`url(#${uid}bina)`} />
      <circle cx="144" cy="112" r="22" fill="#ffe6b2" />
      <line x1="104" y1="112" x2="184" y2="112" stroke="#fff0cf" strokeWidth=".8" opacity=".45" />
      <line x1="144" y1="72" x2="144" y2="152" stroke="#fff0cf" strokeWidth=".8" opacity=".45" />
      {/* Sapphire Companion */}
      <circle cx="232" cy="86" r="38" fill={`url(#${uid}binb)`} />
      <circle cx="232" cy="86" r="13.5" fill="#d8efff" />
      <line x1="208" y1="86" x2="256" y2="86" stroke="#d8f0ff" strokeWidth=".75" opacity=".55" />
      <line x1="232" y1="62" x2="232" y2="110" stroke="#d8f0ff" strokeWidth=".75" opacity=".55" />
      <Freighter x={30} y={148} scale={1.04} rot={-8} plumeColor="#9ed6f8" />
    </g>
  );
}

function NebulaScene({ uid, dest }: { uid: string; dest: Destination }) {
  const rim = rgbHex(dest.atmosphere.rim);
  const glow = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}nebo`} cx=".5" cy=".5" r=".5">
          <stop offset=".25" stopColor={rim} stopOpacity=".08" />
          <stop offset=".62" stopColor={glow} stopOpacity=".46" />
          <stop offset=".84" stopColor={glow} stopOpacity=".18" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}nebi`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".16" stopColor={rim} stopOpacity=".56" />
          <stop offset=".65" stopColor={rim} stopOpacity=".28" />
          <stop offset="1" stopColor={rim} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(186 100) rotate(-14)">
        <ellipse rx="84" ry="62" fill={`url(#${uid}nebo)`} />
        <ellipse rx="68" ry="48" fill="none" stroke={glow} strokeWidth="6.5" opacity=".32" />
        <ellipse rx="50" ry="35" fill={`url(#${uid}nebi)`} />
        <ellipse rx="46" ry="32" fill="none" stroke={rim} strokeWidth="3.5" opacity=".55" strokeDasharray="16 8" />
        <circle r="4.2" fill="#ffffff" />
        <Sparkle x={0} y={0} r={4.5} color="#ffffff" opacity={0.9} />
      </g>
      <Freighter x={28} y={148} scale={1.02} rot={-6} plumeColor={rim} />
    </g>
  );
}

function PulsarScene({ uid, dest }: { uid: string; dest: Destination }) {
  const rim = rgbHex(dest.atmosphere.rim);
  const glow = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}pbeam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={rim} stopOpacity="0" />
          <stop offset=".44" stopColor="#e8f6ff" stopOpacity=".75" />
          <stop offset=".5" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".56" stopColor="#e8f6ff" stopOpacity=".75" />
          <stop offset="1" stopColor={rim} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${uid}pcore`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".28" stopColor={rim} stopOpacity=".85" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(186 100) rotate(26)">
        {/* Magnetic dipole field loops */}
        <ellipse cx="-32" cy="0" rx="32" ry="44" fill="none" stroke={rim} strokeWidth="1.1" opacity=".36" />
        <ellipse cx="32" cy="0" rx="32" ry="44" fill="none" stroke={rim} strokeWidth="1.1" opacity=".36" />
        <ellipse cx="-46" cy="0" rx="46" ry="56" fill="none" stroke={glow} strokeWidth=".8" opacity=".22" strokeDasharray="3 4" />
        <ellipse cx="46" cy="0" rx="46" ry="56" fill="none" stroke={glow} strokeWidth=".8" opacity=".22" strokeDasharray="3 4" />
        {/* Dual polar lighthouse beams */}
        <polygon points="-3,0 -22,-96 22,-96 3,0" fill={`url(#${uid}pbeam)`} opacity=".68" />
        <polygon points="-3,0 -22,96 22,96 3,0" fill={`url(#${uid}pbeam)`} opacity=".68" />
        <line x1="0" y1="-94" x2="0" y2="94" stroke="#ffffff" strokeWidth="1.6" opacity=".88" />
        <circle r="24" fill={`url(#${uid}pcore)`} />
        <circle r="5.5" fill="#ffffff" />
      </g>
      <Freighter x={30} y={148} scale={1.04} rot={-8} plumeColor="#9dd4fa" />
    </g>
  );
}

function SuperRingScene({ uid, dest }: { uid: string; dest: Destination }) {
  const rim = rgbHex(dest.atmosphere.rim);
  const glow = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}srp`} cx=".36" cy=".34" r=".72">
          <stop offset="0" stopColor="#efe4ff" />
          <stop offset=".48" stopColor={rim} />
          <stop offset=".85" stopColor="#261e44" />
          <stop offset="1" stopColor="#0d0b1a" />
        </radialGradient>
      </defs>
      <g transform="translate(184 104) rotate(-20)">
        {/* Back mega-rings */}
        {[98, 86, 72, 58, 46].map((rx, i) => (
          <path
            key={`b-${rx}`}
            d={`M ${-rx} 0 A ${rx} ${(rx * 0.27).toFixed(1)} 0 0 1 ${rx} 0`}
            fill="none"
            stroke={i % 2 === 0 ? rim : glow}
            strokeWidth={i === 2 ? 5.2 : 3.4}
            opacity={0.48 - i * 0.05}
          />
        ))}
        {/* Planet globe */}
        <circle r="29" fill={`url(#${uid}srp)`} />
        <path d="M-26 -7 Q0 -11 26 -7" fill="none" stroke="rgba(255,244,255,0.28)" strokeWidth="2.4" />
        <path d="M-27 6 Q0 3 27 6" fill="none" stroke="rgba(20,12,38,0.34)" strokeWidth="2.8" />
        {/* Front mega-rings */}
        {[98, 86, 72, 58, 46].map((rx, i) => (
          <path
            key={`f-${rx}`}
            d={`M ${-rx} 0 A ${rx} ${(rx * 0.27).toFixed(1)} 0 0 0 ${rx} 0`}
            fill="none"
            stroke={i % 2 === 0 ? "#f0e2ff" : rim}
            strokeWidth={i === 2 ? 5.4 : 3.5}
            opacity={0.72 - i * 0.07}
          />
        ))}
      </g>
      <Freighter x={30} y={150} scale={1.02} rot={-6} plumeColor={rim} />
    </g>
  );
}

function BlackHoleScene({ uid, dest }: { uid: string; dest: Destination }) {
  const rim = rgbHex(dest.atmosphere.rim);
  const glow = rgbHex(dest.atmosphere.glow);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}bhh`} cx=".5" cy=".5" r=".5">
          <stop offset=".28" stopColor={rim} stopOpacity=".58" />
          <stop offset=".58" stopColor={glow} stopOpacity=".24" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}bhd`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={glow} stopOpacity="0" />
          <stop offset=".22" stopColor={rim} stopOpacity=".85" />
          <stop offset=".48" stopColor="#fff6de" stopOpacity=".98" />
          <stop offset=".78" stopColor={rim} stopOpacity=".75" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform="translate(184 102) rotate(-11)">
        {/* Outer gravitational lensing glow */}
        <circle r="86" fill={`url(#${uid}bhh)`} />
        {/* Lensed Einstein upper & lower arches */}
        <circle r="44" fill="none" stroke={rim} strokeWidth="5" opacity=".52" />
        <circle r="39" fill="none" stroke="#fff3d6" strokeWidth="2.2" opacity=".82" />
        {/* Back accretion halo */}
        <ellipse rx="96" ry="20" fill="none" stroke={`url(#${uid}bhd)`} strokeWidth="7" opacity=".55" />
        {/* Event Horizon shadow */}
        <circle r="34" fill="#030408" stroke="#ffe5b2" strokeWidth="1.4" />
        {/* Front relativistic plasma sweep */}
        <path d="M -98 2 A 98 21 0 0 0 98 2" fill="none" stroke={`url(#${uid}bhd)`} strokeWidth="8.5" strokeLinecap="round" />
        <path d="M -78 2 A 78 16 0 0 0 78 2" fill="none" stroke="#fff8e6" strokeWidth="2.2" strokeLinecap="round" opacity=".88" />
      </g>
      <Freighter x={28} y={150} scale={1.04} rot={-7} plumeColor="#f8cf8e" />
    </g>
  );
}

function LockedPlate({ m, compact }: { m: BodyMeta; compact: boolean }) {
  const R = rng(m.seed + 999);
  const rot = (R() - 0.5) * 34;
  return (
    <g>
      {/* Subtle celestial coordinate grid & astrolabe rings */}
      <g stroke="#7c98b8" fill="none">
        <line x1="160" y1="16" x2="160" y2="184" strokeWidth=".45" opacity=".14" strokeDasharray="2 4" />
        <line x1="20" y1="100" x2="300" y2="100" strokeWidth=".45" opacity=".14" strokeDasharray="2 4" />
        <ellipse cx="160" cy="100" rx="112" ry="42" strokeWidth=".6" strokeDasharray="3 5" opacity=".18" transform={`rotate(${rot.toFixed(1)} 160 100)`} />
        <circle cx="160" cy="100" r="56" strokeWidth=".6" strokeDasharray="2 4" opacity=".2" />
        <circle cx="160" cy="100" r="36" strokeWidth=".75" opacity=".24" />
        {/* Degree tick marks on outer astrolabe ring */}
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * TAU;
          const r1 = i % 3 === 0 ? 52 : 54;
          const r2 = 58.5;
          return (
            <line
              key={i}
              x1={160 + Math.cos(a) * r1}
              y1={100 + Math.sin(a) * r1}
              x2={160 + Math.cos(a) * r2}
              y2={100 + Math.sin(a) * r2}
              strokeWidth={i % 3 === 0 ? ".9" : ".5"}
              opacity={i % 3 === 0 ? ".34" : ".18"}
            />
          );
        })}
      </g>
      {/* Center compass rose & sector code */}
      <circle cx="160" cy="100" r="24" fill="#0d1420" fillOpacity=".76" stroke="#304258" strokeWidth=".75" />
      <path d="M160 83 L163 97 L177 100 L163 103 L160 117 L157 103 L143 100 L157 97 Z" fill="#637b96" opacity=".45" />
      <circle cx="160" cy="100" r="3" fill="#0c1320" stroke="#7d96b2" strokeWidth=".8" />
      {!compact && (
        <text x="160" y="150" textAnchor="middle" fontSize="8.5" letterSpacing="2.8" fill="#5e7289" fontFamily="ui-monospace, SFMono-Regular, monospace">
          {m.code}
        </text>
      )}
    </g>
  );
}

export function PostcardArt({
  kind,
  locked = false,
  compact = false,
}: {
  kind: string;
  locked?: boolean;
  compact?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const dest = getDestination(kind);
  const m = getPostcardMeta(dest);
  const R = rng(m.seed);

  const starCount = locked ? 34 : 62;
  const stars = Array.from({ length: starCount }, () => ({
    x: 6 + R() * 308,
    y: 6 + R() * 188,
    r: 0.35 + R() * 1.05,
    o: (locked ? 0.16 : 0.24) + R() * (locked ? 0.38 : 0.62),
    c: STAR_COLORS[Math.floor(R() * STAR_COLORS.length)],
  }));

  const heroStars = locked
    ? []
    : Array.from({ length: 3 }, (_, idx) => ({
        x: 24 + R() * 272,
        y: 18 + R() * 88,
        r: 1.5 + R() * 1.1,
        c: idx === 0 ? "#fff2d6" : "#dceeff",
      }));

  let scene: ReactNode = null;
  if (locked) {
    scene = <LockedPlate m={m} compact={compact} />;
  } else if (dest.solBodyId) {
    switch (dest.solBodyId) {
      case "earth":
        scene = <EarthScene uid={uid} />;
        break;
      case "moon":
        scene = <MoonScene uid={uid} />;
        break;
      case "mars":
        scene = <MarsScene uid={uid} />;
        break;
      case "belt":
        scene = <BeltScene uid={uid} />;
        break;
      case "jupiter":
        scene = <JupiterScene uid={uid} />;
        break;
      case "saturn":
        scene = <SaturnScene uid={uid} />;
        break;
      case "neptune":
        scene = <NeptuneScene uid={uid} />;
        break;
      case "pluto":
        scene = <PlutoScene uid={uid} />;
        break;
    }
  } else {
    switch (dest.renderKind) {
      case "exo_planet":
        scene = <ExoPlanetScene uid={uid} dest={dest} />;
        break;
      case "binary":
        scene = <BinaryScene uid={uid} dest={dest} />;
        break;
      case "nebula":
        scene = <NebulaScene uid={uid} dest={dest} />;
        break;
      case "pulsar":
        scene = <PulsarScene uid={uid} dest={dest} />;
        break;
      case "superring":
        scene = <SuperRingScene uid={uid} dest={dest} />;
        break;
      case "blackhole":
        scene = <BlackHoleScene uid={uid} dest={dest} />;
        break;
    }
  }

  return (
    <svg
      viewBox="0 0 320 200"
      className="block h-full w-full"
      role="img"
      aria-label={locked ? t.lockedLabel : t.postcardAlt(dest.text[lang].name)}
    >
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor={locked ? "#080c14" : m.sky0} />
          <stop offset=".55" stopColor={locked ? "#0e1522" : m.sky1} />
          <stop offset="1" stopColor={locked ? "#121b2b" : m.sky2} />
        </linearGradient>
        <radialGradient id={`${uid}na`} cx={m.nebAx} cy={m.nebAy} r=".62">
          <stop offset="0" stopColor={m.nebA} stopOpacity={locked ? ".1" : ".28"} />
          <stop offset="1" stopColor={m.nebA} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}nb`} cx={m.nebBx} cy={m.nebBy} r=".56">
          <stop offset="0" stopColor={m.nebB} stopOpacity={locked ? ".06" : ".2"} />
          <stop offset="1" stopColor={m.nebB} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}vig`} cx=".5" cy=".5" r=".72">
          <stop offset=".62" stopColor="#04060c" stopOpacity="0" />
          <stop offset="1" stopColor="#04060c" stopOpacity=".48" />
        </radialGradient>
      </defs>

      {/* Atmospheric sky & multi-tone nebula glow */}
      <rect width="320" height="200" fill={`url(#${uid}bg)`} />
      <rect width="320" height="200" fill={`url(#${uid}na)`} />
      <rect width="320" height="200" fill={`url(#${uid}nb)`} />

      {/* Unique deterministic starfield */}
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.c} opacity={s.o} />
      ))}

      {/* Occasional subtle shooting star on unlocked cards */}
      {!locked && (kind === "earth" || kind === "moon" || kind === "saturn" || kind === "pluto") && (
        <line
          x1={kind === "saturn" ? 248 : 96}
          y1={kind === "saturn" ? 18 : 22}
          x2={kind === "saturn" ? 214 : 68}
          y2={kind === "saturn" ? 34 : 36}
          stroke="#e8f2ff"
          strokeWidth=".85"
          strokeLinecap="round"
          opacity=".42"
        />
      )}

      {/* Hero sparkling stars */}
      {heroStars.map((h, i) => (
        <Sparkle key={i} x={h.x} y={h.y} r={h.r} color={h.c} opacity={0.8} twinkle={!compact && i === 0} />
      ))}

      {/* Main planetary scene */}
      {scene}

      {/* Gentle vignette for vintage print depth */}
      <rect width="320" height="200" fill={`url(#${uid}vig)`} pointerEvents="none" />

      {/* Archival postcard hairline frame & corner registration ticks */}
      <rect
        x="7"
        y="7"
        width="306"
        height="186"
        rx="4"
        fill="none"
        stroke={locked ? "#6c829e" : m.accent}
        strokeWidth=".55"
        opacity={locked ? ".16" : ".26"}
      />
      {/* Corner L-brackets */}
      <g stroke={locked ? "#819ab8" : m.accent} strokeWidth=".85" fill="none" opacity={locked ? ".22" : ".48"}>
        <path d="M11 19 V11 H19" />
        <path d="M301 11 H309 V19" />
        <path d="M11 181 V189 H19" />
        <path d="M301 189 H309 V181" />
      </g>

      {/* Top-left catalog code on full-size unlocked cards */}
      {!locked && !compact && (
        <text
          x="17"
          y="21"
          fontSize="7.5"
          letterSpacing="1.8"
          fill={m.accent}
          opacity=".68"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {m.code}
        </text>
      )}
    </svg>
  );
}

/** Vintage perforated destination postage stamp for the postcard back */
export function PostcardStamp({ kind }: { kind: string }) {
  const dest = getDestination(kind);
  const m = getPostcardMeta(dest);
  let glyph: ReactNode;
  if (dest.solBodyId) {
    switch (dest.solBodyId) {
      case "earth":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="11" fill="#3a7aa8" />
            <path d="M19 25 Q24 20 29 24 Q28 31 22 30 Z" fill="#77aa7c" />
            <path d="M27 30 Q33 28 34 34 Q29 37 26 33 Z" fill="#77aa7c" />
            <circle cx="26" cy="28" r="11" fill="none" stroke={m.stampInk} strokeWidth=".8" opacity=".6" />
          </g>
        );
        break;
      case "moon":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="10.5" fill="#d2dae8" />
            <circle cx="30" cy="26" r="9.5" fill={m.stampBg} />
            <Sparkle x={34} y={20} r={1.8} color={m.stampInk} opacity={0.9} />
          </g>
        );
        break;
      case "mars":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="10.5" fill="#c96b48" />
            <path d="M19 29 Q26 26 34 30" fill="none" stroke="#59241b" strokeWidth="1.6" strokeLinecap="round" />
            <ellipse cx="26" cy="18.8" rx="4.5" ry="1.6" fill="#f7ebe0" opacity=".85" />
          </g>
        );
        break;
      case "belt":
        glyph = (
          <g fill={m.stampInk}>
            <polygon points="18,32 23,23 31,25 33,33 24,36" opacity=".85" />
            <polygon points="15,22 19,19 21,23 17,25" opacity=".55" />
            <polygon points="33,19 37,18 38,22 34,23" opacity=".65" />
          </g>
        );
        break;
      case "jupiter":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="11" fill="#d9aa78" />
            <line x1="16" y1="24" x2="36" y2="24" stroke="#8f5336" strokeWidth="2.2" />
            <line x1="15.5" y1="29" x2="36.5" y2="29" stroke="#f7e7cc" strokeWidth="2" />
            <line x1="17" y1="34" x2="35" y2="34" stroke="#8f5336" strokeWidth="1.8" />
            <ellipse cx="29" cy="31.5" rx="3.4" ry="2" fill="#b84b34" />
          </g>
        );
        break;
      case "saturn":
        glyph = (
          <g transform="rotate(-18 26 28)">
            <ellipse cx="26" cy="28" rx="16.5" ry="4.6" fill="none" stroke={m.stampInk} strokeWidth="2.2" opacity=".8" />
            <circle cx="26" cy="28" r="7.5" fill="#d9ba84" />
            <path d="M9.5 28 A16.5 4.6 0 0 0 42.5 28" fill="none" stroke={m.stampInk} strokeWidth="2.2" />
          </g>
        );
        break;
      case "neptune":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="10.5" fill="#2e67c9" />
            <path d="M18 25 Q26 22 34 25 M18 32 Q26 30 34 32" fill="none" stroke="#c8ecff" strokeWidth="1.2" opacity=".7" strokeLinecap="round" />
            <ellipse cx="23" cy="28.5" rx="3" ry="1.8" fill="#0f2361" />
          </g>
        );
        break;
      case "pluto":
        glyph = (
          <g>
            <circle cx="26" cy="28" r="10.5" fill="#b38d76" />
            <path
              d="M26 34 C20 30 20.5 24 23.5 23.5 C25 23.2 26 24.8 26 25.6 C26 24.8 27 23.2 28.5 23.5 C31.5 24 32 30 26 34 Z"
              fill="#f5ead9"
            />
            <circle cx="26" cy="28" r="11.2" fill="none" stroke="#9ad0ff" strokeWidth=".8" opacity=".65" />
          </g>
        );
        break;
    }
  } else {
    switch (dest.renderKind) {
      case "blackhole":
        glyph = (
          <g transform="rotate(-14 26 28)">
            <ellipse cx="26" cy="28" rx="16" ry="4.5" fill="none" stroke={m.stampInk} strokeWidth="2" opacity=".75" />
            <circle cx="26" cy="28" r="6.8" fill="#04060a" stroke="#fff0cf" strokeWidth="1.2" />
            <path d="M10 28 A16 4.5 0 0 0 42 28" fill="none" stroke="#fff0cf" strokeWidth="1.8" />
          </g>
        );
        break;
      case "pulsar":
        glyph = (
          <g transform="rotate(24 26 28)">
            <line x1="26" y1="14" x2="26" y2="42" stroke="#eef7ff" strokeWidth="1.6" />
            <ellipse cx="20" cy="28" rx="6" ry="8.5" fill="none" stroke={m.stampInk} strokeWidth=".9" opacity=".65" />
            <ellipse cx="32" cy="28" rx="6" ry="8.5" fill="none" stroke={m.stampInk} strokeWidth=".9" opacity=".65" />
            <circle cx="26" cy="28" r="3" fill="#ffffff" />
          </g>
        );
        break;
      case "binary":
        glyph = (
          <g>
            <ellipse cx="26" cy="28" rx="13" ry="5" fill="none" stroke={m.stampInk} strokeWidth=".75" strokeDasharray="2 2" opacity=".55" transform="rotate(-18 26 28)" />
            <circle cx="20" cy="30" r="5.5" fill="#f0bf78" />
            <circle cx="33" cy="25" r="3.6" fill="#9cd0fa" />
          </g>
        );
        break;
      case "nebula":
        glyph = (
          <g>
            <ellipse cx="26" cy="28" rx="13" ry="9.5" fill="none" stroke={m.stampInk} strokeWidth="2.2" opacity=".55" transform="rotate(-14 26 28)" />
            <ellipse cx="26" cy="28" rx="8.5" ry="6" fill="none" stroke="#e4a4c0" strokeWidth="1.4" opacity=".75" transform="rotate(-14 26 28)" />
            <circle cx="26" cy="28" r="2" fill="#ffffff" />
          </g>
        );
        break;
      case "superring":
        glyph = (
          <g transform="rotate(-20 26 28)">
            <ellipse cx="26" cy="28" rx="17" ry="4.5" fill="none" stroke={m.stampInk} strokeWidth="2.4" opacity=".65" />
            <ellipse cx="26" cy="28" rx="12" ry="3.2" fill="none" stroke="#efe4ff" strokeWidth="1.2" opacity=".8" />
            <circle cx="26" cy="28" r="5.5" fill={m.stampInk} />
          </g>
        );
        break;
      default:
        glyph = (
          <g>
            <circle cx="26" cy="28" r="10.2" fill={m.stampInk} opacity=".88" />
            <path d="M26 17.8 A10.2 10.2 0 0 1 26 38.2 Z" fill="#18263b" opacity=".75" />
            <path d="M26 18 Q28 28 26 38" fill="none" stroke="#9be4ef" strokeWidth="1.5" opacity=".7" />
          </g>
        );
        break;
    }
  }

  return (
    <svg viewBox="0 0 52 60" className="h-[58px] w-[50px] shrink-0 select-none" aria-hidden="true">
      {/* Perforated postage border */}
      <rect x="2" y="2" width="48" height="56" rx="2" fill={m.stampBg} stroke={m.stampInk} strokeWidth="1.2" strokeDasharray="2 2.4" strokeOpacity=".55" />
      <rect x="5.5" y="5.5" width="41" height="49" fill="none" stroke={m.stampInk} strokeWidth=".6" strokeOpacity=".4" />
      <text x="26" y="12.5" textAnchor="middle" fontSize="5.2" letterSpacing="1.2" fill={m.stampInk} opacity=".78" fontFamily="ui-monospace, SFMono-Regular, monospace">
        {m.code}
      </text>
      {glyph}
      <text x="26" y="50.5" textAnchor="middle" fontSize="5.5" letterSpacing="1.1" fill={m.stampInk} opacity=".82" fontFamily="ui-monospace, SFMono-Regular, monospace">
        POST · ✦
      </text>
    </svg>
  );
}

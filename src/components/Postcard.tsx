import { useId, type ReactNode } from "react";
import type { BodyKind } from "../data/bodies";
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

function Sphere({
  id,
  cx,
  cy,
  r,
  c0,
  c1,
  c2,
  children,
}: {
  id: string;
  cx: number;
  cy: number;
  r: number;
  c0: string;
  c1: string;
  c2: string;
  children?: ReactNode;
}) {
  return (
    <g>
      <defs>
        <radialGradient id={`${id}b`} cx=".35" cy=".3" r=".85">
          <stop offset="0" stopColor={c0} />
          <stop offset=".55" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </radialGradient>
        <radialGradient id={`${id}s`} cx=".3" cy=".25" r=".95">
          <stop offset=".42" stopColor="#060910" stopOpacity="0" />
          <stop offset=".85" stopColor="#060910" stopOpacity=".62" />
          <stop offset="1" stopColor="#060910" stopOpacity=".9" />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}b)`} />
      <g clipPath={`url(#${id}c)`}>{children}</g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}s)`} />
    </g>
  );
}

function Ship() {
  return (
    <g transform="translate(18 112)" opacity=".92">
      <path d="M0 8 L34 4 L48 9 L34 14 L0 12 Z" fill="#161d27" stroke="#2c3948" strokeWidth=".8" />
      <rect x="10" y="1" width="16" height="4" rx="1" fill="#1b2430" stroke="#2c3948" strokeWidth=".6" />
      <rect x="30" y="7" width="6" height="2.4" rx="1" fill="#f1c88f" opacity=".9" />
      <path d="M0 9 L-8 8.4 L0 10.2Z" fill="#9fc3e0" opacity=".5" />
    </g>
  );
}

function Belt({ uid }: { uid: string }) {
  const R = rng(5);
  const rocks = Array.from({ length: 34 }, (_, i) => {
    const t = R();
    const x = 14 + t * 212;
    const y = 112 - t * 74 + (R() - 0.5) * 46;
    const isHero = i % 6 === 0;
    const s = isHero ? 5.2 + R() * 5.8 : 1.5 + R() * 3.2;
    const n = isHero ? 14 : 10;
    const ax = 0.85 + R() * 0.35;
    const ay = 0.68 + R() * 0.25;
    const rot = R() * TAU;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const pts = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * TAU;
      const mod = 0.72 + 0.16 * Math.cos(2 * a + i) + 0.12 * Math.sin(3 * a + rot) + R() * 0.18;
      const lx = Math.cos(a) * s * ax * mod;
      const ly = Math.sin(a) * s * ay * mod;
      const px = x + lx * cosR - ly * sinR;
      const py = y + lx * sinR + ly * cosR;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(" ");
    const w = 78 + Math.round(R() * 44);
    const warm = i % 3 !== 0;
    const craters = isHero
      ? Array.from({ length: 2 + (i % 2) }, () => ({
          cx: x + (R() - 0.5) * s * 0.85,
          cy: y + (R() - 0.5) * s * 0.65,
          cr: s * (0.14 + R() * 0.12),
        }))
      : [];
    return {
      key: i,
      x,
      y,
      s,
      pts,
      lit: warm ? `rgb(${w + 54},${w + 46},${w + 34})` : `rgb(${w + 40},${w + 44},${w + 52})`,
      mid: warm ? `rgb(${w + 12},${w + 4},${w - 4})` : `rgb(${w + 4},${w + 8},${w + 14})`,
      dark: `rgb(${Math.max(18, w - 42)},${Math.max(20, w - 42)},${Math.max(24, w - 36)})`,
      craters,
    };
  });
  return (
    <g>
      <defs>
        {rocks.map((r) => (
          <radialGradient key={r.key} id={`${uid}rk${r.key}`} cx="28%" cy="24%" r="86%">
            <stop offset="0%" stopColor={r.lit} />
            <stop offset="52%" stopColor={r.mid} />
            <stop offset="100%" stopColor={r.dark} />
          </radialGradient>
        ))}
      </defs>
      <ellipse cx="130" cy="74" rx="122" ry="18" fill="rgba(168,148,124,.065)" transform="rotate(-22 130 74)" />
      {rocks.map((r) => (
        <g key={r.key} opacity=".95">
          <polygon points={r.pts} fill={`url(#${uid}rk${r.key})`} stroke="rgba(255,240,218,0.14)" strokeWidth="0.35" />
          {r.craters.map((c, ci) => (
            <g key={ci}>
              <circle cx={c.cx} cy={c.cy} r={c.cr} fill="rgba(14,16,22,0.45)" />
              <circle cx={c.cx - c.cr * 0.22} cy={c.cy - c.cr * 0.22} r={c.cr * 0.72} fill="none" stroke="rgba(235,224,208,0.22)" strokeWidth="0.4" />
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

export function PostcardArt({ kind, locked = false }: { kind: BodyKind; locked?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const R = rng(17);
  const stars = Array.from({ length: 46 }, () => ({ x: R() * 240, y: R() * 150, r: 0.3 + R() * 0.8, o: 0.25 + R() * 0.55 }));

  let body: ReactNode = null;
  if (locked) {
    body = (
      <g>
        <circle cx="150" cy="78" r="38" fill="#10161f" stroke="#222c39" strokeDasharray="3 4" />
        <text x="150" y="88" textAnchor="middle" fontSize="28" fill="#2d3a49">
          ?
        </text>
      </g>
    );
  } else {
    switch (kind) {
      case "earth":
        body = (
          <g>
            <circle cx="150" cy="78" r="52" fill="#6fa2cc" opacity=".12" />
            <Sphere id={uid} cx={150} cy={78} r={46} c0="#7aa6c8" c1="#386287" c2="#18304c">
              <path d="M118 62 q10 -14 24 -8 q10 8 2 18 q-6 8 -14 6 q-8 6 -14 -4 z" fill="#6f8f68" opacity=".9" />
              <path d="M152 88 q14 -4 22 6 q6 12 -4 20 q-10 4 -16 -6 q-6 -8 -2 -20z" fill="#6f8f68" opacity=".9" />
              <path d="M160 52 q10 -6 18 2 q-6 8 -16 6z" fill="#6f8f68" opacity=".85" />
              <path d="M110 84 q20 -10 44 -4 M126 100 q26 -8 50 -2 M120 48 q22 -8 46 -2" stroke="#eef3f8" strokeWidth="3.4" strokeLinecap="round" opacity=".28" fill="none" />
            </Sphere>
          </g>
        );
        break;
      case "moon":
        body = (
          <g>
            <Sphere id={uid} cx={150} cy={80} r={44} c0="#cfcdc4" c1="#8c8a86" c2="#44444a">
              {[
                [132, 66, 9],
                [160, 58, 6],
                [170, 90, 11],
                [140, 98, 7],
                [122, 88, 4],
                [152, 78, 4],
              ].map(([x, y, r], i) => (
                <g key={i}>
                  <circle cx={x} cy={y} r={r} fill="#55555b" opacity=".35" />
                  <circle cx={x - r * 0.2} cy={y - r * 0.2} r={r * 0.8} fill="#9a988f" opacity=".25" />
                </g>
              ))}
            </Sphere>
            <circle cx="52" cy="34" r="5" fill="#5f90b8" />
            <circle cx="51" cy="33" r="5" fill="none" stroke="#9cc4e4" strokeWidth=".6" opacity=".6" />
          </g>
        );
        break;
      case "mars":
        body = (
          <g>
            <circle cx="150" cy="80" r="50" fill="#c4825e" opacity=".08" />
            <Sphere id={uid} cx={150} cy={80} r={42} c0="#c98a68" c1="#8e5842" c2="#4a2a28">
              <path d="M120 70 q16 -8 30 0 q8 10 -4 16 q-16 4 -26 -4 z" fill="#4c2a26" opacity=".4" />
              <path d="M158 92 q14 -6 22 4 q0 10 -12 12 q-12 -2 -10 -16z" fill="#4c2a26" opacity=".35" />
              <ellipse cx="150" cy="40" rx="16" ry="5" fill="#f0e6dc" opacity=".45" />
            </Sphere>
            <circle cx="206" cy="42" r="2.4" fill="#8e8b86" />
          </g>
        );
        break;
      case "belt":
        body = <Belt uid={uid} />;
        break;
      case "jupiter":
        body = (
          <g>
            <Sphere id={uid} cx={146} cy={82} r={58} c0="#d7bf9a" c1="#a8845e" c2="#5c4638">
              {[
                [34, 8, "#8d6a52", 0.4],
                [48, 7, "#ecd9b8", 0.35],
                [60, 10, "#936f56", 0.42],
                [78, 8, "#efdcbc", 0.34],
                [92, 10, "#8c684f", 0.4],
                [108, 7, "#ecd8b6", 0.3],
                [118, 9, "#8f6c55", 0.36],
              ].map(([y, h, c, o], i) => (
                <rect key={i} x="80" y={y as number} width="140" height={h as number} fill={c as string} opacity={o as number} />
              ))}
              <ellipse cx="170" cy="98" rx="11" ry="6.5" fill="#b36a54" opacity=".7" />
            </Sphere>
            <circle cx="222" cy="40" r="2.6" fill="#a6a39b" />
            <circle cx="30" cy="30" r="2" fill="#8d8a84" />
          </g>
        );
        break;
      case "saturn":
        body = (
          <g transform="rotate(-18 150 78)">
            <ellipse cx="150" cy="78" rx="78" ry="17" fill="none" stroke="#bfa985" strokeWidth="7" opacity=".35" clipPath="none" />
            <ellipse cx="150" cy="78" rx="64" ry="13.5" fill="none" stroke="#d6c298" strokeWidth="9" opacity=".45" />
            <Sphere id={uid} cx={150} cy={78} r={31} c0="#dcc79c" c1="#ae9068" c2="#5e4b3c">
              <rect x="110" y="66" width="80" height="5" fill="#8d7254" opacity=".3" />
              <rect x="110" y="84" width="80" height="6" fill="#efe0c0" opacity=".25" />
            </Sphere>
            <path d="M72 78 A78 17 0 0 0 228 78" fill="none" stroke="#bfa985" strokeWidth="7" opacity=".5" />
            <path d="M86 78 A64 13.5 0 0 0 214 78" fill="none" stroke="#d6c298" strokeWidth="9" opacity=".6" />
          </g>
        );
        break;
      case "neptune":
        body = (
          <g>
            <circle cx="150" cy="80" r="52" fill="#6a96d0" opacity=".1" />
            <Sphere id={uid} cx={150} cy={80} r={42} c0="#7aa0d2" c1="#3f64a2" c2="#18285a">
              <ellipse cx="136" cy="76" rx="9" ry="5" fill="#14224e" opacity=".55" />
              <path d="M112 96 q26 -8 56 -2" stroke="#dce8fa" strokeWidth="2" opacity=".28" fill="none" strokeLinecap="round" />
              <path d="M120 60 q22 -6 46 0" stroke="#dce8fa" strokeWidth="1.6" opacity=".2" fill="none" strokeLinecap="round" />
            </Sphere>
            <circle cx="208" cy="36" r="2.4" fill="#b3b1b7" />
          </g>
        );
        break;
      case "pluto":
        body = (
          <g>
            <Sphere id={uid} cx={150} cy={80} r={32} c0="#d8c6aa" c1="#9a8068" c2="#4c3c38">
              <path
                d="M150 100 C 126 84, 128 66, 140 64 C 146 63, 150 68, 150 72 C 150 68, 154 63, 160 64 C 172 66, 174 84, 150 100Z"
                fill="#efe4d2"
                opacity=".62"
              />
              <ellipse cx="128" cy="96" rx="9" ry="6" fill="#5a3c36" opacity=".35" />
            </Sphere>
            <circle cx="196" cy="48" r="7" fill="#8f8780" />
            <circle cx="194" cy="46" r="7" fill="none" stroke="#c7bfb6" strokeWidth=".5" opacity=".4" />
          </g>
        );
        break;
    }
  }

  return (
    <svg viewBox="0 0 240 150" className="block h-full w-full" role="img" aria-label={locked ? t.lockedLabel : t.postcardAlt(kind)}>
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0e15" />
          <stop offset="1" stopColor="#162030" />
        </linearGradient>
        <radialGradient id={`${uid}neb`} cx=".3" cy=".3" r=".7">
          <stop offset="0" stopColor="#4a6a86" stopOpacity=".28" />
          <stop offset="1" stopColor="#4a6a86" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="150" fill={`url(#${uid}bg)`} />
      <rect width="240" height="150" fill={`url(#${uid}neb)`} />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#dbe6ff" opacity={s.o} />
      ))}
      {body}
      {!locked && <Ship />}
    </svg>
  );
}

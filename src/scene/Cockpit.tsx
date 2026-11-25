import { memo, useEffect, useState, type KeyboardEvent } from "react";
import { CHANNELS } from "../data/bodies";
import { useSave } from "../game/save";
import { useVoyage } from "../game/voyage";
import { CHANNEL_TEXT, UI } from "../i18n";

interface Props {
  interactive: boolean;
  channel: number;
  waters: number;
  waterKey: number;
  radioKey: number;
  sipKey: number;
  onRadio: () => void;
  onWater: () => void;
  onCup: () => void;
}

export const MAX_LEAVES = 9;
export const leavesFor = (waters: number) => Math.min(MAX_LEAVES, 3 + waters);
export const BLOOM_AT = 7;

const LEAVES: { y: number; a: number; l: number; t: number }[] = [
  { y: 132, a: -155, l: 30, t: 0 },
  { y: 130, a: -25, l: 30, t: 1 },
  { y: 122, a: -135, l: 28, t: 1 },
  { y: 116, a: -45, l: 27, t: 0 },
  { y: 108, a: -145, l: 25, t: 0 },
  { y: 102, a: -35, l: 24, t: 1 },
  { y: 95, a: -125, l: 21, t: 1 },
  { y: 90, a: -55, l: 20, t: 0 },
  { y: 84, a: -90, l: 17, t: 0 },
];

const stemX = (y: number) => 345 + Math.sin((137 - y) / 18) * 2.2;

function leafPath(l: number) {
  const w = l * 0.3;
  return `M0 0 C ${l * 0.2} ${-w} ${l * 0.72} ${-w} ${l} 0 C ${l * 0.72} ${w} ${l * 0.2} ${w} 0 0Z`;
}

function Plant({ waters, waterKey }: { waters: number; waterKey: number }) {
  const target = leavesFor(waters);
  const [shown, setShown] = useState(target);
  const bloomTarget = waters >= BLOOM_AT;
  const [bloom, setBloom] = useState(bloomTarget);

  useEffect(() => {
    if (shown === target && bloom === bloomTarget) return;
    // 下一帧再改变，让 CSS 过渡真正产生“慢慢长出新叶”的效果
    const id = window.setTimeout(() => {
      setShown(target);
      setBloom(bloomTarget);
    }, 80);
    return () => window.clearTimeout(id);
  }, [target, shown, bloom, bloomTarget]);

  return (
    <g>
      <g className="plant-sway">
        <path
          d={`M345 138 C 343 120, 349 104, 345 84`}
          stroke="#4b6a53"
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />
        {LEAVES.slice(0, target).map((lf, i) => (
          <g key={i} transform={`translate(${stemX(lf.y)} ${lf.y}) rotate(${lf.a})`}>
            <g className="leaf" style={{ transform: `scale(${i < shown ? 1 : 0.02})` }}>
              <path d={leafPath(lf.l)} fill={lf.t ? "url(#leafB)" : "url(#leafA)"} />
              <path d={`M1 0 L ${lf.l * 0.85} 0`} stroke="rgba(210,235,215,.22)" strokeWidth="0.7" />
            </g>
          </g>
        ))}
        {bloomTarget && (
          <g transform="translate(345 79)">
            <g className="leaf bloom" style={{ transform: `scale(${bloom ? 1 : 0.02})` }}>
              <circle r="14" fill="url(#bloomGlow)" />
              {[0, 60, 120, 180, 240, 300].map((r) => (
                <ellipse key={r} cx="0" cy="-6" rx="3.6" ry="6.4" fill="#d9c8b9" opacity=".92" transform={`rotate(${r})`} />
              ))}
              <circle r="3" fill="#e8c47c" />
            </g>
          </g>
        )}
      </g>
      {/* 盆与泥土 */}
      <ellipse cx="345" cy="174" rx="34" ry="5" fill="#000" opacity=".4" />
      <path d="M321 142 L369 142 L363 172 L327 172 Z" fill="url(#pot)" />
      <rect x="316" y="135" width="58" height="9" rx="3" fill="#6f5041" />
      <rect x="316" y="135" width="58" height="2.5" rx="1.2" fill="rgba(255,225,190,.12)" />
      <ellipse cx="345" cy="137" rx="26" ry="3" fill="#2a211b" />
      {waterKey > 0 && (
        <g key={waterKey} className="drops" pointerEvents="none">
          {[332, 345, 358].map((x, i) => (
            <path
              key={x}
              d={`M${x} 0 C ${x - 3} 5, ${x - 2.5} 8, ${x} 8 C ${x + 2.5} 8, ${x + 3} 5, ${x} 0Z`}
              fill="#9fc3da"
              className="drop"
              style={{ animationDelay: `${i * 0.28}s` }}
            />
          ))}
        </g>
      )}
    </g>
  );
}

function MiniNav() {
  const phase = useVoyage((s) => s.phase);
  const p = useVoyage((s) => Math.round(s.legP * 100));
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const label = phase === "focus" ? t.miniCruising : phase === "rest" ? t.miniRest : t.miniIdle;
  return (
    <g transform="translate(192 186)" opacity=".9">
      <rect width="176" height="17" rx="3" fill="#0a0d11" stroke="#222a33" />
      <text x="9" y="11.6" fontSize="7.5" fill="#7f93a3" letterSpacing="1">
        {label}
      </text>
      <rect x="44" y="6.8" width="92" height="3.4" rx="1.7" fill="#19212a" />
      <rect x="44" y="6.8" width={(92 * p) / 100} height="3.4" rx="1.7" fill="#6f98b3" opacity=".75" />
      <circle cx="146" cy="8.5" r="1.8" fill="#8fd0c0" className="led" />
      <circle cx="154" cy="8.5" r="1.8" fill="#e0b06e" className="led led2" />
      <circle cx="162" cy="8.5" r="1.8" fill="#8aa6d8" className="led led3" />
    </g>
  );
}

function Cockpit({ interactive, channel, waters, waterKey, radioKey, sipKey, onRadio, onWater, onCup }: Props) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [sipping, setSipping] = useState(false);
  useEffect(() => {
    if (sipKey === 0) return;
    setSipping(true);
    const id = window.setTimeout(() => setSipping(false), 3200);
    return () => window.clearTimeout(id);
  }, [sipKey]);

  const key = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };
  const objProps = (label: string, fn: () => void) => ({
    className: `obj${interactive ? " live" : ""}`,
    role: "button" as const,
    "aria-label": label,
    "aria-disabled": !interactive,
    tabIndex: interactive ? 0 : -1,
    onClick: interactive ? fn : undefined,
    onKeyDown: interactive ? key(fn) : undefined,
  });

  const needleX = 126 + channel * 14;

  return (
    <svg viewBox="0 0 560 210" preserveAspectRatio="xMidYMax meet" className="h-full w-full" role="group" aria-label={t.consoleAria}>
      <defs>
        <linearGradient id="radioBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a342c" />
          <stop offset="1" stopColor="#25211c" />
        </linearGradient>
        <linearGradient id="dialGlass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3a3326" />
          <stop offset="0.5" stopColor="#4a3f2c" />
          <stop offset="1" stopColor="#352f24" />
        </linearGradient>
        <linearGradient id="pot" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a5645" />
          <stop offset="0.55" stopColor="#5d4337" />
          <stop offset="1" stopColor="#3f2e27" />
        </linearGradient>
        <linearGradient id="leafA" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4a6e57" />
          <stop offset="1" stopColor="#6c9478" />
        </linearGradient>
        <linearGradient id="leafB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3c5f4a" />
          <stop offset="1" stopColor="#5b8468" />
        </linearGradient>
        <radialGradient id="bloomGlow">
          <stop offset="0" stopColor="#f0d6a8" stopOpacity=".45" />
          <stop offset="1" stopColor="#f0d6a8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d6cdbd" />
          <stop offset="0.6" stopColor="#b3ab9c" />
          <stop offset="1" stopColor="#8d8679" />
        </linearGradient>
        <radialGradient id="hintGlow">
          <stop offset="0" stopColor="#ffd09a" stopOpacity=".2" />
          <stop offset="0.6" stopColor="#ffd09a" stopOpacity=".08" />
          <stop offset="1" stopColor="#ffd09a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="deskGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffc07a" stopOpacity=".3" />
          <stop offset="1" stopColor="#ffc07a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffcf94" stopOpacity=".26" />
          <stop offset="1" stopColor="#ffcf94" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="bulb">
          <stop offset="0" stopColor="#fff0d2" />
          <stop offset="0.35" stopColor="#ffd9a0" stopOpacity=".7" />
          <stop offset="1" stopColor="#ffbf7a" stopOpacity="0" />
        </radialGradient>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
      </defs>

      {/* 台灯的暖光洒在桌面 */}
      <ellipse cx="270" cy="176" rx="190" ry="26" fill="url(#deskGlow)" className="lamp-breath" />

      {/* ============ 收音机 ============ */}
      <g {...objProps(t.radioAria, onRadio)}>
        <rect x="26" y="78" width="172" height="100" rx="14" fill="transparent" className="hit" />
        {interactive && <ellipse cx="110" cy="138" rx="108" ry="64" className="hint" />}
        <ellipse cx="110" cy="175" rx="88" ry="6" fill="#000" opacity=".45" />
        <line x1="160" y1="88" x2="198" y2="28" stroke="#6c665c" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="198" cy="28" r="2.2" fill="#8d867a" />
        <rect x="30" y="86" width="160" height="86" rx="12" fill="url(#radioBody)" stroke="#4a4338" />
        <rect x="34" y="89" width="152" height="5" rx="2.5" fill="rgba(255,235,205,.07)" />
        <rect x="42" y="102" width="62" height="58" rx="6" fill="#16120f" />
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={i} x1="46" x2="100" y1={108 + i * 6} y2={108 + i * 6} stroke="#2b251e" strokeWidth="2" strokeLinecap="round" />
        ))}
        <rect x="114" y="102" width="68" height="30" rx="4" fill="url(#dialGlass)" stroke="#47402f" />
        {[126, 140, 154, 168].map((x) => (
          <line key={x} x1={x} x2={x} y1="108" y2="118" stroke="#c9ad82" strokeWidth="1" opacity=".55" />
        ))}
        <line
          x1="0"
          x2="0"
          y1="105"
          y2="124"
          stroke="#efb87e"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="needle"
          style={{ transform: `translateX(${needleX}px)` }}
        />
        <text x="148" y="129" fontSize="7.5" textAnchor="middle" fill="#d3b98f" opacity=".75">
          {CHANNEL_TEXT[CHANNELS[channel].id][lang].name}
        </text>
        <g key={radioKey} className={radioKey > 0 ? "knob-turn" : ""}>
          <circle cx="132" cy="150" r="10" fill="#2b261f" stroke="#58503f" />
          <line
            x1="132"
            y1="150"
            x2="132"
            y2="142.5"
            stroke="#d0b58a"
            strokeWidth="1.5"
            strokeLinecap="round"
            style={{ transform: `rotate(${channel * 70 - 105}deg)`, transformOrigin: "132px 150px", transition: "transform 1.2s ease" }}
          />
        </g>
        <circle cx="164" cy="150" r="8" fill="#2b261f" stroke="#58503f" />
        <line x1="164" y1="150" x2="168" y2="145" stroke="#d0b58a" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="176" cy="96" r="2" fill="#f0a868" className="led" />
        <rect x="44" y="171" width="14" height="4" rx="1" fill="#17130f" />
        <rect x="162" y="171" width="14" height="4" rx="1" fill="#17130f" />
      </g>

      {/* ============ 台灯 ============ */}
      <g>
        <polygon points="256,88 296,88 336,176 214,176" fill="url(#cone)" className="lamp-breath" />
        <ellipse cx="252" cy="175" rx="24" ry="5" fill="#000" opacity=".4" />
        <ellipse cx="252" cy="172" rx="20" ry="4.5" fill="#34343a" />
        <path d="M252 170 L238 124 L258 84" stroke="#4d4c53" strokeWidth="3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="238" cy="124" r="2.4" fill="#5c5b63" />
        <circle cx="262" cy="88" r="20" fill="url(#bulb)" className="lamp-breath" />
        <path d="M242 90 Q262 62 284 90 Z" fill="#2b2a2f" stroke="#55534f" strokeWidth="0.8" />
        <path d="M244 89 Q262 66 281 89" stroke="rgba(255,205,150,.35)" strokeWidth="1" fill="none" />
        <ellipse cx="263" cy="90.5" rx="9" ry="2.4" fill="#ffdca8" opacity=".9" />
      </g>

      {/* ============ 植物 ============ */}
      <g {...objProps(t.plantAria, onWater)}>
        <rect x="312" y="62" width="68" height="114" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="345" cy="122" rx="50" ry="66" className="hint" />}
        <Plant waters={waters} waterKey={waterKey} />
      </g>

      {/* ============ 咖啡 ============ */}
      <g {...objProps(t.cupAria, onCup)}>
        <rect x="412" y="70" width="92" height="108" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="452" cy="140" rx="56" ry="52" className="hint" />}
        <ellipse cx="452" cy="174" rx="40" ry="6" fill="#000" opacity=".4" />
        <ellipse cx="452" cy="170" rx="35" ry="6.5" fill="#a29a8d" />
        <ellipse cx="452" cy="168.5" rx="30" ry="5" fill="#bdb5a7" />
        <g className={sipping ? "cup-sip" : ""}>
          <path d="M478 144 Q496 144 494 156 Q492 167 474 163" stroke="#b0a89a" strokeWidth="4.2" fill="none" strokeLinecap="round" />
          <path d="M425 138 L479 138 Q477 169 452 169 Q427 169 425 138 Z" fill="url(#cup)" />
          <ellipse cx="452" cy="138" rx="27" ry="5.4" fill="#cfc7b8" />
          <ellipse cx="452" cy="139" rx="24" ry="4.3" fill="#35261d" />
          <ellipse cx="446" cy="138.2" rx="9" ry="1.5" fill="rgba(255,196,130,.3)" />
          <path d="M431 144 Q433 160 442 166" stroke="rgba(255,240,215,.22)" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
        {/* 缓慢的蒸汽 */}
        <g filter="url(#soft)" className={sipping ? "steam-group sip" : "steam-group"} pointerEvents="none">
          <path className="steam s1" d="M444 134 C 438 124, 450 116, 443 104 C 438 96, 446 90, 442 82" />
          <path className="steam s2" d="M455 134 C 461 122, 450 114, 457 102 C 462 94, 454 88, 458 80" />
          <path className="steam s3" d="M449 134 C 445 126, 454 118, 448 108 C 445 100, 451 96, 449 90" />
          <path className="steam s4" d="M460 134 C 465 126, 458 120, 463 112" />
        </g>
      </g>

      <MiniNav />
    </svg>
  );
}

export default memo(Cockpit);

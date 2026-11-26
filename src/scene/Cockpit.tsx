import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { CHANNELS } from "../data/bodies";
import { emptyDailyPlan, getClockSnap, getPhaseProgress, RITUAL_PHASES, subscribeClock } from "../game/ritual";
import { useSave } from "../game/save";
import { useVoyage } from "../game/voyage";
import { CHANNEL_TEXT, UI } from "../i18n";

interface Props {
  interactive: boolean;
  lampOn: boolean;
  channel: number;
  waters: number;
  waterKey: number;
  radioKey: number;
  sipKey: number;
  journalKey: number;
  journalOpen: boolean;
  onRadio: () => void;
  onLamp: () => void;
  onWater: () => void;
  onCup: () => void;
  onJournal: () => void;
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
  const bounceRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (shown === target && bloom === bloomTarget) return;
    const id = window.setTimeout(() => {
      setShown(target);
      setBloom(bloomTarget);
    }, 80);
    return () => window.clearTimeout(id);
  }, [target, shown, bloom, bloomTarget]);

  // 等第一滴水落到泥土表面时再触发植株轻弹，避免与水滴下落脱节且不卸载植株节点
  useEffect(() => {
    if (waterKey === 0) return;
    const id = window.setTimeout(() => {
      const el = bounceRef.current;
      if (!el) return;
      el.classList.remove("plant-bounce");
      void el.getBoundingClientRect();
      el.classList.add("plant-bounce");
    }, 480);
    return () => window.clearTimeout(id);
  }, [waterKey]);

  return (
    <g>
      <g ref={bounceRef}>
        <g className="plant-sway">
          <path
            d={`M345 138 C 343 120, 349 104, 345 84`}
            stroke="#4d6e55"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
          {LEAVES.slice(0, target).map((lf, i) => (
            <g key={i} transform={`translate(${stemX(lf.y)} ${lf.y}) rotate(${lf.a})`}>
              <g className="leaf" style={{ transform: `scale(${i < shown ? 1 : 0.02})` }}>
                <path d={leafPath(lf.l)} fill={lf.t ? "url(#leafB)" : "url(#leafA)"} />
                <path d={`M1 0 L ${lf.l * 0.85} 0`} stroke="rgba(220,242,224,.26)" strokeWidth="0.7" />
              </g>
            </g>
          ))}
          {bloomTarget && (
            <g transform="translate(345 79)">
              <g className="leaf bloom" style={{ transform: `scale(${bloom ? 1 : 0.02})` }}>
                <circle r="15" fill="url(#bloomGlow)" />
                {[0, 60, 120, 180, 240, 300].map((r) => (
                  <ellipse key={r} cx="0" cy="-6" rx="3.6" ry="6.4" fill="#e2d1c2" opacity=".94" transform={`rotate(${r})`} />
                ))}
                <circle r="3" fill="#edc980" />
              </g>
            </g>
          )}
        </g>
        {/* 盆与泥土 */}
        <ellipse cx="345" cy="174" rx="34" ry="5" fill="#000" opacity=".48" />
        <path d="M321 142 L369 142 L363 172 L327 172 Z" fill="url(#pot)" />
        {/* 台灯照在花盆左侧的暖色反光 */}
        <path d="M321 142 L329 142 L331 172 L327 172 Z" fill="rgba(255,214,160,0.14)" className="lamp-light" />
        <rect x="316" y="135" width="58" height="9" rx="3" fill="url(#potRim)" />
        <rect x="316" y="135" width="58" height="2.4" rx="1.2" fill="rgba(255,225,190,.18)" />
        <ellipse cx="345" cy="137" rx="26" ry="3" fill="#231b16" />
        {waterKey > 0 && (
          <g key={`ripples-${waterKey}`} pointerEvents="none">
            <ellipse cx="345" cy="137" rx="18" ry="2.2" fill="none" stroke="#9fc3da" strokeWidth="1.1" className="soil-ripple" />
            <ellipse cx="345" cy="137" rx="18" ry="2.2" fill="none" stroke="#9fc3da" strokeWidth="0.9" className="soil-ripple soil-ripple-2" />
          </g>
        )}
      </g>
      {waterKey > 0 && (
        <g key={`drops-${waterKey}`} className="drops" pointerEvents="none">
          {[332, 345, 358].map((x, i) => (
            <path
              key={x}
              d={`M${x} 0 C ${x - 3} 5, ${x - 2.5} 8, ${x} 8 C ${x + 2.5} 8, ${x + 3} 5, ${x} 0Z`}
              fill="#a8cde4"
              className="drop"
              style={{ animationDelay: `${i * 0.12}s` }}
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
    <g transform="translate(192 186)" opacity=".92">
      <rect width="176" height="17" rx="4" fill="#090c11" stroke="#26303c" />
      <rect x="1" y="1" width="174" height="1" rx="0.5" fill="rgba(255,255,255,0.04)" />
      <text x="8" y="11.6" fontSize="7" fill="#899dad" letterSpacing="0.8">
        {label}
      </text>
      <rect x="52" y="6.8" width="84" height="3.4" rx="1.7" fill="#182029" />
      <rect x="52" y="6.8" width={(84 * p) / 100} height="3.4" rx="1.7" fill="#77a2bf" opacity=".82" />
      <circle cx="146" cy="8.5" r="1.8" fill="#8fd0c0" className="led" />
      <circle cx="154" cy="8.5" r="1.8" fill="#e0b06e" className="led led2" />
      <circle cx="162" cy="8.5" r="1.8" fill="#8aa6d8" className="led led3" />
    </g>
  );
}

function Cockpit({ interactive, lampOn, channel, waters, waterKey, radioKey, sipKey, journalKey, journalOpen, onRadio, onLamp, onWater, onCup, onJournal }: Props) {
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const t = UI[lang];
  const [sipping, setSipping] = useState(false);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const currentPhase = clock.phase;

  useEffect(() => {
    if (sipKey === 0) return;
    setSipping(true);
    const id = window.setTimeout(() => setSipping(false), 2900);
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
    <svg
      viewBox="0 0 560 210"
      preserveAspectRatio="xMidYMax meet"
      className={`h-full w-full overflow-visible${lampOn ? "" : " lamp-off"}`}
      role="group"
      aria-label={t.consoleAria}
    >
      <defs>
        <linearGradient id="deskMat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#161b23" />
          <stop offset="1" stopColor="#0d1117" />
        </linearGradient>
        <linearGradient id="radioBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3e382f" />
          <stop offset="0.55" stopColor="#2e2923" />
          <stop offset="1" stopColor="#201d18" />
        </linearGradient>
        <linearGradient id="dialGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4c3e26" />
          <stop offset="0.5" stopColor="#5e4b2c" />
          <stop offset="1" stopColor="#382f20" />
        </linearGradient>
        <linearGradient id="pot" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8a614e" />
          <stop offset="0.55" stopColor="#65483b" />
          <stop offset="1" stopColor="#3f2e27" />
        </linearGradient>
        <linearGradient id="potRim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#865f4c" />
          <stop offset="0.5" stopColor="#6e4e3f" />
          <stop offset="1" stopColor="#4c362c" />
        </linearGradient>
        <linearGradient id="leafA" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4d735a" />
          <stop offset="1" stopColor="#729c7f" />
        </linearGradient>
        <linearGradient id="leafB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3e624c" />
          <stop offset="1" stopColor="#608b6e" />
        </linearGradient>
        <radialGradient id="bloomGlow">
          <stop offset="0" stopColor="#f0d6a8" stopOpacity=".5" />
          <stop offset="1" stopColor="#f0d6a8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#dfd6c6" />
          <stop offset="0.58" stopColor="#b8b0a1" />
          <stop offset="1" stopColor="#888174" />
        </linearGradient>
        <radialGradient id="hintGlow">
          <stop offset="0" stopColor="#ffd09a" stopOpacity=".24" />
          <stop offset="0.6" stopColor="#ffd09a" stopOpacity=".08" />
          <stop offset="1" stopColor="#ffd09a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="deskGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffc37f" stopOpacity=".34" />
          <stop offset="0.6" stopColor="#ffb86b" stopOpacity=".1" />
          <stop offset="1" stopColor="#ffc07a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd298" stopOpacity=".3" />
          <stop offset="0.65" stopColor="#ffcf94" stopOpacity=".08" />
          <stop offset="1" stopColor="#ffcf94" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="bulb">
          <stop offset="0" stopColor="#fff4dc" />
          <stop offset="0.35" stopColor="#ffd9a0" stopOpacity=".72" />
          <stop offset="1" stopColor="#ffbf7a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="journalCover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#45382e" />
          <stop offset="0.55" stopColor="#312720" />
          <stop offset="1" stopColor="#201a15" />
        </linearGradient>
        <linearGradient id="journalPage" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9ccb5" />
          <stop offset="1" stopColor="#a3947d" />
        </linearGradient>
      </defs>

      {/* ============ 驾驶台桌面与左右延展控制台细节 ============ */}
      <g pointerEvents="none" opacity="0.92">
        {/* 宽屏左右延展控制台面板接缝与微弱仪表灯 */}
        <line x1="-320" y1="168" x2="880" y2="168" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
        <line x1="-320" y1="169" x2="880" y2="169" stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
        {/* 左侧副仪表区 */}
        <g opacity="0.55">
          <rect x="-150" y="128" width="124" height="32" rx="6" fill="#0d1219" stroke="rgba(143,176,201,0.12)" />
          <circle cx="-132" cy="144" r="7" fill="#090d12" stroke="rgba(143,176,201,0.2)" />
          <line x1="-132" y1="144" x2="-128" y2="139" stroke="#7ea6c4" strokeWidth="1.2" strokeLinecap="round" />
          <rect x="-116" y="138" width="52" height="3" rx="1.5" fill="#18222e" />
          <rect x="-116" y="138" width="32" height="3" rx="1.5" fill="rgba(143,176,201,0.35)" />
          <rect x="-116" y="146" width="44" height="3" rx="1.5" fill="#18222e" />
          <rect x="-116" y="146" width="20" height="3" rx="1.5" fill="rgba(216,178,127,0.3)" />
          <circle cx="-40" cy="140" r="1.8" fill="#8fd0c0" className="led" />
          <circle cx="-40" cy="148" r="1.8" fill="#6f98b3" opacity="0.5" />
        </g>
        {/* 右侧副仪表区 */}
        <g opacity="0.55" transform="translate(34 0)">
          <rect x="586" y="128" width="124" height="32" rx="6" fill="#0d1219" stroke="rgba(143,176,201,0.12)" />
          <rect x="600" y="137" width="36" height="14" rx="2" fill="#090d12" stroke="rgba(143,176,201,0.15)" />
          <path d="M604 146 L610 142 L616 145 L624 140 L632 144" fill="none" stroke="rgba(143,208,192,0.45)" strokeWidth="1" />
          <rect x="646" y="139" width="16" height="10" rx="2" fill="#141c26" stroke="rgba(255,255,255,0.06)" />
          <rect x="668" y="139" width="16" height="10" rx="2" fill="#141c26" stroke="rgba(255,255,255,0.06)" />
          <circle cx="696" cy="144" r="2" fill="#e0b06e" className="led led2" />
        </g>
        {/* 中央深色防滑桌垫 */}
        <rect x="12" y="164" width="536" height="44" rx="10" fill="url(#deskMat)" stroke="rgba(255,255,255,0.055)" />
        <rect x="15" y="167" width="530" height="38" rx="8" fill="none" stroke="rgba(255,220,175,0.035)" strokeDasharray="3 3" />
        {/* 微小铆钉装饰 */}
        {[20, 540].map((rx) => (
          <g key={rx}>
            <circle cx={rx} cy="172" r="1.3" fill="rgba(255,255,255,0.1)" />
            <circle cx={rx} cy="199" r="1.3" fill="rgba(255,255,255,0.08)" />
          </g>
        ))}
      </g>

      {/* 台灯的暖光洒在桌面 */}
      <ellipse cx="272" cy="175" rx="195" ry="27" fill="url(#deskGlow)" className="lamp-breath lamp-light" pointerEvents="none" />

      {/* ============ 收音机 ============ */}
      <g {...objProps(t.radioAria, onRadio)}>
        <rect x="26" y="76" width="172" height="102" rx="14" fill="transparent" className="hit" />
        {interactive && <ellipse cx="110" cy="136" rx="108" ry="64" className="hint" />}
        <ellipse cx="110" cy="175" rx="88" ry="6" fill="#000" opacity=".5" />
        <line x1="160" y1="88" x2="198" y2="28" stroke="#766f64" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="198" cy="28" r="2.4" fill="#a29a8c" />
        <rect x="30" y="86" width="160" height="86" rx="12" fill="url(#radioBody)" stroke="#534b3e" />
        {/* 右侧受台灯照射的暖色高光边 */}
        <path d="M188 94 L188 164" stroke="rgba(255,212,155,0.22)" strokeWidth="1.4" strokeLinecap="round" className="lamp-light" />
        <rect x="34" y="89" width="152" height="5" rx="2.5" fill="rgba(255,235,205,.09)" />
        <rect x="42" y="102" width="62" height="58" rx="6" fill="#15110e" stroke="#2c261f" />
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={i} x1="46" x2="100" y1={108 + i * 6} y2={108 + i * 6} stroke="#2e2720" strokeWidth="2.1" strokeLinecap="round" />
        ))}
        {/* 表盘玻璃 + 点击闪烁反馈 */}
        <rect x="114" y="102" width="68" height="30" rx="4" fill="url(#dialGlass)" stroke="#564c37" />
        <path d="M116 104 L148 104 L128 130 L116 130 Z" fill="rgba(255,245,220,0.06)" />
        {radioKey > 0 && (
          <rect key={`df-${radioKey}`} x="114" y="102" width="68" height="30" rx="4" fill="rgba(255,212,140,0.28)" className="dial-flash" />
        )}
        {[126, 140, 154, 168].map((x) => (
          <line key={x} x1={x} x2={x} y1="108" y2="118" stroke="#d9be92" strokeWidth="1" opacity=".62" />
        ))}
        <line
          x1="0"
          x2="0"
          y1="105"
          y2="124"
          stroke="#f3bd82"
          strokeWidth="1.6"
          strokeLinecap="round"
          className="needle"
          style={{ transform: `translateX(${needleX}px)` }}
        />
        <text x="148" y="129" fontSize="7.4" textAnchor="middle" fill="#e2c89d" opacity=".88">
          {CHANNEL_TEXT[CHANNELS[channel].id][lang].name}
        </text>
        <g key={radioKey} className={radioKey > 0 ? "knob-turn" : ""}>
          <circle cx="132" cy="150" r="10.5" fill="#29241d" stroke="#665c49" />
          <circle cx="132" cy="150" r="7.5" fill="#1e1a15" />
          <line
            x1="132"
            y1="150"
            x2="132"
            y2="142"
            stroke="#dcc297"
            strokeWidth="1.6"
            strokeLinecap="round"
            style={{ transform: `rotate(${channel * 70 - 105}deg)`, transformOrigin: "132px 150px", transition: "transform 1.1s cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </g>
        <circle cx="164" cy="150" r="8" fill="#29241d" stroke="#625947" />
        <line x1="164" y1="150" x2="168" y2="145" stroke="#d8be92" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="176" cy="96" r="2.1" fill="#f3ae6e" className="led" />
        <rect x="44" y="171" width="14" height="4" rx="1" fill="#17130f" />
        <rect x="162" y="171" width="14" height="4" rx="1" fill="#17130f" />
      </g>

      {/* ============ 台灯 ============ */}
      <g {...objProps(t.lampAria, onLamp)} aria-pressed={lampOn}>
        <rect x="216" y="64" width="84" height="114" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="258" cy="124" rx="56" ry="62" className="hint" />}
        <polygon points="243,90 283,90 322,175 210,175" fill="url(#cone)" className="lamp-breath lamp-light" pointerEvents="none" />
        <ellipse cx="252" cy="175" rx="24" ry="5" fill="#000" opacity=".45" />
        <ellipse cx="252" cy="172" rx="20" ry="4.5" fill="#373840" stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
        <path d="M252 170 L238 124 L258 84" stroke="#53525b" strokeWidth="3.2" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M252 170 L238 124 L258 84" stroke="rgba(255,220,175,0.16)" strokeWidth="1" fill="none" strokeLinejoin="round" strokeLinecap="round" className="lamp-light" />
        <circle cx="238" cy="124" r="2.8" fill="#686770" stroke="#2c2b30" strokeWidth="0.7" />
        <circle cx="252" cy="170" r="2.4" fill="#62616a" />
        <circle cx="262" cy="88" r="22" fill="url(#bulb)" className="lamp-breath lamp-light" pointerEvents="none" />
        <path d="M242 90 Q262 62 284 90 Z" fill="#2d2c32" stroke="#62605b" strokeWidth="0.9" />
        <path d="M244 89 Q262 66 281 89" stroke="rgba(255,208,152,.4)" strokeWidth="1.1" fill="none" className="lamp-light" />
        <ellipse cx="263" cy="90.5" rx="9" ry="2.4" fill={lampOn ? "#ffe1b0" : "#383840"} opacity={lampOn ? ".95" : ".8"} style={{ transition: "fill 0.35s ease, opacity 0.35s ease" }} />
      </g>

      {/* ============ 植物 ============ */}
      <g {...objProps(t.plantAria, onWater)}>
        <rect x="312" y="62" width="68" height="114" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="345" cy="122" rx="50" ry="66" className="hint" />}
        <Plant waters={waters} waterKey={waterKey} />
      </g>

      {/* ============ 咖啡 ============ */}
      <g {...objProps(t.cupAria, onCup)}>
        <rect x="412" y="70" width="82" height="108" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="452" cy="140" rx="56" ry="52" className="hint" />}
        <ellipse cx="452" cy="174" rx="40" ry="6" fill="#000" opacity=".46" />
        <ellipse cx="452" cy="170" rx="35" ry="6.5" fill="#9c9487" />
        <ellipse cx="452" cy="168.5" rx="30" ry="5" fill="#c2baac" />
        <g className={sipping ? "cup-sip" : ""}>
          <path d="M478 144 Q496 144 494 156 Q492 167 474 163" stroke="#b5ad9f" strokeWidth="4.2" fill="none" strokeLinecap="round" />
          <path d="M425 138 L479 138 Q477 169 452 169 Q427 169 425 138 Z" fill="url(#cup)" />
          <ellipse cx="452" cy="138" rx="27" ry="5.4" fill="#d5cdbe" />
          <ellipse cx="452" cy="139" rx="24" ry="4.3" fill="#32231a" />
          <ellipse cx="446" cy="138.2" rx="9" ry="1.5" fill="rgba(255,198,132,.34)" />
          <path d="M431 144 Q433 160 442 166" stroke="rgba(255,240,215,.28)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          {sipKey > 0 && (
            <ellipse key={`cr-${sipKey}`} cx="452" cy="139" rx="18" ry="2.8" fill="none" stroke="rgba(255,214,162,0.55)" strokeWidth="0.9" className="coffee-ripple" />
          )}
        </g>
        {/* 缓慢的蒸汽 */}
        <g className={sipping ? "steam-group sip" : "steam-group"} pointerEvents="none">
          <path className="steam s1" d="M444 134 C 438 124, 450 116, 443 104 C 438 96, 446 90, 442 82" />
          <path className="steam s2" d="M455 134 C 461 122, 450 114, 457 102 C 462 94, 454 88, 458 80" />
          <path className="steam s3" d="M449 134 C 445 126, 454 118, 448 108 C 445 100, 451 96, 449 90" />
          <path className="steam s4" d="M460 134 C 465 126, 458 120, 463 112" />
        </g>
      </g>

      {/* ============ 航行手账（右移留白，与咖啡杯呼吸感十足） ============ */}
      <g {...objProps(t.journalAria, onJournal)} aria-pressed={journalOpen} transform="translate(32 0)">
        <rect x="494" y="118" width="72" height="76" rx="10" fill="transparent" className="hit" />
        {interactive && <ellipse cx="530" cy="158" rx="44" ry="38" className="hint" />}
        {journalOpen && <ellipse cx="530" cy="160" rx="40" ry="30" fill="url(#bloomGlow)" opacity=".75" pointerEvents="none" />}
        {/* 桌面投影 */}
        <ellipse cx="530" cy="185" rx="33" ry="5.5" fill="#000" opacity=".52" />
        <g key={journalKey} className={journalKey > 0 ? "journal-tap" : ""}>
          {/* 垂落的一角酒红书签带 */}
          <path d="M520 180 L523 190 L525.5 186.5 L528 189.5 L526 179 Z" fill="#945648" opacity=".9" />
          {/* 书页厚度（底层纸边与细纹） */}
          <path d="M503 176 L555 172 L557 180 L505 184 Z" fill="url(#journalPage)" />
          <line x1="506" y1="178.6" x2="555" y2="174.8" stroke="rgba(40,30,22,0.28)" strokeWidth="0.65" />
          <line x1="506" y1="181.2" x2="555" y2="177.4" stroke="rgba(40,30,22,0.2)" strokeWidth="0.6" />
          {/* 精装皮质封面（透视斜放） */}
          <path
            d="M502 135 L551 131 Q556 131 557 135 L558 171 Q558 174 554 175 L505 179 Q501 179 501 175 L500 139 Q500 135 502 135 Z"
            fill="url(#journalCover)"
            stroke={journalOpen ? "#e2be8a" : "#5a4c3e"}
            strokeWidth={journalOpen ? "1.2" : "0.95"}
          />
          {/* 左侧书脊压痕与台灯暖色反光边 */}
          <line x1="507.5" y1="135" x2="508.5" y2="178" stroke="rgba(0,0,0,0.42)" strokeWidth="1.2" />
          <line x1="501.5" y1="138" x2="502.5" y2="176" stroke="rgba(255,216,162,0.28)" strokeWidth="1.2" className="lamp-light" />
          {/* 封面烫金压纹框与星盘罗盘徽章 */}
          <path
            d="M512 140 L550 137 L551 169 L513 172 Z"
            fill="none"
            stroke="rgba(216,178,127,0.22)"
            strokeWidth="0.7"
          />
          <circle cx="531.5" cy="150" r="5.8" fill="none" stroke="rgba(220,193,154,0.4)" strokeWidth="0.75" />
          <path d="M531.5 145.6 L532.7 148.8 L535.9 150 L532.7 151.2 L531.5 154.4 L530.3 151.2 L527.1 150 L530.3 148.8 Z" fill="rgba(232,204,158,0.55)" />
          {/* 黄铜搭扣 */}
          <rect x="551" y="150" width="8" height="7.5" rx="2" fill="#b89260" stroke="#695236" strokeWidth="0.7" />
          <circle cx="555" cy="153.8" r="1.05" fill="#f3deb6" />
          {/* 6 阶段微型状态光点 */}
          <g>
            {RITUAL_PHASES.map((ph, i) => {
              const done = getPhaseProgress(todayPlan, ph).complete;
              const isNow = todayPlan.emergency.active ? i === 0 : currentPhase === ph;
              const cx = 516.5 + i * 5.8;
              const cy = 165.8 - i * 0.46;
              const fill = done ? "#f0d6a8" : isNow ? "#8fb0c9" : "#3b4652";
              return (
                <circle
                  key={ph}
                  cx={cx}
                  cy={cy}
                  r={done || isNow ? 1.55 : 1.15}
                  fill={fill}
                  className={isNow && !done ? "led" : undefined}
                />
              );
            })}
          </g>
          {/* 斜搭在封面上方的黄铜钢笔 */}
          <line x1="509" y1="131.5" x2="550" y2="127.4" stroke="#9c8566" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="546" y1="127.8" x2="551.8" y2="127.2" stroke="#e6cca0" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      </g>

      <MiniNav />
    </svg>
  );
}

export default memo(Cockpit);

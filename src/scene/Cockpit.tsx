import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { CHANNELS } from "../data/bodies";
import type { BotanicalTier, KeepsakeId } from "../data/destinations";
import type { PhenomenonId } from "../data/phenomena";
import { emptyDailyPlan, getClockSnap, getPhaseProgress, RITUAL_PHASES, subscribeClock } from "../game/ritual";
import { useSave } from "../game/save";
import { useVoyage } from "../game/voyage";
import { CHANNEL_TEXT, UI } from "../i18n";

interface Props {
  interactive: boolean;
  lampOn: boolean;
  muted: boolean;
  channel: number;
  waters: number;
  botanicalTier: BotanicalTier;
  keepsakes: KeepsakeId[];
  waterKey: number;
  dewKey?: number;
  starlightAuraId?: PhenomenonId | null;
  radioKey: number;
  sipKey: number;
  journalKey: number;
  journalOpen: boolean;
  onRadio: () => void;
  onLamp: () => void;
  onWater: () => void;
  onCup: () => void;
  onJournal: () => void;
  onAstrolabe: () => void;
  onPrism: () => void;
  onHorizonSeal: () => void;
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

/* Precomputed static azimuthal compass ticks spanning the full brass observatory sill */
const SILL_TICKS = Object.freeze(
  Array.from({ length: 81 }, (_, idx) => {
    const offset = idx - 40;
    const x = 300 + offset * 22;
    const major = offset % 5 === 0;
    const center = offset === 0;
    const deg = ((offset * 3) + 360) % 360;
    const label =
      major && Math.abs(offset) <= 20 && offset !== 0
        ? `${String(deg).padStart(3, "0")}°`
        : null;
    return { x, major, center, label };
  })
);

function Plant({
  waters,
  botanicalTier,
  waterKey,
  dewKey = 0,
  auraActive = false,
}: {
  waters: number;
  botanicalTier: BotanicalTier;
  waterKey: number;
  dewKey?: number;
  auraActive?: boolean;
}) {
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

  useEffect(() => {
    if (waterKey === 0 && dewKey === 0) return;
    const delay = dewKey > 0 && waterKey === 0 ? 120 : 420;
    const id = window.setTimeout(() => {
      const el = bounceRef.current;
      if (!el) return;
      el.classList.remove("plant-bounce");
      void el.getBoundingClientRect();
      el.classList.add("plant-bounce");
    }, delay);
    return () => window.clearTimeout(id);
  }, [waterKey, dewKey]);

  const veinStroke =
    botanicalTier >= 3
      ? "rgba(246, 220, 168, 0.56)"
      : botanicalTier >= 2
        ? "rgba(132, 232, 224, 0.58)"
        : "rgba(232, 248, 232, .34)";

  return (
    <g>
      <g ref={bounceRef}>
        <g className="plant-sway">
          <path
            d="M345 138 C 343 120, 349 104, 345 84"
            stroke={botanicalTier >= 2 ? "#487f74" : "#507659"}
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
          {LEAVES.slice(0, target).map((lf, i) => (
            <g key={i} transform={`translate(${stemX(lf.y)} ${lf.y}) rotate(${lf.a})`}>
              <g className="leaf" style={{ transform: `scale(${i < shown ? 1 : 0.02})` }}>
                <path d={leafPath(lf.l)} fill={lf.t ? "url(#leafB)" : "url(#leafA)"} />
                <path d={`M1 0 L ${lf.l * 0.85} 0`} stroke={veinStroke} strokeWidth={botanicalTier >= 2 ? "0.95" : "0.75"} />
                {botanicalTier >= 2 && i % 2 === 0 && (
                  <circle cx={lf.l * 0.88} cy="0" r="1.15" fill={botanicalTier >= 3 ? "#f5dca8" : "#8be6de"} opacity="0.85" />
                )}
              </g>
            </g>
          ))}
          {bloomTarget && (
            <g transform="translate(345 79)">
              <g className="leaf bloom" style={{ transform: `scale(${bloom ? 1 : 0.02})` }}>
                <circle r={botanicalTier >= 3 ? 21 : 16} fill="url(#bloomGlow)" />
                {/* Tier 3: Outer destination-tinted Stardust Lotus halo petals */}
                {botanicalTier >= 3 &&
                  [30, 90, 150, 210, 270, 330].map((r) => (
                    <ellipse
                      key={`outer-${r}`}
                      cx="0"
                      cy="-8.2"
                      rx="3.4"
                      ry="7.4"
                      style={{ fill: "var(--planet-accent, #d8b27f)" }}
                      opacity=".62"
                      transform={`rotate(${r})`}
                    />
                  ))}
                {/* Primary blossom petals */}
                {[0, 60, 120, 180, 240, 300].map((r) => (
                  <ellipse
                    key={r}
                    cx="0"
                    cy="-6"
                    rx="3.7"
                    ry="6.5"
                    fill={botanicalTier >= 3 ? "#fff4e0" : botanicalTier === 2 ? "#d4f2ec" : "#ead8c4"}
                    opacity=".96"
                    transform={`rotate(${r})`}
                  />
                ))}
                {/* Tier 2+: Twin astral dew buds */}
                {botanicalTier >= 2 && (
                  <>
                    <circle cx="-13" cy="6" r="2.2" fill="#8ce2db" opacity="0.88" />
                    <circle cx="13" cy="5" r="2" fill="#9cd8e8" opacity="0.82" />
                  </>
                )}
                <circle r="3.1" fill={botanicalTier >= 3 ? "#ffd98a" : "#f3cf84"} />
              </g>
            </g>
          )}
        </g>
        {/* Terracotta pot + sunlit rim + engraved brass botanical specimen plaque */}
        <ellipse cx="345" cy="175" rx="35" ry="5.2" fill="#000" opacity=".52" />
        <path d="M321 142 L369 142 L363 172 L327 172 Z" fill="url(#pot)" />
        <path d="M321 142 L331 142 L332.5 172 L327 172 Z" fill="rgba(255,212,150,0.24)" className="lamp-light" />
        <rect x="316" y="135" width="58" height="9" rx="3" fill="url(#potRim)" />
        <rect x="316" y="135" width="58" height="2.6" rx="1.3" fill="rgba(255,228,192,.26)" />
        <ellipse cx="345" cy="137" rx="26" ry="3" fill="#231a14" />
        <rect x="335" y="153.5" width="20" height="6.8" rx="1.6" fill="#2b2017" stroke="#cfa96e" strokeWidth="0.7" />
        <line x1="339" y1="156.9" x2="351" y2="156.9" stroke="#f0d4a0" strokeWidth="0.8" opacity="0.8" />
        {waterKey > 0 && (
          <g key={`ripples-${waterKey}`} pointerEvents="none">
            <ellipse cx="345" cy="137" rx="18" ry="2.2" fill="none" stroke="#9fc3da" strokeWidth="1.1" className="soil-ripple" />
            <ellipse cx="345" cy="137" rx="18" ry="2.2" fill="none" stroke="#9fc3da" strokeWidth="0.9" className="soil-ripple soil-ripple-2" />
          </g>
        )}
      </g>
      {auraActive && (
        <ellipse
          cx="345"
          cy="104"
          rx="32"
          ry="34"
          className="plant-aura-halo"
          pointerEvents="none"
        />
      )}
      {dewKey > 0 && (
        <g key={`dew-${dewKey}`} className="dew-motes" pointerEvents="none">
          {[
            { cx: 334, cy: 118, r: 2.1, delay: "0s" },
            { cx: 346, cy: 108, r: 2.5, delay: "0.22s" },
            { cx: 356, cy: 116, r: 1.9, delay: "0.42s" },
          ].map((m, i) => (
            <circle
              key={i}
              cx={m.cx}
              cy={m.cy}
              r={m.r}
              className="dew-mote"
              style={{ animationDelay: m.delay }}
            />
          ))}
        </g>
      )}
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

const VERNIER_TICKS = Object.freeze([66, 74, 82, 90, 98, 106, 114, 122, 130]);

/** Double-framed engraved brass-and-obsidian hover discovery callout (pure CSS opacity/transform) */
function PropTag({
  x,
  y,
  label,
  isZh,
  tipOffset = 0,
}: {
  x: number;
  y: number;
  label: string;
  isZh: boolean;
  tipOffset?: number;
}) {
  const w = Math.max(70, Math.min(118, Math.round(label.length * (isZh ? 8.8 : 5.5) + 22)));
  const half = w / 2;
  const tx = Math.max(-half + 8, Math.min(half - 8, tipOffset));
  return (
    <g className="prop-tag" aria-hidden="true" pointerEvents="none">
      <g transform={`translate(${x} ${y})`}>
        <rect
          x={-half}
          y={-10.5}
          width={w}
          height={18}
          rx={4.5}
          fill="#090d14"
          fillOpacity="0.95"
          stroke="rgba(224, 188, 132, 0.62)"
          strokeWidth="0.95"
        />
        <line
          x1={-half + 5}
          y1={-9.5}
          x2={half - 5}
          y2={-9.5}
          stroke="rgba(255, 236, 200, 0.36)"
          strokeWidth="0.7"
        />
        <circle cx={-half + 4.5} cy={-1.5} r="0.85" fill="#d8b27f" opacity="0.7" />
        <circle cx={half - 4.5} cy={-1.5} r="0.85" fill="#d8b27f" opacity="0.7" />
        <path
          d={`M ${tx - 3.2} 7.5 L ${tx} 11 L ${tx + 3.2} 7.5 Z`}
          fill="#090d14"
          stroke="rgba(224, 188, 132, 0.62)"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <line x1={tx - 2.8} y1={7.5} x2={tx + 2.8} y2={7.5} stroke="#090d14" strokeWidth="1.2" />
        <text
          x={0}
          y={1.3}
          textAnchor="middle"
          fontSize="7.4"
          letterSpacing={isZh ? "0.65" : "0.45"}
          fill="#f4e2c0"
          fontFamily={
            isZh
              ? "'Plus Jakarta Sans', 'Noto Sans SC', system-ui, sans-serif"
              : "'JetBrains Mono', ui-monospace, monospace"
          }
        >
          {label}
        </text>
      </g>
    </g>
  );
}

/** Flush-mounted antique-brass & sapphire hull instrument gauge embedded in the front desk mat */
function MiniNav() {
  const phase = useVoyage((s) => s.phase);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const label = phase === "focus" ? t.miniCruising : phase === "rest" ? t.miniRest : t.miniIdle;
  const labelFill = phase === "rest" ? "#9ad8d2" : phase === "focus" ? "#e0edf8" : "#e5cb9d";
  const pipX = phase === "focus" ? 116 : phase === "rest" ? 80 : 98;
  const pipFill =
    phase === "rest" ? "#9ad8d2" : phase === "focus" ? "var(--planet-accent, #77a2bf)" : "#e8c488";

  return (
    <g transform="translate(206 184)" opacity=".98" pointerEvents="none">
      {/* Outer sculpted antique-brass bezel frame */}
      <rect width="188" height="20" rx="4.5" fill="url(#plaqueBrass)" stroke="rgba(235, 202, 146, 0.42)" strokeWidth="0.9" />
      {/* Recessed obsidian instrument bay */}
      <rect x="2.2" y="2.2" width="183.6" height="15.6" rx="3" fill="#080c12" stroke="rgba(216, 178, 127, 0.24)" strokeWidth="0.7" />
      {/* Top specular highlight */}
      <line x1="8" y1="0.8" x2="180" y2="0.8" stroke="rgba(255, 236, 200, 0.34)" strokeWidth="0.75" />
      {/* Corner brass rivets */}
      <circle cx="7" cy="10" r="1.25" fill="#433625" stroke="#cfa96e" strokeWidth="0.5" />
      <circle cx="181" cy="10" r="1.25" fill="#433625" stroke="#cfa96e" strokeWidth="0.5" />

      {/* Glowing mode crystal + engraved status text */}
      <circle cx="14.5" cy="10" r="1.9" fill={pipFill} />
      <text
        x="20.5"
        y="12.6"
        fontSize="6.8"
        fontWeight="500"
        fill={labelFill}
        letterSpacing="1.05"
        fontFamily="'JetBrains Mono', ui-monospace, monospace"
      >
        {label}
      </text>

      {/* Calibrated brass Vernier bearing track */}
      <line x1="62" y1="10" x2="138" y2="10" stroke="rgba(216, 178, 127, 0.26)" strokeWidth="0.8" />
      {VERNIER_TICKS.map((tx, i) => (
        <line
          key={tx}
          x1={tx}
          y1={i === 4 ? 6.2 : 7.6}
          x2={tx}
          y2={i === 4 ? 13.8 : 12.4}
          stroke={i === 4 ? "rgba(236, 206, 152, 0.65)" : "rgba(216, 178, 127, 0.26)"}
          strokeWidth={i === 4 ? "0.9" : "0.65"}
        />
      ))}
      <polygon
        points="0,-3.1 3.1,0 0,3.1 -3.1,0"
        style={{
          fill: pipFill,
          transform: `translate(${pipX}px, 10px)`,
          transition: "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      />

      {/* Trio of warm bridge pilot jewels */}
      <circle cx="151" cy="10" r="1.65" fill="#8fd0c0" className="led" />
      <circle cx="159.5" cy="10" r="1.65" fill="#e6b874" className="led led2" />
      <circle cx="168" cy="10" r="1.65" style={{ fill: "var(--planet-accent, #8aa6d8)" }} className="led led3" />
    </g>
  );
}

function Cockpit({
  interactive,
  lampOn,
  muted,
  channel,
  waters,
  botanicalTier,
  keepsakes,
  waterKey,
  dewKey = 0,
  starlightAuraId = null,
  radioKey,
  sipKey,
  journalKey,
  journalOpen,
  onRadio,
  onLamp,
  onWater,
  onCup,
  onJournal,
  onAstrolabe,
  onPrism,
  onHorizonSeal,
}: Props) {
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const t = UI[lang];
  const isZh = lang === "zh";
  const [sipping, setSipping] = useState(false);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const currentPhase = clock.phase;
  const radioPlaying = interactive && !muted && channel !== 3;
  const channelLabel = CHANNEL_TEXT[CHANNELS[channel].id][lang].name;
  const hasAstrolabe = keepsakes.includes("astrolabe");
  const hasPrism = keepsakes.includes("prism");
  const hasHorizonSeal = keepsakes.includes("horizon_seal");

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
      viewBox="0 0 600 210"
      preserveAspectRatio="xMidYMax meet"
      className={`h-full w-full overflow-visible${lampOn ? "" : " lamp-off"}`}
      role="group"
      aria-label={t.consoleAria}
    >
      <defs>
        {/* Chamfered porthole sill overhang shadow & warm indirect cove wash */}
        <linearGradient id="sillPlate" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262c38" />
          <stop offset="0.55" stopColor="#171b24" />
          <stop offset="1" stopColor="#0d1016" />
        </linearGradient>
        <linearGradient id="sillShadow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#04060a" stopOpacity="0.82" />
          <stop offset="0.5" stopColor="#05080d" stopOpacity="0.26" />
          <stop offset="1" stopColor="#05080d" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="coveLampGlow" cx="0.5" cy="0" r="0.62">
          <stop offset="0" stopColor="#ffbf74" stopOpacity="0.22" />
          <stop offset="0.48" stopColor="#d9944c" stopOpacity="0.08" />
          <stop offset="1" stopColor="#d9944c" stopOpacity="0" />
        </radialGradient>

        {/* Rich hand-rubbed dark walnut bridge countertop (unmistakably warm crafted wood) */}
        <linearGradient id="walnutDesk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#463323" />
          <stop offset="0.1" stopColor="#38281c" />
          <stop offset="0.48" stopColor="#271c14" />
          <stop offset="0.88" stopColor="#19120d" />
          <stop offset="1" stopColor="#120d0a" />
        </linearGradient>

        {/* Double-channel gleaming antique brass inlay rail */}
        <linearGradient id="brassRail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6c5438" stopOpacity="0.55" />
          <stop offset="0.25" stopColor="#b08e5c" stopOpacity="0.82" />
          <stop offset="0.5" stopColor="#f3d8a3" stopOpacity="0.96" />
          <stop offset="0.75" stopColor="#b08e5c" stopOpacity="0.82" />
          <stop offset="1" stopColor="#6c5438" stopOpacity="0.55" />
        </linearGradient>

        <linearGradient id="plaqueBrass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3c3123" />
          <stop offset="0.5" stopColor="#221c15" />
          <stop offset="1" stopColor="#15110d" />
        </linearGradient>

        {/* Deep espresso-obsidian stitched saddle-leather desk pad */}
        <linearGradient id="deskMat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b1f27" />
          <stop offset="0.52" stopColor="#13161d" />
          <stop offset="1" stopColor="#0d1016" />
        </linearGradient>

        <linearGradient id="radioBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#524537" />
          <stop offset="0.52" stopColor="#382f26" />
          <stop offset="1" stopColor="#221d17" />
        </linearGradient>
        <linearGradient id="dialGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#725830" />
          <stop offset="0.48" stopColor="#94713c" />
          <stop offset="1" stopColor="#4c3b23" />
        </linearGradient>
        <linearGradient id="pot" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a4745b" />
          <stop offset="0.55" stopColor="#785342" />
          <stop offset="1" stopColor="#483329" />
        </linearGradient>
        <linearGradient id="potRim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a6775e" />
          <stop offset="0.5" stopColor="#815a47" />
          <stop offset="1" stopColor="#543b30" />
        </linearGradient>
        <linearGradient id="leafA" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4f7b5d" />
          <stop offset="1" stopColor="#81b190" />
        </linearGradient>
        <linearGradient id="leafB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3f694f" />
          <stop offset="1" stopColor="#6c9f7e" />
        </linearGradient>
        <radialGradient id="bloomGlow">
          <stop offset="0" stopColor="#f5dca8" stopOpacity=".58" />
          <stop offset="1" stopColor="#f5dca8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ece2d1" />
          <stop offset="0.58" stopColor="#c5bcac" />
          <stop offset="1" stopColor="#8f8779" />
        </linearGradient>
        <radialGradient id="hintGlow">
          <stop offset="0" stopColor="#ffd49c" stopOpacity=".28" />
          <stop offset="0.6" stopColor="#ffd49c" stopOpacity=".09" />
          <stop offset="1" stopColor="#ffd49c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="deskGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffca84" stopOpacity=".52" />
          <stop offset="0.48" stopColor="#ffb966" stopOpacity=".2" />
          <stop offset="1" stopColor="#ffc07a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd89e" stopOpacity=".46" />
          <stop offset="0.62" stopColor="#ffcf90" stopOpacity=".14" />
          <stop offset="1" stopColor="#ffcf90" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="bulb">
          <stop offset="0" stopColor="#fff8e6" />
          <stop offset="0.35" stopColor="#ffdda4" stopOpacity=".86" />
          <stop offset="1" stopColor="#ffbf7a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="journalCover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#584536" />
          <stop offset="0.55" stopColor="#3c2f25" />
          <stop offset="1" stopColor="#261e18" />
        </linearGradient>
        <linearGradient id="journalPage" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e5d9c3" />
          <stop offset="1" stopColor="#ab9b82" />
        </linearGradient>
      </defs>

      {/* ============ Full-Width 3D Observatory Bridge Architecture (Zero Random Boxes, Zero Extra GPU Load) ============ */}
      <g pointerEvents="none">
        {/* 1. Chamfered Upper Porthole Sill & Engraved Azimuthal Compass Rail */}
        <rect x="-700" y="0" width="2000" height="14" fill="url(#sillPlate)" />
        <line x1="-700" y1="14" x2="1300" y2="14" stroke="url(#brassRail)" strokeWidth="1.2" opacity="0.72" />
        <rect x="-700" y="14.6" width="2000" height="24" fill="url(#sillShadow)" />

        {/* Engraved brass azimuthal degree graduations along the porthole sill */}
        <g opacity="0.82">
          {SILL_TICKS.map((tk) => (
            <g key={tk.x}>
              <line
                x1={tk.x}
                y1={tk.center ? 2.5 : tk.major ? 4.2 : 6.4}
                x2={tk.x}
                y2={12.8}
                stroke={
                  tk.center
                    ? "#f5dfb2"
                    : tk.major
                      ? "rgba(232, 198, 144, 0.62)"
                      : "rgba(216, 178, 127, 0.25)"
                }
                strokeWidth={tk.center ? "1.25" : tk.major ? "0.95" : "0.65"}
              />
              {tk.label && (
                <text
                  x={tk.x}
                  y="23.5"
                  textAnchor="middle"
                  fontSize="5.4"
                  letterSpacing="0.7"
                  fill="rgba(216, 178, 127, 0.34)"
                  fontFamily="'JetBrains Mono', ui-monospace, monospace"
                >
                  {tk.label}
                </text>
              )}
            </g>
          ))}
          {/* Brass diamond zenith center marker directly beneath the Horizon Astrolabe */}
          <polygon points="300,1.6 303.6,6.8 300,12 296.4,6.8" fill="#ebd09c" opacity="0.88" />
        </g>

        {/* Warm lamp-reactive indirect cove light spilling across the center bulkhead */}
        <ellipse cx="290" cy="18" rx="340" ry="96" fill="url(#coveLampGlow)" className="lamp-light" />
        {/* Rare phenomenon Starlight Aura wash along the observatory sill (0 rAF, pure CSS var) */}
        {starlightAuraId && (
          <line
            x1="-700"
            y1="14"
            x2="1300"
            y2="14"
            className="cockpit-aura-rail"
            strokeWidth="2.2"
          />
        )}

        {/* 2. Clean Architectural Bulkhead Panel Seams & Brass Corner Rivets */}
        {[-320, -184, 10, 590, 784, 920].map((sx) => (
          <g key={sx} opacity="0.78">
            <line x1={sx} y1="15" x2={sx} y2="146" stroke="#05070b" strokeWidth="1.4" />
            <line x1={sx + 1.4} y1="15" x2={sx + 1.4} y2="146" stroke="rgba(224,188,132,0.1)" strokeWidth="0.85" />
            <circle cx={sx + 6.5} cy="28" r="1.2" fill="#3a2f22" stroke="rgba(216,178,127,0.34)" strokeWidth="0.5" />
            <circle cx={sx + 6.5} cy="136" r="1.2" fill="#3a2f22" stroke="rgba(216,178,127,0.34)" strokeWidth="0.5" />
          </g>
        ))}

        {/* Horizontal architectural dado brass trim line across the bulkhead */}
        <line x1="-700" y1="138" x2="1300" y2="138" stroke="rgba(216,178,127,0.09)" strokeWidth="0.8" />
        <rect x="-700" y="143" width="2000" height="6" fill="#05070b" opacity="0.9" />

        {/* 3. Rich Hand-Rubbed Dark Walnut Countertop Spanning Full Cockpit Width */}
        <rect x="-700" y="148" width="2000" height="64" fill="url(#walnutDesk)" />

        {/* Gleaming double-channel antique-brass inlay rail along back edge of walnut desk */}
        <line x1="-700" y1="148.8" x2="1300" y2="148.8" stroke="url(#brassRail)" strokeWidth="2.1" />
        <line x1="-700" y1="151.1" x2="1300" y2="151.1" stroke="rgba(0,0,0,0.72)" strokeWidth="1.1" />
        <line x1="-700" y1="152.6" x2="1300" y2="152.6" stroke="rgba(232,196,140,0.24)" strokeWidth="0.85" />

        {/* Subtle hand-rubbed walnut wood-grain specular streaks */}
        <line x1="-640" y1="165" x2="1240" y2="165" stroke="rgba(238,196,138,0.065)" strokeWidth="1.1" />
        <line x1="-580" y1="179" x2="1180" y2="179" stroke="rgba(0,0,0,0.24)" strokeWidth="1.2" />
        <line x1="-620" y1="191" x2="1220" y2="191" stroke="rgba(238,196,138,0.048)" strokeWidth="1" />

        {/* Front tactile bronze-trimmed walnut chamfer edge */}
        <line x1="-700" y1="208.5" x2="1300" y2="208.5" stroke="rgba(216,178,127,0.22)" strokeWidth="1.2" />

        {/* 4. Right-Wing Flush Brass Astrolabe Compass Marquetry (Etched flat into right walnut wing — balances left Chronometer without clutter) */}
        <g transform="translate(690 179)" opacity="0.54">
          <ellipse rx="56" ry="18" fill="none" stroke="rgba(216,178,127,0.34)" strokeWidth="0.9" />
          <ellipse rx="46" ry="14.5" fill="none" stroke="rgba(216,178,127,0.22)" strokeWidth="0.7" strokeDasharray="2 3" />
          <ellipse rx="24" ry="7.6" fill="none" stroke="rgba(216,178,127,0.32)" strokeWidth="0.8" />
          <line x1="-64" y1="0" x2="64" y2="0" stroke="rgba(216,178,127,0.25)" strokeWidth="0.75" />
          <line x1="0" y1="-21" x2="0" y2="21" stroke="rgba(216,178,127,0.25)" strokeWidth="0.75" />
          <line x1="-38" y1="-12" x2="38" y2="12" stroke="rgba(216,178,127,0.16)" strokeWidth="0.65" />
          <line x1="-38" y1="12" x2="38" y2="-12" stroke="rgba(216,178,127,0.16)" strokeWidth="0.65" />
          <path d="M 0 -13 L 3.8 -1.6 L 20 0 L 3.8 1.6 L 0 13 L -3.8 1.6 L -20 0 L -3.8 -1.6 Z" fill="rgba(232,198,144,0.36)" />
          <circle r="2.2" fill="#e8c892" opacity="0.6" />
        </g>

        {/* 5. Center Stitched Espresso-Leather Desk Pad with Brass Filigree Corner Rivets */}
        <rect x="12" y="157" width="576" height="49" rx="9.5" fill="#06080c" opacity="0.62" transform="translate(0 2.4)" />
        <rect
          x="12"
          y="157"
          width="576"
          height="49"
          rx="9.5"
          fill="url(#deskMat)"
          stroke="rgba(224, 188, 132, 0.34)"
          strokeWidth="1.05"
        />
        <line x1="24" y1="158.1" x2="576" y2="158.1" stroke="rgba(255, 232, 194, 0.2)" strokeWidth="0.85" />
        <rect
          x="16.5"
          y="161.2"
          width="567"
          height="40.6"
          rx="6.5"
          fill="none"
          stroke="rgba(232, 198, 142, 0.14)"
          strokeWidth="0.8"
          strokeDasharray="3.5 3.5"
        />
        {[22, 578].map((rx) => (
          <g key={rx}>
            <circle cx={rx} cy="166.5" r="1.6" fill="#32271c" stroke="rgba(232,198,144,0.52)" strokeWidth="0.6" />
            <circle cx={rx} cy="197.5" r="1.6" fill="#32271c" stroke="rgba(232,198,144,0.46)" strokeWidth="0.6" />
          </g>
        ))}
      </g>

      {/* Rich warm golden lamp pool washing over the walnut desk, leather mat & brass rail */}
      <ellipse cx="276" cy="171" rx="250" ry="36" fill="url(#deskGlow)" className="lamp-breath lamp-light" pointerEvents="none" />

      {/* ============ 5 Enriched Interactive Cockpit Desk Props ============ */}
      <g transform="translate(8 0)">
        {/* ============ 1. Vintage Bakelite & Brass Radio ============ */}
        <g {...objProps(t.radioAria, onRadio)}>
          <rect x="26" y="76" width="172" height="102" rx="14" fill="transparent" className="hit" />
          {interactive && <ellipse cx="110" cy="136" rx="108" ry="64" className="hint" />}
          <ellipse cx="110" cy="175.5" rx="88" ry="6.2" fill="#000" opacity=".56" />
          <line x1="160" y1="88" x2="198" y2="28" stroke="#988c7a" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="155.5" y="83.5" width="9" height="4" rx="1.5" fill="#b4925e" />
          <circle cx="198" cy="28" r="2.7" fill="#e5cca0" />
          <rect x="30" y="86" width="160" height="86" rx="12" fill="url(#radioBody)" stroke="#7c684d" strokeWidth="1.15" />
          {/* Machined top brass trim strip */}
          <line x1="40" y1="87.4" x2="180" y2="87.4" stroke="rgba(246,218,168,0.48)" strokeWidth="1.2" strokeLinecap="round" />
          {/* Right edge warm catchlight from the desk lamp */}
          <path d="M188.2 94 L188.2 164" stroke="rgba(255,216,158,0.42)" strokeWidth="1.8" strokeLinecap="round" className="lamp-light" />
          <rect x="34" y="89.5" width="152" height="5" rx="2.5" fill="rgba(255,235,205,.12)" />
          {/* Brass-framed speaker grille */}
          <rect x="42" y="102" width="62" height="58" rx="6" fill="#14100c" stroke="#5b4b38" strokeWidth="1" />
          {radioPlaying && (
            <g className="radio-vu" pointerEvents="none" opacity="0.76">
              {[0, 1, 2, 3, 4].map((bi) => (
                <rect
                  key={bi}
                  x={51 + bi * 10}
                  y={122}
                  width="4.5"
                  height="24"
                  rx="2"
                  fill="rgba(248, 194, 118, 0.48)"
                  className={`radio-vu-bar vu-${bi}`}
                />
              ))}
            </g>
          )}
          {Array.from({ length: 9 }).map((_, i) => (
            <line key={i} x1="46" x2="100" y1={108 + i * 6} y2={108 + i * 6} stroke="#3c3226" strokeWidth="2.1" strokeLinecap="round" />
          ))}
          {/* Warm vacuum-tube illuminated amber dial glass */}
          <rect x="114" y="102" width="68" height="30" rx="4.2" fill="url(#dialGlass)" stroke="#a88c5c" strokeWidth="1" />
          {radioPlaying && (
            <rect x="115" y="103" width="66" height="28" rx="3.4" fill="rgba(255, 212, 136, 0.22)" pointerEvents="none" />
          )}
          <path d="M116 104 L148 104 L128 130 L116 130 Z" fill="rgba(255,248,225,0.1)" />
          {radioKey > 0 && (
            <rect key={`df-${radioKey}`} x="114" y="102" width="68" height="30" rx="4" fill="rgba(255,216,144,0.34)" className="dial-flash" />
          )}
          {[126, 140, 154, 168].map((x) => (
            <line key={x} x1={x} x2={x} y1="108" y2="118" stroke="#f0d4a2" strokeWidth="1" opacity=".76" />
          ))}
          <line
            x1="0"
            x2="0"
            y1="105"
            y2="124"
            stroke="#ffd08c"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="needle"
            style={{ transform: `translateX(${needleX}px)` }}
          />
          <text x="148" y="129" fontSize="7.4" textAnchor="middle" fill="#faebd0" opacity=".95">
            {CHANNEL_TEXT[CHANNELS[channel].id][lang].name}
          </text>
          {/* Knurled brass tuning knobs */}
          <g key={radioKey} className={radioKey > 0 ? "knob-turn" : ""}>
            <circle cx="132" cy="150" r="10.8" fill="#2c241c" stroke="#9e845c" strokeWidth="1.1" />
            <circle cx="132" cy="150" r="7.5" fill="#1c1712" stroke="rgba(236,204,150,0.22)" strokeWidth="0.6" />
            <line
              x1="132"
              y1="150"
              x2="132"
              y2="142"
              stroke="#f2d6a4"
              strokeWidth="1.7"
              strokeLinecap="round"
              style={{ transform: `rotate(${channel * 70 - 105}deg)`, transformOrigin: "132px 150px", transition: "transform 1.1s cubic-bezier(0.22, 1, 0.36, 1)" }}
            />
          </g>
          <circle cx="164" cy="150" r="8.2" fill="#2c241c" stroke="#917a56" strokeWidth="1" />
          <line x1="164" y1="150" x2="168" y2="145" stroke="#ecd09e" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="176" cy="95.5" r="2.3" fill="#ffbe74" className="led" />
          <rect x="44" y="171" width="14" height="4" rx="1" fill="#17130f" />
          <rect x="162" y="171" width="14" height="4" rx="1" fill="#17130f" />
          <PropTag x={108} y={66} label={t.propRadio(channelLabel)} isZh={isZh} />
        </g>

        {/* ============ 2. Articulated Brass Observatory Desk Lamp ============ */}
        <g {...objProps(t.lampAria, onLamp)} aria-pressed={lampOn}>
          <rect x="216" y="64" width="84" height="114" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="258" cy="124" rx="56" ry="62" className="hint" />}
          <polygon points="243,90 283,90 328,176 204,176" fill="url(#cone)" className="lamp-breath lamp-light" pointerEvents="none" />
          <ellipse cx="252" cy="175.5" rx="25" ry="5.2" fill="#000" opacity=".52" />
          <ellipse cx="252" cy="172" rx="20.5" ry="4.6" fill="#463e35" stroke="#b99660" strokeWidth="0.9" />
          <path d="M252 170 L238 124 L258 84" stroke="#85745d" strokeWidth="3.3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M252 170 L238 124 L258 84" stroke="rgba(255,228,182,0.4)" strokeWidth="1.15" fill="none" strokeLinejoin="round" strokeLinecap="round" className="lamp-light" />
          <circle cx="238" cy="124" r="3.3" fill="#c6a066" stroke="#2c2419" strokeWidth="0.8" />
          <circle cx="252" cy="170" r="2.7" fill="#b28e58" />
          {/* Delicate brass pull-chain switch */}
          <line x1="254" y1="90" x2="254" y2="105" stroke="#c8a56e" strokeWidth="0.9" opacity="0.92" />
          <circle cx="254" cy="106.5" r="1.95" fill="#ebd09c" stroke="#3b2f1f" strokeWidth="0.55" />
          <circle cx="262" cy="88" r="24" fill="url(#bulb)" className="lamp-breath lamp-light" pointerEvents="none" />
          <path d="M241 90 Q262 60 285 90 Z" fill="#2c3135" stroke="#9e845c" strokeWidth="1.05" />
          <path d="M241.5 89.5 L284.5 89.5" stroke="#dcb87c" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
          <path d="M244 89 Q262 66 281 89" stroke="rgba(255,216,158,.58)" strokeWidth="1.2" fill="none" className="lamp-light" />
          <ellipse cx="263" cy="90.5" rx="9.5" ry="2.6" fill={lampOn ? "#ffebb8" : "#3a3a42"} opacity={lampOn ? ".98" : ".8"} style={{ transition: "fill 0.35s ease, opacity 0.35s ease" }} />
          <PropTag x={262} y={46} label={t.propLamp(lampOn)} isZh={isZh} />
        </g>

        {/* ============ 3. Botanical Potted Plant ============ */}
        <g {...objProps(t.plantAria, onWater)}>
          <rect x="312" y="62" width="68" height="114" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="345" cy="122" rx="50" ry="66" className="hint" />}
          <Plant
            waters={waters}
            botanicalTier={botanicalTier}
            waterKey={waterKey}
            dewKey={dewKey}
            auraActive={!!starlightAuraId}
          />
          <PropTag x={345} y={48} label={t.propPlant(waters >= BLOOM_AT)} isZh={isZh} />
        </g>

        {/* ============ Keepsake A: Nebula Spectral Prism (between Lamp & Plant) ============ */}
        {hasPrism && (
          <g {...objProps(t.keepsakeAria.prism, onPrism)}>
            <rect x="280" y="142" width="32" height="36" rx="6" fill="transparent" className="hit" />
            {interactive && <ellipse cx="296" cy="164" rx="22" ry="18" className="hint" />}
            <ellipse cx="296" cy="174.5" rx="12.5" ry="2.8" fill="#000" opacity=".48" />
            {/* Soft destination-tinted caustic projection on the desk mat */}
            <ellipse cx="305" cy="172.5" rx="10" ry="2.6" style={{ fill: "var(--planet-accent, #6cd4cc)" }} opacity="0.28" pointerEvents="none" />
            <polygon points="296,149 285,172 296,174" fill="#9fdce2" fillOpacity="0.46" stroke="#dff6fa" strokeWidth="0.75" />
            <polygon points="296,149 307,172 296,174" style={{ fill: "var(--planet-accent, #7bd6cf)" }} fillOpacity="0.34" stroke="#e4c694" strokeWidth="0.75" />
            <line x1="296" y1="150" x2="296" y2="173.5" stroke="#fff8e8" strokeWidth="0.7" opacity="0.82" />
            <circle cx="296" cy="153" r="1.2" fill="#ffffff" opacity="0.9" />
            <PropTag x={296} y={136} label={t.keepsakeTags.prism} isZh={isZh} />
          </g>
        )}

        {/* ============ Keepsake B: Brass Pocket Astrolabe (between Plant & Coffee Cup) ============ */}
        {hasAstrolabe && (
          <g {...objProps(t.keepsakeAria.astrolabe, onAstrolabe)}>
            <rect x="378" y="142" width="38" height="36" rx="6" fill="transparent" className="hit" />
            {interactive && <ellipse cx="397" cy="164" rx="24" ry="18" className="hint" />}
            <ellipse cx="397" cy="174.5" rx="15" ry="3.2" fill="#000" opacity=".5" />
            <g transform="translate(397 163)">
              <circle cy="-13.5" r="2.2" fill="none" stroke="#dcb678" strokeWidth="1" />
              <circle r="11.2" fill="#171b22" stroke="#d8b272" strokeWidth="1.5" />
              <circle r="8.4" fill="none" stroke="#e6c890" strokeWidth="0.65" strokeDasharray="1.8 1.8" />
              <ellipse rx="7.6" ry="3.4" fill="none" stroke="#c8a266" strokeWidth="0.75" transform="rotate(-28)" />
              <line x1="-8" y1="4.5" x2="8" y2="-4.5" stroke="#f2d8a4" strokeWidth="0.9" strokeLinecap="round" />
              <circle r="1.8" fill="#f5deb0" />
            </g>
            <PropTag x={397} y={136} label={t.keepsakeTags.astrolabe} isZh={isZh} />
          </g>
        )}

        {/* ============ 4. Gilded Ceramic Coffee Mug & Brass Spoon ============ */}
        <g {...objProps(t.cupAria, onCup)}>
          <rect x="412" y="70" width="82" height="108" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="452" cy="140" rx="56" ry="52" className="hint" />}
          <ellipse cx="452" cy="174.5" rx="40" ry="6" fill="#000" opacity=".52" />
          <ellipse cx="452" cy="170" rx="35.5" ry="6.6" fill="#a89e8f" />
          <ellipse cx="452" cy="168.5" rx="30.5" ry="5" fill="#d5ccbd" />
          {/* Polished brass demitasse spoon resting on saucer */}
          <line x1="466" y1="168.8" x2="487" y2="166.2" stroke="#d8b276" strokeWidth="1.5" strokeLinecap="round" />
          <ellipse cx="488.5" cy="166" rx="2.9" ry="1.35" fill="#f0d29c" />
          <g className={sipping ? "cup-sip" : ""}>
            <path d="M478 144 Q496 144 494 156 Q492 167 474 163" stroke="#c8bfb0" strokeWidth="4.2" fill="none" strokeLinecap="round" />
            <path d="M425 138 L479 138 Q477 169 452 169 Q427 169 425 138 Z" fill="url(#cup)" />
            {/* Delicate gilded gold cup rim */}
            <ellipse cx="452" cy="138" rx="27" ry="5.4" fill="#e4dbc9" stroke="#caa264" strokeWidth="0.95" />
            <ellipse cx="452" cy="139" rx="24" ry="4.3" fill="#322218" />
            <ellipse cx="452" cy="139" rx="19" ry="2.8" fill="none" stroke="rgba(226,174,108,0.28)" strokeWidth="0.95" />
            <ellipse cx="446" cy="138.2" rx="9" ry="1.5" fill="rgba(255,204,138,.44)" />
            <path d="M431 144 Q433 160 442 166" stroke="rgba(255,244,222,.36)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            {sipKey > 0 && (
              <ellipse key={`cr-${sipKey}`} cx="452" cy="139" rx="18" ry="2.8" fill="none" stroke="rgba(255,214,162,0.58)" strokeWidth="0.9" className="coffee-ripple" />
            )}
          </g>
          <g className={sipping ? "steam-group sip" : "steam-group"} pointerEvents="none">
            <path className="steam s1" d="M444 134 C 438 124, 450 116, 443 104 C 438 96, 446 90, 442 82" />
            <path className="steam s2" d="M455 134 C 461 122, 450 114, 457 102 C 462 94, 454 88, 458 80" />
            <path className="steam s3" d="M449 134 C 445 126, 454 118, 448 108 C 445 100, 451 96, 449 90" />
            <path className="steam s4" d="M460 134 C 465 126, 458 120, 463 112" />
          </g>
          <PropTag x={452} y={64} label={t.propCup} isZh={isZh} />
        </g>

        {/* ============ 5. Leather-Bound Captain's Flight Journal (100% Inside Desk Mat) ============ */}
        <g {...objProps(t.journalAria, onJournal)} aria-pressed={journalOpen} transform="translate(14 0)">
          <rect x="494" y="118" width="72" height="76" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="530" cy="158" rx="44" ry="38" className="hint" />}
          {journalOpen && <ellipse cx="530" cy="160" rx="42" ry="32" fill="url(#bloomGlow)" opacity=".82" pointerEvents="none" />}
          <ellipse cx="530" cy="185" rx="33" ry="5.5" fill="#000" opacity=".56" />
          <g key={journalKey} className={journalKey > 0 ? "journal-tap" : ""}>
            <path d="M520 180 L523 190 L525.5 186.5 L528 189.5 L526 179 Z" fill="#a65b4c" opacity=".95" />
            <path d="M503 176 L555 172 L557 180 L505 184 Z" fill="url(#journalPage)" />
            <line x1="506" y1="178.6" x2="555" y2="174.8" stroke="rgba(40,30,22,0.3)" strokeWidth="0.65" />
            <line x1="506" y1="181.2" x2="555" y2="177.4" stroke="rgba(40,30,22,0.22)" strokeWidth="0.6" />
            <path
              d="M502 135 L551 131 Q556 131 557 135 L558 171 Q558 174 554 175 L505 179 Q501 179 501 175 L500 139 Q500 135 502 135 Z"
              fill="url(#journalCover)"
              stroke={journalOpen ? "#f0cd94" : "#806b54"}
              strokeWidth={journalOpen ? "1.3" : "1.05"}
            />
            {/* Gilded brass corner clasps */}
            <path d="M548 131.2 L555 131.2 Q557 131.5 557.2 135 L557.3 139" fill="none" stroke="#dcb87c" strokeWidth="1.45" opacity="0.88" />
            <path d="M557.8 167 L557.8 171.5 Q557.5 174.2 554 174.8 L549 175.1" fill="none" stroke="#dcb87c" strokeWidth="1.45" opacity="0.82" />
            <line x1="507.5" y1="135" x2="508.5" y2="178" stroke="rgba(0,0,0,0.46)" strokeWidth="1.25" />
            <line x1="501.5" y1="138" x2="502.5" y2="176" stroke="rgba(255,220,164,0.38)" strokeWidth="1.3" className="lamp-light" />
            <path
              d="M512 140 L550 137 L551 169 L513 172 Z"
              fill="none"
              stroke="rgba(228,192,138,0.34)"
              strokeWidth="0.8"
            />
            <circle cx="531.5" cy="150" r="6" fill="none" stroke="rgba(236,208,162,0.58)" strokeWidth="0.85" />
            <path d="M531.5 145.3 L532.8 148.7 L536.2 150 L532.8 151.3 L531.5 154.7 L530.2 151.3 L526.8 150 L530.2 148.7 Z" fill="rgba(246,220,174,0.78)" />
            <rect x="551" y="150" width="8.2" height="7.6" rx="2" fill="#d4ab6f" stroke="#695236" strokeWidth="0.75" />
            <circle cx="555" cy="153.8" r="1.15" fill="#fff0ce" />
            <g>
              {RITUAL_PHASES.map((ph, i) => {
                const done = getPhaseProgress(todayPlan, ph).complete;
                const isNow = todayPlan.emergency.active ? i === 0 : currentPhase === ph;
                const cx = 516.5 + i * 5.8;
                const cy = 165.8 - i * 0.46;
                const fill = done ? "#f5dca8" : isNow ? "#98c0de" : "#3f4b57";
                return (
                  <circle
                    key={ph}
                    cx={cx}
                    cy={cy}
                    r={done || isNow ? 1.65 : 1.2}
                    fill={fill}
                    className={isNow && !done ? "led" : undefined}
                  />
                );
              })}
            </g>
            {/* Brass fountain pen resting atop journal */}
            <line x1="509" y1="131.5" x2="550" y2="127.4" stroke="#bd9f76" strokeWidth="2.3" strokeLinecap="round" />
            <line x1="546" y1="127.8" x2="552" y2="127.2" stroke="#f6dfa8" strokeWidth="2.3" strokeLinecap="round" />
          </g>
          <PropTag x={522} y={106} label={t.propJournal} isZh={isZh} tipOffset={8} />
        </g>
      </g>

      <MiniNav />

      {/* ============ Keepsake C: Horizon Compass Seal (flush brass medallion beside MiniNav) ============ */}
      {hasHorizonSeal && (
        <g {...objProps(t.keepsakeAria.horizon_seal, onHorizonSeal)}>
          <rect x="401" y="180" width="32" height="28" rx="6" fill="transparent" className="hit" />
          {interactive && <ellipse cx="417" cy="194" rx="18" ry="13" className="hint" />}
          <g transform="translate(417 194)">
            <ellipse rx="11.5" ry="6.2" fill="#090c12" stroke="#dfb978" strokeWidth="1.15" />
            <ellipse rx="8.2" ry="4.4" fill="none" stroke="#f4be70" strokeWidth="0.75" opacity="0.85" />
            <circle r="2.8" fill="#05070b" stroke="#ffdca0" strokeWidth="0.9" />
            <path d="M-9.5 0 L-4.5 0 M4.5 0 L9.5 0" stroke="#f4be70" strokeWidth="0.9" strokeLinecap="round" />
          </g>
          <PropTag x={417} y={174} label={t.keepsakeTags.horizon_seal} isZh={isZh} />
        </g>
      )}
    </svg>
  );
}

export default memo(Cockpit);

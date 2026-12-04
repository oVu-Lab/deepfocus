import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { CHANNELS } from "../data/bodies";
import type { BotanicalTier, KeepsakeId } from "../data/destinations";
import type { PhenomenonId } from "../data/phenomena";
import { emptyDailyPlan, getClockSnap, getPhaseProgress, RITUAL_PHASES, subscribeClock } from "../game/ritual";
import { useSave } from "../game/save";
import { useVoyage } from "../game/voyage";
import { CHANNEL_TEXT, UI } from "../i18n";
import { getCockpitTextures } from "./cockpitTex";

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
  const w = l * 0.32;
  return `M0 0 C ${l * 0.2} ${-w} ${l * 0.72} ${-w} ${l} 0 C ${l * 0.72} ${w} ${l * 0.2} ${w} 0 0Z`;
}

function leafUpperHalf(l: number) {
  const w = l * 0.32;
  return `M0 0 C ${l * 0.2} ${-w} ${l * 0.72} ${-w} ${l} 0 L 0 0Z`;
}

/* Decorative tiny constellation stars etched into the midnight-sapphire bulkhead */
const BULKHEAD_STARS = Object.freeze([
  { x: -120, y: 46, r: 1.1 },
  { x: -78, y: 62, r: 0.85 },
  { x: -34, y: 42, r: 1.25 },
  { x: 46, y: 44, r: 1.05 },
  { x: 92, y: 58, r: 0.8 },
  { x: 146, y: 38, r: 1.15 },
  { x: 224, y: 42, r: 0.9 },
  { x: 300, y: 34, r: 1.35 },
  { x: 378, y: 44, r: 0.95 },
  { x: 444, y: 52, r: 1.1 },
  { x: 516, y: 40, r: 1.2 },
  { x: 564, y: 62, r: 0.85 },
  { x: 642, y: 44, r: 1.15 },
  { x: 694, y: 60, r: 0.9 },
  { x: 742, y: 40, r: 1.05 },
]);

const KNURL_ANGLES = Object.freeze([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]);
const RADIO_FINE_TICKS = Object.freeze([119, 122.5, 126, 129.5, 133, 136.5, 140, 143.5, 147, 150.5, 154, 157.5, 161, 164.5, 168, 171.5, 175]);
const VERNIER_TICKS = Object.freeze([66, 74, 82, 90, 98, 106, 114, 122, 130]);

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
      ? "rgba(255, 228, 168, 0.65)"
      : botanicalTier >= 2
        ? "rgba(136, 242, 228, 0.62)"
        : "rgba(226, 250, 198, 0.44)";

  return (
    <g>
      <g ref={bounceRef}>
        <g className="plant-sway">
          {/* Botanical stem + warm golden sunlit edge */}
          <path
            d="M345 138 C 343 120, 349 104, 345 84"
            stroke={botanicalTier >= 2 ? "#3b8a78" : "#498055"}
            strokeWidth="2.8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M344.2 136 C 342.2 119, 348.1 104, 344.2 85"
            stroke="rgba(255, 234, 168, 0.54)"
            strokeWidth="0.95"
            fill="none"
            strokeLinecap="round"
            className="lamp-light"
          />

          {/* Lush variegated emerald-to-chartreuse leaves with fine veins & sparkling morning dewdrops */}
          {LEAVES.slice(0, target).map((lf, i) => {
            const facesLamp = lf.a < -90;
            return (
              <g key={i} transform={`translate(${stemX(lf.y)} ${lf.y}) rotate(${lf.a})`}>
                <g className="leaf" style={{ transform: `scale(${i < shown ? 1 : 0.02})` }}>
                  <path d={leafPath(lf.l)} fill={lf.t ? "url(#leafB)" : "url(#leafA)"} />
                  {/* Sunlit translucent upper lamina half */}
                  <path d={leafUpperHalf(lf.l)} fill="rgba(235, 255, 195, 0.16)" />
                  {/* Central midrib & organic lateral veins */}
                  <path d={`M1 0 L ${lf.l * 0.86} 0`} stroke={veinStroke} strokeWidth={botanicalTier >= 2 ? "0.95" : "0.8"} />
                  <path
                    d={`M${lf.l * 0.3} 0 L${lf.l * 0.48} ${-lf.l * 0.15} M${lf.l * 0.54} 0 L${lf.l * 0.72} ${-lf.l * 0.13} M${lf.l * 0.36} 0 L${lf.l * 0.54} ${lf.l * 0.15}`}
                    stroke={veinStroke}
                    strokeWidth="0.48"
                    opacity="0.62"
                  />
                  {/* Lamp-facing warm golden translucent backlit leaf rim */}
                  {facesLamp && (
                    <path
                      d={`M2 0 C ${lf.l * 0.22} ${-lf.l * 0.31} ${lf.l * 0.72} ${-lf.l * 0.31} ${lf.l} 0`}
                      fill="none"
                      stroke="rgba(255, 232, 158, 0.62)"
                      strokeWidth="1"
                      className="lamp-light"
                    />
                  )}
                  {/* Cool moonlit porthole sheen when lamp is off */}
                  <path
                    d={`M2 0 C ${lf.l * 0.22} ${-lf.l * 0.31} ${lf.l * 0.72} ${-lf.l * 0.31} ${lf.l} 0`}
                    fill="none"
                    stroke="rgba(168, 224, 255, 0.28)"
                    strokeWidth="0.72"
                    className="lamp-ambient"
                  />
                  {/* Sparkling jewel morning dewdrop perched on leaf 0 and leaf 2 */}
                  {(i === 0 || i === 2) && (
                    <g>
                      <circle cx={lf.l * 0.64} cy={-lf.l * 0.08} r="1.45" fill="rgba(204, 248, 255, 0.65)" />
                      <circle cx={lf.l * 0.62} cy={-lf.l * 0.1} r="0.55" fill="#ffffff" opacity="0.95" />
                    </g>
                  )}
                  {botanicalTier >= 2 && i % 2 === 0 && (
                    <circle cx={lf.l * 0.88} cy="0" r="1.2" fill={botanicalTier >= 3 ? "#ffe19c" : "#8ef2e6"} opacity="0.9" />
                  )}
                </g>
              </g>
            );
          })}

          {bloomTarget && (
            <g transform="translate(345 79)">
              <g className="leaf bloom" style={{ transform: `scale(${bloom ? 1 : 0.02})` }}>
                <circle r={botanicalTier >= 3 ? 22 : 17} fill="url(#bloomGlow)" />
                {botanicalTier >= 3 &&
                  [30, 90, 150, 210, 270, 330].map((r) => (
                    <ellipse
                      key={`outer-${r}`}
                      cx="0"
                      cy="-8.2"
                      rx="3.5"
                      ry="7.5"
                      style={{ fill: "var(--planet-accent, #e4be7e)" }}
                      opacity=".66"
                      transform={`rotate(${r})`}
                    />
                  ))}
                {[0, 60, 120, 180, 240, 300].map((r) => (
                  <ellipse
                    key={r}
                    cx="0"
                    cy="-6"
                    rx="3.8"
                    ry="6.6"
                    fill={botanicalTier >= 3 ? "#fff6e4" : botanicalTier === 2 ? "#d6f8f0" : "#f7e6cf"}
                    opacity=".97"
                    transform={`rotate(${r})`}
                  />
                ))}
                {botanicalTier >= 2 && (
                  <>
                    <circle cx="-13" cy="6" r="2.2" fill="#8ce8de" opacity="0.9" />
                    <circle cx="13" cy="5" r="2" fill="#a2dcf0" opacity="0.85" />
                  </>
                )}
                <circle r="3.2" fill={botanicalTier >= 3 ? "#ffda85" : "#f5cf7e"} />
              </g>
            </g>
          )}
        </g>

        {/* Sunlit Hand-Thrown Kiln Terracotta Pot with Cobalt-Blue & Gold Glazed Rim Band */}
        <path d="M321 142 L369 142 L363 172 L327 172 Z" fill="url(#pot)" />
        {/* Baked porous terracotta clay micro-texture */}
        <path d="M321 142 L369 142 L363 172 L327 172 Z" fill="url(#texClay)" opacity="0.82" />
        {/* Artisanal hand-painted cobalt-blue & gold botanical glazed band */}
        <path d="M321.5 144.8 L368.5 144.8 L367.4 150.2 L322.6 150.2 Z" fill="url(#potCobaltBand)" />
        <line x1="321.6" y1="145" x2="368.4" y2="145" stroke="rgba(246, 214, 152, 0.72)" strokeWidth="0.7" />
        <line x1="322.7" y1="150.1" x2="367.3" y2="150.1" stroke="rgba(246, 214, 152, 0.58)" strokeWidth="0.7" />
        {/* Delicate repeating gold diamond pottery motifs along the cobalt glaze band */}
        {[329, 337, 345, 353, 361].map((dx) => (
          <polygon key={dx} points={`${dx},146.2 ${dx + 1.5},147.6 ${dx},149 ${dx - 1.5},147.6`} fill="#f4d492" opacity="0.78" />
        ))}

        {/* Warm golden lamp bounce along left sunlit clay curve */}
        <path d="M321 142 L334 142 L335 172 L327 172 Z" fill="url(#potWarmBounce)" className="lamp-light" />
        <path d="M321.6 143 L327.4 171.5" stroke="rgba(255, 224, 162, 0.65)" strokeWidth="1.35" strokeLinecap="round" className="lamp-light" />
        {/* Cool starlight glint on right flank when lamp is off */}
        <path d="M368.4 143 L362.6 171.5" stroke="rgba(164, 210, 255, 0.24)" strokeWidth="0.9" strokeLinecap="round" className="lamp-ambient" />

        {/* Sculpted terracotta lip + warm rim catchlight */}
        <rect x="316" y="134.5" width="58" height="9.2" rx="3.2" fill="url(#potRim)" stroke="#5b3424" strokeWidth="0.6" />
        <rect x="316" y="134.5" width="58" height="9.2" rx="3.2" fill="url(#texClay)" opacity="0.65" />
        <line x1="319" y1="135.4" x2="371" y2="135.4" stroke="rgba(255,228,196,0.34)" strokeWidth="0.9" />
        <path d="M317 135.5 L346 135.5" stroke="rgba(255, 228, 168, 0.72)" strokeWidth="1.4" strokeLinecap="round" className="lamp-light" />
        {/* Under-rim shadow */}
        <path d="M321.2 143.7 L368.8 143.7 L368.4 145.5 L321.6 145.5 Z" fill="rgba(18, 8, 4, 0.5)" />

        {/* Rich soil bed with tiny emerald moss tufts */}
        <ellipse cx="345" cy="136.8" rx="25.5" ry="2.8" fill="#211610" />
        <ellipse cx="335" cy="136.8" rx="4.2" ry="1.1" fill="#3a6b48" opacity="0.72" />
        <ellipse cx="355" cy="136.6" rx="3.5" ry="0.95" fill="#447c52" opacity="0.65" />

        {/* Engraved antique-brass botanical specimen plaque */}
        <rect x="334.5" y="154.5" width="21" height="7.4" rx="1.6" fill="#231710" stroke="#dfb978" strokeWidth="0.75" />
        <circle cx="336.9" cy="158.2" r="0.65" fill="#f0d296" />
        <circle cx="353.1" cy="158.2" r="0.65" fill="#f0d296" />
        <line x1="339.5" y1="158.2" x2="350.5" y2="158.2" stroke="#f6dfa8" strokeWidth="0.85" opacity="0.88" />

        {waterKey > 0 && (
          <g key={`ripples-${waterKey}`} pointerEvents="none">
            <ellipse cx="345" cy="136.8" rx="18" ry="2.2" fill="none" stroke="#9fd8ec" strokeWidth="1.15" className="soil-ripple" />
            <ellipse cx="345" cy="136.8" rx="18" ry="2.2" fill="none" stroke="#9fd8ec" strokeWidth="0.9" className="soil-ripple soil-ripple-2" />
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
              fill="#a8e0f4"
              className="drop"
              style={{ animationDelay: `${i * 0.12}s` }}
            />
          ))}
        </g>
      )}
    </g>
  );
}

/** Double-framed gilded antique-brass & sapphire hover discovery callout */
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
          fill="#0a101c"
          fillOpacity="0.96"
          stroke="rgba(232, 196, 134, 0.66)"
          strokeWidth="0.95"
        />
        <line
          x1={-half + 5}
          y1={-9.5}
          x2={half - 5}
          y2={-9.5}
          stroke="rgba(255, 238, 200, 0.38)"
          strokeWidth="0.7"
        />
        <circle cx={-half + 4.5} cy={-1.5} r="0.85" fill="#e4be7e" opacity="0.82" />
        <circle cx={half - 4.5} cy={-1.5} r="0.85" fill="#e4be7e" opacity="0.82" />
        <path
          d={`M ${tx - 3.2} 7.5 L ${tx} 11 L ${tx + 3.2} 7.5 Z`}
          fill="#0a101c"
          stroke="rgba(232, 196, 134, 0.66)"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <line x1={tx - 2.8} y1={7.5} x2={tx + 2.8} y2={7.5} stroke="#0a101c" strokeWidth="1.2" />
        <text
          x={0}
          y={1.3}
          textAnchor="middle"
          fontSize="7.4"
          letterSpacing={isZh ? "0.65" : "0.45"}
          fill="#f8e8c8"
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

/** Flush-mounted antique-brass & midnight-sapphire enamel instrument bar */
function MiniNav() {
  const phase = useVoyage((s) => s.phase);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const label = phase === "focus" ? t.miniCruising : phase === "rest" ? t.miniRest : t.miniIdle;
  const labelFill = phase === "rest" ? "#9ce8dc" : phase === "focus" ? "#e2f0ff" : "#f2d8a4";
  const pipX = phase === "focus" ? 116 : phase === "rest" ? 80 : 98;
  const pipFill =
    phase === "rest" ? "#8be6d8" : phase === "focus" ? "var(--planet-accent, #77b2df)" : "#f2c87e";

  return (
    <g transform="translate(206 184)" opacity=".99" pointerEvents="none">
      <rect x="-0.8" y="-0.6" width="189.6" height="21.4" rx="5" fill="#04080d" opacity="0.82" />
      <rect width="188" height="20" rx="4.5" fill="url(#plaqueBrass)" stroke="rgba(238, 202, 140, 0.54)" strokeWidth="0.9" />
      <rect x="2.2" y="2.2" width="183.6" height="15.6" rx="3" fill="#08101c" stroke="rgba(224, 186, 126, 0.28)" strokeWidth="0.65" />
      <line x1="8" y1="0.8" x2="180" y2="0.8" stroke="rgba(255, 240, 204, 0.44)" strokeWidth="0.8" />
      {/* Burnished brass rivets */}
      <circle cx="7" cy="10" r="1.3" fill="#3a2a16" stroke="#e4be7c" strokeWidth="0.55" />
      <circle cx="181" cy="10" r="1.3" fill="#3a2a16" stroke="#e4be7c" strokeWidth="0.55" />

      {/* Active jewel crystal + engraved status readout */}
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

      {/* Calibrated gold Vernier bearing track */}
      <line x1="62" y1="10" x2="138" y2="10" stroke="rgba(228, 192, 134, 0.3)" strokeWidth="0.8" />
      {VERNIER_TICKS.map((tx, i) => (
        <line
          key={tx}
          x1={tx}
          y1={i === 4 ? 6.2 : 7.6}
          x2={tx}
          y2={i === 4 ? 13.8 : 12.4}
          stroke={i === 4 ? "rgba(248, 218, 158, 0.78)" : "rgba(224, 186, 126, 0.3)"}
          strokeWidth={i === 4 ? "0.95" : "0.65"}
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

      {/* Trio of jewel-toned bridge pilot indicators */}
      <circle cx="151" cy="10" r="1.65" fill="#6ae0c8" className="led" />
      <circle cx="159.5" cy="10" r="1.65" fill="#f4be6a" className="led led2" />
      <circle cx="168" cy="10" r="1.65" style={{ fill: "var(--planet-accent, #8ab6f2)" }} className="led led3" />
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
  const textures = useMemo(() => getCockpitTextures(), []);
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
        {/* ============ One-Time Baked Static Artisanal Micro-Textures (2x HiDPI Density, 0 Filters, 0 rAF) ============ */}
        <pattern id="texWalnut" width="64" height="32" patternUnits="userSpaceOnUse">
          {textures.walnutGrain ? (
            <image href={textures.walnutGrain} width="64" height="32" preserveAspectRatio="none" />
          ) : (
            <path d="M0 7Q32 4 64 7M0 19Q32 22 64 19M0 28Q32 26 64 28" stroke="rgba(248,202,140,0.08)" strokeWidth="0.6" fill="none" />
          )}
        </pattern>
        <pattern id="texLeather" width="24" height="24" patternUnits="userSpaceOnUse">
          {textures.pebbleLeather ? (
            <image href={textures.pebbleLeather} width="24" height="24" preserveAspectRatio="none" />
          ) : (
            <circle cx="4" cy="4" r="0.6" fill="rgba(220,245,235,0.05)" />
          )}
        </pattern>
        <pattern id="texClay" width="32" height="32" patternUnits="userSpaceOnUse">
          {textures.matteClay ? (
            <image href={textures.matteClay} width="32" height="32" preserveAspectRatio="none" />
          ) : (
            <circle cx="5" cy="5" r="0.5" fill="rgba(255,235,210,0.05)" />
          )}
        </pattern>
        {/* Woven champagne-gold & espresso acoustic silk diamond grille cloth */}
        <pattern id="texGoldWeave" width="6.4" height="6.4" patternUnits="userSpaceOnUse">
          <rect width="6.4" height="6.4" fill="#18120c" fillOpacity="0.45" />
          <path d="M3.2 0 L6.4 3.2 L3.2 6.4 L0 3.2 Z" fill="none" stroke="rgba(218, 180, 114, 0.34)" strokeWidth="0.65" />
          <circle cx="3.2" cy="3.2" r="0.6" fill="rgba(246, 214, 152, 0.28)" />
        </pattern>
        <clipPath id="lampConeClip">
          <rect x="145" y="89.5" width="236" height="116" />
        </clipPath>
        {/* Curved beveled crystal canopy edge clip (transparent to live SpaceCanvas stars!) */}
        <clipPath id="glassBevelClip">
          <path d="M -700 3 Q 300 21 1300 3 L 1300 8.8 Q 300 26.8 -700 8.8 Z" />
        </clipPath>
        {/* Spotless smoked-sapphire observatory glass bulkhead below the beveled rim */}
        <clipPath id="smokedGlassClip">
          <path d="M -700 8.8 Q 300 26.8 1300 8.8 L 1300 148 L -700 148 Z" />
        </clipPath>

        {/* ============ Optical Curved Crystal & Smoked-Sapphire Observatory Glass Palette (0 Filters, 0 Blur) ============ */}
        {/* Crisp top Fresnel icy-white/cyan specular edge */}
        <linearGradient id="glassEdgeTop" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a8deff" stopOpacity="0.06" />
          <stop offset="0.22" stopColor="#ccecff" stopOpacity="0.34" />
          <stop offset="0.46" stopColor="#f2fbff" stopOpacity="0.72" />
          <stop offset="0.54" stopColor="#e4f6ff" stopOpacity="0.66" />
          <stop offset="0.78" stopColor="#ccecff" stopOpacity="0.34" />
          <stop offset="1" stopColor="#a8deff" stopOpacity="0.06" />
        </linearGradient>
        {/* Classic optical plate-glass turquoise-cyan sub-surface refraction hairline */}
        <linearGradient id="glassRefractCyan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#66d8e8" stopOpacity="0.04" />
          <stop offset="0.28" stopColor="#7ee6f2" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#a4f4fc" stopOpacity="0.46" />
          <stop offset="0.72" stopColor="#7ee6f2" stopOpacity="0.28" />
          <stop offset="1" stopColor="#66d8e8" stopOpacity="0.04" />
        </linearGradient>
        {/* Lower total-internal-reflection caustic edge (cool starlight & warm lamp bounce) */}
        <linearGradient id="glassEdgeBottom" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#88c6f2" stopOpacity="0.05" />
          <stop offset="0.26" stopColor="#a8d8f8" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#d6efff" stopOpacity="0.42" />
          <stop offset="0.74" stopColor="#a8d8f8" stopOpacity="0.22" />
          <stop offset="1" stopColor="#88c6f2" stopOpacity="0.05" />
        </linearGradient>
        <linearGradient id="glassCausticWarm" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffd892" stopOpacity="0" />
          <stop offset="0.28" stopColor="#ffdc9c" stopOpacity="0.22" />
          <stop offset="0.46" stopColor="#fff2cc" stopOpacity="0.62" />
          <stop offset="0.64" stopColor="#a6f2d8" stopOpacity="0.24" />
          <stop offset="1" stopColor="#a6f2d8" stopOpacity="0" />
        </linearGradient>
        {/* Crisp slanted double-pane specular reflection ribbons across the smoked glass */}
        <linearGradient id="glassSheenWhite" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eefaff" stopOpacity="0.16" />
          <stop offset="0.38" stopColor="#c4e6ff" stopOpacity="0.065" />
          <stop offset="0.82" stopColor="#94ccff" stopOpacity="0.015" />
          <stop offset="1" stopColor="#94ccff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="glassSheenSharp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.26" />
          <stop offset="0.3" stopColor="#d4f0ff" stopOpacity="0.09" />
          <stop offset="0.7" stopColor="#a8dcff" stopOpacity="0.02" />
          <stop offset="1" stopColor="#a8dcff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="glassSheenWarm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe8b8" stopOpacity="0.15" />
          <stop offset="0.42" stopColor="#8ee8c8" stopOpacity="0.055" />
          <stop offset="0.85" stopColor="#8ee8c8" stopOpacity="0.01" />
          <stop offset="1" stopColor="#8ee8c8" stopOpacity="0" />
        </linearGradient>
        {/* Spotless glossy smoked-sapphire interior glass gradient (zero gritty clay noise) */}
        <linearGradient id="bulkheadSapphire" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a162b" />
          <stop offset="0.14" stopColor="#0d1c36" />
          <stop offset="0.48" stopColor="#091326" />
          <stop offset="0.82" stopColor="#060d1b" />
          <stop offset="1" stopColor="#050914" />
        </linearGradient>
        {/* Subtle crisp specular band along the very top of the smoked glass interior */}
        <linearGradient id="smokedTopSheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b4e2ff" stopOpacity="0.13" />
          <stop offset="0.22" stopColor="#6eb4e8" stopOpacity="0.04" />
          <stop offset="1" stopColor="#6eb4e8" stopOpacity="0" />
        </linearGradient>
        {/* Vertical fade gradients for laminated celestial arcs & polished glass mullions */}
        <linearGradient id="chartFade" x1="0" y1="22" x2="0" y2="144" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#a8d8f8" stopOpacity="0.04" />
          <stop offset="0.28" stopColor="#d8c89e" stopOpacity="0.22" />
          <stop offset="0.72" stopColor="#e4be7e" stopOpacity="0.24" />
          <stop offset="1" stopColor="#e4be7e" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id="mullionGlassFade" x1="0" y1="12" x2="0" y2="146" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c4e8ff" stopOpacity="0.22" />
          <stop offset="0.28" stopColor="#8ec2e8" stopOpacity="0.1" />
          <stop offset="1" stopColor="#8ec2e8" stopOpacity="0.04" />
        </linearGradient>

        {/* Warm golden-emerald lamp reflection inside the smoked glass behind the lamp */}
        <radialGradient id="coveLampGlow" cx="0.5" cy="0.55" r="0.5">
          <stop offset="0" stopColor="#ffd892" stopOpacity="0.24" />
          <stop offset="0.42" stopColor="#60c8a4" stopOpacity="0.075" />
          <stop offset="1" stopColor="#60c8a4" stopOpacity="0" />
        </radialGradient>
        {/* Cool cyan-blue starlight mirror wash inside the smoked glass when lamp is off */}
        <radialGradient id="portholeBulkheadGlow" cx="0.5" cy="0.4" r="0.55">
          <stop offset="0" stopColor="#94d4ff" stopOpacity="0.16" />
          <stop offset="0.5" stopColor="#4c92d4" stopOpacity="0.055" />
          <stop offset="1" stopColor="#4c92d4" stopOpacity="0" />
        </radialGradient>

        {/* Hand-rubbed warm honey-walnut wood desk countertop */}
        <linearGradient id="walnutDeck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5c3c22" />
          <stop offset="0.12" stopColor="#482d18" />
          <stop offset="0.5" stopColor="#311e10" />
          <stop offset="0.88" stopColor="#1e1209" />
          <stop offset="1" stopColor="#140c06" />
        </linearGradient>

        {/* Burnished champagne-brass inlaid rail */}
        <linearGradient id="brassRail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a5b32" stopOpacity="0.62" />
          <stop offset="0.24" stopColor="#c49a58" stopOpacity="0.88" />
          <stop offset="0.48" stopColor="#fae0a6" stopOpacity="0.98" />
          <stop offset="0.76" stopColor="#c49a58" stopOpacity="0.88" />
          <stop offset="1" stopColor="#7a5b32" stopOpacity="0.62" />
        </linearGradient>
        <linearGradient id="brassRailWarm" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffd07c" stopOpacity="0" />
          <stop offset="0.3" stopColor="#ffe09e" stopOpacity="0.68" />
          <stop offset="0.5" stopColor="#fff4d2" stopOpacity="0.96" />
          <stop offset="0.7" stopColor="#ffe09e" stopOpacity="0.68" />
          <stop offset="1" stopColor="#ffd07c" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="plaqueBrass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4c3a22" />
          <stop offset="0.5" stopColor="#2a2013" />
          <stop offset="1" stopColor="#17110a" />
        </linearGradient>

        {/* Deep library emerald-teal pebbled leather desk blotter */}
        <linearGradient id="emeraldBlotter" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#123034" />
          <stop offset="0.48" stopColor="#0c2226" />
          <stop offset="1" stopColor="#071518" />
        </linearGradient>

        {/* Soft directional & contact shadows (zero SVG blur filter) */}
        <radialGradient id="dirShadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#020508" stopOpacity="0.74" />
          <stop offset="0.56" stopColor="#03070b" stopOpacity="0.4" />
          <stop offset="1" stopColor="#03070b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="contactShadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#010305" stopOpacity="0.9" />
          <stop offset="0.66" stopColor="#020508" stopOpacity="0.54" />
          <stop offset="1" stopColor="#020508" stopOpacity="0" />
        </radialGradient>

        {/* ============ 1. Heirloom Burl-Mahogany & Brass Radio Gradients ============ */}
        <linearGradient id="radioBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6c4529" />
          <stop offset="0.48" stopColor="#4b2e1b" />
          <stop offset="1" stopColor="#2b190e" />
        </linearGradient>
        <linearGradient id="radioWarmSide" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffd080" stopOpacity="0.38" />
          <stop offset="0.48" stopColor="#e8a652" stopOpacity="0.12" />
          <stop offset="1" stopColor="#e8a652" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="dialGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#483518" />
          <stop offset="0.48" stopColor="#7c5c26" />
          <stop offset="1" stopColor="#2e2210" />
        </linearGradient>
        <radialGradient id="dialCathode" cx="0.5" cy="0.48" r="0.65">
          <stop offset="0" stopColor="#ffe096" stopOpacity="0.62" />
          <stop offset="0.58" stopColor="#e2a44a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#7a541e" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="knobBrass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#caa060" />
          <stop offset="0.45" stopColor="#7a5c32" />
          <stop offset="1" stopColor="#3c2b16" />
        </linearGradient>

        {/* ============ 2. Luminous Emerald Stained-Glass & Brass Banker's Lamp ============ */}
        {/* Lamp ON: Transilluminated jade-emerald & sunlight Tiffany glass! */}
        <radialGradient id="emeraldShadeLit" cx="0.5" cy="0.88" r="0.82" fx="0.5" fy="0.92">
          <stop offset="0" stopColor="#fff4be" />
          <stop offset="0.26" stopColor="#7de6b4" />
          <stop offset="0.58" stopColor="#2aa27a" />
          <stop offset="0.88" stopColor="#145848" />
          <stop offset="1" stopColor="#0d3c34" />
        </radialGradient>
        {/* Lamp OFF: Deep moonlit malachite stained glass */}
        <linearGradient id="emeraldShadeDark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#225858" />
          <stop offset="0.46" stopColor="#143a3c" />
          <stop offset="1" stopColor="#0a1f24" />
        </linearGradient>
        <linearGradient id="lampBaseBrass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d4ae6a" />
          <stop offset="0.38" stopColor="#94713c" />
          <stop offset="0.78" stopColor="#5e4422" />
          <stop offset="1" stopColor="#3a2914" />
        </linearGradient>
        <linearGradient id="lampInteriorGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff4cc" stopOpacity="0.96" />
          <stop offset="0.65" stopColor="#f0bd66" stopOpacity="0.82" />
          <stop offset="1" stopColor="#b07b32" stopOpacity="0.45" />
        </linearGradient>
        {/* Silky feathered volumetric beam (zero harsh edges, zero SVG blur filter) */}
        <radialGradient id="coneOuter" cx="0.5" cy="0.22" r="0.52" fx="0.5" fy="0.16">
          <stop offset="0" stopColor="#ffe19e" stopOpacity="0.36" />
          <stop offset="0.38" stopColor="#ffca78" stopOpacity="0.17" />
          <stop offset="0.72" stopColor="#ffba5c" stopOpacity="0.05" />
          <stop offset="1" stopColor="#ffba5c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="coneCore" cx="0.5" cy="0.18" r="0.5" fx="0.5" fy="0.12">
          <stop offset="0" stopColor="#fff2c8" stopOpacity="0.48" />
          <stop offset="0.42" stopColor="#ffd58e" stopOpacity="0.2" />
          <stop offset="0.78" stopColor="#ffcb7a" stopOpacity="0.035" />
          <stop offset="1" stopColor="#ffcb7a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="bulb">
          <stop offset="0" stopColor="#fffdf2" />
          <stop offset="0.3" stopColor="#ffe6aa" stopOpacity="0.9" />
          <stop offset="0.62" stopColor="#6be0b2" stopOpacity="0.26" />
          <stop offset="1" stopColor="#ffbf7a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="deskGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd892" stopOpacity="0.52" />
          <stop offset="0.42" stopColor="#ffbd62" stopOpacity="0.21" />
          <stop offset="0.75" stopColor="#e89c46" stopOpacity="0.06" />
          <stop offset="1" stopColor="#ffc07a" stopOpacity="0" />
        </radialGradient>

        {/* ============ 3. Kiln Terracotta & Cobalt-Glazed Planter Gradients ============ */}
        <linearGradient id="pot" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c97b58" />
          <stop offset="0.36" stopColor="#a45f42" />
          <stop offset="0.8" stopColor="#6e3d2a" />
          <stop offset="1" stopColor="#462519" />
        </linearGradient>
        <linearGradient id="potCobaltBand" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#28588e" />
          <stop offset="0.45" stopColor="#1b3e6a" />
          <stop offset="1" stopColor="#102542" />
        </linearGradient>
        <linearGradient id="potWarmBounce" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffd082" stopOpacity="0.48" />
          <stop offset="0.55" stopColor="#eea854" stopOpacity="0.16" />
          <stop offset="1" stopColor="#eea854" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="potRim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d48864" />
          <stop offset="0.48" stopColor="#a86346" />
          <stop offset="1" stopColor="#633726" />
        </linearGradient>
        <linearGradient id="leafA" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2d7652" />
          <stop offset="0.6" stopColor="#4ea66e" />
          <stop offset="1" stopColor="#8ed482" />
        </linearGradient>
        <linearGradient id="leafB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#226146" />
          <stop offset="0.6" stopColor="#3c8d62" />
          <stop offset="1" stopColor="#72be7e" />
        </linearGradient>
        <radialGradient id="bloomGlow">
          <stop offset="0" stopColor="#ffe4a4" stopOpacity=".68" />
          <stop offset="1" stopColor="#f5dca8" stopOpacity="0" />
        </radialGradient>

        {/* ============ 4. Ivory & Gold-Leaf Celestial Porcelain Mug Gradients ============ */}
        <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fbf4e6" />
          <stop offset="0.38" stopColor="#e5d7c2" />
          <stop offset="0.78" stopColor="#b8aa95" />
          <stop offset="1" stopColor="#7c7163" />
        </linearGradient>
        <linearGradient id="cupWarmBounce" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffd488" stopOpacity="0.52" />
          <stop offset="0.5" stopColor="#f2b868" stopOpacity="0.18" />
          <stop offset="1" stopColor="#f2b868" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="saucerPorcelain" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#dcd0bc" />
          <stop offset="0.5" stopColor="#b0a28e" />
          <stop offset="1" stopColor="#6f6558" />
        </linearGradient>

        {/* ============ 5. Burgundy-Crimson & Gold Captain's Grimoire Gradients ============ */}
        <linearGradient id="journalCover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6e2932" />
          <stop offset="0.52" stopColor="#4c1b22" />
          <stop offset="1" stopColor="#2b0e13" />
        </linearGradient>
        <linearGradient id="journalPage" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2e4c4" />
          <stop offset="0.65" stopColor="#d4be92" />
          <stop offset="1" stopColor="#a69066" />
        </linearGradient>

        {/* Hover focus halo (zero idle animation) */}
        <radialGradient id="hintGlow">
          <stop offset="0" stopColor="#ffe09e" stopOpacity=".24" />
          <stop offset="0.58" stopColor="#6ae0c4" stopOpacity=".08" />
          <stop offset="1" stopColor="#6ae0c4" stopOpacity="0" />
        </radialGradient>

        {/* Vivid rainbow prismatic refraction fan cast by Nebula Prism when lamp is ON! */}
        <linearGradient id="prismRainbow" x1="0" y1="0.2" x2="1" y2="0.8">
          <stop offset="0" stopColor="#ff9e68" stopOpacity="0.52" />
          <stop offset="0.24" stopColor="#ffe27a" stopOpacity="0.48" />
          <stop offset="0.48" stopColor="#6af0b8" stopOpacity="0.44" />
          <stop offset="0.72" stopColor="#72c6ff" stopOpacity="0.34" />
          <stop offset="0.9" stopColor="#c494ff" stopOpacity="0.2" />
          <stop offset="1" stopColor="#c494ff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* ============ LAYER 1: Luminous Celestial Observatory Cabin Architecture ============ */}
      <g pointerEvents="none">
        {/* 1. Spotless Glossy Smoked-Sapphire Observatory Glass Bulkhead (strictly clipped below crystal bevel) */}
        <g clipPath="url(#smokedGlassClip)">
          <rect x="-700" y="8" width="2000" height="140" fill="url(#bulkheadSapphire)" />
          {/* Smooth optical top internal reflection band along the underside of the crystal rim */}
          <rect x="-700" y="8" width="2000" height="44" fill="url(#smokedTopSheen)" />

          {/* Crisp double-pane slanted optical glass reflections (signature specular sheen of real curved glass) */}
          <g>
            <polygon points="-240,6 -110,6 -200,148 -330,148" fill="url(#glassSheenWhite)" />
            <polygon points="-92,6 -74,6 -164,148 -182,148" fill="url(#glassSheenSharp)" />
            <polygon points="84,6 220,6 130,148 -6,148" fill="url(#glassSheenWhite)" />
            <polygon points="234,6 250,6 160,148 144,148" fill="url(#glassSheenSharp)" />
            <polygon points="180,6 320,6 230,148 90,148" fill="url(#glassSheenWarm)" className="lamp-light" />
            <polygon points="468,6 592,6 502,148 378,148" fill="url(#glassSheenWhite)" />
            <polygon points="606,6 620,6 530,148 516,148" fill="url(#glassSheenSharp)" />
            <polygon points="780,6 910,6 820,148 690,148" fill="url(#glassSheenWhite)" />
          </g>

          {/* Subtle laminated celestial meridian & ecliptic arcs suspended inside the smoked glass */}
          <g fill="none" stroke="url(#chartFade)">
            <ellipse cx="300" cy="144" rx="220" ry="102" strokeWidth="0.65" />
            <ellipse cx="300" cy="144" rx="340" ry="118" strokeWidth="0.52" strokeDasharray="3 4" />
            <ellipse cx="300" cy="144" rx="480" ry="128" strokeWidth="0.48" />
            <path d="M -180 84 Q 300 36 780 84" strokeWidth="0.52" strokeDasharray="2 3" />
            <line x1="300" y1="26" x2="300" y2="142" strokeWidth="0.48" strokeDasharray="2 3" />
          </g>
          {/* Tiny star-chart micro-points etched inside the laminated glass */}
          <g opacity="0.32" fill="#e6f4ff">
            {BULKHEAD_STARS.map((st) => (
              <circle key={`${st.x}-${st.y}`} cx={st.x} cy={st.y} r={st.r} />
            ))}
          </g>

          {/* Warm golden-emerald lamp reflection inside the smoked glass */}
          <ellipse cx="266" cy="96" rx="280" ry="74" fill="url(#coveLampGlow)" className="lamp-light" />
          {/* Cool starry reflection inside the smoked glass when lamp is off */}
          <ellipse cx="300" cy="68" rx="420" ry="58" fill="url(#portholeBulkheadGlow)" className="lamp-ambient" />

          {/* Sleek polished optical glass mullion joints (subtle dark refraction groove + icy specular edge) */}
          {[-320, -184, 10, 590, 784, 920].map((sx) => (
            <g key={sx}>
              <line x1={sx} y1="10" x2={sx} y2="146" stroke="rgba(2, 6, 14, 0.52)" strokeWidth="1.2" />
              <line x1={sx + 1.2} y1="10" x2={sx + 1.2} y2="146" stroke="url(#mullionGlassFade)" strokeWidth="0.85" />
            </g>
          ))}
        </g>

        {/* 2. Translucent Curved Beveled Optical Crystal Canopy Rim (Live SpaceCanvas Stars Glimmer Through!) */}
        <g clipPath="url(#glassBevelClip)">
          {/* Curve-following uniform translucent crystal bevel body (upper clear ice -> lower smoked cyan-sapphire) */}
          <path d="M -700 5.9 Q 300 23.9 1300 5.9" fill="none" stroke="rgba(164, 224, 255, 0.13)" strokeWidth="6" />
          <path d="M -700 4.3 Q 300 22.3 1300 4.3" fill="none" stroke="rgba(220, 246, 255, 0.16)" strokeWidth="2.2" />
          <path d="M -700 7.5 Q 300 25.5 1300 7.5" fill="none" stroke="rgba(12, 36, 68, 0.56)" strokeWidth="2.8" />
          {/* Crisp slanted crystalline specular glints dancing along the thick beveled glass edge */}
          <polygon points="-140,2 -98,2 -118,28 -160,28" fill="#e8f8ff" opacity="0.18" />
          <polygon points="78,2 114,2 94,28 58,28" fill="#ffffff" opacity="0.24" />
          <polygon points="122,2 134,2 114,28 102,28" fill="#ffffff" opacity="0.34" />
          <polygon points="246,2 288,2 268,28 226,28" fill="#fff4d6" opacity="0.28" className="lamp-light" />
          <polygon points="246,2 288,2 268,28 226,28" fill="#dff6ff" opacity="0.22" className="lamp-ambient" />
          <polygon points="452,2 496,2 476,28 432,28" fill="#e8f8ff" opacity="0.22" />
          <polygon points="504,2 514,2 494,28 484,28" fill="#ffffff" opacity="0.32" />
          <polygon points="710,2 752,2 732,28 690,28" fill="#e8f8ff" opacity="0.16" />
        </g>
        {/* Top Fresnel icy-white/cyan beveled glass catchlight */}
        <path d="M -700 3 Q 300 21 1300 3" fill="none" stroke="url(#glassEdgeTop)" strokeWidth="1.05" />
        {/* Classic optical plate-glass turquoise-cyan sub-surface refraction hairline */}
        <path d="M -700 4 Q 300 22 1300 4" fill="none" stroke="url(#glassRefractCyan)" strokeWidth="0.6" />
        {/* Bottom bevel total-internal-reflection caustic edge (exact curve alignment!) */}
        <path d="M -700 8.8 Q 300 26.8 1300 8.8" fill="none" stroke="url(#glassEdgeBottom)" strokeWidth="0.85" />
        <path d="M -700 8.8 Q 300 26.8 1300 8.8" fill="none" stroke="url(#glassCausticWarm)" strokeWidth="1.15" className="lamp-light" />

        {/* Faceted Cut-Crystal Zenith Prism Diamond inlaid cleanly inside the glass bevel (zero dark dot!) */}
        <g transform="translate(300 14.9)">
          <polygon points="0,-2.6 4.4,0 0,2.6 -4.4,0" fill="#a8e6ff" fillOpacity="0.22" stroke="#e4f6ff" strokeOpacity="0.58" strokeWidth="0.45" />
          <polygon points="0,-2.6 4.4,0 0,0" fill="#ffffff" fillOpacity="0.44" />
          <polygon points="0,-2.6 -4.4,0 0,0" fill="#8ce8f6" fillOpacity="0.34" />
          <polygon points="0,2.6 4.4,0 0,0" fill="#ffdf9e" fillOpacity="0.36" className="lamp-light" />
          <path d="M 0 -2.1 L 0.55 -0.55 L 2.1 0 L 0.55 0.55 L 0 2.1 L -0.55 0.55 L -2.1 0 L -0.55 -0.55 Z" fill="#ffffff" opacity="0.92" />
        </g>

        {/* Rare phenomenon Starlight Aura refracting softly through the curved crystal bevel (0 rAF, pure CSS var) */}
        {starlightAuraId && (
          <path
            d="M -700 3.4 Q 300 21.4 1300 3.4"
            fill="none"
            className="cockpit-aura-rail"
            strokeWidth="1.8"
          />
        )}

        {/* Horizontal glass-to-walnut sill trim */}
        <line x1="-700" y1="138" x2="1300" y2="138" stroke="rgba(168, 214, 245, 0.14)" strokeWidth="0.85" />
        <rect x="-700" y="143" width="2000" height="5.5" fill="#05060b" opacity="0.92" />

        {/* 4. Rich Hand-Rubbed Honey-Walnut Wood Desk Countertop (Baked Flowing Wood Grain!) */}
        <rect x="-700" y="148" width="2000" height="64" fill="url(#walnutDeck)" pointerEvents={interactive ? "auto" : "none"} />
        <rect x="-700" y="148" width="2000" height="64" fill="url(#texWalnut)" opacity="0.86" />

        {/* Gleaming double-channel champagne-brass inlay rail along back edge of walnut desk */}
        <line x1="-700" y1="148.8" x2="1300" y2="148.8" stroke="url(#brassRail)" strokeWidth="2.1" />
        <line x1="60" y1="148.8" x2="480" y2="148.8" stroke="url(#brassRailWarm)" strokeWidth="2.2" className="lamp-light" />
        <line x1="-700" y1="151.1" x2="1300" y2="151.1" stroke="rgba(0,0,0,0.74)" strokeWidth="1.15" />
        <line x1="-700" y1="152.5" x2="1300" y2="152.5" stroke="rgba(244,210,150,0.32)" strokeWidth="0.8" />

        {/* Front burnished bronze-trimmed walnut chamfer edge */}
        <line x1="-700" y1="208.6" x2="1300" y2="208.6" stroke="rgba(232,194,136,0.28)" strokeWidth="1.2" />

        {/* 5. Right-Wing Gilded Brass & Mother-of-Pearl Celestial Compass Marquetry */}
        <g transform="translate(690 179)" opacity="0.64">
          <ellipse rx="56" ry="18" fill="none" stroke="rgba(236,202,142,0.44)" strokeWidth="0.95" />
          <ellipse rx="46" ry="14.5" fill="none" stroke="rgba(236,202,142,0.28)" strokeWidth="0.7" strokeDasharray="2 3" />
          <ellipse rx="24" ry="7.6" fill="none" stroke="rgba(246,216,158,0.42)" strokeWidth="0.85" />
          <line x1="-64" y1="0" x2="64" y2="0" stroke="rgba(236,202,142,0.32)" strokeWidth="0.75" />
          <line x1="0" y1="-21" x2="0" y2="21" stroke="rgba(236,202,142,0.32)" strokeWidth="0.75" />
          <line x1="-38" y1="-12" x2="38" y2="12" stroke="rgba(236,202,142,0.2)" strokeWidth="0.65" />
          <line x1="-38" y1="12" x2="38" y2="-12" stroke="rgba(236,202,142,0.2)" strokeWidth="0.65" />
          <path d="M 0 -13 L 3.8 -1.6 L 20 0 L 3.8 1.6 L 0 13 L -3.8 1.6 L -20 0 L -3.8 -1.6 Z" fill="rgba(248,220,164,0.48)" />
          <circle r="2.4" fill="#fff2d2" opacity="0.78" />
        </g>

        {/* 6. Deep Library Emerald-Teal Pebbled Leather Desk Blotter with Gold-Tooled Corner Filigree */}
        <rect x="11.5" y="156.5" width="577" height="50" rx="9.5" fill="#04080a" opacity="0.7" transform="translate(0 2)" />
        <rect
          x="12"
          y="157"
          width="576"
          height="49"
          rx="9"
          fill="url(#emeraldBlotter)"
          stroke="rgba(228, 192, 132, 0.48)"
          strokeWidth="1.05"
        />
        {/* Baked Voronoi pebbled leather grain overlay */}
        <rect x="12.5" y="157.5" width="575" height="48" rx="8.5" fill="url(#texLeather)" opacity="0.88" />
        {/* Top burnished edge catchlight + warm lamp specular */}
        <line x1="24" y1="158" x2="576" y2="158" stroke="rgba(246, 224, 180, 0.28)" strokeWidth="0.85" />
        <line x1="120" y1="158" x2="430" y2="158" stroke="url(#brassRailWarm)" strokeWidth="1.35" className="lamp-light" />
        {/* Delicate gold-tooled stitched border */}
        <rect
          x="16.5"
          y="161.2"
          width="567"
          height="40.6"
          rx="6"
          fill="none"
          stroke="rgba(236, 200, 138, 0.22)"
          strokeWidth="0.75"
          strokeDasharray="3.2 2.8"
        />
        {/* Ornate antique-brass corner filigree brackets & rivets */}
        <path d="M 14 168 L 14 160 Q 14 158 16.5 158 L 28 158" fill="none" stroke="rgba(240, 206, 146, 0.62)" strokeWidth="1.35" />
        <path d="M 586 168 L 586 160 Q 586 158 583.5 158 L 572 158" fill="none" stroke="rgba(240, 206, 146, 0.62)" strokeWidth="1.35" />
        <path d="M 14 195 L 14 203 Q 14 205 16.5 205 L 28 205" fill="none" stroke="rgba(240, 206, 146, 0.52)" strokeWidth="1.35" />
        <path d="M 586 195 L 586 203 Q 586 205 583.5 205 L 572 205" fill="none" stroke="rgba(240, 206, 146, 0.52)" strokeWidth="1.35" />
        {[22, 578].map((rx) => (
          <g key={rx}>
            <circle cx={rx} cy="166.5" r="1.7" fill="#3a2a16" stroke="rgba(242,208,148,0.68)" strokeWidth="0.6" />
            <circle cx={rx} cy="197.5" r="1.7" fill="#3a2a16" stroke="rgba(242,208,148,0.6)" strokeWidth="0.6" />
          </g>
        ))}
      </g>

      {/* Rich warm golden lamp pool washing over the honey-walnut desk & emerald leather blotter */}
      <ellipse cx="268" cy="172" rx="260" ry="38" fill="url(#deskGlow)" className="lamp-breath lamp-light" pointerEvents="none" />

      {/* ============ LAYER 2 & 3: 5 Jewel-Crafted Clickable Props + Keepsakes ============ */}
      <g transform="translate(8 0)">
        {/* ============ 1. Heirloom Burl-Mahogany, Gold-Weave & Magic-Eye Radio ============ */}
        <g {...objProps(t.radioAria, onRadio)}>
          <rect x="26" y="76" width="172" height="102" rx="14" fill="transparent" className="hit" />
          {interactive && <ellipse cx="110" cy="136" rx="104" ry="62" className="hint" />}

          {/* Dual-state grounding shadows: warm directional shadow cast LEFT away from lamp + tight contact AO */}
          <ellipse cx="84" cy="176.5" rx="92" ry="7.2" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
          <ellipse cx="110" cy="176.2" rx="88" ry="6.2" fill="url(#dirShadow)" className="lamp-ambient" pointerEvents="none" />
          <ellipse cx="110" cy="175.4" rx="84" ry="4.5" fill="url(#contactShadow)" pointerEvents="none" />

          {/* Telescoping gleaming antique-brass whip antenna + star-bead tip */}
          <line x1="160" y1="88" x2="176" y2="62.5" stroke="#b69056" strokeWidth="2.1" strokeLinecap="round" />
          <line x1="176" y1="62.5" x2="189" y2="42" stroke="#cfa86a" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="189" y1="42" x2="198" y2="28" stroke="#e8c88c" strokeWidth="1.05" strokeLinecap="round" />
          <line x1="161" y1="87.5" x2="198.6" y2="28.5" stroke="rgba(255, 234, 180, 0.65)" strokeWidth="0.85" strokeLinecap="round" className="lamp-light" />
          <rect x="155" y="82.8" width="10" height="4.4" rx="1.4" fill="#8f6d3a" stroke="#e4be7e" strokeWidth="0.6" />
          <circle cx="198" cy="28" r="2.8" fill="#f6dca0" stroke="#7d5c2c" strokeWidth="0.6" />
          {radioPlaying && (
            <circle cx="198" cy="28" r="6" fill="rgba(122, 240, 206, 0.24)" className="led" pointerEvents="none" />
          )}

          {/* Lacquered burl-mahogany wood cabinet with baked flowing wood grain */}
          <rect x="30" y="86" width="160" height="86" rx="11.5" fill="url(#radioBody)" stroke="#c89e5e" strokeWidth="1.15" />
          <rect x="30.5" y="86.5" width="159" height="85" rx="11" fill="url(#texWalnut)" opacity="0.85" />
          {/* Inner burnished brass inlay bezel */}
          <rect x="34.5" y="90.5" width="151" height="77" rx="8" fill="none" stroke="rgba(20, 10, 4, 0.6)" strokeWidth="1.15" />
          <rect x="35.4" y="91.4" width="149.2" height="75.2" rx="7.2" fill="none" stroke="rgba(244, 210, 150, 0.26)" strokeWidth="0.75" />
          {/* Top gleaming brass trim bar */}
          <line x1="40" y1="87.2" x2="180" y2="87.2" stroke="rgba(255, 232, 184, 0.56)" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="44" y1="87.2" x2="176" y2="87.2" stroke="rgba(164, 214, 255, 0.38)" strokeWidth="1.15" strokeLinecap="round" className="lamp-ambient" />

          {/* Lamp-facing RIGHT flank warm golden bounce & specular rim */}
          <path d="M158 86.5 L179 86.5 Q189.5 86.5 189.5 97 L189.5 161 Q189.5 171.5 179 171.5 L158 171.5 Z" fill="url(#radioWarmSide)" className="lamp-light" />
          <path d="M174 87.2 L180 87.2 Q188.6 87.5 188.6 96 L188.6 163 Q188.6 169 183 170.5" fill="none" stroke="rgba(255, 228, 168, 0.78)" strokeWidth="1.65" strokeLinecap="round" className="lamp-light" />
          <rect x="30" y="86" width="160" height="86" rx="11.5" fill="none" stroke="rgba(255, 234, 186, 0.62)" strokeWidth="1.2" className="obj-hover-rim" />

          {/* Woven Champagne-Gold Silk Speaker Grille with Glowing Warm Vacuum-Tube VU Bars */}
          <rect x="42" y="101.5" width="62" height="58.5" rx="6" fill="#130d08" stroke="#b68e50" strokeWidth="1" />
          {radioPlaying && (
            <g className="radio-vu" pointerEvents="none" opacity="0.86">
              {[0, 1, 2, 3, 4].map((bi) => (
                <rect
                  key={bi}
                  x={50.5 + bi * 10}
                  y={120}
                  width="4.5"
                  height="26"
                  rx="2"
                  fill="rgba(255, 200, 114, 0.64)"
                  className={`radio-vu-bar vu-${bi}`}
                />
              ))}
            </g>
          )}
          <rect x="43" y="102.5" width="60" height="56.5" rx="5" fill="url(#texGoldWeave)" />
          {/* Decorative center brass speaker medallion cross-bar */}
          <line x1="43" y1="130.8" x2="103" y2="130.8" stroke="rgba(226, 188, 124, 0.45)" strokeWidth="0.9" />
          <circle cx="73" cy="130.8" r="2.2" fill="#2e2012" stroke="#e4be7e" strokeWidth="0.7" />
          <line x1="103.2" y1="104" x2="103.2" y2="158" stroke="rgba(255, 224, 162, 0.42)" strokeWidth="0.9" className="lamp-light" />

          {/* Deeply inset amber-gold vacuum-tube dial glass */}
          <rect x="113" y="101" width="70" height="32" rx="4.8" fill="#140f08" stroke="#c89e5a" strokeWidth="0.95" />
          <rect x="114.4" y="102.4" width="67.2" height="29.2" rx="3.6" fill="url(#dialGlass)" stroke="#e2ba76" strokeWidth="0.7" />
          <rect x="114.4" y="102.4" width="67.2" height="29.2" rx="3.6" fill="url(#dialCathode)" opacity={radioPlaying ? "0.98" : "0.58"} pointerEvents="none" />
          {/* Curved sapphire glass diagonal glint */}
          <path d="M116 103.5 L146 103.5 L127 130.5 L116 130.5 Z" fill="rgba(255,246,222,0.14)" pointerEvents="none" />
          {radioKey > 0 && (
            <rect key={`df-${radioKey}`} x="114.4" y="102.4" width="67.2" height="29.2" rx="3.6" fill="rgba(255,222,150,0.4)" className="dial-flash" />
          )}
          {RADIO_FINE_TICKS.map((tx, idx) => {
            const isMajor = idx % 4 === 2;
            return (
              <line
                key={tx}
                x1={tx}
                x2={tx}
                y1={isMajor ? 107.5 : 110.5}
                y2={isMajor ? 117.5 : 115.5}
                stroke={isMajor ? "#fff0c8" : "rgba(246, 214, 158, 0.52)"}
                strokeWidth={isMajor ? "0.95" : "0.6"}
              />
            );
          })}
          {/* Glowing amber frequency needle */}
          <line
            x1="0"
            x2="0"
            y1="104.5"
            y2="123.5"
            stroke="#ffe096"
            strokeWidth="1.9"
            strokeLinecap="round"
            className="needle"
            style={{ transform: `translateX(${needleX}px)` }}
          />
          <text
            x="148"
            y="128.6"
            fontSize="7.2"
            textAnchor="middle"
            fill="#fff4db"
            opacity=".98"
            fontFamily="'JetBrains Mono', ui-monospace, monospace"
          >
            {CHANNEL_TEXT[CHANNELS[channel].id][lang].name}
          </text>

          {/* Fluted antique-brass & ivory-inlaid primary tuning knob */}
          <g key={radioKey} className={radioKey > 0 ? "knob-turn" : ""}>
            <circle cx="132" cy="150" r="11.2" fill="#171009" />
            <circle cx="132" cy="150" r="10.4" fill="url(#knobBrass)" stroke="#e6c280" strokeWidth="0.95" />
            {KNURL_ANGLES.map((deg) => (
              <line
                key={deg}
                x1="132"
                y1="139.8"
                x2="132"
                y2="141.7"
                stroke="rgba(255,238,200,0.38)"
                strokeWidth="0.65"
                transform={`rotate(${deg} 132 150)`}
              />
            ))}
            <circle cx="132" cy="150" r="6.8" fill="#2c1f14" stroke="#f0d296" strokeWidth="0.6" />
            <path d="M137.5 141.2 A 10.4 10.4 0 0 1 139.6 157.2" fill="none" stroke="rgba(255, 232, 174, 0.72)" strokeWidth="1.1" className="lamp-light" />
            <line
              x1="132"
              y1="150"
              x2="132"
              y2="142.2"
              stroke="#fff0cc"
              strokeWidth="1.75"
              strokeLinecap="round"
              style={{ transform: `rotate(${channel * 70 - 105}deg)`, transformOrigin: "132px 150px", transition: "transform 1.1s cubic-bezier(0.22, 1, 0.36, 1)" }}
            />
          </g>

          {/* Secondary brass tone knob */}
          <circle cx="164" cy="150" r="8.6" fill="#171009" />
          <circle cx="164" cy="150" r="8" fill="url(#knobBrass)" stroke="#dcb874" strokeWidth="0.85" />
          <circle cx="164" cy="150" r="4.9" fill="#2c1f14" stroke="#e4c280" strokeWidth="0.55" />
          <path d="M168.5 143.4 A 8 8 0 0 1 169.8 155.8" fill="none" stroke="rgba(255, 232, 174, 0.72)" strokeWidth="1" className="lamp-light" />
          <line x1="164" y1="150" x2="167.8" y2="145.4" stroke="#fff0cc" strokeWidth="1.5" strokeLinecap="round" />

          {/* Vintage emerald "Magic-Eye" tuning jewel */}
          <circle cx="176" cy="95.2" r="2.7" fill="#14221c" stroke="#d8b272" strokeWidth="0.65" />
          <circle cx="176" cy="95.2" r="1.9" fill={radioPlaying ? "#5cf0b8" : "#f5bc66"} className="led" />
          {/* Brass bun feet */}
          <rect x="44" y="171.2" width="16" height="4" rx="1.4" fill="#3a2915" stroke="#b89050" strokeWidth="0.55" />
          <rect x="160" y="171.2" width="16" height="4" rx="1.4" fill="#3a2915" stroke="#b89050" strokeWidth="0.55" />
          <PropTag x={108} y={66} label={t.propRadio(channelLabel)} isZh={isZh} />
        </g>

        {/* ============ 2. Luminous Emerald Stained-Glass & Antique-Brass Observatory Lamp ============ */}
        <g {...objProps(t.lampAria, onLamp)} aria-pressed={lampOn}>
          <rect x="216" y="62" width="84" height="116" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="258" cy="124" rx="54" ry="60" className="hint" />}

          {/* Silky feathered dual-radial volumetric lamp cone (100% soft falloff, zero sharp edges, zero blur filter) */}
          <g className="lamp-breath lamp-light" clipPath="url(#lampConeClip)" pointerEvents="none">
            <ellipse cx="263" cy="134" rx="106" ry="50" fill="url(#coneOuter)" />
            <ellipse cx="263" cy="128" rx="52" ry="44" fill="url(#coneCore)" />
          </g>

          {/* Base contact shadow */}
          <ellipse cx="252" cy="175.6" rx="25" ry="5" fill="url(#contactShadow)" pointerEvents="none" />

          {/* Stepped burnished antique-brass pedestal base */}
          <ellipse cx="252" cy="172.2" rx="21.5" ry="4.8" fill="url(#lampBaseBrass)" stroke="#e4be7a" strokeWidth="0.85" />
          <ellipse cx="252" cy="170.6" rx="14.8" ry="3.1" fill="#523c1e" stroke="#f0d090" strokeWidth="0.65" />
          <path d="M236 170.3 A 16 3.5 0 0 1 268 170.3" fill="none" stroke="rgba(255, 236, 184, 0.72)" strokeWidth="1" className="lamp-light" />

          {/* Articulated antique-brass twin-rod arm */}
          <path d="M250.3 170 L236.4 124.2" stroke="#8a6836" strokeWidth="1.95" fill="none" strokeLinecap="round" />
          <path d="M253.7 170 L239.8 123.6" stroke="#c89e5a" strokeWidth="1.95" fill="none" strokeLinecap="round" />
          <path d="M238.2 124 L258 84" stroke="#c49a58" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M253.7 170 L239.8 124 L258.6 85" stroke="rgba(255, 236, 184, 0.72)" strokeWidth="1.15" fill="none" strokeLinejoin="round" strokeLinecap="round" className="lamp-light" />
          {/* Sculpted brass pivot joints */}
          <circle cx="238" cy="124" r="3.7" fill="#5e4422" stroke="#f0cf90" strokeWidth="0.85" />
          <circle cx="238" cy="124" r="1.4" fill="#fff0c6" />
          <circle cx="252" cy="170" r="3.1" fill="#5e4422" stroke="#e4be7a" strokeWidth="0.75" />
          <circle cx="252" cy="170" r="1.2" fill="#fce4aa" />

          {/* Delicate hanging brass pull-chain with 4-point celestial star charm */}
          <line x1="254" y1="90" x2="254" y2="104.5" stroke="#e2be7c" strokeWidth="0.85" opacity="0.94" />
          <path d="M254 103.5 L255 106 L257.5 107 L255 108 L254 110.5 L253 108 L250.5 107 L253 106 Z" fill="#fae0a0" stroke="#6a4e24" strokeWidth="0.35" />

          {/* Luminous emerald-and-gold incandescent halo */}
          <circle cx="263" cy="88" r="28" fill="url(#bulb)" className="lamp-breath lamp-light" pointerEvents="none" />

          {/* ICONIC EMERALD STAINED-GLASS DOME SHADE — crossfades between deep moonlit malachite & glowing backlit Tiffany emerald! */}
          {/* Base moonlit dark-emerald glass (visible when lamp OFF) */}
          <path d="M240 90 Q263 57 286 90 Z" fill="url(#emeraldShadeDark)" stroke="#b69254" strokeWidth="1.1" />
          {/* Transilluminated backlit jewel-emerald Tiffany glass (glows vividly when lamp ON!) */}
          <path d="M240 90 Q263 57 286 90 Z" fill="url(#emeraldShadeLit)" stroke="#f0ce8c" strokeWidth="1.1" className="lamp-light" />
          {/* Artisanal brass stained-glass leading ribs fanning from crown finial */}
          <path d="M263 69 Q254 78 249 90 M263 69 Q272 78 277 90 M263 69 L263 90" fill="none" stroke="rgba(232, 196, 132, 0.56)" strokeWidth="0.75" />
          {/* Glossy curved glass specular reflection */}
          <path d="M247 81 Q258 67 271 73" fill="none" stroke="rgba(236, 255, 244, 0.42)" strokeWidth="1.45" strokeLinecap="round" />
          <path d="M246 81 Q263 62 280 81" fill="none" stroke="rgba(168, 224, 255, 0.34)" strokeWidth="1" strokeLinecap="round" className="lamp-ambient" />
          {/* Ornate brass crown finial atop shade */}
          <rect x="258.5" y="67.8" width="9" height="3.2" rx="1.4" fill="#c89e5a" stroke="#f6dca0" strokeWidth="0.55" />
          <circle cx="263" cy="66.3" r="1.7" fill="#f6dca0" stroke="#785828" strokeWidth="0.45" />
          {/* Burnished golden interior reflector rim */}
          <ellipse cx="263" cy="90" rx="22.5" ry="3.2" fill="#1a2420" stroke="#d8b272" strokeWidth="0.75" />
          <ellipse cx="263" cy="90" rx="21" ry="2.7" fill="url(#lampInteriorGold)" className="lamp-light" />
          <path d="M241.5 89.5 L284.5 89.5" stroke="#f4d490" strokeWidth="1.35" strokeLinecap="round" className="lamp-light" />
          {/* Diffuser bulb core */}
          <ellipse
            cx="263"
            cy="90.3"
            rx="9.5"
            ry="2.5"
            fill={lampOn ? "#fff5d2" : "#284448"}
            opacity={lampOn ? "0.98" : "0.84"}
            style={{ transition: "fill 0.35s ease, opacity 0.35s ease" }}
          />
          <path d="M240 90 Q263 57 286 90 Z" fill="none" stroke="rgba(255, 238, 190, 0.68)" strokeWidth="1.15" className="obj-hover-rim" />
          <PropTag x={262} y={46} label={t.propLamp(lampOn)} isZh={isZh} />
        </g>

        {/* ============ 3. Kiln Terracotta & Cobalt-Gold Botanical Planter ============ */}
        <g {...objProps(t.plantAria, onWater)}>
          <rect x="312" y="62" width="68" height="114" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="345" cy="122" rx="48" ry="64" className="hint" />}

          {/* Dual-state grounding shadows: rightward directional cast away from lamp + tight contact AO */}
          <ellipse cx="364" cy="175.8" rx="42" ry="5.8" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
          <ellipse cx="345" cy="175.4" rx="34" ry="5" fill="url(#dirShadow)" className="lamp-ambient" pointerEvents="none" />
          <ellipse cx="345" cy="174.6" rx="24" ry="3.6" fill="url(#contactShadow)" pointerEvents="none" />

          <Plant
            waters={waters}
            botanicalTier={botanicalTier}
            waterKey={waterKey}
            dewKey={dewKey}
            auraActive={!!starlightAuraId}
          />
          <rect x="316" y="134.5" width="58" height="9.2" rx="3.2" fill="none" stroke="rgba(255, 234, 184, 0.58)" strokeWidth="1.15" className="obj-hover-rim" />
          <PropTag x={345} y={48} label={t.propPlant(waters >= BLOOM_AT)} isZh={isZh} />
        </g>

        {/* ============ Keepsake A: Iridescent Nebula Spectral Prism (Casts Real Rainbow Spectrum when Lamp ON!) ============ */}
        {hasPrism && (
          <g {...objProps(t.keepsakeAria.prism, onPrism)}>
            <rect x="280" y="142" width="32" height="36" rx="6" fill="transparent" className="hit" />
            {interactive && <ellipse cx="296" cy="164" rx="22" ry="18" className="hint" />}

            <ellipse cx="302" cy="174.8" rx="14" ry="3" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
            <ellipse cx="296" cy="174.6" rx="12" ry="2.6" fill="url(#contactShadow)" pointerEvents="none" />
            {/* Vivid prismatic rainbow spectrum projected onto the emerald blotter when lamp is ON! */}
            <path d="M302 169.5 L334 166 L331 177.5 L300 175 Z" fill="url(#prismRainbow)" className="lamp-light" pointerEvents="none" />

            <polygon points="296,149 285,172 296,174" fill="#c2f4ff" fillOpacity="0.54" stroke="#f2fdff" strokeWidth="0.78" />
            <polygon points="296,149 307,172 296,174" style={{ fill: "var(--planet-accent, #8ee8de)" }} fillOpacity="0.42" stroke="#f2d69e" strokeWidth="0.78" />
            <line x1="296" y1="149.5" x2="285.5" y2="171.6" stroke="rgba(255, 238, 192, 0.92)" strokeWidth="1.1" className="lamp-light" />
            <line x1="296" y1="150" x2="296" y2="173.5" stroke="#fffbf0" strokeWidth="0.75" opacity="0.88" />
            <circle cx="296" cy="153" r="1.35" fill="#ffffff" opacity="0.96" />
            <PropTag x={296} y={136} label={t.keepsakeTags.prism} isZh={isZh} />
          </g>
        )}

        {/* ============ Keepsake B: Solid-Brass & Sapphire-Enamel Pocket Astrolabe ============ */}
        {hasAstrolabe && (
          <g {...objProps(t.keepsakeAria.astrolabe, onAstrolabe)}>
            <rect x="378" y="142" width="38" height="36" rx="6" fill="transparent" className="hit" />
            {interactive && <ellipse cx="397" cy="164" rx="24" ry="18" className="hint" />}

            <ellipse cx="406" cy="175" rx="16.5" ry="3.4" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
            <ellipse cx="397" cy="174.6" rx="14" ry="3" fill="url(#contactShadow)" pointerEvents="none" />
            <g transform="translate(397 163)">
              <circle cy="-13.5" r="2.2" fill="none" stroke="#f0cc88" strokeWidth="1" />
              <circle r="11.2" fill="#101d34" stroke="#e4be78" strokeWidth="1.6" />
              <circle r="8.2" fill="none" stroke="#f4d69c" strokeWidth="0.65" strokeDasharray="1.6 1.6" />
              <ellipse rx="7.6" ry="3.4" fill="none" stroke="#d8b06a" strokeWidth="0.75" transform="rotate(-28)" />
              <line x1="-8" y1="4.5" x2="8" y2="-4.5" stroke="#fff0c6" strokeWidth="0.95" strokeLinecap="round" />
              <path d="M-8 -7.8 A 11.2 11.2 0 0 0 -8 7.8" fill="none" stroke="rgba(255, 232, 174, 0.8)" strokeWidth="1.15" className="lamp-light" />
              <circle r="1.9" fill="#ffe6a8" />
            </g>
            <PropTag x={397} y={136} label={t.keepsakeTags.astrolabe} isZh={isZh} />
          </g>
        )}

        {/* ============ 4. Ivory & Gold-Leaf Celestial Porcelain Mug + Brass Spoon ============ */}
        <g {...objProps(t.cupAria, onCup)}>
          <rect x="412" y="70" width="82" height="108" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="452" cy="140" rx="54" ry="50" className="hint" />}

          {/* Dual-state grounding shadows: elongated rightward shadow away from lamp + tight contact AO */}
          <ellipse cx="474" cy="175.6" rx="45" ry="6.2" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
          <ellipse cx="452" cy="175" rx="39" ry="5.6" fill="url(#dirShadow)" className="lamp-ambient" pointerEvents="none" />
          <ellipse cx="452" cy="174" rx="34" ry="4.4" fill="url(#contactShadow)" pointerEvents="none" />

          {/* Gold-rimmed ivory porcelain saucer */}
          <ellipse cx="452" cy="170" rx="35.5" ry="6.5" fill="url(#saucerPorcelain)" stroke="#d2aa66" strokeWidth="0.7" />
          <ellipse cx="452" cy="168.4" rx="30.2" ry="4.8" fill="#ece2d1" />
          <ellipse cx="452" cy="168.8" rx="22" ry="3.2" fill="rgba(42, 30, 18, 0.18)" />
          <path d="M417.5 169.4 A 35 6.4 0 0 1 446 164" fill="none" stroke="rgba(255, 234, 180, 0.75)" strokeWidth="1.2" strokeLinecap="round" className="lamp-light" />

          {/* Gleaming antique-brass demitasse spoon */}
          <line x1="466" y1="168.8" x2="487" y2="166.2" stroke="#dcb672" strokeWidth="1.55" strokeLinecap="round" />
          <ellipse cx="488.5" cy="166" rx="3" ry="1.38" fill="#f8dfa4" stroke="#8f6d34" strokeWidth="0.45" />

          <g className={sipping ? "cup-sip" : ""}>
            {/* Gilded bone-china mug handle */}
            <path d="M478 144 Q496 144 494 156 Q492 167 474 163" stroke="#d4c6b0" strokeWidth="4.2" fill="none" strokeLinecap="round" />
            <path d="M479 144.8 Q493 145 491.8 155.8" stroke="#e4be7a" strokeWidth="1" fill="none" strokeLinecap="round" opacity="0.75" />
            {/* Warm ivory glazed porcelain cup body */}
            <path d="M425 138 L479 138 Q477 169 452 169 Q427 169 425 138 Z" fill="url(#cup)" />
            {/* Hand-painted celestial midnight-blue & gold crescent-and-stars motif on the porcelain! */}
            <path d="M449.5 149.2 A 4.4 4.4 0 1 0 455.2 155.8 A 3.4 3.4 0 1 1 449.5 149.2 Z" fill="#234272" opacity="0.82" />
            <circle cx="456.8" cy="150.4" r="0.85" fill="#c99b4c" />
            <circle cx="443.2" cy="153.6" r="0.7" fill="#c99b4c" />
            <circle cx="460.2" cy="154.8" r="0.65" fill="#234272" opacity="0.72" />
            {/* Lamp-facing left golden bounce & rim specular */}
            <path d="M425 138 L446 138 L444 168 Q428 166 425 138 Z" fill="url(#cupWarmBounce)" className="lamp-light" />
            <path d="M425.8 140 Q427.6 160 439 167" stroke="rgba(255, 236, 188, 0.8)" strokeWidth="1.55" fill="none" strokeLinecap="round" className="lamp-light" />
            <path d="M432 145 Q434 160 442 165.5" stroke="rgba(255,252,244,.48)" strokeWidth="2.1" fill="none" strokeLinecap="round" />

            {/* 24k Gold-leaf rim & rich espresso crema swirl */}
            <ellipse cx="452" cy="138" rx="27" ry="5.4" fill="#efe6d6" stroke="#d8ae62" strokeWidth="1.05" />
            <path d="M425.5 138 A 27 5.4 0 0 1 454 132.7" fill="none" stroke="rgba(255, 236, 182, 0.85)" strokeWidth="1.25" className="lamp-light" />
            <path d="M429 135 A 27 5.4 0 0 1 475 135" fill="none" stroke="rgba(176, 218, 255, 0.36)" strokeWidth="0.95" className="lamp-ambient" />
            <ellipse cx="452" cy="139" rx="24" ry="4.2" fill="#2d1c12" />
            {/* Velvety caramel crema halo + subtle latte art crescent */}
            <ellipse cx="452" cy="139" rx="20.5" ry="3.1" fill="none" stroke="rgba(218, 158, 92, 0.52)" strokeWidth="1.4" />
            <path d="M446 138.8 Q452 137.2 458 139.2 Q452 140.4 446 138.8 Z" fill="rgba(246, 216, 174, 0.34)" />
            <ellipse cx="445" cy="138.2" rx="8.5" ry="1.35" fill="rgba(255,220,156,.54)" className="lamp-light" />
            <ellipse cx="452" cy="138.1" rx="7.5" ry="1.1" fill="rgba(182,218,248,.24)" className="lamp-ambient" />
            {sipKey > 0 && (
              <ellipse key={`cr-${sipKey}`} cx="452" cy="139" rx="18" ry="2.8" fill="none" stroke="rgba(255,220,164,0.65)" strokeWidth="0.95" className="coffee-ripple" />
            )}
            <path d="M425 138 L479 138 Q477 169 452 169 Q427 169 425 138 Z" fill="none" stroke="rgba(255, 234, 186, 0.6)" strokeWidth="1.15" className="obj-hover-rim" />
          </g>

          <g className={sipping ? "steam-group sip" : "steam-group"} pointerEvents="none">
            <path className="steam s1" d="M444 134 C 438 124, 450 116, 443 104 C 438 96, 446 90, 442 82" />
            <path className="steam s2" d="M455 134 C 461 122, 450 114, 457 102 C 462 94, 454 88, 458 80" />
            <path className="steam s3" d="M449 134 C 445 126, 454 118, 448 108 C 445 100, 451 96, 449 90" />
            <path className="steam s4" d="M460 134 C 465 126, 458 120, 463 112" />
          </g>
          <PropTag x={452} y={64} label={t.propCup} isZh={isZh} />
        </g>

        {/* ============ 5. Burgundy-Crimson & Gold-Embossed Captain's Star Journal ============ */}
        <g {...objProps(t.journalAria, onJournal)} aria-pressed={journalOpen} transform="translate(14 0)">
          <rect x="494" y="118" width="72" height="76" rx="10" fill="transparent" className="hit" />
          {interactive && <ellipse cx="530" cy="158" rx="44" ry="38" className="hint" />}
          {journalOpen && <ellipse cx="530" cy="160" rx="42" ry="32" fill="url(#bloomGlow)" opacity=".8" pointerEvents="none" />}

          {/* Dual-state grounding shadows: elongated rightward shadow away from lamp + tight contact AO */}
          <ellipse cx="546" cy="185.6" rx="38" ry="5.6" fill="url(#dirShadow)" className="lamp-light" pointerEvents="none" />
          <ellipse cx="530" cy="185.2" rx="33" ry="5.2" fill="url(#dirShadow)" className="lamp-ambient" pointerEvents="none" />
          <ellipse cx="530" cy="184.4" rx="28" ry="3.8" fill="url(#contactShadow)" pointerEvents="none" />

          <g key={journalKey} className={journalKey > 0 ? "journal-tap" : ""}>
            {/* Burnished gold silk bookmark ribbon */}
            <path d="M520 180 L523 190.5 L525.5 186.8 L528 190 L526 179 Z" fill="#d8a852" opacity=".96" />
            {/* Thick gilded gold-edged parchment page block */}
            <path d="M503 176 L555 172 L557 180 L505 184 Z" fill="url(#journalPage)" />
            <line x1="506" y1="178.4" x2="555" y2="174.6" stroke="rgba(78,52,22,0.34)" strokeWidth="0.65" />
            <line x1="506" y1="181.1" x2="555" y2="177.3" stroke="rgba(78,52,22,0.24)" strokeWidth="0.6" />

            {/* Deep oxblood-burgundy pebbled leather grimoire cover */}
            <path
              d="M502 135 L551 131 Q556 131 557 135 L558 171 Q558 174 554 175 L505 179 Q501 179 501 175 L500 139 Q500 135 502 135 Z"
              fill="url(#journalCover)"
              stroke={journalOpen ? "#ffe09a" : "#c89e5a"}
              strokeWidth={journalOpen ? "1.35" : "1.05"}
            />
            <path
              d="M502 135 L551 131 Q556 131 557 135 L558 171 Q558 174 554 175 L505 179 Q501 179 501 175 L500 139 Q500 135 502 135 Z"
              fill="url(#texLeather)"
              opacity="0.82"
            />

            {/* Ornate burnished antique-brass corner clasps */}
            <path d="M547 131.2 L554.8 131.2 Q557 131.5 557.2 135 L557.3 140" fill="none" stroke="#f0cc84" strokeWidth="1.65" opacity="0.92" />
            <path d="M557.8 166 L557.8 171.5 Q557.5 174.2 554 174.8 L548 175.1" fill="none" stroke="#e4bc72" strokeWidth="1.65" opacity="0.88" />

            {/* Bookbinder spine hinge groove & gold spine bands */}
            <line x1="507.5" y1="135" x2="508.5" y2="178" stroke="rgba(18,4,6,0.65)" strokeWidth="1.35" />
            <line x1="501.2" y1="145" x2="507.5" y2="144.5" stroke="#dfb872" strokeWidth="0.95" opacity="0.72" />
            <line x1="501.8" y1="167" x2="508.1" y2="166.5" stroke="#dfb872" strokeWidth="0.95" opacity="0.72" />

            {/* Lamp-facing LEFT spine golden rim highlight */}
            <line x1="500.8" y1="136.5" x2="501.8" y2="176.5" stroke="rgba(255, 228, 168, 0.78)" strokeWidth="1.6" strokeLinecap="round" className="lamp-light" />
            {/* Cool porthole edge highlight when lamp is off */}
            <line x1="503" y1="134.8" x2="552" y2="131" stroke="rgba(168, 214, 255, 0.34)" strokeWidth="0.95" className="lamp-ambient" />

            {/* Gold-leaf embossed celestial frame & star-compass medallion */}
            <path
              d="M512 140 L550 137 L551 169 L513 172 Z"
              fill="none"
              stroke="rgba(244, 208, 142, 0.44)"
              strokeWidth="0.85"
            />
            <circle cx="531.5" cy="150" r="6.2" fill="none" stroke="rgba(248, 218, 156, 0.72)" strokeWidth="0.9" />
            <path d="M531.5 144.8 L532.9 148.6 L536.7 150 L532.9 151.4 L531.5 155.2 L530.1 151.4 L526.3 150 L530.1 148.6 Z" fill="#fae0a0" opacity="0.92" />

            {/* Burnished brass strap clasp with jewel cabochon */}
            <rect x="550.8" y="149.8" width="8.8" height="7.8" rx="2" fill="#d8ae62" stroke="#6c4e24" strokeWidth="0.75" />
            <circle cx="555.2" cy="153.7" r="1.4" fill="#6ae0c8" />

            {/* Daily ritual phase jewel dots */}
            <g>
              {RITUAL_PHASES.map((ph, i) => {
                const done = getPhaseProgress(todayPlan, ph).complete;
                const isNow = todayPlan.emergency.active ? i === 0 : currentPhase === ph;
                const cx = 516.5 + i * 5.8;
                const cy = 165.8 - i * 0.46;
                const fill = done ? "#ffe29a" : isNow ? "#8cd4f8" : "#6a4248";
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

            {/* Midnight-sapphire & 24k gold-nib luxury fountain pen resting atop journal */}
            <line x1="509" y1="131.5" x2="546" y2="127.8" stroke="#22467c" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="510" y1="130.8" x2="544" y2="127.4" stroke="rgba(164, 212, 255, 0.42)" strokeWidth="0.65" strokeLinecap="round" />
            <line x1="528" y1="129.6" x2="531" y2="129.3" stroke="#f4d48c" strokeWidth="2.45" />
            <line x1="546" y1="127.8" x2="552.5" y2="127.1" stroke="#fae09e" strokeWidth="2.35" strokeLinecap="round" />

            <path
              d="M502 135 L551 131 Q556 131 557 135 L558 171 Q558 174 554 175 L505 179 Q501 179 501 175 L500 139 Q500 135 502 135 Z"
              fill="none"
              stroke="rgba(255, 234, 186, 0.62)"
              strokeWidth="1.2"
              className="obj-hover-rim"
            />
          </g>
          <PropTag x={522} y={106} label={t.propJournal} isZh={isZh} tipOffset={8} />
        </g>
      </g>

      <MiniNav />

      {/* ============ Keepsake C: Horizon Compass Seal (flush gilded medallion beside MiniNav) ============ */}
      {hasHorizonSeal && (
        <g {...objProps(t.keepsakeAria.horizon_seal, onHorizonSeal)}>
          <rect x="401" y="180" width="32" height="28" rx="6" fill="transparent" className="hit" />
          {interactive && <ellipse cx="417" cy="194" rx="18" ry="13" className="hint" />}
          <g transform="translate(417 194)">
            <ellipse rx="11.5" ry="6.2" fill="#090e1a" stroke="#e4be78" strokeWidth="1.2" />
            <ellipse rx="8.2" ry="4.4" fill="none" stroke="#f8c874" strokeWidth="0.8" opacity="0.9" />
            <circle r="2.8" fill="#05070e" stroke="#ffe4a4" strokeWidth="0.95" />
            <path d="M-9.5 0 L-4.5 0 M4.5 0 L9.5 0" stroke="#f8c874" strokeWidth="0.95" strokeLinecap="round" />
            <path d="M-11 0 A 11.5 6.2 0 0 1 0 -6.1" fill="none" stroke="rgba(255, 234, 180, 0.78)" strokeWidth="0.95" className="lamp-light" />
          </g>
          <PropTag x={417} y={174} label={t.keepsakeTags.horizon_seal} isZh={isZh} />
        </g>
      )}
    </svg>
  );
}

export default memo(Cockpit);

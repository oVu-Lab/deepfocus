import { useEffect, useId, useMemo, useRef, useState } from "react";
import { audio } from "../audio/engine";
import {
  CONSTELLATIONS,
  TOTAL_CHART_STARS,
  TOTAL_CONSTELLATIONS,
  getActiveFrontierIndex,
  getConsistencyStats,
  getConstellationProgress,
  getLitConstellationCount,
  getLitStarCount,
  getResonanceLabel,
  type ConstellationDef,
  type ConstellationProgress,
  type StarChartMode,
} from "../data/constellations";
import { updateSave, useSave } from "../game/save";
import { UI, type Lang } from "../i18n";
import { ConstellationGlyph } from "./ConstellationGlyph";
import { Drawer } from "./Panels";

interface StarChartPanelProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onPulse: (id: string) => void;
  onClose: () => void;
}

const STAR_HEX: readonly string[] = ["#bad0ff", "#ecf2ff", "#ffeed4", "#ffc299"];

const DOME_CX = 180;
const DOME_CY = 180;
const DOME_INNER_R = 132;

/** Deterministic field stars for the circular Planisphere Dome */
const DOME_FIELD_STARS = (() => {
  let s = 4194301;
  const stars: { x: number; y: number; r: number; op: number; warm: boolean }[] = [];
  for (let i = 0; i < 54; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const ang = ((s & 0xffff) / 0xffff) * Math.PI * 2;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const rad = Math.sqrt((s & 0xffff) / 0xffff) * (DOME_INNER_R - 6);
    stars.push({
      x: DOME_CX + Math.cos(ang) * rad,
      y: DOME_CY + Math.sin(ang) * rad,
      r: 0.45 + ((s >>> 16) % 5) * 0.16,
      op: 0.14 + ((s >>> 20) % 6) * 0.07,
      warm: (s & 7) === 0,
    });
  }
  return stars;
})();

/** Deterministic field stars for the Observatory Star Lens */
function plateFieldStars(id: string) {
  let seed = 1315423911;
  for (let i = 0; i < id.length; i++) {
    seed ^= id.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const stars: { x: number; y: number; r: number; op: number; twinkle: boolean; delay: string }[] = [];
  for (let i = 0; i < 28; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const fx = (seed & 0xffff) / 0xffff;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const fy = (seed & 0xffff) / 0xffff;
    stars.push({
      x: 12 + fx * 316,
      y: 12 + fy * 140,
      r: 0.5 + ((seed >>> 16) % 5) * 0.16,
      op: 0.16 + ((seed >>> 20) % 6) * 0.08,
      twinkle: i % 5 === 0,
      delay: `${((i * 1.1) % 5.4).toFixed(1)}s`,
    });
  }
  return stars;
}

/** Shortest signed angle delta so the planisphere always slews cleanly */
function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

/** Compute polar center for a constellation inside the 360x360 planisphere */
function domePolarCenter(c: ConstellationDef) {
  const rad = ((c.domeAngle - 90) * Math.PI) / 180;
  const dist = c.domeRadius * 124;
  return {
    x: DOME_CX + Math.cos(rad) * dist,
    y: DOME_CY + Math.sin(rad) * dist,
  };
}

type CatalogFilter = "all" | "lit" | "uncharted";

/* ================= Brass Celestial Planisphere Dome ================= */

interface PlanisphereDomeProps {
  sessions: number;
  activeIdx: number;
  resonanceTier: 0 | 1 | 2 | 3;
  diskAngle: number;
  isDragging: boolean;
  onDiskAngleChange: (next: number) => void;
  onDraggingChange: (dragging: boolean) => void;
  onSelectConstellation: (idx: number) => void;
  onNudge: (delta: number) => void;
  onAlignActive: () => void;
  lang: Lang;
}

function PlanisphereDome({
  sessions,
  activeIdx,
  resonanceTier,
  diskAngle,
  isDragging,
  onDiskAngleChange,
  onDraggingChange,
  onSelectConstellation,
  onNudge,
  onAlignActive,
  lang,
}: PlanisphereDomeProps) {
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startPointerAngle: number;
    startDiskAngle: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const t = UI[lang];
  const activeDef = CONSTELLATIONS[activeIdx];
  const hoveredDef = hoveredIdx !== null ? CONSTELLATIONS[hoveredIdx] : null;
  const readoutDef = hoveredDef ?? activeDef;
  const activeCenter = domePolarCenter(activeDef);
  const warmBrass = resonanceTier >= 2;

  const pointerAngleDeg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const ang = pointerAngleDeg(e.clientX, e.clientY);
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPointerAngle: ang,
      startDiskAngle: diskAngle,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d || !d.active || d.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (!d.moved && dist >= 4) {
      d.moved = true;
      onDraggingChange(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture unavailable
      }
    }
    if (d.moved) {
      const curAng = pointerAngleDeg(e.clientX, e.clientY);
      let delta = curAng - d.startPointerAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      onDiskAngleChange(d.startDiskAngle + delta);
    }
  };

  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (d.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    dragRef.current = null;
    onDraggingChange(false);
  };

  const outerTicks = useMemo(() => {
    return Array.from({ length: 72 }, (_, i) => {
      const deg = i * 5;
      const rad = ((deg - 90) * Math.PI) / 180;
      const major = i % 6 === 0;
      const mid = i % 3 === 0;
      const r1 = major ? 151 : mid ? 155 : 158;
      const r2 = 164;
      return {
        deg,
        major,
        mid,
        x1: DOME_CX + Math.cos(rad) * r1,
        y1: DOME_CY + Math.sin(rad) * r1,
        x2: DOME_CX + Math.cos(rad) * r2,
        y2: DOME_CY + Math.sin(rad) * r2,
      };
    });
  }, []);

  const hourMarks = useMemo(
    () => [
      { deg: 0, label: "0h" },
      { deg: 45, label: "3h" },
      { deg: 90, label: "6h" },
      { deg: 135, label: "9h" },
      { deg: 180, label: "12h" },
      { deg: 225, label: "15h" },
      { deg: 270, label: "18h" },
      { deg: 315, label: "21h" },
    ],
    []
  );

  return (
    <div className="relative mt-2.5 overflow-hidden rounded-xl border border-[#d8b27f]/18 bg-[#050811]/90 px-2 pb-2 pt-2.5 shadow-[inset_0_1px_0_rgba(240,210,162,0.08),inset_0_0_28px_rgba(24,42,78,0.28)]">
      {/* Hairline antique brass corner brackets */}
      <span className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 border-l border-t border-[#d8b27f]/45" aria-hidden="true" />
      <span className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 border-r border-t border-[#d8b27f]/45" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-[#d8b27f]/45" aria-hidden="true" />
      <span className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-[#d8b27f]/45" aria-hidden="true" />

      {/* Top instrument readout inside bezel */}
      <div className="mb-1 flex items-center justify-between px-2.5 text-[10px] tracking-[0.16em] text-[#8f9fae]">
        <span className="text-[#d9be92]/85">{t.chartPlanisphereLabel}</span>
        <span className="tabular-nums text-[#9eb4cc]">
          {readoutDef.ra} · {readoutDef.dec}
        </span>
      </div>

      {/* Interactive Circular Planisphere SVG */}
      <div className="relative mx-auto w-full max-w-[322px]">
        <svg
          ref={svgRef}
          viewBox="0 0 360 360"
          className={`block h-auto w-full select-none touch-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="application"
          aria-label={t.chartPlanisphereLabel}
        >
          <defs>
            <clipPath id={`dome-clip-${uid}`}>
              <circle cx={DOME_CX} cy={DOME_CY} r={DOME_INNER_R} />
            </clipPath>
            <radialGradient id={`sky-base-${uid}`} cx="50%" cy="46%" r="58%">
              <stop offset="0%" stopColor="#14223d" />
              <stop offset="56%" stopColor="#0a1120" />
              <stop offset="100%" stopColor="#050811" />
            </radialGradient>
            <radialGradient
              id={`active-neb-${uid}`}
              cx={`${(activeCenter.x / 360) * 100}%`}
              cy={`${(activeCenter.y / 360) * 100}%`}
              r="38%"
            >
              <stop offset="0%" stopColor={activeDef.palette.core} stopOpacity={warmBrass ? 0.3 : 0.24} />
              <stop offset="55%" stopColor={activeDef.palette.mid} stopOpacity={0.14} />
              <stop offset="100%" stopColor="#050811" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`mw-${uid}`} x1="8%" y1="88%" x2="92%" y2="12%">
              <stop offset="0%" stopColor="#7ba4d8" stopOpacity="0" />
              <stop offset="32%" stopColor="#8eb6e4" stopOpacity="0.09" />
              <stop offset="52%" stopColor={warmBrass ? "#e0c292" : "#a8cbf0"} stopOpacity="0.12" />
              <stop offset="72%" stopColor="#7ba4d8" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#7ba4d8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`brass-ring-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ebd0a2" stopOpacity="0.62" />
              <stop offset="50%" stopColor="#a9885b" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#e5c592" stopOpacity="0.54" />
            </linearGradient>
          </defs>

          {/* Outer engraved brass bezel */}
          <circle cx={DOME_CX} cy={DOME_CY} r={171} fill="rgba(7,10,18,0.85)" stroke={`url(#brass-ring-${uid})`} strokeWidth="1" />
          <circle cx={DOME_CX} cy={DOME_CY} r={164} fill="none" stroke="rgba(216,178,127,0.2)" strokeWidth="0.7" />
          <circle cx={DOME_CX} cy={DOME_CY} r={141} fill="none" stroke="rgba(216,178,127,0.22)" strokeWidth="0.8" />
          <circle cx={DOME_CX} cy={DOME_CY} r={DOME_INNER_R + 1.5} fill="none" stroke="rgba(160,192,226,0.16)" strokeWidth="0.8" />

          {/* 72 engraved degree ticks */}
          {outerTicks.map((tk, idx) => (
            <line
              key={idx}
              x1={tk.x1}
              y1={tk.y1}
              x2={tk.x2}
              y2={tk.y2}
              stroke={tk.major ? "rgba(232,202,154,0.58)" : tk.mid ? "rgba(216,178,127,0.34)" : "rgba(176,192,212,0.18)"}
              strokeWidth={tk.major ? 1.1 : 0.7}
            />
          ))}

          {/* Fixed RA hour numerals on outer brass ring */}
          {hourMarks.map((hm) => {
            const rad = ((hm.deg - 90) * Math.PI) / 180;
            const lx = DOME_CX + Math.cos(rad) * 147.5;
            const ly = DOME_CY + Math.sin(rad) * 147.5;
            return (
              <text
                key={hm.label}
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                fill={hm.deg === 0 ? "#ebd0a2" : "rgba(176,188,202,0.52)"}
                fontSize="8"
                letterSpacing="0.06em"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {hm.label}
              </text>
            );
          })}

          {/* Fixed 12-o'clock brass meridian sighting pointer */}
          <path
            d="M175 34 L185 34 L180 43 Z"
            fill="#e8c892"
            fillOpacity="0.9"
          />
          <line x1={180} y1={43} x2={180} y2={52} stroke="rgba(232,200,146,0.55)" strokeWidth="0.9" />

          {/* Rotating celestial vault clipped to inner dome */}
          <g clipPath={`url(#dome-clip-${uid})`}>
            <circle cx={DOME_CX} cy={DOME_CY} r={DOME_INNER_R} fill={`url(#sky-base-${uid})`} />

            <g
              style={{
                transform: `rotate(${diskAngle}deg)`,
                transformOrigin: `${DOME_CX}px ${DOME_CY}px`,
                transition: isDragging ? "none" : "transform 0.85s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {/* Dynamic nebula glow centered on active constellation */}
              <circle cx={DOME_CX} cy={DOME_CY} r={DOME_INNER_R} fill={`url(#active-neb-${uid})`} />

              {/* Diagonal Milky Way dust ribbon */}
              <ellipse
                cx={DOME_CX + 8}
                cy={DOME_CY - 4}
                rx={144}
                ry={34}
                transform={`rotate(-32 ${DOME_CX} ${DOME_CY})`}
                fill={`url(#mw-${uid})`}
              />

              {/* Polar celestial grid: concentric declination rings + RA meridians */}
              {[34, 68, 100].map((r) => (
                <circle
                  key={r}
                  cx={DOME_CX}
                  cy={DOME_CY}
                  r={r}
                  fill="none"
                  stroke="rgba(162,194,230,0.11)"
                  strokeWidth="0.65"
                  strokeDasharray={r === 68 ? "2 3" : undefined}
                />
              ))}
              {[0, 30, 60, 90, 120, 150].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const dx = Math.cos(rad) * DOME_INNER_R;
                const dy = Math.sin(rad) * DOME_INNER_R;
                return (
                  <line
                    key={deg}
                    x1={DOME_CX - dx}
                    y1={DOME_CY - dy}
                    x2={DOME_CX + dx}
                    y2={DOME_CY + dy}
                    stroke="rgba(162,194,230,0.085)"
                    strokeWidth="0.6"
                  />
                );
              })}

              {/* North Celestial Pole cross */}
              <path
                d={`M${DOME_CX - 4} ${DOME_CY} H${DOME_CX + 4} M${DOME_CX} ${DOME_CY - 4} V${DOME_CY + 4}`}
                stroke="rgba(232,202,154,0.45)"
                strokeWidth="0.7"
              />

              {/* Background field stars inside dome */}
              {DOME_FIELD_STARS.map((st, idx) => (
                <circle
                  key={idx}
                  cx={st.x}
                  cy={st.y}
                  r={st.r}
                  fill={st.warm ? "#f5dfb6" : "#c7dcf7"}
                  fillOpacity={st.op}
                />
              ))}

              {/* Active Constellation Brass Sighting Reticle */}
              <g transform={`translate(${activeCenter.x}, ${activeCenter.y})`}>
                <circle
                  r={22}
                  fill={activeDef.palette.core}
                  fillOpacity={0.1}
                />
                <circle
                  r={20}
                  fill="none"
                  stroke="rgba(232,200,146,0.58)"
                  strokeWidth="0.85"
                  strokeDasharray="4 4"
                  className="atlas-reticle-spin"
                />
                <circle
                  r={15.5}
                  fill="none"
                  stroke="rgba(182,210,242,0.24)"
                  strokeWidth="0.6"
                />
                <path
                  d="M0 -24 V-18 M0 18 V24 M-24 0 H-18 M18 0 H24"
                  stroke="rgba(235,204,152,0.72)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </g>

              {/* All 12 Polar-Projected Constellations */}
              {CONSTELLATIONS.map((c, idx) => {
                const prog = getConstellationProgress(idx, sessions);
                const center = domePolarCenter(c);
                const isSelected = idx === activeIdx;
                const isHovered = idx === hoveredIdx;
                const isLit = prog.state === "lit";
                const isKindling = prog.state === "kindling";
                const scale = c.domeScale * 0.56;
                const pts = c.stars.map((st) => ({
                  x: center.x + st.x * scale,
                  y: center.y + st.y * scale,
                  mag: st.mag,
                  c: st.c,
                }));

                const edgeStroke = isLit
                  ? warmBrass
                    ? "rgba(242,210,156,0.82)"
                    : "rgba(196,222,250,0.78)"
                  : isKindling
                    ? "rgba(156,198,238,0.52)"
                    : isSelected || isHovered
                      ? "rgba(176,208,242,0.54)"
                      : "rgba(136,164,196,0.25)";

                return (
                  <g
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${c.numeral} ${c.text[lang].name}`}
                    className="cursor-pointer outline-none"
                    onMouseEnter={() => {
                      setHoveredIdx(idx);
                      if (!isDragging && !isLit) audio.unchartedHover(idx);
                    }}
                    onMouseLeave={() => setHoveredIdx((cur) => (cur === idx ? null : cur))}
                    onFocus={(e) => {
                      setHoveredIdx(idx);
                      if (!isDragging && !isLit && e.currentTarget.matches(":focus-visible")) {
                        audio.unchartedHover(idx);
                      }
                    }}
                    onBlur={() => setHoveredIdx((cur) => (cur === idx ? null : cur))}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (suppressClickRef.current) return;
                      onSelectConstellation(idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectConstellation(idx);
                      }
                    }}
                  >
                    {/* Generous invisible hit circle */}
                    <circle cx={center.x} cy={center.y} r={19} fill="transparent" />

                    {/* Soft hover/focus halo */}
                    {isHovered && !isSelected && (
                      <circle
                        cx={center.x}
                        cy={center.y}
                        r={17}
                        fill={c.palette.core}
                        fillOpacity={0.14}
                        stroke="rgba(220,200,164,0.45)"
                        strokeWidth="0.75"
                      />
                    )}

                    {/* Kindling frontier breathing ring */}
                    {isKindling && !isSelected && (
                      <circle
                        cx={center.x}
                        cy={center.y}
                        r={15}
                        fill="none"
                        stroke="rgba(164,206,242,0.45)"
                        strokeWidth="0.75"
                        strokeDasharray="2.5 3"
                        className="atlas-beacon"
                      />
                    )}

                    {/* Constellation filaments */}
                    {c.edges.map(([a, b], eIdx) => {
                      const pa = pts[a];
                      const pb = pts[b];
                      const litEdge = a < prog.litStars && b < prog.litStars;
                      return (
                        <line
                          key={eIdx}
                          x1={pa.x}
                          y1={pa.y}
                          x2={pb.x}
                          y2={pb.y}
                          stroke={litEdge ? edgeStroke : isSelected ? "rgba(168,200,234,0.44)" : "rgba(130,156,188,0.24)"}
                          strokeWidth={litEdge ? (isSelected ? 1.15 : 0.9) : 0.65}
                          strokeDasharray={litEdge ? undefined : "1.6 2.2"}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Constellation stars */}
                    {pts.map((p, sIdx) => {
                      const starLit = sIdx < prog.litStars;
                      const r = starLit ? 1.0 + p.mag * 1.15 : 0.8 + p.mag * 0.65;
                      const col = STAR_HEX[p.c];
                      return (
                        <g key={sIdx}>
                          {starLit && (
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={r * 2.4}
                              fill={col}
                              fillOpacity={isSelected ? 0.3 : 0.18}
                            />
                          )}
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={r}
                            fill={starLit ? col : isKindling || isSelected ? "#a8c6e4" : "#7e94ad"}
                            fillOpacity={starLit ? 0.96 : isKindling || isSelected ? 0.68 : 0.42}
                          />
                        </g>
                      );
                    })}

                    {/* Upright Roman numeral tag */}
                    <text
                      x={center.x}
                      y={center.y + 16.5}
                      textAnchor="middle"
                      fill={isSelected ? "#f0d4a2" : isLit ? "rgba(218,228,240,0.75)" : "rgba(148,168,192,0.52)"}
                      fontSize={isSelected ? "8.5" : "7.5"}
                      letterSpacing="0.08em"
                      style={{
                        transform: `rotate(${-diskAngle}deg)`,
                        transformOrigin: `${center.x}px ${center.y + 16.5}px`,
                        transition: isDragging ? "none" : "transform 0.85s cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                    >
                      {c.numeral}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>

          {/* Subtle glass dome specular arc */}
          <path
            d="M84 96 A130 130 0 0 1 258 84"
            fill="none"
            stroke="rgba(220,235,255,0.08)"
            strokeWidth="1.2"
            strokeLinecap="round"
            pointerEvents="none"
          />
        </svg>

        {/* Bottom-left & bottom-right tactile rotation controls */}
        <div className="pointer-events-none absolute inset-x-1 bottom-0.5 flex items-center justify-between">
          <div className="pointer-events-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNudge(-30)}
              aria-label={t.chartRotateLeft}
              title={t.chartRotateLeft}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#d8b27f]/22 bg-[#0a101d]/90 text-[#c9b48f] transition hover:border-[#d8b27f]/55 hover:text-[#f0d6a8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4.5 6.5A4.8 4.8 0 1 1 5 11.2" />
                <path d="M4.5 3.6v2.9h2.9" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => onNudge(30)}
              aria-label={t.chartRotateRight}
              title={t.chartRotateRight}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#d8b27f]/22 bg-[#0a101d]/90 text-[#c9b48f] transition hover:border-[#d8b27f]/55 hover:text-[#f0d6a8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11.5 6.5A4.8 4.8 0 1 0 11 11.2" />
                <path d="M11.5 3.6v2.9H8.6" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            onClick={onAlignActive}
            aria-label={t.chartCenterActive}
            title={t.chartCenterActive}
            className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full border border-[#d8b27f]/22 bg-[#0a101d]/90 text-[#c9b48f] transition hover:border-[#d8b27f]/55 hover:text-[#f0d6a8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60"
          >
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
              <circle cx="8" cy="8" r="3.2" />
              <path d="M8 2v2M8 12v2M2 8h2M12 8h2" />
            </svg>
          </button>
        </div>
      </div>

      <p className="mt-1 text-center text-[10.5px] tracking-[0.04em] text-[#78899c]">
        {hoveredDef ? (
          <span className="text-[#e2caa0]">
            {hoveredDef.numeral} · {hoveredDef.text[lang].name} · {hoveredDef.text[lang].alphaStar}
          </span>
        ) : (
          t.chartDragHint
        )}
      </p>
    </div>
  );
}

/* ================= Interactive Constellation Observatory Plate ================= */

interface ObservatoryPlateProps {
  constellation: ConstellationDef;
  constellationIdx: number;
  progress: ConstellationProgress;
  sessions: number;
  resonanceTier: 0 | 1 | 2 | 3;
  lang: Lang;
  onPulse: (id: string) => void;
}

function ObservatoryPlate({
  constellation,
  constellationIdx,
  progress,
  sessions,
  resonanceTier,
  lang,
  onPulse,
}: ObservatoryPlateProps) {
  const uid = useId().replace(/:/g, "");
  const t = UI[lang];
  const txt = constellation.text[lang];

  const defaultStarIdx = useMemo(() => {
    if (progress.state === "kindling" && progress.litStars < constellation.stars.length) {
      return progress.litStars;
    }
    const alphaIdx = constellation.stars.findIndex((s) => s.alpha);
    return alphaIdx >= 0 ? alphaIdx : 0;
  }, [constellation, progress.litStars, progress.state]);

  const [focusedStarIdx, setFocusedStarIdx] = useState(defaultStarIdx);
  const [hoveredStarIdx, setHoveredStarIdx] = useState<number | null>(null);
  const [ping, setPing] = useState<{ idx: number; seq: number } | null>(null);
  const [traceSeq, setTraceSeq] = useState(0);
  const [isTracing, setIsTracing] = useState(false);
  const traceTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    setFocusedStarIdx(defaultStarIdx);
    setHoveredStarIdx(null);
    setPing(null);
    setIsTracing(false);
    if (traceTimerRef.current !== undefined) {
      window.clearTimeout(traceTimerRef.current);
      traceTimerRef.current = undefined;
    }
  }, [constellation.id, defaultStarIdx]);

  useEffect(() => {
    return () => {
      if (traceTimerRef.current !== undefined) {
        window.clearTimeout(traceTimerRef.current);
      }
    };
  }, []);

  const w = 340;
  const h = 164;
  const padX = 44;
  const padY = 28;

  const { pts, bgStars } = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of constellation.stars) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    const spanX = Math.max(0.42, maxX - minX);
    const spanY = Math.max(0.42, maxY - minY);
    const scale = Math.min((w - padX * 2) / spanX, (h - padY * 2) / spanY);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    return {
      pts: constellation.stars.map((s) => ({
        x: w * 0.5 + (s.x - midX) * scale,
        y: h * 0.5 + (s.y - midY) * scale,
        star: s,
      })),
      bgStars: plateFieldStars(constellation.id),
    };
  }, [constellation]);

  const inspectedIdx = hoveredStarIdx ?? focusedStarIdx;
  const inspectedStar = constellation.stars[inspectedIdx] ?? constellation.stars[0];
  const inspectedIsLit = inspectedIdx < progress.litStars;
  const inspectedIsNext = progress.state === "kindling" && inspectedIdx === progress.litStars;

  const warm = resonanceTier >= 2;
  const litStroke = warm ? "rgba(240,210,160,0.78)" : "rgba(196,222,250,0.72)";
  const litGlow = warm ? "rgba(232,196,136,0.22)" : "rgba(148,194,244,0.22)";
  const blueprintStroke = progress.state === "kindling" ? "rgba(156,198,238,0.4)" : "rgba(140,170,204,0.3)";

  const stateLabel =
    progress.state === "lit"
      ? constellation.unlockSessions === 0
        ? t.chartOriginTag
        : t.chartStateLit
      : progress.state === "kindling"
        ? t.chartStateKindling
        : t.chartStateUncharted;

  const stateTone =
    progress.state === "lit"
      ? "text-[#e7c994]"
      : progress.state === "kindling"
        ? "text-[#a6cff0]"
        : "text-[#8ea0b3]";

  const handleStarClick = (starIdx: number) => {
    setFocusedStarIdx(starIdx);
    setPing({ idx: starIdx, seq: Date.now() });
    audio.starNote(starIdx, starIdx < progress.litStars);
  };

  const handleTrace = () => {
    setTraceSeq((n) => n + 1);
    setIsTracing(true);
    audio.constellation(constellationIdx, progress.state === "lit");
    onPulse(constellation.id);
    if (traceTimerRef.current !== undefined) {
      window.clearTimeout(traceTimerRef.current);
    }
    const totalMs = Math.min(2200, 700 + constellation.edges.length * 130);
    traceTimerRef.current = window.setTimeout(() => {
      setIsTracing(false);
      traceTimerRef.current = undefined;
    }, totalMs);
  };

  return (
    <section
      className="mt-4 border-t border-[#d8b27f]/14 pt-3.5"
      aria-label={txt.name}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] tracking-[0.12em] text-[#7f90a2]">
            <span className="tabular-nums text-[#d8b885]">{constellation.numeral}</span>
            <span aria-hidden="true">·</span>
            <span className={stateTone}>{stateLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {t.chartStarsCount(progress.litStars, progress.totalStars)}
            </span>
          </div>
          <h3 className="mt-0.5 text-[16px] font-normal tracking-[0.07em] text-[#eaeff5]">
            {txt.name}
            {lang === "zh" && (
              <span className="ml-2 text-[11px] tracking-[0.06em] text-[#788899]">
                {constellation.latin}
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-[11px] text-[#8495a8]">{txt.epithet}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleTrace}
            className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
              isTracing
                ? "border-[#e5c48c]/55 bg-[#d8b27f]/16 text-[#f2dbb2]"
                : "border-[#d8b27f]/28 bg-[#d8b27f]/[0.07] text-[#e3cca3] hover:border-[#d8b27f]/55 hover:bg-[#d8b27f]/14"
            }`}
          >
            {isTracing ? t.chartTracing : t.chartTrace}
          </button>
          <button
            type="button"
            onClick={() => onPulse(constellation.id)}
            className="whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1 text-[11px] text-[#aebcc9] transition hover:border-[#8fb0c9]/45 hover:bg-white/[0.06] hover:text-[#dce7f2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60"
          >
            {t.chartPulseSky}
          </button>
        </div>
      </div>

      {/* Interactive Observatory Star Lens */}
      <div className="relative mt-2.5 overflow-hidden rounded-xl border border-[#d8b27f]/18 bg-[#050914] shadow-[inset_0_0_26px_rgba(32,56,96,0.28)]">
        {/* Hairline brass corner markers */}
        <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 h-2 w-2 border-l border-t border-[#d8b27f]/45" aria-hidden="true" />
        <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 h-2 w-2 border-r border-t border-[#d8b27f]/45" aria-hidden="true" />

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="block h-[156px] w-full select-none"
          fill="none"
        >
          <defs>
            <radialGradient id={`lens-neb1-${uid}`} cx="44%" cy="46%" r="62%">
              <stop offset="0%" stopColor={constellation.palette.core} stopOpacity={progress.state === "lit" ? 0.3 : 0.18} />
              <stop offset="56%" stopColor={constellation.palette.mid} stopOpacity={progress.state === "lit" ? 0.2 : 0.14} />
              <stop offset="100%" stopColor="#040710" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`lens-neb2-${uid}`} cx="78%" cy="22%" r="48%">
              <stop offset="0%" stopColor={constellation.palette.accent} stopOpacity={0.12} />
              <stop offset="100%" stopColor="#040710" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width={w} height={h} fill={`url(#lens-neb1-${uid})`} />
          <rect width={w} height={h} fill={`url(#lens-neb2-${uid})`} />

          {/* Subtle engraved coordinate grid & edge scale ticks */}
          <line x1={w * 0.5} y1={8} x2={w * 0.5} y2={h - 8} stroke="rgba(164,196,232,0.08)" strokeWidth="0.6" strokeDasharray="2 4" />
          <line x1={12} y1={h * 0.5} x2={w - 12} y2={h * 0.5} stroke="rgba(164,196,232,0.08)" strokeWidth="0.6" strokeDasharray="2 4" />
          {Array.from({ length: 17 }, (_, i) => {
            const x = 20 + i * 18.75;
            const tall = i % 4 === 0;
            return (
              <g key={i}>
                <line x1={x} y1={0} x2={x} y2={tall ? 5 : 2.5} stroke="rgba(216,178,127,0.22)" strokeWidth="0.65" />
                <line x1={x} y1={h} x2={x} y2={h - (tall ? 5 : 2.5)} stroke="rgba(216,178,127,0.22)" strokeWidth="0.65" />
              </g>
            );
          })}

          {/* Background field stars */}
          {bgStars.map((st, idx) => (
            <circle
              key={idx}
              cx={st.x}
              cy={st.y}
              r={st.r}
              fill="#cde0f8"
              fillOpacity={st.op}
              className={st.twinkle ? "atlas-star-twinkle" : undefined}
              style={st.twinkle ? { animationDelay: st.delay } : undefined}
            />
          ))}

          {/* Base constellation edges */}
          {constellation.edges.map(([a, b], idx) => {
            const pa = pts[a];
            const pb = pts[b];
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const len = Math.hypot(dx, dy);
            if (len < 1) return null;
            const gapA = 5 + pa.star.mag * 2.2;
            const gapB = 5 + pb.star.mag * 2.2;
            if (len <= gapA + gapB + 1) return null;
            const inv = 1 / len;
            const x1 = pa.x + dx * inv * gapA;
            const y1 = pa.y + dy * inv * gapA;
            const x2 = pb.x - dx * inv * gapB;
            const y2 = pb.y - dy * inv * gapB;
            const isLitEdge = a < progress.litStars && b < progress.litStars;

            return (
              <g key={idx}>
                {isLitEdge && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={litGlow}
                    strokeWidth={3.6}
                    strokeLinecap="round"
                  />
                )}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isLitEdge ? litStroke : blueprintStroke}
                  strokeWidth={isLitEdge ? 1.25 : 0.9}
                  strokeDasharray={isLitEdge ? undefined : "2.5 3.5"}
                  strokeLinecap="round"
                />
                {traceSeq > 0 && isTracing && (
                  <line
                    key={`tr-${traceSeq}-${idx}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={progress.state === "lit" ? "#f2d6a2" : "#a8d2f8"}
                    strokeWidth={1.65}
                    strokeLinecap="round"
                    className="atlas-trace-edge"
                    style={{ animationDelay: `${idx * 120}ms` }}
                  />
                )}
              </g>
            );
          })}

          {/* Interactive clickable stars */}
          {pts.map((p, idx) => {
            const isLit = idx < progress.litStars;
            const isNext = progress.state === "kindling" && idx === progress.litStars;
            const isInspected = idx === inspectedIdx;
            const col = STAR_HEX[p.star.c];
            const r = 1.8 + p.star.mag * 2.1;
            const spike = r * (p.star.alpha ? 3.5 : 2.2);

            return (
              <g
                key={idx}
                role="button"
                tabIndex={0}
                aria-label={lang === "zh" ? p.star.nameZh : p.star.nameEn}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredStarIdx(idx)}
                onMouseLeave={() => setHoveredStarIdx(null)}
                onFocus={() => setFocusedStarIdx(idx)}
                onClick={() => handleStarClick(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleStarClick(idx);
                  }
                }}
              >
                {/* Generous hit target */}
                <circle cx={p.x} cy={p.y} r={14} fill="transparent" />

                {/* Click ripple ping */}
                {ping && ping.idx === idx && (
                  <circle
                    key={ping.seq}
                    cx={p.x}
                    cy={p.y}
                    r={10}
                    stroke={isLit ? "#f2d6a2" : "#9cc8f0"}
                    strokeWidth="1.2"
                    className="atlas-ping"
                  />
                )}

                {/* Trace bloom burst */}
                {traceSeq > 0 && isTracing && (
                  <circle
                    key={`bl-${traceSeq}-${idx}`}
                    cx={p.x}
                    cy={p.y}
                    r={r * 3.2}
                    fill={progress.state === "lit" ? "#f2d6a2" : "#9cc8f0"}
                    fillOpacity={0.32}
                    className="atlas-star-bloom"
                    style={{ animationDelay: `${idx * 105}ms` }}
                  />
                )}

                {/* Inspected target bracket ring */}
                {isInspected && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 6.5}
                    stroke={isLit ? "rgba(235,204,152,0.72)" : "rgba(164,206,244,0.68)"}
                    strokeWidth="0.9"
                    strokeDasharray="3 3"
                  />
                )}

                {/* Next star waiting to be kindled */}
                {isNext && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 8.5}
                    stroke="rgba(232,198,139,0.58)"
                    strokeWidth="0.85"
                    className="atlas-beacon"
                  />
                )}

                {isLit ? (
                  <>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r * 3.3}
                      fill={col}
                      fillOpacity={0.16 + p.star.mag * 0.12}
                    />
                    {(p.star.alpha || p.star.mag >= 0.84) && (
                      <path
                        d={`M${p.x - spike} ${p.y} L${p.x + spike} ${p.y} M${p.x} ${p.y - spike} L${p.x} ${p.y + spike}`}
                        stroke={col}
                        strokeOpacity={0.58}
                        strokeWidth={0.75}
                        strokeLinecap="round"
                      />
                    )}
                    <circle cx={p.x} cy={p.y} r={r} fill={col} fillOpacity={0.98} />
                    <circle cx={p.x} cy={p.y} r={r * 0.45} fill="#ffffff" fillOpacity={0.92} />
                  </>
                ) : (
                  <>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r * 1.45}
                      stroke={isNext ? "rgba(232,198,139,0.7)" : "rgba(156,194,232,0.48)"}
                      strokeWidth="0.85"
                      fill="rgba(10,18,32,0.72)"
                    />
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={Math.max(1.1, r * 0.56)}
                      fill={col}
                      fillOpacity={isNext ? 0.82 : 0.56}
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>

        {/* Live Star Dossier Bar integrated cleanly into the bottom of the lens */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-white/[0.07] bg-[#070c18]/92 px-3 py-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: STAR_HEX[inspectedStar.c],
                boxShadow: inspectedIsLit ? `0 0 8px ${STAR_HEX[inspectedStar.c]}` : undefined,
                opacity: inspectedIsLit ? 1 : 0.65,
              }}
              aria-hidden="true"
            />
            <span className="truncate font-medium text-[#dde6f0]">
              {lang === "zh" ? inspectedStar.nameZh : inspectedStar.nameEn}
            </span>
            <span className="shrink-0 tabular-nums text-[#7b8ea3]">
              {inspectedStar.spec} · {t.chartLy(inspectedStar.ly)}
            </span>
          </div>
          <span
            className={`shrink-0 text-[10.5px] ${
              inspectedIsLit
                ? "text-[#e4c58f]"
                : inspectedIsNext
                  ? "text-[#a4ccf0]"
                  : "text-[#6f8296]"
            }`}
          >
            {inspectedIsLit
              ? t.chartStarLit
              : inspectedIsNext
                ? t.chartStarNext
                : t.chartStarWaiting}
          </span>
        </div>
      </div>

      <p className="mt-1 text-right text-[10px] text-[#687a8d]">{t.chartStarHint}</p>

      {/* Constellation Lore */}
      <p className="mt-2 text-[12px] leading-[1.65] text-[#adb9c6]">{txt.lore}</p>

      {/* Kindling / Unlock Progression Hairline */}
      {progress.state !== "lit" && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#8394a6]">
            <span>
              {progress.state === "kindling"
                ? t.chartRemaining(progress.remainingSessions)
                : t.chartUnlocksAt(constellation.unlockSessions)}
            </span>
            <span className="tabular-nums text-[#b5c7d9]">
              {Math.min(sessions, constellation.unlockSessions)} / {constellation.unlockSessions}
            </span>
          </div>
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#8eb8df] to-[#e4c48e] transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.round((sessions / Math.max(1, constellation.unlockSessions)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

/* ================= Main Star Chart Atlas Panel ================= */

export function StarChartPanel({
  selectedId,
  onSelect,
  onPulse,
  onClose,
}: StarChartPanelProps) {
  const sessions = useSave((s) => s.sessions);
  const focusHistory = useSave((s) => s.focusHistory);
  const today = useSave((s) => s.today);
  const mode = useSave((s) => s.starChartMode);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  const litCount = getLitConstellationCount(sessions);
  const litStars = getLitStarCount(sessions);
  const stats = getConsistencyStats(focusHistory, today.date, today.sessions);
  const resonanceLabel = getResonanceLabel(stats.resonanceTier, lang);

  useEffect(() => {
    updateSave({ seenConstellations: litCount });
  }, [litCount]);

  const activeIdx = selectedId
    ? Math.max(0, CONSTELLATIONS.findIndex((c) => c.id === selectedId))
    : getActiveFrontierIndex(sessions);
  const activeDef = CONSTELLATIONS[activeIdx];
  const activeProg = getConstellationProgress(activeIdx, sessions);

  // Planisphere disk rotation angle: aligns selected constellation cleanly at 12-o'clock sighting meridian
  const [diskAngle, setDiskAngle] = useState(() => -activeDef.domeAngle);
  const [isDragging, setIsDragging] = useState(false);
  const [previewTier, setPreviewTier] = useState<0 | 1 | 2 | 3>(stats.resonanceTier);
  const [filter, setFilter] = useState<CatalogFilter>("all");

  useEffect(() => {
    setPreviewTier(stats.resonanceTier);
  }, [stats.resonanceTier]);

  // Smoothly slew the planisphere whenever active constellation changes from outside or catalog
  useEffect(() => {
    setDiskAngle((prev) => prev + shortestAngleDelta(prev, -activeDef.domeAngle));
  }, [activeDef.domeAngle]);

  const handleSelectConstellation = (idx: number) => {
    const def = CONSTELLATIONS[idx];
    const prog = getConstellationProgress(idx, sessions);
    onSelect(def.id);
    onPulse(def.id);
    audio.constellation(idx, prog.state === "lit");
  };

  const setMode = (next: StarChartMode) => updateSave({ starChartMode: next });

  const modeOptions: { id: StarChartMode; label: string }[] = [
    { id: "subtle", label: t.chartModeSubtle },
    { id: "clear", label: t.chartModeClear },
    { id: "stars", label: t.chartModeStars },
  ];

  const filterOptions: { id: CatalogFilter; label: string }[] = [
    { id: "all", label: `${t.chartFilterAll} (${TOTAL_CONSTELLATIONS})` },
    { id: "lit", label: `${t.chartFilterLit} (${litCount})` },
    { id: "uncharted", label: `${t.chartFilterUncharted} (${TOTAL_CONSTELLATIONS - litCount})` },
  ];

  const filteredCatalog = useMemo(() => {
    return CONSTELLATIONS.map((c, idx) => ({
      def: c,
      idx,
      prog: getConstellationProgress(idx, sessions),
    })).filter(({ prog }) => {
      if (filter === "lit") return prog.state === "lit";
      if (filter === "uncharted") return prog.state !== "lit";
      return true;
    });
  }, [filter, sessions]);

  const tierInfo = t.chartResonanceTiers[previewTier];

  return (
    <Drawer title={t.chartTitle} atlas onClose={onClose}>
      {/* Compact unboxed observatory telemetry strip */}
      <div className="mt-1 grid grid-cols-3 gap-2 border-b border-white/[0.06] pb-2.5">
        <div>
          <div className="text-[10px] tracking-[0.06em] text-[#758698]">{t.chartStatConstellations}</div>
          <div className="mt-0.5 text-[15px] font-normal tabular-nums text-[#e6edf5]">
            {litCount}
            <span className="text-[11px] text-[#66778a]"> / {TOTAL_CONSTELLATIONS}</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] tracking-[0.06em] text-[#758698]">{t.chartStatStars}</div>
          <div className="mt-0.5 text-[15px] font-normal tabular-nums text-[#e6edf5]">
            {litStars}
            <span className="text-[11px] text-[#66778a]"> / {TOTAL_CHART_STARS}</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] tracking-[0.06em] text-[#758698]">{t.chartStatStreak}</div>
          <div className="mt-0.5 text-[15px] font-normal tabular-nums text-[#e6c893]">
            {t.chartStreakDays(stats.currentStreak)}
          </div>
          <div className="text-[9.5px] tabular-nums text-[#67788a]">
            {stats.bestStreak > stats.currentStreak
              ? t.chartBestStreak(stats.bestStreak)
              : t.chartActiveDays(stats.activeDays)}
          </div>
        </div>
      </div>

      {/* Interactive Rotatable Brass Planisphere Dome */}
      <PlanisphereDome
        sessions={sessions}
        activeIdx={activeIdx}
        resonanceTier={stats.resonanceTier}
        diskAngle={diskAngle}
        isDragging={isDragging}
        onDiskAngleChange={setDiskAngle}
        onDraggingChange={setIsDragging}
        onSelectConstellation={handleSelectConstellation}
        onNudge={(delta) => setDiskAngle((prev) => prev + delta)}
        onAlignActive={() =>
          setDiskAngle((prev) => prev + shortestAngleDelta(prev, -activeDef.domeAngle))
        }
        lang={lang}
      />

      {/* Interactive Constellation Observatory Plate (Musical Star-Plucking Lens) */}
      <ObservatoryPlate
        constellation={activeDef}
        constellationIdx={activeIdx}
        progress={activeProg}
        sessions={sessions}
        resonanceTier={stats.resonanceTier}
        lang={lang}
        onPulse={onPulse}
      />

      {/* Interactive Consistency Resonance Meter & Sky Display Mode */}
      <section className="mt-4 border-t border-white/[0.07] pt-3.5" aria-label={t.chartResonancePrefix}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-[11px] text-[#8394a6]">
            <span>{t.chartResonancePrefix}</span>
            <span className="mx-1.5 text-[#4e5e6f]" aria-hidden="true">·</span>
            <span className={stats.resonanceTier >= 2 ? "text-[#e8ca94]" : "text-[#bcd2e8]"}>
              {resonanceLabel}
            </span>
          </div>

          <div
            className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/[0.08] bg-black/30 p-0.5"
            role="group"
            aria-label={t.chartModeLabel}
          >
            {modeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                aria-pressed={mode === opt.id}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-[10.5px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60 ${
                  mode === opt.id
                    ? "bg-[#d8b27f]/16 text-[#f0dab2]"
                    : "text-[#7a8a9a] hover:text-[#c0cdd9]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4-stage interactive resonance star-diamond scale */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5" role="group" aria-label={t.chartResonancePrefix}>
          {([0, 1, 2, 3] as const).map((tier) => {
            const earned = tier <= stats.resonanceTier;
            const inspecting = tier === previewTier;
            const info = t.chartResonanceTiers[tier];
            const dotColor =
              tier === 0
                ? "#bcd3ee"
                : tier === 1
                  ? "#dfd2b4"
                  : tier === 2
                    ? "#e5c48c"
                    : "#f4d38d";
            return (
              <button
                key={tier}
                type="button"
                onClick={() => setPreviewTier(tier)}
                aria-pressed={inspecting}
                className={`rounded-lg border px-2 py-1.5 text-left transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
                  inspecting
                    ? "border-[#d8b27f]/45 bg-[#d8b27f]/[0.09]"
                    : earned
                      ? "border-white/[0.1] bg-white/[0.03] hover:border-white/[0.2]"
                      : "border-white/[0.05] bg-white/[0.01] hover:border-white/[0.12]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] tabular-nums text-[#8a9bae]">{info.req}</span>
                  <span
                    className="inline-block h-2 w-2 rotate-45 transition"
                    style={{
                      backgroundColor: earned ? dotColor : "transparent",
                      border: `1px solid ${earned ? dotColor : "rgba(154,174,196,0.35)"}`,
                      boxShadow: earned ? `0 0 8px ${dotColor}80` : undefined,
                    }}
                    aria-hidden="true"
                  />
                </div>
                <div className={`mt-1 truncate text-[10.5px] ${earned ? "text-[#dce4ee]" : "text-[#748597]"}`}>
                  {info.label}
                </div>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-[#738496]">
          <span className="text-[#c8d4e0]">{tierInfo.label}</span>
          <span className="mx-1.5 text-[#4e5d6c]" aria-hidden="true">·</span>
          {tierInfo.desc}
        </p>
      </section>

      {/* 12-Constellation Engraved Star-Plate Catalog */}
      <section className="mt-4 border-t border-[#d8b27f]/14 pt-3.5" aria-label={t.chartCatalogTitle}>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10.5px] tracking-[0.18em] text-[#c9b18a]/85">
            {t.chartCatalogTitle}
          </span>
          <div className="flex items-center gap-1" role="tablist" aria-label={t.chartCatalogTitle}>
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={filter === opt.id}
                onClick={() => setFilter(opt.id)}
                className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[10.5px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
                  filter === opt.id
                    ? "bg-[#d8b27f]/16 text-[#ebd3a7]"
                    : "text-[#758697] hover:bg-white/[0.04] hover:text-[#bcc8d4]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {filteredCatalog.map(({ def: c, idx, prog }) => {
            const isSelected = c.id === activeDef.id;
            const statusText =
              prog.state === "lit"
                ? c.unlockSessions === 0
                  ? t.chartOriginTag
                  : t.chartStateLit
                : prog.state === "kindling"
                  ? t.chartStarsCount(prog.litStars, prog.totalStars)
                  : t.chartUnlocksAt(c.unlockSessions);

            return (
              <button
                key={c.id}
                type="button"
                onMouseEnter={() => {
                  if (prog.state !== "lit") audio.unchartedHover(idx);
                }}
                onFocus={(e) => {
                  if (prog.state !== "lit" && e.currentTarget.matches(":focus-visible")) {
                    audio.unchartedHover(idx);
                  }
                }}
                onClick={() => handleSelectConstellation(idx)}
                aria-pressed={isSelected}
                className={`group relative overflow-hidden rounded-xl border p-2 text-left transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
                  isSelected
                    ? "border-[#d8b27f]/55 bg-[#d8b27f]/[0.08] shadow-[0_0_20px_rgba(216,178,127,0.1)]"
                    : prog.state === "lit"
                      ? "border-white/[0.1] bg-[#0a1120]/70 hover:border-[#d8b27f]/30 hover:bg-[#0e172a]/80"
                      : "border-white/[0.06] bg-[#080d18]/65 hover:border-[#8fb0c9]/28 hover:bg-[#0c1424]/75"
                }`}
              >
                {/* Selected plate brass corner accents */}
                {isSelected && (
                  <>
                    <span className="pointer-events-none absolute left-1 top-1 h-2 w-2 border-l border-t border-[#e8c68b]/75" aria-hidden="true" />
                    <span className="pointer-events-none absolute right-1 top-1 h-2 w-2 border-r border-t border-[#e8c68b]/75" aria-hidden="true" />
                  </>
                )}

                <div className="overflow-hidden rounded-lg border border-white/[0.05] bg-[#040711]">
                  <ConstellationGlyph
                    constellation={c}
                    progress={prog}
                    resonanceTier={stats.resonanceTier}
                    size="sm"
                    className="block h-[62px] w-full transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>

                <div className="mt-1.5 flex items-baseline justify-between gap-1.5 px-0.5">
                  <span
                    className={`truncate text-[12px] ${
                      isSelected
                        ? "text-[#f2dfc0]"
                        : prog.state === "lit"
                          ? "text-[#dbe4ee]"
                          : prog.state === "kindling"
                            ? "text-[#b6cde2]"
                            : "text-[#8394a6]"
                    }`}
                  >
                    {c.text[lang].name}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] tabular-nums ${
                      isSelected ? "text-[#e2c28c]" : "text-[#67788a]"
                    }`}
                  >
                    {c.numeral}
                  </span>
                </div>

                <div className="mt-0.5 flex items-center justify-between gap-1 px-0.5 text-[10px] tabular-nums">
                  <span
                    className={
                      prog.state === "lit"
                        ? "text-[#e2c490]/85"
                        : prog.state === "kindling"
                          ? "text-[#9cc5e4]"
                          : "text-[#6c7d8f]"
                    }
                  >
                    {statusText}
                  </span>
                  <span className="text-[#5d6e80]">{c.ra}</span>
                </div>

                {/* Subtle bottom kindling progress hairline */}
                <div className="mt-1.5 h-[1.5px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full ${
                      prog.state === "lit"
                        ? "bg-[#e3c28b]/75"
                        : prog.state === "kindling"
                          ? "bg-[#8ebee4]/75"
                          : "bg-transparent"
                    }`}
                    style={{
                      width: `${prog.state === "lit" ? 100 : Math.round(prog.ratio * 100)}%`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <p className="mt-4 text-center text-[11px] text-[#6a7b8d]">{t.chartCanvasHint}</p>
    </Drawer>
  );
}

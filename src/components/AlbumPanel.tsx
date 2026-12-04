import { useEffect, useMemo, useState } from "react";
import { audio } from "../audio/engine";
import {
  EXPANSE_DESTINATIONS,
  SOL_DESTINATIONS,
  fmtLyLocalized,
  getDestination,
  getSectorDestinations,
  getSectorGateInfo,
  parseFrontierIndex,
  resolveTargetDestId,
  type Destination,
  type SectorId,
} from "../data/destinations";
import {
  getDiscoveredPhenomenaCount,
  PHENOMENA,
} from "../data/phenomena";
import { updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { UI, fmtKmLocalized } from "../i18n";
import { Drawer } from "./Panels";
import { PhenomenonGallery } from "./PhenomenonCard";
import { PostcardArt, PostcardStamp } from "./Postcard";

const ROUTE_P0 = { x: 38, y: 78 };
const ROUTE_P1 = { x: 196, y: 34 };
const ROUTE_P2 = { x: 354, y: 72 };

function routePoint(t: number) {
  const u = 1 - t;
  const x = u * u * ROUTE_P0.x + 2 * u * t * ROUTE_P1.x + t * t * ROUTE_P2.x;
  const y = u * u * ROUTE_P0.y + 2 * u * t * ROUTE_P1.y + t * t * ROUTE_P2.y;
  const dx = 2 * u * (ROUTE_P1.x - ROUTE_P0.x) + 2 * t * (ROUTE_P2.x - ROUTE_P1.x);
  const dy = 2 * u * (ROUTE_P1.y - ROUTE_P0.y) + 2 * t * (ROUTE_P2.y - ROUTE_P1.y);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { x, y, angle };
}

const ROUTE_STARS: readonly { x: number; y: number; r: number; o: number; delay: string }[] = [
  { x: 58, y: 20, r: 0.9, o: 0.55, delay: "0s" },
  { x: 112, y: 16, r: 0.7, o: 0.4, delay: "-1.4s" },
  { x: 158, y: 88, r: 0.85, o: 0.45, delay: "-2.8s" },
  { x: 214, y: 18, r: 1.0, o: 0.6, delay: "-0.9s" },
  { x: 268, y: 94, r: 0.8, o: 0.4, delay: "-3.6s" },
  { x: 318, y: 24, r: 0.9, o: 0.55, delay: "-2.1s" },
  { x: 364, y: 38, r: 0.75, o: 0.45, delay: "-4.1s" },
  { x: 92, y: 100, r: 0.7, o: 0.35, delay: "-1.9s" },
  { x: 292, y: 102, r: 0.65, o: 0.38, delay: "-0.4s" },
];

const SECTORS: readonly SectorId[] = ["sol", "expanse", "frontier"];

function MiniPlanetGlyph({
  dest,
  unlocked,
  active,
}: {
  dest: Destination;
  unlocked: boolean;
  active: boolean;
}) {
  const accent = dest.atmosphere.accent;
  const fill = unlocked ? accent : "#3c4958";
  const op = unlocked ? 1 : active ? 0.82 : 0.48;

  if (dest.renderKind === "blackhole") {
    return (
      <g opacity={op}>
        <ellipse
          cx="0"
          cy="0"
          rx="11"
          ry="3.1"
          fill="none"
          stroke={unlocked ? accent : "#566373"}
          strokeWidth="1.4"
          transform="rotate(-14)"
          opacity={unlocked ? 0.92 : 0.55}
        />
        <circle r="4.6" fill="#040508" stroke={unlocked ? "#fff0d4" : "#5c6978"} strokeWidth="0.9" />
        <path
          d="M-10.2 2.4 A11 3.1 -14 0 0 10.2 -2.4"
          fill="none"
          stroke={unlocked ? "#ffebd0" : "#6a7786"}
          strokeWidth="1.15"
        />
      </g>
    );
  }

  if (dest.renderKind === "pulsar") {
    return (
      <g opacity={op}>
        <line
          x1="-10.5"
          y1="-5.2"
          x2="10.5"
          y2="5.2"
          stroke={unlocked ? "#d8f2ff" : "#596878"}
          strokeWidth="1.35"
          strokeLinecap="round"
          opacity={unlocked ? 0.9 : 0.55}
        />
        <circle r="5.4" fill="none" stroke={fill} strokeWidth="0.8" strokeDasharray="1.8 1.6" opacity="0.7" />
        <circle r="2.8" fill={unlocked ? "#f2fbff" : fill} />
      </g>
    );
  }

  if (dest.renderKind === "binary") {
    return (
      <g opacity={op}>
        <ellipse cx="0" cy="0" rx="8.8" ry="3.8" fill="none" stroke={fill} strokeWidth="0.7" strokeDasharray="2 2" opacity="0.55" />
        <circle cx="-3.8" cy="-1.2" r="3.9" fill={unlocked ? accent : "#495768"} />
        <circle cx="4.3" cy="1.8" r="2.6" fill={unlocked ? "#8bc4f6" : "#3a4654"} />
      </g>
    );
  }

  if (dest.renderKind === "nebula") {
    return (
      <g opacity={op}>
        <ellipse cx="-2.1" cy="-0.6" rx="5.2" ry="4.4" fill={fill} opacity="0.34" />
        <ellipse cx="2.5" cy="1.1" rx="4.4" ry="3.5" fill={unlocked ? "#8ac9e8" : "#445262"} opacity="0.36" />
        <circle r="5.6" fill="none" stroke={fill} strokeWidth="0.9" opacity="0.72" />
        <circle r="1.4" fill={unlocked ? "#fff8ec" : "#778594"} />
      </g>
    );
  }

  if (dest.renderKind === "superring") {
    return (
      <g opacity={op}>
        <ellipse cx="0" cy="0" rx="12.2" ry="3.6" fill="none" stroke={unlocked ? accent : "#566373"} strokeWidth="1.1" transform="rotate(-18)" opacity="0.72" />
        <ellipse cx="0" cy="0" rx="9.2" ry="2.6" fill="none" stroke={unlocked ? "#f5e2ba" : "#5d6b7a"} strokeWidth="1.25" transform="rotate(-18)" opacity="0.88" />
        <circle r="4.6" fill={fill} />
        <path d="M-11.5 3.7 A12.2 3.6 -18 0 0 11.5 -3.7" fill="none" stroke={unlocked ? "#f6e5c0" : "#677585"} strokeWidth="1.1" />
      </g>
    );
  }

  if (dest.renderKind === "exo_planet") {
    return (
      <g opacity={op}>
        <circle r="5.4" fill={fill} />
        {unlocked && (
          <>
            <path d="M0 -5.4 A5.4 5.4 0 0 1 0 5.4 Z" fill="#1b2638" opacity="0.58" />
            <path d="M0 -5.1 Q1.2 0 0 5.1" stroke="#ffd8b4" strokeWidth="1.15" fill="none" opacity="0.88" />
          </>
        )}
      </g>
    );
  }

  const kind = dest.solBodyId ?? "pluto";
  if (kind === "belt") {
    return (
      <g opacity={op}>
        <ellipse cx="0" cy="0" rx="8.5" ry="4.2" fill="none" stroke={fill} strokeWidth="0.7" strokeDasharray="1.6 1.8" opacity="0.65" />
        {[
          { x: -5.4, y: -1.4, r: 1.3 },
          { x: -2.2, y: 1.8, r: 1.55 },
          { x: 1.2, y: -1.7, r: 1.2 },
          { x: 4.5, y: 0.8, r: 1.4 },
          { x: 0.2, y: 0.2, r: 1.0 },
        ].map((rock, idx) => (
          <circle key={idx} cx={rock.x} cy={rock.y} r={rock.r} fill={fill} />
        ))}
      </g>
    );
  }

  if (kind === "saturn") {
    return (
      <g opacity={op}>
        <ellipse
          cx="0"
          cy="0"
          rx="11.2"
          ry="3.1"
          fill="none"
          stroke={unlocked ? "#f0dca8" : "#566373"}
          strokeWidth="1.25"
          transform="rotate(-17)"
          opacity={unlocked ? 0.82 : 0.55}
        />
        <circle r="5.6" fill={fill} />
        <path d="M-4.6 -1.5 Q0 -2.6 4.6 -1.5" stroke="rgba(255,255,255,0.28)" strokeWidth="0.9" fill="none" />
        <path
          d="M-10.7 3.3 A11.2 3.1 -17 0 0 10.7 -3.3"
          fill="none"
          stroke={unlocked ? "#f5e3b5" : "#627080"}
          strokeWidth="1.2"
          opacity={unlocked ? 0.94 : 0.55}
        />
      </g>
    );
  }

  if (kind === "jupiter") {
    return (
      <g opacity={op}>
        <circle r="6.8" fill={fill} />
        {unlocked && (
          <>
            <path d="M-6.1 -2.2 Q0 -3.1 6.1 -2.2" stroke="rgba(255,238,210,0.42)" strokeWidth="1.1" fill="none" />
            <path d="M-6.4 0.8 Q0 0.1 6.4 0.8" stroke="rgba(130,72,42,0.45)" strokeWidth="1.2" fill="none" />
            <ellipse cx="2.1" cy="2.1" rx="1.6" ry="1.0" fill="#d96b4a" opacity="0.88" />
          </>
        )}
      </g>
    );
  }

  if (kind === "earth") {
    return (
      <g opacity={op}>
        <circle r="5.6" fill={fill} />
        {unlocked && (
          <>
            <path d="M-2.6 -2.6 Q0.2 -3.4 2.1 -1.2 Q1.1 0.8 -1.8 0.4 Z" fill="#6db58c" opacity="0.72" />
            <path d="M-3.8 1.5 Q0 2.6 3.8 1.1" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" fill="none" strokeLinecap="round" />
          </>
        )}
      </g>
    );
  }

  if (kind === "moon") {
    return (
      <g opacity={op}>
        <circle r="4.2" fill={fill} />
        {unlocked && (
          <>
            <circle cx="-1.3" cy="-0.9" r="0.95" fill="rgba(70,80,95,0.42)" />
            <circle cx="1.4" cy="1.1" r="0.7" fill="rgba(70,80,95,0.36)" />
          </>
        )}
      </g>
    );
  }

  if (kind === "mars") {
    return (
      <g opacity={op}>
        <circle r="4.8" fill={fill} />
        {unlocked && (
          <>
            <path d="M-2 -3.9 Q0 -4.5 2 -3.9" stroke="rgba(255,235,220,0.58)" strokeWidth="1" fill="none" strokeLinecap="round" />
            <circle cx="1.1" cy="0.8" r="1.4" fill="rgba(128,44,24,0.35)" />
          </>
        )}
      </g>
    );
  }

  if (kind === "neptune") {
    return (
      <g opacity={op}>
        <circle r="5.5" fill={fill} />
        {unlocked && (
          <path d="M-4.3 -1.2 Q0 -2.1 4.3 -1.2" stroke="rgba(180,226,255,0.42)" strokeWidth="0.95" fill="none" />
        )}
      </g>
    );
  }

  return (
    <g opacity={op}>
      <circle r="4.1" fill={fill} />
      {unlocked && (
        <path d="M-0.4 -0.9 C-1.4 -1.8, -2.5 -0.4, -0.4 1.3 C1.7 -0.4, 0.6 -1.8, -0.4 -0.9 Z" fill="rgba(252,240,248,0.68)" />
      )}
    </g>
  );
}

function SectorRouteMap({
  sector,
  sectorDests,
  unlockedAt,
  hoveredId,
  onHover,
  onOpenBody,
  onPlotCourse,
}: {
  sector: SectorId;
  sectorDests: Destination[];
  unlockedAt: Record<string, number>;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  onOpenBody: (id: string) => void;
  onPlotCourse: (id: string) => void;
}) {
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const lang = useSave((s) => s.lang);
  const phase = useVoyage((s) => s.phase);
  const legP = useVoyage((s) => s.legP);
  const warping = useVoyage((s) => s.warping);
  const t = UI[lang];

  const [inspectedId, setInspectedId] = useState<string | null>(null);

  useEffect(() => {
    setInspectedId(null);
  }, [sector]);

  const targetId = resolveTargetDestId(currentDestId, plannedDestId, unlockedSectors, frontierCount);
  const originDest = getDestination(currentDestId);
  const targetDest = getDestination(targetId);
  const isCruising = phase === "focus";
  const pct = Math.round(legP * 100);

  // For Deep Frontier with many stops, show a clean sliding window of up to 8 stops so nodes stay legible
  const mapDests = useMemo(() => {
    if (sectorDests.length <= 8) return sectorDests;
    const focusIdx = sectorDests.findIndex((d) => d.id === currentDestId || d.id === targetId);
    const end = focusIdx >= 0 ? Math.min(sectorDests.length, Math.max(8, focusIdx + 2)) : sectorDests.length;
    return sectorDests.slice(Math.max(0, end - 8), end);
  }, [sectorDests, currentDestId, targetId]);

  const count = Math.max(1, mapDests.length);
  const denom = Math.max(1, count - 1);

  const oIdx = mapDests.findIndex((d) => d.id === currentDestId);
  const tIdx = mapDests.findIndex((d) => d.id === targetId);
  const shipInSector = oIdx >= 0 || (isCruising && tIdx >= 0);

  let shipT = 0;
  let shipReverse = false;
  if (oIdx >= 0 && tIdx >= 0) {
    if (isCruising) {
      shipT = (oIdx + (tIdx - oIdx) * legP) / denom;
      shipReverse = tIdx < oIdx;
    } else {
      shipT = oIdx / denom;
    }
  } else if (oIdx >= 0) {
    shipT = oIdx / denom;
  } else if (tIdx >= 0) {
    shipT = Math.max(0, (tIdx * legP) / denom);
  }

  const shipPos = routePoint(Math.max(0, Math.min(1, shipT)));
  const shipFacing = isCruising && shipReverse ? shipPos.angle + 180 : shipPos.angle;

  const progressSteps = 28;
  const maxStepT = shipInSector ? Math.max(0.005, Math.min(1, shipT)) : 0;
  const progressPath = shipInSector
    ? Array.from({ length: progressSteps + 1 }, (_, i) => {
        const pt = routePoint((i / progressSteps) * maxStepT);
        return `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }).join(" ")
    : "";

  const fallbackDest =
    (oIdx >= 0 ? mapDests[oIdx] : null) ??
    (tIdx >= 0 ? mapDests[tIdx] : null) ??
    mapDests[0];

  const activeDest =
    mapDests.find((d) => d.id === hoveredId) ??
    mapDests.find((d) => d.id === inspectedId) ??
    fallbackDest;

  const activeText = activeDest.text[lang];
  const activeUnlocked = !!unlockedAt[activeDest.id];
  const activeIsCurrent = activeDest.id === currentDestId;
  const activeIsPlanned = plannedDestId === activeDest.id;
  const activeIsNaturalTarget = activeDest.id === targetId;

  const canPlotActive =
    !warping &&
    !isCruising &&
    !activeIsCurrent &&
    (activeUnlocked || activeIsNaturalTarget);

  const activeSolIdx = SOL_DESTINATIONS.findIndex((d) => d.id === activeDest.id);
  const activeCumKm =
    activeSolIdx > 0
      ? SOL_DESTINATIONS.slice(1, activeSolIdx + 1).reduce((sum, b) => sum + b.legKm, 0)
      : activeDest.legKm;

  const statusDest = isCruising ? targetDest : originDest;
  const statusLine = isCruising
    ? t.routeEnRoute(targetDest.text[lang].name, pct)
    : t.routeDockedAt(originDest.text[lang].name);

  const coronaPrimary =
    sector === "sol" ? "#ffd79a" : sector === "expanse" ? "#a8d2ff" : "#e8b4ff";
  const coronaSecondary =
    sector === "sol" ? "#e8a95b" : sector === "expanse" ? "#6d9ae6" : "#a870d8";

  return (
    <div className="mb-4 overflow-hidden rounded-[9px] border border-[#d8b27f]/18 bg-[#070b13]/90 shadow-[inset_0_1px_0_rgba(var(--planet-rim),0.14)]">
      {/* Top telemetry header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] px-3 py-1.5">
        <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.2em] text-[#8392a0]">
          {t.sectorCodes[sector]} · {t.sectorNames[sector]}
        </span>
        <span
          className="font-mono-tech text-[10px] tabular-nums"
          style={{ color: statusDest.atmosphere.accent }}
        >
          {statusLine}
        </span>
      </div>

      {/* Interactive orbital chart */}
      <svg
        viewBox="0 0 384 114"
        className="block h-auto w-full select-none"
        role="group"
        aria-label={t.sectorNames[sector]}
        onMouseLeave={() => onHover(null)}
      >
        <defs>
          <radialGradient id={`routeGlow-${sector}`} cx="0%" cy="56%" r="55%">
            <stop offset="0%" stopColor={coronaPrimary} stopOpacity="0.3" />
            <stop offset="35%" stopColor={coronaSecondary} stopOpacity="0.1" />
            <stop offset="100%" stopColor="#070b13" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`routeArc-${sector}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={coronaSecondary} stopOpacity="0.55" />
            <stop offset="55%" stopColor="#d8b27f" stopOpacity="0.82" />
            <stop offset="100%" stopColor={statusDest.atmosphere.accent} stopOpacity="0.95" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="384" height="114" fill={`url(#routeGlow-${sector})`} />
        <circle cx="-22" cy="64" r="30" fill={coronaPrimary} opacity="0.2" />
        <circle cx="-24" cy="64" r="24" fill={coronaPrimary} opacity="0.42" />

        {[94, 166, 242, 326].map((r) => (
          <circle
            key={r}
            cx="-24"
            cy="64"
            r={r}
            fill="none"
            stroke="rgba(216,178,127,0.065)"
            strokeWidth="0.75"
            strokeDasharray="2 4"
          />
        ))}

        {ROUTE_STARS.map((st, idx) => (
          <circle
            key={idx}
            cx={st.x}
            cy={st.y}
            r={st.r}
            fill="#dce8f8"
            opacity={st.o}
            className="postcard-twinkle"
            style={{ animationDelay: st.delay }}
          />
        ))}

        {/* Full dashed orbital arc */}
        <path
          d={`M${ROUTE_P0.x} ${ROUTE_P0.y} Q${ROUTE_P1.x} ${ROUTE_P1.y} ${ROUTE_P2.x} ${ROUTE_P2.y}`}
          fill="none"
          stroke="rgba(255,255,255,0.13)"
          strokeWidth="1.2"
          strokeDasharray="2.5 3.5"
        />

        {/* Traversed trajectory when ship is in this sector */}
        {progressPath && (
          <path
            d={progressPath}
            fill="none"
            stroke={`url(#routeArc-${sector})`}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}

        {/* Celestial Body Nodes */}
        {mapDests.map((d, i) => {
          const pos = routePoint(count === 1 ? 0.5 : i / denom);
          const unlocked = !!unlockedAt[d.id];
          const isCurrent = d.id === currentDestId;
          const isTarget = d.id === targetId;
          const isPlanned = d.id === plannedDestId;
          const isFocused = activeDest.id === d.id;
          const dt = d.text[lang];
          const shortCode = d.code.split("-")[1] ?? String(i).padStart(2, "0");

          return (
            <g
              key={d.id}
              transform={`translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`}
              role="button"
              tabIndex={0}
              aria-label={unlocked ? t.viewPostcardAria(dt.name) : `${dt.name} · ${t.lockedLabel}`}
              className="dial-node cursor-pointer outline-none"
              onMouseEnter={() => onHover(d.id)}
              onFocus={() => onHover(d.id)}
              onBlur={() => onHover(null)}
              onClick={() => {
                setInspectedId(d.id);
              }}
              onDoubleClick={() => {
                if (unlocked) onOpenBody(d.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (unlocked && inspectedId === d.id) onOpenBody(d.id);
                  else setInspectedId(d.id);
                }
              }}
            >
              <circle r="15" fill="transparent" />

              {isFocused && (
                <circle
                  r={d.renderKind === "superring" || d.solBodyId === "saturn" || d.renderKind === "blackhole" ? 13 : 11}
                  fill={unlocked ? `${d.atmosphere.accent}18` : "rgba(216,178,127,0.06)"}
                  stroke={unlocked ? d.atmosphere.accent : "rgba(216,178,127,0.45)"}
                  strokeWidth="0.9"
                  strokeDasharray={unlocked ? undefined : "2 2"}
                />
              )}

              {isPlanned && (
                <g>
                  <circle r="12.2" fill="none" stroke="#f0d29c" strokeWidth="0.9" strokeDasharray="3 2" />
                  <path d="M0 -15.2v2.4M0 12.8v2.4M-15.2 0h2.4M12.8 0h2.4" stroke="#f0d29c" strokeWidth="0.8" />
                </g>
              )}

              {isTarget && !isPlanned && (
                <circle
                  r="10.2"
                  fill="none"
                  stroke={d.atmosphere.accent}
                  strokeWidth="0.7"
                  opacity="0.65"
                  className="postcard-beacon"
                />
              )}

              {isCurrent && !isCruising && (
                <circle
                  r="9.2"
                  fill="none"
                  stroke="#e8c68b"
                  strokeWidth="0.85"
                  opacity="0.72"
                />
              )}

              <MiniPlanetGlyph
                dest={d}
                unlocked={unlocked}
                active={isCurrent || isTarget || isFocused || isPlanned}
              />

              <text
                y="18.5"
                textAnchor="middle"
                fontSize="7"
                fontFamily="'JetBrains Mono', ui-monospace, monospace"
                fill={isFocused ? "#e8d7bc" : unlocked ? "#8a9aa8" : "#4b5866"}
              >
                {shortCode}
              </text>
            </g>
          );
        })}

        {/* Live miniature Deep Space Freighter */}
        {shipInSector && (
          <g
            transform={`translate(${shipPos.x.toFixed(1)} ${(shipPos.y - (isCruising ? 0 : 14)).toFixed(1)}) rotate(${(isCruising ? shipFacing : 0).toFixed(1)})`}
            pointerEvents="none"
          >
            {isCruising && (
              <ellipse
                cx="-6.5"
                cy="0"
                rx="4.8"
                ry="1.7"
                fill="#f3bd78"
                opacity="0.78"
                className="dial-thruster"
              />
            )}
            <path
              d="M5.4 0 L-3.6 -3.2 L-1.8 0 L-3.6 3.2 Z"
              fill="#f2ddb4"
              stroke="#2a2117"
              strokeWidth="0.6"
            />
            <circle cx="0.6" cy="0" r="1" fill="#ffffff" opacity="0.9" />
          </g>
        )}
      </svg>

      {/* Bottom interactive stop readout + Plot Course / Open Postcard actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] bg-[#0a0f18]/85 px-3 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="shrink-0 font-mono-tech text-[9.5px] tabular-nums text-[#70808e]">
            {activeDest.code}
          </span>
          <span className="truncate font-medium text-[#e4d7c2]">{activeText.name}</span>
          {activeUnlocked && (
            <span className="truncate text-[10.5px] text-[#7a8a98]">· {activeText.station}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {activeIsCurrent ? (
            <span className="whitespace-nowrap font-mono-tech text-[9.5px] text-[#d8b27f]">
              {t.routeCurrentOrbit}
            </span>
          ) : canPlotActive ? (
            <button
              type="button"
              onClick={() => onPlotCourse(activeDest.id)}
              className={`shrink-0 whitespace-nowrap rounded-[4px] border px-2 py-0.5 font-mono-tech text-[9.5px] transition ${
                activeIsPlanned
                  ? "border-[#e6c58f]/60 bg-[#d8b27f]/18 text-[#f4dfb8]"
                  : "border-white/14 bg-white/[0.03] text-[#c8d4df] hover:border-[#d8b27f]/45 hover:text-[#f0dbb5]"
              }`}
            >
              {activeIsPlanned ? t.btnCoursePlotted : t.btnPlotCourse}
            </button>
          ) : !activeUnlocked ? (
            <span className="shrink-0 whitespace-nowrap font-mono-tech text-[9.5px] tabular-nums text-[#6d7c8a]">
              {activeDest.sector === "sol"
                ? t.routeUnchartedStop(fmtKmLocalized(activeCumKm, lang))
                : fmtLyLocalized(activeDest.legLy, lang)}
            </span>
          ) : null}

          {activeUnlocked && (
            <button
              type="button"
              onClick={() => onOpenBody(activeDest.id)}
              className="shrink-0 whitespace-nowrap font-mono-tech text-[10px] text-[#dfbf8a] transition hover:text-[#f5deb3]"
            >
              {t.routeClickPostcard}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AlbumPanel({
  onClose,
  focusId,
  initialTab,
  onEngageWarp,
}: {
  onClose: () => void;
  focusId?: string | null;
  initialTab?: "postcards" | "phenomena";
  onEngageWarp?: (gate: "heliopause" | "horizon") => void;
}) {
  const unlockedAt = useSave((s) => s.unlockedAt);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const takeaways = useSave((s) => s.takeaways);
  const lang = useSave((s) => s.lang);
  const phase = useVoyage((s) => s.phase);
  const warping = useVoyage((s) => s.warping);
  const t = UI[lang];

  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  const [flipped, setFlipped] = useState(false);
  const [hoveredBodyId, setHoveredBodyId] = useState<string | null>(null);
  const [sector, setSector] = useState<SectorId>(() =>
    focusId ? getDestination(focusId).sector : getDestination(currentDestId).sector
  );

  const phenomena = useSave((s) => s.phenomena);
  const seenPhenomena = useSave((s) => s.seenPhenomena);
  const cosmicDew = useSave((s) => s.cosmicDew);
  const starlightAura = useSave((s) => s.starlightAura);
  const [tab, setTab] = useState<"postcards" | "phenomena">(initialTab ?? "postcards");

  const unlockedList = useMemo(() => {
    const sol = SOL_DESTINATIONS.filter((d) => !!unlockedAt[d.id]);
    const exp = EXPANSE_DESTINATIONS.filter((d) => !!unlockedAt[d.id]);
    const frontierIndices = Object.keys(unlockedAt)
      .map((id) => parseFrontierIndex(id))
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    const frontier = frontierIndices.map((n) => getDestination(`drift:${n}`));
    return [...sol, ...exp, ...frontier];
  }, [unlockedAt]);

  const totalUnlockedCount = unlockedList.length;
  const discoveredPhenomenaCount = useMemo(
    () => getDiscoveredPhenomenaCount(phenomena),
    [phenomena]
  );
  const hasUnreadPhenomena = discoveredPhenomenaCount > seenPhenomena;
  const activeAuraId =
    starlightAura && starlightAura.expiresAt > Date.now() ? starlightAura.id : null;

  useEffect(() => {
    updateSave({ seenCards: totalUnlockedCount });
  }, [totalUnlockedCount]);

  useEffect(() => {
    if (tab === "phenomena" && discoveredPhenomenaCount > seenPhenomena) {
      updateSave({ seenPhenomena: discoveredPhenomenaCount });
    }
  }, [tab, discoveredPhenomenaCount, seenPhenomena]);

  useEffect(() => {
    if (focusId) {
      setTab("postcards");
      setOpenId(focusId);
      setSector(getDestination(focusId).sector);
      setFlipped(false);
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [focusId, initialTab]);

  const handlePlotCourse = (destId: string) => {
    if (warping || phase === "focus") return;
    if (plannedDestId === destId) {
      voyage.plotCourse(null);
    } else {
      voyage.plotCourse(destId);
    }
    audio.poke("astrolabe");
  };

  const openDest = openId && unlockedAt[openId] ? getDestination(openId) : null;

  if (openDest) {
    const bt = openDest.text[lang];
    const ts = unlockedAt[openDest.id];
    const date = new Date(ts).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const shortDate = new Date(ts).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      month: "2-digit",
      day: "2-digit",
    });

    const solIdx = SOL_DESTINATIONS.findIndex((b) => b.id === openDest.id);
    const distDisplay =
      openDest.sector === "sol"
        ? solIdx === 0
          ? t.originLabel
          : fmtKmLocalized(
              SOL_DESTINATIONS.slice(1, solIdx + 1).reduce((a, b) => a + b.legKm, 0),
              lang
            )
        : fmtLyLocalized(openDest.legLy, lang);

    const unlockedPos = unlockedList.findIndex((b) => b.id === openDest.id);
    const canCycle = unlockedList.length > 1;
    const stepCard = (dir: -1 | 1) => {
      if (!canCycle) return;
      const next = unlockedList[(unlockedPos + dir + unlockedList.length) % unlockedList.length];
      setOpenId(next.id);
      setSector(next.sector);
      setFlipped(false);
    };

    const latestNote = takeaways.find((n) => n.bodyId === openDest.id);

    return (
      <Drawer title={t.postcardTitle} wide onClose={onClose}>
        <div className="mb-3 mt-1 flex items-center justify-between gap-2">
          <button
            onClick={() => {
              setOpenId(null);
              setFlipped(false);
            }}
            className="text-[12px] text-[#8795a3] transition hover:text-[#cfd8e0]"
          >
            {t.backToAlbum}
          </button>
          {canCycle && (
            <div className="flex items-center gap-1.5 font-mono-tech text-[11px] tabular-nums text-[#76848f]">
              <button
                onClick={() => stepCard(-1)}
                aria-label={lang === "en" ? "Previous postcard" : "上一张明信片"}
                className="flex h-6 w-6 items-center justify-center rounded-[4px] border border-white/10 text-[#9aa7b4] transition hover:border-white/20 hover:bg-white/5 hover:text-[#dce4ec]"
              >
                ‹
              </button>
              <span className="min-w-[34px] text-center">
                {unlockedPos + 1} / {unlockedList.length}
              </span>
              <button
                onClick={() => stepCard(1)}
                aria-label={lang === "en" ? "Next postcard" : "下一张明信片"}
                className="flex h-6 w-6 items-center justify-center rounded-[4px] border border-white/10 text-[#9aa7b4] transition hover:border-white/20 hover:bg-white/5 hover:text-[#dce4ec]"
              >
                ›
              </button>
            </div>
          )}
        </div>

        <div className="flip-wrap">
          <button
            className={`flip ${flipped ? "is-flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? t.flipToFront : t.flipToBack}
          >
            <div className="flip-face">
              <PostcardArt kind={openDest.id} />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-[#05080f]/85 via-[#05080f]/35 to-transparent px-3.5 pb-2.5 pt-10 text-left">
                <span className="font-editorial shrink-0 text-[19px] font-medium leading-none tracking-[0.1em] text-[#f2e8d8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {bt.name}
                </span>
                <span className="text-right text-[11px] leading-tight text-[#c4d0dc] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {bt.tagline}
                </span>
              </div>
            </div>

            <div className="flip-face flip-back">
              <div className="relative flex h-full w-full p-3.5 text-left">
                <div className="pointer-events-none absolute inset-2 rounded-[6px] border border-[#b59c79]/20" />

                <div className="flex min-w-0 flex-[1.35] flex-col justify-between pr-3">
                  <div className="flex items-center gap-1.5 font-mono-tech text-[8.5px] tracking-[0.16em] text-[#a08d74]">
                    <span>{t.postcardHeader}</span>
                  </div>

                  <div className="my-auto space-y-1.5 py-1">
                    <p className="text-[11.5px] leading-[1.6] text-[#e2d7c5]">
                      {bt.blurb}
                    </p>
                    {latestNote && (
                      <div className="border-l border-[#d8b27f]/45 pl-2">
                        <div className="font-mono-tech text-[7.5px] uppercase tracking-[0.16em] text-[#b89f7c]/85">
                          {t.postcardMarginLabel}
                        </div>
                        <p className="font-editorial line-clamp-2 text-[12px] italic leading-snug text-[#f1dfc0]">
                          “{latestNote.text}”
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-0.5 font-mono-tech text-[9.5px] leading-snug tabular-nums text-[#9a8870]">
                    <div>{t.arrivedOn(date)}</div>
                    <div>{t.routeDist(distDisplay)}</div>
                  </div>
                </div>

                <div className="my-1.5 w-px shrink-0 bg-gradient-to-b from-transparent via-[#b59c79]/30 to-transparent" />

                <div className="relative flex flex-[0.92] flex-col justify-between pl-3">
                  <div className="relative flex justify-end">
                    <svg
                      viewBox="0 0 86 42"
                      className="pointer-events-none absolute -left-2 top-3 h-10 w-20 opacity-50"
                      fill="none"
                      stroke="#b89f7c"
                      aria-hidden="true"
                    >
                      <circle cx="20" cy="21" r="15" strokeWidth=".9" />
                      <circle cx="20" cy="21" r="12" strokeWidth=".5" strokeDasharray="1.5 2" />
                      <text
                        x="20"
                        y="20"
                        textAnchor="middle"
                        fontSize="5.2"
                        letterSpacing=".6"
                        fill="#b89f7c"
                        stroke="none"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {openDest.code}
                      </text>
                      <text
                        x="20"
                        y="26.5"
                        textAnchor="middle"
                        fontSize="4.8"
                        fill="#b89f7c"
                        stroke="none"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {shortDate}
                      </text>
                      <path d="M36 14 Q45 10 54 14 T72 14" strokeWidth=".75" />
                      <path d="M36 20 Q45 16 54 20 T72 20" strokeWidth=".75" />
                      <path d="M36 26 Q45 22 54 26 T72 26" strokeWidth=".75" />
                    </svg>
                    <PostcardStamp kind={openDest.id} />
                  </div>

                  <div className="space-y-2 pb-0.5">
                    <div className="border-b border-[#b59c79]/25 pb-0.5 text-[11px] font-medium tracking-[0.06em] text-[#dfd1bc]">
                      {bt.station}
                    </div>
                    <div className="border-b border-[#b59c79]/20 pb-0.5 text-[10px] text-[#a7957d]">
                      {bt.name} · {bt.tagline}
                    </div>
                    <div className="border-b border-[#b59c79]/15 pb-0.5 font-mono text-[9px] tracking-[0.14em] text-[#867661]">
                      VIA FREIGHTER · {openDest.code}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </button>
        </div>

        <p className="mt-3 text-center text-[11.5px] text-[#73828f]">{t.flipHint}</p>
      </Drawer>
    );
  }

  const sectorUnlocked = unlockedSectors.includes(sector);
  const sectorDests = getSectorDestinations(sector, frontierCount, currentDestId, plannedDestId);
  const currentSector = getDestination(currentDestId).sector;
  const gateInfo = getSectorGateInfo(currentDestId, unlockedSectors);
  const gateMatchesSelected = gateInfo && gateInfo.targetSector === sector;

  const sectorCounts: Record<SectorId, string> = {
    sol: `${SOL_DESTINATIONS.filter((d) => !!unlockedAt[d.id]).length}/${SOL_DESTINATIONS.length}`,
    expanse: `${EXPANSE_DESTINATIONS.filter((d) => !!unlockedAt[d.id]).length}/${EXPANSE_DESTINATIONS.length}`,
    frontier: `${frontierCount}+`,
  };

  return (
    <Drawer title={t.albumTitle} wide onClose={onClose}>
      {/* Top-Level Album Tab Switcher (Postcards vs. Rare Phenomena) */}
      <div className="mb-2.5 mt-1 grid grid-cols-2 gap-1 rounded-[7px] border border-white/[0.08] bg-[#060a10]/85 p-1">
        <button
          type="button"
          onClick={() => setTab("postcards")}
          aria-pressed={tab === "postcards"}
          className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 py-1.5 text-[11.5px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65 ${
            tab === "postcards"
              ? "border border-[#d8b27f]/40 bg-[#d8b27f]/15 text-[#f2dbb3]"
              : "border border-transparent text-[#8f9eab] hover:bg-white/[0.04] hover:text-[#d5dfe8]"
          }`}
        >
          <span>{t.albumTabPostcards}</span>
          <span className="font-mono-tech text-[9.5px] tabular-nums opacity-70">
            {totalUnlockedCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("phenomena")}
          aria-pressed={tab === "phenomena"}
          className={`relative flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 py-1.5 text-[11.5px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65 ${
            tab === "phenomena"
              ? "border border-[#d8b27f]/40 bg-[#d8b27f]/15 text-[#f2dbb3]"
              : "border border-transparent text-[#8f9eab] hover:bg-white/[0.04] hover:text-[#d5dfe8]"
          }`}
        >
          <span>{t.albumTabPhenomena}</span>
          <span className="font-mono-tech text-[9.5px] tabular-nums opacity-70">
            {discoveredPhenomenaCount}/{PHENOMENA.length}
          </span>
          {hasUnreadPhenomena && tab !== "phenomena" && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#e6c080] shadow-[0_0_6px_rgba(230,192,128,0.85)]"
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {tab === "phenomena" ? (
        <PhenomenonGallery
          lang={lang}
          phenomena={phenomena}
          cosmicDew={cosmicDew}
          activeAuraId={activeAuraId}
        />
      ) : (
        <>
      {/* Segmented Sector Switcher */}
      <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-[7px] border border-white/[0.08] bg-[#070b12]/80 p-1">
        {SECTORS.map((sec) => {
          const isOpen = unlockedSectors.includes(sec);
          const isActive = sector === sec;
          return (
            <button
              key={sec}
              type="button"
              onClick={() => {
                setSector(sec);
                setHoveredBodyId(null);
              }}
              aria-pressed={isActive}
              className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2 py-1.5 text-[11px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65 ${
                isActive
                  ? "border border-[#d8b27f]/40 bg-[#d8b27f]/16 text-[#f2dbb3]"
                  : isOpen
                    ? "border border-transparent text-[#8f9eab] hover:bg-white/[0.04] hover:text-[#d5dfe8]"
                    : "border border-transparent text-[#5c6a77] hover:bg-white/[0.03] hover:text-[#8694a2]"
              }`}
            >
              {!isOpen && (
                <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0 opacity-75" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                  <rect x="2.5" y="5.5" width="7" height="5" rx="1" />
                  <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" />
                </svg>
              )}
              <span className="truncate">{t.sectorNames[sec]}</span>
              {isOpen && (
                <span className="shrink-0 font-mono-tech text-[9.5px] tabular-nums opacity-70">
                  {sectorCounts[sec]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Subtitle + Resume Frontier bar when custom course active */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] leading-relaxed text-[#7e8d9a]">
        <span>{t.sectorSubtitles[sector]}</span>
        {plannedDestId && phase !== "focus" && !warping && (
          <button
            type="button"
            onClick={() => {
              voyage.plotCourse(null);
              audio.poke("astrolabe");
            }}
            className="shrink-0 whitespace-nowrap rounded-[4px] border border-[#d8b27f]/35 bg-[#d8b27f]/10 px-2 py-0.5 font-mono-tech text-[10px] text-[#e8ce9e] transition hover:bg-[#d8b27f]/20"
          >
            {t.btnResumeFrontier}
          </button>
        )}
      </div>

      {!sectorUnlocked ? (
        <div className="rounded-[9px] border border-[#d8b27f]/22 bg-[#080d16]/85 px-4 py-6 text-center">
          <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full border border-[#d8b27f]/35 bg-[#d8b27f]/10 text-[#e4c28b]">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
              <circle cx="10" cy="10" r="7" strokeDasharray="2.5 2.5" />
              <path d="M10 4.5L11.4 8.6L15.5 10L11.4 11.4L10 15.5L8.6 11.4L4.5 10L8.6 8.6Z" fill="currentColor" fillOpacity="0.3" />
            </svg>
          </div>
          <div className="font-mono-tech text-[10px] uppercase tracking-[0.22em] text-[#b99e75]">
            {t.sectorCodes[sector]} · {t.sectorNames[sector]}
          </div>
          <p className="mx-auto mt-2 max-w-[290px] text-[12px] leading-relaxed text-[#94a3b2]">
            {sector === "expanse" ? t.sectorLockedExpanse : t.sectorLockedFrontier}
          </p>
          {gateMatchesSelected && onEngageWarp && (
            <button
              type="button"
              onClick={() => onEngageWarp(gateInfo.gate)}
              className="hud-key hud-key-warp mt-4"
            >
              {t.btnEngageWarp}
            </button>
          )}
        </div>
      ) : (
        <>
          <SectorRouteMap
            sector={sector}
            sectorDests={sectorDests}
            unlockedAt={unlockedAt}
            hoveredId={hoveredBodyId}
            onHover={setHoveredBodyId}
            onOpenBody={(id) => {
              setOpenId(id);
              setFlipped(false);
            }}
            onPlotCourse={handlePlotCourse}
          />

          <div className="grid grid-cols-2 gap-3">
            {sectorDests.map((d) => {
              const got = !!unlockedAt[d.id];
              const dt = d.text[lang];
              const isHighlighted = hoveredBodyId === d.id;
              const isCurrent = d.id === currentDestId;
              const isPlanned = d.id === plannedDestId;
              const isCrossSector = d.sector !== currentSector;
              const canPlot = !warping && !isCurrent && phase !== "focus" && got;

              return (
                <div
                  key={d.id}
                  onMouseEnter={() => setHoveredBodyId(d.id)}
                  onMouseLeave={() => setHoveredBodyId(null)}
                  className="flex flex-col"
                >
                  <button
                    disabled={!got}
                    onClick={() => {
                      setOpenId(d.id);
                      setFlipped(false);
                    }}
                    className="group w-full text-left disabled:cursor-default"
                    aria-label={got ? t.viewPostcardAria(dt.name) : t.lockedAria}
                  >
                    <div
                      className={`relative aspect-[8/5] overflow-hidden rounded-lg border transition duration-200 ${
                        got
                          ? isHighlighted || isPlanned
                            ? "-translate-y-0.5 border-[#d8b88a]/60 shadow-[0_8px_22px_rgba(0,0,0,0.52)]"
                            : "border-white/12 shadow-[0_4px_14px_rgba(0,0,0,0.35)] group-hover:-translate-y-0.5 group-hover:border-[#d8b88a]/45 group-hover:shadow-[0_8px_20px_rgba(0,0,0,0.48)]"
                          : isHighlighted
                            ? "border-[#d8b27f]/30 opacity-95"
                            : "border-white/[0.06] opacity-85"
                      }`}
                    >
                      <PostcardArt kind={d.id} locked={!got} compact />
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-1 px-0.5">
                      <span
                        className={`truncate text-[12px] ${
                          got
                            ? isHighlighted
                              ? "text-[#ece0cc]"
                              : "text-[#cfd9e3] group-hover:text-[#ece0cc]"
                            : "text-[#53606d]"
                        }`}
                      >
                        {got ? dt.name : t.lockedLabel}
                      </span>
                      <span className="shrink-0 font-mono-tech text-[9.5px] tabular-nums tracking-[0.06em] text-[#5c6a77]">
                        {d.code}
                      </span>
                    </div>
                    {got && (
                      <div className="truncate px-0.5 text-[10.5px] text-[#6d7c8a]">
                        {dt.station}
                      </div>
                    )}
                  </button>

                  {got && (
                    <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
                      {isCurrent ? (
                        <span className="font-mono-tech text-[9.5px] text-[#d8b27f]/85">
                          {t.routeCurrentOrbit}
                        </span>
                      ) : canPlot ? (
                        <button
                          type="button"
                          onClick={() => handlePlotCourse(d.id)}
                          className={`whitespace-nowrap rounded-[4px] border px-1.5 py-0.5 font-mono-tech text-[9.5px] transition ${
                            isPlanned
                              ? "border-[#e6c58f]/55 bg-[#d8b27f]/16 text-[#f2dbb3]"
                              : "border-white/[0.09] text-[#8d9ca9] hover:border-[#d8b27f]/45 hover:text-[#e6cf9f]"
                          }`}
                        >
                          {isPlanned ? t.btnCoursePlotted : t.btnPlotCourse}
                        </button>
                      ) : null}
                      {isPlanned && isCrossSector && (
                        <span className="truncate font-mono-tech text-[8.5px] text-[#9eb9d4]">
                          {t.routeCrossSectorHint}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
        </>
      )}
    </Drawer>
  );
}

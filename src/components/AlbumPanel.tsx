import { useEffect, useState } from "react";
import { BODIES, N, originIdx, targetIdx, type BodyKind } from "../data/bodies";
import { updateSave, useSave } from "../game/save";
import { useVoyage } from "../game/voyage";
import { BODY_TEXT, UI, fmtKmLocalized } from "../i18n";
import { Drawer } from "./Panels";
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

function MiniPlanetGlyph({
  kind,
  accent,
  unlocked,
  active,
}: {
  kind: BodyKind;
  accent: string;
  unlocked: boolean;
  active: boolean;
}) {
  const fill = unlocked ? accent : "#3c4958";
  const op = unlocked ? 1 : active ? 0.82 : 0.48;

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

  // Pluto
  return (
    <g opacity={op}>
      <circle r="4.1" fill={fill} />
      {unlocked && (
        <path d="M-0.4 -0.9 C-1.4 -1.8, -2.5 -0.4, -0.4 1.3 C1.7 -0.4, 0.6 -1.8, -0.4 -0.9 Z" fill="rgba(252,240,248,0.68)" />
      )}
    </g>
  );
}

function SolarRouteMap({
  unlockedAt,
  hoveredId,
  onHover,
  onOpenBody,
}: {
  unlockedAt: Record<string, number>;
  hoveredId: BodyKind | null;
  onHover: (id: BodyKind | null) => void;
  onOpenBody: (id: BodyKind) => void;
}) {
  const arrived = useSave((s) => s.arrived);
  const lang = useSave((s) => s.lang);
  const phase = useVoyage((s) => s.phase);
  const legP = useVoyage((s) => s.legP);
  const t = UI[lang];

  const [inspectedId, setInspectedId] = useState<BodyKind | null>(null);

  const oIdx = originIdx(arrived);
  const tIdx = targetIdx(arrived);
  const isCruising = phase === "focus";
  const pct = Math.round(legP * 100);

  const shipT = isCruising
    ? oIdx === N - 1 && tIdx === 0
      ? 1 - legP
      : (oIdx + legP) / (N - 1)
    : oIdx / (N - 1);
  const shipPos = routePoint(Math.max(0, Math.min(1, shipT)));
  const shipFacing = isCruising && oIdx === N - 1 && tIdx === 0 ? shipPos.angle + 180 : shipPos.angle;

  // Build smooth sampled progress path up to current ship position
  const progressSteps = 28;
  const maxStepT = Math.max(0.005, Math.min(1, shipT));
  const progressPath = Array.from({ length: progressSteps + 1 }, (_, i) => {
    const pt = routePoint((i / progressSteps) * maxStepT);
    return `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }).join(" ");

  const activeBodyId = hoveredId ?? inspectedId ?? BODIES[isCruising ? tIdx : oIdx].id;
  const activeIdx = BODIES.findIndex((b) => b.id === activeBodyId);
  const activeBody = BODIES[Math.max(0, activeIdx)];
  const activeText = BODY_TEXT[activeBody.id][lang];
  const activeUnlocked = !!unlockedAt[activeBody.id];
  const activeCumKm = BODIES.slice(1, activeIdx + 1).reduce((sum, b) => sum + b.legKm, 0);

  const statusLine = isCruising
    ? t.routeEnRoute(BODY_TEXT[BODIES[tIdx].id][lang].name, pct)
    : t.routeDockedAt(BODY_TEXT[BODIES[oIdx].id][lang].name);

  return (
    <div className="mb-4 overflow-hidden rounded-[9px] border border-[#d8b27f]/18 bg-[#070b13]/90 shadow-[inset_0_1px_0_rgba(var(--planet-rim),0.14)]">
      {/* Top quiet telemetry header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] px-3 py-1.5">
        <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.2em] text-[#8392a0]">
          {t.routeStripLabel}
        </span>
        <span
          className="font-mono-tech text-[10px] tabular-nums"
          style={{ color: BODIES[isCruising ? tIdx : oIdx].atmosphere.accent }}
        >
          {statusLine}
        </span>
      </div>

      {/* Interactive heliocentric orbital chart */}
      <svg
        viewBox="0 0 384 114"
        className="block h-auto w-full select-none"
        role="group"
        aria-label={t.routeStripLabel}
        onMouseLeave={() => onHover(null)}
      >
        <defs>
          <radialGradient id="routeSunGlow" cx="0%" cy="56%" r="55%">
            <stop offset="0%" stopColor="#ffd79a" stopOpacity="0.32" />
            <stop offset="35%" stopColor="#e8a95b" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#070b13" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="routeArcGlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#5ca4e6" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#d8b27f" stopOpacity="0.82" />
            <stop offset="100%" stopColor={BODIES[isCruising ? tIdx : oIdx].atmosphere.accent} stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Sun corona on far left */}
        <rect x="0" y="0" width="384" height="114" fill="url(#routeSunGlow)" />
        <circle cx="-22" cy="64" r="30" fill="#f7cf92" opacity="0.24" />
        <circle cx="-24" cy="64" r="24" fill="#ffe6ba" opacity="0.5" />

        {/* Subtle heliocentric engraved orbital rings */}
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

        {/* Background twinkling stars */}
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

        {/* Full dashed solar flight arc */}
        <path
          d={`M${ROUTE_P0.x} ${ROUTE_P0.y} Q${ROUTE_P1.x} ${ROUTE_P1.y} ${ROUTE_P2.x} ${ROUTE_P2.y}`}
          fill="none"
          stroke="rgba(255,255,255,0.13)"
          strokeWidth="1.2"
          strokeDasharray="2.5 3.5"
        />

        {/* Luminous traversed trajectory */}
        <path
          d={progressPath}
          fill="none"
          stroke="url(#routeArcGlow)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* 8 Interactive Celestial Body Nodes */}
        {BODIES.map((b, i) => {
          const pos = routePoint(i / (N - 1));
          const unlocked = !!unlockedAt[b.id];
          const isCurrent = i === oIdx;
          const isTarget = i === tIdx;
          const isFocused = activeBody.id === b.id;
          const bt = BODY_TEXT[b.id][lang];
          const stopCode = String(i).padStart(2, "0");

          return (
            <g
              key={b.id}
              transform={`translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`}
              role="button"
              tabIndex={0}
              aria-label={unlocked ? t.viewPostcardAria(bt.name) : `${bt.name} · ${t.lockedLabel}`}
              className="dial-node cursor-pointer outline-none"
              onMouseEnter={() => onHover(b.id)}
              onFocus={() => onHover(b.id)}
              onBlur={() => onHover(null)}
              onClick={() => {
                if (unlocked) {
                  onOpenBody(b.id);
                } else {
                  setInspectedId(b.id);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (unlocked) onOpenBody(b.id);
                  else setInspectedId(b.id);
                }
              }}
            >
              {/* Generous invisible hit zone */}
              <circle r="15" fill="transparent" />

              {/* Active / Hover brass orbital reticle */}
              {isFocused && (
                <circle
                  r={b.id === "saturn" ? 13 : 11}
                  fill={unlocked ? `${b.atmosphere.accent}18` : "rgba(216,178,127,0.06)"}
                  stroke={unlocked ? b.atmosphere.accent : "rgba(216,178,127,0.45)"}
                  strokeWidth="0.9"
                  strokeDasharray={unlocked ? undefined : "2 2"}
                />
              )}

              {/* Target destination gentle beacon */}
              {isTarget && (
                <circle
                  r="10.2"
                  fill="none"
                  stroke={b.atmosphere.accent}
                  strokeWidth="0.7"
                  opacity="0.65"
                  className="postcard-beacon"
                />
              )}

              {/* Docked subtle brass ring */}
              {isCurrent && !isCruising && (
                <circle
                  r="9.2"
                  fill="none"
                  stroke="#e8c68b"
                  strokeWidth="0.85"
                  opacity="0.72"
                />
              )}

              {/* Miniature planet silhouette */}
              <MiniPlanetGlyph
                kind={b.id}
                accent={b.atmosphere.accent}
                unlocked={unlocked}
                active={isCurrent || isTarget || isFocused}
              />

              {/* Stop number below node */}
              <text
                y="18.5"
                textAnchor="middle"
                fontSize="7"
                fontFamily="'JetBrains Mono', ui-monospace, monospace"
                fill={isFocused ? "#e8d7bc" : unlocked ? "#8a9aa8" : "#4b5866"}
              >
                {stopCode}
              </text>
            </g>
          );
        })}

        {/* Live miniature Deep Space Freighter */}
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
      </svg>

      {/* Bottom interactive stop readout */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.05] bg-[#0a0f18]/85 px-3 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="font-mono-tech text-[9.5px] tabular-nums text-[#70808e]">
            SOL-{String(activeIdx).padStart(2, "0")}
          </span>
          <span className="font-medium text-[#e4d7c2]">{activeText.name}</span>
          {activeUnlocked && (
            <span className="truncate text-[10.5px] text-[#7a8a98]">· {activeText.station}</span>
          )}
        </div>
        {activeUnlocked ? (
          <button
            type="button"
            onClick={() => onOpenBody(activeBody.id)}
            className="shrink-0 whitespace-nowrap font-mono-tech text-[10px] text-[#dfbf8a] transition hover:text-[#f5deb3]"
          >
            {t.routeClickPostcard}
          </button>
        ) : (
          <span className="shrink-0 whitespace-nowrap font-mono-tech text-[9.5px] tabular-nums text-[#6d7c8a]">
            {activeIdx === tIdx
              ? t.routeNextTarget
              : t.routeUnchartedStop(fmtKmLocalized(activeCumKm, lang))}
          </span>
        )}
      </div>
    </div>
  );
}

export function AlbumPanel({ onClose, focusId }: { onClose: () => void; focusId?: string | null }) {
  const unlockedAt = useSave((s) => s.unlockedAt);
  const takeaways = useSave((s) => s.takeaways);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  const [flipped, setFlipped] = useState(false);
  const [hoveredBodyId, setHoveredBodyId] = useState<BodyKind | null>(null);
  const unlockedBodies = BODIES.filter((b) => !!unlockedAt[b.id]);
  const count = Math.min(N, unlockedBodies.length);

  useEffect(() => {
    updateSave({ seenCards: count });
  }, [count]);

  useEffect(() => {
    if (focusId) {
      setOpenId(focusId);
      setFlipped(false);
    }
  }, [focusId]);

  const open = BODIES.find((b) => b.id === openId);
  const idxOf = (id: string) => BODIES.findIndex((b) => b.id === id);

  if (open && unlockedAt[open.id]) {
    const bt = BODY_TEXT[open.id][lang];
    const date = new Date(unlockedAt[open.id]).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const shortDate = new Date(unlockedAt[open.id]).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      month: "2-digit",
      day: "2-digit",
    });
    const i = idxOf(open.id);
    const cum = BODIES.slice(1, i + 1).reduce((a, b) => a + b.legKm, 0);
    const unlockedPos = unlockedBodies.findIndex((b) => b.id === open.id);
    const canCycle = unlockedBodies.length > 1;
    const stepCard = (dir: -1 | 1) => {
      if (!canCycle) return;
      const next = unlockedBodies[(unlockedPos + dir + unlockedBodies.length) % unlockedBodies.length];
      setOpenId(next.id);
      setFlipped(false);
    };

    const latestNote = takeaways.find((n) => n.bodyId === open.id);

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
                {unlockedPos + 1} / {unlockedBodies.length}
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
              <PostcardArt kind={open.id} />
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
              {/* Vintage airmail parchment layout */}
              <div className="relative flex h-full w-full p-3.5 text-left">
                {/* Subtle archival inner border */}
                <div className="pointer-events-none absolute inset-2 rounded-[6px] border border-[#b59c79]/20" />

                {/* Left column: postcard message, captain's margin note & arrival metadata */}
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
                    <div>{t.routeDist(i === 0 ? t.originLabel : fmtKmLocalized(cum, lang))}</div>
                  </div>
                </div>

                {/* Classic vertical postcard divider */}
                <div className="my-1.5 w-px shrink-0 bg-gradient-to-b from-transparent via-[#b59c79]/30 to-transparent" />

                {/* Right column: destination stamp, postmark cancellation & address lines */}
                <div className="relative flex flex-[0.92] flex-col justify-between pl-3">
                  {/* Top-right stamp + overlapping wavy postmark */}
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
                        SOL-{String(i).padStart(2, "0")}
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
                    <PostcardStamp kind={open.id} />
                  </div>

                  {/* Classic lined postal destination block */}
                  <div className="space-y-2 pb-0.5">
                    <div className="border-b border-[#b59c79]/25 pb-0.5 text-[11px] font-medium tracking-[0.06em] text-[#dfd1bc]">
                      {bt.station}
                    </div>
                    <div className="border-b border-[#b59c79]/20 pb-0.5 text-[10px] text-[#a7957d]">
                      {bt.name} · {bt.tagline}
                    </div>
                    <div className="border-b border-[#b59c79]/15 pb-0.5 font-mono text-[9px] tracking-[0.14em] text-[#867661]">
                      VIA FREIGHTER · SOL-{String(i).padStart(2, "0")}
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

  return (
    <Drawer title={t.albumTitle} wide onClose={onClose}>
      <p className="mb-3 mt-1 text-[12px] leading-relaxed text-[#7e8d9a]">
        {t.albumDesc(count, N)}
      </p>

      <SolarRouteMap
        unlockedAt={unlockedAt}
        hoveredId={hoveredBodyId}
        onHover={setHoveredBodyId}
        onOpenBody={(id) => {
          setOpenId(id);
          setFlipped(false);
        }}
      />

      <div className="grid grid-cols-2 gap-3">
        {BODIES.map((b, idx) => {
          const got = !!unlockedAt[b.id];
          const bt = BODY_TEXT[b.id][lang];
          const stopCode = String(idx).padStart(2, "0");
          const isHighlighted = hoveredBodyId === b.id;
          return (
            <div
              key={b.id}
              onMouseEnter={() => setHoveredBodyId(b.id)}
              onMouseLeave={() => setHoveredBodyId(null)}
            >
              <button
                disabled={!got}
                onClick={() => {
                  setOpenId(b.id);
                  setFlipped(false);
                }}
                className="group w-full text-left disabled:cursor-default"
                aria-label={got ? t.viewPostcardAria(bt.name) : t.lockedAria}
              >
                <div
                  className={`relative aspect-[8/5] overflow-hidden rounded-lg border transition duration-200 ${
                    got
                      ? isHighlighted
                        ? "-translate-y-0.5 border-[#d8b88a]/60 shadow-[0_8px_22px_rgba(0,0,0,0.52)]"
                        : "border-white/12 shadow-[0_4px_14px_rgba(0,0,0,0.35)] group-hover:-translate-y-0.5 group-hover:border-[#d8b88a]/45 group-hover:shadow-[0_8px_20px_rgba(0,0,0,0.48)]"
                      : isHighlighted
                        ? "border-[#d8b27f]/30 opacity-95"
                        : "border-white/[0.06] opacity-85"
                  }`}
                >
                  <PostcardArt kind={b.id} locked={!got} compact />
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
                    {got ? bt.name : t.lockedLabel}
                  </span>
                  <span className="shrink-0 font-mono text-[9.5px] tabular-nums tracking-[0.08em] text-[#5c6a77]">
                    {stopCode}
                  </span>
                </div>
                {got && (
                  <div className="truncate px-0.5 text-[10.5px] text-[#6d7c8a]">
                    {bt.station}
                  </div>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </Drawer>
  );
}

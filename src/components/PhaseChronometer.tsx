import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { fmtClock } from "../data/bodies";
import {
  emptyDailyPlan,
  getClockSnap,
  getPhaseProgress,
  getPhaseTimeInfo,
  RITUAL_PHASES,
  subscribeClock,
  type RitualPhaseId,
} from "../game/ritual";
import { DEBUG, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { UI } from "../i18n";
import { getRitualUI } from "../ritualI18n";

interface PhaseChronometerProps {
  dnd: boolean;
  lampOn: boolean;
  onOpenJournal: () => void;
  onOpenSettings: () => void;
}

/* Precomputed once at module load — zero trigonometry during renders */
const DOME_CX = 52;
const DOME_CY = 52;
const OUTER_R = 39;
const OUTER_CIRC = 2 * Math.PI * OUTER_R;
const INNER_R = 24;

const BEZEL_TICKS = Object.freeze(
  Array.from({ length: 24 }, (_, i) => {
    const rad = ((i * 15 - 90) * Math.PI) / 180;
    const cardinal = i % 6 === 0;
    const r0 = cardinal ? 42.5 : 44.5;
    const r1 = 47.2;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return {
      x1: Number((DOME_CX + c * r0).toFixed(2)),
      y1: Number((DOME_CY + s * r0).toFixed(2)),
      x2: Number((DOME_CX + c * r1).toFixed(2)),
      y2: Number((DOME_CY + s * r1).toFixed(2)),
      cardinal,
    };
  })
);

const DOME_STARS: readonly [number, number, number, number][] = [
  [25, 28, 0.9, 0.7],
  [74, 24, 0.75, 0.55],
  [80, 58, 0.85, 0.6],
  [28, 74, 0.7, 0.5],
  [68, 78, 0.9, 0.65],
  [44, 20, 0.65, 0.45],
];

const PHASE_PALETTE: Record<
  RitualPhaseId,
  { accent: string; sky: string; sun: string; rgb: string }
> = {
  prep: { accent: "#a8c7e8", sky: "#182840", sun: "#c2dbf5", rgb: "168, 199, 232" },
  morning: { accent: "#f0be8c", sky: "#33222b", sun: "#ffd8a8", rgb: "240, 190, 140" },
  deep: { accent: "#f2d69b", sky: "#1d2b3a", sun: "#ffe6b3", rgb: "242, 214, 155" },
  reset: { accent: "#9ed8d2", sky: "#152b31", sun: "#c8f0eb", rgb: "158, 216, 210" },
  afternoon: { accent: "#ebb274", sky: "#33221f", sun: "#ffd099", rgb: "235, 178, 116" },
  review: { accent: "#dfb688", sky: "#26202e", sun: "#f2cfa2", rgb: "223, 182, 136" },
};

const BREAK_PALETTE = {
  accent: "#9ad8d2",
  sky: "#122930",
  sun: "#c8f3ee",
  rgb: "154, 216, 210",
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const POS_STORAGE_KEY = "dsf_chrono_pos_v1";
const VIEWPORT_PAD = 6;
const DRAG_THRESHOLD = 3;

interface DragPos {
  x: number;
  y: number;
}

function loadSavedPos(): DragPos | null {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DragPos>;
    if (typeof parsed.x === "number" && Number.isFinite(parsed.x) && typeof parsed.y === "number" && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors in restricted iframes
  }
  return null;
}

function persistPos(pos: DragPos | null): void {
  try {
    if (pos) localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    else localStorage.removeItem(POS_STORAGE_KEY);
  } catch {
    // ignore storage errors in restricted iframes
  }
}

function clampToViewport(x: number, y: number, w: number, h: number): DragPos {
  const maxX = Math.max(VIEWPORT_PAD, window.innerWidth - w - VIEWPORT_PAD);
  const maxY = Math.max(VIEWPORT_PAD, window.innerHeight - h - VIEWPORT_PAD);
  return {
    x: Math.min(Math.max(VIEWPORT_PAD, x), maxX),
    y: Math.min(Math.max(VIEWPORT_PAD, y), maxY),
  };
}

export function PhaseChronometer({
  dnd,
  lampOn,
  onOpenJournal,
  onOpenSettings,
}: PhaseChronometerProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [idleMode, setIdleMode] = useState<"focus" | "break">("focus");
  const [pos, setPos] = useState<DragPos | null>(loadSavedPos);
  const [collapsed, setCollapsed] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    w: number;
    h: number;
    x: number;
    y: number;
    active: boolean;
    rafId: number;
    cleanup: (() => void) | null;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const durationMs = useVoyage((s) => s.durationMs);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));

  const focusMin = useSave((s) => s.focusMin);
  const breakMin = useSave((s) => s.breakMin);
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);

  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const t = UI[lang];
  const r = getRitualUI(lang);

  const activePhase = clock.phase;
  const phaseMeta = r.phases[activePhase];
  const phaseTime = getPhaseTimeInfo(clock.hour, clock.minute, activePhase);
  const remainHours = Math.floor(phaseTime.remainMin / 60);
  const remainMins = phaseTime.remainMin % 60;

  const isBreakActive = phase === "rest" || (phase === "idle" && idleMode === "break");
  const isPaused = phase !== "idle" && !running;
  const isIdle = phase === "idle";
  const isFocusRunning = phase === "focus" && running;

  const focusIdleSecs = DEBUG ? 10 : focusMin * 60;
  const breakIdleSecs = DEBUG ? 5 : breakMin * 60;
  const totalSecs = isIdle
    ? isBreakActive
      ? breakIdleSecs
      : focusIdleSecs
    : Math.max(1, Math.round(durationMs / 1000));
  const shownSecs = isIdle ? totalSecs : secsLeft;

  const remainFrac = isIdle ? 1 : clamp01(shownSecs / totalSecs);
  const dashOffset = OUTER_CIRC * (1 - remainFrac);
  const shipAngle = remainFrac * 360;
  const moonAngle = running ? -shownSecs * 6 : -(shownSecs % 60) * 6;

  /* Dynamic urgency glow (0..1): subtle rise through focus, clearly intensifies in final 35% */
  const elapsedFrac = 1 - remainFrac;
  const urgency = isFocusRunning
    ? clamp01(elapsedFrac * 0.24 + Math.pow(clamp01((0.35 - remainFrac) / 0.35), 1.3) * 0.76)
    : 0;
  const highUrgency = urgency > 0.42;

  const palette = isBreakActive ? BREAK_PALETTE : PHASE_PALETTE[activePhase];
  const deepRounds = todayPlan.deep.rounds;
  const showDeepRound = activePhase === "deep" && !todayPlan.emergency.active && deepRounds.length > 0;
  const activeRoundNum = Math.min(deepRounds.length, todayPlan.deep.activeRoundIdx + 1);
  const shortUnit = lang === "en" ? "m" : "分";

  /* Split MM:SS into individual Nixie tube digits */
  const clockStr = fmtClock(shownSecs);
  const [mmStr, ssStr] = clockStr.split(":");
  const mmChars = mmStr.split("");
  const ssChars = ssStr.split("");

  /* Calibrated Nixie filament glow — intensifies & warms as focus session nears completion */
  const tubeRgb = isBreakActive
    ? "154, 216, 210"
    : urgency > 0.3
      ? "255, 198, 112"
      : "243, 196, 132";
  const filamentColor = isBreakActive
    ? "#ccf5f0"
    : isPaused
      ? "#c7bba7"
      : highUrgency
        ? "#fff4dc"
        : "#f7e2be";
  const glowA = running ? (isBreakActive ? 0.42 : 0.32 + urgency * 0.58) : 0.16;
  const glowB = running ? (isBreakActive ? 0.22 : 0.14 + urgency * 0.42) : 0;
  const digitGlow =
    glowB > 0
      ? `0 0 ${(6 + urgency * 9).toFixed(1)}px rgba(${tubeRgb}, ${glowA.toFixed(2)}), 0 0 ${(14 + urgency * 18).toFixed(1)}px rgba(255, 178, 92, ${glowB.toFixed(2)})`
      : `0 0 6px rgba(${tubeRgb}, ${glowA.toFixed(2)})`;
  const chamberGlow = isBreakActive
    ? "rgba(143, 210, 204, 0.14)"
    : `rgba(255, 186, 98, ${(0.06 + urgency * 0.22).toFixed(2)})`;

  const handleStart = () => {
    if (isBreakActive) voyage.startBreak();
    else voyage.startFocus(false);
  };

  const handleStop = () => {
    voyage.pause(false);
  };

  const handleSwitchToBreak = () => {
    setIdleMode("break");
    voyage.startBreak();
  };

  const handleSwitchToFocus = () => {
    setIdleMode("focus");
    if (phase === "rest") voyage.skipRest();
    else voyage.startFocus(false);
  };

  const handleReset = () => {
    setIdleMode("focus");
    voyage.stop();
  };

  /* Keep dragged chronometer inside viewport bounds on resize or size change */
  useLayoutEffect(() => {
    if (!pos || dragRef.current?.active) return;
    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clamped = clampToViewport(pos.x, pos.y, rect.width, rect.height);
    if (Math.abs(clamped.x - pos.x) > 0.5 || Math.abs(clamped.y - pos.y) > 0.5) {
      setPos(clamped);
      persistPos(clamped);
    }
  }, [pos, collapsed, phase, dnd]);

  const hasPos = pos !== null;
  useEffect(() => {
    if (!hasPos) return;
    const onResize = () => {
      if (dragRef.current?.active) return;
      const el = shellRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setPos((cur) => {
        if (!cur) return cur;
        const clamped = clampToViewport(cur.x, cur.y, rect.width, rect.height);
        if (Math.abs(clamped.x - cur.x) <= 0.5 && Math.abs(clamped.y - cur.y) <= 0.5) return cur;
        persistPos(clamped);
        return clamped;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [hasPos]);

  /* Clean up any in-flight drag listeners if unmounted or DND hides the chronometer */
  useEffect(() => {
    return () => {
      dragRef.current?.cleanup?.();
      dragRef.current = null;
    };
  }, [dnd]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = shellRef.current;
    if (!el) return;

    dragRef.current?.cleanup?.();
    const rect = el.getBoundingClientRect();
    const state = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
      x: rect.left,
      y: rect.top,
      active: false,
      rafId: 0,
      cleanup: null as (() => void) | null,
    };

    const applyTransform = () => {
      state.rafId = 0;
      const node = shellRef.current;
      if (!node) return;
      node.style.transform = `translate3d(${state.x}px, ${state.y}px, 0)`;
    };

    const onWinMove = (ev: PointerEvent) => {
      if (ev.pointerId !== state.pointerId) return;
      const justActivated = !state.active;
      if (justActivated) {
        if (Math.hypot(ev.clientX - state.startX, ev.clientY - state.startY) < DRAG_THRESHOLD) return;
        state.active = true;
        suppressClickRef.current = true;
      }

      /* Prevent SpaceCanvas parallax/cursor hit-testing from churning while dragging */
      ev.stopPropagation();

      const next = clampToViewport(ev.clientX - state.offsetX, ev.clientY - state.offsetY, state.w, state.h);
      state.x = next.x;
      state.y = next.y;

      if (justActivated) {
        const node = shellRef.current;
        if (node) {
          node.dataset.dragging = "true";
          node.style.left = "0px";
          node.style.top = "0px";
          node.style.bottom = "auto";
          node.style.right = "auto";
          node.style.transform = `translate3d(${state.x}px, ${state.y}px, 0)`;
        }
        document.documentElement.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
        return;
      }

      if (!state.rafId) {
        state.rafId = requestAnimationFrame(applyTransform);
      }
    };

    const cleanup = () => {
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      window.removeEventListener("pointermove", onWinMove, true);
      window.removeEventListener("pointerup", onWinUp, true);
      window.removeEventListener("pointercancel", onWinUp, true);
      const node = shellRef.current;
      if (node) delete node.dataset.dragging;
      document.documentElement.style.cursor = "";
      document.body.style.userSelect = "";
    };

    const onWinUp = (ev: PointerEvent) => {
      if (ev.pointerId !== state.pointerId) return;
      const wasActive = state.active;
      const finalPos = { x: Math.round(state.x), y: Math.round(state.y) };
      cleanup();
      dragRef.current = null;
      if (wasActive) {
        const node = shellRef.current;
        if (node) {
          node.style.transform = `translate3d(${finalPos.x}px, ${finalPos.y}px, 0)`;
        }
        setPos(finalPos);
        persistPos(finalPos);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    state.cleanup = cleanup;
    dragRef.current = state;
    window.addEventListener("pointermove", onWinMove, true);
    window.addEventListener("pointerup", onWinUp, true);
    window.addEventListener("pointercancel", onWinUp, true);
  };

  const handleClickCapture = (e: ReactMouseEvent<HTMLElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDockHome = () => {
    const el = shellRef.current;
    if (el) {
      el.style.left = "";
      el.style.top = "";
      el.style.bottom = "";
      el.style.right = "";
      el.style.transform = "";
    }
    setPos(null);
    persistPos(null);
  };

  if (dnd) return null;

  const activeDrag = dragRef.current?.active ? dragRef.current : null;
  const anchorPos = activeDrag ?? pos;
  const floatingStyle = anchorPos
    ? {
        left: 0,
        top: 0,
        bottom: "auto",
        transform: `translate3d(${anchorPos.x}px, ${anchorPos.y}px, 0)`,
      }
    : undefined;

  /* ---------- Folded Pocket Brass Nixie Capsule ---------- */
  if (collapsed) {
    const miniR = 10.5;
    const miniCirc = 2 * Math.PI * miniR;
    return (
      <section
        ref={shellRef}
        aria-label={t.timerAria}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        style={floatingStyle}
        className={`chrono-shell chrono-chassis fixed z-20 flex cursor-grab select-none touch-none items-center gap-1.5 rounded-full border border-[#756147]/80 bg-gradient-to-b from-[#332c24] to-[#1c1814] py-1 pl-2 pr-2 shadow-[0_6px_14px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(248,224,182,0.16)] ${
          anchorPos ? "" : "bottom-2.5 left-3 md:bottom-3.5 md:left-4"
        }`}
      >
        {/* Knurled brass drag grip */}
        <span
          aria-hidden="true"
          title={t.timerDragHint}
          className="flex shrink-0 items-center text-[#94826b]/80"
        >
          <svg viewBox="0 0 8 14" className="h-3 w-2" fill="currentColor">
            <circle cx="2" cy="3" r="1" />
            <circle cx="6" cy="3" r="1" />
            <circle cx="2" cy="7" r="1" />
            <circle cx="6" cy="7" r="1" />
            <circle cx="2" cy="11" r="1" />
            <circle cx="6" cy="11" r="1" />
          </svg>
        </span>

        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label={t.timerExpand}
          title={t.timerExpand}
          className="flex items-center gap-1.5 rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
        >
          <svg viewBox="0 0 26 26" className="h-6 w-6 shrink-0" aria-hidden="true">
            <circle cx="13" cy="13" r="12" fill="#0d0b09" stroke="#6c5a44" strokeWidth="0.9" />
            <circle cx="13" cy="13" r={miniR} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
            <circle
              cx="13"
              cy="13"
              r={miniR}
              fill="none"
              stroke={highUrgency ? "#ffd68a" : palette.accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={miniCirc}
              strokeDashoffset={miniCirc * (1 - remainFrac)}
              transform="rotate(-90 13 13)"
              className="chrono-arc"
            />
            <circle cx="13" cy="13" r="2.2" fill={highUrgency ? "#ffd68a" : palette.sun} />
          </svg>
          <span
            className="rounded bg-[#110e0b] px-1.5 py-0.5 font-mono text-[12px] font-medium leading-none tracking-[0.06em] tabular-nums"
            style={{ color: filamentColor, textShadow: digitGlow }}
          >
            {clockStr}
          </span>
        </button>

        <button
          type="button"
          onClick={running ? handleStop : isPaused ? () => voyage.resume() : handleStart}
          className="chrono-key shrink-0 whitespace-nowrap rounded-full border border-[#75624b] bg-gradient-to-b from-[#453a2d] to-[#2c251d] px-2.5 py-0.5 text-[10px] font-medium text-[#edd8b4] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
        >
          {running ? t.timerStop : isPaused ? t.timerResume : t.timerStart}
        </button>

        {pos && (
          <button
            type="button"
            onClick={handleDockHome}
            aria-label={t.timerDockHome}
            title={t.timerDockHome}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#9d8c75] transition hover:bg-white/[0.08] hover:text-[#f0dbb8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
          >
            <svg viewBox="0 0 14 14" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.5 3.5L3.5 10.5M3.5 6.5v4h4" />
            </svg>
          </button>
        )}
      </section>
    );
  }

  /* ---------- Handcrafted Brass & Bakelite Ship's Orrery Chronometer ---------- */
  return (
    <section
      ref={shellRef}
      aria-label={t.timerAria}
      onPointerDown={handlePointerDown}
      onClickCapture={handleClickCapture}
      style={floatingStyle}
      className={`chrono-shell fixed z-20 cursor-grab select-none touch-none ${
        anchorPos ? "" : "bottom-2 left-2.5 md:bottom-3 md:left-4"
      }`}
    >
      {/* Sculpted Bakelite & Aged-Brass Desk Instrument Chassis (compact ~224–238px wide) */}
      <div
        className="chrono-chassis relative w-[224px] overflow-hidden rounded-[13px] border bg-gradient-to-br from-[#373028] via-[#25201b] to-[#171411] p-[7px] transition-colors duration-300 md:w-[238px]"
        style={{
          borderColor: highUrgency
            ? `rgba(246, 198, 126, ${(0.46 + urgency * 0.34).toFixed(2)})`
            : "rgba(216, 178, 127, 0.34)",
          boxShadow:
            "inset 0 1px 0 rgba(248, 224, 182, 0.16), inset 0 -2px 5px rgba(0,0,0,0.62), 0 10px 22px rgba(0,0,0,0.62)",
        }}
      >
        {/* Fine machined brass top specular hairline echoing the console sill */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#e8c892]/40 to-transparent"
        />

        {/* Warm right-edge rim catchlight when the cockpit desk lamp is switched ON */}
        {lampOn && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-2 right-0 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-[#ffd49b]/35 to-transparent"
          />
        )}

        {/* Top Machined Brass Crown Strip — Grip + Engraved Captain's Log Phase Nameplate */}
        <div className="mb-1.5 flex items-center justify-between gap-1 px-0.5" title={t.timerDragHint}>
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {/* Subtle knurled brass drag grip */}
            <span aria-hidden="true" className="flex shrink-0 items-center text-[#8c7b65]/80">
              <svg viewBox="0 0 8 12" className="h-2.5 w-1.5" fill="currentColor">
                <circle cx="2" cy="2.5" r="0.95" />
                <circle cx="6" cy="2.5" r="0.95" />
                <circle cx="2" cy="6" r="0.95" />
                <circle cx="6" cy="6" r="0.95" />
                <circle cx="2" cy="9.5" r="0.95" />
                <circle cx="6" cy="9.5" r="0.95" />
              </svg>
            </span>

            <button
              type="button"
              onClick={onOpenJournal}
              title={`${phaseMeta.title} (${phaseMeta.window}) · ${t.timerOpenPlan}`}
              className="group flex min-w-0 flex-1 items-center gap-1 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
            >
              {/* Tiny engraved brass compass diamond */}
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <path d="M5 0.5 L6.4 3.6 L9.5 5 L6.4 6.4 L5 9.5 L3.6 6.4 L0.5 5 L3.6 3.6 Z" fill={palette.accent} opacity="0.88" />
              </svg>
              <span className="truncate text-[10.5px] font-medium tracking-[0.04em] text-[#ead7b7] transition-colors group-hover:text-[#fff0d4]">
                {phaseMeta.num} · {phaseMeta.title}
              </span>
            </button>
          </div>

          {/* Brass utility screws: dock-home (when moved), settings, fold */}
          <div className="flex shrink-0 items-center gap-0.5">
            {pos && (
              <button
                type="button"
                onClick={handleDockHome}
                aria-label={t.timerDockHome}
                title={t.timerDockHome}
                className="flex h-4 w-4 items-center justify-center rounded text-[#9d8c75] transition hover:bg-white/[0.06] hover:text-[#f0dbb8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
              >
                <svg viewBox="0 0 14 14" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.5 3.5L3.5 10.5M3.5 6.5v4h4" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t.timerOpenSettings}
              title={t.timerOpenSettings}
              className="flex h-4 w-4 items-center justify-center rounded text-[#9d8c75] transition hover:bg-white/[0.06] hover:text-[#f0dbb8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
            >
              <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M2.5 5h11M2.5 11h11" />
                <circle cx="6" cy="5" r="1.5" fill="#28231d" />
                <circle cx="10.5" cy="11" r="1.5" fill="#28231d" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label={t.timerCollapse}
              title={t.timerCollapse}
              className="flex h-4 w-4 items-center justify-center rounded text-[#9d8c75] transition hover:bg-white/[0.06] hover:text-[#f0dbb8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
            >
              <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6l4 4 4-4" />
              </svg>
            </button>
          </div>
        </div>

        {/* Main Recessed Instrument Faceplate: Left Celestial Orrery Dome + Right Nixie Tubes & Tactile Switches */}
        <div className="flex items-center gap-2 rounded-[10px] border border-[#14110e] bg-[#12100e]/90 p-1.5 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]">
          {/* LEFT: Live Miniature Celestial Orrery Clock Dome (78px × 78px) */}
          <div className="relative h-[78px] w-[78px] shrink-0 md:h-[82px] md:w-[82px]">
            <svg viewBox="0 0 104 104" className="h-full w-full overflow-visible" aria-hidden="true">
              <defs>
                {/* Phase-tinted celestial dome backdrop */}
                <radialGradient id={`${uid}-dome`} cx="50%" cy="46%" r="54%">
                  <stop offset="0%" stopColor={palette.sky} />
                  <stop offset="68%" stopColor="#0b1018" />
                  <stop offset="100%" stopColor="#05070b" />
                </radialGradient>

                {/* Central star / planetoid glow (intensifies near end of focus!) */}
                <radialGradient id={`${uid}-sun`} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={highUrgency ? "#fff2cc" : palette.sun} stopOpacity="1" />
                  <stop offset="45%" stopColor={highUrgency ? "#ffbe6b" : palette.accent} stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#0b1018" stopOpacity="0" />
                </radialGradient>

                {/* Brass bezel ring metallic sheen */}
                <linearGradient id={`${uid}-brass`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#d9b67d" />
                  <stop offset="48%" stopColor="#856a46" />
                  <stop offset="100%" stopColor="#493b28" />
                </linearGradient>

                {/* Sapphire glass dome specular reflection */}
                <linearGradient id={`${uid}-glare`} x1="10%" y1="5%" x2="70%" y2="68%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
                  <stop offset="48%" stopColor="#ffffff" stopOpacity="0.03" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Stepped brass porthole bezel */}
              <circle cx={DOME_CX} cy={DOME_CY} r="50.5" fill="#1b1611" stroke={`url(#${uid}-brass)`} strokeWidth="2.4" />
              <circle cx={DOME_CX} cy={DOME_CY} r="47.5" fill={`url(#${uid}-dome)`} stroke="#07090e" strokeWidth="1" />

              {/* Tiny starfield inside the dome */}
              {DOME_STARS.map(([sx, sy, sr, so], i) => (
                <circle key={i} cx={sx} cy={sy} r={sr} fill="#e8eef8" opacity={so} />
              ))}

              {/* 24-tick engraved brass chapter bezel */}
              <g>
                {BEZEL_TICKS.map((tk, i) => (
                  <line
                    key={i}
                    x1={tk.x1}
                    y1={tk.y1}
                    x2={tk.x2}
                    y2={tk.y2}
                    stroke={tk.cardinal ? (highUrgency ? "#ffdb99" : "#d9b67d") : "rgba(216,184,136,0.28)"}
                    strokeWidth={tk.cardinal ? "1.3" : "0.65"}
                    strokeLinecap="round"
                  />
                ))}
              </g>

              {/* Outer slow counter-rotating astrolabe vernier (CSS GPU transform) */}
              <g
                className="chrono-vernier"
                style={{
                  transformOrigin: "52px 52px",
                  animationPlayState: running ? "running" : "paused",
                }}
              >
                <circle
                  cx={DOME_CX}
                  cy={DOME_CY}
                  r="31.5"
                  fill="none"
                  stroke="rgba(220,188,136,0.2)"
                  strokeWidth="0.65"
                  strokeDasharray="1.8 6.5"
                />
              </g>

              {/* Inner fine brass orrery wire for the second-hand moon */}
              <circle
                cx={DOME_CX}
                cy={DOME_CY}
                r={INNER_R}
                fill="none"
                stroke="rgba(216,182,132,0.2)"
                strokeWidth="0.7"
              />

              {/* Outer recessed orbital track */}
              <circle
                cx={DOME_CX}
                cy={DOME_CY}
                r={OUTER_R}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="2.6"
              />

              {/* Luminous remaining-time orbital arc */}
              {remainFrac > 0.002 && (
                <>
                  <circle
                    cx={DOME_CX}
                    cy={DOME_CY}
                    r={OUTER_R}
                    fill="none"
                    stroke={highUrgency ? "#ffcb78" : palette.accent}
                    strokeWidth={5.5 + urgency * 2.5}
                    strokeLinecap="round"
                    strokeDasharray={OUTER_CIRC}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 52 52)"
                    opacity={0.18 + urgency * 0.22}
                    className="chrono-arc"
                  />
                  <circle
                    cx={DOME_CX}
                    cy={DOME_CY}
                    r={OUTER_R}
                    fill="none"
                    stroke={highUrgency ? "#ffe0a3" : palette.accent}
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeDasharray={OUTER_CIRC}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 52 52)"
                    className="chrono-arc"
                  />
                </>
              )}

              {/* Central Celestial Body: Radiant Star (Focus) or Tranquil Crescent Moon (Break) */}
              <g
                className={
                  running
                    ? highUrgency
                      ? "chrono-core-urgent"
                      : "chrono-core-breath"
                    : undefined
                }
              >
                <circle
                  cx={DOME_CX}
                  cy={DOME_CY}
                  r={14 + urgency * 6}
                  fill={`url(#${uid}-sun)`}
                  opacity={running ? 0.52 + urgency * 0.44 : 0.34}
                  style={{ transition: "r 600ms ease, opacity 600ms ease" }}
                />
              </g>
              {isBreakActive ? (
                <g>
                  <circle cx={DOME_CX} cy={DOME_CY} r="7.5" fill="#bfece7" />
                  <circle cx={DOME_CX + 3} cy={DOME_CY - 2} r="6.5" fill={palette.sky} />
                </g>
              ) : (
                <g>
                  <circle
                    cx={DOME_CX}
                    cy={DOME_CY}
                    r={6.8 + urgency * 1.1}
                    fill={highUrgency ? "#ffe5ad" : palette.sun}
                    style={{ transition: "r 500ms ease, fill 500ms ease" }}
                  />
                  {/* Subtle equatorial brass ring around central star */}
                  <ellipse
                    cx={DOME_CX}
                    cy={DOME_CY}
                    rx="12.5"
                    ry="3.8"
                    fill="none"
                    stroke={highUrgency ? "#ffd88e" : "#d9b67d"}
                    strokeWidth="0.8"
                    opacity="0.6"
                    transform="rotate(-18 52 52)"
                  />
                </g>
              )}

              {/* Second-hand Mechanical Brass Arm & Tiny Orbiting Moon (ticks every second!) */}
              <g
                style={{
                  transform: `rotate(${moonAngle}deg)`,
                  transformOrigin: "52px 52px",
                  transition: running ? "transform 240ms cubic-bezier(0.16, 1, 0.3, 1)" : "none",
                }}
              >
                <line
                  x1={DOME_CX}
                  y1={DOME_CY - 9}
                  x2={DOME_CX}
                  y2={DOME_CY - INNER_R}
                  stroke="rgba(224,194,142,0.42)"
                  strokeWidth="0.7"
                />
                <circle
                  cx={DOME_CX}
                  cy={DOME_CY - INNER_R}
                  r={running ? 2.8 : 2.2}
                  fill={isBreakActive ? "#c6f2ed" : highUrgency ? "#ffe4a8" : "#e8c992"}
                  stroke="#18130e"
                  strokeWidth="0.7"
                />
              </g>

              {/* Outer Orbiting Miniature Cargo Freighter (Focus) or Station Beacon (Break) */}
              <g
                style={{
                  transform: `rotate(${shipAngle}deg)`,
                  transformOrigin: "52px 52px",
                  transition: "transform 850ms linear",
                }}
              >
                {isBreakActive ? (
                  <g transform={`translate(${DOME_CX} ${DOME_CY - OUTER_R})`}>
                    <circle r="5" fill="rgba(154, 216, 210, 0.25)" />
                    <path d="M 0 -3.8 L 3.3 0 L 0 3.8 L -3.3 0 Z" fill="#ddf6f3" stroke="#0e1e24" strokeWidth="0.7" />
                  </g>
                ) : (
                  <g transform={`translate(${DOME_CX} ${DOME_CY - OUTER_R})`}>
                    {running && (
                      <path
                        d="M 4.2 0 L 11.5 -1.6 L 8.8 0 L 11.5 1.6 Z"
                        fill={highUrgency ? "#ffd88c" : "#9bc7e6"}
                        opacity={0.78 + urgency * 0.2}
                      />
                    )}
                    <path
                      d="M 4.6 -2 L -3 -2.2 L -6.4 0 L -3 2.2 L 4.6 2 Z"
                      fill="#231e19"
                      stroke={highUrgency ? "#ffe3a8" : "#e6c48a"}
                      strokeWidth="0.95"
                    />
                    <circle cx="-1.3" cy="0" r="1.15" fill="#fff1c9" />
                  </g>
                )}
              </g>

              {/* Curved glass dome reflection */}
              <path
                d="M 14 42 A 42 42 0 0 1 82 18 Q 52 34 14 42 Z"
                fill={`url(#${uid}-glare)`}
                pointerEvents="none"
              />
            </svg>
          </div>

          {/* RIGHT: Recessed Warm Nixie Tube Digit Bay + Physical Cockpit Switches */}
          <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch">
            {/* Recessed 4-Tube Nixie Digital Readout with Dynamic Urgency Glow */}
            <div
              className="relative flex items-center justify-center rounded-[7px] border px-1.5 py-1 transition-[border-color,box-shadow] duration-500"
              style={{
                backgroundColor: "#0a0807",
                borderColor: highUrgency
                  ? `rgba(255, 202, 120, ${(0.38 + urgency * 0.42).toFixed(2)})`
                  : isBreakActive
                    ? "rgba(154, 216, 210, 0.28)"
                    : "rgba(120, 98, 72, 0.42)",
                boxShadow: `inset 0 2px 6px rgba(0,0,0,0.85), inset 0 0 ${(10 + urgency * 14).toFixed(0)}px ${chamberGlow}`,
              }}
              aria-live="off"
            >
              {/* Subtle glass tube scan/grid reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 top-0.5 h-[2px] rounded-full bg-white/[0.06]"
              />

              <div
                className={`flex items-center font-mono font-medium leading-none tabular-nums ${
                  mmChars.length > 2 ? "gap-[1.5px] text-[15.5px]" : "gap-[2px] text-[19px] md:text-[20px]"
                }`}
              >
                {mmChars.map((ch, idx) => (
                  <span
                    key={`m${idx}`}
                    className={`inline-flex justify-center rounded-[3px] bg-white/[0.025] py-[2px] transition-[color,text-shadow] duration-500 ${
                      mmChars.length > 2 ? "w-[11px]" : "w-[14px]"
                    }`}
                    style={{ color: filamentColor, textShadow: digitGlow }}
                  >
                    {ch}
                  </span>
                ))}
                <span
                  className={`inline-flex w-[6px] justify-center ${running ? "chrono-colon" : "opacity-60"}`}
                  style={{ color: filamentColor, textShadow: digitGlow }}
                >
                  :
                </span>
                {ssChars.map((ch, idx) => (
                  <span
                    key={`s${idx}`}
                    className={`inline-flex justify-center rounded-[3px] bg-white/[0.025] py-[2px] transition-[color,text-shadow] duration-500 ${
                      mmChars.length > 2 ? "w-[11px]" : "w-[14px]"
                    }`}
                    style={{ color: filamentColor, textShadow: digitGlow }}
                  >
                    {ch}
                  </span>
                ))}
              </div>
            </div>

            {/* Quiet Daily-Plan Phase Remaining Metadata (Unboxed, proportional tabular-nums so CJK never clips) */}
            <div className="my-1 flex items-center justify-between gap-1.5 px-0.5 text-[9.5px] leading-none tabular-nums text-[#968670]">
              <span className="whitespace-nowrap">
                {todayPlan.emergency.active
                  ? t.timerRescueBadge
                  : showDeepRound
                    ? `${r.deepRoundName(activeRoundNum - 1)}/${deepRounds.length}`
                    : t.timerPhaseLeft(remainHours, remainMins)}
              </span>
              <span className="shrink-0 whitespace-nowrap text-[#b89f7c]">
                {isBreakActive ? `${breakMin}${shortUnit}` : `${focusMin}${shortUnit}`}
              </span>
            </div>

            {/* Physical Tactile Control Deck */}
            {isIdle && (
              <div className="flex items-center gap-1">
                {/* Physical Brass Toggle Rocker (Focus <-> Break) */}
                <button
                  type="button"
                  onClick={() => setIdleMode((m) => (m === "focus" ? "break" : "focus"))}
                  title={`${t.timerFocus} ${focusMin}${shortUnit} / ${t.timerBreak} ${breakMin}${shortUnit}`}
                  className="chrono-key flex h-[25px] shrink-0 items-center gap-1 rounded-[6px] border border-[#5c4e3d] bg-gradient-to-b from-[#332c24] to-[#211c17] px-1.5 text-[9.5px] font-medium text-[#d8c19e] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: isBreakActive ? "#9ad8d2" : "#f0c888",
                      boxShadow: isBreakActive
                        ? "0 0 5px rgba(154,216,210,0.8)"
                        : "0 0 5px rgba(240,200,136,0.75)",
                    }}
                  />
                  <span>{isBreakActive ? t.timerBreak : t.timerFocus}</span>
                </button>

                {/* Primary Illuminated Console Launch Key */}
                <button
                  type="button"
                  onClick={handleStart}
                  className="chrono-key flex h-[25px] min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-[6px] border px-2 text-[10.5px] font-medium tracking-[0.04em] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/70"
                  style={{
                    borderColor: isBreakActive ? "#5b8d8b" : "#8b704b",
                    background: isBreakActive
                      ? "linear-gradient(to bottom, #244749, #183134)"
                      : "linear-gradient(to bottom, #54422c, #372b1d)",
                    color: isBreakActive ? "#d7f5f2" : "#fae7c4",
                  }}
                >
                  <svg viewBox="0 0 10 10" className="h-2 w-2 shrink-0 fill-current" aria-hidden="true">
                    <path d="M2 1.2 L8.8 5 L2 8.8 Z" />
                  </svg>
                  <span>{t.timerStart}</span>
                </button>
              </div>
            )}

            {running && (
              <button
                type="button"
                onClick={handleStop}
                className="chrono-key flex h-[25px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#675948] bg-gradient-to-b from-[#3d342a] to-[#26201a] px-2 text-[10.5px] font-medium tracking-[0.04em] text-[#f0dec0] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/70"
              >
                <svg viewBox="0 0 10 10" className="h-2 w-2 shrink-0 fill-current" aria-hidden="true">
                  <rect x="1.5" y="1.5" width="7" height="7" rx="1" />
                </svg>
                <span>{t.timerStop}</span>
              </button>
            )}

            {isPaused && (
              <div className="chrono-tray space-y-1">
                {phase === "focus" ? (
                  <button
                    type="button"
                    onClick={handleSwitchToBreak}
                    className="chrono-key flex h-[23px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-[6px] border border-[#5c9492] bg-gradient-to-b from-[#24484a] to-[#173234] px-1.5 text-[10px] font-medium tabular-nums text-[#d6f5f2] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#9ad8d2]/70"
                  >
                    <svg viewBox="0 0 14 14" className="h-2.5 w-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2.5 5.5h7v3.2a2.8 2.8 0 01-2.8 2.8H5.3a2.8 2.8 0 01-2.8-2.8V5.5z" />
                      <path d="M9.5 6.4h1.3a1.3 1.3 0 010 2.6H9.5" />
                    </svg>
                    <span>{t.timerShortBreak(breakMin)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSwitchToFocus}
                    className="chrono-key flex h-[23px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-[6px] border border-[#8b704b] bg-gradient-to-b from-[#54422c] to-[#372b1d] px-1.5 text-[10px] font-medium tabular-nums text-[#fae7c4] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/70"
                  >
                    <svg viewBox="0 0 10 10" className="h-2 w-2 shrink-0 fill-current" aria-hidden="true">
                      <path d="M2 1.2 L8.8 5 L2 8.8 Z" />
                    </svg>
                    <span>{t.timerStartFocus(focusMin)}</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => voyage.resume()}
                    className="chrono-key flex h-[21px] items-center justify-center whitespace-nowrap rounded-[5px] border border-[#615241] bg-gradient-to-b from-[#393026] to-[#241e18] px-1 text-[9.5px] font-medium text-[#ead7b7] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
                  >
                    {t.timerResume}
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="chrono-key flex h-[21px] items-center justify-center whitespace-nowrap rounded-[5px] border border-[#443a30] bg-gradient-to-b from-[#27221d] to-[#1a1613] px-1 text-[9.5px] text-[#a79782] transition hover:text-[#e5d2b3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60"
                  >
                    {t.timerReset}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Brass Trim: 6-Segment Daily Plan Starlight Progress Track */}
        <div className="mt-1.5 grid grid-cols-6 gap-1 px-0.5">
          {RITUAL_PHASES.map((ph) => {
            const p = getPhaseProgress(todayPlan, ph);
            const isNow = ph === activePhase;
            const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
            const meta = r.phases[ph];
            return (
              <button
                key={ph}
                type="button"
                onClick={onOpenJournal}
                title={`${meta.num} · ${meta.title} (${meta.window}) · ${p.done}/${p.total}`}
                aria-label={`${meta.title} (${p.done}/${p.total})`}
                className={`h-[3px] overflow-hidden rounded-full transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c28f]/60 ${
                  isNow ? "bg-[#574939] ring-1 ring-[#d9b67d]/55" : "bg-[#1a1612] hover:bg-[#2c251e]"
                }`}
              >
                <span
                  className="block h-full transition-all duration-500"
                  style={{
                    width: `${isNow ? Math.max(pct, Math.round(phaseTime.frac * 100)) : pct}%`,
                    backgroundColor: isNow ? (highUrgency ? "#ffd88e" : palette.accent) : "#a88a5d",
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tiny brass desk feet matching the vintage radio feet */}
      <div aria-hidden="true" className="mx-3 flex justify-between">
        <span className="h-[3px] w-3.5 rounded-b-[2px] bg-[#17130f]" />
        <span className="h-[3px] w-3.5 rounded-b-[2px] bg-[#17130f]" />
      </div>
    </section>
  );
}

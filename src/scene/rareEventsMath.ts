import type { Phase } from "../game/voyage";

export const RARE_MIN_INTERVAL_MS = 4.5 * 60 * 1000; // 4.5 minutes hard minimum between events
export const RARE_MAX_INTERVAL_MS = 10.5 * 60 * 1000; // 10.5 minutes upper bound (avg ~7.5 min: rare yet reliable in 25m flights)
export const RARE_FIRST_MIN_MS = 3 * 60 * 1000; // 3 minutes minimum for first appearance
export const RARE_FIRST_MAX_MS = 6.5 * 60 * 1000; // ~4.75 min avg first appearance
export const RARE_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes cooldown after completion
export const RARE_MAX_DRY_SPELL_MS = 11.5 * 60 * 1000; // Soft pity ceiling: prevents 25-minute flights from ever going dry
export const RARE_RESUME_SETTLE_MS = 9_000; // Quiet settling buffer after tab return so events glide in gently
export const RARE_MAX_DT_SEC = 0.05; // 50 ms frame step ceiling
export const FIXED_LOGIC_STEP_SEC = 1 / 30; // 30 Hz fixed-timestep logic simulation (interpolated at 60/90/120/144Hz)
export const SLOW_EVENT_STEP_SEC = 1 / 20; // 20 Hz slow-varying internal state step (interpolated smoothly)
export const MIN_BRIGHTNESS_PERIOD_SEC = 2.0; // Hard constraint: no brightness modulation faster than 2s cycle

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Quiet cinematic opacity envelope with guaranteed fade-out >= 1.5x fade-in:
 * - [0, omenEnd]: subtle pre-omen glimmer (0 -> omenLevel)
 * - [omenEnd, fadeInEnd]: calm easeInOutSine rise (omenLevel -> 1)
 * - [fadeInEnd, fadeOutStart]: steady calm peak (1)
 * - [fadeOutStart, 1]: longer lingering afterglow (1 -> 0 via smootherstep), always >= 1.5x fadeInEnd
 */
export function cinematicEnvelope(
  progress: number,
  omenEnd = 0.09,
  fadeInEnd = 0.21,
  fadeOutStart = 0.64,
  omenLevel = 0.13
): number {
  const p = clamp01(progress);
  if (p <= 0 || p >= 1) return 0;
  // Enforce fade-out duration >= 1.5 * fade-in duration defensively
  const safeFadeOutStart = Math.min(fadeOutStart, Math.max(fadeInEnd + 0.02, 1 - fadeInEnd * 1.5));
  if (p < omenEnd) {
    return omenLevel * smootherstep(0, omenEnd, p);
  }
  if (p < fadeInEnd) {
    const k = (p - omenEnd) / Math.max(0.001, fadeInEnd - omenEnd);
    return omenLevel + (1 - omenLevel) * easeInOutSine(k);
  }
  if (p <= safeFadeOutStart) {
    return 1;
  }
  return 1 - smootherstep(safeFadeOutStart, 1, p);
}

/**
 * Gentle static fade envelope for prefers-reduced-motion mode:
 * lower peak brightness and slow entry with >= 1.5x lingering tail fade.
 */
export function reducedMotionEnvelope(progress: number): number {
  return cinematicEnvelope(progress, 0.1, 0.22, 0.62, 0.09) * 0.58;
}

/**
 * Exponentially smoothed, 50ms-capped delta-time filter.
 * Absorbs micro-jitter across 60/90/120/144Hz displays and prevents spikes on tab resume.
 */
export interface DtSmoother {
  smoothedDt: number;
  initialized: boolean;
}

export function createDtSmoother(initialDt = 1 / 60): DtSmoother {
  return { smoothedDt: initialDt, initialized: false };
}

export function resetDtSmoother(s: DtSmoother, initialDt = 1 / 60): void {
  s.smoothedDt = initialDt;
  s.initialized = false;
}

export function stepDtSmoother(s: DtSmoother, rawDtSec: number, alpha = 0.28): number {
  const capped = capFrameDt(rawDtSec);
  if (capped <= 0) return 0;
  if (!s.initialized) {
    s.smoothedDt = capped;
    s.initialized = true;
    return capped;
  }
  s.smoothedDt = s.smoothedDt + (capped - s.smoothedDt) * alpha;
  return s.smoothedDt > RARE_MAX_DT_SEC ? RARE_MAX_DT_SEC : s.smoothedDt;
}

/**
 * Organic calm oscillation helper strictly respecting MIN_BRIGHTNESS_PERIOD_SEC (>= 2s).
 * Returns a smooth [0, 1] value with phase offset so multiple layers never move in robotic lockstep.
 */
export function calmOsc01(timeSec: number, periodSec: number, phaseRad = 0): number {
  const safePeriod = periodSec < MIN_BRIGHTNESS_PERIOD_SEC ? MIN_BRIGHTNESS_PERIOD_SEC : periodSec;
  const ang = (timeSec * Math.PI * 2) / safePeriod + phaseRad;
  return 0.5 + 0.5 * Math.sin(ang);
}

/**
 * Surrounding background star perturbation descriptor (zero-allocation struct updated by active event).
 * Lets nearby stars gently dim under eclipse/aurora veils or softly shimmer near shock fronts.
 */
export interface RareStarPerturb {
  active: boolean;
  cx: number;
  cy: number;
  radius: number;
  /** Positive boosts nearby star alpha softly (shimmer); negative gently dims (occultation/veil) */
  strength: number;
  /** Optional subtle ring modulation (0 = solid disc falloff, >0 = ring emphasis) */
  ringFrac: number;
}

export function createRareStarPerturb(): RareStarPerturb {
  return {
    active: false,
    cx: 0,
    cy: 0,
    radius: 0,
    strength: 0,
    ringFrac: 0,
  };
}

/**
 * Evaluates subtle alpha multiplier for a background star near an active rare cosmic event.
 * Pure scalar math (zero allocations, early AABB reject).
 */
export function modulateStarAlphaNearEvent(
  starX: number,
  starY: number,
  p: RareStarPerturb
): number {
  if (!p.active || p.radius <= 1 || Math.abs(p.strength) < 0.004) return 1;
  const dx = starX - p.cx;
  const dy = starY - p.cy;
  const r = p.radius;
  if (dx > r || dx < -r || dy > r || dy < -r) return 1;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return 1;
  const u = Math.sqrt(d2) / r; // 0 at center .. 1 at outer rim
  let weight: number;
  if (p.ringFrac > 0.01) {
    const band = Math.abs(u - p.ringFrac) / Math.max(0.18, 1 - p.ringFrac);
    weight = band >= 1 ? 0 : (1 - band) * (1 - band);
  } else {
    const inv = 1 - u;
    weight = inv * inv * (3 - 2 * inv);
  }
  const mult = 1 + p.strength * weight;
  return mult < 0.25 ? 0.25 : mult > 1.32 ? 1.32 : mult;
}

export interface ScheduleContext {
  phase: Phase;
  remainingSec: number;
  elapsedSec: number;
  isFirst: boolean;
  /** Optional elapsed visible/session ms since last event ended (enforces soft dry-spell ceiling) */
  msSinceLastEvent?: number;
  rand?: number; // [0, 1)
}

/**
 * Computes the next rare-event delay in milliseconds.
 * Balances genuine rarity (3-6.5m first, 4.5-10.5m subsequent) with reliability so a
 * 25-minute focus flight reliably witnesses 1-3 cosmic events without feeling spammy.
 * Gently prefers rest phases and respects a soft dry-spell ceiling.
 */
export function computeNextRareEventDelayMs(ctx: ScheduleContext): number {
  const r = clampVal(ctx.rand ?? Math.random(), 0, 0.999999);
  const minMs = ctx.isFirst ? RARE_FIRST_MIN_MS : RARE_MIN_INTERVAL_MS;
  const maxMs = ctx.isFirst ? RARE_FIRST_MAX_MS : RARE_MAX_INTERVAL_MS;
  const span = maxMs - minMs;
  let delayMs = minMs + r * span;
  if (ctx.phase === "rest") {
    delayMs = Math.max(minMs, minMs + r * span * 0.65);
  }
  if (typeof ctx.msSinceLastEvent === "number" && Number.isFinite(ctx.msSinceLastEvent)) {
    const dryRemaining = RARE_MAX_DRY_SPELL_MS - Math.max(0, ctx.msSinceLastEvent);
    if (dryRemaining < delayMs) {
      delayMs = Math.max(RARE_RESUME_SETTLE_MS, dryRemaining);
    }
  }
  return Math.round(delayMs);
}

/**
 * Pure pauseable scheduler state for rare cosmic events.
 * Preserves accumulated wait progress across document.hidden transitions so
 * switching tabs during a 25-minute study session never resets the event timer.
 */
export interface RareWaitState {
  remainingMs: number;
  armedAtMs: number;
  hiddenAtMs: number | null;
  lastEventAtMs: number;
  armed: boolean;
}

export function createRareWaitState(nowMs: number): RareWaitState {
  return {
    remainingMs: 0,
    armedAtMs: nowMs,
    hiddenAtMs: null,
    lastEventAtMs: nowMs,
    armed: false,
  };
}

export function armRareWait(state: RareWaitState, delayMs: number, nowMs: number): number {
  const safeDelay = Math.max(1_000, Math.round(delayMs));
  state.remainingMs = safeDelay;
  state.armedAtMs = nowMs;
  state.hiddenAtMs = null;
  state.armed = true;
  return safeDelay;
}

export function markRareEventCompleted(state: RareWaitState, nowMs: number): void {
  state.lastEventAtMs = nowMs;
  state.armed = false;
  state.remainingMs = 0;
  state.hiddenAtMs = null;
}

/**
 * Freezes the pending countdown when the tab hides without discarding elapsed progress.
 */
export function pauseRareWaitOnHide(state: RareWaitState, nowMs: number): number {
  if (!state.armed) {
    state.hiddenAtMs = nowMs;
    return 0;
  }
  const elapsed = Math.max(0, nowMs - state.armedAtMs);
  state.remainingMs = Math.max(RARE_RESUME_SETTLE_MS, Math.round(state.remainingMs - elapsed));
  state.armedAtMs = nowMs;
  state.hiddenAtMs = nowMs;
  return state.remainingMs;
}

/**
 * Resumes the pending countdown when the tab becomes visible again.
 * Never wipes accumulated wait time; while in an active focus flight, credits
 * 45% of background away time (down to a calm settle floor) so returning to the
 * cockpit after working in another tab still feels rewarding and alive.
 */
export function resumeRareWaitOnShow(
  state: RareWaitState,
  nowMs: number,
  isFocusing: boolean
): number | null {
  if (!state.armed) {
    state.hiddenAtMs = null;
    return null;
  }
  const awayMs = state.hiddenAtMs !== null ? Math.max(0, nowMs - state.hiddenAtMs) : 0;
  let nextRemaining = state.remainingMs;
  if (isFocusing && awayMs > 0) {
    const settleFloor = RARE_RESUME_SETTLE_MS + 3_000;
    nextRemaining = Math.max(settleFloor, Math.round(nextRemaining - awayMs * 0.45));
  } else {
    nextRemaining = Math.max(RARE_RESUME_SETTLE_MS, Math.round(nextRemaining));
  }
  state.remainingMs = nextRemaining;
  state.armedAtMs = nowMs;
  state.hiddenAtMs = null;
  return nextRemaining;
}

/**
 * When launching a focus flight, ensures an overly long idle timer cannot push
 * the first flight wonder past the flight window, while keeping warmup quiet.
 */
export function alignRareWaitOnFocusStart(
  state: RareWaitState,
  nowMs: number
): { reschedule: boolean; nextDelayMs: number } {
  if (!state.armed || state.hiddenAtMs !== null) {
    return { reschedule: false, nextDelayMs: 0 };
  }
  const elapsed = Math.max(0, nowMs - state.armedAtMs);
  const currentRem = Math.max(0, state.remainingMs - elapsed);
  const minAfterLaunch = 65_000; // Calmly clears the 45s focus warmup gate
  if (currentRem > RARE_FIRST_MAX_MS) {
    const clamped = Math.max(minAfterLaunch, RARE_FIRST_MAX_MS);
    state.remainingMs = clamped;
    state.armedAtMs = nowMs;
    return { reschedule: true, nextDelayMs: clamped };
  }
  if (currentRem < minAfterLaunch) {
    state.remainingMs = minAfterLaunch;
    state.armedAtMs = nowMs;
    return { reschedule: true, nextDelayMs: minAfterLaunch };
  }
  return { reschedule: false, nextDelayMs: Math.round(currentRem) };
}

export interface SpawnGateInput {
  phase: Phase;
  remainingSec: number;
  elapsedSec: number;
  warping: boolean;
  hidden: boolean;
  hasActiveEvent: boolean;
  msSinceLastEnd: number;
  reducedMotion: boolean;
}

export interface SpawnGateDecision {
  allow: boolean;
  deferMs: number;
  reason: "ok" | "hidden" | "warping" | "active" | "cooldown" | "focus_final_minute" | "focus_warmup";
}

/**
 * Evaluates whether a scheduled rare cosmic event may begin right now,
 * or how long to defer without punishing or interrupting the user.
 */
export function evaluateSpawnGate(input: SpawnGateInput): SpawnGateDecision {
  if (input.hidden) {
    return { allow: false, deferMs: 15_000, reason: "hidden" };
  }
  if (input.warping) {
    return { allow: false, deferMs: 8_000, reason: "warping" };
  }
  if (input.hasActiveEvent) {
    return { allow: false, deferMs: 25_000, reason: "active" };
  }
  if (input.msSinceLastEnd < RARE_COOLDOWN_MS) {
    return {
      allow: false,
      deferMs: Math.max(5_000, Math.ceil(RARE_COOLDOWN_MS - input.msSinceLastEnd)),
      reason: "cooldown",
    };
  }
  // Avoid spawning during the final 60 seconds of a focus session
  if (input.phase === "focus" && input.remainingSec > 0 && input.remainingSec <= 60) {
    return {
      allow: false,
      deferMs: Math.round((input.remainingSec + 18) * 1000),
      reason: "focus_final_minute",
    };
  }
  // Prefer steady focus (skip first 45s of focus startup)
  if (input.phase === "focus" && input.elapsedSec >= 0 && input.elapsedSec < 45) {
    return {
      allow: false,
      deferMs: Math.round((45 - input.elapsedSec + 10) * 1000),
      reason: "focus_warmup",
    };
  }
  return { allow: true, deferMs: 0, reason: "ok" };
}

/**
 * Tracks pauseable elapsed time across document.hidden transitions without catch-up jumps.
 */
export interface PauseableClock {
  startAtMs: number;
  pausedTotalMs: number;
  hiddenAtMs: number | null;
}

export function createPauseableClock(nowMs: number, initiallyHidden = false): PauseableClock {
  return {
    startAtMs: nowMs,
    pausedTotalMs: 0,
    hiddenAtMs: initiallyHidden ? nowMs : null,
  };
}

export function setPauseableClockHidden(clock: PauseableClock, hidden: boolean, nowMs: number): void {
  if (hidden) {
    if (clock.hiddenAtMs === null) {
      clock.hiddenAtMs = nowMs;
    }
  } else if (clock.hiddenAtMs !== null) {
    const delta = Math.max(0, nowMs - clock.hiddenAtMs);
    clock.pausedTotalMs += delta;
    clock.hiddenAtMs = null;
  }
}

export function getPauseableElapsedMs(clock: PauseableClock, nowMs: number): number {
  const effectiveNow = clock.hiddenAtMs !== null ? clock.hiddenAtMs : nowMs;
  return Math.max(0, effectiveNow - clock.startAtMs - clock.pausedTotalMs);
}

export interface ViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Fast AABB visibility & opacity cull against cockpit viewport.
 */
export function isEventDrawable(
  alpha: number,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  vr: ViewportRect
): boolean {
  if (alpha < 0.01) return false;
  if (vr.w <= 0 || vr.h <= 0) return false;
  if (cx + halfW < vr.x || cx - halfW > vr.x + vr.w) return false;
  if (cy + halfH < vr.y || cy - halfH > vr.y + vr.h) return false;
  return true;
}

export function capFrameDt(dtSec: number): number {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return 0;
  return dtSec > RARE_MAX_DT_SEC ? RARE_MAX_DT_SEC : dtSec;
}

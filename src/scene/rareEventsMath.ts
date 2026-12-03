import type { Phase } from "../game/voyage";

export const RARE_MIN_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes hard minimum
export const RARE_MAX_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes upper bound (avg ~12.5 min, within 8-20 min)
export const RARE_FIRST_MIN_MS = 5 * 60 * 1000;
export const RARE_FIRST_MAX_MS = 12 * 60 * 1000; // ~8.5 min first appearance
export const RARE_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown after completion
export const RARE_MAX_DT_SEC = 0.05; // 50 ms frame step ceiling
export const SLOW_EVENT_STEP_SEC = 1 / 18; // 18 fps internal logic step for slow cinematic events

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
 * Quiet cinematic opacity envelope:
 * - [0, omenEnd]: subtle pre-omen glimmer (0 -> omenLevel)
 * - [omenEnd, fadeInEnd]: calm easeInOutSine rise (omenLevel -> 1)
 * - [fadeInEnd, fadeOutStart]: steady calm peak (1)
 * - [fadeOutStart, 1]: longer lingering afterglow (1 -> 0 via smootherstep)
 */
export function cinematicEnvelope(
  progress: number,
  omenEnd = 0.1,
  fadeInEnd = 0.24,
  fadeOutStart = 0.68,
  omenLevel = 0.14
): number {
  const p = clamp01(progress);
  if (p <= 0 || p >= 1) return 0;
  if (p < omenEnd) {
    return omenLevel * smootherstep(0, omenEnd, p);
  }
  if (p < fadeInEnd) {
    const k = (p - omenEnd) / Math.max(0.001, fadeInEnd - omenEnd);
    return omenLevel + (1 - omenLevel) * easeInOutSine(k);
  }
  if (p <= fadeOutStart) {
    return 1;
  }
  return 1 - smootherstep(fadeOutStart, 1, p);
}

/**
 * Gentle static fade envelope for prefers-reduced-motion mode:
 * lower peak brightness and slow symmetric-plus-tail fade.
 */
export function reducedMotionEnvelope(progress: number): number {
  return cinematicEnvelope(progress, 0.12, 0.28, 0.62, 0.1) * 0.62;
}

export interface ScheduleContext {
  phase: Phase;
  remainingSec: number;
  elapsedSec: number;
  isFirst: boolean;
  rand?: number; // [0, 1)
}

/**
 * Computes the next rare-event delay in milliseconds.
 * Enforces >= 5 min minimum interval and 8-20 min average pacing,
 * preferring rest phases and steady focus while avoiding the final 60s of focus.
 */
export function computeNextRareEventDelayMs(ctx: ScheduleContext): number {
  const r = clampVal(ctx.rand ?? Math.random(), 0, 0.999999);
  const minMs = ctx.isFirst ? RARE_FIRST_MIN_MS : RARE_MIN_INTERVAL_MS;
  const maxMs = ctx.isFirst ? RARE_FIRST_MAX_MS : RARE_MAX_INTERVAL_MS;
  // Slightly shorter within the 5-20m band during rest so breaks feel quietly rewarded
  const span = maxMs - minMs;
  let delayMs = minMs + r * span;
  if (ctx.phase === "rest") {
    delayMs = Math.max(RARE_MIN_INTERVAL_MS, minMs + r * span * 0.65);
  }
  return Math.round(delayMs);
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

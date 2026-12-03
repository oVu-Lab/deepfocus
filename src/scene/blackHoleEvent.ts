import type { BlackHoleEventPalette } from "./exoticDraw";

/**
 * Shared zero-allocation coordinator for transient Black Hole events
 * rendered across SpaceCanvas (pre-baked animated sprites + Einstein star lensing)
 * and CosmicEvents (synchronized interactive hitbox + lifecycle scheduler).
 */
export interface ActiveBlackHoleEvent {
  id: number;
  startAt: number;
  durMs: number;
  /** Normalized viewport coordinates (0..1) inside the cabin window */
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  /** Base visual radius in CSS px */
  radiusPx: number;
  /** Tilt angle of the accretion disk in radians */
  tilt: number;
  palette: BlackHoleEventPalette;
  /** Timestamp (performance.now()) when player first clicked to capture this singularity */
  capturedAt?: number;
  /** Timestamp (performance.now()) of most recent click (capture or follow-up resonance pulse) */
  pulseAt?: number;
  /** Count of interactive clicks on this singularity instance */
  pulseCount?: number;
  /** True while pointer hovers over the singularity hitbox */
  hovered?: boolean;
  /** Normalized pointer offset (-1..1) from singularity center for gravitational tilt feedback */
  hoverDx?: number;
  hoverDy?: number;
}

export interface SampledBlackHoleEvent {
  /** Normalized timeline progress 0..1 */
  progress: number;
  /** Smooth fade-in / steady / fade-out alpha envelope 0..1 */
  alpha: number;
  /** Current normalized viewport X (0..1) — exact match to CSS linear drift */
  nx: number;
  /** Current normalized viewport Y (0..1) — exact match to CSS linear drift */
  ny: number;
  /** Visual radius in CSS px (synchronized with hitbox scale envelope) */
  radiusPx: number;
  /** Einstein lensing radius in CSS px */
  einsteinR: number;
  /** Accretion disk tilt in radians */
  tilt: number;
  palette: BlackHoleEventPalette;
  /** Decaying 0..1 shock-wave energy when player captures or pulses the singularity */
  capturePulse: number;
  /** Raw 0..1 elapsed progress of initial capture shock-wave ring */
  captureWave: number;
  /** Decaying 0..1 energy of the latest interactive click pulse (capture or repeat tap) */
  resonancePulse: number;
  /** Raw 0..1 elapsed progress of the latest interactive shock-wave ring */
  resonanceWave: number;
  /** True when the latest pulse is a repeat interactive tap after capture */
  isRepeatPulse: boolean;
  /** Whether the singularity is currently hovered */
  hovered: boolean;
  /** Normalized pointer pull offset (-1..1) */
  hoverDx: number;
  hoverDy: number;
}

let activeEvent: ActiveBlackHoleEvent | null = null;
let activeInteractHandler: ((id: number, clientX: number, clientY: number) => void) | null = null;

export function setActiveBlackHoleEvent(ev: ActiveBlackHoleEvent | null): void {
  activeEvent = ev;
}

export function syncActiveBlackHoleStart(id: number, startAtMs = performance.now()): void {
  if (activeEvent && activeEvent.id === id) {
    activeEvent.startAt = startAtMs;
  }
}

export function setActiveBlackHoleInteractHandler(
  handler: ((id: number, clientX: number, clientY: number) => void) | null
): void {
  activeInteractHandler = handler;
}

export function triggerActiveBlackHoleInteraction(
  id: number,
  clientX: number,
  clientY: number
): boolean {
  if (!activeEvent || activeEvent.id !== id || !activeInteractHandler) return false;
  activeInteractHandler(id, clientX, clientY);
  return true;
}

export function markActiveBlackHoleCaptured(id: number, nowMs = performance.now()): void {
  if (activeEvent && activeEvent.id === id) {
    if (activeEvent.capturedAt === undefined) {
      activeEvent.capturedAt = nowMs;
    }
    activeEvent.pulseAt = nowMs;
    activeEvent.pulseCount = (activeEvent.pulseCount ?? 0) + 1;
  }
}

export function triggerActiveBlackHolePulse(id: number, nowMs = performance.now()): void {
  if (activeEvent && activeEvent.id === id) {
    activeEvent.pulseAt = nowMs;
    activeEvent.pulseCount = (activeEvent.pulseCount ?? 0) + 1;
  }
}

export function setActiveBlackHoleHover(
  id: number,
  hovered: boolean,
  hoverDx = 0,
  hoverDy = 0
): void {
  if (!activeEvent || activeEvent.id !== id) return;
  activeEvent.hovered = hovered;
  if (hovered) {
    activeEvent.hoverDx = Math.max(-1, Math.min(1, hoverDx));
    activeEvent.hoverDy = Math.max(-1, Math.min(1, hoverDy));
  } else {
    activeEvent.hoverDx = 0;
    activeEvent.hoverDy = 0;
  }
}

export function getActiveBlackHoleEvent(): ActiveBlackHoleEvent | null {
  return activeEvent;
}

/**
 * Pure screen-space hit test for the active black hole event, covering the event horizon,
 * glowing accretion disk wings, and Einstein lensing corona (2.35x effective radius).
 */
export function hitTestBlackHoleEvent(
  px: number,
  py: number,
  bhX: number,
  bhY: number,
  radiusPx: number
): { hit: boolean; normDx: number; normDy: number } {
  const hitR = Math.max(48, radiusPx * 2.35);
  const dx = px - bhX;
  const dy = py - bhY;
  if (dx * dx + dy * dy > hitR * hitR) {
    return { hit: false, normDx: 0, normDy: 0 };
  }
  return {
    hit: true,
    normDx: Math.max(-1, Math.min(1, dx / hitR)),
    normDy: Math.max(-1, Math.min(1, dy / hitR)),
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/**
 * Pure sampling helper for the current Black Hole event trajectory, envelope, and interactive state.
 * Uses linear drift synchronized 1:1 with the CSS hitbox keyframe (and freezes drift under reduced motion)
 * so pointer clicks never desync from the rendered event horizon.
 */
export function sampleBlackHoleEventState(
  ev: ActiveBlackHoleEvent | null,
  nowMs: number,
  reduced = false
): SampledBlackHoleEvent | null {
  if (!ev || ev.durMs <= 0) return null;
  const elapsed = nowMs - ev.startAt;
  if (elapsed < 0 || elapsed >= ev.durMs) return null;

  const p = clamp01(elapsed / ev.durMs);
  // Crisp 9% fade-in, long serene passage, 18% fade-out
  const fadeIn = smoothstep(clamp01(p / 0.09));
  const fadeOut = smoothstep(clamp01((1 - p) / 0.18));
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.002) return null;

  // Linear drift matches `@keyframes blackhole-event-drift` 1:1 (and freezes at start under reduced motion)
  const drift = reduced ? 0 : p;
  const nx = ev.startX + (ev.endX - ev.startX) * drift;
  const ny = ev.startY + (ev.endY - ev.startY) * drift;
  // Exact piecewise-linear match to CSS keyframe scale (0.88 -> 1.04 -> 0.90)
  const scale = reduced ? 1 : p <= 0.5 ? 0.88 + 0.32 * p : 1.04 - 0.28 * (p - 0.5);

  let capturePulse = 0;
  let captureWave = 0;
  if (ev.capturedAt !== undefined) {
    const capElapsed = nowMs - ev.capturedAt;
    if (capElapsed >= 0 && capElapsed < 1450) {
      captureWave = capElapsed / 1450;
      capturePulse = Math.pow(1 - captureWave, 1.55);
    }
  }

  let resonancePulse = 0;
  let resonanceWave = 0;
  const isRepeatPulse = (ev.pulseCount ?? 0) > 1 && ev.pulseAt !== undefined && ev.pulseAt !== ev.capturedAt;
  if (ev.pulseAt !== undefined) {
    const pulseDur = isRepeatPulse ? 1150 : 1450;
    const pElapsed = nowMs - ev.pulseAt;
    if (pElapsed >= 0 && pElapsed < pulseDur) {
      resonanceWave = pElapsed / pulseDur;
      resonancePulse = Math.pow(1 - resonanceWave, 1.55);
    }
  }

  const combinedPulse = Math.max(capturePulse, resonancePulse * 0.88);
  const hovered = Boolean(ev.hovered);
  const hoverDx = hovered ? (ev.hoverDx ?? 0) : 0;
  const hoverDy = hovered ? (ev.hoverDy ?? 0) : 0;

  return {
    progress: p,
    alpha,
    nx,
    ny,
    radiusPx: ev.radiusPx * scale,
    einsteinR: ev.radiusPx * scale * (1.18 + (hovered ? 0.14 : 0) + combinedPulse * 0.16),
    tilt: ev.tilt + (reduced ? 0 : (p - 0.5) * 0.12),
    palette: ev.palette,
    capturePulse: combinedPulse,
    captureWave,
    resonancePulse,
    resonanceWave,
    isRepeatPulse,
    hovered,
    hoverDx,
    hoverDy,
  };
}

/**
 * Pure Einstein gravitational lens deflection for background stars passing near the singularity.
 * Writes deflected coordinates into `out` (zero object allocations in hot star loops).
 */
export function deflectStarAroundLens(
  sx: number,
  sy: number,
  lx: number,
  ly: number,
  einsteinR: number,
  strength: number,
  out: { x: number; y: number; boost: number }
): boolean {
  const dx = sx - lx;
  const dy = sy - ly;
  const maxR = einsteinR * 3.1;
  const d2 = dx * dx + dy * dy;
  if (d2 >= maxR * maxR || d2 < 1) {
    out.x = sx;
    out.y = sy;
    out.boost = 1;
    return false;
  }

  const d = Math.sqrt(d2);
  // Smooth falloff to zero at maxR so stars never pop at the boundary
  const edge = 1 - smoothstep(clamp01((d - einsteinR * 1.15) / (maxR - einsteinR * 1.15)));
  // Einstein deflection angle ~ (R_E^2 / d), clamped inside event horizon shadow
  const defl =
    Math.min(einsteinR * 0.72, ((einsteinR * einsteinR) / Math.max(d, einsteinR * 0.52)) * 0.54) *
    edge *
    strength;
  const invD = 1 / d;
  out.x = sx + dx * invD * defl;
  out.y = sy + dy * invD * defl;
  // Subtle gravitational magnification right near the Einstein ring
  out.boost = 1 + edge * strength * 0.74;
  return true;
}

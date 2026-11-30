import type { BlackHoleEventPalette } from "./exoticDraw";

/**
 * Shared zero-allocation coordinator for transient Black Hole events
 * rendered across SpaceCanvas (pre-baked sprites + Einstein star lensing)
 * and CosmicEvents (pre-baked caustic overlay + lifecycle scheduler).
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
  /** Optional timestamp (performance.now()) when player clicked to capture this singularity */
  capturedAt?: number;
}

export interface SampledBlackHoleEvent {
  /** Normalized timeline progress 0..1 */
  progress: number;
  /** Smooth fade-in / steady / fade-out alpha envelope 0..1 */
  alpha: number;
  /** Current normalized viewport X (0..1) */
  nx: number;
  /** Current normalized viewport Y (0..1) */
  ny: number;
  /** Visual radius in CSS px (gently breathes over lifetime) */
  radiusPx: number;
  /** Einstein lensing radius in CSS px */
  einsteinR: number;
  /** Accretion disk tilt in radians */
  tilt: number;
  palette: BlackHoleEventPalette;
  /** Decaying 0..1 shock-wave flare when player captures the singularity */
  capturePulse: number;
  /** Raw 0..1 elapsed progress of capture flare (for expanding golden shock ring) */
  captureWave: number;
}

let activeEvent: ActiveBlackHoleEvent | null = null;

export function setActiveBlackHoleEvent(ev: ActiveBlackHoleEvent | null): void {
  activeEvent = ev;
}

export function markActiveBlackHoleCaptured(id: number, nowMs = performance.now()): void {
  if (activeEvent && activeEvent.id === id && activeEvent.capturedAt === undefined) {
    activeEvent.capturedAt = nowMs;
  }
}

export function getActiveBlackHoleEvent(): ActiveBlackHoleEvent | null {
  return activeEvent;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/**
 * Pure sampling helper for the current Black Hole event trajectory & envelope.
 * Returns null once expired so SpaceCanvas skips all work with a single branch check.
 */
export function sampleBlackHoleEventState(
  ev: ActiveBlackHoleEvent | null,
  nowMs: number
): SampledBlackHoleEvent | null {
  if (!ev || ev.durMs <= 0) return null;
  const elapsed = nowMs - ev.startAt;
  if (elapsed < 0 || elapsed >= ev.durMs) return null;

  const p = clamp01(elapsed / ev.durMs);
  // Gentle 16% fade-in, long serene passage, 22% fade-out
  const fadeIn = smoothstep(clamp01(p / 0.16));
  const fadeOut = smoothstep(clamp01((1 - p) / 0.22));
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.002) return null;

  // Smooth cubic-eased drift path
  const drift = p * 0.82 + smoothstep(p) * 0.18;
  const nx = ev.startX + (ev.endX - ev.startX) * drift;
  const ny = ev.startY + (ev.endY - ev.startY) * drift;
  const scale = 0.88 + 0.16 * Math.sin(p * Math.PI);

  let capturePulse = 0;
  let captureWave = 0;
  if (ev.capturedAt !== undefined) {
    const capElapsed = nowMs - ev.capturedAt;
    if (capElapsed >= 0 && capElapsed < 1400) {
      captureWave = capElapsed / 1400;
      capturePulse = Math.pow(1 - captureWave, 1.6);
    }
  }

  return {
    progress: p,
    alpha,
    nx,
    ny,
    radiusPx: ev.radiusPx * scale,
    einsteinR: ev.radiusPx * scale * 1.15,
    tilt: ev.tilt + (p - 0.5) * 0.12,
    palette: ev.palette,
    capturePulse,
    captureWave,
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
  const maxR = einsteinR * 2.8;
  const d2 = dx * dx + dy * dy;
  if (d2 >= maxR * maxR || d2 < 1) {
    out.x = sx;
    out.y = sy;
    out.boost = 1;
    return false;
  }

  const d = Math.sqrt(d2);
  // Smooth falloff to zero at maxR so stars never pop at the boundary
  const edge = 1 - smoothstep(clamp01((d - einsteinR * 1.2) / (maxR - einsteinR * 1.2)));
  // Einstein deflection angle ~ (R_E^2 / d), clamped inside event horizon shadow
  const defl = Math.min(einsteinR * 0.62, ((einsteinR * einsteinR) / Math.max(d, einsteinR * 0.55)) * 0.42) * edge * strength;
  const invD = 1 / d;
  out.x = sx + dx * invD * defl;
  out.y = sy + dy * invD * defl;
  // Subtle gravitational magnification right near the Einstein ring
  out.boost = 1 + edge * strength * 0.55;
  return true;
}

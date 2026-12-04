import type { PhenomenonId } from "../data/phenomena";
import {
  SLOW_EVENT_STEP_SEC,
  capFrameDt,
  cinematicEnvelope,
  clamp01,
  createPauseableClock,
  easeInOutSine,
  getPauseableElapsedMs,
  isEventDrawable,
  lerpNum,
  reducedMotionEnvelope,
  setPauseableClockHidden,
  smootherstep,
  type PauseableClock,
  type ViewportRect,
} from "./rareEventsMath";
import {
  bakeAuroraSprites,
  bakeBolideSprites,
  bakeConvoySprites,
  bakeEclipseSprites,
  bakePulsarSprites,
  bakeSupernovaSprites,
  type AuroraSprites,
  type BolideSprites,
  type ConvoySprites,
  type EclipseSprites,
  type PulsarSprites,
  type RareEventSpritePack,
  type SupernovaSprites,
} from "./rareEventsSprites";

export type CanvasRareEventKind =
  | Exclude<PhenomenonId, "singularity_lens">
  | "supernova_remnant"
  | "eclipse_transit";

export interface RareCanvasEventSpec {
  id: number;
  kind: CanvasRareEventKind;
  durMs: number;
  startX: number; // 0..1 normalized viewport X
  startY: number; // 0..1 normalized viewport Y
  endX: number;
  endY: number;
  scale: number; // 0.85..1.2
  angle: number; // base tilt / flight angle
  dir: 1 | -1;
}

export interface RareEventScreenBounds {
  active: boolean;
  id: number;
  kind: CanvasRareEventKind | null;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  alpha: number;
  progress: number;
}

// Pre-allocated stardust particle ring buffer for splitting_bolide (28 particles x 6 floats = 0 GC allocs)
const MAX_DUST = 28;
const DUST_STRIDE = 6; // [x, y, vx, vy, age, maxAge]
const dustPool = new Float32Array(MAX_DUST * DUST_STRIDE);
let dustWriteIdx = 0;

// Deterministic small ember offsets for bolide quiet split (no runtime array creation)
const SHARD_ANG = new Float32Array([-0.24, 0.16, -0.09]);
const SHARD_SPD = new Float32Array([0.74, 0.56, 0.42]);
const SHARD_SZ = new Float32Array([0.72, 0.58, 0.48]);

interface ActiveCanvasEventState {
  spec: RareCanvasEventSpec;
  clock: PauseableClock;
  sprites: RareEventSpritePack | null;
  spritesEco: boolean;
  hovered: boolean;
  pulseAtMs: number;
  pulseCount: number;
  /** Throttled 18fps accumulator & interpolated wave/spin phases */
  slowAccum: number;
  prevTime: number;
  currTime: number;
  /** Bolide dust emitter timer & previous position in viewport px */
  dustTimer: number;
  lastHeadX: number;
  lastHeadY: number;
  hasLastHead: boolean;
  /** Current sampled screen bounds for interactive hitbox & culling */
  progress: number;
  alpha: number;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  /** Callback fired once when event completes naturally */
  onComplete?: (id: number) => void;
  completedNotified: boolean;
}

let active: ActiveCanvasEventState | null = null;
let lastEcoSky = false;

function clearDustPool(): void {
  dustPool.fill(0);
  dustWriteIdx = 0;
}

function spawnDustParticle(x: number, y: number, vx: number, vy: number, maxAge: number): void {
  const base = dustWriteIdx * DUST_STRIDE;
  dustPool[base] = x;
  dustPool[base + 1] = y;
  dustPool[base + 2] = vx;
  dustPool[base + 3] = vy;
  dustPool[base + 4] = 0.001; // > 0 marks alive
  dustPool[base + 5] = maxAge;
  dustWriteIdx = (dustWriteIdx + 1) % MAX_DUST;
}

function disposeActiveSprites(): void {
  if (active?.sprites) {
    active.sprites.dispose();
    active.sprites = null;
  }
}

function ensureSprites(st: ActiveCanvasEventState, ecoSky: boolean): RareEventSpritePack {
  if (st.sprites && st.spritesEco === ecoSky) return st.sprites;
  if (st.sprites) {
    st.sprites.dispose();
    st.sprites = null;
  }
  st.spritesEco = ecoSky;
  const k = st.spec.kind;
  if (k === "splitting_bolide") st.sprites = bakeBolideSprites(ecoSky);
  else if (k === "aurora_curtain") st.sprites = bakeAuroraSprites(ecoSky);
  else if (k === "freighter_convoy") st.sprites = bakeConvoySprites(ecoSky);
  else if (k === "resonant_pulsar") st.sprites = bakePulsarSprites(ecoSky);
  else if (k === "supernova_remnant") st.sprites = bakeSupernovaSprites(ecoSky);
  else st.sprites = bakeEclipseSprites(ecoSky);
  return st.sprites;
}

export function setActiveRareCanvasEvent(
  spec: RareCanvasEventSpec | null,
  opts?: { nowMs?: number; hidden?: boolean; onComplete?: (id: number) => void }
): void {
  disposeActiveSprites();
  clearDustPool();
  if (!spec) {
    active = null;
    return;
  }
  const now = opts?.nowMs ?? performance.now();
  active = {
    spec,
    clock: createPauseableClock(now, Boolean(opts?.hidden)),
    sprites: null,
    spritesEco: lastEcoSky,
    hovered: false,
    pulseAtMs: -99999,
    pulseCount: 0,
    slowAccum: 0,
    prevTime: 0,
    currTime: 0,
    dustTimer: 0,
    lastHeadX: 0,
    lastHeadY: 0,
    hasLastHead: false,
    progress: 0,
    alpha: 0,
    cx: 0,
    cy: 0,
    halfW: 80,
    halfH: 60,
    onComplete: opts?.onComplete,
    completedNotified: false,
  };
}

export function getActiveRareCanvasEventKind(): CanvasRareEventKind | null {
  return active ? active.spec.kind : null;
}

export function getActiveRareCanvasEventId(): number {
  return active ? active.spec.id : 0;
}

export function setRareCanvasEventHidden(hidden: boolean, nowMs = performance.now()): void {
  if (!active) return;
  setPauseableClockHidden(active.clock, hidden, nowMs);
}

export function setRareCanvasEventHover(id: number, hovered: boolean): void {
  if (active && active.spec.id === id) {
    active.hovered = hovered;
  }
}

export function pulseRareCanvasEvent(id: number, nowMs = performance.now()): void {
  if (active && active.spec.id === id) {
    active.pulseAtMs = nowMs;
    active.pulseCount++;
  }
}

export function getRareCanvasEventBounds(out: RareEventScreenBounds): boolean {
  if (!active || active.alpha < 0.01) {
    out.active = false;
    out.id = 0;
    out.kind = null;
    out.alpha = 0;
    return false;
  }
  out.active = true;
  out.id = active.spec.id;
  out.kind = active.spec.kind;
  out.cx = active.cx;
  out.cy = active.cy;
  out.halfW = active.halfW;
  out.halfH = active.halfH;
  out.alpha = active.alpha;
  out.progress = active.progress;
  return true;
}

export function hitTestRareCanvasEvent(px: number, py: number): boolean {
  if (!active || active.alpha < 0.04) return false;
  const hw = Math.max(46, active.halfW);
  const hh = Math.max(42, active.halfH);
  return Math.abs(px - active.cx) <= hw && Math.abs(py - active.cy) <= hh;
}

let rareInteractHandler: ((id: number, clientX: number, clientY: number) => void) | null = null;

export function setRareCanvasEventInteractHandler(
  handler: ((id: number, clientX: number, clientY: number) => void) | null
): void {
  rareInteractHandler = handler;
}

export function triggerRareCanvasEventInteraction(clientX: number, clientY: number): boolean {
  if (!active || !rareInteractHandler || active.alpha < 0.04) return false;
  if (!hitTestRareCanvasEvent(clientX, clientY)) return false;
  rareInteractHandler(active.spec.id, clientX, clientY);
  return true;
}

/**
 * Updates the active rare cosmic event inside SpaceCanvas's single rAF loop.
 * Caps dt <= 50ms, pauses completely when hidden, updates slow events at ~18 fps.
 */
export function updateRareCanvasEvent(
  rawDtSec: number,
  nowMs: number,
  reduced: boolean,
  progressOverride?: number | null
): void {
  if (!active) return;
  const dt = capFrameDt(rawDtSec);
  const spec = active.spec;

  let p: number;
  if (typeof progressOverride === "number") {
    p = clamp01(progressOverride);
  } else {
    const elapsed = getPauseableElapsedMs(active.clock, nowMs);
    if (elapsed >= spec.durMs) {
      const doneId = spec.id;
      const cb = active.onComplete;
      const already = active.completedNotified;
      active.completedNotified = true;
      setActiveRareCanvasEvent(null);
      if (!already && cb) cb(doneId);
      return;
    }
    p = clamp01(elapsed / spec.durMs);
  }

  active.progress = p;
  if (reduced) {
    active.alpha = reducedMotionEnvelope(p);
  } else if (spec.kind === "splitting_bolide") {
    active.alpha = cinematicEnvelope(p, 0.09, 0.2, 0.66, 0.16);
  } else if (spec.kind === "supernova_remnant") {
    active.alpha = cinematicEnvelope(p, 0.14, 0.3, 0.64, 0.12);
  } else if (spec.kind === "eclipse_transit") {
    active.alpha = cinematicEnvelope(p, 0.1, 0.22, 0.72, 0.14);
  } else {
    active.alpha = cinematicEnvelope(p, 0.1, 0.24, 0.68, 0.14);
  }

  // Advance slow-event 18fps logical clock (interpolated smoothly in draw)
  if (!reduced && active.clock.hiddenAtMs === null) {
    active.slowAccum += dt;
    while (active.slowAccum >= SLOW_EVENT_STEP_SEC) {
      active.slowAccum -= SLOW_EVENT_STEP_SEC;
      active.prevTime = active.currTime;
      active.currTime += SLOW_EVENT_STEP_SEC;
    }
  }

  // Update pre-allocated stardust particle ring buffer for bolide (zero allocations)
  if (spec.kind === "splitting_bolide" && !reduced) {
    for (let i = 0; i < MAX_DUST; i++) {
      const base = i * DUST_STRIDE;
      const age = dustPool[base + 4];
      if (age <= 0) continue;
      const nextAge = age + dt;
      if (nextAge >= dustPool[base + 5]) {
        dustPool[base + 4] = 0;
        continue;
      }
      dustPool[base] += dustPool[base + 2] * dt;
      dustPool[base + 1] += dustPool[base + 3] * dt;
      // Gentle cosmic drag
      const drag = 1 - dt * 0.65;
      dustPool[base + 2] *= drag;
      dustPool[base + 3] *= drag;
      dustPool[base + 4] = nextAge;
    }
  }
}

/* =========================================================================
 * Per-Event Draw Routines (Strictly drawImage + transform + globalAlpha)
 * Zero createRadialGradient, zero string concat, zero shadowBlur, zero allocs
 * ========================================================================= */

function getPulseBoost(st: ActiveCanvasEventState, nowMs: number): number {
  const el = nowMs - st.pulseAtMs;
  if (el < 0 || el >= 1350) return 0;
  const k = el / 1350;
  return (1 - k) * (1 - k);
}

function drawBolide(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: BolideSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  reduced: boolean,
  pulse: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.15, Math.max(0.72, Math.min(vr.w, vr.h) / 680));

  // Graceful gently curved flight path from start -> end over [0.06 .. 0.72]
  const flightT = reduced ? 0.45 : easeInOutSine(clamp01((p - 0.05) / 0.68));
  const sx = vr.x + vr.w * spec.startX;
  const sy = vr.y + vr.h * spec.startY;
  const ex = vr.x + vr.w * spec.endX;
  const ey = vr.y + vr.h * spec.endY;
  const bowY = -vr.h * 0.045 * Math.sin(flightT * Math.PI);

  const px = parX * 14;
  const py = parY * 10;
  const hx = lerpNum(sx, ex, flightT) + px;
  const hy = lerpNum(sy, ey, flightT) + bowY + py;

  // Compute flight tangent angle cleanly
  const dx = ex - sx;
  const dy = ey - sy;
  const ang = Math.atan2(dy, dx);

  st.cx = hx;
  st.cy = hy;
  st.halfW = 120 * sc;
  st.halfH = 68 * sc;

  if (!isEventDrawable(st.alpha, hx, hy, st.halfW + 90, st.halfH + 90, vr)) return;

  // Emit gentle drifting stardust motes into ring buffer during active glide
  if (!reduced && p > 0.1 && p < 0.68) {
    if (st.hasLastHead) {
      const dist = Math.hypot(hx - st.lastHeadX, hy - st.lastHeadY);
      if (dist > 14) {
        const vx = (hx - st.lastHeadX) * 0.18;
        const vy = (hy - st.lastHeadY) * 0.18 + 3.5;
        spawnDustParticle(hx - Math.cos(ang) * 14 * sc, hy - Math.sin(ang) * 14 * sc, vx, vy, 2.8);
        st.lastHeadX = hx;
        st.lastHeadY = hy;
      }
    } else {
      st.lastHeadX = hx;
      st.lastHeadY = hy;
      st.hasLastHead = true;
    }
  }

  // Head fades smoothly after p > 0.62 while dust trail & omen afterglow linger to p = 1
  const headEnv = reduced
    ? st.alpha
    : smootherstep(0.06, 0.18, p) * (1 - smootherstep(0.58, 0.82, p));
  const omenEnv = smootherstep(0, 0.12, p) * (1 - smootherstep(0.14, 0.34, p));
  const afterglowEnv = smootherstep(0.45, 0.65, p) * (1 - smootherstep(0.72, 1, p));

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // 1. Pre-entry faint omen glimmer at entry point
  if (omenEnv > 0.01) {
    const os = (92 * sc) | 0;
    const oh = (os * 0.5) | 0;
    ctx.globalAlpha = omenEnv * 0.58;
    ctx.drawImage(sprites.omenHalo, ((sx + px) | 0) - oh, ((sy + py) | 0) - oh, os, os);
  }

  // 2. Lingering warm stardust wake particles (zero allocations, integer coords)
  if (!reduced) {
    for (let i = 0; i < MAX_DUST; i++) {
      const base = i * DUST_STRIDE;
      const age = dustPool[base + 4];
      if (age <= 0) continue;
      const k = age / dustPool[base + 5];
      const a = Math.sin(k * Math.PI) * (1 - k) * 0.62 * Math.max(st.alpha, afterglowEnv);
      if (a < 0.01) continue;
      const sz = ((10 + (1 - k) * 10) * sc) | 0;
      const hsz = (sz * 0.5) | 0;
      ctx.globalAlpha = a;
      ctx.drawImage(sprites.ember, (dustPool[base] | 0) - hsz, (dustPool[base + 1] | 0) - hsz, sz, sz);
    }
  }

  // 3. Soft warm dust afterglow near fragmentation zone
  if (afterglowEnv > 0.01) {
    const ax = lerpNum(sx, ex, 0.66) + px;
    const ay = lerpNum(sy, ey, 0.66) + py;
    const as = (138 * sc) | 0;
    const ah = (as * 0.5) | 0;
    ctx.globalAlpha = afterglowEnv * 0.32;
    ctx.drawImage(sprites.omenHalo, (ax | 0) - ah, (ay | 0) - ah, as, as);
  }

  // 4. Dual tails (distinct curvature: straight blue ion tail + curved golden dust tail) & coma
  if (headEnv > 0.01) {
    const hoverGain = st.hovered ? 1.12 : 1;
    const glowGain = Math.min(1, headEnv * (0.94 + pulse * 0.25) * hoverGain);

    // 4a. Curved warm golden-amber dust tail
    ctx.save();
    ctx.translate(hx | 0, hy | 0);
    ctx.rotate(ang - 0.07);
    const dw = (210 * sc) | 0;
    const dh = (64 * sc) | 0;
    ctx.globalAlpha = glowGain * 0.78;
    ctx.drawImage(sprites.dustTail, -dw + ((6 * sc) | 0), -((dh * 0.3) | 0), dw, dh);
    ctx.restore();

    // 4b. Straight pale-blue ion tail (distinct anti-solar angle)
    ctx.save();
    ctx.translate(hx | 0, hy | 0);
    ctx.rotate(ang + 0.12);
    const iw = (196 * sc) | 0;
    const ih = (26 * sc) | 0;
    ctx.globalAlpha = glowGain * 0.82;
    ctx.drawImage(sprites.ionTail, -iw + ((4 * sc) | 0), -((ih * 0.5) | 0), iw, ih);
    ctx.restore();

    // 4c. Layered luminous coma & optical cross
    const cs = (68 * sc * (1 + pulse * 0.22)) | 0;
    const ch = (cs * 0.5) | 0;
    ctx.globalAlpha = glowGain;
    ctx.drawImage(sprites.coma, (hx | 0) - ch, (hy | 0) - ch, cs, cs);
  }

  // 5. Quiet fragmentation shards (gentle drift, no sudden flash) over [0.46 .. 0.80]
  if (!reduced && p > 0.44 && p < 0.84) {
    const sp = clamp01((p - 0.44) / 0.36);
    const sEnv = Math.sin(sp * Math.PI) * (1 - sp * 0.35);
    if (sEnv > 0.01) {
      const splitX = lerpNum(sx, ex, 0.58) + px;
      const splitY = lerpNum(sy, ey, 0.58) + py;
      for (let i = 0; i < 3; i++) {
        const sa = ang + SHARD_ANG[i];
        const dist = (12 + sp * 68 * SHARD_SPD[i]) * sc;
        const fx = splitX + Math.cos(sa) * dist;
        const fy = splitY + Math.sin(sa) * dist + sp * sp * 14 * sc;
        const es = (28 * SHARD_SZ[i] * sc) | 0;
        const eh = (es * 0.5) | 0;
        ctx.globalAlpha = sEnv * 0.72;
        ctx.drawImage(sprites.ember, (fx | 0) - eh, (fy | 0) - eh, es, es);
      }
    }
  }

  ctx.restore();
}

function drawAurora(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: AuroraSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  ecoSky: boolean,
  reduced: boolean,
  pulse: number
): void {
  const spec = st.spec;
  const u = Math.min(vr.w, vr.h);
  const totalW = Math.round(clamp01(spec.scale * 0.52) * vr.w * 0.88 + u * 0.14);
  const totalH = Math.round(totalW * 0.36);
  const cx = vr.x + vr.w * lerpNum(spec.startX, spec.endX, reduced ? 0.5 : st.progress);
  const cy = vr.y + vr.h * lerpNum(spec.startY, spec.endY, reduced ? 0.5 : st.progress);

  st.cx = cx + parX * 13;
  st.cy = cy + parY * 9;
  st.halfW = totalW * 0.48;
  st.halfH = totalH * 0.48;

  if (!isEventDrawable(st.alpha, st.cx, st.cy, st.halfW + 40, st.halfH + 40, vr)) return;

  // Smoothly interpolate 18fps wave clock
  const frac = clamp01(st.slowAccum / SLOW_EVENT_STEP_SEC);
  const waveT = reduced ? 0.8 : lerpNum(st.prevTime, st.currTime, frac);
  const slices = ecoSky ? 8 : 11;
  const hoverGain = st.hovered ? 1.12 : 1;
  const baseA = st.alpha * (0.86 + pulse * 0.22) * hoverGain;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // Helper to draw a pre-baked curtain sheet as undulating vertical strips (0 gradients, 0 CSS skewX)
  const drawCurtainSheet = (
    tex: HTMLCanvasElement,
    parMult: number,
    yOffFrac: number,
    hScale: number,
    phaseShift: number,
    waveAmp: number,
    layerAlpha: number
  ) => {
    const a = baseA * layerAlpha;
    if (a < 0.01) return;
    const lx = cx + parX * parMult - totalW * 0.5;
    const ly = cy + parY * (parMult * 0.72) - totalH * 0.5 + totalH * yOffFrac;
    const dh = Math.round(totalH * hScale);
    const sw = tex.width / slices;
    const dw = Math.ceil(totalW / slices) + 1;
    ctx.globalAlpha = Math.min(1, a);
    for (let i = 0; i < slices; i++) {
      const k = i / (slices - 1);
      const arch = Math.sin(k * Math.PI);
      const ripple = Math.sin(waveT * 0.55 + k * 4.2 + phaseShift) * waveAmp * arch;
      const swayY = Math.cos(waveT * 0.36 + k * 2.9 + phaseShift) * (waveAmp * 0.48);
      const dx = (lx + i * (totalW / slices) + ripple * 0.35) | 0;
      const dy = (ly - arch * totalH * 0.14 + swayY) | 0;
      const shMod = (dh * (0.86 + 0.22 * arch + 0.06 * Math.sin(waveT * 0.7 + i))) | 0;
      ctx.drawImage(tex, i * sw, 0, sw, tex.height, dx, dy, dw, shMod);
    }
  };

  // Back-to-front depth layering: upper amethyst crown -> mid cyan veil -> front emerald curtain
  drawCurtainSheet(sprites.curtainHigh, 8, -0.18, 0.82, 2.2, 8, 0.62);
  drawCurtainSheet(sprites.curtainMid, 12, -0.04, 0.94, 1.1, 12, 0.76);
  drawCurtainSheet(sprites.curtainLow, 16, 0.06, 1.02, 0.0, 15, 0.88);

  ctx.restore();
}

function drawConvoy(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: ConvoySprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  reduced: boolean,
  pulse: number,
  nowMs: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.12, Math.max(0.75, Math.min(vr.w, vr.h) / 690));
  const moveT = reduced ? 0.48 : p;

  const baseX = vr.x + vr.w * lerpNum(spec.startX, spec.endX, moveT);
  const baseY = vr.y + vr.h * lerpNum(spec.startY, spec.endY, moveT);
  const dir = spec.dir;

  st.cx = baseX + parX * 14;
  st.cy = baseY + parY * 10;
  st.halfW = 104 * sc;
  st.halfH = 44 * sc;

  if (!isEventDrawable(st.alpha, st.cx, st.cy, st.halfW + 60, st.halfH + 40, vr)) return;

  const frac = clamp01(st.slowAccum / SLOW_EVENT_STEP_SEC);
  const t = reduced ? 0.5 : lerpNum(st.prevTime, st.currTime, frac);
  // Calm slow 0.38 Hz breathing beacons (zero harsh strobing!)
  const breatheA = 0.36 + 0.36 * (0.5 + 0.5 * Math.sin(t * 2.4));
  const breatheB = 0.34 + 0.34 * (0.5 + 0.5 * Math.sin(t * 2.1 + 1.8));
  const morseWave = pulse > 0.01 ? 0.5 + 0.5 * Math.sin((nowMs - st.pulseAtMs) * 0.018) : 0;

  const drawVessel = (
    hull: HTMLCanvasElement,
    ox: number,
    oy: number,
    parMult: number,
    vesselScale: number,
    wakeScale: number,
    depthAlpha: number,
    beaconBreath: number
  ) => {
    const vx = (baseX + ox * dir * sc + parX * parMult) | 0;
    const vy = (baseY + oy * sc + parY * (parMult * 0.72)) | 0;
    const hw = (hull.width * vesselScale * sc) | 0;
    const hh = (hull.height * vesselScale * sc) | 0;

    ctx.save();
    ctx.translate(vx, vy);
    if (dir < 0) ctx.scale(-1, 1);

    // Ion engine wake behind stern (additive)
    const ww = (sprites.ionWake.width * wakeScale * sc) | 0;
    const wh = (sprites.ionWake.height * wakeScale * sc) | 0;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = st.alpha * depthAlpha * (0.62 + pulse * 0.24);
    ctx.drawImage(sprites.ionWake, -((hw * 0.38) | 0) - ww, -((wh * 0.44) | 0), ww, wh);

    // Pre-rendered armored hull + warm cabin windows
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = st.alpha * depthAlpha;
    ctx.drawImage(hull, -((hw * 0.5) | 0), -((hh * 0.5) | 0), hw, hh);

    // Gentle breathing bow & stern navigation lights + Morse salute on capture/click
    ctx.globalCompositeOperation = "lighter";
    const bs = (18 * vesselScale * sc) | 0;
    const bh = (bs * 0.5) | 0;
    ctx.globalAlpha = Math.min(1, st.alpha * depthAlpha * (beaconBreath + pulse * morseWave * 0.5));
    ctx.drawImage(sprites.beaconAmber, ((hw * 0.4) | 0) - bh, -bh, bs, bs);
    ctx.globalAlpha = Math.min(1, st.alpha * depthAlpha * (0.42 + pulse * 0.26));
    ctx.drawImage(sprites.beaconTeal, -((hw * 0.36) | 0) - bh, -((hh * 0.1) | 0) - bh, bs, bs);

    ctx.restore();
  };

  // Back-to-front parallax depth: distant escort -> mid lead freighter -> closer escort
  drawVessel(sprites.escortFar, -54, -22, 9, 0.92, 0.55, 0.72, breatheB);
  drawVessel(sprites.leadShip, 0, 0, 14, 1.0, 0.92, 0.94, breatheA);
  drawVessel(sprites.escortNear, -42, 24, 18, 0.95, 0.68, 0.84, breatheB);
}

function drawPulsar(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: PulsarSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  reduced: boolean,
  pulse: number
): void {
  const spec = st.spec;
  const sc = spec.scale * Math.min(1.14, Math.max(0.74, Math.min(vr.w, vr.h) / 680));
  const cx = vr.x + vr.w * lerpNum(spec.startX, spec.endX, reduced ? 0.5 : st.progress) + parX * 11;
  const cy = vr.y + vr.h * lerpNum(spec.startY, spec.endY, reduced ? 0.5 : st.progress) + parY * 8;

  st.cx = cx;
  st.cy = cy;
  st.halfW = 92 * sc;
  st.halfH = 92 * sc;

  if (!isEventDrawable(st.alpha, cx, cy, st.halfW + 40, st.halfH + 40, vr)) return;

  const frac = clamp01(st.slowAccum / SLOW_EVENT_STEP_SEC);
  const t = reduced ? 0 : lerpNum(st.prevTime, st.currTime, frac);
  const hoverGain = st.hovered ? 1.14 : 1;
  const baseA = st.alpha * hoverGain;

  ctx.save();
  ctx.translate(cx | 0, cy | 0);
  ctx.globalCompositeOperation = "lighter";

  // 1. Two serene expanding concentric synchrotron rings (pre-baked, zero ctx.arc!)
  for (let k = 0; k < 2; k++) {
    const phase = reduced ? 0.35 + k * 0.32 : (t * 0.24 + k * 0.5) % 1;
    const env = Math.sin(phase * Math.PI);
    const a = baseA * env * (0.34 + pulse * 0.28);
    if (a < 0.01) continue;
    const rs = ((52 + phase * 116) * sc) | 0;
    const rh = (rs * 0.5) | 0;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(sprites.ring, -rh, -rh, rs, rs);
  }

  // 2. Smooth collimated relativistic twin lighthouse beam sweep (serene ~12s rotation)
  ctx.save();
  ctx.rotate(spec.angle + t * 0.52);
  const bw = (228 * sc * (1 + pulse * 0.14)) | 0;
  const bh = (62 * sc) | 0;
  ctx.globalAlpha = Math.min(1, baseA * (0.76 + pulse * 0.22));
  ctx.drawImage(sprites.beamFan, -((bw * 0.5) | 0), -((bh * 0.5) | 0), bw, bh);
  ctx.restore();

  // 3. Crystalline neutron core + optical cross diffraction
  const breathe = reduced ? 1 : 0.94 + 0.06 * Math.sin(t * 1.9);
  const cs = (88 * sc * breathe * (1 + pulse * 0.18)) | 0;
  const ch = (cs * 0.5) | 0;
  ctx.globalAlpha = Math.min(1, baseA * (0.94 + pulse * 0.2));
  ctx.drawImage(sprites.core, -ch, -ch, cs, cs);

  ctx.restore();
}

function drawSupernova(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: SupernovaSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  reduced: boolean
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.15, Math.max(0.75, Math.min(vr.w, vr.h) / 680));
  const cx = vr.x + vr.w * spec.startX + parX * 9;
  const cy = vr.y + vr.h * spec.startY + parY * 7;

  const grow = reduced ? 0.45 : easeInOutSine(p);
  const outerSz = ((112 + grow * 96) * sc) | 0;
  st.cx = cx;
  st.cy = cy;
  st.halfW = outerSz * 0.5;
  st.halfH = outerSz * 0.5;

  if (!isEventDrawable(st.alpha, cx, cy, st.halfW + 30, st.halfH + 30, vr)) return;

  const frac = clamp01(st.slowAccum / SLOW_EVENT_STEP_SEC);
  const t = reduced ? 0 : lerpNum(st.prevTime, st.currTime, frac);

  ctx.save();
  ctx.translate(cx | 0, cy | 0);
  ctx.globalCompositeOperation = "lighter";

  // 1. Ultra-faint spherical expanding shockwave ring
  const swSz = ((126 + grow * 124) * sc) | 0;
  const swH = (swSz * 0.5) | 0;
  ctx.globalAlpha = st.alpha * 0.44 * (1 - p * 0.35);
  ctx.drawImage(sprites.shockwave, -swH, -swH, swSz, swSz);

  // 2. Outer ionized pale-cyan/indigo shell
  ctx.save();
  ctx.rotate(spec.angle + t * 0.015);
  const oh = (outerSz * 0.5) | 0;
  ctx.globalAlpha = st.alpha * 0.72;
  ctx.drawImage(sprites.outerShell, -oh, -oh, outerSz, outerSz);
  ctx.restore();

  // 3. Inner warm rose-amber filament ejecta shell
  ctx.save();
  ctx.rotate(-spec.angle - t * 0.012);
  const inSz = ((82 + grow * 74) * sc) | 0;
  const ih = (inSz * 0.5) | 0;
  ctx.globalAlpha = st.alpha * 0.68;
  ctx.drawImage(sprites.innerShell, -ih, -ih, inSz, inSz);
  ctx.restore();

  // 4. Quiet remnant white-dwarf ember at core
  const cSz = (38 * sc) | 0;
  const ch = (cSz * 0.5) | 0;
  ctx.globalAlpha = st.alpha * (0.78 + 0.14 * Math.sin(t * 1.4));
  ctx.drawImage(sprites.remnantCore, -ch, -ch, cSz, cSz);

  ctx.restore();
}

function drawEclipse(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: EclipseSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  reduced: boolean
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.14, Math.max(0.75, Math.min(vr.w, vr.h) / 680));
  const starX = vr.x + vr.w * spec.startX + parX * 8;
  const starY = vr.y + vr.h * spec.startY + parY * 6;

  const starSz = (124 * sc) | 0;
  const starH = (starSz * 0.5) | 0;
  st.cx = starX;
  st.cy = starY;
  st.halfW = starH;
  st.halfH = starH;

  if (!isEventDrawable(st.alpha, starX, starY, starH + 24, starH + 24, vr)) return;

  // Exoplanet silhouette glides calmly across the host star face
  const transitT = reduced ? 0.42 : easeInOutSine(p);
  const span = 58 * sc;
  const dx = lerpNum(-span, span, transitT) * spec.dir;
  const dy = Math.sin((transitT - 0.5) * 1.1) * 7 * sc;
  const occX = starX + dx + parX * 3;
  const occY = starY + dy + parY * 2;

  const starR = starSz * 0.155;
  const dist = Math.hypot(occX - starX, occY - starY);

  // Edge-diffraction diamond-ring blooms gently when exoplanet limb kisses host star limb
  const limbProx = Math.max(0, 1 - Math.abs(dist - starR * 1.15) / (starR * 1.05));
  const diffAlpha = st.alpha * limbProx * limbProx * 0.85;

  ctx.save();
  // 1. Host star + soft golden corona
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = st.alpha * 0.86;
  ctx.drawImage(sprites.hostStar, (starX | 0) - starH, (starY | 0) - starH, starSz, starSz);

  // 2. Dark velvety exoplanet occluder silhouette (normal composite)
  ctx.globalCompositeOperation = "source-over";
  const occSz = (46 * sc) | 0;
  const occH = (occSz * 0.5) | 0;
  ctx.globalAlpha = st.alpha * 0.96;
  ctx.drawImage(sprites.occluder, (occX | 0) - occH, (occY | 0) - occH, occSz, occSz);

  // 3. Edge diffraction diamond-ring glow at grazing contact angle
  if (diffAlpha > 0.01) {
    const contactAng = Math.atan2(starY - occY, starX - occX);
    ctx.save();
    ctx.translate(starX | 0, starY | 0);
    ctx.rotate(contactAng);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = diffAlpha;
    ctx.drawImage(sprites.diffractionCrescent, -starH, -starH, starSz, starSz);
    ctx.restore();
  }
  ctx.restore();
}

export function drawRareCanvasEvent(
  ctx: CanvasRenderingContext2D,
  vr: ViewportRect,
  parX: number,
  parY: number,
  ecoSky: boolean,
  reduced: boolean,
  nowMs: number
): void {
  lastEcoSky = ecoSky;
  if (!active || active.alpha < 0.01) return;
  const sprites = ensureSprites(active, ecoSky);
  const pulse = getPulseBoost(active, nowMs);

  switch (sprites.kind) {
    case "splitting_bolide":
      drawBolide(ctx, active, sprites, vr, parX, parY, reduced, pulse);
      break;
    case "aurora_curtain":
      drawAurora(ctx, active, sprites, vr, parX, parY, ecoSky, reduced, pulse);
      break;
    case "freighter_convoy":
      drawConvoy(ctx, active, sprites, vr, parX, parY, reduced, pulse, nowMs);
      break;
    case "resonant_pulsar":
      drawPulsar(ctx, active, sprites, vr, parX, parY, reduced, pulse);
      break;
    case "supernova_remnant":
      drawSupernova(ctx, active, sprites, vr, parX, parY, reduced);
      break;
    case "eclipse_transit":
      drawEclipse(ctx, active, sprites, vr, parX, parY, reduced);
      break;
  }
}

export function createDefaultSpecForKind(
  id: number,
  kind: CanvasRareEventKind,
  rand = Math.random
): RareCanvasEventSpec {
  const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
  if (kind === "splitting_bolide") {
    return {
      id,
      kind,
      durMs: Math.round((13.5 + rand() * 3.0) * 1000),
      startX: dir > 0 ? 0.16 + rand() * 0.14 : 0.7 + rand() * 0.14,
      startY: 0.13 + rand() * 0.08,
      endX: dir > 0 ? 0.72 + rand() * 0.14 : 0.16 + rand() * 0.14,
      endY: 0.24 + rand() * 0.12,
      scale: 0.94 + rand() * 0.16,
      angle: 0,
      dir,
    };
  }
  if (kind === "aurora_curtain") {
    const x0 = 0.28 + rand() * 0.44;
    return {
      id,
      kind,
      durMs: Math.round((20 + rand() * 5) * 1000),
      startX: x0,
      startY: 0.18 + rand() * 0.08,
      endX: x0 + dir * 0.05,
      endY: 0.18 + rand() * 0.08,
      scale: 0.94 + rand() * 0.14,
      angle: 0,
      dir,
    };
  }
  if (kind === "freighter_convoy") {
    const y0 = 0.16 + rand() * 0.11;
    return {
      id,
      kind,
      durMs: Math.round((21 + rand() * 5) * 1000),
      startX: dir > 0 ? 0.14 : 0.86,
      startY: y0,
      endX: dir > 0 ? 0.86 : 0.14,
      endY: y0 + (rand() - 0.5) * 0.04,
      scale: 0.96 + rand() * 0.14,
      angle: 0,
      dir,
    };
  }
  if (kind === "resonant_pulsar") {
    const x0 = 0.24 + rand() * 0.52;
    const y0 = 0.16 + rand() * 0.11;
    return {
      id,
      kind,
      durMs: Math.round((18 + rand() * 4) * 1000),
      startX: x0,
      startY: y0,
      endX: x0 + dir * 0.03,
      endY: y0 - 0.015,
      scale: 0.96 + rand() * 0.14,
      angle: (rand() - 0.5) * 1.2,
      dir,
    };
  }
  if (kind === "supernova_remnant") {
    const x0 = 0.26 + rand() * 0.48;
    const y0 = 0.16 + rand() * 0.11;
    return {
      id,
      kind,
      durMs: Math.round((23 + rand() * 4) * 1000),
      startX: x0,
      startY: y0,
      endX: x0,
      endY: y0,
      scale: 0.98 + rand() * 0.14,
      angle: rand() * Math.PI * 2,
      dir,
    };
  }
  // eclipse_transit
  const ex0 = 0.26 + rand() * 0.48;
  const ey0 = 0.16 + rand() * 0.11;
  return {
    id,
    kind,
    durMs: Math.round((21 + rand() * 4) * 1000),
    startX: ex0,
    startY: ey0,
    endX: ex0,
    endY: ey0,
    scale: 0.98 + rand() * 0.14,
    angle: 0,
    dir,
  };
}

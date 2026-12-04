import type { PhenomenonId } from "../data/phenomena";
import {
  FIXED_LOGIC_STEP_SEC,
  SLOW_EVENT_STEP_SEC,
  calmOsc01,
  cinematicEnvelope,
  clamp01,
  createDtSmoother,
  createPauseableClock,
  createRareStarPerturb,
  easeInOutSine,
  getPauseableElapsedMs,
  isEventDrawable,
  lerpNum,
  reducedMotionEnvelope,
  resetDtSmoother,
  setPauseableClockHidden,
  smootherstep,
  stepDtSmoother,
  type DtSmoother,
  type PauseableClock,
  type RareStarPerturb,
  type ViewportRect,
} from "./rareEventsMath";
import { pickMip, type MipPyramid } from "./rareEventsNoise";
import {
  acquireRareEventSprites,
  disposeAllRareEventSprites,
  scheduleIdlePrebake,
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

// Pre-allocated stardust particle ring buffer for splitting_bolide (32 particles x 8 floats = 0 GC allocs)
// Layout: [prevX, prevY, x, y, vx, vy, age, maxAge]
const MAX_DUST = 32;
const DUST_STRIDE = 8;
const dustPool = new Float32Array(MAX_DUST * DUST_STRIDE);
let dustWriteIdx = 0;

// Deterministic small ember offsets for bolide quiet split (zero runtime allocations)
const SHARD_ANG = new Float32Array([-0.24, 0.16, -0.09, 0.27]);
const SHARD_SPD = new Float32Array([0.74, 0.56, 0.42, 0.34]);
const SHARD_SZ = new Float32Array([0.74, 0.58, 0.46, 0.38]);

// Pre-allocated aurora 5-curtain descriptor tables (no objects allocated per frame)
const AURORA_CURTAIN_COUNT = 5;
const AURORA_TEX_IDX = new Uint8Array([2, 1, 1, 0, 0]); // 0=A(emerald), 1=B(cyan), 2=C(amethyst)
const AURORA_PAR = new Float32Array([7, 10, 13, 16, 19]);
const AURORA_YOFF = new Float32Array([-0.22, -0.11, -0.02, 0.05, 0.12]);
const AURORA_HSCALE = new Float32Array([0.76, 0.88, 0.96, 1.02, 0.92]);
const AURORA_PHASE = new Float32Array([2.6, 1.7, 0.9, 0.0, 3.8]);
const AURORA_SCROLL = new Float32Array([-0.011, 0.014, -0.017, 0.021, 0.015]);
const AURORA_WAVE_AMP = new Float32Array([6.5, 9.0, 11.5, 13.5, 10.5]);
const AURORA_ALPHA = new Float32Array([0.48, 0.58, 0.68, 0.78, 0.54]);

interface ActiveCanvasEventState {
  spec: RareCanvasEventSpec;
  clock: PauseableClock;
  dtSmoother: DtSmoother;
  sprites: RareEventSpritePack | null;
  spritesEco: boolean;
  spritesDpr: number;
  hovered: boolean;
  pulseAtMs: number;
  pulseCount: number;
  /** 30Hz fixed-timestep accumulator + interpolated simulation clock */
  logicAccum: number;
  prevSimTime: number;
  currSimTime: number;
  /** 20Hz slow-varying phase clock for gentle nebulae / aurora / corona drift */
  slowAccum: number;
  prevSlowTime: number;
  currSlowTime: number;
  /** Previous & current normalized progress for smooth high-Hz interpolation */
  prevProgress: number;
  currProgress: number;
  /** Bolide dust emitter previous head coords */
  lastHeadX: number;
  lastHeadY: number;
  hasLastHead: boolean;
  /** Sampled screen bounds for interactive hitbox, culling, and starfield perturbation */
  progress: number;
  alpha: number;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  starPerturb: RareStarPerturb;
  onComplete?: (id: number) => void;
  completedNotified: boolean;
}

let active: ActiveCanvasEventState | null = null;
let lastEcoSky = false;
let lastDpr = 1;

function clearDustPool(): void {
  dustPool.fill(0);
  dustWriteIdx = 0;
}

function spawnDustParticle(x: number, y: number, vx: number, vy: number, maxAge: number): void {
  const base = dustWriteIdx * DUST_STRIDE;
  dustPool[base] = x;
  dustPool[base + 1] = y;
  dustPool[base + 2] = x;
  dustPool[base + 3] = y;
  dustPool[base + 4] = vx;
  dustPool[base + 5] = vy;
  dustPool[base + 6] = 0.001; // > 0 marks alive
  dustPool[base + 7] = maxAge;
  dustWriteIdx = (dustWriteIdx + 1) % MAX_DUST;
}

function ensureSprites(
  st: ActiveCanvasEventState,
  dpr: number,
  ecoSky: boolean,
  forceSync: boolean
): RareEventSpritePack {
  const dprChanged = (dpr >= 1.5) !== (st.spritesDpr >= 1.5);
  if (!st.sprites || st.spritesEco !== ecoSky || dprChanged) {
    st.spritesEco = ecoSky;
    st.spritesDpr = dpr;
    st.sprites = acquireRareEventSprites(st.spec.kind, dpr, ecoSky);
  }
  if (!st.sprites.ready) {
    if (forceSync) {
      st.sprites.finishSync();
    } else {
      // Strict <= 4.5ms per-frame chunk budget so cold first-spawn NEVER causes a >16ms frame
      st.sprites.stepBake(4.5);
    }
  }
  return st.sprites;
}

export function prebakeRareCanvasEventIdle(kind: CanvasRareEventKind, dpr = lastDpr, ecoSky = lastEcoSky): void {
  scheduleIdlePrebake(kind, dpr, ecoSky);
}

export function setActiveRareCanvasEvent(
  spec: RareCanvasEventSpec | null,
  opts?: { nowMs?: number; hidden?: boolean; onComplete?: (id: number) => void }
): void {
  clearDustPool();
  if (!spec) {
    active = null;
    // Release offscreen sprite packs so idle memory returns strictly to 0 canvases / 0 KB
    disposeAllRareEventSprites();
    return;
  }
  const now = opts?.nowMs ?? performance.now();
  // Kick off incremental idle prebake immediately so layers are ready without frame spikes
  const pack = acquireRareEventSprites(spec.kind, lastDpr, lastEcoSky);
  if (!pack.ready) {
    scheduleIdlePrebake(spec.kind, lastDpr, lastEcoSky);
  }
  active = {
    spec,
    clock: createPauseableClock(now, Boolean(opts?.hidden)),
    dtSmoother: createDtSmoother(1 / 60),
    sprites: pack,
    spritesEco: lastEcoSky,
    spritesDpr: lastDpr,
    hovered: false,
    pulseAtMs: -99999,
    pulseCount: 0,
    logicAccum: 0,
    prevSimTime: 0,
    currSimTime: 0,
    slowAccum: 0,
    prevSlowTime: 0,
    currSlowTime: 0,
    prevProgress: 0,
    currProgress: 0,
    lastHeadX: 0,
    lastHeadY: 0,
    hasLastHead: false,
    progress: 0,
    alpha: 0,
    cx: 0,
    cy: 0,
    halfW: 80,
    halfH: 60,
    starPerturb: createRareStarPerturb(),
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
  if (!hidden) {
    // Reset dt smoother on resume so returning from background never jumps or catches up
    resetDtSmoother(active.dtSmoother, 1 / 60);
    active.logicAccum = 0;
    active.slowAccum = 0;
  }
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

/**
 * Copies the active event's subtle starfield perturbation into `out` (0 allocations).
 */
export function getRareStarPerturb(out: RareStarPerturb): boolean {
  if (!active || !active.starPerturb.active || active.alpha < 0.01) {
    out.active = false;
    return false;
  }
  const sp = active.starPerturb;
  out.active = true;
  out.cx = sp.cx;
  out.cy = sp.cy;
  out.radius = sp.radius;
  out.strength = sp.strength;
  out.ringFrac = sp.ringFrac;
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
 * Steps the 30Hz fixed-timestep particle pool (zero allocations, stores prev/curr for smooth render interp).
 */
function stepDustPoolFixed(stepSec: number): void {
  const drag = 1 - stepSec * 0.62;
  for (let i = 0; i < MAX_DUST; i++) {
    const base = i * DUST_STRIDE;
    const age = dustPool[base + 6];
    if (age <= 0) continue;
    const nextAge = age + stepSec;
    if (nextAge >= dustPool[base + 7]) {
      dustPool[base + 6] = 0;
      continue;
    }
    const x = dustPool[base + 2];
    const y = dustPool[base + 3];
    dustPool[base] = x;
    dustPool[base + 1] = y;
    dustPool[base + 2] = x + dustPool[base + 4] * stepSec;
    dustPool[base + 3] = y + dustPool[base + 5] * stepSec;
    dustPool[base + 4] *= drag;
    dustPool[base + 5] *= drag;
    dustPool[base + 6] = nextAge;
  }
}

/**
 * Updates the active rare cosmic event inside SpaceCanvas's single rAF loop.
 * - Exponentially smooths & caps dt <= 50ms
 * - Steps simulation at fixed 30Hz and slow internal phases at 20Hz
 * - Preserves prev/curr state for silky interpolation on 60/90/120/144Hz screens
 * - Enforces fade-out >= 1.5x fade-in on all events
 */
export function updateRareCanvasEvent(
  rawDtSec: number,
  nowMs: number,
  reduced: boolean,
  progressOverride?: number | null
): void {
  if (!active) return;
  const dt = stepDtSmoother(active.dtSmoother, rawDtSec);
  const spec = active.spec;

  let p: number;
  if (typeof progressOverride === "number") {
    p = clamp01(progressOverride);
    active.prevProgress = p;
    active.currProgress = p;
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
    active.prevProgress = active.currProgress;
    active.currProgress = p;
  }

  active.progress = p;
  if (reduced) {
    active.alpha = reducedMotionEnvelope(p);
  } else if (spec.kind === "splitting_bolide") {
    // fade-in 0.20, fade-out 0.36 (1.8x fade-in!)
    active.alpha = cinematicEnvelope(p, 0.08, 0.20, 0.64, 0.14);
  } else if (spec.kind === "supernova_remnant") {
    // quiet pre-nova omen (0..0.11), expansion rise (0.11..0.24), long cooling afterglow (0.58..1.0 = 1.75x!)
    active.alpha = cinematicEnvelope(p, 0.11, 0.24, 0.58, 0.12);
  } else if (spec.kind === "eclipse_transit") {
    // fade-in 0.20, fade-out 0.32 (1.6x fade-in!)
    active.alpha = cinematicEnvelope(p, 0.08, 0.20, 0.68, 0.13);
  } else {
    // aurora, convoy, pulsar: fade-in 0.21, fade-out 0.36 (1.71x fade-in!)
    active.alpha = cinematicEnvelope(p, 0.09, 0.21, 0.64, 0.13);
  }

  // Fixed-step 30Hz logic simulation + 20Hz slow-state clock (paused when hidden or reduced)
  if (!reduced && active.clock.hiddenAtMs === null) {
    active.logicAccum += dt;
    let guard = 0;
    while (active.logicAccum >= FIXED_LOGIC_STEP_SEC && guard < 3) {
      active.logicAccum -= FIXED_LOGIC_STEP_SEC;
      active.prevSimTime = active.currSimTime;
      active.currSimTime += FIXED_LOGIC_STEP_SEC;
      if (spec.kind === "splitting_bolide") {
        stepDustPoolFixed(FIXED_LOGIC_STEP_SEC);
      }
      guard++;
    }
    active.slowAccum += dt;
    let slowGuard = 0;
    while (active.slowAccum >= SLOW_EVENT_STEP_SEC && slowGuard < 2) {
      active.slowAccum -= SLOW_EVENT_STEP_SEC;
      active.prevSlowTime = active.currSlowTime;
      active.currSlowTime += SLOW_EVENT_STEP_SEC;
      slowGuard++;
    }
  }
}

/* =========================================================================
 * Per-Event Draw Routines (Strictly pickMip + drawImage + transform + globalAlpha)
 * Zero createRadialGradient, zero string concat, zero shadowBlur, zero allocs
 * Sub-pixel smooth coordinates for all drifting elements
 * ========================================================================= */

function getPulseBoost(st: ActiveCanvasEventState, nowMs: number): number {
  const el = nowMs - st.pulseAtMs;
  if (el < 0 || el >= 1450) return 0;
  const k = el / 1450;
  return (1 - k) * (1 - k);
}

function drawCenteredMip(
  ctx: CanvasRenderingContext2D,
  mip: MipPyramid | null,
  x: number,
  y: number,
  w: number,
  h: number,
  dpr: number
): void {
  if (!mip) return;
  const img = pickMip(mip, w * dpr);
  ctx.drawImage(img, x - w * 0.5, y - h * 0.5, w, h);
}

/**
 * Draws a horizontally seamless tileable texture scrolled by `scrollU` across [dx, dx + dw]
 * using 2 fast drawImage blits with smooth horizontal edge fade (zero per-frame noise/gradients).
 */
function drawTileableCurtainSlice(
  ctx: CanvasRenderingContext2D,
  mip: MipPyramid,
  dpr: number,
  scrollU: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  slices: number,
  waveT: number,
  phaseShift: number,
  waveAmp: number,
  baseAlpha: number
): void {
  const tex = pickMip(mip, dw * dpr);
  const tw = tex.width;
  const th = tex.height;
  const uBase = ((scrollU % 1) + 1) % 1;
  const sliceW = dw / slices;
  const srcSliceU = 1 / slices;

  for (let i = 0; i < slices; i++) {
    const k = i / (slices - 1);
    const arch = Math.sin(k * Math.PI); // Smooth 0 -> 1 -> 0 edge feather & natural aurora arc
    const edgeA = baseAlpha * (0.14 + 0.86 * Math.pow(arch, 0.85));
    if (edgeA < 0.01) continue;

    // Gentle out-of-phase undulation (sub-pixel smooth!)
    const rippleX = Math.sin(waveT * 0.48 + k * 4.4 + phaseShift) * waveAmp * arch;
    const swayY = Math.cos(waveT * 0.34 + k * 3.1 + phaseShift * 1.15) * (waveAmp * 0.44);
    const curDx = dx + i * sliceW + rippleX * 0.34;
    const curDy = dy - arch * dh * 0.16 + swayY;
    const curDh = dh * (0.84 + 0.24 * arch + 0.05 * Math.sin(waveT * 0.58 + i * 0.7 + phaseShift));

    const u0 = (uBase + i * srcSliceU) % 1;
    const u1 = u0 + srcSliceU;
    ctx.globalAlpha = edgeA > 1 ? 1 : edgeA;
    if (u1 <= 1) {
      ctx.drawImage(tex, u0 * tw, 0, srcSliceU * tw, th, curDx, curDy, sliceW + 0.75, curDh);
    } else {
      // Seamless wrap across X = 1 -> 0 boundary in 2 tiny blits
      const fracA = (1 - u0) / srcSliceU;
      const wA = sliceW * fracA;
      const wB = sliceW - wA;
      if (wA > 0.25) {
        ctx.drawImage(tex, u0 * tw, 0, (1 - u0) * tw, th, curDx, curDy, wA + 0.6, curDh);
      }
      if (wB > 0.25) {
        ctx.drawImage(tex, 0, 0, (u1 - 1) * tw, th, curDx + wA, curDy, wB + 0.6, curDh);
      }
    }
  }
}

/* 1. Splitting Bolide (7 layered sprites + scrolling ion stream + 30Hz interpolated stardust pool) */
function drawBolide(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: BolideSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  reduced: boolean,
  pulse: number,
  simT: number,
  interpAlpha: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.16, Math.max(0.74, Math.min(vr.w, vr.h) / 680));

  const flightT = reduced ? 0.45 : easeInOutSine(clamp01((p - 0.05) / 0.66));
  const sx = vr.x + vr.w * spec.startX;
  const sy = vr.y + vr.h * spec.startY;
  const ex = vr.x + vr.w * spec.endX;
  const ey = vr.y + vr.h * spec.endY;
  const bowY = -vr.h * 0.048 * Math.sin(flightT * Math.PI);

  const px = parX * 15;
  const py = parY * 10;
  const hx = lerpNum(sx, ex, flightT) + px;
  const hy = lerpNum(sy, ey, flightT) + bowY + py;

  const dx = ex - sx;
  const dy = ey - sy;
  const ang = Math.atan2(dy, dx);

  st.cx = hx;
  st.cy = hy;
  st.halfW = 135 * sc;
  st.halfH = 72 * sc;

  // Subtle shimmer perturbation on background stars near the comet coma
  st.starPerturb.active = st.alpha > 0.05;
  st.starPerturb.cx = hx;
  st.starPerturb.cy = hy;
  st.starPerturb.radius = 96 * sc;
  st.starPerturb.strength = 0.20 * st.alpha;
  st.starPerturb.ringFrac = 0;

  if (!isEventDrawable(st.alpha, hx, hy, st.halfW + 110, st.halfH + 95, vr)) return;

  // Emit gentle drifting stardust motes into pre-allocated pool during active glide
  if (!reduced && p > 0.10 && p < 0.66) {
    if (st.hasLastHead) {
      const dist = Math.hypot(hx - st.lastHeadX, hy - st.lastHeadY);
      if (dist > 12) {
        const vx = (hx - st.lastHeadX) * 0.16;
        const vy = (hy - st.lastHeadY) * 0.16 + 2.8;
        spawnDustParticle(hx - Math.cos(ang) * 14 * sc, hy - Math.sin(ang) * 14 * sc, vx, vy, 3.2);
        st.lastHeadX = hx;
        st.lastHeadY = hy;
      }
    } else {
      st.lastHeadX = hx;
      st.lastHeadY = hy;
      st.hasLastHead = true;
    }
  }

  // Phase-offset envelopes: omen precedes head; dust afterglow lingers >= 1.8x fade-in
  const headEnv = reduced
    ? st.alpha
    : smootherstep(0.05, 0.18, p) * (1 - smootherstep(0.56, 0.84, p));
  const omenEnv = smootherstep(0, 0.11, p) * (1 - smootherstep(0.14, 0.34, p));
  const afterglowEnv = smootherstep(0.42, 0.62, p) * (1 - smootherstep(0.68, 1, p));
  const tailStretch = reduced ? 1 : 0.72 + 0.32 * smootherstep(0.08, 0.42, p);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // Layer 1: Pre-entry faint omen glimmer at entry point
  if (omenEnv > 0.01 && sprites.omenHalo) {
    const os = 108 * sc * (0.88 + 0.18 * omenEnv);
    ctx.globalAlpha = omenEnv * 0.54;
    drawCenteredMip(ctx, sprites.omenHalo, sx + px, sy + py, os, os, dpr);
  }

  // Layer 2: Interpolated warm stardust wake particles (30Hz physics -> silky sub-pixel 60/120Hz draw)
  if (!reduced && sprites.ember) {
    const eImg = pickMip(sprites.ember, 24 * sc * dpr);
    for (let i = 0; i < MAX_DUST; i++) {
      const base = i * DUST_STRIDE;
      const age = dustPool[base + 6];
      if (age <= 0) continue;
      const k = age / dustPool[base + 7];
      const a = Math.sin(k * Math.PI) * (1 - k) * 0.56 * Math.max(st.alpha, afterglowEnv);
      if (a < 0.01) continue;
      const pxPos = lerpNum(dustPool[base], dustPool[base + 2], interpAlpha);
      const pyPos = lerpNum(dustPool[base + 1], dustPool[base + 3], interpAlpha);
      const sz = (9 + (1 - k) * 11) * sc;
      ctx.globalAlpha = a;
      ctx.drawImage(eImg, pxPos - sz * 0.5, pyPos - sz * 0.5, sz, sz);
    }
  }

  // Layer 3: Lingering warm atmospheric afterglow near fragmentation zone
  if (afterglowEnv > 0.01 && sprites.omenHalo) {
    const ax = lerpNum(sx, ex, 0.65) + px;
    const ay = lerpNum(sy, ey, 0.65) + py;
    const as = 152 * sc * (0.94 + 0.12 * afterglowEnv);
    ctx.globalAlpha = afterglowEnv * 0.30;
    drawCenteredMip(ctx, sprites.omenHalo, ax, ay, as, as, dpr);
  }

  // Layers 4–7: Dual tails (curved warm dust + straight cyan ion + scrolling plasma flow) + dual coma + diffraction
  if (headEnv > 0.01) {
    const hoverGain = st.hovered ? 1.1 : 1;
    const breathA = reduced ? 1 : 0.94 + 0.06 * calmOsc01(simT, 2.8, 0.4);
    const breathB = reduced ? 1 : 0.93 + 0.07 * calmOsc01(simT, 3.4, 1.9);
    const glowGain = Math.min(0.95, headEnv * (0.90 + pulse * 0.22) * hoverGain);

    // Layer 4: Curved, wider, softer warm champagne-ochre fBm dust tail (stretched & faded, never dot-by-dot)
    if (sprites.dustTail) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang - 0.065);
      const dw = 248 * sc * tailStretch;
      const dh = 82 * sc;
      ctx.globalAlpha = glowGain * 0.74 * breathB;
      ctx.drawImage(pickMip(sprites.dustTail, dw * dpr), -dw + 10 * sc, -dh * 0.28, dw, dh);
      ctx.restore();
    }

    // Layer 5: Straight glacier-sapphire ion tail + subtle scrolling fBm plasma streamer overlay
    if (sprites.ionTail) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang + 0.115);
      const iw = 236 * sc * tailStretch;
      const ih = 34 * sc;
      ctx.globalAlpha = glowGain * 0.80 * breathA;
      ctx.drawImage(pickMip(sprites.ionTail, iw * dpr), -iw + 5 * sc, -ih * 0.5, iw, ih);

      if (sprites.ionStream && !reduced) {
        const stImg = pickMip(sprites.ionStream, iw * 0.7 * dpr);
        const scrollU = (simT * 0.28) % 1;
        const streamW = iw * 0.68;
        const streamH = ih * 0.62;
        const sx0 = -streamW - 6 * sc;
        const split = (1 - scrollU) * streamW;
        ctx.globalAlpha = glowGain * 0.34;
        if (split > 1) {
          ctx.drawImage(stImg, scrollU * stImg.width, 0, (1 - scrollU) * stImg.width, stImg.height, sx0, -streamH * 0.5, split, streamH);
        }
        if (streamW - split > 1) {
          ctx.drawImage(stImg, 0, 0, scrollU * stImg.width, stImg.height, sx0 + split, -streamH * 0.5, streamW - split, streamH);
        }
      }
      ctx.restore();
    }

    // Layer 6: Double coma (dithered cool chromatic outer coma + warm incandescent inner coma)
    if (sprites.comaOuter) {
      const ocs = 84 * sc * (0.96 + 0.08 * breathB) * (1 + pulse * 0.18);
      ctx.globalAlpha = glowGain * 0.76;
      drawCenteredMip(ctx, sprites.comaOuter, hx, hy, ocs, ocs, dpr);
    }
    if (sprites.comaInner) {
      const ics = 46 * sc * (0.96 + 0.06 * breathA) * (1 + pulse * 0.16);
      ctx.globalAlpha = glowGain * 0.92;
      drawCenteredMip(ctx, sprites.comaInner, hx, hy, ics, ics, dpr);
    }

    // Layer 7: Delicate slowly rotating 6-point low-glare diffraction spikes
    if (sprites.diffraction) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang * 0.4 + simT * 0.05);
      const ds = 64 * sc * (1 + pulse * 0.16);
      ctx.globalAlpha = glowGain * 0.54;
      drawCenteredMip(ctx, sprites.diffraction, 0, 0, ds, ds, dpr);
      ctx.restore();
    }
  }

  // Quiet fragmentation ember shards over [0.44 .. 0.84]
  if (!reduced && p > 0.44 && p < 0.84 && sprites.ember) {
    const sp = clamp01((p - 0.44) / 0.38);
    const sEnv = Math.sin(sp * Math.PI) * (1 - sp * 0.32);
    if (sEnv > 0.01) {
      const splitX = lerpNum(sx, ex, 0.57) + px;
      const splitY = lerpNum(sy, ey, 0.57) + py;
      for (let i = 0; i < 4; i++) {
        const sa = ang + SHARD_ANG[i];
        const dist = (10 + sp * 74 * SHARD_SPD[i]) * sc;
        const fx = splitX + Math.cos(sa) * dist;
        const fy = splitY + Math.sin(sa) * dist + sp * sp * 13 * sc;
        const es = 26 * SHARD_SZ[i] * sc;
        ctx.globalAlpha = sEnv * 0.66;
        drawCenteredMip(ctx, sprites.ember, fx, fy, es, es, dpr);
      }
    }
  }

  ctx.restore();
}

/* 2. Solar-Wind Aurora Curtain (5 vertically striated flowing curtains + zenith veil + seamless tile scrolling) */
function drawAurora(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: AuroraSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  ecoSky: boolean,
  reduced: boolean,
  pulse: number,
  slowT: number
): void {
  const spec = st.spec;
  const u = Math.min(vr.w, vr.h);
  const totalW = clamp01(spec.scale * 0.54) * vr.w * 0.88 + u * 0.15;
  const totalH = totalW * 0.37;
  const driftT = reduced ? 0.5 : easeInOutSine(st.progress);
  const cx = vr.x + vr.w * lerpNum(spec.startX, spec.endX, driftT);
  const cy = vr.y + vr.h * lerpNum(spec.startY, spec.endY, driftT);

  st.cx = cx + parX * 13;
  st.cy = cy + parY * 9;
  st.halfW = totalW * 0.48;
  st.halfH = totalH * 0.48;

  // Subtle background star atmospheric veil modulation across aurora band
  st.starPerturb.active = st.alpha > 0.05;
  st.starPerturb.cx = st.cx;
  st.starPerturb.cy = st.cy;
  st.starPerturb.radius = totalW * 0.46;
  st.starPerturb.strength = -0.18 * st.alpha;
  st.starPerturb.ringFrac = 0;

  if (!isEventDrawable(st.alpha, st.cx, st.cy, st.halfW + 44, st.halfH + 44, vr)) return;

  const hoverGain = st.hovered ? 1.1 : 1;
  const baseA = st.alpha * (0.84 + pulse * 0.18) * hoverGain;
  const slices = ecoSky ? 8 : 11;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // Layer 1: Ultra-soft dithered zenith atmospheric glow veil (also serves as quiet frame-0 omen)
  if (sprites.zenithVeil) {
    const zw = totalW * 1.18;
    const zh = totalH * 1.05;
    const breathe = reduced ? 1 : 0.88 + 0.12 * calmOsc01(slowT, 5.2, 0.7);
    ctx.globalAlpha = Math.min(0.65, baseA * 0.52 * breathe);
    drawCenteredMip(ctx, sprites.zenithVeil, cx + parX * 6, cy + parY * 4, zw, zh, dpr);
  }

  // Layers 2–6: 5 depth-graded vertical curtains scrolling seamlessly through tileable fBm ray sheets
  for (let c = 0; c < AURORA_CURTAIN_COUNT; c++) {
    const tIdx = AURORA_TEX_IDX[c];
    const texMip = tIdx === 0 ? sprites.tileCurtainA : tIdx === 1 ? sprites.tileCurtainB : sprites.tileCurtainC;
    if (!texMip) continue;
    const parMult = AURORA_PAR[c];
    const phase = AURORA_PHASE[c];
    const breathe = reduced ? 1 : 0.84 + 0.16 * calmOsc01(slowT, 4.4 + c * 0.9, phase);
    const layerA = baseA * AURORA_ALPHA[c] * breathe;
    if (layerA < 0.01) continue;

    const lx = cx + parX * parMult - totalW * 0.5;
    const ly = cy + parY * (parMult * 0.72) - totalH * 0.5 + totalH * AURORA_YOFF[c];
    const dh = totalH * AURORA_HSCALE[c];
    const scrollU = reduced ? phase * 0.11 : slowT * AURORA_SCROLL[c] + phase * 0.13;

    drawTileableCurtainSlice(
      ctx,
      texMip,
      dpr,
      scrollU,
      lx,
      ly,
      totalW,
      dh,
      slices,
      reduced ? 0.6 : slowT,
      phase,
      AURORA_WAVE_AMP[c],
      layerA
    );
  }

  ctx.restore();
}

/* 3. Deep-Space Freighter Convoy (7 layered mipmapped sprites + sub-pixel cruise + specular hull glint) */
function drawConvoy(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: ConvoySprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  reduced: boolean,
  pulse: number,
  simT: number,
  nowMs: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.14, Math.max(0.76, Math.min(vr.w, vr.h) / 690));
  const moveT = reduced ? 0.48 : p;

  const baseX = vr.x + vr.w * lerpNum(spec.startX, spec.endX, moveT);
  const baseY = vr.y + vr.h * lerpNum(spec.startY, spec.endY, moveT);
  const dir = spec.dir;

  st.cx = baseX + parX * 14;
  st.cy = baseY + parY * 10;
  st.halfW = 108 * sc;
  st.halfH = 46 * sc;

  // Subtle occultation of stars right behind the lead armored hull
  st.starPerturb.active = st.alpha > 0.08;
  st.starPerturb.cx = st.cx;
  st.starPerturb.cy = st.cy;
  st.starPerturb.radius = 48 * sc;
  st.starPerturb.strength = -0.32 * st.alpha;
  st.starPerturb.ringFrac = 0;

  if (!isEventDrawable(st.alpha, st.cx, st.cy, st.halfW + 64, st.halfH + 44, vr)) return;

  // Calm >= 2.6s period breathing navigation lights (zero strobing!)
  const breatheA = 0.34 + 0.38 * calmOsc01(simT, 2.8, 0);
  const breatheB = 0.32 + 0.36 * calmOsc01(simT, 3.3, 1.9);
  const wakeBreathe = 0.88 + 0.12 * calmOsc01(simT, 3.6, 0.8);
  const morseWave = pulse > 0.01 ? 0.5 + 0.5 * Math.sin((nowMs - st.pulseAtMs) * 0.015) : 0;

  const drawVessel = (
    hullMip: MipPyramid | null,
    ox: number,
    oy: number,
    parMult: number,
    logicalW: number,
    logicalH: number,
    wakeScale: number,
    depthAlpha: number,
    beaconBreath: number,
    showGlint: boolean
  ) => {
    if (!hullMip) return;
    // Sub-pixel smooth coordinates for slow graceful cruise (no 1px staircase jumping!)
    const vx = baseX + ox * dir * sc + parX * parMult;
    const vy = baseY + oy * sc + parY * (parMult * 0.72);
    const hw = logicalW * sc;
    const hh = logicalH * sc;

    ctx.save();
    ctx.translate(vx, vy);
    if (dir < 0) ctx.scale(-1, 1);

    // 1. Two-layer glacial ion exhaust wake (outer fBm plume + tight nozzle core)
    ctx.globalCompositeOperation = "lighter";
    if (sprites.ionWakePlume) {
      const pw = 92 * wakeScale * sc * (0.96 + 0.06 * wakeBreathe);
      const ph = 26 * wakeScale * sc;
      ctx.globalAlpha = st.alpha * depthAlpha * (0.52 + pulse * 0.20) * wakeBreathe;
      ctx.drawImage(pickMip(sprites.ionWakePlume, pw * dpr), -hw * 0.36 - pw, -ph * 0.46, pw, ph);
    }
    if (sprites.ionWakeCore) {
      const cw = 48 * wakeScale * sc;
      const ch = 12 * wakeScale * sc;
      ctx.globalAlpha = st.alpha * depthAlpha * (0.68 + pulse * 0.22);
      ctx.drawImage(pickMip(sprites.ionWakeCore, cw * dpr), -hw * 0.37 - cw, -ch * 0.44, cw, ch);
    }

    // 2. High-DPR mipmapped armored hull silhouette + cabin lights
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = st.alpha * depthAlpha;
    ctx.drawImage(pickMip(hullMip, hw * dpr), -hw * 0.5, -hh * 0.5, hw, hh);

    // 3. Subtle specular starlight glint drifting gently across lead dorsal ridge
    ctx.globalCompositeOperation = "lighter";
    if (showGlint && sprites.hullGlint) {
      const glintU = calmOsc01(simT, 7.2, 0.5);
      const gx = lerpNum(-hw * 0.14, hw * 0.24, glintU);
      const gy = -hh * 0.24;
      const gs = 22 * sc;
      ctx.globalAlpha = st.alpha * depthAlpha * (0.28 + 0.22 * Math.sin(glintU * Math.PI));
      drawCenteredMip(ctx, sprites.hullGlint, gx, gy, gs, gs, dpr);
    }

    // 4. Calm breathing bow & stern navigation beacons + Morse pulse on capture
    const bs = 18 * (logicalW / 140) * sc;
    if (sprites.beaconAmber) {
      ctx.globalAlpha = Math.min(0.95, st.alpha * depthAlpha * (beaconBreath + pulse * morseWave * 0.44));
      drawCenteredMip(ctx, sprites.beaconAmber, hw * 0.41, 0, bs, bs, dpr);
    }
    if (sprites.beaconTeal) {
      ctx.globalAlpha = Math.min(0.9, st.alpha * depthAlpha * (0.38 + pulse * 0.24));
      drawCenteredMip(ctx, sprites.beaconTeal, -hw * 0.36, -hh * 0.10, bs, bs, dpr);
    }

    ctx.restore();
  };

  // Back-to-front parallax depth: distant escort -> mid lead freighter -> closer escort
  drawVessel(sprites.escortFar, -56, -23, 9, 76, 27, 0.52, 0.70, breatheB, false);
  drawVessel(sprites.leadShip, 0, 0, 14, 146, 48, 0.96, 0.94, breatheA, true);
  drawVessel(sprites.escortNear, -44, 25, 18, 96, 34, 0.66, 0.84, breatheB, false);
}

/* 4. Resonant Pulsar (6 layered mipmapped sprites, strict >= 2.4s modulation periods) */
function drawPulsar(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: PulsarSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  reduced: boolean,
  pulse: number,
  simT: number
): void {
  const spec = st.spec;
  const sc = spec.scale * Math.min(1.14, Math.max(0.75, Math.min(vr.w, vr.h) / 680));
  const moveT = reduced ? 0.5 : easeInOutSine(st.progress);
  const cx = vr.x + vr.w * lerpNum(spec.startX, spec.endX, moveT) + parX * 11;
  const cy = vr.y + vr.h * lerpNum(spec.startY, spec.endY, moveT) + parY * 8;

  st.cx = cx;
  st.cy = cy;
  st.halfW = 98 * sc;
  st.halfH = 98 * sc;

  // Subtle synchrotron ring shimmer on surrounding stars
  st.starPerturb.active = st.alpha > 0.05;
  st.starPerturb.cx = cx;
  st.starPerturb.cy = cy;
  st.starPerturb.radius = 128 * sc;
  st.starPerturb.strength = 0.22 * st.alpha;
  st.starPerturb.ringFrac = 0.65;

  if (!isEventDrawable(st.alpha, cx, cy, st.halfW + 44, st.halfH + 44, vr)) return;

  const hoverGain = st.hovered ? 1.12 : 1;
  const baseA = st.alpha * hoverGain;
  // All brightness cycles strictly >= 2.8s (calm, zero strobe)
  const haloBreath = reduced ? 1 : 0.86 + 0.14 * calmOsc01(simT, 4.6, 0.3);
  const beamBreath = reduced ? 1 : 0.88 + 0.12 * calmOsc01(simT, 3.2, 1.4);
  const coreBreath = reduced ? 1 : 0.93 + 0.07 * calmOsc01(simT, 2.8, 2.6);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = "lighter";

  // Layer 1: Dithered fBm synchrotron wind magnetosphere halo (slow counter-rotation)
  if (sprites.magnetoHalo) {
    ctx.save();
    ctx.rotate(-simT * 0.045);
    const ms = 166 * sc * haloBreath;
    ctx.globalAlpha = Math.min(0.85, baseA * 0.52);
    drawCenteredMip(ctx, sprites.magnetoHalo, 0, 0, ms, ms, dpr);
    ctx.restore();
  }

  // Layer 2: 3 phase-staggered slowly expanding concentric magnetic wave rings (period 4.8s)
  if (sprites.ring) {
    for (let k = 0; k < 3; k++) {
      const phase = reduced ? 0.28 + k * 0.24 : (simT / 4.8 + k / 3) % 1;
      const env = Math.sin(phase * Math.PI);
      const a = baseA * env * (0.28 + pulse * 0.24);
      if (a < 0.01) continue;
      const rs = (48 + easeInOutSine(phase) * 134) * sc;
      ctx.globalAlpha = Math.min(0.85, a);
      drawCenteredMip(ctx, sprites.ring, 0, 0, rs, rs, dpr);
    }
  }

  // Layers 3 & 4: Wide feathered scatter cone + collimated inner plasma beam (serene ~14s full rotation)
  const beamRot = spec.angle + (reduced ? 0 : simT * 0.44);
  ctx.save();
  ctx.rotate(beamRot);
  if (sprites.beamWide) {
    const ww = 264 * sc * (1 + pulse * 0.12);
    const wh = 72 * sc;
    ctx.globalAlpha = Math.min(0.9, baseA * 0.64 * beamBreath);
    drawCenteredMip(ctx, sprites.beamWide, 0, 0, ww, wh, dpr);
  }
  if (sprites.beamCore) {
    const cw = 248 * sc * (1 + pulse * 0.14);
    const ch = 28 * sc;
    ctx.globalAlpha = Math.min(0.92, baseA * (0.76 + pulse * 0.18) * beamBreath);
    drawCenteredMip(ctx, sprites.beamCore, 0, 0, cw, ch, dpr);
  }
  ctx.restore();

  // Layer 5: Delicate counter-rotating 4-point diffraction star spikes
  if (sprites.diffraction) {
    ctx.save();
    ctx.rotate(-spec.angle * 0.5 - (reduced ? 0 : simT * 0.09));
    const ds = 96 * sc * coreBreath;
    ctx.globalAlpha = Math.min(0.85, baseA * 0.54);
    drawCenteredMip(ctx, sprites.diffraction, 0, 0, ds, ds, dpr);
    ctx.restore();
  }

  // Layer 6: Crystalline neutron core
  if (sprites.core) {
    const cs = 84 * sc * coreBreath * (1 + pulse * 0.15);
    ctx.globalAlpha = Math.min(0.94, baseA * (0.90 + pulse * 0.16));
    drawCenteredMip(ctx, sprites.core, 0, 0, cs, cs, dpr);
  }

  ctx.restore();
}

/* 5. Supernova Remnant (7 layered mipmapped sprites: omen -> blast -> dual shells -> temperature cooling) */
function drawSupernova(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: SupernovaSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  reduced: boolean,
  slowT: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.16, Math.max(0.76, Math.min(vr.w, vr.h) / 680));
  const cx = vr.x + vr.w * spec.startX + parX * 9;
  const cy = vr.y + vr.h * spec.startY + parY * 7;

  // Expansion slows naturally into long quiet remnant drift
  const expandT = reduced ? 0.52 : smootherstep(0.06, 0.96, p);
  const outerSz = (106 + expandT * 124) * sc;
  st.cx = cx;
  st.cy = cy;
  st.halfW = outerSz * 0.52;
  st.halfH = outerSz * 0.52;

  // Expanding shockwave ring subtly boosts brightness of stars right on the blast front
  st.starPerturb.active = st.alpha > 0.05;
  st.starPerturb.cx = cx;
  st.starPerturb.cy = cy;
  st.starPerturb.radius = outerSz * 0.62;
  st.starPerturb.strength = 0.24 * st.alpha;
  st.starPerturb.ringFrac = 0.82;

  if (!isEventDrawable(st.alpha, cx, cy, st.halfW + 36, st.halfH + 36, vr)) return;

  // Pre-nova quiet omen peaks early (p ~ 0.10) then softens into shell expansion
  const omenEnv = smootherstep(0, 0.11, p) * (1 - smootherstep(0.14, 0.34, p));
  const shellEnv = reduced ? st.alpha : smootherstep(0.09, 0.26, p) * st.alpha;
  // Color-temperature cooling curve: warm amber inner shell gradually cools into dusty rose/violet over afterglow
  const coolMix = reduced ? 0.45 : smootherstep(0.26, 0.78, p);
  const corePulse = reduced ? 1 : 0.88 + 0.12 * calmOsc01(slowT, 4.2, 0.6);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = "lighter";

  // Layer 1: Quiet pearl-gold pre-explosion omen halo
  if (omenEnv > 0.01 && sprites.omenGlow) {
    const os = (62 + omenEnv * 48) * sc;
    ctx.globalAlpha = omenEnv * 0.68;
    drawCenteredMip(ctx, sprites.omenGlow, 0, 0, os, os, dpr);
  }

  // Layer 2: Ultra-faint spherical expanding blast shockwave ring
  if (shellEnv > 0.01 && sprites.shockwave) {
    const swSz = (122 + expandT * 156) * sc;
    ctx.globalAlpha = shellEnv * 0.42 * (1 - p * 0.32);
    drawCenteredMip(ctx, sprites.shockwave, 0, 0, swSz, swSz, dpr);
  }

  // Layer 3: Outer ionized pale-cyan / indigo Worley+fBm filament shell
  if (shellEnv > 0.01 && sprites.outerShell) {
    ctx.save();
    ctx.rotate(spec.angle + (reduced ? 0 : slowT * 0.016));
    ctx.globalAlpha = shellEnv * 0.74;
    drawCenteredMip(ctx, sprites.outerShell, 0, 0, outerSz, outerSz, dpr);
    ctx.restore();
  }

  // Layers 4 & 5: Inner ejecta shell smoothly cooling from warm amber -> dusty rose-violet
  const inSz = (76 + expandT * 92) * sc;
  if (shellEnv > 0.01 && sprites.innerShellWarm) {
    const warmA = shellEnv * (1 - coolMix * 0.72) * 0.72;
    if (warmA > 0.01) {
      ctx.save();
      ctx.rotate(-spec.angle - (reduced ? 0 : slowT * 0.012));
      ctx.globalAlpha = warmA;
      drawCenteredMip(ctx, sprites.innerShellWarm, 0, 0, inSz, inSz, dpr);
      ctx.restore();
    }
  }
  if (shellEnv > 0.01 && sprites.innerShellCool) {
    const coolA = shellEnv * (0.18 + coolMix * 0.68) * 0.68;
    if (coolA > 0.01) {
      ctx.save();
      ctx.rotate(-spec.angle * 0.6 + (reduced ? 0 : slowT * 0.010));
      const cSz = inSz * 1.08;
      ctx.globalAlpha = coolA;
      drawCenteredMip(ctx, sprites.innerShellCool, 0, 0, cSz, cSz, dpr);
      ctx.restore();
    }
  }

  // Layer 6: Micro-star dust knots drifting at distinct rotation rate
  if (shellEnv > 0.01 && sprites.dustKnots) {
    ctx.save();
    ctx.rotate(spec.angle * 0.5 + (reduced ? 0 : slowT * 0.022));
    const knSz = (86 + expandT * 84) * sc;
    ctx.globalAlpha = shellEnv * 0.58;
    drawCenteredMip(ctx, sprites.dustKnots, 0, 0, knSz, knSz, dpr);
    ctx.restore();
  }

  // Layer 7: Quiet cooling white-dwarf ember core
  if (sprites.remnantCore) {
    const cSz = 44 * sc * (0.94 + 0.06 * corePulse);
    ctx.globalAlpha = Math.max(omenEnv * 0.5, st.alpha * 0.78 * corePulse);
    drawCenteredMip(ctx, sprites.remnantCore, 0, 0, cSz, cSz, dpr);
  }

  ctx.restore();
}

/* 6. Exoplanet Eclipse / Transit (6 layered mipmapped sprites + rotating corona filaments + star dimming) */
function drawEclipse(
  ctx: CanvasRenderingContext2D,
  st: ActiveCanvasEventState,
  sprites: EclipseSprites,
  vr: ViewportRect,
  parX: number,
  parY: number,
  dpr: number,
  reduced: boolean,
  slowT: number
): void {
  const spec = st.spec;
  const p = st.progress;
  const sc = spec.scale * Math.min(1.16, Math.max(0.76, Math.min(vr.w, vr.h) / 680));
  const starX = vr.x + vr.w * spec.startX + parX * 8;
  const starY = vr.y + vr.h * spec.startY + parY * 6;

  const coronaSz = 162 * sc;
  const starSz = 104 * sc;
  st.cx = starX;
  st.cy = starY;
  st.halfW = coronaSz * 0.5;
  st.halfH = coronaSz * 0.5;

  if (!isEventDrawable(st.alpha, starX, starY, st.halfW + 28, st.halfH + 28, vr)) return;

  // Sub-pixel smooth exoplanet silhouette gliding gently across the host star face
  const transitT = reduced ? 0.41 : easeInOutSine(p);
  const span = 62 * sc;
  const dx = lerpNum(-span, span, transitT) * spec.dir;
  const dy = Math.sin((transitT - 0.5) * 1.05) * 7.5 * sc;
  const occX = starX + dx + parX * 3.5;
  const occY = starY + dy + parY * 2.2;

  // Background stars directly behind the exoplanet shadow softly dim
  st.starPerturb.active = st.alpha > 0.05;
  st.starPerturb.cx = occX;
  st.starPerturb.cy = occY;
  st.starPerturb.radius = 52 * sc;
  st.starPerturb.strength = -0.45 * st.alpha;
  st.starPerturb.ringFrac = 0;

  const starR = starSz * 0.255;
  const dist = Math.hypot(occX - starX, occY - starY);
  // Grazing limb contact blooms diamond-ring diffraction softly (zero sudden flash!)
  const limbProx = Math.max(0, 1 - Math.abs(dist - starR * 1.1) / (starR * 1.08));
  const diffAlpha = st.alpha * smootherstep(0, 1, limbProx) * 0.82;
  const coronaBreath = reduced ? 1 : 0.92 + 0.08 * calmOsc01(slowT, 5.4, 0.9);

  ctx.save();
  // Layer 1: Wide Bayer-dithered warm champagne corona outer halo
  ctx.globalCompositeOperation = "lighter";
  if (sprites.coronaOuter) {
    ctx.globalAlpha = st.alpha * 0.72 * coronaBreath;
    drawCenteredMip(ctx, sprites.coronaOuter, starX, starY, coronaSz, coronaSz, dpr);
  }

  // Layer 2: Pre-baked radial fBm solar corona streamer filaments (imperceptibly slow rotation)
  if (sprites.coronaFilaments) {
    ctx.save();
    ctx.translate(starX, starY);
    ctx.rotate(reduced ? 0.3 : slowT * 0.024);
    const fSz = coronaSz * 1.06;
    ctx.globalAlpha = st.alpha * 0.64 * (0.90 + 0.10 * calmOsc01(slowT, 6.2, 2.1));
    drawCenteredMip(ctx, sprites.coronaFilaments, 0, 0, fSz, fSz, dpr);
    ctx.restore();
  }

  // Layer 3: Crisp limb-darkened photosphere disc
  if (sprites.hostStar) {
    ctx.globalAlpha = st.alpha * 0.90;
    drawCenteredMip(ctx, sprites.hostStar, starX, starY, starSz, starSz, dpr);
  }

  // Layer 4: Velvety dark obsidian exoplanet occluder (normal source-over composite)
  if (sprites.occluder) {
    ctx.globalCompositeOperation = "source-over";
    const occSz = 50 * sc;
    ctx.globalAlpha = st.alpha * 0.97;
    drawCenteredMip(ctx, sprites.occluder, occX, occY, occSz, occSz, dpr);
  }

  // Layers 5 & 6: Chromatic edge-diffraction diamond-ring crescent + optical star spikes on grazing contact
  if (diffAlpha > 0.01) {
    const contactAng = Math.atan2(starY - occY, starX - occX);
    ctx.save();
    ctx.translate(starX, starY);
    ctx.rotate(contactAng);
    ctx.globalCompositeOperation = "lighter";
    if (sprites.diffractionCrescent) {
      ctx.globalAlpha = diffAlpha;
      drawCenteredMip(ctx, sprites.diffractionCrescent, 0, 0, coronaSz * 0.96, coronaSz * 0.96, dpr);
    }
    if (sprites.diffractionSpikes) {
      const beadX = coronaSz * 0.96 * 0.152;
      const spSz = 78 * sc * (0.85 + 0.25 * limbProx);
      ctx.globalAlpha = diffAlpha * 0.72;
      drawCenteredMip(ctx, sprites.diffractionSpikes, beadX, 0, spSz, spSz, dpr);
    }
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
  nowMs: number,
  dpr = 1,
  forceSyncBake = false
): void {
  lastEcoSky = ecoSky;
  lastDpr = dpr;
  if (!active || active.alpha < 0.01) return;

  const sprites = ensureSprites(active, dpr, ecoSky, forceSyncBake);
  const pulse = getPulseBoost(active, nowMs);

  // Smooth high-refresh interpolation factor between previous and current fixed-step states
  const interpAlpha = reduced ? 1 : clamp01(active.logicAccum / FIXED_LOGIC_STEP_SEC);
  const simT = reduced ? 0.5 : lerpNum(active.prevSimTime, active.currSimTime, interpAlpha);
  const slowAlpha = reduced ? 1 : clamp01(active.slowAccum / SLOW_EVENT_STEP_SEC);
  const slowT = reduced ? 0.5 : lerpNum(active.prevSlowTime, active.currSlowTime, slowAlpha);

  switch (sprites.kind) {
    case "splitting_bolide":
      drawBolide(ctx, active, sprites, vr, parX, parY, dpr, reduced, pulse, simT, interpAlpha);
      break;
    case "aurora_curtain":
      drawAurora(ctx, active, sprites, vr, parX, parY, dpr, ecoSky, reduced, pulse, slowT);
      break;
    case "freighter_convoy":
      drawConvoy(ctx, active, sprites, vr, parX, parY, dpr, reduced, pulse, simT, nowMs);
      break;
    case "resonant_pulsar":
      drawPulsar(ctx, active, sprites, vr, parX, parY, dpr, reduced, pulse, simT);
      break;
    case "supernova_remnant":
      drawSupernova(ctx, active, sprites, vr, parX, parY, dpr, reduced, slowT);
      break;
    case "eclipse_transit":
      drawEclipse(ctx, active, sprites, vr, parX, parY, dpr, reduced, slowT);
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
      durMs: Math.round((15.0 + rand() * 3.5) * 1000),
      startX: dir > 0 ? 0.16 + rand() * 0.14 : 0.70 + rand() * 0.14,
      startY: 0.13 + rand() * 0.08,
      endX: dir > 0 ? 0.72 + rand() * 0.14 : 0.16 + rand() * 0.14,
      endY: 0.24 + rand() * 0.11,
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
      durMs: Math.round((22 + rand() * 5) * 1000),
      startX: x0,
      startY: 0.17 + rand() * 0.08,
      endX: x0 + dir * 0.05,
      endY: 0.17 + rand() * 0.08,
      scale: 0.94 + rand() * 0.14,
      angle: 0,
      dir,
    };
  }
  if (kind === "freighter_convoy") {
    const y0 = 0.16 + rand() * 0.10;
    return {
      id,
      kind,
      durMs: Math.round((22 + rand() * 5) * 1000),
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
    const y0 = 0.16 + rand() * 0.10;
    return {
      id,
      kind,
      durMs: Math.round((20 + rand() * 4) * 1000),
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
    const y0 = 0.16 + rand() * 0.10;
    return {
      id,
      kind,
      durMs: Math.round((28 + rand() * 6) * 1000), // Tens of seconds of quiet cooling afterglow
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
  const ey0 = 0.16 + rand() * 0.10;
  return {
    id,
    kind,
    durMs: Math.round((23 + rand() * 4) * 1000),
    startX: ex0,
    startY: ey0,
    endX: ex0,
    endY: ey0,
    scale: 0.98 + rand() * 0.14,
    angle: 0,
    dir,
  };
}

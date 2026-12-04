/**
 * Bake-time procedural noise, ordered dithering, chromatic fringe, and mipmap utilities
 * for rare cosmic event sprites.
 *
 * STRICT PERFORMANCE CONTRACT:
 * Every function in this file runs ONLY during offscreen sprite baking (idle / chunked).
 * Runtime per-frame rendering ONLY calls `pickMip()` (O(1), zero allocations) + `ctx.drawImage()`.
 */

export const MAX_SPRITE_DIM = 2048;

export interface MipPyramid {
  /** Level 0 is full resolution; levels 1..N-1 are half-step downsamples */
  readonly levels: readonly HTMLCanvasElement[];
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly canvasCount: number;
}

// 4x4 Bayer ordered dithering threshold matrix normalized to [-0.5, +0.5]
const BAYER_4X4 = new Float32Array([
  0 / 16 - 0.5,
  8 / 16 - 0.5,
  2 / 16 - 0.5,
  10 / 16 - 0.5,
  12 / 16 - 0.5,
  4 / 16 - 0.5,
  14 / 16 - 0.5,
  6 / 16 - 0.5,
  3 / 16 - 0.5,
  11 / 16 - 0.5,
  1 / 16 - 0.5,
  9 / 16 - 0.5,
  15 / 16 - 0.5,
  7 / 16 - 0.5,
  13 / 16 - 0.5,
  5 / 16 - 0.5,
]);

function hash2i(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function hash2Vec(ix: number, iy: number, seed: number, axis: 0 | 1): number {
  return hash2i(ix, iy, seed + axis * 1013904223);
}

function wrapInt(v: number, period: number): number {
  const m = v % period;
  return m < 0 ? m + period : m;
}

function fade5(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Tileable 2D value noise on [0, 1] x [0, 1] with integer tile periods.
 * Guaranteed seamless across X = 0..1 and Y = 0..1.
 */
export function tileValueNoise2D(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const px = Math.max(1, periodX | 0);
  const py = Math.max(1, periodY | 0);
  const fx = ((u % 1) + 1) % 1 * px;
  const fy = ((v % 1) + 1) % 1 * py;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade5(fx - x0);
  const ty = fade5(fy - y0);

  const ix0 = wrapInt(x0, px);
  const ix1 = wrapInt(x0 + 1, px);
  const iy0 = wrapInt(y0, py);
  const iy1 = wrapInt(y0 + 1, py);

  const a = hash2i(ix0, iy0, seed);
  const b = hash2i(ix1, iy0, seed);
  const c = hash2i(ix0, iy1, seed);
  const d = hash2i(ix1, iy1, seed);

  const top = a + (b - a) * tx;
  const bot = c + (d - c) * tx;
  return top + (bot - top) * ty;
}

/**
 * Seamless tileable multi-octave fractal Brownian motion in [0, 1].
 */
export function tileFbm2D(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = Math.max(1, basePeriodX | 0);
  let py = Math.max(1, basePeriodY | 0);
  for (let o = 0; o < octaves; o++) {
    sum += tileValueNoise2D(u, v, px, py, seed + o * 7919) * amp;
    norm += amp;
    px *= 2;
    py *= 2;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Domain-warped tileable fBm for organic nebular wisps, plasma curtains, and dust lanes.
 * Returns a seamless value in [0, 1].
 */
export function warpedTileFbm2D(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  warpStrength: number,
  seed: number
): number {
  const wx = tileFbm2D(u + 0.17, v + 0.31, basePeriodX, basePeriodY, Math.min(3, octaves), seed + 311) - 0.5;
  const wy = tileFbm2D(u + 0.63, v + 0.19, basePeriodX, basePeriodY, Math.min(3, octaves), seed + 617) - 0.5;
  return tileFbm2D(u + wx * warpStrength, v + wy * warpStrength, basePeriodX, basePeriodY, octaves, seed);
}

/**
 * Seamless tileable Worley (cellular) noise in [0, 1].
 * Returns nearest-feature distance (0 at cell center, ~1 at filament ridges).
 * `1 - d` yields luminous knots; ridge `Math.abs(d2 - d1)` yields crisp cosmic filament webs.
 */
export function tileWorley2D(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): { d1: number; ridge: number } {
  const px = Math.max(1, periodX | 0);
  const py = Math.max(1, periodY | 0);
  const fx = ((u % 1) + 1) % 1 * px;
  const fy = ((v % 1) + 1) % 1 * py;
  const cx = Math.floor(fx);
  const cy = Math.floor(fy);

  let d1 = 99;
  let d2 = 99;
  for (let oy = -1; oy <= 1; oy++) {
    const ny = cy + oy;
    const wy = wrapInt(ny, py);
    for (let ox = -1; ox <= 1; ox++) {
      const nx = cx + ox;
      const wx = wrapInt(nx, px);
      const pxPos = nx + hash2Vec(wx, wy, seed, 0);
      const pyPos = ny + hash2Vec(wx, wy, seed, 1);
      const dx = pxPos - fx;
      const dy = pyPos - fy;
      const dist = Math.hypot(dx, dy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  const clampedD1 = d1 > 1 ? 1 : d1;
  const ridge = Math.max(0, 1 - Math.min(1, (d2 - d1) * 2.2));
  return { d1: clampedD1, ridge };
}

/**
 * Returns the 4x4 Bayer ordered-dithering threshold offset in [-0.5, +0.5] for pixel (x, y).
 */
export function bayer4x4(x: number, y: number): number {
  return BAYER_4X4[((y & 3) << 2) | (x & 3)];
}

/**
 * Stop tuple for pure CPU write-only Bayer-dithered radial gradients: [offset 0..1, r, g, b, a 0..1].
 */
export type RadialDitherStop = readonly [number, number, number, number, number];

/**
 * Bakes a smooth radial gradient with 4x4 Bayer ordered dithering directly into ImageData.
 * ZERO `ctx.getImageData()` readbacks — eliminates GPU/Skia pipeline flush stalls during baking
 * while completely eradicating 8-bit dark-sky color banding.
 */
export function bakeDitheredRadialCanvas(
  size: number,
  stops: readonly RadialDitherStop[],
  ditherRgb = 1.6,
  ditherAlpha = 1.25,
  aspectY = 1
): HTMLCanvasElement {
  const w = Math.max(8, size | 0);
  const h = Math.max(8, Math.round(w * aspectY));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx || stops.length === 0) return c;

  const img = ctx.createImageData(w, h);
  const d = img.data;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const invRx = 1 / cx;
  const invRy = 1 / cy;
  const lastIdx = stops.length - 1;

  for (let y = 0; y < h; y++) {
    const dy = (y + 0.5 - cy) * invRy;
    const dy2 = dy * dy;
    const rowOff = (y & 3) << 2;
    const yOff = y * w;
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - cx) * invRx;
      const dist2 = dx * dx + dy2;
      if (dist2 >= 1) continue;
      const t = Math.sqrt(dist2);

      // Find surrounding stops
      let i = 0;
      while (i < lastIdx - 1 && stops[i + 1][0] < t) i++;
      const s0 = stops[i];
      const s1 = stops[i + 1] ?? s0;
      const span = s1[0] - s0[0];
      const f = span > 1e-5 ? Math.max(0, Math.min(1, (t - s0[0]) / span)) : 0;

      const a01 = s0[4] + (s1[4] - s0[4]) * f;
      if (a01 <= 0.002) continue;

      const bayer = BAYER_4X4[rowOff | (x & 3)];
      const dr = bayer * ditherRgb;
      const da = bayer * ditherAlpha;
      const r = s0[1] + (s1[1] - s0[1]) * f + dr;
      const g = s0[2] + (s1[2] - s0[2]) * f + dr;
      const b = s0[3] + (s1[3] - s0[3]) * f + dr;
      const a = a01 * 255 + da;

      const idx = (yOff + x) << 2;
      d[idx] = r <= 0 ? 0 : r >= 255 ? 255 : r + 0.5;
      d[idx + 1] = g <= 0 ? 0 : g >= 255 ? 255 : g + 0.5;
      d[idx + 2] = b <= 0 ? 0 : b >= 255 ? 255 : b + 0.5;
      d[idx + 3] = a <= 0 ? 0 : a >= 255 ? 255 : a + 0.5;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Computes DPR-aware bake resolution capped at MAX_SPRITE_DIM (2048).
 */
export function clampBakeDim(logicalPx: number, dpr: number, ecoSky: boolean, maxDim = MAX_SPRITE_DIM): number {
  const effDpr = ecoSky ? Math.min(1.25, Math.max(1, dpr * 0.85)) : Math.min(2, Math.max(1, dpr));
  const raw = Math.round(logicalPx * effDpr);
  return Math.max(8, Math.min(maxDim, raw));
}

/**
 * Builds a 2-3 level MIP pyramid (1x, 0.5x, 0.25x) from a baked high-res canvas.
 * Downsamples cleanly once at bake time so runtime scaling never shimmers.
 */
export function buildMipPyramid(base: HTMLCanvasElement, maxLevels = 3): MipPyramid {
  const levels: HTMLCanvasElement[] = [base];
  let prev = base;
  let bytes = base.width * base.height * 4;
  for (let i = 1; i < maxLevels; i++) {
    const nw = Math.max(8, Math.round(prev.width * 0.5));
    const nh = Math.max(8, Math.round(prev.height * 0.5));
    if (nw >= prev.width && nh >= prev.height) break;
    if (Math.max(nw, nh) < 16) break;
    const c = document.createElement("canvas");
    c.width = nw;
    c.height = nh;
    const g = c.getContext("2d");
    if (g) {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "medium";
      g.drawImage(prev, 0, 0, nw, nh);
    }
    levels.push(c);
    bytes += nw * nh * 4;
    prev = c;
  }
  return {
    levels,
    width: base.width,
    height: base.height,
    bytes,
    canvasCount: levels.length,
  };
}

/**
 * Selects the closest MIP level for the target physical draw size (O(1), 0 allocations).
 * Picks the smallest level whose dimension is >= target * 0.85 to avoid both blur and minification flicker.
 */
export function pickMip(mip: MipPyramid, targetWidthPx: number): HTMLCanvasElement {
  const lvls = mip.levels;
  const n = lvls.length;
  if (n <= 1) return lvls[0];
  // Walk from finest to coarsest while next coarser level still covers >= 85% of target width
  let chosen = lvls[0];
  const threshold = targetWidthPx * 0.85;
  for (let i = 1; i < n; i++) {
    const cand = lvls[i];
    if (cand.width >= threshold) {
      chosen = cand;
    } else {
      break;
    }
  }
  return chosen;
}

export function disposeMipPyramid(mip: MipPyramid | null | undefined): void {
  if (!mip) return;
  for (let i = 0; i < mip.levels.length; i++) {
    const c = mip.levels[i];
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Pure helper for unit testing MIP level selection without DOM canvases.
 */
export function selectMipIndex(levelWidths: readonly number[], targetWidthPx: number): number {
  const n = levelWidths.length;
  if (n <= 1) return 0;
  let chosen = 0;
  const threshold = targetWidthPx * 0.85;
  for (let i = 1; i < n; i++) {
    if (levelWidths[i] >= threshold) {
      chosen = i;
    } else {
      break;
    }
  }
  return chosen;
}

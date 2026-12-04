import { rng } from "./bodyDraw";
import { reportOffscreenUsage } from "./perfDebug";
import {
  bakeDitheredRadialCanvas,
  bayer4x4,
  buildMipPyramid,
  clampBakeDim,
  disposeMipPyramid,
  tileFbm2D,
  tileWorley2D,
  warpedTileFbm2D,
  type MipPyramid,
  type RadialDitherStop,
} from "./rareEventsNoise";

const TAU = Math.PI * 2;
const MAX_CACHE_BYTES = 32 * 1024 * 1024; // Hard ceiling < 40 MB budget

function makeOffscreen(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w | 0);
  c.height = Math.max(1, h | 0);
  return c;
}

/**
 * Renders a compact procedural noise canvas (fast ~1.5-3.5ms bake) which is then smoothly
 * upscaled onto a DPR-high-res layer canvas where crisp vector filaments & dithering live.
 */
function bakeNoiseField(
  w: number,
  h: number,
  evalPixel: (u: number, v: number, outRgba: Float32Array) => void,
  ditherRgb = 1.6,
  ditherAlpha = 1.25
): HTMLCanvasElement {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (!g) return c;
  const img = g.createImageData(w, h);
  const data = img.data;
  const px = new Float32Array(4);
  const invW = 1 / w;
  const invH = 1 / h;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) * invH;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) * invW;
      evalPixel(u, v, px);
      const a0 = px[3];
      if (a0 <= 0.5) continue;
      const bayer = bayer4x4(x, y);
      const dr = bayer * ditherRgb;
      const da = bayer * ditherAlpha;
      const idx = (rowOff + x) << 2;
      const r = px[0] + dr;
      const gr = px[1] + dr;
      const b = px[2] + dr;
      const a = a0 + da;
      data[idx] = r <= 0 ? 0 : r >= 255 ? 255 : r + 0.5;
      data[idx + 1] = gr <= 0 ? 0 : gr >= 255 ? 255 : gr + 0.5;
      data[idx + 2] = b <= 0 ? 0 : b >= 255 ? 255 : b + 0.5;
      data[idx + 3] = a <= 0 ? 0 : a >= 255 ? 255 : a + 0.5;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function drawUpscaled(dst: CanvasRenderingContext2D, src: HTMLCanvasElement, w: number, h: number): void {
  dst.imageSmoothingEnabled = true;
  dst.imageSmoothingQuality = "medium";
  dst.drawImage(src, 0, 0, w, h);
  src.width = 0;
  src.height = 0;
}

function bakeDitheredRadialMip(
  targetSize: number,
  stops: readonly RadialDitherStop[],
  ditherRgb = 1.6,
  ditherAlpha = 1.25,
  aspectY = 1
): MipPyramid {
  const bakeSize = Math.min(128, Math.max(48, targetSize));
  const raw = bakeDitheredRadialCanvas(bakeSize, stops, ditherRgb, ditherAlpha, aspectY);
  const targetH = Math.max(8, Math.round(targetSize * aspectY));
  if (raw.width === targetSize && raw.height === targetH) {
    return buildMipPyramid(raw, 3);
  }
  const c = makeOffscreen(targetSize, targetH);
  const g = c.getContext("2d");
  if (g) {
    drawUpscaled(g, raw, targetSize, targetH);
  }
  return buildMipPyramid(c, 3);
}

function bakeGlowOrbMip(
  size: number,
  coreRgba: string,
  midRgba: string,
  edgeRgba: string
): MipPyramid {
  const c = makeOffscreen(size, size);
  const g = c.getContext("2d");
  if (g) {
    const r = size * 0.5;
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, coreRgba);
    gr.addColorStop(0.32, midRgba);
    gr.addColorStop(1, edgeRgba);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
  }
  return buildMipPyramid(c, 3);
}

function bakeDiffractionCrossMip(
  size: number,
  innerRgba: string,
  midRgba: string,
  arms: 2 | 3,
  thick = 1.4
): MipPyramid {
  const c = makeOffscreen(size, size);
  const g = c.getContext("2d");
  if (g) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    g.save();
    g.translate(cx, cy);
    for (let k = 0; k < arms; k++) {
      g.save();
      g.rotate((k * Math.PI) / arms);
      const len = cx * (k === 0 ? 0.9 : 0.72);
      const sp = g.createLinearGradient(-len, 0, len, 0);
      sp.addColorStop(0, "rgba(255,248,236,0)");
      sp.addColorStop(0.36, midRgba);
      sp.addColorStop(0.5, innerRgba);
      sp.addColorStop(0.64, midRgba);
      sp.addColorStop(1, "rgba(255,248,236,0)");
      g.fillStyle = sp;
      g.fillRect(-len, -thick * 0.5, len * 2, thick);
      g.restore();
    }
    g.restore();
  }
  return buildMipPyramid(c, 3);
}

export interface SpritePack {
  readonly kind: RareSpriteKind;
  canvasCount: number;
  bytes: number;
  ready: boolean;
  /** Advances incremental chunked baking within time budget (ms). Returns true when all layers ready. */
  stepBake: (budgetMs: number) => boolean;
  /** Completes any remaining bake steps synchronously (used only for frozen debug captures). */
  finishSync: () => void;
  dispose: () => void;
}

export type RareSpriteKind =
  | "splitting_bolide"
  | "aurora_curtain"
  | "freighter_convoy"
  | "resonant_pulsar"
  | "supernova_remnant"
  | "eclipse_transit"
  | "meteor_shower";

export interface BolideSprites extends SpritePack {
  readonly kind: "splitting_bolide";
  omenHalo: MipPyramid | null;
  comaOuter: MipPyramid | null;
  comaInner: MipPyramid | null;
  diffraction: MipPyramid | null;
  ionTail: MipPyramid | null;
  ionStream: MipPyramid | null;
  dustTail: MipPyramid | null;
  ember: MipPyramid | null;
}

export interface AuroraSprites extends SpritePack {
  readonly kind: "aurora_curtain";
  zenithVeil: MipPyramid | null;
  /** Horizontally seamless tileable emerald/cyan lower-edge aurora ribbon texture */
  tileCurtainA: MipPyramid | null;
  /** Horizontally seamless tileable teal/azure mid aurora ribbon texture */
  tileCurtainB: MipPyramid | null;
  /** Horizontally seamless tileable amethyst/indigo upper crown ribbon texture */
  tileCurtainC: MipPyramid | null;
}

export interface ConvoySprites extends SpritePack {
  readonly kind: "freighter_convoy";
  leadShip: MipPyramid | null;
  escortNear: MipPyramid | null;
  escortFar: MipPyramid | null;
  ionWakePlume: MipPyramid | null;
  ionWakeCore: MipPyramid | null;
  hullGlint: MipPyramid | null;
  beaconAmber: MipPyramid | null;
  beaconTeal: MipPyramid | null;
}

export interface PulsarSprites extends SpritePack {
  readonly kind: "resonant_pulsar";
  magnetoHalo: MipPyramid | null;
  ring: MipPyramid | null;
  beamWide: MipPyramid | null;
  beamCore: MipPyramid | null;
  core: MipPyramid | null;
  diffraction: MipPyramid | null;
}

export interface SupernovaSprites extends SpritePack {
  readonly kind: "supernova_remnant";
  omenGlow: MipPyramid | null;
  shockwave: MipPyramid | null;
  outerShell: MipPyramid | null;
  innerShellWarm: MipPyramid | null;
  innerShellCool: MipPyramid | null;
  dustKnots: MipPyramid | null;
  remnantCore: MipPyramid | null;
}

export interface EclipseSprites extends SpritePack {
  readonly kind: "eclipse_transit";
  coronaOuter: MipPyramid | null;
  coronaFilaments: MipPyramid | null;
  hostStar: MipPyramid | null;
  occluder: MipPyramid | null;
  diffractionCrescent: MipPyramid | null;
  diffractionSpikes: MipPyramid | null;
}

export interface MeteorShowerSprites extends SpritePack {
  readonly kind: "meteor_shower";
  radiantHalo: MipPyramid | null;
  streakCool: MipPyramid | null;
  streakWarm: MipPyramid | null;
  streakSilver: MipPyramid | null;
  spark: MipPyramid | null;
}

export type RareEventSpritePack =
  | BolideSprites
  | AuroraSprites
  | ConvoySprites
  | PulsarSprites
  | SupernovaSprites
  | EclipseSprites
  | MeteorShowerSprites;

/* =========================================================================
 * Bounded LRU Cache + Idle Pre-Bake Scheduler (Zero >16ms Frame Spikes)
 * ========================================================================= */
interface CacheEntry {
  key: string;
  pack: RareEventSpritePack;
  lastUsed: number;
}

const spriteLru = new Map<string, CacheEntry>();
let lruTick = 0;

function syncCacheReport(): void {
  let canvases = 0;
  let bytes = 0;
  for (const entry of spriteLru.values()) {
    canvases += entry.pack.canvasCount;
    bytes += entry.pack.bytes;
  }
  reportOffscreenUsage("rareEvent", canvases, bytes);
}

function enforceLruBudget(protectKey?: string): void {
  let total = 0;
  for (const e of spriteLru.values()) total += e.pack.bytes;
  if (total <= MAX_CACHE_BYTES) return;
  const sorted = Array.from(spriteLru.values()).sort((a, b) => a.lastUsed - b.lastUsed);
  for (const e of sorted) {
    if (total <= MAX_CACHE_BYTES * 0.78) break;
    if (e.key === protectKey) continue;
    total -= e.pack.bytes;
    e.pack.dispose();
    spriteLru.delete(e.key);
  }
  syncCacheReport();
}

function makePackBase<K extends RareSpriteKind>(
  kind: K,
  steps: Array<() => MipPyramid>,
  assigners: Array<(mip: MipPyramid) => void>,
  getAllMips: () => Array<MipPyramid | null>,
  clearRefs: () => void
) {
  let nextStep = 0;
  let disposed = false;

  const pack = {
    kind,
    canvasCount: 0,
    bytes: 0,
    ready: false,
    stepBake(budgetMs: number): boolean {
      if (disposed) return false;
      if (nextStep >= steps.length) {
        pack.ready = true;
        return true;
      }
      const t0 = performance.now();
      while (nextStep < steps.length) {
        const mip = steps[nextStep]();
        assigners[nextStep](mip);
        pack.canvasCount += mip.canvasCount;
        pack.bytes += mip.bytes;
        nextStep++;
        if (performance.now() - t0 >= budgetMs) break;
      }
      pack.ready = nextStep >= steps.length;
      syncCacheReport();
      enforceLruBudget();
      return pack.ready;
    },
    finishSync(): void {
      if (disposed) return;
      while (nextStep < steps.length) {
        const mip = steps[nextStep]();
        assigners[nextStep](mip);
        pack.canvasCount += mip.canvasCount;
        pack.bytes += mip.bytes;
        nextStep++;
      }
      pack.ready = true;
      syncCacheReport();
      enforceLruBudget();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      const mips = getAllMips();
      for (let i = 0; i < mips.length; i++) {
        disposeMipPyramid(mips[i]);
      }
      clearRefs();
      pack.canvasCount = 0;
      pack.bytes = 0;
      pack.ready = false;
    },
  };
  return pack;
}

/* =========================================================================
 * 1. Splitting Bolide / Dual-Tail Comet (7 Layered Mipmapped Sprites)
 *    Palette: incandescent ivory, glacial sapphire ion, warm champagne-ochre dust, slate-violet edge
 * ========================================================================= */
function createBolidePack(dpr: number, ecoSky: boolean): BolideSprites {
  let omenHalo: MipPyramid | null = null;
  let comaOuter: MipPyramid | null = null;
  let comaInner: MipPyramid | null = null;
  let diffraction: MipPyramid | null = null;
  let ionTail: MipPyramid | null = null;
  let ionStream: MipPyramid | null = null;
  let dustTail: MipPyramid | null = null;
  let ember: MipPyramid | null = null;

  const steps: Array<() => MipPyramid> = [
    // Step 0 (lightweight dithered omen halo for instant frame-0 render)
    () => {
      const s = clampBakeDim(128, dpr, ecoSky, 512);
      return bakeDitheredRadialMip(
        s,
        [
          [0, 232, 222, 198, 0.30],
          [0.32, 146, 194, 232, 0.14],
          [1, 90, 134, 196, 0],
        ],
        1.5,
        1.2
      );
    },
    // Step 1: Outer cool gas coma + subtle chromatic dispersion rim (zero-readback dithered)
    () => {
      const s = clampBakeDim(112, dpr, ecoSky, 512);
      const c = makeOffscreen(s, s);
      const g = c.getContext("2d");
      if (g) {
        const cool = bakeDitheredRadialCanvas(
          Math.min(112, s),
          [
            [0, 186, 226, 250, 0.44],
            [0.35, 136, 188, 236, 0.24],
            [0.7, 96, 146, 212, 0.07],
            [1, 76, 120, 192, 0],
          ],
          1.4,
          1.15
        );
        const warm = bakeDitheredRadialCanvas(
          Math.min(96, s),
          [
            [0, 248, 224, 182, 0.34],
            [0.5, 220, 174, 118, 0.10],
            [1, 190, 138, 86, 0],
          ],
          1.3,
          1.05
        );
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "medium";
        g.drawImage(cool, -s * 0.014, 0, s * 0.94, s * 0.94);
        g.globalCompositeOperation = "lighter";
        g.drawImage(warm, s * 0.172, s * 0.166, s * 0.68, s * 0.68);
        cool.width = cool.height = 0;
        warm.width = warm.height = 0;
      }
      return buildMipPyramid(c, 3);
    },
    // Step 2: Inner warm coma + incandescent pinpoint nucleus
    () => {
      const s = clampBakeDim(72, dpr, ecoSky, 256);
      return bakeGlowOrbMip(
        s,
        "rgba(255, 251, 240, 0.94)",
        "rgba(246, 216, 162, 0.56)",
        "rgba(218, 172, 114, 0)"
      );
    },
    // Step 3: Delicate 6-point low-glare optical diffraction cross + ember mote
    () => {
      const s = clampBakeDim(96, dpr, ecoSky, 384);
      return bakeDiffractionCrossMip(s, "rgba(255,250,238,0.58)", "rgba(194,224,248,0.16)", 3, Math.max(1.2, s * 0.014));
    },
    // Step 4: Straight slender blue-sapphire ion tail with fine ionized filaments
    () => {
      const w = clampBakeDim(320, dpr, ecoSky, 1024);
      const h = clampBakeDim(48, dpr, ecoSky, 256);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const cy = h * 0.5;
        // Domain-warped ionized plasma filaments (baked at compact 80x20 grid -> silky upscale)
        const noise = bakeNoiseField(80, 20, (u, v, out) => {
          const distFromAxis = Math.abs(v - 0.5) * 2;
          const taper = 0.22 + (1 - u) * 0.78;
          const radial = Math.max(0, 1 - distFromAxis / taper);
          const n = warpedTileFbm2D(u * 1.4, v * 1.8, 4, 4, 3, 0.16, 5101);
          const ray = 0.55 + 0.45 * Math.sin(v * Math.PI * 7 + n * 4.5);
          const fadeX = Math.pow(u, 1.35) * (1 - Math.max(0, (u - 0.94) / 0.06));
          const intensity = Math.pow(radial, 1.55) * fadeX * (0.45 + 0.55 * n * ray);
          out[0] = 128 + intensity * 92;
          out[1] = 192 + intensity * 54;
          out[2] = 242 + intensity * 13;
          out[3] = intensity * 192;
        });
        drawUpscaled(g, noise, w, h);

        // Crisp ionized core spine & subtle flanking plasma rays
        const offsets = [-0.15, -0.05, 0, 0.06, 0.14];
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          const isMain = i === 2;
          const gr = g.createLinearGradient(w - 2, cy, w * 0.04, cy + h * off * 2.1);
          gr.addColorStop(0, isMain ? "rgba(232,246,255,0.74)" : "rgba(164,218,250,0.30)");
          gr.addColorStop(0.38, isMain ? "rgba(136,200,248,0.34)" : "rgba(116,178,236,0.12)");
          gr.addColorStop(1, "rgba(86,142,216,0)");
          g.strokeStyle = gr;
          g.lineWidth = isMain ? Math.max(1.4, h * 0.045) : Math.max(0.8, h * 0.022);
          g.beginPath();
          g.moveTo(w - 2, cy);
          g.lineTo(w * 0.04, cy + h * off * 2.1);
          g.stroke();
        }
      }
      return buildMipPyramid(c, 3);
    },
    // Step 5: Seamless horizontally tileable plasma filament texture for scrolling flow along ion tail
    () => {
      const w = clampBakeDim(160, dpr, ecoSky, 512);
      const h = clampBakeDim(28, dpr, ecoSky, 128);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const noise = bakeNoiseField(64, 16, (u, v, out) => {
          const rad = 1 - Math.abs(v - 0.5) * 2;
          const n = tileFbm2D(u, v, 5, 3, 3, 5237);
          const wisp = Math.max(0, n - 0.42) * 1.7;
          const a = Math.pow(Math.max(0, rad), 1.6) * wisp * 135;
          out[0] = 178;
          out[1] = 226;
          out[2] = 255;
          out[3] = a;
        });
        drawUpscaled(g, noise, w, h);
      }
      return buildMipPyramid(c, 2);
    },
    // Step 6: Curved, wider, softer warm champagne-ochre fBm dust tail
    () => {
      const w = clampBakeDim(340, dpr, ecoSky, 1024);
      const h = clampBakeDim(112, dpr, ecoSky, 512);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        // Curved parabolic dust envelope with domain-warped fBm clumping (88x32 compact noise)
        const noise = bakeNoiseField(88, 32, (u, v, out) => {
          // Head near u = 0.96, v = 0.28; tail bends downward smoothly to v = 0.76 at u = 0.04
          const distFromHead = 1 - u;
          const spineV = 0.28 + 0.48 * distFromHead * distFromHead;
          const halfWidth = 0.05 + 0.34 * Math.pow(distFromHead, 0.85);
          const dv = Math.abs(v - spineV) / halfWidth;
          if (dv >= 1) {
            out[0] = out[1] = out[2] = out[3] = 0;
            return;
          }
          const cross = Math.pow(1 - dv, 1.75);
          const along = Math.pow(u, 1.25) * (1 - Math.max(0, (u - 0.95) / 0.05));
          const n = warpedTileFbm2D(u * 1.5, v * 1.6, 4, 4, 3, 0.18, 5381);
          const intensity = cross * along * (0.52 + 0.48 * n);
          out[0] = 216 + intensity * 38;
          out[1] = 162 + intensity * 68;
          out[2] = 104 + intensity * 72;
          out[3] = intensity * 176;
        });
        drawUpscaled(g, noise, w, h);

        // Subtle curved luminous dust ridge
        const hx = w * 0.96;
        const hy = h * 0.28;
        const gr = g.createLinearGradient(hx, hy, w * 0.1, h * 0.74);
        gr.addColorStop(0, "rgba(255, 240, 206, 0.56)");
        gr.addColorStop(0.42, "rgba(236, 186, 124, 0.22)");
        gr.addColorStop(1, "rgba(196, 134, 82, 0)");
        g.strokeStyle = gr;
        g.lineWidth = Math.max(3, h * 0.075);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(hx, hy);
        g.quadraticCurveTo(w * 0.56, h * 0.40, w * 0.12, h * 0.72);
        g.stroke();
      }
      return buildMipPyramid(c, 3);
    },
    // Step 7: Glowing warm ember stardust mote
    () => {
      const s = clampBakeDim(36, dpr, ecoSky, 128);
      return bakeGlowOrbMip(
        s,
        "rgba(255, 244, 214, 0.88)",
        "rgba(238, 186, 118, 0.44)",
        "rgba(198, 136, 80, 0)"
      );
    },
  ];

  const assigners: Array<(mip: MipPyramid) => void> = [
    (m) => { omenHalo = m; },
    (m) => { comaOuter = m; },
    (m) => { comaInner = m; },
    (m) => { diffraction = m; },
    (m) => { ionTail = m; },
    (m) => { ionStream = m; },
    (m) => { dustTail = m; },
    (m) => { ember = m; },
  ];

  const base = makePackBase(
    "splitting_bolide",
    steps,
    assigners,
    () => [omenHalo, comaOuter, comaInner, diffraction, ionTail, ionStream, dustTail, ember],
    () => {
      omenHalo = comaOuter = comaInner = diffraction = ionTail = ionStream = dustTail = ember = null;
    }
  );

  return Object.defineProperties(base, {
    omenHalo: { get: () => omenHalo, enumerable: true },
    comaOuter: { get: () => comaOuter, enumerable: true },
    comaInner: { get: () => comaInner, enumerable: true },
    diffraction: { get: () => diffraction, enumerable: true },
    ionTail: { get: () => ionTail, enumerable: true },
    ionStream: { get: () => ionStream, enumerable: true },
    dustTail: { get: () => dustTail, enumerable: true },
    ember: { get: () => ember, enumerable: true },
  }) as BolideSprites;
}

/* =========================================================================
 * 2. Solar-Wind Aurora Curtain (4-6 Vertically Striated Flowing Curtains)
 *    Seamless X-tileable fBm + vertical magnetic rays + crisp lower rim + upper fade + Bayer dither
 * ========================================================================= */
function bakeTileableAuroraStrip(
  w: number,
  h: number,
  seed: number,
  botRgb: [number, number, number],
  midRgb: [number, number, number],
  topRgb: [number, number, number],
  peakAlpha: number,
  periodX: number
): MipPyramid {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (g) {
    // 1. Tileable domain-warped fBm + fine vertical striated ray curtains on compact 96x56 grid
    const noise = bakeNoiseField(96, 56, (u, v, out) => {
      // v=0 is upper fade edge, v=1 is lower bright emission border
      const ribbonWave = 0.06 * Math.sin(u * TAU * 2 + seed * 0.01) + 0.03 * Math.cos(u * TAU * 3 - seed * 0.02);
      const localV = v + ribbonWave;
      // Sharp-but-silky luminous lower border at localV ~ 0.84, gentle fade to 0 at bottom (0.98) and top (0.04)
      const lowerEdge = localV > 0.84
        ? Math.max(0, 1 - (localV - 0.84) / 0.14)
        : Math.pow(Math.max(0, localV / 0.84), 1.35);
      const lowerRimGlow = Math.exp(-Math.pow((localV - 0.82) / 0.095, 2));

      // High-frequency vertical field-aligned striation + slower warped plasma clouds (seamless in X!)
      const fineRay = tileFbm2D(u, localV * 0.25, periodX * 3, 2, 3, seed + 17);
      const warpCloud = warpedTileFbm2D(u, localV * 0.7, periodX, 3, 3, 0.14, seed + 97);
      const rayMod = 0.34 + 0.66 * Math.pow(fineRay, 1.35) * (0.45 + 0.55 * warpCloud);

      // Vertical color gradient: lower emission border -> mid veil -> upper crown
      const tLow = Math.max(0, Math.min(1, (localV - 0.42) / 0.44));
      const tTop = Math.max(0, Math.min(1, 1 - localV / 0.52));
      const tMid = Math.max(0, 1 - tLow - tTop);

      const r = botRgb[0] * tLow + midRgb[0] * tMid + topRgb[0] * tTop + lowerRimGlow * 28;
      const gr = botRgb[1] * tLow + midRgb[1] * tMid + topRgb[1] * tTop + lowerRimGlow * 34;
      const b = botRgb[2] * tLow + midRgb[2] * tMid + topRgb[2] * tTop + lowerRimGlow * 22;

      const alpha = (lowerEdge * 0.78 + lowerRimGlow * 0.52) * rayMod * peakAlpha;
      out[0] = r;
      out[1] = gr;
      out[2] = b;
      out[3] = Math.min(245, alpha * 255);
    });
    drawUpscaled(g, noise, w, h);

    // 2. Crisp ultra-delicate vertical emission threads baked in tileable X coordinates
    const R = rng(seed + 409);
    const rayGrad = g.createLinearGradient(0, h * 0.92, 0, h * 0.06);
    rayGrad.addColorStop(0, `rgba(${botRgb[0]},${botRgb[1]},${botRgb[2]},0)`);
    rayGrad.addColorStop(0.16, `rgba(${Math.min(255, botRgb[0] + 35)},${Math.min(255, botRgb[1] + 24)},${Math.min(255, botRgb[2] + 22)},0.76)`);
    rayGrad.addColorStop(0.5, `rgba(${midRgb[0]},${midRgb[1]},${midRgb[2]},0.36)`);
    rayGrad.addColorStop(0.84, `rgba(${topRgb[0]},${topRgb[1]},${topRgb[2]},0.10)`);
    rayGrad.addColorStop(1, `rgba(${topRgb[0]},${topRgb[1]},${topRgb[2]},0)`);
    g.fillStyle = rayGrad;
    const threadCount = 26;
    for (let i = 0; i < threadCount; i++) {
      const x = ((i + R() * 0.85) / threadCount) * w;
      const rw = Math.max(1.1, w * (0.004 + R() * 0.008));
      const topY = h * (0.06 + R() * 0.28);
      const botY = h * (0.76 + R() * 0.14);
      g.globalAlpha = peakAlpha * (0.18 + R() * 0.34);
      g.fillRect(x - rw * 0.5, topY, rw, botY - topY);
    }
    g.globalAlpha = 1;
  }
  return buildMipPyramid(c, 3);
}

function createAuroraPack(dpr: number, ecoSky: boolean): AuroraSprites {
  let zenithVeil: MipPyramid | null = null;
  let tileCurtainA: MipPyramid | null = null;
  let tileCurtainB: MipPyramid | null = null;
  let tileCurtainC: MipPyramid | null = null;

  const w = clampBakeDim(280, dpr, ecoSky, 768);
  const h = clampBakeDim(164, dpr, ecoSky, 512);
  const hHigh = clampBakeDim(136, dpr, ecoSky, 384);

  const steps: Array<() => MipPyramid> = [
    // Step 0: Lightweight soft dithered zenith atmospheric veil (instant frame-0 omen)
    () =>
      bakeDitheredRadialMip(
        clampBakeDim(220, dpr, ecoSky, 512),
        [
          [0, 104, 206, 186, 0.24],
          [0.45, 108, 172, 212, 0.12],
          [0.78, 138, 134, 202, 0.05],
          [1, 96, 110, 178, 0],
        ],
        1.6,
        1.3,
        0.5
      ),
    // Step 1: Lower emerald-mint luminous border curtain (seamless X tile)
    () => bakeTileableAuroraStrip(w, h, 4109, [122, 224, 186], [96, 194, 198], [122, 152, 208], 0.56, 5),
    // Step 2: Mid glacial-cyan / teal curtain (seamless X tile)
    () => bakeTileableAuroraStrip(w, h, 4217, [106, 210, 214], [116, 180, 224], [156, 140, 212], 0.48, 4),
    // Step 3: Upper dusty-amethyst / rose-violet curtain (seamless X tile)
    () => bakeTileableAuroraStrip(w, hHigh, 4331, [126, 182, 220], [162, 138, 212], [186, 144, 206], 0.36, 3),
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { zenithVeil = m; },
    (m) => { tileCurtainA = m; },
    (m) => { tileCurtainB = m; },
    (m) => { tileCurtainC = m; },
  ];

  const base = makePackBase(
    "aurora_curtain",
    steps,
    assigners,
    () => [zenithVeil, tileCurtainA, tileCurtainB, tileCurtainC],
    () => { zenithVeil = tileCurtainA = tileCurtainB = tileCurtainC = null; }
  );

  return Object.defineProperties(base, {
    zenithVeil: { get: () => zenithVeil, enumerable: true },
    tileCurtainA: { get: () => tileCurtainA, enumerable: true },
    tileCurtainB: { get: () => tileCurtainB, enumerable: true },
    tileCurtainC: { get: () => tileCurtainC, enumerable: true },
  }) as AuroraSprites;
}

/* =========================================================================
 * 3. Deep-Space Freighter Convoy (7 Layered Mipmapped Sprites)
 *    Armored silhouettes + hull panels + specular glint + 2-layer ion wake + calm breathing beacons
 * ========================================================================= */
function bakeFreighterHullMip(
  w: number,
  h: number,
  hullRgb: string,
  rimRgb: string,
  windowAlpha: number,
  isLead: boolean
): MipPyramid {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (g) {
    const cy = h * 0.54;
    // Main fuselage silhouette (nose pointing right)
    const hullGrad = g.createLinearGradient(0, cy - h * 0.34, 0, cy + h * 0.3);
    hullGrad.addColorStop(0, `rgba(${rimRgb}, 0.86)`);
    hullGrad.addColorStop(0.24, `rgba(${hullRgb}, 0.96)`);
    hullGrad.addColorStop(0.75, "rgba(15, 23, 34, 0.98)");
    hullGrad.addColorStop(1, "rgba(8, 13, 21, 0.99)");
    g.fillStyle = hullGrad;
    g.beginPath();
    g.moveTo(w * 0.13, cy - h * 0.12);
    g.lineTo(w * 0.33, cy - h * 0.17);
    g.lineTo(w * 0.41, cy - h * (isLead ? 0.35 : 0.27));
    g.lineTo(w * 0.63, cy - h * (isLead ? 0.35 : 0.27));
    g.lineTo(w * 0.69, cy - h * 0.16);
    g.lineTo(w * 0.89, cy - h * 0.08);
    g.lineTo(w * 0.96, cy + h * 0.02);
    g.lineTo(w * 0.87, cy + h * 0.16);
    g.lineTo(w * 0.19, cy + h * 0.18);
    g.lineTo(w * 0.11, cy + h * 0.08);
    g.closePath();
    g.fill();

    // Subtle armored hull panel ribs
    g.strokeStyle = "rgba(8, 12, 20, 0.46)";
    g.lineWidth = Math.max(0.8, w * 0.006);
    for (let i = 0; i < (isLead ? 5 : 3); i++) {
      const px = w * (0.26 + i * (isLead ? 0.12 : 0.18));
      g.beginPath();
      g.moveTo(px, cy - h * 0.14);
      g.lineTo(px, cy + h * 0.15);
      g.stroke();
    }

    // Modular cargo bays + antenna spire on lead freighter
    if (isLead) {
      g.fillStyle = "rgba(18, 29, 43, 0.96)";
      for (let i = 0; i < 4; i++) {
        const px = w * (0.27 + i * 0.132);
        g.fillRect(px, cy + h * 0.08, w * 0.102, h * 0.145);
        g.fillStyle = `rgba(${rimRgb}, 0.20)`;
        g.fillRect(px, cy + h * 0.08, w * 0.102, Math.max(1, h * 0.025));
        g.fillStyle = "rgba(18, 29, 43, 0.96)";
      }
      g.strokeStyle = `rgba(${rimRgb}, 0.56)`;
      g.lineWidth = Math.max(1, w * 0.007);
      g.beginPath();
      g.moveTo(w * 0.54, cy - h * 0.35);
      g.lineTo(w * 0.54, cy - h * 0.47);
      g.moveTo(w * 0.48, cy - h * 0.35);
      g.lineTo(w * 0.48, cy - h * 0.42);
      g.stroke();
    }

    // Crisp starlight dorsal rimlight
    g.strokeStyle = `rgba(${rimRgb}, 0.48)`;
    g.lineWidth = Math.max(1, h * 0.024);
    g.beginPath();
    g.moveTo(w * 0.15, cy - h * 0.12);
    g.lineTo(w * 0.33, cy - h * 0.17);
    g.lineTo(w * 0.41, cy - h * (isLead ? 0.35 : 0.27));
    g.lineTo(w * 0.63, cy - h * (isLead ? 0.35 : 0.27));
    g.lineTo(w * 0.89, cy - h * 0.08);
    g.stroke();

    // Warm tungsten cabin portholes with tiny soft glow
    const count = isLead ? 7 : 4;
    for (let i = 0; i < count; i++) {
      const px = w * (0.33 + i * (isLead ? 0.066 : 0.11));
      const py = cy - h * 0.04;
      const pw = Math.max(1.6, w * (isLead ? 0.017 : 0.019));
      const ph = Math.max(1.2, h * 0.036);
      g.fillStyle = `rgba(255, 224, 168, ${windowAlpha.toFixed(3)})`;
      g.fillRect(px, py, pw, ph);
    }
    if (isLead) {
      g.fillStyle = `rgba(255, 222, 160, ${(windowAlpha * 0.92).toFixed(3)})`;
      g.fillRect(w * 0.525, cy - h * 0.28, w * 0.044, Math.max(1.6, h * 0.045));
    }
  }
  return buildMipPyramid(c, 3);
}

function createConvoyPack(dpr: number, ecoSky: boolean): ConvoySprites {
  let leadShip: MipPyramid | null = null;
  let escortNear: MipPyramid | null = null;
  let escortFar: MipPyramid | null = null;
  let ionWakePlume: MipPyramid | null = null;
  let ionWakeCore: MipPyramid | null = null;
  let hullGlint: MipPyramid | null = null;
  let beaconAmber: MipPyramid | null = null;
  let beaconTeal: MipPyramid | null = null;

  const steps: Array<() => MipPyramid> = [
    () =>
      bakeFreighterHullMip(
        clampBakeDim(164, dpr, ecoSky, 512),
        clampBakeDim(54, dpr, ecoSky, 256),
        "36,50,68",
        "162,196,228",
        0.76,
        true
      ),
    () =>
      bakeFreighterHullMip(
        clampBakeDim(108, dpr, ecoSky, 384),
        clampBakeDim(38, dpr, ecoSky, 192),
        "30,42,60",
        "140,178,216",
        0.64,
        false
      ),
    () =>
      bakeFreighterHullMip(
        clampBakeDim(84, dpr, ecoSky, 256),
        clampBakeDim(30, dpr, ecoSky, 128),
        "24,35,52",
        "118,156,196",
        0.50,
        false
      ),
    // Wide fBm-feathered ion exhaust dispersion plume
    () => {
      const w = clampBakeDim(112, dpr, ecoSky, 384);
      const h = clampBakeDim(32, dpr, ecoSky, 128);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const noise = bakeNoiseField(56, 18, (u, v, out) => {
          const rad = Math.abs(v - 0.5) * 2;
          const cone = 0.24 + (1 - u) * 0.76;
          const env = Math.max(0, 1 - rad / cone);
          const n = tileFbm2D(u * 1.6, v * 1.4, 4, 3, 3, 6103);
          const a = Math.pow(env, 1.7) * Math.pow(u, 1.35) * (0.52 + 0.48 * n);
          out[0] = 114 + a * 90;
          out[1] = 194 + a * 52;
          out[2] = 236 + a * 18;
          out[3] = a * 172;
        });
        drawUpscaled(g, noise, w, h);
      }
      return buildMipPyramid(c, 3);
    },
    // Tight inner ion core jet
    () => {
      const w = clampBakeDim(68, dpr, ecoSky, 256);
      const h = clampBakeDim(16, dpr, ecoSky, 64);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const cy = h * 0.5;
        const gr = g.createLinearGradient(w, cy, 0, cy);
        gr.addColorStop(0, "rgba(222, 246, 255, 0.86)");
        gr.addColorStop(0.35, "rgba(136, 210, 244, 0.42)");
        gr.addColorStop(1, "rgba(86, 156, 214, 0)");
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(w, cy - h * 0.2);
        g.quadraticCurveTo(w * 0.45, cy - h * 0.34, 0, cy);
        g.quadraticCurveTo(w * 0.45, cy + h * 0.34, w, cy + h * 0.2);
        g.closePath();
        g.fill();
      }
      return buildMipPyramid(c, 2);
    },
    // Ultra-subtle specular hull starlight glint
    () => {
      const s = clampBakeDim(40, dpr, ecoSky, 128);
      return bakeDiffractionCrossMip(s, "rgba(232,244,255,0.52)", "rgba(164,204,238,0.14)", 2, Math.max(1.0, s * 0.025));
    },
    () =>
      bakeGlowOrbMip(
        clampBakeDim(28, dpr, ecoSky, 128),
        "rgba(255, 232, 184, 0.90)",
        "rgba(228, 174, 108, 0.38)",
        "rgba(204, 146, 82, 0)"
      ),
    () =>
      bakeGlowOrbMip(
        clampBakeDim(28, dpr, ecoSky, 128),
        "rgba(208, 244, 255, 0.86)",
        "rgba(114, 202, 236, 0.34)",
        "rgba(84, 166, 212, 0)"
      ),
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { leadShip = m; },
    (m) => { escortNear = m; },
    (m) => { escortFar = m; },
    (m) => { ionWakePlume = m; },
    (m) => { ionWakeCore = m; },
    (m) => { hullGlint = m; },
    (m) => { beaconAmber = m; },
    (m) => { beaconTeal = m; },
  ];

  const base = makePackBase(
    "freighter_convoy",
    steps,
    assigners,
    () => [leadShip, escortNear, escortFar, ionWakePlume, ionWakeCore, hullGlint, beaconAmber, beaconTeal],
    () => {
      leadShip = escortNear = escortFar = ionWakePlume = ionWakeCore = hullGlint = beaconAmber = beaconTeal = null;
    }
  );

  return Object.defineProperties(base, {
    leadShip: { get: () => leadShip, enumerable: true },
    escortNear: { get: () => escortNear, enumerable: true },
    escortFar: { get: () => escortFar, enumerable: true },
    ionWakePlume: { get: () => ionWakePlume, enumerable: true },
    ionWakeCore: { get: () => ionWakeCore, enumerable: true },
    hullGlint: { get: () => hullGlint, enumerable: true },
    beaconAmber: { get: () => beaconAmber, enumerable: true },
    beaconTeal: { get: () => beaconTeal, enumerable: true },
  }) as ConvoySprites;
}

/* =========================================================================
 * 4. Resonant Pulsar (6 Layered Mipmapped Sprites, calm >= 2s modulation)
 *    fBm magnetosphere halo + feathered twin beam cone + collimated core + chromatic ring + diffraction
 * ========================================================================= */
function createPulsarPack(dpr: number, ecoSky: boolean): PulsarSprites {
  let magnetoHalo: MipPyramid | null = null;
  let ring: MipPyramid | null = null;
  let beamWide: MipPyramid | null = null;
  let beamCore: MipPyramid | null = null;
  let core: MipPyramid | null = null;
  let diffraction: MipPyramid | null = null;

  const steps: Array<() => MipPyramid> = [
    // Step 0: Dithered low-sat fBm synchrotron magnetosphere nebula
    () => {
      const s = clampBakeDim(184, dpr, ecoSky, 512);
      const c = makeOffscreen(s, s);
      const g = c.getContext("2d");
      if (g) {
        const noise = bakeNoiseField(72, 72, (u, v, out) => {
          const dx = (u - 0.5) * 2;
          const dy = (v - 0.5) * 2;
          const r = Math.hypot(dx, dy);
          if (r >= 1) {
            out[0] = out[1] = out[2] = out[3] = 0;
            return;
          }
          const radial = Math.pow(1 - r, 2.0);
          const n = warpedTileFbm2D(u, v, 4, 4, 3, 0.16, 8111);
          const intensity = radial * (0.42 + 0.58 * n);
          out[0] = 112 + intensity * 68;
          out[1] = 156 + intensity * 72;
          out[2] = 228 + intensity * 26;
          out[3] = intensity * 110;
        });
        drawUpscaled(g, noise, s, s);
      }
      return buildMipPyramid(c, 3);
    },
    // Step 1: Feathered concentric magnetic wave ring with subtle chromatic fringe (dithered, zero readback)
    () =>
      bakeDitheredRadialMip(
        clampBakeDim(176, dpr, ecoSky, 512),
        [
          [0, 136, 152, 232, 0],
          [0.62, 136, 152, 232, 0],
          [0.78, 154, 174, 240, 0.14],
          [0.86, 186, 224, 252, 0.38],
          [0.91, 132, 198, 246, 0.14],
          [0.97, 104, 168, 232, 0],
          [1, 104, 168, 232, 0],
        ],
        1.4,
        1.15
      ),
    // Step 2: Wide feathered relativistic outer beam cone
    () => {
      const w = clampBakeDim(320, dpr, ecoSky, 1024);
      const h = clampBakeDim(88, dpr, ecoSky, 384);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const noise = bakeNoiseField(84, 28, (u, v, out) => {
          const ax = Math.abs(u - 0.5) * 2; // 0 at center .. 1 at tips
          const ay = Math.abs(v - 0.5) * 2;
          const halfCone = 0.08 + ax * 0.78;
          const cross = Math.max(0, 1 - ay / halfCone);
          const along = Math.pow(Math.max(0, 1 - ax), 1.4);
          const n = tileFbm2D(u * 1.4, v * 1.6, 5, 3, 3, 8221);
          const val = Math.pow(cross, 1.85) * along * (0.58 + 0.42 * n);
          out[0] = 132 + val * 96;
          out[1] = 192 + val * 58;
          out[2] = 244 + val * 11;
          out[3] = val * 158;
        });
        drawUpscaled(g, noise, w, h);
      }
      return buildMipPyramid(c, 3);
    },
    // Step 3: Collimated silky inner lighthouse beam spine
    () => {
      const w = clampBakeDim(300, dpr, ecoSky, 1024);
      const h = clampBakeDim(36, dpr, ecoSky, 192);
      const c = makeOffscreen(w, h);
      const g = c.getContext("2d");
      if (g) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        for (const dir of [-1, 1]) {
          const tipX = cx + dir * (cx - 4);
          const gr = g.createLinearGradient(cx, cy, tipX, cy);
          gr.addColorStop(0, "rgba(240, 250, 255, 0.78)");
          gr.addColorStop(0.32, "rgba(164, 218, 252, 0.34)");
          gr.addColorStop(0.75, "rgba(114, 174, 240, 0.08)");
          gr.addColorStop(1, "rgba(88, 146, 222, 0)");
          g.fillStyle = gr;
          g.beginPath();
          g.moveTo(cx, cy - h * 0.04);
          g.lineTo(tipX, cy - h * 0.28);
          g.lineTo(tipX, cy + h * 0.28);
          g.lineTo(cx, cy + h * 0.04);
          g.closePath();
          g.fill();
        }
        g.globalCompositeOperation = "destination-in";
        const vm = g.createLinearGradient(0, 0, 0, h);
        vm.addColorStop(0, "rgba(255,255,255,0)");
        vm.addColorStop(0.28, "rgba(255,255,255,0.92)");
        vm.addColorStop(0.5, "rgba(255,255,255,1)");
        vm.addColorStop(0.72, "rgba(255,255,255,0.92)");
        vm.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = vm;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = "source-over";
      }
      return buildMipPyramid(c, 3);
    },
    // Step 4: Neutron core with subtle chromatic fringe (dithered, zero readback)
    () =>
      bakeDitheredRadialMip(
        clampBakeDim(112, dpr, ecoSky, 384),
        [
          [0, 246, 252, 255, 0.94],
          [0.12, 188, 228, 255, 0.72],
          [0.32, 126, 184, 244, 0.26],
          [0.65, 92, 142, 220, 0.07],
          [1, 70, 112, 196, 0],
        ],
        1.3,
        1.1
      ),
    // Step 5: Delicate counter-rotating 4-point diffraction star spikes
    () => {
      const s = clampBakeDim(116, dpr, ecoSky, 384);
      return bakeDiffractionCrossMip(s, "rgba(240,248,255,0.60)", "rgba(176,216,252,0.16)", 2, Math.max(1.2, s * 0.013));
    },
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { magnetoHalo = m; },
    (m) => { ring = m; },
    (m) => { beamWide = m; },
    (m) => { beamCore = m; },
    (m) => { core = m; },
    (m) => { diffraction = m; },
  ];

  const base = makePackBase(
    "resonant_pulsar",
    steps,
    assigners,
    () => [magnetoHalo, ring, beamWide, beamCore, core, diffraction],
    () => { magnetoHalo = ring = beamWide = beamCore = core = diffraction = null; }
  );

  return Object.defineProperties(base, {
    magnetoHalo: { get: () => magnetoHalo, enumerable: true },
    ring: { get: () => ring, enumerable: true },
    beamWide: { get: () => beamWide, enumerable: true },
    beamCore: { get: () => beamCore, enumerable: true },
    core: { get: () => core, enumerable: true },
    diffraction: { get: () => diffraction, enumerable: true },
  }) as PulsarSprites;
}

/* =========================================================================
 * 5. Supernova Remnant (7 Layered Mipmapped Sprites + Temperature Cooling)
 *    Pre-omen -> expanding amber inner shell -> cooling rose-violet shell + cyan Worley/fBm outer shell + shockwave
 * ========================================================================= */
function bakeWorleyNebulaShellMip(
  size: number,
  seed: number,
  primaryRgb: [number, number, number],
  accentRgb: [number, number, number],
  innerFrac: number,
  outerFrac: number,
  peakAlpha: number
): MipPyramid {
  const c = makeOffscreen(size, size);
  const g = c.getContext("2d");
  if (g) {
    // 1. Compact 88x88 Worley cellular filament web + domain-warped fBm radial shell
    const noise = bakeNoiseField(88, 88, (u, v, out) => {
      const dx = (u - 0.5) * 2;
      const dy = (v - 0.5) * 2;
      const r = Math.hypot(dx, dy);
      if (r >= 0.98) {
        out[0] = out[1] = out[2] = out[3] = 0;
        return;
      }
      const midR = (innerFrac + outerFrac) * 0.5;
      const halfSpan = Math.max(0.12, (outerFrac - innerFrac) * 0.55);
      const radialDist = Math.abs(r - midR) / halfSpan;
      const shellEnv = radialDist >= 1.35 ? 0 : Math.pow(Math.max(0, 1 - radialDist / 1.35), 1.6);
      if (shellEnv <= 0.005) {
        out[0] = out[1] = out[2] = out[3] = 0;
        return;
      }
      const wf = warpedTileFbm2D(u, v, 5, 5, 3, 0.14, seed);
      const cell = tileWorley2D(u + (wf - 0.5) * 0.08, v + (wf - 0.5) * 0.08, 6, 6, seed + 503);
      // Combine wispy fBm veil + cellular shockwave filament ridges
      const filament = Math.pow(cell.ridge, 1.55) * 0.65 + wf * 0.45;
      const mixAccent = Math.max(0, Math.min(1, (r - innerFrac) / Math.max(0.1, outerFrac - innerFrac)));
      out[0] = primaryRgb[0] + (accentRgb[0] - primaryRgb[0]) * mixAccent;
      out[1] = primaryRgb[1] + (accentRgb[1] - primaryRgb[1]) * mixAccent;
      out[2] = primaryRgb[2] + (accentRgb[2] - primaryRgb[2]) * mixAccent;
      out[3] = Math.min(235, shellEnv * (0.28 + 0.72 * filament) * peakAlpha * 255);
    });
    drawUpscaled(g, noise, size, size);

    // 2. Crisp Veil-Nebula delicate arc wisps on top
    const R = rng(seed + 911);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const maxR = size * 0.48;
    g.lineCap = "round";
    for (let i = 0; i < 18; i++) {
      const a0 = R() * TAU;
      const span = 0.28 + R() * 0.78;
      const rad = maxR * (innerFrac + R() * (outerFrac - innerFrac) * 0.92);
      const col = R() < 0.58 ? primaryRgb : accentRgb;
      const a = (0.06 + R() * 0.13) * peakAlpha;
      g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${a.toFixed(3)})`;
      g.lineWidth = Math.max(1.1, size * (0.005 + R() * 0.011));
      g.beginPath();
      g.arc(cx + (R() - 0.5) * size * 0.03, cy + (R() - 0.5) * size * 0.03, rad, a0, a0 + span);
      g.stroke();
    }
  }
  return buildMipPyramid(c, 3);
}

function createSupernovaPack(dpr: number, ecoSky: boolean): SupernovaSprites {
  let omenGlow: MipPyramid | null = null;
  let shockwave: MipPyramid | null = null;
  let outerShell: MipPyramid | null = null;
  let innerShellWarm: MipPyramid | null = null;
  let innerShellCool: MipPyramid | null = null;
  let dustKnots: MipPyramid | null = null;
  let remnantCore: MipPyramid | null = null;

  const outS = clampBakeDim(240, dpr, ecoSky, 640);
  const inS = clampBakeDim(196, dpr, ecoSky, 512);

  const steps: Array<() => MipPyramid> = [
    // Step 0: Quiet pre-nova pearl-gold dithered omen glow (instant frame-0)
    () =>
      bakeDitheredRadialMip(
        clampBakeDim(112, dpr, ecoSky, 384),
        [
          [0, 248, 236, 206, 0.54],
          [0.32, 218, 182, 134, 0.20],
          [1, 148, 152, 198, 0],
        ],
        1.5,
        1.25
      ),
    // Step 1: Ultra-faint spherical expanding shockwave ring with chromatic fringe (dithered, zero readback)
    () =>
      bakeDitheredRadialMip(
        outS,
        [
          [0, 164, 206, 242, 0],
          [0.76, 164, 206, 242, 0],
          [0.87, 154, 198, 240, 0.11],
          [0.93, 214, 232, 250, 0.28],
          [0.96, 182, 154, 224, 0.12],
          [1, 132, 168, 226, 0],
        ],
        1.5,
        1.25
      ),
    // Step 2: Outer ionized pale-cyan / indigo Worley+fBm filament shell
    () => bakeWorleyNebulaShellMip(outS, 7103, [120, 188, 232], [150, 146, 218], 0.48, 0.94, 0.68),
    // Step 3: Warm amber-ochre freshly heated inner ejecta shell (early phase)
    () => bakeWorleyNebulaShellMip(inS, 7219, [232, 178, 122], [214, 136, 128], 0.26, 0.84, 0.64),
    // Step 4: Cooling dusty-rose / violet aged inner ejecta shell (late cooling phase)
    () => bakeWorleyNebulaShellMip(inS, 7351, [196, 138, 164], [148, 134, 206], 0.30, 0.88, 0.56),
    // Step 5: Fine micro-star knots & cosmic dust specks
    () => {
      const s = clampBakeDim(184, dpr, ecoSky, 512);
      const c = makeOffscreen(s, s);
      const g = c.getContext("2d");
      if (g) {
        const R = rng(7499);
        const h = s * 0.5;
        for (let i = 0; i < 36; i++) {
          const ang = R() * TAU;
          const dist = h * (0.24 + R() * 0.62);
          const x = h + Math.cos(ang) * dist;
          const y = h + Math.sin(ang) * dist;
          const r = Math.max(1.2, s * (0.008 + R() * 0.015));
          const warm = R() < 0.52;
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, warm ? "rgba(250,224,182,0.68)" : "rgba(186,222,250,0.64)");
          gr.addColorStop(1, "rgba(140,170,220,0)");
          g.fillStyle = gr;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
      return buildMipPyramid(c, 3);
    },
    // Step 6: Cooling white-dwarf ember core + ultra-faint diffraction cross
    () => {
      const s = clampBakeDim(76, dpr, ecoSky, 256);
      const c = makeOffscreen(s, s);
      const g = c.getContext("2d");
      if (g) {
        const h = s * 0.5;
        const gr = g.createRadialGradient(h, h, 0, h, h, h);
        gr.addColorStop(0, "rgba(246, 250, 255, 0.90)");
        gr.addColorStop(0.22, "rgba(182, 214, 246, 0.42)");
        gr.addColorStop(0.58, "rgba(136, 174, 228, 0.10)");
        gr.addColorStop(1, "rgba(100, 140, 206, 0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, s, s);
        // Tiny delicate 4-point diffraction cross
        g.save();
        g.translate(h, h);
        for (let k = 0; k < 2; k++) {
          g.rotate(k === 0 ? 0.3 : Math.PI * 0.5);
          const len = h * 0.72;
          const sp = g.createLinearGradient(-len, 0, len, 0);
          sp.addColorStop(0, "rgba(220,236,255,0)");
          sp.addColorStop(0.5, "rgba(242,248,255,0.48)");
          sp.addColorStop(1, "rgba(220,236,255,0)");
          g.fillStyle = sp;
          g.fillRect(-len, -0.65, len * 2, 1.3);
        }
        g.restore();
      }
      return buildMipPyramid(c, 3);
    },
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { omenGlow = m; },
    (m) => { shockwave = m; },
    (m) => { outerShell = m; },
    (m) => { innerShellWarm = m; },
    (m) => { innerShellCool = m; },
    (m) => { dustKnots = m; },
    (m) => { remnantCore = m; },
  ];

  const base = makePackBase(
    "supernova_remnant",
    steps,
    assigners,
    () => [omenGlow, shockwave, outerShell, innerShellWarm, innerShellCool, dustKnots, remnantCore],
    () => {
      omenGlow = shockwave = outerShell = innerShellWarm = innerShellCool = dustKnots = remnantCore = null;
    }
  );

  return Object.defineProperties(base, {
    omenGlow: { get: () => omenGlow, enumerable: true },
    shockwave: { get: () => shockwave, enumerable: true },
    outerShell: { get: () => outerShell, enumerable: true },
    innerShellWarm: { get: () => innerShellWarm, enumerable: true },
    innerShellCool: { get: () => innerShellCool, enumerable: true },
    dustKnots: { get: () => dustKnots, enumerable: true },
    remnantCore: { get: () => remnantCore, enumerable: true },
  }) as SupernovaSprites;
}

/* =========================================================================
 * 6. Exoplanet Eclipse / Transit (6 Layered Mipmapped Sprites)
 *    Dithered corona + rotating pre-baked radial corona filaments + limb-darkened star + dark occluder + diffraction
 * ========================================================================= */
function createEclipsePack(dpr: number, ecoSky: boolean): EclipseSprites {
  let coronaOuter: MipPyramid | null = null;
  let coronaFilaments: MipPyramid | null = null;
  let hostStar: MipPyramid | null = null;
  let occluder: MipPyramid | null = null;
  let diffractionCrescent: MipPyramid | null = null;
  let diffractionSpikes: MipPyramid | null = null;

  const starS = clampBakeDim(184, dpr, ecoSky, 512);
  const occS = clampBakeDim(92, dpr, ecoSky, 256);

  const steps: Array<() => MipPyramid> = [
    // Step 0: Wide soft dithered warm champagne corona (zero readback)
    () =>
      bakeDitheredRadialMip(
        starS,
        [
          [0, 250, 236, 206, 0.72],
          [0.18, 250, 236, 206, 0.72],
          [0.41, 236, 198, 146, 0.42],
          [0.64, 196, 158, 126, 0.14],
          [0.87, 148, 134, 150, 0.04],
          [1, 120, 120, 146, 0],
        ],
        1.6,
        1.3
      ),
    // Step 1: Pre-baked radial fBm solar corona streamer filaments (rotates slowly at runtime)
    () => {
      const c = makeOffscreen(starS, starS);
      const g = c.getContext("2d");
      if (g) {
        const noise = bakeNoiseField(84, 84, (u, v, out) => {
          const dx = (u - 0.5) * 2;
          const dy = (v - 0.5) * 2;
          const r = Math.hypot(dx, dy);
          if (r < 0.22 || r >= 0.98) {
            out[0] = out[1] = out[2] = out[3] = 0;
            return;
          }
          const angU = (Math.atan2(dy, dx) / TAU + 1) % 1;
          // Radial streamer modulation (seamless in angle!)
          const streamer = tileFbm2D(angU, r * 0.5, 10, 2, 3, 9103);
          const fine = tileFbm2D(angU, r * 0.9, 22, 3, 2, 9209);
          const radialFade = Math.pow(Math.max(0, 1 - (r - 0.26) / 0.72), 1.85);
          const innerMask = Math.min(1, (r - 0.22) / 0.08);
          const val = radialFade * innerMask * Math.pow(streamer * 0.65 + fine * 0.35, 1.35);
          out[0] = 246;
          out[1] = 216;
          out[2] = 170;
          out[3] = Math.min(200, val * 225);
        });
        drawUpscaled(g, noise, starS, starS);
      }
      return buildMipPyramid(c, 3);
    },
    // Step 2: Crisp limb-darkened photosphere disc
    () => {
      const s = clampBakeDim(112, dpr, ecoSky, 384);
      const c = makeOffscreen(s, s);
      const g = c.getContext("2d");
      if (g) {
        const h = s * 0.5;
        const gr = g.createRadialGradient(h, h, 0, h, h, h * 0.54);
        gr.addColorStop(0, "rgba(255, 250, 238, 0.94)");
        gr.addColorStop(0.68, "rgba(248, 226, 184, 0.88)");
        gr.addColorStop(0.92, "rgba(224, 180, 124, 0.42)");
        gr.addColorStop(1, "rgba(206, 158, 108, 0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(h, h, h * 0.54, 0, TAU);
        g.fill();
      }
      return buildMipPyramid(c, 3);
    },
    // Step 3: Velvety dark obsidian exoplanet occluder with whisper-thin atmospheric limb
    () => {
      const c = makeOffscreen(occS, occS);
      const g = c.getContext("2d");
      if (g) {
        const h = occS * 0.5;
        const gr = g.createRadialGradient(h, h, h * 0.72, h, h, h * 0.92);
        gr.addColorStop(0, "rgba(5, 8, 14, 0.99)");
        gr.addColorStop(0.76, "rgba(7, 11, 19, 0.96)");
        gr.addColorStop(0.92, "rgba(18, 28, 44, 0.42)");
        gr.addColorStop(1, "rgba(12, 18, 30, 0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(h, h, h * 0.92, 0, TAU);
        g.fill();
      }
      return buildMipPyramid(c, 3);
    },
    // Step 4: Edge diffraction diamond-ring glow crescent with subtle sapphire/gold chromatic rim
    () => {
      const c = makeOffscreen(starS, starS);
      const g = c.getContext("2d");
      if (g) {
        const h = starS * 0.5;
        const gx = h + h * 0.305;
        const bead = g.createRadialGradient(gx, h, 0, gx, h, h * 0.44);
        bead.addColorStop(0, "rgba(255, 250, 238, 0.92)");
        bead.addColorStop(0.18, "rgba(248, 218, 166, 0.56)");
        bead.addColorStop(0.48, "rgba(166, 206, 242, 0.20)");
        bead.addColorStop(1, "rgba(122, 168, 224, 0)");
        g.fillStyle = bead;
        g.fillRect(0, 0, starS, starS);

        // Dual chromatic diffraction arcs along limb (warm inner, subtle sapphire outer)
        g.strokeStyle = "rgba(255, 228, 178, 0.56)";
        g.lineWidth = Math.max(1.4, starS * 0.011);
        g.beginPath();
        g.arc(h, h, h * 0.305, -0.82, 0.82);
        g.stroke();

        g.strokeStyle = "rgba(164, 208, 246, 0.32)";
        g.lineWidth = Math.max(1.0, starS * 0.008);
        g.beginPath();
        g.arc(h, h, h * 0.322, -0.62, 0.62);
        g.stroke();
      }
      return buildMipPyramid(c, 3);
    },
    // Step 5: Delicate optical diamond-ring cross spikes
    () => {
      const s = clampBakeDim(128, dpr, ecoSky, 384);
      return bakeDiffractionCrossMip(s, "rgba(255,250,238,0.68)", "rgba(244,212,162,0.18)", 2, Math.max(1.2, s * 0.012));
    },
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { coronaOuter = m; },
    (m) => { coronaFilaments = m; },
    (m) => { hostStar = m; },
    (m) => { occluder = m; },
    (m) => { diffractionCrescent = m; },
    (m) => { diffractionSpikes = m; },
  ];

  const base = makePackBase(
    "eclipse_transit",
    steps,
    assigners,
    () => [coronaOuter, coronaFilaments, hostStar, occluder, diffractionCrescent, diffractionSpikes],
    () => {
      coronaOuter = coronaFilaments = hostStar = occluder = diffractionCrescent = diffractionSpikes = null;
    }
  );

  return Object.defineProperties(base, {
    coronaOuter: { get: () => coronaOuter, enumerable: true },
    coronaFilaments: { get: () => coronaFilaments, enumerable: true },
    hostStar: { get: () => hostStar, enumerable: true },
    occluder: { get: () => occluder, enumerable: true },
    diffractionCrescent: { get: () => diffractionCrescent, enumerable: true },
    diffractionSpikes: { get: () => diffractionSpikes, enumerable: true },
  }) as EclipseSprites;
}

/* =========================================================================
 * 7. Radiant Meteor Shower (5 Lightweight Mipmapped Sprites)
 *    Dithered radiant halo + cool cyan, warm champagne, and pearlescent meteor streaks + sparkle mote
 * ========================================================================= */
function bakeShowerStreakMip(
  w: number,
  h: number,
  outerRgba: string,
  midRgba: string,
  coreRgba: string
): MipPyramid {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (g) {
    const cy = h * 0.5;
    const gOut = g.createLinearGradient(0, cy, w - 2, cy);
    gOut.addColorStop(0, "rgba(0,0,0,0)");
    gOut.addColorStop(0.42, outerRgba);
    gOut.addColorStop(0.84, midRgba);
    gOut.addColorStop(1, coreRgba);
    g.fillStyle = gOut;
    g.beginPath();
    g.moveTo(0, cy);
    g.lineTo(w - 4, cy - h * 0.28);
    g.lineTo(w - 1, cy);
    g.lineTo(w - 4, cy + h * 0.28);
    g.closePath();
    g.fill();

    // Incandescent pinpoint meteor head & razor spine
    const gIn = g.createLinearGradient(w * 0.45, cy, w - 1, cy);
    gIn.addColorStop(0, "rgba(255,252,244,0)");
    gIn.addColorStop(0.7, "rgba(255,252,246,0.58)");
    gIn.addColorStop(1, "rgba(255,253,248,0.96)");
    g.fillStyle = gIn;
    g.beginPath();
    g.moveTo(w * 0.42, cy);
    g.lineTo(w - 3, cy - h * 0.09);
    g.lineTo(w - 1, cy);
    g.lineTo(w - 3, cy + h * 0.09);
    g.closePath();
    g.fill();
  }
  return buildMipPyramid(c, 3);
}

function createMeteorShowerPack(dpr: number, ecoSky: boolean): MeteorShowerSprites {
  let radiantHalo: MipPyramid | null = null;
  let streakCool: MipPyramid | null = null;
  let streakWarm: MipPyramid | null = null;
  let streakSilver: MipPyramid | null = null;
  let spark: MipPyramid | null = null;

  const sw = clampBakeDim(184, dpr, ecoSky, 512);
  const sh = clampBakeDim(22, dpr, ecoSky, 64);

  const steps: Array<() => MipPyramid> = [
    // Step 0: Quiet Bayer-dithered celestial radiant halo (instant frame-0 omen)
    () =>
      bakeDitheredRadialMip(
        clampBakeDim(144, dpr, ecoSky, 384),
        [
          [0, 232, 244, 255, 0.34],
          [0.22, 168, 212, 246, 0.18],
          [0.58, 126, 168, 224, 0.06],
          [1, 92, 126, 192, 0],
        ],
        1.5,
        1.25
      ),
    // Step 1: Glacial sapphire-cyan meteor ribbon
    () =>
      bakeShowerStreakMip(
        sw,
        sh,
        "rgba(136, 198, 246, 0.18)",
        "rgba(186, 228, 255, 0.56)",
        "rgba(248, 252, 255, 0.92)"
      ),
    // Step 2: Warm champagne-amber meteor ribbon
    () =>
      bakeShowerStreakMip(
        sw,
        sh,
        "rgba(232, 182, 124, 0.18)",
        "rgba(248, 214, 158, 0.54)",
        "rgba(255, 250, 238, 0.92)"
      ),
    // Step 3: Pearlescent silver hairline meteor ribbon
    () =>
      bakeShowerStreakMip(
        clampBakeDim(156, dpr, ecoSky, 384),
        clampBakeDim(18, dpr, ecoSky, 48),
        "rgba(196, 218, 244, 0.16)",
        "rgba(232, 242, 255, 0.50)",
        "rgba(255, 253, 248, 0.90)"
      ),
    // Step 4: Delicate 4-point wish-star diffraction glint
    () => {
      const s = clampBakeDim(56, dpr, ecoSky, 192);
      return bakeDiffractionCrossMip(s, "rgba(250,252,255,0.72)", "rgba(182,220,252,0.18)", 2, Math.max(1.1, s * 0.018));
    },
  ];

  const assigners: Array<(m: MipPyramid) => void> = [
    (m) => { radiantHalo = m; },
    (m) => { streakCool = m; },
    (m) => { streakWarm = m; },
    (m) => { streakSilver = m; },
    (m) => { spark = m; },
  ];

  const base = makePackBase(
    "meteor_shower",
    steps,
    assigners,
    () => [radiantHalo, streakCool, streakWarm, streakSilver, spark],
    () => {
      radiantHalo = streakCool = streakWarm = streakSilver = spark = null;
    }
  );

  return Object.defineProperties(base, {
    radiantHalo: { get: () => radiantHalo, enumerable: true },
    streakCool: { get: () => streakCool, enumerable: true },
    streakWarm: { get: () => streakWarm, enumerable: true },
    streakSilver: { get: () => streakSilver, enumerable: true },
    spark: { get: () => spark, enumerable: true },
  }) as MeteorShowerSprites;
}

/* =========================================================================
 * Public Sprite Pack Acquisition, Idle Prebake & Clean Disposal
 * ========================================================================= */
function makeCacheKey(kind: RareSpriteKind, dpr: number, ecoSky: boolean): string {
  const dprBucket = ecoSky ? "eco" : dpr >= 1.5 ? "2x" : "1x";
  return `${kind}:${dprBucket}`;
}

function createPackForKind(kind: RareSpriteKind, dpr: number, ecoSky: boolean): RareEventSpritePack {
  if (kind === "splitting_bolide") return createBolidePack(dpr, ecoSky);
  if (kind === "aurora_curtain") return createAuroraPack(dpr, ecoSky);
  if (kind === "freighter_convoy") return createConvoyPack(dpr, ecoSky);
  if (kind === "resonant_pulsar") return createPulsarPack(dpr, ecoSky);
  if (kind === "supernova_remnant") return createSupernovaPack(dpr, ecoSky);
  if (kind === "eclipse_transit") return createEclipsePack(dpr, ecoSky);
  return createMeteorShowerPack(dpr, ecoSky);
}

/**
 * Acquires (or creates) an incremental sprite pack for `kind`.
 * Keeps at most 1-2 recent packs bounded under MAX_CACHE_BYTES.
 */
export function acquireRareEventSprites(
  kind: RareSpriteKind,
  dpr: number,
  ecoSky: boolean
): RareEventSpritePack {
  const key = makeCacheKey(kind, dpr, ecoSky);
  const hit = spriteLru.get(key);
  if (hit) {
    hit.lastUsed = ++lruTick;
    return hit.pack;
  }
  const pack = createPackForKind(kind, dpr, ecoSky);
  spriteLru.set(key, { key, pack, lastUsed: ++lruTick });
  enforceLruBudget(key);
  return pack;
}

let idleHandle: number | null = null;
let idleFallbackTimer: number | null = null;
let pendingIdleKey: string | null = null;

function cancelIdlePrebake(): void {
  if (idleHandle !== null && typeof window !== "undefined" && "cancelIdleCallback" in window) {
    (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleHandle);
  }
  idleHandle = null;
  if (idleFallbackTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(idleFallbackTimer);
  }
  idleFallbackTimer = null;
  pendingIdleKey = null;
}

/**
 * Pre-bakes a rare event's sprite layers incrementally during browser idle time
 * (`requestIdleCallback` with `setTimeout` fallback) so first appearance never drops a frame (>16ms).
 */
export function scheduleIdlePrebake(kind: RareSpriteKind, dpr = 1, ecoSky = false): void {
  if (typeof window === "undefined") return;
  const pack = acquireRareEventSprites(kind, dpr, ecoSky);
  if (pack.ready) return;
  const key = makeCacheKey(kind, dpr, ecoSky);
  if (pendingIdleKey === key && (idleHandle !== null || idleFallbackTimer !== null)) return;
  cancelIdlePrebake();
  pendingIdleKey = key;

  const pump = (budgetMs: number) => {
    idleHandle = null;
    idleFallbackTimer = null;
    const entry = spriteLru.get(key);
    if (!entry || entry.pack.ready) {
      pendingIdleKey = null;
      return;
    }
    const done = entry.pack.stepBake(Math.min(6, Math.max(2, budgetMs)));
    if (!done) {
      scheduleNext();
    } else {
      pendingIdleKey = null;
    }
  };

  const scheduleNext = () => {
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: (d: { timeRemaining: () => number }) => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (typeof ric === "function") {
      idleHandle = ric((deadline) => pump(Math.max(2.5, deadline.timeRemaining() - 2)), { timeout: 140 });
    } else {
      idleFallbackTimer = window.setTimeout(() => pump(4.5), 18);
    }
  };

  scheduleNext();
}

/**
 * Releases all cached rare event sprites back to 0 canvases / 0 KB (called on event completion / clear).
 */
export function disposeAllRareEventSprites(): void {
  cancelIdlePrebake();
  for (const entry of spriteLru.values()) {
    entry.pack.dispose();
  }
  spriteLru.clear();
  syncCacheReport();
}

/* =========================================================================
 * 7. Ambient Meteor & Distant Passing Ship Multi-Layer Mipmapped Sprites
 *    Lazily baked on demand, explicitly disposable when inactive
 * ========================================================================= */
export interface AmbientMeteorSprites {
  trail: MipPyramid;
  head: MipPyramid;
  canvasCount: number;
  bytes: number;
  dispose: () => void;
}

export function bakeAmbientMeteorSprites(dpr = 1, ecoSky = false): AmbientMeteorSprites {
  const w = clampBakeDim(144, dpr, ecoSky, 384);
  const h = clampBakeDim(22, dpr, ecoSky, 64);
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (g) {
    const cy = h * 0.5;
    // Outer cool sapphire ionized wake
    const gOut = g.createLinearGradient(0, cy, w - 4, cy);
    gOut.addColorStop(0, "rgba(136, 192, 246, 0)");
    gOut.addColorStop(0.45, "rgba(168, 212, 250, 0.22)");
    gOut.addColorStop(0.86, "rgba(218, 236, 255, 0.54)");
    gOut.addColorStop(1, "rgba(255, 250, 240, 0.86)");
    g.fillStyle = gOut;
    g.beginPath();
    g.moveTo(0, cy);
    g.lineTo(w - 5, cy - h * 0.26);
    g.lineTo(w - 1, cy);
    g.lineTo(w - 5, cy + h * 0.26);
    g.closePath();
    g.fill();

    // Inner warm champagne core streak
    const gIn = g.createLinearGradient(w * 0.35, cy, w - 2, cy);
    gIn.addColorStop(0, "rgba(255, 232, 192, 0)");
    gIn.addColorStop(0.65, "rgba(255, 240, 212, 0.52)");
    gIn.addColorStop(1, "rgba(255, 252, 244, 0.94)");
    g.fillStyle = gIn;
    g.beginPath();
    g.moveTo(w * 0.32, cy);
    g.lineTo(w - 4, cy - h * 0.09);
    g.lineTo(w - 1, cy);
    g.lineTo(w - 4, cy + h * 0.09);
    g.closePath();
    g.fill();
  }
  const trail = buildMipPyramid(c, 3);

  const hs = clampBakeDim(28, dpr, ecoSky, 96);
  const hc = makeOffscreen(hs, hs);
  const hg = hc.getContext("2d");
  if (hg) {
    const mid = hs * 0.5;
    const rg = hg.createRadialGradient(mid, mid, 0, mid, mid, mid);
    rg.addColorStop(0, "rgba(255, 252, 244, 0.92)");
    rg.addColorStop(0.32, "rgba(202, 228, 255, 0.38)");
    rg.addColorStop(1, "rgba(156, 198, 246, 0)");
    hg.fillStyle = rg;
    hg.fillRect(0, 0, hs, hs);
  }
  const head = buildMipPyramid(hc, 2);

  return {
    trail,
    head,
    canvasCount: trail.canvasCount + head.canvasCount,
    bytes: trail.bytes + head.bytes,
    dispose() {
      disposeMipPyramid(trail);
      disposeMipPyramid(head);
    },
  };
}

export interface AmbientFarShipSprites {
  hull: MipPyramid;
  wake: MipPyramid;
  glint: MipPyramid;
  canvasCount: number;
  bytes: number;
  dispose: () => void;
}

export function bakeAmbientFarShipSprites(dpr = 1, ecoSky = false): AmbientFarShipSprites {
  const hull = bakeFreighterHullMip(
    clampBakeDim(92, dpr, ecoSky, 256),
    clampBakeDim(26, dpr, ecoSky, 96),
    "18,27,39",
    "146,180,214",
    0.58,
    false
  );

  const ww = clampBakeDim(52, dpr, ecoSky, 160);
  const wh = clampBakeDim(14, dpr, ecoSky, 48);
  const wc = makeOffscreen(ww, wh);
  const wg = wc.getContext("2d");
  if (wg) {
    const cy = wh * 0.5;
    const gr = wg.createLinearGradient(ww, cy, 0, cy);
    gr.addColorStop(0, "rgba(174, 224, 248, 0.62)");
    gr.addColorStop(0.4, "rgba(112, 182, 224, 0.22)");
    gr.addColorStop(1, "rgba(80, 142, 198, 0)");
    wg.fillStyle = gr;
    wg.beginPath();
    wg.moveTo(ww, cy - wh * 0.22);
    wg.quadraticCurveTo(ww * 0.45, cy - wh * 0.38, 0, cy);
    wg.quadraticCurveTo(ww * 0.45, cy + wh * 0.38, ww, cy + wh * 0.22);
    wg.closePath();
    wg.fill();
  }
  const wake = buildMipPyramid(wc, 2);

  const glint = bakeDiffractionCrossMip(
    clampBakeDim(26, dpr, ecoSky, 96),
    "rgba(232,244,255,0.48)",
    "rgba(156,198,236,0.12)",
    2,
    1.0
  );

  return {
    hull,
    wake,
    glint,
    canvasCount: hull.canvasCount + wake.canvasCount + glint.canvasCount,
    bytes: hull.bytes + wake.bytes + glint.bytes,
    dispose() {
      disposeMipPyramid(hull);
      disposeMipPyramid(wake);
      disposeMipPyramid(glint);
    },
  };
}

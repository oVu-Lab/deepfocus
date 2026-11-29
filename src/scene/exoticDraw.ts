import type { Destination } from "../data/destinations";
import { rng } from "./bodyDraw";

const TAU = Math.PI * 2;

// Shared directional sunlight (upper-left-front, matching bodyDraw.ts)
const LIGHT = (() => {
  const x = -0.58;
  const y = 0.5;
  const z = 0.66;
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
})();

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

interface ExoticSpritePack {
  key: string;
  size: number;
  base: HTMLCanvasElement;
  layerA?: HTMLCanvasElement;
  layerB?: HTMLCanvasElement;
  meta?: {
    ringW?: number;
    ringH?: number;
    roll?: number;
  };
}

// Strict LRU cache capped at 3 exotic bodies to keep GPU/canvas RAM tiny (< 5 MB)
const MAX_CACHE = 3;
const cache = new Map<string, ExoticSpritePack>();

function touchCache(key: string): ExoticSpritePack | null {
  const hit = cache.get(key);
  if (!hit) return null;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function storeCache(pack: ExoticSpritePack) {
  cache.set(pack.key, pack);
  while (cache.size > MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
    else break;
  }
}

function mkCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function rgba(rgb: readonly [number, number, number], a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/* ======================================================================
 * Fast deterministic 3D value noise (one-time offscreen bake only; zero per-frame cost)
 * ====================================================================== */
interface Noise3 {
  n: (x: number, y: number, z: number) => number;
  fbm: (x: number, y: number, z: number, oct: number) => number;
  ridged: (x: number, y: number, z: number, oct: number) => number;
}

function makeNoise3(seed: number): Noise3 {
  const R = rng(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    p[i] = i;
    vals[i] = R();
  }
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const n = (x: number, y: number, z: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const w = zf * zf * (3 - 2 * zf);

    const X = xi & 255;
    const Y = yi & 255;
    const Z = zi & 255;

    const a = perm[X] + Y;
    const b = perm[X + 1] + Y;
    const aa = perm[a & 255] + Z;
    const ab = perm[(a + 1) & 255] + Z;
    const ba = perm[b & 255] + Z;
    const bb = perm[(b + 1) & 255] + Z;

    const v000 = vals[perm[aa & 255]];
    const v100 = vals[perm[ba & 255]];
    const v010 = vals[perm[ab & 255]];
    const v110 = vals[perm[bb & 255]];
    const v001 = vals[perm[(aa + 1) & 255]];
    const v101 = vals[perm[(ba + 1) & 255]];
    const v011 = vals[perm[(ab + 1) & 255]];
    const v111 = vals[perm[(bb + 1) & 255]];

    const x00 = v000 + (v100 - v000) * u;
    const x10 = v010 + (v110 - v010) * u;
    const x01 = v001 + (v101 - v001) * u;
    const x11 = v011 + (v111 - v011) * u;

    const y0 = x00 + (x10 - x00) * v;
    const y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  };

  const fbm = (x: number, y: number, z: number, oct: number): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let fx = x;
    let fy = y;
    let fz = z;
    for (let i = 0; i < oct; i++) {
      sum += amp * n(fx, fy, fz);
      norm += amp;
      amp *= 0.5;
      fx = fx * 2.03 + 17.3;
      fy = fy * 2.03 - 9.1;
      fz = fz * 2.03 + 13.7;
    }
    return sum / norm;
  };

  const ridged = (x: number, y: number, z: number, oct: number): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let fx = x;
    let fy = y;
    let fz = z;
    for (let i = 0; i < oct; i++) {
      const r = 1 - Math.abs(n(fx, fy, fz) * 2 - 1);
      sum += amp * r * r;
      norm += amp;
      amp *= 0.5;
      fx = fx * 2.07 - 11.4;
      fy = fy * 2.07 + 7.9;
      fz = fz * 2.07 - 15.2;
    }
    return sum / norm;
  };

  return { n, fbm, ridged };
}

/** Crisp optical 4-point diffraction star spike drawn natively at viewport DPR */
function drawDiffractionStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  armLen: number,
  coreR: number,
  tint: readonly [number, number, number],
  alpha: number,
  angle = 0
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = "lighter";

  // Soft optical bloom
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 4.2);
  halo.addColorStop(0, `rgba(255,252,246,${0.95 * alpha})`);
  halo.addColorStop(0.22, rgba(tint, 0.55 * alpha));
  halo.addColorStop(0.58, rgba(tint, 0.14 * alpha));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 4.2, 0, TAU);
  ctx.fill();

  // Razor-sharp tapered 4-point diffraction spikes
  for (let a = 0; a < 2; a++) {
    ctx.save();
    if (a === 1) ctx.rotate(Math.PI * 0.5);
    const len = a === 0 ? armLen : armLen * 0.78;
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.42, rgba(tint, 0.32 * alpha));
    g.addColorStop(0.5, `rgba(255,254,250,${0.92 * alpha})`);
    g.addColorStop(0.58, rgba(tint, 0.32 * alpha));
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, -coreR * 0.34);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, coreR * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Secondary faint diagonal glints
  ctx.rotate(Math.PI * 0.25);
  const dLen = armLen * 0.42;
  for (let a = 0; a < 2; a++) {
    ctx.save();
    if (a === 1) ctx.rotate(Math.PI * 0.5);
    const g = ctx.createLinearGradient(-dLen, 0, dLen, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, rgba(tint, 0.38 * alpha));
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-dLen, 0);
    ctx.lineTo(0, -coreR * 0.16);
    ctx.lineTo(dLen, 0);
    ctx.lineTo(0, coreR * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/* ======================================================================
 * 1. EXO-PLANET (Proxima b & Frontier Terrestrial Worlds)
 * Tightly framed 3D normal-mapped sphere + domain-warped wispy cloud layer
 * ====================================================================== */
function bakeExoPlanet(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const pR = size * 0.482; // 96.4% canvas fill — ~494px crisp diameter!
  const invR = 1 / pR;

  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const R = rng(dest.seed + 131);
  const noise = makeNoise3(dest.seed + 409);

  // Biome color palette keyed to destination atmosphere
  const dayHi = mixRgb(rim, [252, 224, 198], 0.34);
  const dayMid = mixRgb(rim, [158, 72, 58], 0.46);
  const dayDark = mixRgb(glow, [64, 34, 42], 0.65);
  const seaDeep: [number, number, number] = [14, 52, 74];
  const seaShallow = mixRgb([36, 138, 152], rim, 0.18);
  const coastSand = mixRgb(rim, [196, 170, 146], 0.42);
  const iceHi: [number, number, number] = [168, 206, 232];
  const iceDeep: [number, number, number] = [38, 62, 92];
  const auroraCol = dest.id === "exo_proxima" ? ([94, 238, 198] as const) : mixRgb(rim, [110, 232, 212], 0.62);

  // Deterministic planet axial orientation
  const tilt = (R() - 0.5) * 0.45;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const phaseYaw = R() * TAU;
  const cy = Math.cos(phaseYaw);
  const sy = Math.sin(phaseYaw);

  // Half-vector for Blinn-Phong ocean specular glint (viewer = [0, 0, 1])
  const hx = LIGHT[0];
  const hy = LIGHT[1];
  const hz = LIGHT[2] + 1;
  const hl = Math.hypot(hx, hy, hz);
  const Hx = hx / hl;
  const Hy = hy / hl;
  const Hz = hz / hl;

  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;

  // Slightly warmer sun-side tint vs deep cool shadow
  const isWarmWorld = rim[0] > rim[2];
  const seaLevel = 0.46 + (R() - 0.5) * 0.06;

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invR;
    const dy2 = dy * dy;
    if (dy2 > 1.02) continue;

    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invR;
      const d2 = dx * dx + dy2;
      if (d2 > 1.02) continue;

      const dist = Math.sqrt(d2);
      const cov = clamp((1 - dist) * pR + 0.5, 0, 1);
      if (cov <= 0.001) continue;

      const nx = dist > 0.9999 ? dx / dist : dx;
      const ny = dist > 0.9999 ? -dy / dist : -dy;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      // Rotate into planet-local coordinates for seamless 3D geological sampling
      const rx0 = nx * ct - ny * st;
      const ry = nx * st + ny * ct;
      const rz0 = nz;
      const px = rx0 * cy + rz0 * sy;
      const py = ry;
      const pz = -rx0 * sy + rz0 * cy;

      // Directional sunlight dot product (matches Sol planets)
      const ndlRaw = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];

      // Domain-warped 3D continent & ridge elevation
      const wx = noise.fbm(px * 2.1 + 3.1, py * 2.1 - 1.7, pz * 2.1 + 2.4, 3);
      const wy = noise.fbm(px * 2.1 - 4.2, py * 2.1 + 5.3, pz * 2.1 - 2.9, 3);
      const qx = px * 2.7 + (wx - 0.5) * 0.85;
      const qy = py * 2.7 + (wy - 0.5) * 0.85;
      const qz = pz * 2.7 + (wx - wy) * 0.55;

      const cont = noise.fbm(qx, qy, qz, 5);
      const ridge = noise.ridged(qx * 1.45 + 11.2, qy * 1.45 - 6.8, qz * 1.45 + 4.1, 4);
      const micro = noise.n(px * 18.5, py * 18.5, pz * 18.5);
      const elev = cont * 0.72 + ridge * 0.28;

      // Fast 2-tap normal perturbation for crisp sunlit mountain/canyon relief
      let relief = 0;
      const isLand = elev > seaLevel;
      if (isLand) {
        const eps = 0.022;
        const eX = noise.fbm(qx + eps * 2.7, qy, qz, 3) * 0.72 + noise.ridged(qx * 1.45 + 11.2 + eps * 3.8, qy * 1.45 - 6.8, qz * 1.45 + 4.1, 2) * 0.28;
        const eY = noise.fbm(qx, qy + eps * 2.7, qz, 3) * 0.72 + noise.ridged(qx * 1.45 + 11.2, qy * 1.45 - 6.8 + eps * 3.8, qz * 1.45 + 4.1, 2) * 0.28;
        const dhx = (eX - elev) * 10.5;
        const dhy = (eY - elev) * 10.5;
        relief = -(dhx * LIGHT[0] + dhy * LIGHT[1]) * 0.55;
      }

      // Tidally-locked thermal gradient: sub-stellar hot zone -> twilight sea belt -> glacial night
      const heat = clamp((ndlRaw + 0.18) / 1.12, 0, 1);
      const twilightBand = Math.exp(-Math.pow((ndlRaw - 0.14) / 0.34, 2));
      const frostMask = sstep(0.16, -0.22, ndlRaw) * 0.85 + sstep(0.68, 0.92, Math.abs(py)) * 0.65;

      let ar = 0;
      let ag = 0;
      let ab = 0;
      let specMask = 0;
      let lavaGlow = 0;

      if (!isLand) {
        // Ocean / frozen sea depending on thermal zone
        const depth = clamp((seaLevel - elev) / 0.28, 0, 1);
        const shallow = Math.pow(1 - depth, 2.4);
        ar = seaDeep[0] + (seaShallow[0] - seaDeep[0]) * shallow;
        ag = seaDeep[1] + (seaShallow[1] - seaDeep[1]) * shallow;
        ab = seaDeep[2] + (seaShallow[2] - seaDeep[2]) * shallow;

        // Subtle warm twilight tint over the calm ocean near terminator
        ar += twilightBand * rim[0] * 0.1;
        ag += twilightBand * rim[1] * 0.08;
        ab += twilightBand * rim[2] * 0.07;

        // Frozen pack ice on the cold hemisphere
        const seaIce = sstep(0.32, 0.76, frostMask + (micro - 0.5) * 0.18);
        if (seaIce > 0.01) {
          ar += (iceHi[0] - ar) * seaIce * 0.75;
          ag += (iceHi[1] - ag) * seaIce * 0.75;
          ab += (iceHi[2] - ab) * seaIce * 0.75;
        }
        specMask = (1 - seaIce * 0.88) * (0.45 + 0.55 * (1 - depth * 0.4));
      } else {
        // Landmass geology: coastal shelves -> volcanic basalt plains -> ridged highlands -> snow/frost peaks
        const hNorm = clamp((elev - seaLevel) / (1 - seaLevel), 0, 1);
        const highland = sstep(0.18, 0.68, hNorm);
        const peak = sstep(0.56, 0.92, hNorm + ridge * 0.22);

        // Base terrain shifts smoothly from sun-baked crimson/terracotta to cool twilight slate
        const tWarm = sstep(0.15, 0.78, heat);
        const baseR = dayDark[0] + (dayMid[0] - dayDark[0]) * tWarm;
        const baseG = dayDark[1] + (dayMid[1] - dayDark[1]) * tWarm;
        const baseB = dayDark[2] + (dayMid[2] - dayDark[2]) * tWarm;

        ar = baseR + (dayHi[0] - baseR) * highland * 0.78;
        ag = baseG + (dayHi[1] - baseG) * highland * 0.78;
        ab = baseB + (dayHi[2] - baseB) * highland * 0.78;

        // Crisp coastal shelf rim
        const coast = Math.exp(-Math.pow(hNorm / 0.065, 2));
        ar += (coastSand[0] - ar) * coast * 0.42;
        ag += (coastSand[1] - ag) * coast * 0.42;
        ab += (coastSand[2] - ab) * coast * 0.42;

        // High ridge mineral contrast & crisp micro-grit
        const grit = (micro - 0.5) * 26;
        ar += grit + peak * 34;
        ag += grit * 0.9 + peak * 28;
        ab += grit * 0.85 + peak * 26;

        // Frost & glacier blanket on nightside and polar ridges
        const landFrost = sstep(0.28, 0.72, frostMask + hNorm * 0.28);
        if (landFrost > 0.01) {
          const iR = iceDeep[0] + (iceHi[0] - iceDeep[0]) * (0.45 + ridge * 0.55);
          const iG = iceDeep[1] + (iceHi[1] - iceDeep[1]) * (0.45 + ridge * 0.55);
          const iB = iceDeep[2] + (iceHi[2] - iceDeep[2]) * (0.45 + ridge * 0.55);
          ar += (iR - ar) * landFrost * 0.82;
          ag += (iG - ag) * landFrost * 0.82;
          ab += (iB - ab) * landFrost * 0.82;
        }

        // Subtle volcanic caldera fissures on the scorching sunward peaks
        if (isWarmWorld && heat > 0.62 && ridge > 0.76) {
          lavaGlow = sstep(0.76, 0.93, ridge) * sstep(0.62, 0.92, heat) * 0.85;
        }
      }

      // Physically grounded illumination (soft atmospheric terminator + limb darkening + terminator refraction)
      const xLit = ndlRaw + relief;
      const lam = clamp((xLit + 0.16) / 1.16, 0, 1);
      const diffuse = 1.12 * Math.pow(lam, 0.82);
      const limbDark = Math.pow(Math.max(0.08, nz), 0.16);
      const termBand = Math.exp(-Math.pow((ndlRaw - 0.04) / 0.14, 2)) * sstep(-0.34, 0.08, ndlRaw);

      // Ambient night illumination (keeps frozen canyons subtly readable)
      const ambR = 0.022 + 0.012 * (rim[0] / 255);
      const ambG = 0.032 + 0.012 * (rim[1] / 255);
      const ambB = 0.056 + 0.014 * (rim[2] / 255);

      let lr = ar * (ambR + diffuse * 1.02 + termBand * (isWarmWorld ? 0.24 : 0.08)) * limbDark;
      let lg = ag * (ambG + diffuse * 0.97 + termBand * 0.1) * limbDark;
      let lb = ab * (ambB + diffuse * 0.93 + termBand * (isWarmWorld ? -0.02 : 0.18)) * limbDark;

      // Blinn-Phong sun-glint specular reflection on open twilight oceans
      if (specMask > 0.01 && ndlRaw > -0.04) {
        const ndh = Math.max(0, nx * Hx + ny * Hy + nz * Hz);
        const sp = Math.pow(ndh, 34) * specMask * sstep(-0.04, 0.25, ndlRaw) * 0.78;
        lr += sp * (220 + rim[0] * 0.15);
        lg += sp * (198 + rim[1] * 0.18);
        lb += sp * (186 + rim[2] * 0.18);
      }

      // Volcanic ember veins
      if (lavaGlow > 0.01) {
        lr += lavaGlow * 255;
        lg += lavaGlow * 112;
        lb += lavaGlow * 38;
      }

      // Subtle luminous polar/nightside aurora ribbons
      if (ndlRaw < 0.04) {
        const latBand = Math.exp(-Math.pow((Math.abs(py) - 0.56) / 0.18, 2));
        if (latBand > 0.05) {
          const aur = noise.ridged(px * 4.8 + 2.2, py * 2.6, pz * 4.8 - 1.5, 3);
          const aStr = sstep(0.66, 0.92, aur) * latBand * sstep(0.04, -0.35, ndlRaw) * 0.42;
          lr += auroraCol[0] * aStr;
          lg += auroraCol[1] * aStr;
          lb += auroraCol[2] * aStr;
        }
      }

      // Crisp Fresnel Rayleigh atmospheric limb scattering
      const fres = Math.pow(1 - nz, 3.15);
      const dayFres = sstep(-0.28, 0.55, ndlRaw);
      const rimGain = fres * (0.14 + 0.82 * dayFres);
      lr += rim[0] * rimGain * 0.92;
      lg += rim[1] * rimGain * 0.9;
      lb += rim[2] * rimGain * 0.95;

      // Subtle twilight crescent rim brilliance right at the sunlit limb
      const crescent = Math.pow(1 - nz, 6.2) * sstep(0.0, 0.75, ndlRaw) * 0.65;
      lr += (255 - lr) * crescent * 0.48;
      lg += (242 - lg) * crescent * 0.42;
      lb += (234 - lb) * crescent * 0.4;

      const o = (iy * size + ix) * 4;
      data[o] = clamp(lr, 0, 255);
      data[o + 1] = clamp(lg, 0, 255);
      data[o + 2] = clamp(lb, 0, 255);
      data[o + 3] = Math.round(cov * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // LayerA: Domain-warped 3D wispy cyclonic cloud shell (replaces the old crude curved lines!)
  const cSize = eco ? 320 : 448;
  const cc = cSize * 0.5;
  const cR = cSize * 0.484;
  const invCR = 1 / cR;
  const [layerA, ga] = mkCanvas(cSize);
  const cImg = ga.createImageData(cSize, cSize);
  const cData = cImg.data;
  const cNoise = makeNoise3(dest.seed + 919);

  for (let iy = 0; iy < cSize; iy++) {
    const dy = (iy + 0.5 - cc) * invCR;
    const dy2 = dy * dy;
    if (dy2 > 1.01) continue;
    for (let ix = 0; ix < cSize; ix++) {
      const dx = (ix + 0.5 - cc) * invCR;
      const d2 = dx * dx + dy2;
      if (d2 > 1.01) continue;
      const dist = Math.sqrt(d2);
      const cov = clamp((1 - dist) * cR + 0.5, 0, 1);
      if (cov <= 0.001) continue;

      const nx = dist > 0.9999 ? dx / dist : dx;
      const ny = dist > 0.9999 ? -dy / dist : -dy;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      const rx = nx * ct - ny * st;
      const ry = nx * st + ny * ct;
      const rz = nz;

      // Swirling zonal trade-wind warp + delicate cyclonic eddies
      const swirl = Math.sin(ry * 5.2 + rx * 2.1) * 0.32;
      const w1 = cNoise.fbm(rx * 2.8 + 4.1, ry * 4.4 - 1.3, rz * 2.8 + 2.7, 3);
      const w2 = cNoise.fbm(rx * 3.2 - 3.6, ry * 4.8 + 2.9, rz * 3.2 - 5.1, 3);
      const qx = rx * 3.4 + (w1 - 0.5) * 1.35 + swirl;
      const qy = ry * 5.6 + (w2 - 0.5) * 1.15;
      const qz = rz * 3.4 + (w1 - w2) * 0.95;

      const nCloud = cNoise.fbm(qx, qy, qz, 4);
      const wisp = cNoise.ridged(qx * 1.4, qy * 1.6, qz * 1.4, 3);
      const rawDensity = nCloud * 0.72 + wisp * 0.28;
      const density = sstep(0.51, 0.82, rawDensity) * (0.45 + 0.55 * Math.pow(nz, 0.25));
      if (density <= 0.008) continue;

      const ndl = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      const lit = clamp((ndl + 0.14) / 1.14, 0, 1);
      const shade = 0.05 + 0.95 * Math.pow(lit, 0.76);
      const dusk = Math.exp(-Math.pow((ndl - 0.03) / 0.16, 2));

      const cr = (232 + rim[0] * 0.09) * shade + rim[0] * dusk * 0.36;
      const cg = (228 + rim[1] * 0.08) * shade + rim[1] * dusk * 0.22;
      const cb = (234 + rim[2] * 0.08) * shade + rim[2] * dusk * 0.16;

      const o = (iy * cSize + ix) * 4;
      cData[o] = clamp(cr, 0, 255);
      cData[o + 1] = clamp(cg, 0, 255);
      cData[o + 2] = clamp(cb, 0, 255);
      cData[o + 3] = Math.round(clamp(density * 0.72 * cov, 0, 1) * 255);
    }
  }
  ga.putImageData(cImg, 0, 0);

  return { key: "", size, base, layerA };
}

/* ======================================================================
 * 2. SUPER-RING GIANT (Kepler Super-Ring / J1407b & Frontier Ring Worlds)
 * High-res banded oblate giant + 30-division crystalline back/front rings
 * ====================================================================== */
function bakeSuperRing(dest: Destination, eco: boolean): ExoticSpritePack {
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const R = rng(dest.seed + 109);
  const noise = makeNoise3(dest.seed + 733);

  // Shared 3D orientation so planet lighting, ring shadows, and planet shadow on rings match 100%
  const roll = -0.25;
  const tilt = 0.34; // elevation angle of observer above ring plane
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const sinT = Math.sin(tilt);
  const cosT = Math.cos(tilt);

  // Ring plane orthonormal basis in view space (u = right along major axis, n = ring normal, v = depth along minor axis)
  const ux = cr;
  const uy = sr;
  const uz = 0;
  const nxR = -sr * cosT;
  const nyR = cr * cosT;
  const nzR = sinT;
  const vx = sr * sinT;
  const vy = -cr * sinT;
  const vz = cosT;

  // Build high-detail 1024-bin radial crystalline ring optical profile (r in [1.26, 2.86] planet radii)
  const RING_IN = 1.24;
  const RING_OUT = 2.84;
  const BINS = 1024;
  const ringTau = new Float32Array(BINS);
  const ringR = new Float32Array(BINS);
  const ringG = new Float32Array(BINS);
  const ringB = new Float32Array(BINS);

  const palA = mixRgb(rim, [246, 238, 255], 0.56);
  const palB = mixRgb(glow, [218, 198, 242], 0.42);
  const palC = mixRgb(rim, [248, 224, 196], 0.44);

  // Deterministic shepherd-moon resonance gaps
  const gaps: Array<[number, number]> = [
    [0.18, 0.014],
    [0.39, 0.028], // Grand Cassini-like division
    [0.57, 0.011],
    [0.74, 0.022], // Outer shepherd clearing
    [0.88, 0.012],
  ];

  // Smooth 1D ringlet noise
  const tab = new Float32Array(256);
  for (let i = 0; i < 256; i++) tab[i] = R();
  const vn1 = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    const a = tab[((i % 256) + 256) % 256];
    const b = tab[(((i + 1) % 256) + 256) % 256];
    return a + (b - a) * s;
  };

  for (let i = 0; i < BINS; i++) {
    const f = i / (BINS - 1); // 0 = inner edge, 1 = outer edge
    // Broad ring envelope (gossamer inner veil -> dense crystalline main belts -> delicate outer halo)
    let env = sstep(0.0, 0.06, f) * (1 - sstep(0.92, 1.0, f));
    const innerVeil = f < 0.17 ? 0.34 + 0.45 * sstep(0.04, 0.17, f) : 1;
    const outerFade = 1 - 0.48 * sstep(0.62, 0.98, f);

    // 30+ crisp vinyl-groove concentric ringlets
    const groove1 = 0.5 + 0.5 * Math.sin(f * TAU * 28 + vn1(f * 14) * 2.2);
    const groove2 = 0.5 + 0.5 * Math.sin(f * TAU * 74 + 1.1);
    const micro = vn1(f * 165);
    let tau = env * innerVeil * outerFade * (0.36 + 0.34 * groove1 + 0.18 * groove2 + 0.14 * micro);

    // Carve crisp resonance gaps
    for (let gi = 0; gi < gaps.length; gi++) {
      const [gc, gw] = gaps[gi];
      const d = Math.abs(f - gc);
      if (d < gw * 1.4) {
        const cut = sstep(gw * 0.45, gw * 1.35, d);
        tau *= 0.04 + 0.96 * cut;
      }
    }

    ringTau[i] = clamp(tau, 0, 0.94);

    // Shimmering radial color variation (icy pearl / lavender / warm champagne frost)
    const cMix1 = 0.5 + 0.5 * Math.sin(f * TAU * 4.5 + 0.6);
    const cMix2 = sstep(0.35, 0.85, f) * (0.4 + 0.6 * groove1);
    const rr = palA[0] * (1 - cMix1 * 0.38) + palB[0] * (cMix1 * 0.38);
    const rg = palA[1] * (1 - cMix1 * 0.38) + palB[1] * (cMix1 * 0.38);
    const rb = palA[2] * (1 - cMix1 * 0.38) + palB[2] * (cMix1 * 0.38);
    ringR[i] = rr + (palC[0] - rr) * cMix2 * 0.38;
    ringG[i] = rg + (palC[1] - rg) * cMix2 * 0.38;
    ringB[i] = rb + (palC[2] - rb) * cMix2 * 0.38;
  }

  const sampleRingTau = (rr: number): number => {
    const f = (rr - RING_IN) / (RING_OUT - RING_IN);
    if (f <= 0 || f >= 1) return 0;
    const idx = f * (BINS - 1);
    const i0 = idx | 0;
    const fr = idx - i0;
    return ringTau[i0] + (ringTau[Math.min(BINS - 1, i0 + 1)] - ringTau[i0]) * fr;
  };

  // --- 1. Base: Tightly framed oblate 3D gas/ice giant with banded clouds & ring-cast shadows ---
  const size = eco ? 320 : 448;
  const c = size * 0.5;
  const pR = size * 0.465;
  const invR = 1 / pR;

  const bandA = mixRgb(rim, [238, 224, 250], 0.38);
  const bandB = mixRgb(glow, [94, 72, 138], 0.42);
  const bandC = mixRgb(rim, [226, 174, 182], 0.32);
  const polarCol = mixRgb(glow, [38, 34, 72], 0.68);

  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;

  // Light dot ring normal for ring-cast shadow calculation
  const lDotN = LIGHT[0] * nxR + LIGHT[1] * nyR + LIGHT[2] * nzR;

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invR;
    const dy2 = dy * dy;
    if (dy2 > 1.02) continue;

    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invR;
      // Rotate into planet-axis frame (ring normal = planet north pole)
      const lx = dx * cr + (-dy) * sr;
      const ly = -dx * sr + (-dy) * cr;
      // Subtle gas-giant oblateness (flattened ~7% at poles)
      const oy = ly * 1.075;
      const d2 = lx * lx + oy * oy;
      if (d2 > 1.02) continue;

      const dist = Math.sqrt(d2);
      const cov = clamp((1 - dist) * pR + 0.5, 0, 1);
      if (cov <= 0.001) continue;

      const sx = dist > 0.9999 ? dx / dist : dx;
      const sy = dist > 0.9999 ? -dy / dist : -dy;
      const sz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));

      // Planet latitude along ring normal
      const lat = sx * nxR + sy * nyR + sz * nzR;
      const lonU = sx * ux + sy * uy + sz * uz;
      const lonV = sx * vx + sy * vy + sz * vz;

      // Turbulent Juno/Cassini zonal bands + Kelvin-Helmholtz swirls
      const warp = noise.fbm(lonU * 2.4 + 2.1, lat * 6.5, lonV * 2.4 - 1.3, 4);
      const eddy = noise.fbm(lonU * 5.2 - 3.4, lat * 11.2 + warp * 1.4, lonV * 5.2 + 1.9, 3);
      const latW = lat + (warp - 0.5) * 0.14 + (eddy - 0.5) * 0.045;

      const z1 = 0.5 + 0.5 * Math.sin(latW * 19.0 + 0.4);
      const z2 = 0.5 + 0.5 * Math.cos(latW * 35.0 - warp * 3.0);
      const fine = noise.n(lonU * 14, latW * 28, lonV * 14);

      let ar = bandB[0] + (bandA[0] - bandB[0]) * z1;
      let ag = bandB[1] + (bandA[1] - bandB[1]) * z1;
      let ab = bandB[2] + (bandA[2] - bandB[2]) * z1;

      // Rosy/cream mid-latitude jets
      const warmJet = sstep(0.45, 0.88, z2) * (1 - Math.abs(lat) * 0.7);
      ar += (bandC[0] - ar) * warmJet * 0.48;
      ag += (bandC[1] - ag) * warmJet * 0.48;
      ab += (bandC[2] - ab) * warmJet * 0.48;

      // Anticyclonic storm oval near southern mid-latitudes
      const stDx = (lonU - 0.22) * 3.6;
      const stDy = (lat + 0.26) * 6.8;
      const stD = stDx * stDx + stDy * stDy;
      if (stD < 1.2) {
        const stEye = Math.exp(-stD * 2.4);
        const stRim = Math.exp(-Math.pow((Math.sqrt(stD) - 0.52) / 0.22, 2));
        ar += (248 - ar) * (stEye * 0.42 + stRim * 0.22);
        ag += (232 - ag) * (stEye * 0.36 + stRim * 0.18);
        ab += (242 - ab) * (stEye * 0.32 + stRim * 0.24);
      }

      // Polar atmospheric haze darkening
      const polar = sstep(0.62, 0.96, Math.abs(lat));
      ar += (polarCol[0] - ar) * polar * 0.72 + (fine - 0.5) * 14;
      ag += (polarCol[1] - ag) * polar * 0.72 + (fine - 0.5) * 14;
      ab += (polarCol[2] - ab) * polar * 0.72 + (fine - 0.5) * 14;

      // Ring-cast shadow onto the planet surface
      let ringShadow = 1;
      if (Math.abs(lDotN) > 0.02) {
        const tHit = -lat / lDotN;
        if (tHit > 0) {
          const hx = sx + LIGHT[0] * tHit;
          const hy = sy + LIGHT[1] * tHit;
          const hz = sz + LIGHT[2] * tHit;
          const hitR = Math.hypot(hx, hy, hz);
          const tauHit = sampleRingTau(hitR);
          if (tauHit > 0.01) {
            ringShadow = 1 - tauHit * 0.78;
          }
        }
      }

      // Smooth spherical illumination + limb darkening + Fresnel violet/pearl scatter
      const ndl = sx * LIGHT[0] + sy * LIGHT[1] + sz * LIGHT[2];
      const lam = clamp((ndl + 0.16) / 1.16, 0, 1);
      const diffuse = 1.15 * Math.pow(lam, 0.78) * ringShadow;
      const limb = Math.pow(Math.max(0.08, sz), 0.24);

      let lr = ar * (0.024 + diffuse) * limb;
      let lg = ag * (0.022 + diffuse * 0.98) * limb;
      let lb = ab * (0.04 + diffuse * 0.97) * limb;

      const fres = Math.pow(1 - sz, 3.0) * (0.14 + 0.75 * sstep(-0.25, 0.6, ndl));
      lr += rim[0] * fres * 0.72;
      lg += rim[1] * fres * 0.72;
      lb += rim[2] * fres * 0.85;

      const o = (iy * size + ix) * 4;
      data[o] = clamp(lr, 0, 255);
      data[o + 1] = clamp(lg, 0, 255);
      data[o + 2] = clamp(lb, 0, 255);
      data[o + 3] = Math.round(cov * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // --- 2. LayerA (Back Ring Half) & LayerB (Front Ring Half) ---
  // Rendered in exact screen-aligned perspective with cylindrical planet shadow across back rings!
  const ringW = eco ? 640 : 896;
  const ringH = eco ? 360 : 504;
  const cxR = ringW * 0.5;
  const cyR = ringH * 0.5;
  const pxPerPlanetR = ringW / (RING_OUT * 2.06); // guarantees zero horizontal clipping

  const [layerA, ga] = mkCanvas(ringW, ringH);
  const [layerB, gb] = mkCanvas(ringW, ringH);
  const imgBack = ga.createImageData(ringW, ringH);
  const imgFront = gb.createImageData(ringW, ringH);
  const dBack = imgBack.data;
  const dFront = imgFront.data;

  // Ray direction from camera is (0, 0, -1), plane equation P · N = 0 => x*nxR + y*nyR + z*nzR = 0
  // Therefore z = -(x*nxR + y*nyR) / nzR
  const invNzR = 1 / nzR;

  for (let iy = 0; iy < ringH; iy++) {
    const py = -(iy + 0.5 - cyR) / pxPerPlanetR; // view-space y up
    for (let ix = 0; ix < ringW; ix++) {
      const px = (ix + 0.5 - cxR) / pxPerPlanetR;
      const pz = -(px * nxR + py * nyR) * invNzR;

      const r2 = px * px + py * py + pz * pz;
      if (r2 < RING_IN * RING_IN || r2 > RING_OUT * RING_OUT) continue;

      const rr = Math.sqrt(r2);
      const f = (rr - RING_IN) / (RING_OUT - RING_IN);
      const bPos = f * (BINS - 1);
      const i0 = bPos | 0;
      const i1 = i0 < BINS - 1 ? i0 + 1 : i0;
      const fr = bPos - i0;

      const tau = ringTau[i0] + (ringTau[i1] - ringTau[i0]) * fr;
      if (tau <= 0.008) continue;

      // Subtle azimuthal ice-crystal sparkle & forward-scattering luminance
      const ang = Math.atan2(px * vx + py * vy + pz * vz, px * ux + py * uy + pz * uz);
      const phaseGlint = 0.88 + 0.14 * Math.cos(ang - 0.65) + 0.06 * Math.sin(ang * 13 + rr * 18);

      // Cylindrical planet shadow cast onto the ring plane
      const projL = px * LIGHT[0] + py * LIGHT[1] + pz * LIGHT[2];
      let shadow = 1;
      if (projL < 0) {
        // Perpendicular distance from ring point to the planet-shadow axis
        const cxS = px - projL * LIGHT[0];
        const cyS = py - projL * LIGHT[1];
        const czS = pz - projL * LIGHT[2];
        const dAxis = Math.hypot(cxS, cyS, czS);
        // Smooth penumbra right at dAxis = 1.0 planet radius
        shadow = 0.08 + 0.92 * sstep(0.955, 1.045, dAxis);
      }

      const rCol = (ringR[i0] + (ringR[i1] - ringR[i0]) * fr) * phaseGlint * shadow;
      const gCol = (ringG[i0] + (ringG[i1] - ringG[i0]) * fr) * phaseGlint * shadow;
      const bCol = (ringB[i0] + (ringB[i1] - ringB[i0]) * fr) * phaseGlint * shadow;

      // Split cleanly into back (pz < 0, behind planet) and front (pz >= 0, crossing in front of planet)
      const target = pz >= 0 ? dFront : dBack;
      const o = (iy * ringW + ix) * 4;
      target[o] = clamp(rCol, 0, 255);
      target[o + 1] = clamp(gCol, 0, 255);
      target[o + 2] = clamp(bCol, 0, 255);
      target[o + 3] = Math.round(clamp(tau * (0.86 + 0.14 * shadow), 0, 1) * 255);
    }
  }
  ga.putImageData(imgBack, 0, 0);
  gb.putImageData(imgFront, 0, 0);

  return {
    key: "",
    size,
    base,
    layerA,
    layerB,
    meta: { ringW, ringH, roll },
  };
}

/* ======================================================================
 * 3. BLACK HOLE (Gargantua Horizon & Frontier Singularities)
 * Pixel-baked relativistic lensing + sheared Doppler accretion plasma
 * ====================================================================== */
function bakeBlackHole(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const noise = makeNoise3(dest.seed + 503);

  const hotCol: [number, number, number] = [255, 250, 236];
  const midCol = mixRgb(rim, [255, 212, 138], 0.45);
  const coolCol = mixRgb(glow, [182, 78, 36], 0.42);

  // --- 1. Base: Gravitational Lensing Halo + Warped Einstein Arches + Photon Ring + Event Horizon ---
  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;
  const bhR = size * 0.195; // crisp ~100px radius shadow (200px diameter)

  for (let iy = 0; iy < size; iy++) {
    const dy = iy + 0.5 - c;
    for (let ix = 0; ix < size; ix++) {
      const dx = ix + 0.5 - c;
      const dist = Math.hypot(dx, dy);
      const rNorm = dist / bhR; // 1.0 = exact event horizon shadow edge
      if (rNorm > 2.52) continue;

      // Relativistic Doppler beaming: left approaching limb is incandescent white-gold, right receding is deeper amber-copper
      const doppler = clamp(1.18 - (dx / (bhR * 2.2)) * 0.34, 0.62, 1.48);

      // Inside event horizon: pure velvety obsidian void with razor-sharp subpixel transition at photon sphere
      const shadowCov = sstep(bhR - 1.1, bhR + 1.1, dist);

      // Primary ultra-sharp photon ring right at rNorm = 1.02 + secondary faint critical ring
      const photon1 = Math.exp(-Math.pow((rNorm - 1.025) / 0.032, 2)) * 1.18;
      const photon2 = Math.exp(-Math.pow((rNorm - 1.09) / 0.055, 2)) * 0.52;

      // Gravitationally lensed upper & lower warped accretion arches (far disk bent smoothly over/under poles)
      const angle = Math.atan2(dy, dx);
      const vertWeight = Math.pow(Math.abs(Math.sin(angle)), 1.35);
      const upperBias = dy < 0 ? 1.08 : 0.72; // top lensed arch slightly brighter than bottom under-arch
      const archRad = Math.exp(-Math.pow((rNorm - 1.19) / 0.24, 2)) * sstep(0.98, 1.08, rNorm);
      // Filamentary sheared plasma inside the lensed arches
      const shearU = Math.cos(angle) * 2.2 + rNorm * 3.8;
      const shearV = Math.sin(angle) * 2.2 - rNorm * 2.4;
      const fil = 0.55 + 0.45 * noise.fbm(shearU, shearV, rNorm * 5.2, 3);
      const fineArc = 0.72 + 0.28 * Math.sin(rNorm * 34 + fil * 4.2);
      const lensedArch = archRad * vertWeight * upperBias * fil * fineArc * 0.96;

      // Broad warm gravitational lensing halo
      const outerHalo = Math.exp(-Math.pow(Math.max(0, rNorm - 1.04) / 0.68, 1.6)) * 0.36 * (1 - sstep(2.05, 2.5, rNorm));

      const intensity = (photon1 + photon2 + lensedArch + outerHalo) * doppler;

      // Map blackbody temperature: core/photon = white-gold -> mid = brass/amber -> outer = smoky crimson-orange
      const temp = clamp(photon1 * 0.95 + photon2 * 0.5 + lensedArch * 0.68, 0, 1);
      let lr = coolCol[0] + (midCol[0] - coolCol[0]) * sstep(0.08, 0.55, temp);
      let lg = coolCol[1] + (midCol[1] - coolCol[1]) * sstep(0.08, 0.55, temp);
      let lb = coolCol[2] + (midCol[2] - coolCol[2]) * sstep(0.08, 0.55, temp);

      const whiteHot = sstep(0.58, 1.12, temp * doppler);
      lr += (hotCol[0] - lr) * whiteHot;
      lg += (hotCol[1] - lg) * whiteHot;
      lb += (hotCol[2] - lb) * whiteHot;

      // Blend obsidian interior with luminous exterior seamlessly
      const extAlpha = clamp(intensity * 0.92, 0, 1);
      const totalAlpha = 1 - (1 - (1 - shadowCov)) * (1 - extAlpha);
      if (totalAlpha <= 0.004) continue;

      // Inside shadow: obsidian (#010205) + tiny photon ring bleed at the exact rim
      const lum = clamp(intensity, 0, 1.35);
      const outR = (1 * (1 - shadowCov) + lr * lum * shadowCov) + hotCol[0] * photon1 * 0.35 * (1 - shadowCov);
      const outG = (2 * (1 - shadowCov) + lg * lum * shadowCov) + hotCol[1] * photon1 * 0.32 * (1 - shadowCov);
      const outB = (5 * (1 - shadowCov) + lb * lum * shadowCov) + hotCol[2] * photon1 * 0.25 * (1 - shadowCov);

      const o = (iy * size + ix) * 4;
      data[o] = clamp(outR, 0, 255);
      data[o + 1] = clamp(outG, 0, 255);
      data[o + 2] = clamp(outB, 0, 255);
      data[o + 3] = Math.round(clamp(Math.max(1 - shadowCov, extAlpha), 0, 1) * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // --- 2. LayerA: Top-Down Sheared Logarithmic-Spiral Turbulent Plasma Accretion Disk ---
  const [layerA, ga] = mkCanvas(size);
  const dImg = ga.createImageData(size, size);
  const dData = dImg.data;
  const diskNoise = makeNoise3(dest.seed + 821);
  const rIn = size * 0.165;
  const rOut = size * 0.49;

  for (let iy = 0; iy < size; iy++) {
    const dy = iy + 0.5 - c;
    for (let ix = 0; ix < size; ix++) {
      const dx = ix + 0.5 - c;
      const dist = Math.hypot(dx, dy);
      if (dist < rIn * 0.88 || dist > rOut) continue;

      const f = clamp((dist - rIn) / (rOut - rIn), 0, 1);
      const theta = Math.atan2(dy, dx);
      // Logarithmic spiral twist creates authentic Keplerian differential shear
      const spiral = theta + Math.log(f + 0.16) * 4.4;
      const sx = Math.cos(spiral) * (1.8 + f * 2.2);
      const sy = Math.sin(spiral) * (1.8 + f * 2.2);

      const turb = diskNoise.fbm(sx + 2.4, sy - 1.7, f * 5.2, 4);
      const streak = diskNoise.ridged(sx * 1.9 - 3.1, sy * 1.9 + 2.5, f * 9.5, 3);
      const rings = 0.65 + 0.35 * Math.sin(f * TAU * 8.5 + turb * 3.8);

      // Inner ISCO incandescent edge + smooth radial fadeout
      const innerEnv = sstep(rIn * 0.9, rIn * 1.08, dist);
      const outerEnv = Math.pow(1 - f, 1.35);
      const iscoHot = Math.exp(-Math.pow(f / 0.12, 2)) * 0.85;

      const density = innerEnv * outerEnv * clamp(turb * 0.52 + streak * 0.56 * rings + iscoHot, 0, 1.25);
      if (density <= 0.01) continue;

      const heat = clamp((1 - f) * 0.85 + streak * 0.35 + iscoHot * 0.65, 0, 1.15);
      let lr = coolCol[0] + (midCol[0] - coolCol[0]) * sstep(0.15, 0.62, heat);
      let lg = coolCol[1] + (midCol[1] - coolCol[1]) * sstep(0.15, 0.62, heat);
      let lb = coolCol[2] + (midCol[2] - coolCol[2]) * sstep(0.15, 0.62, heat);

      const white = sstep(0.68, 1.1, heat);
      lr += (hotCol[0] - lr) * white;
      lg += (hotCol[1] - lg) * white;
      lb += (hotCol[2] - lb) * white;

      const o = (iy * size + ix) * 4;
      dData[o] = clamp(lr, 0, 255);
      dData[o + 1] = clamp(lg, 0, 255);
      dData[o + 2] = clamp(lb, 0, 255);
      dData[o + 3] = Math.round(clamp(density * 0.88, 0, 1) * 255);
    }
  }
  ga.putImageData(dImg, 0, 0);

  // --- 3. LayerB: Crisp Relativistic Front-Crossing Plasma Bridge + Doppler Caustic ---
  const [layerB, gb] = mkCanvas(size);
  gb.save();
  gb.translate(c, c);

  // Approaching-side hot golden-white Doppler caustic bloom
  const dopGlow = gb.createRadialGradient(-bhR * 1.05, 0, bhR * 0.1, -bhR * 1.05, 0, bhR * 1.45);
  dopGlow.addColorStop(0, "rgba(255,250,235,0.42)");
  dopGlow.addColorStop(0.35, rgba(midCol, 0.22));
  dopGlow.addColorStop(1, "rgba(0,0,0,0)");
  gb.fillStyle = dopGlow;
  gb.beginPath();
  gb.arc(-bhR * 1.05, 0, bhR * 1.45, 0, TAU);
  gb.fill();

  // Sharp incandescent horizontal plasma ribbon slicing cleanly in front of the event horizon
  const spanX = size * 0.46;
  const ribbonG = gb.createLinearGradient(-spanX, 0, spanX, 0);
  ribbonG.addColorStop(0, "rgba(212,134,68,0)");
  ribbonG.addColorStop(0.22, rgba(midCol, 0.68));
  ribbonG.addColorStop(0.36, "rgba(255,250,236,0.96)");
  ribbonG.addColorStop(0.52, "rgba(255,244,214,0.88)");
  ribbonG.addColorStop(0.72, rgba(midCol, 0.56));
  ribbonG.addColorStop(0.88, rgba(coolCol, 0.24));
  ribbonG.addColorStop(1, "rgba(182,78,36,0)");

  gb.fillStyle = ribbonG;
  gb.beginPath();
  gb.ellipse(0, size * 0.012, spanX, size * 0.022, 0, 0, TAU);
  gb.fill();

  // Thin blazing inner core filament right along the front disk plane
  const coreG = gb.createLinearGradient(-spanX * 0.85, 0, spanX * 0.85, 0);
  coreG.addColorStop(0, "rgba(255,255,255,0)");
  coreG.addColorStop(0.28, "rgba(255,252,242,0.92)");
  coreG.addColorStop(0.55, "rgba(255,244,218,0.82)");
  coreG.addColorStop(0.85, "rgba(244,190,112,0.22)");
  coreG.addColorStop(1, "rgba(255,255,255,0)");
  gb.fillStyle = coreG;
  gb.beginPath();
  gb.ellipse(0, size * 0.01, spanX * 0.85, size * 0.0075, 0, 0, TAU);
  gb.fill();
  gb.restore();

  return { key: "", size, base, layerA, layerB };
}

/* ======================================================================
 * 4. PLANETARY NEBULA (Helix Eye & Frontier Nebulae)
 * JWST/Hubble-style domain-warped ionized O-III cavity + radial cometary knots
 * ====================================================================== */
function bakeNebula(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const invC = 1 / c;
  const rim = dest.atmosphere.rim; // O-III cyan/emerald
  const glow = dest.atmosphere.glow; // H-alpha rose/magenta
  const n1 = makeNoise3(dest.seed + 307);
  const n2 = makeNoise3(dest.seed + 613);
  const R = rng(dest.seed + 71);

  const innerCol = mixRgb(rim, [188, 250, 248], 0.36);
  const midCol = mixRgb(rim, [92, 198, 212], 0.35);
  const outerCol = mixRgb(glow, [226, 98, 138], 0.42);
  const dustCol = mixRgb(glow, [148, 72, 168], 0.48);

  // --- 1. Base: Inner Ionized O-III Shell + Sculpted Torus + Radial Cometary Knots ---
  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invC;
    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invC;
      // Slightly elliptical oblique eye geometry (like the real Helix Nebula)
      const ex = dx * 0.96 + dy * 0.16;
      const ey = (-dx * 0.16 + dy * 0.96) * 1.16;
      const dist = Math.hypot(ex, ey);
      if (dist > 0.96) continue;

      const ang = Math.atan2(ey, ex);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      // Domain-warped organic cloud structure
      const wx = n1.fbm(ex * 2.6 + 1.4, ey * 2.6 - 2.1, 0.7, 3);
      const wy = n1.fbm(ex * 2.6 - 3.2, ey * 2.6 + 1.8, 2.3, 3);
      const qx = ex * 3.1 + (wx - 0.5) * 0.82;
      const qy = ey * 3.1 + (wy - 0.5) * 0.82;

      const cloud = n1.fbm(qx, qy, 1.2, 4);
      const fil = n1.ridged(qx * 1.45, qy * 1.45, 3.1, 3);

      // Radial cometary knots & sculpted inward-pointing spokes along the inner rim!
      const rayNoise = n1.ridged(ca * 7.5 + 2.1, sa * 7.5 - 1.4, dist * 2.4, 3);
      const knotBand = Math.exp(-Math.pow((dist - 0.42) / 0.16, 2));
      const knots = Math.pow(rayNoise, 2.2) * knotBand * 0.54;

      // Hollow central cavity -> bright O-III turquoise ring -> soft lacy falloff
      const cavity = Math.exp(-Math.pow(dist / 0.28, 2)) * 0.34 * (0.6 + 0.4 * cloud);
      const mainRing = Math.exp(-Math.pow((dist - 0.48) / 0.21, 2)) * (0.45 + 0.65 * fil) * (0.55 + 0.55 * cloud);
      const outerFade = 1 - sstep(0.68, 0.95, dist);

      const dens = (cavity + mainRing + knots) * outerFade;
      if (dens <= 0.008) continue;

      // Radial ionization gradient: bright cyan-white inner cavity -> emerald-teal mid -> rose-violet outer shock
      const radialT = sstep(0.24, 0.68, dist);
      let lr = innerCol[0] + (midCol[0] - innerCol[0]) * sstep(0.1, 0.42, dist);
      let lg = innerCol[1] + (midCol[1] - innerCol[1]) * sstep(0.1, 0.42, dist);
      let lb = innerCol[2] + (midCol[2] - innerCol[2]) * sstep(0.1, 0.42, dist);

      lr += (outerCol[0] - lr) * radialT * 0.72;
      lg += (outerCol[1] - lg) * radialT * 0.72;
      lb += (outerCol[2] - lb) * radialT * 0.72;

      // Crisp bright golden-cyan knot tips
      lr += knots * 95;
      lg += knots * 125;
      lb += knots * 115;

      const o = (iy * size + ix) * 4;
      data[o] = clamp(lr, 0, 255);
      data[o + 1] = clamp(lg, 0, 255);
      data[o + 2] = clamp(lb, 0, 255);
      data[o + 3] = Math.round(clamp(dens * 0.86, 0, 1) * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // --- 2. LayerA: Counter-Rotating Outer H-Alpha Shock Filaments & Embedded Star Nursery ---
  const [layerA, ga] = mkCanvas(size);
  const imgA = ga.createImageData(size, size);
  const dA = imgA.data;

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invC;
    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invC;
      const ex = dx * 1.06 - dy * 0.18;
      const ey = (dx * 0.18 + dy * 1.06) * 0.92;
      const dist = Math.hypot(ex, ey);
      if (dist > 0.97) continue;

      const w1 = n2.fbm(ex * 2.2 - 1.9, ey * 2.2 + 2.4, 1.1, 3);
      const qx = ex * 3.5 + (w1 - 0.5) * 0.95;
      const qy = ey * 3.5 - (w1 - 0.5) * 0.85;

      const shock = n2.ridged(qx * 1.5, qy * 1.5, 2.2, 4);
      const veil = n2.fbm(qx * 0.9, qy * 0.9, 4.1, 3);

      const shell = Math.exp(-Math.pow((dist - 0.58) / 0.24, 2)) * (0.28 + 0.85 * Math.pow(shock, 1.35)) * (0.45 + 0.65 * veil);
      const outerFade = 1 - sstep(0.72, 0.96, dist);
      const dens = shell * outerFade;
      if (dens <= 0.008) continue;

      const mix = sstep(0.35, 0.82, veil);
      const lr = outerCol[0] + (dustCol[0] - outerCol[0]) * mix;
      const lg = outerCol[1] + (dustCol[1] - outerCol[1]) * mix;
      const lb = outerCol[2] + (dustCol[2] - outerCol[2]) * mix;

      const o = (iy * size + ix) * 4;
      dA[o] = clamp(lr, 0, 255);
      dA[o + 1] = clamp(lg, 0, 255);
      dA[o + 2] = clamp(lb, 0, 255);
      dA[o + 3] = Math.round(clamp(dens * 0.72, 0, 1) * 255);
    }
  }
  ga.putImageData(imgA, 0, 0);

  // Embedded pinpoint nursery cluster stars inside LayerA
  for (let i = 0; i < 34; i++) {
    const a = R() * TAU;
    const rad = size * (0.12 + Math.pow(R(), 0.75) * 0.34);
    const sx = c + Math.cos(a) * rad;
    const sy = c + Math.sin(a) * rad;
    const sr = 0.7 + R() * 1.4;
    ga.fillStyle = i % 3 === 0 ? rgba(innerCol, 0.85) : `rgba(255,248,242,${0.45 + R() * 0.45})`;
    ga.beginPath();
    ga.arc(sx, sy, sr, 0, TAU);
    ga.fill();
  }

  return { key: "", size, base, layerA };
}

/* ======================================================================
 * 5. PULSAR (Vela Whisper & Frontier Neutron Stars)
 * Chandra-style pulsar-wind nebula + dipole magnetosphere + knotted polar jets
 * ====================================================================== */
function bakePulsar(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const invC = 1 / c;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const noise = makeNoise3(dest.seed + 257);

  // --- 1. Base: Synchrotron Pulsar-Wind Nebula Torus + Multi-Shell Dipole Field Lines + Core ---
  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;

  // Pixel-bake delicate synchrotron equatorial torus & nested Chandra bow-shock wisps
  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invC;
    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invC;
      // Tilted equatorial plane
      const tx = dx * 0.94 + dy * 0.34;
      const ty = (-dx * 0.34 + dy * 0.94) * 2.25;
      const dTorus = Math.hypot(tx, ty);
      const dRad = Math.hypot(dx, dy);
      if (dRad > 0.94) continue;

      const w = noise.fbm(tx * 4.2 + 1.1, ty * 2.6 - 0.8, 1.5, 3);
      const ripple = 0.6 + 0.4 * Math.sin(dTorus * 26 - w * 4.5);
      const torus1 = Math.exp(-Math.pow((dTorus - 0.38) / 0.14, 2)) * ripple * (0.45 + 0.55 * w);
      const torus2 = Math.exp(-Math.pow((dTorus - 0.64) / 0.12, 2)) * 0.42 * w;
      const coreHaze = Math.exp(-Math.pow(dRad / 0.24, 1.7)) * 0.55;
      const outerFade = 1 - sstep(0.68, 0.93, dRad);

      const dens = (torus1 * 0.58 + torus2 * 0.42 + coreHaze) * outerFade;
      if (dens <= 0.006) continue;

      const hot = sstep(0.35, 0.92, coreHaze + torus1 * 0.5);
      const lr = glow[0] + (rim[0] - glow[0]) * 0.5 + (255 - rim[0]) * hot * 0.65;
      const lg = glow[1] + (rim[1] - glow[1]) * 0.55 + (255 - rim[1]) * hot * 0.65;
      const lb = glow[2] + (rim[2] - glow[2]) * 0.65 + (255 - rim[2]) * hot * 0.65;

      const o = (iy * size + ix) * 4;
      data[o] = clamp(lr, 0, 255);
      data[o + 1] = clamp(lg, 0, 255);
      data[o + 2] = clamp(lb, 0, 255);
      data[o + 3] = Math.round(clamp(dens * 0.8, 0, 1) * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // Crisp analytical dipole magnetic field loops (r = Rmax * sin²(θ)) on both sides
  g.save();
  g.translate(c, c);
  g.rotate(-0.34);
  g.globalCompositeOperation = "lighter";
  const shells = [0.18, 0.27, 0.36, 0.44];
  for (let si = 0; si < shells.length; si++) {
    const rMax = size * shells[si];
    const alpha = 0.44 - si * 0.085;
    g.strokeStyle = si === 0 ? `rgba(220,244,255,${alpha * 1.15})` : rgba(rim, alpha);
    g.lineWidth = (size / 512) * (si === 0 ? 1.8 : 1.25);

    for (const side of [-1, 1]) {
      g.beginPath();
      const steps = 64;
      for (let k = 0; k <= steps; k++) {
        const theta = (k / steps) * Math.PI; // 0 (north pole) -> PI (south pole)
        const s = Math.sin(theta);
        const rad = rMax * s * s;
        const px = side * rad * Math.sin(theta);
        const py = -rad * Math.cos(theta);
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
    }
  }

  // Faceted blazing blue-white neutron star core
  const coreR = size * 0.058;
  const coreG = g.createRadialGradient(0, 0, 0, 0, 0, coreR * 2.2);
  coreG.addColorStop(0, "rgba(255,255,255,1)");
  coreG.addColorStop(0.24, "rgba(232,248,255,0.96)");
  coreG.addColorStop(0.5, rgba(rim, 0.56));
  coreG.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = coreG;
  g.beginPath();
  g.arc(0, 0, coreR * 2.2, 0, TAU);
  g.fill();
  g.restore();

  // --- 2. LayerA: Collimated Relativistic Twin Polar Jets with Helical Shock Knots ---
  const [layerA, ga] = mkCanvas(size);
  const jImg = ga.createImageData(size, size);
  const jData = jImg.data;
  const jNoise = makeNoise3(dest.seed + 449);

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invC;
    const ay = Math.abs(dy);
    if (ay < 0.02 || ay > 0.96) continue;
    // Narrow collimated relativistic beam widening gently with distance
    const beamHalfW = 0.016 + ay * 0.088;
    const xLimit = Math.ceil(c * (beamHalfW * 3.4));
    const ix0 = Math.max(0, Math.floor(c - xLimit));
    const ix1 = Math.min(size - 1, Math.ceil(c + xLimit));

    // Helical shock knots pulsing along the jet axis
    const knotWave = 0.65 + 0.35 * Math.sin(ay * 38 + (dy > 0 ? 0.5 : -0.5));
    const longFade = sstep(0.02, 0.09, ay) * Math.pow(1 - clamp((ay - 0.08) / 0.88, 0, 1), 1.45);

    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = (ix + 0.5 - c) * invC;
      const ax = Math.abs(dx);

      // Sharp glowing inner plasma spine + wider soft synchrotron sheath
      const spine = Math.exp(-Math.pow(ax / (beamHalfW * 0.24), 2)) * 1.15;
      const sheath = Math.exp(-Math.pow(ax / beamHalfW, 2)) * 0.56;
      const turb = 0.72 + 0.28 * jNoise.n(dx * 22, dy * 14, 1.3);

      const val = (spine * knotWave + sheath * turb) * longFade;
      if (val <= 0.008) continue;

      const hot = sstep(0.32, 0.98, spine * longFade);
      const lr = rim[0] + (255 - rim[0]) * hot;
      const lg = rim[1] + (255 - rim[1]) * hot;
      const lb = rim[2] + (255 - rim[2]) * hot;

      const o = (iy * size + ix) * 4;
      jData[o] = clamp(lr, 0, 255);
      jData[o + 1] = clamp(lg, 0, 255);
      jData[o + 2] = clamp(lb, 0, 255);
      jData[o + 3] = Math.round(clamp(val * 0.92, 0, 1) * 255);
    }
  }
  ga.putImageData(jImg, 0, 0);

  return { key: "", size, base, layerA };
}

/* ======================================================================
 * 6. BINARY STARS (Albireo Binary & Frontier Twin Stars)
 * Pixel-baked 3D granulated stellar photospheres + Eddington limb darkening
 * ====================================================================== */
function bakeStarPhotosphere(
  size: number,
  seed: number,
  coreRgb: readonly [number, number, number],
  midRgb: readonly [number, number, number],
  limbRgb: readonly [number, number, number],
  granuleScale: number
): HTMLCanvasElement {
  const [canvas, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;
  const c = size * 0.5;
  const pR = size * 0.285; // crisp photosphere core + generous corona headroom inside sprite
  const invR = 1 / pR;
  const noise = makeNoise3(seed);

  for (let iy = 0; iy < size; iy++) {
    const dy = (iy + 0.5 - c) * invR;
    for (let ix = 0; ix < size; ix++) {
      const dx = (ix + 0.5 - c) * invR;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.72) continue;

      let lr = 0;
      let lg = 0;
      let lb = 0;
      let alpha = 0;

      if (dist <= 1.02) {
        const cov = clamp((1 - dist) * pR + 0.5, 0, 1);
        const nx = dist > 0.9999 ? dx / dist : dx;
        const ny = dist > 0.9999 ? -dy / dist : -dy;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

        // 3D solar granulation (bright rising convection cells + cooler dark intergranular lanes)
        const cell1 = noise.ridged(nx * granuleScale, ny * granuleScale, nz * granuleScale, 3);
        const cell2 = noise.fbm(nx * granuleScale * 0.45 + 3.1, ny * granuleScale * 0.45 - 2.2, nz * granuleScale * 0.45, 3);
        const gran = 0.72 + 0.34 * cell1 + 0.18 * (cell2 - 0.5);

        // Physical Eddington stellar limb darkening I(mu) = 0.32 + 0.68 * mu^0.62
        const mu = Math.max(0.02, nz);
        const limbDark = 0.34 + 0.66 * Math.pow(mu, 0.58);
        const temp = clamp(limbDark * gran, 0, 1.25);

        // Color shifts smoothly from incandescent white core -> bright photosphere -> deep chromospheric limb
        const tCore = sstep(0.68, 1.12, temp);
        const tMid = sstep(0.28, 0.76, temp);

        lr = limbRgb[0] + (midRgb[0] - limbRgb[0]) * tMid;
        lg = limbRgb[1] + (midRgb[1] - limbRgb[1]) * tMid;
        lb = limbRgb[2] + (midRgb[2] - limbRgb[2]) * tMid;

        lr += (coreRgb[0] - lr) * tCore;
        lg += (coreRgb[1] - lg) * tCore;
        lb += (coreRgb[2] - lb) * tCore;

        // Bright chromospheric rim flash
        const rimFlash = Math.pow(1 - mu, 4.2) * 0.45;
        lr += limbRgb[0] * rimFlash;
        lg += limbRgb[1] * rimFlash;
        lb += limbRgb[2] * rimFlash;

        alpha = cov;
      }

      // Continuous streaming corona outside the photosphere limb
      if (dist > 0.92) {
        const ang = Math.atan2(dy, dx);
        const streamer = 0.62 + 0.38 * noise.fbm(Math.cos(ang) * 3.4, Math.sin(ang) * 3.4, dist * 1.6, 3);
        const corona = Math.exp(-Math.pow(Math.max(0, dist - 0.96) / 0.34, 1.45)) * streamer * (1 - sstep(1.42, 1.72, dist));
        const cA = clamp(corona * 0.85, 0, 1);

        if (alpha < 0.999) {
          const blend = (1 - alpha) * cA;
          const outA = alpha + blend;
          if (outA > 0.002) {
            const cr = midRgb[0] * 0.65 + limbRgb[0] * 0.35;
            const cg = midRgb[1] * 0.65 + limbRgb[1] * 0.35;
            const cb = midRgb[2] * 0.65 + limbRgb[2] * 0.35;
            lr = (lr * alpha + cr * blend) / outA;
            lg = (lg * alpha + cg * blend) / outA;
            lb = (lb * alpha + cb * blend) / outA;
            alpha = outA;
          }
        }
      }

      if (alpha <= 0.004) continue;
      const o = (iy * size + ix) * 4;
      data[o] = clamp(lr, 0, 255);
      data[o + 1] = clamp(lg, 0, 255);
      data[o + 2] = clamp(lb, 0, 255);
      data[o + 3] = Math.round(clamp(alpha, 0, 1) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

function bakeBinary(dest: Destination, eco: boolean): ExoticSpritePack {
  const starSize = eco ? 256 : 384;
  const orbitSize = eco ? 384 : 512;
  const rim = dest.atmosphere.rim; // Amber/Gold primary
  const glow = dest.atmosphere.glow; // Sapphire/Cobalt secondary

  // Primary K-Giant: incandescent cream-gold core, rich amber mid, molten orange-gold limb
  const base = bakeStarPhotosphere(
    starSize,
    dest.seed + 101,
    [255, 252, 236],
    mixRgb(rim, [252, 198, 118], 0.55),
    mixRgb(rim, [214, 108, 46], 0.52),
    8.5
  );

  // Secondary B-Star: blazing white-cyan core, sapphire photosphere, electric cobalt limb
  const layerA = bakeStarPhotosphere(
    starSize,
    dest.seed + 317,
    [248, 253, 255],
    mixRgb(glow, [148, 214, 255], 0.55),
    mixRgb(glow, [64, 128, 236], 0.55),
    11.5
  );

  // LayerB: Delicate circumbinary orbital dust halo & slender ellipse trace
  const [layerB, gb] = mkCanvas(orbitSize);
  const c = orbitSize * 0.5;
  gb.save();
  gb.translate(c, c);
  gb.rotate(-0.22);

  // Soft circumbinary nebula mist
  const mist = gb.createRadialGradient(0, 0, orbitSize * 0.05, 0, 0, orbitSize * 0.48);
  mist.addColorStop(0, rgba(rim, 0.14));
  mist.addColorStop(0.45, rgba(glow, 0.09));
  mist.addColorStop(1, "rgba(0,0,0,0)");
  gb.fillStyle = mist;
  gb.fillRect(-c, -c, orbitSize, orbitSize);

  // Subtle dashed orbital track
  gb.strokeStyle = rgba(rim, 0.15);
  gb.lineWidth = (orbitSize / 512) * 1.15;
  gb.beginPath();
  gb.ellipse(0, 0, orbitSize * 0.34, orbitSize * 0.115, 0, 0, TAU);
  gb.stroke();
  gb.restore();

  return { key: "", size: starSize, base, layerA, layerB };
}

function getSpritePack(dest: Destination, eco: boolean): ExoticSpritePack {
  const key = `${dest.id}:${eco ? "eco" : "hi"}`;
  const hit = touchCache(key);
  if (hit) return hit;

  let pack: ExoticSpritePack;
  switch (dest.renderKind) {
    case "blackhole":
      pack = bakeBlackHole(dest, eco);
      break;
    case "pulsar":
      pack = bakePulsar(dest, eco);
      break;
    case "binary":
      pack = bakeBinary(dest, eco);
      break;
    case "nebula":
      pack = bakeNebula(dest, eco);
      break;
    case "superring":
      pack = bakeSuperRing(dest, eco);
      break;
    case "exo_planet":
    default:
      pack = bakeExoPlanet(dest, eco);
      break;
  }
  pack.key = key;
  storeCache(pack);
  return pack;
}

/**
 * Draw an interstellar exotic destination using pre-baked high-resolution offscreen sprites.
 * Per-frame cost: strictly 2–5 GPU drawImage blits + lightweight native vector accents.
 * Zero ctx.filter, zero per-frame pixel loops, strict LRU cache <= 3.
 */
export function drawExoticBody(
  ctx: CanvasRenderingContext2D,
  dest: Destination,
  cx: number,
  cy: number,
  r: number,
  t: number,
  alpha: number,
  eco: boolean,
  reducedMotion: boolean
) {
  if (alpha <= 0.01 || r < 0.8) return;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;

  // Distant star-like beacon when very far away
  if (r < 4) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 9);
    g.addColorStop(0, "rgba(255,250,242,0.95)");
    g.addColorStop(0.35, rgba(rim, 0.65));
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 10, cy - 10, 20, 20);
    ctx.restore();
    return;
  }

  const pack = getSpritePack(dest, eco);
  const animT = reducedMotion ? 0 : t;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  switch (dest.renderKind) {
    case "exo_planet": {
      // Visual globe matches Sol planets (radius ~0.98*r), using 96.4% of the crisp 512px canvas
      const globeR = r * 0.98;
      const drawSize = globeR / 0.482;
      const half = drawSize * 0.5;

      // 1. Native-resolution Rayleigh atmospheric outer halo (infinitely crisp at any zoom)
      const haloR = globeR * 1.24;
      const halo = ctx.createRadialGradient(
        -globeR * 0.16,
        -globeR * 0.14,
        globeR * 0.86,
        0,
        0,
        haloR
      );
      halo.addColorStop(0, rgba(rim, 0.34));
      halo.addColorStop(0.35, rgba(glow, 0.14));
      halo.addColorStop(0.72, rgba(glow, 0.035));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();

      // 2. Crisp 3D normal-mapped planetary surface
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);

      // 3. Slowly breathing domain-warped atmospheric cloud layer
      if (pack.layerA) {
        const cloudDrift = Math.sin(animT * 0.14) * 0.016;
        ctx.save();
        ctx.rotate(cloudDrift);
        ctx.globalAlpha = alpha * 0.9;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      break;
    }

    case "superring": {
      // Giant planet radius ~0.58*r so the grand 30-division rings span +/- 1.65*r cleanly
      const planetR = r * 0.58;
      const globeDraw = planetR / 0.465;
      const gHalf = globeDraw * 0.5;

      const ringW = (pack.meta?.ringW ?? 896);
      const ringH = (pack.meta?.ringH ?? 504);
      const pxPerPlanetR = ringW / (2.84 * 2.06);
      const rScale = planetR / pxPerPlanetR;
      const drawRW = ringW * rScale;
      const drawRH = ringH * rScale;

      const sway = Math.sin(animT * 0.22) * 0.025;
      ctx.rotate(sway);

      // Soft ambient lavender/ice outer glow
      const haloR = planetR * 1.48;
      const halo = ctx.createRadialGradient(-planetR * 0.15, -planetR * 0.15, planetR * 0.72, 0, 0, haloR);
      halo.addColorStop(0, rgba(rim, 0.22));
      halo.addColorStop(0.55, rgba(glow, 0.07));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();

      // 1. Back ring half (behind planet, with crisp cylindrical planet shadow)
      if (pack.layerA) {
        ctx.drawImage(pack.layerA, -drawRW * 0.5, -drawRH * 0.5, drawRW, drawRH);
      }
      // 2. Oblate banded gas/ice giant with ring-cast shadows
      ctx.drawImage(pack.base, -gHalf, -gHalf, globeDraw, globeDraw);
      // 3. Front ring half crossing seamlessly in front of the planet
      if (pack.layerB) {
        ctx.drawImage(pack.layerB, -drawRW * 0.5, -drawRH * 0.5, drawRW, drawRH);
      }
      break;
    }

    case "blackhole": {
      const tilt = -0.17;
      const baseDraw = r * 2.38;
      const baseHalf = baseDraw * 0.5;
      const diskDraw = r * 2.95;
      const diskHalf = diskDraw * 0.5;

      ctx.rotate(tilt);

      // 1. Back half of rotating equatorial plasma disk (behind the lensed shadow)
      if (pack.layerA) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-diskHalf * 1.1, -diskHalf * 0.5, diskDraw * 1.1, diskHalf * 0.52);
        ctx.clip();
        ctx.scale(1, 0.245);
        ctx.rotate(animT * 0.26);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.78;
        ctx.drawImage(pack.layerA, -diskHalf, -diskHalf, diskDraw, diskDraw);
        ctx.restore();
      }

      // 2. Event horizon shadow + razor-sharp photon ring + lensed upper & lower Einstein arches
      ctx.globalAlpha = alpha;
      ctx.drawImage(pack.base, -baseHalf, -baseHalf, baseDraw, baseDraw);

      // 3. Front half of rotating equatorial plasma disk crossing in front of the black void
      if (pack.layerA) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-diskHalf * 1.1, -diskHalf * 0.02, diskDraw * 1.1, diskHalf * 0.52);
        ctx.clip();
        ctx.scale(1, 0.245);
        ctx.rotate(animT * 0.26);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.94;
        ctx.drawImage(pack.layerA, -diskHalf, -diskHalf, diskDraw, diskDraw);
        ctx.restore();
      }

      // 4. Incandescent relativistic foreground bridge & Doppler caustic
      if (pack.layerB) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * (0.86 + 0.1 * Math.sin(animT * 1.15));
        ctx.drawImage(pack.layerB, -baseHalf * 1.08, -baseHalf * 1.08, baseDraw * 1.08, baseDraw * 1.08);
        ctx.restore();
      }
      break;
    }

    case "nebula": {
      const drawSize = r * 2.58;
      const half = drawSize * 0.5;
      const breathe = 1 + Math.sin(animT * 0.36) * 0.022;

      ctx.globalCompositeOperation = "lighter";
      if (pack.layerA) {
        ctx.save();
        ctx.rotate(-animT * 0.025);
        ctx.scale(breathe, breathe);
        ctx.globalAlpha = alpha * 0.88;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      ctx.save();
      ctx.rotate(animT * 0.032);
      ctx.globalAlpha = alpha * 0.96;
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      ctx.restore();

      // Razor-sharp central white dwarf + slender optical diffraction spikes
      const pulse = 0.88 + 0.12 * Math.sin(animT * 1.7);
      drawDiffractionStar(ctx, 0, 0, r * 0.44, Math.max(2.4, r * 0.034), rim, alpha * pulse, 0.38);
      break;
    }

    case "pulsar": {
      const baseDraw = r * 2.38;
      const baseHalf = baseDraw * 0.5;
      const jetDraw = r * 3.05;
      const jetHalf = jetDraw * 0.5;

      // 1. Sweeping collimated twin relativistic lighthouse jets
      const sweepPhase = Math.sin(animT * 0.78);
      const sweepAng = 0.48 + sweepPhase * 0.36;
      const alignBoost = Math.pow(Math.max(0, Math.cos(animT * 0.78)), 4);
      const pulse = 0.76 + 0.24 * Math.sin(animT * 2.3);

      if (pack.layerA) {
        ctx.save();
        ctx.rotate(sweepAng);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * pulse;
        ctx.drawImage(pack.layerA, -jetHalf, -jetHalf, jetDraw, jetDraw);
        ctx.restore();
      }

      // 2. Pulsar-wind nebula torus + multi-shell dipole magnetosphere + neutron core
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha;
      ctx.drawImage(pack.base, -baseHalf, -baseHalf, baseDraw, baseDraw);

      // 3. Razor-sharp lighthouse core diffraction flare
      drawDiffractionStar(
        ctx,
        0,
        0,
        r * (0.42 + alignBoost * 0.38),
        Math.max(2.8, r * (0.042 + alignBoost * 0.018)),
        rim,
        alpha * (0.85 + alignBoost * 0.15),
        sweepAng
      );
      break;
    }

    case "binary": {
      const orbitDraw = r * 2.45;
      const orbitHalf = orbitDraw * 0.5;
      if (pack.layerB) {
        ctx.globalAlpha = alpha * 0.72;
        ctx.drawImage(pack.layerB, -orbitHalf, -orbitHalf, orbitDraw, orbitDraw);
      }

      const ang = animT * 0.22 + (dest.seed % 7);
      const orbitRx = r * 0.68;
      const orbitRy = r * 0.23;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const tilt = -0.22;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);

      const p1x = (cosA * orbitRx * 0.42) * ct - (sinA * orbitRy * 0.42) * st;
      const p1y = (cosA * orbitRx * 0.42) * st + (sinA * orbitRy * 0.42) * ct;
      const p2x = (-cosA * orbitRx * 0.88) * ct - (-sinA * orbitRy * 0.88) * st;
      const p2y = (-cosA * orbitRx * 0.88) * st + (-sinA * orbitRy * 0.88) * ct;

      // Primary visual photosphere radius ~0.39*r, secondary ~0.27*r (since pR = 0.285 * starSize)
      const s1 = (r * (0.4 + sinA * 0.032)) / 0.285;
      const s2 = (r * (0.27 - sinA * 0.036)) / 0.285;

      // Luminous curved Roche tidal plasma stream linking the twin stars
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const midX = (p1x + p2x) * 0.5 - st * r * 0.12;
      const midY = (p1y + p2y) * 0.5 + ct * r * 0.12;
      const streamG = ctx.createLinearGradient(p1x, p1y, p2x, p2y);
      streamG.addColorStop(0, rgba(rim, 0.34 * alpha));
      streamG.addColorStop(0.5, rgba(mixRgb(rim, glow, 0.5), 0.22 * alpha));
      streamG.addColorStop(1, rgba(glow, 0.34 * alpha));
      ctx.strokeStyle = streamG;
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.quadraticCurveTo(midX, midY, p2x, p2y);
      ctx.stroke();
      ctx.restore();

      const drawPrimary = () => {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = alpha;
        ctx.drawImage(pack.base, p1x - s1 * 0.5, p1y - s1 * 0.5, s1, s1);
        drawDiffractionStar(ctx, p1x, p1y, r * 0.62, Math.max(2.5, r * 0.042), rim, alpha * 0.72, 0.14);
      };
      const drawSecondary = () => {
        if (!pack.layerA) return;
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = alpha;
        ctx.drawImage(pack.layerA, p2x - s2 * 0.5, p2y - s2 * 0.5, s2, s2);
        drawDiffractionStar(ctx, p2x, p2y, r * 0.5, Math.max(2.0, r * 0.032), glow, alpha * 0.84, -0.22);
      };

      // Correct 3D orbital depth ordering
      if (sinA >= 0) {
        drawSecondary();
        drawPrimary();
      } else {
        drawPrimary();
        drawSecondary();
      }
      break;
    }
  }

  ctx.restore();
}

/* ======================================================================
 * Shared Pre-Baked Black Hole Event Assets (Singleton, lazily baked ONCE)
 * Reused across SpaceCanvas (2 drawImage blits) & CosmicEvents (<img> CSS transform)
 * ====================================================================== */
export type BlackHoleEventPalette = "gold" | "violet" | "azure";

export interface PrebakedBlackHoleEventAssets {
  key: string;
  size: number;
  /** Pre-baked obsidian event horizon + photon ring + gravitationally lensed arches */
  base: HTMLCanvasElement;
  /** Pre-baked sheared spiral plasma accretion disk (drawn flattened & rotating) */
  disk: HTMLCanvasElement;
  /** Pre-baked transparent Einstein caustic bloom PNG data URL for pure CSS GPU compositing */
  causticDataUrl: string;
}

const bhEventAssetCache = new Map<string, PrebakedBlackHoleEventAssets>();
const BH_EVENT_PALETTES: Record<
  BlackHoleEventPalette,
  {
    rim: readonly [number, number, number];
    glow: readonly [number, number, number];
    seed: number;
  }
> = {
  gold: { rim: [244, 190, 112], glow: [212, 128, 66], seed: 9103 },
  violet: { rim: [198, 162, 248], glow: [132, 94, 214], seed: 9209 },
  azure: { rim: [148, 212, 255], glow: [82, 146, 232], seed: 9311 },
};

/**
 * Returns pre-baked offscreen sprites & cached caustic PNG data URL for transient Black Hole events.
 * Strictly capped to at most 2 cached variants (compact 192px/256px canvases) and baked ONCE on demand.
 */
export function getPrebakedBlackHoleEventAssets(
  palette: BlackHoleEventPalette = "gold",
  eco = false
): PrebakedBlackHoleEventAssets {
  const key = `${palette}:${eco ? "eco" : "hi"}`;
  const hit = bhEventAssetCache.get(key);
  if (hit) return hit;

  const size = eco ? 192 : 256;
  const c = size * 0.5;
  const spec = BH_EVENT_PALETTES[palette];
  const rim = spec.rim;
  const glow = spec.glow;
  const hotCol: [number, number, number] = [255, 251, 240];
  const noise = makeNoise3(spec.seed);

  // 1. Pre-baked event horizon + photon ring + lensed Einstein arches
  const [base, g] = mkCanvas(size);
  const img = g.createImageData(size, size);
  const data = img.data;
  const bhR = size * 0.19;

  for (let iy = 0; iy < size; iy++) {
    const dy = iy + 0.5 - c;
    for (let ix = 0; ix < size; ix++) {
      const dx = ix + 0.5 - c;
      const dist = Math.hypot(dx, dy);
      const rNorm = dist / bhR;
      if (rNorm > 2.55) continue;

      const doppler = clamp(1.16 - (dx / (bhR * 2.2)) * 0.32, 0.65, 1.44);
      const shadowCov = sstep(bhR - 1.0, bhR + 1.0, dist);
      const photon1 = Math.exp(-Math.pow((rNorm - 1.03) / 0.038, 2)) * 1.15;
      const photon2 = Math.exp(-Math.pow((rNorm - 1.11) / 0.068, 2)) * 0.48;

      const ang = Math.atan2(dy, dx);
      const vertW = Math.pow(Math.abs(Math.sin(ang)), 1.3);
      const archRad = Math.exp(-Math.pow((rNorm - 1.2) / 0.24, 2)) * sstep(0.98, 1.08, rNorm);
      const fil = 0.6 + 0.4 * noise.fbm(Math.cos(ang) * 2.2 + rNorm * 3.2, Math.sin(ang) * 2.2, rNorm * 4.5, 2);
      const lensedArch = archRad * vertW * (dy < 0 ? 1.08 : 0.76) * fil * 0.88;
      const outerHalo = Math.exp(-Math.pow(Math.max(0, rNorm - 1.05) / 0.66, 1.65)) * 0.32 * (1 - sstep(2.0, 2.52, rNorm));

      const intensity = (photon1 + photon2 + lensedArch + outerHalo) * doppler;
      const temp = clamp(photon1 * 0.9 + photon2 * 0.45 + lensedArch * 0.62, 0, 1);
      let lr = glow[0] + (rim[0] - glow[0]) * sstep(0.1, 0.55, temp);
      let lg = glow[1] + (rim[1] - glow[1]) * sstep(0.1, 0.55, temp);
      let lb = glow[2] + (rim[2] - glow[2]) * sstep(0.1, 0.55, temp);

      const white = sstep(0.58, 1.08, temp * doppler);
      lr += (hotCol[0] - lr) * white;
      lg += (hotCol[1] - lg) * white;
      lb += (hotCol[2] - lb) * white;

      const extAlpha = clamp(intensity * 0.9, 0, 1);
      const totalAlpha = Math.max(1 - shadowCov, extAlpha);
      if (totalAlpha <= 0.005) continue;

      const lum = clamp(intensity, 0, 1.3);
      const outR = 2 * (1 - shadowCov) + lr * lum * shadowCov + hotCol[0] * photon1 * 0.3 * (1 - shadowCov);
      const outG = 3 * (1 - shadowCov) + lg * lum * shadowCov + hotCol[1] * photon1 * 0.28 * (1 - shadowCov);
      const outB = 7 * (1 - shadowCov) + lb * lum * shadowCov + hotCol[2] * photon1 * 0.22 * (1 - shadowCov);

      const o = (iy * size + ix) * 4;
      data[o] = clamp(outR, 0, 255);
      data[o + 1] = clamp(outG, 0, 255);
      data[o + 2] = clamp(outB, 0, 255);
      data[o + 3] = Math.round(clamp(totalAlpha, 0, 1) * 255);
    }
  }
  g.putImageData(img, 0, 0);

  // 2. Pre-baked sheared spiral accretion plasma disk
  const [disk, gd] = mkCanvas(size);
  const dImg = gd.createImageData(size, size);
  const dData = dImg.data;
  const rIn = size * 0.16;
  const rOut = size * 0.49;

  for (let iy = 0; iy < size; iy++) {
    const dy = iy + 0.5 - c;
    for (let ix = 0; ix < size; ix++) {
      const dx = ix + 0.5 - c;
      const dist = Math.hypot(dx, dy);
      if (dist < rIn * 0.88 || dist > rOut) continue;

      const f = clamp((dist - rIn) / (rOut - rIn), 0, 1);
      const theta = Math.atan2(dy, dx);
      const spiral = theta + Math.log(f + 0.18) * 4.2;
      const sx = Math.cos(spiral) * (1.7 + f * 2.0);
      const sy = Math.sin(spiral) * (1.7 + f * 2.0);

      const turb = noise.fbm(sx + 1.9, sy - 1.4, f * 4.8, 3);
      const streak = noise.ridged(sx * 1.8 - 2.3, sy * 1.8 + 1.8, f * 8.2, 2);
      const innerEnv = sstep(rIn * 0.9, rIn * 1.08, dist);
      const outerEnv = Math.pow(1 - f, 1.38);
      const isco = Math.exp(-Math.pow(f / 0.13, 2)) * 0.82;

      const density = innerEnv * outerEnv * clamp(turb * 0.52 + streak * 0.54 + isco, 0, 1.2);
      if (density <= 0.012) continue;

      const heat = clamp((1 - f) * 0.82 + streak * 0.34 + isco * 0.6, 0, 1.12);
      let lr = glow[0] + (rim[0] - glow[0]) * sstep(0.14, 0.62, heat);
      let lg = glow[1] + (rim[1] - glow[1]) * sstep(0.14, 0.62, heat);
      let lb = glow[2] + (rim[2] - glow[2]) * sstep(0.14, 0.62, heat);

      const white = sstep(0.68, 1.08, heat);
      lr += (hotCol[0] - lr) * white;
      lg += (hotCol[1] - lg) * white;
      lb += (hotCol[2] - lb) * white;

      const o = (iy * size + ix) * 4;
      dData[o] = clamp(lr, 0, 255);
      dData[o + 1] = clamp(lg, 0, 255);
      dData[o + 2] = clamp(lb, 0, 255);
      dData[o + 3] = Math.round(clamp(density * 0.88, 0, 1) * 255);
    }
  }
  gd.putImageData(dImg, 0, 0);

  // 3. Pre-baked transparent Einstein caustic shimmer halo (cached once as PNG data URL for CosmicEvents)
  const [caustic, gc] = mkCanvas(size);
  gc.save();
  gc.translate(c, c);
  const outer = gc.createRadialGradient(0, 0, size * 0.16, 0, 0, size * 0.49);
  outer.addColorStop(0, "rgba(0,0,0,0)");
  outer.addColorStop(0.24, rgba(rim, 0.26));
  outer.addColorStop(0.46, rgba(glow, 0.15));
  outer.addColorStop(0.75, rgba(glow, 0.04));
  outer.addColorStop(1, "rgba(0,0,0,0)");
  gc.fillStyle = outer;
  gc.beginPath();
  gc.arc(0, 0, size * 0.49, 0, TAU);
  gc.fill();

  // Crisp Einstein gravitational caustic ring hairline
  gc.strokeStyle = rgba(rim, 0.56);
  gc.lineWidth = 1.35;
  gc.beginPath();
  gc.arc(0, 0, size * 0.265, 0, TAU);
  gc.stroke();

  gc.strokeStyle = rgba(hotCol, 0.34);
  gc.lineWidth = 0.85;
  gc.setLineDash([8, 12]);
  gc.beginPath();
  gc.arc(0, 0, size * 0.345, 0, TAU);
  gc.stroke();
  gc.restore();

  const asset: PrebakedBlackHoleEventAssets = {
    key,
    size,
    base,
    disk,
    causticDataUrl: caustic.toDataURL("image/png"),
  };

  // Cap cache strictly at 2 entries to keep memory minimal
  bhEventAssetCache.set(key, asset);
  while (bhEventAssetCache.size > 2) {
    const oldest = bhEventAssetCache.keys().next().value;
    if (oldest !== undefined) bhEventAssetCache.delete(oldest);
    else break;
  }
  return asset;
}


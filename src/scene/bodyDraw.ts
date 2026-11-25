import type { BodyKind } from "../data/bodies";
import { getPlanetTex, type PlanetKind, type TexLevel } from "./planetTex";

const TAU = Math.PI * 2;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type RGB = [number, number, number];
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ======================================================================
 * 渲染思路
 *  1. 光源固定在画面左上，相机固定 → 每个像素的法线、明暗、临边、大气散射、
 *     环投影等都与自转无关，只在"几何阶段"按半径档位预计算一次（分帧完成，不卡顿）。
 *  2. 每帧只做：按自转角在柱面贴图上做双线性采样 → 乘以预计算的光照 → 写入 ImageData。
 *     贴图按屏幕分辨率选 mip 级（避免缩小时闪烁），临边用像素覆盖率做抗锯齿。
 *  3. 自转角变化不足 ~0.5 个像素时直接复用上一帧的结果（慢速自转时几乎零开销）。
 *  4. 帧耗时监控：渲染占用过高时自动降低内部分辨率，保证 30fps 以上。
 * ====================================================================== */

interface Pal {
  light: RGB;
  mid: RGB;
  dark: RGB;
  glow?: RGB;
}
// 低饱和配色，长时间注视不刺眼（也用作贴图生成完成前的占位色）
const PAL: Record<PlanetKind, Pal> = {
  earth: { light: [112, 154, 186], mid: [54, 96, 132], dark: [22, 44, 72], glow: [110, 160, 205] },
  moon: { light: [192, 190, 182], mid: [136, 134, 130], dark: [68, 68, 72] },
  mars: { light: [192, 130, 102], mid: [140, 88, 68], dark: [76, 44, 40], glow: [190, 130, 100] },
  jupiter: { light: [206, 184, 152], mid: [168, 138, 108], dark: [92, 72, 60] },
  saturn: { light: [212, 192, 152], mid: [176, 150, 114], dark: [96, 78, 62] },
  neptune: { light: [112, 150, 198], mid: [62, 98, 156], dark: [28, 44, 88], glow: [100, 140, 200] },
  pluto: { light: [202, 186, 166], mid: [150, 128, 110], dark: [78, 64, 58] },
};

interface Cfg {
  spin: number; // rad/s（t 为秒）
  roll: number; // 自转轴在画面内的倾角
  pitch: number; // 自转轴朝向观察者的倾角（>0：能看到北极）
  limbQ: number; // 临边昏暗指数
  soft: number; // 明暗交界线的柔和度
  gain: number; // 日照亮度
  amb: RGB; // 夜面环境光（相对值）
  tint?: RGB; // 明暗交界处的色调（大气折射：地球偏橙、火星偏蓝）
  relK: number; // 浮雕光照强度（0 = 无）
  glow?: RGB; // 大气颜色
  rim: number; // 球内临边散射强度
  rimPow: number;
  halo: number; // 球外光晕强度
  haloH: number; // 光晕标高（相对半径）
  cloud?: boolean; // 独立运动的云层
  cloudSpin?: number; // 云层自转 / 地表自转
  shear?: number; // 纬向差速（按纬度带错位摆动，单位：圈）
  shearW?: number;
  shearK?: number;
  shearOn?: "ground" | "cloud";
  ring?: boolean;
}

const CFG: Record<PlanetKind, Cfg> = {
  earth: { spin: 0.05, roll: 0.41, pitch: 0.16, limbQ: 0.14, soft: 0.2, gain: 1.1, amb: [0.012, 0.018, 0.034], tint: [0.34, 0.11, -0.05], relK: 0.42, glow: [118, 166, 214], rim: 0.6, rimPow: 3.4, halo: 0.55, haloH: 0.05, cloud: true, cloudSpin: 1.22, shear: 0.006, shearW: 0.4, shearK: 0.045, shearOn: "cloud" },
  moon: { spin: 0.02, roll: 0.05, pitch: 0.06, limbQ: 0.06, soft: 0.015, gain: 1.0, amb: [0.01, 0.01, 0.012], relK: 1.0, rim: 0, rimPow: 3, halo: 0, haloH: 0.03 },
  mars: { spin: 0.04, roll: 0.44, pitch: 0.12, limbQ: 0.15, soft: 0.05, gain: 1.05, amb: [0.016, 0.013, 0.014], tint: [-0.03, 0.01, 0.1], relK: 0.85, glow: [200, 154, 122], rim: 0.4, rimPow: 3.6, halo: 0.22, haloH: 0.04 },
  jupiter: { spin: 0.08, roll: 0.04, pitch: 0.04, limbQ: 0.3, soft: 0.1, gain: 1.12, amb: [0.02, 0.018, 0.02], relK: 0, glow: [214, 190, 156], rim: 0.1, rimPow: 3, halo: 0.1, haloH: 0.03, shear: 0.012, shearW: 0.5, shearK: 0.11, shearOn: "ground" },
  saturn: { spin: 0.06, roll: 0.32, pitch: 0.3, limbQ: 0.28, soft: 0.1, gain: 1.1, amb: [0.02, 0.018, 0.018], relK: 0, glow: [216, 198, 158], rim: 0.1, rimPow: 3, halo: 0.08, haloH: 0.03, shear: 0.006, shearW: 0.5, shearK: 0.09, shearOn: "ground", ring: true },
  neptune: { spin: 0.04, roll: 0.2, pitch: 0.1, limbQ: 0.22, soft: 0.12, gain: 1.15, amb: [0.012, 0.018, 0.04], relK: 0, glow: [104, 150, 216], rim: 0.55, rimPow: 3, halo: 0.38, haloH: 0.06, shear: 0.008, shearW: 0.5, shearK: 0.1, shearOn: "ground" },
  pluto: { spin: 0.025, roll: 0.2, pitch: 0.1, limbQ: 0.08, soft: 0.04, gain: 1.12, amb: [0.012, 0.011, 0.014], relK: 0.9, glow: [150, 170, 214], rim: 0.12, rimPow: 3.2, halo: 0.1, haloH: 0.07 },
};

/** 光源方向（视图空间：x 右、y 上、z 朝向观察者），光在左上前方 */
const LIGHT = (() => {
  const x = -0.58;
  const y = 0.5;
  const z = 0.66;
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
})();

/* ---------------- 土星环：径向光学厚度剖面（模块级，一次生成） ---------------- */
const RING_IN = 1.2;
const RING_OUT = 2.36;
const RING_N = 4096;
interface RingProfile {
  tau: Float32Array[];
  cr: Float32Array[];
  cg: Float32Array[];
  cb: Float32Array[];
}
let ringProfile: RingProfile | null = null;
function getRingProfile(): RingProfile {
  if (ringProfile) return ringProfile;
  const R = rng(77);
  // 1D 值噪声表
  const tab = new Float32Array(1024);
  for (let i = 0; i < tab.length; i++) tab[i] = R() * 2 - 1;
  const vn = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = tab[((i % 1024) + 1024) % 1024];
    const b = tab[(((i + 1) % 1024) + 1024) % 1024];
    const s = f * f * (3 - 2 * f);
    return a + (b - a) * s;
  };
  const tau0 = new Float32Array(RING_N);
  const r0 = new Float32Array(RING_N);
  const g0 = new Float32Array(RING_N);
  const b0 = new Float32Array(RING_N);
  const band = (rho: number, a: number, b: number, w = 0.012) => sstep(a - w, a + w, rho) * sstep(b + w, b - w, rho);
  for (let i = 0; i < RING_N; i++) {
    const rho = RING_IN + ((RING_OUT - RING_IN) * (i + 0.5)) / RING_N;
    // 各环的基础厚度（C 环淡、B 环浓、卡西尼缝稀薄、A 环中等）
    let tau = 0.04 * band(rho, 1.2, 1.26);
    tau += (0.1 + 0.07 * vn(rho * 40)) * band(rho, 1.26, 1.52);
    const bring = 0.55 + 0.5 * (vn(rho * 55) * 0.5 + 0.5) + 0.35 * Math.max(0, vn(rho * 130));
    tau += bring * band(rho, 1.52, 1.95) * (0.6 + 0.5 * sstep(1.52, 1.7, rho));
    tau += (0.06 + 0.04 * vn(rho * 90)) * band(rho, 1.95, 2.03, 0.006);
    let a = (0.4 + 0.18 * vn(rho * 70)) * band(rho, 2.03, 2.27, 0.008);
    a *= 1 - 0.95 * band(rho, 2.214, 2.222, 0.002) - 0.9 * band(rho, 2.262, 2.268, 0.0015);
    tau += a;
    tau += 0.16 * Math.exp(-(((rho - 2.325) / 0.004) ** 2)); // F 环
    // 细密的小环缝：多尺度噪声调制
    const fine = 1 + 0.4 * vn(rho * 190 + 7) + 0.28 * vn(rho * 520 + 3) + 0.18 * vn(rho * 1300 + 11);
    tau *= Math.max(0.05, fine);
    tau0[i] = tau;
    // 颜色：C 环偏灰褐，B 环米白，A 环偏暖
    const kB = band(rho, 1.52, 1.95, 0.03);
    const kA = band(rho, 2.03, 2.27, 0.03);
    const br = 0.9 + 0.14 * vn(rho * 150 + 5);
    r0[i] = (150 + 78 * kB + 52 * kA) * br;
    g0[i] = (138 + 66 * kB + 46 * kA) * br;
    b0[i] = (122 + 46 * kB + 32 * kA) * br;
  }
  const mips = (a0: Float32Array) => {
    const out = [a0];
    let cur = a0;
    while (cur.length > 64) {
      const n = new Float32Array(cur.length >> 1);
      for (let i = 0; i < n.length; i++) n[i] = (cur[2 * i] + cur[2 * i + 1]) * 0.5;
      out.push(n);
      cur = n;
    }
    return out;
  };
  ringProfile = { tau: mips(tau0), cr: mips(r0), cg: mips(g0), cb: mips(b0) };
  return ringProfile;
}
const RING_TAU_K = 2.2; // 斜视时的等效光学厚度倍率（让环有半透明感）

let rTau = 0;
let rR = 0;
let rG = 0;
let rB = 0;
function ringSample(p: RingProfile, lvl: number, rho: number) {
  const arr = p.tau[lvl];
  const n = arr.length;
  const f = ((rho - RING_IN) / (RING_OUT - RING_IN)) * n - 0.5;
  let i0 = Math.floor(f);
  const fr = f - i0;
  let i1 = i0 + 1;
  if (i0 < 0) i0 = 0;
  if (i1 > n - 1) i1 = n - 1;
  if (i0 > n - 1) i0 = n - 1;
  rTau = arr[i0] + (arr[i1] - arr[i0]) * fr;
  rR = p.cr[lvl][i0] + (p.cr[lvl][i1] - p.cr[lvl][i0]) * fr;
  rG = p.cg[lvl][i0] + (p.cg[lvl][i1] - p.cg[lvl][i0]) * fr;
  rB = p.cb[lvl][i0] + (p.cb[lvl][i1] - p.cb[lvl][i0]) * fr;
}
function ringMipFor(p: RingProfile, Ri: number) {
  const need = (RING_OUT - RING_IN) * Ri * 1.5;
  let lvl = 0;
  while (lvl + 1 < p.tau.length && RING_N >> (lvl + 1) >= need) lvl++;
  return lvl;
}

/* ---------------- 几何缓存（按天体 + 半径档位） ---------------- */
const BUCKETS = [20, 26, 32, 40, 50, 62, 76, 92, 112, 136, 164, 196, 224, 256];
const MAX_RI = BUCKETS[BUCKETS.length - 1];
const LUTN = 512;
const LUT_LO = -1.3;
const LUT_K = (LUTN - 1) / 2.6;
const ROWS = 512;

interface Geo {
  kind: PlanetKind;
  Ri: number;
  pad: number;
  S: number;
  nextRow: number;
  done: boolean;
  rowX0: Int16Array;
  rowX1: Int16Array;
  rowK: Int32Array;
  u0: Float32Array;
  vv: Float32Array;
  ndl: Float32Array;
  le: Float32Array;
  lt: Float32Array;
  lm: Float32Array;
  rim: Float32Array;
  cov: Float32Array;
  spec: Float32Array | null;
  nw: Float32Array | null;
  halo: Uint8ClampedArray;
  img: ImageData;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  g2d: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  lutR: Float32Array;
  lutG: Float32Array;
  lutB: Float32Array;
  // 渲染状态
  key: string;
  lastG: number;
  lastC: number;
  lastT: number;
  used: number;
}

function makeCanvas(w: number, h: number) {
  if (typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(w, h);
    return { canvas: c as HTMLCanvasElement | OffscreenCanvas, g2d: c.getContext("2d")! as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D };
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { canvas: c as HTMLCanvasElement | OffscreenCanvas, g2d: c.getContext("2d")! as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D };
}

/** 轴向（视图空间）：R = Rz(roll)·Rx(pitch)，轴 = R·(0,1,0) */
function axisOf(cfg: Cfg): [number, number, number] {
  return [-Math.sin(cfg.roll) * Math.cos(cfg.pitch), Math.cos(cfg.roll) * Math.cos(cfg.pitch), Math.sin(cfg.pitch)];
}

function newGeo(kind: PlanetKind, Ri: number): Geo {
  const cfg = CFG[kind];
  const pad = Math.ceil(Ri * Math.min(0.3, cfg.haloH * 3.4)) + 3;
  const c = Ri + pad;
  const S = 2 * c;
  const rowX0 = new Int16Array(S);
  const rowX1 = new Int16Array(S);
  const rowK = new Int32Array(S + 1);
  let n = 0;
  for (let iy = 0; iy < S; iy++) {
    const dy = iy + 0.5 - c;
    const hh = (Ri + 0.5) * (Ri + 0.5) - dy * dy;
    let x0 = 0;
    let x1 = 0;
    if (hh > 0) {
      const half = Math.sqrt(hh);
      x0 = Math.max(0, Math.floor(c - half));
      x1 = Math.min(S, Math.ceil(c + half));
    }
    rowX0[iy] = x0;
    rowX1[iy] = x1;
    rowK[iy] = n;
    n += x1 - x0;
  }
  rowK[S] = n;
  const f32 = () => new Float32Array(n);
  const { canvas, g2d } = makeCanvas(S, S);
  const earth = kind === "earth";

  // 明暗查找表：x = N·L（含浮雕扰动）→ 三通道亮度
  const lutR = new Float32Array(LUTN);
  const lutG = new Float32Array(LUTN);
  const lutB = new Float32Array(LUTN);
  const tint = cfg.tint;
  for (let i = 0; i < LUTN; i++) {
    const x = LUT_LO + i / LUT_K;
    const lam = clamp((x + cfg.soft) / (1 + cfg.soft), 0, 1);
    const lit = cfg.gain * Math.pow(lam, 0.8);
    const band = Math.exp(-(((x - 0.05) / 0.11) ** 2)) * sstep(-0.3, 0.05, x);
    lutR[i] = cfg.amb[0] + lit * 1.0 + (tint ? tint[0] * band : 0) * 0.5;
    lutG[i] = cfg.amb[1] + lit * 0.975 + (tint ? tint[1] * band : 0) * 0.5;
    lutB[i] = cfg.amb[2] + lit * 0.93 + (tint ? tint[2] * band : 0) * 0.5;
  }

  return {
    kind,
    Ri,
    pad,
    S,
    nextRow: 0,
    done: false,
    rowX0,
    rowX1,
    rowK,
    u0: f32(),
    vv: f32(),
    ndl: f32(),
    le: f32(),
    lt: f32(),
    lm: f32(),
    rim: f32(),
    cov: f32(),
    spec: earth ? f32() : null,
    nw: earth ? f32() : null,
    halo: new Uint8ClampedArray(S * S * 4),
    img: new ImageData(S, S),
    canvas,
    g2d,
    lutR,
    lutG,
    lutB,
    key: "",
    lastG: 1e9,
    lastC: 1e9,
    lastT: 1e9,
    used: 0,
  };
}

/** 分行构建几何（含球外光晕），在时间预算内尽可能多做几行 */
function buildRows(g: Geo, budgetMs: number) {
  const cfg = CFG[g.kind];
  const { Ri, S, pad } = g;
  const c = Ri + pad;
  const [Lx, Ly, Lz] = LIGHT;
  const ca = axisOf(cfg);
  const cr = Math.cos(cfg.roll);
  const sr = Math.sin(cfg.roll);
  const cp = Math.cos(cfg.pitch);
  const sp = Math.sin(cfg.pitch);
  const glow = cfg.glow;
  const earth = g.kind === "earth";
  const ringP = cfg.ring ? getRingProfile() : null;
  const ringLvl = ringP ? ringMipFor(ringP, Ri) : 0;
  const t0 = performance.now();
  // 镜面反射半角向量（地球海面）
  const hx = Lx;
  const hy = Ly;
  const hz = Lz + 1;
  const hl = Math.hypot(hx, hy, hz);
  const Hx = hx / hl;
  const Hy = hy / hl;
  const Hz = hz / hl;
  const haloScale = Math.max(1e-4, cfg.haloH);

  while (g.nextRow < S) {
    const iy = g.nextRow++;
    const yy = -(iy + 0.5 - c) / Ri;
    const x0 = g.rowX0[iy];
    const x1 = g.rowX1[iy];
    let k = g.rowK[iy];
    for (let ix = 0; ix < S; ix++) {
      const xx = (ix + 0.5 - c) / Ri;
      const d2 = xx * xx + yy * yy;
      const d = Math.sqrt(d2);
      const cov = clamp(Ri - d * Ri + 0.5, 0, 1);
      const o = (iy * S + ix) * 4;
      // 球外光晕（仅向阳侧）；半覆盖像素也记录，用于临边混合
      if (cov < 1 && glow && cfg.halo > 0) {
        const dd = Math.max(d, 1);
        const ex = dd - 1;
        if (ex < haloScale * 7) {
          const ux = xx / dd;
          const uy = yy / dd;
          const sun = sstep(-0.55, 0.55, ux * Lx + uy * Ly);
          const h = cfg.halo * Math.exp(-ex / haloScale) * (0.06 + 0.94 * sun);
          g.halo[o] = glow[0];
          g.halo[o + 1] = glow[1];
          g.halo[o + 2] = glow[2];
          g.halo[o + 3] = clamp(h, 0, 1) * 255;
        }
      }
      if (ix < x0 || ix >= x1) continue;
      if (cov > 0) {
        let nx: number;
        let ny: number;
        let nz: number;
        if (d <= 1) {
          nx = xx;
          ny = yy;
          nz = Math.sqrt(Math.max(0, 1 - d2));
        } else {
          nx = xx / d;
          ny = yy / d;
          nz = 0;
        }
        // 体坐标 b = Rx(-pitch)·Rz(-roll)·n
        const x1b = nx * cr + ny * sr;
        const y1b = -nx * sr + ny * cr;
        const y2b = y1b * cp + nz * sp;
        const z2b = -y1b * sp + nz * cp;
        const lat = Math.asin(clamp(y2b, -1, 1));
        const lon = Math.atan2(x1b, z2b);
        let u0 = (lon + Math.PI) / TAU;
        if (u0 >= 1) u0 -= 1;
        g.u0[k] = u0;
        g.vv[k] = 0.5 - lat / Math.PI;
        const ndl = nx * Lx + ny * Ly + nz * Lz;
        g.ndl[k] = ndl;
        // 局部切线：东 = 轴 × 法线，北 = 法线 × 东（用于浮雕光照）
        let ex = ca[1] * nz - ca[2] * ny;
        let ey = ca[2] * nx - ca[0] * nz;
        let ez = ca[0] * ny - ca[1] * nx;
        const el = Math.hypot(ex, ey, ez);
        if (el < 1e-4) {
          ex = 1;
          ey = 0;
          ez = 0;
        } else {
          ex /= el;
          ey /= el;
          ez /= el;
        }
        const tx = ny * ez - nz * ey;
        const ty = nz * ex - nx * ez;
        const tz = nx * ey - ny * ex;
        g.le[k] = ex * Lx + ey * Ly + ez * Lz;
        g.lt[k] = tx * Lx + ty * Ly + tz * Lz;
        // 临边昏暗
        const mu = Math.max(nz, 0.02);
        let lm = Math.pow(mu, cfg.limbQ);
        // 土星环投在球体上的影子
        if (ringP) {
          const al = ca[0] * Lx + ca[1] * Ly + ca[2] * Lz;
          const an = ca[0] * nx + ca[1] * ny + ca[2] * nz;
          const s = -an / al;
          if (s > 0) {
            const qx = nx + s * Lx;
            const qy = ny + s * Ly;
            const qz = nz + s * Lz;
            const rho = Math.sqrt(qx * qx + qy * qy + qz * qz);
            if (rho > RING_IN && rho < RING_OUT) {
              ringSample(ringP, ringLvl, rho);
              lm *= 1 - 0.88 * (1 - Math.exp(-rTau * RING_TAU_K));
            }
          }
        }
        g.lm[k] = lm;
        // 大气球内临边散射（向阳侧更强）
        g.rim[k] = glow ? cfg.rim * Math.pow(1 - mu, cfg.rimPow) * sstep(-0.25, 0.65, ndl) : 0;
        g.cov[k] = cov;
        if (earth) {
          // 海面高光（太阳耀斑）与夜面权重
          const ndh = Math.max(0, nx * Hx + ny * Hy + nz * Hz);
          g.spec![k] = Math.pow(ndh, 110) * 0.2 + Math.pow(ndh, 16) * 0.03;
          g.nw![k] = sstep(0.06, -0.26, ndl);
        }
      } else {
        g.cov[k] = 0;
      }
      k++;
    }
    if (performance.now() - t0 > budgetMs && g.nextRow < S) return;
  }
  g.done = true;
  g.img.data.set(g.halo);
}

/* ---------------- 土星环缓存 ---------------- */
interface RingGeo {
  Ri: number;
  RW: number;
  RH: number;
  nextRow: number;
  done: boolean;
  img: ImageData;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  g2d: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  used: number;
}
function newRing(Ri: number): RingGeo {
  const ca = axisOf(CFG.saturn);
  // 环平面内的两个正交基：u1 在画面内（长轴），u2 = 轴 × u1
  const l1 = Math.hypot(ca[1], ca[0]);
  const u1 = [ca[1] / l1, -ca[0] / l1, 0];
  const u2 = [ca[1] * u1[2] - ca[2] * u1[1], ca[2] * u1[0] - ca[0] * u1[2], ca[0] * u1[1] - ca[1] * u1[0]];
  const ext = (a: number, b: number) => RING_OUT * Math.hypot(a, b);
  const RW = Math.ceil(ext(u1[0], u2[0]) * Ri) + 3;
  const RH = Math.ceil(ext(u1[1], u2[1]) * Ri) + 3;
  const { canvas, g2d } = makeCanvas(RW * 2, RH * 2);
  return { Ri, RW, RH, nextRow: 0, done: false, img: new ImageData(RW * 2, RH * 2), canvas, g2d, used: 0 };
}
function buildRing(rg: RingGeo, budgetMs: number) {
  const p = getRingProfile();
  const { Ri, RW, RH } = rg;
  const lvl = ringMipFor(p, Ri);
  const a = axisOf(CFG.saturn);
  const [Lx, Ly, Lz] = LIGHT;
  const data = rg.img.data;
  const W = RW * 2;
  const H = RH * 2;
  const t0 = performance.now();
  while (rg.nextRow < H) {
    const iy = rg.nextRow++;
    const y = -(iy + 0.5 - RH) / Ri;
    for (let ix = 0; ix < W; ix++) {
      const x = (ix + 0.5 - RW) / Ri;
      const z = -(a[0] * x + a[1] * y) / a[2];
      const rho = Math.sqrt(x * x + y * y + z * z);
      const o = (iy * W + ix) * 4;
      if (rho < RING_IN || rho > RING_OUT) continue;
      ringSample(p, lvl, rho);
      if (rTau < 0.002) continue;
      // 细颗粒：像素级随机 + 径向细纹，让环不是"平涂"的
      let hsh = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
      hsh = Math.imul(hsh ^ (hsh >>> 13), 1274126177);
      const gr = ((hsh ^ (hsh >>> 16)) >>> 0) / 4294967296 - 0.5;
      let alpha = 1 - Math.exp(-rTau * RING_TAU_K * (1 + gr * 0.3));
      // 球体遮挡：环的后半段被球体挡住（用球体覆盖率做抗锯齿）
      const d = Math.sqrt(x * x + y * y);
      if (z < 0 && d < 1.02) alpha *= 1 - clamp(Ri - d * Ri + 0.5, 0, 1);
      if (alpha <= 0.002) continue;
      // 球体在环上的影子（带半影）
      const tp = x * Lx + y * Ly + z * Lz;
      let sh = 1;
      if (tp < 0) {
        const perp = Math.sqrt(Math.max(0, rho * rho - tp * tp));
        sh = sstep(0.985, 1.02, perp);
      }
      const bright = (0.1 + 0.9 * sh) * (0.9 + gr * 0.16);
      data[o] = rR * bright;
      data[o + 1] = rG * bright;
      data[o + 2] = rB * bright;
      data[o + 3] = alpha * 255;
    }
    if (performance.now() - t0 > budgetMs && rg.nextRow < H) return;
  }
  rg.g2d.putImageData(rg.img, 0, 0);
  rg.done = true;
}

/* ---------------- 缓存管理 / 质量调度 ---------------- */
const geos = new Map<string, Geo>();
const rings = new Map<number, RingGeo>();
let QS = 1; // 内部分辨率系数（帧耗时过高时自动下调）
let workMs = 0;
let winStart = 0;
let lastRenderMs = 0;
let lastRi = 0;

function govern(now: number) {
  if (!winStart) winStart = now;
  if (now - winStart >= 1000) {
    const frac = workMs / (now - winStart);
    if (frac > 0.45) QS = Math.max(0.5, QS * 0.9);
    else if (frac < 0.28) QS = Math.min(1, QS * 1.06);
    workMs = 0;
    winStart = now;
  }
}
function pickBucket(need: number) {
  for (const b of BUCKETS) if (b >= need) return b;
  return MAX_RI;
}
function getGeo(kind: PlanetKind, Ri: number): Geo {
  const key = `${kind}:${Ri}`;
  let g = geos.get(key);
  if (!g) {
    g = newGeo(kind, Ri);
    geos.set(key, g);
    if (geos.size > 9) {
      let oldest: string | null = null;
      let ot = Infinity;
      for (const [k, v] of geos) if (v.used < ot && k !== key) (ot = v.used), (oldest = k);
      if (oldest) geos.delete(oldest);
    }
  }
  return g;
}
function fallbackGeo(kind: PlanetKind, Ri: number): Geo | null {
  let best: Geo | null = null;
  for (const g of geos.values()) if (g.kind === kind && g.done && (!best || Math.abs(g.Ri - Ri) < Math.abs(best.Ri - Ri))) best = g;
  return best;
}
function getRing(Ri: number): RingGeo {
  let r = rings.get(Ri);
  if (!r) {
    r = newRing(Ri);
    rings.set(Ri, r);
    if (rings.size > 4) {
      let oldest = -1;
      let ot = Infinity;
      for (const [k, v] of rings) if (v.used < ot && k !== Ri) (ot = v.used), (oldest = k);
      if (oldest >= 0) rings.delete(oldest);
    }
  }
  return r;
}
function fallbackRing(Ri: number): RingGeo | null {
  let best: RingGeo | null = null;
  for (const r of rings.values()) if (r.done && (!best || Math.abs(r.Ri - Ri) < Math.abs(best.Ri - Ri))) best = r;
  return best;
}

/** 给预览页用的统计信息 */
export function sphereStats() {
  return { quality: QS, renderMs: lastRenderMs, internalR: lastRi };
}

/* ---------------- 每帧着色 ---------------- */
const SHEAR = new Float32Array(ROWS);
const CLOUD_RGB: RGB = [228, 232, 238];

function renderFrame(g: Geo, cfg: Cfg, lvl: TexLevel, t: number) {
  const S = g.S;
  const data = g.img.data;
  const W = lvl.w;
  const Hh = lvl.h;
  const mask = W - 1;
  const px = lvl.px;
  const ax = lvl.ax;
  const cl = cfg.cloud ? lvl.cl : null;
  const rel = ax !== null && cfg.relK > 0;
  const earth = g.kind === "earth" && ax !== null;
  const relK = cfg.relK;
  const alphaG = t * cfg.spin;
  const alphaC = alphaG * (cfg.cloudSpin ?? 1);
  let baseG = -alphaG / TAU;
  baseG -= Math.floor(baseG);
  let baseC = -alphaC / TAU;
  baseC -= Math.floor(baseC);
  const shG = !!cfg.shear && cfg.shearOn === "ground";
  const shC = !!cfg.shear && cfg.shearOn === "cloud";
  if (cfg.shear) {
    const w = t * cfg.spin * (cfg.shearW ?? 0.5);
    for (let r = 0; r < ROWS; r++) SHEAR[r] = cfg.shear * Math.sin(w + r * (cfg.shearK ?? 0.1));
  }
  const { u0, vv, ndl, le, lt, lm, rim, cov, spec, nw, halo, lutR, lutG, lutB, rowX0, rowX1, rowK } = g;
  const glow = cfg.glow ?? [0, 0, 0];
  const gR = glow[0];
  const gG = glow[1];
  const gB = glow[2];
  const cR = CLOUD_RGB[0];
  const cG = CLOUD_RGB[1];
  const cB = CLOUD_RGB[2];
  const rm1 = ROWS - 1;
  const hm = Hh - 1.001;

  for (let iy = 0; iy < S; iy++) {
    const xa = rowX0[iy];
    const xb = rowX1[iy];
    let k = rowK[iy];
    let o = (iy * S + xa) * 4;
    for (let ix = xa; ix < xb; ix++, k++, o += 4) {
      const cv = cov[k];
      if (cv <= 0) continue;
      const v = vv[k];
      const ri = (v * rm1) | 0;
      // ---- 地表：双线性采样 ----
      let u = u0[k] + baseG;
      if (u >= 1) u -= 1;
      if (shG) {
        u += SHEAR[ri];
        if (u < 0) u += 1;
        else if (u >= 1) u -= 1;
      }
      const xf = u * W + (W - 0.5);
      let xi0 = xf | 0;
      const fx = xf - xi0;
      xi0 &= mask;
      const xi1 = (xi0 + 1) & mask;
      let yf = v * Hh - 0.5;
      if (yf < 0) yf = 0;
      else if (yf > hm) yf = hm;
      const yi = yf | 0;
      const fy = yf - yi;
      const o0 = yi * W;
      const o1 = o0 + W;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const p00 = px[o0 + xi0];
      const p10 = px[o0 + xi1];
      const p01 = px[o1 + xi0];
      const p11 = px[o1 + xi1];
      let R = w00 * (p00 & 255) + w10 * (p10 & 255) + w01 * (p01 & 255) + w11 * (p11 & 255);
      let G = w00 * ((p00 >> 8) & 255) + w10 * ((p10 >> 8) & 255) + w01 * ((p01 >> 8) & 255) + w11 * ((p11 >> 8) & 255);
      let B = w00 * ((p00 >> 16) & 255) + w10 * ((p10 >> 16) & 255) + w01 * ((p01 >> 16) & 255) + w11 * ((p11 >> 16) & 255);
      let x = ndl[k];
      let lights = 0;
      let ocean = 0;
      if (ax !== null) {
        const a00 = ax[o0 + xi0];
        const a10 = ax[o0 + xi1];
        const a01 = ax[o1 + xi0];
        const a11 = ax[o1 + xi1];
        if (rel) {
          const sE = (w00 * (a00 & 255) + w10 * (a10 & 255) + w01 * (a01 & 255) + w11 * (a11 & 255) - 128) * (1 / 127);
          const sN = (w00 * ((a00 >> 8) & 255) + w10 * ((a10 >> 8) & 255) + w01 * ((a01 >> 8) & 255) + w11 * ((a11 >> 8) & 255) - 128) * (1 / 127);
          x -= relK * (sE * le[k] + sN * lt[k]);
        }
        if (earth) {
          lights = w00 * ((a00 >> 16) & 255) + w10 * ((a10 >> 16) & 255) + w01 * ((a01 >> 16) & 255) + w11 * ((a11 >> 16) & 255);
          ocean = w00 * (p00 >>> 24) + w10 * (p10 >>> 24) + w01 * (p01 >>> 24) + w11 * (p11 >>> 24);
        }
      }
      // ---- 独立运动的云层 ----
      let c = 0;
      if (cl !== null) {
        let uc = u0[k] + baseC;
        if (uc >= 1) uc -= 1;
        if (shC) {
          uc += SHEAR[ri];
          if (uc < 0) uc += 1;
          else if (uc >= 1) uc -= 1;
        }
        const xfc = uc * W + (W - 0.5);
        let c0 = xfc | 0;
        const fcx = xfc - c0;
        c0 &= mask;
        const c1 = (c0 + 1) & mask;
        const q00 = cl[o0 + c0];
        const q10 = cl[o0 + c1];
        const q01 = cl[o1 + c0];
        const q11 = cl[o1 + c1];
        const v00 = (1 - fcx) * (1 - fy);
        const v10 = fcx * (1 - fy);
        const v01 = (1 - fcx) * fy;
        const v11 = fcx * fy;
        c = (v00 * q00 + v10 * q10 + v01 * q01 + v11 * q11) * (0.92 / 255);
        R += (cR - R) * c;
        G += (cG - G) * c;
        B += (cB - B) * c;
      }
      // ---- 光照 ----
      let li = ((x - LUT_LO) * LUT_K) | 0;
      if (li < 0) li = 0;
      else if (li >= LUTN) li = LUTN - 1;
      const m = lm[k];
      const rr = rim[k];
      let r = R * lutR[li] * m + rr * gR;
      let gg = G * lutG[li] * m + rr * gG;
      let b = B * lutB[li] * m + rr * gB;
      if (earth) {
        const clear = 1 - c;
        const sp = spec![k] * (ocean * (1 / 255)) * clear;
        r += sp * 235;
        gg += sp * 232;
        b += sp * 222;
        // 夜面城市灯光：暖黄、被云层遮挡
        const lg = lights * (1 / 255) * nw![k] * (1 - 0.8 * c) * m * 0.9;
        r += lg * 255;
        gg += lg * 196;
        b += lg * 120;
      }
      if (cv < 1) {
        // 临边抗锯齿：与球外光晕按覆盖率混合
        const ha = halo[o + 3] * (1 / 255);
        const hk = (1 - cv) * ha;
        const a = cv + hk;
        r = (r * cv + halo[o] * hk) / a;
        gg = (gg * cv + halo[o + 1] * hk) / a;
        b = (b * cv + halo[o + 2] * hk) / a;
        data[o + 3] = a * 255;
      } else data[o + 3] = 255;
      data[o] = r;
      data[o + 1] = gg;
      data[o + 2] = b;
    }
  }
  g.g2d.putImageData(g.img, 0, 0);
}

/* ---------------- 占位 / 远处光点 ---------------- */
function drawPlaceholder(ctx: CanvasRenderingContext2D, kind: PlanetKind, cx: number, cy: number, r: number) {
  const pal = PAL[kind];
  if (pal.glow) {
    const g = ctx.createRadialGradient(cx, cy, r * 0.94, cx, cy, r * 1.2);
    g.addColorStop(0, rgba(pal.glow, 0.18));
    g.addColorStop(1, rgba(pal.glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.2, 0, TAU);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.38, r * 0.05, cx - r * 0.1, cy - r * 0.05, r * 1.15);
  g.addColorStop(0, rgba(pal.light, 1));
  g.addColorStop(0.5, rgba(pal.mid, 1));
  g.addColorStop(1, rgba(pal.dark, 1));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
}

const revealAt = new Map<PlanetKind, number>();

function ctxScale(ctx: CanvasRenderingContext2D) {
  const m = ctx.getTransform();
  return Math.max(0.25, Math.hypot(m.a, m.b));
}

/** 绘制一个带光照的球形天体（光源在左上）；t 为秒 */
export function drawSphere(
  ctx: CanvasRenderingContext2D,
  kind: Exclude<BodyKind, "belt">,
  cx: number,
  cy: number,
  r: number,
  t: number,
  alpha = 1
) {
  if (alpha <= 0.01) return;
  const pal = PAL[kind];
  ctx.save();
  ctx.globalAlpha = alpha;
  if (r < 1.4) {
    // 远处的一粒光点
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 7);
    g.addColorStop(0, rgba(pal.light, 0.9));
    g.addColorStop(1, rgba(pal.light, 0));
    ctx.fillStyle = g;
    ctx.fillRect(cx - 8, cy - 8, 16, 16);
    ctx.restore();
    return;
  }
  const now = performance.now();
  govern(now);
  const cfg = CFG[kind];
  const need = r * ctxScale(ctx) * QS;
  const Ri = pickBucket(need);
  const tex = getPlanetTex(kind, Math.ceil(TAU * Ri * 0.8));

  // 几何：分帧构建；未完成时先用相近档位的旧几何
  const t0 = now;
  let geo: Geo | null = getGeo(kind, Ri);
  geo.used = now;
  if (!geo.done) buildRows(geo, 6);
  if (!geo.done) geo = fallbackGeo(kind, Ri);
  let ringG: RingGeo | null = null;
  if (cfg.ring) {
    ringG = getRing(Ri);
    ringG.used = now;
    if (!ringG.done && geo && geo.done) buildRing(ringG, 5);
    if (!ringG.done) ringG = fallbackRing(Ri);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (!geo || tex.levels.length === 0) {
    drawPlaceholder(ctx, kind, cx, cy, r);
  } else {
    // 选 mip：贴图每像素约 0.8~1.6 个纹素（中心处）
    let lvl = tex.levels[tex.levels.length - 1];
    for (const L of tex.levels) {
      if (L.w / (TAU * geo.Ri) >= 0.8) {
        lvl = L;
        break;
      }
    }
    const key = `${lvl.w}:${tex.version}`;
    const dG = Math.abs(t * cfg.spin - geo.lastG);
    const dC = Math.abs(t * cfg.spin * (cfg.cloudSpin ?? 1) - geo.lastC);
    const dS = cfg.shear ? Math.abs(t - geo.lastT) * cfg.spin * (cfg.shearW ?? 0.5) * cfg.shear * TAU : 0;
    const motion = geo.Ri * Math.max(dG, cfg.cloud ? dC : 0) + geo.Ri * TAU * dS;
    if (geo.key !== key || motion >= 0.6 / Math.max(0.6, QS)) {
      const a = performance.now();
      renderFrame(geo, cfg, lvl, t);
      lastRenderMs = performance.now() - a;
      geo.key = key;
      geo.lastG = t * cfg.spin;
      geo.lastC = t * cfg.spin * (cfg.cloudSpin ?? 1);
      geo.lastT = t;
    }
    lastRi = geo.Ri;
    let rv = revealAt.get(kind);
    if (rv === undefined) revealAt.set(kind, (rv = now));
    const reveal = clamp((now - rv) / 700, 0, 1);
    const s = r / geo.Ri;
    const half = geo.S * 0.5 * s;
    if (reveal < 1) drawPlaceholder(ctx, kind, cx, cy, r);
    ctx.globalAlpha = alpha * reveal;
    ctx.drawImage(geo.canvas as CanvasImageSource, cx - half, cy - half, half * 2, half * 2);
    ctx.globalAlpha = alpha;
  }
  if (ringG) {
    const s = r / ringG.Ri;
    ctx.drawImage(ringG.canvas as CanvasImageSource, cx - ringG.RW * s, cy - ringG.RH * s, ringG.RW * 2 * s, ringG.RH * 2 * s);
  }
  workMs += performance.now() - t0;
  ctx.restore();
}

/* ---------------- 岩石（离屏预渲染贴图，消除每帧径向渐变分配） ---------------- */
export interface Rock {
  x: number;
  y: number;
  z: number;
  size: number;
  rot: number;
  rs: number;
  shape: number[];
  tone: number;
  sprite?: HTMLCanvasElement | OffscreenCanvas;
}

const ROCK_SPRITE_SZ = 64;
function buildRockSprite(shape: number[], tone: number): HTMLCanvasElement | OffscreenCanvas {
  const { canvas, g2d } = makeCanvas(ROCK_SPRITE_SZ, ROCK_SPRITE_SZ);
  const c = ROCK_SPRITE_SZ / 2;
  const r = ROCK_SPRITE_SZ * 0.36;
  const n = shape.length;
  g2d.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rr = r * shape[i];
    const px = c + Math.cos(a) * rr;
    const py = c + Math.sin(a) * rr * 0.86;
    if (i === 0) g2d.moveTo(px, py);
    else g2d.lineTo(px, py);
  }
  g2d.closePath();
  const w = 64 + tone * 26;
  const g = g2d.createRadialGradient(c - r * 0.4, c - r * 0.4, r * 0.1, c, c, r * 1.15);
  g.addColorStop(0, `rgb(${w + 70},${w + 62},${w + 52})`);
  g.addColorStop(0.6, `rgb(${w + 18},${w + 14},${w + 10})`);
  g.addColorStop(1, `rgb(${w - 30},${w - 32},${w - 34})`);
  g2d.fillStyle = g;
  g2d.fill();
  return canvas;
}

export function makeRocks(n: number, seed: number): Rock[] {
  const R = rng(seed);
  return Array.from({ length: n }, () => {
    const shape = Array.from({ length: 9 }, () => 0.68 + R() * 0.5);
    const tone = R();
    return {
      x: R(),
      y: R(),
      z: 0.25 + R() * 0.75,
      size: 0.6 + R() * 1.0,
      rot: R() * TAU,
      rs: (R() - 0.5) * 0.25,
      shape,
      tone,
      sprite: buildRockSprite(shape, tone),
    };
  });
}

export function drawRock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  shape: number[],
  tone: number,
  alpha: number,
  sprite?: HTMLCanvasElement | OffscreenCanvas
) {
  if (alpha <= 0.01 || size < 0.5) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (sprite) {
    const drawSz = size / 0.36;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(sprite as CanvasImageSource, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
    ctx.restore();
    return;
  }
  const n = shape.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const rr = size * shape[i];
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * 0.86;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const w = 64 + tone * 26;
  const g = ctx.createRadialGradient(x - size * 0.4, y - size * 0.4, size * 0.1, x, y, size * 1.15);
  g.addColorStop(0, `rgb(${w + 70},${w + 62},${w + 52})`);
  g.addColorStop(0.6, `rgb(${w + 18},${w + 14},${w + 10})`);
  g.addColorStop(1, `rgb(${w - 30},${w - 32},${w - 34})`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

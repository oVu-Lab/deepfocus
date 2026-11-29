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
  moon: { light: [216, 222, 234], mid: [148, 156, 172], dark: [52, 62, 78], glow: [194, 212, 238] },
  mars: { light: [222, 152, 114], mid: [164, 94, 68], dark: [72, 38, 38], glow: [224, 158, 118] },
  jupiter: { light: [232, 206, 170], mid: [184, 142, 106], dark: [88, 62, 52], glow: [226, 198, 158] },
  saturn: { light: [236, 216, 174], mid: [194, 166, 124], dark: [94, 76, 58], glow: [232, 212, 168] },
  neptune: { light: [118, 178, 240], mid: [54, 112, 198], dark: [22, 46, 112], glow: [110, 178, 244] },
  pluto: { light: [230, 212, 192], mid: [168, 138, 120], dark: [76, 52, 54], glow: [148, 194, 246] },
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
  moon: { spin: 0.02, roll: 0.08, pitch: 0.08, limbQ: 0.16, soft: 0.09, gain: 1.14, amb: [0.036, 0.052, 0.082], tint: [-0.02, 0.03, 0.12], relK: 0.52, glow: [196, 214, 240], rim: 0.22, rimPow: 3.4, halo: 0.24, haloH: 0.04 },
  mars: { spin: 0.04, roll: 0.44, pitch: 0.14, limbQ: 0.18, soft: 0.11, gain: 1.12, amb: [0.024, 0.018, 0.026], tint: [0.22, 0.06, -0.02], relK: 0.58, glow: [224, 158, 118], rim: 0.48, rimPow: 3.2, halo: 0.32, haloH: 0.048 },
  jupiter: { spin: 0.08, roll: 0.05, pitch: 0.06, limbQ: 0.28, soft: 0.14, gain: 1.16, amb: [0.024, 0.02, 0.024], tint: [0.18, 0.08, -0.02], relK: 0, glow: [226, 198, 158], rim: 0.24, rimPow: 3.4, halo: 0.2, haloH: 0.04, shear: 0.012, shearW: 0.5, shearK: 0.11, shearOn: "ground" },
  saturn: { spin: 0.06, roll: 0.32, pitch: 0.3, limbQ: 0.26, soft: 0.14, gain: 1.15, amb: [0.024, 0.022, 0.026], tint: [0.16, 0.1, 0.0], relK: 0, glow: [232, 212, 168], rim: 0.26, rimPow: 3.3, halo: 0.18, haloH: 0.038, shear: 0.006, shearW: 0.5, shearK: 0.09, shearOn: "ground", ring: true },
  neptune: { spin: 0.04, roll: 0.22, pitch: 0.12, limbQ: 0.2, soft: 0.15, gain: 1.18, amb: [0.016, 0.028, 0.062], tint: [-0.04, 0.08, 0.24], relK: 0, glow: [110, 178, 244], rim: 0.62, rimPow: 2.9, halo: 0.44, haloH: 0.058, shear: 0.008, shearW: 0.5, shearK: 0.1, shearOn: "ground" },
  pluto: { spin: 0.025, roll: 0.22, pitch: 0.12, limbQ: 0.14, soft: 0.1, gain: 1.16, amb: [0.022, 0.024, 0.038], tint: [-0.02, 0.06, 0.16], relK: 0.54, glow: [148, 194, 246], rim: 0.34, rimPow: 3.0, halo: 0.28, haloH: 0.068 },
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
    // 各环的基础厚度（C 环薄纱、B 环璀璨浓密、卡西尼缝清冽分明、A 环温润、F 环纤细冰丝）
    let tau = 0.045 * band(rho, 1.2, 1.26);
    tau += (0.11 + 0.07 * vn(rho * 42)) * band(rho, 1.26, 1.52);
    const bring = 0.62 + 0.52 * (vn(rho * 55) * 0.5 + 0.5) + 0.38 * Math.max(0, vn(rho * 130));
    tau += bring * band(rho, 1.52, 1.945) * (0.65 + 0.45 * sstep(1.52, 1.68, rho));
    tau += (0.018 + 0.016 * vn(rho * 90)) * band(rho, 1.945, 2.025, 0.004);
    let a = (0.44 + 0.18 * vn(rho * 70)) * band(rho, 2.025, 2.27, 0.006);
    a *= 1 - 0.97 * band(rho, 2.214, 2.223, 0.002) - 0.92 * band(rho, 2.262, 2.268, 0.0015);
    tau += a;
    tau += 0.22 * Math.exp(-(((rho - 2.325) / 0.0042) ** 2)); // F 环
    // 细密的小环缝：多尺度噪声调制
    const fine = 1 + 0.38 * vn(rho * 190 + 7) + 0.28 * vn(rho * 520 + 3) + 0.18 * vn(rho * 1300 + 11);
    tau *= Math.max(0.04, fine);
    tau0[i] = tau;
    // 颜色：C 环清冷蓝灰纱、B 环珠光香槟金白与细微暖金环纹、A 环象牙淡金
    const kC = band(rho, 1.24, 1.52, 0.03);
    const kB = band(rho, 1.52, 1.95, 0.025);
    const kA = band(rho, 2.025, 2.27, 0.025);
    const warmRinglet = 0.5 + 0.5 * vn(rho * 48 + 2);
    const br = 0.94 + 0.14 * vn(rho * 150 + 5);
    r0[i] = clamp((156 + 88 * kB + 66 * kA - 12 * kC + warmRinglet * 12 * kB) * br, 0, 255);
    g0[i] = clamp((150 + 80 * kB + 60 * kA - 4 * kC + warmRinglet * 4 * kB) * br, 0, 255);
    b0[i] = clamp((146 + 56 * kB + 46 * kA + 16 * kC - warmRinglet * 10 * kB) * br, 0, 255);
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
const BUCKETS = [20, 26, 32, 40, 50, 62, 76, 92, 112, 136, 164, 196, 224, 256, 320];
const MAX_RI = BUCKETS[BUCKETS.length - 1];
const ECO_MAX_RI = 224;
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
function pickBucket(need: number, maxRi = MAX_RI) {
  for (const b of BUCKETS) {
    if (b >= maxRi) return maxRi;
    if (b >= need) return b;
  }
  return maxRi;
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
  alpha = 1,
  eco = false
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
  const Ri = pickBucket(need, eco ? ECO_MAX_RI : MAX_RI);
  const tex = getPlanetTex(kind, Math.ceil(TAU * Ri * 0.85));

  // 几何：分帧构建；未完成时先用相近档位的旧几何
  const t0 = now;
  let geo: Geo | null = getGeo(kind, Ri);
  geo.used = now;
  if (!geo.done) {
    const fb = fallbackGeo(kind, Ri);
    buildRows(geo, fb ? 5 : 18);
    if (!geo.done) geo = fb;
  }
  let ringG: RingGeo | null = null;
  if (cfg.ring) {
    ringG = getRing(Ri);
    ringG.used = now;
    if (!ringG.done && geo && geo.done) {
      const rfb = fallbackRing(Ri);
      buildRing(ringG, rfb ? 4 : 14);
      if (!ringG.done) ringG = rfb;
    } else if (!ringG.done) {
      ringG = fallbackRing(Ri);
    }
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
    // Scale re-shade threshold proportionally to surface area above 224px so higher sharpness never raises CPU/s
    const areaRatio = geo.Ri > 224 ? (geo.Ri / 224) * (geo.Ri / 224) : 1;
    const step = (0.65 * areaRatio) / Math.max(0.6, QS);
    if (geo.key !== key || motion >= step) {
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
    const reveal = clamp((now - rv) / 420, 0, 1);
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

/* ---------------- 岩石：3D 浮雕法线贴图 + 实时固定太阳光照 ---------------- */
export interface RockMesh {
  sz: number;
  count: number;
  off: Uint32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  ar: Uint8Array;
  ag: Uint8Array;
  ab: Uint8Array;
  ao: Float32Array;
  spec: Float32Array;
  cov: Uint8Array;
  img: ImageData;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  g2d: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  lastLitRot: number;
  reShadeStep: number;
}

export interface Rock {
  x: number;
  y: number;
  z: number;
  size: number;
  rot: number;
  rs: number;
  tone: number;
  mesh: RockMesh;
  /** 伴随漂浮的微小碎石子（仅近景小行星） */
  chips?: { ang: number; dist: number; sz: number; spd: number }[];
}

interface Crater {
  x: number;
  y: number;
  r: number;
  depth: number;
  rim: number;
  fresh: number;
}

const ROCK_PALETTES: readonly [RGB, RGB][] = [
  // C 型碳质小行星：深玄武灰 + 浅尘陨石坑缘
  [[88, 92, 100], [134, 138, 146]],
  // S 型硅质小行星：暖灰褐石质 + 浅沙长石斑点
  [[146, 132, 114], [192, 178, 156]],
  // M 型铁镍金属小行星：冷枪灰金属 + 亮银切面
  [[124, 132, 144], [176, 186, 198]],
  // R 型铁锈风化岩石：低饱和暖赭灰 + 淡矿脉
  [[138, 114, 100], [184, 162, 144]],
];

function makeNoise2D(R: () => number) {
  const N = 64;
  const tab = new Float32Array(N * N);
  for (let i = 0; i < tab.length; i++) tab[i] = R() * 2 - 1;
  const at = (ix: number, iy: number) => tab[((iy & (N - 1)) << 6) | (ix & (N - 1))];
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
  };
}

function buildRockMesh(R: () => number, sz: number, reShadeStep: number): RockMesh {
  const n2 = makeNoise2D(R);
  const fbm = (x: number, y: number) =>
    n2(x, y) * 0.55 + n2(x * 2.07 + 7.3, y * 2.07 - 4.1) * 0.28 + n2(x * 4.21 - 3.7, y * 4.21 + 9.2) * 0.17;
  const ridged = (x: number, y: number) => {
    const a = 1 - Math.abs(n2(x, y));
    const b = 1 - Math.abs(n2(x * 2.13 + 5.1, y * 2.13 + 2.7));
    return a * a * 0.65 + b * b * 0.35;
  };

  // 小行星体形：非对称长短轴 + 轻微马铃薯弯折 + 多阶谐波 + 断裂切面
  const ax = 0.88 + R() * 0.24;
  const ay = 0.68 + R() * 0.24;
  const bend = (R() - 0.5) * 0.22;
  const harmonics = [
    { k: 2, a: 0.08 + R() * 0.11, p: R() * TAU },
    { k: 3, a: 0.07 + R() * 0.11, p: R() * TAU },
    { k: 4, a: 0.04 + R() * 0.06, p: R() * TAU },
    { k: 5, a: 0.025 + R() * 0.045, p: R() * TAU },
    { k: 7, a: 0.015 + R() * 0.028, p: R() * TAU },
    { k: 11, a: 0.008 + R() * 0.014, p: R() * TAU },
  ];
  // 3~5 个地质断裂切面，制造真实棱角与削平岩面
  const cuts = Array.from({ length: 3 + Math.floor(R() * 3) }, () => {
    const a = R() * TAU;
    return { cx: Math.cos(a), cy: Math.sin(a), d: 0.62 + R() * 0.28 };
  });

  // 6~13 个大小错落的撞击坑
  const craterCount = sz >= 100 ? 11 + Math.floor(R() * 4) : 6 + Math.floor(R() * 4);
  const craters: Crater[] = Array.from({ length: craterCount }, (_, i) => {
    const big = i < 2;
    const rad = big ? 0.22 + R() * 0.14 : i < 5 ? 0.12 + R() * 0.1 : 0.06 + R() * 0.07;
    const ang = R() * TAU;
    const dist = big ? R() * 0.42 : R() * 0.64;
    return {
      x: Math.cos(ang) * dist * ax,
      y: Math.sin(ang) * dist * ay,
      r: rad,
      depth: (big ? 0.22 : 0.15) + R() * 0.1,
      rim: (big ? 0.065 : 0.045) + R() * 0.03,
      fresh: R() < 0.35 ? 1 : 0,
    };
  });

  const palIdx = Math.floor(R() * ROCK_PALETTES.length);
  const [basePal, hiPal] = ROCK_PALETTES[palIdx];
  const isMetallic = palIdx === 2;
  const toneShift = 0.88 + R() * 0.26;
  const ox = R() * 20;
  const oy = R() * 20;

  // 在归一化坐标 u, v ∈ [-1.25, 1.25] 上计算符号距离场与 3D 岩石高度场
  const half = sz * 0.5;
  const radPx = sz * 0.39; // 匹配 drawRock 中 size / 0.39 的外接比例
  const invRad = 1 / radPx;
  const total = sz * sz;
  const hGrid = new Float32Array(total);
  const covGrid = new Float32Array(total);
  const pitGrid = new Float32Array(total);
  const rimGrid = new Float32Array(total);
  const ridgeGrid = new Float32Array(total);

  let covered = 0;

  for (let iy = 0; iy < sz; iy++) {
    const v0 = (iy + 0.5 - half) * invRad;
    const rowOff = iy * sz;
    for (let ix = 0; ix < sz; ix++) {
      const u0 = (ix + 0.5 - half) * invRad;
      // 轻微马铃薯弯折坐标
      const u = u0;
      const v = v0 - bend * (u0 * u0 - 0.35);
      const ex = u / ax;
      const ey = v / ay;
      const d = Math.hypot(ex, ey);
      const ang = Math.atan2(ey, ex);

      let silR = 0.94;
      for (let h = 0; h < harmonics.length; h++) {
        silR += harmonics[h].a * Math.cos(harmonics[h].k * ang + harmonics[h].p);
      }
      // 岩石边缘细微锯齿起伏
      silR += fbm(Math.cos(ang) * 2.6 + ox, Math.sin(ang) * 2.6 + oy) * 0.055;

      // 轮廓归一化半径（< 1 在岩石内）
      let dn = d / Math.max(0.45, silR);

      // 叠加断裂切面（将圆滑轮廓削出平直岩壁）
      for (let c = 0; c < cuts.length; c++) {
        const proj = (ex * cuts[c].cx + ey * cuts[c].cy) / cuts[c].d;
        if (proj > dn) dn = dn * 0.25 + proj * 0.75;
      }

      const edgeDistPx = (1 - dn) * radPx;
      const cov = clamp(edgeDistPx + 0.5, 0, 1);
      const idx = rowOff + ix;
      covGrid[idx] = cov;
      if (cov <= 0) {
        hGrid[idx] = 0;
        continue;
      }
      covered++;

      // 基础 3D 岩体隆起
      const dnClamped = Math.min(dn, 0.995);
      const dome = Math.sqrt(Math.max(0, 1 - dnClamped * dnClamped));

      // 地质脊线、层理与断裂面
      const rd = ridged(u * 2.3 + ox, v * 2.3 + oy);
      const strata = fbm(u * 3.6 + ox + rd * 0.5, v * 3.6 + oy);
      const grit = n2(u * 13.5 + ox, v * 13.5 + oy) * 0.025;
      ridgeGrid[idx] = rd;

      let height = dome * (0.76 + 0.26 * rd + 0.14 * strata) + grit;

      // 叠加撞击坑凹陷与隆起坑缘
      let pitAO = 0;
      let ejecta = 0;
      for (let c = 0; c < craters.length; c++) {
        const cr = craters[c];
        const dx = u - cr.x;
        const dy = v - cr.y;
        const cd = Math.hypot(dx, dy) / cr.r;
        if (cd < 1.55) {
          if (cd < 1.0) {
            const bowl = (1 - cd * cd);
            height -= cr.depth * bowl * (0.65 + 0.35 * dome);
            pitAO = Math.max(pitAO, bowl * 0.52);
          }
          const rimProfile = Math.exp(-(((cd - 1.02) / 0.2) ** 2));
          height += cr.rim * rimProfile;
          ejecta = Math.max(ejecta, rimProfile * (0.55 + 0.45 * cr.fresh));
        }
      }

      hGrid[idx] = Math.max(0, height);
      pitGrid[idx] = pitAO;
      rimGrid[idx] = ejecta;
    }
  }

  // 打包内部像素的法线、基础色、AO、高光系数
  const off = new Uint32Array(covered);
  const nxArr = new Float32Array(covered);
  const nyArr = new Float32Array(covered);
  const nzArr = new Float32Array(covered);
  const ar = new Uint8Array(covered);
  const ag = new Uint8Array(covered);
  const ab = new Uint8Array(covered);
  const aoArr = new Float32Array(covered);
  const specArr = new Float32Array(covered);
  const covArr = new Uint8Array(covered);

  // 高度梯度转法线的斜率缩放（越大凹凸立体感越锋利）
  const slopeScale = radPx * 0.52;
  let k = 0;

  for (let iy = 0; iy < sz; iy++) {
    const rowOff = iy * sz;
    const ym = Math.max(0, iy - 1) * sz;
    const yp = Math.min(sz - 1, iy + 1) * sz;
    for (let ix = 0; ix < sz; ix++) {
      const idx = rowOff + ix;
      const cov = covGrid[idx];
      if (cov <= 0) continue;

      const xm = Math.max(0, ix - 1);
      const xp = Math.min(sz - 1, ix + 1);
      const hL = hGrid[rowOff + xm];
      const hR = hGrid[rowOff + xp];
      const hU = hGrid[ym + ix];
      const hD = hGrid[yp + ix];

      let nx = -(hR - hL) * slopeScale;
      let ny = -(hD - hU) * slopeScale;
      let nz = 1.0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      const u = (ix + 0.5 - half) * invRad;
      const v = (iy + 0.5 - half) * invRad;
      const grain = n2(u * 18 + ox * 1.7, v * 18 + oy * 1.7);
      const patch = fbm(u * 2.8 - oy, v * 2.8 + ox);
      const mixHi = clamp(0.18 + ridgeGrid[idx] * 0.34 + rimGrid[idx] * 0.52 + patch * 0.24 + grain * 0.1, 0, 1);

      const cr = (basePal[0] + (hiPal[0] - basePal[0]) * mixHi) * toneShift;
      const cg = (basePal[1] + (hiPal[1] - basePal[1]) * mixHi) * toneShift;
      const cb = (basePal[2] + (hiPal[2] - basePal[2]) * mixHi) * toneShift;

      // 撞击坑内部与山脊沟壑的微弱环境遮蔽
      const creviceAO = clamp(1 - pitGrid[idx] * 0.62 - (1 - ridgeGrid[idx]) * 0.24, 0.32, 1);

      // 金属小行星或新鲜陨石晶粒在切面处的细微镜面反光
      const glint = isMetallic
        ? 0.24 + ridgeGrid[idx] * 0.3 + Math.max(0, grain) * 0.16
        : rimGrid[idx] * 0.14 + Math.max(0, grain - 0.55) * 0.25;

      off[k] = idx * 4;
      nxArr[k] = nx;
      nyArr[k] = ny;
      nzArr[k] = nz;
      ar[k] = clamp(cr, 20, 235);
      ag[k] = clamp(cg, 20, 235);
      ab[k] = clamp(cb, 20, 235);
      aoArr[k] = creviceAO;
      specArr[k] = glint;
      covArr[k] = Math.round(cov * 255);
      k++;
    }
  }

  const { canvas, g2d } = makeCanvas(sz, sz);
  const mesh: RockMesh = {
    sz,
    count: covered,
    off,
    nx: nxArr,
    ny: nyArr,
    nz: nzArr,
    ar,
    ag,
    ab,
    ao: aoArr,
    spec: specArr,
    cov: covArr,
    img: new ImageData(sz, sz),
    canvas,
    g2d,
    lastLitRot: 1e9,
    reShadeStep,
  };
  shadeRockMesh(mesh, 0);
  return mesh;
}

/** 按当前世界自转角把固定左上光源旋转到岩石局部坐标系并重新着色 */
function shadeRockMesh(m: RockMesh, rot: number) {
  // 场景太阳方向：canvas Y 向下，故世界光向量为 (LIGHT[0], -LIGHT[1], LIGHT[2])
  const wLx = LIGHT[0];
  const wLy = -LIGHT[1];
  const wLz = LIGHT[2];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // 逆旋转到岩石本地空间，使光照永远稳定来自画面左上角
  const lx = wLx * c + wLy * s;
  const ly = -wLx * s + wLy * c;
  const lz = wLz;

  // Blinn-Phong 半角向量（观察方向为 (0, 0, 1)）
  const hx0 = lx;
  const hy0 = ly;
  const hz0 = lz + 1;
  const hl = Math.hypot(hx0, hy0, hz0) || 1;
  const hx = hx0 / hl;
  const hy = hy0 / hl;
  const hz = hz0 / hl;

  const data = m.img.data;
  const { count, off, nx, ny, nz, ar, ag, ab, ao, spec, cov } = m;

  for (let i = 0; i < count; i++) {
    const nxi = nx[i];
    const nyi = ny[i];
    const nzi = nz[i];
    const ndl = nxi * lx + nyi * ly + nzi * lz;

    // 真实岩石粗糙漫反射 + 清晰明暗交界线
    const raw = clamp((ndl + 0.08) / 1.08, 0, 1);
    const diff = Math.pow(raw, 0.78) * 1.18;

    // 掠射边缘微弱日照轮廓光（让暗部锯齿岩壁也有立体层次）
    const rim = (1 - nzi) * (1 - nzi) * clamp(ndl + 0.42, 0, 1) * 0.24;

    // 岩石晶粒 / 金属切面微高光
    const ndh = Math.max(0, nxi * hx + nyi * hy + nzi * hz);
    const sp = spec[i] > 0.01 && ndl > 0 ? Math.pow(ndh, 22) * spec[i] * 145 : 0;

    const occ = ao[i];
    const litR = (0.048 + (diff * 1.06 + rim) * occ);
    const litG = (0.062 + (diff * 1.01 + rim) * occ);
    const litB = (0.092 + (diff * 0.94 + rim * 1.05) * occ);

    const o = off[i];
    data[o] = clamp(ar[i] * litR + sp, 0, 255);
    data[o + 1] = clamp(ag[i] * litG + sp * 0.98, 0, 255);
    data[o + 2] = clamp(ab[i] * litB + sp * 0.95, 0, 255);
    data[o + 3] = cov[i];
  }
  m.g2d.putImageData(m.img, 0, 0);
  m.lastLitRot = rot;
}

export function makeRocks(n: number, seed: number, quality: "hero" | "belt" = "belt"): Rock[] {
  const R = rng(seed);
  return Array.from({ length: n }, () => {
    const size = 0.6 + R() * 1.0;
    const tone = R();
    const sz = quality === "hero" ? 128 : size > 1.15 ? 76 : 52;
    const step = quality === "hero" ? 0.035 : 0.14;
    const chips =
      quality === "hero"
        ? Array.from({ length: 2 + Math.floor(R() * 2) }, () => ({
            ang: R() * TAU,
            dist: 1.25 + R() * 0.55,
            sz: 0.08 + R() * 0.07,
            spd: (R() < 0.5 ? 1 : -1) * (0.14 + R() * 0.22),
          }))
        : undefined;
    return {
      x: R(),
      y: R(),
      z: 0.25 + R() * 0.75,
      size,
      rot: R() * TAU,
      rs: (R() - 0.5) * 0.22,
      tone,
      mesh: buildRockMesh(R, sz, step),
      chips,
    };
  });
}

export function drawRock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  rock: Rock,
  alpha: number
) {
  if (alpha <= 0.01 || size < 0.5) return;
  const m = rock.mesh;
  // 角度变化超过阈值时重新计算世界光方向的 3D 浮雕阴影
  if (Math.abs(rot - m.lastLitRot) >= m.reShadeStep) {
    shadeRockMesh(m, rot);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  const drawSz = size / 0.39;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(m.canvas as CanvasImageSource, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
  ctx.restore();
}

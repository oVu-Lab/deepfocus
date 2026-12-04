import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  CONSTELLATIONS,
  getConsistencyStats,
  getConstellationProgress,
  type StarChartMode,
} from "../data/constellations";
import {
  getDestination,
  resolveTargetDestId,
  type Destination,
  type SectorId,
} from "../data/destinations";
import { DEBUG, getSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { UI } from "../i18n";
import {
  createSampledBlackHoleEvent,
  deflectStarAroundLens,
  getActiveBlackHoleEvent,
  hitTestBlackHoleEvent,
  sampleBlackHoleEventStateInto,
  setActiveBlackHoleHidden,
  setActiveBlackHoleHover,
  triggerActiveBlackHoleInteraction,
  type SampledBlackHoleEvent,
} from "./blackHoleEvent";
import { drawRock, drawSphere, makeRocks, rng } from "./bodyDraw";
import {
  disposeBlackHoleEventAssets,
  drawExoticBody,
  getPrebakedBlackHoleEventAssets,
} from "./exoticDraw";
import {
  DEBUG_UNTHROTTLED,
  getDebugContinuous,
  getDebugFrozenProgress,
  recordDebugFrame,
  registerCanvasBenchRunner,
  reportOffscreenUsage,
} from "./perfDebug";
import {
  createDefaultSpecForKind,
  drawRareCanvasEvent,
  getActiveRareCanvasEventId,
  getActiveRareCanvasEventKind,
  getRareStarPerturb,
  hitTestRareCanvasEvent,
  setActiveRareCanvasEvent,
  setRareCanvasEventHidden,
  setRareCanvasEventHover,
  triggerRareCanvasEventInteraction,
  updateRareCanvasEvent,
  type CanvasRareEventKind,
} from "./rareEventsManager";
import {
  calmOsc01,
  capFrameDt,
  createRareStarPerturb,
  isEventDrawable,
  modulateStarAlphaNearEvent,
  smootherstep,
} from "./rareEventsMath";
import { pickMip } from "./rareEventsNoise";
import {
  bakeAmbientFarShipSprites,
  bakeAmbientMeteorSprites,
  type AmbientFarShipSprites,
  type AmbientMeteorSprites,
} from "./rareEventsSprites";

const TAU = Math.PI * 2;
// Precompute cos/sin once at module load to eliminate 112 trig calls per frame during warp jumps
const WARP_RAYS = (() => {
  const R = rng(317);
  return Array.from({ length: 56 }, (_, i) => {
    const ang = (i / 56) * TAU + (R() - 0.5) * 0.12;
    return {
      ang,
      ca: Math.cos(ang),
      sa: Math.sin(ang),
      phase: R(),
      speed: 0.72 + R() * 0.75,
      tier: i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0, // 0: cool sapphire, 1: warm brass, 2: blazing white core
      inner: 0.04 + R() * 0.18,
    };
  });
})();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const frac = (v: number) => v - Math.floor(v);

export interface ConstellationPulseReq {
  id: string;
  key: number;
  celebration?: boolean;
}

interface Props {
  windowRef: React.RefObject<HTMLDivElement | null>;
  started?: boolean;
  reduced: boolean;
  dnd: boolean;
  selectedConstellationId: string | null;
  pulseConstellation: ConstellationPulseReq | null;
  onPoke: (kind: "rock" | "station") => void;
  onSelectConstellation: (id: string | null) => void;
  onEngageWarp?: (gate: "heliopause" | "horizon") => void;
}

interface Star {
  x: number;
  y: number;
  size: number;
  tw: number;
  ph: number;
  warm: boolean;
  c: number; // 色温索引：0 蓝白 / 1 白 / 2 暖黄 / 3 橙红
  a: number;
}

const STAR_RGB_TUPLE: [number, number, number][] = [
  [186, 208, 255],
  [226, 236, 255],
  [255, 238, 212],
  [255, 196, 158],
];

const R0 = rng(7);
const mkStars = (n: number, smin: number, smax: number): Star[] =>
  Array.from({ length: n }, () => {
    const cr = R0();
    const c = cr < 0.36 ? 0 : cr < 0.72 ? 1 : cr < 0.92 ? 2 : 3;
    return {
      x: R0(),
      y: R0(),
      size: smin + R0() * (smax - smin),
      tw: 0.15 + R0() * 0.7,
      ph: R0() * TAU,
      warm: c >= 2,
      c,
      a: 0.3 + R0() * 0.55,
    };
  });
const FAR = mkStars(1100, 0.7, 1.15).sort((a, b) => a.c - b.c);
const MID = mkStars(320, 1, 1.8);
const NEAR = mkStars(64, 1.5, 3);
const DUST = mkStars(70, 1.2, 3.2);

const GALAXIES = (() => {
  const R = rng(61);
  return Array.from({ length: 7 }, () => ({
    x: R(),
    y: R(),
    s: 0.8 + R() * 1.4,
    rot: R() * Math.PI,
    flat: 0.28 + R() * 0.3,
    warm: R() < 0.5,
  }));
})();

/** 银河带原生分辨率精细星点（在 backdropCanvas 上直接按物理 DPR 绘制，彻底消除低分贴图放大旋转产生的模糊尘埃方块） */
const MILKY_STARS = (() => {
  const R = rng(43);
  const out: { u: number; v: number; size: number; c: number; a: number }[] = [];
  for (let i = 0; i < 720; i++) {
    const t = R();
    const u = -0.47 + 0.94 * t;
    const core = Math.max(0, 1 - Math.abs(t - 0.5) * 1.55);
    const v = ((R() + R() + R() - 1.5) / 1.5) * 0.42 * (0.48 + core * 0.72);
    // 沿银河中心暗尘带自然减光，让暗裂谷呈现真实星际尘埃遮挡纵深
    const riftY = Math.sin(t * 9) * 0.045;
    const riftDist = Math.abs(v - riftY);
    const riftOcc = riftDist < 0.065 ? 0.32 + 0.68 * (riftDist / 0.065) : 1;
    // 天文星等幂律分布：绝大多数为针尖细星，少量为点睛亮星
    const mag = Math.pow(R(), 2.6);
    const edgeFade = smooth(clamp(Math.min(t, 1 - t) / 0.16, 0, 1)) * smooth(clamp((0.46 - Math.abs(v)) / 0.18, 0, 1));
    const a = (0.24 + mag * 0.68) * (0.55 + 0.45 * core) * edgeFade * riftOcc;
    if (a < 0.06) continue;
    const cr = R();
    const warmBias = 0.22 * core;
    const c = cr < 0.38 - warmBias * 0.5 ? 0 : cr < 0.72 - warmBias * 0.3 ? 1 : cr < 0.93 ? 2 : 3;
    out.push({ u, v, size: 1.05 + mag * 2.35, c, a });
  }
  return out;
})();

/** 遥远深空星团规格：各自拥有独立的色调、尺度与不同频率的非同步脉动滤镜辉光 */
interface ClusterSpec {
  x: number;
  y: number;
  size: number;
  rot: number;
  flat: number;
  col: [number, number, number];
  accent: [number, number, number];
  seed: number;
  f1: number;
  f2: number;
  ph1: number;
  ph2: number;
  minA: number;
  maxA: number;
  coreA: number;
  starCount: number;
}

const CLUSTER_SPECS: ClusterSpec[] = [
  { x: 0.14, y: 0.24, size: 118, rot: -0.35, flat: 0.78, col: [122, 174, 248], accent: [204, 228, 255], seed: 101, f1: TAU / 14.3, f2: TAU / 29.7, ph1: 0.4, ph2: 1.9, minA: 0.065, maxA: 0.185, coreA: 0.78, starCount: 34 },
  { x: 0.84, y: 0.18, size: 104, rot: 0.52, flat: 0.72, col: [168, 138, 228], accent: [224, 206, 255], seed: 207, f1: TAU / 19.7, f2: TAU / 41.3, ph1: 2.1, ph2: 0.5, minA: 0.055, maxA: 0.165, coreA: 0.72, starCount: 28 },
  { x: 0.36, y: 0.64, size: 132, rot: -0.48, flat: 0.68, col: [238, 194, 136], accent: [255, 236, 204], seed: 313, f1: TAU / 11.7, f2: TAU / 25.1, ph1: 4.3, ph2: 2.8, minA: 0.06, maxA: 0.17, coreA: 0.76, starCount: 36 },
  { x: 0.68, y: 0.28, size: 112, rot: -0.22, flat: 0.82, col: [112, 198, 206], accent: [198, 242, 244], seed: 419, f1: TAU / 23.3, f2: TAU / 47.9, ph1: 1.2, ph2: 5.1, minA: 0.055, maxA: 0.165, coreA: 0.74, starCount: 30 },
  { x: 0.89, y: 0.66, size: 108, rot: 0.78, flat: 0.74, col: [216, 146, 142], accent: [255, 218, 208], seed: 523, f1: TAU / 16.9, f2: TAU / 34.7, ph1: 3.6, ph2: 1.1, minA: 0.05, maxA: 0.15, coreA: 0.7, starCount: 26 },
  { x: 0.23, y: 0.82, size: 124, rot: 0.18, flat: 0.76, col: [148, 174, 236], accent: [218, 232, 255], seed: 631, f1: TAU / 27.1, f2: TAU / 53.3, ph1: 5.4, ph2: 3.7, minA: 0.055, maxA: 0.16, coreA: 0.72, starCount: 30 },
  { x: 0.54, y: 0.13, size: 96, rot: -0.62, flat: 0.8, col: [152, 206, 224], accent: [232, 246, 255], seed: 739, f1: TAU / 13.1, f2: TAU / 31.3, ph1: 2.9, ph2: 4.4, minA: 0.055, maxA: 0.175, coreA: 0.75, starCount: 26 },
];

function makeNebula(color: [number, number, number], seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 384;
  const g = c.getContext("2d")!;
  const R = rng(seed);
  for (let i = 0; i < 24; i++) {
    const x = 192 + (R() - 0.5) * 200;
    const y = 192 + (R() - 0.5) * 200;
    const r = 40 + R() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.04 + R() * 0.1;
    gr.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${a})`);
    gr.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 384, 384);
  }
  for (let k = 0; k < 3; k++) {
    const ang0 = R() * TAU;
    const rad = 40 + R() * 90;
    const cx0 = 192 + (R() - 0.5) * 80;
    const cy0 = 192 + (R() - 0.5) * 80;
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const a1 = ang0 + t * (1.2 + R() * 0.3);
      const x = cx0 + Math.cos(a1) * rad * (0.7 + t * 0.5) + (R() - 0.5) * 8;
      const y = cy0 + Math.sin(a1) * rad * (0.7 + t * 0.5) + (R() - 0.5) * 8;
      const r = 7 + R() * 16;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.05 + R() * 0.08;
      gr.addColorStop(0, `rgba(${Math.min(255, color[0] + 50)},${Math.min(255, color[1] + 50)},${Math.min(255, color[2] + 50)},${a})`);
      gr.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  // 柔和微云结替代原 700 个 1x1 fillRect，避免星云放大 5 倍后产生块状尘点
  for (let i = 0; i < 22; i++) {
    const x = 192 + (R() - 0.5) * 240;
    const y = 192 + (R() - 0.5) * 240;
    const r = 5 + R() * 12;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.025 + R() * 0.045;
    gr.addColorStop(0, `rgba(${Math.min(255, color[0] + 75)},${Math.min(255, color[1] + 75)},${Math.min(255, color[2] + 75)},${a})`);
    gr.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = "destination-in";
  const m = g.createRadialGradient(192, 192, 40, 192, 192, 192);
  m.addColorStop(0, "rgba(0,0,0,1)");
  m.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = m;
  g.fillRect(0, 0, 384, 384);
  return c;
}

function makeMilkyWay(): HTMLCanvasElement {
  const w = 1400;
  const h = 420;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const R = rng(21);
  g.globalCompositeOperation = "lighter";
  // 丝滑体积银盘星云带（纯平滑径向渐变，避免任何 1px 像素点在放大旋转后变成模糊倾斜方块）
  for (let i = 0; i < 380; i++) {
    const t = R();
    const x = w * (0.03 + 0.94 * t);
    const core = Math.max(0, 1 - Math.abs(t - 0.5) * 1.4);
    const spread = h * (0.1 + 0.2 * core);
    const y = h / 2 + (R() + R() + R() - 1.5) * spread * 1.4;
    const r = 18 + R() * 64;
    const roll = R();
    const col =
      roll < 0.48 * core + 0.08
        ? "214,186,154"
        : roll < 0.82
          ? "128,158,214"
          : "152,140,204";
    const a = (0.011 + R() * 0.028) * (0.42 + core);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(0.55, `rgba(${col},${a * 0.35})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 银心脊线上的细密柔和星云光结（平滑渐变，无锯齿）
  for (let i = 0; i < 95; i++) {
    const t = 0.08 + R() * 0.84;
    const core = Math.max(0, 1 - Math.abs(t - 0.5) * 1.6);
    const x = w * t;
    const y = h / 2 + (R() + R() - 1) * h * 0.16 * (0.45 + core);
    const r = 8 + R() * 18;
    const col = R() < 0.45 * core + 0.15 ? "244,224,196" : "188,212,252";
    const a = (0.02 + R() * 0.035) * (0.5 + 0.5 * core);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 74; i++) {
    const t = 0.08 + R() * 0.84;
    const x = w * t;
    const y = h / 2 + (R() - 0.5) * h * 0.19 + Math.sin(t * 9) * h * 0.045;
    const rx = 18 + R() * 62;
    const gr = g.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, `rgba(0,0,0,${0.13 + R() * 0.22})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - rx, y - rx, rx * 2, rx * 2);
  }
  g.globalCompositeOperation = "destination-in";
  const mh = g.createLinearGradient(0, 0, w, 0);
  mh.addColorStop(0, "rgba(0,0,0,0)");
  mh.addColorStop(0.18, "rgba(0,0,0,1)");
  mh.addColorStop(0.82, "rgba(0,0,0,1)");
  mh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = mh;
  g.fillRect(0, 0, w, h);
  const mv = g.createLinearGradient(0, 0, 0, h);
  mv.addColorStop(0, "rgba(0,0,0,0)");
  mv.addColorStop(0.3, "rgba(0,0,0,1)");
  mv.addColorStop(0.7, "rgba(0,0,0,1)");
  mv.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = mv;
  g.fillRect(0, 0, w, h);
  return c;
}

function makeGlow(c: [number, number, number]): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 48;
  const g = cv.getContext("2d")!;
  const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},1)`);
  gr.addColorStop(0.25, `rgba(${c[0]},${c[1]},${c[2]},0.35)`);
  gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 48, 48);
  return cv;
}

/** 光学点扩散函数星点贴图（炽白星核 + 光谱色晕 + 干净利落的边缘衰减，消除平板圆点与方尘感） */
function makeStarDot(c: [number, number, number]): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 24;
  const g = cv.getContext("2d")!;
  const rMid = Math.round(255 - (255 - c[0]) * 0.35);
  const gMid = Math.round(255 - (255 - c[1]) * 0.35);
  const bMid = Math.round(255 - (255 - c[2]) * 0.35);
  const gr = g.createRadialGradient(12, 12, 0, 12, 12, 11.5);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.22, `rgba(${rMid},${gMid},${bMid},0.96)`);
  gr.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},0.72)`);
  gr.addColorStop(0.7, `rgba(${c[0]},${c[1]},${c[2]},0.16)`);
  gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 24, 24);
  return cv;
}

/** 预渲染 4 向渐细光学十字星芒（替代 NEAR 亮星每帧逐星 stroke，更快且光线两端自然渐隐） */
function makeStarSpike(c: [number, number, number]): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d")!;
  const mid = 32;

  const hGrad = g.createLinearGradient(2, mid, 62, mid);
  hGrad.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  hGrad.addColorStop(0.38, `rgba(${c[0]},${c[1]},${c[2]},0.36)`);
  hGrad.addColorStop(0.5, "rgba(255,255,255,0.95)");
  hGrad.addColorStop(0.62, `rgba(${c[0]},${c[1]},${c[2]},0.36)`);
  hGrad.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  g.fillStyle = hGrad;
  g.fillRect(2, mid - 0.75, 60, 1.5);

  const vGrad = g.createLinearGradient(mid, 6, mid, 58);
  vGrad.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  vGrad.addColorStop(0.38, `rgba(${c[0]},${c[1]},${c[2]},0.34)`);
  vGrad.addColorStop(0.5, "rgba(255,255,255,0.92)");
  vGrad.addColorStop(0.62, `rgba(${c[0]},${c[1]},${c[2]},0.34)`);
  vGrad.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  g.fillStyle = vGrad;
  g.fillRect(mid - 0.75, 6, 1.5, 52);

  return cv;
}

/**
 * 离屏预烘焙遥远星团（核心星群 + Canvas 滤镜辉光贴图）
 * 滤镜 blur/saturate/brightness 仅在初始化分帧阶段运行一次，运行时每帧零滤镜开销！
 */
function makeStarCluster(
  spec: ClusterSpec,
  starDots: HTMLCanvasElement[]
): { core: HTMLCanvasElement; glow: HTMLCanvasElement } {
  const S = 144;
  const half = S / 2;
  const R = rng(spec.seed);

  const core = document.createElement("canvas");
  core.width = core.height = S;
  const cg = core.getContext("2d")!;

  const stars: { x: number; y: number; sz: number; a: number; tint: boolean }[] = [];
  const cosR = Math.cos(spec.rot);
  const sinR = Math.sin(spec.rot);

  for (let i = 0; i < spec.starCount; i++) {
    // 球状/疏散星团径向分布（中心紧密、外缘疏散）
    const dist = Math.pow(R(), 1.85) * (half * 0.56);
    const ang = R() * TAU;
    const lx = Math.cos(ang) * dist;
    const ly = Math.sin(ang) * dist * spec.flat;
    const x = half + lx * cosR - ly * sinR;
    const y = half + lx * sinR + ly * cosR;
    const mag = Math.pow(R(), 2.2);
    const sz = 1.45 + mag * 3.1;
    const a = 0.28 + mag * 0.68;
    const tint = R() < 0.58;
    stars.push({ x, y, sz, a, tint });

    const cIdx = tint ? (spec.col[0] > spec.col[2] ? (R() < 0.7 ? 2 : 3) : R() < 0.7 ? 0 : 1) : 1;
    cg.globalAlpha = a;
    cg.drawImage(starDots[cIdx], x - sz * 0.5, y - sz * 0.5, sz, sz);
  }
  cg.globalAlpha = 1;

  // 基于滤镜的有机团簇辉光贴图（单次离屏烘焙，每帧直接 blit，0 实时滤镜负担）
  const glow = document.createElement("canvas");
  glow.width = glow.height = S;
  const gg = glow.getContext("2d")!;
  const [r, g, b] = spec.col;
  const [ar, ag, ab] = spec.accent;

  // 柔和底层径向光晕（同时确保在不支持 ctx.filter 的极少数浏览器上也具备细腻光晕）
  gg.save();
  gg.translate(half, half);
  gg.rotate(spec.rot);
  gg.scale(1, spec.flat);
  const baseGr = gg.createRadialGradient(0, 0, 0, 0, 0, half * 0.82);
  baseGr.addColorStop(0, `rgba(${ar},${ag},${ab},0.34)`);
  baseGr.addColorStop(0.38, `rgba(${r},${g},${b},0.22)`);
  baseGr.addColorStop(0.75, `rgba(${r},${g},${b},0.06)`);
  baseGr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  gg.fillStyle = baseGr;
  gg.fillRect(-half, -half, S, S);
  gg.restore();

  // 使用离屏 Canvas 滤镜对星团真实星群分布施加双层模糊与饱和辉光，形成贴合星团轮廓的自然有机光芒
  if ("filter" in gg) {
    gg.save();
    gg.globalCompositeOperation = "lighter";
    gg.filter = "blur(13px) saturate(1.35) brightness(1.1)";
    for (let i = 0; i < stars.length; i++) {
      const st = stars[i];
      const rad = 4.2 + st.sz * 2.1;
      gg.fillStyle = st.tint
        ? `rgba(${r},${g},${b},${0.16 + st.a * 0.24})`
        : `rgba(${ar},${ag},${ab},${0.14 + st.a * 0.22})`;
      gg.beginPath();
      gg.arc(st.x, st.y, rad, 0, TAU);
      gg.fill();
    }
    gg.filter = "blur(5px) brightness(1.2)";
    gg.globalAlpha = 0.52;
    gg.drawImage(core, 0, 0);
    gg.restore();
    gg.filter = "none";
  }

  // 平滑圆形羽化裁边，确保绝不出现任何贴图边界硬边
  gg.globalCompositeOperation = "destination-in";
  const mask = gg.createRadialGradient(half, half, half * 0.16, half, half, half * 0.96);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(0.65, "rgba(0,0,0,0.68)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  gg.fillStyle = mask;
  gg.fillRect(0, 0, S, S);
  gg.globalCompositeOperation = "source-over";

  return { core, glow };
}

interface Hit {
  kind: "rock" | "light";
  idx: number;
  x: number;
  y: number;
  r: number;
}

interface VR {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HERO_POS: [number, number][] = [
  [0.16, 0.2],
  [0.46, 0.11],
  [0.78, 0.17],
  [0.9, 0.45],
  [0.06, 0.52],
  [0.62, 0.33],
];

const NEBULA_SPECS: { col: [number, number, number]; seed: number; cx: number; cy: number; size: number; ax: number; ay: number; fx: number; fy: number; ph: number; a: number }[] = [
  { col: [60, 100, 124], seed: 3, cx: 0.28, cy: 0.38, size: 1.25, ax: 0.07, ay: 0.05, fx: 1 / 113, fy: 1 / 137, ph: 0, a: 0.62 },
  { col: [84, 72, 120], seed: 8, cx: 0.74, cy: 0.58, size: 1.1, ax: 0.06, ay: 0.06, fx: 1 / 97, fy: 1 / 151, ph: 2, a: 0.52 },
  { col: [118, 84, 82], seed: 13, cx: 0.5, cy: 0.9, size: 0.95, ax: 0.08, ay: 0.03, fx: 1 / 181, fy: 1 / 103, ph: 4, a: 0.32 },
  { col: [66, 120, 108], seed: 21, cx: 0.1, cy: 0.74, size: 0.85, ax: 0.05, ay: 0.04, fx: 1 / 163, fy: 1 / 127, ph: 1, a: 0.36 },
  { col: [134, 104, 70], seed: 34, cx: 0.9, cy: 0.2, size: 0.8, ax: 0.04, ay: 0.05, fx: 1 / 139, fy: 1 / 173, ph: 5, a: 0.3 },
];

interface PreChartStar {
  x: number;
  y: number;
  mag: number;
  c: 0 | 1 | 2 | 3;
  alpha: boolean;
}

interface PreChartEdge {
  a: number;
  b: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ChartLayoutItem {
  idx: number;
  id: string;
  stars: PreChartStar[];
  edges: PreChartEdge[];
  cx: number;
  cy: number;
  alphaIdx: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 连续专注天数共鸣色调（0 银白星辉 → 3 天顶暖金） */
const RESONANCE_LINE_RGB: readonly [number, number, number][] = [
  [192, 212, 238],
  [212, 214, 224],
  [230, 208, 170],
  [242, 216, 162],
];

function distToSegSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

export default function SpaceCanvas({
  windowRef,
  started = true,
  reduced,
  dnd,
  selectedConstellationId,
  pulseConstellation,
  onPoke,
  onSelectConstellation,
  onEngageWarp,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const bloomRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({
    reduced,
    dnd,
    selectedConstellationId,
    onPoke,
    onSelectConstellation,
  });
  useEffect(() => {
    propsRef.current = {
      reduced,
      dnd,
      selectedConstellationId,
      onPoke,
      onSelectConstellation,
    };
  });

  // Interactive warp-jump surge state kept in ref for ZERO React re-renders per frame
  const warpInteractRef = useRef<{
    boost: number;
    pulses: { startAt: number; nx: number; ny: number }[];
  }>({ boost: 0, pulses: [] });

  const lang = useSave((s) => s.lang);
  const currentDestId = useSave((s) => s.currentDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const phase = useVoyage((s) => s.phase);
  const warping = useVoyage((s) => s.warping);
  const warpGate = useVoyage((s) => s.warpGate);
  const warpTargetSector = useVoyage((s) => s.warpTargetSector);

  // Interactive press-to-charge or click-to-ignite state for the Pluto Heliopause threshold button
  const [holdCharge, setHoldCharge] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartedAtRef = useRef<number>(0);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartedAtRef.current = 0;
    setHoldCharge(0);
  }, []);

  useEffect(() => () => clearHold(), [clearHold]);

  const firePlutoWarp = useCallback(() => {
    clearHold();
    warpInteractRef.current.boost = 1.15;
    warpInteractRef.current.pulses.push({ startAt: performance.now(), nx: 0.5, ny: 0.45 });
    if (onEngageWarp) {
      onEngageWarp("heliopause");
    } else {
      voyage.triggerWarp("exo_proxima", { gate: "heliopause", reduced });
    }
  }, [clearHold, onEngageWarp, reduced]);

  const onThresholdPointerDown = useCallback(() => {
    holdStartedAtRef.current = performance.now();
    setHoldCharge(0.18);
    if (holdTimerRef.current !== null) window.clearInterval(holdTimerRef.current);
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - holdStartedAtRef.current;
      const pct = clamp(elapsed / 520, 0, 1);
      setHoldCharge(pct);
      if (pct >= 1) {
        firePlutoWarp();
      }
    }, 45);
  }, [firePlutoWarp]);

  const onThresholdPointerUp = useCallback(() => {
    const heldMs = performance.now() - holdStartedAtRef.current;
    // Quick click OR completed hold both immediately trigger the Pluto threshold warp jump
    if (heldMs > 0) {
      firePlutoWarp();
    } else {
      clearHold();
    }
  }, [firePlutoWarp, clearHold]);

  const onWarpOverlayPointerDown = useCallback((ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const nx = rect.width > 0 ? clamp((ev.clientX - rect.left) / rect.width, 0.12, 0.88) : 0.5;
    const ny = rect.height > 0 ? clamp((ev.clientY - rect.top) / rect.height, 0.14, 0.86) : 0.45;
    const st = warpInteractRef.current;
    st.boost = Math.min(1.6, st.boost + 0.85);
    st.pulses.push({ startAt: performance.now(), nx, ny });
    if (st.pulses.length > 3) st.pulses.shift();
  }, []);

  const externalPulseRef = useRef<{ idx: number; key: number; celebration: boolean } | null>(null);
  useEffect(() => {
    if (!pulseConstellation) return;
    const idx = CONSTELLATIONS.findIndex((c) => c.id === pulseConstellation.id);
    if (idx >= 0) {
      externalPulseRef.current = {
        idx,
        key: pulseConstellation.key,
        celebration: !!pulseConstellation.celebration,
      };
    }
  }, [pulseConstellation]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let cachedVr: VR = { x: 0, y: 0, w: 0, h: 0 };
    let bgGrad: CanvasGradient | null = null;
    let vgGrad: CanvasGradient | null = null;
    let vgKey = "";

    const updateVr = () => {
      const el = windowRef.current;
      if (!el) {
        cachedVr = { x: 0, y: 0, w: W, h: H };
      } else {
        const r = el.getBoundingClientRect();
        cachedVr = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      const key = `${Math.round(cachedVr.x)}:${Math.round(cachedVr.y)}:${Math.round(cachedVr.w)}:${Math.round(cachedVr.h)}`;
      if (key !== vgKey && cachedVr.w > 0 && cachedVr.h > 0) {
        vgKey = key;
        const vg = ctx.createRadialGradient(
          cachedVr.x + cachedVr.w / 2,
          cachedVr.y + cachedVr.h / 2,
          Math.min(cachedVr.w, cachedVr.h) * 0.4,
          cachedVr.x + cachedVr.w / 2,
          cachedVr.y + cachedVr.h / 2,
          Math.max(cachedVr.w, cachedVr.h) * 0.75
        );
        vg.addColorStop(0, "rgba(4,6,10,0)");
        vg.addColorStop(1, "rgba(4,6,10,0.5)");
        vgGrad = vg;
      }
    };

    const BACKDROP_PAD = 24;
    const backdropCanvas = document.createElement("canvas");
    const backdropCtx = backdropCanvas.getContext("2d", { alpha: false })!;
    const farCanvasA = document.createElement("canvas");
    const farCtxA = farCanvasA.getContext("2d")!;
    const farCanvasB = document.createElement("canvas");
    const farCtxB = farCanvasB.getContext("2d")!;
    let backdropPadPx = 0;
    let backdropValid = false;
    let lastBackdropT = -999;
    let lastVrChange = -999;
    let lastBloomBgPos = "";
    let lastBloomOpacity = "";

    const glowCool = makeGlow([205, 224, 255]);
    const glowWarm = makeGlow([255, 214, 160]);
    const glowTeal = makeGlow([130, 212, 200]);
    const glowRed = makeGlow([226, 132, 112]);
    const starDots = STAR_RGB_TUPLE.map(makeStarDot);
    const starSpikes = STAR_RGB_TUPLE.map(makeStarSpike);

    const buildFarStarLayers = () => {
      if (!W || !H) return;
      const cw = canvas.width;
      const ch = canvas.height;
      farCanvasA.width = cw;
      farCanvasA.height = ch;
      farCanvasB.width = cw;
      farCanvasB.height = ch;
      farCtxA.setTransform(dpr, 0, 0, dpr, 0, 0);
      farCtxB.setTransform(dpr, 0, 0, dpr, 0, 0);
      farCtxA.clearRect(0, 0, W, H);
      farCtxB.clearRect(0, 0, W, H);

      const k = clamp((W * H) / (1280 * 700), 0.4, 1.3);
      const farN = Math.min(FAR.length, Math.floor(900 * k));
      for (let i = 0; i < farN; i++) {
        const s = FAR[i];
        const x = s.x * W;
        const y = s.y * H;
        const fc = (i & 1) === 0 ? farCtxA : farCtxB;
        // 使用光学星点贴图替代平涂方块，呈现真实清晰的远空星芒与自然明暗层级
        const bright = s.a > 0.72 && s.size > 0.98;
        const dsz = s.size * (bright ? 2.55 : 2.05);
        if (bright) {
          const halo = dsz * 2.5;
          fc.globalAlpha = s.a * 0.2;
          fc.drawImage(s.warm ? glowWarm : glowCool, x - halo * 0.5, y - halo * 0.5, halo, halo);
        }
        fc.globalAlpha = clamp(s.a * (bright ? 1.08 : 0.92), 0, 1);
        fc.drawImage(starDots[s.c], x - dsz * 0.5, y - dsz * 0.5, dsz, dsz);
      }
      farCtxA.globalAlpha = 1;
      farCtxB.globalAlpha = 1;
    };

    let chartLayout: ChartLayoutItem[] = [];
    const buildChartLayout = () => {
      if (!W || !H) {
        chartLayout = [];
        return;
      }
      const unit = Math.min(W * 0.92, H * 1.38);
      const padX = Math.max(22, W * 0.025);
      const topLimit = Math.max(54, H * 0.085);
      const bottomLimit = Math.max(topLimit + 80, H * 0.65);

      chartLayout = CONSTELLATIONS.map((c, idx) => {
        const ax = c.ax * W;
        const ay = c.ay * H;
        const rad = c.scale * unit;
        let sumX = 0;
        let sumY = 0;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let alphaIdx = 0;

        const stars: PreChartStar[] = c.stars.map((s, si) => {
          const x = clamp(ax + s.x * rad, padX, W - padX);
          const y = clamp(ay + s.y * rad, topLimit, bottomLimit);
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
          if (s.alpha) alphaIdx = si;
          return { x, y, mag: s.mag, c: s.c, alpha: !!s.alpha };
        });

        const edges: PreChartEdge[] = [];
        for (let ei = 0; ei < c.edges.length; ei++) {
          const [a, b] = c.edges[ei];
          const sa = stars[a];
          const sb = stars[b];
          const dx = sb.x - sa.x;
          const dy = sb.y - sa.y;
          const len = Math.hypot(dx, dy);
          if (len < 1) continue;
          const gapA = 4.5 + sa.mag * 2.4;
          const gapB = 4.5 + sb.mag * 2.4;
          if (len <= gapA + gapB + 2) continue;
          const inv = 1 / len;
          edges.push({
            a,
            b,
            x1: sa.x + dx * inv * gapA,
            y1: sa.y + dy * inv * gapA,
            x2: sb.x - dx * inv * gapB,
            y2: sb.y - dy * inv * gapB,
          });
        }

        const n = Math.max(1, stars.length);
        return {
          idx,
          id: c.id,
          stars,
          edges,
          cx: sumX / n,
          cy: sumY / n,
          alphaIdx,
          minX: minX - 28,
          minY: minY - 28,
          maxX: maxX + 28,
          maxY: maxY + 28,
        };
      });
    };

    const resizeCanvas = () => {
      const eco = getSave().ecoSky;
      const nextDpr = Math.min(window.devicePixelRatio || 1, eco ? 1.0 : 1.5);
      const nextW = canvas.clientWidth;
      const nextH = canvas.clientHeight;
      const nextCw = Math.max(1, Math.round(nextW * nextDpr));
      const nextCh = Math.max(1, Math.round(nextH * nextDpr));
      if (nextCw === canvas.width && nextCh === canvas.height && nextDpr === dpr && nextW === W && nextH === H) {
        return;
      }
      dpr = nextDpr;
      W = nextW;
      H = nextH;
      canvas.width = nextCw;
      canvas.height = nextCh;
      backdropPadPx = Math.round(BACKDROP_PAD * dpr);
      backdropCanvas.width = nextCw + backdropPadPx * 2;
      backdropCanvas.height = nextCh + backdropPadPx * 2;
      backdropValid = false;
      const bg = backdropCtx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#05070b");
      bg.addColorStop(1, "#0a1019");
      bgGrad = bg;
      buildFarStarLayers();
      buildChartLayout();
    };
    resizeCanvas();
    updateVr();
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === canvas) {
          resizeCanvas();
          updateVr();
        } else if (entry.target === windowRef.current) {
          lastVrChange = performance.now();
          updateVr();
        }
      }
    });
    ro.observe(canvas);
    if (windowRef.current) ro.observe(windowRef.current);

    // 延后分帧构建银河、5 层星云与 7 个遥远星团（含离屏滤镜辉光），避免首屏挂载卡顿
    let milky: HTMLCanvasElement | null = null;
    const nebulae: (typeof NEBULA_SPECS[number] & { img: HTMLCanvasElement | null })[] = NEBULA_SPECS.map((s) => ({ ...s, img: null }));
    const clusters: (ClusterSpec & { core: HTMLCanvasElement | null; glow: HTMLCanvasElement | null })[] = CLUSTER_SPECS.map((s) => ({
      ...s,
      core: null,
      glow: null,
    }));
    const totalBgSteps = 1 + nebulae.length + clusters.length;
    let bgBuildStep = 0;
    const buildNextBgLayer = () => {
      if (bgBuildStep === 0) {
        milky = makeMilkyWay();
      } else if (bgBuildStep <= nebulae.length) {
        const n = nebulae[bgBuildStep - 1];
        n.img = makeNebula(n.col, n.seed);
      } else {
        const ci = bgBuildStep - 1 - nebulae.length;
        if (ci >= 0 && ci < clusters.length) {
          const built = makeStarCluster(clusters[ci], starDots);
          clusters[ci].core = built.core;
          clusters[ci].glow = built.glow;
        }
      }
      bgBuildStep++;
      backdropValid = false;
    };

    let belt: ReturnType<typeof makeRocks> | null = null;
    const hero = makeRocks(HERO_POS.length, 99, "hero");

    let tt = 0;
    let real = 0;
    let drift = 0;
    let last = performance.now();
    let raf = 0;
    let hidden = document.hidden;
    const live0 = voyage.getLive();
    let d = live0.phase === "focus" ? 0 : 1;
    let prevPhase = live0.phase;
    let oFrom = { x: 0, y: 0, r: 0 };
    const par = { x: 0, y: 0, tx: 0, ty: 0, sx: 0, sy: 0, scrollBaseY: 0 };
    // Pre-allocated fixed pool for ambient meteors (0 push/splice/object allocations in runtime loop)
    const METEOR_POOL_SIZE = 3;
    const meteorPool = Array.from({ length: METEOR_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      max: 1,
      len: 90,
      ang: 0,
    }));
    let activeMeteorCount = 0;
    let meteorSprites: AmbientMeteorSprites | null = null;
    let farShipSprites: AmbientFarShipSprites | null = null;
    let nextMeteor = 7 + Math.random() * 9;
    const sampledBh = createSampledBlackHoleEvent();
    const rareStarPerturb = createRareStarPerturb();
    let bhAssetsWereActive = false;
    let rareNextDebugId = 90000;
    let canvasRareHoveredId = 0;
    let stationT0 = -999;
    const rockT0 = HERO_POS.map(() => -999);
    let hits: Hit[] = [];
    let hitEnabled = false;
    let hoverHit = false;

    // 星座星图缓存状态（零每帧额外绘制开销；仅在 sessions/mode/focusHistory/sector 变化时随背景重绘一次）
    let lastChartSessions = -1;
    let lastChartMode: StarChartMode | "" = "";
    let lastChartHistRef: Record<string, number> | null = null;
    let lastChartTodaySessions = -1;
    let cachedResonanceTier: 0 | 1 | 2 | 3 = 0;
    let lastSector: SectorId | "" = "";
    let lastEcoSky = getSave().ecoSky;

    // 交互高亮状态（仅在悬停、选中或刚点亮脉冲时绘制单个目标星座）
    let hoveredChartIdx = -1;
    let lastDrawnHoverIdx = -1;
    let hoverFade = 0;
    let lastHandledPulseKey = -1;
    let activePulse: { idx: number; t0: number; dur: number; celebration: boolean } | null = null;
    let lastBackdropOffX = 0;
    let lastBackdropOffY = 0;

    // 当勿扰模式触发舷窗尺寸过渡时，仅追踪舷窗自身的布局属性过渡并同步刷新 vr
    const winEl = windowRef.current;
    const activeWinProps = new Set<string>();
    const layoutProps = new Set(["top", "bottom", "left", "right"]);
    const onTransStart = (e: TransitionEvent) => {
      if (e.target === winEl && layoutProps.has(e.propertyName)) {
        activeWinProps.add(e.propertyName);
        lastVrChange = performance.now();
      }
    };
    const onTransEnd = (e: TransitionEvent) => {
      if (e.target === winEl && layoutProps.has(e.propertyName)) {
        activeWinProps.delete(e.propertyName);
        updateVr();
      }
    };
    if (winEl) {
      winEl.addEventListener("transitionrun", onTransStart);
      winEl.addEventListener("transitionstart", onTransStart);
      winEl.addEventListener("transitionend", onTransEnd);
      winEl.addEventListener("transitioncancel", onTransEnd);
    }

    /* ---------- 几何 ---------- */
    const maxR = (vr: VR, scale: number) => Math.min(vr.h * 0.36, vr.w * 0.27) * scale;
    const flightPos = (vr: VR, p: number) => ({ x: vr.x + vr.w * (0.66 - 0.07 * p), y: vr.y + vr.h * (0.42 + 0.03 * p) });
    const flightR = (vr: VR, scale: number, p: number) => maxR(vr, scale) * (0.035 + 0.965 * Math.pow(p, 2.3));
    const dockR = (vr: VR, scale: number) => Math.min(vr.h * 0.62, vr.w * 0.5) * scale;
    const dockPos = (vr: VR) => ({ x: vr.x + vr.w * 0.8, y: vr.y + vr.h * 0.98 });
    const recede = (vr: VR, scale: number, s: number) => {
      const k = Math.pow(Math.max(0, 1 - s / 0.3), 1.6);
      return { x: vr.x + vr.w * (0.15 - 0.07 * s), y: vr.y + vr.h * (0.8 + 0.1 * s), r: dockR(vr, scale) * 0.5 * k };
    };

    /* ---------- 子绘制 ---------- */
    const drawTiledLayer = (img: HTMLCanvasElement, oxNorm: number, oyNorm: number, alpha: number, minX: number, maxX: number, minY: number, maxY: number) => {
      const ox = frac(oxNorm) * W;
      const oy = frac(oyNorm) * H;
      ctx.globalAlpha = alpha;
      const xs0 = ox;
      const xs1 = ox - W;
      const ys0 = oy;
      const ys1 = oy - H;
      if (xs0 < maxX && xs0 + W > minX) {
        if (ys0 < maxY && ys0 + H > minY) ctx.drawImage(img, xs0, ys0, W, H);
        if (oy > 0.01 && ys1 < maxY && ys1 + H > minY) ctx.drawImage(img, xs0, ys1, W, H);
      }
      if (ox > 0.01 && xs1 < maxX && xs1 + W > minX) {
        if (ys0 < maxY && ys0 + H > minY) ctx.drawImage(img, xs1, ys0, W, H);
        if (oy > 0.01 && ys1 < maxY && ys1 + H > minY) ctx.drawImage(img, xs1, ys1, W, H);
      }
    };

    // Reusable output struct for zero-allocation Einstein star-lensing during Black Hole events
    const lensOut = { x: 0, y: 0, boost: 1 };

    const drawStars = (
      vr: VR,
      fullViewport: boolean,
      bhState: SampledBlackHoleEvent | null,
      bhX: number,
      bhY: number
    ) => {
      const minX = fullViewport ? -16 : vr.x - 16;
      const maxX = fullViewport ? W + 16 : vr.x + vr.w + 16;
      const minY = fullViewport ? -16 : vr.y - 16;
      const maxY = fullViewport ? H + 16 : vr.y + vr.h + 16;

      // FAR：使用预渲染双层平铺离屏贴图替代每帧 900 次 Math.sin + fillRect，同时提供两档深空视差层次
      drawTiledLayer(
        farCanvasA,
        -drift * 0.00038 - par.x * 0.012,
        drift * 0.000095 - par.y * 0.012,
        0.84 + 0.16 * Math.sin(tt * 0.52),
        minX,
        maxX,
        minY,
        maxY
      );
      drawTiledLayer(
        farCanvasB,
        -drift * 0.00056 - par.x * 0.018,
        drift * 0.00014 - par.y * 0.018,
        0.84 + 0.16 * Math.cos(tt * 0.41 + 0.9),
        minX,
        maxX,
        minY,
        maxY
      );

      // MID：光学星点贴图，带柔和闪烁与真实明暗对比（事件活跃期间施加零分配引力偏折或微弱光扰动）
      const midOx = -drift * 0.0011 - par.x * 0.03;
      const midOy = drift * 0.000275 - par.y * 0.03;
      const hasRarePerturb = rareStarPerturb.active;
      for (let i = 0; i < MID.length; i++) {
        const s = MID[i];
        let x = frac(s.x + midOx) * W;
        let y = frac(s.y + midOy) * H;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        let boost = 1;
        if (bhState && deflectStarAroundLens(x, y, bhX, bhY, bhState.einsteinR, bhState.alpha, lensOut)) {
          x = lensOut.x;
          y = lensOut.y;
          boost = lensOut.boost;
        }
        if (hasRarePerturb) {
          boost *= modulateStarAlphaNearEvent(x, y, rareStarPerturb);
        }
        ctx.globalAlpha = Math.min(1, s.a * (0.7 + 0.3 * Math.sin(tt * s.tw + s.ph)) * boost);
        const dsz = s.size * 2.15;
        ctx.drawImage(starDots[s.c], x - dsz * 0.5, y - dsz * 0.5, dsz, dsz);
      }

      // NEAR：光晕 + 炽白核心 + 预渲染渐细十字星芒（单次 drawImage 替代逐星路径描边）
      const nearOx = -drift * 0.0026 - par.x * 0.052;
      const nearOy = drift * 0.00065 - par.y * 0.048;
      for (let i = 0; i < NEAR.length; i++) {
        const s = NEAR[i];
        let x = frac(s.x + nearOx) * W;
        let y = frac(s.y + nearOy) * H;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        let boost = 1;
        if (bhState && deflectStarAroundLens(x, y, bhX, bhY, bhState.einsteinR, bhState.alpha, lensOut)) {
          x = lensOut.x;
          y = lensOut.y;
          boost = lensOut.boost;
        }
        if (hasRarePerturb) {
          boost *= modulateStarAlphaNearEvent(x, y, rareStarPerturb);
        }
        const a = Math.min(1, s.a * (0.7 + 0.3 * Math.sin(tt * s.tw + s.ph)) * boost);
        ctx.globalAlpha = a * 0.48;
        const gs = s.size * 8.5;
        ctx.drawImage(s.warm ? glowWarm : glowCool, x - gs / 2, y - gs / 2, gs, gs);
        ctx.globalAlpha = Math.min(1, a * 1.15);
        const dsz = s.size * 1.95;
        ctx.drawImage(starDots[s.c], x - dsz * 0.5, y - dsz * 0.5, dsz, dsz);
        if (s.size > 2.1) {
          const spSz = s.size * 13.5;
          ctx.globalAlpha = a * 0.46;
          ctx.drawImage(starSpikes[s.c], x - spSz * 0.5, y - spSz * 0.5, spSz, spSz);
        }
      }
      ctx.globalAlpha = 1;
    };

    /**
     * 静态星图层：直接烘焙到 backdropCanvas（每 2 秒最多重绘一次或脏标记触发），
     * 正常专注帧中 0 额外 GPU 填充率与 0 额外 draw call。
     */
    const drawConstellationBase = (bc: CanvasRenderingContext2D, sessions: number, mode: StarChartMode, tier: 0 | 1 | 2 | 3) => {
      if (!chartLayout.length) return;
      const [lr, lg, lb] = RESONANCE_LINE_RGB[tier];
      const showLines = mode !== "stars";
      const litLineAlpha = mode === "clear" ? 0.3 : 0.165;
      const kindlingLineAlpha = mode === "clear" ? 0.18 : 0.105;

      // 1. 批量绘制所有已点亮星座的留白星线（单次 stroke）
      if (showLines) {
        bc.save();
        bc.lineCap = "round";
        bc.lineWidth = mode === "clear" ? 0.9 : 0.72;
        bc.strokeStyle = `rgba(${lr},${lg},${lb},${litLineAlpha})`;
        bc.beginPath();
        let hasLitSeg = false;
        for (let i = 0; i < chartLayout.length; i++) {
          const item = chartLayout[i];
          const prog = getConstellationProgress(i, sessions);
          if (prog.state !== "lit") continue;
          for (let ei = 0; ei < item.edges.length; ei++) {
            const e = item.edges[ei];
            bc.moveTo(e.x1, e.y1);
            bc.lineTo(e.x2, e.y2);
            hasLitSeg = true;
          }
        }
        if (hasLitSeg) bc.stroke();

        // 2. 批量绘制当前正在点亮中的前沿星座已连通线段（单次 stroke）
        bc.strokeStyle = `rgba(${lr},${lg},${lb},${kindlingLineAlpha})`;
        bc.lineWidth = 0.65;
        bc.beginPath();
        let hasKindlingSeg = false;
        for (let i = 0; i < chartLayout.length; i++) {
          const item = chartLayout[i];
          const prog = getConstellationProgress(i, sessions);
          if (prog.state !== "kindling" || prog.litStars < 2) continue;
          for (let ei = 0; ei < item.edges.length; ei++) {
            const e = item.edges[ei];
            if (e.a < prog.litStars && e.b < prog.litStars) {
              bc.moveTo(e.x1, e.y1);
              bc.lineTo(e.x2, e.y2);
              hasKindlingSeg = true;
            }
          }
        }
        if (hasKindlingSeg) bc.stroke();

        // 清晰模式下为前沿星座未点亮部分绘制极淡虚线星轨，保持柔和不抢戏
        if (mode === "clear") {
          bc.setLineDash([2.5, 5]);
          bc.strokeStyle = `rgba(${lr},${lg},${lb},0.075)`;
          bc.lineWidth = 0.6;
          bc.beginPath();
          let hasPreview = false;
          for (let i = 0; i < chartLayout.length; i++) {
            const item = chartLayout[i];
            const prog = getConstellationProgress(i, sessions);
            if (prog.state !== "kindling") continue;
            for (let ei = 0; ei < item.edges.length; ei++) {
              const e = item.edges[ei];
              if (e.a >= prog.litStars || e.b >= prog.litStars) {
                bc.moveTo(e.x1, e.y1);
                bc.lineTo(e.x2, e.y2);
                hasPreview = true;
              }
            }
          }
          if (hasPreview) bc.stroke();
          bc.setLineDash([]);
        }
        bc.restore();
      }

      // 3. 使用预渲染星点与光晕贴图绘制星座星辰（零渐变分配）
      const glintBoost = mode === "clear" ? 1.15 : 1;
      bc.save();
      bc.strokeStyle = `rgba(${lr},${lg},${lb},0.22)`;
      bc.lineWidth = 0.65;
      bc.beginPath();
      let hasCross = false;

      for (let i = 0; i < chartLayout.length; i++) {
        const item = chartLayout[i];
        const prog = getConstellationProgress(i, sessions);
        for (let si = 0; si < item.stars.length; si++) {
          const s = item.stars[si];
          const isLit = si < prog.litStars;
          if (isLit) {
            const haloSize = (7.5 + s.mag * 13.5) * glintBoost;
            const useWarm = s.c >= 2 || (tier >= 2 && s.alpha);
            bc.globalAlpha = clamp((0.16 + s.mag * 0.24) * glintBoost, 0, 0.55);
            bc.drawImage(useWarm ? glowWarm : glowCool, s.x - haloSize * 0.5, s.y - haloSize * 0.5, haloSize, haloSize);

            const dotSz = 2.6 + s.mag * 2.8;
            bc.globalAlpha = clamp(0.68 + s.mag * 0.32, 0, 0.98);
            bc.drawImage(starDots[s.c], s.x - dotSz * 0.5, s.y - dotSz * 0.5, dotSz, dotSz);

            if (s.alpha && s.mag >= 0.88) {
              const L = 4.2 + s.mag * 4.4;
              bc.moveTo(s.x - L, s.y);
              bc.lineTo(s.x + L, s.y);
              bc.moveTo(s.x, s.y - L * 0.82);
              bc.lineTo(s.x, s.y + L * 0.82);
              hasCross = true;
            }
          } else {
            // 未点亮的星座星辰仅作为极柔和的深空背景星融入银河，不制造线框杂讯
            const dotSz = 1.7 + s.mag * 1.45;
            bc.globalAlpha = prog.state === "kindling" ? 0.24 + s.mag * 0.16 : 0.16 + s.mag * 0.14;
            bc.drawImage(starDots[s.c], s.x - dotSz * 0.5, s.y - dotSz * 0.5, dotSz, dotSz);
          }
        }
      }
      if (hasCross) {
        bc.globalAlpha = 0.32;
        bc.stroke();
      }
      bc.globalAlpha = 1;
      bc.restore();
    };

    /**
     * 交互式单星座高亮层：仅在悬停、选中或短暂点亮脉冲时绘制目标星座（≤10 条线 + ≤10 个贴图）。
     * 无交互且无脉冲时直接首行返回，稳态每帧开销严格为 0。
     */
    const drawConstellationHighlight = (
      idx: number,
      strength: number,
      pulseElapsed: number | null,
      pulseDur: number,
      celebration: boolean,
      sessions: number,
      tier: 0 | 1 | 2 | 3,
      offX: number,
      offY: number
    ) => {
      const item = chartLayout[idx];
      if (!item || strength <= 0.005) return;
      const prog = getConstellationProgress(idx, sessions);
      const [lr, lg, lb] = RESONANCE_LINE_RGB[tier];
      const useGold = celebration || tier >= 2;
      const ar = useGold ? 238 : lr;
      const ag = useGold ? 212 : lg;
      const ab = useGold ? 166 : lb;
      const starN = item.stars.length;
      const waveT = pulseElapsed !== null ? clamp(pulseElapsed / Math.max(0.01, pulseDur), 0, 1) : -1;
      const waveHead = waveT >= 0 ? waveT * (starN + 1.4) : -10;

      ctx.save();
      ctx.translate(-offX, -offY);
      ctx.lineCap = "round";

      // 已点亮连线柔光加强
      if (prog.litStars >= 2 || celebration) {
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${clamp(0.36 * strength, 0, 0.56)})`;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        let anyLit = false;
        for (let ei = 0; ei < item.edges.length; ei++) {
          const e = item.edges[ei];
          if (e.a < prog.litStars && e.b < prog.litStars) {
            ctx.moveTo(e.x1, e.y1);
            ctx.lineTo(e.x2, e.y2);
            anyLit = true;
          }
        }
        if (anyLit) ctx.stroke();
      }

      // 未点亮星轨在悬停/选中时以极细虚线隐约浮现，满足探索与测绘感
      if (prog.state !== "lit") {
        ctx.setLineDash([2.5, 4.5]);
        ctx.strokeStyle = `rgba(${lr},${lg},${lb},${clamp(0.22 * strength, 0, 0.34)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        let anyUnlit = false;
        for (let ei = 0; ei < item.edges.length; ei++) {
          const e = item.edges[ei];
          if (e.a >= prog.litStars || e.b >= prog.litStars) {
            ctx.moveTo(e.x1, e.y1);
            ctx.lineTo(e.x2, e.y2);
            anyUnlit = true;
          }
        }
        if (anyUnlit) ctx.stroke();
        ctx.setLineDash([]);
      }

      // 星辰柔光与顺序涟漪
      for (let si = 0; si < starN; si++) {
        const s = item.stars[si];
        const isLit = si < prog.litStars;
        const distWave = waveT >= 0 ? Math.abs(waveHead - si) : 99;
        const ripple = distWave < 1.35 ? (1 - distWave / 1.35) * (1 - waveT * 0.35) : 0;
        const glowBoost = strength * (isLit ? 0.36 : 0.16) + ripple * (celebration ? 0.58 : 0.42);
        const haloSz = (12 + s.mag * 16) * (1 + ripple * 0.55);
        ctx.globalAlpha = clamp(glowBoost, 0, 0.78);
        ctx.drawImage(
          s.c >= 2 || useGold ? glowWarm : glowCool,
          s.x - haloSz * 0.5,
          s.y - haloSz * 0.5,
          haloSz,
          haloSz
        );

        const dotSz = (isLit ? 3.2 : 2.3) + s.mag * 2.8 + ripple * 1.0;
        ctx.globalAlpha = clamp((isLit ? 0.85 : 0.44) * strength + ripple * 0.4, 0, 1);
        ctx.drawImage(starDots[s.c], s.x - dotSz * 0.5, s.y - dotSz * 0.5, dotSz, dotSz);

        // 点击/解锁时的细微星环涟漪
        if (ripple > 0.08 && !propsRef.current.reduced) {
          const ringR = 3.5 + (1 - ripple) * (celebration ? 15 : 11);
          ctx.globalAlpha = ripple * (celebration ? 0.52 : 0.36);
          ctx.strokeStyle = `rgba(${ar},${ag},${ab},1)`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(s.x, s.y, ringR, 0, TAU);
          ctx.stroke();
        }
      }

      // 主星周围的精细断续天文测绘角标（与小行星测绘语言统一）
      const alphaStar = item.stars[item.alphaIdx];
      if (alphaStar) {
        const rArc = 9.5 + alphaStar.mag * 2.5;
        ctx.globalAlpha = clamp(0.32 * strength, 0, 0.45);
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},1)`;
        ctx.lineWidth = 0.8;
        for (let q = 0; q < 4; q++) {
          const a0 = q * (Math.PI / 2) + 0.32;
          ctx.beginPath();
          ctx.arc(alphaStar.x, alphaStar.y, rArc, a0, a0 + 0.44);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
      ctx.restore();
    };

    /** 仅在悬停星座时于其侧旁呈现一行极轻的天文标注（无框、零常驻文字噪音） */
    const drawConstellationLabel = (
      idx: number,
      alpha: number,
      sessions: number,
      vr: VR,
      offX: number,
      offY: number
    ) => {
      const item = chartLayout[idx];
      if (!item || alpha <= 0.02) return;
      const def = CONSTELLATIONS[idx];
      const prog = getConstellationProgress(idx, sessions);
      const lang = getSave().lang;
      const ui = UI[lang];
      const name = def.text[lang].name;
      const status =
        prog.state === "lit"
          ? `${prog.litStars}/${prog.totalStars}`
          : prog.state === "kindling"
            ? `${prog.litStars}/${prog.totalStars} · ${ui.chartRemaining(prog.remainingSessions)}`
            : ui.chartUnlocksAt(def.unlockSessions);

      const labelText = `${name}  ·  ${status}`;
      ctx.save();
      ctx.font = '400 11.5px "Noto Sans SC", "PingFang SC", system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(labelText).width;
      const pad = 16;
      const rawX = item.cx - offX;
      const rawY = item.maxY - 14 - offY;
      const lx = clamp(rawX, vr.x + tw * 0.5 + pad, vr.x + vr.w - tw * 0.5 - pad);
      const ly = clamp(rawY, vr.y + 22, vr.y + vr.h - 22);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = clamp(alpha * 0.88, 0, 0.92);
      ctx.shadowColor = "rgba(4,6,10,0.92)";
      ctx.shadowBlur = 8;
      ctx.fillStyle = prog.state === "lit" ? "#e0d2ba" : "#b8c7d8";
      ctx.fillText(labelText, lx, ly);
      ctx.restore();
    };

    const renderBackdrop = (sessions: number, mode: StarChartMode, tier: 0 | 1 | 2 | 3, sector: SectorId) => {
      const bc = backdropCtx;
      bc.save();
      bc.setTransform(dpr, 0, 0, dpr, backdropPadPx, backdropPadPx);
      bc.fillStyle = bgGrad ?? "#05070b";
      bc.fillRect(-BACKDROP_PAD, -BACKDROP_PAD, W + BACKDROP_PAD * 2, H + BACKDROP_PAD * 2);

      // Subtle sector-tuned deep-space ambient veil baked once into backdropCanvas (0 per-frame cost)
      if (sector !== "sol") {
        const sg = bc.createRadialGradient(
          W * (sector === "expanse" ? 0.62 : 0.38),
          H * 0.36,
          0,
          W * 0.5,
          H * 0.45,
          Math.max(W, H) * 0.85
        );
        if (sector === "expanse") {
          sg.addColorStop(0, "rgba(22, 58, 72, 0.24)");
          sg.addColorStop(0.55, "rgba(20, 32, 58, 0.14)");
          sg.addColorStop(1, "rgba(5, 7, 11, 0)");
        } else {
          sg.addColorStop(0, "rgba(62, 34, 72, 0.24)");
          sg.addColorStop(0.5, "rgba(44, 28, 42, 0.14)");
          sg.addColorStop(1, "rgba(5, 7, 11, 0)");
        }
        bc.fillStyle = sg;
        bc.fillRect(-BACKDROP_PAD, -BACKDROP_PAD, W + BACKDROP_PAD * 2, H + BACKDROP_PAD * 2);
      }

      const big = Math.max(W, H);
      if (milky) {
        const mwW = big * 1.75;
        const mwH = mwW * 0.3;
        const sectorRot = sector === "expanse" ? 0.32 : sector === "frontier" ? -0.78 : -0.44;
        bc.save();
        bc.translate(W * 0.52 + Math.sin(tt / 190) * W * 0.012, H * 0.4);
        bc.rotate(sectorRot + Math.sin(tt / 260) * 0.012);
        bc.globalCompositeOperation = "lighter";
        bc.globalAlpha = 0.9;
        bc.drawImage(milky, -mwW / 2, -mwH / 2, mwW, mwH);
        // 在银河坐标系内以物理 DPR 原生分辨率绘制清晰星点（仅随 backdrop 每 2 秒重绘一次，零逐帧负担）
        bc.globalCompositeOperation = "source-over";
        for (let i = 0; i < MILKY_STARS.length; i++) {
          const ms = MILKY_STARS[i];
          const sx = ms.u * mwW;
          const sy = ms.v * mwH;
          const sz = ms.size * 1.65;
          bc.globalAlpha = ms.a;
          bc.drawImage(starDots[ms.c], sx - sz * 0.5, sy - sz * 0.5, sz, sz);
        }
        bc.restore();
        bc.globalAlpha = 1;
      }
      for (const n of nebulae) {
        if (!n.img) continue;
        const sz = big * n.size;
        const x = (n.cx + Math.sin(tt * n.fx * TAU + n.ph) * n.ax) * W;
        const y = (n.cy + Math.cos(tt * n.fy * TAU + n.ph) * n.ay) * H;
        bc.globalAlpha = n.a;
        bc.drawImage(n.img, x - sz / 2, y - sz / 2, sz, sz);
      }
      bc.globalAlpha = 1;

      // 遥远星团静态星群核心（直接烘焙进 backdropCanvas，零逐帧额外开销）
      const clusterScale = clamp(big / 1280, 0.72, 1.25);
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        if (!cl.core) continue;
        const x = cl.x * W;
        const y = cl.y * H;
        const sz = cl.size * clusterScale;
        bc.globalAlpha = cl.coreA;
        bc.drawImage(cl.core, x - sz * 0.5, y - sz * 0.5, sz, sz);
      }
      bc.globalAlpha = 1;

      for (const gx of GALAXIES) {
        const x = frac(gx.x) * W;
        const y = frac(gx.y) * H;
        const sz = gx.s * 26;
        bc.save();
        bc.translate(x, y);
        bc.rotate(gx.rot);
        bc.scale(1, gx.flat);
        bc.globalAlpha = 0.2;
        bc.drawImage(gx.warm ? glowWarm : glowCool, -sz / 2, -sz / 2, sz, sz);
        bc.globalAlpha = 0.52;
        bc.drawImage(gx.warm ? glowWarm : glowCool, -sz / 6, -sz / 6, sz / 3, sz / 3);
        bc.restore();
      }

      drawConstellationBase(bc, sessions, mode, tier);
      bc.restore();
      backdropValid = true;
      lastBackdropT = tt;
    };

    /**
     * 遥远星团独立脉动滤镜辉光：
     * 仅以加色混合叠加 7 张极小的预烘焙滤镜贴图（运行时 0 滤镜计算），
     * 各自以互不同步的缓慢节律轻微呼吸，为深空增添层次且绝不喧宾夺主。
     */
    const drawClusterGlows = (vr: VR, fullViewport: boolean, offX: number, offY: number, isReduced: boolean) => {
      const minX = fullViewport ? -160 : vr.x - 160;
      const maxX = fullViewport ? W + 160 : vr.x + vr.w + 160;
      const minY = fullViewport ? -160 : vr.y - 160;
      const maxY = fullViewport ? H + 160 : vr.y + vr.h + 160;
      const clusterScale = clamp(Math.max(W, H) / 1280, 0.72, 1.25);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        if (!cl.glow) continue;
        const x = cl.x * W - offX;
        const y = cl.y * H - offY;
        const baseSz = cl.size * clusterScale;
        if (x + baseSz < minX || x - baseSz > maxX || y + baseSz < minY || y - baseSz > maxY) continue;
        const w1 = Math.sin(tt * cl.f1 + cl.ph1);
        const w2 = Math.sin(tt * cl.f2 + cl.ph2);
        const rawPulse = 0.5 + 0.34 * w1 + 0.16 * w2;
        const pulse = isReduced ? 0.5 + (rawPulse - 0.5) * 0.35 : rawPulse;
        const alpha = cl.minA + (cl.maxA - cl.minA) * pulse;
        const sz = baseSz * (1.14 + 0.08 * (pulse - 0.5));
        ctx.globalAlpha = alpha;
        ctx.drawImage(cl.glow, x - sz * 0.5, y - sz * 0.5, sz, sz);
      }
      ctx.restore();
    };

    const drawDust = (vr: VR) => {
      const dustOx = -drift * 0.0075 - par.x * 0.082;
      const dustOy = drift * 0.0016 - par.y * 0.072;
      for (const s of DUST) {
        const x = vr.x + frac(s.x + dustOx) * vr.w;
        const y = vr.y + frac(s.y + dustOy) * vr.h;
        const a = s.a * 0.095 * (0.6 + 0.4 * Math.sin(tt * s.tw * 0.7 + s.ph));
        const gs = s.size * 3.6;
        ctx.globalAlpha = a;
        ctx.drawImage(glowCool, x - gs / 2, y - gs / 2, gs, gs);
      }
      ctx.globalAlpha = 1;
    };

    const ship = { t: 0, on: false, y: 0.3, dir: 1, next: 18 + Math.random() * 20 };
    const syncAmbientOffscreenReport = () => {
      if (!DEBUG) return;
      let count = 0;
      let bytes = 0;
      if (meteorSprites) {
        count += meteorSprites.canvasCount;
        bytes += meteorSprites.bytes;
      }
      if (farShipSprites) {
        count += farShipSprites.canvasCount;
        bytes += farShipSprites.bytes;
      }
      reportOffscreenUsage("ambientRare", count, bytes);
    };

    const spawnAmbientMeteor = (vr: VR, deterministic = false) => {
      for (let i = 0; i < METEOR_POOL_SIZE; i++) {
        const m = meteorPool[i];
        if (!m.active) {
          const ang = deterministic ? 0.48 : 0.35 + Math.random() * 0.35;
          const sp = deterministic ? 245 : 200 + Math.random() * 140;
          m.active = true;
          m.x = vr.x + vr.w * (deterministic ? 0.72 : 0.3 + Math.random() * 0.7);
          m.y = vr.y + vr.h * (deterministic ? 0.22 : Math.random() * 0.45);
          m.vx = -Math.cos(ang) * sp;
          m.vy = Math.sin(ang) * sp;
          m.ang = Math.atan2(m.vy, m.vx);
          m.life = deterministic ? 0.35 : 0;
          m.max = deterministic ? 2.8 : 2.4 + Math.random() * 1.4;
          m.len = deterministic ? 124 : 78 + Math.random() * 92;
          activeMeteorCount++;
          return;
        }
      }
    };

    const disposeFarShipSprites = () => {
      if (farShipSprites) {
        farShipSprites.dispose();
        farShipSprites = null;
        syncAmbientOffscreenReport();
      }
    };

    const drawFarShip = (dt: number, vr: VR, red: boolean, eco: boolean, frozenProg: number | null) => {
      // Respect prefers-reduced-motion: suppress distant drifting ship completely
      if (red) {
        if (ship.on) {
          ship.on = false;
          disposeFarShipSprites();
        }
        return;
      }
      ship.next -= dt;
      if (!ship.on && ship.next <= 0) {
        ship.on = true;
        ship.t = 0;
        ship.y = 0.14 + Math.random() * 0.26;
        ship.dir = Math.random() < 0.5 ? 1 : -1;
      }
      if (!ship.on) {
        disposeFarShipSprites();
        return;
      }
      const dur = 95;
      if (frozenProg === null) {
        ship.t += dt;
      }
      const k = frozenProg !== null ? clamp(frozenProg, 0, 0.999) : ship.t / dur;
      if (k >= 1) {
        ship.on = false;
        ship.next = 70 + Math.random() * 90;
        disposeFarShipSprites();
        return;
      }
      // Asymmetric smooth fade (fade-out >= 1.6x fade-in)
      const fade = smootherstep(0, 0.11, k) * (1 - smootherstep(0.80, 1, k));
      if (fade < 0.01) return;
      const u = Math.min(vr.w * 0.95, vr.h * 1.45);
      const x =
        (ship.dir > 0 ? vr.x + vr.w * (-0.05 + 1.1 * k) : vr.x + vr.w * (1.05 - 1.1 * k)) +
        par.x * 6;
      const y = vr.y + vr.h * ship.y + par.y * 4;
      const drawW = Math.max(42, u * 0.068);
      const drawH = Math.max(12, drawW * 0.28);
      if (!isEventDrawable(fade, x, y, drawW * 0.85, drawH * 0.8, vr)) return;

      if (!farShipSprites) {
        farShipSprites = bakeAmbientFarShipSprites(dpr, eco);
        syncAmbientOffscreenReport();
      }

      // Sub-pixel smooth cruise (no 1px staircase jumping!)
      ctx.save();
      ctx.translate(x, y);
      if (ship.dir < 0) ctx.scale(-1, 1);

      // 1. Whisper-soft ion wake plume behind stern
      const wakeW = drawW * 0.56;
      const wakeH = drawH * 0.46;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.52 * fade;
      ctx.drawImage(pickMip(farShipSprites.wake, wakeW * dpr), -drawW * 0.38 - wakeW, -wakeH * 0.46, wakeW, wakeH);

      // 2. High-DPR mipmapped hull silhouette + warm micro-portholes
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.86 * fade;
      ctx.drawImage(pickMip(farShipSprites.hull, drawW * dpr), -drawW * 0.5, -drawH * 0.5, drawW, drawH);

      // 3. Ultra-subtle dorsal starlight glint + calm >= 2.8s breathing navigation beacons
      const breathe = 0.28 + 0.36 * calmOsc01(real, 2.9, 0.4);
      const glintPhase = calmOsc01(real, 6.4, 1.2);
      const halfL = drawW * 0.42;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade * (0.16 + 0.18 * glintPhase);
      const gSz = 11;
      ctx.drawImage(pickMip(farShipSprites.glint, gSz * dpr), -drawW * 0.08 + glintPhase * drawW * 0.22 - gSz * 0.5, -drawH * 0.26 - gSz * 0.5, gSz, gSz);
      ctx.globalAlpha = fade * breathe;
      ctx.drawImage(glowRed, -halfL - 5, -5, 10, 10);
      ctx.globalAlpha = fade * 0.32;
      ctx.drawImage(glowTeal, halfL - 5, -5, 10, 10);
      ctx.restore();
    };

    const drawMeteors = (dt: number, vr: VR, eco: boolean, frozenProg: number | null) => {
      if (activeMeteorCount <= 0) {
        if (meteorSprites) {
          meteorSprites.dispose();
          meteorSprites = null;
          syncAmbientOffscreenReport();
        }
        return;
      }
      if (!meteorSprites) {
        meteorSprites = bakeAmbientMeteorSprites(dpr, eco);
        syncAmbientOffscreenReport();
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < METEOR_POOL_SIZE; i++) {
        const m = meteorPool[i];
        if (!m.active) continue;
        if (frozenProg === null) {
          m.life += dt;
          if (m.life >= m.max) {
            m.active = false;
            activeMeteorCount--;
            continue;
          }
          m.x += m.vx * dt;
          m.y += m.vy * dt;
        }
        const prog = frozenProg !== null ? clamp(frozenProg, 0.01, 0.99) : m.life / m.max;
        // Asymmetric smooth envelope (longer soft tail fade)
        const env = smootherstep(0, 0.22, prog) * (1 - smootherstep(0.54, 1, prog));
        if (!isEventDrawable(env, m.x, m.y, m.len, m.len, vr)) continue;
        const drawW = m.len * (0.72 + 0.32 * smootherstep(0, 0.35, prog));
        const drawH = 14;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.ang);
        ctx.globalAlpha = env * 0.74;
        ctx.drawImage(pickMip(meteorSprites.trail, drawW * dpr), -drawW + 4, -drawH * 0.5, drawW, drawH);
        const hSz = 14;
        ctx.globalAlpha = env * 0.86;
        ctx.drawImage(pickMip(meteorSprites.head, hSz * dpr), -hSz * 0.5, -hSz * 0.5, hSz, hSz);
        ctx.restore();
      }
      ctx.restore();
    };

    const drawBelt = (vr: VR, amount: number, alpha: number) => {
      if (amount <= 0.001 || alpha <= 0.01) return;
      if (!belt) belt = makeRocks(70, 5, "belt");
      const u = Math.min(vr.w * 0.95, vr.h * 1.45);
      const n = belt.length;
      for (let i = 0; i < n; i++) {
        const lim = amount * n - i;
        if (lim <= 0) break;
        const r = belt[i];
        const x = vr.x - 30 + frac(r.x - real * 0.006 * r.z) * (vr.w + 60);
        const y = vr.y + r.y * vr.h;
        const size = r.size * u * (0.006 + 0.018 * r.z);
        drawRock(ctx, x, y, size, r.rot + real * r.rs, r, alpha * Math.min(1, lim) * (0.55 + 0.45 * r.z));
      }
    };

    const drawBodyAt = (
      dest: Destination,
      x: number,
      y: number,
      r: number,
      alpha: number,
      vr: VR,
      beltRef: number,
      beltScale = 1,
      eco = false,
      red = false
    ) => {
      if (dest.renderKind === "belt") {
        drawBelt(vr, clamp(r / beltRef, 0, 1) * beltScale, alpha);
      } else if (dest.renderKind === "sphere" && dest.solBodyId && dest.solBodyId !== "belt") {
        drawSphere(ctx, dest.solBodyId, x, y, r, tt, alpha, eco);
      } else {
        drawExoticBody(ctx, dest, x, y, r, tt, alpha, eco, red);
      }
    };

    /**
     * Transient Rogue Black Hole Event renderer using strictly pre-baked offscreen sprites:
     * polar jets + streaming jet knots → back Keplerian disks + back embers → event horizon + shimmering photon ring
     * → front Keplerian disks + Doppler beaming → front embers → expanding Einstein & interactive resonance shockwaves.
     * Zero runtime pixel loops, zero ctx.filter, zero per-frame gradient allocations, zero idle cost.
     */
    let bhSpinOuter = 0;
    let bhSpinInner = 0;
    let bhHoverBlend = 0;
    let bhLeanX = 0;
    let bhLeanY = 0;
    let liveBhId = 0;
    let liveBhX = 0;
    let liveBhY = 0;
    let liveBhR = 0;
    let canvasBhHoveredId = 0;
    let suppressNextCanvasClick = false;

    const drawBlackHoleEvent = (
      bh: SampledBlackHoleEvent,
      bhX: number,
      bhY: number,
      vr: VR,
      eco: boolean,
      red: boolean,
      dt: number,
      forceSync = false
    ) => {
      const hoverEase = 1 - Math.exp(-dt * 8.5);
      bhHoverBlend += ((bh.hovered ? 1 : 0) - bhHoverBlend) * hoverEase;
      if (bhHoverBlend < 0.002 && !bh.hovered) bhHoverBlend = 0;
      bhLeanX += ((bh.hovered ? bh.hoverDx : 0) - bhLeanX) * hoverEase;
      bhLeanY += ((bh.hovered ? bh.hoverDy : 0) - bhLeanY) * hoverEase;

      const impulse = bh.capturePulse;
      const hoverScale = 1 + bhHoverBlend * 0.045 + impulse * 0.055;
      const effR = bh.radiusPx * hoverScale;
      const jetDraw = (effR * 5.0) | 0;
      const jetHalf = (jetDraw * 0.5) | 0;

      if (!isEventDrawable(bh.alpha, bhX, bhY, jetHalf, jetHalf, vr)) return;

      const assets = getPrebakedBlackHoleEventAssets(bh.palette, eco);
      if (!assets.ready) {
        if (forceSync) assets.finishSync();
        else assets.stepBake(3.5);
      }
      bhAssetsWereActive = true;

      const baseDraw = effR * 2.55;
      const baseHalf = baseDraw * 0.5;
      const diskDraw = effR * 3.45;
      const diskHalf = diskDraw * 0.5;

      if (!red) {
        const speedBoost = 1 + bhHoverBlend * 0.85 + impulse * 1.3;
        bhSpinOuter = (bhSpinOuter + dt * 0.58 * speedBoost) % TAU;
        bhSpinInner = (bhSpinInner + dt * 1.42 * speedBoost) % TAU;
      }

      const capBoost = 1 + bhHoverBlend * 0.18 + impulse * 0.36;
      const diskFlat = clamp(0.305 + bhLeanY * 0.05, 0.23, 0.38);
      const dynamicTilt = bh.tilt + bhLeanX * 0.14;

      // Sub-pixel smooth translation for drift & gravitational sway
      ctx.save();
      ctx.translate(bhX, bhY);
      ctx.rotate(dynamicTilt);

      // 1. Pre-baked polar plasma jets (calm >= 3.2s breathing cycle)
      const jetPulse = red ? 0.76 : 0.68 + 0.16 * calmOsc01(tt, 3.6, 0.5);
      ctx.globalCompositeOperation = "lighter";
      if (assets.jets) {
        ctx.globalAlpha = Math.min(0.92, bh.alpha * jetPulse * capBoost);
        ctx.drawImage(assets.jets, -jetHalf, -jetHalf, jetDraw, jetDraw);
      }

      // 2. Back & outer Keplerian rotating accretion disks (no ctx.clip needed; base event horizon occludes center)
      if (assets.diskOuter || assets.diskInner) {
        ctx.save();
        ctx.scale(1, diskFlat);
        ctx.rotate(bhSpinOuter);
        if (assets.diskOuter) {
          ctx.globalAlpha = Math.min(0.92, bh.alpha * 0.84 * capBoost);
          ctx.drawImage(assets.diskOuter, -diskHalf, -diskHalf, diskDraw, diskDraw);
        }
        ctx.rotate(bhSpinInner - bhSpinOuter);
        if (assets.diskInner) {
          ctx.globalAlpha = Math.min(0.92, bh.alpha * 0.80 * capBoost);
          ctx.drawImage(assets.diskInner, -diskHalf, -diskHalf, diskDraw, diskDraw);
        }
        ctx.restore();
      }

      // 3. Pre-baked obsidian event horizon + dithered photon ring + chromatic lensed Einstein arches
      if (assets.base) {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = bh.alpha * 0.98;
        ctx.drawImage(assets.base, -baseHalf, -baseHalf, baseDraw, baseDraw);
      }

      // 4. Front Doppler beaming highlight crossing in front of horizon + photon shimmer sprite
      ctx.globalCompositeOperation = "lighter";
      if (assets.doppler) {
        ctx.save();
        ctx.scale(1, diskFlat);
        ctx.globalAlpha = Math.min(0.92, bh.alpha * (0.62 + bhHoverBlend * 0.22 + impulse * 0.28));
        ctx.drawImage(assets.doppler, -diskHalf, -diskHalf, diskDraw, diskDraw);
        ctx.restore();
      }

      if (!red && assets.shimmerRing) {
        const shimSz = baseDraw * 0.56;
        const shimH = shimSz * 0.5;
        ctx.save();
        ctx.rotate(bhSpinInner * 0.92);
        ctx.globalAlpha = Math.min(0.9, bh.alpha * (0.40 + bhHoverBlend * 0.24 + impulse * 0.30));
        ctx.drawImage(assets.shimmerRing, -shimH, -shimH, shimSz, shimSz);
        ctx.restore();
      }

      // 5. 3 phase-staggered concentric refractive space-ripple rings (wormhole / Einstein refraction feel, 0 pixel warps!)
      if (assets.rippleRing) {
        const rippleRate = 0.24 + bhHoverBlend * 0.12;
        for (let k = 0; k < 3; k++) {
          const phase = red ? 0.24 + k * 0.24 : (tt * rippleRate + k / 3) % 1;
          const eased = smootherstep(0, 1, phase);
          const env = Math.sin(phase * Math.PI);
          const alpha = bh.alpha * env * (0.24 + bhHoverBlend * 0.14 + impulse * 0.20);
          if (alpha > 0.01) {
            const rs = effR * (1.48 + eased * 3.1);
            const rh = rs * 0.5;
            ctx.globalAlpha = Math.min(0.85, alpha);
            const ringImg = k === 1 && assets.refractRing ? assets.refractRing : assets.rippleRing;
            ctx.drawImage(ringImg, -rh, -rh, rs, rs);
          }
        }
      }

      // 6. Capture / repeat resonance shockwave ring (reuses pre-baked rippleRing sprite)
      if (assets.rippleRing && bh.captureWave > 0 && bh.captureWave < 1) {
        const cw = bh.captureWave;
        const waveA = bh.alpha * (1 - cw) * (1 - cw) * 0.80;
        if (waveA > 0.01) {
          const ws = effR * (1.6 + cw * 5.2);
          const wh = ws * 0.5;
          ctx.globalAlpha = waveA;
          ctx.drawImage(assets.rippleRing, -wh, -wh, ws, ws);
        }
      } else if (assets.rippleRing && bh.isRepeatPulse && bh.resonanceWave > 0 && bh.resonanceWave < 1) {
        const rw = bh.resonanceWave;
        const waveA = bh.alpha * (1 - rw) * (1 - rw) * 0.74;
        if (waveA > 0.01) {
          const ws = effR * (1.5 + rw * 4.6);
          const wh = ws * 0.5;
          ctx.globalAlpha = waveA;
          ctx.drawImage(assets.rippleRing, -wh, -wh, ws, ws);
        }
      }

      ctx.restore();
    };

    /**
     * Interactive pointer-steered star-streak warp tunnel (Pluto Heliopause & Horizon breaches).
     * Uses precomputed trig tables + strictly 3 batched paths (zero per-streak gradients, zero ctx.filter).
     */
    const drawWarpStreaks = (
      vr: VR,
      warpPhase: number,
      targetSector: SectorId | null,
      warpGate: "heliopause" | "horizon" | null,
      red: boolean,
      dt: number,
      nowMs: number
    ) => {
      const w = Math.sin(clamp(warpPhase, 0, 1) * Math.PI);
      if (w <= 0.01) return;

      const wi = warpInteractRef.current;
      wi.boost *= Math.exp(-dt * 3.8);
      if (wi.boost < 0.005) wi.boost = 0;

      // Pointer-steered vanishing point using existing parallax (0 extra listeners)
      const cx = vr.x + vr.w * (0.5 + (red ? 0 : par.x * 0.14));
      const cy = vr.y + vr.h * (0.45 + (red ? 0 : par.y * 0.11));
      const maxDist = Math.hypot(vr.w, vr.h) * 0.72;
      const boostScale = 1 + wi.boost * 0.42;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      if (red) {
        const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxDist * 0.72);
        const tint = targetSector === "frontier" ? "232,190,126" : "152,216,238";
        flash.addColorStop(0, `rgba(255,248,232,${0.36 * w})`);
        flash.addColorStop(0.5, `rgba(${tint},${0.16 * w})`);
        flash.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = flash;
        ctx.fillRect(vr.x, vr.y, vr.w, vr.h);
        ctx.restore();
        return;
      }

      ctx.lineCap = "round";

      // Pass 1: Cool sapphire / heliopause lavender star streaks (single batched path)
      ctx.strokeStyle =
        targetSector === "frontier"
          ? `rgba(206, 186, 248, ${Math.min(1, (0.68 + wi.boost * 0.2) * w)})`
          : warpGate === "heliopause"
            ? `rgba(168, 220, 255, ${Math.min(1, (0.76 + wi.boost * 0.2) * w)})`
            : `rgba(182, 224, 255, ${Math.min(1, (0.72 + wi.boost * 0.2) * w)})`;
      ctx.lineWidth = (1.1 + w * 0.85) * (1 + wi.boost * 0.2);
      ctx.beginPath();
      for (let i = 0; i < WARP_RAYS.length; i++) {
        const ray = WARP_RAYS[i];
        if (ray.tier !== 0) continue;
        const prog = frac(ray.phase + warpPhase * ray.speed * 2.55);
        const r0 = maxDist * (ray.inner + prog * 0.8);
        const len = maxDist * (0.075 + w * 0.3 * (0.48 + prog)) * boostScale;
        const r1 = r0 + len;
        ctx.moveTo(cx + ray.ca * r0, cy + ray.sa * r0);
        ctx.lineTo(cx + ray.ca * r1, cy + ray.sa * r1);
      }
      ctx.stroke();

      // Pass 2: Warm brass-gold Heliopause plasma streaks (second batched path)
      ctx.strokeStyle = `rgba(248, 214, 152, ${Math.min(1, (0.66 + wi.boost * 0.22) * w)})`;
      ctx.lineWidth = (1.4 + w * 0.95) * (1 + wi.boost * 0.22);
      ctx.beginPath();
      for (let i = 0; i < WARP_RAYS.length; i++) {
        const ray = WARP_RAYS[i];
        if (ray.tier !== 1) continue;
        const prog = frac(ray.phase + warpPhase * ray.speed * 2.25);
        const r0 = maxDist * (ray.inner + prog * 0.74);
        const len = maxDist * (0.07 + w * 0.27 * (0.45 + prog)) * boostScale;
        const r1 = r0 + len;
        ctx.moveTo(cx + ray.ca * r0, cy + ray.sa * r0);
        ctx.lineTo(cx + ray.ca * r1, cy + ray.sa * r1);
      }
      ctx.stroke();

      // Pass 3: Blazing foreground white-core hyper-streaks (third batched path)
      ctx.strokeStyle = `rgba(255, 252, 244, ${Math.min(1, (0.78 + wi.boost * 0.2) * w)})`;
      ctx.lineWidth = (1.75 + w * 1.15) * (1 + wi.boost * 0.25);
      ctx.beginPath();
      for (let i = 0; i < WARP_RAYS.length; i++) {
        const ray = WARP_RAYS[i];
        if (ray.tier !== 2) continue;
        const prog = frac(ray.phase + warpPhase * ray.speed * 3.1);
        const r0 = maxDist * (ray.inner * 0.75 + prog * 0.84);
        const len = maxDist * (0.1 + w * 0.34 * (0.52 + prog)) * boostScale;
        const r1 = r0 + len;
        ctx.moveTo(cx + ray.ca * r0, cy + ray.sa * r0);
        ctx.lineTo(cx + ray.ca * r1, cy + ray.sa * r1);
      }
      ctx.stroke();

      // Pluto Heliopause threshold breach shock-front ring
      if (warpGate === "heliopause" && warpPhase > 0.14 && warpPhase < 0.72) {
        const hp = clamp((warpPhase - 0.14) / 0.58, 0, 1);
        const ringR = maxDist * (0.08 + smooth(hp) * 0.76);
        const ringA = Math.sin(hp * Math.PI) * 0.52;
        ctx.strokeStyle = `rgba(246, 220, 168, ${ringA})`;
        ctx.lineWidth = 2.2 - hp * 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, TAU);
        ctx.stroke();
      }

      // Interactive click-to-pulse harmonic shockwave rings
      for (let i = wi.pulses.length - 1; i >= 0; i--) {
        const p = wi.pulses[i];
        const age = (nowMs - p.startAt) / 780;
        if (age >= 1) {
          wi.pulses.splice(i, 1);
          continue;
        }
        const px = vr.x + vr.w * p.nx;
        const py = vr.y + vr.h * p.ny;
        const pr = maxDist * (0.04 + smooth(age) * 0.56);
        const pa = (1 - age) * (1 - age) * 0.65 * w;
        ctx.strokeStyle = `rgba(210, 236, 255, ${pa})`;
        ctx.lineWidth = 2.1 * (1 - age * 0.65);
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, TAU);
        ctx.stroke();
      }

      // Central peak aperture bloom across sector switch
      if (w > 0.32) {
        const peak = Math.pow((w - 0.32) / 0.68, 1.45);
        const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxDist * (0.46 + peak * 0.3));
        flash.addColorStop(0, `rgba(255, 250, 238, ${0.56 * peak})`);
        flash.addColorStop(0.36, `rgba(226, 206, 168, ${0.24 * peak})`);
        flash.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = flash;
        ctx.fillRect(vr.x, vr.y, vr.w, vr.h);
      }

      ctx.restore();
    };

    const drawGlowDot = (img: HTMLCanvasElement, x: number, y: number, size: number, a: number) => {
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
      ctx.globalAlpha = 1;
    };

    // 空间站静态主体离屏缓存（仅随窗口缩放重建，消除每帧 5 次渐变分配与桁架路径重绘）
    let stCache: {
      key: string;
      ox: number;
      oy: number;
      w: number;
      h: number;
      back: HTMLCanvasElement;
      hub: HTMLCanvasElement;
      hubHalf: number;
      front: HTMLCanvasElement;
      frontW: number;
      frontH: number;
    } | null = null;

    const getStationCache = (u: number) => {
      const key = `${Math.round(u)}:${dpr}`;
      if (stCache && stCache.key === key) return stCache;

      const edge = "rgba(150,178,206,0.2)";
      const tilt = -0.1;
      const ox = u * 0.98;
      const oy = u * 0.04;
      const bw = Math.ceil(u * 1.78);
      const bh = Math.ceil(u * 0.58);

      const back = document.createElement("canvas");
      back.width = Math.max(1, Math.round(bw * dpr));
      back.height = Math.max(1, Math.round(bh * dpr));
      const bg = back.getContext("2d")!;
      bg.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);

      bg.fillStyle = "#10161e";
      bg.fillRect(-0.95 * u, 0.1 * u, 1.7 * u, 0.016 * u);
      bg.fillRect(-0.95 * u, 0.062 * u, 1.7 * u, 0.006 * u);
      bg.strokeStyle = "#1b2531";
      bg.lineWidth = 1;
      bg.beginPath();
      for (let x = -0.95; x < 0.75; x += 0.045) {
        bg.moveTo(x * u, 0.068 * u);
        bg.lineTo((x + 0.0225) * u, 0.1 * u);
        bg.lineTo((x + 0.045) * u, 0.068 * u);
      }
      bg.stroke();
      bg.strokeStyle = edge;
      bg.beginPath();
      bg.moveTo(-0.95 * u, 0.1 * u + 0.5);
      bg.lineTo(0.75 * u, 0.1 * u + 0.5);
      bg.stroke();

      const panel = (px: number, py: number, pw: number, ph: number) => {
        bg.fillStyle = "#132030";
        bg.fillRect(px, py, pw, ph);
        bg.strokeStyle = "rgba(120,160,196,0.16)";
        bg.beginPath();
        for (let i = 1; i < 6; i++) {
          bg.moveTo(px + (pw * i) / 6, py);
          bg.lineTo(px + (pw * i) / 6, py + ph);
        }
        bg.moveTo(px, py + ph / 2);
        bg.lineTo(px + pw, py + ph / 2);
        bg.stroke();
        bg.strokeRect(px, py, pw, ph);
        const g = bg.createLinearGradient(px, py, px + pw, py + ph);
        g.addColorStop(0, "rgba(140,180,220,0.1)");
        g.addColorStop(0.5, "rgba(140,180,220,0)");
        bg.fillStyle = g;
        bg.fillRect(px, py, pw, ph);
      };
      panel(0.3 * u, -0.012 * u, 0.22 * u, 0.066 * u);
      panel(0.55 * u, -0.012 * u, 0.16 * u, 0.066 * u);
      panel(-0.9 * u, -0.012 * u, 0.2 * u, 0.066 * u);
      panel(-0.68 * u, -0.012 * u, 0.14 * u, 0.066 * u);
      bg.strokeStyle = "#1b2531";
      bg.beginPath();
      [0.3, 0.55, -0.9, -0.68].forEach((x) => {
        bg.moveTo((x + 0.05) * u, 0.054 * u);
        bg.lineTo((x + 0.05) * u, 0.1 * u);
      });
      bg.stroke();

      const ringRx = 0.36 * u;
      const ringRy = 0.095 * u;
      bg.save();
      bg.translate(-0.22 * u, 0.108 * u);
      bg.rotate(tilt);
      bg.beginPath();
      bg.ellipse(0, 0, ringRx, ringRy, 0, Math.PI, TAU);
      bg.strokeStyle = "#141c26";
      bg.lineWidth = 0.017 * u;
      bg.stroke();
      bg.strokeStyle = edge;
      bg.lineWidth = 1;
      bg.stroke();
      bg.restore();

      const ax = 0.19 * u;
      bg.fillStyle = "#111820";
      bg.fillRect(ax, 0.116 * u, 0.034 * u, 0.34 * u);
      bg.strokeStyle = edge;
      bg.beginPath();
      bg.moveTo(ax + 0.5, 0.116 * u);
      bg.lineTo(ax + 0.5, 0.456 * u);
      bg.stroke();
      bg.fillStyle = "#18212c";
      bg.beginPath();
      bg.moveTo(ax - 0.03 * u, 0.5 * u);
      bg.lineTo(ax + 0.064 * u, 0.5 * u);
      bg.lineTo(ax + 0.044 * u, 0.44 * u);
      bg.lineTo(ax - 0.01 * u, 0.44 * u);
      bg.closePath();
      bg.fill();

      const hr = 0.105 * u;
      const hubHalf = Math.ceil(hr + 4);
      const hub = document.createElement("canvas");
      hub.width = Math.max(1, Math.round(hubHalf * 2 * dpr));
      hub.height = hub.width;
      const hg2 = hub.getContext("2d")!;
      hg2.setTransform(dpr, 0, 0, dpr, hubHalf * dpr, hubHalf * dpr);
      const hg = hg2.createRadialGradient(-hr * 0.35, -hr * 0.4, hr * 0.1, 0, 0, hr);
      hg.addColorStop(0, "#27323f");
      hg.addColorStop(1, "#0d1218");
      hg2.fillStyle = hg;
      hg2.beginPath();
      hg2.arc(0, 0, hr, 0, TAU);
      hg2.fill();
      hg2.strokeStyle = edge;
      hg2.beginPath();
      hg2.arc(0, 0, hr, Math.PI * 1.05, Math.PI * 1.7);
      hg2.stroke();
      hg2.fillStyle = "rgba(0,0,0,0.25)";
      hg2.fillRect(-hr, -0.004 * u, hr * 2, 0.008 * u);

      const frontW = Math.ceil(ringRx + 0.04 * u);
      const frontH = Math.ceil(ringRy + 0.06 * u);
      const front = document.createElement("canvas");
      front.width = Math.max(1, Math.round(frontW * 2 * dpr));
      front.height = Math.max(1, Math.round(frontH * 2 * dpr));
      const fg = front.getContext("2d")!;
      fg.setTransform(dpr, 0, 0, dpr, frontW * dpr, frontH * dpr);
      fg.rotate(tilt);
      fg.beginPath();
      fg.ellipse(0, 0, ringRx, ringRy, 0, 0, Math.PI);
      fg.strokeStyle = "#141c26";
      fg.lineWidth = 0.017 * u;
      fg.stroke();
      fg.strokeStyle = edge;
      fg.lineWidth = 1;
      fg.stroke();

      stCache = { key, ox, oy, w: bw, h: bh, back, hub, hubHalf, front, frontW, frontH };
      return stCache;
    };

    const drawStation = (vr: VR, a: number, slide: number) => {
      if (a <= 0.01) return;
      const u = Math.min(vr.w * 0.95, vr.h * 1.45);
      const cx = vr.x + vr.w * 0.5 + slide;
      const cy = vr.y + vr.h * 0.3 + Math.sin(real * 0.21) * u * 0.0035;
      const w = real - stationT0;
      const wave = (x: number) => {
        if (w < 0 || w > 4) return 0;
        const order = clamp((x - (cx - 0.95 * u)) / (1.7 * u), 0, 1);
        return Math.max(0, 1 - Math.abs(w * 0.7 - order) * 2.4);
      };
      const st = getStationCache(u);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.drawImage(st.back, cx - st.ox, cy - st.oy, st.w, st.h);

      const hx = cx - 0.22 * u;
      const hy = cy + 0.108 * u;
      const hr = 0.105 * u;
      const ringRx = 0.36 * u;
      const ringRy = 0.095 * u;
      const tilt = -0.1;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const ringPt = (ang: number) => {
        const ex = Math.cos(ang) * ringRx;
        const ey = Math.sin(ang) * ringRy;
        return { x: hx + ex * cosT - ey * sinT, y: hy + ex * sinT + ey * cosT, front: Math.sin(ang) > 0 };
      };
      const lights: Hit[] = [];
      const warmLight = (x: number, y: number, sz: number, base: number, idx: number, push: boolean) => {
        const l = wave(x);
        const flick = base * (0.75 + 0.25 * Math.sin(real * 0.6 + idx * 1.7));
        drawGlowDot(glowWarm, x, y, sz * (3 + l * 2.2), (flick * 0.8 + l * 0.6) * a);
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgba(255,226,180,${clamp(flick + l, 0, 1)})`;
        ctx.beginPath();
        ctx.arc(x, y, sz * 0.38, 0, TAU);
        ctx.fill();
        if (push) lights.push({ kind: "light", idx, x, y, r: Math.max(14, sz * 2.4) });
      };

      ctx.strokeStyle = "#18212c";
      ctx.lineWidth = 0.006 * u;
      for (let i = 0; i < 3; i++) {
        const p = ringPt(real * 0.03 + (i * TAU) / 3);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      const backN = 30;
      for (let i = 0; i < backN; i++) {
        const p = ringPt((i / backN) * TAU + real * 0.04);
        if (!p.front) warmLight(p.x, p.y, 0.006 * u, 0.28, 100 + i, false);
      }
      ctx.globalAlpha = a;
      ctx.drawImage(st.hub, hx - st.hubHalf, hy - st.hubHalf, st.hubHalf * 2, st.hubHalf * 2);
      for (let i = 0; i < 9; i++) {
        const ang = Math.PI * 1.1 + (i / 8) * Math.PI * 0.8;
        warmLight(hx + Math.cos(ang) * hr * 0.62, hy + Math.sin(ang) * hr * 0.62 + hr * 0.5, 0.0085 * u, 0.62, i, true);
      }
      ctx.globalAlpha = a;
      ctx.drawImage(st.front, hx - st.frontW, hy - st.frontH, st.frontW * 2, st.frontH * 2);
      for (let i = 0; i < backN; i++) {
        const p = ringPt((i / backN) * TAU + real * 0.04);
        if (p.front) warmLight(p.x, p.y, 0.008 * u, 0.5, 100 + i, i % 5 === 0);
      }

      const ax = cx + 0.19 * u;
      for (let i = 0; i < 7; i++) {
        const lx = ax + 0.017 * u;
        const ly = cy + 0.15 * u + i * 0.045 * u;
        const l = wave(lx);
        const chase = 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(real * 1.0 - i * 0.7)), 2);
        drawGlowDot(glowTeal, lx, ly, 0.02 * u * (1 + l), (chase * 0.8 + l * 0.5) * a);
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgba(170,236,224,${clamp(chase + l, 0, 1)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 0.0042 * u, 0, TAU);
        ctx.fill();
        lights.push({ kind: "light", idx: 200 + i, x: lx, y: ly, r: Math.max(14, 0.02 * u) });
      }

      const beacon = (x: number, y: number, ph: number, idx: number) => {
        const b = Math.pow(Math.max(0, Math.sin(real * 1.9 + ph)), 6);
        const l = wave(x);
        drawGlowDot(glowRed, x, y, 0.03 * u * (1 + l), (0.12 + b * 0.8 + l * 0.5) * a);
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgba(236,150,128,${clamp(0.3 + b + l, 0, 1)})`;
        ctx.beginPath();
        ctx.arc(x, y, 0.0036 * u, 0, TAU);
        ctx.fill();
        lights.push({ kind: "light", idx, x, y, r: Math.max(14, 0.02 * u) });
      };
      beacon(cx - 0.95 * u, cy + 0.108 * u, 0, 300);
      beacon(cx + 0.75 * u, cy + 0.108 * u, 2.1, 301);
      beacon(hx, hy - hr - 0.004 * u, 4.2, 302);

      ctx.restore();
      if (a > 0.85) {
        for (const l of lights) {
          if (l.x > vr.x && l.x < vr.x + vr.w && l.y > vr.y && l.y < vr.y + vr.h) hits.push(l);
        }
      }
    };

    const drawHero = (vr: VR, a: number) => {
      if (a <= 0.01) return;
      const u = Math.min(vr.w * 0.95, vr.h * 1.45);
      for (let i = 0; i < hero.length; i++) {
        const r = hero[i];
        const [fx, fy] = HERO_POS[i];
        const sp = 0.004 + (i % 3) * 0.0025;
        const x = vr.x - 40 + frac(fx - (real * sp) / 2) * (vr.w + 80);
        const y = vr.y + fy * vr.h + Math.sin(real * 0.2 + i * 2) * 4;
        const size = u * (0.015 + 0.014 * r.size);
        const w = real - rockT0[i];
        const pulse = w >= 0 && w < 3 ? w / 3 : -1;
        const spin = pulse >= 0 ? Math.sin(pulse * Math.PI) * 0.75 : 0;

        // 伴随主小行星缓慢漂浮的微小碎石子
        if (r.chips) {
          for (let c = 0; c < r.chips.length; c++) {
            const ch = r.chips[c];
            const ang = ch.ang + real * ch.spd;
            const cx = x + Math.cos(ang) * size * ch.dist;
            const cy = y + Math.sin(ang) * size * ch.dist * 0.72;
            const cr = Math.max(1.1, size * ch.sz);
            ctx.fillStyle = `rgba(182,174,162,${a * 0.62})`;
            ctx.beginPath();
            ctx.arc(cx, cy, cr, 0, TAU);
            ctx.fill();
            ctx.fillStyle = `rgba(226,218,204,${a * 0.45})`;
            ctx.beginPath();
            ctx.arc(cx - cr * 0.3, cy - cr * 0.3, cr * 0.45, 0, TAU);
            ctx.fill();
          }
        }

        drawRock(ctx, x, y, size, r.rot + real * r.rs + spin, r, a);

        // 精细断续轨道测绘角标（替代生硬整圆）
        const brR = size * 1.58;
        const brAlpha = a * (0.06 + 0.055 * Math.sin(real * 0.7 + i));
        const brRot = real * 0.06 * (i % 2 === 0 ? 1 : -1) + i;
        ctx.strokeStyle = `rgba(226,212,186,${brAlpha})`;
        ctx.lineWidth = 0.9;
        for (let q = 0; q < 4; q++) {
          const a0 = brRot + q * (Math.PI / 2) - 0.24;
          ctx.beginPath();
          ctx.arc(x, y, brR, a0, a0 + 0.48);
          ctx.stroke();
        }

        if (pulse >= 0) {
          const ease = 1 - (1 - pulse) * (1 - pulse);
          ctx.strokeStyle = `rgba(236,218,184,${(1 - pulse) * 0.52 * a})`;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(x, y, size * (1.25 + ease * 3.1), 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = `rgba(166,204,232,${(1 - pulse) * 0.28 * a})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.arc(x, y, size * (1.1 + ease * 1.9), 0, TAU);
          ctx.stroke();
        }
        if (a > 0.85 && x > vr.x && x < vr.x + vr.w) hits.push({ kind: "rock", idx: i, x, y, r: Math.max(18, size * 2.2) });
      }
    };

    /* ---------- 主循环 ---------- */
    const frame = (now: number) => {
      if (hidden) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
      const live = voyage.getLive();
      const sv = getSave();
      const isTransitioning = activeWinProps.size > 0 || now - lastVrChange < 220;
      const dtRaw = (now - last) / 1000;
      const bhRawEarly = !live.warping ? getActiveBlackHoleEvent() : null;
      const rareKindEarly = !live.warping ? getActiveRareCanvasEventKind() : null;
      const isCalmIdle =
        !isTransitioning &&
        !live.warping &&
        !bhRawEarly &&
        !rareKindEarly &&
        live.phase === "idle" &&
        !activePulse &&
        hoverFade < 0.01 &&
        Math.abs(par.tx - par.x) < 0.018 &&
        Math.abs(par.ty - par.y) < 0.018;
      // Keep calm frame pacing (~27fps) during rare events so planet QS is never degraded
      const minFrameDt = DEBUG_UNTHROTTLED
        ? 0
        : isTransitioning || live.warping
          ? 0.016
          : isCalmIdle
            ? sv.ecoSky
              ? 0.058
              : 0.048
            : bhRawEarly || rareKindEarly
              ? sv.ecoSky
                ? 0.044
                : 0.036
              : 0.03;
      if (dtRaw < minFrameDt) return;
      last = now;
      const tFrame0 = DEBUG ? performance.now() : 0;
      let debugEventMs = 0;
      let debugCanvasEventId: string | null = null;
      const dt = capFrameDt(dtRaw);
      const { reduced: red } = propsRef.current;
      const speed = red ? 0.3 : 1;
      real += dt * speed;
      tt += dt * speed;
      if (!W || !H) return;

      if (sv.ecoSky !== lastEcoSky) {
        lastEcoSky = sv.ecoSky;
        resizeCanvas();
      }
      if (bgBuildStep < totalBgSteps) buildNextBgLayer();
      if (isTransitioning) updateVr();

      const vr = cachedVr;
      const origin = getDestination(sv.currentDestId);
      const targetId = resolveTargetDestId(
        sv.currentDestId,
        sv.plannedDestId,
        sv.unlockedSectors,
        sv.frontierCount
      );
      const target = getDestination(targetId);

      if (prevPhase === "focus" && live.phase === "rest") {
        const p = flightPos(vr, 1);
        oFrom = { x: p.x, y: p.y, r: flightR(vr, origin.scale, 1) };
      }
      if (live.phase === "focus") oFrom = recede(vr, origin.dockScale, live.sp);
      prevPhase = live.phase;

      const dTarget = live.phase === "focus" ? 0 : 1;
      d += (dTarget - d) * (1 - Math.exp(-dt / 1.6));
      if (Math.abs(dTarget - d) < 0.002) d = dTarget;
      const e = smooth(d);

      drift += dt * speed * lerp(1, 0.4, e);
      const scrollDecay = Math.exp(-dt * 1.15);
      par.sx *= scrollDecay;
      par.sy *= scrollDecay;
      if (Math.abs(par.sx) < 0.0005) par.sx = 0;
      if (Math.abs(par.sy) < 0.0005) par.sy = 0;
      const targetPx = red ? 0 : clamp(par.tx + par.sx, -1.25, 1.25);
      const targetPy = red ? 0 : clamp(par.ty + par.sy + par.scrollBaseY * 0.65, -1.25, 1.25);
      const parEase = 1 - Math.exp(-dt * 2.4);
      par.x += (targetPx - par.x) * parEase;
      par.y += (targetPy - par.y) * parEase;

      hits = [];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const clipped = !isTransitioning && vr.w > 0 && vr.h > 0 && (vr.w < W || vr.h < H);
      if (clipped) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(vr.x, vr.y, vr.w, vr.h);
        ctx.clip();
      }

      const activeSector: SectorId = live.phase === "focus" ? target.sector : origin.sector;

      // 检测星图进度、显示模式或所在星域变化（零每帧分配）
      if (
        sv.sessions !== lastChartSessions ||
        sv.starChartMode !== lastChartMode ||
        sv.focusHistory !== lastChartHistRef ||
        sv.today.sessions !== lastChartTodaySessions ||
        activeSector !== lastSector
      ) {
        lastChartSessions = sv.sessions;
        lastChartMode = sv.starChartMode;
        lastChartHistRef = sv.focusHistory;
        lastChartTodaySessions = sv.today.sessions;
        lastSector = activeSector;
        cachedResonanceTier = getConsistencyStats(sv.focusHistory, sv.today.date, sv.today.sessions).resonanceTier;
        backdropValid = false;
      }

      // 接收外部星图定位 / 新星座点亮脉冲请求
      const extPulse = externalPulseRef.current;
      if (extPulse && extPulse.key !== lastHandledPulseKey) {
        lastHandledPulseKey = extPulse.key;
        activePulse = {
          idx: extPulse.idx,
          t0: real,
          dur: extPulse.celebration ? 4.2 : 2.4,
          celebration: extPulse.celebration,
        };
      }
      if (activePulse && real - activePulse.t0 >= activePulse.dur) {
        activePulse = null;
      }

      if (!backdropValid || Math.abs(tt - lastBackdropT) >= (sv.ecoSky ? 3.5 : 2.0)) {
        renderBackdrop(sv.sessions, sv.starChartMode, cachedResonanceTier, activeSector);
      }
      const offPxX = clamp(Math.round(par.x * W * 0.009 * dpr), -backdropPadPx, backdropPadPx);
      const offPxY = clamp(Math.round(par.y * H * 0.009 * dpr), -backdropPadPx, backdropPadPx);
      lastBackdropOffX = offPxX / dpr;
      lastBackdropOffY = offPxY / dpr;
      if (clipped) {
        const dx = Math.max(0, Math.floor(vr.x * dpr));
        const dy = Math.max(0, Math.floor(vr.y * dpr));
        const dw = Math.min(canvas.width - dx, Math.ceil(vr.w * dpr));
        const dh = Math.min(canvas.height - dy, Math.ceil(vr.h * dpr));
        if (dw > 0 && dh > 0) {
          const sx = clamp(dx + backdropPadPx + offPxX, 0, backdropCanvas.width - dw);
          const sy = clamp(dy + backdropPadPx + offPxY, 0, backdropCanvas.height - dh);
          ctx.drawImage(backdropCanvas, sx, sy, dw, dh, dx / dpr, dy / dpr, dw / dpr, dh / dpr);
        }
      } else {
        const sx = clamp(backdropPadPx + offPxX, 0, backdropCanvas.width - canvas.width);
        const sy = clamp(backdropPadPx + offPxY, 0, backdropCanvas.height - canvas.height);
        ctx.drawImage(backdropCanvas, sx, sy, canvas.width, canvas.height, 0, 0, W, H);
      }

      // 遥远星团微弱独立脉动辉光（与背景视差严格对齐，位于前景星辰与星图高亮之后）
      drawClusterGlows(vr, !clipped, lastBackdropOffX, lastBackdropOffY, red);

      // 交互态单星座高亮（仅在悬停/选中/脉冲时绘制，稳态 0 开销；位于行星与空间站之后，保持深空纵深）
      const selId = propsRef.current.selectedConstellationId;
      const selectedIdx = selId ? CONSTELLATIONS.findIndex((c) => c.id === selId) : -1;
      if (hoveredChartIdx >= 0) {
        lastDrawnHoverIdx = hoveredChartIdx;
        hoverFade = Math.min(1, hoverFade + dt * 6.5);
      } else if (hoverFade > 0) {
        hoverFade = Math.max(0, hoverFade - dt * 5.2);
        if (hoverFade === 0) lastDrawnHoverIdx = -1;
      }

      const pulseIdx = activePulse ? activePulse.idx : -1;
      const pulseElapsed = activePulse ? real - activePulse.t0 : null;
      const pulseDur = activePulse ? activePulse.dur : 2.4;
      const pulseCel = activePulse ? activePulse.celebration : false;

      if (selectedIdx >= 0) {
        const isSamePulse = pulseIdx === selectedIdx;
        drawConstellationHighlight(
          selectedIdx,
          1,
          isSamePulse ? pulseElapsed : null,
          pulseDur,
          isSamePulse && pulseCel,
          sv.sessions,
          cachedResonanceTier,
          lastBackdropOffX,
          lastBackdropOffY
        );
      }
      if (lastDrawnHoverIdx >= 0 && lastDrawnHoverIdx !== selectedIdx && hoverFade > 0.01) {
        const isSamePulse = pulseIdx === lastDrawnHoverIdx;
        drawConstellationHighlight(
          lastDrawnHoverIdx,
          hoverFade,
          isSamePulse ? pulseElapsed : null,
          pulseDur,
          isSamePulse && pulseCel,
          sv.sessions,
          cachedResonanceTier,
          lastBackdropOffX,
          lastBackdropOffY
        );
      }
      if (pulseIdx >= 0 && pulseIdx !== selectedIdx && pulseIdx !== lastDrawnHoverIdx) {
        const env = pulseElapsed !== null ? Math.sin(clamp(pulseElapsed / pulseDur, 0, 1) * Math.PI) : 0;
        drawConstellationHighlight(
          pulseIdx,
          env * 0.9,
          pulseElapsed,
          pulseDur,
          pulseCel,
          sv.sessions,
          cachedResonanceTier,
          lastBackdropOffX,
          lastBackdropOffY
        );
      }

      // Sample rare pre-baked Black Hole event (zero allocation: mutates sampledBh in place)
      const frozenProg = DEBUG ? getDebugFrozenProgress() : null;
      const tBh0 = DEBUG ? performance.now() : 0;
      const hasBh =
        bhRawEarly !== null &&
        sampleBlackHoleEventStateInto(bhRawEarly, now, red, sampledBh, frozenProg);
      const bhState = hasBh ? sampledBh : null;
      const bhX = hasBh ? vr.x + vr.w * sampledBh.nx + par.x * 11 : 0;
      const bhY = hasBh ? vr.y + vr.h * sampledBh.ny + par.y * 8 : 0;
      if (DEBUG && hasBh) debugEventMs += performance.now() - tBh0;

      // Refresh zero-allocation star perturbation descriptor from any active Canvas rare event
      if (!live.warping && getActiveRareCanvasEventKind() !== null) {
        getRareStarPerturb(rareStarPerturb);
      } else {
        rareStarPerturb.active = false;
      }

      drawStars(vr, !clipped, bhState, bhX, bhY);
      if (hasBh && bhRawEarly) {
        liveBhId = bhRawEarly.id;
        liveBhX = bhX;
        liveBhY = bhY;
        liveBhR = sampledBh.radiusPx;
        const tBhDraw0 = DEBUG ? performance.now() : 0;
        drawBlackHoleEvent(sampledBh, bhX, bhY, vr, sv.ecoSky, red, dt, frozenProg !== null);
        if (DEBUG) {
          debugEventMs += performance.now() - tBhDraw0;
          debugCanvasEventId = "singularity_lens";
        }
      } else {
        liveBhId = 0;
        if (bhHoverBlend > 0) {
          bhHoverBlend = 0;
          bhLeanX = 0;
          bhLeanY = 0;
        }
        // Release Black Hole offscreen canvases immediately when idle (returns 1.3-2.6MB to 0)
        if (!bhRawEarly && bhAssetsWereActive) {
          bhAssetsWereActive = false;
          disposeBlackHoleEventAssets();
        }
      }

      // Unified Canvas 2D Rare Cosmic Event update + draw (bolide, aurora, convoy, pulsar, supernova, eclipse)
      if (!live.warping && getActiveRareCanvasEventKind() !== null) {
        const tRare0 = DEBUG ? performance.now() : 0;
        updateRareCanvasEvent(dt, now, red, frozenProg);
        const curKind = getActiveRareCanvasEventKind();
        if (curKind) {
          drawRareCanvasEvent(ctx, vr, par.x, par.y, sv.ecoSky, red, now, dpr, frozenProg !== null);
          if (DEBUG) {
            debugEventMs += performance.now() - tRare0;
            debugCanvasEventId = curKind;
          }
        }
      }

      drawDust(vr);
      const tShip0 = DEBUG ? performance.now() : 0;
      drawFarShip(dt, vr, red, sv.ecoSky, DEBUG && ship.on ? frozenProg : null);
      if (DEBUG && ship.on) {
        debugEventMs += performance.now() - tShip0;
        if (!debugCanvasEventId) debugCanvasEventId = "ambient_far_ship";
      }

      if (!red) {
        nextMeteor -= dt;
        if (nextMeteor <= 0 || (DEBUG && debugMeteorKeepAlive && activeMeteorCount === 0)) {
          nextMeteor = debugSuppressAmbient ? 99999 : (live.phase === "focus" ? 16 : 11) + Math.random() * 24;
          spawnAmbientMeteor(vr, DEBUG && debugMeteorKeepAlive);
        }
      } else if (activeMeteorCount > 0) {
        for (let i = 0; i < METEOR_POOL_SIZE; i++) meteorPool[i].active = false;
        activeMeteorCount = 0;
      }
      const hadMeteors = DEBUG && activeMeteorCount > 0;
      const tMet0 = hadMeteors ? performance.now() : 0;
      drawMeteors(dt, vr, sv.ecoSky, DEBUG && activeMeteorCount > 0 ? frozenProg : null);
      if (hadMeteors) {
        debugEventMs += performance.now() - tMet0;
        if (!debugCanvasEventId) debugCanvasEventId = "ambient_meteor";
      }

      let bloomAnchorX = vr.x + vr.w * 0.74;
      let bloomAnchorY = vr.y + vr.h * 0.78;
      let bloomRadius = Math.min(vr.w, vr.h) * 0.42;

      const TRAVEL_BELT_SCALE = 0.2;
      const warpVis = live.warping ? 1 - Math.sin(clamp(live.warpPhase, 0, 1) * Math.PI) * 0.92 : 1;
      const tAlpha = (1 - e) * warpVis;
      let targetPos = { x: bloomAnchorX, y: bloomAnchorY };
      let targetR = 0;
      if (tAlpha > 0.02) {
        const p = live.phase === "focus" ? live.legP : sv.legFrac;
        targetPos = flightPos(vr, p);
        targetR = flightR(vr, target.scale, p);
        drawBodyAt(target, targetPos.x, targetPos.y, targetR, tAlpha, vr, maxR(vr, target.scale), TRAVEL_BELT_SCALE, sv.ecoSky, red);
      }
      {
        const B = dockPos(vr);
        const dr = dockR(vr, origin.dockScale);
        const x = lerp(oFrom.x, B.x, e);
        const y = lerp(oFrom.y, B.y, e);
        const r = lerp(oFrom.r, dr, e);
        if (r > 0.5 && warpVis > 0.02) {
          drawBodyAt(origin, x, y, r, warpVis, vr, dr, lerp(TRAVEL_BELT_SCALE, 1, e), sv.ecoSky, red);
        }
        // Blend planetary bloom anchor seamlessly between docked origin & approaching target
        const focusMix = tAlpha > 0.02 && targetR > 4 ? clamp(1 - e, 0, 1) : 0;
        bloomAnchorX = lerp(x, targetPos.x, focusMix);
        bloomAnchorY = lerp(y, targetPos.y, focusMix);
        bloomRadius = lerp(Math.max(dr * 0.55, r), Math.max(dr * 0.45, targetR), focusMix);
      }

      // Low-cost CSS background-position parallax layer for planetary blooms (dirty-checked, 2px quantized; 0 idle DOM writes)
      const bloomEl = bloomRef.current;
      if (bloomEl && W > 0 && H > 0) {
        const px = red ? 0 : par.x;
        const py = red ? 0 : par.y;

        // Plane 1: Planetary atmospheric corona bloom (follows planet + medium depth parallax: -24px / -18px)
        const b1w = W * 0.46;
        const b1h = H * 0.58;
        const p1x = Math.round((bloomAnchorX - bloomRadius * 0.18 - b1w * 0.5 - px * 24) * 0.5) * 2;
        const p1y = Math.round((bloomAnchorY - bloomRadius * 0.16 - b1h * 0.5 - py * 18) * 0.5) * 2;

        // Plane 2: Near-plane viewport-glass optical counter-flare (counter-parallax: +48px / +32px)
        const b2w = W * 0.28;
        const b2h = H * 0.22;
        const mirrorX = vr.x + vr.w - clamp(bloomAnchorX - vr.x, 0, vr.w) * 0.82;
        const mirrorY = vr.y + vr.h * 0.24;
        const p2x = Math.round((mirrorX - b2w * 0.5 + px * 48) * 0.5) * 2;
        const p2y = Math.round((mirrorY - b2h * 0.5 + py * 32) * 0.5) * 2;

        const nextPos = `${p1x}px ${p1y}px, ${p2x}px ${p2y}px`;
        if (nextPos !== lastBloomBgPos) {
          lastBloomBgPos = nextPos;
          bloomEl.style.backgroundPosition = nextPos;
        }
        const nextOpacity = (clamp(warpVis, 0, 1) * (sv.ecoSky ? 0.72 : 1)).toFixed(2);
        if (nextOpacity !== lastBloomOpacity) {
          lastBloomOpacity = nextOpacity;
          bloomEl.style.opacity = nextOpacity;
        }
      }

      const slide = -(1 - e) * vr.w * 0.55;
      drawStation(vr, e * warpVis, slide);
      drawHero(vr, e * warpVis);
      if (live.warping) {
        drawWarpStreaks(vr, live.warpPhase, live.warpTargetSector, live.warpGate, red, dt, now);
      }
      hitEnabled = live.phase !== "focus" && !live.warping && e > 0.85;

      // 悬停星座时的轻声标注（位于前景之上以保持清晰，勿扰模式隐藏）
      if (lastDrawnHoverIdx >= 0 && lastDrawnHoverIdx !== selectedIdx && hoverFade > 0.02 && !propsRef.current.dnd) {
        drawConstellationLabel(lastDrawnHoverIdx, hoverFade, sv.sessions, vr, lastBackdropOffX, lastBackdropOffY);
      }

      if (vgGrad) {
        ctx.fillStyle = vgGrad;
        if (clipped) ctx.fillRect(vr.x, vr.y, vr.w, vr.h);
        else ctx.fillRect(0, 0, W, H);
      }
      if (clipped) ctx.restore();
      if (DEBUG) {
        recordDebugFrame(performance.now() - tFrame0, debugEventMs, debugCanvasEventId);
      }
    };

    const onVis = () => {
      hidden = document.hidden;
      const visNow = performance.now();
      setActiveBlackHoleHidden(hidden, visNow);
      setRareCanvasEventHidden(hidden, visNow);
      if (!hidden && !raf) {
        last = visNow;
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    if (!hidden) raf = requestAnimationFrame(frame);

    /* ---------- 指针 ---------- */
    const findHit = (px: number, py: number) => {
      if (!hitEnabled) return null;
      let best: Hit | null = null;
      let bd = Infinity;
      for (const h of hits) {
        const dd = Math.hypot(h.x - px, h.y - py);
        if (dd <= h.r && dd < bd) {
          best = h;
          bd = dd;
        }
      }
      return best;
    };

    const findConstellationHit = (px: number, py: number): number => {
      if (propsRef.current.dnd || !chartLayout.length) return -1;
      const vr = cachedVr;
      if (px < vr.x || px > vr.x + vr.w || py < vr.y || py > vr.y + vr.h) return -1;
      const sx = px + lastBackdropOffX;
      const sy = py + lastBackdropOffY;
      let bestIdx = -1;
      let bestScore = Infinity;

      for (let i = 0; i < chartLayout.length; i++) {
        const item = chartLayout[i];
        if (sx < item.minX || sx > item.maxX || sy < item.minY || sy > item.maxY) continue;

        let localMinSq = Infinity;
        for (let si = 0; si < item.stars.length; si++) {
          const st = item.stars[si];
          const dx = sx - st.x;
          const dy = sy - st.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < localMinSq) localMinSq = dSq;
        }
        // 星点附近 24px 直接命中
        if (localMinSq <= 24 * 24 && localMinSq < bestScore) {
          bestScore = localMinSq;
          bestIdx = i;
          continue;
        }
        // 连线附近 14px 命中
        for (let ei = 0; ei < item.edges.length; ei++) {
          const e = item.edges[ei];
          const dSq = distToSegSq(sx, sy, e.x1, e.y1, e.x2, e.y2);
          if (dSq <= 14 * 14 && dSq < bestScore) {
            bestScore = dSq;
            bestIdx = i;
          }
        }
      }
      return bestIdx;
    };

    const onMove = (ev: PointerEvent) => {
      par.tx = clamp((ev.clientX / Math.max(1, W) - 0.5) * 2, -1, 1);
      par.ty = clamp((ev.clientY / Math.max(1, H) - 0.5) * 2, -1, 1);

      if (ev.target !== canvas) {
        hoveredChartIdx = -1;
        if (canvasBhHoveredId) {
          canvasBhHoveredId = 0;
        }
        if (hoverHit) {
          hoverHit = false;
          canvas.style.cursor = "default";
        }
        return;
      }

      if (liveBhId > 0) {
        const bhHit = hitTestBlackHoleEvent(ev.clientX, ev.clientY, liveBhX, liveBhY, liveBhR);
        if (bhHit.hit) {
          hoveredChartIdx = -1;
          canvasBhHoveredId = liveBhId;
          setActiveBlackHoleHover(liveBhId, true, bhHit.normDx, bhHit.normDy);
          if (!hoverHit) {
            hoverHit = true;
            canvas.style.cursor = "pointer";
          }
          return;
        }
      }
      if (canvasBhHoveredId) {
        setActiveBlackHoleHover(canvasBhHoveredId, false);
        canvasBhHoveredId = 0;
      }

      const activeRareId = getActiveRareCanvasEventId();
      if (activeRareId > 0 && hitTestRareCanvasEvent(ev.clientX, ev.clientY)) {
        hoveredChartIdx = -1;
        canvasRareHoveredId = activeRareId;
        setRareCanvasEventHover(activeRareId, true);
        if (!hoverHit) {
          hoverHit = true;
          canvas.style.cursor = "pointer";
        }
        return;
      }
      if (canvasRareHoveredId) {
        setRareCanvasEventHover(canvasRareHoveredId, false);
        canvasRareHoveredId = 0;
      }

      const h = findHit(ev.clientX, ev.clientY);
      if (h) {
        hoveredChartIdx = -1;
        if (!hoverHit) {
          hoverHit = true;
          canvas.style.cursor = "pointer";
        }
        return;
      }

      const cIdx = findConstellationHit(ev.clientX, ev.clientY);
      hoveredChartIdx = cIdx;
      const over = cIdx >= 0;
      if (over !== hoverHit) {
        hoverHit = over;
        canvas.style.cursor = over ? "pointer" : "default";
      }
    };
    const onLeave = () => {
      par.tx = 0;
      par.ty = 0;
      hoveredChartIdx = -1;
      if (canvasBhHoveredId) {
        setActiveBlackHoleHover(canvasBhHoveredId, false);
        canvasBhHoveredId = 0;
      }
      if (canvasRareHoveredId) {
        setRareCanvasEventHover(canvasRareHoveredId, false);
        canvasRareHoveredId = 0;
      }
    };
    const onWheel = (ev: WheelEvent) => {
      const scale = ev.deltaMode === 1 ? 24 : ev.deltaMode === 2 ? Math.max(200, H) : 1;
      par.sx = clamp(par.sx + (ev.deltaX * scale) / 900, -0.85, 0.85);
      par.sy = clamp(par.sy + (ev.deltaY * scale) / 900, -0.85, 0.85);
    };
    const onScroll = (ev: Event) => {
      const target = ev.target;
      if (target === document || target === window || target === document.documentElement || target === document.body) {
        const doc = document.documentElement;
        const maxY = doc.scrollHeight - window.innerHeight;
        par.scrollBaseY = maxY > 16 ? (window.scrollY / maxY - 0.5) * 1.2 : clamp(window.scrollY / Math.max(300, H), -0.6, 0.6);
      } else if (target instanceof HTMLElement) {
        const maxY = target.scrollHeight - target.clientHeight;
        if (maxY > 16) {
          par.scrollBaseY = (target.scrollTop / maxY - 0.5) * 1.1;
        }
      }
    };
    const onPointerDownCanvas = (ev: PointerEvent) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      if (liveBhId > 0) {
        const bhHit = hitTestBlackHoleEvent(ev.clientX, ev.clientY, liveBhX, liveBhY, liveBhR);
        if (bhHit.hit && triggerActiveBlackHoleInteraction(liveBhId, ev.clientX, ev.clientY)) {
          suppressNextCanvasClick = true;
          return;
        }
      }
      if (triggerRareCanvasEventInteraction(ev.clientX, ev.clientY)) {
        suppressNextCanvasClick = true;
      }
    };
    const onClick = (ev: MouseEvent) => {
      if (suppressNextCanvasClick) {
        suppressNextCanvasClick = false;
        return;
      }
      if (liveBhId > 0) {
        const bhHit = hitTestBlackHoleEvent(ev.clientX, ev.clientY, liveBhX, liveBhY, liveBhR);
        if (bhHit.hit && triggerActiveBlackHoleInteraction(liveBhId, ev.clientX, ev.clientY)) {
          return;
        }
      }
      if (triggerRareCanvasEventInteraction(ev.clientX, ev.clientY)) {
        return;
      }

      const h = findHit(ev.clientX, ev.clientY);
      if (h) {
        if (h.kind === "rock") {
          rockT0[h.idx] = real;
          propsRef.current.onPoke("rock");
        } else {
          stationT0 = real;
          propsRef.current.onPoke("station");
        }
        return;
      }

      const cIdx = findConstellationHit(ev.clientX, ev.clientY);
      if (cIdx >= 0) {
        activePulse = { idx: cIdx, t0: real, dur: 2.4, celebration: false };
        propsRef.current.onSelectConstellation(CONSTELLATIONS[cIdx].id);
      } else if (propsRef.current.selectedConstellationId) {
        propsRef.current.onSelectConstellation(null);
      }
    };
    let debugSuppressAmbient = false;
    let debugMeteorKeepAlive = false;
    const CANVAS_ONLY_DEBUG_EVENTS: ReadonlySet<string> = new Set([
      "supernova_remnant",
      "eclipse_transit",
    ]);
    const onDebugCanvasEvent = (ev: Event) => {
      if (!DEBUG) return;
      const detail = (ev as CustomEvent<{ id?: string; continuous?: boolean }>).detail;
      const id = detail?.id;
      debugSuppressAmbient = true;
      debugMeteorKeepAlive = false;
      for (let i = 0; i < METEOR_POOL_SIZE; i++) meteorPool[i].active = false;
      activeMeteorCount = 0;
      ship.on = false;
      ship.next = 99999;
      nextMeteor = 99999;
      if (id === "clear" || id === "ambient_meteor" || id === "ambient_far_ship") {
        setActiveRareCanvasEvent(null);
      }
      if (id === "ambient_meteor") {
        debugMeteorKeepAlive = !!detail?.continuous || getDebugContinuous();
        spawnAmbientMeteor(cachedVr, true);
      } else if (id === "ambient_far_ship") {
        ship.on = true;
        ship.t = 22;
        ship.y = 0.28;
        ship.dir = 1;
      } else if (id && CANVAS_ONLY_DEBUG_EVENTS.has(id)) {
        const spec = createDefaultSpecForKind(++rareNextDebugId, id as CanvasRareEventKind);
        spec.startX = 0.56;
        spec.startY = 0.21;
        spec.endX = 0.56;
        spec.endY = 0.21;
        spec.scale = 1.08;
        setActiveRareCanvasEvent(spec, {
          nowMs: performance.now(),
          hidden: document.hidden,
          onComplete: () => {
            if (DEBUG && getDebugContinuous()) {
              window.dispatchEvent(
                new CustomEvent("dsf:debug-event", { detail: { id, continuous: true } })
              );
            }
          },
        });
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    canvas.addEventListener("pointerdown", onPointerDownCanvas);
    canvas.addEventListener("click", onClick);
    if (DEBUG) {
      window.addEventListener("dsf:debug-event", onDebugCanvasEvent);
      registerCanvasBenchRunner((id: string) => {
        const N = 300;
        const times = new Float64Array(N);
        const vr = cachedVr;
        const sv = getSave();
        const red = propsRef.current.reduced;
        const dtSim = 0.033;
        const tTotal0 = performance.now();
        if (id === "singularity_lens") {
          const bhRaw = getActiveBlackHoleEvent();
          if (!bhRaw) return null;
          for (let i = 0; i < N; i++) {
            const simNow = bhRaw.startAt + ((i / N) * 0.7 + 0.15) * bhRaw.durMs;
            const t0 = performance.now();
            if (sampleBlackHoleEventStateInto(bhRaw, simNow, red, sampledBh, null)) {
              const bx = vr.x + vr.w * sampledBh.nx;
              const by = vr.y + vr.h * sampledBh.ny;
              drawBlackHoleEvent(sampledBh, bx, by, vr, sv.ecoSky, red, dtSim);
            }
            times[i] = performance.now() - t0;
          }
        } else if (id === "ambient_meteor") {
          for (let i = 0; i < N; i++) {
            if (activeMeteorCount === 0) spawnAmbientMeteor(vr, true);
            const t0 = performance.now();
            drawMeteors(dtSim, vr, sv.ecoSky, null);
            times[i] = performance.now() - t0;
          }
        } else if (id === "ambient_far_ship") {
          ship.on = true;
          ship.t = 20;
          ship.y = 0.28;
          ship.dir = 1;
          for (let i = 0; i < N; i++) {
            if (!ship.on) {
              ship.on = true;
              ship.t = 15;
            }
            const t0 = performance.now();
            drawFarShip(dtSim, vr, red, sv.ecoSky, null);
            times[i] = performance.now() - t0;
          }
        } else if (
          id === "splitting_bolide" ||
          id === "aurora_curtain" ||
          id === "freighter_convoy" ||
          id === "resonant_pulsar" ||
          id === "supernova_remnant" ||
          id === "eclipse_transit"
        ) {
          if (getActiveRareCanvasEventKind() !== id) {
            const spec = createDefaultSpecForKind(++rareNextDebugId, id);
            setActiveRareCanvasEvent(spec, { nowMs: performance.now(), hidden: false });
          }
          const baseNow = performance.now();
          for (let i = 0; i < N; i++) {
            const prog = 0.12 + (i / N) * 0.74;
            const t0 = performance.now();
            updateRareCanvasEvent(dtSim, baseNow + i * 33, red, prog);
            drawRareCanvasEvent(ctx, vr, par.x, par.y, sv.ecoSky, red, baseNow + i * 33, dpr, false);
            times[i] = performance.now() - t0;
          }
        } else {
          return null;
        }
        const totalMs = performance.now() - tTotal0;
        let sum = 0;
        let max = 0;
        for (let i = 0; i < N; i++) {
          sum += times[i];
          if (times[i] > max) max = times[i];
        }
        times.sort();
        return {
          event: id,
          frames: N,
          avgMs: Number((sum / N).toFixed(4)),
          p95Ms: Number(times[Math.floor(N * 0.95)].toFixed(4)),
          maxMs: Number(max.toFixed(4)),
          totalMs: Number(totalMs.toFixed(2)),
        };
      });
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll, true);
      canvas.removeEventListener("pointerdown", onPointerDownCanvas);
      canvas.removeEventListener("click", onClick);
      if (DEBUG) {
        window.removeEventListener("dsf:debug-event", onDebugCanvasEvent);
        registerCanvasBenchRunner(null);
      }
      disposeBlackHoleEventAssets();
      setActiveRareCanvasEvent(null);
      if (meteorSprites) {
        meteorSprites.dispose();
        meteorSprites = null;
      }
      if (farShipSprites) {
        farShipSprites.dispose();
        farShipSprites = null;
      }
      syncAmbientOffscreenReport();
      if (winEl) {
        winEl.removeEventListener("transitionrun", onTransStart);
        winEl.removeEventListener("transitionstart", onTransStart);
        winEl.removeEventListener("transitionend", onTransEnd);
        winEl.removeEventListener("transitioncancel", onTransEnd);
      }
    };
  }, [windowRef]);

  const showPlutoThreshold =
    started && !dnd && !warping && phase !== "focus" && currentDestId === "pluto";
  const isFirstBreach = !unlockedSectors.includes("expanse");
  const warpDurMs = reduced ? 1150 : warpGate ? 3600 : 2100;
  const warpDestLabel =
    warpTargetSector === "frontier"
      ? UI[lang].sectorNames.frontier
      : warpTargetSector === "expanse"
        ? UI[lang].sectorNames.expanse
        : UI[lang].sectorNames.sol;
  const ringCircumference = 2 * Math.PI * 11;

  return (
    <div className="absolute inset-0">
      <canvas ref={ref} className="absolute inset-0 block h-full w-full" aria-hidden="true" />
      <div ref={bloomRef} className="planet-bloom-parallax" aria-hidden="true" />

      {/* Interactive Pluto Heliopause Threshold Trigger (mounted ONLY when docked at Pluto) */}
      {showPlutoThreshold && (
        <div className="pointer-events-none absolute inset-x-0 top-[68px] z-20 flex justify-center px-4">
          <button
            type="button"
            className="warp-threshold-btn"
            onPointerDown={onThresholdPointerDown}
            onPointerUp={onThresholdPointerUp}
            onPointerLeave={clearHold}
            onPointerCancel={clearHold}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                firePlutoWarp();
              }
            }}
            aria-label={
              lang === "zh"
                ? "穿越冥王星日球层阈值 · 启动星际跃迁"
                : "Cross Pluto Heliopause Threshold · Engage Interstellar Warp"
            }
          >
            <svg width="26" height="26" viewBox="0 0 26 26" className="warp-threshold-ring shrink-0" aria-hidden="true">
              <circle cx="13" cy="13" r="11" fill="none" stroke="rgba(232,198,138,0.22)" strokeWidth="1.5" />
              <circle
                cx="13"
                cy="13"
                r="11"
                fill="none"
                stroke="#f6d89e"
                strokeWidth="1.8"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringCircumference * (1 - Math.max(0.18, holdCharge))}
                strokeLinecap="round"
                className="warp-threshold-progress"
              />
              <circle cx="13" cy="13" r="2.6" fill="#f6d89e" />
            </svg>
            <span className="flex flex-col items-start text-left leading-tight">
              <span className="font-mono-tech text-[9px] tracking-[0.22em] text-[#d9b67e]/85 uppercase">
                {lang === "zh"
                  ? isFirstBreach
                    ? "冥王星日球层阈值 · 已就绪"
                    : "日球层跃迁门"
                  : isFirstBreach
                    ? "PLUTO HELIOPAUSE THRESHOLD · READY"
                    : "HELIOPAUSE WARP GATE"}
              </span>
              <span className="text-[11.5px] font-medium tracking-[0.06em] text-[#f5ebd8]">
                {lang === "zh" ? "点击或长按穿越星际 → 近星域" : "Click or Hold to Warp → Local Expanse"}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Interactive Star-Streak Warp-Jump Transition Overlay (mounted ONLY during active warp) */}
      {warping && (
        <div
          className="warp-active-overlay z-20"
          role="status"
          aria-live="polite"
          onPointerDown={onWarpOverlayPointerDown}
          style={{ "--warp-dur": `${warpDurMs}ms` } as CSSProperties}
        >
          <div className="pointer-events-none flex flex-col items-center gap-2 text-center">
            <span className="font-mono-tech text-[10px] tracking-[0.34em] text-[#f2d399]/90 uppercase">
              {warpGate === "heliopause"
                ? lang === "zh"
                  ? "日球层跃迁 · 穿越冥王星边界"
                  : "HELIOPAUSE BREACH · CROSSING PLUTO THRESHOLD"
                : warpGate === "horizon"
                  ? lang === "zh"
                    ? "事件视界跃迁 · 进入深空边疆"
                    : "EVENT HORIZON BREACH · DEEP FRONTIER"
                  : lang === "zh"
                    ? "星际曲速跃迁"
                    : "INTERSTELLAR WARP TRANSIT"}
            </span>
            <span className="font-editorial text-[20px] tracking-[0.14em] text-[#f5efe2]">
              {warpDestLabel}
            </span>
            <div className="warp-telemetry-bar" aria-hidden="true">
              <div className="warp-telemetry-fill" />
            </div>
          </div>

          {!reduced && (
            <span className="pointer-events-none font-mono-tech text-[9.5px] tracking-[0.24em] text-[#c8daf0]/72 uppercase">
              {lang === "zh"
                ? "移动指针偏转星轨 · 点击释放跃迁脉冲"
                : "MOVE TO STEER STAR STREAKS · CLICK TO PULSE"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

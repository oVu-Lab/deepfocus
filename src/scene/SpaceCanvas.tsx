import { useEffect, useRef } from "react";
import { BODIES, originIdx, targetIdx } from "../data/bodies";
import {
  CONSTELLATIONS,
  getConsistencyStats,
  getConstellationProgress,
  type StarChartMode,
} from "../data/constellations";
import { getSave } from "../game/save";
import { voyage } from "../game/voyage";
import { UI } from "../i18n";
import { drawRock, drawSphere, makeRocks, rng } from "./bodyDraw";

const TAU = Math.PI * 2;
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
  reduced: boolean;
  dnd: boolean;
  selectedConstellationId: string | null;
  pulseConstellation: ConstellationPulseReq | null;
  onPoke: (kind: "rock" | "station") => void;
  onSelectConstellation: (id: string | null) => void;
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

const STAR_SOLID = ["rgb(186,208,255)", "rgb(226,236,255)", "rgb(255,238,212)", "rgb(255,196,158)"];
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
  for (let i = 0; i < 700; i++) {
    const x = 192 + (R() - 0.5) * 300;
    const y = 192 + (R() - 0.5) * 300;
    g.fillStyle = `rgba(${Math.min(255, color[0] + 80)},${Math.min(255, color[1] + 80)},${Math.min(255, color[2] + 80)},${0.05 + R() * 0.12})`;
    g.fillRect(x, y, 1, 1);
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
  for (let i = 0; i < 420; i++) {
    const t = R();
    const x = w * (0.03 + 0.94 * t);
    const core = 1 - Math.abs(t - 0.5) * 1.4;
    const spread = h * (0.1 + 0.2 * core);
    const y = h / 2 + (R() + R() + R() - 1.5) * spread * 1.4;
    const r = 16 + R() * 60;
    const warm = R() < 0.5 * core + 0.1;
    const col = warm ? "206,182,156" : "128,156,208";
    const a = (0.01 + R() * 0.03) * (0.4 + core);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 3200; i++) {
    const t = R();
    const core = 1 - Math.abs(t - 0.5) * 1.5;
    const x = w * (0.03 + 0.94 * t);
    const y = h / 2 + (R() + R() + R() - 1.5) * h * 0.2 * (0.5 + core);
    g.fillStyle = `rgba(${R() < 0.3 ? "255,232,205" : "205,222,255"},${0.18 + R() * 0.5})`;
    g.fillRect(x, y, R() < 0.12 ? 1.6 : 1, R() < 0.12 ? 1.6 : 1);
  }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 70; i++) {
    const t = 0.08 + R() * 0.84;
    const x = w * t;
    const y = h / 2 + (R() - 0.5) * h * 0.2 + Math.sin(t * 9) * h * 0.04;
    const rx = 18 + R() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, `rgba(0,0,0,${0.12 + R() * 0.2})`);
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

function makeStarDot(c: [number, number, number]): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 12;
  const g = cv.getContext("2d")!;
  g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
  g.beginPath();
  g.arc(6, 6, 4.5, 0, TAU);
  g.fill();
  return cv;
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
  reduced,
  dnd,
  selectedConstellationId,
  pulseConstellation,
  onPoke,
  onSelectConstellation,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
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
      let colorA = -1;
      let colorB = -1;
      for (let i = 0; i < farN; i++) {
        const s = FAR[i];
        const x = s.x * W;
        const y = s.y * H;
        if ((i & 1) === 0) {
          if (s.c !== colorA) {
            colorA = s.c;
            farCtxA.fillStyle = STAR_SOLID[colorA];
          }
          farCtxA.globalAlpha = s.a;
          farCtxA.fillRect(x, y, s.size, s.size);
        } else {
          if (s.c !== colorB) {
            colorB = s.c;
            farCtxB.fillStyle = STAR_SOLID[colorB];
          }
          farCtxB.globalAlpha = s.a;
          farCtxB.fillRect(x, y, s.size, s.size);
        }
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
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5);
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

    const glowCool = makeGlow([205, 224, 255]);
    const glowWarm = makeGlow([255, 214, 160]);
    const glowTeal = makeGlow([130, 212, 200]);
    const glowRed = makeGlow([226, 132, 112]);
    const starDots = STAR_RGB_TUPLE.map(makeStarDot);

    // 延后分帧构建银河与 5 层星云离屏贴图，避免首屏挂载卡顿
    let milky: HTMLCanvasElement | null = null;
    const nebulae: (typeof NEBULA_SPECS[number] & { img: HTMLCanvasElement | null })[] = NEBULA_SPECS.map((s) => ({ ...s, img: null }));
    let bgBuildStep = 0;
    const buildNextBgLayer = () => {
      if (bgBuildStep === 0) {
        milky = makeMilkyWay();
      } else if (bgBuildStep <= nebulae.length) {
        const n = nebulae[bgBuildStep - 1];
        n.img = makeNebula(n.col, n.seed);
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
    const meteors: { x: number; y: number; vx: number; vy: number; life: number; max: number; len: number }[] = [];
    let nextMeteor = 7 + Math.random() * 9;
    let stationT0 = -999;
    const rockT0 = HERO_POS.map(() => -999);
    let hits: Hit[] = [];
    let hitEnabled = false;
    let hoverHit = false;

    // 星座星图缓存状态（零每帧额外绘制开销；仅在 sessions/mode/focusHistory 变化时随背景重绘一次）
    let lastChartSessions = -1;
    let lastChartMode: StarChartMode | "" = "";
    let lastChartHistRef: Record<string, number> | null = null;
    let lastChartTodaySessions = -1;
    let cachedResonanceTier: 0 | 1 | 2 | 3 = 0;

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

    const drawStars = (vr: VR, fullViewport: boolean) => {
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

      // MID：使用预渲染圆点贴图替代 320 次 arc/fill 路径重建
      const midOx = -drift * 0.0011 - par.x * 0.03;
      const midOy = drift * 0.000275 - par.y * 0.03;
      for (let i = 0; i < MID.length; i++) {
        const s = MID[i];
        const x = frac(s.x + midOx) * W;
        const y = frac(s.y + midOy) * H;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        ctx.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(tt * s.tw + s.ph));
        const dsz = s.size * 1.6;
        ctx.drawImage(starDots[s.c], x - dsz * 0.5, y - dsz * 0.5, dsz, dsz);
      }

      // NEAR：光晕 + 核心 + 十字星芒
      const nearOx = -drift * 0.0026 - par.x * 0.052;
      const nearOy = drift * 0.00065 - par.y * 0.048;
      for (let i = 0; i < NEAR.length; i++) {
        const s = NEAR[i];
        const x = frac(s.x + nearOx) * W;
        const y = frac(s.y + nearOy) * H;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        const a = s.a * (0.7 + 0.3 * Math.sin(tt * s.tw + s.ph));
        ctx.globalAlpha = a * 0.55;
        const gs = s.size * 9;
        ctx.drawImage(s.warm ? glowWarm : glowCool, x - gs / 2, y - gs / 2, gs, gs);
        ctx.globalAlpha = Math.min(1, a * 1.2);
        const dsz = s.size * 1.35;
        ctx.drawImage(starDots[s.c], x - dsz * 0.5, y - dsz * 0.5, dsz, dsz);
        if (s.size > 2.1) {
          const L = s.size * 6.5;
          ctx.globalAlpha = a * 0.4;
          ctx.strokeStyle = STAR_SOLID[s.c];
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(x - L, y);
          ctx.lineTo(x + L, y);
          ctx.moveTo(x, y - L * 0.8);
          ctx.lineTo(x, y + L * 0.8);
          ctx.stroke();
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

            const dotSz = 1.9 + s.mag * 2.1;
            bc.globalAlpha = clamp(0.64 + s.mag * 0.34, 0, 0.98);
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
            const dotSz = 1.25 + s.mag * 1.1;
            bc.globalAlpha = prog.state === "kindling" ? 0.22 + s.mag * 0.16 : 0.15 + s.mag * 0.14;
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

        const dotSz = (isLit ? 2.4 : 1.7) + s.mag * 2.1 + ripple * 0.8;
        ctx.globalAlpha = clamp((isLit ? 0.82 : 0.42) * strength + ripple * 0.4, 0, 1);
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

    const renderBackdrop = (sessions: number, mode: StarChartMode, tier: 0 | 1 | 2 | 3) => {
      const bc = backdropCtx;
      bc.save();
      bc.setTransform(dpr, 0, 0, dpr, backdropPadPx, backdropPadPx);
      bc.fillStyle = bgGrad ?? "#05070b";
      bc.fillRect(-BACKDROP_PAD, -BACKDROP_PAD, W + BACKDROP_PAD * 2, H + BACKDROP_PAD * 2);

      const big = Math.max(W, H);
      if (milky) {
        const mwW = big * 1.75;
        const mwH = mwW * 0.3;
        bc.save();
        bc.translate(W * 0.52 + Math.sin(tt / 190) * W * 0.012, H * 0.4);
        bc.rotate(-0.44 + Math.sin(tt / 260) * 0.012);
        bc.globalCompositeOperation = "lighter";
        bc.globalAlpha = 0.9;
        bc.drawImage(milky, -mwW / 2, -mwH / 2, mwW, mwH);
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

      for (const gx of GALAXIES) {
        const x = frac(gx.x) * W;
        const y = frac(gx.y) * H;
        const sz = gx.s * 26;
        bc.save();
        bc.translate(x, y);
        bc.rotate(gx.rot);
        bc.scale(1, gx.flat);
        bc.globalAlpha = 0.22;
        bc.drawImage(gx.warm ? glowWarm : glowCool, -sz / 2, -sz / 2, sz, sz);
        bc.globalAlpha = 0.5;
        bc.drawImage(gx.warm ? glowWarm : glowCool, -sz / 6, -sz / 6, sz / 3, sz / 3);
        bc.restore();
      }

      drawConstellationBase(bc, sessions, mode, tier);
      bc.restore();
      backdropValid = true;
      lastBackdropT = tt;
    };

    const drawDust = (vr: VR) => {
      const dustOx = -drift * 0.0075 - par.x * 0.082;
      const dustOy = drift * 0.0016 - par.y * 0.072;
      for (const s of DUST) {
        const x = vr.x + frac(s.x + dustOx) * vr.w;
        const y = vr.y + frac(s.y + dustOy) * vr.h;
        const a = s.a * 0.16 * (0.6 + 0.4 * Math.sin(tt * s.tw * 0.7 + s.ph));
        const gs = s.size * 5;
        ctx.globalAlpha = a;
        ctx.drawImage(glowCool, x - gs / 2, y - gs / 2, gs, gs);
      }
      ctx.globalAlpha = 1;
    };

    const ship = { t: 0, on: false, y: 0.3, dir: 1, next: 18 + Math.random() * 20 };
    const drawFarShip = (dt: number, vr: VR) => {
      ship.next -= dt;
      if (!ship.on && ship.next <= 0) {
        ship.on = true;
        ship.t = 0;
        ship.y = 0.14 + Math.random() * 0.26;
        ship.dir = Math.random() < 0.5 ? 1 : -1;
      }
      if (!ship.on) return;
      ship.t += dt;
      const dur = 95;
      const k = ship.t / dur;
      if (k >= 1) {
        ship.on = false;
        ship.next = 70 + Math.random() * 90;
        return;
      }
      const u = Math.min(vr.w * 0.95, vr.h * 1.45);
      const fade = Math.min(1, k * 8, (1 - k) * 8);
      const x = ship.dir > 0 ? vr.x + vr.w * (-0.05 + 1.1 * k) : vr.x + vr.w * (1.05 - 1.1 * k);
      const y = vr.y + vr.h * ship.y;
      const L = u * 0.05;
      const H2 = u * 0.006;
      ctx.save();
      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = "#0d131a";
      ctx.fillRect(x - L / 2, y - H2 / 2, L, H2);
      ctx.fillRect(x - L * 0.2, y - H2 * 1.6, L * 0.22, H2 * 1.2);
      ctx.fillStyle = "rgba(150,178,206,0.16)";
      ctx.fillRect(x - L / 2, y - H2 / 2, L, 0.8);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = `rgba(255,222,176,${0.35 + 0.3 * Math.sin(real * 0.5 + i * 2.1)})`;
        ctx.fillRect(x - L * 0.38 + i * L * 0.12, y - 0.4, 1.4, 1.2);
      }
      const blink = Math.pow(Math.max(0, Math.sin(real * 2.2)), 4);
      drawGlowDot(glowRed, x - (L / 2) * ship.dir, y, 12, 0.2 + 0.7 * blink);
      drawGlowDot(glowTeal, x + (L / 2) * ship.dir, y, 10, 0.35);
      ctx.restore();
    };

    const drawMeteors = (dt: number) => {
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.life += dt;
        if (m.life >= m.max) {
          meteors.splice(i, 1);
          continue;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const env = Math.sin((m.life / m.max) * Math.PI);
        const sp = Math.hypot(m.vx, m.vy);
        const tx = m.x - (m.vx / sp) * m.len;
        const ty = m.y - (m.vy / sp) * m.len;
        const g = ctx.createLinearGradient(tx, ty, m.x, m.y);
        g.addColorStop(0, "rgba(210,225,255,0)");
        g.addColorStop(1, `rgba(225,236,255,${0.7 * env})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
      }
    };

    const drawBelt = (vr: VR, amount: number, alpha: number) => {
      if (amount <= 0.01 || alpha <= 0.01) return;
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

    const drawBodyAt = (idx: number, x: number, y: number, r: number, alpha: number, vr: VR, beltRef: number) => {
      const b = BODIES[idx];
      if (b.id === "belt") drawBelt(vr, clamp(r / beltRef, 0, 1), alpha);
      else drawSphere(ctx, b.id, x, y, r, tt, alpha);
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
      const isTransitioning = activeWinProps.size > 0 || now - lastVrChange < 220;
      const dtRaw = (now - last) / 1000;
      if (!isTransitioning && dtRaw < 0.03) return;
      last = now;
      const dt = Math.min(dtRaw, 0.1);
      const { reduced: red } = propsRef.current;
      const speed = red ? 0.3 : 1;
      real += dt * speed;
      tt += dt * speed;
      if (!W || !H) return;

      if (bgBuildStep <= nebulae.length) buildNextBgLayer();
      if (isTransitioning) updateVr();

      const live = voyage.getLive();
      const vr = cachedVr;
      const sv = getSave();
      const origin = BODIES[originIdx(sv.arrived)];
      const target = BODIES[targetIdx(sv.arrived)];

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

      // 检测星图进度或显示模式变化（3 次原始值/引用比较，零分配）
      if (
        sv.sessions !== lastChartSessions ||
        sv.starChartMode !== lastChartMode ||
        sv.focusHistory !== lastChartHistRef ||
        sv.today.sessions !== lastChartTodaySessions
      ) {
        lastChartSessions = sv.sessions;
        lastChartMode = sv.starChartMode;
        lastChartHistRef = sv.focusHistory;
        lastChartTodaySessions = sv.today.sessions;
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

      if (!backdropValid || Math.abs(tt - lastBackdropT) >= 2.0) {
        renderBackdrop(sv.sessions, sv.starChartMode, cachedResonanceTier);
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

      drawStars(vr, !clipped);
      drawDust(vr);
      drawFarShip(dt, vr);

      if (!red) {
        nextMeteor -= dt;
        if (nextMeteor <= 0) {
          nextMeteor = (live.phase === "focus" ? 16 : 11) + Math.random() * 24;
          const ang = 0.35 + Math.random() * 0.35;
          const sp = 200 + Math.random() * 140;
          meteors.push({
            x: vr.x + vr.w * (0.3 + Math.random() * 0.7),
            y: vr.y + vr.h * Math.random() * 0.45,
            vx: -Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            life: 0,
            max: 2.4 + Math.random() * 1.4,
            len: 70 + Math.random() * 90,
          });
        }
      }
      drawMeteors(dt);

      const tAlpha = 1 - e;
      if (tAlpha > 0.02) {
        const p = live.phase === "focus" ? live.legP : sv.legFrac;
        const pos = flightPos(vr, p);
        const r = flightR(vr, target.scale, p);
        drawBodyAt(targetIdx(sv.arrived), pos.x, pos.y, r, tAlpha, vr, maxR(vr, target.scale));
      }
      {
        const B = dockPos(vr);
        const dr = dockR(vr, origin.dockScale);
        const x = lerp(oFrom.x, B.x, e);
        const y = lerp(oFrom.y, B.y, e);
        const r = lerp(oFrom.r, dr, e);
        if (r > 0.5) drawBodyAt(originIdx(sv.arrived), x, y, r, 1, vr, dr);
      }

      const slide = -(1 - e) * vr.w * 0.55;
      drawStation(vr, e, slide);
      drawHero(vr, e);
      hitEnabled = live.phase !== "focus" && e > 0.85;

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
    };

    const onVis = () => {
      hidden = document.hidden;
      if (!hidden && !raf) {
        last = performance.now();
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
        if (hoverHit) {
          hoverHit = false;
          canvas.style.cursor = "default";
        }
        return;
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
    const onClick = (ev: MouseEvent) => {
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
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    canvas.addEventListener("click", onClick);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll, true);
      canvas.removeEventListener("click", onClick);
      if (winEl) {
        winEl.removeEventListener("transitionrun", onTransStart);
        winEl.removeEventListener("transitionstart", onTransStart);
        winEl.removeEventListener("transitionend", onTransEnd);
        winEl.removeEventListener("transitioncancel", onTransEnd);
      }
    };
  }, [windowRef]);

  return <canvas ref={ref} className="absolute inset-0 block h-full w-full" aria-hidden="true" />;
}

import type { Destination } from "../data/destinations";
import { rng } from "./bodyDraw";
import { reportOffscreenUsage } from "./perfDebug";
import { bakeDitheredRadialCanvas } from "./rareEventsNoise";

const TAU = Math.PI * 2;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

interface ExoticSpritePack {
  key: string;
  size: number;
  base: HTMLCanvasElement;
  layerA?: HTMLCanvasElement;
  layerB?: HTMLCanvasElement;
  meta?: {
    ringW?: number;
    ringH?: number;
    ringPlanetPx?: number;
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

function lighten(rgb: readonly [number, number, number], t: number): [number, number, number] {
  return mixRgb(rgb, [255, 250, 244], clamp(t, 0, 1));
}

function darken(rgb: readonly [number, number, number], t: number): [number, number, number] {
  return mixRgb(rgb, [8, 12, 26], clamp(t, 0, 1));
}

/**
 * Draws a tapered, painterly Bezier ribbon (thick in the center, tapering smoothly to fine needles at both tips).
 * Used for trade-wind clouds, twilight mist streams, and atmospheric eddies — crisp and silky, zero blur filter.
 */
function drawTaperedArcRibbon(
  g: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  halfWidth: number,
  fill: string | CanvasGradient,
  steps = 28
) {
  const topX: number[] = [];
  const topY: number[] = [];
  const botX: number[] = [];
  const botY: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const it = 1 - t;
    const px = it * it * x0 + 2 * it * t * cx + t * t * x1;
    const py = it * it * y0 + 2 * it * t * cy + t * t * y1;

    // Tangent vector
    const tx = 2 * it * (cx - x0) + 2 * t * (x1 - cx);
    const ty = 2 * it * (cy - y0) + 2 * t * (y1 - cy);
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    // Smooth sinusoidal taper at both ends
    const w = halfWidth * Math.pow(Math.sin(Math.PI * t), 0.78);
    topX.push(px + nx * w);
    topY.push(py + ny * w);
    botX.push(px - nx * w);
    botY.push(py - ny * w);
  }

  g.beginPath();
  g.moveTo(topX[0], topY[0]);
  for (let i = 1; i <= steps; i++) g.lineTo(topX[i], topY[i]);
  for (let i = steps; i >= 0; i--) g.lineTo(botX[i], botY[i]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/**
 * Draws a tapered cubic Bezier S-curve ribbon (ideal for the Eternal Dusk twilight meridian mist).
 */
function drawTaperedCubicRibbon(
  g: CanvasRenderingContext2D,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  halfWidth: number,
  fill: string | CanvasGradient,
  steps = 44,
  endMinRatio = 0.35
) {
  const topX: number[] = [];
  const topY: number[] = [];
  const botX: number[] = [];
  const botY: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const it = 1 - t;
    const px =
      it * it * it * p0[0] +
      3 * it * it * t * p1[0] +
      3 * it * t * t * p2[0] +
      t * t * t * p3[0];
    const py =
      it * it * it * p0[1] +
      3 * it * it * t * p1[1] +
      3 * it * t * t * p2[1] +
      t * t * t * p3[1];

    const tx =
      3 * it * it * (p1[0] - p0[0]) +
      6 * it * t * (p2[0] - p1[0]) +
      3 * t * t * (p3[0] - p2[0]);
    const ty =
      3 * it * it * (p1[1] - p0[1]) +
      6 * it * t * (p2[1] - p1[1]) +
      3 * t * t * (p3[1] - p2[1]);
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    const swell = endMinRatio + (1 - endMinRatio) * Math.sin(Math.PI * t);
    const w = halfWidth * swell;
    topX.push(px + nx * w);
    topY.push(py + ny * w);
    botX.push(px - nx * w);
    botY.push(py - ny * w);
  }

  g.beginPath();
  g.moveTo(topX[0], topY[0]);
  for (let i = 1; i <= steps; i++) g.lineTo(topX[i], topY[i]);
  for (let i = steps; i >= 0; i--) g.lineTo(botX[i], botY[i]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/**
 * Draws a crisp 4-point celestial diamond sparkle (zero blur filter).
 */
function drawTinySparkle(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: readonly [number, number, number],
  alpha: number
) {
  g.save();
  g.translate(x, y);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, radius * 1.45);
  halo.addColorStop(0, rgba(lighten(color, 0.72), alpha * 0.9));
  halo.addColorStop(0.35, rgba(color, alpha * 0.35));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(0, 0, radius * 1.45, 0, TAU);
  g.fill();

  const w = Math.max(0.65, radius * 0.14);
  g.fillStyle = rgba([255, 252, 246], alpha * 0.95);
  g.beginPath();
  g.moveTo(0, -radius);
  g.quadraticCurveTo(w, -w, radius, 0);
  g.quadraticCurveTo(w, w, 0, radius);
  g.quadraticCurveTo(-w, w, -radius, 0);
  g.quadraticCurveTo(-w, -w, 0, -radius);
  g.closePath();
  g.fill();
  g.restore();
}

/* ======================================================================
 * 1. EXOPLANET (Proxima b & Deep Frontier Worlds)
 *    Elevated Postcard Painterly Edition:
 *    Luminous coral-peach sunlit dome → radiant cerulean twilight sea belt
 *    → velvety midnight indigo nightside, layered sculpted plateaus, silky
 *    S-curve twilight mist meridian, tapered trade-wind clouds, polar frost,
 *    and subtle golden Terminator Ring Port outpost lights.
 *    Bakes in < 4ms on CPU, 2 drawImage blits per frame on GPU.
 * ====================================================================== */
function bakeExoPlanet(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 448 : 640;
  const c = size * 0.5;
  const pR = size * 0.482;
  const R = rng(dest.seed + 313);
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;

  // Harmonious twilight-world palette anchored directly on the gorgeous Proxima b postcard
  const isProxima = dest.id === "exo_proxima";
  const isWarm = isProxima || rim[0] > rim[2] + 24;

  const sunlitCore: [number, number, number] = isProxima
    ? [255, 234, 210]
    : lighten(rim, 0.68);
  const sunlitMid: readonly [number, number, number] = isProxima
    ? [238, 128, 114]
    : rim;
  const sunlitDeep: [number, number, number] = isProxima
    ? [206, 90, 92]
    : mixRgb(rim, glow, 0.45);
  const duskSeaBright: [number, number, number] = isProxima
    ? [92, 198, 222]
    : isWarm
      ? [82, 188, 214]
      : lighten(mixRgb(glow, [94, 206, 228], 0.55), 0.16);
  const duskSeaDeep: [number, number, number] = isProxima
    ? [38, 124, 158]
    : isWarm
      ? [36, 116, 152]
      : darken(mixRgb(glow, [44, 118, 166], 0.5), 0.25);
  const nightMid: [number, number, number] = [18, 30, 56];
  const nightDeep: [number, number, number] = [7, 11, 22];
  const rimHighlight: [number, number, number] = isProxima
    ? [255, 222, 198]
    : lighten(rim, 0.58);

  // Subtle seed variation for Frontier worlds while keeping Proxima b iconic
  const meridianOffset = isProxima ? 0.08 : (R() - 0.5) * 0.14;
  const meridianSway = isProxima ? 0.11 : 0.09 + R() * 0.06;
  const tiltSeed = isProxima ? -0.06 : (R() - 0.5) * 0.24;

  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);

  // Clip strictly to the planetary disc
  g.beginPath();
  g.arc(0, 0, pR, 0, TAU);
  g.clip();

  // 1. Luminous 6-stop velvety off-center radial base (directly elevating the postcard gradient)
  const fx = -pR * 0.36;
  const fy = -pR * 0.18;
  const baseGrad = g.createRadialGradient(fx, fy, pR * 0.04, -pR * 0.08, -pR * 0.02, pR * 1.38);
  baseGrad.addColorStop(0.0, rgba(sunlitCore, 1));
  baseGrad.addColorStop(0.16, rgba(lighten(sunlitMid, 0.34), 1));
  baseGrad.addColorStop(0.38, rgba(sunlitMid, 1));
  baseGrad.addColorStop(0.54, rgba(mixRgb(sunlitDeep, duskSeaBright, 0.28), 1));
  baseGrad.addColorStop(0.68, rgba(duskSeaBright, 1));
  baseGrad.addColorStop(0.80, rgba(duskSeaDeep, 1));
  baseGrad.addColorStop(0.90, rgba(nightMid, 1));
  baseGrad.addColorStop(1.0, rgba(nightDeep, 1));
  g.fillStyle = baseGrad;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // 2. Radiant sunlit bloom wash (gives that warm velvet inner glow of the postcard)
  const sunWash = g.createRadialGradient(fx * 1.06, fy * 1.06, 0, fx * 0.72, fy * 0.72, pR * 0.74);
  sunWash.addColorStop(0, rgba([255, 244, 228], 0.42));
  sunWash.addColorStop(0.35, rgba(sunlitCore, 0.18));
  sunWash.addColorStop(0.75, rgba(sunlitMid, 0.05));
  sunWash.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = sunWash;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // 3. Painterly sculpted continental plateaus on the sunlit hemisphere (smooth curved silhouettes — ZERO ugly noise!)
  g.save();
  g.rotate(tiltSeed);
  const plateauSpecs: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    rot: number;
    warmth: number;
    alpha: number;
  }[] = isProxima
    ? [
        { cx: -0.44, cy: -0.26, rx: 0.36, ry: 0.22, rot: -0.28, warmth: 0.25, alpha: 0.24 },
        { cx: -0.58, cy: 0.24, rx: 0.34, ry: 0.24, rot: 0.34, warmth: -0.15, alpha: 0.26 },
        { cx: -0.18, cy: 0.34, rx: 0.28, ry: 0.16, rot: -0.18, warmth: -0.22, alpha: 0.2 },
        { cx: -0.26, cy: -0.52, rx: 0.26, ry: 0.14, rot: 0.22, warmth: 0.12, alpha: 0.18 },
        { cx: -0.72, cy: -0.02, rx: 0.22, ry: 0.3, rot: -0.1, warmth: 0.3, alpha: 0.2 },
      ]
    : Array.from({ length: 5 }, (_, i) => ({
        cx: -0.68 + i * 0.14 + (R() - 0.5) * 0.12,
        cy: (R() - 0.5) * 0.85,
        rx: 0.22 + R() * 0.16,
        ry: 0.13 + R() * 0.12,
        rot: (R() - 0.5) * 0.8,
        warmth: (R() - 0.5) * 0.5,
        alpha: 0.18 + R() * 0.1,
      }));

  for (const pl of plateauSpecs) {
    g.save();
    g.translate(pl.cx * pR, pl.cy * pR);
    g.rotate(pl.rot);
    const rx = pl.rx * pR;
    const ry = pl.ry * pR;
    const colA = pl.warmth >= 0 ? lighten(sunlitMid, 0.22) : darken(sunlitDeep, 0.16);
    const colB = darken(sunlitDeep, 0.28);

    // Organic sculpted contour using 8 smooth quadratic curves
    const pts: [number, number][] = [];
    const nPts = 8;
    for (let i = 0; i < nPts; i++) {
      const a = (i / nPts) * TAU;
      const wobble = 0.86 + 0.18 * Math.sin(a * 2 + pl.rot * 5) + 0.08 * Math.cos(a * 3 - pl.cx * 4);
      pts.push([Math.cos(a) * rx * wobble, Math.sin(a) * ry * wobble]);
    }
    const grad = g.createLinearGradient(-rx * 0.7, -ry * 0.7, rx * 0.8, ry * 0.8);
    grad.addColorStop(0, rgba(colA, pl.alpha));
    grad.addColorStop(0.55, rgba(colB, pl.alpha * 0.65));
    grad.addColorStop(1, "rgba(0,0,0,0)");

    g.beginPath();
    const last = pts[nPts - 1];
    g.moveTo((last[0] + pts[0][0]) * 0.5, (last[1] + pts[0][1]) * 0.5);
    for (let i = 0; i < nPts; i++) {
      const cur = pts[i];
      const nxt = pts[(i + 1) % nPts];
      g.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) * 0.5, (cur[1] + nxt[1]) * 0.5);
    }
    g.closePath();
    g.fillStyle = grad;
    g.fill();

    // Subtle sunlit ridge catchlight on top-left curve of plateau
    g.strokeStyle = rgba(sunlitCore, pl.alpha * 0.62);
    g.lineWidth = Math.max(1.2, pR * 0.008);
    g.beginPath();
    g.arc(0, 0, Math.min(rx, ry) * 0.72, Math.PI * 1.05, Math.PI * 1.62);
    g.stroke();
    g.restore();
  }
  g.restore();

  // 4. Shimmering Eternal Dusk Twilight Sea Currents + Golden Sun-Glint Specular
  // Glowing turquoise belt enhancement right along the sunlit-to-dusk transition
  g.save();
  const seaGlow = g.createRadialGradient(
    pR * (0.28 + meridianOffset * 0.4),
    -pR * 0.04,
    pR * 0.05,
    pR * 0.24,
    0,
    pR * 0.78
  );
  seaGlow.addColorStop(0, rgba(lighten(duskSeaBright, 0.24), 0.26));
  seaGlow.addColorStop(0.42, rgba(duskSeaBright, 0.16));
  seaGlow.addColorStop(0.75, rgba(duskSeaDeep, 0.06));
  seaGlow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = seaGlow;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // Silky sweeping cerulean ocean-current ribbons along the twilight curve
  const currentSpecs = [
    { x0: 0.14, y0: -0.78, cx: 0.48, cy: -0.32, x1: 0.58, y1: 0.18, w: 0.038, a: 0.22 },
    { x0: 0.26, y0: -0.58, cx: 0.56, cy: -0.02, x1: 0.42, y1: 0.62, w: 0.032, a: 0.18 },
    { x0: 0.02, y0: 0.28, cx: 0.3, cy: 0.58, x1: 0.62, y1: 0.48, w: 0.028, a: 0.17 },
  ];
  for (const cs of currentSpecs) {
    const cg = g.createLinearGradient(cs.x0 * pR, cs.y0 * pR, cs.x1 * pR, cs.y1 * pR);
    cg.addColorStop(0, rgba(lighten(duskSeaBright, 0.35), 0));
    cg.addColorStop(0.5, rgba(lighten(duskSeaBright, 0.38), cs.a));
    cg.addColorStop(1, rgba(duskSeaBright, 0));
    drawTaperedArcRibbon(
      g,
      cs.x0 * pR,
      cs.y0 * pR,
      cs.cx * pR,
      cs.cy * pR,
      cs.x1 * pR,
      cs.y1 * pR,
      cs.w * pR,
      cg
    );
  }

  // Calm golden-peach twilight sea specular glint where the warm starlight kisses the water
  const glint = g.createRadialGradient(
    pR * (0.04 + meridianOffset * 0.5),
    -pR * 0.14,
    0,
    pR * (0.06 + meridianOffset * 0.5),
    -pR * 0.12,
    pR * 0.24
  );
  glint.addColorStop(0, rgba([255, 242, 222], 0.28));
  glint.addColorStop(0.45, rgba(lighten(sunlitMid, 0.42), 0.12));
  glint.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glint;
  g.beginPath();
  g.ellipse(pR * (0.06 + meridianOffset * 0.5), -pR * 0.12, pR * 0.22, pR * 0.14, -0.35, 0, TAU);
  g.fill();
  g.restore();

  // 5. Delicate Pearlescent Polar Frost Veils (North & South caps)
  const frostTop = g.createRadialGradient(pR * 0.08, -pR * 0.96, pR * 0.02, pR * 0.06, -pR * 0.88, pR * 0.42);
  frostTop.addColorStop(0, rgba([230, 248, 255], 0.42));
  frostTop.addColorStop(0.48, rgba(lighten(duskSeaBright, 0.52), 0.16));
  frostTop.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = frostTop;
  g.fillRect(-pR, -pR, pR * 2, pR * 0.72);

  const frostBot = g.createRadialGradient(pR * 0.05, pR * 0.98, pR * 0.02, pR * 0.06, pR * 0.9, pR * 0.36);
  frostBot.addColorStop(0, rgba([212, 238, 252], 0.3));
  frostBot.addColorStop(0.5, rgba(duskSeaBright, 0.1));
  frostBot.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = frostBot;
  g.fillRect(-pR, pR * 0.32, pR * 2, pR * 0.72);

  // 6. Iconic Elevated S-Curve Twilight Meridian Mist (Directly honoring & elevating the postcard's signature vertical curve!)
  g.save();
  const mx = pR * meridianOffset;
  const p0: [number, number] = [mx + pR * 0.04, -pR * 1.04];
  const p1: [number, number] = [mx + pR * (0.24 + meridianSway), -pR * 0.34];
  const p2: [number, number] = [mx - pR * (0.04 + meridianSway * 0.5), pR * 0.34];
  const p3: [number, number] = [mx + pR * 0.12, pR * 1.04];

  // Outer gossamer opalescent twilight veil
  const mistOuter = g.createLinearGradient(0, -pR, 0, pR);
  mistOuter.addColorStop(0, rgba([202, 240, 252], 0.14));
  mistOuter.addColorStop(0.32, rgba([240, 246, 252], 0.22));
  mistOuter.addColorStop(0.66, rgba([214, 244, 252], 0.2));
  mistOuter.addColorStop(1, rgba([168, 224, 244], 0.1));
  drawTaperedCubicRibbon(g, p0, p1, p2, p3, pR * 0.072, mistOuter, 48, 0.55);

  // Middle silky pearl vapor stream
  const mistMid = g.createLinearGradient(0, -pR, 0, pR);
  mistMid.addColorStop(0, rgba([220, 248, 255], 0.2));
  mistMid.addColorStop(0.38, rgba([255, 248, 242], 0.32));
  mistMid.addColorStop(0.72, rgba([224, 248, 255], 0.26));
  mistMid.addColorStop(1, rgba([184, 232, 248], 0.14));
  drawTaperedCubicRibbon(g, p0, p1, p2, p3, pR * 0.032, mistMid, 48, 0.45);

  // Inner crisp luminous vapor thread
  const mistCore = g.createLinearGradient(0, -pR, 0, pR);
  mistCore.addColorStop(0, rgba([235, 252, 255], 0.22));
  mistCore.addColorStop(0.45, rgba([255, 252, 248], 0.42));
  mistCore.addColorStop(1, rgba([210, 244, 255], 0.14));
  drawTaperedCubicRibbon(g, p0, p1, p2, p3, pR * 0.011, mistCore, 48, 0.35);
  g.restore();

  // 7. Subtle Nightside Polar Aurora + Tiny Amber Terminator Ring Port Outpost Lights
  g.save();
  // Delicate aurora curtain near upper-right twilight limb
  const aurGrad = g.createLinearGradient(pR * 0.28, -pR * 0.82, pR * 0.78, -pR * 0.46);
  aurGrad.addColorStop(0, "rgba(110,242,216,0)");
  aurGrad.addColorStop(0.45, "rgba(124,244,224,0.28)");
  aurGrad.addColorStop(0.78, "rgba(142,212,255,0.2)");
  aurGrad.addColorStop(1, "rgba(142,212,255,0)");
  drawTaperedArcRibbon(
    g,
    pR * 0.26,
    -pR * 0.78,
    pR * 0.54,
    -pR * 0.68,
    pR * 0.76,
    -pR * 0.44,
    pR * 0.022,
    aurGrad
  );

  // 7 delicate amber-gold Terminator Ring Port beacons tucked gently into the dark twilight crescent
  const portCoords: [number, number, number][] = [
    [0.54, -0.32, 1.0],
    [0.62, -0.18, 0.82],
    [0.58, -0.06, 0.68],
    [0.66, 0.14, 0.92],
    [0.59, 0.28, 0.74],
    [0.48, 0.46, 0.88],
    [0.72, -0.02, 0.62],
  ];
  for (const [pxN, pyN, strength] of portCoords) {
    const px = pxN * pR;
    const py = pyN * pR;
    const hR = pR * 0.022 * strength;
    const pg = g.createRadialGradient(px, py, 0, px, py, hR);
    pg.addColorStop(0, rgba([255, 228, 166], 0.88 * strength));
    pg.addColorStop(0.32, rgba([248, 178, 96], 0.34 * strength));
    pg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px, py, hR, 0, TAU);
    g.fill();
  }
  g.restore();

  // 8. Velvety 3D Spherical Volume Shadow + Subtle Cool Starshine Bounce on Lower-Right Limb
  const volShadow = g.createRadialGradient(-pR * 0.34, -pR * 0.22, pR * 0.56, 0, 0, pR * 1.06);
  volShadow.addColorStop(0, "rgba(0,0,0,0)");
  volShadow.addColorStop(0.68, "rgba(8,14,32,0.06)");
  volShadow.addColorStop(0.86, "rgba(6,10,24,0.38)");
  volShadow.addColorStop(0.96, "rgba(4,7,18,0.68)");
  volShadow.addColorStop(1.0, "rgba(3,5,14,0.82)");
  g.fillStyle = volShadow;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // Subtle cool sapphire starshine bounce kissing the far nightside edge so it stays sculpted
  g.save();
  g.strokeStyle = rgba(duskSeaBright, 0.22);
  g.lineWidth = Math.max(2, pR * 0.014);
  g.beginPath();
  g.arc(0, 0, pR - pR * 0.008, -0.35, 1.35);
  g.stroke();
  g.restore();

  // 9. Optical Fresnel Atmospheric Inner Rim (Warm Coral-Peach on Sunlit Arc, Radiant Cyan on Dusk Arc)
  g.save();
  const fresnel = g.createRadialGradient(-pR * 0.08, -pR * 0.06, pR * 0.78, 0, 0, pR);
  fresnel.addColorStop(0, "rgba(0,0,0,0)");
  fresnel.addColorStop(0.55, rgba(sunlitCore, 0.04));
  fresnel.addColorStop(0.82, rgba(rimHighlight, 0.22));
  fresnel.addColorStop(0.94, rgba(lighten(rimHighlight, 0.32), 0.52));
  fresnel.addColorStop(1.0, rgba([255, 242, 232], 0.78));

  // Mask Fresnel strongly toward sunlit + upper twilight sides (fading gently on deep nightside)
  const rimMaskCanvas = document.createElement("canvas");
  rimMaskCanvas.width = size;
  rimMaskCanvas.height = size;
  const rg = rimMaskCanvas.getContext("2d")!;
  rg.translate(c, c);
  rg.beginPath();
  rg.arc(0, 0, pR, 0, TAU);
  rg.fillStyle = fresnel;
  rg.fill();
  rg.globalCompositeOperation = "destination-in";
  const dirMask = rg.createRadialGradient(-pR * 0.52, -pR * 0.34, pR * 0.15, -pR * 0.22, -pR * 0.14, pR * 1.24);
  dirMask.addColorStop(0, "rgba(255,255,255,1)");
  dirMask.addColorStop(0.68, "rgba(255,255,255,0.88)");
  dirMask.addColorStop(0.92, "rgba(255,255,255,0.22)");
  dirMask.addColorStop(1, "rgba(255,255,255,0.06)");
  rg.fillStyle = dirMask;
  rg.fillRect(-pR, -pR, pR * 2, pR * 2);

  g.drawImage(rimMaskCanvas, -c, -c);

  // Razor-crisp jewel-like sunlit crescent rim hairline (signature finish of the postcard!)
  const rimArcGrad = g.createLinearGradient(-pR, -pR * 0.6, pR * 0.75, pR * 0.75);
  rimArcGrad.addColorStop(0, rgba([255, 238, 224], 0.9));
  rimArcGrad.addColorStop(0.45, rgba(rimHighlight, 0.68));
  rimArcGrad.addColorStop(0.76, rgba(duskSeaBright, 0.38));
  rimArcGrad.addColorStop(1, rgba(duskSeaDeep, 0.16));
  g.strokeStyle = rimArcGrad;
  g.lineWidth = Math.max(1.6, pR * 0.0085);
  g.beginPath();
  g.arc(0, 0, pR - g.lineWidth * 0.5, 0, TAU);
  g.stroke();
  g.restore();

  g.restore(); // end base clip

  // 10. Drifting Silky Trade-Wind Cloud Layer (`layerA` — crisp tapered ribbons + delicate cyclone curls)
  const cloudSize = eco ? 384 : 512;
  const cc = cloudSize * 0.5;
  const cpR = cloudSize * 0.482;
  const [layerA, gc] = mkCanvas(cloudSize);
  gc.save();
  gc.translate(cc, cc);
  gc.beginPath();
  gc.arc(0, 0, cpR - 1.5, 0, TAU);
  gc.clip();

  // 6 graceful sweeping tapered trade-wind cloud ribbons (elevating the postcard's 2 clean arcs into lush serenity)
  const ribbons: {
    x0: number;
    y0: number;
    cx: number;
    cy: number;
    x1: number;
    y1: number;
    w: number;
    a: number;
  }[] = [
    // Primary upper sweeping trade-wind ribbon (direct postcard homage, refined & tapered)
    { x0: -0.58, y0: -0.34, cx: 0.02, cy: -0.44, x1: 0.56, y1: -0.22, w: 0.024, a: 0.38 },
    // Companion soft upper wisp
    { x0: -0.38, y0: -0.22, cx: 0.12, cy: -0.28, x1: 0.46, y1: -0.1, w: 0.014, a: 0.26 },
    // Mid-equatorial warm sunlit cloud band
    { x0: -0.78, y0: -0.04, cx: -0.34, cy: -0.1, x1: 0.08, y1: 0.0, w: 0.021, a: 0.32 },
    // Primary lower sweeping trade-wind ribbon (direct postcard homage)
    { x0: -0.62, y0: 0.24, cx: 0.04, cy: 0.16, x1: 0.64, y1: 0.36, w: 0.025, a: 0.36 },
    // Soft lower sunlit echo
    { x0: -0.46, y0: 0.39, cx: -0.02, cy: 0.34, x1: 0.38, y1: 0.48, w: 0.015, a: 0.24 },
    // High northern frost jet-stream
    { x0: -0.36, y0: -0.62, cx: 0.08, cy: -0.68, x1: 0.44, y1: -0.54, w: 0.015, a: 0.26 },
  ];

  for (const rb of ribbons) {
    const x0 = rb.x0 * cpR;
    const y0 = rb.y0 * cpR;
    const cxP = rb.cx * cpR;
    const cyP = rb.cy * cpR;
    const x1 = rb.x1 * cpR;
    const y1 = rb.y1 * cpR;

    // Color transitions seamlessly from sunlit peach-ivory → pearlescent rose → twilight silver-cyan → faded dusk
    const grad = gc.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0.0, rgba([255, 240, 224], rb.a * 0.55));
    grad.addColorStop(0.32, rgba([255, 246, 236], rb.a));
    grad.addColorStop(0.68, rgba([218, 244, 252], rb.a * 0.85));
    grad.addColorStop(1.0, rgba(duskSeaBright, rb.a * 0.2));

    // Soft outer feathery cloud aura + crisp silky inner core
    drawTaperedArcRibbon(gc, x0, y0, cxP, cyP, x1, y1, rb.w * cpR * 1.9, grad, 30);
    const coreGrad = gc.createLinearGradient(x0, y0, x1, y1);
    coreGrad.addColorStop(0.0, rgba([255, 248, 240], rb.a * 0.35));
    coreGrad.addColorStop(0.45, rgba([255, 252, 248], rb.a * 0.85));
    coreGrad.addColorStop(0.8, rgba([224, 248, 255], rb.a * 0.55));
    coreGrad.addColorStop(1.0, rgba(duskSeaBright, 0.06));
    drawTaperedArcRibbon(gc, x0, y0, cxP, cyP, x1, y1, rb.w * cpR * 0.72, coreGrad, 30);
  }

  // 2 delicate painterly cyclonic swirl curls (adds unmistakable sophistication while staying crisp)
  const swirls = [
    { x: -0.24, y: 0.08, r: 0.095, col: [255, 244, 234] as [number, number, number], a: 0.34, dir: 1 },
    { x: 0.22, y: -0.34, r: 0.075, col: [214, 246, 255] as [number, number, number], a: 0.28, dir: -1 },
  ];
  for (const sw of swirls) {
    gc.save();
    gc.translate(sw.x * cpR, sw.y * cpR);
    gc.scale(1.18, 0.84);
    for (let arm = 0; arm < 2; arm++) {
      const startAng = arm * Math.PI;
      gc.beginPath();
      const segs = 26;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const rad = sw.r * cpR * (0.14 + u * 0.86);
        const ang = startAng + sw.dir * u * Math.PI * 1.38;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) gc.moveTo(px, py);
        else gc.lineTo(px, py);
      }
      gc.strokeStyle = rgba(sw.col, sw.a * 0.82);
      gc.lineWidth = Math.max(1.2, cpR * 0.011);
      gc.lineCap = "round";
      gc.stroke();
    }
    // Soft glowing storm eye center
    const eye = gc.createRadialGradient(0, 0, 0, 0, 0, sw.r * cpR * 0.35);
    eye.addColorStop(0, rgba(sw.col, sw.a * 0.65));
    eye.addColorStop(1, "rgba(0,0,0,0)");
    gc.fillStyle = eye;
    gc.beginPath();
    gc.arc(0, 0, sw.r * cpR * 0.35, 0, TAU);
    gc.fill();
    gc.restore();
  }

  // Gently fade clouds on the deep nightside so they sit naturally inside planetary illumination
  gc.globalCompositeOperation = "destination-in";
  const cloudLightMask = gc.createRadialGradient(-cpR * 0.42, -cpR * 0.2, cpR * 0.1, -cpR * 0.14, -cpR * 0.08, cpR * 1.24);
  cloudLightMask.addColorStop(0, "rgba(255,255,255,1)");
  cloudLightMask.addColorStop(0.66, "rgba(255,255,255,0.92)");
  cloudLightMask.addColorStop(0.88, "rgba(255,255,255,0.28)");
  cloudLightMask.addColorStop(1, "rgba(255,255,255,0.06)");
  gc.fillStyle = cloudLightMask;
  gc.fillRect(-cpR, -cpR, cpR * 2, cpR * 2);
  gc.restore();

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size,
    base,
    layerA,
  };
}

/* ======================================================================
 * 2. KEPLER SUPER-RING (Oblate Velvet Lavender-Pearl Giant + 30 Crystalline Tracks)
 *    Pure vector-painterly Canvas 2D offscreen bake (< 3ms CPU, 3 GPU blits/frame)
 * ====================================================================== */
function bakeSuperRing(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 448 : 640;
  const c = size * 0.5;
  const pR = size * 0.465;
  const oblate = 0.915;
  const R = rng(dest.seed + 509);

  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const isKepler = dest.id === "exo_superring";

  const ivoryTop: [number, number, number] = isKepler ? [246, 236, 255] : lighten(rim, 0.68);
  const lavMid: readonly [number, number, number] = isKepler ? [202, 174, 240] : rim;
  const roseBand: [number, number, number] = isKepler ? [216, 174, 212] : mixRgb(rim, [238, 198, 208], 0.35);
  const deepViolet: [number, number, number] = isKepler ? [116, 90, 178] : darken(glow, 0.22);
  const nightIndigo: [number, number, number] = [14, 12, 34];

  const roll = -0.24;

  // --- A. Oblate Velvety Banded Gas Giant ---
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);
  g.rotate(roll);

  g.beginPath();
  g.ellipse(0, 0, pR, pR * oblate, 0, 0, TAU);
  g.clip();

  // 1. Luminous velvety radial dome base
  const dome = g.createRadialGradient(-pR * 0.34, -pR * 0.28, pR * 0.05, -pR * 0.06, -pR * 0.06, pR * 1.28);
  dome.addColorStop(0.0, rgba(ivoryTop, 1));
  dome.addColorStop(0.28, rgba(lavMid, 1));
  dome.addColorStop(0.62, rgba(deepViolet, 1));
  dome.addColorStop(0.86, rgba(darken(deepViolet, 0.55), 1));
  dome.addColorStop(1.0, rgba(nightIndigo, 1));
  g.fillStyle = dome;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // 2. Smooth, harmonious zonal cloud belts (champagne-cream, lavender, rose-lilac, periwinkle)
  const bands: { y: number; h: number; col: readonly [number, number, number]; a: number; wave: number }[] = [
    { y: -0.72, h: 0.16, col: darken(deepViolet, 0.15), a: 0.36, wave: 0.018 },
    { y: -0.5, h: 0.15, col: ivoryTop, a: 0.36, wave: 0.022 },
    { y: -0.32, h: 0.14, col: roseBand, a: 0.38, wave: 0.026 },
    { y: -0.14, h: 0.16, col: lighten(ivoryTop, 0.15), a: 0.42, wave: 0.02 },
    { y: 0.05, h: 0.15, col: lavMid, a: 0.34, wave: 0.028 },
    { y: 0.24, h: 0.17, col: roseBand, a: 0.35, wave: 0.024 },
    { y: 0.44, h: 0.16, col: lighten(lavMid, 0.22), a: 0.3, wave: 0.018 },
    { y: 0.65, h: 0.2, col: deepViolet, a: 0.42, wave: 0.015 },
  ];

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    const yc = b.y * pR * oblate;
    const hh = b.h * pR * oblate * 0.5;
    const bg = g.createLinearGradient(0, yc - hh, 0, yc + hh);
    bg.addColorStop(0, rgba(b.col, 0));
    bg.addColorStop(0.32, rgba(b.col, b.a));
    bg.addColorStop(0.68, rgba(b.col, b.a * 0.85));
    bg.addColorStop(1, rgba(b.col, 0));

    g.beginPath();
    const segs = 36;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const x = -pR * 1.06 + u * pR * 2.12;
      const curve = Math.cos((u - 0.5) * Math.PI) * pR * 0.055;
      const wavy = Math.sin(u * Math.PI * 5 + i * 1.4) * b.wave * pR;
      const y = yc - hh + curve + wavy;
      if (s === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    for (let s = segs; s >= 0; s--) {
      const u = s / segs;
      const x = -pR * 1.06 + u * pR * 2.12;
      const curve = Math.cos((u - 0.5) * Math.PI) * pR * 0.055;
      const wavy = Math.sin(u * Math.PI * 5 + i * 1.4 + 0.9) * b.wave * pR;
      const y = yc + hh + curve + wavy;
      g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = bg;
    g.fill();
  }

  // 3. Serene Pearlescent Oval Anticyclone Storm Eye (lower-left sunlit belt)
  g.save();
  g.translate(-pR * 0.24, pR * 0.23 * oblate);
  const eyeOuter = g.createRadialGradient(0, 0, pR * 0.015, 0, 0, pR * 0.14);
  eyeOuter.addColorStop(0, rgba([255, 244, 248], 0.52));
  eyeOuter.addColorStop(0.45, rgba(roseBand, 0.36));
  eyeOuter.addColorStop(0.82, rgba(deepViolet, 0.18));
  eyeOuter.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = eyeOuter;
  g.beginPath();
  g.ellipse(0, 0, pR * 0.145, pR * 0.082, -0.06, 0, TAU);
  g.fill();

  g.strokeStyle = rgba(ivoryTop, 0.38);
  g.lineWidth = Math.max(1.1, pR * 0.007);
  g.beginPath();
  g.ellipse(0, 0, pR * 0.095, pR * 0.05, -0.06, 0.2, Math.PI * 1.72);
  g.stroke();
  g.restore();

  // 4. Crisp Ring-Cast Shadow sweeping gently across the lower equatorial hemisphere
  g.save();
  const rShad = g.createLinearGradient(0, pR * 0.08, 0, pR * 0.28);
  rShad.addColorStop(0, "rgba(10,8,28,0)");
  rShad.addColorStop(0.35, "rgba(10,8,28,0.44)");
  rShad.addColorStop(0.68, "rgba(10,8,28,0.38)");
  rShad.addColorStop(1, "rgba(10,8,28,0)");
  g.fillStyle = rShad;
  g.beginPath();
  g.ellipse(0, -pR * 0.06, pR * 1.18, pR * 0.3, 0, 0.08, Math.PI - 0.08);
  g.ellipse(0, -pR * 0.06, pR * 1.18, pR * 0.16, 0, Math.PI - 0.08, 0.08, true);
  g.closePath();
  g.fill();
  g.restore();

  // 5. Velvety 3D Spherical Volume Shadow + Luminous Lavender Fresnel Rim
  const shadow = g.createRadialGradient(-pR * 0.36, -pR * 0.26, pR * 0.52, 0, 0, pR * 1.06);
  shadow.addColorStop(0, "rgba(0,0,0,0)");
  shadow.addColorStop(0.65, "rgba(14,10,36,0.08)");
  shadow.addColorStop(0.86, "rgba(10,8,28,0.48)");
  shadow.addColorStop(1.0, "rgba(6,5,18,0.82)");
  g.fillStyle = shadow;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // Sunlit pearl-violet Fresnel crescent edge
  const rimGrad = g.createLinearGradient(-pR, -pR * 0.7, pR * 0.85, pR * 0.7);
  rimGrad.addColorStop(0, rgba([255, 248, 255], 0.88));
  rimGrad.addColorStop(0.45, rgba(lavMid, 0.56));
  rimGrad.addColorStop(0.82, rgba(deepViolet, 0.22));
  rimGrad.addColorStop(1, rgba(deepViolet, 0.08));
  g.strokeStyle = rimGrad;
  g.lineWidth = Math.max(1.8, pR * 0.01);
  g.beginPath();
  g.ellipse(0, 0, pR - g.lineWidth * 0.5, pR * oblate - g.lineWidth * 0.5, 0, 0, TAU);
  g.stroke();

  g.restore();

  // --- B. Crisp 30-Track Crystalline Vinyl Rings (Back Half = layerA, Front Half = layerB) ---
  const ringW = eco ? 672 : 960;
  const ringH = eco ? 360 : 512;
  const rcX = ringW * 0.5;
  const rcY = ringH * 0.5;
  const ringPlanetPx = ringW / (2.86 * 2.04); // matches drawExoticBody exact scale
  const ringTilt = 0.268; // vertical foreshortening aspect

  const renderRingHalf = (isFront: boolean): HTMLCanvasElement => {
    const [canvas, rg] = mkCanvas(ringW, ringH);
    rg.save();
    rg.translate(rcX, rcY);
    rg.rotate(roll);

    // Clip cleanly to upper (back) or lower (front) half with tiny 1px overlap at equator to avoid seam
    rg.beginPath();
    if (isFront) {
      rg.rect(-ringW, -1, ringW * 2, ringH);
    } else {
      rg.rect(-ringW, -ringH, ringW * 2, ringH + 1);
    }
    rg.clip();

    // Soft gossamer ring glow underlay
    rg.save();
    rg.scale(1, ringTilt);
    const underlay = rg.createRadialGradient(0, 0, ringPlanetPx * 1.18, 0, 0, ringPlanetPx * 2.78);
    underlay.addColorStop(0, "rgba(0,0,0,0)");
    underlay.addColorStop(0.14, rgba(lavMid, 0.14));
    underlay.addColorStop(0.42, rgba(ivoryTop, 0.28));
    underlay.addColorStop(0.56, "rgba(0,0,0,0)"); // Cassini resonance division
    underlay.addColorStop(0.64, rgba(lavMid, 0.22));
    underlay.addColorStop(0.92, rgba(glow, 0.1));
    underlay.addColorStop(1, "rgba(0,0,0,0)");
    rg.fillStyle = underlay;
    rg.beginPath();
    rg.arc(0, 0, ringPlanetPx * 2.78, 0, TAU);
    rg.fill();
    rg.restore();

    // 32 individual luminous crystalline ring tracks (vinyl grooves pressed in frost!)
    // Directional sunlight makes the left ring wings brighter/warmer & right wings cooler pearl-violet
    const trackCount = 32;
    const rMin = 1.24;
    const rMax = 2.74;
    for (let i = 0; i < trackCount; i++) {
      const u = i / (trackCount - 1);
      const rho = rMin + u * (rMax - rMin);

      // Clean Cassini division (~2.02–2.13) & Encke/shepherd gap (~2.48–2.53)
      if ((rho > 2.01 && rho < 2.13) || (rho > 2.47 && rho < 2.53)) continue;

      const isCrepe = rho < 1.44;
      const isMainB = rho >= 1.44 && rho <= 2.01;
      const isOuterA = rho >= 2.13 && rho <= 2.47;
      const isFineF = rho > 2.66;

      const shimmer = 0.68 + 0.32 * Math.sin(i * 1.9 + dest.seed * 0.1);
      let baseAlpha = 0.25;
      let widthFactor = 0.038;
      let trackCol: readonly [number, number, number] = lavMid;

      if (isCrepe) {
        baseAlpha = 0.14 + 0.08 * shimmer;
        widthFactor = 0.036;
        trackCol = mixRgb(deepViolet, lavMid, 0.55);
      } else if (isMainB) {
        const bPeak = Math.sin(((rho - 1.44) / 0.57) * Math.PI);
        baseAlpha = (0.34 + 0.34 * bPeak) * shimmer;
        widthFactor = 0.044;
        trackCol = i % 3 === 0 ? ivoryTop : i % 3 === 1 ? mixRgb(ivoryTop, roseBand, 0.45) : lavMid;
      } else if (isOuterA) {
        baseAlpha = (0.28 + 0.18 * shimmer);
        widthFactor = 0.038;
        trackCol = i % 2 === 0 ? mixRgb(ivoryTop, lavMid, 0.5) : mixRgb(lavMid, [164, 198, 246], 0.32);
      } else if (isFineF) {
        baseAlpha = i === trackCount - 1 ? 0.52 : 0.18;
        widthFactor = i === trackCount - 1 ? 0.015 : 0.022;
        trackCol = ivoryTop;
      } else {
        baseAlpha = 0.22 * shimmer;
        widthFactor = 0.028;
        trackCol = lavMid;
      }

      const rx = rho * ringPlanetPx;
      const ry = rx * ringTilt;

      // Directional sunlit-left to twilight-right gradient along each ring track
      const lg = rg.createLinearGradient(-rx, -ry * 0.5, rx, ry * 0.5);
      lg.addColorStop(0.0, rgba(lighten(trackCol, 0.32), Math.min(0.92, baseAlpha * 1.24)));
      lg.addColorStop(0.45, rgba(trackCol, baseAlpha * 1.02));
      lg.addColorStop(0.82, rgba(mixRgb(trackCol, deepViolet, 0.35), baseAlpha * 0.72));
      lg.addColorStop(1.0, rgba(trackCol, baseAlpha * 0.85));

      rg.strokeStyle = lg;
      rg.lineWidth = Math.max(1.1, ringPlanetPx * widthFactor);
      rg.beginPath();
      rg.ellipse(0, 0, rx, ry, 0, 0, TAU);
      rg.stroke();
    }

    // Back ring half: soft planetary eclipse shadow cast cleanly across upper-right ring wings
    if (!isFront) {
      rg.save();
      rg.globalCompositeOperation = "destination-out";
      const shGrad = rg.createLinearGradient(ringPlanetPx * 0.15, 0, ringPlanetPx * 1.65, -ringPlanetPx * 0.55);
      shGrad.addColorStop(0, "rgba(0,0,0,0.88)");
      shGrad.addColorStop(0.55, "rgba(0,0,0,0.82)");
      shGrad.addColorStop(0.85, "rgba(0,0,0,0.28)");
      shGrad.addColorStop(1, "rgba(0,0,0,0)");
      rg.fillStyle = shGrad;
      rg.beginPath();
      rg.moveTo(ringPlanetPx * 0.12, 2);
      rg.lineTo(ringPlanetPx * 1.05, 2);
      rg.lineTo(ringPlanetPx * 2.5, -ringPlanetPx * 0.88);
      rg.lineTo(ringPlanetPx * 0.25, -ringPlanetPx * 0.92);
      rg.closePath();
      rg.fill();
      rg.restore();
    }

    // Front ring half: 4 delicate crystalline ice-glint sparkles on the sunlit left-front wing
    if (isFront) {
      const glints: [number, number, number][] = [
        [-1.78, 0.14, 0.16],
        [-2.28, 0.08, 0.13],
        [-1.46, 0.28, 0.11],
        [1.92, 0.12, 0.1],
      ];
      for (const [gxN, gyN, sN] of glints) {
        const jitter = (R() - 0.5) * 0.04;
        drawTinySparkle(
          rg,
          (gxN + jitter) * ringPlanetPx,
          (gyN + jitter * 0.3) * ringPlanetPx,
          sN * ringPlanetPx,
          ivoryTop,
          0.78
        );
      }
    }

    rg.restore();
    return canvas;
  };

  const layerA = renderRingHalf(false);
  const layerB = renderRingHalf(true);

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size,
    base,
    layerA,
    layerB,
    meta: { ringW, ringH, ringPlanetPx, roll },
  };
}

/* ======================================================================
 * 3. HELIX EYE NEBULA (Layered Translucent O-III Aquamarine & H-Alpha Rose Silk)
 *    Velvety luminous shells + delicate radial cometary spokes + pinpoint star nursery.
 * ====================================================================== */
function bakeNebula(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const R = rng(dest.seed + 719);

  const cyan = dest.atmosphere.rim; // [108, 212, 204] for Helix Eye
  const rose = dest.atmosphere.glow; // [198, 112, 152] for Helix Eye
  const seafoam = lighten(cyan, 0.42);
  const roseBright = lighten(rose, 0.35);
  const deepTeal = darken(cyan, 0.48);

  // --- layerA: Outer Rose-Magenta & Violet Silk Shells + Gossamer Bow-Shock Arcs ---
  const [layerA, ga] = mkCanvas(size);
  ga.save();
  ga.translate(c, c);

  // Layered soft translucent rose/plum clouds around the perimeter
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * TAU + (R() - 0.5) * 0.3;
    const dist = size * (0.21 + R() * 0.1);
    const px = Math.cos(ang) * dist;
    const py = Math.sin(ang) * dist * 0.84;
    const rad = size * (0.16 + R() * 0.09);
    const col = i % 3 === 0 ? mixRgb(rose, cyan, 0.32) : rose;

    const rg = ga.createRadialGradient(px, py, 0, px, py, rad);
    rg.addColorStop(0, rgba(lighten(col, 0.22), 0.24));
    rg.addColorStop(0.45, rgba(col, 0.13));
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = rg;
    ga.beginPath();
    ga.arc(px, py, rad, 0, TAU);
    ga.fill();
  }

  // Sculpted outer H-alpha elliptical silk halo ring
  ga.save();
  ga.rotate(-0.26);
  ga.scale(1.12, 0.88);
  const outerRing = ga.createRadialGradient(0, 0, size * 0.16, 0, 0, size * 0.44);
  outerRing.addColorStop(0, "rgba(0,0,0,0)");
  outerRing.addColorStop(0.35, rgba(rose, 0.08));
  outerRing.addColorStop(0.58, rgba(roseBright, 0.36));
  outerRing.addColorStop(0.74, rgba(rose, 0.18));
  outerRing.addColorStop(1, "rgba(0,0,0,0)");
  ga.fillStyle = outerRing;
  ga.beginPath();
  ga.arc(0, 0, size * 0.44, 0, TAU);
  ga.fill();

  // Graceful luminous shock-front silk arcs (elevating the postcard's clean arcs)
  for (let k = 0; k < 4; k++) {
    const a0 = k * (Math.PI * 0.5) + 0.18;
    const a1 = a0 + 1.05;
    const rArc = size * (0.31 + (k % 2) * 0.045);
    ga.strokeStyle = rgba(k % 2 === 0 ? roseBright : seafoam, 0.34);
    ga.lineWidth = Math.max(1.5, size * 0.008);
    ga.lineCap = "round";
    ga.beginPath();
    ga.arc(0, 0, rArc, a0, a1);
    ga.stroke();
  }
  ga.restore();
  ga.restore();

  // --- base: Radiant O-III Aquamarine Iris Eye + Cometary Spokes + Star Nursery ---
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);

  g.save();
  g.rotate(-0.22);
  g.scale(1.08, 0.9);

  // Soft sapphire-teal inner cavity glow
  const cavity = g.createRadialGradient(0, 0, size * 0.02, 0, 0, size * 0.36);
  cavity.addColorStop(0, rgba([220, 255, 252], 0.32));
  cavity.addColorStop(0.28, rgba(deepTeal, 0.22));
  cavity.addColorStop(0.54, rgba(cyan, 0.54));
  cavity.addColorStop(0.68, rgba(seafoam, 0.46));
  cavity.addColorStop(0.84, rgba(mixRgb(cyan, rose, 0.45), 0.18));
  cavity.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = cavity;
  g.beginPath();
  g.arc(0, 0, size * 0.36, 0, TAU);
  g.fill();

  // Overlapping luminous aquamarine petal clouds around the iris rim (velvety, not noisy)
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * TAU;
    const dist = size * (0.195 + 0.03 * Math.sin(i * 2.3));
    const px = Math.cos(ang) * dist;
    const py = Math.sin(ang) * dist;
    const rad = size * (0.095 + 0.03 * Math.cos(i * 1.7));
    const pg = g.createRadialGradient(px, py, 0, px, py, rad);
    pg.addColorStop(0, rgba(seafoam, 0.34));
    pg.addColorStop(0.5, rgba(cyan, 0.16));
    pg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px, py, rad, 0, TAU);
    g.fill();
  }

  // 28 ethereal tapered gaseous Helix cometary wisps (delicate & atmospheric, zero hard clock-ticks)
  const spokeCount = 28;
  for (let i = 0; i < spokeCount; i++) {
    const ang = (i / spokeCount) * TAU + (R() - 0.5) * 0.16;
    const rStart = size * (0.125 + R() * 0.048);
    const rEnd = size * (0.245 + R() * 0.068);
    const curveShift = (R() - 0.5) * 0.06;
    const rMid = (rStart + rEnd) * 0.5;
    const x0 = Math.cos(ang) * rStart;
    const y0 = Math.sin(ang) * rStart;
    const cxP = Math.cos(ang + curveShift) * rMid;
    const cyP = Math.sin(ang + curveShift) * rMid;
    const x1 = Math.cos(ang) * rEnd;
    const y1 = Math.sin(ang) * rEnd;

    const sg = g.createLinearGradient(x0, y0, x1, y1);
    sg.addColorStop(0, rgba([240, 255, 254], 0.28 + R() * 0.14));
    sg.addColorStop(0.32, rgba(seafoam, 0.22));
    sg.addColorStop(0.75, rgba(cyan, 0.08));
    sg.addColorStop(1, rgba(cyan, 0));

    drawTaperedArcRibbon(g, x0, y0, cxP, cyP, x1, y1, size * (0.0042 + R() * 0.0032), sg, 14);

    // Whisper-soft glowing cometary head mist
    const knotR = size * (0.009 + R() * 0.006);
    const kg = g.createRadialGradient(x0, y0, 0, x0, y0, knotR);
    kg.addColorStop(0, rgba([245, 255, 255], 0.38));
    kg.addColorStop(0.45, rgba(seafoam, 0.14));
    kg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = kg;
    g.beginPath();
    g.arc(x0, y0, knotR, 0, TAU);
    g.fill();
  }

  // Soft feathery inner aquamarine veil highlights
  const veilArc = g.createLinearGradient(-size * 0.22, -size * 0.18, size * 0.22, size * 0.18);
  veilArc.addColorStop(0, rgba([224, 255, 250], 0.24));
  veilArc.addColorStop(0.5, rgba(seafoam, 0.16));
  veilArc.addColorStop(1, rgba(cyan, 0.22));
  g.strokeStyle = veilArc;
  g.lineWidth = Math.max(1.2, size * 0.005);
  g.lineCap = "round";
  g.beginPath();
  g.arc(0, 0, size * 0.215, -2.5, -0.45);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, size * 0.228, 0.65, 2.55);
  g.stroke();
  g.restore();

  // Pinpoint embedded star nursery + 5 crisp tiny diamond sparkles
  const starCount = eco ? 22 : 34;
  for (let i = 0; i < starCount; i++) {
    const ang = R() * TAU;
    const dist = size * (0.08 + Math.sqrt(R()) * 0.38);
    const sx = Math.cos(ang) * dist;
    const sy = Math.sin(ang) * dist;
    const sr = 0.7 + R() * 1.45;
    const col: [number, number, number] =
      i % 5 === 0 ? [255, 238, 198] : i % 3 === 0 ? seafoam : [245, 252, 255];

    if (i < 5) {
      drawTinySparkle(g, sx, sy, size * (0.016 + R() * 0.01), col, 0.85);
    } else {
      g.fillStyle = rgba(col, 0.55 + R() * 0.4);
      g.beginPath();
      g.arc(sx, sy, sr, 0, TAU);
      g.fill();
    }
  }
  g.restore();

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size,
    base,
    layerA,
  };
}

/* ======================================================================
 * 4. VELA WHISPER PULSAR (Sapphire Dipole Magnetosphere + Silky Lighthouse Jets)
 *    Crisp analytical dipole loops + gossamer equatorial torus + laser-clean beams.
 * ====================================================================== */
function bakePulsar(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 384 : 512;
  const c = size * 0.5;
  const rim = dest.atmosphere.rim; // [130, 196, 248]
  const glow = dest.atmosphere.glow; // [94, 154, 232]
  const ice = lighten(rim, 0.62);

  // --- base: Equatorial Synchrotron Torus + Nested Dipole Field Shells + Neutron Core ---
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);

  // 1. Soft velvety pulsar-wind sapphire nebula aura
  const aura = g.createRadialGradient(0, 0, size * 0.02, 0, 0, size * 0.44);
  aura.addColorStop(0, rgba([240, 250, 255], 0.65));
  aura.addColorStop(0.18, rgba(ice, 0.34));
  aura.addColorStop(0.45, rgba(glow, 0.14));
  aura.addColorStop(0.78, rgba(glow, 0.04));
  aura.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = aura;
  g.beginPath();
  g.arc(0, 0, size * 0.44, 0, TAU);
  g.fill();

  // 2. Crisp tilted equatorial synchrotron wind torus (2 luminous concentric rings)
  g.save();
  g.rotate(-0.18);
  const torusR = size * 0.29;
  const torusRy = torusR * 0.28;

  const torusFill = g.createRadialGradient(0, 0, torusR * 0.42, 0, 0, torusR * 1.15);
  torusFill.addColorStop(0, "rgba(0,0,0,0)");
  torusFill.addColorStop(0.42, rgba(rim, 0.24));
  torusFill.addColorStop(0.68, rgba(ice, 0.34));
  torusFill.addColorStop(0.86, rgba(glow, 0.14));
  torusFill.addColorStop(1, "rgba(0,0,0,0)");
  g.save();
  g.scale(1, 0.28);
  g.fillStyle = torusFill;
  g.beginPath();
  g.arc(0, 0, torusR * 1.15, 0, TAU);
  g.fill();
  g.restore();

  g.strokeStyle = rgba(ice, 0.58);
  g.lineWidth = Math.max(1.3, size * 0.0045);
  g.beginPath();
  g.ellipse(0, 0, torusR * 0.72, torusRy * 0.72, 0, 0, TAU);
  g.stroke();

  g.strokeStyle = rgba(rim, 0.38);
  g.lineWidth = Math.max(1.0, size * 0.003);
  g.beginPath();
  g.ellipse(0, 0, torusR, torusRy, 0, 0, TAU);
  g.stroke();

  // 3. Analytical Dipole Magnetic Field Loops (r = L * sin^2(theta)) — solid inner + delicate dashed outer!
  const shells = [
    { L: size * 0.22, a: 0.56, lw: 1.45, dash: [] as number[] },
    { L: size * 0.31, a: 0.42, lw: 1.2, dash: [] as number[] },
    { L: size * 0.4, a: 0.28, lw: 1.0, dash: [6, 6] },
    { L: size * 0.46, a: 0.18, lw: 0.85, dash: [4, 8] },
  ];

  for (const sh of shells) {
    g.save();
    g.setLineDash(sh.dash);
    g.lineWidth = Math.max(0.85, (size / 512) * sh.lw);

    for (const side of [-1, 1]) {
      const grad = g.createLinearGradient(0, -sh.L * 0.4, side * sh.L, 0);
      grad.addColorStop(0, rgba(ice, sh.a * 1.15));
      grad.addColorStop(0.55, rgba(rim, sh.a));
      grad.addColorStop(1, rgba(glow, sh.a * 0.62));
      g.strokeStyle = grad;

      g.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI;
        const s = Math.sin(theta);
        const rad = sh.L * s * s;
        const x = side * rad * s;
        const y = -rad * Math.cos(theta);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }
  g.restore();

  // 4. Blazing white-sapphire neutron star core
  const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.08);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(0.32, rgba(ice, 0.92));
  core.addColorStop(0.65, rgba(rim, 0.35));
  core.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, size * 0.08, 0, TAU);
  g.fill();
  g.restore();

  // --- layerA: Silky Collimated Twin Relativistic Polar Beams ---
  const [layerA, gj] = mkCanvas(size);
  gj.save();
  gj.translate(c, c);

  const beamLen = size * 0.485;
  for (const dir of [-1, 1]) {
    // Wide gossamer outer scatter cone
    const wideG = gj.createLinearGradient(0, 0, 0, dir * beamLen);
    wideG.addColorStop(0, rgba(ice, 0.46));
    wideG.addColorStop(0.28, rgba(rim, 0.26));
    wideG.addColorStop(0.72, rgba(glow, 0.08));
    wideG.addColorStop(1, "rgba(0,0,0,0)");
    gj.fillStyle = wideG;
    gj.beginPath();
    gj.moveTo(-size * 0.01, 0);
    gj.lineTo(size * 0.01, 0);
    gj.lineTo(size * 0.115, dir * beamLen);
    gj.lineTo(-size * 0.115, dir * beamLen);
    gj.closePath();
    gj.fill();

    // Radiant inner cyan-ice beam
    const midG = gj.createLinearGradient(0, 0, 0, dir * beamLen * 0.95);
    midG.addColorStop(0, "rgba(255,255,255,0.88)");
    midG.addColorStop(0.22, rgba(ice, 0.56));
    midG.addColorStop(0.65, rgba(rim, 0.18));
    midG.addColorStop(1, "rgba(0,0,0,0)");
    gj.fillStyle = midG;
    gj.beginPath();
    gj.moveTo(-size * 0.005, 0);
    gj.lineTo(size * 0.005, 0);
    gj.lineTo(size * 0.044, dir * beamLen * 0.95);
    gj.lineTo(-size * 0.044, dir * beamLen * 0.95);
    gj.closePath();
    gj.fill();

    // Crisp pearlescent laser spine
    const spineG = gj.createLinearGradient(0, 0, 0, dir * beamLen * 0.85);
    spineG.addColorStop(0, "rgba(255,255,255,0.98)");
    spineG.addColorStop(0.35, rgba(ice, 0.7));
    spineG.addColorStop(0.85, rgba(rim, 0.14));
    spineG.addColorStop(1, "rgba(0,0,0,0)");
    gj.strokeStyle = spineG;
    gj.lineWidth = Math.max(1.5, size * 0.006);
    gj.beginPath();
    gj.moveTo(0, 0);
    gj.lineTo(0, dir * beamLen * 0.85);
    gj.stroke();

    // 3 delicate harmonic shock rings pulsing along the lighthouse beam
    for (let k = 1; k <= 3; k++) {
      const dist = beamLen * (0.2 + k * 0.18);
      const wRing = size * (0.016 + k * 0.011);
      gj.strokeStyle = rgba(ice, 0.34 - k * 0.08);
      gj.lineWidth = Math.max(1.0, size * 0.003);
      gj.beginPath();
      gj.ellipse(0, dir * dist, wRing, wRing * 0.28, 0, 0, TAU);
      gj.stroke();
    }
  }
  gj.restore();

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size,
    base,
    layerA,
  };
}

/* ======================================================================
 * 5. ALBIREO BINARY (Velvety Radiant Gold & Sapphire Twin Stars + Orbital Elegance)
 *    Clean glowing photospheres + graceful magnetic prominence loops + dashed orbital track.
 * ====================================================================== */
function bakeRadiantStar(
  starSize: number,
  coreCol: readonly [number, number, number],
  midCol: readonly [number, number, number],
  edgeCol: readonly [number, number, number],
  seed: number
): HTMLCanvasElement {
  const [canvas, g] = mkCanvas(starSize);
  const c = starSize * 0.5;
  const pR = starSize * 0.285;
  const R = rng(seed);

  g.save();
  g.translate(c, c);

  // 1. Lush multi-layered velvety outer stellar corona bloom
  const corona = g.createRadialGradient(0, 0, pR * 0.82, 0, 0, starSize * 0.495);
  corona.addColorStop(0, rgba(lighten(midCol, 0.45), 0.72));
  corona.addColorStop(0.28, rgba(midCol, 0.36));
  corona.addColorStop(0.62, rgba(edgeCol, 0.12));
  corona.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = corona;
  g.beginPath();
  g.arc(0, 0, starSize * 0.495, 0, TAU);
  g.fill();

  // 2. Graceful curved magnetic solar prominence arches lifting delicately off the limb
  for (let i = 0; i < 4; i++) {
    const baseAng = (i / 4) * TAU + R() * 0.8;
    const span = 0.42 + R() * 0.28;
    const lift = pR * (1.16 + R() * 0.12);
    const x0 = Math.cos(baseAng) * pR * 0.96;
    const y0 = Math.sin(baseAng) * pR * 0.96;
    const x1 = Math.cos(baseAng + span) * pR * 0.96;
    const y1 = Math.sin(baseAng + span) * pR * 0.96;
    const cx = Math.cos(baseAng + span * 0.5) * lift;
    const cy = Math.sin(baseAng + span * 0.5) * lift;

    const pg = g.createLinearGradient(x0, y0, x1, y1);
    pg.addColorStop(0, rgba(lighten(midCol, 0.3), 0.58));
    pg.addColorStop(0.5, rgba(coreCol, 0.65));
    pg.addColorStop(1, rgba(edgeCol, 0.38));

    g.strokeStyle = pg;
    g.lineWidth = Math.max(1.6, pR * 0.032);
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(cx, cy, x1, y1);
    g.stroke();
  }

  // 3. Radiant incandescent limb-darkened photosphere sphere (velvety, luminous — zero dark noisy mud!)
  g.save();
  g.beginPath();
  g.arc(0, 0, pR, 0, TAU);
  g.clip();

  const photo = g.createRadialGradient(-pR * 0.18, -pR * 0.18, pR * 0.04, 0, 0, pR);
  photo.addColorStop(0.0, rgba(coreCol, 1));
  photo.addColorStop(0.35, rgba(lighten(midCol, 0.45), 1));
  photo.addColorStop(0.72, rgba(midCol, 1));
  photo.addColorStop(0.92, rgba(edgeCol, 1));
  photo.addColorStop(1.0, rgba(darken(edgeCol, 0.18), 1));
  g.fillStyle = photo;
  g.fillRect(-pR, -pR, pR * 2, pR * 2);

  // Subtle silky incandescent plasma ribbons gently curving across the glowing surface
  for (let i = 0; i < 4; i++) {
    const yOff = (-0.52 + i * 0.34) * pR;
    const rg = g.createLinearGradient(-pR * 0.7, yOff, pR * 0.7, yOff);
    rg.addColorStop(0, rgba(coreCol, 0));
    rg.addColorStop(0.5, rgba(coreCol, 0.24));
    rg.addColorStop(1, rgba(coreCol, 0));
    drawTaperedArcRibbon(
      g,
      -pR * 0.72,
      yOff + pR * 0.08,
      0,
      yOff - pR * 0.12,
      pR * 0.72,
      yOff + pR * 0.06,
      pR * 0.055,
      rg
    );
  }

  // Crisp luminous incandescent chromosphere rim
  g.strokeStyle = rgba(coreCol, 0.65);
  g.lineWidth = Math.max(1.5, pR * 0.025);
  g.beginPath();
  g.arc(0, 0, pR - g.lineWidth * 0.5, 0, TAU);
  g.stroke();
  g.restore();

  g.restore();
  return canvas;
}

function bakeBinary(dest: Destination, eco: boolean): ExoticSpritePack {
  const starSize = eco ? 288 : 384;
  const orbitSize = eco ? 384 : 512;

  const rim = dest.atmosphere.rim; // Gold/Amber K-giant
  const glow = dest.atmosphere.glow; // Sapphire B-star

  const primaryCore: [number, number, number] = [255, 250, 234];
  const primaryMid: readonly [number, number, number] = rim;
  const primaryEdge: readonly [number, number, number] = mixRgb(rim, [206, 102, 54], 0.52);

  const secCore: [number, number, number] = [242, 252, 255];
  const secMid: [number, number, number] = lighten(glow, 0.15);
  const secEdge: [number, number, number] = mixRgb(glow, [44, 88, 188], 0.45);

  const base = bakeRadiantStar(starSize, primaryCore, primaryMid, primaryEdge, dest.seed + 17);
  const layerA = bakeRadiantStar(starSize, secCore, secMid, secEdge, dest.seed + 89);

  // layerB: Graceful tilted orbital track + delicate dashed astronomical ring (echoing BinaryScene)
  const [layerB, go] = mkCanvas(orbitSize);
  const oc = orbitSize * 0.5;
  go.save();
  go.translate(oc, oc);
  go.rotate(-0.22);

  const rx = orbitSize * 0.36;
  const ry = orbitSize * 0.122;

  // Soft warm-to-cool elliptical shimmer track
  const trackG = go.createLinearGradient(-rx, 0, rx, 0);
  trackG.addColorStop(0, rgba(rim, 0.42));
  trackG.addColorStop(0.5, rgba([245, 240, 232], 0.24));
  trackG.addColorStop(1, rgba(glow, 0.42));

  go.strokeStyle = trackG;
  go.lineWidth = Math.max(1.2, orbitSize * 0.003);
  go.setLineDash([7, 8]);
  go.beginPath();
  go.ellipse(0, 0, rx, ry, 0, 0, TAU);
  go.stroke();

  // Inner faint solid orbital hairline
  go.setLineDash([]);
  go.strokeStyle = rgba([255, 248, 238], 0.14);
  go.lineWidth = 1;
  go.beginPath();
  go.ellipse(0, 0, rx * 0.48, ry * 0.48, 0, 0, TAU);
  go.stroke();

  // Quiet barycenter diamond marker
  go.strokeStyle = rgba([255, 244, 224], 0.36);
  go.lineWidth = 1;
  const m = orbitSize * 0.011;
  go.beginPath();
  go.moveTo(-m, 0);
  go.lineTo(m, 0);
  go.moveTo(0, -m);
  go.lineTo(0, m);
  go.stroke();
  go.restore();

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size: starSize,
    base,
    layerA,
    layerB,
  };
}

/* ======================================================================
 * 6. GARGANTUA HORIZON BLACK HOLE (Velvety Liquid-Brass Gravitational Lensing)
 *    Silky Einstein arches, razor-crisp incandescent photon ring, pure obsidian void,
 *    and smooth liquid-gold rotating accretion streams — ZERO pixel grain!
 * ====================================================================== */
function bakeBlackHole(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 448 : 640;
  const c = size * 0.5;
  const bhR = size * 0.21;
  const rim = dest.atmosphere.rim; // [244, 190, 112] liquid brass
  const glow = dest.atmosphere.glow; // [212, 134, 68] warm amber
  const hotWhite: [number, number, number] = [255, 250, 236];
  const deepAmber = darken(glow, 0.35);

  // --- base: Soft Golden Lensing Halo + Upper/Lower Lensed Arches + Obsidian Shadow + Photon Ring ---
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);

  // 1. Velvety outer gravitational-lensing amber aura
  const aura = g.createRadialGradient(-bhR * 0.14, 0, bhR * 0.92, 0, 0, size * 0.49);
  aura.addColorStop(0, rgba(hotWhite, 0.52));
  aura.addColorStop(0.18, rgba(rim, 0.38));
  aura.addColorStop(0.45, rgba(glow, 0.14));
  aura.addColorStop(0.78, rgba(deepAmber, 0.035));
  aura.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = aura;
  g.beginPath();
  g.arc(0, 0, size * 0.49, 0, TAU);
  g.fill();

  // 2. Seamless Velvety Upper & Lower Gravitationally Lensed Einstein Arches (liquid brass, zero banding)
  g.save();
  // Upper lensed arch: smooth continuous radial falloff with left-side relativistic Doppler glow
  const upperGrad = g.createRadialGradient(-bhR * 0.16, -bhR * 0.06, bhR * 0.94, 0, -bhR * 0.04, bhR * 1.72);
  upperGrad.addColorStop(0.0, rgba(hotWhite, 0.92));
  upperGrad.addColorStop(0.18, rgba(lighten(rim, 0.48), 0.78));
  upperGrad.addColorStop(0.42, rgba(rim, 0.52));
  upperGrad.addColorStop(0.68, rgba(glow, 0.22));
  upperGrad.addColorStop(0.88, rgba(deepAmber, 0.06));
  upperGrad.addColorStop(1.0, "rgba(0,0,0,0)");
  g.beginPath();
  g.ellipse(0, -bhR * 0.02, bhR * 1.62, bhR * 1.68, 0, Math.PI * 1.0, Math.PI * 2.0);
  g.closePath();
  g.fillStyle = upperGrad;
  g.fill();

  // Single delicate silky inner caustic crescent hugging just outside the upper photon ring
  const innerCaustic = g.createLinearGradient(-bhR * 1.2, 0, bhR * 1.2, 0);
  innerCaustic.addColorStop(0, rgba(hotWhite, 0.62));
  innerCaustic.addColorStop(0.42, rgba(lighten(rim, 0.38), 0.44));
  innerCaustic.addColorStop(1, rgba(glow, 0.16));
  g.strokeStyle = innerCaustic;
  g.lineWidth = Math.max(1.4, bhR * 0.024);
  g.beginPath();
  g.arc(0, 0, bhR * 1.11, Math.PI * 1.04, Math.PI * 1.96);
  g.stroke();

  // Lower mirror lensed arch (softer, seamlessly curving beneath the event horizon)
  const lowerGrad = g.createRadialGradient(-bhR * 0.14, bhR * 0.08, bhR * 0.94, 0, bhR * 0.06, bhR * 1.56);
  lowerGrad.addColorStop(0.0, rgba(lighten(rim, 0.35), 0.68));
  lowerGrad.addColorStop(0.32, rgba(rim, 0.42));
  lowerGrad.addColorStop(0.64, rgba(glow, 0.16));
  lowerGrad.addColorStop(1.0, "rgba(0,0,0,0)");
  g.beginPath();
  g.ellipse(0, bhR * 0.02, bhR * 1.48, bhR * 1.46, 0, 0, Math.PI);
  g.closePath();
  g.fillStyle = lowerGrad;
  g.fill();
  g.restore();

  // 3. Pure Utterly Still Obsidian Event Horizon Shadow
  g.fillStyle = "#020308";
  g.beginPath();
  g.arc(0, 0, bhR, 0, TAU);
  g.fill();

  // 4. Razor-Sharp Incandescent Photon Ring hugging the event horizon (Doppler-brightened on left)
  const pRingG = g.createLinearGradient(-bhR * 1.05, -bhR * 0.3, bhR * 1.05, bhR * 0.3);
  pRingG.addColorStop(0, rgba(hotWhite, 0.98));
  pRingG.addColorStop(0.45, rgba(lighten(rim, 0.45), 0.9));
  pRingG.addColorStop(1, rgba(glow, 0.65));

  g.strokeStyle = pRingG;
  g.lineWidth = Math.max(2.2, bhR * 0.036);
  g.beginPath();
  g.arc(0, 0, bhR * 1.02, 0, TAU);
  g.stroke();

  // Secondary whisper-fine inner white photon hairline
  g.strokeStyle = rgba(hotWhite, 0.85);
  g.lineWidth = Math.max(1.1, bhR * 0.014);
  g.beginPath();
  g.arc(0, 0, bhR * 1.008, 0, TAU);
  g.stroke();
  g.restore();

  // --- layerA: Silky Liquid-Brass Rotating Equatorial Accretion Disk ---
  const [layerA, gd] = mkCanvas(size);
  gd.save();
  gd.translate(c, c);

  const rIn = size * 0.165;
  const rOut = size * 0.485;

  // Smooth glowing base disk wash
  const diskWash = gd.createRadialGradient(0, 0, rIn * 0.92, 0, 0, rOut);
  diskWash.addColorStop(0, "rgba(0,0,0,0)");
  diskWash.addColorStop(0.08, rgba(hotWhite, 0.85));
  diskWash.addColorStop(0.24, rgba(rim, 0.68));
  diskWash.addColorStop(0.56, rgba(glow, 0.32));
  diskWash.addColorStop(0.84, rgba(deepAmber, 0.1));
  diskWash.addColorStop(1, "rgba(0,0,0,0)");
  gd.fillStyle = diskWash;
  gd.beginPath();
  gd.arc(0, 0, rOut, 0, TAU);
  gd.fill();

  // 22 silky orbital plasma streams (clean flowing arcs — look like liquid brass in slow rotation)
  const R = rng(dest.seed + 907);
  for (let i = 0; i < 22; i++) {
    const u = i / 21;
    const rad = rIn * 1.04 + u * (rOut - rIn) * 0.92;
    const a0 = R() * TAU;
    const span = 1.4 + R() * 2.6;
    const heat = 1 - u;
    const col = heat > 0.65 ? lighten(rim, 0.55 * heat) : mixRgb(glow, rim, heat * 1.2);
    const alpha = (0.16 + 0.44 * Math.pow(heat, 1.15)) * (0.7 + 0.3 * R());

    const x0 = Math.cos(a0) * rad;
    const y0 = Math.sin(a0) * rad;
    const x1 = Math.cos(a0 + span) * rad;
    const y1 = Math.sin(a0 + span) * rad;
    const sg = gd.createLinearGradient(x0, y0, x1, y1);
    sg.addColorStop(0, rgba(col, 0));
    sg.addColorStop(0.35, rgba(col, alpha));
    sg.addColorStop(0.7, rgba(lighten(col, 0.25), alpha * 0.85));
    sg.addColorStop(1, rgba(col, 0));

    gd.strokeStyle = sg;
    gd.lineWidth = Math.max(1.5, size * (0.008 + (1 - heat) * 0.012));
    gd.lineCap = "round";
    gd.beginPath();
    gd.arc(0, 0, rad, a0, a0 + span);
    gd.stroke();
  }
  gd.restore();

  // --- layerB: Blazing Liquid-Gold Foreground Bridge Crossing the Obsidian Void ---
  const [layerB, gb] = mkCanvas(size);
  gb.save();
  gb.translate(c, c);

  // Soft wide foreground plasma glow ribbon
  const bg1 = gb.createLinearGradient(-size * 0.45, 0, size * 0.45, 0);
  bg1.addColorStop(0, "rgba(0,0,0,0)");
  bg1.addColorStop(0.18, rgba(glow, 0.42));
  bg1.addColorStop(0.38, rgba(hotWhite, 0.88));
  bg1.addColorStop(0.54, rgba(rim, 0.72));
  bg1.addColorStop(0.82, rgba(glow, 0.3));
  bg1.addColorStop(1, "rgba(0,0,0,0)");
  drawTaperedArcRibbon(
    gb,
    -size * 0.46,
    -size * 0.004,
    0,
    size * 0.036,
    size * 0.46,
    -size * 0.004,
    size * 0.024,
    bg1,
    36
  );

  // Razor-bright incandescent champagne inner filament across the horizon
  const bg2 = gb.createLinearGradient(-size * 0.36, 0, size * 0.36, 0);
  bg2.addColorStop(0, "rgba(0,0,0,0)");
  bg2.addColorStop(0.24, rgba(rim, 0.7));
  bg2.addColorStop(0.42, rgba(hotWhite, 0.98));
  bg2.addColorStop(0.66, rgba(lighten(rim, 0.45), 0.75));
  bg2.addColorStop(1, "rgba(0,0,0,0)");
  drawTaperedArcRibbon(
    gb,
    -size * 0.38,
    0,
    0,
    size * 0.022,
    size * 0.38,
    0,
    size * 0.009,
    bg2,
    36
  );

  // Relativistic Doppler caustic glow on left inner edge
  const doppler = gb.createRadialGradient(-bhR * 1.05, size * 0.005, 0, -bhR * 1.05, size * 0.005, bhR * 0.62);
  doppler.addColorStop(0, rgba(hotWhite, 0.68));
  doppler.addColorStop(0.38, rgba(rim, 0.28));
  doppler.addColorStop(1, "rgba(0,0,0,0)");
  gb.fillStyle = doppler;
  gb.beginPath();
  gb.arc(-bhR * 1.05, size * 0.005, bhR * 0.62, 0, TAU);
  gb.fill();
  gb.restore();

  return {
    key: `${dest.id}:${eco ? "eco" : "hi"}`,
    size,
    base,
    layerA,
    layerB,
  };
}

function getSpritePack(dest: Destination, eco: boolean): ExoticSpritePack {
  const key = `${dest.id}:${eco ? "eco" : "hi"}`;
  const hit = touchCache(key);
  if (hit) return hit;

  let pack: ExoticSpritePack;
  switch (dest.renderKind) {
    case "exo_planet":
      pack = bakeExoPlanet(dest, eco);
      break;
    case "superring":
      pack = bakeSuperRing(dest, eco);
      break;
    case "blackhole":
      pack = bakeBlackHole(dest, eco);
      break;
    case "nebula":
      pack = bakeNebula(dest, eco);
      break;
    case "pulsar":
      pack = bakePulsar(dest, eco);
      break;
    case "binary":
    default:
      pack = bakeBinary(dest, eco);
      break;
  }
  storeCache(pack);
  return pack;
}

/**
 * Draws razor-sharp, slender 4-point optical diffraction spikes (pure Canvas 2D geometry, zero blur).
 */
function drawDiffractionStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spikeLen: number,
  coreR: number,
  tint: readonly [number, number, number],
  alpha: number,
  rot = 0
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalCompositeOperation = "lighter";

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 4.5);
  glow.addColorStop(0, `rgba(255,253,248,${0.94 * alpha})`);
  glow.addColorStop(0.24, rgba(tint, 0.56 * alpha));
  glow.addColorStop(0.62, rgba(tint, 0.14 * alpha));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 4.5, 0, TAU);
  ctx.fill();

  const drawSpike = (len: number, halfW: number, a: number) => {
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.32, rgba(tint, 0.34 * a));
    g.addColorStop(0.5, `rgba(255,253,248,${0.95 * a})`);
    g.addColorStop(0.68, rgba(tint, 0.34 * a));
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, -halfW);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, halfW);
    ctx.closePath();
    ctx.fill();
  };

  drawSpike(spikeLen, Math.max(0.95, coreR * 0.2), alpha);
  ctx.rotate(Math.PI * 0.5);
  drawSpike(spikeLen * 0.88, Math.max(0.9, coreR * 0.18), alpha * 0.9);
  ctx.rotate(Math.PI * 0.25);
  drawSpike(spikeLen * 0.42, Math.max(0.65, coreR * 0.12), alpha * 0.48);
  ctx.rotate(Math.PI * 0.5);
  drawSpike(spikeLen * 0.42, Math.max(0.65, coreR * 0.12), alpha * 0.48);

  ctx.restore();
}

/**
 * Renders any exotic celestial body in SpaceCanvas using pre-baked painterly offscreen sprites
 * + lightweight GPU drawImage blits (zero per-frame pixel loops, zero ctx.filter).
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
      // Visual globe matches Sol planets (radius ~0.98*r), using 96.4% of the crisp 640px canvas
      const globeR = r * 0.98;
      const drawSize = globeR / 0.482;
      const half = drawSize * 0.5;

      // 1. Luminous postcard-style atmospheric outer aura (warm coral/rim bloom fading smoothly into space)
      const haloR = globeR * 1.32;
      const halo = ctx.createRadialGradient(
        -globeR * 0.14,
        -globeR * 0.1,
        globeR * 0.84,
        0,
        0,
        haloR
      );
      halo.addColorStop(0, rgba(rim, 0.4));
      halo.addColorStop(0.34, rgba(glow, 0.18));
      halo.addColorStop(0.68, rgba(glow, 0.05));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();

      // 2. Crisp elevated painterly planetary globe
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);

      // 3. Gently breathing silky trade-wind cloud layer
      if (pack.layerA) {
        const cloudDrift = Math.sin(animT * 0.12) * 0.014;
        ctx.save();
        ctx.rotate(cloudDrift);
        ctx.globalAlpha = alpha * 0.94;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      break;
    }

    case "superring": {
      // Giant planet radius ~0.58*r so the grand 32-track crystalline rings span +/- 1.65*r cleanly
      const planetR = r * 0.58;
      const globeDraw = planetR / 0.465;
      const gHalf = globeDraw * 0.5;

      const ringW = pack.meta?.ringW ?? 960;
      const ringH = pack.meta?.ringH ?? 512;
      const pxPerPlanetR = pack.meta?.ringPlanetPx ?? ringW / (2.86 * 2.04);
      const rScale = planetR / pxPerPlanetR;
      const drawRW = ringW * rScale;
      const drawRH = ringH * rScale;

      const sway = Math.sin(animT * 0.2) * 0.022;
      ctx.rotate(sway);

      // Soft ambient lavender-pearl outer halo
      const haloR = planetR * 1.56;
      const halo = ctx.createRadialGradient(-planetR * 0.16, -planetR * 0.14, planetR * 0.72, 0, 0, haloR);
      halo.addColorStop(0, rgba(rim, 0.28));
      halo.addColorStop(0.5, rgba(glow, 0.1));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TAU);
      ctx.fill();

      // 1. Back crystalline ring half (behind planet, with eclipse shadow)
      if (pack.layerA) {
        ctx.drawImage(pack.layerA, -drawRW * 0.5, -drawRH * 0.5, drawRW, drawRH);
      }
      // 2. Velvety oblate lavender-pearl gas giant
      ctx.drawImage(pack.base, -gHalf, -gHalf, globeDraw, globeDraw);
      // 3. Front crystalline ring half crossing seamlessly in front of the planet
      if (pack.layerB) {
        ctx.drawImage(pack.layerB, -drawRW * 0.5, -drawRH * 0.5, drawRW, drawRH);
      }
      break;
    }

    case "blackhole": {
      const tilt = -0.16;
      const baseDraw = r * 2.38;
      const baseHalf = baseDraw * 0.5;
      const diskDraw = r * 2.95;
      const diskHalf = diskDraw * 0.5;

      ctx.rotate(tilt);

      // 1. Back half of rotating liquid-brass accretion disk (behind the lensed shadow)
      if (pack.layerA) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-diskHalf * 1.1, -diskHalf * 0.5, diskDraw * 1.1, diskHalf * 0.52);
        ctx.clip();
        ctx.scale(1, 0.245);
        ctx.rotate(animT * 0.24);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.78;
        ctx.drawImage(pack.layerA, -diskHalf, -diskHalf, diskDraw, diskDraw);
        ctx.restore();
      }

      // 2. Event horizon shadow + razor-sharp photon ring + lensed upper & lower Einstein arches
      ctx.globalAlpha = alpha;
      ctx.drawImage(pack.base, -baseHalf, -baseHalf, baseDraw, baseDraw);

      // 3. Front half of rotating liquid-brass accretion disk crossing in front of the black void
      if (pack.layerA) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-diskHalf * 1.1, -diskHalf * 0.02, diskDraw * 1.1, diskHalf * 0.52);
        ctx.clip();
        ctx.scale(1, 0.245);
        ctx.rotate(animT * 0.24);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.92;
        ctx.drawImage(pack.layerA, -diskHalf, -diskHalf, diskDraw, diskDraw);
        ctx.restore();
      }

      // 4. Incandescent foreground plasma ribbon & Doppler caustic
      if (pack.layerB) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * (0.88 + 0.1 * Math.sin(animT * 1.1));
        ctx.drawImage(pack.layerB, -baseHalf * 1.08, -baseHalf * 1.08, baseDraw * 1.08, baseDraw * 1.08);
        ctx.restore();
      }
      break;
    }

    case "nebula": {
      const drawSize = r * 2.58;
      const half = drawSize * 0.5;
      const breathe = 1 + Math.sin(animT * 0.34) * 0.02;

      ctx.globalCompositeOperation = "lighter";
      if (pack.layerA) {
        ctx.save();
        ctx.rotate(-animT * 0.022);
        ctx.scale(breathe, breathe);
        ctx.globalAlpha = alpha * 0.92;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      ctx.save();
      ctx.rotate(animT * 0.028);
      ctx.globalAlpha = alpha * 0.98;
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      ctx.restore();

      // Razor-sharp central white dwarf + slender optical diffraction spikes
      const pulse = 0.88 + 0.12 * Math.sin(animT * 1.65);
      drawDiffractionStar(ctx, 0, 0, r * 0.46, Math.max(2.6, r * 0.036), rim, alpha * pulse, 0.36);
      break;
    }

    case "pulsar": {
      const baseDraw = r * 2.38;
      const baseHalf = baseDraw * 0.5;
      const jetDraw = r * 3.05;
      const jetHalf = jetDraw * 0.5;

      // 1. Sweeping collimated twin relativistic lighthouse jets
      const sweepPhase = Math.sin(animT * 0.74);
      const sweepAng = 0.46 + sweepPhase * 0.34;
      const alignBoost = Math.pow(Math.max(0, Math.cos(animT * 0.74)), 4);
      const pulse = 0.78 + 0.22 * Math.sin(animT * 2.1);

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
        r * (0.44 + alignBoost * 0.38),
        Math.max(2.8, r * (0.042 + alignBoost * 0.018)),
        rim,
        alpha * (0.86 + alignBoost * 0.14),
        sweepAng
      );
      break;
    }

    case "binary": {
      const orbitDraw = r * 2.48;
      const orbitHalf = orbitDraw * 0.5;
      if (pack.layerB) {
        ctx.globalAlpha = alpha * 0.78;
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

      const p1x = cosA * orbitRx * 0.42 * ct - sinA * orbitRy * 0.42 * st;
      const p1y = cosA * orbitRx * 0.42 * st + sinA * orbitRy * 0.42 * ct;
      const p2x = -cosA * orbitRx * 0.88 * ct - -sinA * orbitRy * 0.88 * st;
      const p2y = -cosA * orbitRx * 0.88 * st + -sinA * orbitRy * 0.88 * ct;

      const s1 = (r * (0.4 + sinA * 0.032)) / 0.285;
      const s2 = (r * (0.27 - sinA * 0.036)) / 0.285;

      // Luminous curved opalescent Roche tidal plasma bridge linking the twin stars
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const midX = (p1x + p2x) * 0.5 - st * r * 0.14;
      const midY = (p1y + p2y) * 0.5 + ct * r * 0.14;
      const streamG = ctx.createLinearGradient(p1x, p1y, p2x, p2y);
      streamG.addColorStop(0, rgba(rim, 0.38 * alpha));
      streamG.addColorStop(0.5, rgba(mixRgb(rim, glow, 0.5), 0.26 * alpha));
      streamG.addColorStop(1, rgba(glow, 0.38 * alpha));
      ctx.strokeStyle = streamG;
      ctx.lineWidth = Math.max(1.8, r * 0.042);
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
        drawDiffractionStar(ctx, p1x, p1y, r * 0.64, Math.max(2.6, r * 0.044), rim, alpha * 0.78, 0.14);
      };
      const drawSecondary = () => {
        if (!pack.layerA) return;
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = alpha;
        ctx.drawImage(pack.layerA, p2x - s2 * 0.5, p2y - s2 * 0.5, s2, s2);
        drawDiffractionStar(ctx, p2x, p2y, r * 0.52, Math.max(2.2, r * 0.034), glow, alpha * 0.86, -0.22);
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
  ready: boolean;
  /** Pre-baked obsidian event horizon + sharp photon ring + gravitationally lensed Einstein arches */
  base: HTMLCanvasElement | null;
  /** Pre-baked outer high-contrast spiral accretion disk with distinct plasma filaments & dark lanes */
  diskOuter: HTMLCanvasElement | null;
  /** Pre-baked inner incandescent spiral vortex ring (rotated faster for Keplerian shear) */
  diskInner: HTMLCanvasElement | null;
  /** Pre-baked fixed-orientation relativistic Doppler beaming highlight on the approaching limb */
  doppler: HTMLCanvasElement | null;
  /** Pre-baked relativistic twin polar plasma jets (blitted along polar axis, zero runtime gradients) */
  jets: HTMLCanvasElement | null;
  /** Pre-baked feathered Einstein ripple / shockwave ring (eliminates per-frame ctx.arc & rgba strings) */
  rippleRing: HTMLCanvasElement | null;
  /** Pre-baked secondary harmonic refractive lensing ring with subtle chromatic dispersion */
  refractRing: HTMLCanvasElement | null;
  /** Pre-baked photon-sphere orbital shimmer arc (eliminates per-frame live arc strokes) */
  shimmerRing: HTMLCanvasElement | null;
  /** Advances incremental chunked baking within budgetMs; returns true when all 8 sprites are ready */
  stepBake: (budgetMs: number) => boolean;
  /** Finishes all remaining steps immediately (used only for frozen debug captures) */
  finishSync: () => void;
}

const bhEventAssetCache = new Map<string, PrebakedBlackHoleEventAssets>();
let bhIdleHandle: number | null = null;
let bhIdleTimer: number | null = null;

function cancelBhIdlePrebake(): void {
  if (bhIdleHandle !== null && typeof window !== "undefined") {
    const cancelRic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (typeof cancelRic === "function") cancelRic(bhIdleHandle);
    bhIdleHandle = null;
  }
  if (bhIdleTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(bhIdleTimer);
    bhIdleTimer = null;
  }
}

function syncBhOffscreenUsage(): void {
  let totalCanvases = 0;
  let totalBytes = 0;
  for (const a of bhEventAssetCache.values()) {
    const list = [a.base, a.diskOuter, a.diskInner, a.doppler, a.jets, a.rippleRing, a.refractRing, a.shimmerRing];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c && c.width > 0 && c.height > 0) {
        totalCanvases++;
        totalBytes += c.width * c.height * 4;
      }
    }
  }
  reportOffscreenUsage("bhEvent", totalCanvases, totalBytes);
}

const BH_EVENT_PALETTES: Record<
  BlackHoleEventPalette,
  {
    rim: readonly [number, number, number];
    glow: readonly [number, number, number];
    jet: readonly [number, number, number];
    seed: number;
  }
> = {
  gold: { rim: [248, 198, 122], glow: [216, 126, 62], jet: [176, 224, 255], seed: 9103 },
  violet: { rim: [208, 168, 255], glow: [134, 92, 224], jet: [168, 214, 255], seed: 9209 },
  azure: { rim: [152, 218, 255], glow: [78, 146, 238], jet: [212, 242, 255], seed: 9311 },
};

function disposeSingleBhAsset(a: PrebakedBlackHoleEventAssets): void {
  const list = [a.base, a.diskOuter, a.diskInner, a.doppler, a.jets, a.rippleRing, a.refractRing, a.shimmerRing];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c) {
      c.width = 0;
      c.height = 0;
    }
  }
  a.base = a.diskOuter = a.diskInner = a.doppler = a.jets = a.rippleRing = a.refractRing = a.shimmerRing = null;
  a.ready = false;
}

/**
 * Returns incrementally chunk-baked offscreen sprites for transient Black Hole events.
 * Strictly capped to 1 active cached variant, zero `getImageData` GPU readbacks, and
 * chunked across frames/idle slices so first-spawn never exceeds 16ms.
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
  const hotCol: [number, number, number] = [255, 251, 242];
  const bhR = size * 0.185;
  const R = rng(spec.seed);

  let nextStep = 0;

  const asset: PrebakedBlackHoleEventAssets = {
    key,
    size,
    ready: false,
    base: null,
    diskOuter: null,
    diskInner: null,
    doppler: null,
    jets: null,
    rippleRing: null,
    refractRing: null,
    shimmerRing: null,
    stepBake: (budgetMs: number) => {
      if (asset.ready) return true;
      const t0 = performance.now();
      while (nextStep < bakeSteps.length) {
        bakeSteps[nextStep++]();
        if (nextStep >= bakeSteps.length) {
          asset.ready = true;
          break;
        }
        if (performance.now() - t0 >= budgetMs) break;
      }
      syncBhOffscreenUsage();
      return asset.ready;
    },
    finishSync: () => {
      if (asset.ready) return;
      while (nextStep < bakeSteps.length) {
        bakeSteps[nextStep++]();
      }
      asset.ready = true;
      syncBhOffscreenUsage();
    },
  };

  const bakeSteps: Array<() => void> = [
    // Step 0: Event horizon + dithered outer corona + lensed Einstein arches + chromatic photon ring
    () => {
      const [base, g] = mkCanvas(size);
      // Write-only Bayer 4x4 dithered diffuse outer aura (zero getImageData stall, zero banding)
      const auraRaw = bakeDitheredRadialCanvas(
        112,
        [
          [0, hotCol[0], hotCol[1], hotCol[2], 0.46],
          [0.34, rim[0], rim[1], rim[2], 0.30],
          [0.64, glow[0], glow[1], glow[2], 0.11],
          [1, glow[0], glow[1], glow[2], 0],
        ],
        1.5,
        1.25
      );
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "medium";
      g.drawImage(auraRaw, size * 0.03, size * 0.03, size * 0.94, size * 0.94);
      auraRaw.width = auraRaw.height = 0;

      g.save();
      g.translate(c, c);

      // Gravitationally lensed upper Einstein arch
      const upperArch = g.createRadialGradient(-bhR * 0.22, -bhR * 0.12, bhR * 0.88, 0, -bhR * 0.08, bhR * 1.82);
      upperArch.addColorStop(0, "rgba(0,0,0,0)");
      upperArch.addColorStop(0.36, rgba(hotCol, 0.88));
      upperArch.addColorStop(0.58, rgba(rim, 0.56));
      upperArch.addColorStop(0.82, rgba(glow, 0.2));
      upperArch.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = upperArch;
      g.beginPath();
      g.ellipse(0, -bhR * 0.04, bhR * 1.48, bhR * 1.54, 0, Math.PI * 1.01, Math.PI * 1.99);
      g.closePath();
      g.fill();

      // Gravitationally lensed lower Einstein arch
      const lowerArch = g.createRadialGradient(-bhR * 0.18, bhR * 0.12, bhR * 0.88, 0, bhR * 0.08, bhR * 1.56);
      lowerArch.addColorStop(0, "rgba(0,0,0,0)");
      lowerArch.addColorStop(0.44, rgba(rim, 0.54));
      lowerArch.addColorStop(0.7, rgba(glow, 0.24));
      lowerArch.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = lowerArch;
      g.beginPath();
      g.ellipse(0, bhR * 0.04, bhR * 1.34, bhR * 1.34, 0, 0.03, Math.PI - 0.03);
      g.closePath();
      g.fill();

      // Jet-black obsidian event horizon shadow
      const coreGrad = g.createRadialGradient(bhR * 0.1, 0, bhR * 0.15, 0, 0, bhR * 1.02);
      coreGrad.addColorStop(0, "#010104");
      coreGrad.addColorStop(0.86, "#020308");
      coreGrad.addColorStop(1, "rgba(2,3,8,0.96)");
      g.fillStyle = coreGrad;
      g.beginPath();
      g.arc(0, 0, bhR, 0, TAU);
      g.fill();

      // Subtle chromatic gravitational dispersion outer rim
      g.strokeStyle = "rgba(154, 206, 248, 0.24)";
      g.lineWidth = Math.max(1.2, bhR * 0.036);
      g.beginPath();
      g.arc(0, 0, bhR * 1.13, 0, TAU);
      g.stroke();

      // Razor-sharp Doppler-beamed photon sphere ring
      const pRing = g.createLinearGradient(-bhR * 1.06, 0, bhR * 1.06, 0);
      pRing.addColorStop(0, rgba(hotCol, 0.96));
      pRing.addColorStop(0.42, rgba(rim, 0.88));
      pRing.addColorStop(1, rgba(glow, 0.46));
      g.strokeStyle = pRing;
      g.lineWidth = Math.max(1.9, bhR * 0.056);
      g.beginPath();
      g.arc(0, 0, bhR * 1.03, 0, TAU);
      g.stroke();
      g.restore();
      asset.base = base;
    },

    // Step 1: OUTER high-contrast spiral accretion disk
    () => {
      const [diskOuter, go] = mkCanvas(size);
      go.save();
      go.translate(c, c);
      const rIn = size * 0.18;
      const rOut = size * 0.488;
      const outerWash = go.createRadialGradient(0, 0, rIn * 0.95, 0, 0, rOut);
      outerWash.addColorStop(0, "rgba(0,0,0,0)");
      outerWash.addColorStop(0.16, rgba(rim, 0.22));
      outerWash.addColorStop(0.5, rgba(glow, 0.15));
      outerWash.addColorStop(0.84, rgba(glow, 0.05));
      outerWash.addColorStop(1, "rgba(0,0,0,0)");
      go.fillStyle = outerWash;
      go.beginPath();
      go.arc(0, 0, rOut, 0, TAU);
      go.fill();

      for (let arm = 0; arm < 4; arm++) {
        const baseAng = (arm / 4) * TAU + R() * 0.45;
        const armCol = arm % 2 === 0 ? rim : mixRgb(rim, hotCol, 0.45);
        const steps = 16;
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1.15) / steps;
          const rad0 = rIn * 1.08 + t0 * (rOut - rIn * 1.12);
          const rad1 = rIn * 1.08 + Math.min(1, t1) * (rOut - rIn * 1.12);
          const a0 = baseAng + t0 * 2.55;
          const a1 = baseAng + Math.min(1, t1) * 2.55;
          const env = Math.sin(t0 * Math.PI);
          const alpha = (0.28 + 0.54 * env) * (arm % 2 === 0 ? 1 : 0.82);
          go.strokeStyle = rgba(mixRgb(glow, armCol, 0.35 + 0.65 * (1 - t0)), alpha);
          go.lineWidth = Math.max(1.5, size * (0.022 * (1 - t0 * 0.55) + 0.005));
          go.lineCap = "round";
          go.beginPath();
          go.moveTo(Math.cos(a0) * rad0, Math.sin(a0) * rad0);
          go.lineTo(Math.cos(a1) * rad1, Math.sin(a1) * rad1);
          go.stroke();
        }
      }

      for (let i = 0; i < 16; i++) {
        const u = i / 15;
        const rad = rIn * 1.12 + u * (rOut - rIn * 1.2) * 0.92;
        const a0 = R() * TAU;
        const span = 0.42 + R() * 1.05;
        const heat = 1 - u * 0.8;
        const col = mixRgb(glow, heat > 0.58 ? hotCol : rim, heat);
        const sg = go.createLinearGradient(
          Math.cos(a0) * rad,
          Math.sin(a0) * rad,
          Math.cos(a0 + span) * rad,
          Math.sin(a0 + span) * rad
        );
        sg.addColorStop(0, rgba(col, 0));
        sg.addColorStop(0.45, rgba(col, 0.35 + 0.5 * heat));
        sg.addColorStop(0.75, rgba(hotCol, 0.25 + 0.42 * heat));
        sg.addColorStop(1, rgba(col, 0));
        go.strokeStyle = sg;
        go.lineWidth = Math.max(1.1, size * (0.008 + heat * 0.008));
        go.lineCap = "round";
        go.beginPath();
        go.arc(0, 0, rad, a0, a0 + span);
        go.stroke();

        if (i % 2 === 0) {
          const ka = a0 + span * 0.55;
          const kx = Math.cos(ka) * rad;
          const ky = Math.sin(ka) * rad;
          const kr = size * (0.012 + heat * 0.012);
          const kg = go.createRadialGradient(kx, ky, 0, kx, ky, kr);
          kg.addColorStop(0, rgba(hotCol, 0.92));
          kg.addColorStop(0.45, rgba(rim, 0.54));
          kg.addColorStop(1, "rgba(0,0,0,0)");
          go.fillStyle = kg;
          go.beginPath();
          go.arc(kx, ky, kr, 0, TAU);
          go.fill();
        }
      }
      go.restore();
      asset.diskOuter = diskOuter;
    },

    // Step 2: INNER incandescent fast-swirling vortex ring
    () => {
      const [diskInner, gi] = mkCanvas(size);
      gi.save();
      gi.translate(c, c);
      const inMin = size * 0.165;
      const inMax = size * 0.345;
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        const rad = inMin + u * (inMax - inMin);
        const a0 = R() * TAU;
        const span = 0.55 + R() * 1.15;
        const heat = 1 - u * 0.65;
        const col = mixRgb(rim, hotCol, heat);
        const sg = gi.createLinearGradient(
          Math.cos(a0) * rad,
          Math.sin(a0) * rad,
          Math.cos(a0 + span) * rad,
          Math.sin(a0 + span) * rad
        );
        sg.addColorStop(0, rgba(col, 0));
        sg.addColorStop(0.35, rgba(col, 0.58 + 0.34 * heat));
        sg.addColorStop(0.62, rgba(hotCol, 0.85));
        sg.addColorStop(1, rgba(col, 0));
        gi.strokeStyle = sg;
        gi.lineWidth = Math.max(1.4, size * (0.011 + heat * 0.011));
        gi.lineCap = "round";
        gi.beginPath();
        gi.arc(0, 0, rad, a0, a0 + span);
        gi.stroke();

        const ka = a0 + span * 0.58;
        const kx = Math.cos(ka) * rad;
        const ky = Math.sin(ka) * rad;
        const kr = size * (0.014 + heat * 0.01);
        const kg = gi.createRadialGradient(kx, ky, 0, kx, ky, kr);
        kg.addColorStop(0, rgba(hotCol, 0.96));
        kg.addColorStop(0.5, rgba(rim, 0.55));
        kg.addColorStop(1, "rgba(0,0,0,0)");
        gi.fillStyle = kg;
        gi.beginPath();
        gi.arc(kx, ky, kr, 0, TAU);
        gi.fill();
      }
      gi.restore();
      asset.diskInner = diskInner;
    },

    // Step 3: Doppler beaming highlight + relativistic twin polar plasma jets
    () => {
      const [doppler, gdp] = mkCanvas(size);
      gdp.save();
      gdp.translate(c, c);
      const beamX = -size * 0.255;
      const beamR = size * 0.23;
      const dg = gdp.createRadialGradient(beamX, 0, size * 0.015, beamX, 0, beamR);
      dg.addColorStop(0, rgba(hotCol, 0.72));
      dg.addColorStop(0.36, rgba(rim, 0.42));
      dg.addColorStop(0.75, rgba(glow, 0.12));
      dg.addColorStop(1, "rgba(0,0,0,0)");
      gdp.fillStyle = dg;
      gdp.beginPath();
      gdp.arc(beamX, 0, beamR, 0, TAU);
      gdp.fill();
      gdp.restore();
      asset.doppler = doppler;

      const [jets, gj] = mkCanvas(size);
      const jetCol = mixRgb(rim, spec.jet, 0.62);
      const jetCore = lighten(jetCol, 0.62);
      gj.save();
      gj.translate(c, c);
      const jetLen = size * 0.492;
      for (const dir of [-1, 1]) {
        const wide = gj.createLinearGradient(0, dir * bhR * 0.5, 0, dir * jetLen);
        wide.addColorStop(0, rgba(jetCore, 0.72));
        wide.addColorStop(0.24, rgba(jetCol, 0.42));
        wide.addColorStop(0.62, rgba(glow, 0.16));
        wide.addColorStop(1, "rgba(0,0,0,0)");
        gj.fillStyle = wide;
        gj.beginPath();
        gj.moveTo(-size * 0.014, dir * bhR * 0.5);
        gj.lineTo(size * 0.014, dir * bhR * 0.5);
        gj.lineTo(size * 0.092, dir * jetLen);
        gj.lineTo(-size * 0.092, dir * jetLen);
        gj.closePath();
        gj.fill();

        const spine = gj.createLinearGradient(0, dir * bhR * 0.56, 0, dir * jetLen * 0.94);
        spine.addColorStop(0, rgba(hotCol, 0.96));
        spine.addColorStop(0.32, rgba(jetCore, 0.76));
        spine.addColorStop(0.76, rgba(jetCol, 0.24));
        spine.addColorStop(1, "rgba(0,0,0,0)");
        gj.strokeStyle = spine;
        gj.lineWidth = Math.max(1.8, size * 0.0105);
        gj.lineCap = "round";
        gj.beginPath();
        gj.moveTo(0, dir * bhR * 0.56);
        gj.lineTo(0, dir * jetLen * 0.94);
        gj.stroke();

        for (let k = 1; k <= 3; k++) {
          const dist = bhR * 0.85 + (jetLen - bhR) * (0.24 * k);
          const rw = size * (0.015 + k * 0.012);
          gj.strokeStyle = rgba(jetCore, 0.52 - k * 0.12);
          gj.lineWidth = Math.max(0.95, size * 0.0044);
          gj.beginPath();
          gj.ellipse(0, dir * dist, rw, rw * 0.28, 0, 0, TAU);
          gj.stroke();
        }
      }
      gj.restore();
      asset.jets = jets;
    },

    // Step 4: Write-only Bayer-dithered rippleRing + chromatic refractRing + photon shimmerRing
    () => {
      const ringS = 128;
      asset.rippleRing = bakeDitheredRadialCanvas(
        ringS,
        [
          [0, rim[0], rim[1], rim[2], 0],
          [0.78, rim[0], rim[1], rim[2], 0],
          [0.87, rim[0], rim[1], rim[2], 0.22],
          [0.93, 255, 246, 226, 0.68],
          [0.965, rim[0], rim[1], rim[2], 0.20],
          [1, rim[0], rim[1], rim[2], 0],
        ],
        1.4,
        1.2
      );

      asset.refractRing = bakeDitheredRadialCanvas(
        ringS,
        [
          [0, 130, 176, 242, 0],
          [0.62, 130, 176, 242, 0],
          [0.75, 146, 196, 246, 0.12],
          [0.855, rim[0], rim[1], rim[2], 0.34],
          [0.91, 174, 154, 234, 0.22],
          [0.96, 128, 184, 238, 0.08],
          [1, 110, 160, 224, 0],
        ],
        1.4,
        1.2
      );

      const shimmerRing = document.createElement("canvas");
      shimmerRing.width = ringS;
      shimmerRing.height = ringS;
      const gs = shimmerRing.getContext("2d");
      if (gs) {
        const rc = ringS * 0.5;
        const pr = rc * 0.72;
        gs.lineCap = "round";
        gs.strokeStyle = "rgba(255,246,226,0.72)";
        gs.lineWidth = 2.4;
        gs.beginPath();
        gs.arc(rc, rc, pr, 0, 1.12);
        gs.stroke();
        gs.strokeStyle = `rgba(${rim[0]},${rim[1]},${rim[2]},0.48)`;
        gs.lineWidth = 1.8;
        gs.beginPath();
        gs.arc(rc, rc, pr * 1.03, 2.7, 3.55);
        gs.stroke();
      }
      asset.shimmerRing = shimmerRing;
    },
  ];

  // Cap cache strictly at 1 active variant to minimize GPU/RAM footprint
  for (const [oldKey, oldAsset] of bhEventAssetCache.entries()) {
    if (oldKey !== key) {
      disposeSingleBhAsset(oldAsset);
      bhEventAssetCache.delete(oldKey);
    }
  }
  bhEventAssetCache.set(key, asset);
  // Step 0 (`base`) baked immediately on creation (~2ms) so frame-0 already renders the lensed horizon
  asset.stepBake(3.0);
  return asset;
}

/**
 * Schedules chunked idle pre-baking for a Black Hole event palette before appearance.
 */
export function prebakeBlackHoleEventAssetsIdle(
  palette: BlackHoleEventPalette = "gold",
  eco = false
): void {
  if (typeof window === "undefined") return;
  cancelBhIdlePrebake();
  const asset = getPrebakedBlackHoleEventAssets(palette, eco);
  if (asset.ready) return;

  const pump = (budgetMs: number) => {
    bhIdleHandle = null;
    bhIdleTimer = null;
    if (!bhEventAssetCache.has(asset.key) || asset.ready) return;
    const done = asset.stepBake(Math.min(5, Math.max(2, budgetMs)));
    if (!done) scheduleNext();
  };

  const scheduleNext = () => {
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: (d: { timeRemaining: () => number }) => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (typeof ric === "function") {
      bhIdleHandle = ric((d) => pump(Math.max(2.5, d.timeRemaining() - 2)), { timeout: 140 });
    } else {
      bhIdleTimer = window.setTimeout(() => pump(4.0), 18);
    }
  };
  scheduleNext();
}

/**
 * Releases all pre-baked Black Hole offscreen canvases immediately when the event ends.
 * Keeps idle offscreen memory at 0 KB and prevents leaks across repeated triggers.
 */
export function disposeBlackHoleEventAssets(): void {
  cancelBhIdlePrebake();
  if (bhEventAssetCache.size === 0) return;
  for (const a of bhEventAssetCache.values()) {
    disposeSingleBhAsset(a);
  }
  bhEventAssetCache.clear();
  reportOffscreenUsage("bhEvent", 0, 0);
}

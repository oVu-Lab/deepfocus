import type { Destination } from "../data/destinations";
import { rng } from "./bodyDraw";

const TAU = Math.PI * 2;

interface ExoticSpritePack {
  key: string;
  size: number;
  base: HTMLCanvasElement;
  layerA?: HTMLCanvasElement;
  layerB?: HTMLCanvasElement;
}

// Strict LRU cache capped at 3 exotic bodies to keep GPU/canvas RAM tiny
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

function mkCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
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

function bakeBlackHole(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;

  // 1. Base: gravitational lensing halo + photon ring + obsidian event horizon
  const [base, g] = mkCanvas(size);
  const outer = g.createRadialGradient(c, c, size * 0.14, c, c, size * 0.48);
  outer.addColorStop(0, "rgba(0,0,0,0)");
  outer.addColorStop(0.28, rgba(rim, 0.34));
  outer.addColorStop(0.46, rgba(glow, 0.2));
  outer.addColorStop(0.75, rgba(glow, 0.05));
  outer.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = outer;
  g.fillRect(0, 0, size, size);

  // Lensed upper & lower Einstein arcs curving over the shadow
  g.save();
  g.translate(c, c);
  g.rotate(-0.18);
  for (let i = 0; i < 3; i++) {
    const rad = size * (0.205 + i * 0.018);
    g.strokeStyle = i === 0 ? "rgba(255,244,218,0.88)" : rgba(rim, 0.48 - i * 0.14);
    g.lineWidth = (size / 256) * (3.2 - i * 0.8);
    g.beginPath();
    g.arc(0, 0, rad, Math.PI * 1.06, Math.PI * 1.94);
    g.stroke();
    g.strokeStyle = i === 0 ? rgba(rim, 0.52) : rgba(glow, 0.24 - i * 0.07);
    g.beginPath();
    g.arc(0, 0, rad * 0.98, Math.PI * 0.1, Math.PI * 0.9);
    g.stroke();
  }

  // Event horizon shadow & sharp photon rim
  const bhR = size * 0.185;
  const shadow = g.createRadialGradient(0, 0, bhR * 0.72, 0, 0, bhR * 1.08);
  shadow.addColorStop(0, "#020306");
  shadow.addColorStop(0.86, "#030408");
  shadow.addColorStop(0.96, "rgba(255,232,190,0.92)");
  shadow.addColorStop(1, "rgba(244,190,112,0)");
  g.fillStyle = shadow;
  g.beginPath();
  g.arc(0, 0, bhR * 1.08, 0, TAU);
  g.fill();
  g.restore();

  // 2. LayerA: swirling accretion ring (drawn flattened in 2D via scaleY)
  const [layerA, ga] = mkCanvas(size);
  const R = rng(dest.seed + 19);
  ga.save();
  ga.translate(c, c);
  for (let i = 0; i < 16; i++) {
    const frac = i / 15;
    const rad = size * (0.21 + frac * 0.25);
    const a0 = R() * TAU;
    const span = 1.4 + R() * 2.8;
    const col = frac < 0.28 ? [255, 244, 216] as const : frac < 0.65 ? rim : glow;
    ga.strokeStyle = rgba(col, (1 - frac * 0.62) * (0.45 + R() * 0.35));
    ga.lineWidth = (size / 256) * (4.2 - frac * 2.4);
    ga.lineCap = "round";
    ga.beginPath();
    ga.arc(0, 0, rad, a0, a0 + span);
    ga.stroke();
  }
  // Soft inner hot plasma ring
  const diskGrad = ga.createRadialGradient(0, 0, size * 0.18, 0, 0, size * 0.47);
  diskGrad.addColorStop(0, "rgba(255,248,228,0)");
  diskGrad.addColorStop(0.16, "rgba(255,240,204,0.68)");
  diskGrad.addColorStop(0.45, rgba(rim, 0.42));
  diskGrad.addColorStop(0.8, rgba(glow, 0.14));
  diskGrad.addColorStop(1, "rgba(0,0,0,0)");
  ga.fillStyle = diskGrad;
  ga.beginPath();
  ga.arc(0, 0, size * 0.47, 0, TAU);
  ga.fill();
  // Cut out inner core
  ga.globalCompositeOperation = "destination-out";
  ga.beginPath();
  ga.arc(0, 0, size * 0.175, 0, TAU);
  ga.fill();
  ga.restore();

  // 3. LayerB: relativistic front crescent glow crossing across horizon
  const [layerB, gb] = mkCanvas(size);
  gb.save();
  gb.translate(c, c);
  const fg = gb.createLinearGradient(-size * 0.42, 0, size * 0.42, 0);
  fg.addColorStop(0, rgba(glow, 0));
  fg.addColorStop(0.24, rgba(rim, 0.72));
  fg.addColorStop(0.46, "rgba(255,248,228,0.92)");
  fg.addColorStop(0.74, rgba(rim, 0.56));
  fg.addColorStop(1, rgba(glow, 0));
  gb.strokeStyle = fg;
  gb.lineWidth = (size / 256) * 7.5;
  gb.lineCap = "round";
  gb.beginPath();
  gb.ellipse(0, 0, size * 0.43, size * 0.115, 0, 0.08, Math.PI - 0.08);
  gb.stroke();
  gb.strokeStyle = "rgba(255,250,236,0.75)";
  gb.lineWidth = (size / 256) * 2.2;
  gb.beginPath();
  gb.ellipse(0, 0, size * 0.34, size * 0.088, 0, 0.16, Math.PI - 0.16);
  gb.stroke();
  gb.restore();

  return { key: `${dest.id}:${size}`, size, base, layerA, layerB };
}

function bakePulsar(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;

  // 1. Base: luminous neutron star core + subtle dipole magnetic field loops
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.34);
  halo.addColorStop(0, "rgba(255,255,255,0.98)");
  halo.addColorStop(0.14, rgba(rim, 0.85));
  halo.addColorStop(0.42, rgba(glow, 0.28));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.fillRect(-c, -c, size, size);

  // Delicate symmetric dipole field lines
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 2; k++) {
      const rx = size * (0.14 + k * 0.08);
      const ry = size * (0.17 + k * 0.08);
      g.strokeStyle = rgba(rim, 0.26 - k * 0.09);
      g.lineWidth = (size / 256) * (1.2 - k * 0.3);
      g.beginPath();
      g.ellipse(side * rx * 0.82, 0, rx, ry, 0, 0, TAU);
      g.stroke();
    }
  }
  g.fillStyle = "#f4faff";
  g.beginPath();
  g.arc(0, 0, size * 0.048, 0, TAU);
  g.fill();
  g.restore();

  // 2. LayerA: dual polar relativistic lighthouse beams
  const [layerA, ga] = mkCanvas(size);
  ga.save();
  ga.translate(c, c);
  for (let dir = -1; dir <= 1; dir += 2) {
    const grad = ga.createLinearGradient(0, 0, 0, dir * size * 0.49);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.2, rgba(rim, 0.62));
    grad.addColorStop(0.65, rgba(glow, 0.18));
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = grad;
    ga.beginPath();
    ga.moveTo(-size * 0.014, 0);
    ga.lineTo(-size * 0.095, dir * size * 0.49);
    ga.lineTo(size * 0.095, dir * size * 0.49);
    ga.lineTo(size * 0.014, 0);
    ga.closePath();
    ga.fill();

    // Crisp bright center spine
    const spine = ga.createLinearGradient(0, 0, 0, dir * size * 0.47);
    spine.addColorStop(0, "rgba(255,255,255,0.95)");
    spine.addColorStop(0.45, rgba(rim, 0.45));
    spine.addColorStop(1, "rgba(0,0,0,0)");
    ga.strokeStyle = spine;
    ga.lineWidth = (size / 256) * 2.2;
    ga.beginPath();
    ga.moveTo(0, 0);
    ga.lineTo(0, dir * size * 0.47);
    ga.stroke();
  }
  ga.restore();

  return { key: `${dest.id}:${size}`, size, base, layerA };
}

function bakeBinary(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const warm = dest.atmosphere.rim;
  const cool = dest.atmosphere.glow;

  // Base: amber primary star + soft solar diffraction flare
  const [base, g] = mkCanvas(size);
  const g1 = g.createRadialGradient(c, c, 0, c, c, size * 0.44);
  g1.addColorStop(0, "rgba(255,250,236,1)");
  g1.addColorStop(0.18, "rgba(255,232,184,0.95)");
  g1.addColorStop(0.34, rgba(warm, 0.56));
  g1.addColorStop(0.66, rgba(warm, 0.14));
  g1.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = g1;
  g.fillRect(0, 0, size, size);

  // Subtle cross diffraction glint
  g.strokeStyle = rgba(warm, 0.32);
  g.lineWidth = (size / 256) * 1.4;
  g.beginPath();
  g.moveTo(c - size * 0.36, c);
  g.lineTo(c + size * 0.36, c);
  g.moveTo(c, c - size * 0.36);
  g.lineTo(c, c + size * 0.36);
  g.stroke();

  // LayerA: sapphire companion star
  const [layerA, ga] = mkCanvas(size);
  const g2 = ga.createRadialGradient(c, c, 0, c, c, size * 0.34);
  g2.addColorStop(0, "rgba(246,252,255,1)");
  g2.addColorStop(0.2, "rgba(196,232,255,0.92)");
  g2.addColorStop(0.4, rgba(cool, 0.55));
  g2.addColorStop(0.75, rgba(cool, 0.12));
  g2.addColorStop(1, "rgba(0,0,0,0)");
  ga.fillStyle = g2;
  ga.fillRect(0, 0, size, size);

  // LayerB: delicate tidal orbit ellipse ring
  const [layerB, gb] = mkCanvas(size);
  gb.save();
  gb.translate(c, c);
  gb.strokeStyle = "rgba(232,212,184,0.22)";
  gb.lineWidth = (size / 256) * 1.1;
  gb.setLineDash([4, 6]);
  gb.beginPath();
  gb.ellipse(0, 0, size * 0.36, size * 0.13, -0.22, 0, TAU);
  gb.stroke();
  gb.restore();

  return { key: `${dest.id}:${size}`, size, base, layerA, layerB };
}

function bakeNebula(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const R = rng(dest.seed + 37);

  // Base: inner cyan-emerald ionized shell + central white dwarf
  const [base, g] = mkCanvas(size);
  g.save();
  g.translate(c, c);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + (R() - 0.5) * 0.25;
    const dist = size * (0.17 + R() * 0.11);
    const x = Math.cos(a) * dist * 1.08;
    const y = Math.sin(a) * dist * 0.86;
    const rad = size * (0.09 + R() * 0.08);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, rgba(rim, 0.28 + R() * 0.14));
    gr.addColorStop(0.6, rgba(rim, 0.08));
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, TAU);
    g.fill();
  }
  // Central white dwarf jewel
  const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.14);
  core.addColorStop(0, "rgba(255,255,255,0.96)");
  core.addColorStop(0.18, rgba(rim, 0.55));
  core.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, size * 0.14, 0, TAU);
  g.fill();
  g.restore();

  // LayerA: outer counter-rotating rose/magenta filament shell
  const [layerA, ga] = mkCanvas(size);
  ga.save();
  ga.translate(c, c);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + (R() - 0.5) * 0.3;
    const dist = size * (0.26 + R() * 0.11);
    const x = Math.cos(a) * dist * 1.12;
    const y = Math.sin(a) * dist * 0.82;
    const rad = size * (0.08 + R() * 0.08);
    const gr = ga.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, rgba(glow, 0.26 + R() * 0.14));
    gr.addColorStop(0.65, rgba(glow, 0.06));
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ga.fillStyle = gr;
    ga.beginPath();
    ga.arc(x, y, rad, 0, TAU);
    ga.fill();
  }
  ga.restore();

  return { key: `${dest.id}:${size}`, size, base, layerA };
}

function bakeSuperRing(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const deep = mixRgb(glow, [14, 16, 28], 0.72);
  const bright = mixRgb(rim, [255, 246, 232], 0.45);
  const pR = size * 0.165;

  // Base: back half of mega-rings + twilight-violet banded planet
  const [base, g] = mkCanvas(size);
  const drawRings = (ctx2: CanvasRenderingContext2D, frontOnly: boolean) => {
    ctx2.save();
    ctx2.translate(c, c);
    ctx2.rotate(-0.34);
    const bands = [
      { rx: size * 0.45, ry: size * 0.125, w: size * 0.022, col: rgba(rim, 0.48) },
      { rx: size * 0.405, ry: size * 0.112, w: size * 0.015, col: rgba(bright, 0.68) },
      { rx: size * 0.352, ry: size * 0.097, w: size * 0.026, col: rgba(rim, 0.62) },
      { rx: size * 0.295, ry: size * 0.081, w: size * 0.016, col: rgba(glow, 0.46) },
      { rx: size * 0.245, ry: size * 0.067, w: size * 0.011, col: rgba(bright, 0.34) },
    ];
    for (const b of bands) {
      ctx2.strokeStyle = b.col;
      ctx2.lineWidth = b.w;
      ctx2.beginPath();
      if (frontOnly) ctx2.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI);
      else ctx2.ellipse(0, 0, b.rx, b.ry, 0, Math.PI, TAU);
      ctx2.stroke();
    }
    ctx2.restore();
  };

  // Back half rings
  drawRings(g, false);

  // Planet atmosphere glow
  const halo = g.createRadialGradient(c, c, pR * 0.85, c, c, pR * 1.42);
  halo.addColorStop(0, rgba(rim, 0.38));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(c, c, pR * 1.42, 0, TAU);
  g.fill();

  // Planet sphere with subtle twilight bands
  g.save();
  g.beginPath();
  g.arc(c, c, pR, 0, TAU);
  g.clip();
  const sphereGrad = g.createRadialGradient(c - pR * 0.38, c - pR * 0.34, pR * 0.1, c, c, pR * 1.25);
  sphereGrad.addColorStop(0, rgba(bright, 1));
  sphereGrad.addColorStop(0.5, rgba(rim, 0.95));
  sphereGrad.addColorStop(0.84, rgba(deep, 1));
  sphereGrad.addColorStop(1, "#070912");
  g.fillStyle = sphereGrad;
  g.fillRect(c - pR, c - pR, pR * 2, pR * 2);

  // Subtle cloud belts
  g.rotate(-0.34);
  for (let i = -3; i <= 3; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,244,255,0.12)" : "rgba(18,12,34,0.18)";
    g.fillRect(c - pR * 1.2, c + i * pR * 0.24, pR * 2.4, pR * 0.11);
  }
  g.restore();

  // Front half rings over the planet
  drawRings(g, true);

  return { key: `${dest.id}:${size}`, size, base };
}

function bakeExoPlanet(dest: Destination, size: number): ExoticSpritePack {
  const c = size / 2;
  const pR = size * 0.33;
  const rim = dest.atmosphere.rim;
  const glow = dest.atmosphere.glow;
  const dayBright = mixRgb(rim, [255, 224, 198], 0.42);
  const twilightSea = [84, 168, 196] as const;
  const nightIce = [16, 22, 38] as const;

  const [base, g] = mkCanvas(size);

  // Soft atmospheric halo
  const halo = g.createRadialGradient(c, c, pR * 0.85, c, c, pR * 1.38);
  halo.addColorStop(0, rgba(rim, 0.42));
  halo.addColorStop(0.55, rgba(glow, 0.16));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(c, c, pR * 1.38, 0, TAU);
  g.fill();

  // Tidally-locked globe: warm crimson day-side -> turquoise twilight sea -> glacial night
  g.save();
  g.beginPath();
  g.arc(c, c, pR, 0, TAU);
  g.clip();

  const bodyGrad = g.createRadialGradient(c - pR * 0.56, c - pR * 0.22, pR * 0.08, c - pR * 0.1, c, pR * 1.38);
  bodyGrad.addColorStop(0, rgba(dayBright, 1));
  bodyGrad.addColorStop(0.36, rgba(rim, 0.96));
  bodyGrad.addColorStop(0.56, rgba(twilightSea, 0.9));
  bodyGrad.addColorStop(0.76, rgba(nightIce, 0.96));
  bodyGrad.addColorStop(1, "#070b14");
  g.fillStyle = bodyGrad;
  g.fillRect(c - pR, c - pR, pR * 2, pR * 2);

  // Subtle terminator cloud arcs
  const R = rng(dest.seed + 53);
  for (let i = 0; i < 6; i++) {
    const yy = c + (R() - 0.5) * pR * 1.35;
    const xx = c - pR * 0.05 + (R() - 0.5) * pR * 0.35;
    const w = pR * (0.35 + R() * 0.38);
    g.strokeStyle = i % 2 === 0 ? "rgba(255,234,218,0.28)" : "rgba(176,228,242,0.24)";
    g.lineWidth = (size / 256) * (3 + R() * 3.5);
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(xx - w * 0.5, yy);
    g.quadraticCurveTo(xx, yy - pR * 0.09, xx + w * 0.5, yy + pR * 0.05);
    g.stroke();
  }

  // Rim highlight along sunward crescent
  g.strokeStyle = rgba(dayBright, 0.62);
  g.lineWidth = (size / 256) * 2.4;
  g.beginPath();
  g.arc(c, c, pR - 1, Math.PI * 0.72, Math.PI * 1.48);
  g.stroke();
  g.restore();

  return { key: `${dest.id}:${size}`, size, base };
}

function getSpritePack(dest: Destination, eco: boolean): ExoticSpritePack {
  const size = eco ? 192 : 256;
  const key = `${dest.id}:${size}`;
  const hit = touchCache(key);
  if (hit) return hit;

  let pack: ExoticSpritePack;
  switch (dest.renderKind) {
    case "blackhole":
      pack = bakeBlackHole(dest, size);
      break;
    case "pulsar":
      pack = bakePulsar(dest, size);
      break;
    case "binary":
      pack = bakeBinary(dest, size);
      break;
    case "nebula":
      pack = bakeNebula(dest, size);
      break;
    case "superring":
      pack = bakeSuperRing(dest, size);
      break;
    case "exo_planet":
    default:
      pack = bakeExoPlanet(dest, size);
      break;
  }
  storeCache(pack);
  return pack;
}

/**
 * Draw an exotic interstellar wonder using only 2-5 cached offscreen drawImage calls.
 * Zero per-pixel loops, zero runtime ctx.filter, zero per-frame allocations.
 */
export function drawExoticBody(
  ctx: CanvasRenderingContext2D,
  dest: Destination,
  x: number,
  y: number,
  r: number,
  t: number,
  alpha: number,
  eco = false,
  reduced = false
) {
  if (alpha <= 0.01 || r <= 0.5) return;
  const pack = getSpritePack(dest, eco);
  const drawSize = r * 2.75;
  const half = drawSize * 0.5;
  const animT = reduced ? t * 0.18 : t;

  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;

  switch (dest.renderKind) {
    case "blackhole": {
      // Back half of swirling tilted accretion disk
      if (pack.layerA) {
        ctx.save();
        ctx.rotate(-0.18);
        ctx.scale(1, 0.27);
        ctx.rotate(animT * 0.18);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.85;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      // Event horizon + Einstein ring
      ctx.globalAlpha = alpha;
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      // Relativistic front glowing crescent over the horizon
      if (pack.layerB) {
        ctx.save();
        ctx.rotate(-0.18);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * (0.86 + 0.1 * Math.sin(animT * 1.1));
        ctx.drawImage(pack.layerB, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      break;
    }

    case "pulsar": {
      // Lighthouse sweeping polar beams
      if (pack.layerA) {
        const sweep = 0.52 + Math.sin(animT * 0.85) * 0.38;
        const pulse = 0.72 + 0.28 * Math.sin(animT * 2.4);
        ctx.save();
        ctx.rotate(sweep);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * pulse;
        ctx.drawImage(pack.layerA, -half * 1.12, -half * 1.12, drawSize * 1.12, drawSize * 1.12);
        ctx.restore();
      }
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha;
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      break;
    }

    case "binary": {
      if (pack.layerB) {
        ctx.globalAlpha = alpha * 0.75;
        ctx.drawImage(pack.layerB, -half, -half, drawSize, drawSize);
      }
      const ang = animT * 0.24 + (dest.seed % 7);
      const orbitRx = r * 0.76;
      const orbitRy = r * 0.26;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const tilt = -0.22;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);

      const p1x = (cosA * orbitRx * 0.42) * ct - (sinA * orbitRy * 0.42) * st;
      const p1y = (cosA * orbitRx * 0.42) * st + (sinA * orbitRy * 0.42) * ct;
      const p2x = (-cosA * orbitRx * 0.88) * ct - (-sinA * orbitRy * 0.88) * st;
      const p2y = (-cosA * orbitRx * 0.88) * st + (-sinA * orbitRy * 0.88) * ct;

      const s1 = drawSize * (0.64 + sinA * 0.04);
      const s2 = drawSize * (0.44 - sinA * 0.05);

      ctx.globalCompositeOperation = "lighter";
      if (sinA >= 0) {
        if (pack.layerA) {
          ctx.globalAlpha = alpha * 0.92;
          ctx.drawImage(pack.layerA, p2x - s2 * 0.5, p2y - s2 * 0.5, s2, s2);
        }
        ctx.globalAlpha = alpha;
        ctx.drawImage(pack.base, p1x - s1 * 0.5, p1y - s1 * 0.5, s1, s1);
      } else {
        ctx.globalAlpha = alpha;
        ctx.drawImage(pack.base, p1x - s1 * 0.5, p1y - s1 * 0.5, s1, s1);
        if (pack.layerA) {
          ctx.globalAlpha = alpha * 0.96;
          ctx.drawImage(pack.layerA, p2x - s2 * 0.5, p2y - s2 * 0.5, s2, s2);
        }
      }
      break;
    }

    case "nebula": {
      const breathe = 1 + Math.sin(animT * 0.42) * 0.025;
      ctx.globalCompositeOperation = "lighter";
      if (pack.layerA) {
        ctx.save();
        ctx.rotate(-animT * 0.035);
        ctx.scale(breathe, breathe);
        ctx.globalAlpha = alpha * 0.88;
        ctx.drawImage(pack.layerA, -half, -half, drawSize, drawSize);
        ctx.restore();
      }
      ctx.save();
      ctx.rotate(animT * 0.045);
      ctx.globalAlpha = alpha * 0.95;
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      ctx.restore();
      break;
    }

    case "superring": {
      const sway = Math.sin(animT * 0.25) * 0.035;
      ctx.rotate(sway);
      ctx.drawImage(pack.base, -half, -half, drawSize, drawSize);
      break;
    }

    case "exo_planet":
    default: {
      const bob = Math.sin(animT * 0.35) * 0.02;
      ctx.rotate(bob);
      ctx.drawImage(pack.base, -half * 0.95, -half * 0.95, drawSize * 0.95, drawSize * 0.95);
      break;
    }
  }

  ctx.restore();
}

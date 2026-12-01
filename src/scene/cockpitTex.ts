/**
 * One-time deterministic artisanal micro-texture baker for the cockpit SVG.
 *
 * Generates 3 tiny seamless tileable PNG data URIs once at startup (< 22 KB total)
 * and caches them forever in module scope:
 *  - walnutGrain:   128×64 flowing hand-rubbed walnut wood fibers
 *  - pebbleLeather:  48×48 fine pebbled bookbinder & desk-blotter leather grain
 *  - matteClay:      64×64 porous kiln terracotta & matte enamel micro-grain
 *
 * Sampled natively by the browser GPU inside SVG <pattern> fills with zero
 * runtime SVG <filter> passes, zero rAF loops, and zero per-frame CPU overhead.
 */

export interface CockpitTextures {
  walnutGrain: string;
  pebbleLeather: string;
  matteClay: string;
}

let cached: CockpitTextures | null = null;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return [canvas, ctx];
}

/** 128×64 seamless flowing hand-rubbed honey-walnut wood grain */
function bakeWalnutGrain(): string {
  const pair = makeCanvas(128, 64);
  if (!pair) return "";
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(128, 64);
  const d = img.data;
  const rand = mulberry32(0x7c4b29);

  // Per-row micro-fiber phase jitter for natural wood pores
  const rowJitter = new Float32Array(64);
  for (let y = 0; y < 64; y++) {
    rowJitter[y] = (rand() - 0.5) * 0.7;
  }

  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const nx = (x / 128) * Math.PI * 2;
      const ny = (y / 64) * Math.PI * 2;
      // Seamless sinusoidal cathedral wood-ring undulation
      const warp = Math.sin(nx) * 2.4 + Math.sin(nx * 2 + 1.1) * 0.9;
      const ring = Math.sin((y + warp) * 0.42) * 0.55 + Math.sin((y * 1.35 - warp * 0.8) * 0.65) * 0.28;
      const pore = (rand() - 0.5) * 0.34 + rowJitter[y] * 0.25 + Math.cos(ny * 3) * 0.1;
      const v = ring + pore;
      const idx = (y * 128 + x) * 4;
      if (v >= 0) {
        // Warm golden-amber wood luster highlights
        d[idx] = 248;
        d[idx + 1] = 198;
        d[idx + 2] = 132;
        d[idx + 3] = Math.min(44, Math.round(v * 34));
      } else {
        // Deep espresso wood grain veins
        d[idx] = 16;
        d[idx + 1] = 8;
        d[idx + 2] = 4;
        d[idx + 3] = Math.min(62, Math.round(-v * 48));
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/** 48×48 seamless fine pebbled leather grain (emerald blotter & burgundy journal) */
function bakePebbleLeather(): string {
  const pair = makeCanvas(48, 48);
  if (!pair) return "";
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(48, 48);
  const d = img.data;
  const rand = mulberry32(0x2a9f61);

  // Generate 12×12 jittered pebble cell centers for organic Voronoi-like leather grain
  const grid = 12;
  const cell = 48 / grid;
  const ptsX = new Float32Array(grid * grid);
  const ptsY = new Float32Array(grid * grid);
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const i = gy * grid + gx;
      ptsX[i] = (gx + 0.2 + rand() * 0.6) * cell;
      ptsY[i] = (gy + 0.2 + rand() * 0.6) * cell;
    }
  }

  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) {
      const gx0 = Math.floor(x / cell);
      const gy0 = Math.floor(y / cell);
      let d1 = 999;
      let d2 = 999;
      let bestDx = 0;
      let bestDy = 0;

      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const ngx = (gx0 + ox + grid) % grid;
          const ngy = (gy0 + oy + grid) % grid;
          const idxP = ngy * grid + ngx;
          let dx = ptsX[idxP] - x;
          let dy = ptsY[idxP] - y;
          if (dx > 24) dx -= 48;
          if (dx < -24) dx += 48;
          if (dy > 24) dy -= 48;
          if (dy < -24) dy += 48;
          const dist = Math.hypot(dx, dy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestDx = dx;
            bestDy = dy;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      // Crease between adjacent leather pebbles + subtle top-left directional highlight on each pebble dome
      const edge = d2 - d1;
      const idx = (y * 48 + x) * 4;
      if (edge < 0.72) {
        // Dark micro-crease between pebbles
        d[idx] = 4;
        d[idx + 1] = 8;
        d[idx + 2] = 10;
        d[idx + 3] = Math.round((0.72 - edge) * 68);
      } else {
        // Soft dome highlight facing top-left
        const slope = (-bestDx * 0.6 - bestDy * 0.8) / Math.max(0.8, cell);
        if (slope > 0) {
          d[idx] = 225;
          d[idx + 1] = 240;
          d[idx + 2] = 232;
          d[idx + 3] = Math.min(28, Math.round(slope * 36));
        } else {
          d[idx] = 4;
          d[idx + 1] = 8;
          d[idx + 2] = 10;
          d[idx + 3] = Math.min(22, Math.round(-slope * 26));
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/** 64×64 seamless artisanal matte clay, terracotta & velvet enamel micro-grain */
function bakeMatteClay(): string {
  const pair = makeCanvas(64, 64);
  if (!pair) return "";
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(64, 64);
  const d = img.data;
  const rand = mulberry32(0x883e4a);

  const coarse = new Float32Array(32 * 32);
  for (let i = 0; i < coarse.length; i++) {
    coarse[i] = rand() - 0.5;
  }

  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const cx = (x >> 1) & 31;
      const cy = (y >> 1) & 31;
      const v = coarse[cy * 32 + cx] * 0.48 + (rand() - 0.5) * 0.68;
      const idx = (y * 64 + x) * 4;
      if (v >= 0) {
        d[idx] = 255;
        d[idx + 1] = 236;
        d[idx + 2] = 212;
        d[idx + 3] = Math.min(34, Math.round(v * 38));
      } else {
        d[idx] = 18;
        d[idx + 1] = 10;
        d[idx + 2] = 8;
        d[idx + 3] = Math.min(42, Math.round(-v * 44));
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function getCockpitTextures(): CockpitTextures {
  if (!cached) {
    cached = {
      walnutGrain: bakeWalnutGrain(),
      pebbleLeather: bakePebbleLeather(),
      matteClay: bakeMatteClay(),
    };
  }
  return cached;
}

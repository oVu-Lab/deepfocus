import { rng } from "./bodyDraw";
import { reportOffscreenUsage } from "./perfDebug";

const TAU = Math.PI * 2;

function makeOffscreen(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w | 0;
  c.height = h | 0;
  return c;
}

function disposeCanvas(c: HTMLCanvasElement | null | undefined): void {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

export interface SpritePack {
  readonly kind: string;
  readonly canvasCount: number;
  readonly bytes: number;
  dispose: () => void;
}

export interface BolideSprites extends SpritePack {
  readonly kind: "splitting_bolide";
  ionTail: HTMLCanvasElement;
  dustTail: HTMLCanvasElement;
  coma: HTMLCanvasElement;
  ember: HTMLCanvasElement;
  omenHalo: HTMLCanvasElement;
}

export interface AuroraSprites extends SpritePack {
  readonly kind: "aurora_curtain";
  curtainLow: HTMLCanvasElement;
  curtainMid: HTMLCanvasElement;
  curtainHigh: HTMLCanvasElement;
}

export interface ConvoySprites extends SpritePack {
  readonly kind: "freighter_convoy";
  leadShip: HTMLCanvasElement;
  escortNear: HTMLCanvasElement;
  escortFar: HTMLCanvasElement;
  ionWake: HTMLCanvasElement;
  beaconAmber: HTMLCanvasElement;
  beaconTeal: HTMLCanvasElement;
}

export interface PulsarSprites extends SpritePack {
  readonly kind: "resonant_pulsar";
  beamFan: HTMLCanvasElement;
  core: HTMLCanvasElement;
  ring: HTMLCanvasElement;
}

export interface SupernovaSprites extends SpritePack {
  readonly kind: "supernova_remnant";
  outerShell: HTMLCanvasElement;
  innerShell: HTMLCanvasElement;
  shockwave: HTMLCanvasElement;
  remnantCore: HTMLCanvasElement;
}

export interface EclipseSprites extends SpritePack {
  readonly kind: "eclipse_transit";
  hostStar: HTMLCanvasElement;
  diffractionCrescent: HTMLCanvasElement;
  occluder: HTMLCanvasElement;
}

export type RareEventSpritePack =
  | BolideSprites
  | AuroraSprites
  | ConvoySprites
  | PulsarSprites
  | SupernovaSprites
  | EclipseSprites;

function bytesOf(...canvases: HTMLCanvasElement[]): number {
  let sum = 0;
  for (let i = 0; i < canvases.length; i++) {
    sum += canvases[i].width * canvases[i].height * 4;
  }
  return sum;
}

/* =========================================================================
 * 1. Splitting Bolide / Dual-Tail Comet Sprites
 *    - Straight pale-cyan ion tail
 *    - Gently curved warm amber-gold dust tail
 *    - Layered coma + optical diffraction core + ember shards
 * ========================================================================= */
export function bakeBolideSprites(ecoSky: boolean): BolideSprites {
  const s = ecoSky ? 0.8 : 1;
  const ionW = Math.round(200 * s);
  const ionH = Math.round(28 * s);
  const ionTail = makeOffscreen(ionW, ionH);
  const gi = ionTail.getContext("2d");
  if (gi) {
    const cy = ionH * 0.5;
    // Outer slender blue ion veil (head on right at x = ionW - 4, fading left)
    const gOuter = gi.createLinearGradient(ionW, cy, 0, cy);
    gOuter.addColorStop(0, "rgba(182, 232, 255, 0.72)");
    gOuter.addColorStop(0.22, "rgba(128, 200, 252, 0.44)");
    gOuter.addColorStop(0.62, "rgba(86, 152, 230, 0.16)");
    gOuter.addColorStop(1, "rgba(64, 118, 206, 0)");
    gi.fillStyle = gOuter;
    gi.beginPath();
    gi.moveTo(ionW - 2, cy);
    gi.quadraticCurveTo(ionW * 0.52, cy - ionH * 0.24, 2, cy - ionH * 0.46);
    gi.lineTo(2, cy + ionH * 0.46);
    gi.quadraticCurveTo(ionW * 0.52, cy + ionH * 0.24, ionW - 2, cy);
    gi.closePath();
    gi.fill();

    // Fine ionized plasma ray filaments along straight axis
    const offsets = [-0.14, 0, 0.12];
    for (let i = 0; i < offsets.length; i++) {
      const off = offsets[i];
      const gRay = gi.createLinearGradient(ionW, cy, ionW * 0.08, cy + ionH * off);
      gRay.addColorStop(0, i === 1 ? "rgba(235, 248, 255, 0.82)" : "rgba(164, 222, 255, 0.36)");
      gRay.addColorStop(0.45, i === 1 ? "rgba(150, 214, 255, 0.34)" : "rgba(116, 186, 245, 0.14)");
      gRay.addColorStop(1, "rgba(96, 162, 235, 0)");
      gi.strokeStyle = gRay;
      gi.lineWidth = i === 1 ? 1.8 * s : 1.0 * s;
      gi.beginPath();
      gi.moveTo(ionW - 3, cy);
      gi.lineTo(ionW * 0.08, cy + ionH * off * 2.2);
      gi.stroke();
    }
  }

  // Curved warm golden-amber dust tail (distinct wider curvature below ion axis)
  const dustW = Math.round(220 * s);
  const dustH = Math.round(68 * s);
  const dustTail = makeOffscreen(dustW, dustH);
  const gd = dustTail.getContext("2d");
  if (gd) {
    const hx = dustW - 6 * s;
    const hy = dustH * 0.3;
    const gDust = gd.createLinearGradient(hx, hy, 4, dustH * 0.85);
    gDust.addColorStop(0, "rgba(255, 232, 186, 0.68)");
    gDust.addColorStop(0.24, "rgba(244, 192, 122, 0.42)");
    gDust.addColorStop(0.6, "rgba(216, 148, 86, 0.18)");
    gDust.addColorStop(1, "rgba(182, 114, 68, 0)");
    gd.fillStyle = gDust;
    gd.beginPath();
    gd.moveTo(hx, hy - 2 * s);
    gd.quadraticCurveTo(dustW * 0.56, dustH * 0.28, 6, dustH * 0.52);
    gd.quadraticCurveTo(dustW * 0.24, dustH * 0.96, 20, dustH * 0.94);
    gd.quadraticCurveTo(dustW * 0.62, dustH * 0.66, hx, hy + 4 * s);
    gd.closePath();
    gd.fill();

    // Soft curved inner dust ribbon
    const gCore = gd.createLinearGradient(hx, hy, dustW * 0.14, dustH * 0.72);
    gCore.addColorStop(0, "rgba(255, 240, 208, 0.65)");
    gCore.addColorStop(0.45, "rgba(242, 188, 118, 0.26)");
    gCore.addColorStop(1, "rgba(210, 142, 82, 0)");
    gd.strokeStyle = gCore;
    gd.lineWidth = 5.5 * s;
    gd.lineCap = "round";
    gd.beginPath();
    gd.moveTo(hx, hy + 1 * s);
    gd.quadraticCurveTo(dustW * 0.58, dustH * 0.42, dustW * 0.14, dustH * 0.72);
    gd.stroke();
  }

  // Coma & optical cross diffraction core
  const comaS = Math.round(72 * s);
  const coma = makeOffscreen(comaS, comaS);
  const gc = coma.getContext("2d");
  if (gc) {
    const c = comaS * 0.5;
    const gOut = gc.createRadialGradient(c, c, 0, c, c, c);
    gOut.addColorStop(0, "rgba(255, 250, 238, 0.96)");
    gOut.addColorStop(0.14, "rgba(255, 224, 166, 0.78)");
    gOut.addColorStop(0.36, "rgba(196, 218, 246, 0.28)");
    gOut.addColorStop(0.68, "rgba(142, 186, 238, 0.08)");
    gOut.addColorStop(1, "rgba(120, 168, 228, 0)");
    gc.fillStyle = gOut;
    gc.fillRect(0, 0, comaS, comaS);

    // Subtle 4-point optical diffraction spikes
    gc.save();
    gc.translate(c, c);
    for (let k = 0; k < 2; k++) {
      gc.rotate(k === 0 ? 0 : Math.PI * 0.5);
      const spLen = c * 0.78;
      const gSp = gc.createLinearGradient(-spLen, 0, spLen, 0);
      gSp.addColorStop(0, "rgba(255,244,224,0)");
      gSp.addColorStop(0.42, "rgba(255,244,224,0.22)");
      gSp.addColorStop(0.5, "rgba(255,252,244,0.65)");
      gSp.addColorStop(0.58, "rgba(255,244,224,0.22)");
      gSp.addColorStop(1, "rgba(255,244,224,0)");
      gc.fillStyle = gSp;
      gc.fillRect(-spLen, -0.8, spLen * 2, 1.6);
    }
    gc.restore();
  }

  // Ember / stardust fragment mote
  const embS = Math.round(28 * s);
  const ember = makeOffscreen(embS, embS);
  const ge = ember.getContext("2d");
  if (ge) {
    const c = embS * 0.5;
    const g = ge.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(255, 244, 214, 0.92)");
    g.addColorStop(0.28, "rgba(244, 190, 118, 0.52)");
    g.addColorStop(0.65, "rgba(210, 146, 86, 0.14)");
    g.addColorStop(1, "rgba(180, 118, 68, 0)");
    ge.fillStyle = g;
    ge.fillRect(0, 0, embS, embS);
  }

  // Soft omen & afterglow diffuse bloom
  const omS = Math.round(96 * s);
  const omenHalo = makeOffscreen(omS, omS);
  const go = omenHalo.getContext("2d");
  if (go) {
    const c = omS * 0.5;
    const g = go.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(228, 212, 180, 0.34)");
    g.addColorStop(0.38, "rgba(148, 198, 238, 0.16)");
    g.addColorStop(0.75, "rgba(104, 152, 216, 0.04)");
    g.addColorStop(1, "rgba(80, 128, 198, 0)");
    go.fillStyle = g;
    go.fillRect(0, 0, omS, omS);
  }

  const bytes = bytesOf(ionTail, dustTail, coma, ember, omenHalo);
  reportOffscreenUsage("rareEvent", 5, bytes);

  return {
    kind: "splitting_bolide",
    canvasCount: 5,
    bytes,
    ionTail,
    dustTail,
    coma,
    ember,
    omenHalo,
    dispose() {
      disposeCanvas(ionTail);
      disposeCanvas(dustTail);
      disposeCanvas(coma);
      disposeCanvas(ember);
      disposeCanvas(omenHalo);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 2. Solar Wind Aurora Curtain Sprites
 *    - 3 layered vertically striated light-curtain textures
 *    - Drawn as slowly undulating vertical ribbon slices at runtime
 * ========================================================================= */
function bakeAuroraLayer(
  w: number,
  h: number,
  seed: number,
  botRgb: string,
  midRgb: string,
  topRgb: string,
  rayCount: number,
  peakAlpha: number
): HTMLCanvasElement {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (!g) return c;
  const R = rng(seed);

  // Soft continuous veil background
  const baseGrad = g.createLinearGradient(0, h, 0, 0);
  baseGrad.addColorStop(0, `rgba(${botRgb}, 0)`);
  baseGrad.addColorStop(0.16, `rgba(${botRgb}, ${(peakAlpha * 0.55).toFixed(3)})`);
  baseGrad.addColorStop(0.45, `rgba(${midRgb}, ${(peakAlpha * 0.36).toFixed(3)})`);
  baseGrad.addColorStop(0.8, `rgba(${topRgb}, ${(peakAlpha * 0.12).toFixed(3)})`);
  baseGrad.addColorStop(1, `rgba(${topRgb}, 0)`);
  g.fillStyle = baseGrad;
  g.fillRect(0, 0, w, h);

  // Delicate vertical magnetic field-aligned aurora rays (reuses 1 shared vertical gradient = ~30x faster bake)
  const rayGrad = g.createLinearGradient(0, h * 0.94, 0, h * 0.04);
  rayGrad.addColorStop(0, `rgba(${botRgb}, 0)`);
  rayGrad.addColorStop(0.18, `rgba(${botRgb}, 0.94)`);
  rayGrad.addColorStop(0.52, `rgba(${midRgb}, 0.56)`);
  rayGrad.addColorStop(0.84, `rgba(${topRgb}, 0.18)`);
  rayGrad.addColorStop(1, `rgba(${topRgb}, 0)`);
  g.fillStyle = rayGrad;
  for (let i = 0; i < rayCount; i++) {
    const u = (i + 0.25 + R() * 0.5) / rayCount;
    const x = u * w;
    const edgeFade = Math.sin(u * Math.PI);
    const rw = 1.4 + R() * 3.8;
    const topY = h * (0.04 + R() * 0.24);
    const botY = h * (0.76 + R() * 0.18);
    g.globalAlpha = peakAlpha * (0.32 + R() * 0.68) * (0.35 + 0.65 * edgeFade);
    g.fillRect(x - rw * 0.5, topY, rw, botY - topY);
  }
  g.globalAlpha = 1;

  // Horizontal edge feathering so curtain ends vanish seamlessly into starfield
  g.globalCompositeOperation = "destination-in";
  const mask = g.createLinearGradient(0, 0, w, 0);
  mask.addColorStop(0, "rgba(255,255,255,0)");
  mask.addColorStop(0.14, "rgba(255,255,255,0.82)");
  mask.addColorStop(0.5, "rgba(255,255,255,1)");
  mask.addColorStop(0.86, "rgba(255,255,255,0.82)");
  mask.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = mask;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "source-over";
  return c;
}

export function bakeAuroraSprites(ecoSky: boolean): AuroraSprites {
  const w = ecoSky ? 128 : 160;
  const h = ecoSky ? 104 : 128;
  const hHigh = ecoSky ? 80 : 96;

  // Muted astronomical emerald -> glacial cyan -> whisper amethyst crown
  const curtainLow = bakeAuroraLayer(w, h, 4109, "114,226,184", "96,198,192", "118,162,216", 34, 0.54);
  const curtainMid = bakeAuroraLayer(w, h, 4217, "108,214,216", "124,186,232", "158,142,218", 28, 0.44);
  const curtainHigh = bakeAuroraLayer(w, hHigh, 4331, "134,166,228", "170,136,218", "194,144,214", 22, 0.34);

  const bytes = bytesOf(curtainLow, curtainMid, curtainHigh);
  reportOffscreenUsage("rareEvent", 3, bytes);

  return {
    kind: "aurora_curtain",
    canvasCount: 3,
    bytes,
    curtainLow,
    curtainMid,
    curtainHigh,
    dispose() {
      disposeCanvas(curtainLow);
      disposeCanvas(curtainMid);
      disposeCanvas(curtainHigh);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 3. Deep-Space Freighter Convoy Sprites
 *    - Lead armored freighter + 2 depth-graded escort wingmen
 *    - Pre-baked warm portholes, rimlight, ion exhaust plume & breathing beacons
 * ========================================================================= */
function bakeFreighterHull(
  w: number,
  h: number,
  hullRgb: string,
  rimRgb: string,
  windowAlpha: number,
  isLead: boolean
): HTMLCanvasElement {
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (!g) return c;

  const cy = h * 0.54;
  // Main fuselage silhouette (nose pointing right)
  const hullGrad = g.createLinearGradient(0, cy - h * 0.3, 0, cy + h * 0.3);
  hullGrad.addColorStop(0, `rgba(${rimRgb}, 0.88)`);
  hullGrad.addColorStop(0.26, `rgba(${hullRgb}, 0.96)`);
  hullGrad.addColorStop(1, "rgba(10, 16, 24, 0.98)");
  g.fillStyle = hullGrad;
  g.beginPath();
  g.moveTo(w * 0.14, cy - h * 0.12);
  g.lineTo(w * 0.34, cy - h * 0.16);
  g.lineTo(w * 0.42, cy - h * (isLead ? 0.34 : 0.26));
  g.lineTo(w * 0.62, cy - h * (isLead ? 0.34 : 0.26));
  g.lineTo(w * 0.68, cy - h * 0.16);
  g.lineTo(w * 0.88, cy - h * 0.08);
  g.lineTo(w * 0.95, cy + h * 0.02);
  g.lineTo(w * 0.86, cy + h * 0.16);
  g.lineTo(w * 0.2, cy + h * 0.18);
  g.lineTo(w * 0.12, cy + h * 0.08);
  g.closePath();
  g.fill();

  // Modular cargo containers on underside (lead ship)
  if (isLead) {
    g.fillStyle = "rgba(18, 28, 40, 0.95)";
    for (let i = 0; i < 4; i++) {
      const px = w * (0.28 + i * 0.13);
      g.fillRect(px, cy + h * 0.08, w * 0.1, h * 0.14);
    }
    // Dorsal antenna mast
    g.strokeStyle = `rgba(${rimRgb}, 0.55)`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(w * 0.54, cy - h * 0.34);
    g.lineTo(w * 0.54, cy - h * 0.46);
    g.stroke();
  }

  // Subtle dorsal starlight rimline
  g.strokeStyle = `rgba(${rimRgb}, 0.42)`;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(w * 0.16, cy - h * 0.12);
  g.lineTo(w * 0.34, cy - h * 0.16);
  g.lineTo(w * 0.42, cy - h * (isLead ? 0.34 : 0.26));
  g.lineTo(w * 0.62, cy - h * (isLead ? 0.34 : 0.26));
  g.lineTo(w * 0.88, cy - h * 0.08);
  g.stroke();

  // Warm illuminated cabin portholes
  const count = isLead ? 7 : 4;
  g.fillStyle = `rgba(255, 224, 168, ${windowAlpha.toFixed(3)})`;
  for (let i = 0; i < count; i++) {
    const px = w * (0.34 + i * (isLead ? 0.065 : 0.11));
    g.fillRect(px, cy - h * 0.04, isLead ? 2.2 : 1.6, 1.5);
  }
  if (isLead) {
    // Bridge visor warm glow
    g.fillStyle = `rgba(255, 218, 152, ${(windowAlpha * 0.95).toFixed(3)})`;
    g.fillRect(w * 0.53, cy - h * 0.27, 5, 2);
  }

  return c;
}

function bakeGlowOrb(size: number, coreRgba: string, midRgba: string, edgeRgba: string): HTMLCanvasElement {
  const c = makeOffscreen(size, size);
  const g = c.getContext("2d");
  if (!g) return c;
  const r = size * 0.5;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, coreRgba);
  gr.addColorStop(0.32, midRgba);
  gr.addColorStop(1, edgeRgba);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

export function bakeConvoySprites(ecoSky: boolean): ConvoySprites {
  const s = ecoSky ? 0.85 : 1;
  const leadShip = bakeFreighterHull(
    Math.round(140 * s),
    Math.round(46 * s),
    "34,48,66",
    "156,192,226",
    0.78,
    true
  );
  const escortNear = bakeFreighterHull(
    Math.round(92 * s),
    Math.round(32 * s),
    "28,40,58",
    "134,174,212",
    0.66,
    false
  );
  const escortFar = bakeFreighterHull(
    Math.round(72 * s),
    Math.round(26 * s),
    "24,35,52",
    "118,156,196",
    0.52,
    false
  );

  // Soft glacial-teal ion engine wake plume (pointing left behind hull)
  const wakeW = Math.round(72 * s);
  const wakeH = Math.round(20 * s);
  const ionWake = makeOffscreen(wakeW, wakeH);
  const gw = ionWake.getContext("2d");
  if (gw) {
    const cy = wakeH * 0.5;
    const gr = gw.createLinearGradient(wakeW, cy, 0, cy);
    gr.addColorStop(0, "rgba(186, 236, 255, 0.78)");
    gr.addColorStop(0.28, "rgba(118, 198, 236, 0.36)");
    gr.addColorStop(0.7, "rgba(84, 152, 208, 0.09)");
    gr.addColorStop(1, "rgba(68, 128, 192, 0)");
    gw.fillStyle = gr;
    gw.beginPath();
    gw.moveTo(wakeW, cy - wakeH * 0.22);
    gw.quadraticCurveTo(wakeW * 0.45, cy - wakeH * 0.42, 0, cy);
    gw.quadraticCurveTo(wakeW * 0.45, cy + wakeH * 0.42, wakeW, cy + wakeH * 0.22);
    gw.closePath();
    gw.fill();
  }

  const bSize = Math.round(24 * s);
  const beaconAmber = bakeGlowOrb(
    bSize,
    "rgba(255, 234, 186, 0.95)",
    "rgba(232, 178, 108, 0.42)",
    "rgba(216, 156, 86, 0)"
  );
  const beaconTeal = bakeGlowOrb(
    bSize,
    "rgba(210, 246, 255, 0.9)",
    "rgba(116, 206, 238, 0.38)",
    "rgba(88, 172, 218, 0)"
  );

  const bytes = bytesOf(leadShip, escortNear, escortFar, ionWake, beaconAmber, beaconTeal);
  reportOffscreenUsage("rareEvent", 6, bytes);

  return {
    kind: "freighter_convoy",
    canvasCount: 6,
    bytes,
    leadShip,
    escortNear,
    escortFar,
    ionWake,
    beaconAmber,
    beaconTeal,
    dispose() {
      disposeCanvas(leadShip);
      disposeCanvas(escortNear);
      disposeCanvas(escortFar);
      disposeCanvas(ionWake);
      disposeCanvas(beaconAmber);
      disposeCanvas(beaconTeal);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 4. Resonant Pulsar Lighthouse Sprites
 *    - Smooth feathered relativistic twin beam fan (replaces jagged clip-path)
 *    - Crystalline neutron core + diffraction cross + synchrotron halo
 *    - Feathered concentric magnetic wave ring
 * ========================================================================= */
export function bakePulsarSprites(ecoSky: boolean): PulsarSprites {
  const s = ecoSky ? 0.8 : 1;
  const fanW = Math.round(240 * s);
  const fanH = Math.round(64 * s);
  const beamFan = makeOffscreen(fanW, fanH);
  const gb = beamFan.getContext("2d");
  if (gb) {
    const cx = fanW * 0.5;
    const cy = fanH * 0.5;
    for (const dir of [-1, 1]) {
      const tipX = cx + dir * (cx - 4);
      // Outer soft azure scatter fan
      const gOut = gb.createLinearGradient(cx, cy, tipX, cy);
      gOut.addColorStop(0, "rgba(218, 242, 255, 0.62)");
      gOut.addColorStop(0.28, "rgba(132, 198, 255, 0.30)");
      gOut.addColorStop(0.68, "rgba(92, 152, 232, 0.09)");
      gOut.addColorStop(1, "rgba(74, 126, 212, 0)");
      gb.fillStyle = gOut;
      gb.beginPath();
      gb.moveTo(cx, cy - 2 * s);
      gb.quadraticCurveTo(cx + dir * cx * 0.45, cy - fanH * 0.24, tipX, cy - fanH * 0.46);
      gb.lineTo(tipX, cy + fanH * 0.46);
      gb.quadraticCurveTo(cx + dir * cx * 0.45, cy + fanH * 0.24, cx, cy + 2 * s);
      gb.closePath();
      gb.fill();

      // Inner collimated beam filament
      const gIn = gb.createLinearGradient(cx, cy, tipX, cy);
      gIn.addColorStop(0, "rgba(244, 252, 255, 0.84)");
      gIn.addColorStop(0.35, "rgba(164, 218, 255, 0.34)");
      gIn.addColorStop(0.75, "rgba(112, 174, 242, 0.08)");
      gIn.addColorStop(1, "rgba(90, 150, 224, 0)");
      gb.fillStyle = gIn;
      gb.beginPath();
      gb.moveTo(cx, cy - 1 * s);
      gb.lineTo(tipX, cy - fanH * 0.14);
      gb.lineTo(tipX, cy + fanH * 0.14);
      gb.lineTo(cx, cy + 1 * s);
      gb.closePath();
      gb.fill();
    }
    // Vertical soft feathering to avoid any hard top/bottom edge
    gb.globalCompositeOperation = "destination-in";
    const vm = gb.createLinearGradient(0, 0, 0, fanH);
    vm.addColorStop(0, "rgba(255,255,255,0)");
    vm.addColorStop(0.24, "rgba(255,255,255,0.9)");
    vm.addColorStop(0.5, "rgba(255,255,255,1)");
    vm.addColorStop(0.76, "rgba(255,255,255,0.9)");
    vm.addColorStop(1, "rgba(255,255,255,0)");
    gb.fillStyle = vm;
    gb.fillRect(0, 0, fanW, fanH);
    gb.globalCompositeOperation = "source-over";
  }

  // Neutron core & synchrotron halo
  const coreS = Math.round(96 * s);
  const core = makeOffscreen(coreS, coreS);
  const gc = core.getContext("2d");
  if (gc) {
    const c = coreS * 0.5;
    const g = gc.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(248, 253, 255, 0.96)");
    g.addColorStop(0.11, "rgba(186, 228, 255, 0.78)");
    g.addColorStop(0.3, "rgba(122, 184, 248, 0.30)");
    g.addColorStop(0.62, "rgba(88, 140, 224, 0.08)");
    g.addColorStop(1, "rgba(68, 112, 198, 0)");
    gc.fillStyle = g;
    gc.fillRect(0, 0, coreS, coreS);

    gc.save();
    gc.translate(c, c);
    for (let k = 0; k < 2; k++) {
      gc.rotate(k === 0 ? 0 : Math.PI * 0.5);
      const len = c * 0.76;
      const gs = gc.createLinearGradient(-len, 0, len, 0);
      gs.addColorStop(0, "rgba(210,236,255,0)");
      gs.addColorStop(0.42, "rgba(210,236,255,0.22)");
      gs.addColorStop(0.5, "rgba(245,252,255,0.68)");
      gs.addColorStop(0.58, "rgba(210,236,255,0.22)");
      gs.addColorStop(1, "rgba(210,236,255,0)");
      gc.fillStyle = gs;
      gc.fillRect(-len, -0.75, len * 2, 1.5);
    }
    gc.restore();
  }

  // Concentric feathered magnetic wave ring
  const ringS = Math.round(128 * s);
  const ring = makeOffscreen(ringS, ringS);
  const gr = ring.getContext("2d");
  if (gr) {
    const c = ringS * 0.5;
    const rad = gr.createRadialGradient(c, c, c * 0.66, c, c, c);
    rad.addColorStop(0, "rgba(140, 206, 255, 0)");
    rad.addColorStop(0.45, "rgba(148, 212, 255, 0.14)");
    rad.addColorStop(0.7, "rgba(196, 232, 255, 0.42)");
    rad.addColorStop(0.84, "rgba(136, 196, 252, 0.14)");
    rad.addColorStop(1, "rgba(108, 168, 238, 0)");
    gr.fillStyle = rad;
    gr.fillRect(0, 0, ringS, ringS);
  }

  const bytes = bytesOf(beamFan, core, ring);
  reportOffscreenUsage("rareEvent", 3, bytes);

  return {
    kind: "resonant_pulsar",
    canvasCount: 3,
    bytes,
    beamFan,
    core,
    ring,
    dispose() {
      disposeCanvas(beamFan);
      disposeCanvas(core);
      disposeCanvas(ring);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 5. Supernova Remnant Afterglow Sprites (New Quiet Cinema Event)
 *    - Layered expanding ionized outer shell + warm inner filament shell
 *    - Ultra-faint spherical shockwave ring + quiet white-dwarf ember
 * ========================================================================= */
function bakeNebulaShell(
  size: number,
  seed: number,
  primaryRgb: string,
  accentRgb: string,
  innerFrac: number,
  outerFrac: number,
  arcs: number
): HTMLCanvasElement {
  const c = makeOffscreen(size, size);
  const g = c.getContext("2d");
  if (!g) return c;
  const R = rng(seed);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.48;

  // Soft translucent base shell halo
  const base = g.createRadialGradient(cx, cy, maxR * innerFrac * 0.6, cx, cy, maxR * outerFrac);
  base.addColorStop(0, `rgba(${primaryRgb}, 0)`);
  base.addColorStop(0.45, `rgba(${primaryRgb}, 0.14)`);
  base.addColorStop(0.78, `rgba(${accentRgb}, 0.24)`);
  base.addColorStop(0.92, `rgba(${primaryRgb}, 0.08)`);
  base.addColorStop(1, `rgba(${primaryRgb}, 0)`);
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);

  // Delicate layered nebular filament arcs (like Veil / Crab Nebula wisps)
  g.lineCap = "round";
  for (let i = 0; i < arcs; i++) {
    const a0 = R() * TAU;
    const span = 0.35 + R() * 0.95;
    const r = maxR * (innerFrac + R() * (outerFrac - innerFrac) * 0.92);
    const ox = (R() - 0.5) * size * 0.04;
    const oy = (R() - 0.5) * size * 0.04;
    const alpha = 0.08 + R() * 0.18;
    const rgb = R() < 0.65 ? primaryRgb : accentRgb;
    g.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
    g.lineWidth = 1.6 + R() * 4.2;
    g.beginPath();
    g.arc(cx + ox, cy + oy, r, a0, a0 + span);
    g.stroke();
  }
  return c;
}

export function bakeSupernovaSprites(ecoSky: boolean): SupernovaSprites {
  const s = ecoSky ? 0.8 : 1;
  const outS = Math.round(176 * s);
  const inS = Math.round(140 * s);
  const coreS = Math.round(48 * s);

  const outerShell = bakeNebulaShell(outS, 7103, "126,188,236", "162,148,224", 0.52, 0.96, 26);
  const innerShell = bakeNebulaShell(inS, 7219, "228,170,126", "212,138,144", 0.34, 0.88, 22);

  // Ultra-faint spherical shockwave ring
  const shockwave = makeOffscreen(outS, outS);
  const gs = shockwave.getContext("2d");
  if (gs) {
    const c = outS * 0.5;
    const gr = gs.createRadialGradient(c, c, c * 0.78, c, c, c);
    gr.addColorStop(0, "rgba(176, 214, 248, 0)");
    gr.addColorStop(0.55, "rgba(182, 220, 252, 0.12)");
    gr.addColorStop(0.76, "rgba(220, 236, 255, 0.32)");
    gr.addColorStop(0.88, "rgba(168, 206, 244, 0.10)");
    gr.addColorStop(1, "rgba(140, 186, 236, 0)");
    gs.fillStyle = gr;
    gs.fillRect(0, 0, outS, outS);
  }

  const remnantCore = bakeGlowOrb(
    coreS,
    "rgba(244, 250, 255, 0.92)",
    "rgba(168, 210, 248, 0.36)",
    "rgba(124, 172, 232, 0)"
  );

  const bytes = bytesOf(outerShell, innerShell, shockwave, remnantCore);
  reportOffscreenUsage("rareEvent", 4, bytes);

  return {
    kind: "supernova_remnant",
    canvasCount: 4,
    bytes,
    outerShell,
    innerShell,
    shockwave,
    remnantCore,
    dispose() {
      disposeCanvas(outerShell);
      disposeCanvas(innerShell);
      disposeCanvas(shockwave);
      disposeCanvas(remnantCore);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 6. Distant Eclipse / Exoplanet Transit Sprites (New Quiet Cinema Event)
 *    - Soft golden-ivory corona host star
 *    - Edge diffraction diamond-ring glow crescent
 *    - Velvety dark exoplanet occluder with subtle atmospheric rim
 * ========================================================================= */
export function bakeEclipseSprites(ecoSky: boolean): EclipseSprites {
  const s = ecoSky ? 0.8 : 1;
  const starS = Math.round(128 * s);
  const occS = Math.round(72 * s);

  const hostStar = makeOffscreen(starS, starS);
  const gh = hostStar.getContext("2d");
  if (gh) {
    const c = starS * 0.5;
    // Soft warm corona
    const cor = gh.createRadialGradient(c, c, c * 0.12, c, c, c);
    cor.addColorStop(0, "rgba(255, 248, 230, 0.96)");
    cor.addColorStop(0.24, "rgba(250, 224, 174, 0.84)");
    cor.addColorStop(0.36, "rgba(232, 186, 126, 0.34)");
    cor.addColorStop(0.62, "rgba(186, 152, 124, 0.10)");
    cor.addColorStop(1, "rgba(140, 126, 134, 0)");
    gh.fillStyle = cor;
    gh.fillRect(0, 0, starS, starS);

    // Subtle crisp photosphere disk
    const disk = gh.createRadialGradient(c, c, 0, c, c, c * 0.31);
    disk.addColorStop(0, "rgba(255, 252, 242, 0.98)");
    disk.addColorStop(0.8, "rgba(250, 230, 188, 0.92)");
    disk.addColorStop(1, "rgba(232, 188, 126, 0)");
    gh.fillStyle = disk;
    gh.beginPath();
    gh.arc(c, c, c * 0.31, 0, TAU);
    gh.fill();
  }

  // Edge diffraction diamond-ring glint (anchored along +X limb, rotated at runtime)
  const diffractionCrescent = makeOffscreen(starS, starS);
  const gd = diffractionCrescent.getContext("2d");
  if (gd) {
    const c = starS * 0.5;
    const gx = c + c * 0.31;
    // Diamond bead bloom
    const bead = gd.createRadialGradient(gx, c, 0, gx, c, c * 0.44);
    bead.addColorStop(0, "rgba(255, 252, 242, 0.96)");
    bead.addColorStop(0.18, "rgba(255, 226, 168, 0.62)");
    bead.addColorStop(0.45, "rgba(176, 214, 248, 0.22)");
    bead.addColorStop(1, "rgba(134, 180, 232, 0)");
    gd.fillStyle = bead;
    gd.fillRect(0, 0, starS, starS);

    // Delicate 4-point diffraction cross centered on diamond limb
    gd.save();
    gd.translate(gx, c);
    for (let k = 0; k < 2; k++) {
      gd.rotate(k === 0 ? 0.25 : Math.PI * 0.5);
      const len = c * 0.58;
      const sp = gd.createLinearGradient(-len, 0, len, 0);
      sp.addColorStop(0, "rgba(255,244,218,0)");
      sp.addColorStop(0.44, "rgba(255,240,208,0.22)");
      sp.addColorStop(0.5, "rgba(255,252,244,0.72)");
      sp.addColorStop(0.56, "rgba(255,240,208,0.22)");
      sp.addColorStop(1, "rgba(255,244,218,0)");
      gd.fillStyle = sp;
      gd.fillRect(-len, -0.8, len * 2, 1.6);
    }
    gd.restore();

    // Subtle atmospheric diffraction arc along the limb
    gd.strokeStyle = "rgba(255, 232, 184, 0.54)";
    gd.lineWidth = 1.6 * s;
    gd.beginPath();
    gd.arc(c, c, c * 0.315, -0.78, 0.78);
    gd.stroke();
  }

  // Dark velvety exoplanet silhouette with whisper-soft edge anti-aliasing
  const occluder = makeOffscreen(occS, occS);
  const go = occluder.getContext("2d");
  if (go) {
    const c = occS * 0.5;
    const gr = go.createRadialGradient(c, c, c * 0.76, c, c, c * 0.92);
    gr.addColorStop(0, "rgba(6, 9, 15, 0.98)");
    gr.addColorStop(0.75, "rgba(8, 12, 20, 0.95)");
    gr.addColorStop(1, "rgba(8, 12, 20, 0)");
    go.fillStyle = gr;
    go.beginPath();
    go.arc(c, c, c * 0.92, 0, TAU);
    go.fill();
  }

  const bytes = bytesOf(hostStar, diffractionCrescent, occluder);
  reportOffscreenUsage("rareEvent", 3, bytes);

  return {
    kind: "eclipse_transit",
    canvasCount: 3,
    bytes,
    hostStar,
    diffractionCrescent,
    occluder,
    dispose() {
      disposeCanvas(hostStar);
      disposeCanvas(diffractionCrescent);
      disposeCanvas(occluder);
      reportOffscreenUsage("rareEvent", 0, 0);
    },
  };
}

/* =========================================================================
 * 7. Ambient Meteor & Distant Passing Ship Tiny Sprites
 *    Lazily baked on demand, explicitly disposable when inactive
 * ========================================================================= */
export function bakeAmbientMeteorSprite(): HTMLCanvasElement {
  const w = 96;
  const h = 14;
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (!g) return c;
  const cy = h * 0.5;
  // Soft tapered streak (head at x = w - 4, tail fading to x = 0)
  const gr = g.createLinearGradient(0, cy, w - 3, cy);
  gr.addColorStop(0, "rgba(186, 214, 250, 0)");
  gr.addColorStop(0.55, "rgba(206, 226, 255, 0.24)");
  gr.addColorStop(0.9, "rgba(232, 242, 255, 0.72)");
  gr.addColorStop(1, "rgba(255, 252, 244, 0.95)");
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, cy);
  g.lineTo(w - 4, cy - 1.6);
  g.lineTo(w - 1, cy);
  g.lineTo(w - 4, cy + 1.6);
  g.closePath();
  g.fill();

  // Tiny soft leading head glow
  const hg = g.createRadialGradient(w - 4, cy, 0, w - 4, cy, 5.5);
  hg.addColorStop(0, "rgba(255, 252, 246, 0.9)");
  hg.addColorStop(0.45, "rgba(204, 228, 255, 0.34)");
  hg.addColorStop(1, "rgba(180, 212, 255, 0)");
  g.fillStyle = hg;
  g.fillRect(w - 10, cy - 6, 10, 12);

  return c;
}

export function bakeAmbientFarShipSprite(): HTMLCanvasElement {
  const w = 72;
  const h = 18;
  const c = makeOffscreen(w, h);
  const g = c.getContext("2d");
  if (!g) return c;
  const cy = h * 0.56;
  // Distant silhouette hull (pointing right)
  g.fillStyle = "#0e151f";
  g.fillRect(10, cy - 2.5, 50, 5);
  g.fillRect(26, cy - 6.5, 13, 4.5);
  // Subtle dorsal rim
  g.fillStyle = "rgba(154, 184, 214, 0.22)";
  g.fillRect(10, cy - 2.5, 50, 1);
  // 5 warm pre-baked porthole lights
  g.fillStyle = "rgba(255, 224, 174, 0.56)";
  for (let i = 0; i < 5; i++) {
    g.fillRect(18 + i * 7.2, cy - 0.6, 1.8, 1.3);
  }
  return c;
}

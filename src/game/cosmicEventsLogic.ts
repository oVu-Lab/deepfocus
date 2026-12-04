import type { SectorId } from "../data/destinations";
import { getPhenomenon, isPhenomenonId, type PhenomenonDef, type PhenomenonId } from "../data/phenomena";
import type { BlackHoleEventPalette } from "../scene/exoticDraw";

export type RngFn = () => number;

export interface BolideSpec {
  startX: number;
  startY: number;
  angle: number;
  travel: number;
  length: number;
  dur: number;
  paletteIndex: number;
}

export interface AuroraSpec {
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  angle: number;
  width: number;
  height: number;
  dur: number;
  paletteIndex: number;
}

export interface SingularitySpec {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  radiusPx: number;
  tilt: number;
  durSec: number;
  palette: BlackHoleEventPalette;
}

export interface ConvoySpec {
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  dir: 1 | -1;
  scale: number;
  dur: number;
}

export interface PulsarSpec {
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  tilt: number;
  sizePx: number;
  dur: number;
}

export interface InstanceInteractionFlags {
  id: number;
  sighted: boolean;
  captured: boolean;
  lastPulseAt: number;
}

export type CaptureAction = "ignore" | "capture" | "resonance";

export const BH_PALETTES: readonly BlackHoleEventPalette[] = ["gold", "violet", "azure"];

/**
 * Dust stamp timing tuned to match `cubic-bezier(0.24, 0.34, 0.38, 1)` flight progress
 * so each stardust cluster ignites right as the comet coma passes over it.
 */
export const BOLIDE_DUST_STAMPS = [
  { posFrac: 0.06, delayFrac: 0.04, dy: -3, driftY: -5, scale: 0.9, ion: false },
  { posFrac: 0.2, delayFrac: 0.13, dy: 4, driftY: 6, scale: 1.04, ion: true },
  { posFrac: 0.34, delayFrac: 0.22, dy: -2, driftY: -7, scale: 1.12, ion: false },
  { posFrac: 0.48, delayFrac: 0.33, dy: 3, driftY: 8, scale: 1.24, ion: true },
  { posFrac: 0.62, delayFrac: 0.45, dy: -4, driftY: -6, scale: 1.1, ion: false },
  { posFrac: 0.76, delayFrac: 0.59, dy: 2, driftY: 7, scale: 0.98, ion: true },
  { posFrac: 0.89, delayFrac: 0.74, dy: -2, driftY: -5, scale: 0.86, ion: false },
] as const;

const rand = (rng: RngFn, min: number, max: number) => min + rng() * (max - min);
const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

/**
 * Pure weighted phenomenon selector.
 * Excludes rogue singularities while docked at `exo_blackhole`, down-weights
 * repeating the exact same phenomenon back-to-back, and gently boosts undiscovered
 * phenomena so players steadily witness all 8 cosmic wonders over time.
 */
export function pickWeightedPhenomenon(
  sector: SectorId,
  currentDestId: string,
  lastKind: PhenomenonId | null,
  rng: RngFn = Math.random,
  discoveredIds?: ReadonlySet<string> | readonly string[]
): PhenomenonId {
  const allowSingularity = currentDestId !== "exo_blackhole";
  const weights: Array<[PhenomenonId, number]> =
    sector === "sol"
      ? [
          ["splitting_bolide", 17],
          ["aurora_curtain", 16],
          ["freighter_convoy", 15],
          ["meteor_shower", 15],
          ["eclipse_transit", 12],
          ["resonant_pulsar", 9],
          ["supernova_remnant", 9],
          ["singularity_lens", allowSingularity ? 7 : 0],
        ]
      : sector === "expanse"
        ? [
            ["splitting_bolide", 12],
            ["aurora_curtain", 14],
            ["freighter_convoy", 10],
            ["meteor_shower", 12],
            ["eclipse_transit", 13],
            ["resonant_pulsar", 13],
            ["supernova_remnant", 13],
            ["singularity_lens", allowSingularity ? 13 : 0],
          ]
        : [
            ["splitting_bolide", 10],
            ["aurora_curtain", 12],
            ["freighter_convoy", 8],
            ["meteor_shower", 10],
            ["eclipse_transit", 12],
            ["resonant_pulsar", 16],
            ["supernova_remnant", 16],
            ["singularity_lens", allowSingularity ? 16 : 0],
          ];

  const discoveredSet =
    discoveredIds == null
      ? null
      : discoveredIds instanceof Set
        ? discoveredIds
        : new Set(discoveredIds);

  const adjusted = weights
    .map(([id, w]): [PhenomenonId, number] => {
      let weight = id === lastKind ? w * 0.22 : w;
      if (discoveredSet && !discoveredSet.has(id)) {
        weight *= 1.45;
      }
      return [id, weight];
    })
    .filter(([, w]) => w > 0);
  const total = adjusted.reduce((acc, [, w]) => acc + w, 0);
  let roll = rng() * total;
  for (const [id, w] of adjusted) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return adjusted[0][0];
}

/**
 * Resolves a manual or scheduled phenomenon spawn request.
 */
export function resolvePhenomenonSpawn(
  requestedId: unknown,
  sector: SectorId,
  currentDestId: string,
  lastKind: PhenomenonId | null,
  rng: RngFn = Math.random,
  discoveredIds?: ReadonlySet<string> | readonly string[]
): PhenomenonId {
  let kind: PhenomenonId = isPhenomenonId(requestedId)
    ? requestedId
    : pickWeightedPhenomenon(sector, currentDestId, lastKind, rng, discoveredIds);
  if (kind === "singularity_lens" && currentDestId === "exo_blackhole") {
    kind = "resonant_pulsar";
  }
  return kind;
}

export function computeBolideSpec(
  reduced: boolean,
  paletteCount: number,
  rng: RngFn = Math.random
): BolideSpec {
  const fromLeft = rng() < 0.55;
  const startX = reduced ? rand(rng, 32, 68) : fromLeft ? rand(rng, 6, 22) : rand(rng, 78, 94);
  const startY = reduced ? rand(rng, 22, 38) : rand(rng, 10, 26);
  const angle = fromLeft ? rand(rng, 14, 28) : rand(rng, 152, 166);
  return {
    startX,
    startY,
    angle,
    travel: rand(rng, 64, 80),
    length: rand(rng, 200, 268),
    dur: rand(rng, 7.4, 9.0),
    paletteIndex: Math.floor(rng() * Math.max(1, paletteCount)) % Math.max(1, paletteCount),
  };
}

export function computeAuroraSpec(
  reduced: boolean,
  paletteCount: number,
  rng: RngFn = Math.random
): AuroraSpec {
  const fromLeft = rng() < 0.55;
  const startX = reduced ? rand(rng, 34, 66) : fromLeft ? rand(rng, 14, 28) : rand(rng, 64, 78);
  const startY = rand(rng, 20, 42);
  const dx = fromLeft ? rand(rng, 16, 26) : -rand(rng, 16, 26);
  const dy = rand(rng, -7, 7);
  return {
    startX,
    startY,
    dx,
    dy,
    angle: fromLeft ? rand(rng, -15, 10) : rand(rng, -10, 15),
    width: rand(rng, 360, 500),
    height: rand(rng, 124, 164),
    dur: rand(rng, 17, 23),
    paletteIndex: Math.floor(rng() * Math.max(1, paletteCount)) % Math.max(1, paletteCount),
  };
}

export function computeSingularitySpec(
  reduced: boolean,
  forcedPalette?: BlackHoleEventPalette,
  rng: RngFn = Math.random
): SingularitySpec {
  const palette = forcedPalette ?? BH_PALETTES[Math.floor(rng() * BH_PALETTES.length) % BH_PALETTES.length];
  // Favor upper-right clear starfield (above the planet) or high upper-left (above the docked station ring)
  const onRightSky = rng() < 0.65;
  const startX = reduced
    ? rand(rng, 0.54, 0.7)
    : onRightSky
      ? rand(rng, 0.56, 0.72)
      : rand(rng, 0.16, 0.28);
  const endX = reduced
    ? startX
    : onRightSky
      ? clamp(startX - rand(rng, 0.12, 0.18), 0.44, 0.76)
      : clamp(startX + rand(rng, 0.12, 0.18), 0.22, 0.46);
  const startY = onRightSky ? rand(rng, 0.18, 0.25) : rand(rng, 0.17, 0.22);
  const endY = reduced ? startY : clamp(startY + rand(rng, -0.03, 0.03), 0.16, 0.26);
  return {
    startX,
    startY,
    endX,
    endY,
    radiusPx: rand(rng, 52, 62),
    tilt: rand(rng, -0.24, -0.1),
    durSec: rand(rng, 19, 25),
    palette,
  };
}

export function computeConvoySpec(
  reduced: boolean,
  rng: RngFn = Math.random
): ConvoySpec {
  const dir: 1 | -1 = rng() < 0.58 ? 1 : -1;
  const startX = reduced ? rand(rng, 32, 68) : dir === 1 ? rand(rng, 8, 16) : rand(rng, 84, 92);
  const startY = rand(rng, 18, 44);
  const dx = dir === 1 ? rand(rng, 56, 70) : -rand(rng, 56, 70);
  const dy = rand(rng, -6, 6);
  return {
    startX,
    startY,
    dx,
    dy,
    dir,
    scale: rand(rng, 0.94, 1.12),
    dur: rand(rng, 19, 25),
  };
}

export function computePulsarSpec(
  reduced: boolean,
  rng: RngFn = Math.random
): PulsarSpec {
  const fromLeft = rng() < 0.6;
  const startX = reduced ? rand(rng, 34, 66) : fromLeft ? rand(rng, 20, 36) : rand(rng, 58, 76);
  const startY = rand(rng, 20, 42);
  const dx = fromLeft ? rand(rng, 10, 16) : -rand(rng, 10, 16);
  const dy = rand(rng, -5, 5);
  return {
    startX,
    startY,
    dx,
    dy,
    tilt: rand(rng, -24, 24),
    sizePx: Math.round(rand(rng, 156, 192)),
    dur: rand(rng, 16, 21),
  };
}

/**
 * Pure state machine for interactive clicks on a rare phenomenon instance.
 * - First click triggers `"capture"` (awards rewards once).
 * - Subsequent clicks (throttled at 240ms) trigger `"resonance"` (live visual/audio reply, zero duplicate rewards).
 */
export function evaluateCaptureInteraction(
  flags: InstanceInteractionFlags,
  instanceId: number,
  nowMs: number,
  minResonanceIntervalMs = 240
): CaptureAction {
  if (flags.id !== instanceId) return "ignore";
  if (!flags.captured) return "capture";
  if (nowMs - flags.lastPulseAt < minResonanceIntervalMs) return "ignore";
  return "resonance";
}

/**
 * Pure dew gain calculation matching persistence rules:
 * Passive sighting gives `dewPassive`; capturing an already-sighted instance tops up the delta.
 */
export function computePhenomenonDewGain(
  idOrDef: PhenomenonId | PhenomenonDef,
  mode: "sighted" | "captured",
  alreadySightedInInstance: boolean
): number {
  const def = typeof idOrDef === "string" ? getPhenomenon(idOrDef) : idOrDef;
  if (mode === "sighted") return def.dewPassive;
  return alreadySightedInInstance ? Math.max(1, def.dewCapture - def.dewPassive) : def.dewCapture;
}

/**
 * Converts a percentage displacement (e.g. `18` for 18% of window width) into a crisp CSS pixel value
 * so GPU-composited `@keyframes` transforms never rely on container-query units (`cqw`/`cqh`).
 */
export function resolveViewportPixels(pct: number, axisSizePx: number): number {
  const safeSize = Number.isFinite(axisSizePx) && axisSizePx > 0 ? axisSizePx : 0;
  return Math.round(((pct / 100) * safeSize) * 10) / 10;
}

/**
 * Computes the circular interactive hitbox diameter for the rogue singularity so the full
 * glowing accretion disk and Einstein corona are clickable without falling through to constellations.
 */
export function computeSingularityHitboxSize(radiusPx: number): number {
  return Math.max(120, Math.round(radiusPx * 4.5));
}

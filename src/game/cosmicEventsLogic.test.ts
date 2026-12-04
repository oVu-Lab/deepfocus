import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAuroraSpec,
  computeBolideSpec,
  computeConvoySpec,
  computePhenomenonDewGain,
  computePulsarSpec,
  computeSingularitySpec,
  evaluateCaptureInteraction,
  pickWeightedPhenomenon,
  resolvePhenomenonSpawn,
  type InstanceInteractionFlags,
} from "./cosmicEventsLogic.ts";

const makeSeqRng = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

test("pickWeightedPhenomenon excludes singularity_lens while docked at exo_blackhole", () => {
  for (let i = 0; i < 100; i++) {
    const r = i / 100;
    const picked = pickWeightedPhenomenon("frontier", "exo_blackhole", null, () => r);
    assert.notEqual(picked, "singularity_lens");
  }
});

test("resolvePhenomenonSpawn substitutes resonant_pulsar for singularity_lens at exo_blackhole", () => {
  assert.equal(resolvePhenomenonSpawn("singularity_lens", "frontier", "exo_blackhole", null), "resonant_pulsar");
  assert.equal(resolvePhenomenonSpawn("singularity_lens", "sol", "earth", null), "singularity_lens");
  assert.equal(resolvePhenomenonSpawn("splitting_bolide", "sol", "earth", null), "splitting_bolide");
});

test("evaluateCaptureInteraction handles first capture, throttle, and repeat resonance pulses", () => {
  const flags: InstanceInteractionFlags = {
    id: 42,
    sighted: false,
    captured: false,
    lastPulseAt: 0,
  };

  assert.equal(evaluateCaptureInteraction(flags, 99, 1000), "ignore");
  assert.equal(evaluateCaptureInteraction(flags, 42, 1000), "capture");

  flags.captured = true;
  flags.lastPulseAt = 1000;

  assert.equal(evaluateCaptureInteraction(flags, 42, 1100), "ignore");
  assert.equal(evaluateCaptureInteraction(flags, 42, 1260), "resonance");
});

test("computePhenomenonDewGain tops up delta without duplicating passive sighting rewards", () => {
  assert.equal(computePhenomenonDewGain("singularity_lens", "sighted", false), 1);
  assert.equal(computePhenomenonDewGain("singularity_lens", "captured", false), 2);
  assert.equal(computePhenomenonDewGain("singularity_lens", "captured", true), 1);
});

test("geometry specs stay cleanly inside viewport bounds under normal and reduced motion", () => {
  const rng = makeSeqRng([0.1, 0.5, 0.9, 0.3, 0.7]);

  const bolReduced = computeBolideSpec(true, 3, rng);
  assert.ok(bolReduced.startX >= 32 && bolReduced.startX <= 68);
  assert.ok(bolReduced.startY >= 22 && bolReduced.startY <= 38);

  const bhReduced = computeSingularitySpec(true, "violet", rng);
  assert.equal(bhReduced.palette, "violet");
  assert.equal(bhReduced.endX, bhReduced.startX);
  assert.equal(bhReduced.endY, bhReduced.startY);

  const bhNormal = computeSingularitySpec(false, "gold", makeSeqRng([0.2, 0.5, 0.5, 0.5, 0.5]));
  assert.notEqual(bhNormal.endX, bhNormal.startX);
  assert.ok(bhNormal.endX >= 0.22 && bhNormal.endX <= 0.78);

  const convoyReduced = computeConvoySpec(true, rng);
  assert.ok(convoyReduced.startX >= 32 && convoyReduced.startX <= 68);

  const aurora = computeAuroraSpec(false, 3, rng);
  assert.ok(aurora.width >= 360 && aurora.width <= 500);

  const pulsar = computePulsarSpec(false, rng);
  assert.ok(pulsar.sizePx >= 156 && pulsar.sizePx <= 192);
});

test("resolveViewportPixels and computeSingularityHitboxSize compute crisp GPU pixel values", async () => {
  const { computeSingularityHitboxSize, resolveViewportPixels } = await import("./cosmicEventsLogic.ts");
  assert.equal(resolveViewportPixels(50, 1200), 600);
  assert.equal(resolveViewportPixels(-15.5, 1000), -155);
  assert.equal(resolveViewportPixels(20, 0), 0);
  assert.equal(resolveViewportPixels(20, Number.NaN), 0);

  assert.equal(computeSingularityHitboxSize(56), 252);
  assert.equal(computeSingularityHitboxSize(10), 120);
});

test("all 8 phenomena are cataloged, unlockable, and reachable via pickWeightedPhenomenon", async () => {
  const { PHENOMENA, isPhenomenonId } = await import("../data/phenomena.ts");
  assert.equal(PHENOMENA.length, 8);
  const expectedIds = [
    "splitting_bolide",
    "aurora_curtain",
    "singularity_lens",
    "freighter_convoy",
    "resonant_pulsar",
    "supernova_remnant",
    "eclipse_transit",
    "meteor_shower",
  ];
  for (const id of expectedIds) {
    assert.equal(isPhenomenonId(id), true);
    assert.equal(resolvePhenomenonSpawn(id, "sol", "earth", null), id);
  }

  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    seen.add(pickWeightedPhenomenon("expanse", "jupiter", null, () => i / 200));
  }
  assert.equal(seen.size, 8);
  for (const id of expectedIds) {
    assert.equal(seen.has(id), true, `Expected ${id} to be reachable in expanse sector`);
  }

  assert.equal(computePhenomenonDewGain("supernova_remnant", "sighted", false), 1);
  assert.equal(computePhenomenonDewGain("supernova_remnant", "captured", false), 2);
  assert.equal(computePhenomenonDewGain("supernova_remnant", "captured", true), 1);
  assert.equal(computePhenomenonDewGain("eclipse_transit", "captured", false), 2);
  assert.equal(computePhenomenonDewGain("meteor_shower", "captured", false), 2);
});

test("pickWeightedPhenomenon gently favors undiscovered phenomena without eliminating repeats", () => {
  const discovered = new Set([
    "splitting_bolide",
    "aurora_curtain",
    "freighter_convoy",
    "meteor_shower",
    "eclipse_transit",
    "resonant_pulsar",
    "supernova_remnant",
  ]);
  let baseCount = 0;
  let boostedCount = 0;
  for (let i = 0; i < 400; i++) {
    const r = i / 400;
    if (pickWeightedPhenomenon("sol", "earth", null, () => r) === "singularity_lens") baseCount++;
    if (pickWeightedPhenomenon("sol", "earth", null, () => r, discovered) === "singularity_lens") {
      boostedCount++;
    }
  }
  assert.ok(boostedCount > baseCount, `Expected undiscovered boost (${boostedCount} > ${baseCount})`);
});


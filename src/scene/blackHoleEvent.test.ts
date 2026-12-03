import test from "node:test";
import assert from "node:assert/strict";
import {
  deflectStarAroundLens,
  getActiveBlackHoleEvent,
  markActiveBlackHoleCaptured,
  sampleBlackHoleEventState,
  setActiveBlackHoleEvent,
  setActiveBlackHoleHover,
  triggerActiveBlackHolePulse,
  type ActiveBlackHoleEvent,
} from "./blackHoleEvent.ts";

function makeTestBh(overrides: Partial<ActiveBlackHoleEvent> = {}): ActiveBlackHoleEvent {
  return {
    id: 7,
    startAt: 1000,
    durMs: 20_000,
    startX: 0.25,
    startY: 0.3,
    endX: 0.55,
    endY: 0.34,
    radiusPx: 54,
    tilt: -0.18,
    palette: "violet",
    ...overrides,
  };
}

test("sampleBlackHoleEventState matches linear CSS hitbox trajectory and freezes under reduced motion", () => {
  const ev = makeTestBh();

  assert.equal(sampleBlackHoleEventState(ev, 999, false), null);
  assert.equal(sampleBlackHoleEventState(ev, 21_000, false), null);

  const mid = sampleBlackHoleEventState(ev, 11_000, false);
  assert.ok(mid);
  assert.ok(Math.abs(mid.progress - 0.5) < 1e-6);
  assert.ok(Math.abs(mid.nx - 0.4) < 1e-6);
  assert.ok(Math.abs(mid.ny - 0.32) < 1e-6);
  assert.ok(Math.abs(mid.radiusPx - 54 * 1.04) < 1e-4);

  const midReduced = sampleBlackHoleEventState(ev, 11_000, true);
  assert.ok(midReduced);
  assert.equal(midReduced.nx, ev.startX);
  assert.equal(midReduced.ny, ev.startY);
  assert.equal(midReduced.radiusPx, ev.radiusPx);
});

test("hover, capture, and repeat resonance pulses propagate cleanly through coordinator", () => {
  const ev = makeTestBh();
  setActiveBlackHoleEvent(ev);
  assert.equal(getActiveBlackHoleEvent()?.id, 7);

  setActiveBlackHoleHover(7, true, 1.8, -1.4);
  const hovered = sampleBlackHoleEventState(getActiveBlackHoleEvent(), 6000, false);
  assert.ok(hovered);
  assert.equal(hovered.hovered, true);
  assert.equal(hovered.hoverDx, 1);
  assert.equal(hovered.hoverDy, -1);

  markActiveBlackHoleCaptured(7, 6000);
  const afterCap = sampleBlackHoleEventState(getActiveBlackHoleEvent(), 6300, false);
  assert.ok(afterCap);
  assert.ok(afterCap.capturePulse > 0.5);
  assert.ok(afterCap.captureWave > 0 && afterCap.captureWave < 1);
  assert.equal(afterCap.isRepeatPulse, false);

  triggerActiveBlackHolePulse(7, 8200);
  const afterRepeat = sampleBlackHoleEventState(getActiveBlackHoleEvent(), 8450, false);
  assert.ok(afterRepeat);
  assert.equal(afterRepeat.isRepeatPulse, true);
  assert.ok(afterRepeat.resonancePulse > 0.5);
  assert.ok(afterRepeat.resonanceWave > 0 && afterRepeat.resonanceWave < 1);

  setActiveBlackHoleHover(7, false);
  const unhovered = sampleBlackHoleEventState(getActiveBlackHoleEvent(), 8500, false);
  assert.ok(unhovered);
  assert.equal(unhovered.hovered, false);
  assert.equal(unhovered.hoverDx, 0);

  setActiveBlackHoleEvent(null);
});

test("deflectStarAroundLens bends and magnifies nearby stars while leaving distant stars untouched", () => {
  const out = { x: 0, y: 0, boost: 1 };

  const nearHit = deflectStarAroundLens(160, 100, 100, 100, 60, 1, out);
  assert.equal(nearHit, true);
  assert.ok(out.x > 160, "star should deflect radially outward around the Einstein ring");
  assert.equal(out.y, 100);
  assert.ok(out.boost > 1.1);

  const farHit = deflectStarAroundLens(500, 500, 100, 100, 60, 1, out);
  assert.equal(farHit, false);
  assert.equal(out.x, 500);
  assert.equal(out.y, 500);
  assert.equal(out.boost, 1);
});

test("hitTestBlackHoleEvent covers outer accretion disk and sync/interact bridge fires cleanly", async () => {
  const {
    hitTestBlackHoleEvent,
    setActiveBlackHoleInteractHandler,
    syncActiveBlackHoleStart,
    triggerActiveBlackHoleInteraction,
  } = await import("./blackHoleEvent.ts");

  const centerHit = hitTestBlackHoleEvent(400, 220, 400, 220, 56);
  assert.equal(centerHit.hit, true);
  assert.equal(centerHit.normDx, 0);
  assert.equal(centerHit.normDy, 0);

  // Outer glowing accretion disk wing (~2.0x radiusPx away) must still register as a hit
  const diskWingHit = hitTestBlackHoleEvent(400 + 112, 220, 400, 220, 56);
  assert.equal(diskWingHit.hit, true);
  assert.ok(diskWingHit.normDx > 0.7 && diskWingHit.normDx <= 1);

  // Far away misses cleanly
  const miss = hitTestBlackHoleEvent(400 + 200, 220, 400, 220, 56);
  assert.equal(miss.hit, false);

  const ev = makeTestBh({ id: 99, startAt: 1000 });
  setActiveBlackHoleEvent(ev);
  syncActiveBlackHoleStart(99, 1420);
  assert.equal(getActiveBlackHoleEvent()?.startAt, 1420);

  let received: [number, number, number] | null = null;
  setActiveBlackHoleInteractHandler((id, x, y) => {
    received = [id, x, y];
  });
  assert.equal(triggerActiveBlackHoleInteraction(98, 10, 20), false);
  assert.equal(triggerActiveBlackHoleInteraction(99, 412, 228), true);
  assert.deepEqual(received, [99, 412, 228]);

  setActiveBlackHoleInteractHandler(null);
  setActiveBlackHoleEvent(null);
});

test("setActiveBlackHoleHidden freezes elapsed timeline without catch-up jump on resume", async () => {
  const {
    createSampledBlackHoleEvent,
    sampleBlackHoleEventStateInto,
    setActiveBlackHoleHidden,
  } = await import("./blackHoleEvent.ts");

  const ev = makeTestBh({ id: 55, startAt: 1000, durMs: 20_000 });
  setActiveBlackHoleEvent(ev);
  const out = createSampledBlackHoleEvent();

  assert.equal(sampleBlackHoleEventStateInto(ev, 5000, false, out), true);
  assert.ok(Math.abs(out.progress - 0.2) < 1e-6);

  // Tab hidden at 5000ms for 120 seconds
  setActiveBlackHoleHidden(true, 5000);
  assert.equal(sampleBlackHoleEventStateInto(ev, 125_000, false, out), true);
  assert.ok(Math.abs(out.progress - 0.2) < 1e-6, "progress must freeze while hidden");

  // Tab visible again at 125_000ms; 1000ms later progress advances only by 1s (0.05)
  setActiveBlackHoleHidden(false, 125_000);
  assert.equal(sampleBlackHoleEventStateInto(ev, 126_000, false, out), true);
  assert.ok(Math.abs(out.progress - 0.25) < 1e-6, `expected 0.25, got ${out.progress}`);

  setActiveBlackHoleEvent(null);
});

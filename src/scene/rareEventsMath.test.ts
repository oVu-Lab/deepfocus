import assert from "node:assert/strict";
import test from "node:test";
import {
  RARE_COOLDOWN_MS,
  RARE_MAX_DT_SEC,
  RARE_MAX_INTERVAL_MS,
  RARE_MIN_INTERVAL_MS,
  capFrameDt,
  cinematicEnvelope,
  computeNextRareEventDelayMs,
  createPauseableClock,
  easeInOutSine,
  evaluateSpawnGate,
  getPauseableElapsedMs,
  isEventDrawable,
  reducedMotionEnvelope,
  setPauseableClockHidden,
  smootherstep,
} from "./rareEventsMath";

test("easeInOutSine and smootherstep respect [0, 1] boundaries and monotonic rise", () => {
  assert.equal(easeInOutSine(0), 0);
  assert.equal(easeInOutSine(1), 1);
  assert.ok(Math.abs(easeInOutSine(0.5) - 0.5) < 1e-6);

  assert.equal(smootherstep(0.2, 0.8, 0.1), 0);
  assert.equal(smootherstep(0.2, 0.8, 0.85), 1);
  assert.ok(smootherstep(0.2, 0.8, 0.5) > 0.49 && smootherstep(0.2, 0.8, 0.5) < 0.51);
});

test("cinematicEnvelope has quiet omen entry, full peak, and longer afterglow fade-out", () => {
  assert.equal(cinematicEnvelope(0), 0);
  assert.equal(cinematicEnvelope(1), 0);

  const omen = cinematicEnvelope(0.05);
  assert.ok(omen > 0 && omen < 0.14, `expected subtle omen glimmer, got ${omen}`);

  const peak = cinematicEnvelope(0.45);
  assert.equal(peak, 1);

  const lateTail = cinematicEnvelope(0.85);
  assert.ok(lateTail > 0.1 && lateTail < 0.85, `expected lingering afterglow, got ${lateTail}`);

  const reducedPeak = reducedMotionEnvelope(0.45);
  assert.ok(reducedPeak > 0.5 && reducedPeak <= 0.65);
});

test("computeNextRareEventDelayMs enforces 5m min and 8-20m band while favoring rest", () => {
  const minDelay = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 900,
    elapsedSec: 300,
    isFirst: false,
    rand: 0,
  });
  const maxDelay = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 900,
    elapsedSec: 300,
    isFirst: false,
    rand: 0.9999,
  });
  const restMid = computeNextRareEventDelayMs({
    phase: "rest",
    remainingSec: 200,
    elapsedSec: 100,
    isFirst: false,
    rand: 0.5,
  });
  const focusMid = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 900,
    elapsedSec: 300,
    isFirst: false,
    rand: 0.5,
  });

  assert.ok(minDelay >= RARE_MIN_INTERVAL_MS);
  assert.ok(maxDelay <= RARE_MAX_INTERVAL_MS);
  assert.ok(restMid >= RARE_MIN_INTERVAL_MS);
  assert.ok(restMid < focusMid, "rest phase should be gently preferred over focus");
});

test("evaluateSpawnGate avoids final focus minute, respects cooldown, and blocks hidden/active states", () => {
  const finalMin = evaluateSpawnGate({
    phase: "focus",
    remainingSec: 42,
    elapsedSec: 1200,
    warping: false,
    hidden: false,
    hasActiveEvent: false,
    msSinceLastEnd: RARE_COOLDOWN_MS + 10_000,
    reducedMotion: false,
  });
  assert.equal(finalMin.allow, false);
  assert.equal(finalMin.reason, "focus_final_minute");
  assert.ok(finalMin.deferMs >= 55_000);

  const cooldown = evaluateSpawnGate({
    phase: "rest",
    remainingSec: 200,
    elapsedSec: 100,
    warping: false,
    hidden: false,
    hasActiveEvent: false,
    msSinceLastEnd: 60_000,
    reducedMotion: false,
  });
  assert.equal(cooldown.allow, false);
  assert.equal(cooldown.reason, "cooldown");

  const steadyFocus = evaluateSpawnGate({
    phase: "focus",
    remainingSec: 600,
    elapsedSec: 300,
    warping: false,
    hidden: false,
    hasActiveEvent: false,
    msSinceLastEnd: RARE_COOLDOWN_MS + 1000,
    reducedMotion: false,
  });
  assert.equal(steadyFocus.allow, true);
});

test("PauseableClock freezes completely during document.hidden and resumes without catch-up", () => {
  const clock = createPauseableClock(1000, false);
  assert.equal(getPauseableElapsedMs(clock, 3500), 2500);

  setPauseableClockHidden(clock, true, 3500);
  // 5 minutes pass while hidden
  assert.equal(getPauseableElapsedMs(clock, 303_500), 2500);

  setPauseableClockHidden(clock, false, 303_500);
  // 1 second after returning
  assert.equal(getPauseableElapsedMs(clock, 304_500), 3500);
});

test("isEventDrawable culls invisible alpha and off-viewport bounding boxes", () => {
  const vr = { x: 100, y: 50, w: 800, h: 500 };
  assert.equal(isEventDrawable(0.005, 400, 250, 50, 50, vr), false);
  assert.equal(isEventDrawable(0.8, 20, 250, 40, 40, vr), false);
  assert.equal(isEventDrawable(0.8, 960, 250, 40, 40, vr), false);
  assert.equal(isEventDrawable(0.8, 450, 250, 40, 40, vr), true);
});

test("capFrameDt strictly enforces 50ms maximum step", () => {
  assert.equal(capFrameDt(0.016), 0.016);
  assert.equal(capFrameDt(0.25), RARE_MAX_DT_SEC);
  assert.equal(capFrameDt(-1), 0);
  assert.equal(capFrameDt(Number.NaN), 0);
});

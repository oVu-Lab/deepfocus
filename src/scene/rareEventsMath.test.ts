import assert from "node:assert/strict";
import test from "node:test";
import {
  MIN_BRIGHTNESS_PERIOD_SEC,
  RARE_COOLDOWN_MS,
  RARE_FIRST_MAX_MS,
  RARE_FIRST_MIN_MS,
  RARE_MAX_DRY_SPELL_MS,
  RARE_MAX_DT_SEC,
  RARE_MAX_INTERVAL_MS,
  RARE_MIN_INTERVAL_MS,
  RARE_RESUME_SETTLE_MS,
  alignRareWaitOnFocusStart,
  armRareWait,
  calmOsc01,
  capFrameDt,
  cinematicEnvelope,
  computeNextRareEventDelayMs,
  createDtSmoother,
  createPauseableClock,
  createRareStarPerturb,
  createRareWaitState,
  easeInOutSine,
  evaluateSpawnGate,
  getPauseableElapsedMs,
  isEventDrawable,
  markRareEventCompleted,
  modulateStarAlphaNearEvent,
  pauseRareWaitOnHide,
  reducedMotionEnvelope,
  resetDtSmoother,
  resumeRareWaitOnShow,
  setPauseableClockHidden,
  smootherstep,
  stepDtSmoother,
} from "./rareEventsMath";
import {
  clampBakeDim,
  selectMipIndex,
  tileFbm2D,
  tileValueNoise2D,
  tileWorley2D,
  warpedTileFbm2D,
} from "./rareEventsNoise";

test("easeInOutSine and smootherstep respect [0, 1] boundaries and monotonic rise", () => {
  assert.equal(easeInOutSine(0), 0);
  assert.equal(easeInOutSine(1), 1);
  assert.ok(Math.abs(easeInOutSine(0.5) - 0.5) < 1e-6);

  assert.equal(smootherstep(0.2, 0.8, 0.1), 0);
  assert.equal(smootherstep(0.2, 0.8, 0.85), 1);
  assert.ok(smootherstep(0.2, 0.8, 0.5) > 0.49 && smootherstep(0.2, 0.8, 0.5) < 0.51);
});

test("cinematicEnvelope has quiet omen entry, full peak, and >= 1.5x longer afterglow fade-out", () => {
  assert.equal(cinematicEnvelope(0), 0);
  assert.equal(cinematicEnvelope(1), 0);

  const omen = cinematicEnvelope(0.045);
  assert.ok(omen > 0 && omen < 0.14, `expected subtle omen glimmer, got ${omen}`);

  const peak = cinematicEnvelope(0.45);
  assert.equal(peak, 1);

  const lateTail = cinematicEnvelope(0.85);
  assert.ok(lateTail > 0.1 && lateTail < 0.85, `expected lingering afterglow, got ${lateTail}`);

  // Even if caller passes a short fade-out window, envelope enforces fadeOut >= 1.5 * fadeIn
  const clampedTail = cinematicEnvelope(0.76, 0.08, 0.25, 0.9);
  assert.ok(clampedTail < 0.99, `expected fade-out to start by <= 0.625 when fadeIn=0.25, got ${clampedTail}`);

  const reducedPeak = reducedMotionEnvelope(0.45);
  assert.ok(reducedPeak > 0.5 && reducedPeak <= 0.65);
});

test("computeNextRareEventDelayMs enforces rare-yet-reliable bands, favors rest, and respects dry-spell ceiling", () => {
  const firstMin = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 1500,
    elapsedSec: 0,
    isFirst: true,
    rand: 0,
  });
  const firstMax = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 1500,
    elapsedSec: 0,
    isFirst: true,
    rand: 0.9999,
  });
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

  assert.ok(firstMin >= RARE_FIRST_MIN_MS && firstMax <= RARE_FIRST_MAX_MS);
  assert.ok(minDelay >= RARE_MIN_INTERVAL_MS);
  assert.ok(maxDelay <= RARE_MAX_INTERVAL_MS);
  assert.ok(restMid >= RARE_MIN_INTERVAL_MS);
  assert.ok(restMid < focusMid, "rest phase should be gently preferred over focus");

  // Soft dry-spell pity cap clamps long delays when dry time approaches RARE_MAX_DRY_SPELL_MS
  const clamped = computeNextRareEventDelayMs({
    phase: "focus",
    remainingSec: 700,
    elapsedSec: 800,
    isFirst: false,
    msSinceLastEvent: RARE_MAX_DRY_SPELL_MS - 60_000,
    rand: 0.999,
  });
  assert.equal(clamped, 60_000);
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

test("capFrameDt and DtSmoother clamp to 50ms and exponentially damp frame jitter", () => {
  assert.equal(capFrameDt(0.016), 0.016);
  assert.equal(capFrameDt(0.25), RARE_MAX_DT_SEC);
  assert.equal(capFrameDt(-1), 0);
  assert.equal(capFrameDt(Number.NaN), 0);

  const sm = createDtSmoother(1 / 60);
  const first = stepDtSmoother(sm, 0.016);
  assert.equal(first, 0.016);
  const spike = stepDtSmoother(sm, 0.5); // capped to 0.05 then smoothed
  assert.ok(spike > 0.016 && spike < 0.035, `expected damped spike, got ${spike}`);
  resetDtSmoother(sm, 1 / 60);
  assert.equal(sm.initialized, false);
});

test("calmOsc01 enforces minimum 2s brightness cycle period", () => {
  // Even if passed 0.4s period, it clamps to MIN_BRIGHTNESS_PERIOD_SEC (2.0s)
  const atQuarter = calmOsc01(MIN_BRIGHTNESS_PERIOD_SEC * 0.25, 0.4, 0);
  const atThreeQuarter = calmOsc01(MIN_BRIGHTNESS_PERIOD_SEC * 0.75, 0.4, 0);
  assert.ok(atQuarter > 0.99);
  assert.ok(atThreeQuarter < 0.01);
});

test("modulateStarAlphaNearEvent softly perturbs nearby stars and leaves distant stars untouched", () => {
  const p = createRareStarPerturb();
  p.active = true;
  p.cx = 500;
  p.cy = 200;
  p.radius = 120;
  p.strength = -0.35;
  assert.equal(modulateStarAlphaNearEvent(900, 200, p), 1);
  const centerMult = modulateStarAlphaNearEvent(500, 200, p);
  assert.ok(centerMult < 0.7 && centerMult >= 0.6);

  p.strength = 0.24;
  p.ringFrac = 0.75;
  const ringMult = modulateStarAlphaNearEvent(590, 200, p);
  const innerMult = modulateStarAlphaNearEvent(500, 200, p);
  assert.ok(ringMult > innerMult && ringMult <= 1.32);
});

test("tileable fBm, domain-warped fBm, and Worley noise wrap seamlessly at boundaries", () => {
  const n0 = tileValueNoise2D(0, 0.35, 6, 4, 42);
  const n1 = tileValueNoise2D(1, 0.35, 6, 4, 42);
  assert.ok(Math.abs(n0 - n1) < 1e-6);

  const f0 = tileFbm2D(0.25, 0, 5, 5, 4, 99);
  const f1 = tileFbm2D(0.25, 1, 5, 5, 4, 99);
  assert.ok(Math.abs(f0 - f1) < 1e-6);

  const w0 = warpedTileFbm2D(0, 0.6, 4, 4, 3, 0.14, 108);
  const w1 = warpedTileFbm2D(1, 0.6, 4, 4, 3, 0.14, 108);
  assert.ok(Math.abs(w0 - w1) < 1e-6);
  assert.ok(w0 >= 0 && w0 <= 1);

  const c0 = tileWorley2D(0, 0.2, 6, 6, 77);
  const c1 = tileWorley2D(1, 0.2, 6, 6, 77);
  assert.ok(Math.abs(c0.d1 - c1.d1) < 1e-6);
  assert.ok(Math.abs(c0.ridge - c1.ridge) < 1e-6);
});

test("selectMipIndex and clampBakeDim respect DPR and 2048 ceiling without downscale aliasing", () => {
  assert.equal(selectMipIndex([512, 256, 128], 480), 0);
  assert.equal(selectMipIndex([512, 256, 128], 220), 1);
  assert.equal(selectMipIndex([512, 256, 128], 110), 2);
  assert.equal(clampBakeDim(1600, 2, false), 2048);
  assert.equal(clampBakeDim(240, 1, false), 240);
  assert.equal(clampBakeDim(240, 2, false), 480);
});

test("RareWaitState preserves countdown across tab switches and aligns on focus launch", () => {
  const ws = createRareWaitState(0);
  armRareWait(ws, 300_000, 0); // 5 min wait

  // User stays on tab for 3 minutes, then switches away for 2 minutes while docked (idle)
  const remAtHide = pauseRareWaitOnHide(ws, 180_000);
  assert.equal(remAtHide, 120_000);

  const remAtShowIdle = resumeRareWaitOnShow(ws, 300_000, false);
  assert.equal(remAtShowIdle, 120_000, "idle tab return must preserve remaining wait, never reset");

  // Switch away for 4 minutes during active focus flight -> credits 45% of away time down to settle floor
  pauseRareWaitOnHide(ws, 320_000); // 100s left
  const remAtShowFocus = resumeRareWaitOnShow(ws, 560_000, true); // 240s away -> 108s credited -> floor 12s
  assert.equal(remAtShowFocus, RARE_RESUME_SETTLE_MS + 3_000);

  // Launching a focus flight caps an overly long idle timer to RARE_FIRST_MAX_MS
  armRareWait(ws, 600_000, 600_000);
  const aligned = alignRareWaitOnFocusStart(ws, 610_000);
  assert.equal(aligned.reschedule, true);
  assert.equal(aligned.nextDelayMs, RARE_FIRST_MAX_MS);

  markRareEventCompleted(ws, 700_000);
  assert.equal(ws.armed, false);
  assert.equal(ws.lastEventAtMs, 700_000);
});

test("25-minute focus flights reliably witness 1-3 rare cosmic events even with periodic tab switches", () => {
  const FLIGHT_MS = 25 * 60 * 1000;
  const EVENT_DUR_MS = 22_000;

  const simulateFlight = (seed: number, withTabSwitches: boolean): number => {
    let s = seed | 0;
    const nextRand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };

    const ws = createRareWaitState(0);
    let lastEndMs = -999_999;
    let count = 0;

    let delay = computeNextRareEventDelayMs({
      phase: "focus",
      remainingSec: 1500,
      elapsedSec: 0,
      isFirst: true,
      msSinceLastEvent: 0,
      rand: nextRand(),
    });
    armRareWait(ws, delay, 0);

    let now = 0;
    let nextTabSwitchAt = withTabSwitches ? 240_000 : Number.POSITIVE_INFINITY; // switch away every 4m for 90s

    while (now < FLIGHT_MS) {
      const dueAt = ws.armedAtMs + ws.remainingMs;
      const stepTo = Math.min(dueAt, nextTabSwitchAt, FLIGHT_MS);
      if (stepTo >= FLIGHT_MS) break;

      if (stepTo === nextTabSwitchAt) {
        pauseRareWaitOnHide(ws, stepTo);
        const returnAt = Math.min(FLIGHT_MS, stepTo + 90_000);
        if (returnAt >= FLIGHT_MS) break;
        resumeRareWaitOnShow(ws, returnAt, true);
        now = returnAt;
        nextTabSwitchAt = returnAt + 240_000;
        continue;
      }

      now = dueAt;
      const gate = evaluateSpawnGate({
        phase: "focus",
        remainingSec: (FLIGHT_MS - now) / 1000,
        elapsedSec: now / 1000,
        warping: false,
        hidden: false,
        hasActiveEvent: false,
        msSinceLastEnd: now - lastEndMs,
        reducedMotion: false,
      });

      if (!gate.allow) {
        armRareWait(ws, gate.deferMs, now);
        continue;
      }

      count++;
      now += EVENT_DUR_MS;
      lastEndMs = now;
      markRareEventCompleted(ws, now);

      delay = computeNextRareEventDelayMs({
        phase: "focus",
        remainingSec: Math.max(0, (FLIGHT_MS - now) / 1000),
        elapsedSec: now / 1000,
        isFirst: false,
        msSinceLastEvent: 0,
        rand: nextRand(),
      });
      armRareWait(ws, delay, now);
    }

    return count;
  };

  let minUninterrupted = Infinity;
  let maxUninterrupted = 0;
  let minTabSwitched = Infinity;
  let maxTabSwitched = 0;

  for (let i = 1; i <= 100; i++) {
    const c1 = simulateFlight(i * 7919, false);
    minUninterrupted = Math.min(minUninterrupted, c1);
    maxUninterrupted = Math.max(maxUninterrupted, c1);

    const c2 = simulateFlight(i * 7919, true);
    minTabSwitched = Math.min(minTabSwitched, c2);
    maxTabSwitched = Math.max(maxTabSwitched, c2);
  }

  assert.ok(minUninterrupted >= 1, `Expected >=1 event in every 25m flight, got min=${minUninterrupted}`);
  assert.ok(maxUninterrupted <= 4, `Expected rare pacing (<=4 events in 25m), got max=${maxUninterrupted}`);
  assert.ok(minTabSwitched >= 1, `Expected >=1 event even with periodic tab switches, got min=${minTabSwitched}`);
  assert.ok(maxTabSwitched <= 4, `Expected rare pacing with tab switches (<=4), got max=${maxTabSwitched}`);
});

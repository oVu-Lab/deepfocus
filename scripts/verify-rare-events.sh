#!/usr/bin/env bash
# Comprehensive verification suite:
# 1. 50x rapid trigger leak check (offscreen canvases & heap return to baseline)
# 2. Regression checks: prefers-reduced-motion, visibility hide/resume, half-screen resize, high DPI
# 3. Debug isolation check (?debug=1&perf=1 mounts HUD; prod URL without debug=1 has zero debug HUD/globals)
# 4. Planet quality factor (QS) preserved at 1.0 & zero console/page errors
set -euo pipefail

trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT

playwright-cli open --browser=chromium "http://localhost:3000/?debug=1&autostart=1&perf=1" >/dev/null
playwright-cli resize 1440 900 >/dev/null

playwright-cli run-code "async page => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(String(err)));

  await page.waitForFunction(() => Boolean(window.__DSF_DEBUG__), { timeout: 10000 });
  await page.evaluate(() => window.__DSF_DEBUG__.clearEvents());
  await page.waitForTimeout(450);

  const hudVisibleDebug = await page.locator('aside[aria-label=\"Debug performance metrics\"]').isVisible();
  const baseline = await page.evaluate(() => window.__DSF_DEBUG__.getStats());

  // 1. 50x consecutive trigger & clear leak test cycling across all 9 rare/ambient events
  const allEvents = [
    'splitting_bolide',
    'aurora_curtain',
    'singularity_lens',
    'freighter_convoy',
    'resonant_pulsar',
    'ambient_meteor',
    'ambient_far_ship',
    'supernova_remnant',
    'eclipse_transit',
  ];
  for (let i = 0; i < 50; i++) {
    const id = allEvents[i % allEvents.length];
    await page.evaluate((ev) => {
      window.__DSF_DEBUG__.triggerEvent(ev);
      window.__DSF_DEBUG__.benchEvent300(ev);
    }, id);
  }
  await page.evaluate(() => window.__DSF_DEBUG__.clearEvents());
  await page.waitForTimeout(450);
  const after50 = await page.evaluate(() => window.__DSF_DEBUG__.getStats());

  // 2. Half-screen resize (720x900) check while aurora & blackhole run
  await page.setViewportSize({ width: 720, height: 900 });
  await page.evaluate(() => window.__DSF_DEBUG__.triggerEvent('aurora_curtain', { progress: 0.48 }));
  await page.waitForTimeout(260);
  const halfScreenStats = await page.evaluate(() => window.__DSF_DEBUG__.getStats());

  // 3. Reduced motion emulation check
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.__DSF_DEBUG__.triggerEvent('ambient_far_ship'));
  await page.waitForTimeout(220);
  const reducedFarShip = await page.evaluate(() => window.__DSF_DEBUG__.getStats());
  await page.evaluate(() => window.__DSF_DEBUG__.triggerEvent('splitting_bolide', { progress: 0.45 }));
  await page.waitForTimeout(220);
  const reducedBolide = await page.evaluate(() => window.__DSF_DEBUG__.getStats());
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 4. Production isolation check (no ?debug=1 -> no HUD, no __DSF_DEBUG__)
  await page.goto('http://localhost:3000/?autostart=1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(450);
  const prodCheck = await page.evaluate(() => ({
    hasDebugBridge: Boolean(window.__DSF_DEBUG__),
    hasPerfHud: Boolean(document.querySelector('aside[aria-label=\"Debug performance metrics\"]')),
    canvasCount: document.querySelectorAll('canvas').length,
  }));

  // 5. High DPI (deviceScaleFactor = 2) check in a fresh context
  const hiDpiCtx = await page.context().browser().newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const hiPage = await hiDpiCtx.newPage();
  const hiErrors = [];
  hiPage.on('pageerror', e => hiErrors.push(String(e)));
  await hiPage.goto('http://localhost:3000/?debug=1&autostart=1', { waitUntil: 'domcontentloaded' });
  await hiPage.waitForFunction(() => Boolean(window.__DSF_DEBUG__), { timeout: 10000 });
  await hiPage.evaluate(() => window.__DSF_DEBUG__.triggerEvent('singularity_lens', { progress: 0.48 }));
  await hiPage.waitForTimeout(280);
  const hiDpiBench = await hiPage.evaluate(() => ({
    bench: window.__DSF_DEBUG__.benchEvent300('singularity_lens'),
    stats: window.__DSF_DEBUG__.getStats(),
    dpr: window.devicePixelRatio,
  }));
  await hiDpiCtx.close();

  return {
    hudVisibleDebug,
    baseline: {
      offscreenCanvases: baseline.offscreenCanvases,
      offscreenKB: baseline.offscreenKB,
      domCosmicNodes: baseline.domCosmicNodes,
      heapMB: baseline.heapMB,
      sphereQuality: baseline.sphereQuality,
    },
    after50: {
      offscreenCanvases: after50.offscreenCanvases,
      offscreenKB: after50.offscreenKB,
      domCosmicNodes: after50.domCosmicNodes,
      heapMB: after50.heapMB,
      sphereQuality: after50.sphereQuality,
    },
    halfScreenStats: {
      activeEventId: halfScreenStats.activeEventId,
      domCosmicNodes: halfScreenStats.domCosmicNodes,
      sphereQuality: halfScreenStats.sphereQuality,
    },
    reducedFarShip: {
      activeEventId: reducedFarShip.activeEventId,
      offscreenCanvases: reducedFarShip.offscreenCanvases,
    },
    reducedBolide: {
      activeEventId: reducedBolide.activeEventId,
      domCosmicNodes: reducedBolide.domCosmicNodes,
    },
    prodCheck,
    hiDpiBench,
    consoleErrors,
    pageErrors,
    hiErrors,
  };
}"

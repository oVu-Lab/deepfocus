#!/usr/bin/env bash
# Reusable Playwright CLI benchmark for Rare Cosmic Events (300 frames per event)
# Usage: bash scripts/bench-rare-events.sh [event_id ...]
# Example: bash scripts/bench-rare-events.sh idle splitting_bolide aurora_curtain
set -euo pipefail

trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT

URL="${BENCH_URL:-http://localhost:3000/?debug=1&autostart=1&unthrottled=1}"
FRAMES="${BENCH_FRAMES:-300}"

if [ "$#" -gt 0 ]; then
  EVENTS=("$@")
else
  EVENTS=(
    "idle"
    "splitting_bolide"
    "aurora_curtain"
    "singularity_lens"
    "freighter_convoy"
    "resonant_pulsar"
    "ambient_meteor"
    "ambient_far_ship"
  )
fi

EVENTS_JSON=$(printf '"%s",' "${EVENTS[@]}")
EVENTS_JSON="[${EVENTS_JSON%,}]"

playwright-cli open --browser=chromium "$URL" >/dev/null
playwright-cli resize 1440 900 >/dev/null

playwright-cli run-code "async page => {
  const events = ${EVENTS_JSON};
  const targetFrames = ${FRAMES};
  await page.waitForFunction(() => Boolean(window.__DSF_DEBUG__), { timeout: 10000 });
  await page.evaluate(() => {
    window.__DSF_DEBUG__.clearEvents();
  });
  await page.waitForTimeout(900);

  const results = [];
  for (const evId of events) {
    if (evId === 'idle') {
      await page.evaluate(() => {
        window.__DSF_DEBUG__.clearEvents();
      });
    } else {
      await page.evaluate((id) => {
        window.__DSF_DEBUG__.triggerEvent(id, { continuous: true });
      }, evId);
    }
    await page.waitForTimeout(250);
    await page.evaluate(() => {
      window.__DSF_DEBUG__.resetStats();
      window.__BENCH_RAF__ = { last: performance.now(), gaps: [] };
      const tick = (now) => {
        const b = window.__BENCH_RAF__;
        if (!b || b.stopped) return;
        const g = now - b.last;
        b.last = now;
        if (b.gaps.length < 300) b.gaps.push(g);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(() => window.__DSF_DEBUG__.getStats());
      const count = evId === 'idle' ? snap.frames : snap.activeFrames;
      if (count >= targetFrames) break;
      await page.waitForTimeout(150);
    }
    const finalSnap = await page.evaluate(() => {
      const b = window.__BENCH_RAF__;
      if (b) b.stopped = true;
      const gaps = b ? b.gaps.slice().sort((a, c) => a - c) : [];
      const avgGap = gaps.length ? Number((gaps.reduce((s, v) => s + v, 0) / gaps.length).toFixed(2)) : 0;
      const p95Gap = gaps.length ? Number(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.95))].toFixed(2)) : 0;
      const cssAnimLayers = document.querySelectorAll('.cosmic-events [class*=\"phenom-\"], .cosmic-events img, .cosmic-events svg').length;
      return {
        ...window.__DSF_DEBUG__.getStats(),
        rafAvgMs: avgGap,
        rafP95Ms: p95Gap,
        cssAnimLayers,
      };
    });
    results.push({ event: evId, ...finalSnap });
  }
  return results;
}"

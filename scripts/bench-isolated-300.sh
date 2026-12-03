#!/usr/bin/env bash
# Fast deterministic 300-frame isolated Canvas update+draw benchmark via Playwright CLI
# Usage: bash scripts/bench-isolated-300.sh [event_id ...]
set -euo pipefail

trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT

URL="${BENCH_URL:-http://localhost:3000/?debug=1&autostart=1}"

if [ "$#" -gt 0 ]; then
  EVENTS=("$@")
else
  EVENTS=(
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
  await page.waitForFunction(() => Boolean(window.__DSF_DEBUG__), { timeout: 10000 });
  await page.evaluate(() => window.__DSF_DEBUG__.clearEvents());
  await page.waitForTimeout(500);
  const out = [];
  for (const id of events) {
    await page.evaluate((ev) => window.__DSF_DEBUG__.triggerEvent(ev, { continuous: true }), id);
    await page.waitForTimeout(180);
    const res = await page.evaluate((ev) => {
      const b = window.__DSF_DEBUG__.benchEvent300(ev);
      const s = window.__DSF_DEBUG__.getStats();
      return {
        event: ev,
        bench300: b,
        domCosmicNodes: s.domCosmicNodes,
        offscreenCanvases: s.offscreenCanvases,
        offscreenKB: s.offscreenKB,
        sphereQuality: s.sphereQuality,
        heapMB: s.heapMB,
      };
    }, id);
    out.push(res);
  }
  return out;
}"

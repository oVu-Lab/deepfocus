#!/usr/bin/env bash
# Captures entry (~14%), peak (~50%), and exit (~84%) screenshots for every rare cosmic event
# Saves into docs/rare-events-shots/<event>-<stage>.png
set -euo pipefail

trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT

mkdir -p docs/rare-events-shots

playwright-cli open --browser=chromium "http://localhost:3000/?debug=1&autostart=1" >/dev/null
playwright-cli resize 1440 900 >/dev/null

playwright-cli run-code "async page => {
  await page.waitForFunction(() => Boolean(window.__DSF_DEBUG__), { timeout: 10000 });
  await page.evaluate(() => window.__DSF_DEBUG__.clearEvents());
  await page.waitForTimeout(700);

  const events = [
    'splitting_bolide',
    'aurora_curtain',
    'singularity_lens',
    'freighter_convoy',
    'resonant_pulsar',
    'supernova_remnant',
    'eclipse_transit',
  ];

  // Deterministic entry (omen/fade-in), peak, and exit (lingering afterglow) progress points
  const stages = [
    { name: 'entry', p: 0.14 },
    { name: 'peak', p: 0.48 },
    { name: 'exit', p: 0.84 },
  ];

  const saved = [];
  for (const id of events) {
    for (const st of stages) {
      const prog = id === 'eclipse_transit' && st.name === 'peak' ? 0.41 : st.p;
      await page.evaluate(({ ev, pVal }) => {
        window.__DSF_DEBUG__.triggerEvent(ev, { progress: pVal });
      }, { ev: id, pVal: prog });
      // Wait 2 frames so Canvas draws the frozen progress cleanly
      await page.waitForTimeout(240);
      const outPath = 'docs/rare-events-shots/' + id + '-' + st.name + '.png';
      await page.screenshot({ path: outPath });
      saved.push(outPath);
    }
  }
  await page.evaluate(() => window.__DSF_DEBUG__.clearEvents());
  return { count: saved.length, saved };
}"

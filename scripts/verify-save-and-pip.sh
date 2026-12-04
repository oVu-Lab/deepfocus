#!/usr/bin/env bash
set -euo pipefail

# 自动化浏览器验证脚本：存档健壮性、导出导入、禁用存储降级、PiP 降级与回归检查
# 使用容器内置 playwright-cli（无头 Chromium），不引入外部依赖

URL="${1:-http://localhost:3000/?autostart=1}"
OUT_DIR=".playwright-cli"
mkdir -p "$OUT_DIR"

cleanup() {
  playwright-cli close >/dev/null 2>&1 || true
}
trap cleanup EXIT

# 生成用于导入一致性测试的标准 v2 导出存档样本
cat > "$OUT_DIR/sample-export-save.json" <<'EOF'
{
  "app": "deep-space-freight",
  "schemaVersion": 2,
  "exportedAt": 1765000000000,
  "save": {
    "v": 2,
    "lang": "zh",
    "focusMin": 30,
    "breakMin": 5,
    "autoPause": false,
    "showTime": true,
    "starChartMode": "subtle",
    "ecoSky": true,
    "wakeLockEnabled": true,
    "notificationsEnabled": false,
    "vol": { "master": 0.72, "engine": 0.5, "rain": 0.4, "radio": 0.6 },
    "muted": true,
    "channel": 1,
    "waters": 4,
    "lampOn": true,
    "currentDestId": "mars",
    "plannedDestId": null,
    "unlockedSectors": ["sol"],
    "frontierCount": 0,
    "keepsakes": [],
    "bodyIdx": 2,
    "totalKm": 54321000,
    "totalLy": 0,
    "totalFocusSec": 7200,
    "sessions": 6,
    "today": { "date": "2026-12-04", "focusSec": 1800, "km": 12000000, "ly": 0, "sessions": 1 },
    "unlockedAt": {
      "moon": 1764900000000,
      "venus": 1764910000000,
      "mars": 1764920000000,
      "jupiter": 1764930000000
    },
    "seenCards": 4,
    "seenConstellations": 1,
    "seenOnboarding": true,
    "todos": [
      { "id": "t-check-1", "text": "校验引力波航行日志", "done": false },
      { "id": "t-check-2", "text": "擦拭观测舷窗星尘", "done": false },
      { "id": "t-check-3", "text": "归档火星靠港明信片", "done": true }
    ],
    "dailyPlans": {},
    "focusHistory": {},
    "takeaways": [],
    "phenomena": {},
    "seenPhenomena": 0,
    "starlightAura": null,
    "updatedAt": 1765000000000
  }
}
EOF

JS_CODE=$(cat <<'JS'
async (page) => {
  const TARGET_URL = "__TARGET_URL__";
  const results = {
    corruptedRecovery: false,
    exportImportConsistency: false,
    pipFallbackAndSync: false,
    disabledStorageFallback: false,
    reducedMotion: false,
    visibilityCycle: false,
    halfScreenLayout: false,
    highDpi: false,
    consoleErrors: [],
    pageErrors: [],
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!text.includes("WebSocket") && !text.includes("hmr")) {
        results.consoleErrors.push(text);
      }
    }
  });
  page.on("pageerror", (err) => results.pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });

  /* 1. 损坏存档恢复 + 自动备份 */
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("deep-space-freight:v1", '{"v":1,"totalKm":12345,"todos":[{"id":"broken');
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="recovery-banner"]', { timeout: 25000 });
  await page.screenshot({ path: ".playwright-cli/verify-r1-recovery-banner.png", animations: "disabled", timeout: 60000 });

  // 点击“去设置查看 / Open Settings”进入日志与设置抽屉
  await page.click('[data-testid="recovery-banner"] button');
  await page.waitForSelector('[data-testid="save-sync-section"]', { timeout: 6000 });
  const backupCountAfterRecovery = await page.locator('[data-testid="save-backup-list"] li').count();
  if (backupCountAfterRecovery < 1) {
    throw new Error("Expected at least 1 backup entry after corrupted recovery, got " + backupCountAfterRecovery);
  }
  await page.locator('[data-testid="save-sync-section"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.screenshot({ path: ".playwright-cli/verify-r1-recovery-settings.png", animations: "disabled", timeout: 60000 });
  results.corruptedRecovery = true;

  // ==================== 2. 导出与导入一致性 + 导入前自动备份 ====================
  await page.setInputFiles('[data-testid="save-import-input"]', ".playwright-cli/sample-export-save.json");
  await page.waitForSelector('[data-testid="import-preview-card"]', { timeout: 5000 });
  const previewText = await page.locator('[data-testid="import-preview-card"]').innerText();
  if (!previewText.includes("4") || !previewText.includes("6")) {
    throw new Error("Import preview missing expected summary fields: " + previewText);
  }
  await page.locator('[data-testid="import-preview-card"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: ".playwright-cli/verify-r1-import-preview.png", animations: "disabled", timeout: 60000 });
  await page.click('[data-testid="import-confirm-btn"]');
  await page.waitForTimeout(350);

  // 触发导出并保存真实导出文件，再重新导入验证往返一致性
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 25000 }),
    page.click('[data-testid="export-save-btn"]', { timeout: 25000 }),
  ]);
  const dlFilename = download.suggestedFilename();
  if (!dlFilename.startsWith("deep-space-freight-save-")) {
    throw new Error("Unexpected export filename: " + dlFilename);
  }
  await download.saveAs(".playwright-cli/exported-roundtrip.json");

  // 用真实导出的文件再次预览并确认导入，验证导出-导入闭环完全一致
  await page.setInputFiles('[data-testid="save-import-input"]', ".playwright-cli/exported-roundtrip.json");
  await page.waitForSelector('[data-testid="import-preview-card"]', { timeout: 5000 });
  await page.click('[data-testid="import-confirm-btn"]');
  await page.waitForTimeout(700);

  const persisted = await page.evaluate(() => {
    const raw = localStorage.getItem("deep-space-freight:v1");
    return raw ? JSON.parse(raw) : null;
  });
  if (
    !persisted ||
    persisted.v !== 2 ||
    persisted.totalKm !== 54321000 ||
    persisted.sessions !== 6 ||
    persisted.todos.length !== 3 ||
    persisted.currentDestId !== "mars"
  ) {
    throw new Error("Export/import round-trip save mismatch: " + JSON.stringify(persisted));
  }
  const backupCountAfterImport = await page.locator('[data-testid="save-backup-list"] li').count();
  if (backupCountAfterImport < 3) {
    throw new Error("Expected backup ring buffer to hold 3 entries (1 corrupted + 2 pre-import), got " + backupCountAfterImport);
  }
  results.exportImportConsistency = true;

  // 关闭设置抽屉
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  // ==================== 3. PiP 不支持时的降级 + 双向实时同步 ====================
  await page.evaluate(() => {
    try {
      delete window.documentPictureInPicture;
    } catch {}
  });
  await page.click('[data-testid="toolbar-pip-btn"]');
  await page.waitForSelector('[data-testid="mini-pip-instrument"]', { timeout: 5000 });

  // 勾选第一条待办并启动计时
  const firstTodoBtn = page.locator('[data-testid="mini-pip-instrument"] button[role="checkbox"]').first();
  const todoBefore = await firstTodoBtn.getAttribute("aria-checked");
  await firstTodoBtn.click();
  await page.waitForTimeout(180);
  const todoAfter = await firstTodoBtn.getAttribute("aria-checked");
  if (todoBefore === todoAfter) {
    throw new Error("Mini window todo checkbox did not toggle state");
  }

  // 点击迷你窗“开始”按钮启动专注计时
  await page.click('[data-testid="mini-pip-primary-btn"]', { timeout: 25000 });
  await page.waitForTimeout(450);
  const phaseAttr = await page.evaluate(
    () => document.querySelector('[data-testid="mini-pip-instrument"]')?.getAttribute("data-phase")
  );
  if (phaseAttr !== "focus") {
    throw new Error("Expected mini window phase to switch to focus, got " + phaseAttr);
  }
  await page.screenshot({ path: ".playwright-cli/verify-r1-pip-floating.png", animations: "disabled", timeout: 60000 });

  // 关闭迷你窗并确认状态未丢失（重新打开检查仍为 focus）
  await page.click('[data-testid="mini-pip-close-btn"]');
  await page.waitForTimeout(200);
  const miniCountClosed = await page.evaluate(
    () => document.querySelectorAll('[data-testid="mini-pip-instrument"]').length
  );
  if (miniCountClosed !== 0) {
    throw new Error("Mini window did not close cleanly");
  }
  await page.click('[data-testid="toolbar-pip-btn"]');
  await page.waitForSelector('[data-testid="mini-pip-instrument"]', { timeout: 10000 });
  const phaseAfterReopen = await page.evaluate(
    () => document.querySelector('[data-testid="mini-pip-instrument"]')?.getAttribute("data-phase")
  );
  if (phaseAfterReopen !== "focus") {
    throw new Error("State lost after closing mini window: " + phaseAfterReopen);
  }
  results.pipFallbackAndSync = true;

  // ==================== 4. 回归：prefers-reduced-motion + 半屏 + 页面隐藏再恢复 ====================
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () => document.querySelector(".app")?.getAttribute("data-reduced") === "true",
    { timeout: 8000 }
  );
  results.reducedMotion = true;

  // 半屏回归检查（720x900）— 先在迷你窗点击暂停，同时验证暂停按钮与半屏无溢出
  await page.click('[data-testid="mini-pip-primary-btn"]', { timeout: 10000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 720, height: 900 });
  await page.waitForTimeout(300);
  const overflowHalf = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflowHalf > 2) {
    throw new Error("Horizontal overflow detected at 720x900: " + overflowHalf);
  }
  await page.screenshot({
    path: ".playwright-cli/verify-r1-halfscreen.png",
    animations: "disabled",
    timeout: 60000,
  });
  results.halfScreenLayout = true;

  // 模拟页面隐藏与恢复可见（触发立即落盘与恢复流程，确保不抛异常，并还原原生 hidden 属性）
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  results.visibilityCycle = true;

  // 停放主标签页，避免两个无头 Canvas 上下文争抢容器软件渲染 CPU
  await page.goto("about:blank");

  // ==================== 5. 禁用 localStorage 内存降级 + 高 DPI（2x） ====================
  const browser = page.context().browser();
  const restrictedCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  await restrictedCtx.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage disabled in sandbox", "SecurityError");
      },
    });
  });
  const restrictedPage = await restrictedCtx.newPage();
  restrictedPage.on("pageerror", (err) => results.pageErrors.push("restricted: " + String(err)));
  await restrictedPage.goto(TARGET_URL, { waitUntil: "domcontentloaded" });
  await restrictedPage.waitForSelector('[data-testid="memory-mode-badge"]', { timeout: 25000 });
  const badgeText = await restrictedPage.locator('[data-testid="memory-mode-badge"]').innerText();
  if (!badgeText.includes("本次进度无法保存") && !badgeText.includes("Progress won")) {
    throw new Error("Unexpected memory mode badge text: " + badgeText);
  }
  const dpr = await restrictedPage.evaluate(() => window.devicePixelRatio);
  if (dpr !== 2) {
    throw new Error("Expected devicePixelRatio 2, got " + dpr);
  }
  await restrictedPage.screenshot({
    path: ".playwright-cli/verify-r1-memory-fallback.png",
    animations: "disabled",
    timeout: 60000,
  });
  await restrictedCtx.close();
  results.disabledStorageFallback = true;
  results.highDpi = true;

  if (results.pageErrors.length > 0) {
    throw new Error("Uncaught page errors: " + results.pageErrors.join(" | "));
  }
  return results;
}
JS
)

JS_CODE="${JS_CODE/__TARGET_URL__/$URL}"

echo "[verify] Launching headless Chromium via playwright-cli..."
playwright-cli open "$URL" --browser=chromium >/dev/null
playwright-cli run-code "$JS_CODE"
echo "[verify] All browser checks passed!"

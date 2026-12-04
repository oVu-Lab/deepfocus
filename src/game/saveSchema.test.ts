import assert from "node:assert/strict";
import test from "node:test";
import {
  CURRENT_SAVE_VERSION,
  MAX_BACKUPS,
  MAX_TODOS,
  createExportEnvelope,
  freshSave,
  inspectImportJson,
  parseAndHealSave,
  pushBackupEntry,
  sanitizeBackupsList,
  summarizeSave,
} from "./saveSchema";

test("v1 save migrates losslessly to v2 with safe defaults", () => {
  const now = 1_760_000_000_000;
  const v1Raw = JSON.stringify({
    v: 1,
    lang: "zh",
    focusMin: 40,
    breakMin: 10,
    arrived: 3,
    currentDestId: "belt",
    totalKm: 420_000_000,
    totalLy: 0,
    totalFocusSec: 7200,
    sessions: 3,
    waters: 5,
    unlockedAt: { earth: now - 5000, moon: now - 4000, mars: now - 3000, belt: now - 1000 },
    todos: [{ id: "t1", text: "写完航行报告", done: false }],
    takeaways: [
      { id: "n1", dateKey: "2025-10-10", createdAt: now - 1000, bodyId: "belt", durationMin: 40, text: "专注很有收获" },
    ],
  });

  const res = parseAndHealSave(v1Raw, now);
  assert.equal(res.status, "migrated");
  assert.equal(res.fromVersion, 1);
  assert.equal(res.data.v, CURRENT_SAVE_VERSION);
  assert.equal(res.data.lang, "zh");
  assert.equal(res.data.focusMin, 40);
  assert.equal(res.data.currentDestId, "belt");
  assert.equal(res.data.totalKm, 420_000_000);
  assert.equal(res.data.sessions, 3);
  assert.equal(res.data.todos.length, 1);
  assert.equal(res.data.takeaways.length, 1);
  assert.equal(res.data.wakeLockEnabled, true);
  assert.equal(res.data.notificationsEnabled, false);
  assert.equal(res.shouldBackup, false);
});

test("v0 untagged legacy save migrates cleanly through v1 to v2", () => {
  const now = 1_760_000_000_000;
  const legacyRaw = JSON.stringify({
    arrived: 2,
    totalKm: 98_000_000,
    totalFocusSec: 3600,
    sessions: 2,
  });
  const res = parseAndHealSave(legacyRaw, now);
  assert.equal(res.status, "migrated");
  assert.equal(res.fromVersion, 0);
  assert.equal(res.data.v, CURRENT_SAVE_VERSION);
  assert.equal(res.data.currentDestId, "mars");
  assert.equal(res.data.totalKm, 98_000_000);
  assert.equal(res.data.wakeLockEnabled, true);
  assert.equal(res.data.notificationsEnabled, false);
});

test("corrupted JSON and non-object roots fall back safely and flag backup", () => {
  for (const bad of ["{bad json", "null", "[]", "42", '"hello"', ""]) {
    const res = parseAndHealSave(bad);
    assert.equal(res.status, "corrupted");
    assert.equal(res.data.v, CURRENT_SAVE_VERSION);
    assert.equal(res.data.currentDestId, "earth");
    assert.equal(res.shouldBackup, bad.length > 0);
  }
});

test("out-of-range numbers, wrong types, and giant arrays are clamped and healed", () => {
  const now = 1_760_000_000_000;
  const giantTodos = Array.from({ length: 1500 }, (_, i) => ({
    id: i % 2 === 0 ? "dup" : `id-${i}`,
    text: i % 10 === 0 ? 12345 : `Task ${i}`,
    done: i % 3 === 0,
  }));
  const weirdRaw = JSON.stringify({
    v: 2,
    lang: "klingon",
    focusMin: -999,
    breakMin: 99999,
    channel: 99,
    legFrac: 5.5,
    totalKm: 1e300,
    totalFocusSec: -100,
    vol: "broken",
    today: ["not", "an", "object"],
    unlockedAt: { earth: "bad", mars: now - 1000, fake_planet: now },
    todos: giantTodos,
    starChartMode: "neon_hyper",
    currentDestId: "nonexistent_world",
  });

  const res = parseAndHealSave(weirdRaw, now);
  assert.equal(res.status, "healed");
  assert.equal(res.shouldBackup, true);
  assert.equal(res.data.lang, "en");
  assert.equal(res.data.focusMin, 1);
  assert.equal(res.data.breakMin, 60);
  assert.equal(res.data.channel, 3);
  assert.equal(res.data.legFrac, 0.999);
  assert.equal(res.data.totalKm, 1e15);
  assert.equal(res.data.totalFocusSec, 0);
  assert.equal(res.data.starChartMode, "subtle");
  assert.equal(res.data.currentDestId, "earth");
  assert.equal(res.data.todos.length, MAX_TODOS);
  assert.equal(new Set(res.data.todos.map((t) => t.id)).size, MAX_TODOS);
  assert.equal("fake_planet" in res.data.unlockedAt, false);
  assert.equal(typeof res.data.unlockedAt.mars, "number");
});

test("export envelope and import preview round-trip preserves summary accurately", () => {
  const now = 1_760_000_000_000;
  const save = freshSave(now);
  save.lang = "zh";
  save.totalKm = 12_345_678;
  save.totalLy = 4.24;
  save.totalFocusSec = 9000;
  save.sessions = 6;
  save.unlockedAt = { earth: now - 10000, moon: now - 8000, mars: now - 5000 };
  save.todos = [{ id: "a", text: "测试导入导出", done: true }];

  const exported = JSON.stringify(createExportEnvelope(save, now));
  const preview = inspectImportJson(exported, now);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.deepEqual(preview.summary, summarizeSave(save));
  assert.equal(preview.data.todos[0].text, "测试导入导出");
  assert.equal(preview.data.totalLy, 4.24);
});

test("import rejects unrecognized JSON structures cleanly", () => {
  assert.deepEqual(inspectImportJson(""), { ok: false, error: "empty" });
  assert.deepEqual(inspectImportJson("{oops"), { ok: false, error: "invalid_json" });
  assert.deepEqual(inspectImportJson(JSON.stringify({ hello: "world" })), {
    ok: false,
    error: "invalid_structure",
  });
  assert.deepEqual(inspectImportJson(JSON.stringify([1, 2, 3])), {
    ok: false,
    error: "invalid_structure",
  });
});

test("backup ring buffer keeps at most 3 newest backups", () => {
  let list = sanitizeBackupsList([]);
  for (let i = 1; i <= 5; i++) {
    list = pushBackupEntry(list, `{"broken": ${i}`, "corrupted", 1000 * i);
  }
  assert.equal(list.length, MAX_BACKUPS);
  assert.equal(list[0].createdAt, 5000);
  assert.equal(list[2].createdAt, 3000);
});

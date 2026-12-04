/**
 * 防御式存档模糊测试脚本
 * 喂入 300+ 组随机损坏、极端边界、巨型数组、错误类型、旧版本结构，
 * 断言 parseAndHealSave 与 inspectImportJson 永不抛异常且永远输出合法的 SaveData。
 *
 * 运行方式：npx --yes tsx scripts/fuzz-save-recovery.ts
 */

import assert from "node:assert/strict";
import {
  CURRENT_SAVE_VERSION,
  MAX_TAKEAWAYS,
  MAX_TODOS,
  createExportEnvelope,
  inspectImportJson,
  parseAndHealSave,
  type SaveData,
} from "../src/game/saveSchema";

// 确定性伪随机生成器（便于复现）
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261204);

function assertValidSave(data: SaveData, label: string) {
  assert.equal(data.v, CURRENT_SAVE_VERSION, `[${label}] schema version`);
  assert.ok(data.lang === "en" || data.lang === "zh", `[${label}] lang`);
  assert.ok(Number.isFinite(data.focusMin) && data.focusMin >= 1 && data.focusMin <= 180, `[${label}] focusMin`);
  assert.ok(Number.isFinite(data.breakMin) && data.breakMin >= 1 && data.breakMin <= 60, `[${label}] breakMin`);
  assert.ok(Number.isFinite(data.channel) && data.channel >= 0 && data.channel <= 3, `[${label}] channel`);
  assert.ok(Number.isFinite(data.legFrac) && data.legFrac >= 0 && data.legFrac < 1, `[${label}] legFrac`);
  assert.ok(Number.isFinite(data.totalKm) && data.totalKm >= 0 && data.totalKm <= 1e15, `[${label}] totalKm`);
  assert.ok(Number.isFinite(data.totalLy) && data.totalLy >= 0 && data.totalLy <= 1e12, `[${label}] totalLy`);
  assert.ok(Number.isFinite(data.totalFocusSec) && data.totalFocusSec >= 0 && data.totalFocusSec <= 1e10, `[${label}] totalFocusSec`);
  assert.ok(Number.isInteger(data.sessions) && data.sessions >= 0, `[${label}] sessions`);
  assert.ok(Array.isArray(data.todos) && data.todos.length <= MAX_TODOS, `[${label}] todos`);
  assert.ok(Array.isArray(data.takeaways) && data.takeaways.length <= MAX_TAKEAWAYS, `[${label}] takeaways`);
  assert.ok(Array.isArray(data.unlockedSectors) && data.unlockedSectors.includes("sol"), `[${label}] sectors`);
  assert.ok(typeof data.unlockedAt === "object" && data.unlockedAt !== null && typeof data.unlockedAt.earth === "number", `[${label}] unlockedAt.earth`);
  assert.ok(typeof data.vol === "object" && data.vol !== null, `[${label}] vol`);
  for (const k of ["master", "music", "engine", "pad", "spark"] as const) {
    assert.ok(Number.isFinite(data.vol[k]) && data.vol[k] >= 0 && data.vol[k] <= 1, `[${label}] vol.${k}`);
  }
  assert.ok(typeof data.wakeLockEnabled === "boolean", `[${label}] wakeLockEnabled`);
  assert.ok(typeof data.notificationsEnabled === "boolean", `[${label}] notificationsEnabled`);
  // 确认输出可安全再次序列化
  const reserialized = JSON.stringify(data);
  assert.ok(reserialized.length > 0, `[${label}] re-serializable`);
}

const curatedCases: Array<{ name: string; raw: string }> = [
  { name: "empty_string", raw: "" },
  { name: "whitespace_only", raw: "   \n\t  " },
  { name: "half_json_object", raw: '{"v":1,"lang":"zh","todos":[{"id":"1","text":"abc"' },
  { name: "half_json_array", raw: "[1, 2, 3" },
  { name: "null_literal", raw: "null" },
  { name: "number_literal", raw: "123456789" },
  { name: "boolean_literal", raw: "true" },
  { name: "string_literal", raw: '"deep-space-freight"' },
  { name: "array_root", raw: '[{"v":1}]' },
  { name: "unicode_garbage", raw: "\u0000\uFFFD🚀💥{broken}" },
  { name: "oversized_payload_600kb", raw: `{"v":1,"todos":[{"id":"x","text":"${"A".repeat(600_000)}"}]}` },
  {
    name: "extreme_numbers_and_negatives",
    raw: JSON.stringify({
      v: -5,
      focusMin: -1e9,
      breakMin: 1e308,
      arrived: -42,
      totalKm: Number.MAX_VALUE,
      totalLy: -999999999,
      totalFocusSec: 1e200,
      sessions: -1,
      waters: 999999999999,
      legFrac: 99,
      channel: -3,
      vol: { master: -10, music: 500, engine: null, pad: "loud", spark: [] },
    }),
  },
  {
    name: "wrong_types_everywhere",
    raw: JSON.stringify({
      v: "two",
      lang: 123,
      autoPause: "yes",
      showTime: {},
      ecoSky: [],
      starChartMode: 404,
      muted: "false",
      currentDestId: 999,
      plannedDestId: { id: "mars" },
      unlockedSectors: "frontier",
      keepsakes: { astrolabe: true },
      today: "yesterday",
      focusHistory: [1, 2, 3],
      unlockedAt: ["earth", "mars"],
      todos: { not: "array" },
      takeaways: "just a string",
      dailyPlans: ["bad"],
      phenomena: "none",
      starlightAura: { id: "invalid_phenom", expiresAt: "tomorrow" },
      wakeLockEnabled: "always",
      notificationsEnabled: 1,
    }),
  },
  {
    name: "giant_arrays_5000_items",
    raw: JSON.stringify({
      v: 1,
      todos: Array.from({ length: 5000 }, (_, i) => ({
        id: i % 3 === 0 ? "same" : String(i),
        text: `Item ${i} ${"x".repeat(200)}`,
        done: i % 2 === 0,
      })),
      takeaways: Array.from({ length: 5000 }, (_, i) => ({
        id: String(i),
        text: `Note ${i}`,
        bodyId: i % 2 === 0 ? "mars" : "unknown_planet",
        durationMin: i * 10,
        createdAt: Date.now() - i * 1000,
      })),
    }),
  },
  {
    name: "legacy_v0_minimal",
    raw: JSON.stringify({ arrived: 5, totalKm: 1_234_567, sessions: 5 }),
  },
  {
    name: "legacy_v1_full_expanse",
    raw: JSON.stringify({
      v: 1,
      lang: "zh",
      arrived: 9,
      currentDestId: "exo_proxima",
      unlockedAt: { earth: 1000, pluto: 2000, exo_proxima: 3000 },
      totalLy: 4.24,
      sessions: 9,
    }),
  },
  {
    name: "future_v99_forward_compat",
    raw: JSON.stringify({
      v: 99,
      lang: "zh",
      focusMin: 35,
      sessions: 12,
      unknownFutureField: { nested: [1, 2, 3] },
    }),
  },
  {
    name: "prototype_pollution_attempt",
    raw: '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"v":1,"lang":"zh"}',
  },
];

const randomValues: Array<() => unknown> = [
  () => null,
  () => undefined,
  () => true,
  () => false,
  () => 0,
  () => -1,
  () => -999999999,
  () => 1e308,
  () => 3.14159,
  () => "",
  () => "zh",
  () => "en",
  () => "invalid_enum_" + Math.floor(rand() * 100),
  () => "x".repeat(Math.floor(rand() * 400)),
  () => [],
  () => [null, 1, "bad", { id: 123, text: 456 }],
  () => ({}),
  () => ({ a: 1, b: "str", c: null }),
  () => ({ id: "mars", text: "ok", done: true }),
];

const allKeys = [
  "v", "lang", "focusMin", "breakMin", "autoPause", "showTime", "ecoSky", "starChartMode",
  "vol", "muted", "channel", "arrived", "currentDestId", "plannedDestId", "unlockedSectors",
  "frontierCount", "keepsakes", "legFrac", "totalKm", "totalLy", "totalFocusSec", "sessions",
  "today", "focusHistory", "unlockedAt", "waters", "lampOn", "todos", "takeaways",
  "seenCards", "seenConstellations", "seenJournalGuide", "seenOnboarding", "dailyPlans",
  "phenomena", "seenPhenomena", "cosmicDew", "starlightAura", "wakeLockEnabled",
  "notificationsEnabled", "updatedAt",
];

let totalCases = 0;
let corruptedCount = 0;
let healedCount = 0;
let migratedCount = 0;
let okCount = 0;

// 1) 运行精选极端用例
for (const c of curatedCases) {
  const res = parseAndHealSave(c.raw);
  assertValidSave(res.data, c.name);
  // 同时测试 inspectImportJson 永不抛异常
  const imp = inspectImportJson(c.raw);
  if (imp.ok) assertValidSave(imp.data, `import:${c.name}`);
  totalCases++;
  if (res.status === "corrupted") corruptedCount++;
  else if (res.status === "healed") healedCount++;
  else if (res.status === "migrated") migratedCount++;
  else okCount++;
}

// 2) 运行 300 组随机变异 / 截断 / 随机类型对象
for (let i = 0; i < 300; i++) {
  const mode = i % 4;
  let raw: string;
  if (mode === 0) {
    // 随机键 + 随机类型值
    const obj: Record<string, unknown> = {};
    const keyCount = 1 + Math.floor(rand() * 16);
    for (let k = 0; k < keyCount; k++) {
      const key = allKeys[Math.floor(rand() * allKeys.length)];
      obj[key] = randomValues[Math.floor(rand() * randomValues.length)]();
    }
    raw = JSON.stringify(obj);
  } else if (mode === 1) {
    // 截断的半截 JSON
    const base = JSON.stringify(
      createExportEnvelope(parseAndHealSave('{"v":1,"lang":"zh","sessions":4}').data)
    );
    const cut = Math.floor(rand() * base.length);
    raw = base.slice(0, cut);
  } else if (mode === 2) {
    // 损坏字符注入
    const chars = '{}[]":,0123456789nulltruefalseNaNInfinity\\/\n\t ';
    const len = 1 + Math.floor(rand() * 120);
    let s = "";
    for (let j = 0; j < len; j++) {
      s += chars[Math.floor(rand() * chars.length)];
    }
    raw = s;
  } else {
    // 合法结构 + 随机子字段破坏
    const obj: Record<string, unknown> = {
      v: Math.floor(rand() * 4),
      lang: rand() > 0.5 ? "zh" : "en",
      focusMin: (rand() - 0.3) * 300,
      breakMin: (rand() - 0.3) * 120,
      totalKm: (rand() - 0.2) * 1e16,
      sessions: Math.floor((rand() - 0.2) * 500),
      todos: Array.from({ length: Math.floor(rand() * 30) }, () =>
        randomValues[Math.floor(rand() * randomValues.length)]()
      ),
      unlockedAt: randomValues[Math.floor(rand() * randomValues.length)](),
      dailyPlans: { "2026-12-04": randomValues[Math.floor(rand() * randomValues.length)]() },
    };
    raw = JSON.stringify(obj);
  }

  const res = parseAndHealSave(raw);
  assertValidSave(res.data, `fuzz-${i}`);
  const imp = inspectImportJson(raw);
  if (imp.ok) assertValidSave(imp.data, `fuzz-import-${i}`);

  totalCases++;
  if (res.status === "corrupted") corruptedCount++;
  else if (res.status === "healed") healedCount++;
  else if (res.status === "migrated") migratedCount++;
  else okCount++;
}

// 确认没有原型污染
assert.equal(({} as Record<string, unknown>).polluted, undefined, "no prototype pollution");

console.log(
  JSON.stringify(
    {
      pass: true,
      totalCases,
      breakdown: {
        corrupted: corruptedCount,
        healed: healedCount,
        migrated: migratedCount,
        ok: okCount,
      },
      uncaughtExceptions: 0,
    },
    null,
    2
  )
);

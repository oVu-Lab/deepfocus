import { BODIES } from "../data/bodies";
import type { StarChartMode } from "../data/constellations";
import {
  deriveKeepsakes,
  isValidDestinationId,
  parseFrontierIndex,
  type KeepsakeId,
  type SectorId,
} from "../data/destinations";
import {
  isPhenomenonId,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import type { Lang } from "../i18n";
import { sanitizeDailyPlan, type DailyPlan } from "./ritual";

export const CURRENT_SAVE_VERSION = 2;
export const MAX_TAKEAWAYS = 200;
export const MAX_TODOS = 200;
export const MAX_DAILY_PLANS = 45;
export const MAX_FOCUS_HISTORY = 370;
export const MAX_UNLOCKED_AT = 500;
export const MAX_BACKUPS = 3;
export const MAX_RAW_SAVE_BYTES = 512_000;

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

export interface LearningTakeaway {
  id: string;
  dateKey: string;
  createdAt: number;
  bodyId: string;
  durationMin: number;
  text: string;
}

export interface Volumes {
  master: number;
  music: number;
  engine: number;
  pad: number;
  spark: number;
}

export interface Today {
  date: string;
  focusSec: number;
  km: number;
  ly: number;
  sessions: number;
}

export interface SaveData {
  v: number;
  lang: Lang;
  focusMin: number;
  breakMin: number;
  autoPause: boolean;
  showTime: boolean;
  /** 低功耗星野模式：限制像素比与星体缓存尺寸以降低 CPU/GPU 占用 */
  ecoSky: boolean;
  /** 背景星座星图显示档位：subtle（默认柔和连线）/ clear（清晰观测）/ stars（仅星点） */
  starChartMode: StarChartMode;
  vol: Volumes;
  muted: boolean;
  channel: number;
  /** 已完成的航段数 */
  arrived: number;
  /** 当前停泊或出发的天体 ID（支持 Sol / Expanse / Deep Frontier） */
  currentDestId: string;
  /** 自定义航线目标 ID（为空时按星域主线顺序航行） */
  plannedDestId: string | null;
  /** 已解锁星域 */
  unlockedSectors: SectorId[];
  /** 已测绘的深空边疆站点数量 */
  frontierCount: number;
  /** 驾驶台已解锁的星际纪念物 */
  keepsakes: KeepsakeId[];
  /** 当前航段已完成的比例 0..1（中途停止也会保留） */
  legFrac: number;
  totalKm: number;
  totalLy: number;
  totalFocusSec: number;
  sessions: number;
  today: Today;
  /** 按日期记录每日完成的专注段数（保留最近 365 天，用于长期连续性与星图共鸣） */
  focusHistory: Record<string, number>;
  unlockedAt: Record<string, number>;
  /** 浇水次数，决定叶子数量与花朵形态 */
  waters: number;
  /** 驾驶台台灯是否开启 */
  lampOn: boolean;
  todos: Todo[];
  /** 每次航段抵达后或随时记录的一句话学习收获（最新在前，最多保留 200 条） */
  takeaways: LearningTakeaway[];
  seenCards: number;
  /** 已查看的已点亮星座数 */
  seenConstellations: number;
  /** 是否已看过舰长手账首次功能导览 */
  seenJournalGuide: boolean;
  /** 是否已完成首次舰桥新手导览 */
  seenOnboarding: boolean;
  /** 按日期存储的 24 小时航行规程（保留最近 30 天 + 明天） */
  dailyPlans: Record<string, DailyPlan>;
  /** 已目击与捕获的罕见深空奇观图鉴记录 */
  phenomena: Partial<Record<PhenomenonId, PhenomenonRecord>>;
  /** 已在图鉴中查看过的罕见奇观发现数 */
  seenPhenomena: number;
  /** 从罕见奇观中凝结的星露（滋养驾驶台植物生长与绽放） */
  cosmicDew: number;
  /** 当前生效的驾驶台星辉光晕（由捕获/目击奇观触发，过期自动消散） */
  starlightAura: { id: PhenomenonId; expiresAt: number } | null;
  /** v2: 计时期间请求屏幕常亮（默认开启，不支持时静默降级） */
  wakeLockEnabled: boolean;
  /** v2: 后台专注结束/抵达时发送温柔系统通知（默认关闭，须用户显式授权） */
  notificationsEnabled: boolean;
  /** v2: 最后一次本地写入时间戳（用于多标签页同步比较） */
  updatedAt: number;
}

export interface SaveSummary {
  totalKm: number;
  totalLy: number;
  unlockedCount: number;
  totalFocusSec: number;
  sessions: number;
  todosCount: number;
  takeawaysCount: number;
  schemaVersion: number;
}

export type BackupReason = "corrupted" | "pre_import" | "manual";

export interface SaveBackupEntry {
  id: string;
  createdAt: number;
  reason: BackupReason;
  raw: string;
  summary?: SaveSummary;
}

export interface ParseHealResult {
  data: SaveData;
  status: "ok" | "migrated" | "healed" | "corrupted";
  fromVersion: number | null;
  issues: string[];
  shouldBackup: boolean;
}

export interface ExportEnvelope {
  app: "deep-space-freight";
  schemaVersion: number;
  exportedAt: number;
  save: SaveData;
}

export type ImportPreviewResult =
  | {
      ok: true;
      data: SaveData;
      summary: SaveSummary;
      issues: string[];
    }
  | {
      ok: false;
      error: "empty" | "too_large" | "invalid_json" | "invalid_structure";
    };

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function freshSave(now = Date.now()): SaveData {
  return {
    v: CURRENT_SAVE_VERSION,
    lang: "en",
    focusMin: 25,
    breakMin: 5,
    autoPause: true,
    showTime: true,
    ecoSky: false,
    starChartMode: "subtle",
    vol: { master: 0.75, music: 0.75, engine: 0.08, pad: 0.06, spark: 0.08 },
    muted: false,
    channel: 0,
    arrived: 0,
    currentDestId: "earth",
    plannedDestId: null,
    unlockedSectors: ["sol"],
    frontierCount: 0,
    keepsakes: [],
    legFrac: 0,
    totalKm: 0,
    totalLy: 0,
    totalFocusSec: 0,
    sessions: 0,
    today: { date: dayKey(new Date(now)), focusSec: 0, km: 0, ly: 0, sessions: 0 },
    focusHistory: {},
    unlockedAt: { earth: now },
    waters: 0,
    lampOn: true,
    todos: [],
    takeaways: [],
    seenCards: 1,
    seenConstellations: 1,
    seenJournalGuide: false,
    seenOnboarding: false,
    dailyPlans: {},
    phenomena: {},
    seenPhenomena: 0,
    cosmicDew: 0,
    starlightAura: null,
    wakeLockEnabled: true,
    notificationsEnabled: false,
    updatedAt: 0,
  };
}

const clampNum = (v: unknown, d: number, lo = -Infinity, hi = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

function parseDayKeyMs(k: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (y < 1970 || y > 2200 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const dt = new Date(y, mo - 1, da);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function sanitizeDailyPlans(raw: unknown, now: number): Record<string, DailyPlan> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, DailyPlan> = {};
  const maxAgeMs = 35 * 24 * 60 * 60 * 1000;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_DAILY_PLANS) break;
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    out[k] = sanitizeDailyPlan(v);
    count++;
  }
  return out;
}

function sanitizeFocusHistory(raw: unknown, now: number): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  const maxAgeMs = 370 * 24 * 60 * 60 * 1000;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_FOCUS_HISTORY) break;
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    const n = Math.round(clampNum(v, 0, 0, 500));
    if (n > 0) {
      out[k] = n;
      count++;
    }
  }
  return out;
}

function sanitizeUnlockedAt(raw: unknown, now: number): Record<string, number> {
  const out: Record<string, number> = { earth: now };
  if (!isPlainObject(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_UNLOCKED_AT) break;
    if (!isValidDestinationId(k)) continue;
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000 * 365) {
      out[k] = Math.round(v);
      count++;
    } else if (k === "earth") {
      out.earth = now;
    }
  }
  return out;
}

function sanitizeTodos(raw: unknown): Todo[] {
  if (!Array.isArray(raw)) return [];
  const out: Todo[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_TODOS; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const text = typeof item.text === "string" ? item.text.trim().slice(0, 120) : "";
    if (!text) continue;
    let id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `todo-${i}-${out.length}`;
    if (seen.has(id)) id = `${id}-${out.length}`;
    seen.add(id);
    out.push({ id, text, done: Boolean(item.done) });
  }
  return out;
}

function sanitizeTakeaways(raw: unknown, now: number): LearningTakeaway[] {
  if (!Array.isArray(raw)) return [];
  const out: LearningTakeaway[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_TAKEAWAYS; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const text = typeof item.text === "string" ? item.text.trim().slice(0, 140) : "";
    if (!text) continue;
    const bodyId =
      typeof item.bodyId === "string" && isValidDestinationId(item.bodyId) ? item.bodyId : "earth";
    const createdAt =
      typeof item.createdAt === "number" &&
      Number.isFinite(item.createdAt) &&
      item.createdAt >= 0 &&
      item.createdAt <= now + 86_400_000 * 365
        ? Math.round(item.createdAt)
        : now;
    const dateKeyStr =
      typeof item.dateKey === "string" && parseDayKeyMs(item.dateKey) !== null
        ? item.dateKey
        : dayKey(new Date(createdAt));
    let id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `${createdAt}-${out.length}`;
    if (seen.has(id)) id = `${id}-${out.length}`;
    seen.add(id);
    out.push({
      id,
      dateKey: dateKeyStr,
      createdAt,
      bodyId,
      durationMin: Math.round(clampNum(item.durationMin, 25, 0, 240)),
      text,
    });
  }
  return out;
}

function sanitizePhenomena(
  raw: unknown,
  now: number
): Partial<Record<PhenomenonId, PhenomenonRecord>> {
  if (!isPlainObject(raw)) return {};
  const out: Partial<Record<PhenomenonId, PhenomenonRecord>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isPhenomenonId(k) || !isPlainObject(v)) continue;
    const sighted = Math.round(clampNum(v.sighted, 0, 0, 99999));
    const captured = Math.round(clampNum(v.captured, 0, 0, 99999));
    if (sighted === 0 && captured === 0) continue;
    const firstSeenAt =
      typeof v.firstSeenAt === "number" && Number.isFinite(v.firstSeenAt) && v.firstSeenAt >= 0
        ? Math.round(v.firstSeenAt)
        : now;
    const lastCapturedAt =
      typeof v.lastCapturedAt === "number" &&
      Number.isFinite(v.lastCapturedAt) &&
      v.lastCapturedAt >= 0
        ? Math.round(v.lastCapturedAt)
        : undefined;
    out[k] = {
      sighted: Math.max(sighted, captured),
      captured,
      firstSeenAt,
      ...(lastCapturedAt !== undefined ? { lastCapturedAt } : {}),
    };
  }
  return out;
}

function sanitizeStarlightAura(
  raw: unknown,
  now: number
): { id: PhenomenonId; expiresAt: number } | null {
  if (!isPlainObject(raw)) return null;
  if (!isPhenomenonId(raw.id)) return null;
  if (typeof raw.expiresAt !== "number" || !Number.isFinite(raw.expiresAt)) return null;
  if (raw.expiresAt <= now) return null;
  return { id: raw.id, expiresAt: Math.min(raw.expiresAt, now + 86_400_000) };
}

/* ==================== 版本迁移链 (v0 -> v1 -> v2) ==================== */

type MigrationStep = (draft: Record<string, unknown>, now: number) => Record<string, unknown>;

const MIGRATIONS: Record<number, MigrationStep> = {
  // v0 (无版本号的早期存档) -> v1
  0: (draft, now) => {
    const arrived = Math.round(clampNum(draft.arrived, 0, 0, 1_000_000));
    const migratedDestId = BODIES[arrived % BODIES.length].id;
    return {
      ...draft,
      v: 1,
      currentDestId:
        typeof draft.currentDestId === "string" && isValidDestinationId(draft.currentDestId)
          ? draft.currentDestId
          : migratedDestId,
      unlockedSectors: Array.isArray(draft.unlockedSectors) ? draft.unlockedSectors : ["sol"],
      unlockedAt: isPlainObject(draft.unlockedAt) ? draft.unlockedAt : { earth: now },
      dailyPlans: isPlainObject(draft.dailyPlans) ? draft.dailyPlans : {},
      phenomena: isPlainObject(draft.phenomena) ? draft.phenomena : {},
    };
  },
  // v1 -> v2 (新增系统集成与同步时间戳字段，无损保留全部 v1 字段)
  1: (draft) => ({
    ...draft,
    v: 2,
    wakeLockEnabled:
      typeof draft.wakeLockEnabled === "boolean" ? draft.wakeLockEnabled : true,
    notificationsEnabled:
      typeof draft.notificationsEnabled === "boolean" ? draft.notificationsEnabled : false,
    updatedAt:
      typeof draft.updatedAt === "number" && Number.isFinite(draft.updatedAt) && draft.updatedAt >= 0
        ? Math.round(draft.updatedAt)
        : 0,
  }),
};

export function runMigrationChain(
  input: Record<string, unknown>,
  now = Date.now()
): { draft: Record<string, unknown>; fromVersion: number; migrated: boolean } {
  const rawV = input.v;
  let version =
    typeof rawV === "number" && Number.isInteger(rawV) && rawV >= 0 ? rawV : 0;
  const fromVersion = version;
  let draft: Record<string, unknown> = { ...input };
  let migrated = false;

  while (version < CURRENT_SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) {
      version += 1;
      draft.v = version;
      migrated = true;
      continue;
    }
    draft = step(draft, now);
    version += 1;
    migrated = true;
  }
  draft.v = CURRENT_SAVE_VERSION;
  return { draft, fromVersion, migrated };
}

/** 严格逐字段校验、类型过滤、范围钳制与自愈 */
export function sanitizeSaveObject(
  input: Record<string, unknown>,
  now = Date.now()
): { data: SaveData; issues: string[] } {
  const base = freshSave(now);
  const issues: string[] = [];

  const checkNum = (
    key: string,
    val: unknown,
    def: number,
    lo: number,
    hi: number,
    round = false
  ): number => {
    if (val === undefined) return def;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      issues.push(`${key}:invalid_number`);
      return def;
    }
    const clamped = Math.min(hi, Math.max(lo, val));
    if (clamped !== val) issues.push(`${key}:clamped`);
    return round ? Math.round(clamped) : clamped;
  };

  if (input.vol !== undefined && !isPlainObject(input.vol)) {
    issues.push("vol:invalid_object");
  }
  const vol = isPlainObject(input.vol) ? input.vol : {};

  if (input.today !== undefined && !isPlainObject(input.today)) {
    issues.push("today:invalid_object");
  }
  const today = isPlainObject(input.today) ? input.today : {};

  if (input.todos !== undefined && !Array.isArray(input.todos)) {
    issues.push("todos:invalid_array");
  }
  if (input.takeaways !== undefined && !Array.isArray(input.takeaways)) {
    issues.push("takeaways:invalid_array");
  }
  if (input.unlockedAt !== undefined && !isPlainObject(input.unlockedAt)) {
    issues.push("unlockedAt:invalid_object");
  }

  const lang: Lang =
    input.lang === "zh" || input.lang === "en" ? input.lang : base.lang;
  if (input.lang !== undefined && input.lang !== "zh" && input.lang !== "en") {
    issues.push("lang:fallback");
  }

  const chartMode: StarChartMode =
    input.starChartMode === "subtle" ||
    input.starChartMode === "clear" ||
    input.starChartMode === "stars"
      ? input.starChartMode
      : base.starChartMode;
  if (
    input.starChartMode !== undefined &&
    input.starChartMode !== "subtle" &&
    input.starChartMode !== "clear" &&
    input.starChartMode !== "stars"
  ) {
    issues.push("starChartMode:fallback");
  }

  const arrived = checkNum("arrived", input.arrived, 0, 0, 1_000_000, true);
  const unlockedAt = sanitizeUnlockedAt(input.unlockedAt, now);

  const migratedDestId = BODIES[arrived % BODIES.length].id;
  const currentDestId =
    typeof input.currentDestId === "string" && isValidDestinationId(input.currentDestId)
      ? input.currentDestId
      : migratedDestId;
  if (
    input.currentDestId !== undefined &&
    (typeof input.currentDestId !== "string" || !isValidDestinationId(input.currentDestId))
  ) {
    issues.push("currentDestId:fallback");
  }

  const plannedDestId =
    typeof input.plannedDestId === "string" &&
    isValidDestinationId(input.plannedDestId) &&
    input.plannedDestId !== currentDestId
      ? input.plannedDestId
      : null;

  const sectorSet = new Set<SectorId>(["sol"]);
  if (Array.isArray(input.unlockedSectors)) {
    for (const sec of input.unlockedSectors) {
      if (sec === "sol" || sec === "expanse" || sec === "frontier") sectorSet.add(sec);
    }
  }
  if (
    arrived > BODIES.length - 1 ||
    Object.keys(unlockedAt).some((k) => k.startsWith("exo_"))
  ) {
    sectorSet.add("expanse");
  }
  if (Object.keys(unlockedAt).some((k) => k.startsWith("drift:"))) {
    sectorSet.add("expanse");
    sectorSet.add("frontier");
  }
  const unlockedSectors = Array.from(sectorSet);

  let maxFrontier = checkNum("frontierCount", input.frontierCount, 0, 0, 9999, true);
  for (const k of Object.keys(unlockedAt)) {
    const fi = parseFrontierIndex(k);
    if (fi !== null && fi > maxFrontier) maxFrontier = fi;
  }

  const existingKeepsakes: KeepsakeId[] = Array.isArray(input.keepsakes)
    ? input.keepsakes.filter(
        (k): k is KeepsakeId => k === "astrolabe" || k === "prism" || k === "horizon_seal"
      )
    : [];
  const keepsakes = deriveKeepsakes(unlockedSectors, unlockedAt, existingKeepsakes);

  const todayKeyStr = dayKey(new Date(now));
  const safeToday: Today =
    today.date === todayKeyStr
      ? {
          date: todayKeyStr,
          focusSec: checkNum("today.focusSec", today.focusSec, 0, 0, 86_400 * 2),
          km: checkNum("today.km", today.km, 0, 0, 1e14),
          ly: checkNum("today.ly", today.ly, 0, 0, 1e11),
          sessions: checkNum("today.sessions", today.sessions, 0, 0, 500, true),
        }
      : base.today;

  const data: SaveData = {
    v: CURRENT_SAVE_VERSION,
    lang,
    focusMin: checkNum("focusMin", input.focusMin, base.focusMin, 1, 180, true),
    breakMin: checkNum("breakMin", input.breakMin, base.breakMin, 1, 60, true),
    autoPause: typeof input.autoPause === "boolean" ? input.autoPause : base.autoPause,
    showTime: typeof input.showTime === "boolean" ? input.showTime : base.showTime,
    ecoSky: typeof input.ecoSky === "boolean" ? input.ecoSky : base.ecoSky,
    starChartMode: chartMode,
    vol: {
      master: checkNum("vol.master", vol.master, base.vol.master, 0, 1),
      music: checkNum("vol.music", vol.music, base.vol.music, 0, 1),
      engine: checkNum("vol.engine", vol.engine, base.vol.engine, 0, 1),
      pad: checkNum("vol.pad", vol.pad, base.vol.pad, 0, 1),
      spark: checkNum("vol.spark", vol.spark, base.vol.spark, 0, 1),
    },
    muted: typeof input.muted === "boolean" ? input.muted : Boolean(input.muted),
    channel: checkNum("channel", input.channel, 0, 0, 3, true),
    arrived,
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount: maxFrontier,
    keepsakes,
    legFrac: checkNum("legFrac", input.legFrac, 0, 0, 0.999),
    totalKm: checkNum("totalKm", input.totalKm, 0, 0, 1e15),
    totalLy: checkNum("totalLy", input.totalLy, 0, 0, 1e12),
    totalFocusSec: checkNum("totalFocusSec", input.totalFocusSec, 0, 0, 1e10),
    sessions: checkNum("sessions", input.sessions, 0, 0, 1_000_000, true),
    today: safeToday,
    focusHistory: sanitizeFocusHistory(input.focusHistory, now),
    unlockedAt,
    waters: checkNum("waters", input.waters, 0, 0, 1_000_000, true),
    lampOn: typeof input.lampOn === "boolean" ? input.lampOn : base.lampOn,
    todos: sanitizeTodos(input.todos),
    takeaways: sanitizeTakeaways(input.takeaways, now),
    seenCards: checkNum("seenCards", input.seenCards, 1, 0, 10_000, true),
    seenConstellations: checkNum("seenConstellations", input.seenConstellations, 1, 0, 100, true),
    seenJournalGuide:
      typeof input.seenJournalGuide === "boolean"
        ? input.seenJournalGuide
        : base.seenJournalGuide,
    seenOnboarding:
      typeof input.seenOnboarding === "boolean" ? input.seenOnboarding : base.seenOnboarding,
    dailyPlans: sanitizeDailyPlans(input.dailyPlans, now),
    phenomena: sanitizePhenomena(input.phenomena, now),
    seenPhenomena: checkNum("seenPhenomena", input.seenPhenomena, 0, 0, 100, true),
    cosmicDew: checkNum("cosmicDew", input.cosmicDew, 0, 0, 999_999, true),
    starlightAura: sanitizeStarlightAura(input.starlightAura, now),
    wakeLockEnabled:
      typeof input.wakeLockEnabled === "boolean"
        ? input.wakeLockEnabled
        : base.wakeLockEnabled,
    notificationsEnabled:
      typeof input.notificationsEnabled === "boolean"
        ? input.notificationsEnabled
        : base.notificationsEnabled,
    updatedAt: checkNum("updatedAt", input.updatedAt, 0, 0, now + 86_400_000 * 365, true),
  };

  return { data, issues };
}

/** 解析、迁移并自愈原始存档字符串（绝不抛异常） */
export function parseAndHealSave(raw: string, now = Date.now()): ParseHealResult {
  const base = freshSave(now);
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["empty_payload"],
      shouldBackup: raw.length > 0,
    };
  }
  if (raw.length > MAX_RAW_SAVE_BYTES) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["payload_too_large"],
      shouldBackup: true,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["invalid_json"],
      shouldBackup: true,
    };
  }
  if (!isPlainObject(parsed)) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["root_not_object"],
      shouldBackup: true,
    };
  }

  // 支持直接加载导出封装格式（若用户误把导出文件直接塞入 localStorage）
  const candidate =
    parsed.app === "deep-space-freight" && isPlainObject(parsed.save) ? parsed.save : parsed;

  const { draft, fromVersion, migrated } = runMigrationChain(candidate, now);
  const { data, issues } = sanitizeSaveObject(draft, now);
  const severeIssues = issues.filter(
    (msg) =>
      msg.endsWith(":invalid_object") ||
      msg.endsWith(":invalid_array") ||
      msg.endsWith(":invalid_number")
  );
  const shouldBackup = severeIssues.length >= 2;
  const status: ParseHealResult["status"] =
    severeIssues.length > 0 ? "healed" : migrated ? "migrated" : "ok";

  return {
    data,
    status,
    fromVersion,
    issues,
    shouldBackup,
  };
}

export function summarizeSave(data: SaveData): SaveSummary {
  return {
    totalKm: data.totalKm,
    totalLy: data.totalLy,
    unlockedCount: Object.keys(data.unlockedAt).length,
    totalFocusSec: data.totalFocusSec,
    sessions: data.sessions,
    todosCount: data.todos.length,
    takeawaysCount: data.takeaways.length,
    schemaVersion: data.v,
  };
}

export function createExportEnvelope(data: SaveData, now = Date.now()): ExportEnvelope {
  return {
    app: "deep-space-freight",
    schemaVersion: CURRENT_SAVE_VERSION,
    exportedAt: now,
    save: { ...data, v: CURRENT_SAVE_VERSION },
  };
}

const KNOWN_SAVE_KEYS = new Set([
  "v",
  "lang",
  "focusMin",
  "breakMin",
  "arrived",
  "currentDestId",
  "totalKm",
  "totalLy",
  "totalFocusSec",
  "sessions",
  "unlockedAt",
  "todos",
  "takeaways",
  "vol",
]);

/** 导入文件前校验并生成可视化摘要（不改动当前存档） */
export function inspectImportJson(raw: string, now = Date.now()): ImportPreviewResult {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, error: "empty" };
  }
  if (raw.length > MAX_RAW_SAVE_BYTES) {
    return { ok: false, error: "too_large" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "invalid_json" };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: "invalid_structure" };
  }

  let candidate: Record<string, unknown>;
  if (parsed.app === "deep-space-freight") {
    if (!isPlainObject(parsed.save)) {
      return { ok: false, error: "invalid_structure" };
    }
    candidate = parsed.save;
  } else {
    // 允许直接导入裸 SaveData JSON，但至少要包含 2 个以上合法存档字段
    const matchCount = Object.keys(parsed).filter((k) => KNOWN_SAVE_KEYS.has(k)).length;
    if (matchCount < 2) {
      return { ok: false, error: "invalid_structure" };
    }
    candidate = parsed;
  }

  const { draft } = runMigrationChain(candidate, now);
  const { data, issues } = sanitizeSaveObject(draft, now);
  return {
    ok: true,
    data,
    summary: summarizeSave(data),
    issues,
  };
}

export function sanitizeBackupsList(raw: unknown): SaveBackupEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SaveBackupEntry[] = [];
  for (const item of raw) {
    if (out.length >= MAX_BACKUPS) break;
    if (!isPlainObject(item)) continue;
    if (typeof item.raw !== "string" || item.raw.length === 0) continue;
    const reason: BackupReason =
      item.reason === "corrupted" || item.reason === "pre_import" || item.reason === "manual"
        ? item.reason
        : "corrupted";
    const createdAt =
      typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
        ? Math.round(item.createdAt)
        : Date.now();
    const id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `bak-${createdAt}-${out.length}`;
    let summary: SaveSummary | undefined;
    if (isPlainObject(item.summary)) {
      const sm = item.summary;
      if (
        typeof sm.totalKm === "number" &&
        typeof sm.totalFocusSec === "number" &&
        typeof sm.unlockedCount === "number"
      ) {
        summary = {
          totalKm: clampNum(sm.totalKm, 0, 0, 1e15),
          totalLy: clampNum(sm.totalLy, 0, 0, 1e12),
          unlockedCount: Math.round(clampNum(sm.unlockedCount, 1, 0, 10_000)),
          totalFocusSec: clampNum(sm.totalFocusSec, 0, 0, 1e10),
          sessions: Math.round(clampNum(sm.sessions, 0, 0, 1_000_000)),
          todosCount: Math.round(clampNum(sm.todosCount, 0, 0, MAX_TODOS)),
          takeawaysCount: Math.round(clampNum(sm.takeawaysCount, 0, 0, MAX_TAKEAWAYS)),
          schemaVersion: Math.round(clampNum(sm.schemaVersion, 1, 0, 99)),
        };
      }
    }
    out.push({
      id,
      createdAt,
      reason,
      raw: item.raw.slice(0, MAX_RAW_SAVE_BYTES),
      ...(summary ? { summary } : {}),
    });
  }
  return out;
}

export function pushBackupEntry(
  existing: readonly SaveBackupEntry[],
  raw: string,
  reason: BackupReason,
  now = Date.now()
): SaveBackupEntry[] {
  const trimmed = raw.slice(0, MAX_RAW_SAVE_BYTES);
  const inspected = inspectImportJson(trimmed, now);
  const entry: SaveBackupEntry = {
    id: `bak-${now}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    reason,
    raw: trimmed,
    ...(inspected.ok ? { summary: inspected.summary } : {}),
  };
  return [entry, ...existing].slice(0, MAX_BACKUPS);
}

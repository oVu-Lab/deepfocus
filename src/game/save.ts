import { useSyncExternalStore } from "react";
import { BODIES } from "../data/bodies";
import type { StarChartMode } from "../data/constellations";
import {
  deriveKeepsakes,
  getBotanicalTier,
  isValidDestinationId,
  parseFrontierIndex,
  type BotanicalTier,
  type KeepsakeId,
  type SectorId,
} from "../data/destinations";
import {
  getPhenomenon,
  isPhenomenonId,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import type { Lang } from "../i18n";
import { emptyDailyPlan, sanitizeDailyPlan, type DailyPlan } from "./ritual";

export const DEBUG =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("debug") === "1";

const KEY = DEBUG ? "deep-space-freight:v1:debug" : "deep-space-freight:v1";
const MAX_TAKEAWAYS = 200;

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
  v: 1;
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
}

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

function fresh(): SaveData {
  return {
    v: 1,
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
    today: { date: dayKey(), focusSec: 0, km: 0, ly: 0, sessions: 0 },
    focusHistory: {},
    unlockedAt: { earth: Date.now() },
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
  };
}

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

function parseDayKeyMs(k: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
  if (!m) return null;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function sanitizeDailyPlans(raw: unknown): Record<string, DailyPlan> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, DailyPlan> = {};
  const now = Date.now();
  const maxAgeMs = 35 * 24 * 60 * 60 * 1000;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    out[k] = sanitizeDailyPlan(v);
  }
  return out;
}

function sanitizeFocusHistory(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  const now = Date.now();
  const maxAgeMs = 370 * 24 * 60 * 60 * 1000;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    const n = Math.round(num(v, 0, 0, 500));
    if (n > 0) out[k] = n;
  }
  return out;
}

function sanitizeTakeaways(raw: unknown): LearningTakeaway[] {
  if (!Array.isArray(raw)) return [];
  const out: LearningTakeaway[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<LearningTakeaway>;
    const text = typeof rec.text === "string" ? rec.text.trim().slice(0, 140) : "";
    if (!text) continue;
    const bodyId =
      typeof rec.bodyId === "string" && isValidDestinationId(rec.bodyId) ? rec.bodyId : "earth";
    const createdAt =
      typeof rec.createdAt === "number" && Number.isFinite(rec.createdAt) ? rec.createdAt : Date.now();
    const dateKeyStr =
      typeof rec.dateKey === "string" && parseDayKeyMs(rec.dateKey) !== null
        ? rec.dateKey
        : dayKey(new Date(createdAt));
    out.push({
      id: typeof rec.id === "string" && rec.id ? rec.id : `${createdAt}-${out.length}`,
      dateKey: dateKeyStr,
      createdAt,
      bodyId,
      durationMin: Math.round(num(rec.durationMin, 25, 0, 240)),
      text,
    });
    if (out.length >= MAX_TAKEAWAYS) break;
  }
  return out;
}

function sanitizePhenomena(raw: unknown): Partial<Record<PhenomenonId, PhenomenonRecord>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<Record<PhenomenonId, PhenomenonRecord>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isPhenomenonId(k) || !v || typeof v !== "object") continue;
    const rec = v as Partial<PhenomenonRecord>;
    const sighted = Math.round(num(rec.sighted, 0, 0, 99999));
    const captured = Math.round(num(rec.captured, 0, 0, 99999));
    if (sighted === 0 && captured === 0) continue;
    const firstSeenAt =
      typeof rec.firstSeenAt === "number" && Number.isFinite(rec.firstSeenAt)
        ? rec.firstSeenAt
        : Date.now();
    const lastCapturedAt =
      typeof rec.lastCapturedAt === "number" && Number.isFinite(rec.lastCapturedAt)
        ? rec.lastCapturedAt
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

function sanitizeStarlightAura(raw: unknown): { id: PhenomenonId; expiresAt: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { id?: unknown; expiresAt?: unknown };
  if (!isPhenomenonId(r.id)) return null;
  if (typeof r.expiresAt !== "number" || !Number.isFinite(r.expiresAt)) return null;
  if (r.expiresAt <= Date.now()) return null;
  return { id: r.id, expiresAt: r.expiresAt };
}

function load(): SaveData {
  const base = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<SaveData>;
    const vol = (p.vol ?? {}) as Partial<Volumes>;
    const today = (p.today ?? {}) as Partial<Today>;
    const chartMode: StarChartMode =
      p.starChartMode === "subtle" || p.starChartMode === "clear" || p.starChartMode === "stars"
        ? p.starChartMode
        : base.starChartMode;
    const arrived = Math.round(num(p.arrived, 0, 0));
    const unlockedAt: Record<string, number> = { ...base.unlockedAt, ...(p.unlockedAt ?? {}) };

    // Backward-compatible migration for currentDestId
    const migratedDestId = BODIES[arrived % BODIES.length].id;
    const currentDestId =
      typeof p.currentDestId === "string" && isValidDestinationId(p.currentDestId)
        ? p.currentDestId
        : migratedDestId;
    const plannedDestId =
      typeof p.plannedDestId === "string" &&
      isValidDestinationId(p.plannedDestId) &&
      p.plannedDestId !== currentDestId
        ? p.plannedDestId
        : null;

    // Derive unlocked sectors smoothly for both fresh and pre-existing saves
    const sectorSet = new Set<SectorId>(["sol"]);
    if (Array.isArray(p.unlockedSectors)) {
      for (const sec of p.unlockedSectors) {
        if (sec === "sol" || sec === "expanse" || sec === "frontier") sectorSet.add(sec);
      }
    }
    if (arrived > BODIES.length - 1 || Object.keys(unlockedAt).some((k) => k.startsWith("exo_"))) {
      sectorSet.add("expanse");
    }
    if (Object.keys(unlockedAt).some((k) => k.startsWith("drift:"))) {
      sectorSet.add("expanse");
      sectorSet.add("frontier");
    }
    const unlockedSectors = Array.from(sectorSet);

    let maxFrontier = Math.round(num(p.frontierCount, 0, 0, 9999));
    for (const k of Object.keys(unlockedAt)) {
      const fi = parseFrontierIndex(k);
      if (fi !== null && fi > maxFrontier) maxFrontier = fi;
    }

    const existingKeepsakes: KeepsakeId[] = Array.isArray(p.keepsakes)
      ? p.keepsakes.filter(
          (k): k is KeepsakeId => k === "astrolabe" || k === "prism" || k === "horizon_seal"
        )
      : [];
    const keepsakes = deriveKeepsakes(unlockedSectors, unlockedAt, existingKeepsakes);

    return {
      v: 1,
      lang: p.lang === "zh" || p.lang === "en" ? p.lang : base.lang,
      focusMin: num(p.focusMin, base.focusMin, 1, 180),
      breakMin: num(p.breakMin, base.breakMin, 1, 60),
      autoPause: typeof p.autoPause === "boolean" ? p.autoPause : base.autoPause,
      showTime: typeof p.showTime === "boolean" ? p.showTime : base.showTime,
      ecoSky: typeof p.ecoSky === "boolean" ? p.ecoSky : base.ecoSky,
      starChartMode: chartMode,
      vol: {
        master: num(vol.master, base.vol.master, 0, 1),
        music: num(vol.music, base.vol.music, 0, 1),
        engine: num(vol.engine, base.vol.engine, 0, 1),
        pad: num(vol.pad, base.vol.pad, 0, 1),
        spark: num(vol.spark, base.vol.spark, 0, 1),
      },
      muted: !!p.muted,
      channel: Math.round(num(p.channel, 0, 0, 3)),
      arrived,
      currentDestId,
      plannedDestId,
      unlockedSectors,
      frontierCount: maxFrontier,
      keepsakes,
      legFrac: num(p.legFrac, 0, 0, 0.999),
      totalKm: num(p.totalKm, 0, 0),
      totalLy: num(p.totalLy, 0, 0),
      totalFocusSec: num(p.totalFocusSec, 0, 0),
      sessions: Math.round(num(p.sessions, 0, 0)),
      today:
        today.date === dayKey()
          ? {
              date: today.date,
              focusSec: num(today.focusSec, 0, 0),
              km: num(today.km, 0, 0),
              ly: num(today.ly, 0, 0),
              sessions: Math.round(num(today.sessions, 0, 0)),
            }
          : base.today,
      focusHistory: sanitizeFocusHistory(p.focusHistory),
      unlockedAt,
      waters: Math.round(num(p.waters, 0, 0)),
      lampOn: typeof p.lampOn === "boolean" ? p.lampOn : base.lampOn,
      todos: Array.isArray(p.todos)
        ? p.todos
            .filter((t) => t && typeof t.text === "string")
            .map((t) => ({ id: String(t.id), text: t.text, done: !!t.done }))
        : [],
      takeaways: sanitizeTakeaways(p.takeaways),
      seenCards: Math.round(num(p.seenCards, 1, 0)),
      seenConstellations: Math.round(num(p.seenConstellations, 1, 0)),
      seenJournalGuide: typeof p.seenJournalGuide === "boolean" ? p.seenJournalGuide : base.seenJournalGuide,
      seenOnboarding: typeof p.seenOnboarding === "boolean" ? p.seenOnboarding : base.seenOnboarding,
      dailyPlans: sanitizeDailyPlans(p.dailyPlans),
      phenomena: sanitizePhenomena(p.phenomena),
      seenPhenomena: Math.round(num(p.seenPhenomena, 0, 0)),
      cosmicDew: Math.round(num(p.cosmicDew, 0, 0, 999999)),
      starlightAura: sanitizeStarlightAura(p.starlightAura),
    };
  } catch {
    return base;
  }
}

let state: SaveData = load();
const subs = new Set<() => void>();
let timer: number | undefined;

function persist() {
  timer = undefined;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 存储不可用时静默忽略 */
  }
}

function schedule() {
  if (timer === undefined) timer = window.setTimeout(persist, 700);
}

export const flushSave = () => {
  if (timer !== undefined) window.clearTimeout(timer);
  persist();
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushSave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushSave();
  });
}

export const getSave = () => state;

export function updateSave(patch: Partial<SaveData> | ((s: SaveData) => Partial<SaveData>)) {
  let next = state;
  if (next.today.date !== dayKey()) {
    next = { ...next, today: { date: dayKey(), focusSec: 0, km: 0, ly: 0, sessions: 0 } };
  }
  const p = typeof patch === "function" ? patch(next) : patch;
  state = { ...next, ...p };
  schedule();
  subs.forEach((f) => f());
}

/** 记录一条航段学习收获（自动裁剪长度并保留最新 200 条） */
export function addTakeaway(text: string, bodyId: string, durationMin: number): LearningTakeaway | null {
  const clean = text.trim().slice(0, 140);
  if (!clean) return null;
  const now = Date.now();
  const entry: LearningTakeaway = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey: dayKey(new Date(now)),
    createdAt: now,
    bodyId: isValidDestinationId(bodyId) ? bodyId : "earth",
    durationMin: Math.max(0, Math.round(durationMin)),
    text: clean,
  };
  updateSave((s) => ({
    takeaways: [entry, ...s.takeaways].slice(0, MAX_TAKEAWAYS),
  }));
  return entry;
}

export function removeTakeaway(id: string) {
  updateSave((s) => ({
    takeaways: s.takeaways.filter((item) => item.id !== id),
  }));
}

/** 更新指定日期的 24 小时航行规程 */
export function updateDailyPlan(dateKey: string, updater: (plan: DailyPlan) => DailyPlan) {
  updateSave((s) => {
    const current = s.dailyPlans[dateKey] ?? emptyDailyPlan();
    const updated = updater(current);
    return {
      dailyPlans: {
        ...s.dailyPlans,
        [dateKey]: updated,
      },
    };
  });
}

export interface PhenomenonRewardResult {
  id: PhenomenonId;
  mode: "sighted" | "captured";
  isFirstDiscovery: boolean;
  isFirstCapture: boolean;
  dewAdded: number;
  watersAdded: number;
  prevTier: BotanicalTier;
  nextTier: BotanicalTier;
  newWaters: number;
  auraExpiresAt: number | null;
}

/**
 * 记录一次罕见深空奇观的被动目击或主动捕获，并结算图鉴卡片、星露滋养与驾驶台星辉光晕。
 * 同一事件实例先被动目击再点击捕获时，可通过 alreadySightedInInstance 补发差额奖励而非重复计数。
 */
export function recordPhenomenonDiscovery(
  id: PhenomenonId,
  mode: "sighted" | "captured",
  alreadySightedInInstance = false
): PhenomenonRewardResult {
  const def = getPhenomenon(id);
  const now = Date.now();
  const s = getSave();
  const prev = s.phenomena[id];
  const isFirstDiscovery = !prev || (prev.sighted === 0 && prev.captured === 0);
  const isFirstCapture = mode === "captured" && (!prev || prev.captured === 0);

  const dewAdded =
    mode === "captured"
      ? alreadySightedInInstance
        ? Math.max(1, def.dewCapture - def.dewPassive)
        : def.dewCapture
      : def.dewPassive;

  const prevDew = s.cosmicDew;
  const nextDew = prevDew + dewAdded;
  // Every 2 Cosmic Dew naturally nurtures +1 plant growth step (and captures always nourish immediately if crossing a pair)
  const watersAdded = Math.floor(nextDew / 2) - Math.floor(prevDew / 2);
  const newWaters = s.waters + watersAdded;
  const prevTier = getBotanicalTier(s.waters, s.unlockedSectors, s.unlockedAt);
  const nextTier = getBotanicalTier(newWaters, s.unlockedSectors, s.unlockedAt);

  const nextRec: PhenomenonRecord = {
    sighted: (prev?.sighted ?? 0) + (alreadySightedInInstance ? 0 : 1),
    captured: (prev?.captured ?? 0) + (mode === "captured" ? 1 : 0),
    firstSeenAt: prev?.firstSeenAt ?? now,
    ...(mode === "captured"
      ? { lastCapturedAt: now }
      : prev?.lastCapturedAt !== undefined
        ? { lastCapturedAt: prev.lastCapturedAt }
        : {}),
  };

  let nextAura = s.starlightAura;
  if (mode === "captured") {
    nextAura = { id, expiresAt: now + def.auraDurationMs };
  } else if (!nextAura || nextAura.expiresAt <= now) {
    // Subtle passive aura (75s) when sighting an event hands-free
    nextAura = { id, expiresAt: now + 75_000 };
  }

  updateSave({
    phenomena: {
      ...s.phenomena,
      [id]: nextRec,
    },
    cosmicDew: nextDew,
    waters: newWaters,
    starlightAura: nextAura,
  });

  return {
    id,
    mode,
    isFirstDiscovery,
    isFirstCapture,
    dewAdded,
    watersAdded,
    prevTier,
    nextTier,
    newWaters,
    auraExpiresAt: nextAura?.expiresAt ?? null,
  };
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** 选择器必须返回原始值或稳定引用 */
export function useSave<T>(sel: (s: SaveData) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

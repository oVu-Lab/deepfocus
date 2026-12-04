import { useSyncExternalStore } from "react";
import {
  getBotanicalTier,
  isValidDestinationId,
  type BotanicalTier,
} from "../data/destinations";
import {
  getPhenomenon,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import { emptyDailyPlan, type DailyPlan } from "./ritual";
import {
  CURRENT_SAVE_VERSION,
  MAX_TAKEAWAYS,
  createExportEnvelope,
  dayKey,
  freshSave,
  inspectImportJson,
  parseAndHealSave,
  pushBackupEntry,
  sanitizeBackupsList,
  type BackupReason,
  type ImportPreviewResult,
  type LearningTakeaway,
  type SaveBackupEntry,
  type SaveData,
  type SaveSummary,
  type Today,
  type Todo,
  type Volumes,
} from "./saveSchema";

export {
  CURRENT_SAVE_VERSION,
  dayKey,
  type BackupReason,
  type ImportPreviewResult,
  type LearningTakeaway,
  type SaveBackupEntry,
  type SaveData,
  type SaveSummary,
  type Today,
  type Todo,
  type Volumes,
};

export const DEBUG =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("debug") === "1";

const KEY = DEBUG ? "deep-space-freight:v1:debug" : "deep-space-freight:v1";
const BACKUPS_KEY = `${KEY}:backups`;
const SYNC_CHANNEL = DEBUG ? "deep-space-freight:sync:debug" : "deep-space-freight:sync";
const DEBOUNCE_MS = 500;
const MAX_WAIT_MS = 2000;
const RETRY_DELAY_MS = 1200;

export type StorageStatus = "persistent" | "memory_fallback" | "quota_warning";

export interface StorageMeta {
  status: StorageStatus;
  schemaVersion: number;
  backups: SaveBackupEntry[];
  recoveryNotice: { reason: "corrupted" | "healed"; backupId?: string } | null;
  otherTabRunning: boolean;
  otherTabDismissed: boolean;
  lastSyncedAt: number | null;
}

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* ==================== 底层存储封装（自动探测 + 内存降级） ==================== */

function probeLocalStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const ls = window.localStorage;
    const probeKey = `${KEY}:__probe__`;
    ls.setItem(probeKey, "1");
    const ok = ls.getItem(probeKey) === "1";
    ls.removeItem(probeKey);
    return ok;
  } catch {
    return false;
  }
}

function safeGetItem(k: string): { ok: true; value: string | null } | { ok: false } {
  if (typeof window === "undefined") return { ok: false };
  try {
    return { ok: true, value: window.localStorage.getItem(k) };
  } catch {
    return { ok: false };
  }
}

function safeSetItem(k: string, val: string): { ok: true } | { ok: false; isQuota: boolean } {
  if (typeof window === "undefined") return { ok: false, isQuota: false };
  try {
    window.localStorage.setItem(k, val);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.code === 1014);
    return { ok: false, isQuota };
  }
}

function loadBackupsFromStorage(): SaveBackupEntry[] {
  const res = safeGetItem(BACKUPS_KEY);
  if (!res.ok || !res.value) return [];
  try {
    return sanitizeBackupsList(JSON.parse(res.value));
  } catch {
    return [];
  }
}

function persistBackups(list: SaveBackupEntry[]): boolean {
  const r = safeSetItem(BACKUPS_KEY, JSON.stringify(list));
  return r.ok;
}

/* ==================== 启动加载、迁移与损坏备份 ==================== */

let storageStatus: StorageStatus = probeLocalStorage() ? "persistent" : "memory_fallback";
let backups: SaveBackupEntry[] = storageStatus === "persistent" ? loadBackupsFromStorage() : [];
let recoveryNotice: StorageMeta["recoveryNotice"] = null;
let otherTabRunning = false;
let otherTabDismissed = false;
let lastSyncedAt: number | null = null;
let localTimerRunning = false;

function buildMeta(): StorageMeta {
  return {
    status: storageStatus,
    schemaVersion: CURRENT_SAVE_VERSION,
    backups,
    recoveryNotice,
    otherTabRunning,
    otherTabDismissed,
    lastSyncedAt,
  };
}

let metaSnap: StorageMeta = buildMeta();
const metaSubs = new Set<() => void>();

function emitMeta() {
  metaSnap = buildMeta();
  metaSubs.forEach((f) => f());
}

function recordBackup(raw: string, reason: BackupReason): SaveBackupEntry | undefined {
  if (!raw || raw.trim().length === 0) return undefined;
  const next = pushBackupEntry(backups, raw, reason, Date.now());
  backups = next;
  if (storageStatus !== "memory_fallback") {
    persistBackups(backups);
  }
  emitMeta();
  return backups[0];
}

function initialLoad(): SaveData {
  const base = freshSave();
  if (storageStatus === "memory_fallback") {
    return base;
  }
  const read = safeGetItem(KEY);
  if (!read.ok) {
    storageStatus = "memory_fallback";
    emitMeta();
    return base;
  }
  if (read.value === null) {
    return base;
  }

  const healed = parseAndHealSave(read.value);
  if (healed.status === "corrupted" || healed.shouldBackup) {
    const entry = recordBackup(read.value, "corrupted");
    recoveryNotice = {
      reason: healed.status === "corrupted" ? "corrupted" : "healed",
      backupId: entry?.id,
    };
    // 立刻用自愈后的干净存档覆盖，避免下次启动重复报警
    safeSetItem(KEY, JSON.stringify(healed.data));
    emitMeta();
  } else if (healed.status === "migrated") {
    // 无损迁移后写回新版本格式
    safeSetItem(KEY, JSON.stringify(healed.data));
  }
  return healed.data;
}

let state: SaveData = initialLoad();
const subs = new Set<() => void>();

/* ==================== 写入策略：防抖 500ms + maxWait + 重试降级 ==================== */

let debounceTimer: number | undefined;
let firstDirtyAt = 0;
let dirty = false;
let retryTimer: number | undefined;
let retryAttempted = false;

type SyncMessage =
  | { type: "save_updated"; tabId: string; updatedAt: number; payload: string }
  | { type: "timer_state"; tabId: string; running: boolean; phase: string }
  | { type: "timer_probe"; tabId: string };

let bc: BroadcastChannel | null = null;

function postSync(msg: SyncMessage) {
  if (!bc) return;
  try {
    bc.postMessage(msg);
  } catch {
    // 忽略通道已关闭等异常
  }
}

function persistNow(fromRetry = false) {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  firstDirtyAt = 0;
  dirty = false;

  const serialized = JSON.stringify(state);
  if (storageStatus === "memory_fallback") {
    postSync({ type: "save_updated", tabId: TAB_ID, updatedAt: state.updatedAt, payload: serialized });
    return;
  }

  let res = safeSetItem(KEY, serialized);
  if (!res.ok && res.isQuota && backups.length > 1) {
    // 配额满时先清理最旧的备份，再重试一次
    backups = backups.slice(0, backups.length - 1);
    persistBackups(backups);
    res = safeSetItem(KEY, serialized);
    if (res.ok) {
      storageStatus = "quota_warning";
      emitMeta();
    }
  }

  if (res.ok) {
    retryAttempted = false;
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    postSync({ type: "save_updated", tabId: TAB_ID, updatedAt: state.updatedAt, payload: serialized });
    return;
  }

  // 写入失败：先短延迟重试一次，再次失败则降级到内存模式（不阻断使用）
  if (!fromRetry && !retryAttempted && typeof window !== "undefined") {
    dirty = true;
    retryAttempted = true;
    retryTimer = window.setTimeout(() => {
      retryTimer = undefined;
      persistNow(true);
    }, RETRY_DELAY_MS);
  } else {
    storageStatus = "memory_fallback";
    emitMeta();
  }
}

function schedulePersist() {
  if (typeof window === "undefined") return;
  dirty = true;
  const now = Date.now();
  if (firstDirtyAt === 0) firstDirtyAt = now;
  const elapsed = now - firstDirtyAt;
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  const delay = elapsed >= MAX_WAIT_MS ? 0 : Math.min(DEBOUNCE_MS, MAX_WAIT_MS - elapsed);
  debounceTimer = window.setTimeout(() => persistNow(false), delay);
}

export const flushSave = (force = false) => {
  if (typeof window === "undefined") return;
  if (!force && !dirty && debounceTimer === undefined && retryTimer === undefined) {
    return;
  }
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  if (retryTimer !== undefined) {
    window.clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  persistNow(false);
};

/* ==================== 多标签页同步（BroadcastChannel + storage 降级） ==================== */

function adoptExternalPayload(raw: string, incomingUpdatedAt?: number) {
  const parsed = parseAndHealSave(raw);
  if (parsed.status === "corrupted") return;
  const extTs = incomingUpdatedAt ?? parsed.data.updatedAt;
  // 仅当远端时间戳不早于本地，避免旧快照倒灌覆盖
  if (extTs > 0 && state.updatedAt > 0 && extTs < state.updatedAt) return;
  state = parsed.data;
  lastSyncedAt = Date.now();
  subs.forEach((f) => f());
  emitMeta();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    flushSave();
    if (localTimerRunning) {
      postSync({ type: "timer_state", tabId: TAB_ID, running: false, phase: "idle" });
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushSave();
  });

  // 1) storage 事件（跨标签页回退方案）
  window.addEventListener("storage", (ev) => {
    if (ev.key === KEY && typeof ev.newValue === "string") {
      adoptExternalPayload(ev.newValue);
    } else if (ev.key === BACKUPS_KEY && typeof ev.newValue === "string") {
      try {
        backups = sanitizeBackupsList(JSON.parse(ev.newValue));
        emitMeta();
      } catch {
        // ignore
      }
    }
  });

  // 2) BroadcastChannel（零轮询实时同步 + 多标签页计时状态感知）
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.addEventListener("message", (ev: MessageEvent<SyncMessage>) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object" || msg.tabId === TAB_ID) return;
        if (msg.type === "save_updated" && typeof msg.payload === "string") {
          adoptExternalPayload(msg.payload, msg.updatedAt);
        } else if (msg.type === "timer_state") {
          otherTabRunning = Boolean(msg.running);
          if (otherTabRunning) otherTabDismissed = false;
          emitMeta();
        } else if (msg.type === "timer_probe" && localTimerRunning) {
          postSync({ type: "timer_state", tabId: TAB_ID, running: true, phase: "focus" });
        }
      });
      // 启动时轻量探测一次是否有其他标签页正在计时（无轮询）
      postSync({ type: "timer_probe", tabId: TAB_ID });
    } catch {
      bc = null;
    }
  }
}

export function broadcastTimerState(running: boolean, phase: string) {
  localTimerRunning = running;
  postSync({ type: "timer_state", tabId: TAB_ID, running, phase });
}

/* ==================== 状态读写与业务更新 API（保持原签名兼容） ==================== */

export const getSave = () => state;

export function updateSave(patch: Partial<SaveData> | ((s: SaveData) => Partial<SaveData>)) {
  let next = state;
  if (next.today.date !== dayKey()) {
    next = { ...next, today: { date: dayKey(), focusSec: 0, km: 0, ly: 0, sessions: 0 } };
  }
  const p = typeof patch === "function" ? patch(next) : patch;
  state = { ...next, ...p, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  schedulePersist();
  subs.forEach((f) => f());
}

/** 导出当前存档（带版本与导出时间戳封装） */
export function exportSaveJson(): string {
  return JSON.stringify(createExportEnvelope(state, Date.now()), null, 2);
}

/** 校验待导入的 JSON 并返回预览摘要（不会改动当前存档） */
export function previewImportSave(raw: string): ImportPreviewResult {
  return inspectImportJson(raw, Date.now());
}

/** 确认导入存档：导入前自动备份当前存档，然后覆盖并立刻落盘 */
export function confirmImportSave(raw: string): ImportPreviewResult {
  const checked = inspectImportJson(raw, Date.now());
  if (!checked.ok) return checked;
  // 先自动备份当前存档
  recordBackup(JSON.stringify(state), "pre_import");
  state = { ...checked.data, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  recoveryNotice = null;
  persistNow(false);
  subs.forEach((f) => f());
  emitMeta();
  return checked;
}

/** 从自动备份列表一键恢复（恢复前也会把当前存档备份一份） */
export function restoreBackup(backupId: string): { ok: true } | { ok: false; reason: "not_found" | "corrupted" } {
  const target = backups.find((b) => b.id === backupId);
  if (!target) return { ok: false, reason: "not_found" };
  const checked = inspectImportJson(target.raw, Date.now());
  if (!checked.ok) return { ok: false, reason: "corrupted" };
  recordBackup(JSON.stringify(state), "pre_import");
  state = { ...checked.data, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  recoveryNotice = null;
  persistNow(false);
  subs.forEach((f) => f());
  emitMeta();
  return { ok: true };
}

export function dismissRecoveryNotice() {
  if (!recoveryNotice) return;
  recoveryNotice = null;
  emitMeta();
}

export function dismissOtherTabNotice() {
  if (otherTabDismissed) return;
  otherTabDismissed = true;
  emitMeta();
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

const subscribeMeta = (f: () => void) => {
  metaSubs.add(f);
  return () => {
    metaSubs.delete(f);
  };
};

/** 选择器必须返回原始值或稳定引用 */
export function useSave<T>(sel: (s: SaveData) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

export const getStorageMeta = () => metaSnap;

export function useStorageMeta(): StorageMeta {
  return useSyncExternalStore(subscribeMeta, getStorageMeta);
}

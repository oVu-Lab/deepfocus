import { DEBUG } from "../game/save";
import { sphereStats } from "./bodyDraw";

const params =
  typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;

export const DEBUG_PERF: boolean = DEBUG && params?.get("perf") === "1";
export const DEBUG_EVENT: string | null = DEBUG ? params?.get("event") || null : null;
export const DEBUG_UNTHROTTLED: boolean = DEBUG && params?.get("unthrottled") === "1";

const BUF_LEN = 300;
const allFrameBuf = new Float64Array(BUF_LEN);
const activeFrameBuf = new Float64Array(BUF_LEN);
const eventOnlyBuf = new Float64Array(BUF_LEN);
const scratchSort = new Float64Array(BUF_LEN);

let allIdx = 0;
let allCount = 0;
let activeIdx = 0;
let activeCount = 0;
let eventIdx = 0;
let eventCount = 0;

let activeDomEventId: string | null = null;
let activeCanvasEventId: string | null = null;
let lastFrameMs = 0;
let lastEventMs = 0;

const offscreenRegistry = new Map<string, { canvases: number; bytes: number }>();

export function reportOffscreenUsage(tag: string, canvases: number, bytes: number): void {
  if (!DEBUG) return;
  if (canvases <= 0 && bytes <= 0) {
    offscreenRegistry.delete(tag);
  } else {
    offscreenRegistry.set(tag, { canvases, bytes });
  }
}

export function getOffscreenUsageTotals(): { canvases: number; bytes: number } {
  let canvases = 0;
  let bytes = 0;
  for (const entry of offscreenRegistry.values()) {
    canvases += entry.canvases;
    bytes += entry.bytes;
  }
  return { canvases, bytes };
}

export function setDebugDomEvent(id: string | null): void {
  if (!DEBUG) return;
  activeDomEventId = id;
}

export function setDebugCanvasEvent(id: string | null): void {
  if (!DEBUG) return;
  activeCanvasEventId = id;
}

export function getDebugActiveEventId(): string | null {
  return activeCanvasEventId || activeDomEventId;
}

export function recordDebugFrame(frameMs: number, eventMs: number, canvasEventId: string | null): void {
  if (!DEBUG) return;
  activeCanvasEventId = canvasEventId;
  lastFrameMs = frameMs;
  lastEventMs = eventMs;

  allFrameBuf[allIdx] = frameMs;
  allIdx = (allIdx + 1) % BUF_LEN;
  if (allCount < BUF_LEN) allCount++;

  const activeId = canvasEventId || activeDomEventId;
  if (activeId) {
    activeFrameBuf[activeIdx] = frameMs;
    activeIdx = (activeIdx + 1) % BUF_LEN;
    if (activeCount < BUF_LEN) activeCount++;

    eventOnlyBuf[eventIdx] = eventMs;
    eventIdx = (eventIdx + 1) % BUF_LEN;
    if (eventCount < BUF_LEN) eventCount++;
  }
}

export function resetDebugStats(): void {
  allIdx = 0;
  allCount = 0;
  activeIdx = 0;
  activeCount = 0;
  eventIdx = 0;
  eventCount = 0;
  lastFrameMs = 0;
  lastEventMs = 0;
}

function summarize(buf: Float64Array, count: number): { avg: number; p95: number; max: number } {
  if (count <= 0) return { avg: 0, p95: 0, max: 0 };
  let sum = 0;
  let max = 0;
  for (let i = 0; i < count; i++) {
    const v = buf[i];
    scratchSort[i] = v;
    sum += v;
    if (v > max) max = v;
  }
  const slice = scratchSort.subarray(0, count);
  slice.sort();
  const p95Idx = Math.min(count - 1, Math.floor(count * 0.95));
  return {
    avg: Number((sum / count).toFixed(4)),
    p95: Number(slice[p95Idx].toFixed(4)),
    max: Number(max.toFixed(4)),
  };
}

export interface DebugPerfSnapshot {
  frames: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  activeFrames: number;
  avgActiveFrameMs: number;
  p95ActiveFrameMs: number;
  avgEventMs: number;
  p95EventMs: number;
  lastFrameMs: number;
  lastEventMs: number;
  activeEventId: string | null;
  sphereQuality: number;
  sphereRenderMs: number;
  domCosmicNodes: number;
  offscreenCanvases: number;
  offscreenKB: number;
  heapMB: number | null;
}

export function getDebugPerfSnapshot(): DebugPerfSnapshot {
  const all = summarize(allFrameBuf, allCount);
  const act = summarize(activeFrameBuf, activeCount);
  const ev = summarize(eventOnlyBuf, eventCount);
  const sp = sphereStats();
  const off = getOffscreenUsageTotals();
  const cosmicEl =
    typeof document !== "undefined" ? document.querySelector(".cosmic-events") : null;
  const domCosmicNodes = cosmicEl ? cosmicEl.querySelectorAll("*").length : 0;
  const perfMem =
    typeof performance !== "undefined"
      ? (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
      : undefined;
  const heapMB = perfMem ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null;

  return {
    frames: allCount,
    avgFrameMs: all.avg,
    p95FrameMs: all.p95,
    maxFrameMs: all.max,
    activeFrames: activeCount,
    avgActiveFrameMs: act.avg,
    p95ActiveFrameMs: act.p95,
    avgEventMs: ev.avg,
    p95EventMs: ev.p95,
    lastFrameMs: Number(lastFrameMs.toFixed(4)),
    lastEventMs: Number(lastEventMs.toFixed(4)),
    activeEventId: getDebugActiveEventId(),
    sphereQuality: Number(sp.quality.toFixed(3)),
    sphereRenderMs: Number(sp.renderMs.toFixed(3)),
    domCosmicNodes,
    offscreenCanvases: off.canvases,
    offscreenKB: Number((off.bytes / 1024).toFixed(1)),
    heapMB,
  };
}

export interface EventBench300Result {
  event: string;
  frames: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  totalMs: number;
}

type CanvasBenchRunner = (id: string) => EventBench300Result | null;
let canvasBenchRunner: CanvasBenchRunner | null = null;

export function registerCanvasBenchRunner(fn: CanvasBenchRunner | null): void {
  if (!DEBUG) return;
  canvasBenchRunner = fn;
}

export interface DebugBridge {
  triggerEvent: (id: string, opts?: { continuous?: boolean; progress?: number }) => void;
  clearEvents: () => void;
  setProgress: (p: number | null) => void;
  resetStats: () => void;
  getStats: () => DebugPerfSnapshot;
  benchEvent300: (id: string) => EventBench300Result | null;
  getState: () => {
    activeEventId: string | null;
    continuous: boolean;
    frozenProgress: number | null;
  };
}

let debugContinuous = false;
let debugFrozenProgress: number | null = null;

export function getDebugContinuous(): boolean {
  return DEBUG && debugContinuous;
}

export function getDebugFrozenProgress(): number | null {
  return DEBUG ? debugFrozenProgress : null;
}

export function initDebugBridge(): void {
  if (!DEBUG || typeof window === "undefined") return;
  const bridge: DebugBridge = {
    triggerEvent: (id: string, opts?: { continuous?: boolean; progress?: number }) => {
      debugContinuous = !!opts?.continuous;
      debugFrozenProgress = typeof opts?.progress === "number" ? opts.progress : null;
      window.dispatchEvent(
        new CustomEvent("dsf:debug-event", {
          detail: { id, continuous: debugContinuous, progress: debugFrozenProgress },
        })
      );
    },
    clearEvents: () => {
      debugContinuous = false;
      debugFrozenProgress = null;
      window.dispatchEvent(new CustomEvent("dsf:debug-event", { detail: { id: "clear" } }));
    },
    setProgress: (p: number | null) => {
      debugFrozenProgress = p;
      window.dispatchEvent(new CustomEvent("dsf:debug-progress", { detail: { progress: p } }));
    },
    resetStats: () => resetDebugStats(),
    getStats: () => getDebugPerfSnapshot(),
    benchEvent300: (id: string) => (canvasBenchRunner ? canvasBenchRunner(id) : null),
    getState: () => ({
      activeEventId: getDebugActiveEventId(),
      continuous: debugContinuous,
      frozenProgress: debugFrozenProgress,
    }),
  };
  (window as Window & { __DSF_DEBUG__?: DebugBridge }).__DSF_DEBUG__ = bridge;
}

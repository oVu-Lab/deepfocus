import { useSyncExternalStore } from "react";
import { getNewlyUnlockedConstellation } from "../data/constellations";
import {
  deriveKeepsakes,
  getDestination,
  getSectorGateInfo,
  isValidDestinationId,
  parseFrontierIndex,
  resolveTargetDestId,
  type KeepsakeId,
  type SectorId,
} from "../data/destinations";
import { DEBUG, dayKey, flushSave, getSave, updateSave } from "./save";

export type Phase = "idle" | "focus" | "rest";

export type VoyageEvent =
  | { type: "depart"; auto: boolean; targetDestId: string }
  | {
      type: "arrive";
      destId: string;
      isNew: boolean;
      newConstellationId?: string;
      gateReady?: "heliopause" | "horizon";
      unlockedKeepsake?: KeepsakeId;
    }
  | {
      type: "warpStart";
      fromId: string;
      toId: string;
      toSector: SectorId;
      gate?: "heliopause" | "horizon";
      durMs: number;
    }
  | {
      type: "warpEnd";
      destId: string;
      sector: SectorId;
      gate?: "heliopause" | "horizon";
      unlockedKeepsake?: KeepsakeId;
    }
  | { type: "breakStart" }
  | { type: "restEnd" }
  | { type: "pause"; auto: boolean }
  | { type: "resume" }
  | { type: "stop"; from: Phase };

export interface Snap {
  phase: Phase;
  running: boolean;
  durationMs: number;
  remainingMs: number;
  /** 当前专注段在本次会话中的进度 0..1 */
  sp: number;
  /** 当前航段（去往下一个天体）的进度 0..1 */
  legP: number;
  autoPaused: boolean;
  warping: boolean;
  warpTargetSector: SectorId | null;
  warpGate: "heliopause" | "horizon" | null;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

class Voyage {
  private phase: Phase = "idle";
  private running = false;
  private durationMs = 0;
  private remainingMs = 0;
  private endAt = 0;
  private credited = 0;
  private lastCreditAt = 0;
  private lastPubSec = -1;
  private lastPubLeg = -1;
  private legStart = 0;
  private autoPaused = false;
  private timer: number | null = null;

  // Warp jump state (managed cleanly outside React's render loop for 0 extra re-renders per frame)
  private warping = false;
  private warpStartAt = 0;
  private warpDurMs = 0;
  private warpTargetSector: SectorId | null = null;
  private warpGate: "heliopause" | "horizon" | null = null;
  private warpMidTimer: number | null = null;
  private warpEndTimer: number | null = null;

  private snap!: Snap;
  private subs = new Set<() => void>();
  private evs = new Set<(e: VoyageEvent) => void>();

  constructor() {
    this.snap = this.makeSnap();
  }

  private syncTimer() {
    if (typeof window === "undefined") return;
    if (this.running && this.timer === null) {
      this.timer = window.setInterval(() => this.tick(), 250);
    } else if (!this.running && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /* ---------- 订阅 ---------- */
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => {
      this.subs.delete(f);
    };
  };
  getSnap = () => this.snap;
  on(f: (e: VoyageEvent) => void) {
    this.evs.add(f);
    return () => {
      this.evs.delete(f);
    };
  }
  private emit(e: VoyageEvent) {
    this.evs.forEach((f) => f(e));
  }

  /* ---------- 时长 ---------- */
  focusMs() {
    return DEBUG ? 10_000 : getSave().focusMin * 60_000;
  }
  restMs() {
    return DEBUG ? 5_000 : getSave().breakMin * 60_000;
  }

  private liveRemaining() {
    return this.running ? Math.max(0, this.endAt - Date.now()) : this.remainingMs;
  }

  private makeSnap(): Snap {
    const rem = this.liveRemaining();
    const sp = this.durationMs > 0 ? clamp01(1 - rem / this.durationMs) : 0;
    const legP =
      this.phase === "focus" ? this.legStart + (1 - this.legStart) * sp : getSave().legFrac;
    return {
      phase: this.phase,
      running: this.running,
      durationMs: this.durationMs,
      remainingMs: rem,
      sp,
      legP,
      autoPaused: this.autoPaused,
      warping: this.warping,
      warpTargetSector: this.warpTargetSector,
      warpGate: this.warpGate,
    };
  }

  private publish() {
    this.snap = this.makeSnap();
    this.subs.forEach((f) => f());
  }

  /** 每帧可调用的实时读数（不触发 React 更新） */
  getLive() {
    const s = this.makeSnap();
    const warpPhase =
      this.warping && this.warpDurMs > 0
        ? clamp01((Date.now() - this.warpStartAt) / this.warpDurMs)
        : 0;
    return {
      phase: s.phase,
      running: s.running,
      sp: s.sp,
      legP: s.legP,
      warping: this.warping,
      warpPhase,
      warpDurMs: this.warpDurMs,
      warpTargetSector: this.warpTargetSector,
      warpGate: this.warpGate,
    };
  }

  /* ---------- 进度记账：中途停止/暂停都不会扣分 ---------- */
  private credit(forceFull = false) {
    const elapsed = forceFull ? this.durationMs : this.durationMs - this.liveRemainingFor();
    const dMs = elapsed - this.credited;
    if (dMs <= 0) return;
    this.credited = elapsed;
    const s = getSave();
    const targetId = resolveTargetDestId(
      s.currentDestId,
      s.plannedDestId,
      s.unlockedSectors,
      s.frontierCount
    );
    const tgt = getDestination(targetId);
    const sp = clamp01(elapsed / Math.max(1, this.durationMs));
    const newFrac = forceFull ? 1 : this.legStart + (1 - this.legStart) * sp;
    const dFrac = Math.max(0, newFrac - s.legFrac);
    const km = dFrac * tgt.legKm;
    const ly = dFrac * tgt.legLy;
    updateSave((st) => ({
      legFrac: Math.min(newFrac, 0.999),
      totalKm: st.totalKm + km,
      totalLy: st.totalLy + ly,
      totalFocusSec: st.totalFocusSec + dMs / 1000,
      today: {
        ...st.today,
        focusSec: st.today.focusSec + dMs / 1000,
        km: st.today.km + km,
        ly: st.today.ly + ly,
      },
    }));
  }

  private liveRemainingFor() {
    return this.liveRemaining();
  }

  /* ---------- 自定义航线 ---------- */
  plotCourse(destId: string | null) {
    if (this.warping || this.phase === "focus") return;
    const s = getSave();
    if (!destId || destId === s.currentDestId || !isValidDestinationId(destId)) {
      updateSave({ plannedDestId: null });
      return;
    }
    const curPlanned = resolveTargetDestId(
      s.currentDestId,
      s.plannedDestId,
      s.unlockedSectors,
      s.frontierCount
    );
    updateSave({
      plannedDestId: destId,
      legFrac: curPlanned === destId ? s.legFrac : 0,
    });
  }

  /* ---------- 跃迁仪式（日球层 / 视界门 / 跨星域直达） ---------- */
  triggerWarp(
    targetDestId: string,
    opts?: {
      gate?: "heliopause" | "horizon";
      autoFocusAfter?: boolean;
      customFocusMin?: number;
      reduced?: boolean;
    }
  ) {
    if (this.warping || !isValidDestinationId(targetDestId)) return;
    if (this.phase === "focus") return;

    if (this.phase === "rest") {
      this.phase = "idle";
      this.running = false;
      this.durationMs = 0;
      this.remainingMs = 0;
      this.syncTimer();
    }

    const s = getSave();
    const fromId = s.currentDestId;
    const targetDest = getDestination(targetDestId);
    const isGate = !!opts?.gate;
    const durMs = opts?.reduced ? 1150 : isGate ? 3600 : 2100;

    if (this.warpMidTimer !== null) window.clearTimeout(this.warpMidTimer);
    if (this.warpEndTimer !== null) window.clearTimeout(this.warpEndTimer);

    this.warping = true;
    this.warpStartAt = Date.now();
    this.warpDurMs = durMs;
    this.warpTargetSector = targetDest.sector;
    this.warpGate = opts?.gate ?? null;
    this.publish();
    this.emit({
      type: "warpStart",
      fromId,
      toId: targetDestId,
      toSector: targetDest.sector,
      gate: opts?.gate,
      durMs,
    });

    let newlyUnlockedKeepsake: KeepsakeId | undefined;

    this.warpMidTimer = window.setTimeout(() => {
      this.warpMidTimer = null;
      if (opts?.autoFocusAfter) {
        // Cross-sector launch: keep origin or jump smoothly into target sector's approach
        return;
      }
      // Direct gate breach or sector jump arrival
      const cur = getSave();
      const prevKeepsakes = new Set(cur.keepsakes);
      const nextSectors = cur.unlockedSectors.includes(targetDest.sector)
        ? cur.unlockedSectors
        : [...cur.unlockedSectors, targetDest.sector];
      const nextUnlockedAt = cur.unlockedAt[targetDest.id]
        ? cur.unlockedAt
        : { ...cur.unlockedAt, [targetDest.id]: Date.now() };
      const fi = parseFrontierIndex(targetDest.id);
      const nextFrontierCount = fi !== null ? Math.max(cur.frontierCount, fi) : cur.frontierCount;
      const nextKeepsakes = deriveKeepsakes(nextSectors, nextUnlockedAt, cur.keepsakes);
      newlyUnlockedKeepsake = nextKeepsakes.find((k) => !prevKeepsakes.has(k));

      updateSave({
        currentDestId: targetDest.id,
        plannedDestId: null,
        legFrac: 0,
        unlockedSectors: nextSectors,
        unlockedAt: nextUnlockedAt,
        frontierCount: nextFrontierCount,
        keepsakes: nextKeepsakes,
      });
      flushSave();
    }, Math.round(durMs * 0.56));

    this.warpEndTimer = window.setTimeout(() => {
      this.warpEndTimer = null;
      this.warping = false;
      this.warpDurMs = 0;
      const doneSector = this.warpTargetSector ?? targetDest.sector;
      const doneGate = this.warpGate ?? undefined;
      this.warpTargetSector = null;
      this.warpGate = null;
      this.publish();
      this.emit({
        type: "warpEnd",
        destId: targetDest.id,
        sector: doneSector,
        gate: doneGate,
        unlockedKeepsake: newlyUnlockedKeepsake,
      });

      if (opts?.autoFocusAfter) {
        this.launchFocusNow(false, opts.customFocusMin);
      }
    }, durMs);
  }

  /* ---------- 控制 ---------- */
  private launchFocusNow(auto = false, customFocusMin?: number) {
    const now = Date.now();
    const s = getSave();
    const targetDestId = resolveTargetDestId(
      s.currentDestId,
      s.plannedDestId,
      s.unlockedSectors,
      s.frontierCount
    );
    this.phase = "focus";
    this.durationMs =
      typeof customFocusMin === "number" && customFocusMin > 0
        ? DEBUG
          ? 10_000
          : customFocusMin * 60_000
        : this.focusMs();
    this.remainingMs = this.durationMs;
    this.endAt = now + this.durationMs;
    this.running = true;
    this.credited = 0;
    this.legStart = s.legFrac;
    this.autoPaused = false;
    this.lastPubSec = -1;
    this.lastPubLeg = -1;
    this.syncTimer();
    this.publish();
    this.emit({ type: "depart", auto, targetDestId });
  }

  startFocus(auto = false, customFocusMin?: number) {
    if (this.phase === "focus" || this.warping) return;
    const s = getSave();
    const origin = getDestination(s.currentDestId);
    const targetId = resolveTargetDestId(
      s.currentDestId,
      s.plannedDestId,
      s.unlockedSectors,
      s.frontierCount
    );
    const target = getDestination(targetId);

    // If launching across sectors, run the interactive warp-jump star-streak transition
    if (!auto && origin.sector !== target.sector && s.legFrac <= 0.001) {
      const reduced =
        typeof matchMedia !== "undefined" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches;
      const gate =
        origin.id === "pluto" && target.sector === "expanse"
          ? "heliopause"
          : origin.id === "exo_blackhole" && target.sector === "frontier"
            ? "horizon"
            : undefined;
      this.triggerWarp(target.id, {
        gate,
        autoFocusAfter: true,
        customFocusMin,
        reduced,
      });
      return;
    }

    this.launchFocusNow(auto, customFocusMin);
  }

  /** 手动切入短休计时（若有进行中的专注，先温和结算已航行进度） */
  startBreak(customBreakMin?: number) {
    if (this.warping) return;
    if (this.phase === "focus") {
      this.remainingMs = this.liveRemaining();
      this.credit();
      flushSave();
    }
    const now = Date.now();
    this.phase = "rest";
    this.durationMs =
      typeof customBreakMin === "number" && customBreakMin > 0
        ? DEBUG
          ? 5_000
          : customBreakMin * 60_000
        : this.restMs();
    this.remainingMs = this.durationMs;
    this.endAt = now + this.durationMs;
    this.credited = 0;
    this.running = true;
    this.autoPaused = false;
    this.lastPubSec = -1;
    this.lastPubLeg = -1;
    this.syncTimer();
    this.publish();
    this.emit({ type: "breakStart" });
  }

  pause(auto = false) {
    if (!this.running || this.phase === "idle" || this.warping) return;
    this.remainingMs = Math.max(0, this.endAt - Date.now());
    this.running = false;
    this.autoPaused = auto;
    this.syncTimer();
    if (this.phase === "focus") this.credit();
    flushSave();
    this.publish();
    this.emit({ type: "pause", auto });
  }

  resume() {
    if (this.running || this.phase === "idle" || this.warping) return;
    this.endAt = Date.now() + this.remainingMs;
    this.running = true;
    this.autoPaused = false;
    this.syncTimer();
    this.publish();
    this.emit({ type: "resume" });
  }

  toggle() {
    if (this.warping) return;
    if (this.phase === "idle") this.startFocus();
    else if (this.running) this.pause();
    else this.resume();
  }

  /** 温和地停下：已航行的部分全部保留 */
  stop(silent = false) {
    if (this.phase === "idle" || this.warping) return;
    const from = this.phase;
    if (from === "focus") {
      this.remainingMs = this.liveRemaining();
      this.credit();
      flushSave();
    }
    this.phase = "idle";
    this.running = false;
    this.durationMs = 0;
    this.remainingMs = 0;
    this.autoPaused = false;
    this.lastPubSec = -1;
    this.lastPubLeg = -1;
    this.syncTimer();
    this.publish();
    if (!silent) this.emit({ type: "stop", from });
  }

  skipRest() {
    if (this.phase !== "rest" || this.warping) return;
    this.emit({ type: "restEnd" });
    this.phase = "idle";
    this.startFocus(true);
  }

  private tick() {
    if (!this.running) return;
    const now = Date.now();
    this.remainingMs = Math.max(0, this.endAt - now);
    if (this.remainingMs <= 0) {
      this.complete();
      return;
    }
    if (this.phase === "focus" && now - this.lastCreditAt >= 5000) {
      this.lastCreditAt = now;
      this.credit();
    }
    const sec = Math.ceil(this.remainingMs / 1000);
    const leg = Math.round(
      (this.phase === "focus"
        ? this.legStart + (1 - this.legStart) * clamp01(1 - this.remainingMs / Math.max(1, this.durationMs))
        : getSave().legFrac) * 100
    );
    if (sec !== this.lastPubSec || leg !== this.lastPubLeg) {
      this.lastPubSec = sec;
      this.lastPubLeg = leg;
      this.publish();
    }
  }

  private complete() {
    if (this.phase === "focus") {
      this.remainingMs = 0;
      this.credit(true);
      const s = getSave();
      const targetId = resolveTargetDestId(
        s.currentDestId,
        s.plannedDestId,
        s.unlockedSectors,
        s.frontierCount
      );
      const targetDest = getDestination(targetId);
      const arrived = s.arrived + 1;
      const isNew = !s.unlockedAt[targetDest.id];
      const prevSessions = s.sessions;
      const nextSessions = prevSessions + 1;
      const unlockedConstellation = getNewlyUnlockedConstellation(prevSessions, nextSessions);
      const todayKey = dayKey();

      const nextUnlockedAt = isNew
        ? { ...s.unlockedAt, [targetDest.id]: Date.now() }
        : s.unlockedAt;
      const nextSectors = s.unlockedSectors.includes(targetDest.sector)
        ? s.unlockedSectors
        : [...s.unlockedSectors, targetDest.sector];
      const fi = parseFrontierIndex(targetDest.id);
      const nextFrontierCount = fi !== null ? Math.max(s.frontierCount, fi) : s.frontierCount;
      const prevKeepsakes = new Set(s.keepsakes);
      const nextKeepsakes = deriveKeepsakes(nextSectors, nextUnlockedAt, s.keepsakes);
      const unlockedKeepsake = nextKeepsakes.find((k) => !prevKeepsakes.has(k));

      const gateInfo = getSectorGateInfo(targetDest.id, nextSectors);

      updateSave((st) => ({
        arrived,
        currentDestId: targetDest.id,
        plannedDestId: null,
        unlockedSectors: nextSectors,
        frontierCount: nextFrontierCount,
        keepsakes: nextKeepsakes,
        legFrac: 0,
        sessions: st.sessions + 1,
        today: { ...st.today, sessions: st.today.sessions + 1 },
        focusHistory: {
          ...st.focusHistory,
          [todayKey]: (st.focusHistory[todayKey] ?? 0) + 1,
        },
        unlockedAt: nextUnlockedAt,
      }));
      flushSave();
      const now = Date.now();
      this.phase = "rest";
      this.durationMs = this.restMs();
      this.remainingMs = this.durationMs;
      this.endAt = now + this.durationMs;
      this.credited = 0;
      this.running = true;
      this.autoPaused = false;
      this.publish();
      this.emit({
        type: "arrive",
        destId: targetDest.id,
        isNew,
        newConstellationId: unlockedConstellation?.id,
        gateReady: gateInfo?.gate,
        unlockedKeepsake,
      });
    } else if (this.phase === "rest") {
      this.emit({ type: "restEnd" });
      this.phase = "idle";
      this.startFocus(true);
    }
  }
}

export const voyage = new Voyage();

export function useVoyage<T>(sel: (s: Snap) => T): T {
  return useSyncExternalStore(voyage.subscribe, () => sel(voyage.getSnap()));
}

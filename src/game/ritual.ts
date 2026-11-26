export type RitualPhaseId = "prep" | "morning" | "deep" | "reset" | "afternoon" | "review";

export const RITUAL_PHASES: readonly RitualPhaseId[] = [
  "prep",
  "morning",
  "deep",
  "reset",
  "afternoon",
  "review",
] as const;

export interface DeepRound {
  id: string;
  commitment: string;
  degraded: string;
  done: boolean;
}

export interface DailyPlan {
  prep: {
    firstTask: string;
    ifThen: string;
    mantra: string;
    deskReady: boolean;
    distractionLocked: boolean;
  };
  morning: {
    outOfBed: boolean;
    lightAndWater: boolean;
    lightMove: boolean;
    noFeed: boolean;
    mit: string;
    mitLocked: boolean;
  };
  deep: {
    outputFirst: boolean;
    rounds: DeepRound[];
    activeRoundIdx: number;
  };
  reset: {
    lightExercise: boolean;
    cleanMeal: boolean;
    morningDone: string;
    afternoonOne: string;
    resumeAt: string;
  };
  afternoon: {
    stayOnTrack: boolean;
    shippedVersion: boolean;
    anchorNext: string;
    anchorWhere: string;
    anchorTime: string;
  };
  review: {
    bestAction: string;
    biggestFriction: string;
    howHandled: string;
    keepTomorrow: string;
    dropTomorrow: string;
    sealed: boolean;
  };
  emergency: {
    active: boolean;
    tenMinCut: boolean;
    microDeliverable: string;
    microDone: boolean;
    tomorrowAnchor: string;
    anchorDone: boolean;
  };
}

export function emptyDailyPlan(): DailyPlan {
  return {
    prep: {
      firstTask: "",
      ifThen: "",
      mantra: "",
      deskReady: false,
      distractionLocked: false,
    },
    morning: {
      outOfBed: false,
      lightAndWater: false,
      lightMove: false,
      noFeed: false,
      mit: "",
      mitLocked: false,
    },
    deep: {
      outputFirst: false,
      rounds: [
        { id: "r1", commitment: "", degraded: "", done: false },
        { id: "r2", commitment: "", degraded: "", done: false },
        { id: "r3", commitment: "", degraded: "", done: false },
      ],
      activeRoundIdx: 0,
    },
    reset: {
      lightExercise: false,
      cleanMeal: false,
      morningDone: "",
      afternoonOne: "",
      resumeAt: "",
    },
    afternoon: {
      stayOnTrack: false,
      shippedVersion: false,
      anchorNext: "",
      anchorWhere: "",
      anchorTime: "",
    },
    review: {
      bestAction: "",
      biggestFriction: "",
      howHandled: "",
      keepTomorrow: "",
      dropTomorrow: "",
      sealed: false,
    },
    emergency: {
      active: false,
      tenMinCut: false,
      microDeliverable: "",
      microDone: false,
      tomorrowAnchor: "",
      anchorDone: false,
    },
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const bool = (v: unknown) => Boolean(v);

export function sanitizeDailyPlan(raw: unknown): DailyPlan {
  const base = emptyDailyPlan();
  if (!raw || typeof raw !== "object") return base;
  const p = raw as Partial<DailyPlan>;
  const prep = (p.prep ?? {}) as Partial<DailyPlan["prep"]>;
  const morning = (p.morning ?? {}) as Partial<DailyPlan["morning"]>;
  const deep = (p.deep ?? {}) as Partial<DailyPlan["deep"]>;
  const reset = (p.reset ?? {}) as Partial<DailyPlan["reset"]>;
  const afternoon = (p.afternoon ?? {}) as Partial<DailyPlan["afternoon"]>;
  const review = (p.review ?? {}) as Partial<DailyPlan["review"]>;
  const emergency = (p.emergency ?? {}) as Partial<DailyPlan["emergency"]>;

  const rawRounds = Array.isArray(deep.rounds) && deep.rounds.length > 0 ? deep.rounds : base.deep.rounds;
  const rounds: DeepRound[] = rawRounds.slice(0, 6).map((r, i) => ({
    id: typeof r?.id === "string" && r.id ? r.id : `r${i + 1}`,
    commitment: str(r?.commitment),
    degraded: str(r?.degraded),
    done: bool(r?.done),
  }));
  const activeIdx =
    typeof deep.activeRoundIdx === "number" && Number.isFinite(deep.activeRoundIdx)
      ? Math.min(rounds.length - 1, Math.max(0, Math.round(deep.activeRoundIdx)))
      : 0;

  return {
    prep: {
      firstTask: str(prep.firstTask),
      ifThen: str(prep.ifThen),
      mantra: str(prep.mantra),
      deskReady: bool(prep.deskReady),
      distractionLocked: bool(prep.distractionLocked),
    },
    morning: {
      outOfBed: bool(morning.outOfBed),
      lightAndWater: bool(morning.lightAndWater),
      lightMove: bool(morning.lightMove),
      noFeed: bool(morning.noFeed),
      mit: str(morning.mit),
      mitLocked: bool(morning.mitLocked),
    },
    deep: {
      outputFirst: bool(deep.outputFirst),
      rounds,
      activeRoundIdx: activeIdx,
    },
    reset: {
      lightExercise: bool(reset.lightExercise),
      cleanMeal: bool(reset.cleanMeal),
      morningDone: str(reset.morningDone),
      afternoonOne: str(reset.afternoonOne),
      resumeAt: str(reset.resumeAt),
    },
    afternoon: {
      stayOnTrack: bool(afternoon.stayOnTrack),
      shippedVersion: bool(afternoon.shippedVersion),
      anchorNext: str(afternoon.anchorNext),
      anchorWhere: str(afternoon.anchorWhere),
      anchorTime: str(afternoon.anchorTime),
    },
    review: {
      bestAction: str(review.bestAction),
      biggestFriction: str(review.biggestFriction),
      howHandled: str(review.howHandled),
      keepTomorrow: str(review.keepTomorrow),
      dropTomorrow: str(review.dropTomorrow),
      sealed: bool(review.sealed),
    },
    emergency: {
      active: bool(emergency.active),
      tenMinCut: bool(emergency.tenMinCut),
      microDeliverable: str(emergency.microDeliverable),
      microDone: bool(emergency.microDone),
      tomorrowAnchor: str(emergency.tomorrowAnchor),
      anchorDone: bool(emergency.anchorDone),
    },
  };
}

/** 按当前时间推断所处阶段：主动开局至 09:30，上午深度执行 09:30–12:00 */
export function getCurrentPhase(now = new Date()): RitualPhaseId {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins >= 5 * 60 && mins < 9 * 60 + 30) return "morning";
  if (mins >= 9 * 60 + 30 && mins < 12 * 60) return "deep";
  if (mins >= 12 * 60 && mins < 14 * 60) return "reset";
  if (mins >= 14 * 60 && mins < 19 * 60) return "afternoon";
  if (mins >= 19 * 60 && mins < 21 * 60) return "review";
  return "prep";
}

/** 计算当前时间在每日规程阶段窗口内的剩余分钟数与进度（纯 O(1) 算术） */
export function getPhaseTimeInfo(
  hour: number,
  minute: number,
  phase: RitualPhaseId
): { remainMin: number; totalMin: number; frac: number } {
  const mins = hour * 60 + minute;
  let start = 0;
  let end = 0;
  switch (phase) {
    case "morning":
      start = 5 * 60;
      end = 9 * 60 + 30;
      break;
    case "deep":
      start = 9 * 60 + 30;
      end = 12 * 60;
      break;
    case "reset":
      start = 12 * 60;
      end = 14 * 60;
      break;
    case "afternoon":
      start = 14 * 60;
      end = 19 * 60;
      break;
    case "review":
      start = 19 * 60;
      end = 21 * 60;
      break;
    case "prep": {
      if (mins >= 21 * 60) {
        start = 21 * 60;
        end = 24 * 60;
      } else {
        start = 0;
        end = 5 * 60;
      }
      break;
    }
  }
  const totalMin = Math.max(1, end - start);
  const clamped = Math.min(end, Math.max(start, mins));
  const remainMin = Math.max(0, end - clamped);
  const frac = Math.min(1, Math.max(0, (clamped - start) / totalMin));
  return { remainMin, totalMin, frac };
}

export interface ClockSnap {
  todayKey: string;
  phase: RitualPhaseId;
  hour: number;
  minute: number;
}

const clockSubs = new Set<() => void>();
let clockTimer: number | undefined;
let clockSnap: ClockSnap = makeClockSnap();

function makeClockSnap(now = new Date()): ClockSnap {
  return {
    todayKey: `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`,
    phase: getCurrentPhase(now),
    hour: now.getHours(),
    minute: now.getMinutes(),
  };
}

function subscribeClock(fn: () => void) {
  clockSubs.add(fn);
  if (typeof window !== "undefined" && clockTimer === undefined) {
    clockTimer = window.setInterval(() => {
      const next = makeClockSnap();
      if (
        next.todayKey !== clockSnap.todayKey ||
        next.phase !== clockSnap.phase ||
        next.hour !== clockSnap.hour ||
        next.minute !== clockSnap.minute
      ) {
        clockSnap = next;
        clockSubs.forEach((f) => f());
      }
    }, 30_000);
  }
  return () => {
    clockSubs.delete(fn);
    if (clockSubs.size === 0 && clockTimer !== undefined) {
      window.clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

export function getClockSnap(): ClockSnap {
  return clockSnap;
}

export { subscribeClock };

export function shiftDayKey(offsetDays: number, base = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function formatShortDate(offsetDays: number, lang: "en" | "zh", base = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return lang === "en" ? `${m}/${day}` : `${m}月${day}日`;
}

export interface PhaseProgress {
  done: number;
  total: number;
  complete: boolean;
}

export function getPhaseProgress(plan: DailyPlan, phase: RitualPhaseId): PhaseProgress {
  const has = (s: string) => s.trim().length > 0;
  switch (phase) {
    case "prep": {
      const checks = [
        has(plan.prep.firstTask),
        plan.prep.deskReady,
        plan.prep.distractionLocked,
        has(plan.prep.ifThen),
        has(plan.prep.mantra),
      ];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, complete: done === checks.length };
    }
    case "morning": {
      const checks = [
        plan.morning.outOfBed,
        plan.morning.lightAndWater,
        plan.morning.lightMove,
        plan.morning.noFeed,
        plan.morning.mitLocked && has(plan.morning.mit),
      ];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, complete: done === checks.length };
    }
    case "deep": {
      const doneRounds = plan.deep.rounds.filter((r) => r.done).length;
      const done = (plan.deep.outputFirst ? 1 : 0) + doneRounds;
      const total = 1 + plan.deep.rounds.length;
      return { done, total, complete: done === total };
    }
    case "reset": {
      const checks = [
        plan.reset.lightExercise,
        plan.reset.cleanMeal,
        has(plan.reset.morningDone),
        has(plan.reset.afternoonOne),
        has(plan.reset.resumeAt),
      ];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, complete: done === checks.length };
    }
    case "afternoon": {
      const hasAnchor = has(plan.afternoon.anchorNext) || has(plan.afternoon.anchorWhere) || has(plan.afternoon.anchorTime);
      const checks = [plan.afternoon.stayOnTrack, plan.afternoon.shippedVersion, hasAnchor];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, complete: done === checks.length };
    }
    case "review": {
      const lines = [
        has(plan.review.bestAction),
        has(plan.review.biggestFriction),
        has(plan.review.howHandled),
        has(plan.review.keepTomorrow),
        has(plan.review.dropTomorrow),
      ];
      const done = lines.filter(Boolean).length + (plan.review.sealed ? 1 : 0);
      return { done, total: 6, complete: plan.review.sealed };
    }
  }
}

export function getTotalProgress(plan: DailyPlan): { done: number; total: number } {
  if (plan.emergency.active) {
    const done =
      (plan.emergency.tenMinCut ? 1 : 0) +
      (plan.emergency.microDone ? 1 : 0) +
      (plan.emergency.anchorDone ? 1 : 0);
    return { done, total: 3 };
  }
  return RITUAL_PHASES.reduce(
    (acc, ph) => {
      const p = getPhaseProgress(plan, ph);
      return { done: acc.done + p.done, total: acc.total + p.total };
    },
    { done: 0, total: 0 }
  );
}

export type ContinuityKind = "complete" | "rescue" | "partial" | "empty";

export function getDayContinuity(plan: DailyPlan | undefined): ContinuityKind {
  if (!plan) return "empty";
  if (plan.emergency.active) {
    if (plan.emergency.microDone || plan.emergency.anchorDone) return "rescue";
    if (plan.emergency.tenMinCut || plan.emergency.microDeliverable.trim() || plan.emergency.tomorrowAnchor.trim()) {
      return "partial";
    }
  }
  const completedPhases = RITUAL_PHASES.filter((ph) => getPhaseProgress(plan, ph).complete).length;
  const total = getTotalProgress(plan);
  if (plan.review.sealed || completedPhases >= 4 || total.done >= 12) return "complete";
  if (total.done > 0) return "partial";
  return "empty";
}

/** 提炼当前显示在舷窗 HUD 上的核心锚点文案 */
export function getHudAnchor(
  plan: DailyPlan,
  currentPhase: RitualPhaseId
): { kind: "emergency" | "degraded" | "round" | "mit" | "prep"; text: string } | null {
  if (plan.emergency.active) {
    const t = plan.emergency.microDeliverable.trim();
    return { kind: "emergency", text: t };
  }
  if (currentPhase === "deep") {
    const active = plan.deep.rounds[plan.deep.activeRoundIdx] ?? plan.deep.rounds[0];
    if (active?.degraded.trim()) return { kind: "degraded", text: active.degraded.trim() };
    if (active?.commitment.trim()) return { kind: "round", text: active.commitment.trim() };
  }
  if (plan.morning.mit.trim()) {
    return { kind: "mit", text: plan.morning.mit.trim() };
  }
  if (plan.prep.firstTask.trim()) {
    return { kind: "prep", text: plan.prep.firstTask.trim() };
  }
  return null;
}

/** 将下午锚点合成为一句话，方便一键同步到明日「前夜清障」 */
export function formatAfternoonAnchor(a: DailyPlan["afternoon"], lang: "en" | "zh"): string {
  const parts: string[] = [];
  if (a.anchorTime.trim()) parts.push(lang === "en" ? `At ${a.anchorTime.trim()}` : `明天 ${a.anchorTime.trim()}`);
  if (a.anchorNext.trim()) parts.push(a.anchorNext.trim());
  if (a.anchorWhere.trim()) parts.push(lang === "en" ? `(${a.anchorWhere.trim()})` : `（位置：${a.anchorWhere.trim()}）`);
  return parts.join(lang === "en" ? " · " : "，");
}

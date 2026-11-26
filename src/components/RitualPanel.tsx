import { useState, useSyncExternalStore, type ReactNode } from "react";
import { audio } from "../audio/engine";
import {
  emptyDailyPlan,
  formatAfternoonAnchor,
  formatShortDate,
  getClockSnap,
  getPhaseProgress,
  getTotalProgress,
  RITUAL_PHASES,
  shiftDayKey,
  subscribeClock,
  type DailyPlan,
  type DeepRound,
  type RitualPhaseId,
} from "../game/ritual";
import { updateDailyPlan, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { fmtDurationLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";
import { Burst, Drawer } from "./Panels";

interface RitualPanelProps {
  onClose: () => void;
  onWhisper: (text: string) => void;
  onSealReward?: () => void;
}

/* ================= 星辰微图标 ================= */

function PhaseIcon({ phase, className = "h-4 w-4" }: { phase: RitualPhaseId; className?: string }) {
  const common = {
    viewBox: "0 0 24 24",
    className,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (phase) {
    case "prep":
      return (
        <svg {...common}>
          <path d="M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z" />
          <path d="M17 5v3M15.5 6.5h3" />
        </svg>
      );
    case "morning":
      return (
        <svg {...common}>
          <path d="M4 17h16" />
          <path d="M7.5 17a4.5 4.5 0 019 0" />
          <path d="M12 6v3M6.5 9.5l2 2M17.5 9.5l-2 2" />
        </svg>
      );
    case "deep":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
        </svg>
      );
    case "reset":
      return (
        <svg {...common}>
          <path d="M4 10c2-2 4-2 6 0s4 2 6 0 4-2 4 0" />
          <path d="M4 15c2-2 4-2 6 0s4 2 6 0 4-2 4 0" />
        </svg>
      );
    case "afternoon":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7.5" strokeDasharray="2.5 3" />
          <path d="M8 14l8-4-3 7-1.5-2.8L8 14z" />
        </svg>
      );
    case "review":
      return (
        <svg {...common}>
          <path d="M12 4l2.2 5.4L20 12l-5.8 2.6L12 20l-2.2-5.4L4 12l5.8-2.6L12 4z" />
        </svg>
      );
  }
}

/* ================= 24h 轨道天象仪（星轨导航） ================= */

const DIAL_NODES: Record<RitualPhaseId, { x: number; y: number }> = {
  prep: { x: 34, y: 74 },
  morning: { x: 88, y: 46 },
  deep: { x: 150, y: 28 },
  reset: { x: 210, y: 28 },
  afternoon: { x: 272, y: 46 },
  review: { x: 326, y: 74 },
};

const DIAL_STARS = [
  [22, 18, 0.7, 0.4],
  [54, 14, 0.5, 0.3],
  [112, 16, 0.8, 0.55],
  [180, 12, 0.65, 0.45],
  [244, 15, 0.75, 0.5],
  [302, 18, 0.55, 0.35],
  [342, 26, 0.7, 0.4],
  [66, 68, 0.5, 0.25],
  [136, 62, 0.55, 0.3],
  [226, 60, 0.6, 0.28],
  [292, 70, 0.5, 0.25],
] as const;

function OrbitalDial({
  plan,
  selected,
  livePhase,
  isToday,
  isTomorrowPast21,
  onSelect,
  lang,
}: {
  plan: DailyPlan;
  selected: RitualPhaseId;
  livePhase: RitualPhaseId;
  isToday: boolean;
  isTomorrowPast21: boolean;
  onSelect: (ph: RitualPhaseId) => void;
  lang: "en" | "zh";
}) {
  const r = getRitualUI(lang);
  const totalProg = getTotalProgress(plan);
  const pct = totalProg.total > 0 ? Math.round((totalProg.done / totalProg.total) * 100) : 0;

  return (
    <div className="relative mb-3.5 overflow-hidden rounded-xl border border-[#d8b27f]/18 bg-[#090c12]/80 px-2 pb-2 pt-1.5 shadow-[inset_0_1px_0_rgba(255,224,180,0.06)]">
      {/* 四角黄铜刻度线 */}
      <span className="pointer-events-none absolute left-1.5 top-1.5 h-2 w-2 border-l border-t border-[#d8b27f]/35" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 h-2 w-2 border-r border-t border-[#d8b27f]/35" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-2 w-2 border-b border-l border-[#d8b27f]/35" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-2 w-2 border-b border-r border-[#d8b27f]/35" />

      <svg viewBox="0 0 360 102" className="block w-full select-none" role="tablist" aria-label={r.drawerTitle}>
        <defs>
          <radialGradient id="dialNeb" cx="50%" cy="15%" r="72%">
            <stop offset="0%" stopColor="#d8b27f" stopOpacity="0.11" />
            <stop offset="58%" stopColor="#5c82a3" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#090c12" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nodeGlow">
            <stop offset="0%" stopColor="#f2d59f" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#f2d59f" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nowGlow">
            <stop offset="0%" stopColor="#8fb0c9" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#8fb0c9" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="360" height="102" fill="url(#dialNeb)" />

        {/* 微星背景 */}
        {DIAL_STARS.map(([x, y, rad, op], i) => (
          <circle key={i} cx={x} cy={y} r={rad} fill="#dce8ff" opacity={op} />
        ))}

        {/* 地平线参考细线 */}
        <line x1="16" y1="74" x2="344" y2="74" stroke="rgba(216,178,127,0.12)" strokeWidth="0.7" strokeDasharray="2 4" />

        {/* 24h 轨道弧线 */}
        <path
          d="M 34 74 Q 180 -6 326 74"
          fill="none"
          stroke="rgba(216,178,127,0.22)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* 已点亮段连线 */}
        {RITUAL_PHASES.slice(0, -1).map((ph, i) => {
          const nextPh = RITUAL_PHASES[i + 1];
          const doneA = getPhaseProgress(plan, ph).done > 0;
          const doneB = getPhaseProgress(plan, nextPh).done > 0;
          if (!doneA || !doneB) return null;
          const a = DIAL_NODES[ph];
          const b = DIAL_NODES[nextPh];
          return (
            <line
              key={ph}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="rgba(232,198,139,0.45)"
              strokeWidth="1.2"
            />
          );
        })}

        {/* 6 个可点击星轨节点 */}
        {RITUAL_PHASES.map((ph) => {
          const pos = DIAL_NODES[ph];
          const prog = getPhaseProgress(plan, ph);
          const isSel = selected === ph;
          const isLive = (isToday && livePhase === ph) || (isTomorrowPast21 && ph === "prep");
          const meta = r.phases[ph];

          return (
            <g
              key={ph}
              role="tab"
              aria-selected={isSel}
              aria-label={`${meta.title} (${prog.done}/${prog.total})`}
              tabIndex={0}
              onClick={() => onSelect(ph)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(ph);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <circle cx={pos.x} cy={pos.y} r="17" fill="transparent" />

              {/* 光晕 */}
              {prog.complete && <circle cx={pos.x} cy={pos.y} r="13" fill="url(#nodeGlow)" />}
              {isLive && !prog.complete && <circle cx={pos.x} cy={pos.y} r="13" fill="url(#nowGlow)" className="led" />}

              {/* 选中黄铜外环 */}
              {isSel && (
                <>
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="11.5"
                    fill="none"
                    stroke="#e5c796"
                    strokeWidth="0.95"
                    strokeDasharray="2.2 2"
                  />
                  <line
                    x1={pos.x}
                    y1={pos.y + 12.5}
                    x2={pos.x}
                    y2="98"
                    stroke="rgba(229,199,150,0.32)"
                    strokeWidth="0.8"
                  />
                </>
              )}

              {/* 节点主体 */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={isSel ? 7.2 : 6}
                fill={
                  prog.complete
                    ? "#e8c68b"
                    : isSel
                      ? "#1e242f"
                      : isLive
                        ? "#162433"
                        : "#11161f"
                }
                stroke={
                  prog.complete
                    ? "#f5dfb5"
                    : isSel
                      ? "#e5c796"
                      : isLive
                        ? "#8fb0c9"
                        : "rgba(255,255,255,0.22)"
                }
                strokeWidth={isSel ? "1.3" : "1"}
              />

              {/* 节点中心符文：完成为四角星，否则为序号 */}
              {prog.complete ? (
                <path
                  d={`M${pos.x} ${pos.y - 3.4} L${pos.x + 1.1} ${pos.y - 1.1} L${pos.x + 3.4} ${pos.y} L${pos.x + 1.1} ${pos.y + 1.1} L${pos.x} ${pos.y + 3.4} L${pos.x - 1.1} ${pos.y + 1.1} L${pos.x - 3.4} ${pos.y} L${pos.x - 1.1} ${pos.y - 1.1} Z`}
                  fill="#181410"
                />
              ) : (
                <text
                  x={pos.x}
                  y={pos.y + 2.7}
                  textAnchor="middle"
                  fontSize="7.4"
                  fill={isSel ? "#f0d8af" : isLive ? "#b8d7ee" : "#7e8d9c"}
                  fontWeight={isSel ? "600" : "400"}
                >
                  {meta.num}
                </text>
              )}

              {/* 底部短进度标签 */}
              <text
                x={pos.x}
                y={pos.y + 18.5}
                textAnchor="middle"
                fontSize="7.5"
                fill={isSel ? "#dfc292" : prog.complete ? "#bfa274" : "#5e6d7a"}
              >
                {prog.done}/{prog.total}
              </text>
            </g>
          );
        })}
      </svg>

      {/* 星轨底部细进度条 */}
      <div className="mt-0.5 flex items-center gap-2 px-2">
        <div className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#b9935f] via-[#e2c28e] to-[#f3dcb0] transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="tabular-nums text-[10px] tracking-[0.12em] text-[#9b8a72]">
          {totalProg.done}/{totalProg.total} · {pct}%
        </span>
      </div>
    </div>
  );
}

/* ================= 星辰勾选行 & 手写横栏 ================= */

function StarCheckRow({
  checked,
  label,
  burstKey,
  onToggle,
  accent = "gold",
  trailing,
}: {
  checked: boolean;
  label: string;
  burstKey?: number;
  onToggle: () => void;
  accent?: "gold" | "blue";
  trailing?: ReactNode;
}) {
  const onColor = accent === "blue" ? "border-[#9bc5e0]/70 bg-[#8fb0c9]/20" : "border-[#e2c28f]/70 bg-[#d8b27f]/18";
  const starColor = accent === "blue" ? "#c2e2f7" : "#f5ddb0";

  return (
    <div className="group flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-white/[0.025]">
      <button
        type="button"
        onClick={onToggle}
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        className={`relative mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition ${
          checked ? onColor : "border-[#d8b27f]/25 bg-black/20 hover:border-[#d8b27f]/55"
        }`}
      >
        {checked && (
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 drop-shadow-[0_0_4px_rgba(245,221,176,0.7)]">
            <path d="M6 1 L7.3 4.7 L11 6 L7.3 7.3 L6 11 L4.7 7.3 L1 6 L4.7 4.7 Z" fill={starColor} />
          </svg>
        )}
        {burstKey ? <Burst /> : null}
      </button>
      <button
        type="button"
        onClick={onToggle}
        className={`min-w-0 flex-1 text-left text-[12.5px] leading-relaxed transition ${
          checked ? "text-[#706a61] line-through decoration-[#d8b27f]/30" : "text-[#d5cec2]"
        }`}
      >
        {label}
      </button>
      {trailing}
    </div>
  );
}

function JournalField({
  label,
  value,
  placeholder,
  maxLength = 120,
  onChange,
  action,
}: {
  label: string;
  value: string;
  placeholder: string;
  maxLength?: number;
  onChange: (v: string) => void;
  action?: ReactNode;
}) {
  return (
    <label className="block space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] tracking-[0.06em] text-[#a39580]">{label}</span>
        {action}
      </div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="journal-input"
      />
    </label>
  );
}

/* ================= 晚间封存邮戳 ================= */

function SealStamp({ top, sub, dateStr }: { top: string; sub: string; dateStr: string }) {
  return (
    <div className="journal-stamp pointer-events-none select-none">
      <svg viewBox="0 0 112 112" className="h-[82px] w-[82px] drop-shadow-[0_0_10px_rgba(216,178,127,0.22)]">
        <circle cx="56" cy="56" r="50" fill="rgba(216,178,127,0.06)" stroke="#d8b27f" strokeWidth="1.4" opacity="0.82" />
        <circle cx="56" cy="56" r="44" fill="none" stroke="#d8b27f" strokeWidth="0.7" strokeDasharray="2.5 2.5" opacity="0.65" />
        <path d="M56 19 L57.8 24.2 L63 26 L57.8 27.8 L56 33 L54.2 27.8 L49 26 L54.2 24.2 Z" fill="#e6c896" opacity="0.9" />
        <line x1="24" y1="43" x2="88" y2="43" stroke="#d8b27f" strokeWidth="0.6" opacity="0.45" />
        <text x="56" y="57" textAnchor="middle" fontSize="10.5" fontWeight="600" letterSpacing="1.6" fill="#edd3a4">
          {top}
        </text>
        <text x="56" y="70" textAnchor="middle" fontSize="7.4" letterSpacing="1" fill="#c7ab7c">
          {dateStr}
        </text>
        <line x1="24" y1="77" x2="88" y2="77" stroke="#d8b27f" strokeWidth="0.6" opacity="0.45" />
        <text x="56" y="88" textAnchor="middle" fontSize="6.4" letterSpacing="1.1" fill="#ad9267">
          {sub}
        </text>
      </svg>
    </div>
  );
}

/* ================= 主手账抽屉 ================= */

const brassPill =
  "rounded-full border border-[#d8b27f]/25 bg-[#d8b27f]/[0.07] px-3 py-1 text-[11px] tracking-[0.06em] text-[#dfc498] transition hover:border-[#d8b27f]/45 hover:bg-[#d8b27f]/[0.15] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60";

const bluePill =
  "rounded-full border border-[#8fb0c9]/35 bg-[#8fb0c9]/[0.1] px-3 py-1 text-[11px] tracking-[0.06em] text-[#cbe2f3] transition hover:border-[#8fb0c9]/55 hover:bg-[#8fb0c9]/[0.2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60";

export function RitualPanel({ onClose, onWhisper, onSealReward }: RitualPanelProps) {
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const todayStats = useSave((s) => s.today);
  const voyagePhase = useVoyage((s) => s.phase);
  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const r = getRitualUI(lang);

  const [dayOffset, setDayOffset] = useState<-1 | 0 | 1>(0);
  const [activePhase, setActivePhase] = useState<RitualPhaseId>(() => {
    const ph = clock.phase;
    return ph === "prep" ? "review" : ph;
  });
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [degradeOpen, setDegradeOpen] = useState<Record<string, boolean>>({});
  const [syncedFlag, setSyncedFlag] = useState(false);

  const nowPhase = clock.phase;
  const activeKey = shiftDayKey(dayOffset);
  const tomorrowKey = shiftDayKey(dayOffset + 1);
  const plan: DailyPlan = dailyPlans[activeKey] ?? emptyDailyPlan();
  const isToday = dayOffset === 0;
  const isPast21 = clock.hour >= 21;

  const patch = (updater: (cur: DailyPlan) => DailyPlan) => {
    updateDailyPlan(activeKey, updater);
  };

  const triggerBurst = (id: string, sound: "check" | "seal" = "check") => {
    audio.poke(sound);
    setBursts((b) => ({ ...b, [id]: Date.now() }));
    window.setTimeout(() => {
      setBursts((b) => {
        const next = { ...b };
        delete next[id];
        return next;
      });
    }, 1400);
  };

  const toggleCheck = (id: string, currentlyChecked: boolean, updater: (cur: DailyPlan) => DailyPlan) => {
    if (!currentlyChecked) triggerBurst(id, "check");
    patch(updater);
  };

  const selectPhase = (ph: RitualPhaseId) => {
    if (ph === activePhase) return;
    audio.poke("journal");
    setActivePhase(ph);
  };

  const switchDay = (next: -1 | 0 | 1, focusPhase?: RitualPhaseId) => {
    audio.poke("journal");
    setDayOffset(next);
    setSyncedFlag(false);
    if (focusPhase) {
      setActivePhase(focusPhase);
    } else if (next === 1) {
      setActivePhase("prep");
    } else if (next === -1) {
      setActivePhase("review");
    } else {
      setActivePhase(clock.phase === "prep" ? "review" : clock.phase);
    }
  };

  const syncAnchorToTomorrow = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    updateDailyPlan(tomorrowKey, (tm) => ({
      ...tm,
      prep: { ...tm.prep, firstTask: trimmed },
    }));
    audio.poke("check");
    setSyncedFlag(true);
    onWhisper(r.syncTomorrowWhisper);
  };

  const launchRescue10 = () => {
    patch((cur) => ({
      ...cur,
      emergency: { ...cur.emergency, tenMinCut: true },
    }));
    if (voyagePhase === "idle") {
      voyage.startFocus(false, 10);
    } else if (voyagePhase === "rest") {
      voyage.stop();
      voyage.startFocus(false, 10);
    }
    onWhisper(r.rescueLaunchWhisper);
  };

  const launchNormalLeg = () => {
    if (voyagePhase === "idle") voyage.startFocus(false);
    else if (voyagePhase === "rest") voyage.skipRest();
  };

  const autoFillMorningDone = () => {
    const doneRounds = plan.deep.rounds
      .filter((rd) => rd.done && (rd.commitment.trim() || rd.degraded.trim()))
      .map((rd) => rd.degraded.trim() || rd.commitment.trim());
    const fallback = plan.morning.mit.trim();
    const summary = doneRounds.length > 0 ? doneRounds.join(lang === "en" ? "; " : "；") : fallback;
    if (!summary) return;
    patch((cur) => ({
      ...cur,
      reset: {
        ...cur.reset,
        morningDone: summary,
        afternoonOne: cur.reset.afternoonOne || cur.morning.mit,
      },
    }));
  };

  const updateRound = (idx: number, fn: (rd: DeepRound) => DeepRound) => {
    patch((cur) => ({
      ...cur,
      deep: {
        ...cur.deep,
        rounds: cur.deep.rounds.map((rd, i) => (i === idx ? fn(rd) : rd)),
      },
    }));
  };

  const addRound = () => {
    if (plan.deep.rounds.length >= 6) return;
    patch((cur) => ({
      ...cur,
      deep: {
        ...cur.deep,
        rounds: [
          ...cur.deep.rounds,
          { id: `r${Date.now().toString(36)}`, commitment: "", degraded: "", done: false },
        ],
      },
    }));
  };

  const removeRound = (idx: number) => {
    if (plan.deep.rounds.length <= 1) return;
    patch((cur) => {
      const nextRounds = cur.deep.rounds.filter((_, i) => i !== idx);
      return {
        ...cur,
        deep: {
          ...cur.deep,
          rounds: nextRounds,
          activeRoundIdx: Math.min(cur.deep.activeRoundIdx, nextRounds.length - 1),
        },
      };
    });
  };

  const toggleSeal = () => {
    const next = !plan.review.sealed;
    if (next) {
      triggerBurst("review-seal", "seal");
      onWhisper(r.sealWhisper);
      onSealReward?.();
    }
    patch((cur) => ({
      ...cur,
      review: { ...cur.review, sealed: next },
    }));
  };

  const phaseIdx = RITUAL_PHASES.indexOf(activePhase);
  const activeMeta = r.phases[activePhase];
  const activeProg = getPhaseProgress(plan, activePhase);
  const isCurrentActive =
    (isToday && nowPhase === activePhase) || (dayOffset === 1 && activePhase === "prep" && isPast21);

  return (
    <Drawer title={r.drawerTitle} wide journal onClose={onClose}>
      {/* 手账眉标 + 备用航道开关 */}
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#d8b27f]/12 pb-2">
        <div className="flex items-center gap-2">
          <span className="text-[9.5px] tracking-[0.22em] text-[#9a886f]">{r.logSerial}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !plan.emergency.active;
            audio.poke("journal");
            patch((cur) => ({ ...cur, emergency: { ...cur.emergency, active: next } }));
          }}
          aria-pressed={plan.emergency.active}
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] tracking-[0.06em] transition ${
            plan.emergency.active
              ? "border-[#8fb0c9]/55 bg-[#8fb0c9]/18 text-[#d4eafb]"
              : "border-[#d8b27f]/20 bg-white/[0.02] text-[#9b8d7a] hover:border-[#8fb0c9]/40 hover:text-[#c7dff0]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              plan.emergency.active ? "bg-[#9bc5e0] shadow-[0_0_6px_#9bc5e0]" : "bg-[#6c7985]"
            }`}
          />
          <span>{plan.emergency.active ? r.emergencyBtnActive : r.emergencyBtn}</span>
        </button>
      </div>

      {/* 黄铜书签式日期索引 */}
      <div className="mb-3 flex items-center justify-between border-b border-white/[0.06]">
        {([-1, 0, 1] as const).map((offset) => {
          const active = dayOffset === offset;
          const label = offset === -1 ? r.dayYesterday : offset === 0 ? r.dayToday : r.dayTomorrow;
          return (
            <button
              key={offset}
              type="button"
              onClick={() => switchDay(offset)}
              aria-pressed={active}
              className={`relative flex-1 pb-2 pt-0.5 text-center text-[11.5px] transition ${
                active ? "text-[#edd4aa]" : "text-[#788592] hover:text-[#b7c2cd]"
              }`}
            >
              <span className="tracking-[0.06em]">{label}</span>
              <span className="ml-1 text-[10px] tabular-nums opacity-60">{formatShortDate(offset, lang)}</span>
              {active && (
                <span className="absolute inset-x-4 bottom-0 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-[#e2c28e] to-transparent" />
              )}
            </button>
          );
        })}
      </div>

      {/* ===== 失控日急救模式（备用航道遥测卡） ===== */}
      {plan.emergency.active ? (
        <div className="journal-page-in relative space-y-4 overflow-hidden rounded-xl border border-[#8fb0c9]/30 bg-gradient-to-b from-[#0d1924]/90 to-[#091119]/95 p-4 shadow-[inset_0_1px_0_rgba(155,197,224,0.12)]">
          <span className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 border-l border-t border-[#8fb0c9]/45" />
          <span className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 border-r border-t border-[#8fb0c9]/45" />

          <div className="flex items-start gap-2.5">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#9bc5e0] shadow-[0_0_10px_#9bc5e0] led" />
            <div>
              <div className="text-[13px] font-medium tracking-[0.1em] text-[#d5eaf9]">{r.emergencyBannerTitle}</div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#88a4b8]">{r.emergencyBannerSub}</p>
            </div>
          </div>

          <div className="space-y-3.5 border-t border-[#8fb0c9]/15 pt-3">
            <StarCheckRow
              accent="blue"
              checked={plan.emergency.tenMinCut}
              label={r.emergencyStep1}
              burstKey={bursts["em-1"]}
              onToggle={() =>
                toggleCheck("em-1", plan.emergency.tenMinCut, (c) => ({
                  ...c,
                  emergency: { ...c.emergency, tenMinCut: !c.emergency.tenMinCut },
                }))
              }
              trailing={
                isToday && (
                  <button type="button" onClick={launchRescue10} className={bluePill}>
                    {r.emergencyLaunch10}
                  </button>
                )
              }
            />

            <div className="space-y-1.5">
              <StarCheckRow
                accent="blue"
                checked={plan.emergency.microDone}
                label={r.emergencyStep2Label}
                burstKey={bursts["em-2"]}
                onToggle={() =>
                  toggleCheck("em-2", plan.emergency.microDone, (c) => ({
                    ...c,
                    emergency: { ...c.emergency, microDone: !c.emergency.microDone },
                  }))
                }
              />
              <div className="pl-7">
                <input
                  value={plan.emergency.microDeliverable}
                  onChange={(e) =>
                    patch((c) => ({ ...c, emergency: { ...c.emergency, microDeliverable: e.target.value } }))
                  }
                  placeholder={r.emergencyStep2Placeholder}
                  maxLength={120}
                  className="journal-input"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <StarCheckRow
                accent="blue"
                checked={plan.emergency.anchorDone}
                label={r.emergencyStep3Label}
                burstKey={bursts["em-3"]}
                onToggle={() =>
                  toggleCheck("em-3", plan.emergency.anchorDone, (c) => ({
                    ...c,
                    emergency: { ...c.emergency, anchorDone: !c.emergency.anchorDone },
                  }))
                }
              />
              <div className="pl-7 space-y-2">
                <input
                  value={plan.emergency.tomorrowAnchor}
                  onChange={(e) =>
                    patch((c) => ({ ...c, emergency: { ...c.emergency, tomorrowAnchor: e.target.value } }))
                  }
                  placeholder={r.emergencyStep3Placeholder}
                  maxLength={120}
                  className="journal-input"
                />
                {plan.emergency.tomorrowAnchor.trim() && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => syncAnchorToTomorrow(plan.emergency.tomorrowAnchor)}
                      className={brassPill}
                    >
                      {syncedFlag ? r.emergencySynced : r.emergencySyncTomorrow}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {(plan.emergency.microDone || plan.emergency.anchorDone) && (
            <div className="rounded-lg border border-[#8fb0c9]/25 bg-[#8fb0c9]/10 px-3 py-2 text-[11.5px] tracking-[0.04em] text-[#d0e6f7]">
              ✦ {r.emergencyDoneNote}
            </div>
          )}

          <button
            type="button"
            onClick={() => patch((c) => ({ ...c, emergency: { ...c.emergency, active: false } }))}
            className="w-full rounded-full border border-white/10 py-1.5 text-[11.5px] tracking-[0.06em] text-[#98a9b8] transition hover:bg-white/[0.04] hover:text-[#d5e0ea]"
          >
            {r.emergencyExit}
          </button>
        </div>
      ) : (
        /* ===== 24h 轨道星盘 + 独立手账单页 ===== */
        <div>
          <OrbitalDial
            plan={plan}
            selected={activePhase}
            livePhase={nowPhase}
            isToday={isToday}
            isTomorrowPast21={dayOffset === 1 && isPast21}
            onSelect={selectPhase}
            lang={lang}
          />

          {/* 21:00 后在今日页底部给一个温柔的前往明日清障提示 */}
          {isToday && isPast21 && activePhase !== "prep" && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-[#d8b27f]/22 bg-[#d8b27f]/[0.05] px-3 py-1.5">
              <span className="text-[11px] leading-snug text-[#d6be98]">{r.nightPrepNudge}</span>
              <button
                type="button"
                onClick={() => switchDay(1, "prep")}
                className="shrink-0 text-[11px] font-medium text-[#edd4aa] underline-offset-4 hover:underline"
              >
                {r.nightPrepNudgeBtn}
              </button>
            </div>
          )}

          {/* ===== 当前选中阶段的手账内页 ===== */}
          <article key={`${activeKey}-${activePhase}`} className="journal-page-in px-1">
            {/* 内页抬眉：星象图标 + 标题 + 时段 + 进度 */}
            <header className="mb-3.5 flex items-start justify-between gap-3 border-b border-[#d8b27f]/15 pb-3">
              <div className="flex items-start gap-2.5">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    activeProg.complete
                      ? "border-[#e2c28f]/50 bg-[#d8b27f]/15 text-[#f2d9ac]"
                      : isCurrentActive
                        ? "border-[#8fb0c9]/45 bg-[#8fb0c9]/12 text-[#b9d9f0]"
                        : "border-[#d8b27f]/20 bg-white/[0.02] text-[#b49d7d]"
                  }`}
                >
                  <PhaseIcon phase={activePhase} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14px] font-medium tracking-[0.1em] text-[#ebe1cf]">
                      {activeMeta.num} · {activeMeta.title}
                    </h3>
                    {isCurrentActive && (
                      <span className="rounded-full border border-[#8fb0c9]/40 bg-[#8fb0c9]/15 px-1.5 py-px text-[9px] tracking-[0.12em] text-[#c3dff3]">
                        {r.currentBadge}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#8d8272]">
                    <span className="tabular-nums tracking-[0.08em] text-[#b09d82]">{activeMeta.window}</span>
                    <span>·</span>
                    <span>{activeMeta.subtitle}</span>
                  </div>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 tabular-nums text-[10.5px] ${
                  activeProg.complete
                    ? "border-[#e2c28f]/45 bg-[#d8b27f]/12 text-[#edd3a4]"
                    : "border-white/10 text-[#86929e]"
                }`}
              >
                {activeProg.done}/{activeProg.total}
              </span>
            </header>

            {/* ---- 一、前夜清障 ---- */}
            {activePhase === "prep" && (
              <div className="space-y-4">
                {isToday ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 text-[11px] text-[#8894a0]">
                    <span>{r.prepTodayHint}</span>
                    <button
                      type="button"
                      onClick={() => switchDay(1, "prep")}
                      className="shrink-0 text-[#e4c89b] underline-offset-4 hover:underline"
                    >
                      {r.prepTodayJump}
                    </button>
                  </div>
                ) : dayOffset === 1 ? (
                  <div className="rounded-lg border border-[#d8b27f]/20 bg-[#d8b27f]/[0.05] px-3 py-1.5 text-[11px] text-[#dcc49c]">
                    ✦ {r.prepTomorrowHint}
                  </div>
                ) : null}

                <JournalField
                  label={r.prepFirstTaskLabel}
                  value={plan.prep.firstTask}
                  placeholder={r.prepFirstTaskPlaceholder}
                  onChange={(v) => patch((c) => ({ ...c, prep: { ...c.prep, firstTask: v } }))}
                />

                <div className="space-y-1 py-0.5">
                  <StarCheckRow
                    checked={plan.prep.deskReady}
                    label={r.prepDeskReady}
                    burstKey={bursts["prep-desk"]}
                    onToggle={() =>
                      toggleCheck("prep-desk", plan.prep.deskReady, (c) => ({
                        ...c,
                        prep: { ...c.prep, deskReady: !c.prep.deskReady },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.prep.distractionLocked}
                    label={r.prepDistractionLocked}
                    burstKey={bursts["prep-dist"]}
                    onToggle={() =>
                      toggleCheck("prep-dist", plan.prep.distractionLocked, (c) => ({
                        ...c,
                        prep: { ...c.prep, distractionLocked: !c.prep.distractionLocked },
                      }))
                    }
                  />
                </div>

                <JournalField
                  label={r.prepIfThenLabel}
                  value={plan.prep.ifThen}
                  placeholder={r.prepIfThenPlaceholder}
                  onChange={(v) => patch((c) => ({ ...c, prep: { ...c.prep, ifThen: v } }))}
                />

                <JournalField
                  label={r.prepMantraLabel}
                  value={plan.prep.mantra}
                  placeholder={r.prepMantraPlaceholder}
                  maxLength={100}
                  onChange={(v) => patch((c) => ({ ...c, prep: { ...c.prep, mantra: v } }))}
                />
              </div>
            )}

            {/* ---- 二、主动开局（05:00–09:30）---- */}
            {activePhase === "morning" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <StarCheckRow
                    checked={plan.morning.outOfBed}
                    label={r.mornOutOfBed}
                    burstKey={bursts["m-bed"]}
                    onToggle={() =>
                      toggleCheck("m-bed", plan.morning.outOfBed, (c) => ({
                        ...c,
                        morning: { ...c.morning, outOfBed: !c.morning.outOfBed },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.morning.lightAndWater}
                    label={r.mornLightWater}
                    burstKey={bursts["m-water"]}
                    onToggle={() =>
                      toggleCheck("m-water", plan.morning.lightAndWater, (c) => ({
                        ...c,
                        morning: { ...c.morning, lightAndWater: !c.morning.lightAndWater },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.morning.lightMove}
                    label={r.mornLightMove}
                    burstKey={bursts["m-move"]}
                    onToggle={() =>
                      toggleCheck("m-move", plan.morning.lightMove, (c) => ({
                        ...c,
                        morning: { ...c.morning, lightMove: !c.morning.lightMove },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.morning.noFeed}
                    label={r.mornNoFeed}
                    burstKey={bursts["m-feed"]}
                    onToggle={() =>
                      toggleCheck("m-feed", plan.morning.noFeed, (c) => ({
                        ...c,
                        morning: { ...c.morning, noFeed: !c.morning.noFeed },
                      }))
                    }
                  />
                </div>

                {/* 今日唯一必胜任务卡片 */}
                <div className="space-y-3 rounded-xl border border-[#d8b27f]/22 bg-[#d8b27f]/[0.04] p-3">
                  <JournalField
                    label={r.mornMitLabel}
                    value={plan.morning.mit}
                    placeholder={r.mornMitPlaceholder}
                    onChange={(v) => patch((c) => ({ ...c, morning: { ...c.morning, mit: v } }))}
                    action={
                      plan.prep.firstTask.trim() && plan.prep.firstTask.trim() !== plan.morning.mit.trim() ? (
                        <button
                          type="button"
                          onClick={() =>
                            patch((c) => ({
                              ...c,
                              morning: { ...c.morning, mit: c.prep.firstTask.trim(), mitLocked: true },
                            }))
                          }
                          className="text-[10.5px] text-[#98bdd9] underline-offset-4 hover:underline"
                        >
                          {r.mornInheritPrep}
                        </button>
                      ) : null
                    }
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!plan.morning.mit.trim()}
                      onClick={() =>
                        toggleCheck("m-mit", plan.morning.mitLocked, (c) => ({
                          ...c,
                          morning: { ...c.morning, mitLocked: !c.morning.mitLocked },
                        }))
                      }
                      className={`rounded-full border px-3 py-1 text-[11px] tracking-[0.06em] transition disabled:opacity-35 ${
                        plan.morning.mitLocked
                          ? "border-[#e2c28f]/55 bg-[#d8b27f]/20 text-[#f2d9ac]"
                          : "border-white/12 text-[#a0acb8] hover:bg-white/[0.05]"
                      }`}
                    >
                      {plan.morning.mitLocked ? `✦ ${r.mornLockedMit}` : r.mornLockMit}
                    </button>
                    {isToday && plan.morning.mit.trim() && (
                      <button type="button" onClick={launchNormalLeg} className={`${bluePill} ml-auto`}>
                        {r.mornStartFirstLeg}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ---- 三、上午深度执行（09:30–12:00）---- */}
            {activePhase === "deep" && (
              <div className="space-y-3.5">
                {plan.prep.ifThen.trim() && (
                  <div className="rounded-lg border-l-2 border-[#8fb0c9]/55 bg-[#8fb0c9]/[0.05] px-3 py-2 text-[11.5px] leading-relaxed text-[#a8c5da]">
                    <span className="mr-1.5 text-[#7c9db5]">{r.deepIfThenReminder}</span>
                    <span className="italic">「{plan.prep.ifThen}」</span>
                  </div>
                )}

                <StarCheckRow
                  checked={plan.deep.outputFirst}
                  label={r.deepOutputFirst}
                  burstKey={bursts["d-out"]}
                  onToggle={() =>
                    toggleCheck("d-out", plan.deep.outputFirst, (c) => ({
                      ...c,
                      deep: { ...c.deep, outputFirst: !c.deep.outputFirst },
                    }))
                  }
                />

                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] text-[#8d8272]">
                  <span className="tracking-[0.06em]">{r.deepRoundsLabel}</span>
                  {isToday && (
                    <span className="tabular-nums text-[#a4bed2]">{r.deepSessionsSync(todayStats.sessions)}</span>
                  )}
                </div>

                <div className="space-y-2.5">
                  {plan.deep.rounds.map((rd, idx) => {
                    const isActive = plan.deep.activeRoundIdx === idx;
                    const showDegrade = Boolean(degradeOpen[rd.id] || rd.degraded.trim());
                    return (
                      <div
                        key={rd.id}
                        className={`space-y-2 rounded-xl border p-2.5 transition ${
                          isActive
                            ? "border-[#d8b27f]/35 bg-[#d8b27f]/[0.05]"
                            : "border-white/[0.06] bg-white/[0.015]"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              toggleCheck(`d-rd-${rd.id}`, rd.done, (c) => ({
                                ...c,
                                deep: {
                                  ...c.deep,
                                  rounds: c.deep.rounds.map((item, i) =>
                                    i === idx ? { ...item, done: !item.done } : item
                                  ),
                                },
                              }))
                            }
                            role="checkbox"
                            aria-checked={rd.done}
                            aria-label={r.deepRoundName(idx)}
                            className={`relative flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition ${
                              rd.done
                                ? "border-[#e2c28f]/70 bg-[#d8b27f]/20"
                                : "border-[#d8b27f]/25 bg-black/20 hover:border-[#d8b27f]/55"
                            }`}
                          >
                            {rd.done && (
                              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5">
                                <path d="M6 1 L7.3 4.7 L11 6 L7.3 7.3 L6 11 L4.7 7.3 L1 6 L4.7 4.7 Z" fill="#f5ddb0" />
                              </svg>
                            )}
                            {bursts[`d-rd-${rd.id}`] ? <Burst /> : null}
                          </button>
                          <span className="text-[11.5px] font-medium tracking-[0.06em] text-[#cfc3b0]">
                            {r.deepRoundName(idx)}
                          </span>
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => patch((c) => ({ ...c, deep: { ...c.deep, activeRoundIdx: idx } }))}
                              className={`rounded-full px-2 py-0.5 text-[10px] transition ${
                                isActive
                                  ? "bg-[#d8b27f]/20 text-[#eed5a8]"
                                  : "text-[#7a8793] hover:bg-white/[0.05] hover:text-[#c0cad4]"
                              }`}
                            >
                              {isActive ? r.deepActiveBtn : r.deepSetActiveBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDegradeOpen((d) => ({ ...d, [rd.id]: !showDegrade }));
                                if (!showDegrade) onWhisper(r.degradeWhisper);
                              }}
                              className="rounded-full px-2 py-0.5 text-[10px] text-[#90b6d1] transition hover:bg-[#8fb0c9]/12 hover:text-[#cbe4f7]"
                            >
                              {r.deepStuckBtn}
                            </button>
                            {plan.deep.rounds.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeRound(idx)}
                                aria-label={r.deepRemoveRound}
                                title={r.deepRemoveRound}
                                className="rounded-full p-0.5 text-[#5f6c78] transition hover:bg-white/[0.05] hover:text-[#b4c0cc]"
                              >
                                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                                  <path d="M4 4l8 8M12 4l-8 8" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>

                        <input
                          value={rd.commitment}
                          onChange={(e) => updateRound(idx, (item) => ({ ...item, commitment: e.target.value }))}
                          placeholder={r.deepCommitPlaceholder}
                          maxLength={100}
                          className="journal-input"
                        />

                        {showDegrade && (
                          <input
                            value={rd.degraded}
                            onChange={(e) => updateRound(idx, (item) => ({ ...item, degraded: e.target.value }))}
                            placeholder={r.deepDegradePlaceholder}
                            maxLength={100}
                            className="journal-input !border-[#d8b27f]/40 !text-[#f0d8af]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-1">
                  {plan.deep.rounds.length < 6 ? (
                    <button type="button" onClick={addRound} className={brassPill}>
                      {r.deepAddRound}
                    </button>
                  ) : (
                    <span />
                  )}
                  {isToday && (
                    <button type="button" onClick={launchNormalLeg} className={bluePill}>
                      {r.deepLaunchRound}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ---- 四、中段重置（12:00–14:00）---- */}
            {activePhase === "reset" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <StarCheckRow
                    checked={plan.reset.lightExercise}
                    label={r.resetExercise}
                    burstKey={bursts["rs-ex"]}
                    onToggle={() =>
                      toggleCheck("rs-ex", plan.reset.lightExercise, (c) => ({
                        ...c,
                        reset: { ...c.reset, lightExercise: !c.reset.lightExercise },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.reset.cleanMeal}
                    label={r.resetMeal}
                    burstKey={bursts["rs-meal"]}
                    onToggle={() =>
                      toggleCheck("rs-meal", plan.reset.cleanMeal, (c) => ({
                        ...c,
                        reset: { ...c.reset, cleanMeal: !c.reset.cleanMeal },
                      }))
                    }
                  />
                </div>

                <div className="space-y-3.5 rounded-xl border border-[#d8b27f]/18 bg-white/[0.015] p-3.5">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                    <span className="text-[11.5px] font-medium tracking-[0.08em] text-[#dfd1ba]">{r.resetCardTitle}</span>
                    <button
                      type="button"
                      onClick={autoFillMorningDone}
                      className="text-[10.5px] text-[#98bdd9] underline-offset-4 hover:underline"
                    >
                      {r.resetAutoFill}
                    </button>
                  </div>
                  <JournalField
                    label={r.resetMorningDone}
                    value={plan.reset.morningDone}
                    placeholder={r.resetMorningDonePh}
                    onChange={(v) => patch((c) => ({ ...c, reset: { ...c.reset, morningDone: v } }))}
                  />
                  <JournalField
                    label={r.resetAfternoonOne}
                    value={plan.reset.afternoonOne}
                    placeholder={r.resetAfternoonOnePh}
                    onChange={(v) => patch((c) => ({ ...c, reset: { ...c.reset, afternoonOne: v } }))}
                  />
                  <JournalField
                    label={r.resetResumeAt}
                    value={plan.reset.resumeAt}
                    placeholder={r.resetResumeAtPh}
                    maxLength={40}
                    onChange={(v) => patch((c) => ({ ...c, reset: { ...c.reset, resumeAt: v } }))}
                  />
                </div>
              </div>
            )}

            {/* ---- 五、下午推进（14:00–19:00）---- */}
            {activePhase === "afternoon" && (
              <div className="space-y-4">
                {plan.morning.mit.trim() && (
                  <div className="rounded-xl border border-[#d8b27f]/28 bg-[#d8b27f]/[0.05] px-3.5 py-2.5">
                    <div className="text-[9.5px] tracking-[0.18em] text-[#bfa277]">{r.aftTrackBadge}</div>
                    <div className="mt-1 text-[13px] text-[#efe0c4]">{plan.morning.mit}</div>
                  </div>
                )}

                <div className="space-y-1">
                  <StarCheckRow
                    checked={plan.afternoon.stayOnTrack}
                    label={r.aftStayOnTrack}
                    burstKey={bursts["af-track"]}
                    onToggle={() =>
                      toggleCheck("af-track", plan.afternoon.stayOnTrack, (c) => ({
                        ...c,
                        afternoon: { ...c.afternoon, stayOnTrack: !c.afternoon.stayOnTrack },
                      }))
                    }
                  />
                  <StarCheckRow
                    checked={plan.afternoon.shippedVersion}
                    label={r.aftShipped}
                    burstKey={bursts["af-ship"]}
                    onToggle={() =>
                      toggleCheck("af-ship", plan.afternoon.shippedVersion, (c) => ({
                        ...c,
                        afternoon: { ...c.afternoon, shippedVersion: !c.afternoon.shippedVersion },
                      }))
                    }
                  />
                </div>

                <div className="space-y-3.5 rounded-xl border border-[#d8b27f]/18 bg-white/[0.015] p-3.5">
                  <div className="border-b border-white/[0.06] pb-2 text-[11.5px] font-medium tracking-[0.08em] text-[#dfd1ba]">
                    {r.aftAnchorTitle}
                  </div>
                  <JournalField
                    label={r.aftAnchorNext}
                    value={plan.afternoon.anchorNext}
                    placeholder={r.aftAnchorNextPh}
                    onChange={(v) => patch((c) => ({ ...c, afternoon: { ...c.afternoon, anchorNext: v } }))}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <JournalField
                      label={r.aftAnchorWhere}
                      value={plan.afternoon.anchorWhere}
                      placeholder={r.aftAnchorWherePh}
                      maxLength={80}
                      onChange={(v) => patch((c) => ({ ...c, afternoon: { ...c.afternoon, anchorWhere: v } }))}
                    />
                    <JournalField
                      label={r.aftAnchorTime}
                      value={plan.afternoon.anchorTime}
                      placeholder={r.aftAnchorTimePh}
                      maxLength={30}
                      onChange={(v) => patch((c) => ({ ...c, afternoon: { ...c.afternoon, anchorTime: v } }))}
                    />
                  </div>
                  {formatAfternoonAnchor(plan.afternoon, lang) && (
                    <button
                      type="button"
                      onClick={() => syncAnchorToTomorrow(formatAfternoonAnchor(plan.afternoon, lang))}
                      className={`${brassPill} w-full py-1.5`}
                    >
                      {syncedFlag ? r.aftSynced : r.aftSyncTomorrow}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ---- 六、晚间复盘（19:00–21:00）---- */}
            {activePhase === "review" && (
              <div className="space-y-3.5">
                <JournalField
                  label={r.revQ1}
                  value={plan.review.bestAction}
                  placeholder={r.revP1}
                  maxLength={140}
                  onChange={(v) => patch((c) => ({ ...c, review: { ...c.review, bestAction: v } }))}
                />
                <JournalField
                  label={r.revQ2}
                  value={plan.review.biggestFriction}
                  placeholder={r.revP2}
                  maxLength={140}
                  onChange={(v) => patch((c) => ({ ...c, review: { ...c.review, biggestFriction: v } }))}
                />
                <JournalField
                  label={r.revQ3}
                  value={plan.review.howHandled}
                  placeholder={r.revP3}
                  maxLength={140}
                  onChange={(v) => patch((c) => ({ ...c, review: { ...c.review, howHandled: v } }))}
                />
                <JournalField
                  label={r.revQ4}
                  value={plan.review.keepTomorrow}
                  placeholder={r.revP4}
                  maxLength={140}
                  onChange={(v) => patch((c) => ({ ...c, review: { ...c.review, keepTomorrow: v } }))}
                />
                <JournalField
                  label={r.revQ5}
                  value={plan.review.dropTomorrow}
                  placeholder={r.revP5}
                  maxLength={140}
                  onChange={(v) => patch((c) => ({ ...c, review: { ...c.review, dropTomorrow: v } }))}
                />

                {/* 底部封存仪轨 + 船长邮戳 */}
                <div className="relative mt-2 flex items-center justify-between gap-3 border-t border-[#d8b27f]/15 pt-3.5">
                  <div className="min-w-0 flex-1 space-y-2">
                    {isToday && (
                      <div className="text-[11px] tracking-[0.04em] text-[#8f8474]">
                        {r.revTodaySummary(fmtDurationLocalized(todayStats.focusSec, lang), todayStats.sessions)}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleSeal}
                        className={`relative rounded-full border px-4 py-1.5 text-[12px] tracking-[0.08em] transition ${
                          plan.review.sealed
                            ? "border-[#e5c796]/60 bg-[#d8b27f]/22 text-[#f4ddaf]"
                            : "border-[#d8b27f]/40 bg-[#d8b27f]/10 text-[#e7cca0] hover:bg-[#d8b27f]/20"
                        }`}
                      >
                        {plan.review.sealed ? `✦ ${r.revSealedBtn}` : r.revSealBtn}
                        {bursts["review-seal"] ? <Burst /> : null}
                      </button>
                      {plan.review.sealed && dayOffset < 1 && (
                        <button type="button" onClick={() => switchDay(1, "prep")} className={brassPill}>
                          {r.revGoTomorrowPrep}
                        </button>
                      )}
                    </div>
                  </div>
                  {plan.review.sealed && (
                    <SealStamp
                      top={r.revStampTop}
                      sub={r.revStampSub}
                      dateStr={formatShortDate(dayOffset, lang)}
                    />
                  )}
                </div>
              </div>
            )}
          </article>

          {/* 底部翻页条 */}
          <footer className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-3">
            <button
              type="button"
              disabled={phaseIdx <= 0}
              onClick={() => phaseIdx > 0 && selectPhase(RITUAL_PHASES[phaseIdx - 1])}
              className="text-[11.5px] tracking-[0.06em] text-[#8d9aa6] transition hover:text-[#e5cfa7] disabled:opacity-25"
            >
              ← {phaseIdx > 0 ? r.phases[RITUAL_PHASES[phaseIdx - 1]].title : r.prevPhase}
            </button>
            <div className="flex items-center gap-1.5">
              {RITUAL_PHASES.map((ph) => (
                <button
                  key={ph}
                  type="button"
                  onClick={() => selectPhase(ph)}
                  aria-label={r.phases[ph].title}
                  className={`h-1.5 rounded-full transition-all ${
                    ph === activePhase
                      ? "w-4 bg-[#e2c28e]"
                      : getPhaseProgress(plan, ph).complete
                        ? "w-1.5 bg-[#d8b27f]/55"
                        : "w-1.5 bg-white/15 hover:bg-white/30"
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              disabled={phaseIdx >= RITUAL_PHASES.length - 1}
              onClick={() => phaseIdx < RITUAL_PHASES.length - 1 && selectPhase(RITUAL_PHASES[phaseIdx + 1])}
              className="text-[11.5px] tracking-[0.06em] text-[#8d9aa6] transition hover:text-[#e5cfa7] disabled:opacity-25"
            >
              {phaseIdx < RITUAL_PHASES.length - 1 ? r.phases[RITUAL_PHASES[phaseIdx + 1]].title : r.nextPhase} →
            </button>
          </footer>
        </div>
      )}
    </Drawer>
  );
}

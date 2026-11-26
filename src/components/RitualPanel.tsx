import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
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
import { DEBUG, updateDailyPlan, updateSave, useSave } from "../game/save";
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

const PHASE_T: Record<RitualPhaseId, number> = {
  prep: 0.03,
  morning: 0.215,
  deep: 0.405,
  reset: 0.595,
  afternoon: 0.785,
  review: 0.97,
};

// 二次贝塞尔星轨：P0=(28,88), P1=(180,-12), P2=(332,88)
const ARC_P0 = { x: 28, y: 88 };
const ARC_P1 = { x: 180, y: -12 };
const ARC_P2 = { x: 332, y: 88 };

function arcPoint(t: number) {
  const mt = 1 - t;
  return {
    x: mt * mt * ARC_P0.x + 2 * mt * t * ARC_P1.x + t * t * ARC_P2.x,
    y: mt * mt * ARC_P0.y + 2 * mt * t * ARC_P1.y + t * t * ARC_P2.y,
  };
}

function arcTangent(t: number) {
  const dx = 2 * (1 - t) * (ARC_P1.x - ARC_P0.x) + 2 * t * (ARC_P2.x - ARC_P1.x);
  const dy = 2 * (1 - t) * (ARC_P1.y - ARC_P0.y) + 2 * t * (ARC_P2.y - ARC_P1.y);
  const len = Math.hypot(dx, dy) || 1;
  return {
    dx: dx / len,
    dy: dy / len,
    // 向上法线（朝天空外侧）
    nx: dy / len,
    ny: -dx / len,
    deg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

/** 用 De Casteljau 极化公式精确截取二次贝塞尔弧段 [t0, t1] */
function subArcPath(t0: number, t1: number): string {
  const a = arcPoint(t0);
  const b = arcPoint(t1);
  const mt0 = 1 - t0;
  const mt1 = 1 - t1;
  const c0 = mt0 * mt1;
  const c1 = mt0 * t1 + t0 * mt1;
  const c2 = t0 * t1;
  const qx = c0 * ARC_P0.x + c1 * ARC_P1.x + c2 * ARC_P2.x;
  const qy = c0 * ARC_P0.y + c1 * ARC_P1.y + c2 * ARC_P2.y;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${qx.toFixed(2)} ${qy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

const DIAL_NODES: Record<RitualPhaseId, { x: number; y: number }> = {
  prep: arcPoint(PHASE_T.prep),
  morning: arcPoint(PHASE_T.morning),
  deep: arcPoint(PHASE_T.deep),
  reset: arcPoint(PHASE_T.reset),
  afternoon: arcPoint(PHASE_T.afternoon),
  review: arcPoint(PHASE_T.review),
};

/** 沿黄道弧外侧的精密黄铜刻度线 */
const ECLIPTIC_TICKS = Array.from({ length: 37 }, (_, i) => {
  const t = i / 36;
  const p = arcPoint(t);
  const tg = arcTangent(t);
  const major = i % 6 === 0;
  const r0 = major ? 5.5 : 4;
  const r1 = major ? 10 : 7;
  return {
    x1: p.x + tg.nx * r0,
    y1: p.y + tg.ny * r0,
    x2: p.x + tg.nx * r1,
    y2: p.y + tg.ny * r1,
    major,
  };
});

/** 多星等星野（位置、半径、基础透明度、色调、闪烁延迟、是否带星芒） */
const DIAL_STARS: readonly [number, number, number, number, string, number, boolean][] = [
  [18, 20, 0.85, 0.55, "#d8e7ff", 0.2, false],
  [44, 13, 0.6, 0.38, "#f7e2bc", 1.8, false],
  [72, 24, 1.05, 0.72, "#e4efff", 0.9, true],
  [98, 12, 0.55, 0.35, "#cfe2ff", 3.1, false],
  [124, 20, 0.7, 0.45, "#f5dbb0", 2.4, false],
  [156, 11, 0.65, 0.42, "#dbe8ff", 4.0, false],
  [180, 9, 1.1, 0.78, "#ffe7be", 1.2, true],
  [208, 13, 0.6, 0.38, "#cfe2ff", 3.6, false],
  [236, 18, 0.8, 0.5, "#e2ecff", 0.5, false],
  [264, 12, 0.65, 0.4, "#f4d8ab", 2.9, false],
  [290, 22, 1.0, 0.68, "#ddeaff", 1.7, true],
  [318, 15, 0.6, 0.38, "#f7e2bc", 4.3, false],
  [342, 27, 0.8, 0.48, "#d4e4ff", 2.1, false],
  [28, 48, 0.5, 0.28, "#cddfff", 3.3, false],
  [60, 44, 0.55, 0.3, "#f0d4a4", 0.8, false],
  [114, 72, 0.55, 0.26, "#d4e4ff", 2.5, false],
  [148, 66, 0.65, 0.32, "#f3d9ae", 1.1, false],
  [180, 62, 0.5, 0.25, "#d8e7ff", 3.9, false],
  [212, 68, 0.6, 0.3, "#f0d4a4", 0.4, false],
  [248, 74, 0.55, 0.26, "#d4e4ff", 2.7, false],
  [302, 46, 0.55, 0.3, "#dce8ff", 1.5, false],
  [336, 52, 0.5, 0.28, "#f2d6a8", 3.8, false],
  [84, 84, 0.45, 0.22, "#d8e7ff", 2.0, false],
  [276, 84, 0.45, 0.22, "#f2d6a8", 0.6, false],
];

/** 阶段天色氛围：随当前选中阶段柔缓切换 */
const PHASE_SKY: Record<
  RitualPhaseId,
  { core: string; mid: string; rim: string; cx: string; cy: string; coreOp: number }
> = {
  prep: { core: "#6f8fb8", mid: "#283956", rim: "#8eb2d8", cx: "16%", cy: "62%", coreOp: 0.22 },
  morning: { core: "#e6a979", mid: "#5c4d66", rim: "#ebb788", cx: "28%", cy: "56%", coreOp: 0.28 },
  deep: { core: "#ecd09a", mid: "#3d6282", rim: "#f2d6a0", cx: "45%", cy: "22%", coreOp: 0.3 },
  reset: { core: "#9ad0cc", mid: "#2c5368", rim: "#a9d9d4", cx: "56%", cy: "24%", coreOp: 0.26 },
  afternoon: { core: "#e2a266", mid: "#5a3f46", rim: "#eab078", cx: "74%", cy: "48%", coreOp: 0.28 },
  review: { core: "#c89d72", mid: "#393654", rim: "#d8b27f", cx: "86%", cy: "62%", coreOp: 0.24 },
};

/** 将实时小时/分钟映射到星轨参数 t */
function computeLiveT(hour: number, minute: number, livePhase: RitualPhaseId, isTomorrowPast21: boolean): number {
  if (isTomorrowPast21) {
    const frac = Math.min(1, Math.max(0, (hour - 21 + minute / 60) / 3));
    return 0.01 + frac * 0.08;
  }
  const mins = hour * 60 + minute;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));
  switch (livePhase) {
    case "prep": {
      const m = mins >= 21 * 60 ? mins - 21 * 60 : mins + 3 * 60;
      return lerp(0.01, PHASE_T.morning - 0.04, m / (8 * 60));
    }
    case "morning":
      return lerp(PHASE_T.morning - 0.03, PHASE_T.deep - 0.03, (mins - 5 * 60) / (4.5 * 60));
    case "deep":
      return lerp(PHASE_T.deep - 0.02, PHASE_T.reset - 0.02, (mins - 9.5 * 60) / (2.5 * 60));
    case "reset":
      return lerp(PHASE_T.reset - 0.02, PHASE_T.afternoon - 0.02, (mins - 12 * 60) / (2 * 60));
    case "afternoon":
      return lerp(PHASE_T.afternoon - 0.02, PHASE_T.review - 0.02, (mins - 14 * 60) / (5 * 60));
    case "review":
      return lerp(PHASE_T.review - 0.03, 0.99, (mins - 19 * 60) / (2 * 60));
  }
}

function OrbitalDial({
  plan,
  selected,
  livePhase,
  clockHour,
  clockMinute,
  isToday,
  isTomorrowPast21,
  onSelect,
  lang,
}: {
  plan: DailyPlan;
  selected: RitualPhaseId;
  livePhase: RitualPhaseId;
  clockHour: number;
  clockMinute: number;
  isToday: boolean;
  isTomorrowPast21: boolean;
  onSelect: (ph: RitualPhaseId) => void;
  lang: "en" | "zh";
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const r = getRitualUI(lang);
  const totalProg = getTotalProgress(plan);
  const pct = totalProg.total > 0 ? Math.round((totalProg.done / totalProg.total) * 100) : 0;

  const [hovered, setHovered] = useState<RitualPhaseId | null>(null);
  const targetT = PHASE_T[selected];
  const [shipT, setShipT] = useState(targetT);
  const shipTRef = useRef(targetT);

  // 让微型货运船沿星轨贝塞尔弧平滑巡航到新选中节点
  useEffect(() => {
    const startT = shipTRef.current;
    if (Math.abs(targetT - startT) < 0.001) return;
    const reduced =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      shipTRef.current = targetT;
      setShipT(targetT);
      return;
    }
    const dur = 480;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - k, 3);
      const cur = startT + (targetT - startT) * ease;
      shipTRef.current = cur;
      setShipT(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetT]);

  const sky = PHASE_SKY[hovered ?? selected];
  const focusPhase = hovered ?? selected;
  const focusMeta = r.phases[focusPhase];

  // 微型货运船位置（位于星轨弧上方 14.5px，机头沿切线方向）
  const shipArcPt = arcPoint(shipT);
  const shipTan = arcTangent(shipT);
  const shipX = shipArcPt.x + shipTan.nx * 15;
  const shipY = shipArcPt.y + shipTan.ny * 15;
  const shipWakeStart = Math.max(0.01, shipT - 0.14);

  // 实时太阳/时钟信标
  const showLiveBeacon = isToday || isTomorrowPast21;
  const liveT = showLiveBeacon ? computeLiveT(clockHour, clockMinute, livePhase, isTomorrowPast21) : 0;
  const livePt = arcPoint(liveT);
  const timeLabel = `${String(clockHour).padStart(2, "0")}:${String(clockMinute).padStart(2, "0")}`;

  const ringCirc = 2 * Math.PI * 10.2;

  return (
    <div className="orbital-dial relative mb-3.5 overflow-hidden rounded-xl border border-[#d8b27f]/22 bg-[#070a10]/90 shadow-[inset_0_1px_0_rgba(255,224,180,0.08),0_8px_24px_rgba(0,0,0,0.35)]">
      {/* 四角黄铜精密刻度角标 */}
      <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 h-2.5 w-2.5 border-l border-t border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 h-2.5 w-2.5 border-r border-t border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 h-2.5 w-2.5 border-b border-l border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 h-2.5 w-2.5 border-b border-r border-[#d8b27f]/45" />

      {/* 顶部微弱星盘角注 */}
      <div className="pointer-events-none absolute inset-x-3 top-1.5 z-10 flex items-center justify-between text-[9px] tracking-[0.16em]">
        <span className="text-[#9e8e75]/80">
          {lang === "en" ? "ECLIPTIC · 24H" : "黄道天象 · 24H"}
        </span>
        {showLiveBeacon && (
          <span className="font-mono tabular-nums text-[#9fc4df]/85">{timeLabel}</span>
        )}
      </div>

      <svg
        viewBox="0 0 360 130"
        className="block w-full select-none"
        role="tablist"
        aria-label={r.drawerTitle}
        onMouseLeave={() => setHovered(null)}
      >
        <defs>
          {/* 天空主底色 */}
          <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#060911" />
            <stop offset="68%" stopColor="#0b111c" />
            <stop offset="100%" stopColor="#090d15" />
          </linearGradient>

          {/* 随阶段切换的柔光天幕 */}
          <radialGradient id={`${uid}-atmo`} cx={sky.cx} cy={sky.cy} r="68%">
            <stop offset="0%" stopColor={sky.core} stopOpacity={sky.coreOp} />
            <stop offset="48%" stopColor={sky.mid} stopOpacity={0.18} />
            <stop offset="100%" stopColor="#070a10" stopOpacity="0" />
          </radialGradient>

          {/* 行星地平线大气边缘辉光 */}
          <linearGradient id={`${uid}-limb`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={sky.rim} stopOpacity="0.06" />
            <stop offset="28%" stopColor={sky.rim} stopOpacity="0.45" />
            <stop offset="50%" stopColor="#f5dfb5" stopOpacity="0.62" />
            <stop offset="72%" stopColor={sky.rim} stopOpacity="0.45" />
            <stop offset="100%" stopColor={sky.rim} stopOpacity="0.06" />
          </linearGradient>

          {/* 行星暗面渐变 */}
          <linearGradient id={`${uid}-planet`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#121a28" />
            <stop offset="35%" stopColor="#090d15" />
            <stop offset="100%" stopColor="#05070c" />
          </linearGradient>

          {/* 完成态金色日冕光晕 */}
          <radialGradient id={`${uid}-goldGlow`}>
            <stop offset="0%" stopColor="#f7dca3" stopOpacity="0.62" />
            <stop offset="55%" stopColor="#d8b27f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#d8b27f" stopOpacity="0" />
          </radialGradient>

          {/* 当前时段星蓝信标光晕 */}
          <radialGradient id={`${uid}-nowGlow`}>
            <stop offset="0%" stopColor="#9cc8e6" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#6c9cc0" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#6c9cc0" stopOpacity="0" />
          </radialGradient>

          {/* 选中光晕 */}
          <radialGradient id={`${uid}-selGlow`}>
            <stop offset="0%" stopColor="#f2d59f" stopOpacity="0.42" />
            <stop offset="65%" stopColor="#d8b27f" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#d8b27f" stopOpacity="0" />
          </radialGradient>

          {/* 航迹金光渐变 */}
          <linearGradient id={`${uid}-trail`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#b9935f" stopOpacity="0.35" />
            <stop offset="50%" stopColor="#f3d9a8" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ffe8bc" stopOpacity="0.9" />
          </linearGradient>

          {/* 飞船尾迹 */}
          <linearGradient id={`${uid}-wake`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8fb0c9" stopOpacity="0" />
            <stop offset="60%" stopColor="#d8b27f" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#fae2b6" stopOpacity="0.88" />
          </linearGradient>

          {/* 流星尾迹渐变 */}
          <linearGradient id={`${uid}-meteor`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d8e8ff" stopOpacity="0" />
            <stop offset="70%" stopColor="#eef5ff" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#fff6e0" stopOpacity="0.95" />
          </linearGradient>

          {/* 柔光滤镜 */}
          <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <clipPath id={`${uid}-clip`}>
            <rect x="0" y="0" width="360" height="130" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${uid}-clip)`}>
          {/* 1. 深空与阶段天幕 */}
          <rect width="360" height="130" fill={`url(#${uid}-sky)`} />
          <rect width="360" height="130" fill={`url(#${uid}-atmo)`} className="transition-all duration-700" />

          {/* 2. 精密天象仪经纬刻线 */}
          <g fill="none" stroke="rgba(216,178,127,0.07)" strokeWidth="0.65">
            <ellipse cx="180" cy="116" rx="166" ry="96" />
            <ellipse cx="180" cy="116" rx="124" ry="70" strokeDasharray="2 5" />
            <ellipse cx="180" cy="116" rx="78" ry="44" />
            <line x1="180" y1="12" x2="180" y2="112" strokeDasharray="1.5 4" />
          </g>

          {/* 3. 微弱星座连线 */}
          <g stroke="rgba(190,214,244,0.11)" strokeWidth="0.55" fill="none">
            <polyline points="18,20 44,13 72,24 98,12" />
            <polyline points="264,12 290,22 318,15 342,27" />
          </g>

          {/* 4. 多星等闪烁星野 */}
          {DIAL_STARS.map(([x, y, rad, op, col, delay, flare], i) => (
            <g
              key={i}
              className="dial-star"
              style={{ animationDelay: `${delay}s`, opacity: op }}
            >
              <circle cx={x} cy={y} r={rad} fill={col} />
              {flare && (
                <path
                  d={`M ${x - rad * 3.8} ${y} L ${x + rad * 3.8} ${y} M ${x} ${y - rad * 3.8} L ${x} ${y + rad * 3.8}`}
                  stroke={col}
                  strokeWidth="0.45"
                  opacity="0.55"
                />
              )}
            </g>
          ))}

          {/* 5. 偶发静谧流星 */}
          <g className="dial-meteor pointer-events-none" opacity="0">
            <line
              x1="214"
              y1="14"
              x2="246"
              y2="25"
              stroke={`url(#${uid}-meteor)`}
              strokeWidth="1.05"
              strokeLinecap="round"
            />
            <circle cx="246" cy="25" r="1.25" fill="#fff6e0" />
          </g>

          {/* 6. 底部弧形行星地平线与大气辉光 */}
          <path
            d="M -16 134 Q 180 80 376 134 Z"
            fill={`url(#${uid}-planet)`}
          />
          <path
            d="M -16 134 Q 180 80 376 134"
            fill="none"
            stroke={`url(#${uid}-limb)`}
            strokeWidth="1.6"
            filter={`url(#${uid}-glow)`}
          />
          <path
            d="M -16 134 Q 180 80 376 134"
            fill="none"
            stroke="rgba(255,238,208,0.28)"
            strokeWidth="0.6"
          />

          {/* 地平线水平参照微线 */}
          <line
            x1="14"
            y1="88"
            x2="346"
            y2="88"
            stroke="rgba(216,178,127,0.11)"
            strokeWidth="0.65"
            strokeDasharray="2 5"
          />

          {/* 7. 黄道轨道外侧精密黄铜刻度 */}
          <g>
            {ECLIPTIC_TICKS.map((tk, i) => (
              <line
                key={i}
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke={tk.major ? "rgba(229,199,150,0.34)" : "rgba(216,178,127,0.14)"}
                strokeWidth={tk.major ? "0.85" : "0.55"}
              />
            ))}
          </g>

          {/* 8. 24h 黄道主轨道（底层暗槽 + 虚线星轨） */}
          <path
            d={`M ${ARC_P0.x} ${ARC_P0.y} Q ${ARC_P1.x} ${ARC_P1.y} ${ARC_P2.x} ${ARC_P2.y}`}
            fill="none"
            stroke="rgba(216,178,127,0.1)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d={`M ${ARC_P0.x} ${ARC_P0.y} Q ${ARC_P1.x} ${ARC_P1.y} ${ARC_P2.x} ${ARC_P2.y}`}
            fill="none"
            stroke="rgba(216,178,127,0.28)"
            strokeWidth="0.95"
            strokeDasharray="2.5 3.5"
          />

          {/* 9. 已推进航段的精确贝塞尔金色流光连线 */}
          {RITUAL_PHASES.slice(0, -1).map((ph, i) => {
            const nextPh = RITUAL_PHASES[i + 1];
            const pA = getPhaseProgress(plan, ph);
            const pB = getPhaseProgress(plan, nextPh);
            if (pA.done === 0 && pB.done === 0) return null;
            const bothLit = pA.done > 0 && pB.done > 0;
            const dPath = subArcPath(PHASE_T[ph], PHASE_T[nextPh]);
            return (
              <g key={ph}>
                <path
                  d={dPath}
                  fill="none"
                  stroke={bothLit ? `url(#${uid}-trail)` : "rgba(229,199,150,0.28)"}
                  strokeWidth={bothLit ? "2.4" : "1.1"}
                  strokeLinecap="round"
                  filter={bothLit ? `url(#${uid}-glow)` : undefined}
                />
                {bothLit && (
                  <path
                    d={dPath}
                    fill="none"
                    stroke="#fff0cf"
                    strokeWidth="0.7"
                    opacity="0.75"
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}

          {/* 10. 货运船身后拖出的金色离子航迹 */}
          {shipT > 0.035 && (
            <path
              d={subArcPath(shipWakeStart, shipT)}
              fill="none"
              stroke={`url(#${uid}-wake)`}
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.85"
            />
          )}

          {/* 11. 实时 24h 时钟星标（今日/21点后明日） */}
          {showLiveBeacon && (
            <g className="pointer-events-none">
              <line
                x1={livePt.x}
                y1={livePt.y + 4}
                x2={livePt.x}
                y2="112"
                stroke="rgba(143,176,201,0.26)"
                strokeWidth="0.75"
                strokeDasharray="1.5 2.5"
              />
              <circle cx={livePt.x} cy={livePt.y} r="6.5" fill={`url(#${uid}-nowGlow)`} className="led" />
              <path
                d={`M ${livePt.x} ${livePt.y - 3.2} L ${livePt.x + 2.6} ${livePt.y} L ${livePt.x} ${livePt.y + 3.2} L ${livePt.x - 2.6} ${livePt.y} Z`}
                fill="#c8e7ff"
                stroke="#071019"
                strokeWidth="0.6"
              />
            </g>
          )}

          {/* 12. 沿星轨平稳巡航的微型深空货运船 */}
          <g
            transform={`translate(${shipX.toFixed(2)} ${shipY.toFixed(2)}) rotate(${shipTan.deg.toFixed(1)})`}
            className="pointer-events-none"
          >
            {/* 离子推进尾焰 */}
            <path
              d="M -7 0 L -15.5 -1.4 L -12.5 0 L -15.5 1.4 Z"
              fill="#9bc7e6"
              opacity="0.72"
              className="dial-thruster"
            />
            <circle cx="-7.5" cy="0" r="2.2" fill="#c7e6ff" opacity="0.45" />
            {/* 船体剪影 */}
            <path
              d="M -7 -2.1 L 4.5 -2.6 L 9.5 0 L 4.5 2.6 L -7 2.1 Z"
              fill="#1b2431"
              stroke="#d8b27f"
              strokeWidth="0.65"
            />
            {/* 货舱顶脊 */}
            <rect x="-4.2" y="-3.3" width="5.2" height="1.3" rx="0.4" fill="#293545" stroke="#b99666" strokeWidth="0.4" />
            {/* 温暖舷窗灯 */}
            <rect x="2.2" y="-0.75" width="3.1" height="1.5" rx="0.5" fill="#ffe0a3" />
          </g>

          {/* 13. 6 个可点击精密星轨站台节点 */}
          {RITUAL_PHASES.map((ph) => {
            const pos = DIAL_NODES[ph];
            const prog = getPhaseProgress(plan, ph);
            const frac = prog.total > 0 ? prog.done / prog.total : 0;
            const isSel = selected === ph;
            const isHov = hovered === ph;
            const isLive = (isToday && livePhase === ph) || (isTomorrowPast21 && ph === "prep");
            const meta = r.phases[ph];
            // 该节点下方的行星地平线 Y 坐标（近似用于垂线落点）
            const dxNorm = (pos.x - 180) / 196;
            const horizonY = 107 + dxNorm * dxNorm * 27;

            return (
              <g
                key={ph}
                role="tab"
                aria-selected={isSel}
                aria-label={`${meta.title} (${prog.done}/${prog.total})`}
                tabIndex={0}
                onClick={() => onSelect(ph)}
                onMouseEnter={() => setHovered(ph)}
                onFocus={() => setHovered(ph)}
                onBlur={() => setHovered((cur) => (cur === ph ? null : cur))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(ph);
                  }
                }}
                className="dial-node cursor-pointer outline-none"
              >
                {/* 充足点击热区 */}
                <circle cx={pos.x} cy={pos.y} r="20" fill="transparent" />

                {/* 选中态：垂直星盘准星线落向行星地平线 */}
                {isSel && (
                  <g className="pointer-events-none">
                    <line
                      x1={pos.x}
                      y1={pos.y + 14.5}
                      x2={pos.x}
                      y2={Math.min(124, horizonY)}
                      stroke="rgba(235,204,151,0.38)"
                      strokeWidth="0.85"
                      strokeDasharray="1.8 2"
                    />
                    <path
                      d={`M ${pos.x} ${Math.min(124, horizonY) - 2.5} L ${pos.x + 2.5} ${Math.min(124, horizonY)} L ${pos.x} ${Math.min(124, horizonY) + 2.5} L ${pos.x - 2.5} ${Math.min(124, horizonY)} Z`}
                      fill="#e8c68b"
                      opacity="0.82"
                    />
                  </g>
                )}

                {/* 节点背景辉光 */}
                {prog.complete && <circle cx={pos.x} cy={pos.y} r="17" fill={`url(#${uid}-goldGlow)`} />}
                {!prog.complete && isLive && (
                  <circle cx={pos.x} cy={pos.y} r="16" fill={`url(#${uid}-nowGlow)`} className="led" />
                )}
                {(isSel || isHov) && !prog.complete && (
                  <circle cx={pos.x} cy={pos.y} r="16" fill={`url(#${uid}-selGlow)`} />
                )}

                {/* 选中态：双层缓速反向旋转黄铜星盘游标 */}
                {isSel && (
                  <g className="pointer-events-none">
                    <g
                      className="dial-reticle-cw"
                      style={{ transformOrigin: `${pos.x}px ${pos.y}px` }}
                    >
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r="13.8"
                        fill="none"
                        stroke="#e8c791"
                        strokeWidth="0.85"
                        strokeDasharray="3.2 2.4"
                        opacity="0.85"
                      />
                    </g>
                    <g
                      className="dial-reticle-ccw"
                      style={{ transformOrigin: `${pos.x}px ${pos.y}px` }}
                    >
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r="16.4"
                        fill="none"
                        stroke="#d8b27f"
                        strokeWidth="0.6"
                        strokeDasharray="1.5 11.4"
                        opacity="0.55"
                      />
                    </g>
                  </g>
                )}

                {/* 径向进度底环 + 实时鎏金进度弧 */}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r="10.2"
                  fill="none"
                  stroke={isSel || isHov ? "rgba(229,199,150,0.22)" : "rgba(255,255,255,0.08)"}
                  strokeWidth="1.35"
                />
                {frac > 0 && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="10.2"
                    fill="none"
                    stroke={prog.complete ? "#fae1b0" : "#dfb97c"}
                    strokeWidth="1.55"
                    strokeLinecap="round"
                    strokeDasharray={`${(ringCirc * frac).toFixed(2)} ${ringCirc.toFixed(2)}`}
                    transform={`rotate(-90 ${pos.x} ${pos.y})`}
                    filter={prog.complete ? `url(#${uid}-glow)` : undefined}
                  />
                )}

                {/* 节点实体圆盘 */}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={isSel ? 7.6 : isHov ? 7.1 : 6.5}
                  fill={
                    prog.complete
                      ? "#e9c68a"
                      : isSel
                        ? "#1c2230"
                        : isLive
                          ? "#142436"
                          : "#0e131d"
                  }
                  stroke={
                    prog.complete
                      ? "#fff0cc"
                      : isSel
                        ? "#edd09b"
                        : isHov
                          ? "#d5b482"
                          : isLive
                            ? "#8fb8d6"
                            : "rgba(216,178,127,0.28)"
                  }
                  strokeWidth={isSel ? "1.25" : "0.95"}
                  className="transition-all duration-200"
                />

                {/* 节点中心徽记：完成为四角亮星，否则为序号 */}
                {prog.complete ? (
                  <path
                    d={`M${pos.x} ${pos.y - 3.8} L${pos.x + 1.15} ${pos.y - 1.15} L${pos.x + 3.8} ${pos.y} L${pos.x + 1.15} ${pos.y + 1.15} L${pos.x} ${pos.y + 3.8} L${pos.x - 1.15} ${pos.y + 1.15} L${pos.x - 3.8} ${pos.y} L${pos.x - 1.15} ${pos.y - 1.15} Z`}
                    fill="#18130d"
                  />
                ) : (
                  <text
                    x={pos.x}
                    y={pos.y + 2.6}
                    textAnchor="middle"
                    fontSize="7.4"
                    fill={isSel ? "#f7e2bc" : isHov ? "#e7cfa5" : isLive ? "#c3e1f7" : "#8e9dab"}
                    fontWeight={isSel ? "600" : "400"}
                  >
                    {meta.num}
                  </text>
                )}

                {/* 底部清晰分数标尺 */}
                <text
                  x={pos.x}
                  y={pos.y + 21.5}
                  textAnchor="middle"
                  fontSize="7.4"
                  className="tabular-nums"
                  fill={
                    isSel
                      ? "#ebd1a2"
                      : isHov
                        ? "#d8be92"
                        : prog.complete
                          ? "#c8a978"
                          : isLive
                            ? "#96b8d1"
                            : "#6b7b8a"
                  }
                  fontWeight={isSel ? "500" : "400"}
                >
                  {prog.done}/{prog.total}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* 底部仪表面板：悬停/当前阶段信息 + 6段式星轨进度标尺 */}
      <div className="space-y-1.5 border-t border-[#d8b27f]/12 bg-[#080c14]/90 px-3.5 py-2 pb-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[#d8b27f]/85">
              <PhaseIcon phase={focusPhase} className="h-3.5 w-3.5" />
            </span>
            <span className="font-medium tracking-[0.04em] text-[#e6d6bc]">
              {focusMeta.title}
            </span>
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] tabular-nums text-[#9b8a72]">
            {focusMeta.window}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* 6 阶段分段黄铜能量槽 */}
          <div className="grid flex-1 grid-cols-6 gap-1" aria-hidden="true">
            {RITUAL_PHASES.map((ph) => {
              const p = getPhaseProgress(plan, ph);
              const f = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
              const isAct = ph === selected;
              return (
                <button
                  key={ph}
                  type="button"
                  tabIndex={-1}
                  onClick={() => onSelect(ph)}
                  title={`${r.phases[ph].title} (${p.done}/${p.total})`}
                  className={`relative h-[5px] w-full overflow-hidden rounded-[2px] transition ${
                    isAct ? "bg-[#d8b27f]/22 ring-1 ring-[#e5c796]/55" : "bg-white/[0.07] hover:bg-white/[0.12]"
                  }`}
                >
                  <span
                    className="block h-full bg-gradient-to-r from-[#b9935f] to-[#f3dcb0] transition-all duration-500"
                    style={{ width: `${f}%` }}
                  />
                </button>
              );
            })}
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono tabular-nums text-[10px] tracking-[0.06em] text-[#bda684]">
            {totalProg.done}/{totalProg.total} · {pct}%
          </span>
        </div>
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
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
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
  const longTop = top.length > 6;
  const longSub = sub.length > 8;
  return (
    <div className="journal-stamp shrink-0 pointer-events-none select-none">
      <svg viewBox="0 0 112 112" className="h-[82px] w-[82px] drop-shadow-[0_0_10px_rgba(216,178,127,0.22)]">
        <circle cx="56" cy="56" r="50" fill="rgba(216,178,127,0.06)" stroke="#d8b27f" strokeWidth="1.4" opacity="0.82" />
        <circle cx="56" cy="56" r="44" fill="none" stroke="#d8b27f" strokeWidth="0.7" strokeDasharray="2.5 2.5" opacity="0.65" />
        <path d="M56 19 L57.8 24.2 L63 26 L57.8 27.8 L56 33 L54.2 27.8 L49 26 L54.2 24.2 Z" fill="#e6c896" opacity="0.9" />
        <line x1="24" y1="43" x2="88" y2="43" stroke="#d8b27f" strokeWidth="0.6" opacity="0.45" />
        <text
          x="56"
          y="57"
          textAnchor="middle"
          fontSize={longTop ? "8.8" : "10.5"}
          fontWeight="600"
          letterSpacing={longTop ? "0.9" : "1.6"}
          fill="#edd3a4"
        >
          {top}
        </text>
        <text x="56" y="70" textAnchor="middle" fontSize="7.4" letterSpacing="1" fill="#c7ab7c">
          {dateStr}
        </text>
        <line x1="24" y1="77" x2="88" y2="77" stroke="#d8b27f" strokeWidth="0.6" opacity="0.45" />
        <text
          x="56"
          y="87"
          textAnchor="middle"
          fontSize={longSub ? "5.2" : "6.4"}
          letterSpacing={longSub ? "0.45" : "1.1"}
          fill="#ad9267"
        >
          {sub}
        </text>
      </svg>
    </div>
  );
}

/* ================= 首次打开 · 航前简报扉页 ================= */

const GUIDE_LOOP_ANGLES = [-120, -60, 0, 60, 120, 180] as const;

const GUIDE_STARS: readonly [number, number, number, number, string, number][] = [
  [22, 24, 0.85, 0.52, "#d8e7ff", 0.3],
  [54, 16, 0.6, 0.36, "#f7e2bc", 1.7],
  [86, 30, 0.95, 0.62, "#e4efff", 0.9],
  [36, 62, 0.55, 0.32, "#cfe2ff", 2.8],
  [66, 114, 0.7, 0.42, "#f5dbb0", 1.4],
  [28, 134, 0.6, 0.36, "#d8e7ff", 3.5],
  [286, 22, 0.9, 0.58, "#ffe7be", 1.1],
  [324, 34, 0.65, 0.4, "#cfe2ff", 2.5],
  [338, 72, 0.55, 0.32, "#e2ecff", 0.6],
  [310, 118, 0.8, 0.48, "#f4d8ab", 3.1],
  [276, 136, 0.6, 0.36, "#d8e7ff", 1.9],
  [342, 138, 0.5, 0.28, "#f7e2bc", 4.1],
];

function OrbitalLoopPlate({ lang }: { lang: "en" | "zh" }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const r = getRitualUI(lang);
  const cx = 180;
  const cy = 78;
  const orbitR = 48;

  const nodes = GUIDE_LOOP_ANGLES.map((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const x = cx + orbitR * Math.cos(rad);
    const y = cy + orbitR * Math.sin(rad);
    const onRight = deg === -60 || deg === 0 || deg === 60;
    const labelX = onRight ? x + (deg === 0 ? 16 : 14) : x - (deg === 180 ? 16 : 14);
    const labelY = y + (deg === -120 || deg === -60 ? 2.5 : deg === 60 || deg === 120 ? 3.5 : 3);
    const tickX = x + Math.cos(rad) * 8.5;
    const tickY = y + Math.sin(rad) * 8.5;
    const tickX2 = x + Math.cos(rad) * 12;
    const tickY2 = y + Math.sin(rad) * 12;
    const phaseNum = r.phases[RITUAL_PHASES[idx]].num;
    return { deg, idx, x, y, onRight, labelX, labelY, tickX, tickY, tickX2, tickY2, phaseNum };
  });

  // 顺时针方向箭头：位于每段弧的中点
  const flowArrows = [-90, -30, 30, 90, 150, -150].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    const x = cx + orbitR * Math.cos(rad);
    const y = cy + orbitR * Math.sin(rad);
    // 顺时针切线角 = deg + 90
    return { x, y, rot: deg + 90 };
  });

  // 内部「备用航道」救援弧：从底部偏左经轨道内侧平滑衔接回前夜清障节点（经过 x=146，居中避开中心徽记）
  const rescueStart = nodes[4]; // Push (120°)
  const rescueEnd = nodes[0]; // Prep (-120°)
  const rescueMidX = 146;

  return (
    <div className="relative mb-4 overflow-hidden rounded-xl border border-[#d8b27f]/22 bg-[#070a10]/92 shadow-[inset_0_1px_0_rgba(255,224,180,0.08),0_8px_24px_rgba(0,0,0,0.35)]">
      {/* 四角黄铜精密角标 */}
      <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 h-2.5 w-2.5 border-l border-t border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 h-2.5 w-2.5 border-r border-t border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 h-2.5 w-2.5 border-b border-l border-[#d8b27f]/45" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 h-2.5 w-2.5 border-b border-r border-[#d8b27f]/45" />

      <svg viewBox="0 0 360 156" className="block w-full select-none" aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#060911" />
            <stop offset="55%" stopColor="#0b111c" />
            <stop offset="100%" stopColor="#080c14" />
          </linearGradient>
          <radialGradient id={`${uid}-warm`} cx="56%" cy="46%" r="54%">
            <stop offset="0%" stopColor="#e8c387" stopOpacity="0.2" />
            <stop offset="55%" stopColor="#4c3e30" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#070a10" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-cool`} cx="36%" cy="62%" r="48%">
            <stop offset="0%" stopColor="#8fb0c9" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#070a10" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-orbit`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#c9a46d" stopOpacity="0.6" />
            <stop offset="50%" stopColor="#f5ddb0" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#b9935f" stopOpacity="0.55" />
          </linearGradient>
          <radialGradient id={`${uid}-focusGlow`}>
            <stop offset="0%" stopColor="#f7dca3" stopOpacity="0.65" />
            <stop offset="60%" stopColor="#d8b27f" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#d8b27f" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="360" height="156" fill={`url(#${uid}-bg)`} />
        <rect width="360" height="156" fill={`url(#${uid}-warm)`} />
        <rect width="360" height="156" fill={`url(#${uid}-cool)`} />

        {/* 背景星野 */}
        {GUIDE_STARS.map(([x, y, rad, op, col, delay], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={rad}
            fill={col}
            className="dial-star"
            style={{ animationDelay: `${delay}s`, opacity: op }}
          />
        ))}

        {/* 经纬辅助线 */}
        <g stroke="rgba(216,178,127,0.08)" strokeWidth="0.6" fill="none">
          <line x1="20" y1={cy} x2="340" y2={cy} strokeDasharray="2 5" />
          <line x1={cx} y1="10" x2={cx} y2="146" strokeDasharray="2 5" />
          <circle cx={cx} cy={cy} r="64" />
        </g>

        {/* 外环缓速旋转黄铜刻度环 */}
        <g className="dial-reticle-cw" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <circle
            cx={cx}
            cy={cy}
            r="60"
            fill="none"
            stroke="rgba(216,178,127,0.22)"
            strokeWidth="0.7"
            strokeDasharray="1.5 6.8"
          />
        </g>

        {/* 主 24H 闭环轨道 */}
        <circle cx={cx} cy={cy} r={orbitR} fill="none" stroke="rgba(216,178,127,0.12)" strokeWidth="4" />
        <circle cx={cx} cy={cy} r={orbitR} fill="none" stroke={`url(#${uid}-orbit)`} strokeWidth="1.25" />

        {/* 内侧备用航道救援弧（不断线安全网） */}
        <path
          d={`M ${rescueStart.x.toFixed(1)} ${rescueStart.y.toFixed(1)} Q 136 ${cy} ${rescueEnd.x.toFixed(1)} ${rescueEnd.y.toFixed(1)}`}
          fill="none"
          stroke="#8fb0c9"
          strokeWidth="1.05"
          strokeDasharray="2.6 2.8"
          opacity="0.74"
        />
        <circle cx={rescueMidX} cy={cy} r="4.8" fill="rgba(143,176,201,0.16)" />
        <path
          d={`M ${(rescueMidX - 2.2).toFixed(1)} ${(cy + 1.8).toFixed(1)} L ${rescueMidX} ${(cy - 2.1).toFixed(1)} L ${(rescueMidX + 2.2).toFixed(1)} ${(cy + 1.8).toFixed(1)}`}
          fill="none"
          stroke="#bfe0f7"
          strokeWidth="1.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 顺时针方向微标 */}
        {flowArrows.map((a, i) => (
          <path
            key={i}
            d="M -2.2 -1.7 L 1.8 0 L -2.2 1.7"
            fill="none"
            stroke="rgba(242,217,172,0.58)"
            strokeWidth="0.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform={`translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${a.rot})`}
          />
        ))}

        {/* 中心星盘徽记 */}
        <circle cx={cx} cy={cy} r="20" fill="#090e17" stroke="rgba(216,178,127,0.22)" strokeWidth="0.8" />
        <path
          d={`M ${cx} ${cy - 13.5} L ${cx + 1.2} ${cy - 10.6} L ${cx + 4.1} ${cy - 9.4} L ${cx + 1.2} ${cy - 8.2} L ${cx} ${cy - 5.3} L ${cx - 1.2} ${cy - 8.2} L ${cx - 4.1} ${cy - 9.4} L ${cx - 1.2} ${cy - 10.6} Z`}
          fill="#e7c68c"
          opacity="0.88"
        />
        <text
          x={cx}
          y={cy + 5.5}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="600"
          letterSpacing="1.6"
          className="font-mono tabular-nums"
          fill="#f2ddb4"
        >
          24H
        </text>

        {/* 6 阶段星轨节点 + 清晰标签 */}
        {nodes.map((n) => {
          const isHighlight = n.idx === 2; // Deep Work 黄金焦段
          return (
            <g key={n.idx}>
              <line
                x1={n.tickX.toFixed(1)}
                y1={n.tickY.toFixed(1)}
                x2={n.tickX2.toFixed(1)}
                y2={n.tickY2.toFixed(1)}
                stroke={isHighlight ? "rgba(242,217,172,0.55)" : "rgba(216,178,127,0.24)"}
                strokeWidth="0.7"
              />
              {isHighlight && <circle cx={n.x} cy={n.y} r="13.5" fill={`url(#${uid}-focusGlow)`} />}
              <circle
                cx={n.x}
                cy={n.y}
                r={isHighlight ? 7.2 : 6.2}
                fill={isHighlight ? "#e9c68a" : "#111824"}
                stroke={isHighlight ? "#fff0cc" : "rgba(216,178,127,0.55)"}
                strokeWidth={isHighlight ? "1.1" : "0.9"}
              />
              <text
                x={n.x}
                y={n.y + 2.4}
                textAnchor="middle"
                fontSize="6.4"
                fontWeight="600"
                fill={isHighlight ? "#17120c" : "#dfc69c"}
              >
                {n.phaseNum}
              </text>
              <text
                x={n.labelX}
                y={n.labelY}
                textAnchor={n.onRight ? "start" : "end"}
                fontSize="9.2"
                fontWeight={isHighlight ? "600" : "400"}
                letterSpacing={lang === "en" ? "0.4" : "0.8"}
                fill={isHighlight ? "#f5dfb5" : "#b8c2cc"}
              >
                {r.guideLoopNodes[n.idx]}
              </text>
            </g>
          );
        })}
      </svg>

      {/* 底部图例条：极简双轨说明 */}
      <div className="flex items-center justify-between gap-3 border-t border-[#d8b27f]/12 bg-[#080c14]/90 px-3.5 py-1.5 text-[10px] tracking-[0.06em]">
        <span className="flex items-center gap-2 text-[#cbb38a]">
          <span className="inline-block h-[1.5px] w-4 rounded-full bg-gradient-to-r from-[#b9935f] to-[#f3dcb0]" aria-hidden="true" />
          <span>{r.guideDiagramCaption}</span>
        </span>
        <span className="flex items-center gap-2 text-[#98bad4]">
          <span className="inline-block w-4 border-t border-dashed border-[#8fb0c9]" aria-hidden="true" />
          <span>{r.guideDiagramRescue}</span>
        </span>
      </div>
    </div>
  );
}

function JournalOverview({
  lang,
  isFirstTime,
  onContinue,
}: {
  lang: "en" | "zh";
  isFirstTime: boolean;
  onContinue: () => void;
}) {
  const r = getRitualUI(lang);
  return (
    <div className="journal-page-in pb-1">
      <OrbitalLoopPlate lang={lang} />

      <div className="px-1">
        <p className="text-[11px] tracking-[0.12em] text-[#a79377]">{r.guideKicker}</p>
        <h3
          className="mt-1 text-[17.5px] font-medium leading-snug tracking-[0.02em] text-[#f2e6cf]"
          style={{ textWrap: "balance" }}
        >
          {r.guideHeadline}
        </h3>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#a6b0ba]">{r.guideLead}</p>

        {/* 三条核心自律机制：无嵌套卡片，用纤细黄铜发丝分隔 */}
        <ol className="mt-4 divide-y divide-[#d8b27f]/12 border-y border-[#d8b27f]/12">
          {r.guidePoints.map((pt) => (
            <li key={pt.num} className="flex items-start gap-3 py-3">
              <span className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums tracking-[0.08em] text-[#cfa974]">
                {pt.num}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium tracking-[0.02em] text-[#eae0ce]">{pt.title}</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[#95a0ab]">{pt.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={onContinue}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#e2c28f]/50 bg-[#d8b27f]/16 px-5 py-2.5 text-[12.5px] font-medium tracking-[0.1em] text-[#f5e1ba] transition duration-200 hover:border-[#ebd09f]/75 hover:bg-[#d8b27f]/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e5c796]/70"
          >
            <span>{isFirstTime ? r.guideCta : r.guideBackCta}</span>
            <span aria-hidden="true">→</span>
          </button>
          <p className="text-center text-[11px] tracking-[0.03em] text-[#78838f]">{r.guideFootnote}</p>
        </div>
      </div>
    </div>
  );
}

/* ================= 主手账抽屉 ================= */

const brassPill =
  "shrink-0 whitespace-nowrap rounded-full border border-[#d8b27f]/25 bg-[#d8b27f]/[0.07] px-3 py-1 text-[11px] tracking-[0.06em] text-[#dfc498] transition hover:border-[#d8b27f]/45 hover:bg-[#d8b27f]/[0.15] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60";

const bluePill =
  "shrink-0 whitespace-nowrap rounded-full border border-[#8fb0c9]/35 bg-[#8fb0c9]/[0.1] px-3 py-1 text-[11px] tracking-[0.06em] text-[#cbe2f3] transition hover:border-[#8fb0c9]/55 hover:bg-[#8fb0c9]/[0.2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60";

export function RitualPanel({ onClose, onWhisper, onSealReward }: RitualPanelProps) {
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const todayStats = useSave((s) => s.today);
  const seenJournalGuide = useSave((s) => s.seenJournalGuide);
  const voyagePhase = useVoyage((s) => s.phase);
  const voyageRunning = useVoyage((s) => s.running);
  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const r = getRitualUI(lang);

  const [showGuide, setShowGuide] = useState<boolean>(() => !seenJournalGuide);
  const [dayOffset, setDayOffset] = useState<-1 | 0 | 1>(0);
  const [activePhase, setActivePhase] = useState<RitualPhaseId>(() => {
    const ph = clock.phase;
    return ph === "prep" ? "review" : ph;
  });
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [degradeOpen, setDegradeOpen] = useState<Record<string, boolean>>({});
  const [syncedFlag, setSyncedFlag] = useState(false);

  const dismissGuide = () => {
    audio.poke("journal");
    if (!seenJournalGuide) updateSave({ seenJournalGuide: true });
    setShowGuide(false);
  };

  const toggleGuide = () => {
    audio.poke("journal");
    if (showGuide && !seenJournalGuide) updateSave({ seenJournalGuide: true });
    setShowGuide((v) => !v);
  };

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
    const snap = voyage.getSnap();
    const rescueMs = DEBUG ? 10_000 : 10 * 60_000;
    if (snap.phase === "idle") {
      voyage.startFocus(false, 10);
    } else if (snap.phase === "focus" && snap.durationMs === rescueMs) {
      if (!snap.running) voyage.resume();
    } else {
      voyage.stop(true);
      voyage.startFocus(false, 10);
    }
    onWhisper(r.rescueLaunchWhisper);
    onClose();
  };

  const launchNormalLeg = () => {
    if (activePhase === "morning" && plan.morning.mit.trim() && !plan.morning.mitLocked) {
      patch((cur) => ({
        ...cur,
        morning: { ...cur.morning, mitLocked: true },
      }));
    }
    const snap = voyage.getSnap();
    if (snap.phase === "idle") {
      voyage.startFocus(false);
    } else if (snap.phase === "rest") {
      voyage.skipRest();
    } else if (snap.phase === "focus") {
      if (!snap.running) {
        voyage.resume();
      } else {
        onWhisper(r.alreadyInFlightWhisper);
      }
    }
    onClose();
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
      {/* 手账眉标 + 导览按钮 + 备用航道开关 */}
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#d8b27f]/12 pb-2">
        <div className="flex items-center gap-2">
          <span className="text-[9.5px] tracking-[0.22em] text-[#9a886f]">{r.logSerial}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleGuide}
            aria-pressed={showGuide}
            aria-label={r.guideBtn}
            title={r.guideBtn}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
              showGuide
                ? "border-[#e2c28f]/55 bg-[#d8b27f]/18 text-[#f2d9ac]"
                : "border-[#d8b27f]/20 bg-white/[0.02] text-[#9b8d7a] hover:border-[#d8b27f]/45 hover:text-[#e5cfa7]"
            }`}
          >
            ?
          </button>
          {!showGuide && (
            <button
              type="button"
              onClick={() => {
                const next = !plan.emergency.active;
                audio.poke("journal");
                patch((cur) => ({ ...cur, emergency: { ...cur.emergency, active: next } }));
              }}
              aria-pressed={plan.emergency.active}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10.5px] tracking-[0.06em] transition ${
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
          )}
        </div>
      </div>

      {showGuide ? (
        <JournalOverview lang={lang} isFirstTime={!seenJournalGuide} onContinue={dismissGuide} />
      ) : (
        <>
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
                  className={`relative flex flex-1 flex-wrap items-baseline justify-center gap-x-1 px-1 pb-2 pt-0.5 text-center text-[11.5px] transition ${
                    active ? "text-[#edd4aa]" : "text-[#788592] hover:text-[#b7c2cd]"
                  }`}
                >
                  <span className="tracking-[0.04em]">{label}</span>
                  <span className="text-[10px] tabular-nums opacity-60">{formatShortDate(offset, lang)}</span>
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
            clockHour={clock.hour}
            clockMinute={clock.minute}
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
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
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
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[14px] font-medium tracking-[0.08em] text-[#ebe1cf]">
                      {activeMeta.num} · {activeMeta.title}
                    </h3>
                    {isCurrentActive && (
                      <span className="shrink-0 rounded-full border border-[#8fb0c9]/40 bg-[#8fb0c9]/15 px-1.5 py-px text-[9px] tracking-[0.12em] text-[#c3dff3]">
                        {r.currentBadge}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-[#8d8272]">
                    <span className="shrink-0 whitespace-nowrap tabular-nums tracking-[0.06em] text-[#b09d82]">{activeMeta.window}</span>
                    <span aria-hidden="true">·</span>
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
                        {voyagePhase === "focus"
                          ? voyageRunning
                            ? r.inFlightBtn
                            : r.resumeLegBtn
                          : r.mornStartFirstLeg}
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
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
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
                          <span className="shrink-0 text-[11.5px] font-medium tracking-[0.06em] text-[#cfc3b0]">
                            {r.deepRoundName(idx)}
                          </span>
                          <div className="ml-auto flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => patch((c) => ({ ...c, deep: { ...c.deep, activeRoundIdx: idx } }))}
                              className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] transition ${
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
                              className="whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] text-[#90b6d1] transition hover:bg-[#8fb0c9]/12 hover:text-[#cbe4f7]"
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
                      {voyagePhase === "focus"
                        ? voyageRunning
                          ? r.inFlightBtn
                          : r.resumeLegBtn
                        : r.deepLaunchRound}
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
                  <div className="grid grid-cols-[1.35fr_1fr] gap-3">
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
          <footer className="mt-5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
            <button
              type="button"
              disabled={phaseIdx <= 0}
              onClick={() => phaseIdx > 0 && selectPhase(RITUAL_PHASES[phaseIdx - 1])}
              className="min-w-0 text-left text-[11px] leading-tight tracking-[0.03em] text-[#8d9aa6] transition hover:text-[#e5cfa7] disabled:opacity-25"
            >
              ← {phaseIdx > 0 ? r.phases[RITUAL_PHASES[phaseIdx - 1]].title : r.prevPhase}
            </button>
            <div className="flex shrink-0 items-center gap-1.5">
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
              className="min-w-0 text-right text-[11px] leading-tight tracking-[0.03em] text-[#8d9aa6] transition hover:text-[#e5cfa7] disabled:opacity-25"
            >
              {phaseIdx < RITUAL_PHASES.length - 1 ? r.phases[RITUAL_PHASES[phaseIdx + 1]].title : r.nextPhase} →
            </button>
          </footer>
        </div>
      )}
        </>
      )}
    </Drawer>
  );
}

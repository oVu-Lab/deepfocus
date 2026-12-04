import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { fmtClock } from "../data/bodies";
import { getDestination, resolveTargetDestId } from "../data/destinations";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { sysTr } from "../system/systemI18n";

export type MiniWindowMode = "closed" | "pip" | "floating";

interface DocumentPictureInPictureApi {
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
}

interface WindowWithDocPiP extends Window {
  documentPictureInPicture?: DocumentPictureInPictureApi;
}

const MINI_CSS = `
@keyframes dsf-pip-breath {
  0%, 100% { opacity: 0.24; }
  50% { opacity: 0.56; }
}
@keyframes dsf-pip-spark {
  0% { opacity: 0; transform: scale(0.5); }
  35% { opacity: 1; transform: scale(1.35); }
  100% { opacity: 0; transform: scale(2.1); }
}
.dsf-pip-root {
  color-scheme: dark;
  background: radial-gradient(ellipse 90% 80% at 22% 16%, rgba(var(--planet-glow, 74, 142, 212), 0.14), transparent 70%),
              linear-gradient(165deg, #0b1019 0%, #070a11 100%);
  color: #cfd8e2;
  font-family: "Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", system-ui, sans-serif;
  transition: border-color 520ms cubic-bezier(0.37, 0, 0.63, 1), background 520ms cubic-bezier(0.37, 0, 0.63, 1);
}
.dsf-pip-phase-smooth {
  transition: color 500ms cubic-bezier(0.37, 0, 0.63, 1),
              stroke 500ms cubic-bezier(0.37, 0, 0.63, 1),
              background-color 500ms cubic-bezier(0.37, 0, 0.63, 1),
              border-color 500ms cubic-bezier(0.37, 0, 0.63, 1);
}
.dsf-pip-halo {
  will-change: opacity;
  animation: dsf-pip-breath 4.8s cubic-bezier(0.37, 0, 0.63, 1) infinite;
}
.dsf-pip-spark-dot {
  animation: dsf-pip-spark 620ms cubic-bezier(0.37, 0, 0.63, 1) forwards;
}
@media (prefers-reduced-motion: reduce) {
  .dsf-pip-halo { animation: none !important; opacity: 0.35 !important; }
  .dsf-pip-spark-dot { animation: none !important; }
  .dsf-pip-root, .dsf-pip-phase-smooth { transition-duration: 120ms !important; }
}
.dsf-pip-root[data-reduced="true"] .dsf-pip-halo {
  animation: none !important;
  opacity: 0.35 !important;
}
.dsf-pip-root[data-reduced="true"] .dsf-pip-spark-dot {
  animation: none !important;
}
`;

function copyStylesToPip(pipWin: Window, title: string, themeVars: Record<string, string>) {
  const doc = pipWin.document;
  doc.title = title;
  doc.documentElement.style.colorScheme = "dark";
  doc.documentElement.style.height = "100%";
  doc.body.style.margin = "0";
  doc.body.style.height = "100%";
  doc.body.style.overflow = "hidden";
  doc.body.style.background = "#070a11";

  for (const [k, v] of Object.entries(themeVars)) {
    doc.documentElement.style.setProperty(k, v);
  }

  // 复制主页面的样式表，保证字体、Tailwind 工具类与驾驶舱配色完全一致
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      if (sheet.cssRules) {
        const style = doc.createElement("style");
        let cssText = "";
        for (const rule of Array.from(sheet.cssRules)) {
          cssText += `${rule.cssText}\n`;
        }
        style.textContent = cssText;
        doc.head.appendChild(style);
      }
    } catch {
      if (sheet.href) {
        const link = doc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        doc.head.appendChild(link);
      }
    }
  }
}

export function useMiniPipController(opts: {
  title: string;
  themeVars: Record<string, string>;
  onFallbackWhisper: (reason: "unsupported" | "denied") => void;
}) {
  const [mode, setMode] = useState<MiniWindowMode>("closed");
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWinRef = useRef<Window | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const titleRef = useRef(opts.title);
  titleRef.current = opts.title;
  const themeVarsRef = useRef(opts.themeVars);
  themeVarsRef.current = opts.themeVars;
  const onFallbackRef = useRef(opts.onFallbackWhisper);
  onFallbackRef.current = opts.onFallbackWhisper;

  const close = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    const win = pipWinRef.current;
    pipWinRef.current = null;
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // ignore
      }
    }
    setPipContainer(null);
    setMode("closed");
  }, []);

  /** 必须由用户点击手势触发 */
  const toggle = useCallback(async () => {
    if (mode !== "closed") {
      close();
      return;
    }

    const docPip = (window as WindowWithDocPiP).documentPictureInPicture;
    if (!docPip || typeof docPip.requestWindow !== "function") {
      setMode("floating");
      onFallbackRef.current("unsupported");
      return;
    }

    try {
      const pipWin = await docPip.requestWindow({
        width: 344,
        height: 274,
      });
      copyStylesToPip(pipWin, titleRef.current, themeVarsRef.current);

      const mount = pipWin.document.createElement("div");
      mount.style.width = "100%";
      mount.style.height = "100%";
      pipWin.document.body.appendChild(mount);

      const onPageHide = () => {
        cleanupRef.current?.();
        cleanupRef.current = null;
        pipWinRef.current = null;
        setPipContainer(null);
        setMode("closed");
      };
      pipWin.addEventListener("pagehide", onPageHide);
      cleanupRef.current = () => {
        pipWin.removeEventListener("pagehide", onPageHide);
      };

      pipWinRef.current = pipWin;
      setPipContainer(mount);
      setMode("pip");
    } catch {
      // 沙盒 iframe 或权限被拒时自动降级为页内可拖动悬浮仪表，绝不报错白屏
      setMode("floating");
      onFallbackRef.current("denied");
    }
  }, [mode, close]);

  // 同步星球色相 CSS 变量与窗口标题至 PiP 文档
  useEffect(() => {
    const win = pipWinRef.current;
    if (!win || win.closed) return;
    win.document.title = opts.title;
    for (const [k, v] of Object.entries(opts.themeVars)) {
      win.document.documentElement.style.setProperty(k, v);
    }
  }, [opts.title, opts.themeVars]);

  // 主页面卸载或隐藏时彻底清理 PiP 监听器与窗口引用
  useEffect(() => {
    const onMainPageHide = () => {
      const win = pipWinRef.current;
      if (win && !win.closed) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("pagehide", onMainPageHide);
    return () => {
      window.removeEventListener("pagehide", onMainPageHide);
      cleanupRef.current?.();
      cleanupRef.current = null;
      const win = pipWinRef.current;
      pipWinRef.current = null;
      if (win && !win.closed) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return { mode, pipContainer, toggle, close };
}

/* ==================== 驾驶舱迷你仪表核心视图（PiP 与页内悬浮共享） ==================== */

function MiniGaugeContent({
  isFloating,
  reduced,
  onClose,
  onDragStart,
}: {
  isFloating: boolean;
  reduced: boolean;
  onClose: () => void;
  onDragStart?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const durationMs = useVoyage((s) => s.durationMs);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));

  const lang = useSave((s) => s.lang);
  const focusMin = useSave((s) => s.focusMin);
  const todos = useSave((s) => s.todos);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);

  const [sparkIds, setSparkIds] = useState<Record<string, number>>({});
  const sparkTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      sparkTimersRef.current.forEach((id) => window.clearTimeout(id));
      sparkTimersRef.current = [];
    };
  }, []);

  const st = sysTr(lang);
  const targetId = resolveTargetDestId(
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount
  );
  const dest = getDestination(phase === "focus" ? targetId : currentDestId);
  const destName = dest.text[lang].name;

  const isRest = phase === "rest";
  const isIdle = phase === "idle";
  const isPaused = !isIdle && !running;
  const totalSecs = isIdle
    ? DEBUG
      ? 10
      : focusMin * 60
    : Math.max(1, Math.round(durationMs / 1000));
  const shownSecs = isIdle ? totalSecs : secsLeft;
  const remainFrac = isIdle ? 1 : Math.min(1, Math.max(0, shownSecs / totalSecs));

  const R = 36;
  const CIRC = 2 * Math.PI * R;
  const dashOffset = CIRC * (1 - remainFrac);

  const ringStroke = isRest ? "#8fd2cc" : isPaused ? "#b8a991" : "#e5c48c";
  const phaseLabel =
    phase === "focus"
      ? running
        ? st.pipPhaseFocus
        : st.pipPhasePaused
      : phase === "rest"
        ? running
          ? st.pipPhaseRest
          : st.pipPhasePaused
        : st.pipPhaseIdle;

  // 稳定展示今日待办前 3 项，避免勾选瞬间列表跳动打断光点反馈
  const topTodos = useMemo(() => todos.slice(0, 3), [todos]);

  const toggleTodo = (id: string) => {
    const target = todos.find((t) => t.id === id);
    if (target && !target.done) {
      setSparkIds((prev) => ({ ...prev, [id]: Date.now() }));
      const tid = window.setTimeout(() => {
        setSparkIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }, 700);
      sparkTimersRef.current.push(tid);
    }
    updateSave((s) => ({
      todos: s.todos.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    }));
  };

  const handleSkip = () => {
    if (phase === "rest") voyage.skipRest();
    else if (phase === "focus") voyage.startBreak();
  };

  const primaryLabel = isIdle ? st.pipStart : running ? st.pipPause : st.pipResume;
  const skipLabel = isRest ? st.pipSkipRest : st.pipSkipToRest;

  return (
    <div
      data-reduced={reduced ? "true" : "false"}
      data-testid="mini-pip-instrument"
      data-phase={phase}
      className={`dsf-pip-root flex h-full w-full flex-col justify-between overflow-hidden p-3 text-[#cfd8e2] ${
        isFloating
          ? "rounded-[12px] border border-[#d8b27f]/30 shadow-[0_14px_38px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(248,224,182,0.12)]"
          : "border border-white/[0.08]"
      }`}
    >
      <style>{MINI_CSS}</style>

      {/* 顶部舱段抬头栏（悬浮模式可拖拽） */}
      <div
        onPointerDown={onDragStart}
        title={isFloating ? st.pipDragHint : undefined}
        className={`flex items-center justify-between gap-2 border-b border-white/[0.07] pb-1.5 ${
          isFloating ? "cursor-grab select-none touch-none active:cursor-grabbing" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="dsf-pip-phase-smooth h-1.5 w-1.5 shrink-0 rotate-45"
            style={{
              backgroundColor: ringStroke,
              boxShadow: running ? `0 0 8px ${ringStroke}` : "none",
            }}
          />
          <span
            className="dsf-pip-phase-smooth truncate text-[11px] font-medium tracking-[0.08em]"
            style={{ color: isRest ? "#b8e6e1" : "#ebd4ad" }}
          >
            {phaseLabel}
          </span>
          <span aria-hidden="true" className="text-[10px] text-[#5e6e7d]">
            ·
          </span>
          <span className="truncate font-mono-tech text-[10px] text-[#8d9dab]">{destName}</span>
        </div>

        <button
          type="button"
          data-testid="mini-pip-close-btn"
          onClick={onClose}
          aria-label={st.pipCloseAria}
          className="-mr-1.5 -my-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] text-[#8393a3] transition hover:bg-white/[0.08] hover:text-[#e5eef6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>

      {/* 中部主体：左侧环形呼吸仪表 + 右侧今日待办前 3 项 */}
      <div className="my-2 flex min-h-0 flex-1 items-center gap-3">
        {/* 环形计时仪表 */}
        <div className="relative flex h-[88px] w-[88px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 88 88" className="h-full w-full" aria-hidden="true">
            {/* 呼吸光晕环 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke={ringStroke}
              strokeWidth="6"
              strokeDasharray={CIRC}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 44 44)"
              className={`dsf-pip-phase-smooth ${running ? "dsf-pip-halo" : "opacity-20"}`}
            />
            {/* 底轨 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="2.4"
            />
            {/* 精确进度弧 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke={ringStroke}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 44 44)"
              className="dsf-pip-phase-smooth"
              style={{
                transition:
                  "stroke-dashoffset 600ms cubic-bezier(0.37, 0, 0.63, 1), stroke 500ms cubic-bezier(0.37, 0, 0.63, 1)",
              }}
            />
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span
              data-testid="mini-pip-clock"
              className="font-mono-tech text-[17px] font-medium leading-none tracking-[0.06em] tabular-nums text-[#f0f5fa]"
            >
              {fmtClock(shownSecs)}
            </span>
          </div>
        </div>

        {/* 右侧待办前 3 项 */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center overflow-y-auto">
          <div className="mb-1 flex items-center justify-between text-[9.5px] font-mono-tech tracking-[0.14em] text-[#738392]">
            <span>{st.pipTodosHeading}</span>
            <span className="tabular-nums">
              {todos.filter((t) => t.done).length}/{todos.length}
            </span>
          </div>

          {topTodos.length === 0 ? (
            <p className="m-0 py-2 text-[11px] leading-snug text-[#6b7b89]">{st.pipTodosEmpty}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {topTodos.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={item.done}
                    onClick={() => toggleTodo(item.id)}
                    className="group relative flex min-h-[40px] w-full items-center gap-2 rounded-[5px] px-1.5 py-1 text-left transition hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
                  >
                    <span
                      className={`relative flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border transition ${
                        item.done
                          ? "border-[#e0c39b]/65 bg-[#e0c39b]/22"
                          : "border-white/25 group-hover:border-[#e0c39b]/55"
                      }`}
                    >
                      {item.done && (
                        <span className="h-1.5 w-1.5 rounded-[1px] bg-[#f0d6a8] shadow-[0_0_6px_rgba(240,214,168,0.65)]" />
                      )}
                      {sparkIds[item.id] && (
                        <span
                          aria-hidden="true"
                          className="dsf-pip-spark-dot pointer-events-none absolute -inset-1.5 rounded-full border border-[#f2d6a2]"
                        />
                      )}
                    </span>
                    <span
                      className={`min-w-0 flex-1 truncate text-[11.5px] leading-tight transition ${
                        item.done
                          ? "text-[#637280] line-through decoration-white/20"
                          : "text-[#d5dee7]"
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 底部触控友好操作条（>= 40px 高度，键盘焦点清晰） */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="mini-pip-primary-btn"
          onClick={() => voyage.toggle()}
          aria-label={primaryLabel}
          className={`dsf-pip-phase-smooth flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[12px] font-medium tracking-[0.06em] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8c68b]/80 ${
            isRest
              ? "border-[#8fd2cc]/45 bg-[#8fd2cc]/14 text-[#d5f3f0] hover:bg-[#8fd2cc]/22"
              : "border-[#d8b27f]/45 bg-[#d8b27f]/14 text-[#f3dfb8] hover:bg-[#d8b27f]/22"
          }`}
        >
          {running ? (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
              <rect x="2" y="1.5" width="2.1" height="7" rx="0.5" />
              <rect x="5.9" y="1.5" width="2.1" height="7" rx="0.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
              <path d="M2.2 1.4 L8.6 5 L2.2 8.6 Z" />
            </svg>
          )}
          <span className="whitespace-nowrap">{primaryLabel}</span>
        </button>

        {!isIdle && (
          <button
            type="button"
            onClick={handleSkip}
            aria-label={skipLabel}
            className="flex min-h-[40px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-white/[0.12] bg-white/[0.03] px-3 text-[11.5px] text-[#b4c1ce] transition hover:border-white/22 hover:bg-white/[0.07] hover:text-[#e8eff6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            <svg
              viewBox="0 0 14 14"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 3.5l5 3.5-5 3.5V3.5z" />
              <path d="M10.5 3.5v7" />
            </svg>
            <span>{skipLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ==================== 外部渲染壳：自动在 PiP Portal 与可拖动页内悬浮间切换 ==================== */

export function MiniPipWindow({
  mode,
  pipContainer,
  reduced,
  themeVars,
  onClose,
}: {
  mode: MiniWindowMode;
  pipContainer: HTMLElement | null;
  reduced: boolean;
  themeVars: Record<string, string>;
  onClose: () => void;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [mode]);

  const handleDragStart = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    const clamp = (x: number, y: number) => ({
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - rect.width - 8)),
      y: Math.min(Math.max(52, y), Math.max(52, window.innerHeight - rect.height - 8)),
    });

    const onMove = (ev: PointerEvent) => {
      const next = clamp(ev.clientX - offsetX, ev.clientY - offsetY);
      setPos(next);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  }, []);

  if (mode === "closed") return null;

  if (mode === "pip" && pipContainer) {
    return createPortal(
      <MiniGaugeContent isFloating={false} reduced={reduced} onClose={onClose} />,
      pipContainer
    );
  }

  // 自动降级：页内可拖动悬浮驾驶舱小组件
  const floatStyle: CSSProperties = {
    ...(themeVars as CSSProperties),
    ...(pos
      ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
      : { right: 16, top: 58 }),
  };

  return (
    <div
      ref={boxRef}
      role="region"
      aria-label="Floating Mini Instrument"
      style={floatStyle}
      className="fixed z-30 h-[274px] w-[min(344px,calc(100vw-24px))]"
    >
      <MiniGaugeContent
        isFloating
        reduced={reduced}
        onClose={onClose}
        onDragStart={handleDragStart}
      />
    </div>
  );
}

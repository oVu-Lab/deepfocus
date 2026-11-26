import { useSyncExternalStore } from "react";
import { BODIES, fmtClock, originIdx, targetIdx } from "../data/bodies";
import { emptyDailyPlan, getClockSnap, getHudAnchor, subscribeClock } from "../game/ritual";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { BODY_TEXT, UI, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";

interface HudProps {
  dnd: boolean;
  whisper: { text: string; key: number };
  onOpenJournal: () => void;
}

const btn =
  "pointer-events-auto whitespace-nowrap rounded-full border border-white/[0.12] bg-[#090d14]/55 px-4 py-1.5 text-[12.5px] tracking-[0.12em] text-[#aab6c2] transition hover:border-white/25 hover:bg-white/[0.08] hover:text-[#d6dde4] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60";

export function Hud({ dnd, whisper, onOpenJournal }: HudProps) {
  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const autoPaused = useVoyage((s) => s.autoPaused);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));
  const sp1000 = useVoyage((s) => Math.round(s.sp * 1000));
  const legP1000 = useVoyage((s) => Math.round(s.legP * 1000));
  const showTime = useSave((s) => s.showTime);
  const arrived = useSave((s) => s.arrived);
  const focusMin = useSave((s) => s.focusMin);
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const t = UI[lang];
  const r = getRitualUI(lang);

  const origin = BODIES[originIdx(arrived)];
  const target = BODIES[targetIdx(arrived)];
  const originText = BODY_TEXT[origin.id][lang];
  const targetText = BODY_TEXT[target.id][lang];
  const idleSecs = DEBUG ? 10 : focusMin * 60;
  const shownSecs = phase === "idle" ? idleSecs : secsLeft;
  const paused = phase !== "idle" && !running;

  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const anchor = getHudAnchor(todayPlan, clock.phase);

  let caption = "";
  if (autoPaused) caption = t.hudAutoPaused;
  else if (phase === "idle") caption = t.hudDockedAt(originText.station);
  else if (phase === "focus") {
    const remainKm = (1 - legP1000 / 1000) * target.legKm;
    caption = t.hudToTarget(paused, targetText.name, fmtKmLocalized(remainKm, lang));
  } else caption = t.hudResting(paused, originText.station);

  const progress = phase === "idle" ? 0 : sp1000 / 1000;
  const mainLabel = phase === "idle" ? t.btnLaunch : running ? t.btnPause : t.btnResume;

  const toggleTime = () => updateSave({ showTime: !showTime });

  const anchorTag = anchor
    ? anchor.kind === "emergency"
      ? r.hudEmergencyTag
      : anchor.kind === "degraded"
        ? r.hudDegradedTag
        : anchor.kind === "round"
          ? r.hudRoundTag
          : anchor.kind === "mit"
            ? r.hudMitTag
            : r.hudPrepTag
    : null;

  const anchorText = anchor
    ? anchor.text || (anchor.kind === "emergency" ? r.hudEmergencyFallback : "")
    : "";

  return (
    <div className="hud-text pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center px-3 text-center max-[700px]:bottom-2">
      {/* 轻声提示 */}
      <div className="relative mb-1 h-5 w-full">
        {whisper.text && !dnd && (
          <div key={whisper.key} className="whisper absolute inset-x-0 bottom-0 mx-auto w-full max-w-[560px] text-[12.5px] leading-snug tracking-[0.06em] text-[#d9c4a4]">
            {whisper.text}
          </div>
        )}
      </div>

      {/* 舷窗联动：当前 MIT / 本轮交付承诺 / 急救微交付 */}
      {!dnd && anchor && anchorText && (
        <button
          type="button"
          onClick={onOpenJournal}
          className={`pointer-events-auto mb-1.5 inline-flex max-w-[min(560px,92vw)] items-center gap-1.5 rounded-2xl border px-3 py-0.5 text-left text-[11.5px] leading-snug transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60 ${
            anchor.kind === "emergency"
              ? "border-[#8fb0c9]/35 bg-[#0a131c]/70 text-[#c5e0f4]"
              : "border-[#d8b27f]/25 bg-[#0c1016]/65 text-[#d9c7aa]"
          }`}
        >
          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-px text-[9.5px] tracking-[0.1em] ${
              anchor.kind === "emergency"
                ? "bg-[#8fb0c9]/20 text-[#bfe0f7]"
                : "bg-[#d8b27f]/15 text-[#e6cca0]"
            }`}
          >
            {anchorTag}
          </span>
          <span className="break-words">{anchorText}</span>
        </button>
      )}

      {!dnd && (
        <div
          className={`hud-caption mb-0.5 text-[11.5px] text-[#9db0c0]/60 ${
            lang === "en" ? "tracking-[0.12em]" : "tracking-[0.22em]"
          }`}
        >
          {caption}
        </div>
      )}

      <button
        onClick={toggleTime}
        aria-label={showTime ? t.hideTime : t.showTime}
        title={showTime ? t.hideTime : t.showTime}
        className={`pointer-events-auto rounded-lg px-3 py-0.5 font-extralight tabular-nums text-[#cfdbe6] transition-opacity duration-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/40 ${
          dnd ? "opacity-[0.2] hover:opacity-[0.3]" : showTime ? "opacity-[0.42] hover:opacity-70" : "opacity-[0.18] hover:opacity-50"
        }`}
        style={{ fontSize: "clamp(22px, 4.4vmin, 34px)", letterSpacing: "0.12em" }}
      >
        {showTime || dnd ? fmtClock(shownSecs) : <span className="text-[12px] tracking-[0.3em]">· · ·</span>}
      </button>

      {/* 一根极细的进度线：即使隐藏数字也能感知航程 */}
      <div className={`mt-1 h-px w-[min(150px,40vw)] overflow-hidden rounded bg-white/[0.07] transition-opacity duration-700 ${dnd ? "opacity-40" : "opacity-100"}`}>
        <div className="h-full bg-[#9cc0d9]/50" style={{ width: `${progress * 100}%`, transition: "width .6s linear" }} />
      </div>

      {!dnd && (
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2.5">
          <button className={btn} onClick={() => voyage.toggle()}>
            {mainLabel}
          </button>
          {phase === "rest" && (
            <button className={btn} onClick={() => voyage.skipRest()}>
              {t.btnSkipRest}
            </button>
          )}
          {phase !== "idle" && (
            <button className={btn} onClick={() => voyage.stop()} title={t.btnDockTitle}>
              {t.btnDock}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ================= 顶部工具栏 ================= */

export type PanelId = "sound" | "ritual" | "todo" | "chart" | "album" | "log" | null;

interface ToolbarProps {
  panel: PanelId;
  muted: boolean;
  newCards: boolean;
  newConstellations?: boolean;
  journalPulse?: boolean;
  onPanel: (p: PanelId) => void;
  onDnd: () => void;
}

const icon = {
  className: "h-[17px] w-[17px]",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function LangSwitch({ className = "" }: { className?: string }) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  return (
    <div
      className={`flex shrink-0 items-center gap-0.5 rounded-full border border-[#d8b27f]/35 bg-[#0c121e]/85 p-0.5 shadow-[0_4px_16px_rgba(0,0,0,0.38)] backdrop-blur-sm ${className}`}
      role="group"
      aria-label={t.tbLang}
    >
      <svg
        viewBox="0 0 20 20"
        className="ml-1.5 mr-0.5 h-3.5 w-3.5 shrink-0 text-[#d8b27f]/80 max-[440px]:hidden"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="7" />
        <path d="M3.4 10h13.2M10 3a10.5 10.5 0 0 1 2.7 7 10.5 10.5 0 0 1-2.7 7 10.5 10.5 0 0 1-2.7-7A10.5 10.5 0 0 1 10 3Z" />
      </svg>
      <button
        type="button"
        onClick={() => updateSave({ lang: "zh" })}
        aria-pressed={lang === "zh"}
        className={`rounded-full px-2 py-1 text-[11px] leading-none tracking-[0.06em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
          lang === "zh"
            ? "bg-[#d8b27f]/22 text-[#f2dbb3]"
            : "text-[#8394a6] hover:text-[#cfd9e4]"
        }`}
      >
        中文
      </button>
      <button
        type="button"
        onClick={() => updateSave({ lang: "en" })}
        aria-pressed={lang === "en"}
        className={`rounded-full px-2 py-1 text-[11px] leading-none tracking-[0.08em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
          lang === "en"
            ? "bg-[#d8b27f]/22 text-[#f2dbb3]"
            : "text-[#8394a6] hover:text-[#cfd9e4]"
        }`}
      >
        EN
      </button>
    </div>
  );
}

export function Toolbar({ panel, muted, newCards, newConstellations, journalPulse, onPanel, onDnd }: ToolbarProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const toggle = (p: Exclude<PanelId, null>) => onPanel(panel === p ? null : p);

  return (
    <nav className="flex shrink-0 items-center gap-0.5" aria-label={t.toolbarAria}>
      <LangSwitch className="mr-1.5" />
      <button className="tb" aria-label={t.tbSound} title={t.tbSound} aria-pressed={panel === "sound"} onClick={() => toggle("sound")}>
        {muted ? (
          <svg {...icon}>
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            <path d="M16 9.5l5 5M21 9.5l-5 5" />
          </svg>
        ) : (
          <svg {...icon}>
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />
          </svg>
        )}
      </button>
      <button className="tb relative" aria-label={t.tbJournal} title={t.tbJournal} aria-pressed={panel === "ritual"} onClick={() => toggle("ritual")}>
        <svg {...icon}>
          <path d="M5 4.5h11.5A2.5 2.5 0 0119 7v12.5H7.5A2.5 2.5 0 005 22V4.5z" />
          <path d="M5 19.5h14" />
          <path d="M9 9h6M9 12.5h4.5" />
        </svg>
        {journalPulse && <span className="dot" />}
      </button>
      <button className="tb" aria-label={t.tbTodo} title={t.tbTodo} aria-pressed={panel === "todo"} onClick={() => toggle("todo")}>
        <svg {...icon}>
          <path d="M9 6.5h11M9 12h11M9 17.5h11" />
          <path d="M3.8 6.5l1.1 1.1 2-2.2M3.8 12l1.1 1.1 2-2.2M3.8 17.5l1.1 1.1 2-2.2" />
        </svg>
      </button>
      <button className="tb relative" aria-label={t.tbChart} title={t.tbChart} aria-pressed={panel === "chart"} onClick={() => toggle("chart")}>
        <svg {...icon}>
          <path d="M5 16.5l4.2-6.2 5.4 2.2 4.4-6" />
          <circle cx="5" cy="16.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="10.3" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="19" cy="6.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
        {newConstellations && <span className="dot" />}
      </button>
      <button className="tb relative" aria-label={t.tbAlbum} title={t.tbAlbum} aria-pressed={panel === "album"} onClick={() => toggle("album")}>
        <svg {...icon}>
          <rect x="3" y="5.5" width="18" height="13" rx="2" />
          <path d="M3.5 15l5-4.5 4 3.5 3-2.5 5 4" />
          <circle cx="16.5" cy="9.5" r="1" />
        </svg>
        {newCards && <span className="dot" />}
      </button>
      <button className="tb" aria-label={t.tbLog} title={t.tbLog} aria-pressed={panel === "log"} onClick={() => toggle("log")}>
        <svg {...icon}>
          <path d="M5 19V11M12 19V5M19 19v-6" />
        </svg>
      </button>
      <button className="tb" aria-label={t.tbDnd} title={t.tbDnd} onClick={onDnd}>
        <svg {...icon}>
          <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
        </svg>
      </button>
    </nav>
  );
}

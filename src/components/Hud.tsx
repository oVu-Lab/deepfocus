import { useSyncExternalStore } from "react";
import { fmtClock } from "../data/bodies";
import {
  fmtLyLocalized,
  getDestination,
  getSectorGateInfo,
  resolveTargetDestId,
} from "../data/destinations";
import { emptyDailyPlan, getClockSnap, getHudAnchor, subscribeClock } from "../game/ritual";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { UI, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";
import { sysTr } from "../system/systemI18n";

interface HudProps {
  dnd: boolean;
  whisper: { text: string; key: number };
  ceremonyOpen?: boolean;
  canAddTakeaway?: boolean;
  onOpenTakeaway?: () => void;
  onOpenJournal: () => void;
  onEngageWarp?: (gate: "heliopause" | "horizon") => void;
}

export function Hud({
  dnd,
  whisper,
  ceremonyOpen = false,
  canAddTakeaway = false,
  onOpenTakeaway,
  onOpenJournal,
  onEngageWarp,
}: HudProps) {
  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const autoPaused = useVoyage((s) => s.autoPaused);
  const warping = useVoyage((s) => s.warping);
  const warpTargetSector = useVoyage((s) => s.warpTargetSector);
  const warpGate = useVoyage((s) => s.warpGate);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));
  const legP1000 = useVoyage((s) => Math.round(s.legP * 1000));
  const showTime = useSave((s) => s.showTime);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const focusMin = useSave((s) => s.focusMin);
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const t = UI[lang];
  const r = getRitualUI(lang);

  const origin = getDestination(currentDestId);
  const targetId = resolveTargetDestId(currentDestId, plannedDestId, unlockedSectors, frontierCount);
  const target = getDestination(targetId);
  const originText = origin.text[lang];
  const targetText = target.text[lang];
  const gateInfo = getSectorGateInfo(currentDestId, unlockedSectors);

  const idleSecs = DEBUG ? 10 : focusMin * 60;
  const shownSecs = phase === "idle" ? idleSecs : secsLeft;
  const paused = phase !== "idle" && !running;
  const cruising = phase === "focus" && running;
  const resting = phase === "rest";

  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const anchor = getHudAnchor(todayPlan, clock.phase);

  let caption = "";
  if (warping) {
    if (warpGate === "heliopause") caption = t.hudWarpingHeliopause;
    else if (warpGate === "horizon") caption = t.hudWarpingHorizon;
    else caption = t.hudWarpingTransit(t.sectorNames[warpTargetSector ?? target.sector]);
  } else if (autoPaused) {
    caption = t.hudAutoPaused;
  } else if (phase === "idle") {
    caption = t.hudDockedAt(originText.station);
  } else if (phase === "focus") {
    const remainFrac = Math.max(0, 1 - legP1000 / 1000);
    const remainLabel =
      target.sector === "sol"
        ? fmtKmLocalized(remainFrac * target.legKm, lang)
        : fmtLyLocalized(remainFrac * target.legLy, lang);
    caption = t.hudToTarget(paused, targetText.name, remainLabel);
  } else {
    caption = t.hudResting(paused, originText.station);
  }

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
    <div
      className={`hud-text pointer-events-none absolute inset-x-0 bottom-[56px] z-10 flex flex-col items-center px-3 text-center transition-opacity duration-700 max-[700px]:bottom-[50px] ${
        ceremonyOpen ? "opacity-0" : cruising && !dnd ? "hud-cruise-calm" : "opacity-100"
      }`}
      aria-hidden={ceremonyOpen}
    >
      {/* Poetic whisper line */}
      <div className="relative mb-0.5 h-5 w-full">
        {whisper.text && !dnd && !ceremonyOpen && (
          <div key={whisper.key} className="whisper absolute inset-x-0 bottom-0 mx-auto w-full max-w-[540px] text-[12px] leading-snug tracking-[0.06em] text-[#e5cfa8]">
            {whisper.text}
          </div>
        )}
      </div>

      {/* Quiet custom-course inline strip when a custom destination is plotted */}
      {!dnd && !ceremonyOpen && !warping && phase !== "focus" && plannedDestId && (
        <div className="pointer-events-auto mb-0.5 inline-flex items-center gap-2 text-[10.5px] tracking-[0.08em] text-[#d8c39d]/90">
          <span className="font-mono-tech text-[#e8c68b]">✦ {t.hudCustomCourse(targetText.name)}</span>
          <button
            type="button"
            onClick={() => voyage.plotCourse(null)}
            className="text-[10px] text-[#8da0b2] underline-offset-4 transition hover:text-[#e5cfa8] hover:underline"
          >
            {t.hudClearCourse}
          </button>
        </div>
      )}

      {/* Unboxed hairline brass ritual anchor */}
      {!dnd && !ceremonyOpen && !warping && anchor && anchorText && (
        <button
          type="button"
          onClick={onOpenJournal}
          className={`group pointer-events-auto mb-0.5 inline-flex max-w-[min(480px,88vw)] items-center gap-2 px-1.5 py-0.5 text-left text-[11px] leading-snug transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
            anchor.kind === "emergency"
              ? "text-[#b8daf0] hover:text-[#e0f2ff]"
              : "text-[#e3d2b4]/92 hover:text-[#fff0d2]"
          }`}
        >
          <span
            aria-hidden="true"
            className="hidden h-px w-5 shrink-0 bg-gradient-to-r from-transparent to-[#d8b27f]/55 sm:block"
          />
          <svg viewBox="0 0 8 8" className="h-2 w-2 shrink-0" aria-hidden="true">
            <path
              d="M4 0.4 L5.2 2.8 L7.6 4 L5.2 5.2 L4 7.6 L2.8 5.2 L0.4 4 L2.8 2.8 Z"
              fill={anchor.kind === "emergency" ? "#9ccce8" : "#e5c38b"}
              opacity="0.95"
            />
          </svg>
          <span
            className={`shrink-0 whitespace-nowrap font-mono-tech text-[9.5px] tracking-[0.1em] ${
              anchor.kind === "emergency" ? "text-[#9ccce8]" : "text-[#e5c38b]"
            }`}
          >
            {anchorTag}
          </span>
          <span className="shrink-0 text-[#d8b27f]/50" aria-hidden="true">
            ·
          </span>
          <span className="truncate underline-offset-4 group-hover:underline">{anchorText}</span>
          <span
            aria-hidden="true"
            className="hidden h-px w-5 shrink-0 bg-gradient-to-l from-transparent to-[#d8b27f]/55 sm:block"
          />
        </button>
      )}

      {/* Clean Centered Horizon Timer & Route Telemetry */}
      <div className="relative flex flex-col items-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-10 -inset-y-2 bg-[radial-gradient(ellipse_70%_80%_at_50%_55%,rgba(4,8,16,0.58)_0%,rgba(5,9,18,0.22)_58%,transparent_82%)]"
        />

        {warping ? (
          <div className="relative flex flex-col items-center py-1">
            <div className="warp-pulse-line h-[1.5px] w-36 bg-gradient-to-r from-transparent via-[#f3d49a] to-transparent" />
            <div className="mt-1.5 font-mono-tech text-[11px] tracking-[0.2em] text-[#f2dfb9]">
              {caption}
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleTime}
              disabled={ceremonyOpen}
              tabIndex={ceremonyOpen ? -1 : undefined}
              aria-label={showTime ? t.hideTime : t.showTime}
              title={showTime ? t.hideTime : t.showTime}
              className={`relative ${ceremonyOpen ? "pointer-events-none" : "pointer-events-auto"} rounded-[5px] px-2.5 py-0.5 font-mono-tech font-normal leading-none tabular-nums text-[#f2f7fc] transition-opacity duration-500 [text-shadow:0_2px_12px_rgba(2,5,10,0.98)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c088]/65 ${
                dnd
                  ? "opacity-[0.22] hover:opacity-[0.38]"
                  : showTime
                    ? "opacity-[0.95] hover:opacity-100"
                    : "opacity-[0.28] hover:opacity-65"
              }`}
              style={{ fontSize: "clamp(19px, 3.2vmin, 25px)", letterSpacing: "0.14em" }}
            >
              {showTime || dnd ? fmtClock(shownSecs) : <span className="text-[11px] tracking-[0.32em]">· · ·</span>}
            </button>

            {!dnd && (
              <div
                className={`hud-caption relative mt-1 text-[10.5px] text-[#c8d8e8]/90 [text-shadow:0_1px_8px_rgba(2,5,10,0.98)] ${
                  lang === "en" ? "tracking-[0.12em]" : "tracking-[0.18em]"
                }`}
              >
                {caption}
              </div>
            )}
          </>
        )}
      </div>

      {/* Unified Sculpted Brass & Obsidian Instrument Controls */}
      {!dnd && !ceremonyOpen && !warping && (
        <div className="relative mt-1.5 flex flex-wrap items-center justify-center gap-2">
          <span
            aria-hidden="true"
            className="hidden h-px w-8 bg-gradient-to-r from-transparent to-[#d8b27f]/45 sm:block"
          />

          <button
            type="button"
            onClick={() => voyage.toggle()}
            className={`hud-key ${
              phase === "idle" || paused
                ? "hud-key-brass"
                : resting
                  ? "hud-key-port"
                  : "hud-key-cruise"
            }`}
          >
            {running ? (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0 fill-current opacity-85" aria-hidden="true">
                <rect x="2" y="1.6" width="2.1" height="6.8" rx="0.5" />
                <rect x="5.9" y="1.6" width="2.1" height="6.8" rx="0.5" />
              </svg>
            ) : (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0 fill-current opacity-90" aria-hidden="true">
                <path d="M2.2 1.4 L8.6 5 L2.2 8.6 Z" />
              </svg>
            )}
            <span>{mainLabel}</span>
          </button>

          {/* Interactive Sector Gate Warp Jump button when docked at Pluto or Gargantua Horizon */}
          {phase !== "focus" && gateInfo && onEngageWarp && (
            <button
              type="button"
              onClick={() => onEngageWarp(gateInfo.gate)}
              className="hud-key hud-key-warp"
            >
              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0 fill-current" aria-hidden="true">
                <path d="M6 0.8L7.4 4.6L11.2 6L7.4 7.4L6 11.2L4.6 7.4L0.8 6L4.6 4.6Z" />
              </svg>
              <span>{gateInfo.gate === "heliopause" ? t.btnWarpJump : t.btnHorizonJump}</span>
            </button>
          )}

          {phase === "rest" && (
            <button
              type="button"
              className="hud-key hud-key-secondary"
              onClick={() => voyage.skipRest()}
            >
              {t.btnSkipRest}
            </button>
          )}

          {phase !== "idle" && (
            <button
              type="button"
              className="hud-key hud-key-secondary"
              title={t.btnDockTitle}
              onClick={() => voyage.stop()}
            >
              {t.btnDock}
            </button>
          )}

          {phase === "rest" && canAddTakeaway && onOpenTakeaway && (
            <button
              type="button"
              onClick={onOpenTakeaway}
              className="hud-key hud-key-note"
            >
              <span aria-hidden="true">✎</span>
              <span>{t.hudAddTakeaway}</span>
            </button>
          )}

          <span
            aria-hidden="true"
            className="hidden h-px w-8 bg-gradient-to-l from-transparent to-[#d8b27f]/45 sm:block"
          />
        </div>
      )}
    </div>
  );
}

/* ================= 顶部工具栏 ================= */

export type PanelId = "sound" | "ritual" | "todo" | "chart" | "album" | "log" | "guide" | null;

interface ToolbarProps {
  panel: PanelId;
  muted: boolean;
  miniOpen: boolean;
  newCards: boolean;
  newConstellations?: boolean;
  journalPulse?: boolean;
  logStampedPulse?: boolean;
  onPanel: (p: PanelId) => void;
  onToggleMini: () => void;
  onDnd: () => void;
}

const icon = {
  className: "h-[16px] w-[16px] shrink-0",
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
      className={`flex shrink-0 items-center gap-0.5 rounded-[5px] border border-[#d8b27f]/30 bg-[#0b1019]/85 p-0.5 shadow-[0_4px_14px_rgba(0,0,0,0.38)] backdrop-blur-sm ${className}`}
      role="group"
      aria-label={t.tbLang}
    >
      <svg
        viewBox="0 0 20 20"
        className="ml-1 mr-0.5 h-3.5 w-3.5 shrink-0 text-[#d8b27f]/75 max-[440px]:hidden"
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
        className={`rounded-[3px] px-2 py-1 text-[10.5px] leading-none tracking-[0.06em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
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
        className={`rounded-[3px] px-2 py-1 font-mono-tech text-[10.5px] leading-none tracking-[0.08em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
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

export function Toolbar({
  panel,
  muted,
  miniOpen,
  newCards,
  newConstellations,
  journalPulse,
  logStampedPulse,
  onPanel,
  onToggleMini,
  onDnd,
}: ToolbarProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const st = sysTr(lang);
  const toggle = (p: Exclude<PanelId, null>) => onPanel(panel === p ? null : p);

  return (
    <nav className="flex shrink-0 items-center gap-0.5 lg:gap-1" aria-label={t.toolbarAria}>
      <LangSwitch className="mr-1" />
      <button className="tb" data-tip={t.tbSound} aria-label={t.tbSound} title={t.tbSound} aria-pressed={panel === "sound"} onClick={() => toggle("sound")}>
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
        <span className="tb-lbl">{t.tbSoundShort}</span>
      </button>
      <button className="tb relative" data-tip={t.tbJournal} aria-label={t.tbJournal} title={t.tbJournal} aria-pressed={panel === "ritual"} onClick={() => toggle("ritual")}>
        <svg {...icon}>
          <path d="M5 4.5h11.5A2.5 2.5 0 0119 7v12.5H7.5A2.5 2.5 0 005 22V4.5z" />
          <path d="M5 19.5h14" />
          <path d="M9 9h6M9 12.5h4.5" />
        </svg>
        <span className="tb-lbl">{t.tbJournalShort}</span>
        {journalPulse && <span className="dot" />}
      </button>
      <button className="tb" data-tip={t.tbTodo} aria-label={t.tbTodo} title={t.tbTodo} aria-pressed={panel === "todo"} onClick={() => toggle("todo")}>
        <svg {...icon}>
          <path d="M9 6.5h11M9 12h11M9 17.5h11" />
          <path d="M3.8 6.5l1.1 1.1 2-2.2M3.8 12l1.1 1.1 2-2.2M3.8 17.5l1.1 1.1 2-2.2" />
        </svg>
        <span className="tb-lbl">{t.tbTodoShort}</span>
      </button>
      <button className="tb relative" data-tip={t.tbChart} aria-label={t.tbChart} title={t.tbChart} aria-pressed={panel === "chart"} onClick={() => toggle("chart")}>
        <svg {...icon}>
          <path d="M5 16.5l4.2-6.2 5.4 2.2 4.4-6" />
          <circle cx="5" cy="16.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="10.3" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="19" cy="6.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
        <span className="tb-lbl">{t.tbChartShort}</span>
        {newConstellations && <span className="dot" />}
      </button>
      <button className="tb relative" data-tip={t.tbAlbum} aria-label={t.tbAlbum} title={t.tbAlbum} aria-pressed={panel === "album"} onClick={() => toggle("album")}>
        <svg {...icon}>
          <rect x="3" y="5.5" width="18" height="13" rx="2" />
          <path d="M3.5 15l5-4.5 4 3.5 3-2.5 5 4" />
          <circle cx="16.5" cy="9.5" r="1" />
        </svg>
        <span className="tb-lbl">{t.tbAlbumShort}</span>
        {newCards && <span className="dot" />}
      </button>
      <button
        className={`tb relative ${logStampedPulse ? "tb-stamped" : ""}`}
        data-tip={t.tbLog}
        aria-label={t.tbLog}
        title={t.tbLog}
        aria-pressed={panel === "log"}
        onClick={() => toggle("log")}
      >
        <svg {...icon}>
          <path d="M5 19V11M12 19V5M19 19v-6" />
        </svg>
        <span className="tb-lbl">{t.tbLogShort}</span>
        {logStampedPulse && <span className="dot" />}
      </button>
      <button
        type="button"
        className="tb"
        data-testid="toolbar-pip-btn"
        data-tip={st.pipToolbarLabel}
        aria-label={st.pipToolbarLabel}
        title={st.pipToolbarLabel}
        aria-pressed={miniOpen}
        onClick={onToggleMini}
      >
        <svg {...icon}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <rect x="11.5" y="11" width="7" height="5.5" rx="1" />
        </svg>
        <span className="tb-lbl">{st.pipToolbarShort}</span>
      </button>
      <button className="tb" data-tip={t.tbDnd} aria-label={t.tbDnd} title={t.tbDnd} onClick={onDnd}>
        <svg {...icon}>
          <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
        </svg>
        <span className="tb-lbl">{t.tbDndShort}</span>
      </button>
      <span className="mx-0.5 hidden h-4 w-px bg-white/10 sm:inline-block" aria-hidden="true" />
      <button
        className="tb tb-guide"
        data-tip={t.tbGuide}
        aria-label={t.tbGuide}
        title={t.tbGuide}
        aria-pressed={panel === "guide"}
        onClick={() => toggle("guide")}
      >
        <svg {...icon}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.4a2.5 2.5 0 014.8.9c0 1.6-2.4 2.1-2.4 3.4" />
          <circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none" />
        </svg>
        <span className="tb-lbl">{t.tbGuideShort}</span>
      </button>
    </nav>
  );
}

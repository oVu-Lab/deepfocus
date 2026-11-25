import { BODIES, fmtClock, originIdx, targetIdx } from "../data/bodies";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { BODY_TEXT, UI, fmtKmLocalized } from "../i18n";

interface HudProps {
  dnd: boolean;
  whisper: { text: string; key: number };
}

const btn =
  "pointer-events-auto rounded-full border border-white/[0.12] bg-black/20 px-4 py-1.5 text-[12.5px] tracking-[0.12em] text-[#aab6c2] backdrop-blur-sm transition hover:border-white/25 hover:bg-white/[0.06] hover:text-[#d6dde4] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60";

export function Hud({ dnd, whisper }: HudProps) {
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
  const t = UI[lang];

  const origin = BODIES[originIdx(arrived)];
  const target = BODIES[targetIdx(arrived)];
  const originText = BODY_TEXT[origin.id][lang];
  const targetText = BODY_TEXT[target.id][lang];
  const idleSecs = DEBUG ? 10 : focusMin * 60;
  const shownSecs = phase === "idle" ? idleSecs : secsLeft;
  const paused = phase !== "idle" && !running;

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

      {!dnd && <div className="hud-caption mb-0.5 text-[11.5px] tracking-[0.22em] text-[#9db0c0]/60">{caption}</div>}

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
        <div className="mt-2.5 flex items-center justify-center gap-2.5">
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

export type PanelId = "sound" | "todo" | "album" | "log" | null;

interface ToolbarProps {
  panel: PanelId;
  muted: boolean;
  newCards: boolean;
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

export function Toolbar({ panel, muted, newCards, onPanel, onDnd }: ToolbarProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const toggle = (p: Exclude<PanelId, null>) => onPanel(panel === p ? null : p);
  const toggleLang = () => updateSave({ lang: lang === "en" ? "zh" : "en" });

  return (
    <nav className="flex items-center gap-0.5" aria-label={t.toolbarAria}>
      <button
        className="tb w-auto px-2 text-[11px] tracking-[0.1em]"
        aria-label={t.tbLang}
        title={t.tbLang}
        onClick={toggleLang}
      >
        {t.tbLangLabel}
      </button>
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
      <button className="tb" aria-label={t.tbTodo} title={t.tbTodo} aria-pressed={panel === "todo"} onClick={() => toggle("todo")}>
        <svg {...icon}>
          <path d="M9 6.5h11M9 12h11M9 17.5h11" />
          <path d="M3.8 6.5l1.1 1.1 2-2.2M3.8 12l1.1 1.1 2-2.2M3.8 17.5l1.1 1.1 2-2.2" />
        </svg>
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

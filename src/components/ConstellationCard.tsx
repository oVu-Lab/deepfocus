import {
  CONSTELLATIONS,
  getConsistencyStats,
  getConstellationProgress,
} from "../data/constellations";
import { useSave } from "../game/save";
import { UI } from "../i18n";
import { ConstellationGlyph } from "./ConstellationGlyph";

interface ConstellationCardProps {
  constellationId: string;
  onClose: () => void;
  onOpenAtlas: () => void;
  onPulse: (id: string) => void;
}

export function ConstellationCard({
  constellationId,
  onClose,
  onOpenAtlas,
  onPulse,
}: ConstellationCardProps) {
  const sessions = useSave((s) => s.sessions);
  const focusHistory = useSave((s) => s.focusHistory);
  const today = useSave((s) => s.today);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  const idx = CONSTELLATIONS.findIndex((c) => c.id === constellationId);
  if (idx < 0) return null;

  const def = CONSTELLATIONS[idx];
  const txt = def.text[lang];
  const prog = getConstellationProgress(idx, sessions);
  const stats = getConsistencyStats(focusHistory, today.date, today.sessions);

  const stateLabel =
    prog.state === "lit"
      ? def.unlockSessions === 0
        ? t.chartOriginTag
        : t.chartStateLit
      : prog.state === "kindling"
        ? t.chartStateKindling
        : t.chartStateUncharted;

  const stateTone =
    prog.state === "lit"
      ? "text-[#e2c696]"
      : prog.state === "kindling"
        ? "text-[#a9cbe3]"
        : "text-[#7c8b99]";

  return (
    <aside
      className="constellation-card pointer-events-auto"
      role="region"
      aria-label={txt.name}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10.5px] tracking-[0.14em] text-[#7c8b98]">
            <span className="tabular-nums">{def.numeral}</span>
            <span aria-hidden="true">·</span>
            <span className={stateTone}>{stateLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#8a99a8]">
              {t.chartStarsCount(prog.litStars, prog.totalStars)}
            </span>
          </div>
          <h3 className="mt-1 text-[15px] font-normal tracking-[0.08em] text-[#dde4ec]">
            {txt.name}
            {lang === "zh" && (
              <span className="ml-2 text-[11px] tracking-[0.06em] text-[#6d7c89]">{def.latin}</span>
            )}
          </h3>
          <p className="mt-0.5 text-[11.5px] text-[#7b8996]">{txt.alphaStar}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.chartCloseCard}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#7c8b98] transition hover:bg-white/[0.06] hover:text-[#d6dde4] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>

      <div className="my-2.5 overflow-hidden rounded-lg border border-white/[0.05] bg-[#070a10]/70">
        <ConstellationGlyph
          constellation={def}
          progress={prog}
          resonanceTier={stats.resonanceTier}
          size="lg"
          className="block h-[96px] w-full"
        />
      </div>

      <p className="text-[12px] leading-[1.6] text-[#a7b3bf]">{txt.lore}</p>

      {prog.state !== "lit" && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#7c8b98]">
            <span>{prog.state === "kindling" ? t.chartRemaining(prog.remainingSessions) : t.chartUnlocksAt(def.unlockSessions)}</span>
            <span className="tabular-nums text-[#9eb0c0]">
              {Math.min(sessions, def.unlockSessions)} / {def.unlockSessions}
            </span>
          </div>
          <div className="h-px w-full overflow-hidden bg-white/[0.08]">
            <div
              className="h-full bg-[#9cc0d9]/70 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.round((sessions / Math.max(1, def.unlockSessions)) * 100))}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11.5px]">
        <button
          type="button"
          onClick={() => onPulse(def.id)}
          className="whitespace-nowrap text-[#9cb0c2] transition hover:text-[#e2c696] focus-visible:outline-none focus-visible:underline"
        >
          {t.chartPulseSky}
        </button>
        <button
          type="button"
          onClick={onOpenAtlas}
          className="whitespace-nowrap text-[#b6c4d1] transition hover:text-[#e6edf5] focus-visible:outline-none focus-visible:underline"
        >
          {t.chartOpenAtlas} →
        </button>
      </div>
    </aside>
  );
}

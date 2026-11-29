import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { fmtLyLocalized, getDestination, type KeepsakeId } from "../data/destinations";
import { useSave } from "../game/save";
import { UI, fmtKmLocalized } from "../i18n";

export interface ArrivalCeremonyData {
  id: number;
  destId: string;
  isNew: boolean;
  newConstellationName?: string;
  gateReady?: "heliopause" | "horizon";
  unlockedKeepsake?: KeepsakeId;
  durationMin: number;
}

const CABIN_MOTES: readonly { x: number; y: number; size: number; dur: number; delay: number; dx: number; dy: number }[] = [
  { x: 14, y: 24, size: 2.2, dur: 22, delay: -3, dx: 24, dy: -18 },
  { x: 28, y: 66, size: 1.8, dur: 27, delay: -9, dx: 18, dy: -24 },
  { x: 46, y: 18, size: 2.0, dur: 25, delay: -14, dx: -16, dy: -14 },
  { x: 64, y: 58, size: 2.4, dur: 29, delay: -6, dx: -22, dy: -20 },
  { x: 79, y: 28, size: 1.7, dur: 24, delay: -17, dx: -14, dy: -16 },
  { x: 88, y: 72, size: 2.1, dur: 26, delay: -11, dx: -20, dy: -22 },
  { x: 37, y: 42, size: 1.6, dur: 31, delay: -21, dx: 15, dy: -16 },
];

const ARRIVAL_SPARKS: readonly { left: number; bottom: number; dx: number; dy: number; delay: number; dur: number; size: number; gold: boolean }[] = [
  { left: 16, bottom: 26, dx: -18, dy: -74, delay: 0.05, dur: 2.8, size: 3.2, gold: true },
  { left: 23, bottom: 20, dx: 12, dy: -92, delay: 0.22, dur: 3.1, size: 2.4, gold: false },
  { left: 31, bottom: 30, dx: -14, dy: -66, delay: 0.14, dur: 2.7, size: 2.8, gold: true },
  { left: 38, bottom: 24, dx: 20, dy: -88, delay: 0.36, dur: 3.2, size: 3.4, gold: false },
  { left: 45, bottom: 28, dx: -8, dy: -98, delay: 0.12, dur: 3.0, size: 2.6, gold: true },
  { left: 52, bottom: 22, dx: 10, dy: -102, delay: 0.28, dur: 3.3, size: 3.5, gold: true },
  { left: 59, bottom: 29, dx: -16, dy: -82, delay: 0.18, dur: 2.9, size: 2.5, gold: false },
  { left: 66, bottom: 23, dx: 18, dy: -90, delay: 0.42, dur: 3.1, size: 3.0, gold: true },
  { left: 73, bottom: 27, dx: -12, dy: -76, delay: 0.08, dur: 2.8, size: 2.3, gold: false },
  { left: 81, bottom: 21, dx: 16, dy: -84, delay: 0.31, dur: 3.0, size: 2.9, gold: true },
  { left: 42, bottom: 18, dx: -24, dy: -62, delay: 0.55, dur: 2.6, size: 2.1, gold: false },
  { left: 56, bottom: 19, dx: 26, dy: -68, delay: 0.48, dur: 2.7, size: 2.2, gold: true },
];

/**
 * Subtle planet-tinted ambient cabin glow + gently drifting interior dust motes
 * rendered inside the porthole frame. Zero pointer impact; automatically quiet under reduced motion or DND.
 */
export function CabinAtmosphere({ active, dnd, reduced }: { active: boolean; dnd: boolean; reduced: boolean }) {
  if (!active || dnd) return null;
  return (
    <div className="cabin-atmosphere" aria-hidden="true">
      <div className="cabin-rim-wash" />
      {!reduced &&
        CABIN_MOTES.map((m, i) => (
          <span
            key={i}
            className="cabin-mote"
            style={
              {
                left: `${m.x}%`,
                top: `${m.y}%`,
                width: `${m.size}px`,
                height: `${m.size}px`,
                "--mote-dx": `${m.dx}px`,
                "--mote-dy": `${m.dy}px`,
                animationDuration: `${m.dur}s`,
                animationDelay: `${m.delay}s`,
              } as CSSProperties
            }
          />
        ))}
    </div>
  );
}

interface ArrivalCeremonyProps {
  ceremony: ArrivalCeremonyData;
  reduced: boolean;
  dnd: boolean;
  onStamp: (text: string) => void;
  onSkip: () => void;
  onViewPostcard: (destId: string) => void;
  onEngageWarp?: (gate: "heliopause" | "horizon") => void;
}

export function ArrivalCeremony({
  ceremony,
  reduced,
  dnd,
  onStamp,
  onSkip,
  onViewPostcard,
  onEngageWarp,
}: ArrivalCeremonyProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const dest = getDestination(ceremony.destId);
  const bt = dest.text[lang];
  const [note, setNote] = useState("");
  const [stamped, setStamped] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNote("");
    setStamped(false);
  }, [ceremony.id]);

  if (dnd) return null;

  const rimRgb = dest.atmosphere.rim.join(", ");
  const accent = dest.atmosphere.accent;
  const distText =
    dest.sector === "sol"
      ? `+${fmtKmLocalized(dest.legKm, lang)}`
      : `+${fmtLyLocalized(dest.legLy, lang)}`;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) {
      onSkip();
      return;
    }
    if (stamped) return;
    setStamped(true);
    window.setTimeout(() => {
      onStamp(trimmed);
    }, reduced ? 420 : 1050);
  };

  return (
    <div
      key={ceremony.id}
      className="arrival-stage pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-between overflow-hidden rounded-[inherit] px-4 pb-4 pt-5"
      style={
        {
          "--arr-rim": rimRgb,
          "--arr-accent": accent,
        } as CSSProperties
      }
      role="region"
      aria-label={t.arriveToastTitle(bt.name)}
    >
      {/* Beat 1: Soft planet-tinted orbital lens wash & drifting starlight sparks */}
      <div className="arrival-lens-sweep" aria-hidden="true" />

      {!reduced && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {ARRIVAL_SPARKS.map((sp, i) => (
            <span
              key={i}
              className="arrival-spark"
              style={
                {
                  left: `${sp.left}%`,
                  bottom: `${sp.bottom}%`,
                  width: `${sp.size}px`,
                  height: `${sp.size}px`,
                  background: sp.gold
                    ? "radial-gradient(circle, #fff8e8 0%, rgba(236,204,148,0.85) 45%, transparent 100%)"
                    : `radial-gradient(circle, #ffffff 0%, rgba(${rimRgb}, 0.85) 45%, transparent 100%)`,
                  "--sp-dx": `${sp.dx}px`,
                  "--sp-dy": `${sp.dy}px`,
                  animationDelay: `${sp.delay}s`,
                  animationDuration: `${sp.dur}s`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Beat 1 Crest: Engraved Brass Orbital Compass Arc at upper horizon */}
      <div className="arrival-crest relative mt-1 flex flex-col items-center text-center">
        <svg viewBox="0 0 220 34" className="mb-1 h-7 w-48 opacity-85" fill="none" aria-hidden="true">
          <path
            d="M 16 28 Q 110 4 204 28"
            stroke={`rgba(${rimRgb}, 0.45)`}
            strokeWidth="0.9"
            strokeDasharray="2 3"
          />
          <path
            d="M 52 22 Q 110 10 168 22"
            stroke="rgba(230, 200, 148, 0.52)"
            strokeWidth="0.95"
            className="arrival-arc-draw"
          />
          <circle cx="110" cy="15" r="3.2" fill={accent} opacity="0.92" />
          <circle cx="110" cy="15" r="7.5" stroke="rgba(230, 200, 148, 0.45)" strokeWidth="0.75" />
          <path d="M110 4.5v3M110 22.5v3M99.5 15h3M117.5 15h3" stroke="rgba(230, 200, 148, 0.55)" strokeWidth="0.8" />
        </svg>
        <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.3em] text-[#cbb694]/90">
          {t.arrivalEyebrow}
        </span>
      </div>

      {/* Beat 2 & 3: Non-blocking Lower-Viewport Vintage Interstellar Dispatch Slip */}
      <div
        className={`arrival-slip pointer-events-auto relative w-full max-w-[468px] overflow-hidden rounded-[10px] border bg-[#0b0f17]/92 px-4 py-3.5 shadow-[0_18px_46px_rgba(0,0,0,0.68)] backdrop-blur-md transition-all duration-500 ${
          stamped ? "arrival-slip-stamped" : ""
        }`}
        style={{
          borderColor: `rgba(${rimRgb}, 0.34)`,
          boxShadow: `0 18px 46px rgba(0,0,0,0.68), inset 0 1px 0 rgba(${rimRgb}, 0.25), 0 0 36px rgba(${rimRgb}, 0.12)`,
        }}
      >
        <span aria-hidden="true" className="pointer-events-none absolute left-1.5 top-1.5 h-2.5 w-2.5 border-l border-t border-[#d8b27f]/45" />
        <span aria-hidden="true" className="pointer-events-none absolute right-1.5 top-1.5 h-2.5 w-2.5 border-r border-t border-[#d8b27f]/45" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 h-2.5 w-2.5 border-b border-l border-[#d8b27f]/45" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 h-2.5 w-2.5 border-b border-r border-[#d8b27f]/45" />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
          style={{
            background: `linear-gradient(90deg, transparent 5%, rgba(${rimRgb}, 0.8) 50%, transparent 95%)`,
          }}
        />

        {/* Header row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="font-editorial text-[21px] font-medium leading-none tracking-[0.06em] text-[#f0e4d0]">
                {bt.name}
              </h2>
              <span className="text-[11.5px] tracking-[0.06em] text-[#9eb0c2]">{bt.station}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-tech text-[10px] tracking-[0.08em] text-[#7c8c9c] tabular-nums">
              <span style={{ color: accent }}>● {dest.code}</span>
              <span>·</span>
              <span>{distText}</span>
              {ceremony.durationMin > 0 && (
                <>
                  <span>·</span>
                  <span>
                    {ceremony.durationMin} {t.minUnit}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {ceremony.isNew && (
              <button
                type="button"
                onClick={() => onViewPostcard(dest.id)}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-[5px] border border-[#d8b27f]/40 bg-[#d8b27f]/12 px-2.5 py-1 text-[10.5px] tracking-[0.06em] text-[#ebd2a7] transition hover:border-[#e6c58f]/65 hover:bg-[#d8b27f]/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
              >
                <span>{t.arrivalNewPostcard}</span>
                <span className="text-[#c9ab7a]">→</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSkip}
              aria-label={t.closeToast}
              className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[#738392] transition hover:bg-white/[0.06] hover:text-[#d5dee7]"
            >
              ×
            </button>
          </div>
        </div>

        {ceremony.newConstellationName && (
          <div className="mt-2 flex items-center gap-1.5 rounded-[5px] border border-[#e4c389]/28 bg-[#e4c389]/[0.06] px-2.5 py-1 text-[11px] text-[#e6cf9f]">
            <span aria-hidden="true">✦</span>
            <span>{t.arrivalConstellationLit(ceremony.newConstellationName)}</span>
          </div>
        )}

        {ceremony.unlockedKeepsake && (
          <div className="mt-2 flex items-center gap-1.5 rounded-[5px] border border-[#96c4ea]/30 bg-[#96c4ea]/[0.08] px-2.5 py-1 text-[11px] text-[#d6eafc]">
            <span aria-hidden="true">◈</span>
            <span>{t.keepsakeUnlockedLabel(t.keepsakeNames[ceremony.unlockedKeepsake])}</span>
          </div>
        )}

        {/* Sector Gate Threshold Callout (Heliopause at Pluto or Event Horizon at Gargantua) */}
        {ceremony.gateReady && onEngageWarp && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#e2bd7e]/45 bg-gradient-to-r from-[#241c13]/90 via-[#151e2c]/90 to-[#1a1824]/90 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#f2d6a0]">
                {ceremony.gateReady === "heliopause" ? t.gateReadyHeliopauseTitle : t.gateReadyHorizonTitle}
              </div>
              <div className="mt-0.5 text-[11px] leading-snug text-[#b9cadb]">
                {ceremony.gateReady === "heliopause" ? t.gateReadyHeliopauseDesc : t.gateReadyHorizonDesc}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEngageWarp(ceremony.gateReady!)}
              className="hud-key hud-key-warp shrink-0"
            >
              {ceremony.gateReady === "heliopause" ? t.btnWarpJump : t.btnHorizonJump}
            </button>
          </div>
        )}

        {/* Beat 2 Form / Beat 3 Wax-Seal Stamp */}
        {stamped ? (
          <div className="mt-3 flex items-center justify-center gap-2.5 border-t border-white/[0.07] py-2.5">
            <span className="arrival-seal-stamp inline-flex items-center gap-2 rounded-[4px] border border-[#e5c285]/70 bg-[#e5c285]/14 px-3 py-1 font-mono-tech text-[11px] font-medium tracking-[0.2em] text-[#f2dca8]">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <circle cx="8" cy="8" r="6" />
                <path d="M5.2 8.2l1.9 1.9 3.7-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{t.arrivalStampedSeal}</span>
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 border-t border-white/[0.07] pt-2.5">
            <label className="mb-1.5 flex items-center justify-between gap-2 text-[11.5px] text-[#b9c5d1]">
              <span>{t.arrivalTakeawayPrompt}</span>
              {note.length > 0 && (
                <span className="font-mono-tech text-[10px] tabular-nums text-[#728291]">
                  {note.length}/140
                </span>
              )}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                ref={inputRef}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={140}
                placeholder={t.arrivalTakeawayPlaceholder}
                className="min-w-0 flex-1 rounded-[5px] border border-white/[0.12] bg-[#070a10]/85 px-3 py-1.5 text-[12.5px] text-[#e7edf3] placeholder:text-[#5d6c7a] focus:border-[#d8b27f]/55 focus:outline-none"
              />
              <div className="flex shrink-0 items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={onSkip}
                  className="whitespace-nowrap rounded-[5px] border border-white/[0.09] px-2.5 py-1.5 text-[11.5px] tracking-[0.04em] text-[#8493a2] transition hover:border-white/20 hover:bg-white/[0.04] hover:text-[#cfd8e0]"
                >
                  {t.arrivalSkipBtn}
                </button>
                <button
                  type="submit"
                  disabled={!note.trim()}
                  className="whitespace-nowrap rounded-[5px] border border-[#d8b27f]/50 bg-[#d8b27f]/16 px-3 py-1.5 text-[11.5px] font-medium tracking-[0.06em] text-[#f2dbb3] transition hover:bg-[#d8b27f]/25 disabled:border-white/[0.08] disabled:bg-white/[0.03] disabled:text-[#63717e]"
                >
                  {t.arrivalStampBtn}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

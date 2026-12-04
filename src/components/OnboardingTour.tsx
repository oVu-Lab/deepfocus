import { useEffect, useState } from "react";
import { useSave } from "../game/save";
import { UI } from "../i18n";
import type { PanelId } from "./Hud";
import { Drawer } from "./Panels";

export type TourStepId = "focus" | "toolbar" | "desk" | "sky" | "rhythm";

interface OnboardingTourProps {
  open: boolean;
  stepIndex: number;
  lastTouchedProp: string | null;
  onStepChange: (nextIndex: number) => void;
  onComplete: () => void;
  onPreviewWonder: () => void;
  onOpenWonders: () => void;
}

/**
 * Lightweight, zero-overhead 5-step Bridge Orientation overlay.
 * Uses pure CSS transitions (transform/opacity only, 0 rAF loops, 0 DOM nodes when closed).
 * Positioned per step so the highlighted area of the cockpit stays unobstructed and interactive.
 */
export function OnboardingTour({
  open,
  stepIndex,
  lastTouchedProp,
  onStepChange,
  onComplete,
  onPreviewWonder,
  onOpenWonders,
}: OnboardingTourProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [previewed, setPreviewed] = useState(false);

  const steps = t.tourSteps;
  const clampedIdx = Math.max(0, Math.min(steps.length - 1, stepIndex));
  const step = steps[clampedIdx];
  const isFirst = clampedIdx === 0;
  const isLast = clampedIdx === steps.length - 1;

  useEffect(() => {
    if (!open) setPreviewed(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isLast) onComplete();
        else onStepChange(clampedIdx + 1);
      } else if (e.key === "ArrowLeft" && !isFirst) {
        e.preventDefault();
        onStepChange(clampedIdx - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, clampedIdx, isFirst, isLast, onComplete, onStepChange]);

  if (!open) return null;

  // Position each step so the exact part of the bridge being explained remains 100% unobstructed
  const positionClass =
    step.id === "toolbar"
      ? "top-[64px] right-4 sm:right-6"
      : step.id === "desk"
        ? "top-[66px] left-1/2 -translate-x-1/2"
        : step.id === "sky"
          ? "bottom-[calc(var(--console-h)+18px)] right-4 sm:right-8"
          : step.id === "rhythm"
            ? "bottom-[calc(var(--console-h)+18px)] left-4 sm:left-8"
            : "top-[68px] left-4 sm:left-7";

  const pointerClass =
    step.id === "toolbar"
      ? "tour-pointer-top-right"
      : step.id === "desk"
        ? "tour-pointer-bottom-center"
        : step.id === "sky"
          ? "tour-pointer-top-center"
          : "";

  return (
    <aside
      className={`tour-card fixed z-[46] w-[min(368px,calc(100vw-24px))] rounded-[10px] border border-[#d8b27f]/35 bg-[#090e18]/94 p-4 text-[#d8e1ea] shadow-[0_18px_48px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(216,178,127,0.16)] ${positionClass} ${pointerClass}`}
      role="dialog"
      aria-modal="false"
      aria-label={t.tourBadge}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#e6c080] shadow-[0_0_8px_rgba(230,192,128,0.85)]"
            aria-hidden="true"
          />
          <span className="font-mono-tech truncate text-[9.5px] uppercase tracking-[0.18em] text-[#d8b27f]">
            {step.kicker}
          </span>
        </div>
        <span className="font-mono-tech shrink-0 whitespace-nowrap text-[9.5px] tabular-nums tracking-[0.12em] text-[#7c8c9c]">
          {t.tourStepCounter(clampedIdx + 1, steps.length)}
        </span>
      </div>

      {/* Title & copy */}
      <h2 className="font-editorial mt-2.5 text-[18px] font-medium leading-snug tracking-[0.04em] text-[#f0e5d3]">
        {step.title}
      </h2>
      <p className="mt-1.5 text-[12.5px] leading-[1.68] text-[#b4c2cf]">{step.body}</p>

      {/* Interactive step extras (zero overhead, high delight) */}
      {step.id === "desk" && (
        <div className="mt-2.5 flex items-center gap-2 rounded-[6px] border border-[#d8b27f]/24 bg-[#d8b27f]/[0.07] px-2.5 py-1.5 text-[11px] text-[#e5cfa6]">
          <svg
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5 shrink-0 text-[#e6c080]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="5.5" />
            <path d="M8 5.2v5.6M5.2 8h5.6" strokeLinecap="round" />
          </svg>
          <span>
            {lastTouchedProp ? t.tourDeskTouched(lastTouchedProp) : t.tourDeskPrompt}
          </span>
        </div>
      )}

      {step.id === "sky" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPreviewed(true);
              onPreviewWonder();
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#d8b27f]/45 bg-[#d8b27f]/16 px-2.5 py-1.5 text-[11.5px] font-medium text-[#f2dbb3] transition hover:border-[#d8b27f]/70 hover:bg-[#d8b27f]/24 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            <svg
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.35"
              aria-hidden="true"
            >
              <path d="M8 1.8l1.6 4.4 4.4 1.6-4.4 1.6L8 13.8l-1.6-4.4L2 7.8l4.4-1.6z" />
            </svg>
            <span>{previewed ? t.tourPreviewWonderDone : t.tourPreviewWonder}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onComplete();
              onOpenWonders();
            }}
            className="whitespace-nowrap rounded-[6px] border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-[#c4d0dc] transition hover:border-white/25 hover:bg-white/[0.08] hover:text-[#eef3f8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            {t.tourOpenWonders}
          </button>
        </div>
      )}

      {/* Subtle brass tip line */}
      <p className="mt-2.5 border-l border-[#d8b27f]/35 pl-2 text-[11px] leading-relaxed text-[#8d9dab]">
        {step.tip}
      </p>

      {/* Progress segments */}
      <div className="mt-3 flex items-center gap-1" aria-hidden="true">
        {steps.map((s, i) => (
          <button
            key={s.id}
            type="button"
            tabIndex={-1}
            onClick={() => onStepChange(i)}
            className={`h-[3px] flex-1 rounded-full transition-colors ${
              i === clampedIdx
                ? "bg-[#e2be84]"
                : i < clampedIdx
                  ? "bg-[#d8b27f]/45"
                  : "bg-white/12 hover:bg-white/25"
            }`}
          />
        ))}
      </div>

      {/* Footer controls */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onComplete}
          className="whitespace-nowrap text-[11.5px] text-[#7c8c9c] transition hover:text-[#cfd9e4] focus-visible:outline-none focus-visible:underline"
        >
          {t.tourSkip}
        </button>

        <div className="flex items-center gap-1.5">
          {!isFirst && (
            <button
              type="button"
              onClick={() => onStepChange(clampedIdx - 1)}
              className="whitespace-nowrap rounded-[6px] border border-white/12 px-2.5 py-1 text-[11.5px] text-[#b4c2cf] transition hover:border-white/25 hover:bg-white/[0.05] hover:text-[#e8eff6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
            >
              {t.tourBack}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) onComplete();
              else onStepChange(clampedIdx + 1);
            }}
            className="whitespace-nowrap rounded-[6px] border border-[#d8b27f]/55 bg-[#d8b27f]/20 px-3.5 py-1 text-[11.5px] font-medium text-[#f4dfb9] transition hover:border-[#d8b27f]/80 hover:bg-[#d8b27f]/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            {isLast ? t.tourFinish : t.tourNext}
          </button>
        </div>
      </div>
    </aside>
  );
}

interface BridgeGuideDrawerProps {
  onClose: () => void;
  onStartTour: () => void;
  onPreviewWonder: () => void;
  onOpenPanel: (panel: Exclude<PanelId, null>) => void;
  onOpenWonders: () => void;
}

/**
 * Quick Bridge Field Guide drawer accessible anytime via the top-bar Guide (?) button.
 * Acts as both a visual quick-jump navigator and a control reference for new users.
 */
export function BridgeGuideDrawer({
  onClose,
  onStartTour,
  onPreviewWonder,
  onOpenPanel,
  onOpenWonders,
}: BridgeGuideDrawerProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  return (
    <Drawer title={t.guideTitle} wide onClose={onClose}>
      <p className="mt-1 text-[12px] leading-relaxed text-[#8d9dab]">{t.guideSubtitle}</p>

      {/* Primary quick actions */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={onStartTour}
          className="flex items-center justify-center gap-2 whitespace-nowrap rounded-[7px] border border-[#d8b27f]/45 bg-[#d8b27f]/16 px-3 py-2 text-[12px] font-medium text-[#f2dbb3] transition hover:border-[#d8b27f]/75 hover:bg-[#d8b27f]/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
        >
          <svg
            viewBox="0 0 18 18"
            className="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="7" />
            <polygon points="7.5,6.2 12.2,9 7.5,11.8" fill="currentColor" stroke="none" />
          </svg>
          <span>{t.guideReplayTour}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onPreviewWonder();
          }}
          className="flex items-center justify-center gap-2 whitespace-nowrap rounded-[7px] border border-white/12 bg-white/[0.04] px-3 py-2 text-[12px] text-[#d2dce6] transition hover:border-[#d8b27f]/40 hover:bg-white/[0.07] hover:text-[#f2e4cc] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5 shrink-0 text-[#e6c080]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.35"
            aria-hidden="true"
          >
            <path d="M8 1.8l1.6 4.4 4.4 1.6-4.4 1.6L8 13.8l-1.6-4.4L2 7.8l4.4-1.6z" />
          </svg>
          <span>{t.guidePreviewWonder}</span>
        </button>
      </div>

      {/* Clickable Bridge Panels Map */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#8494a4]">
            {t.guideNavHeading}
          </h3>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenWonders();
            }}
            className="font-mono-tech text-[10px] tracking-[0.06em] text-[#d8b27f] transition hover:text-[#f2dbb3]"
          >
            {t.tourOpenWonders} →
          </button>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {t.guideNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onClose();
                onOpenPanel(item.id);
              }}
              className="group flex flex-col items-start rounded-[7px] border border-white/[0.08] bg-[#070c14]/75 px-3 py-2 text-left transition hover:border-[#d8b27f]/35 hover:bg-[#d8b27f]/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
            >
              <span className="text-[12px] font-medium text-[#e4ecf4] group-hover:text-[#f2dbb3]">
                {item.label}
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-[#8292a2]">
                {item.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Cockpit & Sky Secrets */}
      <div className="mt-4 border-t border-white/[0.07] pt-3.5">
        <h3 className="font-mono-tech mb-2 text-[10px] uppercase tracking-[0.18em] text-[#8494a4]">
          {t.guideDeskHeading}
        </h3>
        <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-[#b2c0cd]">
          {t.guideDeskItems.map((line) => (
            <li key={line} className="flex items-start gap-2">
              <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-[#d8b27f]/75" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Keyboard Shortcuts */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#8494a4]">
          {t.guideKeysHeading}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9fb0c0]">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#e6d6bc]">
              Space
            </kbd>
            <span>{t.guideKeySpace}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#e6d6bc]">
              Esc
            </kbd>
            <span>{t.guideKeyEsc}</span>
          </span>
        </div>
      </div>
    </Drawer>
  );
}

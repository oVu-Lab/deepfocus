import { useState, type ReactNode } from "react";
import { audio } from "../audio/engine";
import { CHANNELS } from "../data/bodies";
import {
  EXPANSE_DESTINATIONS,
  SOL_DESTINATIONS,
  fmtLyLocalized,
  getDestination,
  resolveTargetDestId,
} from "../data/destinations";
import { formatShortDate, getDayContinuity, shiftDayKey } from "../game/ritual";
import { DEBUG, addTakeaway, removeTakeaway, updateSave, useSave, type Volumes } from "../game/save";
import { CHANNEL_TEXT, UI, fmtDurationLocalized, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";
import type { WakeLockStatus } from "../system/wakeLock";
import type { MiniWindowMode } from "./MiniPipWindow";
import { SaveSyncSection } from "./SaveSyncSection";

export function Drawer({
  title,
  onClose,
  compact = false,
  wide = false,
  journal = false,
  atlas = false,
  children,
}: {
  title: string;
  onClose: () => void;
  compact?: boolean;
  wide?: boolean;
  journal?: boolean;
  atlas?: boolean;
  children: ReactNode;
}) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const isInstrument = !journal && !atlas;
  return (
    <aside
      className={`drawer${compact ? " drawer-compact" : ""}${wide ? " drawer-wide" : ""}${journal ? " drawer-journal" : ""}${atlas ? " drawer-atlas" : ""}${isInstrument ? " drawer-instrument" : ""}`}
      role="dialog"
      aria-label={title}
    >
      <header className="flex items-center justify-between gap-2 border-b border-[#d8b27f]/12 px-4 pb-2.5 pt-3.5">
        <div className="flex items-center gap-2">
          {atlas ? (
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#d8b27f]/85" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" strokeOpacity="0.65" />
              <path d="M8 1.2v2.1M8 12.7v2.1M1.2 8h2.1M12.7 8h2.1" strokeLinecap="round" />
              <path d="M8 4.4l1.1 2.5L11.6 8 9.1 9.1 8 11.6 6.9 9.1 4.4 8l2.5-1.1z" fill="currentColor" fillOpacity="0.35" stroke="none" />
            </svg>
          ) : (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rotate-45 border border-[#d8b27f]/65 bg-[#d8b27f]/25"
            />
          )}
          <h2 className="text-[14.5px] font-medium leading-none tracking-[0.1em] tabular-nums text-[#e5d5bc]">
            {title}
          </h2>
        </div>
        <button
          onClick={onClose}
          aria-label={t.closePanel}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-[#8795a3] transition hover:bg-white/[0.06] hover:text-[#cfd8e0]"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </header>
      <div className="drawer-body">{children}</div>
    </aside>
  );
}

const sectionTitle =
  "mb-2 mt-5 flex items-center justify-between gap-2 font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#82909d] first:mt-2";
const plateBtn =
  "rounded-[5px] border px-3 py-1 text-[12px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60";

/* ================= 声音 ================= */

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="mb-3.5 block">
      <div className="mb-1 flex items-baseline justify-between text-[12px] text-[#aeb9c4]">
        <span>{label}</span>
        <span className="font-mono-tech text-[11px] tabular-nums text-[#8d9aa7]">
          {pct}
          <span className="ml-0.5 text-[9.5px] text-[#667481]">%</span>
        </span>
      </div>
      <div className="relative">
        <input
          type="range"
          min={0}
          max={100}
          value={pct}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          className="range"
          aria-label={label}
        />
        <div className="pointer-events-none mt-[-5px] flex justify-between px-0.5 opacity-35" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((tick) => (
            <span key={tick} className="h-1 w-px bg-[#9eb0c0]" />
          ))}
        </div>
      </div>
    </label>
  );
}

export function SoundPanel({
  onChannel,
  onClose,
}: {
  onChannel: (i: number) => void;
  onClose: () => void;
}) {
  const vol = useSave((s) => s.vol);
  const muted = useSave((s) => s.muted);
  const channel = useSave((s) => s.channel);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  const setVol = (k: keyof Volumes, v: number) => {
    const next = { ...vol, [k]: v };
    updateSave({ vol: next });
    audio.setVolumes(next);
  };
  const toggleMute = () => {
    updateSave({ muted: !muted });
    audio.setMuted(!muted);
  };

  const curCh = CHANNELS[channel];
  const curChText = CHANNEL_TEXT[curCh.id][lang];

  return (
    <Drawer title={t.soundTitle} onClose={onClose}>
      <div className="mt-2 rounded-[8px] border border-white/[0.06] bg-[#090d14]/65 px-3.5 pb-2 pt-3">
        <Slider label={t.volMaster} value={vol.master} onChange={(v) => setVol("master", v)} />
        <Slider label={t.volMusic} value={vol.music} onChange={(v) => setVol("music", v)} />
        <Slider label={t.volEngine} value={vol.engine} onChange={(v) => setVol("engine", v)} />
        <Slider label={t.volPad} value={vol.pad} onChange={(v) => setVol("pad", v)} />
        <Slider label={t.volSpark} value={vol.spark} onChange={(v) => setVol("spark", v)} />
      </div>

      <button
        onClick={toggleMute}
        aria-pressed={muted}
        className={`${plateBtn} mt-3 w-full py-2 ${muted ? "border-[#d8b27f]/45 bg-[#d8b27f]/12 text-[#ebd1a4]" : "border-white/[0.1] bg-white/[0.02] text-[#aab6c2] hover:border-white/20 hover:bg-white/[0.05]"}`}
      >
        {muted ? t.mutedLabel : t.muteLabel}
      </button>

      <div className={sectionTitle}>
        <span>{t.radioChannels}</span>
        <span className="font-mono-tech text-[9.5px] text-[#6a7987]">CH-0{channel + 1}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c, i) => {
          const active = channel === i;
          return (
            <button
              key={c.id}
              onClick={() => onChannel(i)}
              aria-pressed={active}
              className={`${plateBtn} flex items-center justify-between py-2 text-left ${
                active
                  ? "border-[rgba(var(--planet-rim),0.48)] bg-[rgba(var(--planet-rim),0.12)] text-[#e2ebf4]"
                  : "border-white/[0.08] bg-white/[0.02] text-[#9aa7b4] hover:border-white/15 hover:bg-white/[0.04]"
              }`}
            >
              <span>{CHANNEL_TEXT[c.id][lang].name}</span>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${active ? "bg-[#e8c68b] shadow-[0_0_6px_rgba(232,198,139,0.75)]" : "bg-white/15"}`}
              />
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 px-0.5 text-[11.5px] leading-relaxed text-[#7c8a96]">
        {curChText.hint}
      </p>
    </Drawer>
  );
}

/* ================= 待办 ================= */

export function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {Array.from({ length: 9 }).map((_, i) => {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        const r = 16 + (i % 3) * 7;
        return (
          <i
            key={i}
            style={
              {
                "--dx": `${Math.cos(a) * r}px`,
                "--dy": `${Math.sin(a) * r}px`,
                animationDelay: `${(i % 3) * 60}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

export function TodoPanel({ onClose }: { onClose: () => void }) {
  const todos = useSave((s) => s.todos);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [text, setText] = useState("");
  const [bursts, setBursts] = useState<Record<string, number>>({});

  const add = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    updateSave((s) => ({ todos: [...s.todos, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false }] }));
    setText("");
  };
  const toggle = (id: string) => {
    const item = todos.find((item) => item.id === id);
    if (item && !item.done) {
      setBursts((b) => ({ ...b, [id]: Date.now() }));
      window.setTimeout(() => {
        setBursts((b) => {
          const n = { ...b };
          delete n[id];
          return n;
        });
      }, 1500);
    }
    updateSave((s) => ({ todos: s.todos.map((item) => (item.id === id ? { ...item, done: !item.done } : item)) }));
  };
  const remove = (id: string) => updateSave((s) => ({ todos: s.todos.filter((item) => item.id !== id) }));
  const doneCount = todos.filter((item) => item.done).length;

  return (
    <Drawer title={t.todoTitle} compact onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className={`${todos.length > 0 ? "mb-3" : "mb-2"} mt-2 flex gap-2`}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.todoPlaceholder}
          maxLength={80}
          className="min-w-0 flex-1 rounded-[5px] border border-white/[0.11] bg-[#080c12]/80 px-3 py-1.5 text-[13px] text-[#d8e0e8] placeholder:text-[#5f6c77] focus:border-[#d8b27f]/45 focus:outline-none"
        />
        <button
          type="submit"
          className={`${plateBtn} shrink-0 whitespace-nowrap border-[#d8b27f]/30 bg-[#d8b27f]/10 px-3 text-[#e3cca4] hover:bg-[#d8b27f]/18`}
        >
          {t.todoAdd}
        </button>
      </form>

      {todos.length === 0 && (
        <p className="py-2 text-[12px] leading-relaxed text-[#6b7986]">{t.todoEmpty}</p>
      )}

      <ul className="divide-y divide-white/[0.04]">
        {todos.map((item) => (
          <li key={item.id} className="group relative flex items-center gap-2.5 px-1.5 py-2 hover:bg-white/[0.025]">
            <button
              onClick={() => toggle(item.id)}
              role="checkbox"
              aria-checked={item.done}
              aria-label={item.done ? t.todoUncheck(item.text) : t.todoCheck(item.text)}
              className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border transition ${
                item.done ? "border-[#e0c39b]/65 bg-[#e0c39b]/20" : "border-white/20 hover:border-[#e0c39b]/50"
              }`}
            >
              {item.done && <span className="h-1.5 w-1.5 bg-[#f0d6a8] shadow-[0_0_8px_2px_rgba(240,214,168,0.55)]" />}
              {bursts[item.id] && <Burst />}
            </button>
            <span className={`min-w-0 flex-1 break-words text-[13px] transition ${item.done ? "text-[#5f6c77] line-through decoration-white/20" : "text-[#cbd4dc]"}`}>
              {item.text}
            </span>
            <button
              onClick={() => remove(item.id)}
              aria-label={t.todoDelete(item.text)}
              className="rounded-[4px] p-1 text-[#5f6c77] opacity-0 transition hover:text-[#b9c3cd] focus:opacity-100 group-hover:opacity-100 max-sm:opacity-60"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </li>
        ))}
      </ul>

      {todos.length > 0 && (
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11.5px] text-[#6f7d89]">
          <span className="font-mono-tech tabular-nums">{t.todoDoneCount(doneCount, todos.length)}</span>
          {doneCount > 0 && (
            <button onClick={() => updateSave((s) => ({ todos: s.todos.filter((item) => !item.done) }))} className="text-[#8795a3] underline-offset-4 hover:text-[#cfd8e0] hover:underline">
              {t.todoClearDone}
            </button>
          )}
        </div>
      )}
    </Drawer>
  );
}

/* ================= 航行日志 & 设置 ================= */

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[7px] border border-white/[0.06] bg-[#090d14]/65 px-3 py-2">
      <div className="text-[10.5px] tracking-[0.06em] text-[#76848f]">{label}</div>
      <div className="mt-0.5 font-mono-tech text-[14px] tabular-nums text-[#d6dfe7]">{value}</div>
      {sub && <div className="mt-0.5 text-[10.5px] text-[#667480]">{sub}</div>}
    </div>
  );
}

function Stepper({
  label,
  unit,
  decAria,
  incAria,
  value,
  min,
  max,
  presets,
  onChange,
}: {
  label: string;
  unit: string;
  decAria: string;
  incAria: string;
  value: number;
  min: number;
  max: number;
  presets: number[];
  onChange: (v: number) => void;
}) {
  return (
    <div className="mb-3.5">
      <div className="mb-1.5 flex items-center justify-between text-[12px] text-[#a3afba]">
        <span>{label}</span>
        <span className="flex items-center gap-1.5">
          <button aria-label={decAria} onClick={() => onChange(Math.max(min, value - 1))} className="h-6 w-6 rounded-[4px] border border-white/12 text-[#9aa7b4] transition hover:bg-white/[0.06]">
            −
          </button>
          <span className="w-14 whitespace-nowrap text-center font-mono-tech text-[12px] tabular-nums text-[#d6dfe7]">
            {value} {unit}
          </span>
          <button aria-label={incAria} onClick={() => onChange(Math.min(max, value + 1))} className="h-6 w-6 rounded-[4px] border border-white/12 text-[#9aa7b4] transition hover:bg-white/[0.06]">
            +
          </button>
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => onChange(p)}
            className={`${plateBtn} py-1 font-mono-tech text-[11px] tabular-nums ${
              value === p
                ? "border-[rgba(var(--planet-rim),0.48)] bg-[rgba(var(--planet-rim),0.13)] text-[#e2ecf5]"
                : "border-white/[0.08] bg-white/[0.02] text-[#8795a3] hover:bg-white/[0.05]"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, desc, on, onChange }: { label: string; desc?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)} role="switch" aria-checked={on} className="mb-2.5 flex w-full items-center justify-between gap-3 rounded-[6px] px-1 py-1 text-left transition hover:bg-white/[0.02]">
      <span>
        <span className="block text-[12.5px] text-[#b8c3ce]">{label}</span>
        {desc && <span className="block text-[11px] leading-snug text-[#6b7986]">{desc}</span>}
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-[4px] border transition ${on ? "border-[#d8b27f]/45 bg-[#d8b27f]/22" : "border-white/12 bg-white/[0.04]"}`}>
        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-[2px] transition-all ${on ? "left-[18px] bg-[#f0d6a8]" : "left-0.5 bg-[#6f7d89]"}`} />
      </span>
    </button>
  );
}

function fmtShortNoteDate(createdAt: number, lang: "en" | "zh"): string {
  return new Date(createdAt).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
    month: "short",
    day: "numeric",
  });
}

export function LogPanel({
  reduced,
  wakeLockStatus,
  miniMode,
  onToggleMini,
  onWhisper,
  onClose,
}: {
  reduced: boolean;
  wakeLockStatus: WakeLockStatus;
  miniMode: MiniWindowMode;
  onToggleMini: () => void;
  onWhisper?: (text: string) => void;
  onClose: () => void;
}) {
  const s = useSave((x) => x);
  const lang = s.lang;
  const t = UI[lang];
  const r = getRitualUI(lang);
  const [quickNote, setQuickNote] = useState("");

  const unlockedTotal = Object.keys(s.unlockedAt).length;
  const baseCatalogSize = SOL_DESTINATIONS.length + (s.unlockedSectors.includes("expanse") ? EXPANSE_DESTINATIONS.length : 0);
  const hereDest = getDestination(s.currentDestId);
  const nextDest = getDestination(
    resolveTargetDestId(s.currentDestId, s.plannedDestId, s.unlockedSectors, s.frontierCount)
  );
  const here = hereDest.text[lang];
  const next = nextDest.text[lang];
  const hasInterstellar = s.totalLy > 0 || s.unlockedSectors.length > 1;

  const trail = Array.from({ length: 14 }, (_, i) => {
    const offset = i - 13;
    const key = shiftDayKey(offset);
    const kind = getDayContinuity(s.dailyPlans[key]);
    return { offset, key, kind, dateLabel: formatShortDate(offset, lang) };
  });
  const connectedDays = trail.filter((d) => d.kind !== "empty").length;

  const handleQuickStamp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim()) return;
    addTakeaway(quickNote, hereDest.id, s.focusMin);
    audio.poke("journal");
    setQuickNote("");
  };

  return (
    <Drawer title={t.logTitle} onClose={onClose}>
      <div className={sectionTitle}>
        <span>{t.logToday}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logFocus} value={fmtDurationLocalized(s.today.focusSec, lang)} />
        <Stat
          label={t.logDistance}
          value={
            s.today.ly > 0
              ? fmtLyLocalized(s.today.ly, lang)
              : fmtKmLocalized(s.today.km, lang)
          }
          sub={s.today.ly > 0 && s.today.km > 0 ? fmtKmLocalized(s.today.km, lang) : undefined}
        />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.today.sessions}` : `${s.today.sessions} 段`} />
        <Stat label={t.logCurrent} value={here.name} sub={t.logNext(next.name)} />
      </div>

      {/* Field Notes · Learning Takeaways Archive */}
      <div className={sectionTitle}>
        <span>{t.fieldNotesTitle}</span>
        <span className="tabular-nums text-[#cbb692]">{t.fieldNotesCount(s.takeaways.length)}</span>
      </div>
      <div className="rounded-[8px] border border-[#d8b27f]/16 bg-[#090d14]/75 p-2.5">
        <form onSubmit={handleQuickStamp} className="flex gap-1.5">
          <input
            type="text"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            maxLength={140}
            placeholder={t.fieldNotesPlaceholder}
            className="min-w-0 flex-1 rounded-[4px] border border-white/[0.1] bg-[#06090f] px-2.5 py-1.5 text-[12px] text-[#dfe6ed] placeholder:text-[#5c6b78] focus:border-[#d8b27f]/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickNote.trim()}
            className="shrink-0 whitespace-nowrap rounded-[4px] border border-[#d8b27f]/40 bg-[#d8b27f]/14 px-2.5 py-1 text-[11px] font-medium text-[#edd4a8] transition hover:bg-[#d8b27f]/24 disabled:border-white/[0.08] disabled:bg-white/[0.02] disabled:text-[#5f6d7a]"
          >
            {t.fieldNotesAdd}
          </button>
        </form>

        {s.takeaways.length === 0 ? (
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#6b7a87]">{t.fieldNotesEmpty}</p>
        ) : (
          <ul className="mt-2.5 max-h-[210px] divide-y divide-white/[0.05] overflow-y-auto pr-0.5">
            {s.takeaways.slice(0, 30).map((item) => {
              const dest = getDestination(item.bodyId);
              const bName = dest.text[lang].name;
              const accent = dest.atmosphere.accent;
              return (
                <li key={item.id} className="group py-2 first:pt-1 last:pb-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-words text-[12px] leading-[1.5] text-[#d9e0e7]">
                      {item.text}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeTakeaway(item.id)}
                      aria-label={t.fieldNotesDelete}
                      className="mt-0.5 shrink-0 rounded-[4px] p-0.5 text-[#5b6976] opacity-0 transition hover:text-[#cfd8e0] focus:opacity-100 group-hover:opacity-100 max-sm:opacity-60"
                    >
                      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                        <path d="M3 3l10 10M13 3L3 13" />
                      </svg>
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono-tech text-[9.5px] tabular-nums text-[#728290]">
                    <span className="inline-flex items-center gap-1 text-[#9fb0bf]">
                      <i className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                      {bName}
                    </span>
                    <span>·</span>
                    <span>{fmtShortNoteDate(item.createdAt, lang)}</span>
                    {item.durationMin > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          {item.durationMin} {t.minUnit}
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={sectionTitle}>
        <span>{r.continuityTitle}</span>
        <span className="tabular-nums text-[#d9c4a4]">{r.continuityCount(connectedDays)}</span>
      </div>
      <div className="rounded-[8px] border border-white/[0.06] bg-[#090d14]/65 px-3 py-2.5">
        <div className="mb-2 text-[11px] leading-snug text-[#7c8b98]">{r.continuitySub}</div>
        <div className="grid grid-cols-7 gap-y-2 py-1">
          {trail.map((d) => {
            const statusLabel =
              d.kind === "complete"
                ? r.continuityComplete
                : d.kind === "rescue"
                  ? r.continuityRescue
                  : d.kind === "partial"
                    ? r.continuityPartial
                    : r.continuityEmpty;
            const dotCls =
              d.kind === "complete"
                ? "border-[#f0d6a8]/70 bg-[#e8c68b] shadow-[0_0_8px_rgba(232,198,139,0.55)]"
                : d.kind === "rescue"
                  ? "border-[#9bc5e0]/70 bg-[#8fb0c9] shadow-[0_0_8px_rgba(143,176,201,0.55)]"
                  : d.kind === "partial"
                    ? "border-[#d8b27f]/45 bg-[#d8b27f]/35"
                    : "border-white/15 bg-transparent";
            return (
              <div key={d.key} className="flex flex-col items-center gap-1" title={`${d.dateLabel} · ${statusLabel}`}>
                <span
                  className={`h-2.5 w-2.5 rounded-full border transition ${dotCls} ${
                    d.offset === 0 ? "ring-2 ring-white/20 ring-offset-1 ring-offset-[#0c1016]" : ""
                  }`}
                />
                <span className="font-mono-tech text-[9px] tabular-nums text-[#5f6e7b]">{d.dateLabel}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-white/[0.05] pt-2 text-[10px] text-[#6d7c89]">
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#e8c68b]" />
            {r.continuityComplete}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#8fb0c9]" />
            {r.continuityRescue}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#d8b27f]/40" />
            {r.continuityPartial}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full border border-white/20" />
            {r.continuityEmpty}
          </span>
        </div>
      </div>

      <div className={sectionTitle}>
        <span>{t.logTotal}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logTotalFocus} value={fmtDurationLocalized(s.totalFocusSec, lang)} />
        <Stat
          label={hasInterstellar ? t.logInterstellar : t.logTotalDist}
          value={hasInterstellar ? fmtLyLocalized(s.totalLy, lang) : fmtKmLocalized(s.totalKm, lang)}
          sub={hasInterstellar ? fmtKmLocalized(s.totalKm, lang) : undefined}
        />
        <Stat
          label={t.logUnlocked}
          value={
            s.unlockedSectors.includes("frontier")
              ? `${unlockedTotal}`
              : `${Math.min(unlockedTotal, baseCatalogSize)} / ${baseCatalogSize}`
          }
          sub={hasInterstellar ? `${t.logSectors} ${s.unlockedSectors.length} / 3` : undefined}
        />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.sessions}` : `${s.sessions} 段`} />
      </div>

      <div className={sectionTitle}>
        <span>{t.logSettings}</span>
      </div>
      {DEBUG && <p className="mb-3 rounded-[6px] border border-[#d8b27f]/25 bg-[#d8b27f]/5 px-3 py-2 text-[11.5px] leading-relaxed text-[#cdb08a]">{t.logDebugNote}</p>}
      <Stepper
        label={t.setFocusMin}
        unit={t.minUnit}
        decAria={t.setDecrease(t.setFocusMin)}
        incAria={t.setIncrease(t.setFocusMin)}
        value={s.focusMin}
        min={1}
        max={120}
        presets={[15, 25, 40, 50]}
        onChange={(v) => updateSave({ focusMin: v })}
      />
      <Stepper
        label={t.setBreakMin}
        unit={t.minUnit}
        decAria={t.setDecrease(t.setBreakMin)}
        incAria={t.setIncrease(t.setBreakMin)}
        value={s.breakMin}
        min={1}
        max={30}
        presets={[3, 5, 10, 15]}
        onChange={(v) => updateSave({ breakMin: v })}
      />
      <p className="-mt-1 mb-3 text-[11px] text-[#667480]">{t.setNextLegHint}</p>

      <Toggle label={t.setAutoPause} desc={t.setAutoPauseDesc} on={s.autoPause} onChange={(v) => updateSave({ autoPause: v })} />
      <Toggle label={t.setShowTime} desc={t.setShowTimeDesc} on={s.showTime} onChange={(v) => updateSave({ showTime: v })} />
      <Toggle
        label={t.setStarChart}
        desc={t.setStarChartDesc}
        on={s.starChartMode !== "stars"}
        onChange={(v) => updateSave({ starChartMode: v ? "subtle" : "stars" })}
      />
      <Toggle
        label={t.setEcoSky}
        desc={t.setEcoSkyDesc}
        on={s.ecoSky}
        onChange={(v) => updateSave({ ecoSky: v })}
      />
      {reduced && <p className="mt-2 text-[11px] text-[#667480]">{t.setReducedMotion}</p>}

      <SaveSyncSection
        wakeLockStatus={wakeLockStatus}
        miniMode={miniMode}
        onToggleMini={onToggleMini}
        onWhisper={onWhisper}
      />
    </Drawer>
  );
}

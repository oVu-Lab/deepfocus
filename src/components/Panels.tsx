import { useState, type ReactNode } from "react";
import { audio } from "../audio/engine";
import { BODIES, CHANNELS, N, originIdx, targetIdx } from "../data/bodies";
import { formatShortDate, getDayContinuity, shiftDayKey } from "../game/ritual";
import { DEBUG, updateSave, useSave, type Volumes } from "../game/save";
import { BODY_TEXT, CHANNEL_TEXT, UI, fmtDurationLocalized, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";

export function Drawer({ title, onClose, compact = false, wide = false, journal = false, atlas = false, children }: { title: string; onClose: () => void; compact?: boolean; wide?: boolean; journal?: boolean; atlas?: boolean; children: ReactNode }) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  return (
    <aside className={`drawer${compact ? " drawer-compact" : ""}${wide ? " drawer-wide" : ""}${journal ? " drawer-journal" : ""}${atlas ? " drawer-atlas" : ""}`} role="dialog" aria-label={title}>
      <header className={`flex items-center justify-between gap-2 px-4 pb-2 pt-3.5${atlas ? " border-b border-[#d8b27f]/12" : ""}`}>
        <div className="flex items-center gap-2">
          {atlas && (
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#d8b27f]/85" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" strokeOpacity="0.65" />
              <path d="M8 1.2v2.1M8 12.7v2.1M1.2 8h2.1M12.7 8h2.1" strokeLinecap="round" />
              <path d="M8 4.4l1.1 2.5L11.6 8 9.1 9.1 8 11.6 6.9 9.1 4.4 8l2.5-1.1z" fill="currentColor" fillOpacity="0.35" stroke="none" />
            </svg>
          )}
          <h2 className={`text-[13px] font-medium tracking-[0.18em] ${atlas ? "text-[#e5d2b2]" : "text-[#b9c3cd]"}`}>{title}</h2>
        </div>
        <button
          onClick={onClose}
          aria-label={t.closePanel}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#8795a3] transition hover:bg-white/5 hover:text-[#cfd8e0]"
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

const sectionTitle = "mb-2 mt-5 text-[11px] tracking-[0.2em] text-[#76848f] first:mt-1";
const chip =
  "rounded-full border px-3 py-1 text-[12px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fb0c9]/60";

/* ================= 声音 ================= */

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="mb-3.5 block">
      <div className="mb-1 flex items-center justify-between text-[12px] text-[#a3afba]">
        <span>{label}</span>
        <span className="tabular-nums text-[#6f7d89]">{Math.round(value * 100)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="range"
        aria-label={label}
      />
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
      <Slider label={t.volMaster} value={vol.master} onChange={(v) => setVol("master", v)} />
      <Slider label={t.volMusic} value={vol.music} onChange={(v) => setVol("music", v)} />
      <Slider label={t.volEngine} value={vol.engine} onChange={(v) => setVol("engine", v)} />
      <Slider label={t.volPad} value={vol.pad} onChange={(v) => setVol("pad", v)} />
      <Slider label={t.volSpark} value={vol.spark} onChange={(v) => setVol("spark", v)} />

      <button
        onClick={toggleMute}
        aria-pressed={muted}
        className={`${chip} mt-1 w-full py-2 ${muted ? "border-[#d8b27f]/40 bg-[#d8b27f]/10 text-[#e0c39b]" : "border-white/10 text-[#aab6c2] hover:bg-white/5"}`}
      >
        {muted ? t.mutedLabel : t.muteLabel}
      </button>

      <div className={sectionTitle}>{t.radioChannels}</div>
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c, i) => (
          <button
            key={c.id}
            onClick={() => onChannel(i)}
            aria-pressed={channel === i}
            className={`${chip} py-2 ${
              channel === i ? "border-[#8fb0c9]/40 bg-[#8fb0c9]/10 text-[#cfe0ee]" : "border-white/10 text-[#9aa7b4] hover:bg-white/5"
            }`}
          >
            {CHANNEL_TEXT[c.id][lang].name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-[#74828e]">{curChText.hint}.</p>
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
        className={`${todos.length > 0 ? "mb-2.5" : ""} flex gap-2`}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.todoPlaceholder}
          maxLength={80}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-[13px] text-[#d3dae1] placeholder:text-[#5f6c77] focus:border-[#8fb0c9]/40 focus:outline-none"
        />
        <button type="submit" className={`${chip} shrink-0 whitespace-nowrap border-white/10 px-3 text-[#aab6c2] hover:bg-white/5`}>
          {t.todoAdd}
        </button>
      </form>

      <ul className="space-y-1.5">
        {todos.map((item) => (
          <li key={item.id} className="group relative flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
            <button
              onClick={() => toggle(item.id)}
              role="checkbox"
              aria-checked={item.done}
              aria-label={item.done ? t.todoUncheck(item.text) : t.todoCheck(item.text)}
              className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                item.done ? "border-[#e0c39b]/60 bg-[#e0c39b]/20" : "border-white/20 hover:border-[#e0c39b]/50"
              }`}
            >
              {item.done && <span className="h-1.5 w-1.5 rounded-full bg-[#f0d6a8] shadow-[0_0_8px_2px_rgba(240,214,168,0.55)]" />}
              {bursts[item.id] && <Burst />}
            </button>
            <span className={`min-w-0 flex-1 break-words text-[13px] transition ${item.done ? "text-[#5f6c77] line-through decoration-white/20" : "text-[#c5ced6]"}`}>
              {item.text}
            </span>
            <button
              onClick={() => remove(item.id)}
              aria-label={t.todoDelete(item.text)}
              className="rounded-full p-1 text-[#5f6c77] opacity-0 transition hover:text-[#b9c3cd] focus:opacity-100 group-hover:opacity-100 max-sm:opacity-60"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </li>
        ))}
      </ul>

      {todos.length > 0 && (
        <div className="mt-4 flex items-center justify-between text-[12px] text-[#6f7d89]">
          <span>{t.todoDoneCount(doneCount, todos.length)}</span>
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
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <div className="text-[11px] text-[#76848f]">{label}</div>
      <div className="mt-0.5 text-[15px] text-[#cdd6de]">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-[#667480]">{sub}</div>}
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
          <button aria-label={decAria} onClick={() => onChange(Math.max(min, value - 1))} className="h-6 w-6 rounded-full border border-white/10 text-[#9aa7b4] hover:bg-white/5">
            −
          </button>
          <span className="w-14 whitespace-nowrap text-center tabular-nums text-[#cdd6de]">
            {value} {unit}
          </span>
          <button aria-label={incAria} onClick={() => onChange(Math.min(max, value + 1))} className="h-6 w-6 rounded-full border border-white/10 text-[#9aa7b4] hover:bg-white/5">
            +
          </button>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => onChange(p)}
            className={`${chip} py-0.5 ${value === p ? "border-[#8fb0c9]/40 bg-[#8fb0c9]/10 text-[#cfe0ee]" : "border-white/10 text-[#8795a3] hover:bg-white/5"}`}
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
    <button onClick={() => onChange(!on)} role="switch" aria-checked={on} className="mb-2.5 flex w-full items-center justify-between gap-3 rounded-lg px-1 py-1 text-left">
      <span>
        <span className="block text-[12.5px] text-[#b3bec8]">{label}</span>
        {desc && <span className="block text-[11px] leading-snug text-[#667480]">{desc}</span>}
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-full border transition ${on ? "border-[#8fb0c9]/40 bg-[#8fb0c9]/25" : "border-white/10 bg-white/5"}`}>
        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${on ? "left-[18px] bg-[#cfe0ee]" : "left-0.5 bg-[#6f7d89]"}`} />
      </span>
    </button>
  );
}

export function LogPanel({ reduced, onClose }: { reduced: boolean; onClose: () => void }) {
  const s = useSave((x) => x);
  const lang = s.lang;
  const t = UI[lang];
  const r = getRitualUI(lang);
  const unlocked = Math.min(N, Object.keys(s.unlockedAt).length);
  const here = BODY_TEXT[BODIES[originIdx(s.arrived)].id][lang];
  const next = BODY_TEXT[BODIES[targetIdx(s.arrived)].id][lang];
  const lap = Math.floor(s.arrived / N);

  const trail = Array.from({ length: 14 }, (_, i) => {
    const offset = i - 13;
    const key = shiftDayKey(offset);
    const kind = getDayContinuity(s.dailyPlans[key]);
    return { offset, key, kind, dateLabel: formatShortDate(offset, lang) };
  });
  const connectedDays = trail.filter((d) => d.kind !== "empty").length;

  return (
    <Drawer title={t.logTitle} onClose={onClose}>
      <div className={sectionTitle}>{t.logToday}</div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logFocus} value={fmtDurationLocalized(s.today.focusSec, lang)} />
        <Stat label={t.logDistance} value={fmtKmLocalized(s.today.km, lang)} />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.today.sessions}` : `${s.today.sessions} 段`} />
        <Stat label={t.logCurrent} value={here.name} sub={t.logNext(next.name)} />
      </div>

      <div className={sectionTitle}>{r.continuityTitle}</div>
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
        <div className="mb-2 flex items-start justify-between gap-2">
          <span className="text-[11px] leading-snug text-[#7c8b98]">{r.continuitySub}</span>
          <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px] text-[#d9c4a4]">{r.continuityCount(connectedDays)}</span>
        </div>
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
                <span className="text-[9.5px] tabular-nums text-[#5f6e7b]">{d.dateLabel}</span>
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

      <div className={sectionTitle}>{t.logTotal}</div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logTotalFocus} value={fmtDurationLocalized(s.totalFocusSec, lang)} />
        <Stat label={t.logTotalDist} value={fmtKmLocalized(s.totalKm, lang)} />
        <Stat label={t.logUnlocked} value={`${unlocked} / ${N}`} sub={lap > 0 ? t.logLaps(lap) : undefined} />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.sessions}` : `${s.sessions} 段`} />
      </div>

      <div className={sectionTitle}>{t.logSettings}</div>
      {DEBUG && <p className="mb-3 rounded-lg border border-[#d8b27f]/25 bg-[#d8b27f]/5 px-3 py-2 text-[11.5px] leading-relaxed text-[#cdb08a]">{t.logDebugNote}</p>}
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
      {reduced && <p className="mt-2 text-[11px] text-[#667480]">{t.setReducedMotion}</p>}
    </Drawer>
  );
}

import { useState, type ReactNode } from "react";
import { audio } from "../audio/engine";
import { BODIES, CHANNELS, N, fmtDuration, fmtKm, originIdx, targetIdx } from "../data/bodies";
import { DEBUG, updateSave, useSave, type Volumes } from "../game/save";

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside className="drawer" role="dialog" aria-label={title}>
      <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
        <h2 className="text-[13px] font-medium tracking-[0.18em] text-[#b9c3cd]">{title}</h2>
        <button
          onClick={onClose}
          aria-label="关闭面板"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#8795a3] transition hover:bg-white/5 hover:text-[#cfd8e0]"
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
  docked,
  onChannel,
  onClose,
}: {
  docked: boolean;
  onChannel: (i: number) => void;
  onClose: () => void;
}) {
  const vol = useSave((s) => s.vol);
  const muted = useSave((s) => s.muted);
  const channel = useSave((s) => s.channel);

  const setVol = (k: keyof Volumes, v: number) => {
    const next = { ...vol, [k]: v };
    updateSave({ vol: next });
    audio.setVolumes(next);
  };
  const toggleMute = () => {
    updateSave({ muted: !muted });
    audio.setMuted(!muted);
  };

  return (
    <Drawer title="声音" onClose={onClose}>
      <Slider label="总音量" value={vol.master} onChange={(v) => setVol("master", v)} />
      <Slider label="电台配乐" value={vol.music} onChange={(v) => setVol("music", v)} />
      <Slider label="引擎低频" value={vol.engine} onChange={(v) => setVol("engine", v)} />
      <Slider label="和声 Pad" value={vol.pad} onChange={(v) => setVol("pad", v)} />
      <Slider label="星光闪烁" value={vol.spark} onChange={(v) => setVol("spark", v)} />

      <button
        onClick={toggleMute}
        aria-pressed={muted}
        className={`${chip} mt-1 w-full py-2 ${muted ? "border-[#d8b27f]/40 bg-[#d8b27f]/10 text-[#e0c39b]" : "border-white/10 text-[#aab6c2] hover:bg-white/5"}`}
      >
        {muted ? "已静音 · 点击恢复" : "静音"}
      </button>

      <div className={sectionTitle}>收音机频道</div>
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c, i) => (
          <button
            key={c.id}
            disabled={!docked}
            onClick={() => onChannel(i)}
            aria-pressed={channel === i}
            className={`${chip} py-2 ${
              channel === i ? "border-[#8fb0c9]/40 bg-[#8fb0c9]/10 text-[#cfe0ee]" : "border-white/10 text-[#9aa7b4] hover:bg-white/5"
            } disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            {c.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-[#74828e]">
        {CHANNELS[channel].hint}。{docked ? "" : "航行途中收音机会安静地守着，停泊时再来换台。"}
      </p>
    </Drawer>
  );
}

/* ================= 待办 ================= */

function Burst() {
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
  const [text, setText] = useState("");
  const [bursts, setBursts] = useState<Record<string, number>>({});

  const add = () => {
    const t = text.trim();
    if (!t) return;
    updateSave((s) => ({ todos: [...s.todos, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: t, done: false }] }));
    setText("");
  };
  const toggle = (id: string) => {
    const item = todos.find((t) => t.id === id);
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
    updateSave((s) => ({ todos: s.todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }));
  };
  const remove = (id: string) => updateSave((s) => ({ todos: s.todos.filter((t) => t.id !== id) }));
  const doneCount = todos.filter((t) => t.done).length;

  return (
    <Drawer title="今日待办" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="mb-3 flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="这一程想做什么？"
          maxLength={80}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[13px] text-[#d3dae1] placeholder:text-[#5f6c77] focus:border-[#8fb0c9]/40 focus:outline-none"
        />
        <button type="submit" className={`${chip} border-white/10 px-3 text-[#aab6c2] hover:bg-white/5`}>
          添加
        </button>
      </form>

      {todos.length === 0 && <p className="py-6 text-center text-[12.5px] leading-relaxed text-[#66737e]">还没有待办。写下一件小事，完成时会亮起一点光。</p>}

      <ul className="space-y-1.5">
        {todos.map((t) => (
          <li key={t.id} className="group relative flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
            <button
              onClick={() => toggle(t.id)}
              role="checkbox"
              aria-checked={t.done}
              aria-label={t.done ? `取消完成：${t.text}` : `完成：${t.text}`}
              className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                t.done ? "border-[#e0c39b]/60 bg-[#e0c39b]/20" : "border-white/20 hover:border-[#e0c39b]/50"
              }`}
            >
              {t.done && <span className="h-1.5 w-1.5 rounded-full bg-[#f0d6a8] shadow-[0_0_8px_2px_rgba(240,214,168,0.55)]" />}
              {bursts[t.id] && <Burst />}
            </button>
            <span className={`min-w-0 flex-1 break-words text-[13px] transition ${t.done ? "text-[#5f6c77] line-through decoration-white/20" : "text-[#c5ced6]"}`}>
              {t.text}
            </span>
            <button
              onClick={() => remove(t.id)}
              aria-label={`删除：${t.text}`}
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
          <span>
            已完成 {doneCount} / {todos.length}
          </span>
          {doneCount > 0 && (
            <button onClick={() => updateSave((s) => ({ todos: s.todos.filter((t) => !t.done) }))} className="text-[#8795a3] underline-offset-4 hover:text-[#cfd8e0] hover:underline">
              收起已完成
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

function Stepper({ label, value, min, max, presets, onChange }: { label: string; value: number; min: number; max: number; presets: number[]; onChange: (v: number) => void }) {
  return (
    <div className="mb-3.5">
      <div className="mb-1.5 flex items-center justify-between text-[12px] text-[#a3afba]">
        <span>{label}</span>
        <span className="flex items-center gap-1.5">
          <button aria-label={`${label}减少`} onClick={() => onChange(Math.max(min, value - 1))} className="h-6 w-6 rounded-full border border-white/10 text-[#9aa7b4] hover:bg-white/5">
            −
          </button>
          <span className="w-12 text-center tabular-nums text-[#cdd6de]">{value} 分</span>
          <button aria-label={`${label}增加`} onClick={() => onChange(Math.min(max, value + 1))} className="h-6 w-6 rounded-full border border-white/10 text-[#9aa7b4] hover:bg-white/5">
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
  const unlocked = Math.min(N, Object.keys(s.unlockedAt).length);
  const here = BODIES[originIdx(s.arrived)];
  const next = BODIES[targetIdx(s.arrived)];
  const lap = Math.floor(s.arrived / N);

  return (
    <Drawer title="航行日志" onClose={onClose}>
      <div className={sectionTitle}>今日</div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="专注" value={fmtDuration(s.today.focusSec)} />
        <Stat label="航行里程" value={fmtKm(s.today.km)} />
        <Stat label="完成航段" value={`${s.today.sessions} 段`} />
        <Stat label="当前位置" value={here.name} sub={`下一站 ${next.name}`} />
      </div>

      <div className={sectionTitle}>累计</div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="累计专注" value={fmtDuration(s.totalFocusSec)} />
        <Stat label="已航行里程" value={fmtKm(s.totalKm)} />
        <Stat label="已解锁天体" value={`${unlocked} / ${N}`} sub={lap > 0 ? `已完成 ${lap} 圈巡游` : undefined} />
        <Stat label="完成航段" value={`${s.sessions} 段`} />
      </div>

      <div className={sectionTitle}>航行设置</div>
      {DEBUG && <p className="mb-3 rounded-lg border border-[#d8b27f]/25 bg-[#d8b27f]/5 px-3 py-2 text-[11.5px] leading-relaxed text-[#cdb08a]">调试模式：专注 10 秒，休息 5 秒，存档独立保存。</p>}
      <Stepper label="专注时长" value={s.focusMin} min={1} max={120} presets={[15, 25, 40, 50]} onChange={(v) => updateSave({ focusMin: v })} />
      <Stepper label="休息时长" value={s.breakMin} min={1} max={30} presets={[3, 5, 10, 15]} onChange={(v) => updateSave({ breakMin: v })} />
      <p className="-mt-1 mb-3 text-[11px] text-[#667480]">新的时长会在下一段航程生效。</p>

      <Toggle label="切换标签页时温和暂停" desc="离开页面只会暂停，不扣任何进度" on={s.autoPause} onChange={(v) => updateSave({ autoPause: v })} />
      <Toggle label="显示计时数字" desc="也可以直接点击窗前的时间来切换" on={s.showTime} onChange={(v) => updateSave({ showTime: v })} />
      {reduced && <p className="mt-2 text-[11px] text-[#667480]">已根据系统的“减少动态效果”降低视差与粒子速度。</p>}
    </Drawer>
  );
}

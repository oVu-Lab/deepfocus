import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "./audio/engine";
import { AlbumPanel } from "./components/AlbumPanel";
import { Hud, Toolbar, type PanelId } from "./components/Hud";
import { LogPanel, SoundPanel, TodoPanel } from "./components/Panels";
import { BODIES, CHANNELS, N, targetIdx } from "./data/bodies";
import { DEBUG, getSave, updateSave, useSave } from "./game/save";
import { useVoyage, voyage } from "./game/voyage";
import Cockpit, { BLOOM_AT } from "./scene/Cockpit";
import SpaceCanvas from "./scene/SpaceCanvas";

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

function useReducedMotion() {
  const [r, setR] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

interface Toast {
  id: number;
  title: string;
  sub: string;
  cardId: string;
}

export default function App() {
  const [started, setStarted] = useState(false);
  const [introGone, setIntroGone] = useState(false);
  const [panel, setPanel] = useState<PanelId>(null);
  const [dnd, setDnd] = useState(false);
  const [whisper, setWhisper] = useState({ text: "", key: 0 });
  const [toast, setToast] = useState<Toast | null>(null);
  const [albumFocus, setAlbumFocus] = useState<string | null>(null);
  const [waterKey, setWaterKey] = useState(0);
  const [radioKey, setRadioKey] = useState(0);
  const [sipKey, setSipKey] = useState(0);
  const windowRef = useRef<HTMLDivElement>(null);
  const lastGrow = useRef(0);
  const reduced = useReducedMotion();

  const phase = useVoyage((s) => s.phase);
  const docked = phase !== "focus";
  const channel = useSave((s) => s.channel);
  const muted = useSave((s) => s.muted);
  const waters = useSave((s) => s.waters);
  const cardCount = useSave((s) => Math.min(N, Object.keys(s.unlockedAt).length));
  const seenCards = useSave((s) => s.seenCards);

  const say = useCallback((text: string) => setWhisper((w) => ({ text, key: w.key + 1 })), []);

  /* ---------- 启航 ---------- */
  const begin = useCallback(() => {
    if (started) return;
    setStarted(true);
    const s = getSave();
    audio.start({ vol: s.vol, muted: s.muted, channel: s.channel, phase: "rest" }).catch((e) => console.error("audio", e));
    window.setTimeout(() => setIntroGone(true), 3200);
    window.setTimeout(() => say("欢迎登舰，值班员。准备好了就出发。"), 2600);
  }, [started, say]);

  /* ---------- 航行事件 → 声音与提示 ---------- */
  useEffect(() => {
    return voyage.on((e) => {
      const s = getSave();
      switch (e.type) {
        case "depart":
          audio.setPhase("focus");
          if (e.auto) audio.departChime();
          say(`出发 · 前往 ${BODIES[targetIdx(s.arrived)].name}`);
          break;
        case "arrive": {
          const b = BODIES[e.idx];
          audio.setPhase("rest");
          audio.arrive(b.chord);
          say(`抵达 ${b.name}。靠港了，可以摸摸收音机、浇浇花，也能点点窗外的灯和石头。`);
          if (e.isNew) setToast({ id: Date.now(), title: `抵达 ${b.name}`, sub: "收到一张新的明信片", cardId: b.id });
          break;
        }
        case "pause":
          say(e.auto ? "已为你温和暂停，回来后点“继续”就好。" : "航行已暂停。");
          break;
        case "resume":
          say("继续航行。");
          break;
        case "stop":
          audio.setPhase("rest");
          say("已停靠。航程已保存，随时可以继续。");
          break;
        default:
          break;
      }
    });
  }, [say]);

  /* ---------- 切换标签页：温和暂停，不扣进度 ---------- */
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        if (getSave().autoPause) voyage.pause(true);
      } else {
        audio.resumeContext();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  /* ---------- 键盘 ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else if (dnd) setDnd(false);
        return;
      }
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (e.code === "Space" && started && !dnd && tag !== "INPUT" && tag !== "BUTTON" && tag !== "TEXTAREA" && t?.getAttribute("role") !== "button") {
        e.preventDefault();
        voyage.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, dnd, started]);

  /* ---------- 提示条自动淡出 ---------- */
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 14000);
    return () => window.clearTimeout(id);
  }, [toast]);

  /* ---------- 休息时的互动 ---------- */
  const onRadio = useCallback(() => {
    const next = (getSave().channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
    say(`收音机 · 「${CHANNELS[next].name}」 ${CHANNELS[next].hint}`);
  }, [say]);

  const onWater = useCallback(() => {
    audio.poke("water");
    setWaterKey((k) => k + 1);
    const now = Date.now();
    const cd = DEBUG ? 4000 : 60000;
    if (now - lastGrow.current >= cd) {
      lastGrow.current = now;
      const w = getSave().waters + 1;
      updateSave({ waters: w });
      if (w === BLOOM_AT) say("它开花了。");
      else if (w > BLOOM_AT) say("它长得很好，花开得安安静静。");
      else say(pick(["一片新叶正在慢慢展开……", "水渗进土里，叶子悄悄舒展。", "它喝到水了，慢慢长高了一点。"]));
    } else {
      say("土还是润润的，叶子正在慢慢舒展。");
    }
  }, [say]);

  const onCup = useCallback(() => {
    audio.poke("cup");
    setSipKey((k) => k + 1);
    say(pick(["温度刚刚好。", "热气慢慢散开，肩膀也松了一点。", "好咖啡，配一段好航线。", "喝一口，再看看窗外。"]));
  }, [say]);

  const onPoke = useCallback(
    (kind: "rock" | "station") => {
      audio.poke(kind);
      say(
        kind === "rock"
          ? pick(["小石头在远处闪了一下，像是在回应你。", "它慢慢转了个身。", "一粒碎石轻轻亮起，又安静下来。"])
          : pick(["站台的灯一盏一盏亮了起来。", "灯光顺着桁架缓缓流过。", "站台向你眨了眨眼。"])
      );
    },
    [say]
  );

  const onChannel = useCallback(
    (i: number) => {
      updateSave({ channel: i });
      audio.setChannel(i, true);
      setRadioKey((k) => k + 1);
    },
    []
  );

  const enterDnd = () => {
    setPanel(null);
    setDnd(true);
  };

  return (
    <div className="app" data-started={started} data-dnd={dnd} data-reduced={reduced}>
      <div className="scene-fade">
        <SpaceCanvas windowRef={windowRef} reduced={reduced} onPoke={onPoke} />

        {/* 舷窗：窗外为 canvas，窗内叠加计时与操作 */}
        <div ref={windowRef} className="scene-window">
          <Hud dnd={dnd} whisper={whisper} />
        </div>

        <header className="top-bar">
          <div className="flex items-center gap-2 text-[#8795a3]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 opacity-80" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 13l15-4 3 3-3 3-15-2z" />
              <path d="M7 12.5V9l4-1" />
              <path d="M2 12h-0" />
            </svg>
            <span className="text-[12.5px] tracking-[0.3em] text-[#a3b0bd]/80">深空货运</span>
            {DEBUG && <span className="rounded border border-[#d8b27f]/30 px-1.5 py-px text-[10px] tracking-wider text-[#d8b27f]/80">DEBUG</span>}
          </div>
          <Toolbar
            panel={panel}
            muted={muted}
            newCards={cardCount > seenCards}
            onPanel={(p) => {
              if (p !== "album") setAlbumFocus(null);
              setPanel(p);
            }}
            onDnd={enterDnd}
          />
        </header>

        <section className="console" aria-label="驾驶舱操作台">
          <Cockpit
            interactive={docked && started}
            channel={channel}
            waters={waters}
            waterKey={waterKey}
            radioKey={radioKey}
            sipKey={sipKey}
            onRadio={onRadio}
            onWater={onWater}
            onCup={onCup}
          />
        </section>

        {panel === "sound" && <SoundPanel docked={docked} onChannel={onChannel} onClose={() => setPanel(null)} />}
        {panel === "todo" && <TodoPanel onClose={() => setPanel(null)} />}
        {panel === "album" && <AlbumPanel focusId={albumFocus} onClose={() => { setPanel(null); setAlbumFocus(null); }} />}
        {panel === "log" && <LogPanel reduced={reduced} onClose={() => setPanel(null)} />}

        {toast && !dnd && (
          <div key={toast.id} className="toast" role="status">
            <div>
              <div className="text-[13px] tracking-[0.12em] text-[#d9c4a4]">{toast.title}</div>
              <div className="text-[11.5px] text-[#8795a3]">{toast.sub}</div>
            </div>
            <button
              className="rounded-full border border-white/10 px-3 py-1 text-[12px] text-[#b3bec8] transition hover:bg-white/5"
              onClick={() => {
                setAlbumFocus(toast.cardId);
                setPanel("album");
                setToast(null);
              }}
            >
              翻看
            </button>
            <button aria-label="关闭提示" className="px-1 text-[#6f7d89] hover:text-[#cfd8e0]" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}

        {dnd && (
          <button className="dnd-exit" onClick={() => setDnd(false)} aria-label="退出勿扰模式" title="退出勿扰模式（Esc）">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      {!introGone && (
        <div className={`intro ${started ? "leaving" : ""}`}>
          <div className="intro-stars" aria-hidden="true" />
          <p className="mb-3 text-[11px] tracking-[0.6em] text-[#7f8f9d]">DEEP SPACE FREIGHT</p>
          <h1 className="mb-2 text-[clamp(30px,7vw,52px)] font-extralight tracking-[0.35em] text-[#cdd8e2]">深空货运</h1>
          <p className="mb-12 max-w-[320px] px-6 text-center text-[13px] leading-relaxed tracking-[0.12em] text-[#7a8995]">
            一艘长途货运飞船，一段安静的航程。
            <br />
            专注就是向前，休息就是靠港。
          </p>
          <button onClick={begin} autoFocus className="intro-btn" aria-label="点击启航">
            <span>点击启航</span>
          </button>
          <p className="mt-8 px-6 text-center text-[11px] tracking-[0.14em] text-[#5d6b77]">声音将由浏览器实时合成 · 建议佩戴耳机，音量调到舒适即可</p>
        </div>
      )}
    </div>
  );
}

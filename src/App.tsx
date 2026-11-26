import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "./audio/engine";
import { AlbumPanel } from "./components/AlbumPanel";
import { Hud, Toolbar, type PanelId } from "./components/Hud";
import { LogPanel, SoundPanel, TodoPanel } from "./components/Panels";
import { BODIES, CHANNELS, N, targetIdx } from "./data/bodies";
import { DEBUG, getSave, updateSave, useSave } from "./game/save";
import { voyage } from "./game/voyage";
import { BODY_TEXT, CHANNEL_TEXT, UI } from "./i18n";
import Cockpit, { BLOOM_AT } from "./scene/Cockpit";
import SpaceCanvas from "./scene/SpaceCanvas";

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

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

  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const channel = useSave((s) => s.channel);
  const muted = useSave((s) => s.muted);
  const waters = useSave((s) => s.waters);
  const lampOn = useSave((s) => s.lampOn);
  const cardCount = useSave((s) => Math.min(N, Object.keys(s.unlockedAt).length));
  const seenCards = useSave((s) => s.seenCards);

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.title = UI[lang].pageTitle;
  }, [lang]);

  const say = useCallback((text: string) => setWhisper((w) => ({ text, key: w.key + 1 })), []);

  /* ---------- 启航 ---------- */
  const begin = useCallback(() => {
    if (started) return;
    setStarted(true);
    const s = getSave();
    audio.start({ vol: s.vol, muted: s.muted, channel: s.channel, phase: "rest" }).catch((e) => console.error("audio", e));
    window.setTimeout(() => setIntroGone(true), 3200);
    window.setTimeout(() => say(UI[getSave().lang].welcomeWhisper), 2600);
  }, [started, say]);

  /* ---------- 航行事件 → 声音与提示 ---------- */
  useEffect(() => {
    return voyage.on((e) => {
      const s = getSave();
      const l = s.lang;
      const ui = UI[l];
      switch (e.type) {
        case "depart": {
          const tgtName = BODY_TEXT[BODIES[targetIdx(s.arrived)].id][l].name;
          audio.setPhase("focus");
          if (e.auto) audio.departChime();
          say(ui.departWhisper(tgtName));
          break;
        }
        case "arrive": {
          const b = BODIES[e.idx];
          const bName = BODY_TEXT[b.id][l].name;
          audio.setPhase("rest");
          audio.arrive(b.chord);
          say(ui.arriveWhisper(bName));
          if (e.isNew) setToast({ id: Date.now(), title: ui.arriveToastTitle(bName), sub: ui.arriveToastSub, cardId: b.id });
          break;
        }
        case "pause":
          say(e.auto ? ui.pauseAutoWhisper : ui.pauseWhisper);
          break;
        case "resume":
          say(ui.resumeWhisper);
          break;
        case "stop":
          audio.setPhase("rest");
          say(ui.stopWhisper);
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
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (e.code === "Space" && started && !dnd && tag !== "INPUT" && tag !== "BUTTON" && tag !== "TEXTAREA" && targetEl?.getAttribute("role") !== "button") {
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

  /* ---------- 驾驶台互动 ---------- */
  const onRadio = useCallback(() => {
    const s = getSave();
    const next = (s.channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
    const chText = CHANNEL_TEXT[CHANNELS[next].id][s.lang];
    say(UI[s.lang].radioWhisper(chText.name, chText.hint));
  }, [say]);

  const onLamp = useCallback(() => {
    const s = getSave();
    const next = !s.lampOn;
    updateSave({ lampOn: next });
    audio.poke("lamp");
    const ui = UI[s.lang];
    say(next ? ui.lampOnWhisper : ui.lampOffWhisper);
  }, [say]);

  const onWater = useCallback(() => {
    audio.poke("water");
    setWaterKey((k) => k + 1);
    const now = Date.now();
    const cd = DEBUG ? 4000 : 60000;
    const s = getSave();
    const ui = UI[s.lang];
    if (now - lastGrow.current >= cd) {
      lastGrow.current = now;
      const w = s.waters + 1;
      updateSave({ waters: w });
      if (w === BLOOM_AT) say(ui.bloomWhisper);
      else if (w > BLOOM_AT) say(ui.bloomedWhisper);
      else say(pick(ui.waterGrowWhispers));
    } else {
      say(ui.waterMoistWhisper);
    }
  }, [say]);

  const onCup = useCallback(() => {
    audio.poke("cup");
    setSipKey((k) => k + 1);
    say(pick(UI[getSave().lang].cupWhispers));
  }, [say]);

  const onPoke = useCallback(
    (kind: "rock" | "station") => {
      audio.poke(kind);
      const ui = UI[getSave().lang];
      say(pick(kind === "rock" ? ui.rockWhispers : ui.stationWhispers));
    },
    [say]
  );

  const onChannel = useCallback((i: number) => {
    updateSave({ channel: i });
    audio.setChannel(i, true);
    setRadioKey((k) => k + 1);
  }, []);

  const enterDnd = () => {
    setPanel(null);
    setDnd(true);
  };

  return (
    <div className="app" data-started={started} data-dnd={dnd} data-reduced={reduced} data-lamp={lampOn}>
      <div className="scene-fade">
        {started && <SpaceCanvas windowRef={windowRef} reduced={reduced} onPoke={onPoke} />}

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
            <span className="text-[12.5px] tracking-[0.3em] text-[#a3b0bd]/80">{t.brand}</span>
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

        <section className="console" aria-label={t.consoleAria}>
          <Cockpit
            interactive={started}
            lampOn={lampOn}
            channel={channel}
            waters={waters}
            waterKey={waterKey}
            radioKey={radioKey}
            sipKey={sipKey}
            onRadio={onRadio}
            onLamp={onLamp}
            onWater={onWater}
            onCup={onCup}
          />
        </section>

        {panel === "sound" && <SoundPanel onChannel={onChannel} onClose={() => setPanel(null)} />}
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
              {t.viewPostcard}
            </button>
            <button aria-label={t.closeToast} className="px-1 text-[#6f7d89] hover:text-[#cfd8e0]" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}

        {dnd && (
          <button className="dnd-exit" onClick={() => setDnd(false)} aria-label={t.exitDnd} title={t.exitDnd}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      {!introGone && (
        <div className={`intro ${started ? "leaving" : ""}`}>
          <div className="intro-stars" aria-hidden="true" />
          <p className="mb-3 text-[11px] tracking-[0.6em] text-[#7f8f9d]">{t.introSub}</p>
          <h1 className="mb-2 text-[clamp(30px,7vw,52px)] font-extralight tracking-[0.28em] text-[#cdd8e2]">{t.introTitle}</h1>
          <p className="mb-12 max-w-[360px] px-6 text-center text-[13px] leading-relaxed tracking-[0.08em] text-[#7a8995]">
            {t.introDesc1}
            <br />
            {t.introDesc2}
          </p>
          <button onClick={begin} autoFocus className="intro-btn" aria-label={t.introBtn}>
            <span>{t.introBtn}</span>
          </button>
          <p className="mt-8 px-6 text-center text-[11px] tracking-[0.12em] text-[#5d6b77]">{t.introHint}</p>
        </div>
      )}
    </div>
  );
}

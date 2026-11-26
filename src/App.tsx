import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "./audio/engine";
import { AlbumPanel } from "./components/AlbumPanel";
import { ConstellationCard } from "./components/ConstellationCard";
import { CosmicEvents } from "./components/CosmicEvents";
import { Hud, LangSwitch, Toolbar, type PanelId } from "./components/Hud";
import { LogPanel, SoundPanel, TodoPanel } from "./components/Panels";
import { PhaseChronometer } from "./components/PhaseChronometer";
import { RitualPanel } from "./components/RitualPanel";
import { StarChartPanel } from "./components/StarChartPanel";
import { BODIES, CHANNELS, N, targetIdx } from "./data/bodies";
import {
  CONSTELLATIONS,
  getActiveFrontierIndex,
  getConstellationProgress,
  getLitConstellationCount,
} from "./data/constellations";
import { emptyDailyPlan, getCurrentPhase, getHudAnchor, getPhaseProgress, shiftDayKey } from "./game/ritual";
import { DEBUG, getSave, updateSave, useSave } from "./game/save";
import { voyage } from "./game/voyage";
import { BODY_TEXT, CHANNEL_TEXT, UI } from "./i18n";
import { getRitualUI } from "./ritualI18n";
import Cockpit, { BLOOM_AT } from "./scene/Cockpit";
import SpaceCanvas, { type ConstellationPulseReq } from "./scene/SpaceCanvas";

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
  const [selectedConstellationId, setSelectedConstellationId] = useState<string | null>(null);
  const [pulseConstellation, setPulseConstellation] = useState<ConstellationPulseReq | null>(null);
  const [waterKey, setWaterKey] = useState(0);
  const [radioKey, setRadioKey] = useState(0);
  const [sipKey, setSipKey] = useState(0);
  const [journalKey, setJournalKey] = useState(0);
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
  const litConstellations = useSave((s) => getLitConstellationCount(s.sessions));
  const seenConstellations = useSave((s) => s.seenConstellations);
  const dailyPlans = useSave((s) => s.dailyPlans);

  const todayPlan = dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
  const journalPulse = todayPlan.emergency.active;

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
    window.setTimeout(() => {
      const cur = getSave();
      const plan = cur.dailyPlans[shiftDayKey(0)];
      const mantra = plan?.prep.mantra.trim();
      say(mantra ? `「${mantra}」` : UI[cur.lang].welcomeWhisper);
    }, 2600);
  }, [started, say]);

  /* ---------- 航行事件 → 声音与提示 ---------- */
  useEffect(() => {
    return voyage.on((e) => {
      const s = getSave();
      const l = s.lang;
      const ui = UI[l];
      const r = getRitualUI(l);
      switch (e.type) {
        case "depart": {
          const tgtName = BODY_TEXT[BODIES[targetIdx(s.arrived)].id][l].name;
          audio.setPhase("focus");
          if (e.auto) audio.departChime();
          const plan = s.dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
          const anchor = getHudAnchor(plan, getCurrentPhase());
          if (anchor?.text) {
            say(r.departWithAnchor(tgtName, anchor.text));
          } else {
            say(ui.departWhisper(tgtName));
          }
          break;
        }
        case "arrive": {
          const b = BODIES[e.idx];
          const bName = BODY_TEXT[b.id][l].name;
          audio.setPhase("rest");
          audio.arrive(b.chord);
          if (e.newConstellationId) {
            const cDef = CONSTELLATIONS.find((c) => c.id === e.newConstellationId);
            setPulseConstellation({ id: e.newConstellationId, key: Date.now(), celebration: true });
            if (cDef) {
              say(ui.chartWhisperUnlocked(cDef.text[l].name));
            } else {
              say(ui.arriveWhisper(bName));
            }
          } else {
            const frontier = CONSTELLATIONS[getActiveFrontierIndex(s.sessions)];
            if (frontier) {
              setPulseConstellation({ id: frontier.id, key: Date.now(), celebration: false });
            }
            say(ui.arriveWhisper(bName));
          }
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
        case "breakStart":
          audio.setPhase("rest");
          audio.poke("cup");
          say(ui.breakStartWhisper(DEBUG ? 0 : s.breakMin));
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
        else if (selectedConstellationId) setSelectedConstellationId(null);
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
  }, [panel, selectedConstellationId, dnd, started]);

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

  const onJournal = useCallback(() => {
    audio.poke("journal");
    setJournalKey((k) => k + 1);
    setPanel((cur) => {
      const opening = cur !== "ritual";
      if (opening) {
        const s = getSave();
        const r = getRitualUI(s.lang);
        const plan = s.dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
        const ph = getCurrentPhase();
        const prog = getPhaseProgress(plan, ph);
        say(r.journalOpenWhisper(r.phases[ph].title, prog.done, prog.total));
      }
      return opening ? "ritual" : null;
    });
  }, [say]);

  const onSealReward = useCallback(() => {
    setWaterKey((k) => k + 1);
    const s = getSave();
    updateSave({ waters: s.waters + 1 });
  }, []);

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

  const onSelectConstellation = useCallback(
    (id: string | null) => {
      setSelectedConstellationId(id);
      if (!id) return;
      const idx = CONSTELLATIONS.findIndex((c) => c.id === id);
      if (idx < 0) return;
      const s = getSave();
      const ui = UI[s.lang];
      const def = CONSTELLATIONS[idx];
      const prog = getConstellationProgress(idx, s.sessions);
      audio.constellation(idx, prog.litStars > 0);
      const cText = def.text[s.lang];
      if (prog.state === "lit") say(ui.chartWhisperLit(cText.name, cText.alphaStar));
      else if (prog.state === "kindling") say(ui.chartWhisperKindling(cText.name, prog.remainingSessions));
      else say(ui.chartWhisperUncharted(cText.name, def.unlockSessions));
    },
    [say]
  );

  const onPulseConstellation = useCallback((id: string) => {
    const idx = CONSTELLATIONS.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const s = getSave();
    const prog = getConstellationProgress(idx, s.sessions);
    audio.constellation(idx, prog.litStars > 0);
    setPulseConstellation({ id, key: Date.now() });
  }, []);

  const enterDnd = () => {
    setPanel(null);
    setSelectedConstellationId(null);
    setDnd(true);
  };

  return (
    <div className="app" data-started={started} data-dnd={dnd} data-reduced={reduced} data-lamp={lampOn}>
      <div className="scene-fade">
        {started && (
          <SpaceCanvas
            windowRef={windowRef}
            reduced={reduced}
            dnd={dnd}
            selectedConstellationId={selectedConstellationId}
            pulseConstellation={pulseConstellation}
            onPoke={onPoke}
            onSelectConstellation={onSelectConstellation}
          />
        )}

        {/* 舷窗：窗外为 canvas，窗内叠加罕见流星/星云光带与计时操作 */}
        <div ref={windowRef} className="scene-window">
          <CosmicEvents active={started} reduced={reduced} />
          <Hud dnd={dnd} whisper={whisper} onOpenJournal={() => setPanel("ritual")} />
        </div>

        <header className="top-bar">
          <div className="flex min-w-0 items-center gap-2 text-[#8795a3]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-80" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 13l15-4 3 3-3 3-15-2z" />
              <path d="M7 12.5V9l4-1" />
              <path d="M2 12h-0" />
            </svg>
            <span className="text-[12.5px] leading-none tracking-[0.24em] text-[#a3b0bd]/80 max-sm:text-[10.5px] max-sm:tracking-[0.1em]">{t.brand}</span>
            {DEBUG && <span className="shrink-0 rounded border border-[#d8b27f]/30 px-1.5 py-px text-[10px] tracking-wider text-[#d8b27f]/80">DEBUG</span>}
          </div>
          <Toolbar
            panel={panel}
            muted={muted}
            newCards={cardCount > seenCards}
            newConstellations={litConstellations > seenConstellations}
            journalPulse={journalPulse}
            onPanel={(p) => {
              if (p !== "album") setAlbumFocus(null);
              if (p === "ritual") {
                audio.poke("journal");
                setJournalKey((k) => k + 1);
              }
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
            journalKey={journalKey}
            journalOpen={panel === "ritual"}
            onRadio={onRadio}
            onLamp={onLamp}
            onWater={onWater}
            onCup={onCup}
            onJournal={onJournal}
          />
        </section>

        <PhaseChronometer
          dnd={dnd}
          lampOn={lampOn}
          onOpenJournal={() => setPanel("ritual")}
          onOpenSettings={() => setPanel("log")}
        />

        {selectedConstellationId && !dnd && panel !== "chart" && (
          <ConstellationCard
            constellationId={selectedConstellationId}
            onClose={() => setSelectedConstellationId(null)}
            onOpenAtlas={() => setPanel("chart")}
            onPulse={onPulseConstellation}
          />
        )}

        {panel === "sound" && <SoundPanel onChannel={onChannel} onClose={() => setPanel(null)} />}
        {panel === "ritual" && <RitualPanel onClose={() => setPanel(null)} onWhisper={say} onSealReward={onSealReward} />}
        {panel === "todo" && <TodoPanel onClose={() => setPanel(null)} />}
        {panel === "chart" && (
          <StarChartPanel
            selectedId={selectedConstellationId}
            onSelect={(id) => setSelectedConstellationId(id)}
            onPulse={onPulseConstellation}
            onClose={() => {
              setPanel(null);
              setSelectedConstellationId(null);
            }}
          />
        )}
        {panel === "album" && <AlbumPanel focusId={albumFocus} onClose={() => { setPanel(null); setAlbumFocus(null); }} />}
        {panel === "log" && <LogPanel reduced={reduced} onClose={() => setPanel(null)} />}

        {toast && !dnd && (
          <div key={toast.id} className="toast" role="status">
            <div className="min-w-0">
              <div className="text-[13px] tracking-[0.12em] text-[#d9c4a4]">{toast.title}</div>
              <div className="text-[11.5px] text-[#8795a3]">{toast.sub}</div>
            </div>
            <button
              className="shrink-0 whitespace-nowrap rounded-full border border-white/10 px-3 py-1 text-[12px] text-[#b3bec8] transition hover:bg-white/5"
              onClick={() => {
                setAlbumFocus(toast.cardId);
                setPanel("album");
                setToast(null);
              }}
            >
              {t.viewPostcard}
            </button>
            <button aria-label={t.closeToast} className="shrink-0 px-1 text-[#6f7d89] hover:text-[#cfd8e0]" onClick={() => setToast(null)}>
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
          <LangSwitch className="intro-lang" />
          <p className="mb-3 px-4 text-center text-[11px] tracking-[0.45em] text-[#7f8f9d] max-sm:tracking-[0.22em]">{t.introSub}</p>
          <h1 className="mb-3 px-4 text-center text-[clamp(28px,7vw,52px)] font-extralight tracking-[0.22em] text-[#cdd8e2] max-sm:tracking-[0.1em]">{t.introTitle}</h1>
          <p className="mb-7 max-w-[460px] px-6 text-center text-[13px] leading-[1.8] tracking-[0.06em] text-[#8797a6]">
            {t.introDesc1}
            <br />
            {t.introDesc2}
          </p>

          <ul className="mb-9 grid w-full max-w-[610px] grid-cols-1 gap-4 border-y border-white/[0.06] px-6 py-4 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/[0.06] sm:px-2">
            {t.introPillars.map((item, idx) => (
              <li key={item.title} className="flex flex-col items-center px-4 text-center">
                <span className="mb-1.5 text-[#d8b27f]/75" aria-hidden="true">
                  {idx === 0 ? (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 14.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 0V5.2l7-1.4v8.7" />
                      <circle cx="13" cy="12.5" r="2" />
                    </svg>
                  ) : idx === 1 ? (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="10" cy="10" r="6.5" />
                      <path d="M10 6.5V10l2.4 1.6" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 4.5h9.5a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5Z" />
                      <path d="M7 8.5h5.5M7 11.5h4" />
                    </svg>
                  )}
                </span>
                <span className="text-[12px] tracking-[0.08em] text-[#c7d4e0]">{item.title}</span>
                <span className="mt-1 text-[11px] leading-[1.55] tracking-[0.03em] text-[#6d7e8f]">{item.desc}</span>
              </li>
            ))}
          </ul>

          <button onClick={begin} autoFocus className="intro-btn" aria-label={t.introBtn}>
            <span>{t.introBtn}</span>
          </button>
          <p className="mt-7 px-6 text-center text-[11px] tracking-[0.12em] text-[#5d6b77]">{t.introHint}</p>
        </div>
      )}
    </div>
  );
}

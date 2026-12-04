import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio/engine";
import { AlbumPanel } from "./components/AlbumPanel";
import { ArrivalCeremony, CabinAtmosphere, type ArrivalCeremonyData } from "./components/ArrivalCeremony";
import { ConstellationCard } from "./components/ConstellationCard";
import { CosmicEvents } from "./components/CosmicEvents";
import { DebugPerfHud } from "./components/DebugPerfHud";
import { Hud, LangSwitch, Toolbar, type PanelId } from "./components/Hud";
import { MiniPipWindow, useMiniPipController } from "./components/MiniPipWindow";
import { BridgeGuideDrawer, OnboardingTour } from "./components/OnboardingTour";
import { LogPanel, SoundPanel, TodoPanel } from "./components/Panels";
import { PhaseChronometer } from "./components/PhaseChronometer";
import { RitualPanel } from "./components/RitualPanel";
import { StarChartPanel } from "./components/StarChartPanel";
import { CHANNELS } from "./data/bodies";
import {
  CONSTELLATIONS,
  getActiveFrontierIndex,
  getConstellationProgress,
  getLitConstellationCount,
} from "./data/constellations";
import {
  fmtLyLocalized,
  getBlendedDestAtmosphere,
  getBotanicalTier,
  getDestination,
  getSectorGateInfo,
  resolveTargetDestId,
} from "./data/destinations";
import {
  getDiscoveredPhenomenaCount,
  getPhenomenon,
  type PhenomenonId,
} from "./data/phenomena";
import { emptyDailyPlan, getCurrentPhase, getHudAnchor, getPhaseProgress, shiftDayKey } from "./game/ritual";
import {
  DEBUG,
  addTakeaway,
  broadcastTimerState,
  dismissOtherTabNotice,
  dismissRecoveryNotice,
  getSave,
  recordPhenomenonDiscovery,
  updateSave,
  useSave,
  useStorageMeta,
} from "./game/save";
import { useVoyage, voyage } from "./game/voyage";
import { CHANNEL_TEXT, UI } from "./i18n";
import { getRitualUI } from "./ritualI18n";
import Cockpit, { BLOOM_AT } from "./scene/Cockpit";
import { DEBUG_EVENT, DEBUG_PERF, initDebugBridge } from "./scene/perfDebug";
import SpaceCanvas, { type ConstellationPulseReq } from "./scene/SpaceCanvas";
import { useMediaSessionIntegration } from "./system/mediaSession";
import { sendGentleBackgroundNotice } from "./system/notifications";
import { sysTr } from "./system/systemI18n";
import { useScreenWakeLock } from "./system/wakeLock";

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

export default function App() {
  const autostart =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).get("autostart") === "1" || (DEBUG && !!DEBUG_EVENT));
  const [started, setStarted] = useState(autostart);
  const [introGone, setIntroGone] = useState(autostart);

  useEffect(() => {
    if (!DEBUG) return;
    initDebugBridge();
  }, []);

  useEffect(() => {
    if (!DEBUG || !DEBUG_EVENT || !started) return;
    const tId = window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("dsf:debug-event", { detail: { id: DEBUG_EVENT } })
      );
    }, 180);
    return () => window.clearTimeout(tId);
  }, [started]);
  const [panel, setPanel] = useState<PanelId>(null);
  const [dnd, setDnd] = useState(false);
  const [whisper, setWhisper] = useState({ text: "", key: 0 });
  const [ceremony, setCeremony] = useState<ArrivalCeremonyData | null>(null);
  const [pendingTakeaway, setPendingTakeaway] = useState<ArrivalCeremonyData | null>(null);
  const [logStampedPulse, setLogStampedPulse] = useState(false);
  const [albumFocus, setAlbumFocus] = useState<string | null>(null);
  const [albumInitialTab, setAlbumInitialTab] = useState<"postcards" | "phenomena">("postcards");
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepIdx, setTourStepIdx] = useState(0);
  const [lastTouchedProp, setLastTouchedProp] = useState<string | null>(null);
  const [selectedConstellationId, setSelectedConstellationId] = useState<string | null>(null);
  const [pulseConstellation, setPulseConstellation] = useState<ConstellationPulseReq | null>(null);
  const [waterKey, setWaterKey] = useState(0);
  const [dewKey, setDewKey] = useState(0);
  const [radioKey, setRadioKey] = useState(0);
  const [sipKey, setSipKey] = useState(0);
  const [journalKey, setJournalKey] = useState(0);
  const [auraNowTick, setAuraNowTick] = useState(() => Date.now());
  const windowRef = useRef<HTMLDivElement>(null);
  const tourOpenTimer = useRef<number | null>(null);
  const lastGrow = useRef(0);
  const logPulseTimer = useRef<number | null>(null);
  const reduced = useReducedMotion();

  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const channel = useSave((s) => s.channel);
  const muted = useSave((s) => s.muted);
  const waters = useSave((s) => s.waters);
  const lampOn = useSave((s) => s.lampOn);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const keepsakes = useSave((s) => s.keepsakes);
  const unlockedAt = useSave((s) => s.unlockedAt);
  const cardCount = Object.keys(unlockedAt).length;
  const seenCards = useSave((s) => s.seenCards);
  const phenomena = useSave((s) => s.phenomena);
  const seenPhenomena = useSave((s) => s.seenPhenomena);
  const starlightAura = useSave((s) => s.starlightAura);
  const discoveredPhenomenaCount = useMemo(
    () => getDiscoveredPhenomenaCount(phenomena),
    [phenomena]
  );
  const litConstellations = useSave((s) => getLitConstellationCount(s.sessions));
  const seenConstellations = useSave((s) => s.seenConstellations);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const ecoSky = useSave((s) => s.ecoSky);
  const wakeLockEnabled = useSave((s) => s.wakeLockEnabled);
  const storageMeta = useStorageMeta();
  const st = sysTr(lang);

  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const warping = useVoyage((s) => s.warping);
  const legStep = useVoyage((s) => Math.round(s.legP * 20) / 20);

  const currentSector = useMemo(() => getDestination(currentDestId).sector, [currentDestId]);

  const activeAuraId: PhenomenonId | null =
    starlightAura && starlightAura.expiresAt > auraNowTick ? starlightAura.id : null;

  // Single scheduled timeout to clear Starlight Aura cleanly on expiry (zero polling / zero rAF)
  useEffect(() => {
    if (!starlightAura) return;
    const remaining = starlightAura.expiresAt - Date.now();
    if (remaining <= 0) {
      updateSave({ starlightAura: null });
      return;
    }
    const id = window.setTimeout(() => {
      setAuraNowTick(Date.now());
      const cur = getSave().starlightAura;
      if (cur && cur.expiresAt <= Date.now()) {
        updateSave({ starlightAura: null });
      }
    }, remaining + 80);
    return () => window.clearTimeout(id);
  }, [starlightAura]);

  const botanicalTier = useMemo(
    () => getBotanicalTier(waters, unlockedSectors, unlockedAt),
    [waters, unlockedSectors, unlockedAt]
  );

  const pipThemeVars = useMemo(() => {
    const targetId = resolveTargetDestId(currentDestId, plannedDestId, unlockedSectors, frontierCount);
    const atmo = getBlendedDestAtmosphere(currentDestId, targetId, phase === "focus" ? legStep : 0);
    const auraDef = activeAuraId ? getPhenomenon(activeAuraId) : null;
    return {
      "--planet-rim": atmo.rimRgb,
      "--planet-glow": atmo.glowRgb,
      "--planet-accent": atmo.accentHex,
      "--aura-rgb": auraDef ? auraDef.auraRgb : atmo.rimRgb,
      "--aura-strength": auraDef ? "1" : "0",
    };
  }, [currentDestId, plannedDestId, unlockedSectors, frontierCount, phase, legStep, activeAuraId]);

  const atmosphereStyle = pipThemeVars as CSSProperties;

  const todayPlan = dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
  const journalPulse = todayPlan.emergency.active;

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.title = UI[lang].pageTitle;
  }, [lang]);

  useEffect(() => {
    return () => {
      if (logPulseTimer.current !== null) window.clearTimeout(logPulseTimer.current);
      if (tourOpenTimer.current !== null) window.clearTimeout(tourOpenTimer.current);
    };
  }, []);

  const say = useCallback((text: string) => setWhisper((w) => ({ text, key: w.key + 1 })), []);

  // 多标签页计时状态同步（零轮询，仅状态切换时广播）
  useEffect(() => {
    broadcastTimerState(running, phase);
  }, [running, phase]);

  // 屏幕常亮：仅在计时运行期间请求，暂停或切出页面自动释放
  const wakeLockStatus = useScreenWakeLock(wakeLockEnabled, running);

  // Document Picture-in-Picture 迷你窗控制器（不支持或权限受限时自动降级为页内可拖动仪表）
  const miniPip = useMiniPipController({
    title: st.pipTitle,
    themeVars: pipThemeVars,
    onFallbackWhisper: useCallback(
      (reason: "unsupported" | "denied") => {
        const curSt = sysTr(getSave().lang);
        say(reason === "denied" ? curSt.pipDeniedWhisper : curSt.pipFallbackWhisper);
      },
      [say]
    ),
  });

  // Media Session 媒体键与系统通知栏控制集成（独立静音载体，不影响 Web Audio 电平）
  const handleMediaPlay = useCallback(() => {
    audio.resumeContext();
    const cur = voyage.getSnap();
    if (!cur.running) voyage.toggle();
  }, []);

  const handleMediaPause = useCallback(() => {
    const cur = voyage.getSnap();
    if (cur.running) voyage.pause(false);
  }, []);

  const handleMediaNextChannel = useCallback(() => {
    const s = getSave();
    const next = (s.channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
  }, []);

  const handleMediaPrevChannel = useCallback(() => {
    const s = getSave();
    const prev = (s.channel - 1 + CHANNELS.length) % CHANNELS.length;
    updateSave({ channel: prev });
    audio.setChannel(prev, true);
    setRadioKey((k) => k + 1);
  }, []);

  useMediaSessionIntegration({
    started,
    phase,
    running,
    muted,
    channel,
    lang,
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount,
    onPlay: handleMediaPlay,
    onPause: handleMediaPause,
    onNextChannel: handleMediaNextChannel,
    onPrevChannel: handleMediaPrevChannel,
  });

  const completeTour = useCallback(() => {
    setTourOpen(false);
    setLastTouchedProp(null);
    if (!getSave().seenOnboarding) {
      updateSave({ seenOnboarding: true });
    }
  }, []);

  const startTour = useCallback(() => {
    setPanel(null);
    setCeremony(null);
    setSelectedConstellationId(null);
    setDnd(false);
    setTourStepIdx(0);
    setLastTouchedProp(null);
    setTourOpen(true);
  }, []);

  const previewCosmicWonder = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent("dsf:spawn-phenomenon", { detail: { id: "aurora_curtain", preview: true } })
    );
  }, []);

  const openWondersGallery = useCallback(() => {
    setAlbumFocus(null);
    setAlbumInitialTab("phenomena");
    setPanel("album");
  }, []);

  /* ---------- 启航 ---------- */
  const begin = useCallback(() => {
    if (started) return;
    setStarted(true);
    const s = getSave();
    audio.start({ vol: s.vol, muted: s.muted, channel: s.channel, phase: "rest" }).catch((e) => console.error("audio", e));
    window.setTimeout(() => setIntroGone(true), 2400);
    window.setTimeout(() => {
      const cur = getSave();
      const plan = cur.dailyPlans[shiftDayKey(0)];
      const mantra = plan?.prep.mantra.trim();
      say(mantra ? `「${mantra}」` : UI[cur.lang].welcomeWhisper);
    }, 2000);
    // Launch calm first-time Bridge Orientation once for new officers (never blocks autostart/debug)
    if (!s.seenOnboarding && !autostart && !DEBUG) {
      if (tourOpenTimer.current !== null) window.clearTimeout(tourOpenTimer.current);
      tourOpenTimer.current = window.setTimeout(() => {
        setTourStepIdx(0);
        setLastTouchedProp(null);
        setTourOpen(true);
      }, 1550);
    }
  }, [started, autostart, say]);

  /* ---------- 航行事件 → 声音、跃迁与抵达仪式 ---------- */
  useEffect(() => {
    return voyage.on((e) => {
      const s = getSave();
      const l = s.lang;
      const ui = UI[l];
      const r = getRitualUI(l);
      switch (e.type) {
        case "depart": {
          setCeremony(null);
          setPendingTakeaway(null);
          const tgtName = getDestination(e.targetDestId).text[l].name;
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
          const dest = getDestination(e.destId);
          const bName = dest.text[l].name;
          audio.setPhase("rest");
          audio.arrive(dest.chord);
          let newConstellationName: string | undefined;
          if (e.newConstellationId) {
            const cDef = CONSTELLATIONS.find((c) => c.id === e.newConstellationId);
            setPulseConstellation({ id: e.newConstellationId, key: Date.now(), celebration: true });
            if (cDef) {
              newConstellationName = cDef.text[l].name;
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
          const arrivalData: ArrivalCeremonyData = {
            id: Date.now(),
            destId: e.destId,
            isNew: e.isNew,
            newConstellationName,
            gateReady: e.gateReady,
            unlockedKeepsake: e.unlockedKeepsake,
            durationMin: s.focusMin,
          };
          setCeremony(arrivalData);
          setPendingTakeaway(arrivalData);
          sendGentleBackgroundNotice({
            enabled: s.notificationsEnabled,
            kind: "arrive",
            lang: l,
            destName: bName,
            isNew: e.isNew,
          });
          break;
        }
        case "restEnd": {
          const nextId = resolveTargetDestId(
            s.currentDestId,
            s.plannedDestId,
            s.unlockedSectors,
            s.frontierCount
          );
          const nextName = getDestination(nextId).text[l].name;
          sendGentleBackgroundNotice({
            enabled: s.notificationsEnabled,
            kind: "restEnd",
            lang: l,
            destName: nextName,
          });
          break;
        }
        case "warpStart": {
          setCeremony(null);
          setPendingTakeaway(null);
          setPanel(null);
          audio.warpJump(e.durMs / 1000);
          say(ui.warpStartWhisper(ui.sectorNames[e.toSector]));
          break;
        }
        case "warpEnd": {
          const dest = getDestination(e.destId);
          audio.arrive(dest.chord);
          if (e.unlockedKeepsake) {
            say(ui.keepsakeUnlockedLabel(ui.keepsakeNames[e.unlockedKeepsake]));
          } else {
            say(ui.warpEndWhisper(dest.text[l].name, ui.sectorNames[e.sector]));
          }
          break;
        }
        case "pause":
          say(e.auto ? ui.pauseAutoWhisper : ui.pauseWhisper);
          break;
        case "resume":
          say(ui.resumeWhisper);
          break;
        case "stop":
          setCeremony(null);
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
        if (tourOpen) completeTour();
        else if (ceremony) setCeremony(null);
        else if (panel) setPanel(null);
        else if (selectedConstellationId) setSelectedConstellationId(null);
        else if (miniPip.mode === "floating") miniPip.close();
        else if (dnd) setDnd(false);
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (
        e.code === "Space" &&
        started &&
        !dnd &&
        tag !== "INPUT" &&
        tag !== "BUTTON" &&
        tag !== "TEXTAREA" &&
        targetEl?.getAttribute("role") !== "button"
      ) {
        e.preventDefault();
        voyage.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourOpen, completeTour, ceremony, panel, selectedConstellationId, miniPip, dnd, started]);

  /* ---------- 抵达学习收获盖章 ---------- */
  const handleStampTakeaway = useCallback(
    (text: string) => {
      const targetData = ceremony ?? pendingTakeaway;
      if (targetData) {
        addTakeaway(text, targetData.destId, targetData.durationMin);
      }
      audio.poke("journal");
      setCeremony(null);
      setPendingTakeaway(null);
      setLogStampedPulse(true);
      if (logPulseTimer.current !== null) window.clearTimeout(logPulseTimer.current);
      logPulseTimer.current = window.setTimeout(() => setLogStampedPulse(false), 4500);
      say(UI[getSave().lang].arrivalStampedWhisper);
    },
    [ceremony, pendingTakeaway, say]
  );

  const handleViewPostcardFromCeremony = useCallback((destId: string) => {
    setCeremony(null);
    setAlbumFocus(destId);
    setPanel("album");
  }, []);

  const handleEngageWarp = useCallback(
    (gate: "heliopause" | "horizon") => {
      const s = getSave();
      const gateInfo = getSectorGateInfo(s.currentDestId, s.unlockedSectors);
      let targetDestId = gateInfo && gateInfo.gate === gate ? gateInfo.targetDestId : null;
      // Allow re-crossing the Pluto Heliopause threshold or Horizon gate interactively anytime when docked there
      if (!targetDestId && gate === "heliopause" && s.currentDestId === "pluto") {
        targetDestId = "exo_proxima";
      } else if (!targetDestId && gate === "horizon" && s.currentDestId === "exo_blackhole") {
        targetDestId = `drift:${Math.max(1, s.frontierCount + 1)}`;
      }
      if (!targetDestId) return;
      setCeremony(null);
      setPanel(null);
      voyage.triggerWarp(targetDestId, { gate, reduced });
    },
    [reduced]
  );

  /* ---------- 驾驶台互动与星际纪念物 ---------- */
  const onRadio = useCallback(() => {
    const s = getSave();
    const next = (s.channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
    setLastTouchedProp(s.lang === "zh" ? "黄铜收音机" : "Brass Radio");
    const chText = CHANNEL_TEXT[CHANNELS[next].id][s.lang];
    say(UI[s.lang].radioWhisper(chText.name, chText.hint));
  }, [say]);

  const onLamp = useCallback(() => {
    const s = getSave();
    const next = !s.lampOn;
    updateSave({ lampOn: next });
    audio.poke("lamp");
    setLastTouchedProp(s.lang === "zh" ? "绿罩台灯" : "Banker's Lamp");
    const ui = UI[s.lang];
    say(next ? ui.lampOnWhisper : ui.lampOffWhisper);
  }, [say]);

  const onWater = useCallback(() => {
    audio.poke("water");
    setWaterKey((k) => k + 1);
    const now = Date.now();
    const cd = DEBUG ? 4000 : 60000;
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "舱内绿植" : "Cabin Plant");
    const ui = UI[s.lang];
    if (now - lastGrow.current >= cd) {
      lastGrow.current = now;
      const prevTier = getBotanicalTier(s.waters, s.unlockedSectors, s.unlockedAt);
      const w = s.waters + 1;
      const nextTier = getBotanicalTier(w, s.unlockedSectors, s.unlockedAt);
      updateSave({ waters: w });
      if (nextTier === 3 && prevTier < 3) say(ui.plantTier3Whisper);
      else if (nextTier === 2 && prevTier < 2) say(ui.plantTier2Whisper);
      else if (w === BLOOM_AT) say(ui.bloomWhisper);
      else if (w > BLOOM_AT) say(ui.bloomedWhisper);
      else say(pick(ui.waterGrowWhispers));
    } else {
      say(ui.waterMoistWhisper);
    }
  }, [say]);

  const onCup = useCallback(() => {
    audio.poke("cup");
    setSipKey((k) => k + 1);
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "咖啡杯" : "Coffee Mug");
    say(pick(UI[s.lang].cupWhispers));
  }, [say]);

  const onJournal = useCallback(() => {
    audio.poke("journal");
    setJournalKey((k) => k + 1);
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "航行手账" : "Voyage Journal");
    setPanel((cur) => {
      const opening = cur !== "ritual";
      if (opening) {
        const r = getRitualUI(s.lang);
        const plan = s.dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
        const ph = getCurrentPhase();
        const prog = getPhaseProgress(plan, ph);
        say(r.journalOpenWhisper(r.phases[ph].title, prog.done, prog.total));
      }
      return opening ? "ritual" : null;
    });
  }, [say]);

  const onAstrolabe = useCallback(() => {
    audio.poke("astrolabe");
    setAlbumFocus(null);
    setPanel((cur) => (cur === "album" ? null : "album"));
  }, []);

  const onPrism = useCallback(() => {
    audio.poke("prism");
    const s = getSave();
    const curDest = getDestination(s.currentDestId);
    const dt = curDest.text[s.lang];
    say(UI[s.lang].prismWhisper(dt.name, dt.spectrum));
  }, [say]);

  const onHorizonSeal = useCallback(() => {
    audio.poke("seal");
    const s = getSave();
    const worlds = Object.keys(s.unlockedAt).length;
    const sectors = s.unlockedSectors.length;
    say(UI[s.lang].sealWhisper(worlds, sectors, fmtLyLocalized(s.totalLy, s.lang)));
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

  const handlePhenomenonReward = useCallback(
    (id: PhenomenonId, mode: "sighted" | "captured", alreadySightedInInstance: boolean) => {
      const res = recordPhenomenonDiscovery(id, mode, alreadySightedInInstance);
      setAuraNowTick(Date.now());
      const curLang = getSave().lang;
      const ui = UI[curLang];
      const def = getPhenomenon(id);
      const pText = def.text[curLang];

      if (mode === "captured") {
        audio.phenomenonCapture(id);
        setDewKey((k) => k + 1);
        if (res.nextTier === 3 && res.prevTier < 3) say(ui.plantTier3Whisper);
        else if (res.nextTier === 2 && res.prevTier < 2) say(ui.plantTier2Whisper);
        else if (res.watersAdded > 0 && res.newWaters === BLOOM_AT) say(ui.bloomWhisper);
        else say(ui.phenomCapturedWhisper(pText.name, res.dewAdded, pText.auraLabel));
      } else {
        setDewKey((k) => k + 1);
        if (res.isFirstDiscovery) {
          audio.poke("prism");
        }
        if (res.nextTier === 3 && res.prevTier < 3) say(ui.plantTier3Whisper);
        else if (res.nextTier === 2 && res.prevTier < 2) say(ui.plantTier2Whisper);
        else if (res.watersAdded > 0 && res.newWaters === BLOOM_AT) say(ui.bloomWhisper);
        else say(ui.phenomPassiveWhisper(pText.name, res.dewAdded));
      }

      return {
        dewAdded: res.dewAdded,
        watersAdded: res.watersAdded,
        isFirstDiscovery: res.isFirstDiscovery,
        isFirstCapture: res.isFirstCapture,
      };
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
    setTourOpen(false);
    setCeremony(null);
    setPanel(null);
    setSelectedConstellationId(null);
    setDnd(true);
  };

  const activeTourStepId =
    tourOpen && !dnd ? t.tourSteps[Math.max(0, Math.min(t.tourSteps.length - 1, tourStepIdx))]?.id : undefined;

  return (
    <div
      className="app"
      style={atmosphereStyle}
      data-started={started}
      data-dnd={dnd}
      data-reduced={reduced}
      data-lamp={lampOn}
      data-aura={activeAuraId ? "true" : "false"}
      data-tour-step={activeTourStepId}
    >
      <div className="scene-fade">
        <SpaceCanvas
          windowRef={windowRef}
          started={started}
          reduced={reduced}
          dnd={dnd}
          selectedConstellationId={selectedConstellationId}
          pulseConstellation={pulseConstellation}
          onPoke={onPoke}
          onSelectConstellation={onSelectConstellation}
          onEngageWarp={handleEngageWarp}
        />

        {/* 舷窗：窗外为 canvas，窗内叠加星球氛围微尘、罕见奇观多阶段动态演出、抵达仪式与极简 HUD */}
        <div ref={windowRef} className="scene-window">
          <CabinAtmosphere active={started} dnd={dnd} reduced={reduced} />
          <CosmicEvents
            windowRef={windowRef}
            active={started}
            reduced={reduced}
            ecoSky={ecoSky}
            currentDestId={currentDestId}
            sector={currentSector}
            warping={warping}
            dnd={dnd}
            lang={lang}
            onPhenomenonReward={handlePhenomenonReward}
          />
          <Hud
            dnd={dnd}
            whisper={whisper}
            ceremonyOpen={!!ceremony}
            canAddTakeaway={!ceremony && !!pendingTakeaway}
            onOpenTakeaway={() => pendingTakeaway && setCeremony(pendingTakeaway)}
            onOpenJournal={() => setPanel("ritual")}
            onEngageWarp={handleEngageWarp}
          />
          {ceremony && (
            <ArrivalCeremony
              ceremony={ceremony}
              reduced={reduced}
              dnd={dnd}
              onStamp={handleStampTakeaway}
              onSkip={() => setCeremony(null)}
              onViewPostcard={handleViewPostcardFromCeremony}
              onEngageWarp={handleEngageWarp}
            />
          )}
        </div>

        <header className="top-bar" aria-hidden={dnd || undefined} inert={dnd || undefined}>
          <div className="flex min-w-0 items-center gap-2 text-[#8795a3]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-85" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 13l15-4 3 3-3 3-15-2z" />
              <path d="M7 12.5V9l4-1" />
              <path d="M2 12h-0" />
            </svg>
            <span className="font-mono-tech text-[11.5px] leading-none tracking-[0.24em] text-[#b4c1ce]/85 max-sm:text-[10px] max-sm:tracking-[0.12em]">
              {t.brand}
            </span>
            {DEBUG && (
              <span className="shrink-0 rounded-[4px] border border-[#d8b27f]/35 px-1.5 py-px font-mono-tech text-[9.5px] tracking-wider text-[#d8b27f]/85">
                DEBUG
              </span>
            )}
            {storageMeta.status === "memory_fallback" && (
              <button
                type="button"
                data-testid="memory-mode-badge"
                onClick={() => setPanel("log")}
                title={st.storageMemoryBadgeTitle}
                aria-label={st.storageMemoryBadge}
                className="flex min-h-[40px] shrink-0 items-center px-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
              >
                <span className="flex items-center gap-1.5 rounded-[5px] border border-[#d8b27f]/35 bg-[#1a1510]/85 px-2 py-1 text-[10.5px] leading-none tracking-[0.04em] text-[#e7cda0] transition hover:border-[#d8b27f]/60 hover:bg-[#241c14]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e5bf82]" aria-hidden="true" />
                  <span className="whitespace-nowrap">{st.storageMemoryBadge}</span>
                </span>
              </button>
            )}
          </div>
          <Toolbar
            panel={panel}
            muted={muted}
            miniOpen={miniPip.mode !== "closed"}
            newCards={cardCount > seenCards || discoveredPhenomenaCount > seenPhenomena}
            newConstellations={litConstellations > seenConstellations}
            journalPulse={journalPulse}
            logStampedPulse={logStampedPulse}
            onPanel={(p) => {
              if (p !== null && tourOpen) completeTour();
              if (p !== "album") {
                setAlbumFocus(null);
                setAlbumInitialTab("postcards");
              }
              if (p === "log") setLogStampedPulse(false);
              if (p === "ritual") {
                audio.poke("journal");
                setJournalKey((k) => k + 1);
              }
              setPanel(p);
            }}
            onToggleMini={miniPip.toggle}
            onDnd={enterDnd}
          />
        </header>

        <section className="console" aria-label={t.consoleAria} aria-hidden={dnd || undefined} inert={dnd || undefined}>
          <Cockpit
            interactive={started && !dnd}
            lampOn={lampOn}
            muted={muted}
            channel={channel}
            waters={waters}
            botanicalTier={botanicalTier}
            keepsakes={keepsakes}
            waterKey={waterKey}
            dewKey={dewKey}
            starlightAuraId={activeAuraId}
            radioKey={radioKey}
            sipKey={sipKey}
            journalKey={journalKey}
            journalOpen={panel === "ritual"}
            onRadio={onRadio}
            onLamp={onLamp}
            onWater={onWater}
            onCup={onCup}
            onJournal={onJournal}
            onAstrolabe={onAstrolabe}
            onPrism={onPrism}
            onHorizonSeal={onHorizonSeal}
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
        {panel === "album" && (
          <AlbumPanel
            focusId={albumFocus}
            initialTab={albumInitialTab}
            onEngageWarp={handleEngageWarp}
            onClose={() => {
              setPanel(null);
              setAlbumFocus(null);
              setAlbumInitialTab("postcards");
            }}
          />
        )}
        {panel === "log" && (
          <LogPanel
            reduced={reduced}
            wakeLockStatus={wakeLockStatus}
            miniMode={miniPip.mode}
            onToggleMini={miniPip.toggle}
            onWhisper={say}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === "guide" && (
          <BridgeGuideDrawer
            onClose={() => setPanel(null)}
            onStartTour={startTour}
            onPreviewWonder={previewCosmicWonder}
            onOpenPanel={(nextPanel) => {
              if (nextPanel === "ritual") {
                audio.poke("journal");
                setJournalKey((k) => k + 1);
              }
              setPanel(nextPanel);
            }}
            onOpenWonders={openWondersGallery}
          />
        )}

        {/* 温和的系统状态浮条：存档自愈提示 / 另一标签页计时提示 */}
        {started && !dnd && (storageMeta.recoveryNotice || (storageMeta.otherTabRunning && !storageMeta.otherTabDismissed)) && (
          <div
            className="pointer-events-none fixed left-1/2 top-[56px] z-30 flex w-[min(460px,calc(100vw-24px))] -translate-x-1/2 flex-col gap-2"
            role="status"
            aria-live="polite"
          >
            {storageMeta.recoveryNotice && (
              <div
                data-testid="recovery-banner"
                className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#d8b27f]/35 bg-[#0c111a]/92 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
              >
                <p className="m-0 flex-1 text-[12px] leading-relaxed text-[#e6d7bd]">
                  {st.recoveryBannerText}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      dismissRecoveryNotice();
                      setPanel("log");
                    }}
                    className="flex min-h-[40px] items-center rounded-[6px] border border-[#d8b27f]/45 bg-[#d8b27f]/14 px-2.5 text-[11.5px] text-[#f2dbb3] transition hover:bg-[#d8b27f]/24 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8c68b]/80"
                  >
                    {st.recoveryBannerAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissRecoveryNotice()}
                    className="flex min-h-[40px] items-center rounded-[6px] border border-white/[0.1] px-2.5 text-[11.5px] text-[#9aa8b6] transition hover:bg-white/[0.06] hover:text-[#e1e9f0] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
                  >
                    {st.recoveryBannerDismiss}
                  </button>
                </div>
              </div>
            )}

            {storageMeta.otherTabRunning && !storageMeta.otherTabDismissed && (
              <div
                data-testid="other-tab-banner"
                className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#8fd2cc]/30 bg-[#0b121b]/92 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
              >
                <p className="m-0 flex-1 text-[12px] leading-relaxed text-[#c6e5e2]">
                  {st.otherTabBannerText}
                </p>
                <button
                  type="button"
                  onClick={() => dismissOtherTabNotice()}
                  className="flex min-h-[40px] shrink-0 items-center rounded-[6px] border border-white/[0.1] px-2.5 text-[11.5px] text-[#9fb2c0] transition hover:bg-white/[0.06] hover:text-[#e5eef6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fd2cc]/70"
                >
                  {st.otherTabBannerDismiss}
                </button>
              </div>
            )}
          </div>
        )}

        <MiniPipWindow
          mode={miniPip.mode}
          pipContainer={miniPip.pipContainer}
          reduced={reduced}
          themeVars={pipThemeVars}
          onClose={miniPip.close}
        />

        <OnboardingTour
          open={tourOpen && started && !dnd}
          stepIndex={tourStepIdx}
          lastTouchedProp={lastTouchedProp}
          onStepChange={(idx) => {
            setTourStepIdx(idx);
            setLastTouchedProp(null);
          }}
          onComplete={completeTour}
          onPreviewWonder={previewCosmicWonder}
          onOpenWonders={openWondersGallery}
        />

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
          <div className="intro-iris" aria-hidden="true" />
          <div className="intro-stars" aria-hidden="true" />
          <LangSwitch className="intro-lang" />
          <p className="font-mono-tech mb-2.5 px-4 text-center text-[10.5px] tracking-[0.44em] text-[#9eb0c0]/80 max-sm:tracking-[0.22em]">
            {t.introSub}
          </p>
          <h1 className="font-editorial mb-3 px-4 text-center text-[clamp(34px,7.5vw,60px)] font-normal leading-[1.08] tracking-[0.14em] text-[#e7decb] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] max-sm:tracking-[0.08em]">
            {t.introTitle}
          </h1>
          <p className="mb-7 max-w-[470px] px-6 text-center text-[13px] leading-[1.85] tracking-[0.04em] text-[#9aa8b7]">
            {t.introDesc1}
            <br />
            {t.introDesc2}
          </p>

          <ul className="mb-9 grid w-full max-w-[620px] grid-cols-1 gap-4 border-y border-[#d8b27f]/[0.14] bg-[#070b12]/45 px-6 py-4 backdrop-blur-sm sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/[0.07] sm:px-2">
            {t.introPillars.map((item, idx) => (
              <li key={item.title} className="flex flex-col items-center px-4 text-center">
                <span className="mb-1.5 text-[#d8b27f]/85" aria-hidden="true">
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
                <span className="text-[12px] font-medium tracking-[0.06em] text-[#d9e2ec]">{item.title}</span>
                <span className="mt-1 text-[11px] leading-[1.55] tracking-[0.02em] text-[#7c8c9c]">{item.desc}</span>
              </li>
            ))}
          </ul>

          <button onClick={begin} autoFocus className="intro-btn" aria-label={t.introBtn}>
            <span>{t.introBtn}</span>
          </button>
          <p className="mt-7 px-6 text-center text-[11px] tracking-[0.12em] text-[#6d7c8a]">{t.introHint}</p>
        </div>
      )}
      {DEBUG_PERF && <DebugPerfHud />}
    </div>
  );
}

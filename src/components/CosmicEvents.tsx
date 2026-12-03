import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { audio } from "../audio/engine";
import type { SectorId } from "../data/destinations";
import { getPhenomenon, type PhenomenonId } from "../data/phenomena";
import {
  BOLIDE_DUST_STAMPS,
  computeAuroraSpec,
  computeBolideSpec,
  computeConvoySpec,
  computePulsarSpec,
  computeSingularityHitboxSize,
  computeSingularitySpec,
  evaluateCaptureInteraction,
  pickWeightedPhenomenon,
  resolvePhenomenonSpawn,
  resolveViewportPixels,
  type InstanceInteractionFlags,
} from "../game/cosmicEventsLogic";
import type { Lang } from "../i18n";
import {
  markActiveBlackHoleCaptured,
  setActiveBlackHoleEvent,
  setActiveBlackHoleHover,
  setActiveBlackHoleInteractHandler,
  syncActiveBlackHoleStart,
  triggerActiveBlackHolePulse,
  type ActiveBlackHoleEvent,
} from "../scene/blackHoleEvent";
import { getPrebakedBlackHoleEventAssets, type BlackHoleEventPalette } from "../scene/exoticDraw";

export interface PhenomenonRewardFeedback {
  dewAdded: number;
  watersAdded: number;
  isFirstDiscovery: boolean;
  isFirstCapture: boolean;
}

interface Props {
  windowRef?: RefObject<HTMLDivElement | null>;
  active: boolean;
  reduced: boolean;
  ecoSky?: boolean;
  currentDestId?: string;
  sector?: SectorId;
  warping?: boolean;
  dnd?: boolean;
  lang?: Lang;
  onPhenomenonReward?: (
    id: PhenomenonId,
    mode: "sighted" | "captured",
    alreadySightedInInstance: boolean
  ) => PhenomenonRewardFeedback | void;
}

interface BolideInstance {
  kind: "splitting_bolide";
  instanceId: number;
  startX: number;
  startY: number;
  angle: number;
  travel: number;
  length: number;
  dur: number;
  head: string;
  mid: string;
  tail: string;
  ion: string;
}

interface AuroraInstance {
  kind: "aurora_curtain";
  instanceId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  angle: number;
  width: number;
  height: number;
  dur: number;
  c1: string;
  c2: string;
  c3: string;
  spine: string;
}

interface SingularityInstance {
  kind: "singularity_lens";
  instanceId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  sizePx: number;
  dur: number;
  palette: BlackHoleEventPalette;
}

interface ConvoyInstance {
  kind: "freighter_convoy";
  instanceId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  dir: 1 | -1;
  scale: number;
  dur: number;
}

interface PulsarInstance {
  kind: "resonant_pulsar";
  instanceId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  tilt: number;
  sizePx: number;
  dur: number;
}

type ActivePhenomenon =
  | BolideInstance
  | AuroraInstance
  | SingularityInstance
  | ConvoyInstance
  | PulsarInstance;

interface CaptureBurst {
  id: number;
  xPct: number;
  yPct: number;
  rgb: string;
  subtle?: boolean;
}

interface CaptureBanner {
  id: number;
  phenomenonId: PhenomenonId;
  title: string;
  meta: string;
  rgb: string;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const clampVal = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const BOLIDE_PALETTES = [
  {
    head: "#fffdf6",
    mid: "rgba(255, 214, 146, 0.96)",
    tail: "rgba(232, 148, 92, 0.34)",
    ion: "rgba(122, 224, 240, 0.72)",
  },
  {
    head: "#ffffff",
    mid: "rgba(176, 228, 255, 0.96)",
    tail: "rgba(104, 166, 242, 0.34)",
    ion: "rgba(136, 244, 222, 0.74)",
  },
  {
    head: "#fff8f4",
    mid: "rgba(252, 194, 152, 0.95)",
    tail: "rgba(184, 128, 228, 0.32)",
    ion: "rgba(154, 220, 255, 0.72)",
  },
] as const;

/**
 * Pre-rendered, low-alpha SVG stardust particle clusters (encoded once at module load).
 * Reused via <img> so the browser rasterizes the vector texture once and composites
 * each fading trail patch strictly on the GPU with transform + opacity (zero blur filter).
 */
const makeStardustSvgUri = (primary: string, secondary: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 36">` +
      `<circle cx="14" cy="18" r="1.1" fill="${secondary}" opacity="0.28"/>` +
      `<circle cx="28" cy="12" r="1.4" fill="${primary}" opacity="0.42"/>` +
      `<circle cx="38" cy="23" r="0.95" fill="${secondary}" opacity="0.34"/>` +
      `<circle cx="54" cy="16" r="1.6" fill="#fffdf6" opacity="0.48"/>` +
      `<path d="M54 11.5L54.9 15.1L58.5 16L54.9 16.9L54 20.5L53.1 16.9L49.5 16L53.1 15.1Z" fill="${primary}" opacity="0.44"/>` +
      `<circle cx="68" cy="22" r="1.2" fill="${primary}" opacity="0.36"/>` +
      `<circle cx="79" cy="13" r="1.0" fill="${secondary}" opacity="0.38"/>` +
      `<circle cx="92" cy="19" r="1.5" fill="${primary}" opacity="0.45"/>` +
      `<path d="M92 15.5L92.7 18.3L95.5 19L92.7 19.7L92 22.5L91.3 19.7L88.5 19L91.3 18.3Z" fill="#ffffff" opacity="0.36"/>` +
      `<circle cx="106" cy="15" r="0.9" fill="${secondary}" opacity="0.26"/>` +
      `<circle cx="46" cy="26" r="0.8" fill="${primary}" opacity="0.24"/>` +
      `<circle cx="84" cy="26" r="0.85" fill="${secondary}" opacity="0.22"/>` +
      `</svg>`
  )}`;

const BOLIDE_STARDUST_WARM = makeStardustSvgUri("#f7d294", "#8ce0f0");
const BOLIDE_STARDUST_ION = makeStardustSvgUri("#b8e6ff", "#9cf2df");

const AURORA_PALETTES = [
  {
    c1: "rgba(86, 224, 192, 0.44)",
    c2: "rgba(104, 174, 248, 0.34)",
    c3: "rgba(176, 124, 238, 0.24)",
    spine: "rgba(216, 255, 246, 0.62)",
  },
  {
    c1: "rgba(102, 212, 236, 0.42)",
    c2: "rgba(136, 144, 242, 0.34)",
    c3: "rgba(232, 152, 178, 0.24)",
    spine: "rgba(230, 248, 255, 0.6)",
  },
  {
    c1: "rgba(112, 232, 176, 0.42)",
    c2: "rgba(238, 196, 136, 0.3)",
    c3: "rgba(108, 162, 232, 0.24)",
    spine: "rgba(238, 255, 240, 0.58)",
  },
] as const;

let nextInstanceId = 1;

function makeBolide(reduced: boolean): BolideInstance {
  const spec = computeBolideSpec(reduced, BOLIDE_PALETTES.length);
  const pal = BOLIDE_PALETTES[spec.paletteIndex];
  return {
    kind: "splitting_bolide",
    instanceId: nextInstanceId++,
    startX: spec.startX,
    startY: spec.startY,
    angle: spec.angle,
    travel: spec.travel,
    length: spec.length,
    dur: spec.dur,
    head: pal.head,
    mid: pal.mid,
    tail: pal.tail,
    ion: pal.ion,
  };
}

function makeAurora(reduced: boolean): AuroraInstance {
  const spec = computeAuroraSpec(reduced, AURORA_PALETTES.length);
  const pal = AURORA_PALETTES[spec.paletteIndex];
  return {
    kind: "aurora_curtain",
    instanceId: nextInstanceId++,
    startX: spec.startX,
    startY: spec.startY,
    dx: spec.dx,
    dy: spec.dy,
    angle: spec.angle,
    width: spec.width,
    height: spec.height,
    dur: spec.dur,
    c1: pal.c1,
    c2: pal.c2,
    c3: pal.c3,
    spine: pal.spine,
  };
}

function makeSingularity(
  ecoSky: boolean,
  reduced: boolean,
  forcedPalette?: BlackHoleEventPalette
): { canvasEv: ActiveBlackHoleEvent; instance: SingularityInstance } {
  const id = nextInstanceId++;
  const spec = computeSingularitySpec(reduced, forcedPalette);
  // Warm up pre-baked sprites once before SpaceCanvas's next frame
  getPrebakedBlackHoleEventAssets(spec.palette, ecoSky);

  const canvasEv: ActiveBlackHoleEvent = {
    id,
    startAt: performance.now(),
    durMs: Math.round(spec.durSec * 1000),
    startX: spec.startX,
    startY: spec.startY,
    endX: spec.endX,
    endY: spec.endY,
    radiusPx: spec.radiusPx,
    tilt: spec.tilt,
    palette: spec.palette,
  };

  const instance: SingularityInstance = {
    kind: "singularity_lens",
    instanceId: id,
    startX: spec.startX * 100,
    startY: spec.startY * 100,
    dx: (spec.endX - spec.startX) * 100,
    dy: (spec.endY - spec.startY) * 100,
    sizePx: computeSingularityHitboxSize(spec.radiusPx),
    dur: spec.durSec,
    palette: spec.palette,
  };

  return { canvasEv, instance };
}

function makeConvoy(reduced: boolean): ConvoyInstance {
  const spec = computeConvoySpec(reduced);
  return {
    kind: "freighter_convoy",
    instanceId: nextInstanceId++,
    ...spec,
  };
}

function makePulsar(reduced: boolean): PulsarInstance {
  const spec = computePulsarSpec(reduced);
  return {
    kind: "resonant_pulsar",
    instanceId: nextInstanceId++,
    ...spec,
  };
}

/**
 * 罕见深空奇观演出与观测捕获系统（单槽位互斥调度）：
 * 支持裂爆火流星、太阳风极光帷幕、游荡黑洞奇点、深空货运编队与共振脉冲星灯塔五种多阶段动态奇观。
 * 严格零性能增加：空闲期返回 null（0 DOM 节点、0 命中区、0 rAF）；活跃期全部采用 GPU 合成层 transform/opacity 与预烘焙离屏资产。
 */
export function CosmicEvents({
  windowRef,
  active,
  reduced,
  ecoSky = false,
  currentDestId = "earth",
  sector = "sol",
  warping = false,
  dnd = false,
  lang = "en",
  onPhenomenonReward,
}: Props) {
  const [event, setEvent] = useState<ActivePhenomenon | null>(null);
  const [capturedId, setCapturedId] = useState<number | null>(null);
  const [pulseSeq, setPulseSeq] = useState<number>(0);
  const [burst, setBurst] = useState<CaptureBurst | null>(null);
  const [banner, setBanner] = useState<CaptureBanner | null>(null);
  const [layerSize, setLayerSize] = useState<{ w: number; h: number }>({ w: 1200, h: 600 });

  const layerRef = useRef<HTMLDivElement>(null);
  const rewardCbRef = useRef(onPhenomenonReward);
  rewardCbRef.current = onPhenomenonReward;
  const langRef = useRef(lang);
  langRef.current = lang;
  const dndRef = useRef(dnd);
  dndRef.current = dnd;
  const ecoSkyRef = useRef(ecoSky);
  ecoSkyRef.current = ecoSky;
  const currentDestIdRef = useRef(currentDestId);
  currentDestIdRef.current = currentDestId;
  const sectorRef = useRef(sector);
  sectorRef.current = sector;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const measureViewport = () => {
    const el = windowRef?.current ?? layerRef.current?.parentElement ?? layerRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return { w: r.width, h: r.height };
      }
    }
    return {
      w: typeof window !== "undefined" ? Math.max(320, window.innerWidth - 20) : 1200,
      h: typeof window !== "undefined" ? Math.max(240, window.innerHeight * 0.68) : 600,
    };
  };

  // Per-instance sighting / capture / resonance state (prevents duplicate rewards without extra re-renders)
  const instanceFlagsRef = useRef<InstanceInteractionFlags>({
    id: 0,
    sighted: false,
    captured: false,
    lastPulseAt: 0,
  });
  const lastKindRef = useRef<PhenomenonId | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const bannerTimerRef = useRef<number>(0);
  const burstTimerRef = useRef<number>(0);
  const activeEventRef = useRef<ActivePhenomenon | null>(null);
  activeEventRef.current = event;

  useEffect(() => {
    if (!active || warping) {
      setEvent(null);
      setActiveBlackHoleEvent(null);
      setActiveBlackHoleInteractHandler(null);
      return;
    }

    let spawnTimer = 0;
    let sightTimer = 0;
    let clearTimer = 0;
    let disposed = false;

    const clearCurrent = () => {
      window.clearTimeout(sightTimer);
      window.clearTimeout(clearTimer);
      setActiveBlackHoleEvent(null);
      setEvent(null);
    };

    const scheduleNext = (first: boolean) => {
      if (disposed) return;
      window.clearTimeout(spawnTimer);
      const delay = first ? rand(14000, 26000) : rand(38000, 74000);
      spawnTimer = window.setTimeout(() => {
        if (disposed) return;
        if (document.hidden) {
          scheduleNext(false);
          return;
        }
        const chosen = pickWeightedPhenomenon(
          sectorRef.current,
          currentDestIdRef.current,
          lastKindRef.current
        );
        spawnPhenomenon(chosen);
      }, delay);
    };

    const spawnPhenomenon = (
      requestedKind: PhenomenonId,
      opts?: { bhPalette?: BlackHoleEventPalette }
    ) => {
      if (disposed) return;
      const kind = resolvePhenomenonSpawn(
        requestedKind,
        sectorRef.current,
        currentDestIdRef.current,
        lastKindRef.current
      );
      window.clearTimeout(spawnTimer);
      window.clearTimeout(sightTimer);
      window.clearTimeout(clearTimer);
      setActiveBlackHoleEvent(null);

      const isReduced = reducedRef.current;
      let inst: ActivePhenomenon;
      if (kind === "splitting_bolide") {
        inst = makeBolide(isReduced);
      } else if (kind === "aurora_curtain") {
        inst = makeAurora(isReduced);
      } else if (kind === "singularity_lens") {
        const pair = makeSingularity(ecoSkyRef.current, isReduced, opts?.bhPalette);
        setActiveBlackHoleEvent(pair.canvasEv);
        inst = pair.instance;
      } else if (kind === "freighter_convoy") {
        inst = makeConvoy(isReduced);
      } else {
        inst = makePulsar(isReduced);
      }

      lastKindRef.current = inst.kind;
      instanceFlagsRef.current = {
        id: inst.instanceId,
        sighted: false,
        captured: false,
        lastPulseAt: 0,
      };
      suppressNextClickRef.current = false;
      setLayerSize(measureViewport());
      setCapturedId(null);
      setPulseSeq(0);
      setEvent(inst);

      // Passive sighting credit at ~45% passage while tab is visible (zero focus interruption)
      const sightMs = Math.max(1800, Math.round(inst.dur * 1000 * 0.45));
      sightTimer = window.setTimeout(() => {
        if (disposed) return;
        const f = instanceFlagsRef.current;
        if (f.id !== inst.instanceId || f.captured || f.sighted || document.hidden) return;
        f.sighted = true;
        rewardCbRef.current?.(inst.kind, "sighted", false);
      }, sightMs);

      // Auto-unmount once animation (and lingering bolide stardust trail) completes
      const extraFadeMs = inst.kind === "splitting_bolide" ? 3950 : 260;
      clearTimer = window.setTimeout(() => {
        if (disposed) return;
        setEvent((cur) => {
          if (cur?.instanceId === inst.instanceId) {
            if (inst.kind === "singularity_lens") setActiveBlackHoleEvent(null);
            return null;
          }
          return cur;
        });
        scheduleNext(false);
      }, Math.ceil(inst.dur * 1000) + extraFadeMs);
    };

    const onManualPhenomenon = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: PhenomenonId; palette?: BlackHoleEventPalette }>).detail;
      const requested = resolvePhenomenonSpawn(
        detail?.id,
        sectorRef.current,
        currentDestIdRef.current,
        lastKindRef.current
      );
      spawnPhenomenon(requested, { bhPalette: detail?.palette });
    };

    const onLegacyBlackHole = (e: Event) => {
      const detail = (e as CustomEvent<{ palette?: BlackHoleEventPalette }>).detail;
      spawnPhenomenon("singularity_lens", { bhPalette: detail?.palette });
    };

    window.addEventListener("dsf:spawn-phenomenon", onManualPhenomenon);
    window.addEventListener("dsf:spawn-blackhole", onLegacyBlackHole);
    scheduleNext(true);

    return () => {
      disposed = true;
      window.removeEventListener("dsf:spawn-phenomenon", onManualPhenomenon);
      window.removeEventListener("dsf:spawn-blackhole", onLegacyBlackHole);
      window.clearTimeout(spawnTimer);
      clearCurrent();
    };
  }, [active, warping]);

  useEffect(
    () => () => {
      window.clearTimeout(bannerTimerRef.current);
      window.clearTimeout(burstTimerRef.current);
      setActiveBlackHoleInteractHandler(null);
    },
    []
  );

  // Keep viewport pixel trajectories exact if window resizes while an event is mounted (0 listeners when idle)
  useEffect(() => {
    if (!event) return;
    const onResize = () => setLayerSize(measureViewport());
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, [event?.instanceId]);

  // Align SpaceCanvas black-hole clock with the exact commit frame of the DOM button and bind canvas hit fallback
  useLayoutEffect(() => {
    if (!event || event.kind !== "singularity_lens") {
      setActiveBlackHoleInteractHandler(null);
      return;
    }
    syncActiveBlackHoleStart(event.instanceId, performance.now());
    setActiveBlackHoleInteractHandler((id, clientX, clientY) => {
      const cur = activeEventRef.current;
      if (cur && cur.kind === "singularity_lens" && cur.instanceId === id) {
        triggerInteractionRef.current(cur, clientX, clientY);
      }
    });
    return () => {
      setActiveBlackHoleInteractHandler(null);
    };
  }, [event?.instanceId, event?.kind]);

  const spawnReticleBurst = (ev: ActivePhenomenon, clientX: number, clientY: number, subtle: boolean) => {
    const layerRect = layerRef.current?.getBoundingClientRect();
    if (!layerRect || layerRect.width <= 0 || layerRect.height <= 0) return;
    const xPct = clampVal(((clientX - layerRect.left) / layerRect.width) * 100, 6, 94);
    const yPct = clampVal(((clientY - layerRect.top) / layerRect.height) * 100, 8, 90);
    const def = getPhenomenon(ev.kind);
    const bid = nextInstanceId++;
    setBurst({ id: bid, xPct, yPct, rgb: def.auraRgb, subtle });
    window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => {
      setBurst((cur) => (cur?.id === bid ? null : cur));
    }, 780);
  };

  const triggerInteraction = (ev: ActivePhenomenon, clientX: number, clientY: number) => {
    const nowMs = performance.now();
    const f = instanceFlagsRef.current;
    const action = evaluateCaptureInteraction(f, ev.instanceId, nowMs);
    if (action === "ignore") return;

    f.lastPulseAt = nowMs;
    setPulseSeq((s) => s + 1);

    if (action === "resonance") {
      if (ev.kind === "singularity_lens") {
        triggerActiveBlackHolePulse(ev.instanceId, nowMs);
      }
      audio.phenomenonPulse(ev.kind);
      spawnReticleBurst(ev, clientX, clientY, true);
      return;
    }

    // Initial capture: log discovery, grant Cosmic Dew & Starlight Aura once per instance
    const alreadySighted = f.sighted;
    f.captured = true;
    f.sighted = true;
    setCapturedId(ev.instanceId);

    if (ev.kind === "singularity_lens") {
      markActiveBlackHoleCaptured(ev.instanceId, nowMs);
    }

    spawnReticleBurst(ev, clientX, clientY, false);

    const res = rewardCbRef.current?.(ev.kind, "captured", alreadySighted);
    if (!dndRef.current) {
      const def = getPhenomenon(ev.kind);
      const curLang = langRef.current;
      const t = def.text[curLang];
      const dewGain = res?.dewAdded ?? def.dewCapture;
      const badgeText =
        curLang === "zh"
          ? res?.isFirstDiscovery
            ? "新奇观入册"
            : res?.isFirstCapture
              ? "金印观测"
              : "奇观捕获"
          : res?.isFirstDiscovery
            ? "New Specimen Logged"
            : res?.isFirstCapture
              ? "Gold Capture Sealed"
              : "Phenomenon Captured";
      const dewLabel = curLang === "zh" ? `星露 +${dewGain}` : `Cosmic Dew +${dewGain}`;
      const meta = `${badgeText} · ${dewLabel} · ${t.auraLabel}`;
      const toastId = nextInstanceId++;
      setBanner({
        id: toastId,
        phenomenonId: ev.kind,
        title: t.name,
        meta,
        rgb: def.auraRgb,
      });
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setBanner((cur) => (cur?.id === toastId ? null : cur));
      }, 3400);
    }
  };

  const triggerInteractionRef = useRef(triggerInteraction);
  triggerInteractionRef.current = triggerInteraction;

  /**
   * Instant zero-miss capture on pointerdown (moving cosmic targets never drop clicks between down/up).
   */
  const handlePointerDown = (ev: ActivePhenomenon, e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    suppressNextClickRef.current = true;
    triggerInteraction(ev, e.clientX, e.clientY);
  };

  /**
   * Keyboard (Enter/Space) & programmatic `.click()` fallback without double-firing after pointerdown.
   */
  const handleClick = (ev: ActivePhenomenon, e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.detail > 0 && suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    suppressNextClickRef.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX > 0 || e.clientY > 0 ? e.clientX : rect.left + rect.width * 0.5;
    const cy = e.clientX > 0 || e.clientY > 0 ? e.clientY : rect.top + rect.height * 0.5;
    triggerInteraction(ev, cx, cy);
  };

  const handleBlackHolePointerMove = (
    instanceId: number,
    e: PointerEvent<HTMLButtonElement>
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const normDx = (e.clientX - (rect.left + rect.width * 0.5)) / (rect.width * 0.5);
    const normDy = (e.clientY - (rect.top + rect.height * 0.5)) / (rect.height * 0.5);
    setActiveBlackHoleHover(instanceId, true, normDx, normDy);
  };

  if (!event && !burst && !banner) return null;

  const isCaptured = event !== null && capturedId === event.instanceId;
  const activeDef = event ? getPhenomenon(event.kind) : null;
  const captureHint =
    lang === "zh"
      ? `${activeDef?.text.zh.name ?? ""} · ${isCaptured ? "再次点击触发共鸣脉冲" : "点击观测捕获"}`
      : `${activeDef?.text.en.name ?? ""} · ${isCaptured ? "Click to pulse resonance" : "Click to capture"}`;

  return (
    <div ref={layerRef} className={`cosmic-events${reduced ? " is-reduced" : ""}`}>
      {/* 1. SPLITTING BOLIDE COMET */}
      {event?.kind === "splitting_bolide" && (
        <div
          key={event.instanceId}
          className="phenom-bolide-anchor"
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              "--bol-ang": `${event.angle}deg`,
              "--bol-travel": `${resolveViewportPixels(event.travel, layerSize.w)}px`,
              "--bol-len": `${event.length}px`,
              "--bol-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          {/* Faint, slowly fading stardust trail left stationary along the comet's flight path */}
          {!reduced &&
            BOLIDE_DUST_STAMPS.map((st, idx) => (
              <img
                key={idx}
                src={st.ion ? BOLIDE_STARDUST_ION : BOLIDE_STARDUST_WARM}
                alt=""
                draggable={false}
                aria-hidden="true"
                className="phenom-bolide-dust"
                style={
                  {
                    left: `calc(var(--bol-travel) * ${st.posFrac} + var(--bol-len) * 0.42)`,
                    top: `${st.dy}px`,
                    "--dust-delay": `calc(var(--bol-dur) * ${st.delayFrac})`,
                    "--dust-dy": `${st.driftY}px`,
                    "--dust-scale": st.scale,
                  } as CSSProperties
                }
              />
            ))}

          <button
            type="button"
            className={`phenom-hit phenom-bolide${isCaptured ? " is-captured" : ""}`}
            aria-label={captureHint}
            onPointerDown={(e) => handlePointerDown(event, e)}
            onClick={(e) => handleClick(event, e)}
            style={
              {
                width: `${event.length}px`,
                "--bol-head": event.head,
                "--bol-mid": event.mid,
                "--bol-tail": event.tail,
                "--bol-ion": event.ion,
              } as CSSProperties
            }
          >
            <span className="phenom-bolide-wake" aria-hidden="true" />
            <span className="phenom-bolide-body" aria-hidden="true" />
            <span className="phenom-bolide-reticle" aria-hidden="true" />
            <span className="phenom-bolide-flare" aria-hidden="true" />
            {pulseSeq > 0 && (
              <span
                key={`bol-pulse-${pulseSeq}`}
                className="phenom-bolide-pulse"
                aria-hidden="true"
              />
            )}
            <span className="phenom-bolide-shard shard-1" aria-hidden="true" />
            <span className="phenom-bolide-shard shard-2" aria-hidden="true" />
            <span className="phenom-bolide-shard shard-3" aria-hidden="true" />
            <span className="phenom-bolide-shard shard-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 2. SOLAR-WIND AURORA CURTAIN */}
      {event?.kind === "aurora_curtain" && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit phenom-aurora${isCaptured ? " is-captured" : ""}`}
          aria-label={captureHint}
          onPointerDown={(e) => handlePointerDown(event, e)}
          onClick={(e) => handleClick(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.width}px`,
              height: `${event.height}px`,
              "--au-ang": `${event.angle}deg`,
              "--au-dx": `${resolveViewportPixels(event.dx, layerSize.w)}px`,
              "--au-dy": `${resolveViewportPixels(event.dy, layerSize.h)}px`,
              "--au-dur": `${event.dur}s`,
              "--au-c1": event.c1,
              "--au-c2": event.c2,
              "--au-c3": event.c3,
              "--au-spine": event.spine,
            } as CSSProperties
          }
        >
          <span className="phenom-aurora-sheet sheet-a" aria-hidden="true" />
          <span className="phenom-aurora-sheet sheet-b" aria-hidden="true" />
          <span className="phenom-aurora-sheet sheet-c" aria-hidden="true" />
          <span className="phenom-aurora-spine" aria-hidden="true" />
          <span className="phenom-lock-frame" aria-hidden="true" />
          {pulseSeq > 0 && (
            <span
              key={`au-pulse-${pulseSeq}`}
              className="phenom-aurora-pulse"
              aria-hidden="true"
            />
          )}
          <span className="phenom-tag" aria-hidden="true">
            {getPhenomenon("aurora_curtain").text[lang].telemetryTag}
          </span>
        </button>
      )}

      {/* 3. ROGUE SINGULARITY (1:1 synced interactive hitbox paired with animated SpaceCanvas singularity) */}
      {event?.kind === "singularity_lens" && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit blackhole-event palette-${event.palette}${
            isCaptured ? " is-captured" : ""
          }`}
          aria-label={captureHint}
          onPointerEnter={(e) => handleBlackHolePointerMove(event.instanceId, e)}
          onPointerMove={(e) => handleBlackHolePointerMove(event.instanceId, e)}
          onPointerLeave={() => setActiveBlackHoleHover(event.instanceId, false)}
          onPointerCancel={() => setActiveBlackHoleHover(event.instanceId, false)}
          onPointerDown={(e) => handlePointerDown(event, e)}
          onClick={(e) => handleClick(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.sizePx}px`,
              height: `${event.sizePx}px`,
              "--bh-dx": `${resolveViewportPixels(event.dx, layerSize.w)}px`,
              "--bh-dy": `${resolveViewportPixels(event.dy, layerSize.h)}px`,
              "--bh-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          <span className="blackhole-event-reticle" aria-hidden="true" />
          {pulseSeq > 0 && (
            <span
              key={`bh-pulse-${pulseSeq}`}
              className="blackhole-event-pulse"
              aria-hidden="true"
            />
          )}
          <span className="phenom-tag blackhole-event-tag" aria-hidden="true">
            {getPhenomenon("singularity_lens").text[lang].telemetryTag}
          </span>
        </button>
      )}

      {/* 4. DEEP-SPACE FREIGHTER CONVOY */}
      {event?.kind === "freighter_convoy" && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit phenom-convoy${event.dir === -1 ? " is-rev" : ""}${
            isCaptured ? " is-captured" : ""
          }`}
          aria-label={captureHint}
          onPointerDown={(e) => handlePointerDown(event, e)}
          onClick={(e) => handleClick(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              "--cv-dx": `${resolveViewportPixels(event.dx, layerSize.w)}px`,
              "--cv-dy": `${resolveViewportPixels(event.dy, layerSize.h)}px`,
              "--cv-dur": `${event.dur}s`,
              "--cv-scale": event.scale,
            } as CSSProperties
          }
        >
          <span className="phenom-lock-frame" aria-hidden="true" />
          <svg
            className="phenom-convoy-svg"
            viewBox="0 0 210 76"
            width="210"
            height="76"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="cvTrailWarm" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(126,210,224,0)" />
                <stop offset="65%" stopColor="rgba(148,218,236,0.34)" />
                <stop offset="100%" stopColor="rgba(255,232,188,0.72)" />
              </linearGradient>
            </defs>

            {/* Wingman 1 (upper rear) */}
            <g className="cv-ship cv-wing-a" transform="translate(8, 12)">
              <path d="M 0 9 L 48 9 L 48 11 L 0 10.2 Z" fill="url(#cvTrailWarm)" />
              <path
                d="M 48 7.5 L 74 7.5 L 82 10 L 74 12.2 L 48 12.2 Z"
                fill="#1d2838"
                stroke="rgba(222,202,174,0.45)"
                strokeWidth="0.7"
              />
              <rect x="57" y="5.4" width="8" height="2.4" rx="0.6" fill="#2c3a4e" />
              <circle cx="60" cy="9.8" r="0.9" fill="#f7cb82" opacity="0.9" />
              <circle cx="66" cy="9.8" r="0.9" fill="#f7cb82" opacity="0.82" />
              <circle className="cv-strobe strobe-a" cx="48" cy="10" r="1.7" fill="#7be6d0" />
            </g>

            {/* Lead Freighter (center front) */}
            <g className="cv-ship cv-lead" transform="translate(46, 30)">
              <path d="M 0 11.2 L 66 10.2 L 66 13.4 L 0 12.6 Z" fill="url(#cvTrailWarm)" />
              <path
                d="M 66 8.2 L 106 8.2 L 118 11.6 L 106 14.8 L 66 14.8 Z"
                fill="#202d40"
                stroke="rgba(242,216,178,0.58)"
                strokeWidth="0.85"
              />
              {/* Cargo pods & bridge tower */}
              <rect x="74" y="5.6" width="12" height="3" rx="0.8" fill="#32435b" />
              <rect x="90" y="6.2" width="10" height="2.4" rx="0.6" fill="#29384d" />
              {/* Warm porthole windows */}
              <rect x="74" y="10.8" width="2.2" height="1.4" rx="0.4" fill="#ffe2a8" />
              <rect x="80" y="10.8" width="2.2" height="1.4" rx="0.4" fill="#ffe2a8" />
              <rect x="86" y="10.8" width="2.2" height="1.4" rx="0.4" fill="#ffe2a8" />
              <rect x="92" y="10.8" width="2.2" height="1.4" rx="0.4" fill="#ffe2a8" />
              <rect x="98" y="10.8" width="2.4" height="1.4" rx="0.4" fill="#fff2d2" />
              {/* Navigation beacons & Morse salute bridge lamp (re-triggers on repeat hails) */}
              <circle className="cv-strobe strobe-b" cx="66" cy="11.6" r="2.1" fill="#f7c06c" />
              <circle className="cv-strobe strobe-a" cx="117" cy="11.6" r="1.5" fill="#7be6d0" />
              {isCaptured && (
                <circle className="cv-captured-beacon" cx="101" cy="7.4" r="3.4" fill="#ffe6a8" />
              )}
              {pulseSeq > 0 && (
                <g key={`cv-salute-${pulseSeq}`}>
                  <circle
                    className="cv-salute-halo"
                    cx="101"
                    cy="7.4"
                    r="11"
                    fill="none"
                    stroke="#ffe5a6"
                    strokeWidth="1.2"
                  />
                  <circle className="cv-salute-lamp" cx="101" cy="7.4" r="5.5" fill="#fff0c6" />
                </g>
              )}
            </g>

            {/* Wingman 2 (lower rear) */}
            <g className="cv-ship cv-wing-b" transform="translate(22, 52)">
              <path d="M 0 8.5 L 44 8.5 L 44 10.4 L 0 9.6 Z" fill="url(#cvTrailWarm)" />
              <path
                d="M 44 7 L 68 7 L 76 9.4 L 68 11.6 L 44 11.6 Z"
                fill="#1a2433"
                stroke="rgba(218,196,168,0.42)"
                strokeWidth="0.7"
              />
              <rect x="52" y="5" width="7" height="2.2" rx="0.5" fill="#2a384c" />
              <circle cx="56" cy="9.2" r="0.85" fill="#f7cb82" opacity="0.86" />
              <circle cx="62" cy="9.2" r="0.85" fill="#f7cb82" opacity="0.78" />
              <circle className="cv-strobe strobe-c" cx="44" cy="9.4" r="1.6" fill="#f7c06c" />
            </g>
          </svg>
          <span className="phenom-tag" aria-hidden="true">
            {getPhenomenon("freighter_convoy").text[lang].telemetryTag}
          </span>
        </button>
      )}

      {/* 5. RESONANT PULSAR SWEEP */}
      {event?.kind === "resonant_pulsar" && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit phenom-pulsar${isCaptured ? " is-captured" : ""}`}
          aria-label={captureHint}
          onPointerDown={(e) => handlePointerDown(event, e)}
          onClick={(e) => handleClick(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.sizePx}px`,
              height: `${event.sizePx}px`,
              "--ps-dx": `${resolveViewportPixels(event.dx, layerSize.w)}px`,
              "--ps-dy": `${resolveViewportPixels(event.dy, layerSize.h)}px`,
              "--ps-tilt": `${event.tilt}deg`,
              "--ps-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          <span className="phenom-pulsar-reticle" aria-hidden="true" />
          <span className="phenom-pulsar-ring ring-1" aria-hidden="true" />
          <span className="phenom-pulsar-ring ring-2" aria-hidden="true" />
          {pulseSeq > 0 && (
            <span
              key={`ps-pulse-${pulseSeq}`}
              className="phenom-pulsar-pulse"
              aria-hidden="true"
            />
          )}
          <span className="phenom-pulsar-sweep" aria-hidden="true">
            <span className="phenom-pulsar-beam beam-n" />
            <span className="phenom-pulsar-beam beam-s" />
          </span>
          <span className="phenom-pulsar-halo" aria-hidden="true" />
          <span className="phenom-pulsar-core" aria-hidden="true" />
          <span className="phenom-tag" aria-hidden="true">
            {getPhenomenon("resonant_pulsar").text[lang].telemetryTag}
          </span>
        </button>
      )}

      {/* Brass & Starlight Capture Reticle Burst (0.72s GPU transform/opacity) */}
      {burst && (
        <div
          key={burst.id}
          className={`phenom-reticle${burst.subtle ? " is-subtle" : ""}`}
          aria-hidden="true"
          style={
            {
              left: `${burst.xPct}%`,
              top: `${burst.yPct}%`,
              "--ret-rgb": burst.rgb,
            } as CSSProperties
          }
        >
          <span className="phenom-reticle-ring" />
          <span className="phenom-reticle-ring ring-outer" />
          <span className="phenom-reticle-cross" />
          <span className="phenom-reticle-spark sp-1" />
          <span className="phenom-reticle-spark sp-2" />
          <span className="phenom-reticle-spark sp-3" />
          <span className="phenom-reticle-spark sp-4" />
        </div>
      )}

      {/* Ephemeral Observatory Capture Whisper Banner (zero-pill editorial bar) */}
      {banner && (
        <div
          key={banner.id}
          className="phenom-toast"
          role="status"
          aria-live="polite"
          style={{ "--toast-rgb": banner.rgb } as CSSProperties}
        >
          <span className="phenom-toast-gem" aria-hidden="true" />
          <div className="phenom-toast-copy">
            <span className="phenom-toast-title">{banner.title}</span>
            <span className="phenom-toast-meta">{banner.meta}</span>
          </div>
        </div>
      )}
    </div>
  );
}

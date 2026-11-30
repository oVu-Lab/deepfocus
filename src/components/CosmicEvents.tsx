import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import type { SectorId } from "../data/destinations";
import { getPhenomenon, isPhenomenonId, type PhenomenonId } from "../data/phenomena";
import type { Lang } from "../i18n";
import {
  markActiveBlackHoleCaptured,
  setActiveBlackHoleEvent,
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
  causticDataUrl: string;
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
}

interface CaptureBanner {
  id: number;
  phenomenonId: PhenomenonId;
  title: string;
  meta: string;
  rgb: string;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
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

const BOLIDE_DUST_STAMPS = [
  { posFrac: 0.06, delayFrac: 0.08, dy: -3, driftY: -5, scale: 0.9, ion: false },
  { posFrac: 0.2, delayFrac: 0.19, dy: 4, driftY: 6, scale: 1.04, ion: true },
  { posFrac: 0.34, delayFrac: 0.31, dy: -2, driftY: -7, scale: 1.12, ion: false },
  { posFrac: 0.48, delayFrac: 0.43, dy: 3, driftY: 8, scale: 1.24, ion: true },
  { posFrac: 0.62, delayFrac: 0.56, dy: -4, driftY: -6, scale: 1.1, ion: false },
  { posFrac: 0.76, delayFrac: 0.7, dy: 2, driftY: 7, scale: 0.98, ion: true },
  { posFrac: 0.89, delayFrac: 0.83, dy: -2, driftY: -5, scale: 0.86, ion: false },
] as const;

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

const BH_PALETTES: readonly BlackHoleEventPalette[] = ["gold", "violet", "azure"];

let nextInstanceId = 1;

function pickWeightedPhenomenon(
  sector: SectorId,
  currentDestId: string,
  lastKind: PhenomenonId | null
): PhenomenonId {
  const allowSingularity = currentDestId !== "exo_blackhole";
  const weights: Array<[PhenomenonId, number]> =
    sector === "sol"
      ? [
          ["splitting_bolide", 30],
          ["aurora_curtain", 28],
          ["freighter_convoy", 24],
          ["resonant_pulsar", 10],
          ["singularity_lens", allowSingularity ? 8 : 0],
        ]
      : sector === "expanse"
        ? [
            ["splitting_bolide", 20],
            ["aurora_curtain", 24],
            ["freighter_convoy", 14],
            ["resonant_pulsar", 22],
            ["singularity_lens", allowSingularity ? 20 : 0],
          ]
        : [
            ["splitting_bolide", 18],
            ["aurora_curtain", 22],
            ["freighter_convoy", 12],
            ["resonant_pulsar", 24],
            ["singularity_lens", allowSingularity ? 24 : 0],
          ];

  // Down-weight repeating the exact same phenomenon back-to-back
  const adjusted = weights
    .map(([id, w]): [PhenomenonId, number] => [id, id === lastKind ? w * 0.22 : w])
    .filter(([, w]) => w > 0);
  const total = adjusted.reduce((acc, [, w]) => acc + w, 0);
  let roll = Math.random() * total;
  for (const [id, w] of adjusted) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return adjusted[0][0];
}

function makeBolide(): BolideInstance {
  const pal = pick(BOLIDE_PALETTES);
  const fromLeft = Math.random() < 0.55;
  const startX = fromLeft ? rand(4, 24) : rand(76, 96);
  const startY = rand(8, 26);
  const angle = fromLeft ? rand(14, 30) : rand(150, 166);
  return {
    kind: "splitting_bolide",
    instanceId: nextInstanceId++,
    startX,
    startY,
    angle,
    travel: rand(64, 82),
    length: rand(195, 270),
    dur: rand(5.2, 6.4),
    head: pal.head,
    mid: pal.mid,
    tail: pal.tail,
    ion: pal.ion,
  };
}

function makeAurora(): AuroraInstance {
  const pal = pick(AURORA_PALETTES);
  const fromLeft = Math.random() < 0.55;
  const startX = fromLeft ? rand(10, 24) : rand(62, 78);
  const startY = rand(18, 42);
  const dx = fromLeft ? rand(16, 26) : -rand(16, 26);
  const dy = rand(-7, 7);
  return {
    kind: "aurora_curtain",
    instanceId: nextInstanceId++,
    startX,
    startY,
    dx,
    dy,
    angle: fromLeft ? rand(-16, 10) : rand(-10, 16),
    width: rand(360, 510),
    height: rand(120, 164),
    dur: rand(17, 23),
    c1: pal.c1,
    c2: pal.c2,
    c3: pal.c3,
    spine: pal.spine,
  };
}

function makeSingularity(
  ecoSky: boolean,
  forcedPalette?: BlackHoleEventPalette
): { canvasEv: ActiveBlackHoleEvent; instance: SingularityInstance } {
  const id = nextInstanceId++;
  const palette = forcedPalette ?? pick(BH_PALETTES);
  const fromLeft = Math.random() < 0.65;
  const startX = fromLeft ? rand(0.16, 0.26) : rand(0.54, 0.68);
  const endX = fromLeft ? startX + rand(0.12, 0.2) : startX - rand(0.12, 0.2);
  const startY = rand(0.22, 0.38);
  const endY = clampVal(startY + rand(-0.07, 0.07), 0.18, 0.44);
  const durSec = rand(18, 24);
  const radiusPx = rand(46, 60);
  const tilt = rand(-0.28, -0.1);
  const prebaked = getPrebakedBlackHoleEventAssets(palette, ecoSky);

  const canvasEv: ActiveBlackHoleEvent = {
    id,
    startAt: performance.now(),
    durMs: Math.round(durSec * 1000),
    startX,
    startY,
    endX,
    endY,
    radiusPx,
    tilt,
    palette,
  };

  const instance: SingularityInstance = {
    kind: "singularity_lens",
    instanceId: id,
    startX: startX * 100,
    startY: startY * 100,
    dx: (endX - startX) * 100,
    dy: (endY - startY) * 100,
    sizePx: Math.round(radiusPx * 3.15),
    dur: durSec,
    palette,
    causticDataUrl: prebaked.causticDataUrl,
  };

  return { canvasEv, instance };
}

function makeConvoy(): ConvoyInstance {
  const dir: 1 | -1 = Math.random() < 0.58 ? 1 : -1;
  const startX = dir === 1 ? rand(6, 16) : rand(84, 94);
  const startY = rand(18, 44);
  const dx = dir === 1 ? rand(56, 72) : -rand(56, 72);
  const dy = rand(-6, 6);
  return {
    kind: "freighter_convoy",
    instanceId: nextInstanceId++,
    startX,
    startY,
    dx,
    dy,
    dir,
    scale: rand(0.92, 1.12),
    dur: rand(19, 25),
  };
}

function makePulsar(): PulsarInstance {
  const fromLeft = Math.random() < 0.6;
  const startX = fromLeft ? rand(18, 34) : rand(56, 74);
  const startY = rand(18, 40);
  const dx = fromLeft ? rand(10, 16) : -rand(10, 16);
  const dy = rand(-5, 5);
  return {
    kind: "resonant_pulsar",
    instanceId: nextInstanceId++,
    startX,
    startY,
    dx,
    dy,
    tilt: rand(-26, 26),
    sizePx: Math.round(rand(150, 186)),
    dur: rand(15, 20),
  };
}

/**
 * 罕见深空奇观演出与观测捕获系统（单槽位互斥调度）：
 * 支持裂爆火流星、太阳风极光帷幕、游荡黑洞奇点、深空货运编队与共振脉冲星灯塔五种多阶段动态奇观。
 * 严格零性能增加：空闲期返回 null（0 DOM 节点、0 命中区、0 rAF）；活跃期全部采用 GPU 合成层 transform/opacity 与预烘焙离屏资产。
 */
export function CosmicEvents({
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
  const [burst, setBurst] = useState<CaptureBurst | null>(null);
  const [banner, setBanner] = useState<CaptureBanner | null>(null);

  const layerRef = useRef<HTMLDivElement>(null);
  const rewardCbRef = useRef(onPhenomenonReward);
  rewardCbRef.current = onPhenomenonReward;
  const langRef = useRef(lang);
  langRef.current = lang;
  const dndRef = useRef(dnd);
  dndRef.current = dnd;

  // Per-instance sighting / capture state (prevents duplicate rewards without causing extra re-renders)
  const instanceFlagsRef = useRef<{ id: number; sighted: boolean; captured: boolean }>({
    id: 0,
    sighted: false,
    captured: false,
  });
  const lastKindRef = useRef<PhenomenonId | null>(null);
  const bannerTimerRef = useRef<number>(0);
  const burstTimerRef = useRef<number>(0);

  useEffect(() => {
    if (!active || warping) {
      setEvent(null);
      setActiveBlackHoleEvent(null);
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
        const chosen = pickWeightedPhenomenon(sector, currentDestId, lastKindRef.current);
        spawnPhenomenon(chosen);
      }, delay);
    };

    const spawnPhenomenon = (
      kind: PhenomenonId,
      opts?: { bhPalette?: BlackHoleEventPalette }
    ) => {
      if (disposed) return;
      if (kind === "singularity_lens" && currentDestId === "exo_blackhole") {
        kind = "resonant_pulsar";
      }
      window.clearTimeout(spawnTimer);
      window.clearTimeout(sightTimer);
      window.clearTimeout(clearTimer);
      setActiveBlackHoleEvent(null);

      let inst: ActivePhenomenon;
      if (kind === "splitting_bolide") {
        inst = makeBolide();
      } else if (kind === "aurora_curtain") {
        inst = makeAurora();
      } else if (kind === "singularity_lens") {
        const pair = makeSingularity(ecoSky, opts?.bhPalette);
        setActiveBlackHoleEvent(pair.canvasEv);
        inst = pair.instance;
      } else if (kind === "freighter_convoy") {
        inst = makeConvoy();
      } else {
        inst = makePulsar();
      }

      lastKindRef.current = inst.kind;
      instanceFlagsRef.current = { id: inst.instanceId, sighted: false, captured: false };
      setCapturedId(null);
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
      const requested = isPhenomenonId(detail?.id)
        ? detail.id
        : pickWeightedPhenomenon(sector, currentDestId, lastKindRef.current);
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
  }, [active, ecoSky, currentDestId, sector, warping]);

  useEffect(
    () => () => {
      window.clearTimeout(bannerTimerRef.current);
      window.clearTimeout(burstTimerRef.current);
    },
    []
  );

  const handleCapture = (ev: ActivePhenomenon, e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const f = instanceFlagsRef.current;
    if (f.id !== ev.instanceId || f.captured) return;

    const alreadySighted = f.sighted;
    f.captured = true;
    f.sighted = true;
    setCapturedId(ev.instanceId);

    if (ev.kind === "singularity_lens") {
      markActiveBlackHoleCaptured(ev.instanceId, performance.now());
    }

    // Position the brass/starlight capture reticle cleanly at the click point inside the window
    const layerRect = layerRef.current?.getBoundingClientRect();
    if (layerRect && layerRect.width > 0 && layerRect.height > 0) {
      const xPct = clampVal(((e.clientX - layerRect.left) / layerRect.width) * 100, 6, 94);
      const yPct = clampVal(((e.clientY - layerRect.top) / layerRect.height) * 100, 8, 90);
      const def = getPhenomenon(ev.kind);
      const bid = nextInstanceId++;
      setBurst({ id: bid, xPct, yPct, rgb: def.auraRgb });
      window.clearTimeout(burstTimerRef.current);
      burstTimerRef.current = window.setTimeout(() => {
        setBurst((cur) => (cur?.id === bid ? null : cur));
      }, 780);
    }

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

  if (!event && !burst && !banner) return null;

  const isCaptured = event !== null && capturedId === event.instanceId;
  const activeDef = event ? getPhenomenon(event.kind) : null;
  const captureHint =
    lang === "zh"
      ? `${activeDef?.text.zh.name ?? ""} · 点击观测捕获`
      : `${activeDef?.text.en.name ?? ""} · Click to capture`;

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
              "--bol-travel": `${event.travel}cqw`,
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
            onClick={(e) => handleCapture(event, e)}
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
            <span className="phenom-bolide-flare" aria-hidden="true" />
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
          onClick={(e) => handleCapture(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.width}px`,
              height: `${event.height}px`,
              "--au-ang": `${event.angle}deg`,
              "--au-dx": `${event.dx}cqw`,
              "--au-dy": `${event.dy}cqh`,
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
          <span className="phenom-tag" aria-hidden="true">
            {getPhenomenon("aurora_curtain").text[lang].telemetryTag}
          </span>
        </button>
      )}

      {/* 3. ROGUE SINGULARITY (paired with pre-baked SpaceCanvas event horizon + polar jets) */}
      {event?.kind === "singularity_lens" && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit blackhole-event${isCaptured ? " is-captured" : ""}`}
          aria-label={captureHint}
          onClick={(e) => handleCapture(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.sizePx}px`,
              height: `${event.sizePx}px`,
              "--bh-dx": `${event.dx}cqw`,
              "--bh-dy": `${event.dy}cqh`,
              "--bh-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          <img
            src={event.causticDataUrl}
            alt=""
            draggable={false}
            className="blackhole-event-ring"
          />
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
          onClick={(e) => handleCapture(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              "--cv-dx": `${event.dx}cqw`,
              "--cv-dy": `${event.dy}cqh`,
              "--cv-dur": `${event.dur}s`,
              "--cv-scale": event.scale,
            } as CSSProperties
          }
        >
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
              {/* Navigation beacons & Morse salute bridge lamp */}
              <circle className="cv-strobe strobe-b" cx="66" cy="11.6" r="2.1" fill="#f7c06c" />
              <circle className="cv-strobe strobe-a" cx="117" cy="11.6" r="1.5" fill="#7be6d0" />
              <circle className="cv-salute-lamp" cx="101" cy="7.4" r="5.5" fill="#fff0c6" />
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
          onClick={(e) => handleCapture(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.sizePx}px`,
              height: `${event.sizePx}px`,
              "--ps-dx": `${event.dx}cqw`,
              "--ps-dy": `${event.dy}cqh`,
              "--ps-tilt": `${event.tilt}deg`,
              "--ps-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          <span className="phenom-pulsar-ring ring-1" aria-hidden="true" />
          <span className="phenom-pulsar-ring ring-2" aria-hidden="true" />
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
          className="phenom-reticle"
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

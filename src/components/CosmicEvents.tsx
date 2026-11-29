import { useEffect, useState, type CSSProperties } from "react";
import type { Lang } from "../i18n";
import { setActiveBlackHoleEvent, type ActiveBlackHoleEvent } from "../scene/blackHoleEvent";
import { getPrebakedBlackHoleEventAssets, type BlackHoleEventPalette } from "../scene/exoticDraw";

interface Props {
  active: boolean;
  reduced: boolean;
  ecoSky?: boolean;
  currentDestId?: string;
  warping?: boolean;
  lang?: Lang;
}

interface ShootingStarEvent {
  id: number;
  startX: number;
  startY: number;
  angle: number;
  travel: number;
  length: number;
  thick: number;
  dur: number;
  head: string;
  mid: string;
  tail: string;
  glow: string;
  spark: boolean;
}

interface NebulaTrailEvent {
  id: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  angle: number;
  width: number;
  height: number;
  dur: number;
  peak: number;
  c1: string;
  c2: string;
  c3: string;
  spine: string;
}

interface BlackHoleOverlayEvent {
  id: number;
  startX: number; // %
  startY: number; // %
  dx: number; // %
  dy: number; // %
  sizePx: number;
  dur: number; // s
  palette: BlackHoleEventPalette;
  causticDataUrl: string;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

const STAR_PALETTES = [
  // 冰钻蓝白
  {
    head: "#ffffff",
    mid: "rgba(182, 224, 255, 0.92)",
    tail: "rgba(112, 166, 245, 0.34)",
    glow: "rgba(156, 212, 255, 0.42)",
  },
  // 香槟暖金
  {
    head: "#fffdf6",
    mid: "rgba(255, 224, 166, 0.92)",
    tail: "rgba(232, 164, 118, 0.32)",
    glow: "rgba(255, 210, 146, 0.38)",
  },
  // 极光翡青火流星（大气镁/氧电离尾迹）
  {
    head: "#f6fffd",
    mid: "rgba(142, 242, 224, 0.9)",
    tail: "rgba(104, 182, 232, 0.3)",
    glow: "rgba(128, 236, 214, 0.38)",
  },
  // 紫晶星辉
  {
    head: "#fdfaff",
    mid: "rgba(216, 192, 255, 0.9)",
    tail: "rgba(148, 128, 230, 0.32)",
    glow: "rgba(196, 170, 255, 0.38)",
  },
] as const;

const NEBULA_PALETTES = [
  // 猎户蓝紫丝带
  {
    c1: "rgba(96, 186, 228, 0.34)",
    c2: "rgba(154, 118, 228, 0.28)",
    c3: "rgba(72, 132, 212, 0.16)",
    spine: "rgba(214, 240, 255, 0.42)",
  },
  // 船底座玫瑰暖金
  {
    c1: "rgba(226, 136, 156, 0.3)",
    c2: "rgba(242, 196, 138, 0.26)",
    c3: "rgba(176, 114, 166, 0.16)",
    spine: "rgba(255, 232, 206, 0.38)",
  },
  // 礁湖海沫极光
  {
    c1: "rgba(96, 212, 194, 0.3)",
    c2: "rgba(116, 168, 242, 0.26)",
    c3: "rgba(86, 156, 192, 0.16)",
    spine: "rgba(212, 252, 244, 0.4)",
  },
  // 螺旋星云暮紫
  {
    c1: "rgba(178, 146, 236, 0.3)",
    c2: "rgba(236, 180, 148, 0.24)",
    c3: "rgba(114, 146, 222, 0.16)",
    spine: "rgba(242, 228, 255, 0.38)",
  },
  // 昴宿冰银天蓝
  {
    c1: "rgba(148, 204, 255, 0.32)",
    c2: "rgba(104, 138, 224, 0.26)",
    c3: "rgba(168, 214, 240, 0.16)",
    spine: "rgba(232, 246, 255, 0.42)",
  },
] as const;

const BH_PALETTES: readonly BlackHoleEventPalette[] = ["gold", "violet", "azure"];

let nextEventId = 1;

function makeShootingStar(): ShootingStarEvent {
  const pal = pick(STAR_PALETTES);
  const edge = Math.floor(Math.random() * 4);
  let startX: number;
  let startY: number;
  let angle: number;

  if (edge === 0) {
    startX = rand(58, 102);
    startY = rand(-4, 14);
    angle = rand(140, 166);
  } else if (edge === 1) {
    startX = rand(-2, 42);
    startY = rand(-4, 14);
    angle = rand(14, 40);
  } else if (edge === 2) {
    startX = 102;
    startY = rand(8, 52);
    angle = rand(152, 174);
  } else {
    startX = -2;
    startY = rand(8, 50);
    angle = rand(8, 28);
  }

  return {
    id: nextEventId++,
    startX,
    startY,
    angle,
    travel: rand(96, 118),
    length: rand(175, 295),
    thick: rand(1.7, 2.5),
    dur: rand(2.7, 3.8),
    head: pal.head,
    mid: pal.mid,
    tail: pal.tail,
    glow: pal.glow,
    spark: Math.random() < 0.38,
  };
}

function makeNebulaTrail(): NebulaTrailEvent {
  const pal = pick(NEBULA_PALETTES);
  const fromLeft = Math.random() < 0.5;
  const startX = fromLeft ? rand(-16, 12) : rand(88, 116);
  const startY = rand(10, 68);
  const dx = fromLeft ? rand(26, 46) : -rand(26, 46);
  const dy = rand(-14, 14);
  const angle = (fromLeft ? rand(-24, 18) : rand(-18, 24)) + (dy >= 0 ? 4 : -4);

  return {
    id: nextEventId++,
    startX,
    startY,
    dx,
    dy,
    angle,
    width: rand(340, 560),
    height: rand(74, 122),
    dur: rand(14.5, 21.5),
    peak: rand(0.24, 0.36),
    c1: pal.c1,
    c2: pal.c2,
    c3: pal.c3,
    spine: pal.spine,
  };
}

function makeBlackHolePair(
  ecoSky: boolean,
  forcedPalette?: BlackHoleEventPalette
): { canvasEv: ActiveBlackHoleEvent; overlayEv: BlackHoleOverlayEvent } {
  const id = nextEventId++;
  const palette = forcedPalette ?? pick(BH_PALETTES);
  // Keep trajectory in the upper-left / mid-left sky so it complements docked planets on the right
  const fromLeft = Math.random() < 0.65;
  const startX = fromLeft ? rand(0.14, 0.24) : rand(0.56, 0.68);
  const endX = fromLeft ? startX + rand(0.14, 0.22) : startX - rand(0.14, 0.22);
  const startY = rand(0.2, 0.38);
  const endY = clampVal(startY + rand(-0.08, 0.08), 0.16, 0.44);
  const durSec = rand(18, 25);
  const radiusPx = rand(46, 62);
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

  const overlayEv: BlackHoleOverlayEvent = {
    id,
    startX: startX * 100,
    startY: startY * 100,
    dx: (endX - startX) * 100,
    dy: (endY - startY) * 100,
    sizePx: Math.round(radiusPx * 3.1),
    dur: durSec,
    palette,
    causticDataUrl: prebaked.causticDataUrl,
  };

  return { canvasEv, overlayEv };
}

function clampVal(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}

/**
 * 罕见随机流星、漫游星云光带与游荡黑洞引力透镜事件。
 * 全部采用纯 GPU 合成层 transform/opacity 动画与预烘焙离屏资产：
 * 空闲期零 DOM 节点、零 rAF、零 filter 模糊开销，事件结束后立即卸载。
 */
export function CosmicEvents({
  active,
  reduced,
  ecoSky = false,
  currentDestId = "earth",
  warping = false,
  lang = "en",
}: Props) {
  const [star, setStar] = useState<ShootingStarEvent | null>(null);
  const [nebula, setNebula] = useState<NebulaTrailEvent | null>(null);
  const [blackHole, setBlackHole] = useState<BlackHoleOverlayEvent | null>(null);

  // 流星随机调度器（罕见出现，切后台自动静默）
  useEffect(() => {
    if (!active || reduced) {
      setStar(null);
      return;
    }
    let spawnTimer = 0;
    let clearTimer = 0;
    let disposed = false;

    const scheduleNext = (first: boolean) => {
      if (disposed) return;
      const delay = first ? rand(11000, 22000) : rand(24000, 56000);
      spawnTimer = window.setTimeout(() => {
        if (disposed) return;
        if (document.hidden) {
          scheduleNext(false);
          return;
        }
        const ev = makeShootingStar();
        setStar(ev);
        clearTimer = window.setTimeout(() => {
          if (disposed) return;
          setStar((cur) => (cur?.id === ev.id ? null : cur));
          scheduleNext(false);
        }, Math.ceil(ev.dur * 1000) + 180);
      }, delay);
    };

    scheduleNext(true);
    return () => {
      disposed = true;
      window.clearTimeout(spawnTimer);
      window.clearTimeout(clearTimer);
    };
  }, [active, reduced]);

  // 罕见星云光带调度器（独立长周期，柔缓飘逝）
  useEffect(() => {
    if (!active || reduced) {
      setNebula(null);
      return;
    }
    let spawnTimer = 0;
    let clearTimer = 0;
    let disposed = false;

    const scheduleNext = (first: boolean) => {
      if (disposed) return;
      const delay = first ? rand(16000, 30000) : rand(40000, 82000);
      spawnTimer = window.setTimeout(() => {
        if (disposed) return;
        if (document.hidden) {
          scheduleNext(false);
          return;
        }
        const ev = makeNebulaTrail();
        setNebula(ev);
        clearTimer = window.setTimeout(() => {
          if (disposed) return;
          setNebula((cur) => (cur?.id === ev.id ? null : cur));
          scheduleNext(false);
        }, Math.ceil(ev.dur * 1000) + 250);
      }, delay);
    };

    scheduleNext(true);
    return () => {
      disposed = true;
      window.clearTimeout(spawnTimer);
      window.clearTimeout(clearTimer);
    };
  }, [active, reduced]);

  // 罕见游荡黑洞引力透镜事件调度器（预烘焙资产驱动，与 SpaceCanvas 共享零分配坐标）
  useEffect(() => {
    if (!active || reduced || warping || currentDestId === "exo_blackhole") {
      setBlackHole(null);
      setActiveBlackHoleEvent(null);
      return;
    }
    let spawnTimer = 0;
    let clearTimer = 0;
    let disposed = false;

    const triggerBlackHole = (forcedPalette?: BlackHoleEventPalette) => {
      if (disposed) return;
      window.clearTimeout(clearTimer);
      const { canvasEv, overlayEv } = makeBlackHolePair(ecoSky, forcedPalette);
      setActiveBlackHoleEvent(canvasEv);
      setBlackHole(overlayEv);
      clearTimer = window.setTimeout(() => {
        if (disposed) return;
        setBlackHole((cur) => {
          if (cur?.id === overlayEv.id) {
            setActiveBlackHoleEvent(null);
            return null;
          }
          return cur;
        });
        scheduleNext(false);
      }, canvasEv.durMs + 220);
    };

    const scheduleNext = (first: boolean) => {
      if (disposed) return;
      const delay = first ? rand(24000, 42000) : rand(68000, 125000);
      spawnTimer = window.setTimeout(() => {
        if (disposed) return;
        if (document.hidden) {
          scheduleNext(false);
          return;
        }
        triggerBlackHole();
      }, delay);
    };

    const onManualSpawn = (e: Event) => {
      const detail = (e as CustomEvent<{ palette?: BlackHoleEventPalette }>).detail;
      triggerBlackHole(detail?.palette);
    };

    window.addEventListener("dsf:spawn-blackhole", onManualSpawn);
    scheduleNext(true);

    return () => {
      disposed = true;
      window.removeEventListener("dsf:spawn-blackhole", onManualSpawn);
      window.clearTimeout(spawnTimer);
      window.clearTimeout(clearTimer);
      setActiveBlackHoleEvent(null);
    };
  }, [active, reduced, ecoSky, currentDestId, warping]);

  if (!star && !nebula && !blackHole) return null;

  return (
    <div className="cosmic-events" aria-hidden="true">
      {nebula && (
        <div
          key={nebula.id}
          className="nebula-trail"
          style={
            {
              left: `${nebula.startX}%`,
              top: `${nebula.startY}%`,
              width: `${nebula.width}px`,
              height: `${nebula.height}px`,
              "--nt-ang": `${nebula.angle}deg`,
              "--nt-dx": `${nebula.dx}vw`,
              "--nt-dy": `${nebula.dy}vh`,
              "--nt-dur": `${nebula.dur}s`,
              "--nt-peak": nebula.peak,
              "--nt-c1": nebula.c1,
              "--nt-c2": nebula.c2,
              "--nt-c3": nebula.c3,
              "--nt-spine": nebula.spine,
            } as CSSProperties
          }
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) {
              setNebula((cur) => (cur?.id === nebula.id ? null : cur));
            }
          }}
        >
          <span className="nebula-trail-veil" />
          <span className="nebula-trail-spine" />
        </div>
      )}

      {blackHole && (
        <div
          key={blackHole.id}
          className="blackhole-event"
          style={
            {
              left: `${blackHole.startX}%`,
              top: `${blackHole.startY}%`,
              width: `${blackHole.sizePx}px`,
              height: `${blackHole.sizePx}px`,
              "--bh-dx": `${blackHole.dx}cqw`,
              "--bh-dy": `${blackHole.dy}cqh`,
              "--bh-dur": `${blackHole.dur}s`,
            } as CSSProperties
          }
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) {
              setBlackHole((cur) => {
                if (cur?.id === blackHole.id) {
                  setActiveBlackHoleEvent(null);
                  return null;
                }
                return cur;
              });
            }
          }}
        >
          <img
            src={blackHole.causticDataUrl}
            alt=""
            draggable={false}
            className="blackhole-event-ring"
          />
          <span className="blackhole-event-tag">
            {lang === "zh" ? "引力透镜 · 游荡奇点" : "GRAVITATIONAL LENS · SINGULARITY"}
          </span>
        </div>
      )}

      {star && (
        <div
          key={star.id}
          className="shooting-star-anchor"
          style={
            {
              left: `${star.startX}%`,
              top: `${star.startY}%`,
              "--ss-ang": `${star.angle}deg`,
            } as CSSProperties
          }
        >
          <div
            className="shooting-star"
            style={
              {
                width: `${star.length}px`,
                height: `${star.thick}px`,
                "--ss-travel": `${star.travel}vmax`,
                "--ss-dur": `${star.dur}s`,
                "--ss-head": star.head,
                "--ss-mid": star.mid,
                "--ss-tail": star.tail,
                "--ss-glow": star.glow,
              } as CSSProperties
            }
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) {
                setStar((cur) => (cur?.id === star.id ? null : cur));
              }
            }}
          >
            {star.spark && <span className="shooting-star-spark" />}
          </div>
        </div>
      )}
    </div>
  );
}

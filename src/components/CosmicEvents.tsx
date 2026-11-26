import { useEffect, useState, type CSSProperties } from "react";

interface Props {
  active: boolean;
  reduced: boolean;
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

let nextEventId = 1;

function makeShootingStar(): ShootingStarEvent {
  const pal = pick(STAR_PALETTES);
  // 4 种边缘切入方向，确保流星总是从屏幕边缘现身并迅速横贯视野
  const edge = Math.floor(Math.random() * 4);
  let startX: number;
  let startY: number;
  let angle: number;

  if (edge === 0) {
    // 右上边缘向左下掠过
    startX = rand(58, 102);
    startY = rand(-4, 14);
    angle = rand(140, 166);
  } else if (edge === 1) {
    // 左上边缘向右下掠过
    startX = rand(-2, 42);
    startY = rand(-4, 14);
    angle = rand(14, 40);
  } else if (edge === 2) {
    // 右侧边缘向左上/左下疾驰
    startX = 102;
    startY = rand(8, 52);
    angle = rand(152, 174);
  } else {
    // 左侧边缘向右下疾驰
    startX = -2;
    startY = rand(8, 50);
    angle = rand(8, 28);
  }

  return {
    id: nextEventId++,
    startX,
    startY,
    angle,
    travel: rand(112, 142),
    length: rand(165, 295),
    thick: rand(1.6, 2.5),
    dur: rand(0.78, 1.32),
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

/**
 * 罕见随机流星与漫游星云光带（纯 GPU 合成层 CSS 动画：仅驱动 transform 与 opacity）。
 * 空闲期零 DOM 节点、零 rAF、零 filter 模糊开销，事件结束后立即卸载。
 */
export function CosmicEvents({ active, reduced }: Props) {
  const [star, setStar] = useState<ShootingStarEvent | null>(null);
  const [nebula, setNebula] = useState<NebulaTrailEvent | null>(null);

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

  if (!star && !nebula) return null;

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

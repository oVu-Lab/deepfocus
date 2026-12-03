import { useEffect, useState } from "react";
import { DEBUG_PERF, getDebugPerfSnapshot, type DebugPerfSnapshot } from "../scene/perfDebug";

/**
 * Minimal performance overlay mounted ONLY when `?debug=1&perf=1` is present.
 * Never rendered in production / normal sessions.
 */
export function DebugPerfHud() {
  const [snap, setSnap] = useState<DebugPerfSnapshot>(() => getDebugPerfSnapshot());

  useEffect(() => {
    if (!DEBUG_PERF) return;
    const id = window.setInterval(() => {
      setSnap(getDebugPerfSnapshot());
    }, 350);
    return () => window.clearInterval(id);
  }, []);

  if (!DEBUG_PERF) return null;

  return (
    <aside
      aria-label="Debug performance metrics"
      className="pointer-events-none fixed right-3 bottom-3 z-[90] border border-[#d8b27f]/35 bg-[#060b12]/85 px-2.5 py-2 font-mono-tech text-[10px] leading-[1.55] tracking-[0.04em] text-[#cdd9e5]"
    >
      <div className="mb-0.5 text-[9px] tracking-[0.18em] text-[#d8b27f] uppercase">
        PERF · {snap.activeEventId ?? "idle"}
      </div>
      <div>
        FRAME avg {snap.avgFrameMs.toFixed(2)}ms · p95 {snap.p95FrameMs.toFixed(2)}ms
      </div>
      <div>
        EVENT avg {snap.avgActiveFrameMs.toFixed(2)}ms · p95 {snap.p95ActiveFrameMs.toFixed(2)}ms
      </div>
      <div>
        DRAW {snap.avgEventMs.toFixed(2)}ms · QS {snap.sphereQuality.toFixed(2)} · DOM {snap.domCosmicNodes}
      </div>
      <div>
        OFF {snap.offscreenCanvases} ({snap.offscreenKB.toFixed(0)}KB)
        {snap.heapMB !== null ? ` · HEAP ${snap.heapMB.toFixed(1)}MB` : ""}
      </div>
    </aside>
  );
}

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
import { getPhenomenon, PHENOMENA, type PhenomenonId } from "../data/phenomena";
import {
  computeSingularityHitboxSize,
  computeSingularitySpec,
  evaluateCaptureInteraction,
  pickWeightedPhenomenon,
  resolvePhenomenonSpawn,
  resolveViewportPixels,
  type InstanceInteractionFlags,
} from "../game/cosmicEventsLogic";
import { DEBUG, getSave } from "../game/save";
import { voyage } from "../game/voyage";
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
import {
  disposeBlackHoleEventAssets,
  prebakeBlackHoleEventAssetsIdle,
  type BlackHoleEventPalette,
} from "../scene/exoticDraw";
import { getDebugContinuous, setDebugDomEvent } from "../scene/perfDebug";
import {
  createDefaultSpecForKind,
  prebakeRareCanvasEventIdle,
  pulseRareCanvasEvent,
  setActiveRareCanvasEvent,
  setRareCanvasEventHover,
  setRareCanvasEventInteractHandler,
} from "../scene/rareEventsManager";
import {
  alignRareWaitOnFocusStart,
  armRareWait,
  computeNextRareEventDelayMs,
  createRareWaitState,
  evaluateSpawnGate,
  markRareEventCompleted,
  pauseRareWaitOnHide,
  resumeRareWaitOnShow,
} from "../scene/rareEventsMath";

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
  lang: Lang;
  onPhenomenonReward?: (
    id: PhenomenonId,
    mode: "sighted" | "captured",
    alreadySighted: boolean
  ) => PhenomenonRewardFeedback | undefined;
}

interface ActiveInteractiveEvent {
  instanceId: number;
  kind: PhenomenonId;
  dur: number;
  startX: number; // %
  startY: number; // %
  dx: number; // %
  dy: number; // %
  widthPx: number;
  heightPx: number;
  palette?: BlackHoleEventPalette;
  preview?: boolean;
}

interface ReticleBurst {
  id: number;
  xPct: number;
  yPct: number;
  rgb: string;
  subtle: boolean;
}

interface DiscoveryBanner {
  id: number;
  phenomenonId: PhenomenonId;
  title: string;
  meta: string;
  rgb: string;
}

const KNOWN_PHENOMENA: ReadonlySet<string> = new Set(PHENOMENA.map((p) => p.id));

const clampPct = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

let nextInstanceId = 1;

function makeSingularityPair(
  reduced: boolean,
  paletteOverride?: BlackHoleEventPalette
): { instance: ActiveInteractiveEvent; canvasEv: ActiveBlackHoleEvent } {
  const id = nextInstanceId++;
  const spec = computeSingularitySpec(reduced, paletteOverride);
  const sizePx = computeSingularityHitboxSize(spec.radiusPx);

  const canvasEv: ActiveBlackHoleEvent = {
    id,
    startAt: performance.now(),
    durMs: spec.durSec * 1000,
    startX: spec.startX,
    startY: spec.startY,
    endX: spec.endX,
    endY: spec.endY,
    radiusPx: spec.radiusPx,
    tilt: spec.tilt,
    palette: spec.palette,
  };

  const instance: ActiveInteractiveEvent = {
    instanceId: id,
    kind: "singularity_lens",
    dur: spec.durSec,
    startX: spec.startX * 100,
    startY: spec.startY * 100,
    dx: (spec.endX - spec.startX) * 100,
    dy: (spec.endY - spec.startY) * 100,
    widthPx: sizePx,
    heightPx: sizePx,
    palette: spec.palette,
  };

  return { instance, canvasEv };
}

/**
 * Unified rare cosmic event lifecycle, calm focus-aware scheduler, and ultra-lightweight
 * accessible transparent hitbox overlay.
 *
 * All heavy visual rendering (bolide dual tails, layered aurora curtains, black hole lensing,
 * 3-vessel parallax freighter convoy, feathered pulsar lighthouse, supernova remnant, eclipse)
 * runs exclusively inside SpaceCanvas's single rAF loop using pre-rendered offscreen sprites
 * with zero per-frame allocations and full disposal on completion.
 *
 * Idle DOM cost: 0 nodes. Active DOM cost: 1 lightweight transparent hitbox button (2 nodes).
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
  lang,
  onPhenomenonReward,
}: Props) {
  const [event, setEvent] = useState<ActiveInteractiveEvent | null>(null);
  const [capturedId, setCapturedId] = useState<number | null>(null);
  const [burst, setBurst] = useState<ReticleBurst | null>(null);
  const [banner, setBanner] = useState<DiscoveryBanner | null>(null);
  const [layerSize, setLayerSize] = useState<{ w: number; h: number }>({ w: 1200, h: 720 });

  const layerRef = useRef<HTMLDivElement>(null);
  const lastKindRef = useRef<PhenomenonId | null>(null);
  const lastEndedAtRef = useRef<number>(-999_999);
  const activeEventRef = useRef<ActiveInteractiveEvent | null>(null);
  const reducedRef = useRef(reduced);
  const ecoSkyRef = useRef(ecoSky);
  const currentDestIdRef = useRef(currentDestId);
  const sectorRef = useRef(sector);
  const dndRef = useRef(dnd);
  const langRef = useRef(lang);
  const warpingRef = useRef(warping);
  const rewardCbRef = useRef(onPhenomenonReward);
  const bannerTimerRef = useRef<number>(0);
  const burstTimerRef = useRef<number>(0);
  const suppressNextClickRef = useRef<boolean>(false);
  const instanceFlagsRef = useRef<InstanceInteractionFlags>({
    id: 0,
    sighted: false,
    captured: false,
    lastPulseAt: 0,
  });

  activeEventRef.current = event;
  reducedRef.current = reduced;
  ecoSkyRef.current = ecoSky;
  currentDestIdRef.current = currentDestId;
  sectorRef.current = sector;
  dndRef.current = dnd;
  langRef.current = lang;
  warpingRef.current = warping;
  rewardCbRef.current = onPhenomenonReward;

  const measureViewport = () => {
    const el = layerRef.current ?? windowRef?.current;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return { w: r.width, h: r.height };
    }
    return {
      w: typeof window !== "undefined" ? window.innerWidth : 1200,
      h: typeof window !== "undefined" ? window.innerHeight : 720,
    };
  };

  useEffect(() => {
    if (!active || warping) {
      setEvent(null);
      setActiveBlackHoleEvent(null);
      disposeBlackHoleEventAssets();
      setActiveRareCanvasEvent(null);
      return;
    }

    let spawnTimer = 0;
    let sightTimer = 0;
    let clearTimer = 0;
    let disposed = false;

    const waitState = createRareWaitState(performance.now());
    let pendingPhenom: PhenomenonId | null = null;
    let prebakeTimer = 0;

    const getDiscoveredIds = () => Object.keys(getSave().phenomena);

    const clearCurrent = () => {
      window.clearTimeout(prebakeTimer);
      window.clearTimeout(sightTimer);
      window.clearTimeout(clearTimer);
      setActiveBlackHoleEvent(null);
      disposeBlackHoleEventAssets();
      setActiveRareCanvasEvent(null);
    };

    const armTimers = (delayMs: number, upcomingPhenom: PhenomenonId) => {
      if (disposed || document.hidden) return;
      window.clearTimeout(spawnTimer);
      window.clearTimeout(prebakeTimer);
      pendingPhenom = upcomingPhenom;

      if (delayMs > 14_000) {
        prebakeTimer = window.setTimeout(() => {
          if (disposed || document.hidden || activeEventRef.current !== null) return;
          const dprNow = Math.min(2, window.devicePixelRatio || 1);
          const ecoNow = Boolean(ecoSkyRef.current);
          if (upcomingPhenom === "singularity_lens") {
            prebakeBlackHoleEventAssetsIdle("gold", ecoNow);
          } else {
            prebakeRareCanvasEventIdle(upcomingPhenom, dprNow, ecoNow);
          }
        }, Math.max(2_000, delayMs - 10_000));
      }

      spawnTimer = window.setTimeout(() => {
        if (disposed) return;
        const now = performance.now();
        const snapNow = voyage.getSnap();
        const remNowSec = snapNow.remainingMs / 1000;
        const elapsedNowSec = Math.max(0, (snapNow.durationMs - snapNow.remainingMs) / 1000);
        const gate = evaluateSpawnGate({
          phase: snapNow.phase,
          remainingSec: remNowSec,
          elapsedSec: elapsedNowSec,
          warping: warpingRef.current,
          hidden: document.hidden,
          hasActiveEvent: activeEventRef.current !== null,
          msSinceLastEnd: now - lastEndedAtRef.current,
          reducedMotion: reducedRef.current,
        });
        if (!gate.allow) {
          scheduleNext(false, gate.deferMs);
          return;
        }

        waitState.armed = false;
        spawnPhenomenon(upcomingPhenom);
      }, delayMs);
    };

    const scheduleNext = (isFirst: boolean, overrideMs?: number) => {
      if (disposed) return;
      const now = performance.now();
      const snap = voyage.getSnap();
      const remSec = snap.remainingMs / 1000;
      const elapsedSec = Math.max(0, (snap.durationMs - snap.remainingMs) / 1000);
      const delay =
        overrideMs ??
        computeNextRareEventDelayMs({
          phase: snap.phase,
          remainingSec: remSec,
          elapsedSec,
          isFirst,
          msSinceLastEvent: Math.max(0, now - waitState.lastEventAtMs),
        });

      const armedDelay = armRareWait(waitState, delay, now);
      const upcomingPhenom: PhenomenonId =
        pendingPhenom ??
        pickWeightedPhenomenon(
          sectorRef.current,
          currentDestIdRef.current,
          lastKindRef.current,
          Math.random,
          getDiscoveredIds()
        );
      pendingPhenom = upcomingPhenom;

      if (document.hidden) {
        pauseRareWaitOnHide(waitState, now);
        window.clearTimeout(spawnTimer);
        window.clearTimeout(prebakeTimer);
        return;
      }

      armTimers(armedDelay, upcomingPhenom);
    };

    const spawnPhenomenon = (
      requestedKind: PhenomenonId,
      opts?: { bhPalette?: BlackHoleEventPalette; fromDebug?: boolean; preview?: boolean }
    ) => {
      if (disposed) return;
      const isPreview = Boolean(opts?.preview);
      const kind = resolvePhenomenonSpawn(
        requestedKind,
        sectorRef.current,
        currentDestIdRef.current,
        lastKindRef.current,
        Math.random,
        getDiscoveredIds()
      );
      if (isPreview) {
        // Pause real scheduler without discarding accumulated wait progress
        pauseRareWaitOnHide(waitState, performance.now());
      } else {
        pendingPhenom = null;
        waitState.armed = false;
      }
      window.clearTimeout(spawnTimer);
      clearCurrent();

      const isReduced = reducedRef.current;
      let inst: ActiveInteractiveEvent;

      if (kind === "singularity_lens") {
        const pair = makeSingularityPair(isReduced, opts?.bhPalette);
        setActiveBlackHoleEvent(pair.canvasEv);
        inst = pair.instance;
      } else {
        const id = nextInstanceId++;
        const spec = createDefaultSpecForKind(id, kind);
        // For debug repeatability, frame cleanly in the unobstructed upper starfield above the docked station
        if (opts?.fromDebug) {
          if (kind === "splitting_bolide") {
            spec.startX = 0.24;
            spec.startY = 0.15;
            spec.endX = 0.78;
            spec.endY = 0.27;
            spec.dir = 1;
          } else if (kind === "aurora_curtain") {
            spec.startX = 0.52;
            spec.startY = 0.21;
            spec.endX = 0.56;
            spec.endY = 0.21;
          } else if (kind === "freighter_convoy") {
            spec.startX = 0.2;
            spec.startY = 0.21;
            spec.endX = 0.8;
            spec.endY = 0.21;
            spec.dir = 1;
          } else if (kind === "resonant_pulsar") {
            spec.startX = 0.56;
            spec.startY = 0.21;
            spec.endX = 0.58;
            spec.endY = 0.2;
          } else if (kind === "supernova_remnant") {
            spec.startX = 0.54;
            spec.startY = 0.22;
            spec.endX = 0.54;
            spec.endY = 0.22;
            spec.scale = 1.06;
          } else if (kind === "eclipse_transit") {
            spec.startX = 0.55;
            spec.startY = 0.22;
            spec.endX = 0.55;
            spec.endY = 0.22;
            spec.scale = 1.06;
          } else if (kind === "meteor_shower") {
            spec.startX = 0.52;
            spec.startY = 0.2;
            spec.endX = 0.52;
            spec.endY = 0.2;
            spec.dir = 1;
          }
        }

        setActiveRareCanvasEvent(spec, {
          nowMs: performance.now(),
          hidden: document.hidden,
          onComplete: (doneId) => {
            if (disposed) return;
            const doneNow = performance.now();
            setEvent((cur) => (cur?.instanceId === doneId ? null : cur));
            if (isPreview) {
              const snap = voyage.getSnap();
              const resumedMs = resumeRareWaitOnShow(waitState, doneNow, snap.phase === "focus");
              if (resumedMs !== null && !document.hidden) {
                const nextKind =
                  pendingPhenom ??
                  pickWeightedPhenomenon(
                    sectorRef.current,
                    currentDestIdRef.current,
                    lastKindRef.current,
                    Math.random,
                    getDiscoveredIds()
                  );
                armTimers(resumedMs, nextKind);
              } else if (!document.hidden) {
                scheduleNext(false);
              }
              return;
            }
            lastEndedAtRef.current = doneNow;
            markRareEventCompleted(waitState, doneNow);
            if (DEBUG && getDebugContinuous()) {
              spawnPhenomenon(kind, opts);
            } else {
              scheduleNext(false);
            }
          },
        });

        const boxW =
          kind === "aurora_curtain"
            ? 280
            : kind === "meteor_shower"
              ? 280
              : kind === "supernova_remnant"
                ? 210
                : kind === "freighter_convoy"
                  ? 196
                  : kind === "eclipse_transit"
                    ? 184
                    : kind === "splitting_bolide"
                      ? 156
                      : 148;
        const boxH =
          kind === "supernova_remnant"
            ? 210
            : kind === "eclipse_transit"
              ? 184
              : kind === "meteor_shower"
                ? 170
                : kind === "aurora_curtain"
                  ? 120
                  : kind === "splitting_bolide"
                    ? 92
                    : kind === "freighter_convoy"
                      ? 82
                      : 148;

        inst = {
          instanceId: id,
          kind,
          dur: spec.durMs / 1000,
          startX: spec.startX * 100,
          startY: spec.startY * 100,
          dx: (spec.endX - spec.startX) * 100,
          dy: (spec.endY - spec.startY) * 100,
          widthPx: boxW,
          heightPx: boxH,
        };
      }

      inst = { ...inst, preview: isPreview };

      // Whisper-quiet single-shot omen chime (no persistent audio nodes, respects mute)
      if (!opts?.fromDebug) {
        audio.phenomenonOmen(inst.kind);
      }

      if (!isPreview) {
        lastKindRef.current = inst.kind;
      }
      instanceFlagsRef.current = {
        id: inst.instanceId,
        sighted: false,
        captured: false,
        lastPulseAt: 0,
      };
      suppressNextClickRef.current = false;
      setLayerSize(measureViewport());
      setCapturedId(null);
      setEvent(inst);

      // Passive sighting credit at ~45% passage while tab is visible (skipped in preview mode)
      if (!isPreview) {
        const sightMs = Math.max(1800, Math.round(inst.dur * 1000 * 0.45));
        sightTimer = window.setTimeout(() => {
          if (disposed) return;
          const f = instanceFlagsRef.current;
          if (f.id !== inst.instanceId || f.captured || f.sighted || document.hidden) return;
          f.sighted = true;
          rewardCbRef.current?.(inst.kind, "sighted", false);
        }, sightMs);
      }

      // Singularity uses its own timeout since it's driven via blackHoleEvent coordinator
      if (inst.kind === "singularity_lens") {
        clearTimer = window.setTimeout(() => {
          if (disposed) return;
          const doneNow = performance.now();
          setEvent((cur) => {
            if (cur?.instanceId === inst.instanceId) {
              setActiveBlackHoleEvent(null);
              disposeBlackHoleEventAssets();
              return null;
            }
            return cur;
          });
          if (isPreview) {
            const snap = voyage.getSnap();
            const resumedMs = resumeRareWaitOnShow(waitState, doneNow, snap.phase === "focus");
            if (resumedMs !== null && !document.hidden) {
              const nextKind =
                pendingPhenom ??
                pickWeightedPhenomenon(
                  sectorRef.current,
                  currentDestIdRef.current,
                  lastKindRef.current,
                  Math.random,
                  getDiscoveredIds()
                );
              armTimers(resumedMs, nextKind);
            } else if (!document.hidden) {
              scheduleNext(false);
            }
            return;
          }
          lastEndedAtRef.current = doneNow;
          markRareEventCompleted(waitState, doneNow);
          if (DEBUG && getDebugContinuous()) {
            spawnPhenomenon(inst.kind, opts);
          } else {
            scheduleNext(false);
          }
        }, Math.ceil(inst.dur * 1000) + 260);
      }
    };

    const onVisibilityChange = () => {
      const visNow = performance.now();
      if (document.hidden) {
        // Freeze countdown without discarding accumulated wait progress
        pauseRareWaitOnHide(waitState, visNow);
        window.clearTimeout(spawnTimer);
        window.clearTimeout(prebakeTimer);
      } else if (!activeEventRef.current && !disposed) {
        const snap = voyage.getSnap();
        const resumedMs = resumeRareWaitOnShow(waitState, visNow, snap.phase === "focus");
        if (resumedMs !== null) {
          const nextKind =
            pendingPhenom ??
            pickWeightedPhenomenon(
              sectorRef.current,
              currentDestIdRef.current,
              lastKindRef.current,
              Math.random,
              getDiscoveredIds()
            );
          armTimers(resumedMs, nextKind);
        } else {
          scheduleNext(false);
        }
      }
    };

    const unsubDepart = voyage.on((ev) => {
      if (ev.type !== "depart") return;
      if (disposed || document.hidden || activeEventRef.current) return;
      const aligned = alignRareWaitOnFocusStart(waitState, performance.now());
      if (aligned.reschedule) {
        const nextKind =
          pendingPhenom ??
          pickWeightedPhenomenon(
            sectorRef.current,
            currentDestIdRef.current,
            lastKindRef.current,
            Math.random,
            getDiscoveredIds()
          );
        armTimers(aligned.nextDelayMs, nextKind);
      }
    });

    const onManualPhenomenon = (e: Event) => {
      const detail = (
        e as CustomEvent<{ id?: PhenomenonId; palette?: BlackHoleEventPalette; preview?: boolean }>
      ).detail;
      const isPreview = Boolean(detail?.preview);
      if (isPreview && activeEventRef.current && !activeEventRef.current.preview) {
        return;
      }
      const requested = resolvePhenomenonSpawn(
        detail?.id,
        sectorRef.current,
        currentDestIdRef.current,
        lastKindRef.current,
        Math.random,
        getDiscoveredIds()
      );
      spawnPhenomenon(requested, { bhPalette: detail?.palette, preview: isPreview });
    };

    const onLegacyBlackHole = (e: Event) => {
      const detail = (e as CustomEvent<{ palette?: BlackHoleEventPalette }>).detail;
      spawnPhenomenon("singularity_lens", { bhPalette: detail?.palette });
    };

    const onDebugEvent = (e: Event) => {
      if (!DEBUG) return;
      const detail = (e as CustomEvent<{ id?: string; palette?: BlackHoleEventPalette }>).detail;
      const id = detail?.id;
      window.clearTimeout(spawnTimer);
      window.clearTimeout(prebakeTimer);
      window.clearTimeout(sightTimer);
      window.clearTimeout(clearTimer);
      setEvent(null);
      setActiveBlackHoleEvent(null);
      disposeBlackHoleEventAssets();
      if (id && KNOWN_PHENOMENA.has(id)) {
        setActiveRareCanvasEvent(null);
        spawnPhenomenon(id as PhenomenonId, { bhPalette: detail?.palette, fromDebug: true });
      } else if (id === "clear" || id === "ambient_meteor" || id === "ambient_far_ship") {
        setActiveRareCanvasEvent(null);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("dsf:spawn-phenomenon", onManualPhenomenon);
    window.addEventListener("dsf:spawn-blackhole", onLegacyBlackHole);
    if (DEBUG) window.addEventListener("dsf:debug-event", onDebugEvent);
    scheduleNext(true);

    return () => {
      disposed = true;
      unsubDepart();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("dsf:spawn-phenomenon", onManualPhenomenon);
      window.removeEventListener("dsf:spawn-blackhole", onLegacyBlackHole);
      if (DEBUG) window.removeEventListener("dsf:debug-event", onDebugEvent);
      window.clearTimeout(spawnTimer);
      window.clearTimeout(prebakeTimer);
      clearCurrent();
    };
  }, [active, warping]);

  useEffect(() => {
    if (!DEBUG) return;
    setDebugDomEvent(event ? event.kind : null);
    return () => setDebugDomEvent(null);
  }, [event?.instanceId, event?.kind]);

  useEffect(
    () => () => {
      window.clearTimeout(bannerTimerRef.current);
      window.clearTimeout(burstTimerRef.current);
      setActiveBlackHoleInteractHandler(null);
      setRareCanvasEventInteractHandler(null);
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

  // Bind Canvas click fallback for both singularity_lens and unified Canvas rare phenomena
  useLayoutEffect(() => {
    if (!event) {
      setActiveBlackHoleInteractHandler(null);
      setRareCanvasEventInteractHandler(null);
      return;
    }
    if (event.kind === "singularity_lens") {
      syncActiveBlackHoleStart(event.instanceId, performance.now());
      setActiveBlackHoleInteractHandler((id, clientX, clientY) => {
        const cur = activeEventRef.current;
        if (cur && cur.kind === "singularity_lens" && cur.instanceId === id) {
          triggerInteractionRef.current(cur, clientX, clientY);
        }
      });
      setRareCanvasEventInteractHandler(null);
    } else {
      setActiveBlackHoleInteractHandler(null);
      setRareCanvasEventInteractHandler((id, clientX, clientY) => {
        const cur = activeEventRef.current;
        if (cur && cur.instanceId === id) {
          triggerInteractionRef.current(cur, clientX, clientY);
        }
      });
    }
    return () => {
      setActiveBlackHoleInteractHandler(null);
      setRareCanvasEventInteractHandler(null);
    };
  }, [event?.instanceId, event?.kind]);

  const spawnReticleBurst = (ev: ActiveInteractiveEvent, clientX: number, clientY: number, subtle: boolean) => {
    const layerRect = layerRef.current?.getBoundingClientRect();
    if (!layerRect || layerRect.width <= 0 || layerRect.height <= 0) return;
    const xPct = clampPct(((clientX - layerRect.left) / layerRect.width) * 100, 6, 94);
    const yPct = clampPct(((clientY - layerRect.top) / layerRect.height) * 100, 8, 90);
    const def = getPhenomenon(ev.kind);
    const bid = nextInstanceId++;
    setBurst({ id: bid, xPct, yPct, rgb: def.auraRgb, subtle });
    window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => {
      setBurst((cur) => (cur?.id === bid ? null : cur));
    }, 780);
  };

  const triggerInteraction = (ev: ActiveInteractiveEvent, clientX: number, clientY: number) => {
    const nowMs = performance.now();
    const f = instanceFlagsRef.current;
    const action = evaluateCaptureInteraction(f, ev.instanceId, nowMs);
    if (action === "ignore") return;

    f.lastPulseAt = nowMs;

    if (action === "resonance") {
      if (ev.kind === "singularity_lens") {
        triggerActiveBlackHolePulse(ev.instanceId, nowMs);
      } else {
        pulseRareCanvasEvent(ev.instanceId, nowMs);
      }
      audio.phenomenonPulse(ev.kind);
      spawnReticleBurst(ev, clientX, clientY, true);
      return;
    }

    const alreadySighted = f.sighted;
    f.captured = true;
    f.sighted = true;
    setCapturedId(ev.instanceId);

    if (ev.kind === "singularity_lens") {
      markActiveBlackHoleCaptured(ev.instanceId, nowMs);
    } else {
      pulseRareCanvasEvent(ev.instanceId, nowMs);
    }

    spawnReticleBurst(ev, clientX, clientY, false);

    if (ev.preview) {
      audio.phenomenonPulse(ev.kind);
      if (!dndRef.current) {
        const def = getPhenomenon(ev.kind);
        const curLang = langRef.current;
        const t = def.text[curLang];
        const meta =
          curLang === "zh"
            ? "仅作预览 · 不计入星露与图鉴"
            : "Preview Only · No Cosmic Dew or seal added";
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
        }, 3200);
      }
      return;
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

  const triggerInteractionRef = useRef(triggerInteraction);
  triggerInteractionRef.current = triggerInteraction;

  const handlePointerDown = (ev: ActiveInteractiveEvent, e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    suppressNextClickRef.current = true;
    triggerInteraction(ev, e.clientX, e.clientY);
  };

  const handleClick = (ev: ActiveInteractiveEvent, e: MouseEvent<HTMLButtonElement>) => {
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

  const handleBlackHolePointerMove = (instanceId: number, e: PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((e.clientX - (rect.left + rect.width * 0.5)) / (rect.width * 0.5)) * 1.15;
    const dy = ((e.clientY - (rect.top + rect.height * 0.5)) / (rect.height * 0.5)) * 1.15;
    setActiveBlackHoleHover(instanceId, true, dx, dy);
  };

  if (!active || warping) return null;

  const isCaptured = event !== null && capturedId === event.instanceId;
  const activeDef = event ? getPhenomenon(event.kind) : null;
  const captureHint = activeDef
    ? lang === "zh"
      ? `${activeDef.text.zh.name} · ${isCaptured ? "再次轻触共鸣" : "轻触捕获奇观"}`
      : `${activeDef.text.en.name} · ${isCaptured ? "Click for harmonic resonance" : "Click to capture phenomenon"}`
    : "";

  return (
    <div ref={layerRef} className="cosmic-events">
      {/* Unified ultra-lightweight transparent hitbox synced to Canvas 2D phenomenon (0 heavy DOM/SVG/screen layers) */}
      {event && activeDef && (
        <button
          key={event.instanceId}
          type="button"
          className={`phenom-hit blackhole-event${
            event.palette ? ` palette-${event.palette}` : ""
          }${isCaptured ? " is-captured" : ""}`}
          aria-label={captureHint}
          onPointerEnter={(e) => {
            if (event.kind === "singularity_lens") {
              handleBlackHolePointerMove(event.instanceId, e);
            } else {
              setRareCanvasEventHover(event.instanceId, true);
            }
          }}
          onPointerMove={(e) => {
            if (event.kind === "singularity_lens") {
              handleBlackHolePointerMove(event.instanceId, e);
            }
          }}
          onPointerLeave={() => {
            if (event.kind === "singularity_lens") {
              setActiveBlackHoleHover(event.instanceId, false);
            } else {
              setRareCanvasEventHover(event.instanceId, false);
            }
          }}
          onPointerCancel={() => {
            if (event.kind === "singularity_lens") {
              setActiveBlackHoleHover(event.instanceId, false);
            } else {
              setRareCanvasEventHover(event.instanceId, false);
            }
          }}
          onPointerDown={(e) => handlePointerDown(event, e)}
          onClick={(e) => handleClick(event, e)}
          style={
            {
              left: `${event.startX}%`,
              top: `${event.startY}%`,
              width: `${event.widthPx}px`,
              height: `${event.heightPx}px`,
              "--bh-dx": `${resolveViewportPixels(event.dx, layerSize.w)}px`,
              "--bh-dy": `${resolveViewportPixels(event.dy, layerSize.h)}px`,
              "--bh-dur": `${event.dur}s`,
            } as CSSProperties
          }
        >
          <span className="phenom-tag blackhole-event-tag" aria-hidden="true">
            {activeDef.text[lang].telemetryTag}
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

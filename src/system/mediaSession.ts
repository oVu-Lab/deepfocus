import { useEffect, useRef } from "react";
import { CHANNELS } from "../data/bodies";
import { getDestination, resolveTargetDestId, type SectorId } from "../data/destinations";
import type { Phase } from "../game/voyage";
import { CHANNEL_TEXT, type Lang } from "../i18n";
import { sysTr } from "./systemI18n";

/**
 * 生成一段极小的 0.5 秒静音单声道 8-bit 8kHz WAV Data URI（纯 0x80 零电平）。
 * 仅用于向浏览器声明活跃的 Media Session，独立于 Web Audio 节点图，
 * 零音频电平影响，无额外网络请求，极低 CPU 开销。
 */
let cachedSilentWavUri: string | null = null;
function getSilentWavDataUri(): string {
  if (cachedSilentWavUri) return cachedSilentWavUri;
  const sampleRate = 8000;
  const numSamples = 32000; // 4 秒循环，减少循环边界回绕开销
  const dataSize = numSamples;
  const buf = new Uint8Array(44 + dataSize);
  const view = new DataView(buf.buffer);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byteRate = sampleRate * 1 * 1
  view.setUint16(32, 1, true); // blockAlign
  view.setUint16(34, 8, true); // bitsPerSample = 8 (unsigned, 128 = silence)
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  buf.fill(128, 44);

  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  cachedSilentWavUri = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedSilentWavUri;
}

const artworkCache = new Map<string, string>();

/** 用轻量 offscreen canvas 生成 256x256 驾驶舱封面图（按目的地与频道缓存，零每帧开销） */
function getArtworkDataUrl(
  destId: string,
  channelName: string,
  destName: string,
  rimRgb: readonly [number, number, number],
  glowRgb: readonly [number, number, number]
): string | null {
  if (typeof document === "undefined") return null;
  const cacheKey = `${destId}|${channelName}|${destName}`;
  const hit = artworkCache.get(cacheKey);
  if (hit) return hit;

  try {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // 深空底色
    const bg = ctx.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, "#05080f");
    bg.addColorStop(1, "#0b111d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // 星球大气柔光
    const halo = ctx.createRadialGradient(64, 56, 9, 64, 56, 54);
    halo.addColorStop(0, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0.34)`);
    halo.addColorStop(0.55, `rgba(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]}, 0.12)`);
    halo.addColorStop(1, "rgba(6, 10, 18, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // 确定性点缀星点
    let seed = 1337;
    for (let i = 0; i < destId.length; i++) seed = (seed * 31 + destId.charCodeAt(i)) >>> 0;
    for (let i = 0; i < 20; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const sx = (seed % 116) + 6;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const sy = (seed % 90) + 6;
      const sr = seed % 3 === 0 ? 1.1 : 0.7;
      ctx.fillStyle = `rgba(226, 236, 248, ${0.25 + (i % 5) * 0.12})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 中心星体与黄铜星轨环
    ctx.strokeStyle = "rgba(216, 178, 127, 0.36)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(64, 56, 31, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0.55)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(64, 56, 24, -Math.PI * 0.72, Math.PI * 0.35);
    ctx.stroke();

    const sphere = ctx.createRadialGradient(57, 49, 3, 64, 56, 18);
    sphere.addColorStop(0, `rgb(${Math.min(255, rimRgb[0] + 55)}, ${Math.min(255, rimRgb[1] + 55)}, ${Math.min(255, rimRgb[2] + 55)})`);
    sphere.addColorStop(0.6, `rgb(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]})`);
    sphere.addColorStop(1, "#090f19");
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(64, 56, 17, 0, Math.PI * 2);
    ctx.fill();

    // 底部舷窗铭牌文字
    ctx.fillStyle = "rgba(232, 214, 184, 0.92)";
    ctx.font = '500 10px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(destName.slice(0, 14), 64, 104);

    ctx.fillStyle = "rgba(154, 174, 194, 0.78)";
    ctx.font = '400 8px "JetBrains Mono", monospace';
    ctx.fillText(channelName.slice(0, 18), 64, 117);

    const url = canvas.toDataURL("image/png");
    if (artworkCache.size > 24) {
      const firstKey = artworkCache.keys().next().value;
      if (firstKey) artworkCache.delete(firstKey);
    }
    artworkCache.set(cacheKey, url);
    return url;
  } catch {
    return null;
  }
}

export interface MediaSessionSyncOpts {
  started: boolean;
  phase: Phase;
  running: boolean;
  muted: boolean;
  channel: number;
  lang: Lang;
  currentDestId: string;
  plannedDestId: string | null;
  unlockedSectors: SectorId[];
  frontierCount: number;
  onPlay: () => void;
  onPause: () => void;
  onNextChannel: () => void;
  onPrevChannel: () => void;
}

/**
 * 零轮询 Media Session 集成：
 * - 设置系统媒体控制栏标题（深空货运）、电台频道与当前/目标目的地、Canvas 封面图；
 * - 注册 play / pause / nexttrack / previoustrack 媒体键回调；
 * - 通过极小静音循环 <audio> 承载会话，确保纯 Web Audio 频道下系统控制栏同样可用，且不影响现有音频电平。
 */
export function useMediaSessionIntegration(opts: MediaSessionSyncOpts) {
  const callbacksRef = useRef({
    onPlay: opts.onPlay,
    onPause: opts.onPause,
    onNextChannel: opts.onNextChannel,
    onPrevChannel: opts.onPrevChannel,
  });
  callbacksRef.current = {
    onPlay: opts.onPlay,
    onPause: opts.onPause,
    onNextChannel: opts.onNextChannel,
    onPrevChannel: opts.onPrevChannel,
  };

  const carrierRef = useRef<HTMLAudioElement | null>(null);
  const lastMetaKeyRef = useRef<string>("");

  // 初始化与释放极小静音承载 <audio> 元素及动作处理器
  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const ms = navigator.mediaSession;
    if (!ms) return;

    const el = document.createElement("audio");
    el.src = getSilentWavDataUri();
    el.loop = true;
    el.preload = "none";
    el.volume = 0.01; // 静音零电平 PCM，非 0 音量避免部分浏览器将其判定为静默忽略
    el.setAttribute("aria-hidden", "true");
    carrierRef.current = el;

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // 部分浏览器不支持特定动作，静默忽略
      }
    };

    safeSetHandler("play", () => callbacksRef.current.onPlay());
    safeSetHandler("pause", () => callbacksRef.current.onPause());
    safeSetHandler("nexttrack", () => callbacksRef.current.onNextChannel());
    safeSetHandler("previoustrack", () => callbacksRef.current.onPrevChannel());

    return () => {
      safeSetHandler("play", null);
      safeSetHandler("pause", null);
      safeSetHandler("nexttrack", null);
      safeSetHandler("previoustrack", null);
      try {
        el.pause();
        el.removeAttribute("src");
        el.load();
      } catch {
        // ignore
      }
      carrierRef.current = null;
      lastMetaKeyRef.current = "";
    };
  }, []);

  // 同步元数据与静音承载播放态（250ms 合并防抖 + 元数据去重，零轮询且不阻塞点击交互帧）
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaSession) return;
    const ms = navigator.mediaSession;
    const st = sysTr(opts.lang);

    const timer = window.setTimeout(() => {
      const chDef = CHANNELS[opts.channel] ?? CHANNELS[0];
      const chName = CHANNEL_TEXT[chDef.id]?.[opts.lang]?.name ?? chDef.id;
      const targetId = resolveTargetDestId(
        opts.currentDestId,
        opts.plannedDestId,
        opts.unlockedSectors,
        opts.frontierCount
      );
      const activeDest = getDestination(opts.phase === "focus" ? targetId : opts.currentDestId);
      const destName = activeDest.text[opts.lang].name;

      const phaseLabel =
        opts.phase === "focus"
          ? opts.running
            ? st.pipPhaseFocus
            : st.pipPhasePaused
          : opts.phase === "rest"
            ? opts.running
              ? st.pipPhaseRest
              : st.pipPhasePaused
            : st.pipPhaseIdle;

      const artist = st.mediaArtist(chName, phaseLabel);
      const album =
        opts.phase === "focus"
          ? st.mediaAlbumEnRoute(destName)
          : st.mediaAlbumDocked(destName);

      const metaKey = `${st.mediaTitle}|${artist}|${album}|${activeDest.id}`;
      if (typeof MediaMetadata !== "undefined" && metaKey !== lastMetaKeyRef.current) {
        lastMetaKeyRef.current = metaKey;
        const artUrl = getArtworkDataUrl(
          activeDest.id,
          chName,
          destName,
          activeDest.atmosphere.rim,
          activeDest.atmosphere.glow
        );
        try {
          ms.metadata = new MediaMetadata({
            title: st.mediaTitle,
            artist,
            album,
            artwork: artUrl ? [{ src: artUrl, sizes: "128x128", type: "image/png" }] : [],
          });
        } catch {
          // ignore
        }
      }

      const shouldPlayCarrier = opts.started && (opts.running || !opts.muted);
      const el = carrierRef.current;
      if (el) {
        if (shouldPlayCarrier) {
          if (el.paused) {
            void el.play().catch(() => {
              // 未获得用户手势前可能被阻止，下次点击启动后再触发
            });
          }
        } else if (!el.paused) {
          el.pause();
        }
      }

      try {
        ms.playbackState = opts.running ? "playing" : opts.started && !opts.muted ? "playing" : "paused";
      } catch {
        // ignore
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    opts.started,
    opts.phase,
    opts.running,
    opts.muted,
    opts.channel,
    opts.lang,
    opts.currentDestId,
    opts.plannedDestId,
    opts.unlockedSectors,
    opts.frontierCount,
  ]);
}

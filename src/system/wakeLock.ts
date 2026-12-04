import { useEffect, useRef, useState } from "react";

export type WakeLockStatus = "unsupported" | "inactive" | "active" | "denied";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: "release", listener: () => void) => void;
  removeEventListener: (type: "release", listener: () => void) => void;
}

type NavigatorWithWakeLock = Omit<Navigator, "wakeLock"> & {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
};

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "wakeLock" in navigator &&
    typeof (navigator as NavigatorWithWakeLock).wakeLock?.request === "function"
  );
}

/**
 * 零轮询 Screen Wake Lock Hook：
 * - 计时进行中且开关开启时申请常亮；
 * - 暂停、结束、关闭开关或组件卸载时立即释放；
 * - 页面隐藏后重新可见时自动重新申请；
 * - 不支持或被系统/沙盒拒绝时静默降级，永不抛异常。
 */
export function useScreenWakeLock(enabled: boolean, running: boolean): WakeLockStatus {
  const supported = isWakeLockSupported();
  const [status, setStatus] = useState<WakeLockStatus>(() =>
    supported ? "inactive" : "unsupported"
  );
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const activeWantedRef = useRef(false);

  useEffect(() => {
    if (!supported) {
      setStatus("unsupported");
      return;
    }

    const wanted = enabled && running;
    activeWantedRef.current = wanted;
    let cancelled = false;

    const releaseLock = async () => {
      const cur = sentinelRef.current;
      sentinelRef.current = null;
      if (cur && !cur.released) {
        try {
          await cur.release();
        } catch {
          // 静默忽略释放异常
        }
      }
      if (!cancelled) setStatus("inactive");
    };

    const requestLock = async () => {
      if (cancelled || !activeWantedRef.current || document.hidden) return;
      if (sentinelRef.current && !sentinelRef.current.released) {
        setStatus("active");
        return;
      }
      try {
        const wl = (navigator as NavigatorWithWakeLock).wakeLock;
        if (!wl) {
          if (!cancelled) setStatus("unsupported");
          return;
        }
        const sentinel = await wl.request("screen");
        if (cancelled || !activeWantedRef.current) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        const onRelease = () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
          if (!cancelled) {
            setStatus(document.hidden ? "inactive" : "inactive");
          }
        };
        sentinel.addEventListener("release", onRelease);
        setStatus("active");
      } catch {
        // 省电模式、沙盒 iframe 或权限策略拒绝时静默降级
        if (!cancelled) setStatus("denied");
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        void releaseLock();
      } else if (activeWantedRef.current) {
        void requestLock();
      }
    };

    if (wanted) {
      void requestLock();
      document.addEventListener("visibilitychange", onVisibilityChange);
    } else {
      void releaseLock();
    }

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      const cur = sentinelRef.current;
      sentinelRef.current = null;
      if (cur && !cur.released) {
        void cur.release().catch(() => {});
      }
    };
  }, [supported, enabled, running]);

  return status;
}

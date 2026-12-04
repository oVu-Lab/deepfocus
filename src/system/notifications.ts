import type { Lang } from "../i18n";
import { sysTr } from "./systemI18n";

export type NotificationState = "unsupported" | "default" | "granted" | "denied";

export function getNotificationState(): NotificationState {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  const p = Notification.permission;
  if (p === "granted" || p === "denied" || p === "default") return p;
  return "default";
}

/** 仅在用户显式点击开关时调用，申请系统通知权限 */
export async function requestGentleNotificationPermission(): Promise<NotificationState> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  try {
    const res = await Notification.requestPermission();
    return res === "granted" || res === "denied" ? res : "default";
  } catch {
    return "denied";
  }
}

/**
 * 仅在页面处于后台、开关开启且权限已明确授予时，发送一条轻柔静音的系统通知。
 * 绝不报错、不打断主流程。
 */
export function sendGentleBackgroundNotice(opts: {
  enabled: boolean;
  kind: "arrive" | "restEnd";
  lang: Lang;
  destName: string;
  isNew?: boolean;
}) {
  if (!opts.enabled) return;
  if (typeof document === "undefined" || !document.hidden) return;
  if (getNotificationState() !== "granted") return;

  const st = sysTr(opts.lang);
  const title = opts.kind === "arrive" ? st.notifFocusDoneTitle : st.notifRestDoneTitle;
  const body =
    opts.kind === "arrive"
      ? st.notifFocusDoneBody(opts.destName, Boolean(opts.isNew))
      : st.notifRestDoneBody(opts.destName);

  try {
    const notice = new Notification(title, {
      body,
      silent: true,
      tag: "deep-space-freight-voyage",
    });
    notice.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      notice.close();
    };
    window.setTimeout(() => {
      try {
        notice.close();
      } catch {
        // ignore
      }
    }, 8000);
  } catch {
    // 某些移动/沙盒环境禁止 new Notification，静默降级
  }
}

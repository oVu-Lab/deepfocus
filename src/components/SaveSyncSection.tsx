import { useRef, useState, type ChangeEvent } from "react";
import { fmtLyLocalized } from "../data/destinations";
import {
  confirmImportSave,
  exportSaveJson,
  previewImportSave,
  restoreBackup,
  updateSave,
  useSave,
  useStorageMeta,
  type SaveBackupEntry,
  type SaveSummary,
} from "../game/save";
import { fmtDurationLocalized, fmtKmLocalized, type Lang } from "../i18n";
import {
  getNotificationState,
  requestGentleNotificationPermission,
  type NotificationState,
} from "../system/notifications";
import { sysTr } from "../system/systemI18n";
import type { WakeLockStatus } from "../system/wakeLock";
import type { MiniWindowMode } from "./MiniPipWindow";

const sectionTitle =
  "mb-2 mt-5 flex items-center justify-between gap-2 font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#82909d]";

function fmtBackupTime(ts: number, lang: Lang): string {
  try {
    return new Date(ts).toLocaleString(lang === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function fmtSummaryDistance(summary: SaveSummary, lang: Lang): string {
  if (summary.totalLy > 0) return fmtLyLocalized(summary.totalLy, lang);
  return fmtKmLocalized(summary.totalKm, lang);
}

function triggerDownload(filename: string, content: string): boolean {
  try {
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function SaveSyncSection({
  wakeLockStatus,
  miniMode,
  onToggleMini,
  onWhisper,
}: {
  wakeLockStatus: WakeLockStatus;
  miniMode: MiniWindowMode;
  onToggleMini: () => void;
  onWhisper?: (text: string) => void;
}) {
  const s = useSave((x) => x);
  const meta = useStorageMeta();
  const lang = s.lang;
  const st = sysTr(lang);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationState>(getNotificationState);
  const [readingImport, setReadingImport] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    raw: string;
    summary: SaveSummary;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const handleToggleNotification = async () => {
    if (s.notificationsEnabled) {
      updateSave({ notificationsEnabled: false });
      return;
    }
    const perm = await requestGentleNotificationPermission();
    setNotifPerm(perm);
    if (perm === "granted") {
      updateSave({ notificationsEnabled: true });
    } else {
      updateSave({ notificationsEnabled: false });
    }
  };

  const handleExport = () => {
    const json = exportSaveJson();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const ok = triggerDownload(`deep-space-freight-save-${dateStamp}.json`, json);
    setFeedback(ok ? { kind: "ok", text: st.exportDone } : { kind: "err", text: st.exportFailed });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFeedback(null);
    setPendingImport(null);
    setReadingImport(true);
    try {
      const raw = await file.text();
      const preview = previewImportSave(raw);
      if (!preview.ok) {
        const errMap = {
          empty: st.importErrEmpty,
          too_large: st.importErrTooLarge,
          invalid_json: st.importErrJson,
          invalid_structure: st.importErrStructure,
        } as const;
        setFeedback({ kind: "err", text: errMap[preview.error] });
      } else {
        setPendingImport({ raw, summary: preview.summary });
      }
    } catch {
      setFeedback({ kind: "err", text: st.importErrJson });
    } finally {
      setReadingImport(false);
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const res = confirmImportSave(pendingImport.raw);
    setPendingImport(null);
    if (res.ok) {
      setFeedback({ kind: "ok", text: st.importSuccess });
      onWhisper?.(st.importSuccess);
    } else {
      setFeedback({ kind: "err", text: st.importErrStructure });
    }
  };

  const handleRestore = (entry: SaveBackupEntry) => {
    const res = restoreBackup(entry.id);
    setConfirmRestoreId(null);
    if (res.ok) {
      setFeedback({ kind: "ok", text: st.backupRestoredMsg });
      onWhisper?.(st.backupRestoredMsg);
    } else {
      setFeedback({ kind: "err", text: st.backupRestoreCorruptMsg });
    }
  };

  const handleDownloadRaw = (entry: SaveBackupEntry) => {
    triggerDownload(`deep-space-freight-backup-${entry.id}.json`, entry.raw);
  };

  const reasonLabel = (reason: SaveBackupEntry["reason"]) =>
    reason === "corrupted"
      ? st.backupReasonCorrupted
      : reason === "pre_import"
        ? st.backupReasonPreImport
        : st.backupReasonManual;

  const storageLabel =
    meta.status === "persistent"
      ? st.storageStatusPersistent
      : meta.status === "quota_warning"
        ? st.storageStatusQuota
        : st.storageStatusMemory;

  const wakeHint =
    wakeLockStatus === "unsupported"
      ? st.wakeLockUnsupported
      : wakeLockStatus === "denied"
        ? st.wakeLockDenied
        : wakeLockStatus === "active"
          ? st.wakeLockActive
          : null;

  const notifHint =
    notifPerm === "unsupported"
      ? st.notifUnsupported
      : notifPerm === "denied"
        ? st.notifDenied
        : notifPerm === "granted" && s.notificationsEnabled
          ? st.notifGranted
          : null;

  return (
    <>
      {/* 系统集成与悬浮迷你窗 */}
      <div className={sectionTitle}>
        <span>{st.systemSectionTitle}</span>
      </div>

      <div className="space-y-2 rounded-[8px] border border-white/[0.06] bg-[#090d14]/65 p-3">
        <button
          type="button"
          onClick={onToggleMini}
          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[6px] border border-[#d8b27f]/35 bg-[#d8b27f]/10 px-3 py-2 text-[12px] font-medium text-[#ebd4ad] transition hover:bg-[#d8b27f]/18 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
        >
          <span className="flex items-center gap-2">
            <svg
              viewBox="0 0 20 20"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
              <rect x="10" y="9.5" width="5.5" height="4.5" rx="1" fill="currentColor" fillOpacity="0.25" />
            </svg>
            <span>{miniMode === "closed" ? st.pipOpenBtn : st.pipCloseBtn}</span>
          </span>
          <span className="font-mono-tech text-[10px] text-[#9eb0c0]">
            {miniMode === "pip"
              ? st.pipModeDoc
              : miniMode === "floating"
                ? st.pipModeFloat
                : "PiP"}
          </span>
        </button>

        {/* Screen Wake Lock 开关 */}
        <button
          type="button"
          role="switch"
          aria-checked={s.wakeLockEnabled}
          onClick={() => updateSave({ wakeLockEnabled: !s.wakeLockEnabled })}
          className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-[6px] px-1 py-1.5 text-left transition hover:bg-white/[0.025] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
        >
          <span className="min-w-0">
            <span className="block text-[12.5px] text-[#b8c3ce]">{st.wakeLockLabel}</span>
            <span className="block text-[11px] leading-snug text-[#6b7986]">{st.wakeLockDesc}</span>
            {wakeHint && (
              <span className="mt-0.5 block font-mono-tech text-[10px] text-[#9eb4c8]">
                {wakeHint}
              </span>
            )}
          </span>
          <span
            className={`relative h-5 w-9 shrink-0 rounded-[4px] border transition ${
              s.wakeLockEnabled
                ? "border-[#d8b27f]/45 bg-[#d8b27f]/22"
                : "border-white/12 bg-white/[0.04]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-3.5 w-3.5 rounded-[2px] transition-all ${
                s.wakeLockEnabled ? "left-[18px] bg-[#f0d6a8]" : "left-0.5 bg-[#6f7d89]"
              }`}
            />
          </span>
        </button>

        {/* Notification API 温柔后台提醒开关 */}
        <button
          type="button"
          role="switch"
          aria-checked={s.notificationsEnabled && notifPerm === "granted"}
          disabled={notifPerm === "unsupported"}
          onClick={handleToggleNotification}
          className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-[6px] px-1 py-1.5 text-left transition hover:bg-white/[0.025] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
        >
          <span className="min-w-0">
            <span className="block text-[12.5px] text-[#b8c3ce]">{st.notifLabel}</span>
            <span className="block text-[11px] leading-snug text-[#6b7986]">{st.notifDesc}</span>
            {notifHint && (
              <span className="mt-0.5 block font-mono-tech text-[10px] text-[#9eb4c8]">
                {notifHint}
              </span>
            )}
          </span>
          <span
            className={`relative h-5 w-9 shrink-0 rounded-[4px] border transition ${
              s.notificationsEnabled && notifPerm === "granted"
                ? "border-[#d8b27f]/45 bg-[#d8b27f]/22"
                : "border-white/12 bg-white/[0.04]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-3.5 w-3.5 rounded-[2px] transition-all ${
                s.notificationsEnabled && notifPerm === "granted"
                  ? "left-[18px] bg-[#f0d6a8]"
                  : "left-0.5 bg-[#6f7d89]"
              }`}
            />
          </span>
        </button>
      </div>

      {/* 存档与同步分区 */}
      <div className={sectionTitle}>
        <span>{st.storageSectionTitle}</span>
        <span className="tabular-nums text-[#6d7c8a]">{st.storageSchemaTag(meta.schemaVersion)}</span>
      </div>

      <div
        data-testid="save-sync-section"
        className="space-y-3 rounded-[8px] border border-white/[0.06] bg-[#090d14]/70 p-3"
      >
        {/* 存储状态指示（文本 + 语义符号，不只靠颜色） */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-2.5 text-[11.5px]">
          <span className="text-[#7c8b98]">{st.storageStatusLabel}</span>
          <span
            data-testid="storage-status-text"
            className={`font-mono-tech text-[11px] ${
              meta.status === "persistent"
                ? "text-[#9cd4c8]"
                : "text-[#e5c28a]"
            }`}
          >
            {meta.status === "persistent" ? "● " : "▲ "}
            {storageLabel}
          </span>
        </div>

        {/* 导出与导入操作按钮 */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="export-save-btn"
            onClick={handleExport}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[6px] border border-white/[0.11] bg-white/[0.025] px-2.5 text-[12px] text-[#cfd8e2] transition hover:border-[#d8b27f]/40 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 2.5v7.5M5 7l3 3 3-3M3 12.5h10" />
            </svg>
            <span className="truncate">{st.exportBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={readingImport}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[6px] border border-[#d8b27f]/35 bg-[#d8b27f]/10 px-2.5 text-[12px] text-[#edd5ab] transition hover:bg-[#d8b27f]/18 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 10V2.5M5 5.5L8 2.5l3 3M3 12.5h10" />
            </svg>
            <span className="truncate">{readingImport ? st.importReading : st.importBtn}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            aria-label={st.importBtn}
            className="sr-only"
            data-testid="save-import-input"
          />
        </div>

        {/* 反馈文案（加载 / 成功 / 错误） */}
        {feedback && (
          <p
            role="status"
            data-testid="save-sync-feedback"
            className={`m-0 rounded-[6px] border px-2.5 py-2 text-[11.5px] leading-relaxed ${
              feedback.kind === "ok"
                ? "border-[#8fd2cc]/30 bg-[#8fd2cc]/10 text-[#c9ede9]"
                : "border-[#d8b27f]/35 bg-[#d8b27f]/10 text-[#edd4ab]"
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* 导入前校验摘要预览卡片 */}
        {pendingImport && (
          <div
            data-testid="import-preview-card"
            className="space-y-2.5 rounded-[7px] border border-[#d8b27f]/35 bg-[#0b111b]/95 p-3"
          >
            <div className="text-[12px] font-medium text-[#edd4ab]">{st.importPreviewTitle}</div>
            <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px] tabular-nums">
              <div className="rounded-[5px] border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="font-sans text-[10px] text-[#788896]">{st.importPreviewDistance}</div>
                <div className="mt-0.5 text-[#dce5ee]">
                  {fmtSummaryDistance(pendingImport.summary, lang)}
                </div>
              </div>
              <div className="rounded-[5px] border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="font-sans text-[10px] text-[#788896]">{st.importPreviewUnlocked}</div>
                <div className="mt-0.5 text-[#dce5ee]">{pendingImport.summary.unlockedCount}</div>
              </div>
              <div className="rounded-[5px] border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="font-sans text-[10px] text-[#788896]">{st.importPreviewFocus}</div>
                <div className="mt-0.5 text-[#dce5ee]">
                  {fmtDurationLocalized(pendingImport.summary.totalFocusSec, lang)}
                </div>
              </div>
              <div className="rounded-[5px] border border-white/[0.06] bg-black/25 px-2 py-1.5">
                <div className="font-sans text-[10px] text-[#788896]">{st.importPreviewLegs}</div>
                <div className="mt-0.5 text-[#dce5ee]">{pendingImport.summary.sessions}</div>
              </div>
            </div>
            <p className="m-0 text-[11px] leading-snug text-[#8393a3]">{st.importPreviewHint}</p>
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="import-confirm-btn"
                onClick={handleConfirmImport}
                className="flex min-h-[40px] flex-1 items-center justify-center rounded-[6px] border border-[#d8b27f]/55 bg-[#d8b27f]/18 px-3 text-[12px] font-medium text-[#f4dfba] transition hover:bg-[#d8b27f]/28 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/80"
              >
                {st.importConfirmBtn}
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="flex min-h-[40px] items-center justify-center rounded-[6px] border border-white/12 bg-white/[0.03] px-3 text-[12px] text-[#9aa8b6] transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
              >
                {st.importCancelBtn}
              </button>
            </div>
          </div>
        )}

        {/* 最近 3 份自动备份列表 */}
        <div className="border-t border-white/[0.05] pt-2.5">
          <div className="mb-2 flex items-center justify-between text-[11px] text-[#8393a3]">
            <span>{st.backupsTitle}</span>
            <span className="font-mono-tech tabular-nums text-[#677684]">{meta.backups.length} / 3</span>
          </div>

          {meta.backups.length === 0 ? (
            <p className="m-0 text-[11px] leading-relaxed text-[#647381]">{st.backupsEmpty}</p>
          ) : (
            <ul data-testid="save-backup-list" className="m-0 list-none space-y-2 p-0">
              {meta.backups.map((entry) => {
                const isConfirming = confirmRestoreId === entry.id;
                return (
                  <li
                    key={entry.id}
                    className="rounded-[6px] border border-white/[0.07] bg-black/25 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#d5c19e]">{reasonLabel(entry.reason)}</span>
                      <span className="font-mono-tech text-[10px] tabular-nums text-[#6e7e8c]">
                        {fmtBackupTime(entry.createdAt, lang)}
                      </span>
                    </div>

                    {entry.summary ? (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tech text-[10px] tabular-nums text-[#8898a7]">
                        <span>{fmtSummaryDistance(entry.summary, lang)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {entry.summary.unlockedCount} {lang === "zh" ? "处天体" : "worlds"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{fmtDurationLocalized(entry.summary.totalFocusSec, lang)}</span>
                      </div>
                    ) : (
                      <div className="mt-1 text-[10.5px] text-[#7a8997]">{st.backupUnparseable}</div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {entry.summary &&
                        (isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRestore(entry)}
                              className="min-h-[40px] rounded-[5px] border border-[#d8b27f]/55 bg-[#d8b27f]/20 px-2.5 text-[11px] font-medium text-[#f5e1be] transition hover:bg-[#d8b27f]/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/75"
                            >
                              {st.backupRestoreConfirm}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(null)}
                              className="min-h-[40px] rounded-[5px] border border-white/10 px-2.5 text-[11px] text-[#8d9dab] transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60"
                            >
                              {st.backupRestoreCancel}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(entry.id)}
                            className="min-h-[40px] rounded-[5px] border border-[#d8b27f]/35 bg-[#d8b27f]/10 px-2.5 text-[11px] text-[#ebd4ad] transition hover:bg-[#d8b27f]/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
                          >
                            {st.backupRestoreBtn}
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => handleDownloadRaw(entry)}
                        className="min-h-[40px] rounded-[5px] border border-white/[0.1] bg-white/[0.02] px-2.5 text-[11px] text-[#97a5b3] transition hover:border-white/20 hover:text-[#dce5ee] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
                      >
                        {st.backupDownloadRaw}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

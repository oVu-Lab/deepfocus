# 过夜自主任务报告：存档健壮性 & 悬浮迷你窗与系统级集成

> 生成时间：2026-12-04  
> 项目：深空货运（Deep Space Freight）  
> 约束遵循：先审计再动手、已有的不重做、零新增外部依赖、向后兼容既有存档字段、零额外 GPU/CPU 负担、温和无责备文案、随时可运行。

---

## 一、第 0 步审计清单（已有 / 部分有 / 没有）

动手前对 `src/game/save.ts`、`src/game/voyage.ts`、`src/components/Hud.tsx`、`src/components/Panels.tsx`、`src/components/PhaseChronometer.tsx`、`src/App.tsx`、`src/audio/engine.ts` 与 `src/index.css` 进行了全量审计，结果如下：

| 领域 | 能力项 | 审计状态 | 审计发现与处理策略 |
| --- | --- | --- | --- |
| **存档健壮性** | 基础版本字段 `v` 与基础字段钳制 | **已有** | `save.ts` 已有 `v: 1`、`num()` 钳制以及 `dailyPlans` / `focusHistory` / `takeaways` / `phenomena` / `starlightAura` 清洗函数；**保留其字段语义，完全向后兼容**。 |
| **存档健壮性** | 版本化迁移链（`v0 → v1 → v2`） | **部分有** | 原逻辑仅做内联 `currentDestId` / 星域兼容推导，无显式迁移链；**补齐**为独立纯模块 `src/game/saveSchema.ts`，支持 `v0 → v1 → v2` 无损升级与新字段安全默认值。 |
| **存档健壮性** | 损坏校验、备份与温和自愈提示 | **部分有** | 原 `load()` 在 JSON 解析失败时静默重置为默认存档，既不备份原始字符串也不提示用户；`todos` / `unlockedAt` 也缺少长度上限和严格校验；**补齐**全字段校验/上限截断、最近 3 份自动备份环形缓冲区（`deep-space-freight:v1:backups`）与温和恢复横幅。 |
| **存档健壮性** | `localStorage` 不可用降级 | **部分有** | 原代码仅用 `try/catch` 吞异常，没有启动探测、内存模式状态和界面角标；**补齐** `probeLocalStorage()` 自动降级为内存存档，并在顶栏显示克制的“本次进度无法保存”小角标。 |
| **存档健壮性** | 写入防抖、离页落盘与失败重试 | **部分有** | 原代码已有 `pagehide` / `visibilitychange` 落盘，但采用 700ms 前缘节流且离页无条件覆写、无重试与配额降级；**补齐**为 500ms 防抖（`maxWait = 2000ms`）+ `dirty` 脏标记（无修改不覆写）+ 配额满自动精简旧备份重试 + 再次失败降级内存模式。 |
| **存档健壮性** | 多标签页同步与计时冲突提示 | **没有** | 全库无 `BroadcastChannel` 与 `storage` 事件监听；**新增**双通道跨标签页同步（时间戳防旧快照覆盖）与另一标签页正在计时时的温和提示条。 |
| **存档健壮性** | 导出 JSON / 导入校验预览 / 备份恢复 | **没有** | 设置面板无存档导出、导入和备份管理；**新增**至日志/设置抽屉底部“存档与同步”分区（含摘要预览、确认前自动备份、最近 3 份一键恢复与原始数据下载）。 |
| **存档健壮性** | 防御式模糊测试脚本 | **没有** | `scripts/` 下无存档损坏模糊测试；**新增** `scripts/fuzz-save-recovery.ts`（318 组异常/随机损坏/超限/旧版本用例）与 `src/game/saveSchema.test.ts`（7 组单元测试）。 |
| **悬浮迷你窗** | 页内小型计时器 | **已有** | `src/components/PhaseChronometer.tsx` 已有精致的黄铜桌台计时器；**严守原则，完全不改动**。 |
| **悬浮迷你窗** | Document Picture-in-Picture 迷你窗及降级 | **没有** | 全库无 `documentPictureInPicture` 调用；**新增** `src/components/MiniPipWindow.tsx`（344×274 紧凑驾驶舱仪表、React Portal 共享同一 store、样式表完整复制、不支持或沙盒拒绝时自动降级为页内可拖动悬浮仪表）。 |
| **系统级集成** | Screen Wake Lock（屏幕常亮） | **没有** | 全库无 `navigator.wakeLock`；**新增** `src/system/wakeLock.ts`（零轮询、计时中申请、暂停/结束/切出释放、恢复可见重申、设置开关）。 |
| **系统级集成** | Media Session（媒体键与系统控制栏） | **没有** | 全库无 `navigator.mediaSession`；**新增** `src/system/mediaSession.ts`（标题/频道/目的地/128×128 Canvas 封面、`play/pause/nexttrack/previoustrack` 回调、4 秒极小零电平静音 WAV Data URI `<audio>` 独立承载，不影响 Web Audio 电平）。 |
| **系统级集成** | 后台温柔系统通知（Notification API） | **没有** | 全库无 `Notification` 调用；**新增** `src/system/notifications.ts`（默认关闭、用户主动授权后仅在 `document.hidden` 时于抵达/休整结束发送无声 `silent: true` 温和通知）。 |

---

## 二、每项功能的实现要点

### 任务一：存档健壮性

1. **版本化 Schema 与迁移链（`src/game/saveSchema.ts`）**
   - `CURRENT_SAVE_VERSION = 2`，提供 `MIGRATIONS` 迁移表（`0 → 1 → 2`）与 `runMigrationChain()`。
   - 新增字段 `wakeLockEnabled`（默认 `true`）、`notificationsEnabled`（默认 `false`）、`updatedAt`（默认 `0`），所有旧版 v0/v1 存档均可无损升级，已有字段含义完全保持不变。
2. **严格逐字段校验、上限截断与损坏自愈（`src/game/saveSchema.ts` + `src/game/save.ts`）**
   - `sanitizeSaveObject()` 对数值执行 `Number.isFinite` + 范围钳制，对 `lang`/`starChartMode`/`unlockedSectors`/`currentDestId`/`plannedDestId` 执行白名单回退，对 `todos`（上限 200）、`takeaways`（上限 200）、`unlockedAt`、`dailyPlans`、`focusHistory`、`phenomena` 做结构校验与容量保护，单份原始存档上限 `512 KB`。
   - 启动加载发现 JSON 损坏或根结构非法时，先将原始字符串写入独立键 `deep-space-freight:v1:backups`（环形保留最近 3 份），再用干净默认存档安全覆写，并通过温和浮条提示“存档已自动恢复，旧数据已备份，可在设置里找回”。
3. **存储不可用自动降级（`src/game/save.ts` + `src/App.tsx`）**
   - 启动时通过 `probeLocalStorage()` 写入/读取/删除探针键；若浏览器隐私模式、沙盒 iframe 或配额异常抛错，自动切换为 `memory_fallback`，不阻断任何功能，并在顶栏显示 `本次进度无法保存` / `Progress won't be saved` 小角标（按钮点击区 ≥ 40px，点击直达设置查看）。
4. **防抖写入、脏标记落盘与失败重试（`src/game/save.ts`）**
   - `updateSave` 合并高频写入（防抖 `500ms`，最长等待 `2000ms`）；仅在 `dirty === true` 时由 `visibilitychange`（切入后台）和 `pagehide` 立刻落盘，避免空闲标签页关闭时用旧内存覆写磁盘。
   - 写入遇 `QuotaExceededError` 时自动裁掉最旧备份并立即重试；普通失败延迟 `1200ms` 重试一次，再次失败静默降级至内存模式。
5. **多标签页同步与计时感知（`src/game/save.ts` + `src/App.tsx`）**
   - 主通道使用 `BroadcastChannel`，降级通道使用 `window.addEventListener("storage")`；采用 `updatedAt` 时间戳防止旧快照倒灌。
   - `App.tsx` 在 `running`/`phase` 变化时广播 `timer_state`（零轮询），新标签页启动时发送一次轻量 `timer_probe`；检测到另一标签页正在计时时展示温和提示条，可随时关闭。
6. **导出 / 导入与备份管理 UI（`src/components/SaveSyncSection.tsx` + `src/components/Panels.tsx`）**
   - 在日志/设置抽屉新增“存档与同步”分区，严格沿用现有深色玻璃面板、黄铜细边、等宽数字与温和中文/英文文案，所有可点击控件高度 ≥ 40px、键盘焦点清晰、具完整 `aria` 属性。
   - 导出生成标准带版本与时间戳的 JSON 文件；导入先校验并渲染摘要卡片（已航行里程、已解锁天体、专注总时长、完成航段），确认覆盖前自动备份当前存档；备份区展示最近 3 份，支持二次确认一键恢复及原始数据下载（损坏备份可下载排查而不破坏当前存档）。
7. **防御式测试（`scripts/fuzz-save-recovery.ts` + `src/game/saveSchema.test.ts`）**
   - 覆盖空串、空白、半截 JSON、非对象根节点、错误字段类型、NaN/Infinity/极大值/负数、超大数组（5000 条待办）、超长文本、原型污染键（`__proto__`）、v0/v1 旧版本结构以及 240 组确定性随机变异载荷。

### 任务二：悬浮迷你窗 + 系统级集成

1. **Document Picture-in-Picture 迷你窗（`src/components/MiniPipWindow.tsx` + `src/components/Hud.tsx`）**
   - 顶栏与设置区提供“弹出迷你窗”用户手势触发按钮；支持时调用 `documentPictureInPicture.requestWindow({ width: 344, height: 274 })`，复制主页面全部样式表与星球色相 CSS 变量（`--planet-rim` / `--planet-glow` / `--planet-accent`），通过 React `createPortal` 渲染并与主页面共享 `useVoyage` 与 `useSave`。
   - 视觉采用驾驶舱紧凑仪表：深色渐变底、SVG 环形进度计时器（仅动画 `opacity` 的低功耗缓慢呼吸光晕，零 SVG 重栅格化）、阶段切换 500ms `cubic-bezier(0.37, 0, 0.63, 1)`（easeInOutSine）平滑过渡、等宽计时数字、今日待办前 3 项（稳定排序，勾选触发轻微星点光环反馈）、开始/暂停与跳过休息按钮（全部 ≥ 40px 触控区）。
   - 不支持 Document PiP（如非 Chromium）或沙盒 iframe 拒绝权限时，自动无缝降级为页内可拖动悬浮驾驶舱仪表，并显示一条温和轻语提示；关闭或主页面卸载时彻底清理所有监听器与定时器。
2. **Screen Wake Lock（`src/system/wakeLock.ts`）**
   - 计时进行中且开关开启时请求屏幕常亮；暂停、结束、关闭开关或卸载时立刻释放；页面隐藏后恢复可见时自动重新申请；不支持或被系统策略/省电模式拒绝时静默降级并在设置中显示温和状态说明；零轮询。
3. **Media Session（`src/system/mediaSession.ts`）**
   - 注册标题“深空货运”/“Deep Space Freight”、艺术家（当前电台频道 + 航行阶段）、专辑（航向/停泊目的地）以及缓存的 128×128 Canvas 程序化封面图（按目的地与频道缓存，零每帧开销）。
   - 注册 `play` / `pause` / `nexttrack` / `previoustrack` 动作处理器（切换专注启停与电台频道）。
   - 使用一段独立于 Web Audio 图之外的 4 秒 8kHz 8-bit 单声道全零电平（`0x80`）静音 WAV Data URI `<audio>` 承载媒体会话，采用 250ms 防抖与元数据键去重，对现有音频电平零影响且无感知 CPU 开销。
4. **后台温柔通知（`src/system/notifications.ts` + `src/App.tsx`）**
   - 设置中默认关闭；用户显式开启时才调用 `Notification.requestPermission()`。
   - 仅当开关开启、权限为 `granted` 且 `document.hidden === true` 时，在专注抵达（`arrive`）或靠港休整结束（`restEnd`）发送 `silent: true` 的温和通知，8 秒后自动收起，点击可聚焦窗口。

---

## 三、自主决策与理由（保守与低功耗原则）

1. **独立新增 `src/system/systemI18n.ts`，不改动 1059 行的 `src/i18n.ts` 与 3298 行的 `src/index.css`**
   - 理由：当前无 git，用户需要整体替换改动文件；把新增文案与 PiP 局部关键帧封装在新模块中，既大幅缩小替换面、零回归风险，又确保 Document PiP 弹出窗口自带全部呼吸动效样式不会丢失。
2. **保留 `PhaseChronometer.tsx` 原样不动**
   - 理由：审计确认其已是完整且做工精致的桌台计时器，严格遵守“已有的绝不重做、不改动”。
3. **后台通知默认关闭，屏幕常亮默认开启但静默降级**
   - 理由：首次打开不主动弹浏览器通知权限框（最保守、零打扰）；Screen Wake Lock 无需权限弹窗且在受限环境自动静默降级。
4. **PiP 呼吸光晕仅动画 `opacity`、静音 WAV 采用 4 秒 8kHz 8-bit 零电平 PCM、Media Session 250ms 防抖去重**
   - 理由：避免 SVG `transform: scale` 引发逐帧重栅格化，将循环音频边界回绕频次降低 8 倍，杜绝重复生成 `MediaMetadata` 封面图，严守“不增加 GPU/CPU 负载”约束。
5. **待办前 3 项在迷你窗中保持原序不即时重排**
   - 理由：勾选瞬间若立即把条目沉底重排，会打断光点反馈动画并导致误点难撤销；保持原序更克制、安心。
6. **`flushSave()` 增加 `dirty` 脏标记保护**
   - 理由：在浏览器验证损坏存档重载时发现，若 `pagehide` 无条件写盘，未修改的旧标签页关闭时会覆写磁盘上的新数据；加入 `dirty` 标记后仅在存在未落盘修改时才在离页写盘，兼顾数据安全与更低 I/O。
7. **不支持 Document PiP 时优先降级为页内可拖动悬浮小组件而非 `window.open`**
   - 理由：运行环境明确禁止 `window.open`（且沙盒 iframe 中常被拦截），页内可拖动悬浮组件共享同一 React 状态树、零弹窗拦截、最稳妥。

---

## 四、测试与验证结果

| 验证项 | 执行命令 / 工具 | 结果 | 关键数据 |
| --- | --- | --- | --- |
| **TypeScript 类型检查** | `npx tsc --noEmit` | **通过** | 0 errors |
| **生产构建** | `npm run build` (`vite build`) | **通过** | 74 modules, `dist/index.html` built in 3.90s |
| **单元测试（含新增 7 项）** | `npx tsx --test src/game/saveSchema.test.ts ...` | **通过** | **33 / 33 passed**, 0 failed |
| **存档损坏防御式模糊测试** | `npx tsx scripts/fuzz-save-recovery.ts` | **通过** | **318 / 318 passed**（`corrupted: 162, healed: 109, migrated: 35, ok: 12`, `uncaughtExceptions: 0`） |
| **浏览器自动化验证（Playwright）** | `bash scripts/verify-save-and-pip.sh` | **通过** | **8 / 8 checks passed**, 0 page errors：<br>1. 损坏存档自动恢复 + 温和横幅 + 1/3 备份入库<br>2. 导入校验摘要预览 + 真实导出下载 + 往返导入一致性 + 3/3 备份环形保留<br>3. PiP 不支持自动降级页内悬浮 + 待办勾选同步 + 开始/暂停同步 + 关闭重开状态保留<br>4. 禁用 `localStorage`（`SecurityError`）自动内存降级 + 顶栏小角标显示<br>5. `prefers-reduced-motion: reduce` 生效（`data-reduced="true"`）<br>6. `visibilitychange` / `pagehide` 隐藏再恢复零异常<br>7. 半屏 `720×900` 零横向溢出、布局完整<br>8. 高 DPI `deviceScaleFactor: 2` 清晰渲染、零错误 |

---

## 五、已知限制

1. **Document Picture-in-Picture 依赖浏览器支持与顶级窗口权限**：仅 Chromium 116+ 桌面端在非受限上下文支持独立弹出窗口；在 Firefox/Safari、移动端或严格沙盒 iframe 中会自动降级为页内可拖动悬浮迷你仪表并给出温和提示。
2. **Media Session 与自动播放策略**：部分浏览器要求页面至少产生一次用户手势后才允许静音承载 `<audio>` 播放并展示系统媒体控制栏；未获得手势前的拒绝会被静默捕获，在用户点击启航或开始计时后自动激活。
3. **Screen Wake Lock 与 Notification 权限受系统策略约束**：低电量模式、后台标签页或被用户拒绝权限时将静默降级并在设置中显示当前状态，绝不抛错或阻断主流程。
4. **软件渲染环境首帧星球烘焙耗时**：在无硬件 GPU 的无头容器环境中，首次切入新天体专注巡航时原有 `SpaceCanvas` 会一次性烘焙程序化星球纹理，自动化脚本已为该场景配置合理等待超时。

---

## 六、改动文件清单（完整最终代码）

本次任务共 **新增 10 个文件、修改 4 个文件**（其余既有文件均未改动，可直接按以下清单完整替换）：

- **新增**：
  1. `src/system/systemI18n.ts`
  2. `src/game/saveSchema.ts`
  3. `src/game/saveSchema.test.ts`
  4. `src/system/wakeLock.ts`
  5. `src/system/mediaSession.ts`
  6. `src/system/notifications.ts`
  7. `src/components/MiniPipWindow.tsx`
  8. `src/components/SaveSyncSection.tsx`
  9. `scripts/fuzz-save-recovery.ts`
  10. `scripts/verify-save-and-pip.sh`
- **修改**：
  11. `src/game/save.ts`
  12. `src/components/Panels.tsx`
  13. `src/components/Hud.tsx`
  14. `src/App.tsx`

---

### 1. `src/system/systemI18n.ts`（新增，共 206 行）

~~~~ts
import type { Lang } from "../i18n";

export const SYSTEM_UI = {
  zh: {
    // 存储状态与角标
    storageMemoryBadge: "本次进度无法保存",
    storageMemoryBadgeTitle: "浏览器当前限制本地存储，已自动切换为内存模式，点击查看详情",
    storageSectionTitle: "存档与同步",
    storageStatusLabel: "存储状态",
    storageStatusPersistent: "本地存档正常",
    storageStatusMemory: "内存临时模式（本次进度无法保存）",
    storageStatusQuota: "存储空间受限，已自动精简备份",
    storageSchemaTag: (v: number) => `格式 v${v}`,

    // 损坏自愈与多标签页温和提示
    recoveryBannerText: "存档已自动恢复，旧数据已备份，可在设置里找回。",
    recoveryBannerAction: "去设置查看",
    recoveryBannerDismiss: "知道了",
    otherTabBannerText: "检测到另一个标签页正在航行计时中，建议仅在一个标签页操作计时以免互相打扰。",
    otherTabBannerDismiss: "知道了",
    tabSyncedWhisper: "已从另一个标签页同步最新航行进度。",

    // 导出 / 导入
    exportBtn: "导出存档 JSON",
    exportDone: "存档文件已开始下载。",
    exportFailed: "当前环境暂不支持文件下载，请稍后再试。",
    importBtn: "导入存档",
    importReading: "正在校验存档文件…",
    importPreviewTitle: "即将导入以下航行存档",
    importPreviewDistance: "已航行里程",
    importPreviewUnlocked: "已解锁天体",
    importPreviewFocus: "专注总时长",
    importPreviewLegs: "完成航段",
    importPreviewHint: "确认覆盖前，系统会自动为您备份当前的航行进度。",
    importConfirmBtn: "确认覆盖导入",
    importCancelBtn: "取消",
    importSuccess: "存档已导入并生效，之前的进度已自动备份。",
    importErrEmpty: "文件为空，未能读取到存档内容。",
    importErrTooLarge: "文件体积过大，请选择标准的深空货运存档文件。",
    importErrJson: "文件不是有效的 JSON 格式，请确认选择了正确的导出文件。",
    importErrStructure: "未能识别为深空货运的存档结构，已保留您当前的进度。",

    // 备份列表
    backupsTitle: "自动备份（最多保留 3 份）",
    backupsEmpty: "暂无备份。当检测到存档异常或导入新存档前，系统会自动在此保留最近 3 份记录。",
    backupReasonCorrupted: "异常自动备份",
    backupReasonPreImport: "导入前备份",
    backupReasonManual: "手动备份",
    backupRestoreBtn: "一键恢复",
    backupRestoreConfirm: "确认恢复",
    backupRestoreCancel: "取消",
    backupRestoredMsg: "已从备份恢复航行进度。",
    backupRestoreCorruptMsg: "这份备份原始数据已损坏，无法直接还原，已为您保留当前进度。",
    backupDownloadRaw: "下载原始数据",
    backupUnparseable: "原始内容存在格式损坏（可下载排查）",

    // 系统集成设置
    systemSectionTitle: "系统集成与迷你窗",
    wakeLockLabel: "计时期间保持屏幕常亮",
    wakeLockDesc: "专注或休息计时进行中防止熄屏，暂停或切出页面自动释放",
    wakeLockActive: "常亮已生效",
    wakeLockUnsupported: "当前浏览器暂不支持屏幕常亮，已静默降级",
    wakeLockDenied: "系统暂未允许屏幕常亮（如省电模式或权限限制）",
    notifLabel: "后台温柔抵达提醒",
    notifDesc: "页面在后台时，于专注结束或抵达新天体后发送一条无声系统通知",
    notifGranted: "已授权通知",
    notifDenied: "浏览器通知权限未开启，可在地址栏权限中重新允许",
    notifUnsupported: "当前浏览器暂不支持系统通知",
    notifFocusDoneTitle: "深空货运 · 航段抵达",
    notifFocusDoneBody: (dest: string, isNew: boolean) =>
      isNew
        ? `已抵达新天体「${dest}」，明信片已入册。靠港歇一会儿吧。`
        : `已抵达「${dest}」，已切入靠港休息。`,
    notifRestDoneTitle: "深空货运 · 休整结束",
    notifRestDoneBody: (dest: string) => `靠港休整完成，随时准备驶向「${dest}」。`,

    // 悬浮迷你窗 / Document PiP
    pipToolbarLabel: "弹出迷你窗",
    pipToolbarShort: "迷你窗",
    pipOpenBtn: "弹出驾驶舱迷你窗",
    pipCloseBtn: "收起迷你窗",
    pipTitle: "深空货运 · 迷你仪表",
    pipModeDoc: "画中画独立窗口",
    pipModeFloat: "页内悬浮仪表",
    pipFallbackWhisper: "当前环境不支持独立画中画窗口，已为您展开页内可拖动迷你仪表。",
    pipDeniedWhisper: "画中画窗口权限受限（如沙盒环境），已切换为页内可拖动迷你仪表。",
    pipPhaseFocus: "专注巡航",
    pipPhaseRest: "靠港休息",
    pipPhasePaused: "已暂停",
    pipPhaseIdle: "停泊待命",
    pipTodosHeading: "今日待办",
    pipTodosEmpty: "今日暂无待办，安心巡航即可",
    pipStart: "开始",
    pipPause: "暂停",
    pipResume: "继续",
    pipSkipToRest: "进入休息",
    pipSkipRest: "跳过休息",
    pipCloseAria: "关闭悬浮迷你窗",
    pipDragHint: "拖动迷你窗",

    // Media Session
    mediaTitle: "深空货运",
    mediaArtist: (channelName: string, phaseLabel: string) => `${channelName}电台 · ${phaseLabel}`,
    mediaAlbumEnRoute: (dest: string) => `航向 · ${dest}`,
    mediaAlbumDocked: (dest: string) => `停泊 · ${dest}`,
  },
  en: {
    storageMemoryBadge: "Progress won't be saved",
    storageMemoryBadgeTitle: "Local storage is unavailable in this browser; running in memory mode. Click for details.",
    storageSectionTitle: "Save & Sync",
    storageStatusLabel: "Storage Status",
    storageStatusPersistent: "Local storage active",
    storageStatusMemory: "Memory-only mode (progress won't persist)",
    storageStatusQuota: "Storage space tight; older backups trimmed",
    storageSchemaTag: (v: number) => `Schema v${v}`,

    recoveryBannerText: "Save restored safely. Previous data was backed up and can be recovered in Settings.",
    recoveryBannerAction: "Open Settings",
    recoveryBannerDismiss: "Got it",
    otherTabBannerText: "Another tab is currently running a voyage timer. Keep timing in one tab to avoid conflicts.",
    otherTabBannerDismiss: "Dismiss",
    tabSyncedWhisper: "Synced latest voyage progress from another tab.",

    exportBtn: "Export JSON",
    exportDone: "Save file download started.",
    exportFailed: "File download is unavailable in this environment.",
    importBtn: "Import Save",
    importReading: "Validating save file…",
    importPreviewTitle: "Ready to import voyage save",
    importPreviewDistance: "Distance Logged",
    importPreviewUnlocked: "Bodies Unlocked",
    importPreviewFocus: "Total Focus",
    importPreviewLegs: "Legs Completed",
    importPreviewHint: "Your current save will be backed up automatically before overwriting.",
    importConfirmBtn: "Confirm & Overwrite",
    importCancelBtn: "Cancel",
    importSuccess: "Save imported. Your previous progress was backed up automatically.",
    importErrEmpty: "The selected file is empty.",
    importErrTooLarge: "File is too large. Please choose a valid Deep Space Freight save file.",
    importErrJson: "This file is not valid JSON. Please select an exported save file.",
    importErrStructure: "Unrecognized save structure. Your current progress was kept untouched.",

    backupsTitle: "Automatic Backups (Last 3)",
    backupsEmpty: "No backups yet. Up to 3 backups are kept automatically before imports or after recovery.",
    backupReasonCorrupted: "Auto-backup (Recovery)",
    backupReasonPreImport: "Pre-import backup",
    backupReasonManual: "Manual backup",
    backupRestoreBtn: "Restore",
    backupRestoreConfirm: "Confirm",
    backupRestoreCancel: "Cancel",
    backupRestoredMsg: "Progress restored from backup.",
    backupRestoreCorruptMsg: "This backup contains corrupted JSON and cannot be loaded directly. Your current save is safe.",
    backupDownloadRaw: "Download Raw",
    backupUnparseable: "Raw payload has syntax errors (download to inspect)",

    systemSectionTitle: "System & Mini Window",
    wakeLockLabel: "Keep screen awake while timing",
    wakeLockDesc: "Prevents sleep during active focus or rest; releases automatically on pause",
    wakeLockActive: "Screen wake lock active",
    wakeLockUnsupported: "Not supported by this browser; silently disabled",
    wakeLockDenied: "Screen wake lock paused by system policy or battery saver",
    notifLabel: "Gentle background arrival notice",
    notifDesc: "Sends a quiet notification when a leg completes while this tab is in the background",
    notifGranted: "Permission granted",
    notifDenied: "Notification permission is blocked in browser settings",
    notifUnsupported: "Notifications are not supported in this browser",
    notifFocusDoneTitle: "Deep Space Freight · Arrived",
    notifFocusDoneBody: (dest: string, isNew: boolean) =>
      isNew
        ? `Arrived at new world ${dest}. New postcard stamped—take a quiet breather.`
        : `Docked at ${dest}. Entering port rest.`,
    notifRestDoneTitle: "Deep Space Freight · Ready to Depart",
    notifRestDoneBody: (dest: string) => `Port rest complete. Ready to cruise toward ${dest}.`,

    pipToolbarLabel: "Pop out mini window",
    pipToolbarShort: "Mini",
    pipOpenBtn: "Pop Out Cockpit Mini Window",
    pipCloseBtn: "Close Mini Window",
    pipTitle: "Deep Space Freight · Mini",
    pipModeDoc: "Picture-in-Picture",
    pipModeFloat: "Floating Widget",
    pipFallbackWhisper: "Picture-in-Picture isn't available here—opened draggable mini gauge instead.",
    pipDeniedWhisper: "Picture-in-Picture permission restricted—switched to draggable mini gauge.",
    pipPhaseFocus: "Focus Cruise",
    pipPhaseRest: "Port Rest",
    pipPhasePaused: "Paused",
    pipPhaseIdle: "Docked",
    pipTodosHeading: "Today's Tasks",
    pipTodosEmpty: "No tasks queued — enjoy a quiet cruise",
    pipStart: "Start",
    pipPause: "Pause",
    pipResume: "Resume",
    pipSkipToRest: "Take Break",
    pipSkipRest: "Skip Rest",
    pipCloseAria: "Close floating mini window",
    pipDragHint: "Drag mini window",

    mediaTitle: "Deep Space Freight",
    mediaArtist: (channelName: string, phaseLabel: string) => `${channelName} Radio · ${phaseLabel}`,
    mediaAlbumEnRoute: (dest: string) => `Bound for ${dest}`,
    mediaAlbumDocked: (dest: string) => `Docked · ${dest}`,
  },
} as const;

export const sysTr = (lang: Lang) => SYSTEM_UI[lang];
~~~~

### 2. `src/game/saveSchema.ts`（新增，共 871 行）

~~~~ts
import { BODIES } from "../data/bodies";
import type { StarChartMode } from "../data/constellations";
import {
  deriveKeepsakes,
  isValidDestinationId,
  parseFrontierIndex,
  type KeepsakeId,
  type SectorId,
} from "../data/destinations";
import {
  isPhenomenonId,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import type { Lang } from "../i18n";
import { sanitizeDailyPlan, type DailyPlan } from "./ritual";

export const CURRENT_SAVE_VERSION = 2;
export const MAX_TAKEAWAYS = 200;
export const MAX_TODOS = 200;
export const MAX_DAILY_PLANS = 45;
export const MAX_FOCUS_HISTORY = 370;
export const MAX_UNLOCKED_AT = 500;
export const MAX_BACKUPS = 3;
export const MAX_RAW_SAVE_BYTES = 512_000;

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

export interface LearningTakeaway {
  id: string;
  dateKey: string;
  createdAt: number;
  bodyId: string;
  durationMin: number;
  text: string;
}

export interface Volumes {
  master: number;
  music: number;
  engine: number;
  pad: number;
  spark: number;
}

export interface Today {
  date: string;
  focusSec: number;
  km: number;
  ly: number;
  sessions: number;
}

export interface SaveData {
  v: number;
  lang: Lang;
  focusMin: number;
  breakMin: number;
  autoPause: boolean;
  showTime: boolean;
  /** 低功耗星野模式：限制像素比与星体缓存尺寸以降低 CPU/GPU 占用 */
  ecoSky: boolean;
  /** 背景星座星图显示档位：subtle（默认柔和连线）/ clear（清晰观测）/ stars（仅星点） */
  starChartMode: StarChartMode;
  vol: Volumes;
  muted: boolean;
  channel: number;
  /** 已完成的航段数 */
  arrived: number;
  /** 当前停泊或出发的天体 ID（支持 Sol / Expanse / Deep Frontier） */
  currentDestId: string;
  /** 自定义航线目标 ID（为空时按星域主线顺序航行） */
  plannedDestId: string | null;
  /** 已解锁星域 */
  unlockedSectors: SectorId[];
  /** 已测绘的深空边疆站点数量 */
  frontierCount: number;
  /** 驾驶台已解锁的星际纪念物 */
  keepsakes: KeepsakeId[];
  /** 当前航段已完成的比例 0..1（中途停止也会保留） */
  legFrac: number;
  totalKm: number;
  totalLy: number;
  totalFocusSec: number;
  sessions: number;
  today: Today;
  /** 按日期记录每日完成的专注段数（保留最近 365 天，用于长期连续性与星图共鸣） */
  focusHistory: Record<string, number>;
  unlockedAt: Record<string, number>;
  /** 浇水次数，决定叶子数量与花朵形态 */
  waters: number;
  /** 驾驶台台灯是否开启 */
  lampOn: boolean;
  todos: Todo[];
  /** 每次航段抵达后或随时记录的一句话学习收获（最新在前，最多保留 200 条） */
  takeaways: LearningTakeaway[];
  seenCards: number;
  /** 已查看的已点亮星座数 */
  seenConstellations: number;
  /** 是否已看过舰长手账首次功能导览 */
  seenJournalGuide: boolean;
  /** 是否已完成首次舰桥新手导览 */
  seenOnboarding: boolean;
  /** 按日期存储的 24 小时航行规程（保留最近 30 天 + 明天） */
  dailyPlans: Record<string, DailyPlan>;
  /** 已目击与捕获的罕见深空奇观图鉴记录 */
  phenomena: Partial<Record<PhenomenonId, PhenomenonRecord>>;
  /** 已在图鉴中查看过的罕见奇观发现数 */
  seenPhenomena: number;
  /** 从罕见奇观中凝结的星露（滋养驾驶台植物生长与绽放） */
  cosmicDew: number;
  /** 当前生效的驾驶台星辉光晕（由捕获/目击奇观触发，过期自动消散） */
  starlightAura: { id: PhenomenonId; expiresAt: number } | null;
  /** v2: 计时期间请求屏幕常亮（默认开启，不支持时静默降级） */
  wakeLockEnabled: boolean;
  /** v2: 后台专注结束/抵达时发送温柔系统通知（默认关闭，须用户显式授权） */
  notificationsEnabled: boolean;
  /** v2: 最后一次本地写入时间戳（用于多标签页同步比较） */
  updatedAt: number;
}

export interface SaveSummary {
  totalKm: number;
  totalLy: number;
  unlockedCount: number;
  totalFocusSec: number;
  sessions: number;
  todosCount: number;
  takeawaysCount: number;
  schemaVersion: number;
}

export type BackupReason = "corrupted" | "pre_import" | "manual";

export interface SaveBackupEntry {
  id: string;
  createdAt: number;
  reason: BackupReason;
  raw: string;
  summary?: SaveSummary;
}

export interface ParseHealResult {
  data: SaveData;
  status: "ok" | "migrated" | "healed" | "corrupted";
  fromVersion: number | null;
  issues: string[];
  shouldBackup: boolean;
}

export interface ExportEnvelope {
  app: "deep-space-freight";
  schemaVersion: number;
  exportedAt: number;
  save: SaveData;
}

export type ImportPreviewResult =
  | {
      ok: true;
      data: SaveData;
      summary: SaveSummary;
      issues: string[];
    }
  | {
      ok: false;
      error: "empty" | "too_large" | "invalid_json" | "invalid_structure";
    };

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function freshSave(now = Date.now()): SaveData {
  return {
    v: CURRENT_SAVE_VERSION,
    lang: "en",
    focusMin: 25,
    breakMin: 5,
    autoPause: true,
    showTime: true,
    ecoSky: false,
    starChartMode: "subtle",
    vol: { master: 0.75, music: 0.75, engine: 0.08, pad: 0.06, spark: 0.08 },
    muted: false,
    channel: 0,
    arrived: 0,
    currentDestId: "earth",
    plannedDestId: null,
    unlockedSectors: ["sol"],
    frontierCount: 0,
    keepsakes: [],
    legFrac: 0,
    totalKm: 0,
    totalLy: 0,
    totalFocusSec: 0,
    sessions: 0,
    today: { date: dayKey(new Date(now)), focusSec: 0, km: 0, ly: 0, sessions: 0 },
    focusHistory: {},
    unlockedAt: { earth: now },
    waters: 0,
    lampOn: true,
    todos: [],
    takeaways: [],
    seenCards: 1,
    seenConstellations: 1,
    seenJournalGuide: false,
    seenOnboarding: false,
    dailyPlans: {},
    phenomena: {},
    seenPhenomena: 0,
    cosmicDew: 0,
    starlightAura: null,
    wakeLockEnabled: true,
    notificationsEnabled: false,
    updatedAt: 0,
  };
}

const clampNum = (v: unknown, d: number, lo = -Infinity, hi = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

function parseDayKeyMs(k: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (y < 1970 || y > 2200 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const dt = new Date(y, mo - 1, da);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function sanitizeDailyPlans(raw: unknown, now: number): Record<string, DailyPlan> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, DailyPlan> = {};
  const maxAgeMs = 35 * 24 * 60 * 60 * 1000;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_DAILY_PLANS) break;
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    out[k] = sanitizeDailyPlan(v);
    count++;
  }
  return out;
}

function sanitizeFocusHistory(raw: unknown, now: number): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  const maxAgeMs = 370 * 24 * 60 * 60 * 1000;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_FOCUS_HISTORY) break;
    const ms = parseDayKeyMs(k);
    if (ms === null) continue;
    if (now - ms > maxAgeMs) continue;
    const n = Math.round(clampNum(v, 0, 0, 500));
    if (n > 0) {
      out[k] = n;
      count++;
    }
  }
  return out;
}

function sanitizeUnlockedAt(raw: unknown, now: number): Record<string, number> {
  const out: Record<string, number> = { earth: now };
  if (!isPlainObject(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_UNLOCKED_AT) break;
    if (!isValidDestinationId(k)) continue;
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000 * 365) {
      out[k] = Math.round(v);
      count++;
    } else if (k === "earth") {
      out.earth = now;
    }
  }
  return out;
}

function sanitizeTodos(raw: unknown): Todo[] {
  if (!Array.isArray(raw)) return [];
  const out: Todo[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_TODOS; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const text = typeof item.text === "string" ? item.text.trim().slice(0, 120) : "";
    if (!text) continue;
    let id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `todo-${i}-${out.length}`;
    if (seen.has(id)) id = `${id}-${out.length}`;
    seen.add(id);
    out.push({ id, text, done: Boolean(item.done) });
  }
  return out;
}

function sanitizeTakeaways(raw: unknown, now: number): LearningTakeaway[] {
  if (!Array.isArray(raw)) return [];
  const out: LearningTakeaway[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_TAKEAWAYS; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) continue;
    const text = typeof item.text === "string" ? item.text.trim().slice(0, 140) : "";
    if (!text) continue;
    const bodyId =
      typeof item.bodyId === "string" && isValidDestinationId(item.bodyId) ? item.bodyId : "earth";
    const createdAt =
      typeof item.createdAt === "number" &&
      Number.isFinite(item.createdAt) &&
      item.createdAt >= 0 &&
      item.createdAt <= now + 86_400_000 * 365
        ? Math.round(item.createdAt)
        : now;
    const dateKeyStr =
      typeof item.dateKey === "string" && parseDayKeyMs(item.dateKey) !== null
        ? item.dateKey
        : dayKey(new Date(createdAt));
    let id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `${createdAt}-${out.length}`;
    if (seen.has(id)) id = `${id}-${out.length}`;
    seen.add(id);
    out.push({
      id,
      dateKey: dateKeyStr,
      createdAt,
      bodyId,
      durationMin: Math.round(clampNum(item.durationMin, 25, 0, 240)),
      text,
    });
  }
  return out;
}

function sanitizePhenomena(
  raw: unknown,
  now: number
): Partial<Record<PhenomenonId, PhenomenonRecord>> {
  if (!isPlainObject(raw)) return {};
  const out: Partial<Record<PhenomenonId, PhenomenonRecord>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isPhenomenonId(k) || !isPlainObject(v)) continue;
    const sighted = Math.round(clampNum(v.sighted, 0, 0, 99999));
    const captured = Math.round(clampNum(v.captured, 0, 0, 99999));
    if (sighted === 0 && captured === 0) continue;
    const firstSeenAt =
      typeof v.firstSeenAt === "number" && Number.isFinite(v.firstSeenAt) && v.firstSeenAt >= 0
        ? Math.round(v.firstSeenAt)
        : now;
    const lastCapturedAt =
      typeof v.lastCapturedAt === "number" &&
      Number.isFinite(v.lastCapturedAt) &&
      v.lastCapturedAt >= 0
        ? Math.round(v.lastCapturedAt)
        : undefined;
    out[k] = {
      sighted: Math.max(sighted, captured),
      captured,
      firstSeenAt,
      ...(lastCapturedAt !== undefined ? { lastCapturedAt } : {}),
    };
  }
  return out;
}

function sanitizeStarlightAura(
  raw: unknown,
  now: number
): { id: PhenomenonId; expiresAt: number } | null {
  if (!isPlainObject(raw)) return null;
  if (!isPhenomenonId(raw.id)) return null;
  if (typeof raw.expiresAt !== "number" || !Number.isFinite(raw.expiresAt)) return null;
  if (raw.expiresAt <= now) return null;
  return { id: raw.id, expiresAt: Math.min(raw.expiresAt, now + 86_400_000) };
}

/* ==================== 版本迁移链 (v0 -> v1 -> v2) ==================== */

type MigrationStep = (draft: Record<string, unknown>, now: number) => Record<string, unknown>;

const MIGRATIONS: Record<number, MigrationStep> = {
  // v0 (无版本号的早期存档) -> v1
  0: (draft, now) => {
    const arrived = Math.round(clampNum(draft.arrived, 0, 0, 1_000_000));
    const migratedDestId = BODIES[arrived % BODIES.length].id;
    return {
      ...draft,
      v: 1,
      currentDestId:
        typeof draft.currentDestId === "string" && isValidDestinationId(draft.currentDestId)
          ? draft.currentDestId
          : migratedDestId,
      unlockedSectors: Array.isArray(draft.unlockedSectors) ? draft.unlockedSectors : ["sol"],
      unlockedAt: isPlainObject(draft.unlockedAt) ? draft.unlockedAt : { earth: now },
      dailyPlans: isPlainObject(draft.dailyPlans) ? draft.dailyPlans : {},
      phenomena: isPlainObject(draft.phenomena) ? draft.phenomena : {},
    };
  },
  // v1 -> v2 (新增系统集成与同步时间戳字段，无损保留全部 v1 字段)
  1: (draft) => ({
    ...draft,
    v: 2,
    wakeLockEnabled:
      typeof draft.wakeLockEnabled === "boolean" ? draft.wakeLockEnabled : true,
    notificationsEnabled:
      typeof draft.notificationsEnabled === "boolean" ? draft.notificationsEnabled : false,
    updatedAt:
      typeof draft.updatedAt === "number" && Number.isFinite(draft.updatedAt) && draft.updatedAt >= 0
        ? Math.round(draft.updatedAt)
        : 0,
  }),
};

export function runMigrationChain(
  input: Record<string, unknown>,
  now = Date.now()
): { draft: Record<string, unknown>; fromVersion: number; migrated: boolean } {
  const rawV = input.v;
  let version =
    typeof rawV === "number" && Number.isInteger(rawV) && rawV >= 0 ? rawV : 0;
  const fromVersion = version;
  let draft: Record<string, unknown> = { ...input };
  let migrated = false;

  while (version < CURRENT_SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) {
      version += 1;
      draft.v = version;
      migrated = true;
      continue;
    }
    draft = step(draft, now);
    version += 1;
    migrated = true;
  }
  draft.v = CURRENT_SAVE_VERSION;
  return { draft, fromVersion, migrated };
}

/** 严格逐字段校验、类型过滤、范围钳制与自愈 */
export function sanitizeSaveObject(
  input: Record<string, unknown>,
  now = Date.now()
): { data: SaveData; issues: string[] } {
  const base = freshSave(now);
  const issues: string[] = [];

  const checkNum = (
    key: string,
    val: unknown,
    def: number,
    lo: number,
    hi: number,
    round = false
  ): number => {
    if (val === undefined) return def;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      issues.push(`${key}:invalid_number`);
      return def;
    }
    const clamped = Math.min(hi, Math.max(lo, val));
    if (clamped !== val) issues.push(`${key}:clamped`);
    return round ? Math.round(clamped) : clamped;
  };

  if (input.vol !== undefined && !isPlainObject(input.vol)) {
    issues.push("vol:invalid_object");
  }
  const vol = isPlainObject(input.vol) ? input.vol : {};

  if (input.today !== undefined && !isPlainObject(input.today)) {
    issues.push("today:invalid_object");
  }
  const today = isPlainObject(input.today) ? input.today : {};

  if (input.todos !== undefined && !Array.isArray(input.todos)) {
    issues.push("todos:invalid_array");
  }
  if (input.takeaways !== undefined && !Array.isArray(input.takeaways)) {
    issues.push("takeaways:invalid_array");
  }
  if (input.unlockedAt !== undefined && !isPlainObject(input.unlockedAt)) {
    issues.push("unlockedAt:invalid_object");
  }

  const lang: Lang =
    input.lang === "zh" || input.lang === "en" ? input.lang : base.lang;
  if (input.lang !== undefined && input.lang !== "zh" && input.lang !== "en") {
    issues.push("lang:fallback");
  }

  const chartMode: StarChartMode =
    input.starChartMode === "subtle" ||
    input.starChartMode === "clear" ||
    input.starChartMode === "stars"
      ? input.starChartMode
      : base.starChartMode;
  if (
    input.starChartMode !== undefined &&
    input.starChartMode !== "subtle" &&
    input.starChartMode !== "clear" &&
    input.starChartMode !== "stars"
  ) {
    issues.push("starChartMode:fallback");
  }

  const arrived = checkNum("arrived", input.arrived, 0, 0, 1_000_000, true);
  const unlockedAt = sanitizeUnlockedAt(input.unlockedAt, now);

  const migratedDestId = BODIES[arrived % BODIES.length].id;
  const currentDestId =
    typeof input.currentDestId === "string" && isValidDestinationId(input.currentDestId)
      ? input.currentDestId
      : migratedDestId;
  if (
    input.currentDestId !== undefined &&
    (typeof input.currentDestId !== "string" || !isValidDestinationId(input.currentDestId))
  ) {
    issues.push("currentDestId:fallback");
  }

  const plannedDestId =
    typeof input.plannedDestId === "string" &&
    isValidDestinationId(input.plannedDestId) &&
    input.plannedDestId !== currentDestId
      ? input.plannedDestId
      : null;

  const sectorSet = new Set<SectorId>(["sol"]);
  if (Array.isArray(input.unlockedSectors)) {
    for (const sec of input.unlockedSectors) {
      if (sec === "sol" || sec === "expanse" || sec === "frontier") sectorSet.add(sec);
    }
  }
  if (
    arrived > BODIES.length - 1 ||
    Object.keys(unlockedAt).some((k) => k.startsWith("exo_"))
  ) {
    sectorSet.add("expanse");
  }
  if (Object.keys(unlockedAt).some((k) => k.startsWith("drift:"))) {
    sectorSet.add("expanse");
    sectorSet.add("frontier");
  }
  const unlockedSectors = Array.from(sectorSet);

  let maxFrontier = checkNum("frontierCount", input.frontierCount, 0, 0, 9999, true);
  for (const k of Object.keys(unlockedAt)) {
    const fi = parseFrontierIndex(k);
    if (fi !== null && fi > maxFrontier) maxFrontier = fi;
  }

  const existingKeepsakes: KeepsakeId[] = Array.isArray(input.keepsakes)
    ? input.keepsakes.filter(
        (k): k is KeepsakeId => k === "astrolabe" || k === "prism" || k === "horizon_seal"
      )
    : [];
  const keepsakes = deriveKeepsakes(unlockedSectors, unlockedAt, existingKeepsakes);

  const todayKeyStr = dayKey(new Date(now));
  const safeToday: Today =
    today.date === todayKeyStr
      ? {
          date: todayKeyStr,
          focusSec: checkNum("today.focusSec", today.focusSec, 0, 0, 86_400 * 2),
          km: checkNum("today.km", today.km, 0, 0, 1e14),
          ly: checkNum("today.ly", today.ly, 0, 0, 1e11),
          sessions: checkNum("today.sessions", today.sessions, 0, 0, 500, true),
        }
      : base.today;

  const data: SaveData = {
    v: CURRENT_SAVE_VERSION,
    lang,
    focusMin: checkNum("focusMin", input.focusMin, base.focusMin, 1, 180, true),
    breakMin: checkNum("breakMin", input.breakMin, base.breakMin, 1, 60, true),
    autoPause: typeof input.autoPause === "boolean" ? input.autoPause : base.autoPause,
    showTime: typeof input.showTime === "boolean" ? input.showTime : base.showTime,
    ecoSky: typeof input.ecoSky === "boolean" ? input.ecoSky : base.ecoSky,
    starChartMode: chartMode,
    vol: {
      master: checkNum("vol.master", vol.master, base.vol.master, 0, 1),
      music: checkNum("vol.music", vol.music, base.vol.music, 0, 1),
      engine: checkNum("vol.engine", vol.engine, base.vol.engine, 0, 1),
      pad: checkNum("vol.pad", vol.pad, base.vol.pad, 0, 1),
      spark: checkNum("vol.spark", vol.spark, base.vol.spark, 0, 1),
    },
    muted: typeof input.muted === "boolean" ? input.muted : Boolean(input.muted),
    channel: checkNum("channel", input.channel, 0, 0, 3, true),
    arrived,
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount: maxFrontier,
    keepsakes,
    legFrac: checkNum("legFrac", input.legFrac, 0, 0, 0.999),
    totalKm: checkNum("totalKm", input.totalKm, 0, 0, 1e15),
    totalLy: checkNum("totalLy", input.totalLy, 0, 0, 1e12),
    totalFocusSec: checkNum("totalFocusSec", input.totalFocusSec, 0, 0, 1e10),
    sessions: checkNum("sessions", input.sessions, 0, 0, 1_000_000, true),
    today: safeToday,
    focusHistory: sanitizeFocusHistory(input.focusHistory, now),
    unlockedAt,
    waters: checkNum("waters", input.waters, 0, 0, 1_000_000, true),
    lampOn: typeof input.lampOn === "boolean" ? input.lampOn : base.lampOn,
    todos: sanitizeTodos(input.todos),
    takeaways: sanitizeTakeaways(input.takeaways, now),
    seenCards: checkNum("seenCards", input.seenCards, 1, 0, 10_000, true),
    seenConstellations: checkNum("seenConstellations", input.seenConstellations, 1, 0, 100, true),
    seenJournalGuide:
      typeof input.seenJournalGuide === "boolean"
        ? input.seenJournalGuide
        : base.seenJournalGuide,
    seenOnboarding:
      typeof input.seenOnboarding === "boolean" ? input.seenOnboarding : base.seenOnboarding,
    dailyPlans: sanitizeDailyPlans(input.dailyPlans, now),
    phenomena: sanitizePhenomena(input.phenomena, now),
    seenPhenomena: checkNum("seenPhenomena", input.seenPhenomena, 0, 0, 100, true),
    cosmicDew: checkNum("cosmicDew", input.cosmicDew, 0, 0, 999_999, true),
    starlightAura: sanitizeStarlightAura(input.starlightAura, now),
    wakeLockEnabled:
      typeof input.wakeLockEnabled === "boolean"
        ? input.wakeLockEnabled
        : base.wakeLockEnabled,
    notificationsEnabled:
      typeof input.notificationsEnabled === "boolean"
        ? input.notificationsEnabled
        : base.notificationsEnabled,
    updatedAt: checkNum("updatedAt", input.updatedAt, 0, 0, now + 86_400_000 * 365, true),
  };

  return { data, issues };
}

/** 解析、迁移并自愈原始存档字符串（绝不抛异常） */
export function parseAndHealSave(raw: string, now = Date.now()): ParseHealResult {
  const base = freshSave(now);
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["empty_payload"],
      shouldBackup: raw.length > 0,
    };
  }
  if (raw.length > MAX_RAW_SAVE_BYTES) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["payload_too_large"],
      shouldBackup: true,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["invalid_json"],
      shouldBackup: true,
    };
  }
  if (!isPlainObject(parsed)) {
    return {
      data: base,
      status: "corrupted",
      fromVersion: null,
      issues: ["root_not_object"],
      shouldBackup: true,
    };
  }

  // 支持直接加载导出封装格式（若用户误把导出文件直接塞入 localStorage）
  const candidate =
    parsed.app === "deep-space-freight" && isPlainObject(parsed.save) ? parsed.save : parsed;

  const { draft, fromVersion, migrated } = runMigrationChain(candidate, now);
  const { data, issues } = sanitizeSaveObject(draft, now);
  const severeIssues = issues.filter(
    (msg) =>
      msg.endsWith(":invalid_object") ||
      msg.endsWith(":invalid_array") ||
      msg.endsWith(":invalid_number")
  );
  const shouldBackup = severeIssues.length >= 2;
  const status: ParseHealResult["status"] =
    severeIssues.length > 0 ? "healed" : migrated ? "migrated" : "ok";

  return {
    data,
    status,
    fromVersion,
    issues,
    shouldBackup,
  };
}

export function summarizeSave(data: SaveData): SaveSummary {
  return {
    totalKm: data.totalKm,
    totalLy: data.totalLy,
    unlockedCount: Object.keys(data.unlockedAt).length,
    totalFocusSec: data.totalFocusSec,
    sessions: data.sessions,
    todosCount: data.todos.length,
    takeawaysCount: data.takeaways.length,
    schemaVersion: data.v,
  };
}

export function createExportEnvelope(data: SaveData, now = Date.now()): ExportEnvelope {
  return {
    app: "deep-space-freight",
    schemaVersion: CURRENT_SAVE_VERSION,
    exportedAt: now,
    save: { ...data, v: CURRENT_SAVE_VERSION },
  };
}

const KNOWN_SAVE_KEYS = new Set([
  "v",
  "lang",
  "focusMin",
  "breakMin",
  "arrived",
  "currentDestId",
  "totalKm",
  "totalLy",
  "totalFocusSec",
  "sessions",
  "unlockedAt",
  "todos",
  "takeaways",
  "vol",
]);

/** 导入文件前校验并生成可视化摘要（不改动当前存档） */
export function inspectImportJson(raw: string, now = Date.now()): ImportPreviewResult {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, error: "empty" };
  }
  if (raw.length > MAX_RAW_SAVE_BYTES) {
    return { ok: false, error: "too_large" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "invalid_json" };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: "invalid_structure" };
  }

  let candidate: Record<string, unknown>;
  if (parsed.app === "deep-space-freight") {
    if (!isPlainObject(parsed.save)) {
      return { ok: false, error: "invalid_structure" };
    }
    candidate = parsed.save;
  } else {
    // 允许直接导入裸 SaveData JSON，但至少要包含 2 个以上合法存档字段
    const matchCount = Object.keys(parsed).filter((k) => KNOWN_SAVE_KEYS.has(k)).length;
    if (matchCount < 2) {
      return { ok: false, error: "invalid_structure" };
    }
    candidate = parsed;
  }

  const { draft } = runMigrationChain(candidate, now);
  const { data, issues } = sanitizeSaveObject(draft, now);
  return {
    ok: true,
    data,
    summary: summarizeSave(data),
    issues,
  };
}

export function sanitizeBackupsList(raw: unknown): SaveBackupEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SaveBackupEntry[] = [];
  for (const item of raw) {
    if (out.length >= MAX_BACKUPS) break;
    if (!isPlainObject(item)) continue;
    if (typeof item.raw !== "string" || item.raw.length === 0) continue;
    const reason: BackupReason =
      item.reason === "corrupted" || item.reason === "pre_import" || item.reason === "manual"
        ? item.reason
        : "corrupted";
    const createdAt =
      typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
        ? Math.round(item.createdAt)
        : Date.now();
    const id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `bak-${createdAt}-${out.length}`;
    let summary: SaveSummary | undefined;
    if (isPlainObject(item.summary)) {
      const sm = item.summary;
      if (
        typeof sm.totalKm === "number" &&
        typeof sm.totalFocusSec === "number" &&
        typeof sm.unlockedCount === "number"
      ) {
        summary = {
          totalKm: clampNum(sm.totalKm, 0, 0, 1e15),
          totalLy: clampNum(sm.totalLy, 0, 0, 1e12),
          unlockedCount: Math.round(clampNum(sm.unlockedCount, 1, 0, 10_000)),
          totalFocusSec: clampNum(sm.totalFocusSec, 0, 0, 1e10),
          sessions: Math.round(clampNum(sm.sessions, 0, 0, 1_000_000)),
          todosCount: Math.round(clampNum(sm.todosCount, 0, 0, MAX_TODOS)),
          takeawaysCount: Math.round(clampNum(sm.takeawaysCount, 0, 0, MAX_TAKEAWAYS)),
          schemaVersion: Math.round(clampNum(sm.schemaVersion, 1, 0, 99)),
        };
      }
    }
    out.push({
      id,
      createdAt,
      reason,
      raw: item.raw.slice(0, MAX_RAW_SAVE_BYTES),
      ...(summary ? { summary } : {}),
    });
  }
  return out;
}

export function pushBackupEntry(
  existing: readonly SaveBackupEntry[],
  raw: string,
  reason: BackupReason,
  now = Date.now()
): SaveBackupEntry[] {
  const trimmed = raw.slice(0, MAX_RAW_SAVE_BYTES);
  const inspected = inspectImportJson(trimmed, now);
  const entry: SaveBackupEntry = {
    id: `bak-${now}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    reason,
    raw: trimmed,
    ...(inspected.ok ? { summary: inspected.summary } : {}),
  };
  return [entry, ...existing].slice(0, MAX_BACKUPS);
}
~~~~

### 3. `src/game/saveSchema.test.ts`（新增，共 165 行）

~~~~ts
import assert from "node:assert/strict";
import test from "node:test";
import {
  CURRENT_SAVE_VERSION,
  MAX_BACKUPS,
  MAX_TODOS,
  createExportEnvelope,
  freshSave,
  inspectImportJson,
  parseAndHealSave,
  pushBackupEntry,
  sanitizeBackupsList,
  summarizeSave,
} from "./saveSchema";

test("v1 save migrates losslessly to v2 with safe defaults", () => {
  const now = 1_760_000_000_000;
  const v1Raw = JSON.stringify({
    v: 1,
    lang: "zh",
    focusMin: 40,
    breakMin: 10,
    arrived: 3,
    currentDestId: "belt",
    totalKm: 420_000_000,
    totalLy: 0,
    totalFocusSec: 7200,
    sessions: 3,
    waters: 5,
    unlockedAt: { earth: now - 5000, moon: now - 4000, mars: now - 3000, belt: now - 1000 },
    todos: [{ id: "t1", text: "写完航行报告", done: false }],
    takeaways: [
      { id: "n1", dateKey: "2025-10-10", createdAt: now - 1000, bodyId: "belt", durationMin: 40, text: "专注很有收获" },
    ],
  });

  const res = parseAndHealSave(v1Raw, now);
  assert.equal(res.status, "migrated");
  assert.equal(res.fromVersion, 1);
  assert.equal(res.data.v, CURRENT_SAVE_VERSION);
  assert.equal(res.data.lang, "zh");
  assert.equal(res.data.focusMin, 40);
  assert.equal(res.data.currentDestId, "belt");
  assert.equal(res.data.totalKm, 420_000_000);
  assert.equal(res.data.sessions, 3);
  assert.equal(res.data.todos.length, 1);
  assert.equal(res.data.takeaways.length, 1);
  assert.equal(res.data.wakeLockEnabled, true);
  assert.equal(res.data.notificationsEnabled, false);
  assert.equal(res.shouldBackup, false);
});

test("v0 untagged legacy save migrates cleanly through v1 to v2", () => {
  const now = 1_760_000_000_000;
  const legacyRaw = JSON.stringify({
    arrived: 2,
    totalKm: 98_000_000,
    totalFocusSec: 3600,
    sessions: 2,
  });
  const res = parseAndHealSave(legacyRaw, now);
  assert.equal(res.status, "migrated");
  assert.equal(res.fromVersion, 0);
  assert.equal(res.data.v, CURRENT_SAVE_VERSION);
  assert.equal(res.data.currentDestId, "mars");
  assert.equal(res.data.totalKm, 98_000_000);
  assert.equal(res.data.wakeLockEnabled, true);
  assert.equal(res.data.notificationsEnabled, false);
});

test("corrupted JSON and non-object roots fall back safely and flag backup", () => {
  for (const bad of ["{bad json", "null", "[]", "42", '"hello"', ""]) {
    const res = parseAndHealSave(bad);
    assert.equal(res.status, "corrupted");
    assert.equal(res.data.v, CURRENT_SAVE_VERSION);
    assert.equal(res.data.currentDestId, "earth");
    assert.equal(res.shouldBackup, bad.length > 0);
  }
});

test("out-of-range numbers, wrong types, and giant arrays are clamped and healed", () => {
  const now = 1_760_000_000_000;
  const giantTodos = Array.from({ length: 1500 }, (_, i) => ({
    id: i % 2 === 0 ? "dup" : `id-${i}`,
    text: i % 10 === 0 ? 12345 : `Task ${i}`,
    done: i % 3 === 0,
  }));
  const weirdRaw = JSON.stringify({
    v: 2,
    lang: "klingon",
    focusMin: -999,
    breakMin: 99999,
    channel: 99,
    legFrac: 5.5,
    totalKm: 1e300,
    totalFocusSec: -100,
    vol: "broken",
    today: ["not", "an", "object"],
    unlockedAt: { earth: "bad", mars: now - 1000, fake_planet: now },
    todos: giantTodos,
    starChartMode: "neon_hyper",
    currentDestId: "nonexistent_world",
  });

  const res = parseAndHealSave(weirdRaw, now);
  assert.equal(res.status, "healed");
  assert.equal(res.shouldBackup, true);
  assert.equal(res.data.lang, "en");
  assert.equal(res.data.focusMin, 1);
  assert.equal(res.data.breakMin, 60);
  assert.equal(res.data.channel, 3);
  assert.equal(res.data.legFrac, 0.999);
  assert.equal(res.data.totalKm, 1e15);
  assert.equal(res.data.totalFocusSec, 0);
  assert.equal(res.data.starChartMode, "subtle");
  assert.equal(res.data.currentDestId, "earth");
  assert.equal(res.data.todos.length, MAX_TODOS);
  assert.equal(new Set(res.data.todos.map((t) => t.id)).size, MAX_TODOS);
  assert.equal("fake_planet" in res.data.unlockedAt, false);
  assert.equal(typeof res.data.unlockedAt.mars, "number");
});

test("export envelope and import preview round-trip preserves summary accurately", () => {
  const now = 1_760_000_000_000;
  const save = freshSave(now);
  save.lang = "zh";
  save.totalKm = 12_345_678;
  save.totalLy = 4.24;
  save.totalFocusSec = 9000;
  save.sessions = 6;
  save.unlockedAt = { earth: now - 10000, moon: now - 8000, mars: now - 5000 };
  save.todos = [{ id: "a", text: "测试导入导出", done: true }];

  const exported = JSON.stringify(createExportEnvelope(save, now));
  const preview = inspectImportJson(exported, now);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.deepEqual(preview.summary, summarizeSave(save));
  assert.equal(preview.data.todos[0].text, "测试导入导出");
  assert.equal(preview.data.totalLy, 4.24);
});

test("import rejects unrecognized JSON structures cleanly", () => {
  assert.deepEqual(inspectImportJson(""), { ok: false, error: "empty" });
  assert.deepEqual(inspectImportJson("{oops"), { ok: false, error: "invalid_json" });
  assert.deepEqual(inspectImportJson(JSON.stringify({ hello: "world" })), {
    ok: false,
    error: "invalid_structure",
  });
  assert.deepEqual(inspectImportJson(JSON.stringify([1, 2, 3])), {
    ok: false,
    error: "invalid_structure",
  });
});

test("backup ring buffer keeps at most 3 newest backups", () => {
  let list = sanitizeBackupsList([]);
  for (let i = 1; i <= 5; i++) {
    list = pushBackupEntry(list, `{"broken": ${i}`, "corrupted", 1000 * i);
  }
  assert.equal(list.length, MAX_BACKUPS);
  assert.equal(list[0].createdAt, 5000);
  assert.equal(list[2].createdAt, 3000);
});
~~~~

### 4. `src/system/wakeLock.ts`（新增，共 126 行）

~~~~ts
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
~~~~

### 5. `src/system/mediaSession.ts`（新增，共 326 行）

~~~~ts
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
~~~~

### 6. `src/system/notifications.ts`（新增，共 77 行）

~~~~ts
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
~~~~

### 7. `src/components/MiniPipWindow.tsx`（新增，共 657 行）

~~~~tsx
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { fmtClock } from "../data/bodies";
import { getDestination, resolveTargetDestId } from "../data/destinations";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { sysTr } from "../system/systemI18n";

export type MiniWindowMode = "closed" | "pip" | "floating";

interface DocumentPictureInPictureApi {
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
}

interface WindowWithDocPiP extends Window {
  documentPictureInPicture?: DocumentPictureInPictureApi;
}

const MINI_CSS = `
@keyframes dsf-pip-breath {
  0%, 100% { opacity: 0.24; }
  50% { opacity: 0.56; }
}
@keyframes dsf-pip-spark {
  0% { opacity: 0; transform: scale(0.5); }
  35% { opacity: 1; transform: scale(1.35); }
  100% { opacity: 0; transform: scale(2.1); }
}
.dsf-pip-root {
  color-scheme: dark;
  background: radial-gradient(ellipse 90% 80% at 22% 16%, rgba(var(--planet-glow, 74, 142, 212), 0.14), transparent 70%),
              linear-gradient(165deg, #0b1019 0%, #070a11 100%);
  color: #cfd8e2;
  font-family: "Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", system-ui, sans-serif;
  transition: border-color 520ms cubic-bezier(0.37, 0, 0.63, 1), background 520ms cubic-bezier(0.37, 0, 0.63, 1);
}
.dsf-pip-phase-smooth {
  transition: color 500ms cubic-bezier(0.37, 0, 0.63, 1),
              stroke 500ms cubic-bezier(0.37, 0, 0.63, 1),
              background-color 500ms cubic-bezier(0.37, 0, 0.63, 1),
              border-color 500ms cubic-bezier(0.37, 0, 0.63, 1);
}
.dsf-pip-halo {
  will-change: opacity;
  animation: dsf-pip-breath 4.8s cubic-bezier(0.37, 0, 0.63, 1) infinite;
}
.dsf-pip-spark-dot {
  animation: dsf-pip-spark 620ms cubic-bezier(0.37, 0, 0.63, 1) forwards;
}
@media (prefers-reduced-motion: reduce) {
  .dsf-pip-halo { animation: none !important; opacity: 0.35 !important; }
  .dsf-pip-spark-dot { animation: none !important; }
  .dsf-pip-root, .dsf-pip-phase-smooth { transition-duration: 120ms !important; }
}
.dsf-pip-root[data-reduced="true"] .dsf-pip-halo {
  animation: none !important;
  opacity: 0.35 !important;
}
.dsf-pip-root[data-reduced="true"] .dsf-pip-spark-dot {
  animation: none !important;
}
`;

function copyStylesToPip(pipWin: Window, title: string, themeVars: Record<string, string>) {
  const doc = pipWin.document;
  doc.title = title;
  doc.documentElement.style.colorScheme = "dark";
  doc.documentElement.style.height = "100%";
  doc.body.style.margin = "0";
  doc.body.style.height = "100%";
  doc.body.style.overflow = "hidden";
  doc.body.style.background = "#070a11";

  for (const [k, v] of Object.entries(themeVars)) {
    doc.documentElement.style.setProperty(k, v);
  }

  // 复制主页面的样式表，保证字体、Tailwind 工具类与驾驶舱配色完全一致
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      if (sheet.cssRules) {
        const style = doc.createElement("style");
        let cssText = "";
        for (const rule of Array.from(sheet.cssRules)) {
          cssText += `${rule.cssText}\n`;
        }
        style.textContent = cssText;
        doc.head.appendChild(style);
      }
    } catch {
      if (sheet.href) {
        const link = doc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        doc.head.appendChild(link);
      }
    }
  }
}

export function useMiniPipController(opts: {
  title: string;
  themeVars: Record<string, string>;
  onFallbackWhisper: (reason: "unsupported" | "denied") => void;
}) {
  const [mode, setMode] = useState<MiniWindowMode>("closed");
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWinRef = useRef<Window | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const titleRef = useRef(opts.title);
  titleRef.current = opts.title;
  const themeVarsRef = useRef(opts.themeVars);
  themeVarsRef.current = opts.themeVars;
  const onFallbackRef = useRef(opts.onFallbackWhisper);
  onFallbackRef.current = opts.onFallbackWhisper;

  const close = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    const win = pipWinRef.current;
    pipWinRef.current = null;
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // ignore
      }
    }
    setPipContainer(null);
    setMode("closed");
  }, []);

  /** 必须由用户点击手势触发 */
  const toggle = useCallback(async () => {
    if (mode !== "closed") {
      close();
      return;
    }

    const docPip = (window as WindowWithDocPiP).documentPictureInPicture;
    if (!docPip || typeof docPip.requestWindow !== "function") {
      setMode("floating");
      onFallbackRef.current("unsupported");
      return;
    }

    try {
      const pipWin = await docPip.requestWindow({
        width: 344,
        height: 274,
      });
      copyStylesToPip(pipWin, titleRef.current, themeVarsRef.current);

      const mount = pipWin.document.createElement("div");
      mount.style.width = "100%";
      mount.style.height = "100%";
      pipWin.document.body.appendChild(mount);

      const onPageHide = () => {
        cleanupRef.current?.();
        cleanupRef.current = null;
        pipWinRef.current = null;
        setPipContainer(null);
        setMode("closed");
      };
      pipWin.addEventListener("pagehide", onPageHide);
      cleanupRef.current = () => {
        pipWin.removeEventListener("pagehide", onPageHide);
      };

      pipWinRef.current = pipWin;
      setPipContainer(mount);
      setMode("pip");
    } catch {
      // 沙盒 iframe 或权限被拒时自动降级为页内可拖动悬浮仪表，绝不报错白屏
      setMode("floating");
      onFallbackRef.current("denied");
    }
  }, [mode, close]);

  // 同步星球色相 CSS 变量与窗口标题至 PiP 文档
  useEffect(() => {
    const win = pipWinRef.current;
    if (!win || win.closed) return;
    win.document.title = opts.title;
    for (const [k, v] of Object.entries(opts.themeVars)) {
      win.document.documentElement.style.setProperty(k, v);
    }
  }, [opts.title, opts.themeVars]);

  // 主页面卸载或隐藏时彻底清理 PiP 监听器与窗口引用
  useEffect(() => {
    const onMainPageHide = () => {
      const win = pipWinRef.current;
      if (win && !win.closed) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("pagehide", onMainPageHide);
    return () => {
      window.removeEventListener("pagehide", onMainPageHide);
      cleanupRef.current?.();
      cleanupRef.current = null;
      const win = pipWinRef.current;
      pipWinRef.current = null;
      if (win && !win.closed) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return { mode, pipContainer, toggle, close };
}

/* ==================== 驾驶舱迷你仪表核心视图（PiP 与页内悬浮共享） ==================== */

function MiniGaugeContent({
  isFloating,
  reduced,
  onClose,
  onDragStart,
}: {
  isFloating: boolean;
  reduced: boolean;
  onClose: () => void;
  onDragStart?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const durationMs = useVoyage((s) => s.durationMs);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));

  const lang = useSave((s) => s.lang);
  const focusMin = useSave((s) => s.focusMin);
  const todos = useSave((s) => s.todos);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);

  const [sparkIds, setSparkIds] = useState<Record<string, number>>({});
  const sparkTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      sparkTimersRef.current.forEach((id) => window.clearTimeout(id));
      sparkTimersRef.current = [];
    };
  }, []);

  const st = sysTr(lang);
  const targetId = resolveTargetDestId(
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount
  );
  const dest = getDestination(phase === "focus" ? targetId : currentDestId);
  const destName = dest.text[lang].name;

  const isRest = phase === "rest";
  const isIdle = phase === "idle";
  const isPaused = !isIdle && !running;
  const totalSecs = isIdle
    ? DEBUG
      ? 10
      : focusMin * 60
    : Math.max(1, Math.round(durationMs / 1000));
  const shownSecs = isIdle ? totalSecs : secsLeft;
  const remainFrac = isIdle ? 1 : Math.min(1, Math.max(0, shownSecs / totalSecs));

  const R = 36;
  const CIRC = 2 * Math.PI * R;
  const dashOffset = CIRC * (1 - remainFrac);

  const ringStroke = isRest ? "#8fd2cc" : isPaused ? "#b8a991" : "#e5c48c";
  const phaseLabel =
    phase === "focus"
      ? running
        ? st.pipPhaseFocus
        : st.pipPhasePaused
      : phase === "rest"
        ? running
          ? st.pipPhaseRest
          : st.pipPhasePaused
        : st.pipPhaseIdle;

  // 稳定展示今日待办前 3 项，避免勾选瞬间列表跳动打断光点反馈
  const topTodos = useMemo(() => todos.slice(0, 3), [todos]);

  const toggleTodo = (id: string) => {
    const target = todos.find((t) => t.id === id);
    if (target && !target.done) {
      setSparkIds((prev) => ({ ...prev, [id]: Date.now() }));
      const tid = window.setTimeout(() => {
        setSparkIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }, 700);
      sparkTimersRef.current.push(tid);
    }
    updateSave((s) => ({
      todos: s.todos.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    }));
  };

  const handleSkip = () => {
    if (phase === "rest") voyage.skipRest();
    else if (phase === "focus") voyage.startBreak();
  };

  const primaryLabel = isIdle ? st.pipStart : running ? st.pipPause : st.pipResume;
  const skipLabel = isRest ? st.pipSkipRest : st.pipSkipToRest;

  return (
    <div
      data-reduced={reduced ? "true" : "false"}
      data-testid="mini-pip-instrument"
      data-phase={phase}
      className={`dsf-pip-root flex h-full w-full flex-col justify-between overflow-hidden p-3 text-[#cfd8e2] ${
        isFloating
          ? "rounded-[12px] border border-[#d8b27f]/30 shadow-[0_14px_38px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(248,224,182,0.12)]"
          : "border border-white/[0.08]"
      }`}
    >
      <style>{MINI_CSS}</style>

      {/* 顶部舱段抬头栏（悬浮模式可拖拽） */}
      <div
        onPointerDown={onDragStart}
        title={isFloating ? st.pipDragHint : undefined}
        className={`flex items-center justify-between gap-2 border-b border-white/[0.07] pb-1.5 ${
          isFloating ? "cursor-grab select-none touch-none active:cursor-grabbing" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="dsf-pip-phase-smooth h-1.5 w-1.5 shrink-0 rotate-45"
            style={{
              backgroundColor: ringStroke,
              boxShadow: running ? `0 0 8px ${ringStroke}` : "none",
            }}
          />
          <span
            className="dsf-pip-phase-smooth truncate text-[11px] font-medium tracking-[0.08em]"
            style={{ color: isRest ? "#b8e6e1" : "#ebd4ad" }}
          >
            {phaseLabel}
          </span>
          <span aria-hidden="true" className="text-[10px] text-[#5e6e7d]">
            ·
          </span>
          <span className="truncate font-mono-tech text-[10px] text-[#8d9dab]">{destName}</span>
        </div>

        <button
          type="button"
          data-testid="mini-pip-close-btn"
          onClick={onClose}
          aria-label={st.pipCloseAria}
          className="-mr-1.5 -my-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] text-[#8393a3] transition hover:bg-white/[0.08] hover:text-[#e5eef6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>

      {/* 中部主体：左侧环形呼吸仪表 + 右侧今日待办前 3 项 */}
      <div className="my-2 flex min-h-0 flex-1 items-center gap-3">
        {/* 环形计时仪表 */}
        <div className="relative flex h-[88px] w-[88px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 88 88" className="h-full w-full" aria-hidden="true">
            {/* 呼吸光晕环 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke={ringStroke}
              strokeWidth="6"
              strokeDasharray={CIRC}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 44 44)"
              className={`dsf-pip-phase-smooth ${running ? "dsf-pip-halo" : "opacity-20"}`}
            />
            {/* 底轨 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="2.4"
            />
            {/* 精确进度弧 */}
            <circle
              cx="44"
              cy="44"
              r={R}
              fill="none"
              stroke={ringStroke}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 44 44)"
              className="dsf-pip-phase-smooth"
              style={{
                transition:
                  "stroke-dashoffset 600ms cubic-bezier(0.37, 0, 0.63, 1), stroke 500ms cubic-bezier(0.37, 0, 0.63, 1)",
              }}
            />
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span
              data-testid="mini-pip-clock"
              className="font-mono-tech text-[17px] font-medium leading-none tracking-[0.06em] tabular-nums text-[#f0f5fa]"
            >
              {fmtClock(shownSecs)}
            </span>
          </div>
        </div>

        {/* 右侧待办前 3 项 */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center overflow-y-auto">
          <div className="mb-1 flex items-center justify-between text-[9.5px] font-mono-tech tracking-[0.14em] text-[#738392]">
            <span>{st.pipTodosHeading}</span>
            <span className="tabular-nums">
              {todos.filter((t) => t.done).length}/{todos.length}
            </span>
          </div>

          {topTodos.length === 0 ? (
            <p className="m-0 py-2 text-[11px] leading-snug text-[#6b7b89]">{st.pipTodosEmpty}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {topTodos.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={item.done}
                    onClick={() => toggleTodo(item.id)}
                    className="group relative flex min-h-[40px] w-full items-center gap-2 rounded-[5px] px-1.5 py-1 text-left transition hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/65"
                  >
                    <span
                      className={`relative flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border transition ${
                        item.done
                          ? "border-[#e0c39b]/65 bg-[#e0c39b]/22"
                          : "border-white/25 group-hover:border-[#e0c39b]/55"
                      }`}
                    >
                      {item.done && (
                        <span className="h-1.5 w-1.5 rounded-[1px] bg-[#f0d6a8] shadow-[0_0_6px_rgba(240,214,168,0.65)]" />
                      )}
                      {sparkIds[item.id] && (
                        <span
                          aria-hidden="true"
                          className="dsf-pip-spark-dot pointer-events-none absolute -inset-1.5 rounded-full border border-[#f2d6a2]"
                        />
                      )}
                    </span>
                    <span
                      className={`min-w-0 flex-1 truncate text-[11.5px] leading-tight transition ${
                        item.done
                          ? "text-[#637280] line-through decoration-white/20"
                          : "text-[#d5dee7]"
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 底部触控友好操作条（>= 40px 高度，键盘焦点清晰） */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="mini-pip-primary-btn"
          onClick={() => voyage.toggle()}
          aria-label={primaryLabel}
          className={`dsf-pip-phase-smooth flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[12px] font-medium tracking-[0.06em] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8c68b]/80 ${
            isRest
              ? "border-[#8fd2cc]/45 bg-[#8fd2cc]/14 text-[#d5f3f0] hover:bg-[#8fd2cc]/22"
              : "border-[#d8b27f]/45 bg-[#d8b27f]/14 text-[#f3dfb8] hover:bg-[#d8b27f]/22"
          }`}
        >
          {running ? (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
              <rect x="2" y="1.5" width="2.1" height="7" rx="0.5" />
              <rect x="5.9" y="1.5" width="2.1" height="7" rx="0.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
              <path d="M2.2 1.4 L8.6 5 L2.2 8.6 Z" />
            </svg>
          )}
          <span className="whitespace-nowrap">{primaryLabel}</span>
        </button>

        {!isIdle && (
          <button
            type="button"
            onClick={handleSkip}
            aria-label={skipLabel}
            className="flex min-h-[40px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-white/[0.12] bg-white/[0.03] px-3 text-[11.5px] text-[#b4c1ce] transition hover:border-white/22 hover:bg-white/[0.07] hover:text-[#e8eff6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
          >
            <svg
              viewBox="0 0 14 14"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 3.5l5 3.5-5 3.5V3.5z" />
              <path d="M10.5 3.5v7" />
            </svg>
            <span>{skipLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ==================== 外部渲染壳：自动在 PiP Portal 与可拖动页内悬浮间切换 ==================== */

export function MiniPipWindow({
  mode,
  pipContainer,
  reduced,
  themeVars,
  onClose,
}: {
  mode: MiniWindowMode;
  pipContainer: HTMLElement | null;
  reduced: boolean;
  themeVars: Record<string, string>;
  onClose: () => void;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [mode]);

  const handleDragStart = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    const clamp = (x: number, y: number) => ({
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - rect.width - 8)),
      y: Math.min(Math.max(52, y), Math.max(52, window.innerHeight - rect.height - 8)),
    });

    const onMove = (ev: PointerEvent) => {
      const next = clamp(ev.clientX - offsetX, ev.clientY - offsetY);
      setPos(next);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  }, []);

  if (mode === "closed") return null;

  if (mode === "pip" && pipContainer) {
    return createPortal(
      <MiniGaugeContent isFloating={false} reduced={reduced} onClose={onClose} />,
      pipContainer
    );
  }

  // 自动降级：页内可拖动悬浮驾驶舱小组件
  const floatStyle: CSSProperties = {
    ...(themeVars as CSSProperties),
    ...(pos
      ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
      : { right: 16, top: 58 }),
  };

  return (
    <div
      ref={boxRef}
      role="region"
      aria-label="Floating Mini Instrument"
      style={floatStyle}
      className="fixed z-30 h-[274px] w-[min(344px,calc(100vw-24px))]"
    >
      <MiniGaugeContent
        isFloating
        reduced={reduced}
        onClose={onClose}
        onDragStart={handleDragStart}
      />
    </div>
  );
}
~~~~

### 8. `src/components/SaveSyncSection.tsx`（新增，共 515 行）

~~~~tsx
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
~~~~

### 9. `scripts/fuzz-save-recovery.ts`（新增，共 296 行）

~~~~ts
/**
 * 防御式存档模糊测试脚本
 * 喂入 300+ 组随机损坏、极端边界、巨型数组、错误类型、旧版本结构，
 * 断言 parseAndHealSave 与 inspectImportJson 永不抛异常且永远输出合法的 SaveData。
 *
 * 运行方式：npx --yes tsx scripts/fuzz-save-recovery.ts
 */

import assert from "node:assert/strict";
import {
  CURRENT_SAVE_VERSION,
  MAX_TAKEAWAYS,
  MAX_TODOS,
  createExportEnvelope,
  inspectImportJson,
  parseAndHealSave,
  type SaveData,
} from "../src/game/saveSchema";

// 确定性伪随机生成器（便于复现）
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261204);

function assertValidSave(data: SaveData, label: string) {
  assert.equal(data.v, CURRENT_SAVE_VERSION, `[${label}] schema version`);
  assert.ok(data.lang === "en" || data.lang === "zh", `[${label}] lang`);
  assert.ok(Number.isFinite(data.focusMin) && data.focusMin >= 1 && data.focusMin <= 180, `[${label}] focusMin`);
  assert.ok(Number.isFinite(data.breakMin) && data.breakMin >= 1 && data.breakMin <= 60, `[${label}] breakMin`);
  assert.ok(Number.isFinite(data.channel) && data.channel >= 0 && data.channel <= 3, `[${label}] channel`);
  assert.ok(Number.isFinite(data.legFrac) && data.legFrac >= 0 && data.legFrac < 1, `[${label}] legFrac`);
  assert.ok(Number.isFinite(data.totalKm) && data.totalKm >= 0 && data.totalKm <= 1e15, `[${label}] totalKm`);
  assert.ok(Number.isFinite(data.totalLy) && data.totalLy >= 0 && data.totalLy <= 1e12, `[${label}] totalLy`);
  assert.ok(Number.isFinite(data.totalFocusSec) && data.totalFocusSec >= 0 && data.totalFocusSec <= 1e10, `[${label}] totalFocusSec`);
  assert.ok(Number.isInteger(data.sessions) && data.sessions >= 0, `[${label}] sessions`);
  assert.ok(Array.isArray(data.todos) && data.todos.length <= MAX_TODOS, `[${label}] todos`);
  assert.ok(Array.isArray(data.takeaways) && data.takeaways.length <= MAX_TAKEAWAYS, `[${label}] takeaways`);
  assert.ok(Array.isArray(data.unlockedSectors) && data.unlockedSectors.includes("sol"), `[${label}] sectors`);
  assert.ok(typeof data.unlockedAt === "object" && data.unlockedAt !== null && typeof data.unlockedAt.earth === "number", `[${label}] unlockedAt.earth`);
  assert.ok(typeof data.vol === "object" && data.vol !== null, `[${label}] vol`);
  for (const k of ["master", "music", "engine", "pad", "spark"] as const) {
    assert.ok(Number.isFinite(data.vol[k]) && data.vol[k] >= 0 && data.vol[k] <= 1, `[${label}] vol.${k}`);
  }
  assert.ok(typeof data.wakeLockEnabled === "boolean", `[${label}] wakeLockEnabled`);
  assert.ok(typeof data.notificationsEnabled === "boolean", `[${label}] notificationsEnabled`);
  // 确认输出可安全再次序列化
  const reserialized = JSON.stringify(data);
  assert.ok(reserialized.length > 0, `[${label}] re-serializable`);
}

const curatedCases: Array<{ name: string; raw: string }> = [
  { name: "empty_string", raw: "" },
  { name: "whitespace_only", raw: "   \n\t  " },
  { name: "half_json_object", raw: '{"v":1,"lang":"zh","todos":[{"id":"1","text":"abc"' },
  { name: "half_json_array", raw: "[1, 2, 3" },
  { name: "null_literal", raw: "null" },
  { name: "number_literal", raw: "123456789" },
  { name: "boolean_literal", raw: "true" },
  { name: "string_literal", raw: '"deep-space-freight"' },
  { name: "array_root", raw: '[{"v":1}]' },
  { name: "unicode_garbage", raw: "\u0000\uFFFD🚀💥{broken}" },
  { name: "oversized_payload_600kb", raw: `{"v":1,"todos":[{"id":"x","text":"${"A".repeat(600_000)}"}]}` },
  {
    name: "extreme_numbers_and_negatives",
    raw: JSON.stringify({
      v: -5,
      focusMin: -1e9,
      breakMin: 1e308,
      arrived: -42,
      totalKm: Number.MAX_VALUE,
      totalLy: -999999999,
      totalFocusSec: 1e200,
      sessions: -1,
      waters: 999999999999,
      legFrac: 99,
      channel: -3,
      vol: { master: -10, music: 500, engine: null, pad: "loud", spark: [] },
    }),
  },
  {
    name: "wrong_types_everywhere",
    raw: JSON.stringify({
      v: "two",
      lang: 123,
      autoPause: "yes",
      showTime: {},
      ecoSky: [],
      starChartMode: 404,
      muted: "false",
      currentDestId: 999,
      plannedDestId: { id: "mars" },
      unlockedSectors: "frontier",
      keepsakes: { astrolabe: true },
      today: "yesterday",
      focusHistory: [1, 2, 3],
      unlockedAt: ["earth", "mars"],
      todos: { not: "array" },
      takeaways: "just a string",
      dailyPlans: ["bad"],
      phenomena: "none",
      starlightAura: { id: "invalid_phenom", expiresAt: "tomorrow" },
      wakeLockEnabled: "always",
      notificationsEnabled: 1,
    }),
  },
  {
    name: "giant_arrays_5000_items",
    raw: JSON.stringify({
      v: 1,
      todos: Array.from({ length: 5000 }, (_, i) => ({
        id: i % 3 === 0 ? "same" : String(i),
        text: `Item ${i} ${"x".repeat(200)}`,
        done: i % 2 === 0,
      })),
      takeaways: Array.from({ length: 5000 }, (_, i) => ({
        id: String(i),
        text: `Note ${i}`,
        bodyId: i % 2 === 0 ? "mars" : "unknown_planet",
        durationMin: i * 10,
        createdAt: Date.now() - i * 1000,
      })),
    }),
  },
  {
    name: "legacy_v0_minimal",
    raw: JSON.stringify({ arrived: 5, totalKm: 1_234_567, sessions: 5 }),
  },
  {
    name: "legacy_v1_full_expanse",
    raw: JSON.stringify({
      v: 1,
      lang: "zh",
      arrived: 9,
      currentDestId: "exo_proxima",
      unlockedAt: { earth: 1000, pluto: 2000, exo_proxima: 3000 },
      totalLy: 4.24,
      sessions: 9,
    }),
  },
  {
    name: "future_v99_forward_compat",
    raw: JSON.stringify({
      v: 99,
      lang: "zh",
      focusMin: 35,
      sessions: 12,
      unknownFutureField: { nested: [1, 2, 3] },
    }),
  },
  {
    name: "prototype_pollution_attempt",
    raw: '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"v":1,"lang":"zh"}',
  },
];

const randomValues: Array<() => unknown> = [
  () => null,
  () => undefined,
  () => true,
  () => false,
  () => 0,
  () => -1,
  () => -999999999,
  () => 1e308,
  () => 3.14159,
  () => "",
  () => "zh",
  () => "en",
  () => "invalid_enum_" + Math.floor(rand() * 100),
  () => "x".repeat(Math.floor(rand() * 400)),
  () => [],
  () => [null, 1, "bad", { id: 123, text: 456 }],
  () => ({}),
  () => ({ a: 1, b: "str", c: null }),
  () => ({ id: "mars", text: "ok", done: true }),
];

const allKeys = [
  "v", "lang", "focusMin", "breakMin", "autoPause", "showTime", "ecoSky", "starChartMode",
  "vol", "muted", "channel", "arrived", "currentDestId", "plannedDestId", "unlockedSectors",
  "frontierCount", "keepsakes", "legFrac", "totalKm", "totalLy", "totalFocusSec", "sessions",
  "today", "focusHistory", "unlockedAt", "waters", "lampOn", "todos", "takeaways",
  "seenCards", "seenConstellations", "seenJournalGuide", "seenOnboarding", "dailyPlans",
  "phenomena", "seenPhenomena", "cosmicDew", "starlightAura", "wakeLockEnabled",
  "notificationsEnabled", "updatedAt",
];

let totalCases = 0;
let corruptedCount = 0;
let healedCount = 0;
let migratedCount = 0;
let okCount = 0;

// 1) 运行精选极端用例
for (const c of curatedCases) {
  const res = parseAndHealSave(c.raw);
  assertValidSave(res.data, c.name);
  // 同时测试 inspectImportJson 永不抛异常
  const imp = inspectImportJson(c.raw);
  if (imp.ok) assertValidSave(imp.data, `import:${c.name}`);
  totalCases++;
  if (res.status === "corrupted") corruptedCount++;
  else if (res.status === "healed") healedCount++;
  else if (res.status === "migrated") migratedCount++;
  else okCount++;
}

// 2) 运行 300 组随机变异 / 截断 / 随机类型对象
for (let i = 0; i < 300; i++) {
  const mode = i % 4;
  let raw: string;
  if (mode === 0) {
    // 随机键 + 随机类型值
    const obj: Record<string, unknown> = {};
    const keyCount = 1 + Math.floor(rand() * 16);
    for (let k = 0; k < keyCount; k++) {
      const key = allKeys[Math.floor(rand() * allKeys.length)];
      obj[key] = randomValues[Math.floor(rand() * randomValues.length)]();
    }
    raw = JSON.stringify(obj);
  } else if (mode === 1) {
    // 截断的半截 JSON
    const base = JSON.stringify(
      createExportEnvelope(parseAndHealSave('{"v":1,"lang":"zh","sessions":4}').data)
    );
    const cut = Math.floor(rand() * base.length);
    raw = base.slice(0, cut);
  } else if (mode === 2) {
    // 损坏字符注入
    const chars = '{}[]":,0123456789nulltruefalseNaNInfinity\\/\n\t ';
    const len = 1 + Math.floor(rand() * 120);
    let s = "";
    for (let j = 0; j < len; j++) {
      s += chars[Math.floor(rand() * chars.length)];
    }
    raw = s;
  } else {
    // 合法结构 + 随机子字段破坏
    const obj: Record<string, unknown> = {
      v: Math.floor(rand() * 4),
      lang: rand() > 0.5 ? "zh" : "en",
      focusMin: (rand() - 0.3) * 300,
      breakMin: (rand() - 0.3) * 120,
      totalKm: (rand() - 0.2) * 1e16,
      sessions: Math.floor((rand() - 0.2) * 500),
      todos: Array.from({ length: Math.floor(rand() * 30) }, () =>
        randomValues[Math.floor(rand() * randomValues.length)]()
      ),
      unlockedAt: randomValues[Math.floor(rand() * randomValues.length)](),
      dailyPlans: { "2026-12-04": randomValues[Math.floor(rand() * randomValues.length)]() },
    };
    raw = JSON.stringify(obj);
  }

  const res = parseAndHealSave(raw);
  assertValidSave(res.data, `fuzz-${i}`);
  const imp = inspectImportJson(raw);
  if (imp.ok) assertValidSave(imp.data, `fuzz-import-${i}`);

  totalCases++;
  if (res.status === "corrupted") corruptedCount++;
  else if (res.status === "healed") healedCount++;
  else if (res.status === "migrated") migratedCount++;
  else okCount++;
}

// 确认没有原型污染
assert.equal(({} as Record<string, unknown>).polluted, undefined, "no prototype pollution");

console.log(
  JSON.stringify(
    {
      pass: true,
      totalCases,
      breakdown: {
        corrupted: corruptedCount,
        healed: healedCount,
        migrated: migratedCount,
        ok: okCount,
      },
      uncaughtExceptions: 0,
    },
    null,
    2
  )
);
~~~~

### 10. `scripts/verify-save-and-pip.sh`（新增，共 313 行）

~~~~bash
#!/usr/bin/env bash
set -euo pipefail

# 自动化浏览器验证脚本：存档健壮性、导出导入、禁用存储降级、PiP 降级与回归检查
# 使用容器内置 playwright-cli（无头 Chromium），不引入外部依赖

URL="${1:-http://localhost:3000/?autostart=1}"
OUT_DIR=".playwright-cli"
mkdir -p "$OUT_DIR"

cleanup() {
  playwright-cli close >/dev/null 2>&1 || true
}
trap cleanup EXIT

# 生成用于导入一致性测试的标准 v2 导出存档样本
cat > "$OUT_DIR/sample-export-save.json" <<'EOF'
{
  "app": "deep-space-freight",
  "schemaVersion": 2,
  "exportedAt": 1765000000000,
  "save": {
    "v": 2,
    "lang": "zh",
    "focusMin": 30,
    "breakMin": 5,
    "autoPause": false,
    "showTime": true,
    "starChartMode": "subtle",
    "ecoSky": true,
    "wakeLockEnabled": true,
    "notificationsEnabled": false,
    "vol": { "master": 0.72, "engine": 0.5, "rain": 0.4, "radio": 0.6 },
    "muted": true,
    "channel": 1,
    "waters": 4,
    "lampOn": true,
    "currentDestId": "mars",
    "plannedDestId": null,
    "unlockedSectors": ["sol"],
    "frontierCount": 0,
    "keepsakes": [],
    "bodyIdx": 2,
    "totalKm": 54321000,
    "totalLy": 0,
    "totalFocusSec": 7200,
    "sessions": 6,
    "today": { "date": "2026-12-04", "focusSec": 1800, "km": 12000000, "ly": 0, "sessions": 1 },
    "unlockedAt": {
      "moon": 1764900000000,
      "venus": 1764910000000,
      "mars": 1764920000000,
      "jupiter": 1764930000000
    },
    "seenCards": 4,
    "seenConstellations": 1,
    "seenOnboarding": true,
    "todos": [
      { "id": "t-check-1", "text": "校验引力波航行日志", "done": false },
      { "id": "t-check-2", "text": "擦拭观测舷窗星尘", "done": false },
      { "id": "t-check-3", "text": "归档火星靠港明信片", "done": true }
    ],
    "dailyPlans": {},
    "focusHistory": {},
    "takeaways": [],
    "phenomena": {},
    "seenPhenomena": 0,
    "starlightAura": null,
    "updatedAt": 1765000000000
  }
}
EOF

JS_CODE=$(cat <<'JS'
async (page) => {
  const TARGET_URL = "__TARGET_URL__";
  const results = {
    corruptedRecovery: false,
    exportImportConsistency: false,
    pipFallbackAndSync: false,
    disabledStorageFallback: false,
    reducedMotion: false,
    visibilityCycle: false,
    halfScreenLayout: false,
    highDpi: false,
    consoleErrors: [],
    pageErrors: [],
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!text.includes("WebSocket") && !text.includes("hmr")) {
        results.consoleErrors.push(text);
      }
    }
  });
  page.on("pageerror", (err) => results.pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });

  /* 1. 损坏存档恢复 + 自动备份 */
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("deep-space-freight:v1", '{"v":1,"totalKm":12345,"todos":[{"id":"broken');
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="recovery-banner"]', { timeout: 25000 });
  await page.screenshot({ path: ".playwright-cli/verify-r1-recovery-banner.png", animations: "disabled", timeout: 60000 });

  // 点击“去设置查看 / Open Settings”进入日志与设置抽屉
  await page.click('[data-testid="recovery-banner"] button');
  await page.waitForSelector('[data-testid="save-sync-section"]', { timeout: 6000 });
  const backupCountAfterRecovery = await page.locator('[data-testid="save-backup-list"] li').count();
  if (backupCountAfterRecovery < 1) {
    throw new Error("Expected at least 1 backup entry after corrupted recovery, got " + backupCountAfterRecovery);
  }
  await page.locator('[data-testid="save-sync-section"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.screenshot({ path: ".playwright-cli/verify-r1-recovery-settings.png", animations: "disabled", timeout: 60000 });
  results.corruptedRecovery = true;

  // ==================== 2. 导出与导入一致性 + 导入前自动备份 ====================
  await page.setInputFiles('[data-testid="save-import-input"]', ".playwright-cli/sample-export-save.json");
  await page.waitForSelector('[data-testid="import-preview-card"]', { timeout: 5000 });
  const previewText = await page.locator('[data-testid="import-preview-card"]').innerText();
  if (!previewText.includes("4") || !previewText.includes("6")) {
    throw new Error("Import preview missing expected summary fields: " + previewText);
  }
  await page.locator('[data-testid="import-preview-card"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: ".playwright-cli/verify-r1-import-preview.png", animations: "disabled", timeout: 60000 });
  await page.click('[data-testid="import-confirm-btn"]');
  await page.waitForTimeout(350);

  // 触发导出并保存真实导出文件，再重新导入验证往返一致性
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 25000 }),
    page.click('[data-testid="export-save-btn"]', { timeout: 25000 }),
  ]);
  const dlFilename = download.suggestedFilename();
  if (!dlFilename.startsWith("deep-space-freight-save-")) {
    throw new Error("Unexpected export filename: " + dlFilename);
  }
  await download.saveAs(".playwright-cli/exported-roundtrip.json");

  // 用真实导出的文件再次预览并确认导入，验证导出-导入闭环完全一致
  await page.setInputFiles('[data-testid="save-import-input"]', ".playwright-cli/exported-roundtrip.json");
  await page.waitForSelector('[data-testid="import-preview-card"]', { timeout: 5000 });
  await page.click('[data-testid="import-confirm-btn"]');
  await page.waitForTimeout(700);

  const persisted = await page.evaluate(() => {
    const raw = localStorage.getItem("deep-space-freight:v1");
    return raw ? JSON.parse(raw) : null;
  });
  if (
    !persisted ||
    persisted.v !== 2 ||
    persisted.totalKm !== 54321000 ||
    persisted.sessions !== 6 ||
    persisted.todos.length !== 3 ||
    persisted.currentDestId !== "mars"
  ) {
    throw new Error("Export/import round-trip save mismatch: " + JSON.stringify(persisted));
  }
  const backupCountAfterImport = await page.locator('[data-testid="save-backup-list"] li').count();
  if (backupCountAfterImport < 3) {
    throw new Error("Expected backup ring buffer to hold 3 entries (1 corrupted + 2 pre-import), got " + backupCountAfterImport);
  }
  results.exportImportConsistency = true;

  // 关闭设置抽屉
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  // ==================== 3. PiP 不支持时的降级 + 双向实时同步 ====================
  await page.evaluate(() => {
    try {
      delete window.documentPictureInPicture;
    } catch {}
  });
  await page.click('[data-testid="toolbar-pip-btn"]');
  await page.waitForSelector('[data-testid="mini-pip-instrument"]', { timeout: 5000 });

  // 勾选第一条待办并启动计时
  const firstTodoBtn = page.locator('[data-testid="mini-pip-instrument"] button[role="checkbox"]').first();
  const todoBefore = await firstTodoBtn.getAttribute("aria-checked");
  await firstTodoBtn.click();
  await page.waitForTimeout(180);
  const todoAfter = await firstTodoBtn.getAttribute("aria-checked");
  if (todoBefore === todoAfter) {
    throw new Error("Mini window todo checkbox did not toggle state");
  }

  // 点击迷你窗“开始”按钮启动专注计时
  await page.click('[data-testid="mini-pip-primary-btn"]', { timeout: 25000 });
  await page.waitForTimeout(450);
  const phaseAttr = await page.evaluate(
    () => document.querySelector('[data-testid="mini-pip-instrument"]')?.getAttribute("data-phase")
  );
  if (phaseAttr !== "focus") {
    throw new Error("Expected mini window phase to switch to focus, got " + phaseAttr);
  }
  await page.screenshot({ path: ".playwright-cli/verify-r1-pip-floating.png", animations: "disabled", timeout: 60000 });

  // 关闭迷你窗并确认状态未丢失（重新打开检查仍为 focus）
  await page.click('[data-testid="mini-pip-close-btn"]');
  await page.waitForTimeout(200);
  const miniCountClosed = await page.evaluate(
    () => document.querySelectorAll('[data-testid="mini-pip-instrument"]').length
  );
  if (miniCountClosed !== 0) {
    throw new Error("Mini window did not close cleanly");
  }
  await page.click('[data-testid="toolbar-pip-btn"]');
  await page.waitForSelector('[data-testid="mini-pip-instrument"]', { timeout: 10000 });
  const phaseAfterReopen = await page.evaluate(
    () => document.querySelector('[data-testid="mini-pip-instrument"]')?.getAttribute("data-phase")
  );
  if (phaseAfterReopen !== "focus") {
    throw new Error("State lost after closing mini window: " + phaseAfterReopen);
  }
  results.pipFallbackAndSync = true;

  // ==================== 4. 回归：prefers-reduced-motion + 半屏 + 页面隐藏再恢复 ====================
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () => document.querySelector(".app")?.getAttribute("data-reduced") === "true",
    { timeout: 8000 }
  );
  results.reducedMotion = true;

  // 半屏回归检查（720x900）— 先在迷你窗点击暂停，同时验证暂停按钮与半屏无溢出
  await page.click('[data-testid="mini-pip-primary-btn"]', { timeout: 10000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 720, height: 900 });
  await page.waitForTimeout(300);
  const overflowHalf = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflowHalf > 2) {
    throw new Error("Horizontal overflow detected at 720x900: " + overflowHalf);
  }
  await page.screenshot({
    path: ".playwright-cli/verify-r1-halfscreen.png",
    animations: "disabled",
    timeout: 60000,
  });
  results.halfScreenLayout = true;

  // 模拟页面隐藏与恢复可见（触发立即落盘与恢复流程，确保不抛异常，并还原原生 hidden 属性）
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  results.visibilityCycle = true;

  // 停放主标签页，避免两个无头 Canvas 上下文争抢容器软件渲染 CPU
  await page.goto("about:blank");

  // ==================== 5. 禁用 localStorage 内存降级 + 高 DPI（2x） ====================
  const browser = page.context().browser();
  const restrictedCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  await restrictedCtx.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage disabled in sandbox", "SecurityError");
      },
    });
  });
  const restrictedPage = await restrictedCtx.newPage();
  restrictedPage.on("pageerror", (err) => results.pageErrors.push("restricted: " + String(err)));
  await restrictedPage.goto(TARGET_URL, { waitUntil: "domcontentloaded" });
  await restrictedPage.waitForSelector('[data-testid="memory-mode-badge"]', { timeout: 25000 });
  const badgeText = await restrictedPage.locator('[data-testid="memory-mode-badge"]').innerText();
  if (!badgeText.includes("本次进度无法保存") && !badgeText.includes("Progress won")) {
    throw new Error("Unexpected memory mode badge text: " + badgeText);
  }
  const dpr = await restrictedPage.evaluate(() => window.devicePixelRatio);
  if (dpr !== 2) {
    throw new Error("Expected devicePixelRatio 2, got " + dpr);
  }
  await restrictedPage.screenshot({
    path: ".playwright-cli/verify-r1-memory-fallback.png",
    animations: "disabled",
    timeout: 60000,
  });
  await restrictedCtx.close();
  results.disabledStorageFallback = true;
  results.highDpi = true;

  if (results.pageErrors.length > 0) {
    throw new Error("Uncaught page errors: " + results.pageErrors.join(" | "));
  }
  return results;
}
JS
)

JS_CODE="${JS_CODE/__TARGET_URL__/$URL}"

echo "[verify] Launching headless Chromium via playwright-cli..."
playwright-cli open "$URL" --browser=chromium >/dev/null
playwright-cli run-code "$JS_CODE"
echo "[verify] All browser checks passed!"
~~~~

### 11. `src/game/save.ts`（修改，共 588 行）

~~~~ts
import { useSyncExternalStore } from "react";
import {
  getBotanicalTier,
  isValidDestinationId,
  type BotanicalTier,
} from "../data/destinations";
import {
  getPhenomenon,
  type PhenomenonId,
  type PhenomenonRecord,
} from "../data/phenomena";
import { emptyDailyPlan, type DailyPlan } from "./ritual";
import {
  CURRENT_SAVE_VERSION,
  MAX_TAKEAWAYS,
  createExportEnvelope,
  dayKey,
  freshSave,
  inspectImportJson,
  parseAndHealSave,
  pushBackupEntry,
  sanitizeBackupsList,
  type BackupReason,
  type ImportPreviewResult,
  type LearningTakeaway,
  type SaveBackupEntry,
  type SaveData,
  type SaveSummary,
  type Today,
  type Todo,
  type Volumes,
} from "./saveSchema";

export {
  CURRENT_SAVE_VERSION,
  dayKey,
  type BackupReason,
  type ImportPreviewResult,
  type LearningTakeaway,
  type SaveBackupEntry,
  type SaveData,
  type SaveSummary,
  type Today,
  type Todo,
  type Volumes,
};

export const DEBUG =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("debug") === "1";

const KEY = DEBUG ? "deep-space-freight:v1:debug" : "deep-space-freight:v1";
const BACKUPS_KEY = `${KEY}:backups`;
const SYNC_CHANNEL = DEBUG ? "deep-space-freight:sync:debug" : "deep-space-freight:sync";
const DEBOUNCE_MS = 500;
const MAX_WAIT_MS = 2000;
const RETRY_DELAY_MS = 1200;

export type StorageStatus = "persistent" | "memory_fallback" | "quota_warning";

export interface StorageMeta {
  status: StorageStatus;
  schemaVersion: number;
  backups: SaveBackupEntry[];
  recoveryNotice: { reason: "corrupted" | "healed"; backupId?: string } | null;
  otherTabRunning: boolean;
  otherTabDismissed: boolean;
  lastSyncedAt: number | null;
}

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* ==================== 底层存储封装（自动探测 + 内存降级） ==================== */

function probeLocalStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const ls = window.localStorage;
    const probeKey = `${KEY}:__probe__`;
    ls.setItem(probeKey, "1");
    const ok = ls.getItem(probeKey) === "1";
    ls.removeItem(probeKey);
    return ok;
  } catch {
    return false;
  }
}

function safeGetItem(k: string): { ok: true; value: string | null } | { ok: false } {
  if (typeof window === "undefined") return { ok: false };
  try {
    return { ok: true, value: window.localStorage.getItem(k) };
  } catch {
    return { ok: false };
  }
}

function safeSetItem(k: string, val: string): { ok: true } | { ok: false; isQuota: boolean } {
  if (typeof window === "undefined") return { ok: false, isQuota: false };
  try {
    window.localStorage.setItem(k, val);
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.code === 1014);
    return { ok: false, isQuota };
  }
}

function loadBackupsFromStorage(): SaveBackupEntry[] {
  const res = safeGetItem(BACKUPS_KEY);
  if (!res.ok || !res.value) return [];
  try {
    return sanitizeBackupsList(JSON.parse(res.value));
  } catch {
    return [];
  }
}

function persistBackups(list: SaveBackupEntry[]): boolean {
  const r = safeSetItem(BACKUPS_KEY, JSON.stringify(list));
  return r.ok;
}

/* ==================== 启动加载、迁移与损坏备份 ==================== */

let storageStatus: StorageStatus = probeLocalStorage() ? "persistent" : "memory_fallback";
let backups: SaveBackupEntry[] = storageStatus === "persistent" ? loadBackupsFromStorage() : [];
let recoveryNotice: StorageMeta["recoveryNotice"] = null;
let otherTabRunning = false;
let otherTabDismissed = false;
let lastSyncedAt: number | null = null;
let localTimerRunning = false;

function buildMeta(): StorageMeta {
  return {
    status: storageStatus,
    schemaVersion: CURRENT_SAVE_VERSION,
    backups,
    recoveryNotice,
    otherTabRunning,
    otherTabDismissed,
    lastSyncedAt,
  };
}

let metaSnap: StorageMeta = buildMeta();
const metaSubs = new Set<() => void>();

function emitMeta() {
  metaSnap = buildMeta();
  metaSubs.forEach((f) => f());
}

function recordBackup(raw: string, reason: BackupReason): SaveBackupEntry | undefined {
  if (!raw || raw.trim().length === 0) return undefined;
  const next = pushBackupEntry(backups, raw, reason, Date.now());
  backups = next;
  if (storageStatus !== "memory_fallback") {
    persistBackups(backups);
  }
  emitMeta();
  return backups[0];
}

function initialLoad(): SaveData {
  const base = freshSave();
  if (storageStatus === "memory_fallback") {
    return base;
  }
  const read = safeGetItem(KEY);
  if (!read.ok) {
    storageStatus = "memory_fallback";
    emitMeta();
    return base;
  }
  if (read.value === null) {
    return base;
  }

  const healed = parseAndHealSave(read.value);
  if (healed.status === "corrupted" || healed.shouldBackup) {
    const entry = recordBackup(read.value, "corrupted");
    recoveryNotice = {
      reason: healed.status === "corrupted" ? "corrupted" : "healed",
      backupId: entry?.id,
    };
    // 立刻用自愈后的干净存档覆盖，避免下次启动重复报警
    safeSetItem(KEY, JSON.stringify(healed.data));
    emitMeta();
  } else if (healed.status === "migrated") {
    // 无损迁移后写回新版本格式
    safeSetItem(KEY, JSON.stringify(healed.data));
  }
  return healed.data;
}

let state: SaveData = initialLoad();
const subs = new Set<() => void>();

/* ==================== 写入策略：防抖 500ms + maxWait + 重试降级 ==================== */

let debounceTimer: number | undefined;
let firstDirtyAt = 0;
let dirty = false;
let retryTimer: number | undefined;
let retryAttempted = false;

type SyncMessage =
  | { type: "save_updated"; tabId: string; updatedAt: number; payload: string }
  | { type: "timer_state"; tabId: string; running: boolean; phase: string }
  | { type: "timer_probe"; tabId: string };

let bc: BroadcastChannel | null = null;

function postSync(msg: SyncMessage) {
  if (!bc) return;
  try {
    bc.postMessage(msg);
  } catch {
    // 忽略通道已关闭等异常
  }
}

function persistNow(fromRetry = false) {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  firstDirtyAt = 0;
  dirty = false;

  const serialized = JSON.stringify(state);
  if (storageStatus === "memory_fallback") {
    postSync({ type: "save_updated", tabId: TAB_ID, updatedAt: state.updatedAt, payload: serialized });
    return;
  }

  let res = safeSetItem(KEY, serialized);
  if (!res.ok && res.isQuota && backups.length > 1) {
    // 配额满时先清理最旧的备份，再重试一次
    backups = backups.slice(0, backups.length - 1);
    persistBackups(backups);
    res = safeSetItem(KEY, serialized);
    if (res.ok) {
      storageStatus = "quota_warning";
      emitMeta();
    }
  }

  if (res.ok) {
    retryAttempted = false;
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    postSync({ type: "save_updated", tabId: TAB_ID, updatedAt: state.updatedAt, payload: serialized });
    return;
  }

  // 写入失败：先短延迟重试一次，再次失败则降级到内存模式（不阻断使用）
  if (!fromRetry && !retryAttempted && typeof window !== "undefined") {
    dirty = true;
    retryAttempted = true;
    retryTimer = window.setTimeout(() => {
      retryTimer = undefined;
      persistNow(true);
    }, RETRY_DELAY_MS);
  } else {
    storageStatus = "memory_fallback";
    emitMeta();
  }
}

function schedulePersist() {
  if (typeof window === "undefined") return;
  dirty = true;
  const now = Date.now();
  if (firstDirtyAt === 0) firstDirtyAt = now;
  const elapsed = now - firstDirtyAt;
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  const delay = elapsed >= MAX_WAIT_MS ? 0 : Math.min(DEBOUNCE_MS, MAX_WAIT_MS - elapsed);
  debounceTimer = window.setTimeout(() => persistNow(false), delay);
}

export const flushSave = (force = false) => {
  if (typeof window === "undefined") return;
  if (!force && !dirty && debounceTimer === undefined && retryTimer === undefined) {
    return;
  }
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  if (retryTimer !== undefined) {
    window.clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  persistNow(false);
};

/* ==================== 多标签页同步（BroadcastChannel + storage 降级） ==================== */

function adoptExternalPayload(raw: string, incomingUpdatedAt?: number) {
  const parsed = parseAndHealSave(raw);
  if (parsed.status === "corrupted") return;
  const extTs = incomingUpdatedAt ?? parsed.data.updatedAt;
  // 仅当远端时间戳不早于本地，避免旧快照倒灌覆盖
  if (extTs > 0 && state.updatedAt > 0 && extTs < state.updatedAt) return;
  state = parsed.data;
  lastSyncedAt = Date.now();
  subs.forEach((f) => f());
  emitMeta();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    flushSave();
    if (localTimerRunning) {
      postSync({ type: "timer_state", tabId: TAB_ID, running: false, phase: "idle" });
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushSave();
  });

  // 1) storage 事件（跨标签页回退方案）
  window.addEventListener("storage", (ev) => {
    if (ev.key === KEY && typeof ev.newValue === "string") {
      adoptExternalPayload(ev.newValue);
    } else if (ev.key === BACKUPS_KEY && typeof ev.newValue === "string") {
      try {
        backups = sanitizeBackupsList(JSON.parse(ev.newValue));
        emitMeta();
      } catch {
        // ignore
      }
    }
  });

  // 2) BroadcastChannel（零轮询实时同步 + 多标签页计时状态感知）
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.addEventListener("message", (ev: MessageEvent<SyncMessage>) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object" || msg.tabId === TAB_ID) return;
        if (msg.type === "save_updated" && typeof msg.payload === "string") {
          adoptExternalPayload(msg.payload, msg.updatedAt);
        } else if (msg.type === "timer_state") {
          otherTabRunning = Boolean(msg.running);
          if (otherTabRunning) otherTabDismissed = false;
          emitMeta();
        } else if (msg.type === "timer_probe" && localTimerRunning) {
          postSync({ type: "timer_state", tabId: TAB_ID, running: true, phase: "focus" });
        }
      });
      // 启动时轻量探测一次是否有其他标签页正在计时（无轮询）
      postSync({ type: "timer_probe", tabId: TAB_ID });
    } catch {
      bc = null;
    }
  }
}

export function broadcastTimerState(running: boolean, phase: string) {
  localTimerRunning = running;
  postSync({ type: "timer_state", tabId: TAB_ID, running, phase });
}

/* ==================== 状态读写与业务更新 API（保持原签名兼容） ==================== */

export const getSave = () => state;

export function updateSave(patch: Partial<SaveData> | ((s: SaveData) => Partial<SaveData>)) {
  let next = state;
  if (next.today.date !== dayKey()) {
    next = { ...next, today: { date: dayKey(), focusSec: 0, km: 0, ly: 0, sessions: 0 } };
  }
  const p = typeof patch === "function" ? patch(next) : patch;
  state = { ...next, ...p, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  schedulePersist();
  subs.forEach((f) => f());
}

/** 导出当前存档（带版本与导出时间戳封装） */
export function exportSaveJson(): string {
  return JSON.stringify(createExportEnvelope(state, Date.now()), null, 2);
}

/** 校验待导入的 JSON 并返回预览摘要（不会改动当前存档） */
export function previewImportSave(raw: string): ImportPreviewResult {
  return inspectImportJson(raw, Date.now());
}

/** 确认导入存档：导入前自动备份当前存档，然后覆盖并立刻落盘 */
export function confirmImportSave(raw: string): ImportPreviewResult {
  const checked = inspectImportJson(raw, Date.now());
  if (!checked.ok) return checked;
  // 先自动备份当前存档
  recordBackup(JSON.stringify(state), "pre_import");
  state = { ...checked.data, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  recoveryNotice = null;
  persistNow(false);
  subs.forEach((f) => f());
  emitMeta();
  return checked;
}

/** 从自动备份列表一键恢复（恢复前也会把当前存档备份一份） */
export function restoreBackup(backupId: string): { ok: true } | { ok: false; reason: "not_found" | "corrupted" } {
  const target = backups.find((b) => b.id === backupId);
  if (!target) return { ok: false, reason: "not_found" };
  const checked = inspectImportJson(target.raw, Date.now());
  if (!checked.ok) return { ok: false, reason: "corrupted" };
  recordBackup(JSON.stringify(state), "pre_import");
  state = { ...checked.data, v: CURRENT_SAVE_VERSION, updatedAt: Date.now() };
  recoveryNotice = null;
  persistNow(false);
  subs.forEach((f) => f());
  emitMeta();
  return { ok: true };
}

export function dismissRecoveryNotice() {
  if (!recoveryNotice) return;
  recoveryNotice = null;
  emitMeta();
}

export function dismissOtherTabNotice() {
  if (otherTabDismissed) return;
  otherTabDismissed = true;
  emitMeta();
}

/** 记录一条航段学习收获（自动裁剪长度并保留最新 200 条） */
export function addTakeaway(text: string, bodyId: string, durationMin: number): LearningTakeaway | null {
  const clean = text.trim().slice(0, 140);
  if (!clean) return null;
  const now = Date.now();
  const entry: LearningTakeaway = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey: dayKey(new Date(now)),
    createdAt: now,
    bodyId: isValidDestinationId(bodyId) ? bodyId : "earth",
    durationMin: Math.max(0, Math.round(durationMin)),
    text: clean,
  };
  updateSave((s) => ({
    takeaways: [entry, ...s.takeaways].slice(0, MAX_TAKEAWAYS),
  }));
  return entry;
}

export function removeTakeaway(id: string) {
  updateSave((s) => ({
    takeaways: s.takeaways.filter((item) => item.id !== id),
  }));
}

/** 更新指定日期的 24 小时航行规程 */
export function updateDailyPlan(dateKey: string, updater: (plan: DailyPlan) => DailyPlan) {
  updateSave((s) => {
    const current = s.dailyPlans[dateKey] ?? emptyDailyPlan();
    const updated = updater(current);
    return {
      dailyPlans: {
        ...s.dailyPlans,
        [dateKey]: updated,
      },
    };
  });
}

export interface PhenomenonRewardResult {
  id: PhenomenonId;
  mode: "sighted" | "captured";
  isFirstDiscovery: boolean;
  isFirstCapture: boolean;
  dewAdded: number;
  watersAdded: number;
  prevTier: BotanicalTier;
  nextTier: BotanicalTier;
  newWaters: number;
  auraExpiresAt: number | null;
}

export function recordPhenomenonDiscovery(
  id: PhenomenonId,
  mode: "sighted" | "captured",
  alreadySightedInInstance = false
): PhenomenonRewardResult {
  const def = getPhenomenon(id);
  const now = Date.now();
  const s = getSave();
  const prev = s.phenomena[id];
  const isFirstDiscovery = !prev || (prev.sighted === 0 && prev.captured === 0);
  const isFirstCapture = mode === "captured" && (!prev || prev.captured === 0);

  const dewAdded =
    mode === "captured"
      ? alreadySightedInInstance
        ? Math.max(1, def.dewCapture - def.dewPassive)
        : def.dewCapture
      : def.dewPassive;

  const prevDew = s.cosmicDew;
  const nextDew = prevDew + dewAdded;
  const watersAdded = Math.floor(nextDew / 2) - Math.floor(prevDew / 2);
  const newWaters = s.waters + watersAdded;
  const prevTier = getBotanicalTier(s.waters, s.unlockedSectors, s.unlockedAt);
  const nextTier = getBotanicalTier(newWaters, s.unlockedSectors, s.unlockedAt);

  const nextRec: PhenomenonRecord = {
    sighted: (prev?.sighted ?? 0) + (alreadySightedInInstance ? 0 : 1),
    captured: (prev?.captured ?? 0) + (mode === "captured" ? 1 : 0),
    firstSeenAt: prev?.firstSeenAt ?? now,
    ...(mode === "captured"
      ? { lastCapturedAt: now }
      : prev?.lastCapturedAt !== undefined
        ? { lastCapturedAt: prev.lastCapturedAt }
        : {}),
  };

  let nextAura = s.starlightAura;
  if (mode === "captured") {
    nextAura = { id, expiresAt: now + def.auraDurationMs };
  } else if (!nextAura || nextAura.expiresAt <= now) {
    nextAura = { id, expiresAt: now + 75_000 };
  }

  updateSave({
    phenomena: {
      ...s.phenomena,
      [id]: nextRec,
    },
    cosmicDew: nextDew,
    waters: newWaters,
    starlightAura: nextAura,
  });

  return {
    id,
    mode,
    isFirstDiscovery,
    isFirstCapture,
    dewAdded,
    watersAdded,
    prevTier,
    nextTier,
    newWaters,
    auraExpiresAt: nextAura?.expiresAt ?? null,
  };
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

const subscribeMeta = (f: () => void) => {
  metaSubs.add(f);
  return () => {
    metaSubs.delete(f);
  };
};

/** 选择器必须返回原始值或稳定引用 */
export function useSave<T>(sel: (s: SaveData) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

export const getStorageMeta = () => metaSnap;

export function useStorageMeta(): StorageMeta {
  return useSyncExternalStore(subscribeMeta, getStorageMeta);
}
~~~~

### 12. `src/components/Panels.tsx`（修改，共 681 行）

~~~~tsx
import { useState, type ReactNode } from "react";
import { audio } from "../audio/engine";
import { CHANNELS } from "../data/bodies";
import {
  EXPANSE_DESTINATIONS,
  SOL_DESTINATIONS,
  fmtLyLocalized,
  getDestination,
  resolveTargetDestId,
} from "../data/destinations";
import { formatShortDate, getDayContinuity, shiftDayKey } from "../game/ritual";
import { DEBUG, addTakeaway, removeTakeaway, updateSave, useSave, type Volumes } from "../game/save";
import { CHANNEL_TEXT, UI, fmtDurationLocalized, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";
import type { WakeLockStatus } from "../system/wakeLock";
import type { MiniWindowMode } from "./MiniPipWindow";
import { SaveSyncSection } from "./SaveSyncSection";

export function Drawer({
  title,
  onClose,
  compact = false,
  wide = false,
  journal = false,
  atlas = false,
  children,
}: {
  title: string;
  onClose: () => void;
  compact?: boolean;
  wide?: boolean;
  journal?: boolean;
  atlas?: boolean;
  children: ReactNode;
}) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const isInstrument = !journal && !atlas;
  return (
    <aside
      className={`drawer${compact ? " drawer-compact" : ""}${wide ? " drawer-wide" : ""}${journal ? " drawer-journal" : ""}${atlas ? " drawer-atlas" : ""}${isInstrument ? " drawer-instrument" : ""}`}
      role="dialog"
      aria-label={title}
    >
      <header className="flex items-center justify-between gap-2 border-b border-[#d8b27f]/12 px-4 pb-2.5 pt-3.5">
        <div className="flex items-center gap-2">
          {atlas ? (
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#d8b27f]/85" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" strokeOpacity="0.65" />
              <path d="M8 1.2v2.1M8 12.7v2.1M1.2 8h2.1M12.7 8h2.1" strokeLinecap="round" />
              <path d="M8 4.4l1.1 2.5L11.6 8 9.1 9.1 8 11.6 6.9 9.1 4.4 8l2.5-1.1z" fill="currentColor" fillOpacity="0.35" stroke="none" />
            </svg>
          ) : (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rotate-45 border border-[#d8b27f]/65 bg-[#d8b27f]/25"
            />
          )}
          <h2 className="text-[14.5px] font-medium leading-none tracking-[0.1em] tabular-nums text-[#e5d5bc]">
            {title}
          </h2>
        </div>
        <button
          onClick={onClose}
          aria-label={t.closePanel}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-[#8795a3] transition hover:bg-white/[0.06] hover:text-[#cfd8e0]"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </header>
      <div className="drawer-body">{children}</div>
    </aside>
  );
}

const sectionTitle =
  "mb-2 mt-5 flex items-center justify-between gap-2 font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#82909d] first:mt-2";
const plateBtn =
  "rounded-[5px] border px-3 py-1 text-[12px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60";

/* ================= 声音 ================= */

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="mb-3.5 block">
      <div className="mb-1 flex items-baseline justify-between text-[12px] text-[#aeb9c4]">
        <span>{label}</span>
        <span className="font-mono-tech text-[11px] tabular-nums text-[#8d9aa7]">
          {pct}
          <span className="ml-0.5 text-[9.5px] text-[#667481]">%</span>
        </span>
      </div>
      <div className="relative">
        <input
          type="range"
          min={0}
          max={100}
          value={pct}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          className="range"
          aria-label={label}
        />
        <div className="pointer-events-none mt-[-5px] flex justify-between px-0.5 opacity-35" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((tick) => (
            <span key={tick} className="h-1 w-px bg-[#9eb0c0]" />
          ))}
        </div>
      </div>
    </label>
  );
}

export function SoundPanel({
  onChannel,
  onClose,
}: {
  onChannel: (i: number) => void;
  onClose: () => void;
}) {
  const vol = useSave((s) => s.vol);
  const muted = useSave((s) => s.muted);
  const channel = useSave((s) => s.channel);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  const setVol = (k: keyof Volumes, v: number) => {
    const next = { ...vol, [k]: v };
    updateSave({ vol: next });
    audio.setVolumes(next);
  };
  const toggleMute = () => {
    updateSave({ muted: !muted });
    audio.setMuted(!muted);
  };

  const curCh = CHANNELS[channel];
  const curChText = CHANNEL_TEXT[curCh.id][lang];

  return (
    <Drawer title={t.soundTitle} onClose={onClose}>
      <div className="mt-2 rounded-[8px] border border-white/[0.06] bg-[#090d14]/65 px-3.5 pb-2 pt-3">
        <Slider label={t.volMaster} value={vol.master} onChange={(v) => setVol("master", v)} />
        <Slider label={t.volMusic} value={vol.music} onChange={(v) => setVol("music", v)} />
        <Slider label={t.volEngine} value={vol.engine} onChange={(v) => setVol("engine", v)} />
        <Slider label={t.volPad} value={vol.pad} onChange={(v) => setVol("pad", v)} />
        <Slider label={t.volSpark} value={vol.spark} onChange={(v) => setVol("spark", v)} />
      </div>

      <button
        onClick={toggleMute}
        aria-pressed={muted}
        className={`${plateBtn} mt-3 w-full py-2 ${muted ? "border-[#d8b27f]/45 bg-[#d8b27f]/12 text-[#ebd1a4]" : "border-white/[0.1] bg-white/[0.02] text-[#aab6c2] hover:border-white/20 hover:bg-white/[0.05]"}`}
      >
        {muted ? t.mutedLabel : t.muteLabel}
      </button>

      <div className={sectionTitle}>
        <span>{t.radioChannels}</span>
        <span className="font-mono-tech text-[9.5px] text-[#6a7987]">CH-0{channel + 1}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c, i) => {
          const active = channel === i;
          return (
            <button
              key={c.id}
              onClick={() => onChannel(i)}
              aria-pressed={active}
              className={`${plateBtn} flex items-center justify-between py-2 text-left ${
                active
                  ? "border-[rgba(var(--planet-rim),0.48)] bg-[rgba(var(--planet-rim),0.12)] text-[#e2ebf4]"
                  : "border-white/[0.08] bg-white/[0.02] text-[#9aa7b4] hover:border-white/15 hover:bg-white/[0.04]"
              }`}
            >
              <span>{CHANNEL_TEXT[c.id][lang].name}</span>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${active ? "bg-[#e8c68b] shadow-[0_0_6px_rgba(232,198,139,0.75)]" : "bg-white/15"}`}
              />
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 px-0.5 text-[11.5px] leading-relaxed text-[#7c8a96]">
        {curChText.hint}
      </p>
    </Drawer>
  );
}

/* ================= 待办 ================= */

export function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {Array.from({ length: 9 }).map((_, i) => {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        const r = 16 + (i % 3) * 7;
        return (
          <i
            key={i}
            style={
              {
                "--dx": `${Math.cos(a) * r}px`,
                "--dy": `${Math.sin(a) * r}px`,
                animationDelay: `${(i % 3) * 60}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

export function TodoPanel({ onClose }: { onClose: () => void }) {
  const todos = useSave((s) => s.todos);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const [text, setText] = useState("");
  const [bursts, setBursts] = useState<Record<string, number>>({});

  const add = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    updateSave((s) => ({ todos: [...s.todos, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false }] }));
    setText("");
  };
  const toggle = (id: string) => {
    const item = todos.find((item) => item.id === id);
    if (item && !item.done) {
      setBursts((b) => ({ ...b, [id]: Date.now() }));
      window.setTimeout(() => {
        setBursts((b) => {
          const n = { ...b };
          delete n[id];
          return n;
        });
      }, 1500);
    }
    updateSave((s) => ({ todos: s.todos.map((item) => (item.id === id ? { ...item, done: !item.done } : item)) }));
  };
  const remove = (id: string) => updateSave((s) => ({ todos: s.todos.filter((item) => item.id !== id) }));
  const doneCount = todos.filter((item) => item.done).length;

  return (
    <Drawer title={t.todoTitle} compact onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className={`${todos.length > 0 ? "mb-3" : "mb-2"} mt-2 flex gap-2`}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.todoPlaceholder}
          maxLength={80}
          className="min-w-0 flex-1 rounded-[5px] border border-white/[0.11] bg-[#080c12]/80 px-3 py-1.5 text-[13px] text-[#d8e0e8] placeholder:text-[#5f6c77] focus:border-[#d8b27f]/45 focus:outline-none"
        />
        <button
          type="submit"
          className={`${plateBtn} shrink-0 whitespace-nowrap border-[#d8b27f]/30 bg-[#d8b27f]/10 px-3 text-[#e3cca4] hover:bg-[#d8b27f]/18`}
        >
          {t.todoAdd}
        </button>
      </form>

      {todos.length === 0 && (
        <p className="py-2 text-[12px] leading-relaxed text-[#6b7986]">{t.todoEmpty}</p>
      )}

      <ul className="divide-y divide-white/[0.04]">
        {todos.map((item) => (
          <li key={item.id} className="group relative flex items-center gap-2.5 px-1.5 py-2 hover:bg-white/[0.025]">
            <button
              onClick={() => toggle(item.id)}
              role="checkbox"
              aria-checked={item.done}
              aria-label={item.done ? t.todoUncheck(item.text) : t.todoCheck(item.text)}
              className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border transition ${
                item.done ? "border-[#e0c39b]/65 bg-[#e0c39b]/20" : "border-white/20 hover:border-[#e0c39b]/50"
              }`}
            >
              {item.done && <span className="h-1.5 w-1.5 bg-[#f0d6a8] shadow-[0_0_8px_2px_rgba(240,214,168,0.55)]" />}
              {bursts[item.id] && <Burst />}
            </button>
            <span className={`min-w-0 flex-1 break-words text-[13px] transition ${item.done ? "text-[#5f6c77] line-through decoration-white/20" : "text-[#cbd4dc]"}`}>
              {item.text}
            </span>
            <button
              onClick={() => remove(item.id)}
              aria-label={t.todoDelete(item.text)}
              className="rounded-[4px] p-1 text-[#5f6c77] opacity-0 transition hover:text-[#b9c3cd] focus:opacity-100 group-hover:opacity-100 max-sm:opacity-60"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </li>
        ))}
      </ul>

      {todos.length > 0 && (
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11.5px] text-[#6f7d89]">
          <span className="font-mono-tech tabular-nums">{t.todoDoneCount(doneCount, todos.length)}</span>
          {doneCount > 0 && (
            <button onClick={() => updateSave((s) => ({ todos: s.todos.filter((item) => !item.done) }))} className="text-[#8795a3] underline-offset-4 hover:text-[#cfd8e0] hover:underline">
              {t.todoClearDone}
            </button>
          )}
        </div>
      )}
    </Drawer>
  );
}

/* ================= 航行日志 & 设置 ================= */

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[7px] border border-white/[0.06] bg-[#090d14]/65 px-3 py-2">
      <div className="text-[10.5px] tracking-[0.06em] text-[#76848f]">{label}</div>
      <div className="mt-0.5 font-mono-tech text-[14px] tabular-nums text-[#d6dfe7]">{value}</div>
      {sub && <div className="mt-0.5 text-[10.5px] text-[#667480]">{sub}</div>}
    </div>
  );
}

function Stepper({
  label,
  unit,
  decAria,
  incAria,
  value,
  min,
  max,
  presets,
  onChange,
}: {
  label: string;
  unit: string;
  decAria: string;
  incAria: string;
  value: number;
  min: number;
  max: number;
  presets: number[];
  onChange: (v: number) => void;
}) {
  return (
    <div className="mb-3.5">
      <div className="mb-1.5 flex items-center justify-between text-[12px] text-[#a3afba]">
        <span>{label}</span>
        <span className="flex items-center gap-1.5">
          <button aria-label={decAria} onClick={() => onChange(Math.max(min, value - 1))} className="h-6 w-6 rounded-[4px] border border-white/12 text-[#9aa7b4] transition hover:bg-white/[0.06]">
            −
          </button>
          <span className="w-14 whitespace-nowrap text-center font-mono-tech text-[12px] tabular-nums text-[#d6dfe7]">
            {value} {unit}
          </span>
          <button aria-label={incAria} onClick={() => onChange(Math.min(max, value + 1))} className="h-6 w-6 rounded-[4px] border border-white/12 text-[#9aa7b4] transition hover:bg-white/[0.06]">
            +
          </button>
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => onChange(p)}
            className={`${plateBtn} py-1 font-mono-tech text-[11px] tabular-nums ${
              value === p
                ? "border-[rgba(var(--planet-rim),0.48)] bg-[rgba(var(--planet-rim),0.13)] text-[#e2ecf5]"
                : "border-white/[0.08] bg-white/[0.02] text-[#8795a3] hover:bg-white/[0.05]"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, desc, on, onChange }: { label: string; desc?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)} role="switch" aria-checked={on} className="mb-2.5 flex w-full items-center justify-between gap-3 rounded-[6px] px-1 py-1 text-left transition hover:bg-white/[0.02]">
      <span>
        <span className="block text-[12.5px] text-[#b8c3ce]">{label}</span>
        {desc && <span className="block text-[11px] leading-snug text-[#6b7986]">{desc}</span>}
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-[4px] border transition ${on ? "border-[#d8b27f]/45 bg-[#d8b27f]/22" : "border-white/12 bg-white/[0.04]"}`}>
        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-[2px] transition-all ${on ? "left-[18px] bg-[#f0d6a8]" : "left-0.5 bg-[#6f7d89]"}`} />
      </span>
    </button>
  );
}

function fmtShortNoteDate(createdAt: number, lang: "en" | "zh"): string {
  return new Date(createdAt).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
    month: "short",
    day: "numeric",
  });
}

export function LogPanel({
  reduced,
  wakeLockStatus,
  miniMode,
  onToggleMini,
  onWhisper,
  onClose,
}: {
  reduced: boolean;
  wakeLockStatus: WakeLockStatus;
  miniMode: MiniWindowMode;
  onToggleMini: () => void;
  onWhisper?: (text: string) => void;
  onClose: () => void;
}) {
  const s = useSave((x) => x);
  const lang = s.lang;
  const t = UI[lang];
  const r = getRitualUI(lang);
  const [quickNote, setQuickNote] = useState("");

  const unlockedTotal = Object.keys(s.unlockedAt).length;
  const baseCatalogSize = SOL_DESTINATIONS.length + (s.unlockedSectors.includes("expanse") ? EXPANSE_DESTINATIONS.length : 0);
  const hereDest = getDestination(s.currentDestId);
  const nextDest = getDestination(
    resolveTargetDestId(s.currentDestId, s.plannedDestId, s.unlockedSectors, s.frontierCount)
  );
  const here = hereDest.text[lang];
  const next = nextDest.text[lang];
  const hasInterstellar = s.totalLy > 0 || s.unlockedSectors.length > 1;

  const trail = Array.from({ length: 14 }, (_, i) => {
    const offset = i - 13;
    const key = shiftDayKey(offset);
    const kind = getDayContinuity(s.dailyPlans[key]);
    return { offset, key, kind, dateLabel: formatShortDate(offset, lang) };
  });
  const connectedDays = trail.filter((d) => d.kind !== "empty").length;

  const handleQuickStamp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim()) return;
    addTakeaway(quickNote, hereDest.id, s.focusMin);
    audio.poke("journal");
    setQuickNote("");
  };

  return (
    <Drawer title={t.logTitle} onClose={onClose}>
      <div className={sectionTitle}>
        <span>{t.logToday}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logFocus} value={fmtDurationLocalized(s.today.focusSec, lang)} />
        <Stat
          label={t.logDistance}
          value={
            s.today.ly > 0
              ? fmtLyLocalized(s.today.ly, lang)
              : fmtKmLocalized(s.today.km, lang)
          }
          sub={s.today.ly > 0 && s.today.km > 0 ? fmtKmLocalized(s.today.km, lang) : undefined}
        />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.today.sessions}` : `${s.today.sessions} 段`} />
        <Stat label={t.logCurrent} value={here.name} sub={t.logNext(next.name)} />
      </div>

      {/* Field Notes · Learning Takeaways Archive */}
      <div className={sectionTitle}>
        <span>{t.fieldNotesTitle}</span>
        <span className="tabular-nums text-[#cbb692]">{t.fieldNotesCount(s.takeaways.length)}</span>
      </div>
      <div className="rounded-[8px] border border-[#d8b27f]/16 bg-[#090d14]/75 p-2.5">
        <form onSubmit={handleQuickStamp} className="flex gap-1.5">
          <input
            type="text"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            maxLength={140}
            placeholder={t.fieldNotesPlaceholder}
            className="min-w-0 flex-1 rounded-[4px] border border-white/[0.1] bg-[#06090f] px-2.5 py-1.5 text-[12px] text-[#dfe6ed] placeholder:text-[#5c6b78] focus:border-[#d8b27f]/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickNote.trim()}
            className="shrink-0 whitespace-nowrap rounded-[4px] border border-[#d8b27f]/40 bg-[#d8b27f]/14 px-2.5 py-1 text-[11px] font-medium text-[#edd4a8] transition hover:bg-[#d8b27f]/24 disabled:border-white/[0.08] disabled:bg-white/[0.02] disabled:text-[#5f6d7a]"
          >
            {t.fieldNotesAdd}
          </button>
        </form>

        {s.takeaways.length === 0 ? (
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#6b7a87]">{t.fieldNotesEmpty}</p>
        ) : (
          <ul className="mt-2.5 max-h-[210px] divide-y divide-white/[0.05] overflow-y-auto pr-0.5">
            {s.takeaways.slice(0, 30).map((item) => {
              const dest = getDestination(item.bodyId);
              const bName = dest.text[lang].name;
              const accent = dest.atmosphere.accent;
              return (
                <li key={item.id} className="group py-2 first:pt-1 last:pb-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-words text-[12px] leading-[1.5] text-[#d9e0e7]">
                      {item.text}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeTakeaway(item.id)}
                      aria-label={t.fieldNotesDelete}
                      className="mt-0.5 shrink-0 rounded-[4px] p-0.5 text-[#5b6976] opacity-0 transition hover:text-[#cfd8e0] focus:opacity-100 group-hover:opacity-100 max-sm:opacity-60"
                    >
                      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                        <path d="M3 3l10 10M13 3L3 13" />
                      </svg>
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono-tech text-[9.5px] tabular-nums text-[#728290]">
                    <span className="inline-flex items-center gap-1 text-[#9fb0bf]">
                      <i className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                      {bName}
                    </span>
                    <span>·</span>
                    <span>{fmtShortNoteDate(item.createdAt, lang)}</span>
                    {item.durationMin > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          {item.durationMin} {t.minUnit}
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={sectionTitle}>
        <span>{r.continuityTitle}</span>
        <span className="tabular-nums text-[#d9c4a4]">{r.continuityCount(connectedDays)}</span>
      </div>
      <div className="rounded-[8px] border border-white/[0.06] bg-[#090d14]/65 px-3 py-2.5">
        <div className="mb-2 text-[11px] leading-snug text-[#7c8b98]">{r.continuitySub}</div>
        <div className="grid grid-cols-7 gap-y-2 py-1">
          {trail.map((d) => {
            const statusLabel =
              d.kind === "complete"
                ? r.continuityComplete
                : d.kind === "rescue"
                  ? r.continuityRescue
                  : d.kind === "partial"
                    ? r.continuityPartial
                    : r.continuityEmpty;
            const dotCls =
              d.kind === "complete"
                ? "border-[#f0d6a8]/70 bg-[#e8c68b] shadow-[0_0_8px_rgba(232,198,139,0.55)]"
                : d.kind === "rescue"
                  ? "border-[#9bc5e0]/70 bg-[#8fb0c9] shadow-[0_0_8px_rgba(143,176,201,0.55)]"
                  : d.kind === "partial"
                    ? "border-[#d8b27f]/45 bg-[#d8b27f]/35"
                    : "border-white/15 bg-transparent";
            return (
              <div key={d.key} className="flex flex-col items-center gap-1" title={`${d.dateLabel} · ${statusLabel}`}>
                <span
                  className={`h-2.5 w-2.5 rounded-full border transition ${dotCls} ${
                    d.offset === 0 ? "ring-2 ring-white/20 ring-offset-1 ring-offset-[#0c1016]" : ""
                  }`}
                />
                <span className="font-mono-tech text-[9px] tabular-nums text-[#5f6e7b]">{d.dateLabel}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-white/[0.05] pt-2 text-[10px] text-[#6d7c89]">
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#e8c68b]" />
            {r.continuityComplete}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#8fb0c9]" />
            {r.continuityRescue}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-[#d8b27f]/40" />
            {r.continuityPartial}
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full border border-white/20" />
            {r.continuityEmpty}
          </span>
        </div>
      </div>

      <div className={sectionTitle}>
        <span>{t.logTotal}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={t.logTotalFocus} value={fmtDurationLocalized(s.totalFocusSec, lang)} />
        <Stat
          label={hasInterstellar ? t.logInterstellar : t.logTotalDist}
          value={hasInterstellar ? fmtLyLocalized(s.totalLy, lang) : fmtKmLocalized(s.totalKm, lang)}
          sub={hasInterstellar ? fmtKmLocalized(s.totalKm, lang) : undefined}
        />
        <Stat
          label={t.logUnlocked}
          value={
            s.unlockedSectors.includes("frontier")
              ? `${unlockedTotal}`
              : `${Math.min(unlockedTotal, baseCatalogSize)} / ${baseCatalogSize}`
          }
          sub={hasInterstellar ? `${t.logSectors} ${s.unlockedSectors.length} / 3` : undefined}
        />
        <Stat label={t.logLegs} value={lang === "en" ? `${s.sessions}` : `${s.sessions} 段`} />
      </div>

      <div className={sectionTitle}>
        <span>{t.logSettings}</span>
      </div>
      {DEBUG && <p className="mb-3 rounded-[6px] border border-[#d8b27f]/25 bg-[#d8b27f]/5 px-3 py-2 text-[11.5px] leading-relaxed text-[#cdb08a]">{t.logDebugNote}</p>}
      <Stepper
        label={t.setFocusMin}
        unit={t.minUnit}
        decAria={t.setDecrease(t.setFocusMin)}
        incAria={t.setIncrease(t.setFocusMin)}
        value={s.focusMin}
        min={1}
        max={120}
        presets={[15, 25, 40, 50]}
        onChange={(v) => updateSave({ focusMin: v })}
      />
      <Stepper
        label={t.setBreakMin}
        unit={t.minUnit}
        decAria={t.setDecrease(t.setBreakMin)}
        incAria={t.setIncrease(t.setBreakMin)}
        value={s.breakMin}
        min={1}
        max={30}
        presets={[3, 5, 10, 15]}
        onChange={(v) => updateSave({ breakMin: v })}
      />
      <p className="-mt-1 mb-3 text-[11px] text-[#667480]">{t.setNextLegHint}</p>

      <Toggle label={t.setAutoPause} desc={t.setAutoPauseDesc} on={s.autoPause} onChange={(v) => updateSave({ autoPause: v })} />
      <Toggle label={t.setShowTime} desc={t.setShowTimeDesc} on={s.showTime} onChange={(v) => updateSave({ showTime: v })} />
      <Toggle
        label={t.setStarChart}
        desc={t.setStarChartDesc}
        on={s.starChartMode !== "stars"}
        onChange={(v) => updateSave({ starChartMode: v ? "subtle" : "stars" })}
      />
      <Toggle
        label={t.setEcoSky}
        desc={t.setEcoSkyDesc}
        on={s.ecoSky}
        onChange={(v) => updateSave({ ecoSky: v })}
      />
      {reduced && <p className="mt-2 text-[11px] text-[#667480]">{t.setReducedMotion}</p>}

      <SaveSyncSection
        wakeLockStatus={wakeLockStatus}
        miniMode={miniMode}
        onToggleMini={onToggleMini}
        onWhisper={onWhisper}
      />
    </Drawer>
  );
}
~~~~

### 13. `src/components/Hud.tsx`（修改，共 520 行）

~~~~tsx
import { useSyncExternalStore } from "react";
import { fmtClock } from "../data/bodies";
import {
  fmtLyLocalized,
  getDestination,
  getSectorGateInfo,
  resolveTargetDestId,
} from "../data/destinations";
import { emptyDailyPlan, getClockSnap, getHudAnchor, subscribeClock } from "../game/ritual";
import { DEBUG, updateSave, useSave } from "../game/save";
import { useVoyage, voyage } from "../game/voyage";
import { UI, fmtKmLocalized } from "../i18n";
import { getRitualUI } from "../ritualI18n";
import { sysTr } from "../system/systemI18n";

interface HudProps {
  dnd: boolean;
  whisper: { text: string; key: number };
  ceremonyOpen?: boolean;
  canAddTakeaway?: boolean;
  onOpenTakeaway?: () => void;
  onOpenJournal: () => void;
  onEngageWarp?: (gate: "heliopause" | "horizon") => void;
}

export function Hud({
  dnd,
  whisper,
  ceremonyOpen = false,
  canAddTakeaway = false,
  onOpenTakeaway,
  onOpenJournal,
  onEngageWarp,
}: HudProps) {
  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const autoPaused = useVoyage((s) => s.autoPaused);
  const warping = useVoyage((s) => s.warping);
  const warpTargetSector = useVoyage((s) => s.warpTargetSector);
  const warpGate = useVoyage((s) => s.warpGate);
  const secsLeft = useVoyage((s) => Math.ceil(s.remainingMs / 1000));
  const legP1000 = useVoyage((s) => Math.round(s.legP * 1000));
  const showTime = useSave((s) => s.showTime);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const focusMin = useSave((s) => s.focusMin);
  const lang = useSave((s) => s.lang);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const t = UI[lang];
  const r = getRitualUI(lang);

  const origin = getDestination(currentDestId);
  const targetId = resolveTargetDestId(currentDestId, plannedDestId, unlockedSectors, frontierCount);
  const target = getDestination(targetId);
  const originText = origin.text[lang];
  const targetText = target.text[lang];
  const gateInfo = getSectorGateInfo(currentDestId, unlockedSectors);

  const idleSecs = DEBUG ? 10 : focusMin * 60;
  const shownSecs = phase === "idle" ? idleSecs : secsLeft;
  const paused = phase !== "idle" && !running;
  const cruising = phase === "focus" && running;
  const resting = phase === "rest";

  const clock = useSyncExternalStore(subscribeClock, getClockSnap);
  const todayPlan = dailyPlans[clock.todayKey] ?? emptyDailyPlan();
  const anchor = getHudAnchor(todayPlan, clock.phase);

  let caption = "";
  if (warping) {
    if (warpGate === "heliopause") caption = t.hudWarpingHeliopause;
    else if (warpGate === "horizon") caption = t.hudWarpingHorizon;
    else caption = t.hudWarpingTransit(t.sectorNames[warpTargetSector ?? target.sector]);
  } else if (autoPaused) {
    caption = t.hudAutoPaused;
  } else if (phase === "idle") {
    caption = t.hudDockedAt(originText.station);
  } else if (phase === "focus") {
    const remainFrac = Math.max(0, 1 - legP1000 / 1000);
    const remainLabel =
      target.sector === "sol"
        ? fmtKmLocalized(remainFrac * target.legKm, lang)
        : fmtLyLocalized(remainFrac * target.legLy, lang);
    caption = t.hudToTarget(paused, targetText.name, remainLabel);
  } else {
    caption = t.hudResting(paused, originText.station);
  }

  const mainLabel = phase === "idle" ? t.btnLaunch : running ? t.btnPause : t.btnResume;

  const toggleTime = () => updateSave({ showTime: !showTime });

  const anchorTag = anchor
    ? anchor.kind === "emergency"
      ? r.hudEmergencyTag
      : anchor.kind === "degraded"
        ? r.hudDegradedTag
        : anchor.kind === "round"
          ? r.hudRoundTag
          : anchor.kind === "mit"
            ? r.hudMitTag
            : r.hudPrepTag
    : null;

  const anchorText = anchor
    ? anchor.text || (anchor.kind === "emergency" ? r.hudEmergencyFallback : "")
    : "";

  return (
    <div
      className={`hud-text pointer-events-none absolute inset-x-0 bottom-[56px] z-10 flex flex-col items-center px-3 text-center transition-opacity duration-700 max-[700px]:bottom-[50px] ${
        ceremonyOpen ? "opacity-0" : cruising && !dnd ? "hud-cruise-calm" : "opacity-100"
      }`}
      aria-hidden={ceremonyOpen}
    >
      {/* Poetic whisper line */}
      <div className="relative mb-0.5 h-5 w-full">
        {whisper.text && !dnd && !ceremonyOpen && (
          <div key={whisper.key} className="whisper absolute inset-x-0 bottom-0 mx-auto w-full max-w-[540px] text-[12px] leading-snug tracking-[0.06em] text-[#e5cfa8]">
            {whisper.text}
          </div>
        )}
      </div>

      {/* Quiet custom-course inline strip when a custom destination is plotted */}
      {!dnd && !ceremonyOpen && !warping && phase !== "focus" && plannedDestId && (
        <div className="pointer-events-auto mb-0.5 inline-flex items-center gap-2 text-[10.5px] tracking-[0.08em] text-[#d8c39d]/90">
          <span className="font-mono-tech text-[#e8c68b]">✦ {t.hudCustomCourse(targetText.name)}</span>
          <button
            type="button"
            onClick={() => voyage.plotCourse(null)}
            className="text-[10px] text-[#8da0b2] underline-offset-4 transition hover:text-[#e5cfa8] hover:underline"
          >
            {t.hudClearCourse}
          </button>
        </div>
      )}

      {/* Unboxed hairline brass ritual anchor */}
      {!dnd && !ceremonyOpen && !warping && anchor && anchorText && (
        <button
          type="button"
          onClick={onOpenJournal}
          className={`group pointer-events-auto mb-0.5 inline-flex max-w-[min(480px,88vw)] items-center gap-2 px-1.5 py-0.5 text-left text-[11px] leading-snug transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/60 ${
            anchor.kind === "emergency"
              ? "text-[#b8daf0] hover:text-[#e0f2ff]"
              : "text-[#e3d2b4]/92 hover:text-[#fff0d2]"
          }`}
        >
          <span
            aria-hidden="true"
            className="hidden h-px w-5 shrink-0 bg-gradient-to-r from-transparent to-[#d8b27f]/55 sm:block"
          />
          <svg viewBox="0 0 8 8" className="h-2 w-2 shrink-0" aria-hidden="true">
            <path
              d="M4 0.4 L5.2 2.8 L7.6 4 L5.2 5.2 L4 7.6 L2.8 5.2 L0.4 4 L2.8 2.8 Z"
              fill={anchor.kind === "emergency" ? "#9ccce8" : "#e5c38b"}
              opacity="0.95"
            />
          </svg>
          <span
            className={`shrink-0 whitespace-nowrap font-mono-tech text-[9.5px] tracking-[0.1em] ${
              anchor.kind === "emergency" ? "text-[#9ccce8]" : "text-[#e5c38b]"
            }`}
          >
            {anchorTag}
          </span>
          <span className="shrink-0 text-[#d8b27f]/50" aria-hidden="true">
            ·
          </span>
          <span className="truncate underline-offset-4 group-hover:underline">{anchorText}</span>
          <span
            aria-hidden="true"
            className="hidden h-px w-5 shrink-0 bg-gradient-to-l from-transparent to-[#d8b27f]/55 sm:block"
          />
        </button>
      )}

      {/* Clean Centered Horizon Timer & Route Telemetry */}
      <div className="relative flex flex-col items-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-10 -inset-y-2 bg-[radial-gradient(ellipse_70%_80%_at_50%_55%,rgba(4,8,16,0.58)_0%,rgba(5,9,18,0.22)_58%,transparent_82%)]"
        />

        {warping ? (
          <div className="relative flex flex-col items-center py-1">
            <div className="warp-pulse-line h-[1.5px] w-36 bg-gradient-to-r from-transparent via-[#f3d49a] to-transparent" />
            <div className="mt-1.5 font-mono-tech text-[11px] tracking-[0.2em] text-[#f2dfb9]">
              {caption}
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleTime}
              disabled={ceremonyOpen}
              tabIndex={ceremonyOpen ? -1 : undefined}
              aria-label={showTime ? t.hideTime : t.showTime}
              title={showTime ? t.hideTime : t.showTime}
              className={`relative ${ceremonyOpen ? "pointer-events-none" : "pointer-events-auto"} rounded-[5px] px-2.5 py-0.5 font-mono-tech font-normal leading-none tabular-nums text-[#f2f7fc] transition-opacity duration-500 [text-shadow:0_2px_12px_rgba(2,5,10,0.98)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e2c088]/65 ${
                dnd
                  ? "opacity-[0.22] hover:opacity-[0.38]"
                  : showTime
                    ? "opacity-[0.95] hover:opacity-100"
                    : "opacity-[0.28] hover:opacity-65"
              }`}
              style={{ fontSize: "clamp(19px, 3.2vmin, 25px)", letterSpacing: "0.14em" }}
            >
              {showTime || dnd ? fmtClock(shownSecs) : <span className="text-[11px] tracking-[0.32em]">· · ·</span>}
            </button>

            {!dnd && (
              <div
                className={`hud-caption relative mt-1 text-[10.5px] text-[#c8d8e8]/90 [text-shadow:0_1px_8px_rgba(2,5,10,0.98)] ${
                  lang === "en" ? "tracking-[0.12em]" : "tracking-[0.18em]"
                }`}
              >
                {caption}
              </div>
            )}
          </>
        )}
      </div>

      {/* Unified Sculpted Brass & Obsidian Instrument Controls */}
      {!dnd && !ceremonyOpen && !warping && (
        <div className="relative mt-1.5 flex flex-wrap items-center justify-center gap-2">
          <span
            aria-hidden="true"
            className="hidden h-px w-8 bg-gradient-to-r from-transparent to-[#d8b27f]/45 sm:block"
          />

          <button
            type="button"
            onClick={() => voyage.toggle()}
            className={`hud-key ${
              phase === "idle" || paused
                ? "hud-key-brass"
                : resting
                  ? "hud-key-port"
                  : "hud-key-cruise"
            }`}
          >
            {running ? (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0 fill-current opacity-85" aria-hidden="true">
                <rect x="2" y="1.6" width="2.1" height="6.8" rx="0.5" />
                <rect x="5.9" y="1.6" width="2.1" height="6.8" rx="0.5" />
              </svg>
            ) : (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0 fill-current opacity-90" aria-hidden="true">
                <path d="M2.2 1.4 L8.6 5 L2.2 8.6 Z" />
              </svg>
            )}
            <span>{mainLabel}</span>
          </button>

          {/* Interactive Sector Gate Warp Jump button when docked at Pluto or Gargantua Horizon */}
          {phase !== "focus" && gateInfo && onEngageWarp && (
            <button
              type="button"
              onClick={() => onEngageWarp(gateInfo.gate)}
              className="hud-key hud-key-warp"
            >
              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0 fill-current" aria-hidden="true">
                <path d="M6 0.8L7.4 4.6L11.2 6L7.4 7.4L6 11.2L4.6 7.4L0.8 6L4.6 4.6Z" />
              </svg>
              <span>{gateInfo.gate === "heliopause" ? t.btnWarpJump : t.btnHorizonJump}</span>
            </button>
          )}

          {phase === "rest" && (
            <button
              type="button"
              className="hud-key hud-key-secondary"
              onClick={() => voyage.skipRest()}
            >
              {t.btnSkipRest}
            </button>
          )}

          {phase !== "idle" && (
            <button
              type="button"
              className="hud-key hud-key-secondary"
              title={t.btnDockTitle}
              onClick={() => voyage.stop()}
            >
              {t.btnDock}
            </button>
          )}

          {phase === "rest" && canAddTakeaway && onOpenTakeaway && (
            <button
              type="button"
              onClick={onOpenTakeaway}
              className="hud-key hud-key-note"
            >
              <span aria-hidden="true">✎</span>
              <span>{t.hudAddTakeaway}</span>
            </button>
          )}

          <span
            aria-hidden="true"
            className="hidden h-px w-8 bg-gradient-to-l from-transparent to-[#d8b27f]/45 sm:block"
          />
        </div>
      )}
    </div>
  );
}

/* ================= 顶部工具栏 ================= */

export type PanelId = "sound" | "ritual" | "todo" | "chart" | "album" | "log" | "guide" | null;

interface ToolbarProps {
  panel: PanelId;
  muted: boolean;
  miniOpen: boolean;
  newCards: boolean;
  newConstellations?: boolean;
  journalPulse?: boolean;
  logStampedPulse?: boolean;
  onPanel: (p: PanelId) => void;
  onToggleMini: () => void;
  onDnd: () => void;
}

const icon = {
  className: "h-[16px] w-[16px] shrink-0",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function LangSwitch({ className = "" }: { className?: string }) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];

  return (
    <div
      className={`flex shrink-0 items-center gap-0.5 rounded-[5px] border border-[#d8b27f]/30 bg-[#0b1019]/85 p-0.5 shadow-[0_4px_14px_rgba(0,0,0,0.38)] backdrop-blur-sm ${className}`}
      role="group"
      aria-label={t.tbLang}
    >
      <svg
        viewBox="0 0 20 20"
        className="ml-1 mr-0.5 h-3.5 w-3.5 shrink-0 text-[#d8b27f]/75 max-[440px]:hidden"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="7" />
        <path d="M3.4 10h13.2M10 3a10.5 10.5 0 0 1 2.7 7 10.5 10.5 0 0 1-2.7 7 10.5 10.5 0 0 1-2.7-7A10.5 10.5 0 0 1 10 3Z" />
      </svg>
      <button
        type="button"
        onClick={() => updateSave({ lang: "zh" })}
        aria-pressed={lang === "zh"}
        className={`rounded-[3px] px-2 py-1 text-[10.5px] leading-none tracking-[0.06em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
          lang === "zh"
            ? "bg-[#d8b27f]/22 text-[#f2dbb3]"
            : "text-[#8394a6] hover:text-[#cfd9e4]"
        }`}
      >
        中文
      </button>
      <button
        type="button"
        onClick={() => updateSave({ lang: "en" })}
        aria-pressed={lang === "en"}
        className={`rounded-[3px] px-2 py-1 font-mono-tech text-[10.5px] leading-none tracking-[0.08em] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70 ${
          lang === "en"
            ? "bg-[#d8b27f]/22 text-[#f2dbb3]"
            : "text-[#8394a6] hover:text-[#cfd9e4]"
        }`}
      >
        EN
      </button>
    </div>
  );
}

export function Toolbar({
  panel,
  muted,
  miniOpen,
  newCards,
  newConstellations,
  journalPulse,
  logStampedPulse,
  onPanel,
  onToggleMini,
  onDnd,
}: ToolbarProps) {
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const st = sysTr(lang);
  const toggle = (p: Exclude<PanelId, null>) => onPanel(panel === p ? null : p);

  return (
    <nav className="flex shrink-0 items-center gap-0.5 lg:gap-1" aria-label={t.toolbarAria}>
      <LangSwitch className="mr-1" />
      <button className="tb" data-tip={t.tbSound} aria-label={t.tbSound} title={t.tbSound} aria-pressed={panel === "sound"} onClick={() => toggle("sound")}>
        {muted ? (
          <svg {...icon}>
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            <path d="M16 9.5l5 5M21 9.5l-5 5" />
          </svg>
        ) : (
          <svg {...icon}>
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />
          </svg>
        )}
        <span className="tb-lbl">{t.tbSoundShort}</span>
      </button>
      <button className="tb relative" data-tip={t.tbJournal} aria-label={t.tbJournal} title={t.tbJournal} aria-pressed={panel === "ritual"} onClick={() => toggle("ritual")}>
        <svg {...icon}>
          <path d="M5 4.5h11.5A2.5 2.5 0 0119 7v12.5H7.5A2.5 2.5 0 005 22V4.5z" />
          <path d="M5 19.5h14" />
          <path d="M9 9h6M9 12.5h4.5" />
        </svg>
        <span className="tb-lbl">{t.tbJournalShort}</span>
        {journalPulse && <span className="dot" />}
      </button>
      <button className="tb" data-tip={t.tbTodo} aria-label={t.tbTodo} title={t.tbTodo} aria-pressed={panel === "todo"} onClick={() => toggle("todo")}>
        <svg {...icon}>
          <path d="M9 6.5h11M9 12h11M9 17.5h11" />
          <path d="M3.8 6.5l1.1 1.1 2-2.2M3.8 12l1.1 1.1 2-2.2M3.8 17.5l1.1 1.1 2-2.2" />
        </svg>
        <span className="tb-lbl">{t.tbTodoShort}</span>
      </button>
      <button className="tb relative" data-tip={t.tbChart} aria-label={t.tbChart} title={t.tbChart} aria-pressed={panel === "chart"} onClick={() => toggle("chart")}>
        <svg {...icon}>
          <path d="M5 16.5l4.2-6.2 5.4 2.2 4.4-6" />
          <circle cx="5" cy="16.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="10.3" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="19" cy="6.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
        <span className="tb-lbl">{t.tbChartShort}</span>
        {newConstellations && <span className="dot" />}
      </button>
      <button className="tb relative" data-tip={t.tbAlbum} aria-label={t.tbAlbum} title={t.tbAlbum} aria-pressed={panel === "album"} onClick={() => toggle("album")}>
        <svg {...icon}>
          <rect x="3" y="5.5" width="18" height="13" rx="2" />
          <path d="M3.5 15l5-4.5 4 3.5 3-2.5 5 4" />
          <circle cx="16.5" cy="9.5" r="1" />
        </svg>
        <span className="tb-lbl">{t.tbAlbumShort}</span>
        {newCards && <span className="dot" />}
      </button>
      <button
        className={`tb relative ${logStampedPulse ? "tb-stamped" : ""}`}
        data-tip={t.tbLog}
        aria-label={t.tbLog}
        title={t.tbLog}
        aria-pressed={panel === "log"}
        onClick={() => toggle("log")}
      >
        <svg {...icon}>
          <path d="M5 19V11M12 19V5M19 19v-6" />
        </svg>
        <span className="tb-lbl">{t.tbLogShort}</span>
        {logStampedPulse && <span className="dot" />}
      </button>
      <button
        type="button"
        className="tb"
        data-testid="toolbar-pip-btn"
        data-tip={st.pipToolbarLabel}
        aria-label={st.pipToolbarLabel}
        title={st.pipToolbarLabel}
        aria-pressed={miniOpen}
        onClick={onToggleMini}
      >
        <svg {...icon}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <rect x="11.5" y="11" width="7" height="5.5" rx="1" />
        </svg>
        <span className="tb-lbl">{st.pipToolbarShort}</span>
      </button>
      <button className="tb" data-tip={t.tbDnd} aria-label={t.tbDnd} title={t.tbDnd} onClick={onDnd}>
        <svg {...icon}>
          <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
        </svg>
        <span className="tb-lbl">{t.tbDndShort}</span>
      </button>
      <span className="mx-0.5 hidden h-4 w-px bg-white/10 sm:inline-block" aria-hidden="true" />
      <button
        className="tb tb-guide"
        data-tip={t.tbGuide}
        aria-label={t.tbGuide}
        title={t.tbGuide}
        aria-pressed={panel === "guide"}
        onClick={() => toggle("guide")}
      >
        <svg {...icon}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.4a2.5 2.5 0 014.8.9c0 1.6-2.4 2.1-2.4 3.4" />
          <circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none" />
        </svg>
        <span className="tb-lbl">{t.tbGuideShort}</span>
      </button>
    </nav>
  );
}
~~~~

### 14. `src/App.tsx`（修改，共 1085 行）

~~~~tsx
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio/engine";
import { AlbumPanel } from "./components/AlbumPanel";
import { ArrivalCeremony, CabinAtmosphere, type ArrivalCeremonyData } from "./components/ArrivalCeremony";
import { ConstellationCard } from "./components/ConstellationCard";
import { CosmicEvents } from "./components/CosmicEvents";
import { DebugPerfHud } from "./components/DebugPerfHud";
import { Hud, LangSwitch, Toolbar, type PanelId } from "./components/Hud";
import { MiniPipWindow, useMiniPipController } from "./components/MiniPipWindow";
import { BridgeGuideDrawer, OnboardingTour } from "./components/OnboardingTour";
import { LogPanel, SoundPanel, TodoPanel } from "./components/Panels";
import { PhaseChronometer } from "./components/PhaseChronometer";
import { RitualPanel } from "./components/RitualPanel";
import { StarChartPanel } from "./components/StarChartPanel";
import { CHANNELS } from "./data/bodies";
import {
  CONSTELLATIONS,
  getActiveFrontierIndex,
  getConstellationProgress,
  getLitConstellationCount,
} from "./data/constellations";
import {
  fmtLyLocalized,
  getBlendedDestAtmosphere,
  getBotanicalTier,
  getDestination,
  getSectorGateInfo,
  resolveTargetDestId,
} from "./data/destinations";
import {
  getDiscoveredPhenomenaCount,
  getPhenomenon,
  type PhenomenonId,
} from "./data/phenomena";
import { emptyDailyPlan, getCurrentPhase, getHudAnchor, getPhaseProgress, shiftDayKey } from "./game/ritual";
import {
  DEBUG,
  addTakeaway,
  broadcastTimerState,
  dismissOtherTabNotice,
  dismissRecoveryNotice,
  getSave,
  recordPhenomenonDiscovery,
  updateSave,
  useSave,
  useStorageMeta,
} from "./game/save";
import { useVoyage, voyage } from "./game/voyage";
import { CHANNEL_TEXT, UI } from "./i18n";
import { getRitualUI } from "./ritualI18n";
import Cockpit, { BLOOM_AT } from "./scene/Cockpit";
import { DEBUG_EVENT, DEBUG_PERF, initDebugBridge } from "./scene/perfDebug";
import SpaceCanvas, { type ConstellationPulseReq } from "./scene/SpaceCanvas";
import { useMediaSessionIntegration } from "./system/mediaSession";
import { sendGentleBackgroundNotice } from "./system/notifications";
import { sysTr } from "./system/systemI18n";
import { useScreenWakeLock } from "./system/wakeLock";

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

function useReducedMotion() {
  const [r, setR] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

export default function App() {
  const autostart =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).get("autostart") === "1" || (DEBUG && !!DEBUG_EVENT));
  const [started, setStarted] = useState(autostart);
  const [introGone, setIntroGone] = useState(autostart);

  useEffect(() => {
    if (!DEBUG) return;
    initDebugBridge();
  }, []);

  useEffect(() => {
    if (!DEBUG || !DEBUG_EVENT || !started) return;
    const tId = window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("dsf:debug-event", { detail: { id: DEBUG_EVENT } })
      );
    }, 180);
    return () => window.clearTimeout(tId);
  }, [started]);
  const [panel, setPanel] = useState<PanelId>(null);
  const [dnd, setDnd] = useState(false);
  const [whisper, setWhisper] = useState({ text: "", key: 0 });
  const [ceremony, setCeremony] = useState<ArrivalCeremonyData | null>(null);
  const [pendingTakeaway, setPendingTakeaway] = useState<ArrivalCeremonyData | null>(null);
  const [logStampedPulse, setLogStampedPulse] = useState(false);
  const [albumFocus, setAlbumFocus] = useState<string | null>(null);
  const [albumInitialTab, setAlbumInitialTab] = useState<"postcards" | "phenomena">("postcards");
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepIdx, setTourStepIdx] = useState(0);
  const [lastTouchedProp, setLastTouchedProp] = useState<string | null>(null);
  const [selectedConstellationId, setSelectedConstellationId] = useState<string | null>(null);
  const [pulseConstellation, setPulseConstellation] = useState<ConstellationPulseReq | null>(null);
  const [waterKey, setWaterKey] = useState(0);
  const [dewKey, setDewKey] = useState(0);
  const [radioKey, setRadioKey] = useState(0);
  const [sipKey, setSipKey] = useState(0);
  const [journalKey, setJournalKey] = useState(0);
  const [auraNowTick, setAuraNowTick] = useState(() => Date.now());
  const windowRef = useRef<HTMLDivElement>(null);
  const tourOpenTimer = useRef<number | null>(null);
  const lastGrow = useRef(0);
  const logPulseTimer = useRef<number | null>(null);
  const reduced = useReducedMotion();

  const lang = useSave((s) => s.lang);
  const t = UI[lang];
  const channel = useSave((s) => s.channel);
  const muted = useSave((s) => s.muted);
  const waters = useSave((s) => s.waters);
  const lampOn = useSave((s) => s.lampOn);
  const currentDestId = useSave((s) => s.currentDestId);
  const plannedDestId = useSave((s) => s.plannedDestId);
  const unlockedSectors = useSave((s) => s.unlockedSectors);
  const frontierCount = useSave((s) => s.frontierCount);
  const keepsakes = useSave((s) => s.keepsakes);
  const unlockedAt = useSave((s) => s.unlockedAt);
  const cardCount = Object.keys(unlockedAt).length;
  const seenCards = useSave((s) => s.seenCards);
  const phenomena = useSave((s) => s.phenomena);
  const seenPhenomena = useSave((s) => s.seenPhenomena);
  const starlightAura = useSave((s) => s.starlightAura);
  const discoveredPhenomenaCount = useMemo(
    () => getDiscoveredPhenomenaCount(phenomena),
    [phenomena]
  );
  const litConstellations = useSave((s) => getLitConstellationCount(s.sessions));
  const seenConstellations = useSave((s) => s.seenConstellations);
  const dailyPlans = useSave((s) => s.dailyPlans);
  const ecoSky = useSave((s) => s.ecoSky);
  const wakeLockEnabled = useSave((s) => s.wakeLockEnabled);
  const storageMeta = useStorageMeta();
  const st = sysTr(lang);

  const phase = useVoyage((s) => s.phase);
  const running = useVoyage((s) => s.running);
  const warping = useVoyage((s) => s.warping);
  const legStep = useVoyage((s) => Math.round(s.legP * 20) / 20);

  const currentSector = useMemo(() => getDestination(currentDestId).sector, [currentDestId]);

  const activeAuraId: PhenomenonId | null =
    starlightAura && starlightAura.expiresAt > auraNowTick ? starlightAura.id : null;

  // Single scheduled timeout to clear Starlight Aura cleanly on expiry (zero polling / zero rAF)
  useEffect(() => {
    if (!starlightAura) return;
    const remaining = starlightAura.expiresAt - Date.now();
    if (remaining <= 0) {
      updateSave({ starlightAura: null });
      return;
    }
    const id = window.setTimeout(() => {
      setAuraNowTick(Date.now());
      const cur = getSave().starlightAura;
      if (cur && cur.expiresAt <= Date.now()) {
        updateSave({ starlightAura: null });
      }
    }, remaining + 80);
    return () => window.clearTimeout(id);
  }, [starlightAura]);

  const botanicalTier = useMemo(
    () => getBotanicalTier(waters, unlockedSectors, unlockedAt),
    [waters, unlockedSectors, unlockedAt]
  );

  const pipThemeVars = useMemo(() => {
    const targetId = resolveTargetDestId(currentDestId, plannedDestId, unlockedSectors, frontierCount);
    const atmo = getBlendedDestAtmosphere(currentDestId, targetId, phase === "focus" ? legStep : 0);
    const auraDef = activeAuraId ? getPhenomenon(activeAuraId) : null;
    return {
      "--planet-rim": atmo.rimRgb,
      "--planet-glow": atmo.glowRgb,
      "--planet-accent": atmo.accentHex,
      "--aura-rgb": auraDef ? auraDef.auraRgb : atmo.rimRgb,
      "--aura-strength": auraDef ? "1" : "0",
    };
  }, [currentDestId, plannedDestId, unlockedSectors, frontierCount, phase, legStep, activeAuraId]);

  const atmosphereStyle = pipThemeVars as CSSProperties;

  const todayPlan = dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
  const journalPulse = todayPlan.emergency.active;

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.title = UI[lang].pageTitle;
  }, [lang]);

  useEffect(() => {
    return () => {
      if (logPulseTimer.current !== null) window.clearTimeout(logPulseTimer.current);
      if (tourOpenTimer.current !== null) window.clearTimeout(tourOpenTimer.current);
    };
  }, []);

  const say = useCallback((text: string) => setWhisper((w) => ({ text, key: w.key + 1 })), []);

  // 多标签页计时状态同步（零轮询，仅状态切换时广播）
  useEffect(() => {
    broadcastTimerState(running, phase);
  }, [running, phase]);

  // 屏幕常亮：仅在计时运行期间请求，暂停或切出页面自动释放
  const wakeLockStatus = useScreenWakeLock(wakeLockEnabled, running);

  // Document Picture-in-Picture 迷你窗控制器（不支持或权限受限时自动降级为页内可拖动仪表）
  const miniPip = useMiniPipController({
    title: st.pipTitle,
    themeVars: pipThemeVars,
    onFallbackWhisper: useCallback(
      (reason: "unsupported" | "denied") => {
        const curSt = sysTr(getSave().lang);
        say(reason === "denied" ? curSt.pipDeniedWhisper : curSt.pipFallbackWhisper);
      },
      [say]
    ),
  });

  // Media Session 媒体键与系统通知栏控制集成（独立静音载体，不影响 Web Audio 电平）
  const handleMediaPlay = useCallback(() => {
    audio.resumeContext();
    const cur = voyage.getSnap();
    if (!cur.running) voyage.toggle();
  }, []);

  const handleMediaPause = useCallback(() => {
    const cur = voyage.getSnap();
    if (cur.running) voyage.pause(false);
  }, []);

  const handleMediaNextChannel = useCallback(() => {
    const s = getSave();
    const next = (s.channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
  }, []);

  const handleMediaPrevChannel = useCallback(() => {
    const s = getSave();
    const prev = (s.channel - 1 + CHANNELS.length) % CHANNELS.length;
    updateSave({ channel: prev });
    audio.setChannel(prev, true);
    setRadioKey((k) => k + 1);
  }, []);

  useMediaSessionIntegration({
    started,
    phase,
    running,
    muted,
    channel,
    lang,
    currentDestId,
    plannedDestId,
    unlockedSectors,
    frontierCount,
    onPlay: handleMediaPlay,
    onPause: handleMediaPause,
    onNextChannel: handleMediaNextChannel,
    onPrevChannel: handleMediaPrevChannel,
  });

  const completeTour = useCallback(() => {
    setTourOpen(false);
    setLastTouchedProp(null);
    if (!getSave().seenOnboarding) {
      updateSave({ seenOnboarding: true });
    }
  }, []);

  const startTour = useCallback(() => {
    setPanel(null);
    setCeremony(null);
    setSelectedConstellationId(null);
    setDnd(false);
    setTourStepIdx(0);
    setLastTouchedProp(null);
    setTourOpen(true);
  }, []);

  const previewCosmicWonder = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent("dsf:spawn-phenomenon", { detail: { id: "aurora_curtain", preview: true } })
    );
  }, []);

  const openWondersGallery = useCallback(() => {
    setAlbumFocus(null);
    setAlbumInitialTab("phenomena");
    setPanel("album");
  }, []);

  /* ---------- 启航 ---------- */
  const begin = useCallback(() => {
    if (started) return;
    setStarted(true);
    const s = getSave();
    audio.start({ vol: s.vol, muted: s.muted, channel: s.channel, phase: "rest" }).catch((e) => console.error("audio", e));
    window.setTimeout(() => setIntroGone(true), 2400);
    window.setTimeout(() => {
      const cur = getSave();
      const plan = cur.dailyPlans[shiftDayKey(0)];
      const mantra = plan?.prep.mantra.trim();
      say(mantra ? `「${mantra}」` : UI[cur.lang].welcomeWhisper);
    }, 2000);
    // Launch calm first-time Bridge Orientation once for new officers (never blocks autostart/debug)
    if (!s.seenOnboarding && !autostart && !DEBUG) {
      if (tourOpenTimer.current !== null) window.clearTimeout(tourOpenTimer.current);
      tourOpenTimer.current = window.setTimeout(() => {
        setTourStepIdx(0);
        setLastTouchedProp(null);
        setTourOpen(true);
      }, 1550);
    }
  }, [started, autostart, say]);

  /* ---------- 航行事件 → 声音、跃迁与抵达仪式 ---------- */
  useEffect(() => {
    return voyage.on((e) => {
      const s = getSave();
      const l = s.lang;
      const ui = UI[l];
      const r = getRitualUI(l);
      switch (e.type) {
        case "depart": {
          setCeremony(null);
          setPendingTakeaway(null);
          const tgtName = getDestination(e.targetDestId).text[l].name;
          audio.setPhase("focus");
          if (e.auto) audio.departChime();
          const plan = s.dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
          const anchor = getHudAnchor(plan, getCurrentPhase());
          if (anchor?.text) {
            say(r.departWithAnchor(tgtName, anchor.text));
          } else {
            say(ui.departWhisper(tgtName));
          }
          break;
        }
        case "arrive": {
          const dest = getDestination(e.destId);
          const bName = dest.text[l].name;
          audio.setPhase("rest");
          audio.arrive(dest.chord);
          let newConstellationName: string | undefined;
          if (e.newConstellationId) {
            const cDef = CONSTELLATIONS.find((c) => c.id === e.newConstellationId);
            setPulseConstellation({ id: e.newConstellationId, key: Date.now(), celebration: true });
            if (cDef) {
              newConstellationName = cDef.text[l].name;
              say(ui.chartWhisperUnlocked(cDef.text[l].name));
            } else {
              say(ui.arriveWhisper(bName));
            }
          } else {
            const frontier = CONSTELLATIONS[getActiveFrontierIndex(s.sessions)];
            if (frontier) {
              setPulseConstellation({ id: frontier.id, key: Date.now(), celebration: false });
            }
            say(ui.arriveWhisper(bName));
          }
          const arrivalData: ArrivalCeremonyData = {
            id: Date.now(),
            destId: e.destId,
            isNew: e.isNew,
            newConstellationName,
            gateReady: e.gateReady,
            unlockedKeepsake: e.unlockedKeepsake,
            durationMin: s.focusMin,
          };
          setCeremony(arrivalData);
          setPendingTakeaway(arrivalData);
          sendGentleBackgroundNotice({
            enabled: s.notificationsEnabled,
            kind: "arrive",
            lang: l,
            destName: bName,
            isNew: e.isNew,
          });
          break;
        }
        case "restEnd": {
          const nextId = resolveTargetDestId(
            s.currentDestId,
            s.plannedDestId,
            s.unlockedSectors,
            s.frontierCount
          );
          const nextName = getDestination(nextId).text[l].name;
          sendGentleBackgroundNotice({
            enabled: s.notificationsEnabled,
            kind: "restEnd",
            lang: l,
            destName: nextName,
          });
          break;
        }
        case "warpStart": {
          setCeremony(null);
          setPendingTakeaway(null);
          setPanel(null);
          audio.warpJump(e.durMs / 1000);
          say(ui.warpStartWhisper(ui.sectorNames[e.toSector]));
          break;
        }
        case "warpEnd": {
          const dest = getDestination(e.destId);
          audio.arrive(dest.chord);
          if (e.unlockedKeepsake) {
            say(ui.keepsakeUnlockedLabel(ui.keepsakeNames[e.unlockedKeepsake]));
          } else {
            say(ui.warpEndWhisper(dest.text[l].name, ui.sectorNames[e.sector]));
          }
          break;
        }
        case "pause":
          say(e.auto ? ui.pauseAutoWhisper : ui.pauseWhisper);
          break;
        case "resume":
          say(ui.resumeWhisper);
          break;
        case "stop":
          setCeremony(null);
          audio.setPhase("rest");
          say(ui.stopWhisper);
          break;
        case "breakStart":
          audio.setPhase("rest");
          audio.poke("cup");
          say(ui.breakStartWhisper(DEBUG ? 0 : s.breakMin));
          break;
        default:
          break;
      }
    });
  }, [say]);

  /* ---------- 切换标签页：温和暂停，不扣进度 ---------- */
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        if (getSave().autoPause) voyage.pause(true);
      } else {
        audio.resumeContext();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  /* ---------- 键盘 ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (tourOpen) completeTour();
        else if (ceremony) setCeremony(null);
        else if (panel) setPanel(null);
        else if (selectedConstellationId) setSelectedConstellationId(null);
        else if (miniPip.mode === "floating") miniPip.close();
        else if (dnd) setDnd(false);
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (
        e.code === "Space" &&
        started &&
        !dnd &&
        tag !== "INPUT" &&
        tag !== "BUTTON" &&
        tag !== "TEXTAREA" &&
        targetEl?.getAttribute("role") !== "button"
      ) {
        e.preventDefault();
        voyage.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourOpen, completeTour, ceremony, panel, selectedConstellationId, miniPip, dnd, started]);

  /* ---------- 抵达学习收获盖章 ---------- */
  const handleStampTakeaway = useCallback(
    (text: string) => {
      const targetData = ceremony ?? pendingTakeaway;
      if (targetData) {
        addTakeaway(text, targetData.destId, targetData.durationMin);
      }
      audio.poke("journal");
      setCeremony(null);
      setPendingTakeaway(null);
      setLogStampedPulse(true);
      if (logPulseTimer.current !== null) window.clearTimeout(logPulseTimer.current);
      logPulseTimer.current = window.setTimeout(() => setLogStampedPulse(false), 4500);
      say(UI[getSave().lang].arrivalStampedWhisper);
    },
    [ceremony, pendingTakeaway, say]
  );

  const handleViewPostcardFromCeremony = useCallback((destId: string) => {
    setCeremony(null);
    setAlbumFocus(destId);
    setPanel("album");
  }, []);

  const handleEngageWarp = useCallback(
    (gate: "heliopause" | "horizon") => {
      const s = getSave();
      const gateInfo = getSectorGateInfo(s.currentDestId, s.unlockedSectors);
      let targetDestId = gateInfo && gateInfo.gate === gate ? gateInfo.targetDestId : null;
      // Allow re-crossing the Pluto Heliopause threshold or Horizon gate interactively anytime when docked there
      if (!targetDestId && gate === "heliopause" && s.currentDestId === "pluto") {
        targetDestId = "exo_proxima";
      } else if (!targetDestId && gate === "horizon" && s.currentDestId === "exo_blackhole") {
        targetDestId = `drift:${Math.max(1, s.frontierCount + 1)}`;
      }
      if (!targetDestId) return;
      setCeremony(null);
      setPanel(null);
      voyage.triggerWarp(targetDestId, { gate, reduced });
    },
    [reduced]
  );

  /* ---------- 驾驶台互动与星际纪念物 ---------- */
  const onRadio = useCallback(() => {
    const s = getSave();
    const next = (s.channel + 1) % CHANNELS.length;
    updateSave({ channel: next });
    audio.setChannel(next, true);
    setRadioKey((k) => k + 1);
    setLastTouchedProp(s.lang === "zh" ? "黄铜收音机" : "Brass Radio");
    const chText = CHANNEL_TEXT[CHANNELS[next].id][s.lang];
    say(UI[s.lang].radioWhisper(chText.name, chText.hint));
  }, [say]);

  const onLamp = useCallback(() => {
    const s = getSave();
    const next = !s.lampOn;
    updateSave({ lampOn: next });
    audio.poke("lamp");
    setLastTouchedProp(s.lang === "zh" ? "绿罩台灯" : "Banker's Lamp");
    const ui = UI[s.lang];
    say(next ? ui.lampOnWhisper : ui.lampOffWhisper);
  }, [say]);

  const onWater = useCallback(() => {
    audio.poke("water");
    setWaterKey((k) => k + 1);
    const now = Date.now();
    const cd = DEBUG ? 4000 : 60000;
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "舱内绿植" : "Cabin Plant");
    const ui = UI[s.lang];
    if (now - lastGrow.current >= cd) {
      lastGrow.current = now;
      const prevTier = getBotanicalTier(s.waters, s.unlockedSectors, s.unlockedAt);
      const w = s.waters + 1;
      const nextTier = getBotanicalTier(w, s.unlockedSectors, s.unlockedAt);
      updateSave({ waters: w });
      if (nextTier === 3 && prevTier < 3) say(ui.plantTier3Whisper);
      else if (nextTier === 2 && prevTier < 2) say(ui.plantTier2Whisper);
      else if (w === BLOOM_AT) say(ui.bloomWhisper);
      else if (w > BLOOM_AT) say(ui.bloomedWhisper);
      else say(pick(ui.waterGrowWhispers));
    } else {
      say(ui.waterMoistWhisper);
    }
  }, [say]);

  const onCup = useCallback(() => {
    audio.poke("cup");
    setSipKey((k) => k + 1);
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "咖啡杯" : "Coffee Mug");
    say(pick(UI[s.lang].cupWhispers));
  }, [say]);

  const onJournal = useCallback(() => {
    audio.poke("journal");
    setJournalKey((k) => k + 1);
    const s = getSave();
    setLastTouchedProp(s.lang === "zh" ? "航行手账" : "Voyage Journal");
    setPanel((cur) => {
      const opening = cur !== "ritual";
      if (opening) {
        const r = getRitualUI(s.lang);
        const plan = s.dailyPlans[shiftDayKey(0)] ?? emptyDailyPlan();
        const ph = getCurrentPhase();
        const prog = getPhaseProgress(plan, ph);
        say(r.journalOpenWhisper(r.phases[ph].title, prog.done, prog.total));
      }
      return opening ? "ritual" : null;
    });
  }, [say]);

  const onAstrolabe = useCallback(() => {
    audio.poke("astrolabe");
    setAlbumFocus(null);
    setPanel((cur) => (cur === "album" ? null : "album"));
  }, []);

  const onPrism = useCallback(() => {
    audio.poke("prism");
    const s = getSave();
    const curDest = getDestination(s.currentDestId);
    const dt = curDest.text[s.lang];
    say(UI[s.lang].prismWhisper(dt.name, dt.spectrum));
  }, [say]);

  const onHorizonSeal = useCallback(() => {
    audio.poke("seal");
    const s = getSave();
    const worlds = Object.keys(s.unlockedAt).length;
    const sectors = s.unlockedSectors.length;
    say(UI[s.lang].sealWhisper(worlds, sectors, fmtLyLocalized(s.totalLy, s.lang)));
  }, [say]);

  const onSealReward = useCallback(() => {
    setWaterKey((k) => k + 1);
    const s = getSave();
    updateSave({ waters: s.waters + 1 });
  }, []);

  const onPoke = useCallback(
    (kind: "rock" | "station") => {
      audio.poke(kind);
      const ui = UI[getSave().lang];
      say(pick(kind === "rock" ? ui.rockWhispers : ui.stationWhispers));
    },
    [say]
  );

  const handlePhenomenonReward = useCallback(
    (id: PhenomenonId, mode: "sighted" | "captured", alreadySightedInInstance: boolean) => {
      const res = recordPhenomenonDiscovery(id, mode, alreadySightedInInstance);
      setAuraNowTick(Date.now());
      const curLang = getSave().lang;
      const ui = UI[curLang];
      const def = getPhenomenon(id);
      const pText = def.text[curLang];

      if (mode === "captured") {
        audio.phenomenonCapture(id);
        setDewKey((k) => k + 1);
        if (res.nextTier === 3 && res.prevTier < 3) say(ui.plantTier3Whisper);
        else if (res.nextTier === 2 && res.prevTier < 2) say(ui.plantTier2Whisper);
        else if (res.watersAdded > 0 && res.newWaters === BLOOM_AT) say(ui.bloomWhisper);
        else say(ui.phenomCapturedWhisper(pText.name, res.dewAdded, pText.auraLabel));
      } else {
        setDewKey((k) => k + 1);
        if (res.isFirstDiscovery) {
          audio.poke("prism");
        }
        if (res.nextTier === 3 && res.prevTier < 3) say(ui.plantTier3Whisper);
        else if (res.nextTier === 2 && res.prevTier < 2) say(ui.plantTier2Whisper);
        else if (res.watersAdded > 0 && res.newWaters === BLOOM_AT) say(ui.bloomWhisper);
        else say(ui.phenomPassiveWhisper(pText.name, res.dewAdded));
      }

      return {
        dewAdded: res.dewAdded,
        watersAdded: res.watersAdded,
        isFirstDiscovery: res.isFirstDiscovery,
        isFirstCapture: res.isFirstCapture,
      };
    },
    [say]
  );

  const onChannel = useCallback((i: number) => {
    updateSave({ channel: i });
    audio.setChannel(i, true);
    setRadioKey((k) => k + 1);
  }, []);

  const onSelectConstellation = useCallback(
    (id: string | null) => {
      setSelectedConstellationId(id);
      if (!id) return;
      const idx = CONSTELLATIONS.findIndex((c) => c.id === id);
      if (idx < 0) return;
      const s = getSave();
      const ui = UI[s.lang];
      const def = CONSTELLATIONS[idx];
      const prog = getConstellationProgress(idx, s.sessions);
      audio.constellation(idx, prog.litStars > 0);
      const cText = def.text[s.lang];
      if (prog.state === "lit") say(ui.chartWhisperLit(cText.name, cText.alphaStar));
      else if (prog.state === "kindling") say(ui.chartWhisperKindling(cText.name, prog.remainingSessions));
      else say(ui.chartWhisperUncharted(cText.name, def.unlockSessions));
    },
    [say]
  );

  const onPulseConstellation = useCallback((id: string) => {
    const idx = CONSTELLATIONS.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const s = getSave();
    const prog = getConstellationProgress(idx, s.sessions);
    audio.constellation(idx, prog.litStars > 0);
    setPulseConstellation({ id, key: Date.now() });
  }, []);

  const enterDnd = () => {
    setTourOpen(false);
    setCeremony(null);
    setPanel(null);
    setSelectedConstellationId(null);
    setDnd(true);
  };

  const activeTourStepId =
    tourOpen && !dnd ? t.tourSteps[Math.max(0, Math.min(t.tourSteps.length - 1, tourStepIdx))]?.id : undefined;

  return (
    <div
      className="app"
      style={atmosphereStyle}
      data-started={started}
      data-dnd={dnd}
      data-reduced={reduced}
      data-lamp={lampOn}
      data-aura={activeAuraId ? "true" : "false"}
      data-tour-step={activeTourStepId}
    >
      <div className="scene-fade">
        <SpaceCanvas
          windowRef={windowRef}
          started={started}
          reduced={reduced}
          dnd={dnd}
          selectedConstellationId={selectedConstellationId}
          pulseConstellation={pulseConstellation}
          onPoke={onPoke}
          onSelectConstellation={onSelectConstellation}
          onEngageWarp={handleEngageWarp}
        />

        {/* 舷窗：窗外为 canvas，窗内叠加星球氛围微尘、罕见奇观多阶段动态演出、抵达仪式与极简 HUD */}
        <div ref={windowRef} className="scene-window">
          <CabinAtmosphere active={started} dnd={dnd} reduced={reduced} />
          <CosmicEvents
            windowRef={windowRef}
            active={started}
            reduced={reduced}
            ecoSky={ecoSky}
            currentDestId={currentDestId}
            sector={currentSector}
            warping={warping}
            dnd={dnd}
            lang={lang}
            onPhenomenonReward={handlePhenomenonReward}
          />
          <Hud
            dnd={dnd}
            whisper={whisper}
            ceremonyOpen={!!ceremony}
            canAddTakeaway={!ceremony && !!pendingTakeaway}
            onOpenTakeaway={() => pendingTakeaway && setCeremony(pendingTakeaway)}
            onOpenJournal={() => setPanel("ritual")}
            onEngageWarp={handleEngageWarp}
          />
          {ceremony && (
            <ArrivalCeremony
              ceremony={ceremony}
              reduced={reduced}
              dnd={dnd}
              onStamp={handleStampTakeaway}
              onSkip={() => setCeremony(null)}
              onViewPostcard={handleViewPostcardFromCeremony}
              onEngageWarp={handleEngageWarp}
            />
          )}
        </div>

        <header className="top-bar" aria-hidden={dnd || undefined} inert={dnd || undefined}>
          <div className="flex min-w-0 items-center gap-2 text-[#8795a3]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-85" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 13l15-4 3 3-3 3-15-2z" />
              <path d="M7 12.5V9l4-1" />
              <path d="M2 12h-0" />
            </svg>
            <span className="font-mono-tech text-[11.5px] leading-none tracking-[0.24em] text-[#b4c1ce]/85 max-sm:text-[10px] max-sm:tracking-[0.12em]">
              {t.brand}
            </span>
            {DEBUG && (
              <span className="shrink-0 rounded-[4px] border border-[#d8b27f]/35 px-1.5 py-px font-mono-tech text-[9.5px] tracking-wider text-[#d8b27f]/85">
                DEBUG
              </span>
            )}
            {storageMeta.status === "memory_fallback" && (
              <button
                type="button"
                data-testid="memory-mode-badge"
                onClick={() => setPanel("log")}
                title={st.storageMemoryBadgeTitle}
                aria-label={st.storageMemoryBadge}
                className="flex min-h-[40px] shrink-0 items-center px-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
              >
                <span className="flex items-center gap-1.5 rounded-[5px] border border-[#d8b27f]/35 bg-[#1a1510]/85 px-2 py-1 text-[10.5px] leading-none tracking-[0.04em] text-[#e7cda0] transition hover:border-[#d8b27f]/60 hover:bg-[#241c14]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e5bf82]" aria-hidden="true" />
                  <span className="whitespace-nowrap">{st.storageMemoryBadge}</span>
                </span>
              </button>
            )}
          </div>
          <Toolbar
            panel={panel}
            muted={muted}
            miniOpen={miniPip.mode !== "closed"}
            newCards={cardCount > seenCards || discoveredPhenomenaCount > seenPhenomena}
            newConstellations={litConstellations > seenConstellations}
            journalPulse={journalPulse}
            logStampedPulse={logStampedPulse}
            onPanel={(p) => {
              if (p !== null && tourOpen) completeTour();
              if (p !== "album") {
                setAlbumFocus(null);
                setAlbumInitialTab("postcards");
              }
              if (p === "log") setLogStampedPulse(false);
              if (p === "ritual") {
                audio.poke("journal");
                setJournalKey((k) => k + 1);
              }
              setPanel(p);
            }}
            onToggleMini={miniPip.toggle}
            onDnd={enterDnd}
          />
        </header>

        <section className="console" aria-label={t.consoleAria} aria-hidden={dnd || undefined} inert={dnd || undefined}>
          <Cockpit
            interactive={started && !dnd}
            lampOn={lampOn}
            muted={muted}
            channel={channel}
            waters={waters}
            botanicalTier={botanicalTier}
            keepsakes={keepsakes}
            waterKey={waterKey}
            dewKey={dewKey}
            starlightAuraId={activeAuraId}
            radioKey={radioKey}
            sipKey={sipKey}
            journalKey={journalKey}
            journalOpen={panel === "ritual"}
            onRadio={onRadio}
            onLamp={onLamp}
            onWater={onWater}
            onCup={onCup}
            onJournal={onJournal}
            onAstrolabe={onAstrolabe}
            onPrism={onPrism}
            onHorizonSeal={onHorizonSeal}
          />
        </section>

        <PhaseChronometer
          dnd={dnd}
          lampOn={lampOn}
          onOpenJournal={() => setPanel("ritual")}
          onOpenSettings={() => setPanel("log")}
        />

        {selectedConstellationId && !dnd && panel !== "chart" && (
          <ConstellationCard
            constellationId={selectedConstellationId}
            onClose={() => setSelectedConstellationId(null)}
            onOpenAtlas={() => setPanel("chart")}
            onPulse={onPulseConstellation}
          />
        )}

        {panel === "sound" && <SoundPanel onChannel={onChannel} onClose={() => setPanel(null)} />}
        {panel === "ritual" && <RitualPanel onClose={() => setPanel(null)} onWhisper={say} onSealReward={onSealReward} />}
        {panel === "todo" && <TodoPanel onClose={() => setPanel(null)} />}
        {panel === "chart" && (
          <StarChartPanel
            selectedId={selectedConstellationId}
            onSelect={(id) => setSelectedConstellationId(id)}
            onPulse={onPulseConstellation}
            onClose={() => {
              setPanel(null);
              setSelectedConstellationId(null);
            }}
          />
        )}
        {panel === "album" && (
          <AlbumPanel
            focusId={albumFocus}
            initialTab={albumInitialTab}
            onEngageWarp={handleEngageWarp}
            onClose={() => {
              setPanel(null);
              setAlbumFocus(null);
              setAlbumInitialTab("postcards");
            }}
          />
        )}
        {panel === "log" && (
          <LogPanel
            reduced={reduced}
            wakeLockStatus={wakeLockStatus}
            miniMode={miniPip.mode}
            onToggleMini={miniPip.toggle}
            onWhisper={say}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === "guide" && (
          <BridgeGuideDrawer
            onClose={() => setPanel(null)}
            onStartTour={startTour}
            onPreviewWonder={previewCosmicWonder}
            onOpenPanel={(nextPanel) => {
              if (nextPanel === "ritual") {
                audio.poke("journal");
                setJournalKey((k) => k + 1);
              }
              setPanel(nextPanel);
            }}
            onOpenWonders={openWondersGallery}
          />
        )}

        {/* 温和的系统状态浮条：存档自愈提示 / 另一标签页计时提示 */}
        {started && !dnd && (storageMeta.recoveryNotice || (storageMeta.otherTabRunning && !storageMeta.otherTabDismissed)) && (
          <div
            className="pointer-events-none fixed left-1/2 top-[56px] z-30 flex w-[min(460px,calc(100vw-24px))] -translate-x-1/2 flex-col gap-2"
            role="status"
            aria-live="polite"
          >
            {storageMeta.recoveryNotice && (
              <div
                data-testid="recovery-banner"
                className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#d8b27f]/35 bg-[#0c111a]/92 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
              >
                <p className="m-0 flex-1 text-[12px] leading-relaxed text-[#e6d7bd]">
                  {st.recoveryBannerText}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      dismissRecoveryNotice();
                      setPanel("log");
                    }}
                    className="flex min-h-[40px] items-center rounded-[6px] border border-[#d8b27f]/45 bg-[#d8b27f]/14 px-2.5 text-[11.5px] text-[#f2dbb3] transition hover:bg-[#d8b27f]/24 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8c68b]/80"
                  >
                    {st.recoveryBannerAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissRecoveryNotice()}
                    className="flex min-h-[40px] items-center rounded-[6px] border border-white/[0.1] px-2.5 text-[11.5px] text-[#9aa8b6] transition hover:bg-white/[0.06] hover:text-[#e1e9f0] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#d8b27f]/70"
                  >
                    {st.recoveryBannerDismiss}
                  </button>
                </div>
              </div>
            )}

            {storageMeta.otherTabRunning && !storageMeta.otherTabDismissed && (
              <div
                data-testid="other-tab-banner"
                className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#8fd2cc]/30 bg-[#0b121b]/92 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
              >
                <p className="m-0 flex-1 text-[12px] leading-relaxed text-[#c6e5e2]">
                  {st.otherTabBannerText}
                </p>
                <button
                  type="button"
                  onClick={() => dismissOtherTabNotice()}
                  className="flex min-h-[40px] shrink-0 items-center rounded-[6px] border border-white/[0.1] px-2.5 text-[11.5px] text-[#9fb2c0] transition hover:bg-white/[0.06] hover:text-[#e5eef6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8fd2cc]/70"
                >
                  {st.otherTabBannerDismiss}
                </button>
              </div>
            )}
          </div>
        )}

        <MiniPipWindow
          mode={miniPip.mode}
          pipContainer={miniPip.pipContainer}
          reduced={reduced}
          themeVars={pipThemeVars}
          onClose={miniPip.close}
        />

        <OnboardingTour
          open={tourOpen && started && !dnd}
          stepIndex={tourStepIdx}
          lastTouchedProp={lastTouchedProp}
          onStepChange={(idx) => {
            setTourStepIdx(idx);
            setLastTouchedProp(null);
          }}
          onComplete={completeTour}
          onPreviewWonder={previewCosmicWonder}
          onOpenWonders={openWondersGallery}
        />

        {dnd && (
          <button className="dnd-exit" onClick={() => setDnd(false)} aria-label={t.exitDnd} title={t.exitDnd}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      {!introGone && (
        <div className={`intro ${started ? "leaving" : ""}`}>
          <div className="intro-iris" aria-hidden="true" />
          <div className="intro-stars" aria-hidden="true" />
          <LangSwitch className="intro-lang" />
          <p className="font-mono-tech mb-2.5 px-4 text-center text-[10.5px] tracking-[0.44em] text-[#9eb0c0]/80 max-sm:tracking-[0.22em]">
            {t.introSub}
          </p>
          <h1 className="font-editorial mb-3 px-4 text-center text-[clamp(34px,7.5vw,60px)] font-normal leading-[1.08] tracking-[0.14em] text-[#e7decb] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] max-sm:tracking-[0.08em]">
            {t.introTitle}
          </h1>
          <p className="mb-7 max-w-[470px] px-6 text-center text-[13px] leading-[1.85] tracking-[0.04em] text-[#9aa8b7]">
            {t.introDesc1}
            <br />
            {t.introDesc2}
          </p>

          <ul className="mb-9 grid w-full max-w-[620px] grid-cols-1 gap-4 border-y border-[#d8b27f]/[0.14] bg-[#070b12]/45 px-6 py-4 backdrop-blur-sm sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/[0.07] sm:px-2">
            {t.introPillars.map((item, idx) => (
              <li key={item.title} className="flex flex-col items-center px-4 text-center">
                <span className="mb-1.5 text-[#d8b27f]/85" aria-hidden="true">
                  {idx === 0 ? (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 14.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 0V5.2l7-1.4v8.7" />
                      <circle cx="13" cy="12.5" r="2" />
                    </svg>
                  ) : idx === 1 ? (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="10" cy="10" r="6.5" />
                      <path d="M10 6.5V10l2.4 1.6" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 4.5h9.5a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5Z" />
                      <path d="M7 8.5h5.5M7 11.5h4" />
                    </svg>
                  )}
                </span>
                <span className="text-[12px] font-medium tracking-[0.06em] text-[#d9e2ec]">{item.title}</span>
                <span className="mt-1 text-[11px] leading-[1.55] tracking-[0.02em] text-[#7c8c9c]">{item.desc}</span>
              </li>
            ))}
          </ul>

          <button onClick={begin} autoFocus className="intro-btn" aria-label={t.introBtn}>
            <span>{t.introBtn}</span>
          </button>
          <p className="mt-7 px-6 text-center text-[11px] tracking-[0.12em] text-[#6d7c8a]">{t.introHint}</p>
        </div>
      )}
      {DEBUG_PERF && <DebugPerfHud />}
    </div>
  );
}
~~~~


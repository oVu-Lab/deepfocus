# 稀有宇宙事件（Rare Cosmic Events）穷尽式审计报告

> 审计时间：优化前基线阶段  
> 目标：在不遗漏任何稀有或瞬态宇宙事件的前提下，梳理所有事件的触发逻辑、持续时间、绘制链路、不可见行为与性能隐患。

---

## 一、检索方法与交叉验证记录

为确保没有遗漏任何事件，本次审计采用 **四路交叉检索** 策略覆盖整个 `src/` 目录（共 36 个源码文件）：

1. **关键词全库正则检索（区分与忽略大小写）**
   - 覆盖关键词：`rare`, `event`, `events`, `comet`, `supernova`, `nova`, `aurora`, `wormhole`, `pulsar`, `eclipse`, `transit`, `flyby`, `fireball`, `bolide`, `meteor`, `shower`, `shooting`, `nebula`, `burst`, `flare`, `solar`, `ship`, `station`, `probe`, `satellite`, `lightning`, `ripple`, `shockwave`, `lens`, `ghost`, `mirage`, `anomaly`, `spawn`, `schedule`, `cooldown`, `chance`, `Math.random`, `setTimeout`, `setInterval`。
2. **结构扫描（`SpaceCanvas.tsx` 主循环 & 状态对象 & 离屏画布）**
   - 逐行通读 `src/scene/SpaceCanvas.tsx`（3,014 行）与 `src/scene/exoticDraw.ts`（2,512 行）和 `src/scene/blackHoleEvent.ts`（276 行）。
   - 检索所有包含 `active / t / life / duration / phase / startAt / durMs` 的瞬态状态对象。
   - 检索全库所有 `createElement("canvas")` 与 `OffscreenCanvas` 离屏缓存创建位置（集中在 `SpaceCanvas.tsx`、`bodyDraw.ts`、`exoticDraw.ts`、`skyDraw.ts`）。
3. **数据与 UI 反向追溯**
   - 检查图鉴、成就、日志、提示文案相关文件：`src/data/phenomena.ts`、`src/components/PhenomenonCard.tsx`、`src/components/CosmicEvents.tsx`、`src/components/Logbook.tsx`、`src/components/CodexModal.tsx`、`src/game/save.ts`。
   - 确认图鉴中登记的稀有宇宙现象恰好为 5 种（`OBS-01` ~ `OBS-05`），另在 `SpaceCanvas.tsx` 中存在 2 种未入图鉴的环境瞬态宇宙事件（流星与远航船）。
4. **Git 历史检查**
   - 在工作区执行 `git status -s && git log -n 15 --oneline`，返回 `fatal: not a git repository`（当前运行环境无 `.git` 目录，因此依赖全库静态 + 结构穷尽审计确认覆盖完整性）。

---

## 二、已发现的稀有 / 瞬态宇宙事件全清单（共 7 项）

### 总览表

| # | 事件 ID | 中文名 / 编号 | 分类 | 触发条件与间隔 | 持续时间 | 当前绘制方式 | 隐藏/不可见时是否仍绘制 |
|---|---|---|---|---|---|---|---|
| 1 | `splitting_bolide` | 裂爆火流星 (`OBS-01`) | 图鉴稀有事件 | `setTimeout` 首次 14–26s，后续 38–74s（权重加权随机） | 7.4–9.0s（含尾迹消散 +3.95s） | DOM + CSS `@keyframes` + 7×SVG `<img>` (`screen`) | **是**（CSS 动画持续跑，定时器未随 `document.hidden` 暂停） |
| 2 | `aurora_curtain` | 太阳风极光帷幕 (`OBS-02`) | 图鉴稀有事件 | 同上（`CosmicEvents.tsx` 调度器） | 17–23s | DOM `<button>` + 4 层大面积 `mix-blend-mode: screen` CSS 渐变 | **是**（CSS 动画持续跑，切后台不暂停） |
| 3 | `singularity_lens` | 游荡黑洞奇点 (`OBS-03`) | 图鉴稀有事件 | 同上（`CosmicEvents.tsx` 调度器 + `dsf:spawn-blackhole`） | 19–25s | **混合**：Canvas 2D 预烘焙离屏图 + 实时透镜星光偏折 + DOM 透明热区 | Canvas 在 `document.hidden` 时跳过，但 `performance.now() - startAt` **无暂停补偿**，恢复会跳帧/瞬移 |
| 4 | `freighter_convoy` | 深空货运编队 (`OBS-04`) | 图鉴稀有事件 | 同上（`CosmicEvents.tsx` 调度器） | 19–25s | DOM `<button>` + 内联 `<svg>`（3 舰组 + 渐变 + 闪烁圆点） | **是**（CSS 位移与 SVG 闪烁动画在切后台/遮挡时继续） |
| 5 | `resonant_pulsar` | 共振脉冲星灯塔 (`OBS-05`) | 图鉴稀有事件 | 同上（`CosmicEvents.tsx` 调度器） | 16–21s | DOM `<button>` + `mix-blend-mode: screen` + 旋转 `clip-path: polygon` 光束 + 2 扩散环 | **是**（CSS 无限关键帧在切后台/不可见时持续合成） |
| 6 | `ambient_meteor` | 背景流星 (`meteors`) | Canvas 环境瞬态 | `SpaceCanvas.tsx` 每帧倒计时 `nextMeteor`（11–40s），`prefers-reduced-motion` 时禁用 | ~0.55–1.05s | Canvas 2D 实时逐帧 `createLinearGradient` + `stroke` | Canvas `hidden` 时暂停，但**不做视口/驾驶舱遮挡裁剪** |
| 7 | `ambient_far_ship` | 远景过境货船 (`farShip`) | Canvas 环境瞬态 | `SpaceCanvas.tsx` 每帧倒计时 `nextShip`（70–160s） | 95s | Canvas 2D 实时多组 `fillRect` + 6 个动态字符串舷窗 | Canvas `hidden` 时暂停，但**未尊重 `prefers-reduced-motion`** 且不做遮挡裁剪 |

> 说明：`SpaceCanvas.tsx` 中还有常驻背景层（恒星、远景星云、星尘、行星/奇异天体、飞船光锥、跃迁线等），不属于“稀有宇宙事件”，本次优化严格保留不动。

---

## 三、逐事件详细审计与已发现的性能/体验问题

### 1. `splitting_bolide` — 裂爆火流星 (`OBS-01`)
- **文件与行号**：
  - 定义：`src/data/phenomena.ts:30-42`
  - 调度与生成：`src/game/cosmicEventsLogic.ts:75-83, 156-174`
  - 组件与 DOM：`src/components/CosmicEvents.tsx:64-77, 158-203, 228-245, 696-766`
  - 样式与关键帧：`src/index.css:275-445, 2486-2620`
- **当前性能与动效问题**：
  1. **DOM 合成层爆炸**：单次事件创建 1 个 `<button>`、9 个带 `will-change` / `animation` 的 `<span>` 子节点（`wake`、`body` + `::after`、`reticle`、`flare`、4 块碎片）外加 7 个 `mix-blend-mode: screen` 的 `data:image/svg+xml` `<img>` 尘埃贴图，约产生 **13+ 个 GPU 合成层**。
  2. **调度频率过高且策略粗糙**：`FIRST_DELAY = [14s, 26s]`、`NEXT_DELAY = [38s, 74s]`，远超安静专注场景应有的 8–20 分钟节奏，且未区分休息/平稳专注阶段，也未避开计时器最后一分钟。
  3. **后台/遮挡浪费**：依赖 `setTimeout` 与 CSS `@keyframes`，切后台 (`document.hidden`) 时定时器继续走、切回可能突兀出现或已错过；同时不参与 Canvas 视差，与窗外星空纵深脱节。
  4. **视觉细节不足**：缺少区分弯曲暖色尘埃尾与笔直淡蓝离子尾的双尾结构，进入/离开缺少“微光预兆 → 柔和余韵”的电影级节奏。

### 2. `aurora_curtain` — 太阳风极光帷幕 (`OBS-02`)
- **文件与行号**：
  - 定义：`src/data/phenomena.ts:44-56`
  - 调度与生成：`src/game/cosmicEventsLogic.ts:176-197`
  - 组件与 DOM：`src/components/CosmicEvents.tsx:79-94, 205-224, 247-266, 768-810`
  - 样式与关键帧：`src/index.css:447-545, 2622-2691`
- **当前性能与动效问题**：
  1. **大面积重叠 `mix-blend-mode: screen` 合成开销**：容器尺寸高达 `360–500 × 124–164 px`，内部叠放 4 层全覆盖径向渐变 `span`（`sheet-a/b/c`、`spine`）并持续执行 `skewX`/`scaleY` 动画，高 DPI 下像素填充率高。
  2. **画面扁平**：4 个倾斜椭圆径向渐变叠加显得像雾块，缺乏极光标志性的**分层垂直丝缕光幕**与缓慢水平波纹起伏，也缺少视差纵深。
  3. **不可见/低动效处理不足**：切后台不暂停，且未在 Canvas 层受统一 `dt` 与帧率管控。

### 3. `singularity_lens` — 游荡黑洞奇点 (`OBS-03`)
- **文件与行号**：
  - 状态与采样：`src/scene/blackHoleEvent.ts:1-276`
  - 离屏资产预烘焙：`src/scene/exoticDraw.ts:2176-2512` (`getPrebakedBlackHoleEventAssets`)
  - Canvas 渲染与透镜偏折：`src/scene/SpaceCanvas.tsx:1003, 1048-1071, 1631-1883, 2370, 2561-2580, 2768-2785, 2831-2851`
  - 热区与交互：`src/components/CosmicEvents.tsx:96-106, 268-304, 548-563, 812-851`
  - 样式：`src/index.css:547-600, 2693-2723`
- **当前性能与动效问题**：
  1. **每帧对象与字符串分配**：
     - `SpaceCanvas.tsx:2562` 每帧调用 `sampleBlackHoleEventState()` 返回全新对象。
     - `drawBlackHoleEvent()` 内每帧拼接 **5–7 个 `rgba(...)` 模板字符串**（`SpaceCanvas.tsx:1695, 1732, 1737, 1763, 1805, 1809, 1827`）。
  2. **热路径昂贵状态切换**：每帧设置 `ctx.imageSmoothingQuality = "high"`、执行 **2 次 `ctx.clip()`**、**11 对 `ctx.save()/restore()`**、4–6 次实时 `ctx.arc()` 描边以及 6–12 次浮点坐标 `drawImage`。
  3. **强制拉高主循环帧率**：事件活跃时 `isCalmIdle` 变 `false`（`SpaceCanvas.tsx:2370`），将空闲 20fps 强行抬升至 33fps，增加整体 CPU/GPU 负担，并可能挤占行星渲染 `bodyDraw.ts` 的 `QS` 质量预算。
  4. **离屏缓存永不释放**：`bhEventAssetCache`（`exoticDraw.ts:2182`）缓存最多 2 组 × 5 张 `256×256` 画布（约 **2.62 MB**），事件结束后长期常驻内存。
  5. **后台恢复跳帧与 `dt` 上限过宽**：`SpaceCanvas` 帧步长封顶为 `0.1s`（100ms）而非 `0.05s`（50ms）；黑洞时间基于 `performance.now() - startAt`，切后台恢复时会直接跨过中间阶段。

### 4. `freighter_convoy` — 深空货运编队 (`OBS-04`)
- **文件与行号**：
  - 定义：`src/data/phenomena.ts:72-84`
  - 调度与生成：`src/game/cosmicEventsLogic.ts:231-249`
  - 组件与 SVG：`src/components/CosmicEvents.tsx:108-118, 306-313, 853-965`
  - 样式：`src/index.css:602-652, 2780-2838`
- **当前性能与动效问题**：
  1. **动态 SVG 矢量重栅格化**：移动中的 `<button>` 内嵌含渐变和 4 个闪烁 `<circle>` 动画的 `<svg viewBox="0 0 210 76">`，在 Chromium 中易触发持续的矢量重绘/合成。
  2. **缺少纵深与光效层次**：3 艘船在同一平面同步平移，没有护航舰与旗舰之间的微妙视差距离感，也缺少预渲染的柔和离子尾焰。
  3. **频闪风险**：4 个信标圆点使用较急促的闪烁关键帧（`cv-strobe`），在专注场景中偏刺眼，宜改为极缓慢的呼吸光。

### 5. `resonant_pulsar` — 共振脉冲星灯塔 (`OBS-05`)
- **文件与行号**：
  - 定义：`src/data/phenomena.ts:86-98`
  - 调度与生成：`src/game/cosmicEventsLogic.ts:251-269`
  - 组件与 DOM：`src/components/CosmicEvents.tsx:120-130, 315-322, 967-1009`
  - 样式：`src/index.css:654-787, 2840-2879`
- **当前性能与动效问题**：
  1. **`clip-path: polygon` + `mix-blend-mode: screen` 持续旋转**：两个三角形剪裁光束在 `screen` 混合层中连续旋转，外加 2 个扩散边框环和核心脉冲，形成 6+ 个昂贵合成层且边缘锯齿生硬。
  2. **闪烁/急促感**：现有光束旋转与双脉冲环节奏偏快，且不参与星空视差。

### 6. `ambient_meteor` — 背景流星 (`SpaceCanvas.tsx` 瞬态)
- **文件与行号**：
  - 状态与生成：`src/scene/SpaceCanvas.tsx:923-924, 1562-1586, 2584-2601`
- **当前性能与动效问题**：
  1. **循环内每帧 `createLinearGradient`**：每颗活跃流星每帧调用一次 `ctx.createLinearGradient(tx, ty, m.x, m.y)`（`SpaceCanvas.tsx:1573`）并执行模板字符串拼接 `rgba(225,236,255,...)`。
  2. **动态数组分配**：使用 `meteors.push({...})` 与 `meteors.splice(i, 1)`，每颗流星触发 GC 分配。
  3. **缺乏视口与驾驶舱遮挡裁剪**。

### 7. `ambient_far_ship` — 远景过境货船 (`SpaceCanvas.tsx` 瞬态)
- **文件与行号**：
  - 状态与绘制：`src/scene/SpaceCanvas.tsx:1521-1560, 2582`
- **当前性能与动效问题**：
  1. **每帧 6 次字符串拼接与多次 `fillRect`**：舷窗循环中每帧构造 `rgba(255,222,176,${a})` 字符串并逐个绘制矢量矩形，完全可用预渲染极小船体精灵图替代。
  2. **未尊重 `prefers-reduced-motion`**：低动效模式下仍持续横穿屏幕。
  3. **未做可见性与遮挡跳过**。

---

## 四、系统级共性隐患汇总

1. **多套渲染管线割裂**：4 个稀有现象走 DOM/CSS/SVG，1 个走 Canvas 2D + DOM，2 个环境事件走 Canvas 2D 实时绘图，造成 DOM 合成层堆积、无法统一限帧/视差/遮挡剔除。
2. **调度机制偏频繁且不感知阶段**：`CosmicEvents.tsx` 使用独立 `setTimeout`，平均间隔不到 1 分钟，未区分休息/平稳专注期，未避开专注最后 60 秒，也未在 `document.hidden` 时暂停调度。
3. **缺少调试与性能观测入口**：目前无法通过 URL 参数指定复现单个事件，也没有 `?debug=1&perf=1` 帧耗时统计工具用于量化回归。
4. **声音反馈**：`src/audio/engine.ts` 已具备点击捕获 (`phenomenonCapture`) 与脉冲 (`phenomenonPulse`) 一次性音效，但事件悄然出现时缺少极轻、克制的单次预兆音。

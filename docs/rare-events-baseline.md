# 稀有宇宙事件优化前性能基线（Baseline）

> 测量环境：Headless Chromium (`playwright-cli`), 视口 `1440×900`, `http://localhost:3000/?debug=1&autostart=1`  
> 可复现脚本：
> - 实时主循环采样：`bash scripts/bench-rare-events.sh`
> - 300 帧隔离更新+绘制采样：`bash scripts/bench-isolated-300.sh`
> - 调试入口（仅 `?debug=1` 下启用，正式环境完全不挂载）：
>   - `?debug=1&event=<事件id>` 立即触发指定事件
>   - `?debug=1&perf=1` 显示极简性能浮层（帧耗时均值/P95、事件活跃帧耗时、行星画质系数 `QS`、DOM 节点与离屏缓存占用）

---

## 一、实时浏览器主循环基线（`scripts/bench-rare-events.sh`）

> 说明：在无头 Chromium 软件光栅化下，常驻旋转行星渲染（`bodyDraw.ts` `sphereRenderMs ≈ 45–69ms`）占据了整帧 JS 的主要基数，因此下表同时记录“整帧 JS 耗时”“事件隔离更新+绘制耗时”“DOM 节点 / CSS 合成层数量”以及“离屏画布常驻内存”。

| 场景 / 事件 ID | 渲染管线 | 整帧 JS 均值 (ms) | 整帧 JS P95 (ms) | 实时事件段均值 / P95 (ms) | `.cosmic-events` DOM 节点数 | CSS 动画 / 混合层数 | 离屏画布数 / 估算占用 (KB) | 行星质量系数 `QS` | JS 堆内存 (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `idle`（空闲基线） | Canvas 背景 | 40.45 | 86.60 | 0.00 / 0.00 | 0 | 0 | 0 / 0 KB | 1.000 | 45.20 |
| `splitting_bolide` | DOM + CSS + 7×SVG `<img>` (`screen`) | 42.24 | 79.90 | DOM 合成层开销 | **17** | **17** | 0 / 0 KB | 1.000 | 45.20 |
| `aurora_curtain` | DOM + 4×大面积 `mix-blend-mode: screen` | 44.69 | 77.70 | DOM 合成层开销 | **7** | **7** | 0 / 0 KB | 1.000 | 45.20 |
| `singularity_lens` | Canvas 预烘焙 + 实时描边 + DOM 热区 | **47.56** | **86.80** | 0.1321 / 0.30 | 3 | 2 | **10 / 2,560 KB** (2 变体常驻) | 1.000 | 45.20 |
| `freighter_convoy` | DOM + 内联 `<svg>` + 闪烁关键帧 | 40.98 | 83.20 | DOM/SVG 重绘开销 | **35** | **4** | 0 / 0 KB | 1.000 | 61.04 |
| `resonant_pulsar` | DOM + `screen` + 旋转 `clip-path` | 39.97 | 74.10 | DOM 合成层开销 | **10** | **10** | 0 / 0 KB | 1.000 | 61.04 |
| `ambient_meteor` | Canvas 实时 `createLinearGradient` | 39.95 | 71.30 | 0.0304 / 0.10 | 0 | 0 | 0 / 0 KB | 1.000 | 61.04 |
| `ambient_far_ship` | Canvas 实时 `fillRect` + 字符串拼接 | 46.30 | 79.00 | 0.0629 / 0.20 | 0 | 0 | 0 / 0 KB | 1.000 | 61.04 |

---

## 二、精确 300 帧隔离更新+绘制基线（`scripts/bench-isolated-300.sh`）

对当前运行在 Canvas 2D 上的 3 类事件执行连续 300 帧 `performance.now()` 隔离包裹测量（其余 4 类事件在基线期运行于 DOM/CSS 管线，无 Canvas 更新函数，优化迁移至 Canvas 2D 后将纳入同一 300 帧基准对比）：

| 事件 ID | 采样帧数 | 单帧均值 (ms) | 单帧 P95 (ms) | 单帧峰值 (ms) | 300 帧总耗时 (ms) | 每帧新分配对象 / 字符串 / 渐变（代码静态审计） | 离屏缓存占用（事件结束后是否释放） |
|---|---:|---:|---:|---:|---:|---|---|
| `singularity_lens` | 300 | **0.5027** | **0.5000** | 87.10 | 151.00 | 1 对象 (`sampleBlackHoleEventState`) + 5~7 `rgba()` 字符串 + 2 `clip()` + 11 `save/restore` | 5~10 张 `256×256`（1,280~2,560 KB），**结束后不释放** |
| `ambient_meteor` | 300 | **0.0100** | **0.1000** | 0.20 | 3.10 | **1 `createLinearGradient`** + 1 `rgba()` 字符串 + `push/splice` 对象分配 | 0 KB |
| `ambient_far_ship` | 300 | **0.0157** | **0.1000** | 0.20 | 4.90 | **6 `rgba()` 舷窗字符串** + 9 `fillRect` | 0 KB |
| `splitting_bolide` | —（DOM/CSS） | — | — | — | — | 挂载期创建 17 DOM 节点 + 7 SVG DataURL + 13+ GPU 合成层 | 0（但占用大量 DOM 合成显存） |
| `aurora_curtain` | —（DOM/CSS） | — | — | — | — | 挂载期创建 7 DOM 节点 + 4 层 500×164px `screen` 合成层 | 0（大面积 GPU 混合填充率） |
| `freighter_convoy` | —（DOM/SVG） | — | — | — | — | 挂载期创建 35 SVG/DOM 节点 + 4 动画圆点持续矢量重绘 | 0 |
| `resonant_pulsar` | —（DOM/CSS） | — | — | — | — | 挂载期创建 10 DOM 节点 + `clip-path` + `screen` 旋转层 | 0 |

---

## 三、基线暴露的核心瓶颈（优化排序依据：按开销从高到低）

1. **`singularity_lens`（最高 Canvas 开销 + 2.56 MB 永久缓存滞留）**：300 帧均值 0.5027ms、峰值 87.1ms、每帧新建采样对象与 5~7 个颜色字符串、执行 2 次 `ctx.clip()` 与 11 次 `save/restore`、且在空闲期仍常驻 1.28~2.56 MB 离屏画布，事件激活时还强制把主循环帧率从 20fps 拉高至 33fps。
2. **`splitting_bolide` / `aurora_curtain` / `resonant_pulsar` / `freighter_convoy`（高 DOM 合成层 / GPU 混合与 SVG 重绘开销）**：单次事件带来 7~35 个 DOM/SVG 节点和 4~17 个 `mix-blend-mode: screen` / `clip-path` / `will-change` 合成层，不参与 Canvas 视差，切后台仍持续运行 CSS 动画，且触发频率过高（平均不到 1 分钟一次）。
3. **`ambient_far_ship` & `ambient_meteor`（高频小开销与热路径渐变/字符串分配）**：每帧调用 `createLinearGradient` 与 `rgba()` 字符串拼接，`farShip` 未尊重 `prefers-reduced-motion` 且两者均无遮挡剔除。

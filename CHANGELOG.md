# 版本演化日志（CHANGELOG）

> 《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》在线交互式电子书版本迭代记录。
> 各版按当时的代码与实验条件记录。历史记录中的技术结论以最新版勘误为准。

## v3.1 — 从同一条请求读懂两套架构（2026-12-26）

- 总览用一条语音请求对照 vLLM-Omni 与 SGLang-Omni，区分入口提交、真实输入就绪、输出可见与请求结束。短回复和只要文字分别说明分支条件。
- 11 幅图、33 个场景、124 步交接。每步提供触发条件、载荷、设计理由和依据。总览有模块图和交接顺序两种读法，小屏重排，焦点只标亮当前编号。
- 重写多章源码走读，补充 34 帧分块、动态汇合、反馈等待、IPC 生命周期、阶段终态和跨框架排查。同步拓扑实验室与追踪器的字段、部署条件及来源。
- 新增浏览器逐步交互和图形几何检查，以及按文件哈希校验的上游交接函数测试。沿用 v3.0 的框架与模型版本。

## v3.0 — 源码、论文与交互示例对齐（2026-12-26）

- 修订全书 15 章、附录 12 道题和 6 套排障流程。拆分 HunyuanImage 的两套 KV 时序，区分普通张量、分页 KV 与离散视觉先验。
- 同步 10 张交互蓝图、8 个微模型和 6 个实验室。增加设备与模型条件、单块阈值、独立请求路径及失败示例。
- 章首、证据徽章、图解与配置速查提供引用。第 04 章性能表同时供微模型和实验室使用。
- 新增 [20 项逐条复审记录](reports/audit_v3.0.md) 和可复跑的源码、图表、链接与浏览器测试。

## v2.0 — 亮色纸感美学重构、分步故事板蓝图与三视角全量审计闭环（2026-12-25）

### 亮色纸感视觉体系与阅读门户升级（`docs/index.html`, `app.css`, `layer-lab.css`, `app.js`）
- **默认亮色纸感主题（Light-First）**：对标 DeepSeek Ch 02 与 `layer-lab` 的克制纸感美学，默认启用 `data-theme="light"` 与 `github.min.css` 代码高亮（本地存储键升级为 `omni26_theme_v2`），亮色 `--text-dim` 调整至 `#5d6b7a` 满足全表面 WCAG AA 对比度（`>4.5:1`）。
- **去重度装饰与极简图标**：移除品牌徽章紫色渐变、阅读进度条彩虹渐变与组件卡片 `3px` 粗左边框，统一为 `1px` 细边框、`12px` 圆角与柔和阴影；左侧 6 大实验室入口与顶栏按钮全部替换为 `16×16` 线性 SVG 图标并补全 `aria-label`；所有过渡动效仅使用 GPU 合成属性（`transform`/`opacity` `150–180ms`）并响应 `prefers-reduced-motion`。
- **关键渲染缺陷修复**：
  - 修复组合证据标签（`` `[A][B]` ``、`` `[A][B][D]` `` 等 `552` 处共 `1,139` 个标签）未渲染为 `.ev-tag` 徽章且遗漏 `dataset.evs` 导致证据过滤失准的问题；同步清理右栏目录中的原始证据括号文本。
  - 新增 GitHub 风格警示框（`> [!NOTE/TIP/IMPORTANT/WARNING/CAUTION]`）解析器，将全书 13 处警示块渲染为带线性 SVG 图标的 `.gfm-alert` 卡片，零原始标签泄漏。
  - 彻底根治移动端 `390×844` 顶栏横向溢出（`+117 px` 截断主题切换与 GitHub 按钮）、桌面端 Ch 09 内联路由列表（`+504 px`）及移动端 `11/15` 章节与 Lab 4 的横向溢出问题；同步调整回到顶部悬浮按钮避让右栏目录并美化附录 `<details>` 折叠卡片。

### 10 张分步故事板蓝图、8 个极简微模型与 6 大工程实验室重构
- **架构蓝图 (`docs/arch_diagrams.js`)**：全部 10 张蓝图重构为 DeepSeek Ch 02 `guideFigure` 分步故事板，提供 2–3 个交互场景标签、桌面/移动端自适应堆叠、无边框柔和总结句 `.arch-takeaway` 与全屏灯箱导出。
- **正文微模型与实验室 (`docs/widgets.js`, `docs/labs.js`)**：采用 `.ch02-bar` 比例条、`.w-layer-strip` 顶色条网格与 `.omni-lab-shell` 蓝图工作台重构全部 8 个微模型与 6 大实验室，并修复 `async-chunk-gantt` 文本裁切、`step-cb-timeline` FIFO 规则、Lab 2 `Qwen3-Omni` Offload/MPS 响应、Lab 3 阶梯组合估算、Lab 4 `U=1` 纯 Ring 载荷显示与移动端控件溢出。

### 全书数据、因果链与元数据一致性闭环（`scripts/build_site.py`, `textbook/*.md`, `README.md`）
- **统一全书 `C1–C8` 因果链真相源**：以第 00B 章为唯一标准同步对齐 `build_site.py`（`CAUSAL_CHAINS`、`CHAPTER_SYSTEM_META`、`TRACE_STEPS`、`WHATIF_SCENARIOS`）与 Lab 6 沙盘标签。
- **技术事实与编辑审计修复**：修正输入编码器 `AuT`（`16 kHz / 1280:1 / 80,000 samples`）与输出 `EnCodec`（`24 kHz / 1920:1`）口径、MixFusion 3 图 `10 chunks` 与 4 图 `11 chunks` 表述、`c=1 TTFP 3456→121 ms` 降幅 `-96.5%`、`VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT` 默认值 `600.0 s`，以及 `README.md` 第四篇/第 12 章/附录目录预告。

## v1.0 — 全模态双框架全景首版发布（2026-12-25）

### 教材正文（5 篇 15 章）
- **总览与因果骨架**：完成 [`00_总览与技术地图.md`](./textbook/00_总览与技术地图.md) 与 [`00B_全栈因果地图与单请求解剖标本.md`](./textbook/00B_全栈因果地图与单请求解剖标本.md)，确立 14 份一手资料索引、8 条全栈因果传导链（`C1–C8`）、Qwen3-Omni 语音流式与 HunyuanImage-3.0 跨范式统一单请求标本及 10 条核心 ADR。
- **第一篇 · 模型计算特征与第一性原理**：完成 [`01_全模态模型解剖与计算特征.md`](./textbook/01_全模态模型解剖与计算特征.md)，从 VQ/RVQ `1920:1` 压缩、Fish Audio S2 Pro Dual AR 与 Qwen3-Omni Thinker-Talker 结构差异导出“4 可统一 vs. 2 必须差异化”框架抽象边界。
- **第二篇 · vLLM-Omni 全栈架构与 Diffusion 引擎（Ch 02–07）**：系统梳理 vLLM-Omni 2026 三级演进（`stage_args` → 3 层 → 5 层 `resolve_omni_config()` 与 MRv2 转正）、`StagePool` 与 7 种 D2H2D `OmniConnector`、跨范式 `AR→DiT` Paged KV、Session 分权控制与 VeRL-Omni、Qwen3-Omni 6 层递进优化复盘（3 卡 `c=64` 吞吐 `5.42×`、TTFP `−89.3%`）、Diffusion Runtime 与 7 步 Tick Step Continuous Batching、MixFusion 1D GCD 切块与 3 路 Attention 隔离，以及 4 种 Sequence Parallel 在 CUDA（零 SM Copy-Engine）与 Ascend NPU（Triton-Ascend/NPUSHMEM/非对称侧流 HCCL）上的底层实现差异。
- **第三篇 · SGLang-Omni 拓扑理论与实时交互运行时（Ch 08–11）**：深度解剖 SPG 五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ 与同卡 CUDA MPS+IPC 权重共享（1×H200 18 模型全胜）、`HTTP→Client→Coordinator→Stage→Scheduler→ModelRunner` 源码调用链与 5 类 Scheduler、4 层放置感知零拷贝通信平面（64 KiB Pooled `CudaIpcRelay` + `stranded_slots` + Control-before-wait）与 Dual-AR 单 CUDA Graph（`55.6 → 88 → 126 tok/s`），以及 `Graph → Persistent Session → SPG` 全双工交互运行时（`response_id` 打断、3 级播放感知提交、`drop-oldest` 反馈边与 Full-Duplex-Bench）。
- **第四篇 · 双框架对决与工程实战手册（Ch 12 + 附录）**：完成十维架构对决、文档与 `main` 分支演进差审计、跨框架 Benchmark 口径红线警示、场景化选型决策矩阵、全量配置速查表与架构推演实战手册。

### 离线交互式阅读门户与工程实验室
- **阅读器主壳 (`docs/index.html`, `app.css`, `layer-lab.css`, `app.js`)**：沿袭 DeepSeek-V4.1-Flash 电子书的高密度工程阅读体验，提供暗/亮双主题、阅读进度追踪（`0 / 15`）、右侧常驻 5 层系统定位雷达（`L0–L4`）、`[A]`–`[U]` 证据分级高亮与弱化过滤、术语悬浮/点击速查卡、`Cmd/Ctrl+K` 全量小节检索、ASCII 矢量网格渲染、Mermaid 缩放/导出灯箱及移动端抽屉导航。
- **精绘架构蓝图与正文微模型 (`docs/arch_diagrams.js`, `docs/widgets.js`)**：集成 10 张交互式 CSS 变量 SVG 原理蓝图（支持节点点击详情与灯箱全屏）与 8 个交互式定量原理微模型。
- **6 大全屏工程实验室 (`docs/labs.js`)**：`topology`（全模态 SPG 拓扑解剖器）、`vram`（SPG 显存与 MPS 副本预算器）、`pipeline`（Async Chunk 流水线仿真器）、`mixfusion`（MixFusion 切块与序列并行实验室）、`tracer`（双框架单请求步进追踪器 `S1–S14`）与 `sandbox`（配置/通信速查与 10 组反事实沙盘）。
- **确定性数据构建 (`scripts/build_site.py`)**：一键编译 15 章 Markdown、5 层系统坐标、8 条因果链、14 步双框架追踪、65+ 术语、50+ 真实配置/连接器、10 组反事实推演与 14 份一手来源至单文件 `docs/data/book_data.js`。

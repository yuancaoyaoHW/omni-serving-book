# 版本演化日志（CHANGELOG）

> 《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》在线交互式电子书版本迭代记录。
> 全书所有数据、源码符号、配置键与实验指标均锚定 2026 年 14 份一手 S/A 级论文、官方文档与工程博客，无外部 CDN 依赖。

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

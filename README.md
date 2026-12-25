# 全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni

> 一套面向 **AI Infrastructure 架构师、推理引擎开发者与多模态系统工程师** 的深度架构教材与离线交互式阅读门户：
> 基于 2026 年 **14 份一手 S/A 级论文、官方文档、工程博客与源码核验报告**，全景拆解 **vLLM-Omni** 与 **SGLang-Omni** 的 Stage Graph 与 SPG 拓扑理论、跨阶段数据面（D2H2D / 跨范式 `AR→DiT` Paged KV vs. 4 层放置感知零拷贝 CUDA IPC）、Qwen3-Omni 六层优化、Diffusion Continuous Batching / MixFusion / Sequence Parallel（CUDA vs. Ascend NPU）、Dual-AR 单 CUDA Graph 与 Full-Duplex 全双工交互运行时。

> **在线电子书（GitHub Pages · v2.0 亮色纸感主题）**：[https://yuancaoyaohw.github.io/omni-serving-book/](https://yuancaoyaohw.github.io/omni-serving-book/)（默认亮色纸感阅读体验并支持暗色切换，内置 `Cmd/Ctrl+K` 或 `/` 全量小节检索直达、右侧常驻系统定位雷达、证据分级过滤、`10` 张分步故事板 SVG 架构蓝图、`8` 个极简交互原理微模型、`6` 大全屏工程实验室、Mermaid 缩放灯箱与术语悬浮速查卡）

## 证据分级与资料基线

- **证据分级**：
  - `[A]` 官方源码、配置文件或上游主干实现直接证实
  - `[B]` 官方论文（`arXiv:2602.02204v1`、`arXiv:2610.09307v1`）、官方架构文档或官方工程博客明确说明
  - `[C]` 社区基准、第三方实测或公开竞品横向对比
  - `[D]` 基于公开源码与量化公式的工程推导与量级核算
  - `[U]` 未公开、路线图演进中或引用链接不可用（如 `test_qwen3_omni_multi_replicas.json` `HTTP 404`），绝不编造
- **14 份一手主源**：全部 14/14 一手主源均经实时核验，覆盖 2026-02 至 2026-12 的双框架完整演进主线，并在第 12 章对文档快照与上游 `main` 分支差异以及跨框架 Benchmark 口径进行透明审计。

## 快速阅读入口

- **本地离线阅读门户（零外部 CDN、零 CORS）**：运行 `./open_reader.sh` 或直接双击打开 [`docs/index.html`](./docs/index.html)
- **重建离线数据卷**：运行 `python3 scripts/build_site.py` 重新编译 [`docs/data/book_data.js`](./docs/data/book_data.js)
- **Markdown 直读入口**：从 [`textbook/00_总览与技术地图.md`](./textbook/00_总览与技术地图.md) 开始

## 全书目录（5 篇 15 章）

### 总览与因果骨架
- [00 总览与技术地图](./textbook/00_总览与技术地图.md)（14 份一手资料总目 · 2026 双框架演进时间线 · 4 角色阅读路线 · `omni-landscape` 蓝图）
- [00B 全栈因果地图与单请求解剖标本](./textbook/00B_全栈因果地图与单请求解剖标本.md)（8 条全栈因果传导链 `C1–C8` · Qwen3-Omni 与 HunyuanImage-3.0 统一单请求标本 · 10 条核心 ADR）

### 第一篇 · 模型计算特征与第一性原理
- [01 全模态模型解剖与计算特征](./textbook/01_全模态模型解剖与计算特征.md)（4 阶段范式 · VQ/RVQ `1920:1` 压缩 · Fish Audio S2 Pro Dual AR vs. Qwen3-Omni Thinker-Talker · “4 可统一 vs. 2 必须差异化”边界）

### 第二篇 · vLLM-Omni 全栈架构与 Diffusion 引擎
- [02 vLLM-Omni 演进与 Stage Graph 范式](./textbook/02_vLLM-Omni演进与Stage_Graph范式.md)（`2602` → `2610` 34 页报告 → `2612` 5 层 `resolve_omni_config()` · 事件驱动 `Orchestrator` · MRv2 转正与缺陷审计）
- [03 vLLM-Omni 副本池、跨 Stage 传输与 Session 控制](./textbook/03_vLLM-Omni副本池_跨Stage传输与Session控制.md)（`StagePool` · 7 种 D2H2D `OmniConnector` · 跨范式 `AR→DiT` Paged KV · `Session-Oriented Control` · `VeRL-Omni`）
- [04 Qwen3-Omni 多阶段推理六层优化复盘](./textbook/04_Qwen3-Omni多阶段推理六层优化复盘.md)（Batch → 差异化 CUDA Graph → `Async Chunk` → `Async Output` [2.8 ms → 41 µs] → 局部副本 → 热路径清理，3 卡 `c=64` 吞吐 `5.42×`）
- [05 Diffusion Runtime 与 Continuous Batching](./textbook/05_Diffusion_Runtime与Continuous_Batching.md)（Stage/Worker 边界与 5 大不变量 · `uni`/`mp`/`ray` · 两阶段异步 D2H · Request vs. Step 7 步 Tick 动态插队）
- [06 MixFusion 混合分辨率批处理原理与实测](./textbook/06_MixFusion混合分辨率批处理原理与实测.md)（1D Token GCD 零填充切块 · `fits_chunk_budget` 门控 · 3 路能力自适应 Attention 隔离 · H200 / Ascend 910B1 实测）
- [07 Diffusion Sequence Parallel 与异构硬件实现](./textbook/07_Diffusion_Sequence_Parallel与异构硬件实现.md)（`_sp_plan` · Ulysses/UAA/Ring/USP/2D · CUDA 零 SM Copy-Engine vs. Ascend NPU Triton-Ascend/NPUSHMEM/非对称侧流 HCCL）

### 第三篇 · SGLang-Omni 拓扑理论与实时交互运行时
- [08 SPG 拓扑理论与部署决策第一性原理](./textbook/08_SPG拓扑理论与部署决策第一性原理.md)（五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ · 3 大可测特征 · 7 种拓扑模式 · CUDA MPS+IPC 权重共享 · H200 18 模型基准）
- [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./textbook/09_SGLang-Omni源码调用链与Pipeline内部机制.md)（`HTTP→Client→Coordinator→Stage→Scheduler→ModelRunner` · 5 类 Scheduler · `AggregatedInput` · `StreamQueue` 1 GiB 整流驱逐）
- [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./textbook/10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)（`LOCAL_OBJECT` / Direct IPC / 64 KiB Pooled `CudaIpcRelay` + `stranded_slots` / `MooncakeRelay` · Control-before-wait · Dual-AR 单 CUDA Graph）
- [11 Full-Duplex 全双工交互式运行时](./textbook/11_Full-Duplex全双工交互式运行时.md)（`Graph → Persistent Session → SPG` · `/v1/realtime` · `response_id` 穿透打断 · 3 级播放感知提交 · `drop-oldest` 反馈边 · Full-Duplex-Bench）

### 第四篇 · 双框架对决与工程实战手册
- [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./textbook/12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)（10 维全景对照 · 文档与 `main` 分支演进差审计 · 跨框架 Benchmark 裸比红线 · 下代融合架构收敛研判）
- [附录 · 全模态推理系统工程实战与推演手册](./textbook/附录_全模态推理系统工程实战与推演手册.md)（§1 场景化选型决策树与八大生产选型矩阵 · §2 六大排障 SOP · §3 12 道硬核定量推演题 · §4 14 份一手资料与双框架源码/配置符号总目录）

## 6 大交互式全模态工程实验室

1. **全模态 SPG 拓扑解剖器 (`topology`)**：对比 Qwen3-Omni、Fish Audio S2 Pro、Qwen3-TTS 1.7B、HunyuanImage-3.0、MiniCPM-o 4.5 在 vLLM-Omni 与 SGLang-Omni 下的阶段放置、同步粒度与通信层级。
2. **SPG 显存与 MPS 副本预算器 (`vram`)**：动态估算权重共享、KV/Chunk 缓冲、CUDA Graph 显存与 Amdahl 瓶颈回迁点。
3. **Async Chunk 流水线仿真器 (`pipeline`)**：交互调节首块帧数、CUDA Graph、Async Output（`2.8 ms → 41 µs`）与并发度，实时回放 Thinker→Talker→Code2Wav 流水线甘特图。
4. **MixFusion 切块与序列并行实验室 (`mixfusion`)**：自由组合图像分辨率验证 GCD 零填充切块、预算门控（含 `1328²` 互质拒绝）与 CUDA vs. Ascend SP 通信重叠。
5. **双框架单请求步进追踪器 (`tracer`)**：逐拍单步调试 `S1–S14`，并排对比 vLLM-Omni 与 SGLang-Omni 源码调用链与数据面路径。
6. **配置速查与反事实沙盘 (`sandbox`)**：全量筛选双框架真实配置/连接器/环境变量，并交互推演 10 组反事实架构变更的定量冲击。

## 目录结构

```text
omni-serving-book/
├── README.md                  # 本总入口
├── CHANGELOG.md               # 版本演进记录
├── open_reader.sh             # 一键启动本地交互式阅读门户（指向 docs/）
├── textbook/                  # 唯一真相源：15 篇全栈架构与源码导读 Markdown
├── docs/                      # GitHub Pages 在线 & 本地离线双用阅读门户
│   ├── index.html             # 三栏阅读器主壳（含搜索 / 灯箱 / 雷达 / 实验室路由）
│   ├── app.css                # 暗/亮双主题阅读器与组件样式
│   ├── layer-lab.css          # 全屏工程实验室布局与控件样式
│   ├── app.js                 # 阅读器核心引擎（Markdown/KaTeX/Mermaid/搜索/路由）
│   ├── arch_diagrams.js       # 10 张纯代码精绘交互式 SVG 架构蓝图
│   ├── widgets.js             # 8 个正文交互式原理微模型
│   ├── labs.js                # 6 大全屏交互式工程实验室
│   ├── data/book_data.js      # scripts/build_site.py 生成的离线统一数据包
│   └── vendor/                # 全离线前端依赖（marked / katex / hljs / mermaid）
└── scripts/
    └── build_site.py          # 确定性构建脚本（textbook/*.md → docs/data/book_data.js）
```

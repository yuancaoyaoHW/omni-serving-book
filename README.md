# 全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni

> 从模型的计算特征出发，比较阶段切分、进程与设备放置、队列、跨阶段通信和会话状态。面向推理系统研发及多模态服务工程师。
> 本版按载荷与实际配置区分语音连续表示、普通 IPC 消息、注册 KV 页和视觉先验。图表数字沿用原作者的实验条件，容量推演和交互示例均需在目标部署上验证。

> **在线电子书（GitHub Pages · 线上发布版）**：[https://yuancaoyaohw.github.io/omni-serving-book/](https://yuancaoyaohw.github.io/omni-serving-book/)（默认亮色纸感阅读体验并支持暗色切换，内置 `Cmd/Ctrl+K` 或 `/` 全量小节检索直达、右侧常驻系统定位雷达、证据分级过滤、`11` 幅可逐步检查的 SVG 架构图、`8` 个极简交互原理微模型、`6` 大全屏工程实验室、Mermaid 缩放灯箱与术语悬浮速查卡）

**本版 v3.1**　请打开 [本地阅读器](docs/index.html) 查看本次修订，线上版本以实际部署为准。

## 怎样读架构图

第一幅图跟踪同一条 Qwen3-Omni 语音请求。切到 vLLM-Omni 或 SGLang-Omni，可以在模块依赖和交接顺序间切换。点编号查看实际传递的字段、何时能继续、这样分工的理由和对应源码。键盘可用左右键切换页签，Tab 选中编号，Enter 或空格展开。时序按依赖排列，纵向距离不代表运行时间。

从 [02](./textbook/02_vLLM-Omni演进与Stage_Graph范式.md) 和 [03](./textbook/03_vLLM-Omni副本池_跨Stage传输与Session控制.md) 读 vLLM 的预提交和分块，从 [09](./textbook/09_SGLang-Omni源码调用链与Pipeline内部机制.md) 和 [10](./textbook/10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) 读 SGLang 的汇合和通信。两套实现的设计取舍见 [12](./textbook/12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。

## 证据分级与资料基线

- **证据分级**：
  - `[A]` 官方源码、配置文件或上游主干实现直接证实
  - `[B]` 官方论文（`arXiv:2602.02204v1`、`arXiv:2610.09307v1`）、官方架构文档或官方工程博客明确说明
  - `[C]` 社区基准、第三方实测或公开竞品横向对比
  - `[D]` 基于公开源码与量化公式的工程推导与量级核算
  - `[U]` 未公开、路线图演进中或引用链接不可用（如 `test_qwen3_omni_multi_replicas.json` `HTTP 404`），绝不编造
- 代码基线取 2026-12-25 原书发布时点的 [vLLM-Omni cf03eb5b9](https://github.com/vllm-project/vllm-omni/tree/cf03eb5b94b1f95eef495e5d27ebedd81c01288d) 和 [SGLang-Omni a75eaf948](https://github.com/sgl-project/sglang-omni/tree/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48)。文中的“当前”和 `main` 均指这组快照，外链 latest 可能更新。实验数字按各论文或博客当时的版本解读。
- 原编号 #1–#14 用于查找核心材料。检查点、论文图表与固定提交实现见 [引用目录](scripts/evidence.py)。点击章节顶部“论文与源码”、文中证据徽章或蓝图下方来源。范围较宽的章级资料与段内链接分别标示。
- [v3.0 复审记录](reports/audit_v3.0.md) 收录 20 项勘误、验证方法与未覆盖项，v2.0 报告仅作历史存档。

## 快速阅读入口

- **本地离线阅读门户（零外部 CDN、零 CORS）**：运行 `./open_reader.sh` 或直接双击打开 [`docs/index.html`](./docs/index.html)
- **重建离线数据卷**：运行 `python3 scripts/build_site.py` 重新编译 [`docs/data/book_data.js`](./docs/data/book_data.js)
- **Markdown 直读入口**：从 [`textbook/00_总览与技术地图.md`](./textbook/00_总览与技术地图.md) 开始

## 全书目录（5 篇 15 章）

### 总览与因果骨架
- [00 总览与技术地图](./textbook/00_总览与技术地图.md)（同一请求的两条输出路径、两套模块图与时序、短回复排查、14 项核心资料）
- [00B 全栈因果地图与单请求解剖标本](./textbook/00B_全栈因果地图与单请求解剖标本.md)（8 条全栈因果传导链 `C1–C8` · Qwen3-Omni 与 HunyuanImage-3.0 统一单请求标本 · 10 条核心 ADR）

### 第一篇 · 模型计算特征与第一性原理
- [01 全模态模型解剖与计算特征](./textbook/01_全模态模型解剖与计算特征.md)（音频输入与输出时间尺度、16 组码本和预测器、Dual AR 与 Thinker-Talker）

### 第二篇 · vLLM-Omni 全栈架构与 Diffusion 引擎
- [02 vLLM-Omni 演进与 Stage Graph 范式](./textbook/02_vLLM-Omni演进与Stage_Graph范式.md)（`2602` → `2610` 34 页报告 → `2612` 5 层 `resolve_omni_config()` · 事件驱动 `Orchestrator` · MRv2 转正与缺陷审计）
- [03 vLLM-Omni 副本池、跨 Stage 传输与 Session 控制](./textbook/03_vLLM-Omni副本池_跨Stage传输与Session控制.md)（副本故障边界、设备池、Hunyuan 两种互斥导入方案与 GLM-Image 视觉先验）
- [04 Qwen3-Omni 多阶段推理六层优化复盘](./textbook/04_Qwen3-Omni多阶段推理六层优化复盘.md)（三卡 C=64 从 Batch 到 Replicas 的 5.42× 与独立长上下文测量）
- [05 Diffusion Runtime 与 Continuous Batching](./textbook/05_Diffusion_Runtime与Continuous_Batching.md)（Stage/Worker 边界与 5 大不变量 · `uni`/`mp`/`ray` · 两阶段异步 D2H · Request vs. Step 7 步 Tick 动态插队）
- [06 MixFusion 混合分辨率批处理原理与实测](./textbook/06_MixFusion混合分辨率批处理原理与实测.md)（1D Token GCD 零填充切块 · `fits_chunk_budget` 门控 · 3 路能力自适应 Attention 隔离 · H200 / Ascend 910B1 实测）
- [07 Diffusion Sequence Parallel 与异构硬件实现](./textbook/07_Diffusion_Sequence_Parallel与异构硬件实现.md)（`_sp_plan` · Ulysses/UAA/Ring/USP/2D · CUDA 零 SM Copy-Engine vs. Ascend NPU Triton-Ascend/NPUSHMEM/非对称侧流 HCCL）

### 第三篇 · SGLang-Omni 拓扑理论与实时交互运行时
- [08 SPG 拓扑理论与部署决策第一性原理](./textbook/08_SPG拓扑理论与部署决策第一性原理.md)（SPG 五元组、放置与进程复制、权重白名单和同卡基准口径）
- [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./textbook/09_SGLang-Omni源码调用链与Pipeline内部机制.md)（`HTTP→Client→Coordinator→Stage→Scheduler→ModelRunner` · 5 类 Scheduler · `AggregatedInput` · `StreamQueue` 1 GiB 整流驱逐）
- [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./textbook/10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)（普通消息与注册 KV 页、发送取消与确认超时、捕图和编译消融）
- [11 Full-Duplex 全双工交互式运行时](./textbook/11_Full-Duplex全双工交互式运行时.md)（`Graph → Persistent Session → SPG` · `/v1/realtime` · `response_id` 穿透打断 · 3 级播放感知提交 · `drop-oldest` 反馈边 · Full-Duplex-Bench）

### 第四篇 · 双框架对决与工程实战手册
- [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./textbook/12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)（10 维全景对照 · 文档与 `main` 分支演进差审计 · 跨框架 Benchmark 裸比红线 · 下代融合架构收敛研判）
- [附录 · 全模态推理系统工程实战与推演手册](./textbook/附录_全模态推理系统工程实战与推演手册.md)（§1 场景化选型决策树与八大生产选型矩阵 · §2 六大排障 SOP · §3 12 道硬核定量推演题 · §4 14 项核心资料与双框架源码/配置符号总目录）

## 6 大交互式全模态工程实验室

1. **全模态 SPG 拓扑解剖器 (`topology`)**：对比 Qwen3-Omni、Fish Audio S2 Pro、Qwen3-TTS 1.7B、HunyuanImage-3.0、MiniCPM-o 4.5 在 vLLM-Omni 与 SGLang-Omni 下的阶段放置、同步粒度与通信层级。
2. **SPG 显存与副本预算器（vram）**　检查架构白名单，分别估算 MPS、权重共享与私有 KV、图工作区。仅在条件匹配时展示发布的测量。
3. **Async Chunk 流水线仿真器 (`pipeline`)**：交互调节首块帧数、CUDA Graph、Async Output（`2.8 ms → 41 µs`）与并发度，实时回放 Thinker→Talker→Code2Wav 流水线甘特图。
4. **MixFusion 与序列并行（mixfusion）**　复算混分准入，包括异阈值反例。SP 作为独立部署查看均分与显式头分块。
5. **请求追踪（tracer）**　按语音、混分、原生分页导入、SP 与全双工分开浏览。
6. **配置速查与反事实沙盘 (`sandbox`)**：筛选双框架配置、内部属性/连接器/环境变量，并交互推演 10 组反事实架构变更的定量冲击。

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
│   ├── arch_diagrams.js       # 11 幅 SVG 的模块依赖、时序和交接详情
│   ├── widgets.js             # 8 个正文交互式原理微模型
│   ├── labs.js                # 6 大全屏交互式工程实验室
│   ├── data/book_data.js      # scripts/build_site.py 生成的离线统一数据包
│   └── vendor/                # 全离线前端依赖（marked / katex / hljs / mermaid）
└── scripts/
    ├── architecture.py        # 图的数据结构和双框架主线，另见 arch_*.py
    ├── evidence.py            # 按源码文件与行号固定引用
    └── build_site.py          # 从 Markdown 和图数据生成离线阅读器
```


## 回归检查

在书仓库根目录执行。页面测试使用 Node、Playwright 与 Chrome，默认读取本地文件。传入发布根地址作为 `BOOK_URL` 可检查线上交互和几何，`reader.cjs` 接受位置参数 URL。设置 `DARK=1` 可复查阅读器和架构图的暗色界面。

```sh
python3 scripts/build_site.py
node tests/reader.cjs
node tests/architecture.cjs
node tests/geometry.cjs
LINK_REPORT=/tmp/omni-configs.json node tests/interactions.cjs
python3 tests/links.py --configs /tmp/omni-configs.json
python3 tests/handoffs.py --download /tmp/omni-handoffs
```

若已备好上游快照，在 `tests/links.py` 增加 `--snapshot` 和 `--arxiv` 可校验文件行范围与论文锚点。交接测试验证固定输入下的路由、等待条件和分块，用轻量对象模拟张量。它不测设备速度或音质。

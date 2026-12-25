# 第 02 章：vLLM-Omni 演进与 Stage Graph 范式

> **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
> **核心主题**：从 Step-Centric LLM 范式错配到 Stage Graph 解耦抽象、2026 年三代演进（`2602.02204v1` → `2610.09307v1` → 2026-12 最新架构）、5 层配置解析流水线、MRv2 透明缺陷审计与转正、事件驱动 `Orchestrator` 控制面
> **版本与资料基线**：
> - `[Priority S]` 2026-02 原始架构论文：*vLLM-Omni: Fully Disaggregated Serving for Any-to-Any Multimodal Models*（arXiv:`2602.02204v1`，2026-02-02，基于 `vLLM 0.12.0`）
> - `[Priority S]` 2026-10 官方技术报告：*vLLM-Omni Technical Report: A Unified Serving Runtime for Omni-Modality Generation*（arXiv:`2610.09307v1`，2026-10-07，34 页，独立测量基准 commit `ee8fdab1d`）
> - `[Priority S]` 2026-12 最新官方架构与模块设计文档：`design/architecture_overview/`（2026-12-21）及 `module/{entrypoints,engine_orchestration,stage_runtime,ar_runtime}/`（2026-11 至 2026-12）
>
> **证据分级约定**：
> - `[A]`：官方源码与配置文件直接证实（`vllm-omni` `main` 分支模块、类、配置键与不变量契约）
> - `[B]`：官方学术论文、技术报告、官方设计文档与技术博客直接证实
> - `[C]`：公开 Nightly CI 基准数据或第三方对照测试口径
> - `[D]`：基于 `[A]/[B]/[C]` 的严格数学推导或工程推论
> - `[U]`：公开材料未披露、仍在演进中或引用资源不可达

---

> **系统定位锚（Macro ↔ Micro）**
> - **全栈坐标与上下游**：`L2 · vLLM-Omni 核心运行时与配置编排` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) → **本章** → 下游 [03 副本池、跨 Stage 传输与 Session 控制](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) · [04 Qwen3-Omni 六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md) · [05 Diffusion Runtime 与 Continuous Batching](./05_Diffusion_Runtime与Continuous_Batching.md) · [12 双框架十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)
> - **核心架构脉络**：解释为何“单模型单 `forward()` 循环”在全模态场景下必然崩塌，以及 vLLM-Omni 如何在 10 个月内完成从 `stage_args` 原型到 **5 层 `resolve_omni_config()` + 事件驱动 `Orchestrator` + MRv2 转正 + 4 类异构引擎** 的三级跃迁。
> - **反事实雪崩（缺省/写坏后果）**：若继续把 Thinker/Talker/Vocoder 或 AR/DiT 绑在单体脚本内，Continuous Batching 与 Chunked Prefill 全部失效，Qwen3-Omni RTF 与 JCT 退化超过 **90%** `[B]`；若在未补丁的情况下强行全量启用 `ee8fdab1d` 阶段实验性 MRv2，MiniCPM-o 4.5 会因 **13%** 停机异常导致 Whisper WER 从 `1.6%` 暴涨至 `12.9%` `[B]`。

---

## 1. 本章技术目标

在 [第 01 章](./01_全模态模型解剖与计算特征.md) 中，我们从模型本体看到了全模态推理的根本矛盾：同一个用户请求，要先后穿越视觉/音频编码器、百亿级文本自回归骨干（AR）、高频声学码本解码器（Talker / Fast AR）以及非自回归卷积声码器或迭代去噪扩散模型（Vocoder / DiT）。它们的计算强度、显存结构、批处理假设与服务目标（TTFT / TTFP / RTF / E2EL）截然不同。

本章以时间演进为纵轴、以运行时分层为横轴，完整解剖 **vLLM-Omni 的控制面与执行范式**。读完本章，你将能够：

1. 从第一性原理讲清传统 LLM 引擎的 **Step-Centric 范式**为何在 Any-to-Any 多模态模型上失效，以及 2026-02 论文提出的 **Stage Graph**（`PreProcess / Forward / Transfer Fn`）如何破局。
2. 串联 vLLM-Omni 2026 年三大里程碑（`2602.02204v1` → `2610.09307v1` → `2026-12` 最新主干）在配置体系、引擎角色、调度循环与 MRv2 成熟度上的系统演进。
3. 完整走通最新 **5 层单向配置解析流水线**（`PipelineConfig + DeployConfig → resolve_omni_config() → OmniConfigResolution → StageRuntime → VllmConfig/OmniDiffusionConfig`），并用具体命令完成一次手工追踪。
4. 客观审视 `2610.09307v1`（commit `ee8fdab1d`）透明披露的 **MRv2 三大真实工程缺陷**（启动属性崩溃、text-only 退出失败、13% 停机异常致 WER 飙升），理解为何 2026-10 选择 per-stage V1/MRv2 混排，以及 2026-12 为何得以让 MRv2 全面转正并移除 V1 Runner。
5. 掌握事件驱动 `Orchestrator`（PR `#8675`）、`OrchestratorRequestState`、**Modality-Set Completion**、纯文本 Shortcut、One-Shot 流式输入、多 API 进程 **`processor-only cache`** 与故障隔离不变量。

---

## 1.5 Infra 工程师 60 秒速查卡（Architecture Cheat Sheet）

> [!NOTE]
> 本速查卡浓缩 vLLM-Omni 核心运行时的高频架构不变量、三代版本差异与指标词表，全部符号、PR 号与数值均核验自 `[A]` 源码及 `[B]` 论文/官方文档。

### 架构不变量清单（Module Invariants）

1. **Stage 本质定义**：Stage 是拥有独立模型组件、执行策略（batching / attention / parallelism / quantization）、资源所有权与性能目标的**逻辑执行单元**，**不强制等同于一个独立 OS 进程** `[B]`（如 Cosmos3 MoT 双塔共置单 Diffusion Stage，MiniMax-H3 可选单 Stage 共置或双 Stage 分离）。
2. **Entrypoint 边界（`ENTRY-INV-001/002`）**：Entrypoint 只做参数单次归一化、Stage-0 预处理、输出渲染与连接取消，**绝不实现跨 Stage 路由或生命周期策略**；`vllm_omni/protocol/**` 严禁反向依赖 `engine/entrypoints/model_executor/worker/clients` `[A][B]`。
3. **Orchestrator 垄断路由（`ORCH-INV-001/002/100`）**：**仅 Orchestrator 拥有跨 Stage 路由权**，Stage Clients 与 Workers 严禁私自转发下游；请求一旦进入终态必须满足**终态单调性（Terminal Monotonicity）**，严禁再转发新工作 `[A][B]`。
4. **控制/数据面零混叠**：Orchestrator 绝不介入 Stage 内部 token 级调度、Paged KV 分配或 Diffusion 去噪步循环，也**绝不充当 bulk tensor bus**（大张量一律下沉至 `OmniConnector`）`[B]`。
5. **配置所有权边界**：历史 `stage_args` 已彻底移除；`PipelineConfig` 是逻辑拓扑唯一真相源，`DeployConfig` 仅管放置/副本/连接器不得改图，per-stage 覆盖优先于全局值，`VllmConfig`/`OmniDiffusionConfig` 仅在目标物理进程内本地物化（transport-safe）`[A][B]`。
6. **AR 运行时边界（`AR-INV-001/002/003`）**：保留上游 vLLM 调度与 KV 语义；多模态数据须经显式适配器（如 `SchedulingMetadataAdapter`）转换；Worker 与 Model Runner 严禁执行跨 Stage 路由 `[A][B]`。

### vLLM-Omni 2026 三代演进一页速查

| 维度 | 第一代 · `2026-02` 原始论文 (`2602.02204v1`) `[B]` | 第二代 · `2026-10` 技术报告 (`2610.09307v1`, `ee8fdab1d`) `[B]` | 第三代 · `2026-12` 最新主干 (`architecture_overview`) `[A][B]` |
| :--- | :--- | :--- | :--- |
| **配置模型** | `stage_args` + 开发者手写 `PreProcess/Forward/Transfer Fn` | **3 层组合**：`Pipeline Registry` + `Deploy Overlay` + `Parallel Strategy` | **废除 `stage_args`**，升级为 **5 层 `resolve_omni_config()`** 强类型流水线 |
| **控制循环** | 简化 `Orchestrator`（轮询 + per-request dict） | `OrchestratorRequestState` + modality-set completion；事件驱动仅 Qwen3-TTS 默认 | **事件驱动全面默认**（PR `#8675`，`VLLM_OMNI_EVENT_DRIVEN_ORCH=0` 回退 1 ms 轮询） |
| **AR/Gen 引擎** | vLLM `0.12.0` 单一 AR 引擎 + 基础 Diffusion 引擎 | **4 类引擎**（AR / Gen / Diffusion / AR–Diffusion）；per-stage 混排 V1 与 opt-in MRv2 | **MRv2 全面转正**，历史 V1 后台构建器与 GPU/NPU/XPU V1 Runner 已移除 |
| **水平扩展与缓存** | 单 Stage 单引擎，Ray 跨机 | 一等 `StagePool` + `Omni DP Coordinator` + 跨范式 `AR→DiT` Paged KV | 多 API 进程 + 多 Stage-0 副本自动切换 **`processor-only cache`** 防缓存失配 |
| **模型与生态规模** | Qwen2.5/3-Omni, BAGEL, MiMo-Audio, 少量 DiT | **6 大工作负载族 79 条模型线**、5 大硬件平台、Session 控制、VeRL-Omni RL | 叠加 MixFusion 混合分辨率 GCD 批处理、零 SM Copy-Engine SP 等深度算子栈 |

### 面向输出模态的核心 Serving 指标词表 `[B]`

> vLLM-Omni 强调：**优化目标由输出模态决定，而非模型名称**。

| 指标 | 英文全称与含义 | 适用模态 / 阶段 | 典型健康门槛 |
| :--- | :--- | :--- | :--- |
| **TTFT** | Time to First Text Token（首文本 token 延迟） | AR 理解 / Thinker 文本流 | 交互场景 `< 300–500 ms` |
| **TPOT** | Time Per Output Token（首 token 后单步解码间隔） | AR 文本 / 声学解码 | 取决于阅读/音频帧率 |
| **TTFP** | Time to First Streamed Media Packet（首流式媒体包延迟） | 语音对话 / TTS（首音频帧） | 实时对话 `< 200–500 ms` |
| **E2EL** | End-to-End Latency（请求准入到全模态完成总耗时） | 图像 / 视频 / 动作 / 整句响应 | 依任务分辨率与时长定 |
| **RTF** | Real-Time Factor（墙钟合成耗时 ÷ 生成音频时长） | TTS / Omni 音频合成 | **`< 1.0` 快于实时播放** |
| **Throughput** | `req/s`、`tok/s` 或 **`audio s/s`**（每秒合成音频总时长） | 系统级吞吐衡量 | 高并发下持续接近线性扩张 |

---

## 2. 第一性原理：为什么 Step-Centric LLM 引擎会在全模态上崩塌？

### 2.1 直观类比：为什么“手写串行胶水”是一场灾难？

想象一座中央厨房，一份“全模态套餐”需要三道完全不同工艺的工序：第一道是**主厨切配爆炒（Thinker，30B MoE 文本推理）**，一次只需翻炒 150 下；第二道是**拉面师傅高频拉丝（Talker，3B MoE + 5 层 MTP 声学解码）**，同一份订单要高频重复 545 个极短动作；第三道是**蒸箱批量定型（Code2Wav，200M 并行 ConvNet 声码器）**，根本不需要逐拍循环，直接按盘批量压制即可。

传统的开源 LLM 服务框架（如早期 vLLM、SGLang）是一台为纯文本精雕细琢的 **Step-Centric（以解码步为中心）** 流水线：框架内部写死了“固定文本 Prompt → 统一调度器迭代步 → 顺序吐出文本 Token”的契约，模型开发者只需实现一个面向单步张量批处理的 `forward()`。

当 Any-to-Any 多模态模型出现时，这套单一抽象瞬间出现**结构性错配** `[B]`（`2602.02204v1` §2.1–§2.2）：
- **架构异构**：2026-02 论文将 Any-to-Any 模型归纳为两大主范式——
  1. **多自回归 LLM 解码器串联（Multiple AR LLM Decoders）**：以 **Qwen2.5-Omni / Qwen3-Omni**（多模态编码器 → Thinker LLM → Talker LLM → DiT/CNN Vocoder）和 **Ming-Omni** 为代表；
  2. **AR LLM + 专用生成器（AR with Specialized Generators）**：如 **GLM-Image**（Semantic-VQ + VAE → 9B GLM-4 AR 语义 token → 7B 单流 DiT）、**LongCat-Flash-Omni**（560B MoE → 轻量 LSTM/CNN 声码器）、**Step-Audio**（130B LLM → DiT flow-matching 梅尔频谱 + Vocoder）以及 **BAGEL**（Mixture-of-Transformers，同一模型内由理解专家 AR 与生成专家 Rectified Flow 共享/传递 KV）。
- **手工编排的两大系统灾难**：由于固定 I/O 类型无法把多个异构组件装进传统 LLM 引擎，早期开发者被迫在引擎外部写单体胶水脚本——先跑完 Thinker 的 `generate()` 抠出 hidden states，再送入自定义 Talker `generate()`，最后喂给 Vocoder。这直接酿成两场灾难：
  1. **现代 Serving 优化全军覆没**：无法将单个 Stage 接入统一调度器，导致 **Continuous Batching** 与 **Chunked Prefill** 全部失效，只能退回低效的离线整批或单请求串行；
  2. **资源强耦合与显存/算力错配**：所有子模型捆绑在同一单体进程内，无法为 30B Thinker 分配高显存 + TP=2 的同时，给高步数低显存的 Talker 单独配高并发实例，也无法把轻型 Vocoder 拆出复用空闲算力。

### 2.2 2026-02 破局方案：Stage Graph 三函数抽象

2026 年 2 月，vLLM-Omni 原始论文（arXiv:`2602.02204v1` §3.1–§3.2）基于 `vLLM 0.12.0` 给出了第一代解法——**Stage Graph** 前端抽象，将“模型开发者的计算逻辑”与“运维者的资源部署策略”解耦开来 `[B]`：

```mermaid
flowchart LR
    subgraph Dev["Model Developer Interface (2026-02 Stage Graph)"]
        direction LR
        S0["Stage 0 · Thinker\nPreProcess: mm_encode (per-req)\nForward: thinker_forward (Batch)"]
        E01["Edge: Thinker2Talker\nTransfer Fn (one-shot)\nSave hidden states & parse"]
        S1["Stage 1 · Talker\nPreProcess: process_input (every decode iter)\nForward: talker_forward (Batch)"]
        E12["Edge: Talker2Vocoder\nTransfer Fn (one-shot)\nSave codec tokens & parse"]
        S2["Stage 2 · Vocoder\nForward: dit_decode (Batch)"]
        S0 --> E01 --> S1 --> E12 --> S2
    end

    subgraph Runtime["Backend Execution (vLLM 0.12.0 Base)"]
        Orch["Orchestrator\n(Stage Graph / Queues / Data Store)"]
        Eng["Independent Stage Engines\n(AR: Scheduler + KV Mgr + Runner;\nDiT: Flash/SAGE/Turbo Attn + TeaCache + SP)"]
        Conn["Unified Connector\n(Inline Queue / SHM / Ray + Mooncake)"]
        Orch <--> Eng
        Eng <--> Conn
    end

    Dev -.->|"Declarative Topology"| Runtime
```

这套早期范式要求模型开发者只需实现三类正交钩子函数 `[B]`：
1. **`Forward Fn`（Batched）**：保持与传统 LLM 框架完全一致的 step-centric 批前向接口（如 `thinker_forward`、`talker_forward`、`dit_decode`），使每个 Stage 自动继承底层连续批调度、Chunked Prefill 与算子优化；
2. **`PreProcess Fn`（Per-request，每次迭代调用）**：在 `Model Runner` 每次迭代前，对 `Schedule()` 选出的批次内每条请求 `req` 逐一执行 `PreProcFn(req)`。例如 Thinker 的 `mm_encode` 编码音视频嵌入；而 Talker 的 `process_input` 在**每个解码步**都会执行，动态拼接 Thinker hidden states、多模态嵌入与本步解码嵌入；
3. **`Transfer Fn`（Edge-level，阶段切换调用一次）**：挂在 Stage Graph 的有向边上，由 `Output Processor` 触发，负责把上游产物写入 per-request dictionary 并暂存至 CPU 内存，再经 **Unified Connector**（单机 SHM / 跨机 Ray + Mooncake TCP/RDMA）路由至下游设备。论文同时指出该连接器可统一覆盖 Stage 内部的 `Encode2Prefill`（MM Cache）与 `Prefill2Decode`（KV Cache），原生兼容 EPD 分离，并初步引入了 **Streaming Stage Output** 让下游（如 Vocoder）不必等待上游完全结束即可重叠计算。

### 2.3 2026-02 奠基实测：拆出 Stage Graph 到底值多少钱？

在单机 **2×80GB 加速器、24 CPU cores、192 GB RAM** 的实验床上（对比 Hugging Face Transformers / Diffusers / 各模型官方实现），2026-02 论文首次定量证明了 Stage Graph 范式的结构性收益 `[B]`（`2602.02204v1` §4.1–§4.3, Figs. 6–8, Table 1）：

| 评测模型 | 测试负载与部署配置 | 对比基线 | vLLM-Omni 实测收益 | 暴露出的系统级根因 |
| :--- | :--- | :--- | :--- | :--- |
| **Qwen2.5-Omni** (7B Thinker + Talker + DiT Vocoder) | `librispeech_asr` / `food101` / `ucf101-subset` 各前 100 条；2×80GB（Thinker TP=2, Talker dev-1, Vocoder dev-0） | HF Transformers | RTF 降 **`61.4%`**，JCT 降 **`61.6%`**；Thinker TPS **`1.29×`**，Talker TPS **`1.97×`** | 脱离手工脚本后重获批调度与算子复用 |
| **Qwen3-Omni** (30B Thinker + Talker + CNN Vocoder) | 同上三模态各 100 条；2×80GB 同拓扑 | HF Transformers | RTF 降 **`90.7%`**，JCT 降 **`91.4%`**；Thinker TPS **`12.97×`**，Talker TPS **`7.98×`** | 30B Thinker 更好地摊销执行图编译与流水线收益；视频任务平均输入 `841.6` tok、输出文本 `150.9` tok、输出音频 **`545.4` tok（~3.6× 膨胀）**，**Talker 占总延迟 >70%–80%** |
| **BAGEL** (MoT 理解+生成) | VBench，`1024×1024`，1×80GB | 官方原始实现 | T2I JCT `23.12 → 9.64 s`（**`2.40×`**）；I2I `41.39 → 11.12 s`（**`3.72×`**） | MoT 逻辑拆分为双 Stage 受益于引擎优化 |
| **MiMo-Audio** (Patch Enc + AR + Patch Dec) | SeedTTS，1×80GB | 官方原始实现（RTF `1.39`） | 无图编译 RTF `0.60`；开启图编译 RTF **`0.12`**（**`11.58×`**） | 轻量高频音频解码极度受益于执行图消除 dispatch 税 |
| **DiT 微基准** (Qwen-Image/Edit, Wan2.2 T2V/I2V) | VBench（`1024²` 图 / `480×640, 80f` 视频） | HF Diffusers | 整体加速 **`1.26×`** | 复用 vLLM 算子与 FlashAttention 后端 |
| **Unified Connector 传输开销** (Table 1) | Qwen2.5-Omni 跨 Stage 数据交接 | SHM vs Mooncake | **SHM**：Thinker2Talker `5.49 ms`，Talker2Vocoder `0.53 ms`<br>**Mooncake**：`8.28 ms` / `3.34 ms` | 相对数十秒端到端耗时，连接器纯传输延迟占比极小 |

> [!TIP]
> 注意 2026-02 论文 Fig. 7 留下的核心伏笔：**音频输出 token 数（`545.4`）约为文本输出（`150.9`）的 3.6 倍，导致 Talker 占据全链路 70%–80% 以上延迟** `[B]`。这一发现直接催生了后续的 `async_chunk`、差异化 CUDA Graph、非阻塞 `Async Output` 以及选择性多副本扩展（详见 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)）。

---

## 3. 演进中篇（2026-10）：统一生产运行时与 MRv2 缺陷透明审计

2026-02 论文验证了“解耦可行”，但离大规模在线生产还差得很远：单 Stage 只能起一个实例无法按瓶颈扩容、只有粗粒度 `stage_args` 配置、缺乏在线多协议接入、缺乏长连接会话控制、也没有处理好非自回归声码器与世界模型的引擎特化。

2026 年 10 月，34 页官方技术报告（arXiv:`2610.09307v1`）正式把 vLLM-Omni 推向**统一在线全模态推理运行时（Unified Serving Runtime）** `[B]`。

### 3.1 三层配置组合与 6 大族 / 79 条模型线全景

在 2026-10 报告中，配置体系首先迈出从手写胶水到声明式组合的关键一步——**三层配置组合（Configuration Composition）** `[B]`（§2.1）：
1. **Pipeline Registry**：按 `model_type` 映射逻辑流水线，声明逻辑 Stage 列表、默认引擎类型与 bridge processors；
2. **Deploy Overlay**：在不改动 Pipeline 定义的前提下，特化设备放置、连接器选择、流式边开关、默认采样参数与硬件覆盖项；
3. **Parallel Strategy（可选）**：将副本内并行轴（TP/DP）与 Stage 副本数展开为具体物理拓扑，并由单一工厂路径解析。

依托这套抽象，vLLM-Omni 在统一运行时之上同时承接了 **7 大外部服务表面**（HTTP/SSE Chat、HTTP/SSE/WS Speech TTS、HTTP Images、HTTP Async/Sync Videos、WS Video Realtime、实验性 WS `/v1/duplex`、二进制 msgpack WS **OpenPI Robot**）以及横跨 **6 大架构工作负载族的 79 条独立模型线** `[B]`（`2610.09307v1` §4.1–§4.2, Tables 1–2）：

| 工作负载族（Table 2 细分类） | 模型线数量 | 代表模型与典型拓扑特征 |
| :--- | :---: | :--- |
| **AR Omni** | **8** | Qwen3-Omni、Qwen2.5-Omni、MiniCPM-o 4.5、Ming-flash-omni 2.0、MiMo-Audio、Covo-Audio-Chat、Dynin-Omni、Step-Audio2 |
| **Full-Duplex** | **2** (+1 复用) | PersonaPlex（Moshi-style S2S + session）、Nemotron VoiceChat（native S2S + session），外加 MiniCPM-o 4.5 复用 |
| **TTS & Audio** | **24** (21 TTS + 3 Audio) | Qwen3-TTS、CosyVoice3、Fish Speech S2 Pro、Voxtral TTS、Higgs-Audio v2/v3、IndexTTS-2/2.5、MOSS-TTS 全系、GLM-TTS、OmniVoice、Stable-Audio-Open、MiniMax-Music3 |
| **Image Diffusion / Hybrid** | **24** | 单阶段 DiT（Qwen-Image/Edit/Layered、FLUX.1/Kontext/2、Z-Image-Turbo、SDXL/SD3.5 等）+ 混合 **`AR → DiT`**（GLM-Image、HunyuanImage-3.0、BAGEL、MammothModa2） |
| **Video Diffusion** | **14** | Wan2.1/2.2（T2V/I2V/S2V/VACE）、LTX-2/2.3/2.5、HunyuanVideo-1.5、Helios、MiniMax-H3（联合视听 T2VA/Ref2VA）、MAGI-2 等 |
| **World Models** | **4** | Cosmos3-Nano/Super（单配置统一多模态+动作）、DreamZero-DROID（AR–DiT + session + OpenPI）、LingBot-World 2.0、SANA-WM |
| **VLA / Robot Policy** | **3** | GR00T N1.7、$\pi_0$、InternVLA-A1（另支持 Cosmos / DreamZero 策略模式） |

### 3.2 四类专业化执行引擎角色与灵活的“逻辑 Stage ≠ OS 进程”映射

面对 79 条迥异的模型线，vLLM-Omni 拒绝用一套调度假设硬塞所有模态，而是把执行面拆为**四类角色清晰的专业引擎** `[B]`（`2610.09307v1` §2.3）：

1. **Autoregressive Worker（AR 引擎）**：服务 Thinker / Talker 等自回归 Stage，复用上游 vLLM 的 Continuous Batching、token sampling 与 Paged KV 管理，支持导出 hidden states / pooled tensors，并在每步解码前用上游状态刷新输入；
2. **Generation Worker（非自回归生成引擎）**：服务 `code2wav` 等非 AR 声码器或张量重建 Stage，直接向客户端或下游输出连续波形/张量而非词表 logits；
3. **Diffusion Engine（扩散引擎）**：围绕 `request admission → model execution → optional step-level control` 组织，支持跨去噪步的 Continuous Batching（详见 [第 05 章](./05_Diffusion_Runtime与Continuous_Batching.md)），并允许 Diffusion Scheduler 直接在 Worker 上托管块表化的 **Diffusion Paged KV**（如 HunyuanImage-3.0）；
4. **AR–Diffusion Backend（世界模型后端）**：专为需要“扩散式执行 + 跨请求持久化分页注意力状态”的 AR–DiT 世界模型（如 DreamZero-DROID）设计，在 Diffusion Engine 内扩展基于 **vLLM block manager** 的 **runner-local paged KV pool**，在**单个实例内部**跨分块 rollout 保留 session-scoped KV（明确区分于独立部署阶段间的跨 Stage `AR → DiT` KV 传输，见 [第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）。

正因为 Stage 被定义为逻辑执行单元而非死板的进程边界，四类旗舰全模态模型得以按需映射 `[B]`（`architecture_overview/`）：
- **Qwen3-Omni**：拆为 `Thinker (AR) → Talker (AR) → Code2Wav (Gen)` 三独立 Stage，Thinker 可量化（ModelOpt FP8/NVFP4 或 AutoRound，编码器保持 BF16），Code2Wav 保持 BF16；
- **HunyuanImage-3.0**：既可部署为 AR-only、DiT-only，也可部署为经 Connector 传递 Paged KV 的双 Stage `AR → DiT`（DiT 步级批处理 `>1 req` 因混合因果与全注意力需使用 `TORCH_SDPA`）；
- **MiniMax-H3**：标准模式在单个注册 Diffusion Stage 内划分 3 个逻辑组件边界（Qwen3-VL Text Encoder + `FL2VA/Ref2VA` DiT + 视听 VAE）；也可切换为分离拓扑 Stage 0（编码器）→ Stage 1（DiT + VAE 解码器）；
- **Cosmos3**：统一 MoT 双塔（Reasoner Tower AR 因果注意力 + Generator Tower Diffusion 全注意力交叉关注 Reasoner K/V）默认在**单个 Diffusion Stage**（`Cosmos3OmniDiffusersPipeline`）内共同实例化，通过模型级 CPU Offload 在两阶段间换入/换出。

### 3.3 Per-Stage V1/MRv2 混排与 commit `ee8fdab1d` 三大缺陷透明审计

在 2026-10 报告阶段，vLLM-Omni 引入了实验性的 **Model Runner V2（MRv2）**，并允许**同一条流水线内不同 Stage 独立选择 V1 或 MRv2**（当时在 CUDA 上仅 Qwen3-TTS 默认启用 MRv2，Qwen3-Omni / MiniCPM-o 4.5 / Higgs Audio v3 / MOSS-TTS-Local / CosyVoice3 默认 V1 并提供 opt-in MRv2 profile，非 CUDA 平台维持 V1）`[B]`。

**MRv2 的核心技术突破**在于：把每请求采样与生成状态**常驻设备端（on-device）**，并支持重放覆盖纯张量辅助输出（tensor-only auxiliary outputs）的 **FULL CUDA Graphs**，同时提供模型钩子以直接向下一阶段传递 sampled-token embeddings。其带来的性能跃升极为震撼 `[B]`：
- **Qwen3-Omni（2× H200, Fixed-Len-2500/900, `async_chunk` ON, Table 3）**：在 $C=32$ 并发下，MRv2 相比默认 V1 将 Mean TTFP 从 `1064.6 ms` 压至 **`500.4 ms`（−53.0%）**，Mean E2EL 从 `75.06 s` 压至 **`39.53 s`（1.90×）**，Mean RTF 从 `0.423` 压至 **`0.212`（2.00×）**（代价是 Thinker TTFT 略微上升：`322.2 → 336.3 ms`）。完整并发扫频如下 `[B]`：

| 并发 $C$ | TTFT 均值 (`ms`)<br>V1 默认 / MRv2 | TTFP 均值 (`ms`)<br>V1 默认 / MRv2 | E2EL 均值 (`s`)<br>V1 默认 / MRv2 | RTF 均值<br>V1 默认 / MRv2 | 工程解读 |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | `96.0 / 110.7` | `241.6 / 212.1` | `15.04 / 12.34` | `0.109 / 0.083` | 两者均远快于实时播放 |
| **4** | `118.0 / 140.3` | `319.9 / 256.2` | `27.24 / 19.61` | `0.132 / 0.090` | MRv2 音频解码侧优势开始拉开 |
| **8** | `156.4 / 206.9` | `439.5 / 355.8` | `32.89 / 19.20` | `0.178 / 0.111` | E2EL 降 `41.6%`，开始显现全图威力 |
| **16** | `212.2 / 242.1` | `687.4 / 379.6` | `48.02 / 26.91` | `0.261 / 0.147` | E2EL 与 RTF 近似腰斩 |
| **32** | `322.2 / 336.3` | **`1064.6 / 500.4`** | **`75.06 / 39.53`** | **`0.423 / 0.212`** | TTFP `−53.0%`、E2EL `1.90×`、RTF `2.00×` |

- **Qwen3-Omni 开环多模态与纯文本分支（2× H200, Random-MM, `async_chunk` ON, Table 4）**：在 `text+audio` 路径中，MRv2 稳定降低 E2EL **`15%–33%`** 且 Thinker TTFT 与默认相差在 `3%` 以内；纯文本分支则完全跳过 Talker 与 Code2Wav，E2EL 均稳稳落在 **`1 秒` 以内** `[B]`：

| 输入模态 | 输出模态 | 到达率 (`req/s`) | TTFT 均值 (`ms`)<br>V1 默认 / MRv2 | E2EL 均值 (`s`)<br>V1 默认 / MRv2 | RTF 均值<br>V1 默认 / MRv2 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `audio` | `text+audio` | `0.1` | `271.8 / 278.0` | `3.11 / 2.64` | `0.101 / 0.085` |
| `image+video` | `text+audio` | `0.5` | `198.5 / 201.9` | `3.83 / 2.83` | `0.117 / 0.089` |
| `audio+image+video` | `text+audio` | `1.0` | `396.9 / 403.8` | **`5.28 / 3.53`** (`−33.1%`) | **`0.154 / 0.107`** |
| `audio` | `text` (shortcut) | `0.1` | `318.4 / 262.1` | `0.72 / 0.66` | — |
| `image+video` | `text` (shortcut) | `0.5` | `195.9 / 199.4` | `0.63 / 0.63` | — |
| `audio+image+video` | `text` (shortcut) | `1.0` | `372.4 / 388.8` | `0.89 / 0.92` | — |

- **Higgs Audio v3（1× H200, Seed-TTS EN, Table 8）**：MRv2 H200 profile（PR `#8226`）在 $C=64$ 下将吞吐从 `29.1` 狂拉至 **`311.0 audio s/s`（10.7×）**，TTFP 从 `7208.8 ms` 暴降至 `148.2 ms`，且 Whisper WER 由 `5.3%` 微降至 `4.9%`。

然而，`2610.09307v1` 最值得赞赏的工程严谨性在于：它**没有用亮眼的加速比掩盖缺陷**，而是在 commit `ee8fdab1d` 上极其透明地记录了当时 MRv2 的**三类真实故障与 WER 退化** `[B]`：

> [!WARNING]
> **commit `ee8fdab1d` 上 MRv2 三大缺陷审计清单（为什么 2026-10 坚持渐进式 opt-in 与 WER 门禁）**
>
> 1. **缺陷一 · 共享状态跨模型属性假设致启动崩溃（Table 3/4 Caveat）**：在 `ee8fdab1d` 上，Qwen3-Omni MRv2 profile（PR `#8223`）**默认直接启动失败**——共享的 MRv2 model-state 代码无条件读取了一个仅在 fused Qwen3-TTS talker 中才定义的 streaming-decoder 属性。报告明确披露 Table 3 与 Table 4 的全部 MRv2 数据都是在附加了**一行属性保护补丁（one-line guard）**后才测得的 `[B]`。
> 2. **缺陷二 · Text-Only 路由吞吐倒退与高并发进程退出（Table 5 Caveat）**：在 1× H200 Fixed-Len-2500/900 纯文本路由测试中，MRv2 在 $C=32$ 下反而慢于 V1（TTFT 约 `1.0 s` vs V1 `860.1 ms`，E2EL 约 `16.5 s` vs V1 `13.73 s`）；更严重的是，在两次独立实验的第三次 $C=32$ 重复测试中，Thinker 意外退出导致 **32/128 请求直接失败**，报告因此拒绝将 MRv2 纳入 Table 5 正式结果 `[B]`。
> 3. **缺陷三 · 13% 停机失败引发 Whisper WER 暴涨 8 倍（§5.6 Table 14 Caveat）**：在 MiniCPM-o 4.5（1× H200）测试中，opt-in turn-mode MRv2 profile（PR `#8222`）表面速度惊人（$C=8$ 下 TTFP 仅 `658 ms`、吞吐高达 `5.49 req/s`，远超 V1 默认的 `1533.4 ms` / `2.100 req/s`），但语音质量核验暴露致命问题——**MRv2 无法可靠触发停止符（does not stop reliably）**，在 **13%** 的输出中会在目标语句结束后继续胡言乱语追加无关语音，导致 128 条输出的 Whisper **WER 从 V1 默认的 `1.6%` 飙升至 `12.9%`**（即便换用原生 chat template 仍高达 `11.0%`）！论文果断拒绝将其列为有效加速结果。此外，MOSS-TTS-Local 的基础 MRv2 吞吐（`144 audio s/s`）亦一度低于 V1 默认（`181.1`），直到引入专属 low-latency profile（PR `#8213`）才提升至 `239.2 audio s/s`（WER `3.9% → 3.6%`）`[B]`。

这段实证史给所有全模态 Infra 工程师上了一堂极其珍贵的课：**对于带自定义多码本采样、动态停止符与跨阶段辅助输出的 AR/Codec 模型，端到端 WER / 音质与停机率核验必须作为图编译与 Runner 重构的硬性发布门禁，绝不能只盯 TTFP 和 `req/s`！**

### 3.4 多硬件平台插件（`OmniPlatform`）、附加式效率栈与上游解耦生态

为了在 79 条模型线与多芯片集群上保持控制面纯净，`2610.09307v1`（§3.1–§3.3）确立了**设备无关可移植不变量（Portability Invariant）**与**附加式效率栈（Additive Efficiency Stack）** `[B]`：

- **`OmniPlatform` 插件光谱**：启动时通过内置探测器（NVML / AMDSMI / `torch.npu` / XPU）或树外 entry-point 解析唯一 `OmniPlatform`，必需钩子仅声明 AR/Gen Worker 类与默认 Stage 配置包根目录，控制面与 Connector 契约完全设备无关（支持异构硬件混布不同 Stage）：
  - **轻量特化**：**CUDA**（默认，含算力感知的 FlashAttention / cuDNN 路由与最全量化支持）、**ROCm**（复用 GPU Worker + Triton attention 默认与补丁）、**MUSA**（复用 GPU Worker + `vllm-musa` 插件）；
  - **深度特化**：**Ascend NPU** 与 **Intel XPU**（专用 AR/Gen Worker、厂商集合通信 `hccl`/`xccl`/`ccl`；Ascend 还在平台层封装 TTS code2wav/tokenizer 路径、Ascend custom ops、NZ 权重格式、fused-MoE forward context 及 NPU 本地连接器变体）。
- **克制作用域的附加式效率栈**：所有优化均挂载在引擎内部、绝不污染 Orchestrator 控制流：
  - **统一量化工厂**：支持 **FP8 / INT8 (W-A)**、**ModelOpt FP8 & NVFP4**、**GGUF**、**AutoRound / INC**、离线 **SVDQuant W4A4**（选定扩散模型）、CUDA-only **bitsandbytes**，Ascend 增配 **MXFP8 / MXFP4 / msModelSlim**。默认策略高度克制——扩散默认仅量化 Transformer 主体（tokenizer / VAE / scheduler 保持原精度），多阶段 Omni/TTS 默认仅量化 AR Thinker/LLM（非 AR 阶段验证前保持高精度）；
  - **编译与互斥扩散缓存**：Codec / Vocoder 采用有界形状桶模型自有 CUDA Graph（超桶自动回退 eager，应用于 Qwen3-TTS Code2Wav 与 fused streaming decoder，以及 opt-in 的 CosyVoice3 HiFT、MOSS-TTS-Local codec、Higgs Audio v3 codec）；扩散默认仅在热块上启用 **regional `torch.compile`**（规避跨分辨率/步数全图编译脆弱性）；迭代去噪步复用一等后端为 **TeaCache** 与 **Cache-DiT**（两者**互斥**不可叠加，且 `step_execution` 调试模式会自动禁用缓存以保障数值可比性；树内另有次级缓存 MagCache）。
- **上游零分叉对齐与 ComfyUI 薄客户端**：vLLM-Omni 跟踪上游 vLLM major/minor 版本线，在 `import` 时显式检测并报告**版本偏移（version skew）**，通过通用插件机制注册模型以避免维护分叉 LLM 引擎；ComfyUI 集成则刻意定位为调用 OpenAI 兼容端点的**薄外部客户端**而非进程内耦合 `[B]`。

---

## 4. 演进终篇（2026-12 最新架构）：5 层配置解析、MRv2 转正与事件驱动 Orchestrator

到了 2026 年 12 月的官方最新架构基线（`design/architecture_overview/` 及五大核心模块设计文档），vLLM-Omni 针对 2026-10 暴露的配置碎片、轮询延迟与双套 Runner 维护负担，完成了三项决定性的架构收敛 `[A][B]`。

```arch:vllm-runtime-5layer
```

### 4.1 彻底移除 `stage_args`：5 层单向配置解析流水线

早期 `stage_args` YAML 把模型拓扑、并行参数、设备 ID 与引擎启动参数混杂在同一张字典表里，导致新增硬件平台或修改部署副本数时极易破坏模型图一致性。2026-12 最新代码**彻底移除了历史 `stage_args` 路径**，确立了严格的 **5 层单向配置解析流水线** `[A][B]`（`architecture_overview/#configuration-and-runtime-resolution`）：

```mermaid
flowchart LR
    L1["Layer 1 · Authoring Inputs\nPipelineConfig (Topology SoT)\n+ DeployConfig (Placement/Replicas/Connectors)"]
    L2["Layer 2 · Resolution Boundary\nresolve_omni_config()\nStageConfigFactory.create_from_model()\nVllmOmniConfig.from_pipeline_config()"]
    L3["Layer 3 · Startup Hand-off\nOmniConfigResolution\n(Effective PipelineConfig +\nTyped StageConfigs)"]
    L4["Layer 4 · Launch Planning\nStageRuntime\n(Private ReplicaInitPlan,\nDevice Locks & Rollback)"]
    L5["Layer 5 · Engine Materialization\nLocal Process Only:\nVllmConfig /\nOmniDiffusionConfig"]

    L1 --> L2 --> L3 --> L4 --> L5
```

- **强类型配置继承树（`vllm_omni/config`）**：统一基类 `BaseVllmOmniStageConfig` 派生出三类不可混用的类型化配置：
  - `VllmOmniARStageConfig`（对应 `StageExecutionType.LLM_AR`）
  - `VllmOmniGenerationStageConfig`（对应 `StageExecutionType.LLM_GENERATION`）
  - `VllmOmniDiffusionStageConfig`（对应 Diffusion 阶段）
- **六条配置所有权铁律** `[A][B]`：
  1. `PipelineConfig` 是逻辑 Stage 拓扑、执行类型、模型能力及依赖边的**唯一真相源**；
  2. `DeployConfig` 仅描述设备放置（`devices`）、副本数（`num_replicas`）、Connector 与部署默认参数，**严禁重定义模型图**；
  3. CLI 与 Python 覆盖参数在 Layer 2 解析边界统一合并，且 **per-stage 覆盖严格优先于全局值**；
  4. `OmniConfigResolution` 是 `AsyncOmniEngine` 与 headless 启动的唯一交接信封，保证 `pipeline_config` 与类型化 `stage_configs` 拓扑完全一致（含动态注入阶段）；
  5. `StageRuntime` 拥有启动规划与副本生命周期，生成的 `ReplicaInitPlan` 是**运行时私有对象**而非用户配置；
  6. `VllmConfig` 与增强后的 `OmniDiffusionConfig` **仅在拥有该引擎的物理进程内本地物化**，确保控制面配置在跨进程传递时 100% transport-safe。

#### Worked Trace：一条 `vllm serve` 命令穿越 5 层配置解析的精确状态演化

让我们以生产高频命令启动 3 卡多副本 Qwen3-Omni 为例，逐层追踪配置对象如何从 CLI 字符串演变为 5 个物理引擎实例 `[A][B][D]`：

> **输入命令与覆写**：
> `vllm serve Qwen/Qwen3-Omni-30B-A3B-Instruct --omni --port 8091`
> 附加部署覆写（`stage_overrides`）：Stage 1（Talker）与 Stage 2（Code2Wav）设 `num_replicas: 2, devices: "1,2"`，默认 CUDA 平台。

1. **Layer 1（Authoring Inputs）**：
   - 模型注册路径依据检查点配置（`enable_audio_output=True`）通过 `resolve_qwen3_omni_pipeline()` 选中 `QWEN3_OMNI_PIPELINE`（含 3 个逻辑 Stage：`0: Thinker [LLM_AR]`、`1: Talker [LLM_AR, recompute_preemption="fail"]`、`2: Code2Wav [LLM_GENERATION]`，及两条 `async_chunk` 逻辑边与 `/v1/chat/completions` `EndpointRestriction`）；若检查点 `enable_audio_output=False`（如 Captioner），此处直接解析为单阶段 `QWEN3_OMNI_THINKER_ONLY_PIPELINE` `[A]`。
   - `DeployConfig` 加载 `vllm_omni/deploy/qwen3_omni_moe.yaml`，并由平台探测器（NVML）自动合并 `platforms.cuda` 增量（`cuda_mps: true`、Stage 0 显存 `0.92` + `enable_prefix_caching: true`、`custom_ops: ["+rotary_embedding"]`、Stage 2 显存 `0.06`）`[A]`。
2. **Layer 2（`resolve_omni_config()`）**：
   - 调用 `StageConfigFactory.create_from_model()` 与 `VllmOmniConfig.from_pipeline_config()`，把 CLI/JSON `stage_overrides` 合并进来——per-stage 覆盖生效：Stage 1 与 Stage 2 的 `num_replicas` 由 `1` 覆写为 `2`、`devices` 覆写为 `"1,2"`，而 Stage 0 维持默认 `1` 副本占用 GPU `0`。
   - 输出强类型列表：`[VllmOmniARStageConfig(stage=0), VllmOmniARStageConfig(stage=1), VllmOmniGenerationStageConfig(stage=2)]`。注意此时**尚未实例化任何 `VllmConfig`、未申请任何 CUDA 上下文**。
3. **Layer 3（`OmniConfigResolution` 交接信封）**：
   - 校验逻辑边与 `stage_configs` 索引一一闭合，将只读的 `OmniConfigResolution` 递交给组合根 `AsyncOmniEngine`（此时对象完全可安全跨进程序列化）。
4. **Layer 4（`StageRuntime` → `ReplicaInitPlan`）**：
   - `StageRuntime.launch_stage_engines()` 将 3 个逻辑 Stage 展开为 **5 份物理 `ReplicaInitPlan`**（`Stage0-Rep0@GPU0`、`Stage1-Rep0@GPU1`、`Stage1-Rep1@GPU2`、`Stage2-Rep0@GPU1`、`Stage2-Rep1@GPU2`），申请设备锁、叠加进程级环境变量（如 `CUDA_VISIBLE_DEVICES` 与 MPS 开关），并挂好启动失败时的幂等回滚钩子（`STAGE-INV-200`）。
5. **Layer 5（物理进程本地物化）**：
   - 5 个独立的 `StageEngineCoreProc` 子进程各自拉起后，才在**本进程内**把对应强类型 StageConfig 物化为 `VllmConfig`，分别加载各自子权重并构建独立的 `OmniARScheduler`/`OmniGenerationScheduler` 与 `StagePool` 客户端句柄。整个过程控制面零 CUDA 污染、零配置错位 `[A][B]`。

### 4.2 MRv2 全面转正与 V1 Runner 移除

在修补完 2026-10 暴露的跨模型状态假设、采样域隔离与停机正确性问题后，2026-12 最新 AR & Generation Runtime（`design/module/ar_runtime/`）已将 **MRv2 全面转正**，并**移除了历史 V1 后台构建器及 GPU/NPU/XPU V1 Runner** `[A][B]`。当前标准 AR/Generation 执行栈由六大核心组件协同：

- **`OmniARScheduler` / `OmniGenerationScheduler` + `OmniSchedulingCoordinator`**：复用上游 vLLM 调度主循环，新增 `RequestStatus.WAITING_FOR_CHUNK`（停放等待上游块数据的预热请求，不阻塞同批其它健康请求）；
- **不可重放阶段的抢占免疫（`reserved_blocks`）**：对于声明了 `recompute_preemption: "fail"` 的阶段（如 Qwen3-Omni Talker，因解码步输入混合了不可由 layer-0 token ID 重建的 residual layers 1..7 及 `last_talker_hidden`），调度器在准入阶段提前为其锁定 `reserved_blocks`，从源头防止显存紧张时触发重算抢占导致请求崩溃 `[A]`；
- **`OmniARModelRunner` / `OmniGenerationModelRunner`**：精细化 KV Cache 可用显存估算（主动剔除 PyTorch 缓存分配器中尚未分配的 CUDA Graph pool 保留内存，防止 OOM），并为每个请求暴露 `get_request_errors()` 局部错误掩码——单条请求异常仅标记自身 `FINISHED_ERROR`，**绝不污染同批正在解码的健康请求** `[A][B]`；
- **`OmniAsyncOutput` + `NativeOutputWorker` + `OmniRunnerDataPlane`**：按 dtype/device 分组在环形容量槽位上异步完成 D2H 拷贝与 Connector 发布（详见 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 第 4 层拆解）。

### 4.3 事件驱动 `Orchestrator` 控制面与完整推进状态机

在控制面侧，2026-12 主干通过 **PR `#8675`** 将 `Orchestrator` 从“仅 Qwen3-TTS 默认事件驱动、其余 1 ms 轮询”全面升级为**默认事件驱动循环**（仅当显式设置环境变量 `VLLM_OMNI_EVENT_DRIVEN_ORCH=0` 时回退至 1 ms 定时器轮询），彻底消除轻负载下的空转 CPU 唤醒与 0–1 ms 随机轮询尾延迟 `[A][B]`。

```mermaid
flowchart TD
    IN["1. Entrypoint: AsyncOmni.generate()\nStage-0 Preprocess + Parameter Normalize"] --> ADD["2. AsyncOmniEngine.add_request_async()\nCreate OrchestratorRequestState"]
    ADD --> SHORT{"3. Text-Only\nShortcut?"}
    SHORT -->|"Yes: modalities=text"| SUB0["Submit Stage 0 Only\n(Skip Talker & Code2Wav)"]
    SHORT -->|"No: Full Omni"| PRE["Prewarm async_chunk Downstream\n(_prewarm_async_chunk_stages -> WAITING_FOR_CHUNK)\n+ Submit Stage 0 via StagePool"]
    SUB0 --> LOOP
    PRE --> LOOP["4. Event-Driven Orchestrator Loop\n(PR 8675 default, env=0 fallback 1ms poll)"]
    LOOP --> ERR{"5. FinishReason.ERROR\nor EngineDeadError?"}
    ERR -->|"Yes"| FAIL["Intercept BEFORE Routing:\nEmit Request ErrorMessage /\nStagePool.evict_replica() + Cleanup"]
    ERR -->|"No"| EMIT{"6. Client-Emitting\nStage Output?"}
    EMIT -->|"Yes"| OUT["Demux to Client Queue\n(Concurrent Multi-Stage Streaming)"]
    EMIT -->|"No"| NEXT
    OUT --> NEXT{"7. More Downstream\nStages?"}
    NEXT -->|"async_chunk edge"| SUPP["Data Moves on OmniConnector,\nSuppress Redundant CP Forward"]
    NEXT -->|"batch edge"| FWD["_forward_to_next_stage_unguarded()\nSubmit to Sticky Replica"]
    NEXT -->|"No"| DONE{"8. All Stages in\nfinal-output stage set\nDrained?"}
    SUPP --> DONE
    FWD --> LOOP
    DONE -->|"No"| LOOP
    DONE -->|"Yes"| CLEAN["9. Terminal State (ORCH-INV-100):\n_cleanup_request_ids() & Release Bindings"]
```

围绕这张状态机，有五项生产级控制面机制极易被忽略，却是线上稳定性的定海神针 `[A][B]`：

1. **Modality-Set Completion（模态集合完成判定）**：
   纯文本流水线只要最后一个 Stage 吐出 `EOS` 就结束了；但全模态请求往往**多个 Stage 并发向客户端吐数据**（例如 Qwen3-Omni 中 Stage 0 Thinker 吐文本流，Stage 2 Code2Wav 吐音频波形流）。Thinker 通常远早于 Code2Wav 结束！如果按单汇点或首结束判定，音频会被腰斩。因此 `OrchestratorRequestState` 为每条请求绑定一个 **`final-output stage set`**，只有当集合内**全部** Stage 均已排空完成，才触发 `_cleanup_request_ids()` 并释放副本亲和绑定（同时遵守 `ORCH-INV-100` 终态单调性）。
2. **纯文本 Shortcut 跳阶段与开销实测**：
   在混合在线流量中，同一实例既要服务语音对话，也要服务纯文本问答。当请求仅要求 `modalities=["text"]` 且流水线声明了 shortcut 时，Orchestrator 直接跳过 Talker 与 Code2Wav，零下游调度槽位、零连接器带宽占用（权重仍常驻显存服务并发语音）。
   - 2026-10 报告 Table 4（2× H200 Random-MM）实测表明：纯文本跳阶段分支的 E2EL 稳定在 **`0.63–0.92 s`**（均 `< 1 s`）；
   - 但 Table 5（1× H200 Fixed-Len-2500/900）也给出了诚实的基线对比：对比纯 Thinker-only vLLM，$C=1$ 时 Omni text-only 差距在 **6%** 以内（TTFT `75.0 ms` vs `70.9 ms`，E2EL `3.79 s` vs `3.66 s`）；而在 $C=32$ 下，虽然两者 E2EL 几乎持平（`13.73 s` vs `13.67 s`），Omni 的 TTFT 仍高出约 **`298 ms`**（`860.1 ms` vs `562.4 ms`），报告坦承这部分高并发前端/编排开销尚未完全拆解归因 `[B]`。
3. **One-Shot 流式输入契约（Resumable Stage 0）**：
   对于渐进输入（如增量文本 TTS WebSocket），Entrypoint 将首个分片作为 **resumable Stage 0 request** 提交；后续分片携带同一请求 ID 以 `streaming_update` 追加；收到 `end-of-stream` 时清除 resumable 标记；**任何携带未知 ID 的迟到分片会被直接丢弃**，彻底杜绝“复活”已中止或未准入请求。
4. **多 API Worker（`--api-server-count > 1`）与 Stage-0 `processor-only cache`**：
   面对高并发下 CPU 密集型的多模态前处理与 HTTP/JSON 序列化，vLLM-Omni 支持通过 `--api-server-count` 启动多个独立 API Worker 进程（各自拥有前端处理器与独立 Orchestrator，共享同一组后端 Stage 引擎；**当前多 API 模式显式拒绝包含 Diffusion Stage 的流水线** `[B]`）。
   此处隐藏着一个极其隐蔽的缓存一致性坑：在 OpenAI 请求路径中，前端 Renderer 是在**选定具体 Stage-0 副本之前**先做多模态预处理的；如果使用传统的单副本 LRU/SHM sender cache，请求被路由到未命中该缓存的新副本或刚发生淘汰的副本时，就会缺失完整多模态张量！因此 vLLM-Omni 在多副本/分布式部署启动时，会**自动将 Stage-0 前端多模态缓存切换为上游 `processor-only cache`**，确保发往任意副本的载荷张量始终完整自洽 `[A][B]`。
5. **取消传播与局部故障隔离**：
   - **调用方取消**：当客户端断开 ASGI 连接，`AsyncOmni.generate` 在取消作用域内以 `asyncio.shield` 保护有界超时（`ABORT_TIMEOUT_S`）的 `_abort_internal_requests`，通知 `Orchestrator._handle_abort` 按绑定副本分组下发中止，**必须等物理 EngineCore 确认 abort 成功后才提交输出处理器中止状态并释放绑定**，防止产生“孤儿计算（stranded stage work）”。对最终 AR 阶段中止会返回 `finish_reason="abort"` 与已生成前缀（直接支撑共置 RL 训练续跑），Diffusion 中止则保持整样本语义 `[A][B]`。
   - **纯 Diffusion 端点卫生与上游接口拒绝**：`AsyncOmni` 显式拒绝上游 `checkpoint_prepare/restore/state`（抛 `NotImplementedError`）；纯 Diffusion 模式下自动剥离 `/tokenize` 与 `/detokenize` 路由返回 `404` `[A][B]`。
   - **单请求错误 vs 副本宕机**：下游返回 `FinishReason.ERROR` 时，`_process_llm_stage_outputs` 优先于正常路由拦截并仅令该请求报错；物理进程崩溃抛出 `EngineDeadError` 时，`Orchestrator._handle_dead_replica` 触发 `StagePool.evict_replica`——只要该 Stage 尚有存活副本，就仅令绑定到故障副本的请求失败，而不拖垮整个在线集群 `[A][B]`。

---

## 5. 工程反模式与避坑指南（Pitfalls & Anti-Patterns）

| # | 反模式 / 错误做法 | 线上后果与实证依据 | 正确工程做法 |
| :---: | :--- | :--- | :--- |
| **1** | **在 `DeployConfig` 或旧式 `stage_args` 思维里篡改模型 Stage 拓扑** | 历史 `stage_args` 已被彻底移除；试图在部署层强加/删减逻辑 Stage 会破坏 `OmniConfigResolution` 拓扑闭合校验 `[A][B]` | 严格遵循“模型图归 `PipelineConfig`、放置/副本/连接器归 `DeployConfig`”原则，由 `resolve_omni_config()` 单向合并 |
| **2** | **只看吞吐与 TTFP 就盲目启用实验性 Runner / 图优化，跳过 WER 与停机率回归** | 2026-10 commit `ee8fdab1d` 实证：MiniCPM-o 4.5 MRv2 $C=8$ 吞吐飙升 `2.6×`，却因 **13%** 停机异常导致 Whisper WER 从 `1.6%` 暴涨至 `12.9%`；Qwen3-Omni text-only $C=32$ 出现 **32/128** 请求失败 `[B]` | 音频/全模态上线必须把 **Whisper WER + 正常 EOS 终止率 + 满并发重复压测** 作为发布硬门禁 |
| **3** | **多 Stage-0 副本下沿用单实例 LRU/SHM 多模态发送端缓存** | OpenAI 前端预处理早于副本选择，不同 Stage-0 副本缓存状态不一致会导致张量缺失或解包崩溃 `[A][B]` | 依赖或显式验证多副本/分布式部署已自动切换为上游 **`processor-only cache`** |
| **4** | **把 `--api-server-count > 1` 直接套用到含 Diffusion Stage 的服务** | 当前多 API Worker 模式显式拒绝包含 Diffusion Stage 的流水线，导致启动直接报错 `[B]` | 仅在纯 AR / 语音类 CPU 前端瓶颈流水线启用多 API Worker；Diffusion 扩展走 Stage/Replica 级方案 |
| **5** | **在 Stage Client 或自定义 Runner 内“走捷径”直接把输出推送给下游 Stage 逻辑** | 违反 `ORCH-INV-001/002` 与 `AR-INV-003`，绕开 `OrchestratorRequestState` 导致取消泄漏、孤儿计算与 `final-output stage set` 提前关闭 `[A][B]` | 控制权（准入/亲和/中止/完成）100% 归 `Orchestrator`，数据面仅允许在预热后的 `OmniConnector` 上做受控载荷搬运 |

---

## 6. 本章小结与下章导航

本章走完了 vLLM-Omni 控制面与抽象范式的完整演进弧线：从 2026-02 用 Stage Graph 打破 Step-Centric 束缚、到 2026-10 扩展至 79 条模型线并坦诚审计 MRv2 的工程代价、再到 2026-12 定型为 **5 层 `resolve_omni_config()` + 事件驱动 `Orchestrator` + MRv2 转正 + 四类异构引擎**。

但控制面只回答了“**逻辑 Stage 如何编排**”，线上大规模服务还有三个更硬核的问题悬而未决：
- 当某一个 Stage 成为吞吐瓶颈时，**`StagePool` 如何做到无共享通信世界地水平扩容与粘性路由？为何盲目拆卡反而可能跑输单卡融合？**
- 四类异构载荷（特别是跨范式 `AR → DiT` 的 **Paged KV Block Table**）如何在 7 种 D2H2D `OmniConnector` 上流转？
- 当交互升级为全双工实时语音、世界模型长时推演与 **VeRL-Omni** RL 训练 Rollout 时，控制面如何托管跨轮次状态与防串音？

请继续阅读 **[第 03 章：vLLM-Omni 副本池、跨 Stage 传输与 Session 控制](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)**；如果你希望直接看到这套运行时在 Qwen3-Omni 上逐层压榨 5.4× 吞吐与 89.3% TTFP 降幅的实战复盘，可跳转 **[第 04 章：Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md)**；若想对比 SGLang-Omni 对同一拓扑与通信问题的不同解法，可交叉参阅 **[第 08 章：SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md)** 与 **[第 12 章：双框架十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)**。

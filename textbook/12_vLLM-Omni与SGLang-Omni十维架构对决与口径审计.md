# 第 12 章：vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计

## 1. 同一批全模态模型，vLLM-Omni 与 SGLang-Omni 究竟赢在哪、弱在哪？

**两大框架不是谁消灭谁，而是占领了两个互补高地：vLLM-Omni 凭 79 条模型线、全栈 Diffusion/SP、5 大异构硬件与 VeRL-Omni 称雄“广度生态”；SGLang-Omni 凭单卡 H200 18/18 吞吐第一、4 层零拷贝 IPC、同卡 MPS 权重共享与全双工闭环称雄“NVIDIA 极简单卡密度”。** `[A][B][C][D]`

**先看一个最容易坑惨架构评审的真实对比陷阱。** 打开两家官网的 Qwen3-Omni 成绩单：SGLang-Omni 写着单卡 H200 跑到 **`14.4 req/s` / p95 TTFA `0.41 s`**，而 vLLM-Omni 写着 2×H200 `C=16` Mean TTFP **`379.6 ms`**、3×GPU `c=64` 跑到 **`11.7 req/s`** `[B][C]`。很多工程师顺手一除就得出“谁比谁快几倍”的草率结论——**但细查口径就会发现，两边的卡数、输入输出长度（`max 256 tok` 短句 vs `2,500/900` 长上下文）、并发度与延迟统计点（p95 TTFA vs Mean TTFP）没有一项相同** `[B][D]`！

**三个最容易混掉的口径与版本红线**：
- **别把 `TTFP / TTFA` 混成 `TTFT`，也别混算音频吞吐与文本吞吐**：`TTFT` 测的是首个文本 token，而 `TTFP / TTFA` 必须等到首个**可解码的有效 PCM 音频包**抵达；同理，Fish S2 Pro 的 `126 tok/s` 测的是声学码本 Backbone（不含 Vocoder），而 `612.1 audio s/s` 测的是每秒生成的音频时长 `[B][D]`。
- **别拿 2026-10（`ee8fdab1d`）的旧报告评价 2026-12 主干代码**：vLLM-Omni 的 MRv2 已从当时带 3 项公开缺陷的 opt-in 实验路径全面转正并移除 V1 Runner；SGLang-Omni 的 `main` 源码也已进化出原生二进制 `DataRef.header` 与 `StreamChunkBatchMessage`，领先于静态 HTML 文档 `[A][B]`。
- **别拿博客示意图当模型参数真值**：Qwen3-Omni 跨源文档存在 `28L` vs `48L` 与 `16` vs `8` RVQ 口径差异，容量预算一律以目标权重仓库的 `config.json` 为准 `[A][B][D]`。

### 60 秒高管决策速查卡（Executive Decision Cheat Sheet）

| 决策维度 | vLLM-Omni（2026-12 主干基线） | SGLang-Omni（2026-10~12 主干基线） | 选型定锤一句话 |
| :--- | :--- | :--- | :--- |
| **核心版图与主场** | 6 大工作负载族 **79 条模型线**（含 38 条图文/视频 DiT、4 世界模型、3 VLA）、5 大硬件平台、VeRL-Omni RL `[B]` | AR Omni / TTS / ASR 极致单卡性能（H200 **18/18** 单实例吞吐第一）、同卡 MPS+IPC 权重共享、全双工 `/v1/realtime` 闭环 `[B][C]` | **多模态广度 + Diffusion + 国产芯片 + RL** 看 vLLM-Omni；**NVIDIA 单卡高密语音/全双工** 看 SGLang-Omni `[D]` |
| **拓扑与放置形式化** | 5 层 `resolve_omni_config()` + **`StagePool`** 水平副本池（无共享 collective world）+ 部署期融合（1 卡 TTS 胜 2 卡 `1.20×–2.61×`） `[A][B]` | **SPG 五元组** $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ + 同步粒度×瓶颈资源×常驻状态三特征 + 同卡 3 副本 MPS+IPC（`1.60×–2.05×`） `[A][B]` | 双方均摒弃“1 模块 = 1 进程”架构直译；SGLang 拓扑数学化与同卡复用更深，vLLM 副本池与跨卡容错更全 `[D]` |
| **数据面代差与互补** | 7 种 `OmniConnectorBase` **目前全为 D2H2D**（直连 D2D 在路线图 `[U]`），但率先实现**跨范式 `AR → DiT` Paged KV** 直落 Diffusion KV 池 `[A][B]` | **4 层放置感知零拷贝 D2D**：`LOCAL_OBJECT` → Direct CUDA IPC → Pooled `64 KiB` `CudaIpcRelay`（`stranded_slots` 防 UAF + `transfer_kv_per_layer_mla`）→ 无 etcd `MooncakeRelay` `[A][B]` | **同机 GPU 间零拷贝延迟** SGLang 领先一代；**跨范式 `AR → DiT` 分页 KV 与多厂商连接器** vLLM 独步 `[A][B]` |
| **CUDA Graph 与执行器** | **MRv2 全面转正并移除 V1 Runner**；按阶段差异化捕获（Thinker/Talker 外图 + Predictor `torch.compile(epilogue_fusion=False)` + Code2Wav 内图）；步间隙 `2.8 ms → 41 µs` `[A][B]` | PR `#153` 将 Dual-AR（Slow+Sampling+Fast 9 步）合入**统一单 CUDA Graph**（S2 Pro Backbone `55.6 → 88 → 126 tok/s`）；`OmniScheduler` 集成 DFlash/EAGLE3 `[A][B]` | 双方均死磕 CPU dispatch 税；vLLM 适配随机采样 Talker 更通用，SGLang 单图融合 Dual-AR 更极致 `[D]` |
| **Diffusion 与全双工边界** | Diffusion Step CB + **MixFusion**（H200 `-13.7%`）+ 4 种 SP（CUDA 零 SM CE + Ascend 侧流 HCCL）；`/v1/duplex` 仍为 experimental `[A][B]` | 不主攻大型多卡 DiT 并行；`Graph → Persistent Session → SPG` 统一承载 Native/Turn/Cascaded，打通 `response_id` 打断 + 3 级播放提交 + Full-Duplex-Bench 实证 `[A][B]` | **Diffusion 与全双工构成最鲜明的结构性不对称**——各自握有对方的当前空白地带 `[B][D]` |
| **口径审计红线** | 2026-10 (`ee8fdab1d`) MRv2 尚为 opt-in 且有 3 项公开缺陷；2026-12 已全面转正；Qwen3-Omni 基准多为 2×/3×H100/H200 长上下文或 Seed-TTS `[B]` | `main` 源码已领先 HTML 文档（原生二进制 `DataRef.header`、`StreamChunkBatchMessage`）；18 模型基准为单卡 H200 默认单实例（MPS 关）对比匿名 OSS `[A][B][C]` | **严禁跨框架裸比吞吐或 TTFP/TTFA**；模型层数/RVQ 层数务必以目标 `config.json` 为准 `[A][B]` |

<details class="ch02-note">
<summary>本章导读坐标、全书八大因果主链（C1–C8）锚定与证据分级图例</summary>

- **全栈坐标与上下游**：`L0 · 全局对比与口径审计` · 上游 [第 00 章](./00_总览与技术地图.md)–[第 11 章](./11_Full-Duplex全双工交互式运行时.md) 全栈拆解 → **本章（双框架横向终局对决与方法论审计）** → 下游 [附录 · 工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md)。
- **服务的因果主链**：横向贯通全书八大因果链（[第 00B 章](./00B_全栈因果地图与单请求解剖标本.md) `C1–C8`），解释同一批全模态模型（Qwen3-Omni、Qwen3-TTS、Fish Audio S2 Pro、MiniCPM-o 4.5、HunyuanImage-3.0 等）为何在两大引擎中演化出截然不同的拓扑、数据面、图捕获与全双工解法 `[A][B][D]`。
- **反事实雪崩（口径失真后果）**：若把 SGLang-Omni 的单卡 H200 默认单实例数字直接除以 vLLM-Omni 的 2×/3×H100/H200 递进栈数字，或将 2026-10 报告（`ee8fdab1d`）中的 opt-in MRv2 缺陷直接套用到 2026-12 已移除 V1 的主干代码，架构评审与容量预算将出现系统性误判 `[B][D]`。
- **证据分级图例**：`[A]` 上游源码仓库与配置核验 · `[B]` 14 份一手论文/博客/官方设计文档 · `[C]` 公开评测基线或外部竞品对比（匿名 `OSS 1/2/3`、Full-Duplex-Bench、Seed-TTS） · `[D]` 解析推导、归因与演进研判 · `[U]` 未公开、路线图特性或次级引用 `HTTP 404`。

</details>

---

## 2. 十维架构对决矩阵与逐维深度解剖

### 2.1 十维全景横向对照总表

| 维度 | vLLM-Omni（2026-12 主干基线） | SGLang-Omni（2026-10~12 主干基线） | 架构分水岭与适用边界 | 证据 |
| :--- | :--- | :--- | :--- | :---: |
| **1. 抽象层与配置体系** | Stage Graph + **5 层 `resolve_omni_config()`**（`PipelineConfig` + `DeployConfig` → `OmniConfigResolution` → `StageRuntime` → 本地物化）；彻底移除 `stage_args`；显式 `*-INV-*` 架构不变量 | **SPG 五元组** $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ + 顶层 **`Graph → Persistent Session`**；静态三消费组（Stage 顶层 / `engine.*` / `factory.*`）；因果序归纳证明拓扑变换语义等价 | vLLM 胜在“配置解析边界与多端交接契约严谨”；SGLang 胜在“拓扑决策具备定量数学模型与静态编译校验” | `[A][B]` |
| **2. 部署拓扑哲学** | **`StagePool`** 水平独立副本池（副本内 TP/DP/PP/EP，副本间无共享 collective）；按需部署期融合（1 卡融合 Qwen3-TTS 胜 2 卡 `2.61×`）；多 API 进程共享后端 | 明确批判“架构直译”，由**同步粒度 × 瓶颈资源 × 常驻状态**三特征推导 7 种拓扑；主打强反馈融合（`talker_ar`）与**同卡 CUDA MPS + IPC 权重共享**多副本（`1.60×–2.05×`） | SGLang 将单卡 Host-bound 密度榨干至极致；vLLM 的独立副本池与跨卡隔离在超大规模集群更易运维 | `[A][B]` |
| **3. 控制面与调度架构** | `AsyncOmniEngine` + **默认事件驱动 `Orchestrator`**（PR `#8675`）、`modality-set completion`、纯文本 shortcut、`_prewarm_async_chunk_stages`、`StagePool` 4 级亲和与 LB、`Omni DP Coordinator` | `Coordinator`（`max_in_flight`、固定 $\beta_a$、`generation` 守卫、`1 GiB` 整流驱逐）+ 纯 IO 壳 `Stage`（`AggregatedInput`、`receive_lane_tails`、`http_routes`）+ **5 类透明 Scheduler** | vLLM 具备单副本失活隔离（`evict_replica`）；SGLang 的纯 IO 壳与 5 类调度器解耦极度克制，但无单进程故障隔离 | `[A][B]` |
| **4. 数据面零拷贝与跨范式 KV** | `OmniRunnerDataPlane` + **7 种 `OmniConnectorBase`**（SHM / Mooncake / Mori / NIXL / Yuanrong），**目前均为 D2H2D**；率先工程化 **Omni PD** 与**跨范式 `AR → DiT` Paged KV** | **4 层放置感知零拷贝**：`LOCAL_OBJECT` → Direct PyTorch CUDA IPC → Pooled `64 KiB` `CudaIpcRelay`（`stranded_slots` + `transfer_kv_per_layer_mla`）/ `<=16 KiB` 批包 & 单拷贝 `ShmRelay` → 无 etcd `MooncakeRelay` | **互有代差**：SGLang 在 GPU-to-GPU 零拷贝与 ACK 安全性上领先一代；vLLM 在跨范式 `AR → DiT` 分页 KV 与多后端广度上领先 | `[A][B]` |
| **5. AR / Codec / CUDA Graph 与 KV 异构** | **MRv2 转正移除 V1**；按阶段差异化捕获（外图 + Predictor `torch.compile(epilogue_fusion=False)` + Code2Wav `CUDAGraphDecoderWrapper`）；`OmniAsyncOutput` 压气泡 `~68×`；Talker `recompute_preemption="fail"` + `reserved_blocks` | 显式划分“4 可统一 vs 2 必须差异化”与 3 类异构 KV（`Paged+Radix` / 连续向量 `Paged-only` / `Static`）；PR `#153` **Dual-AR 统一单 CUDA Graph**（S2 Pro `55.6 → 88 → 126 tok/s`）；DFlash/EAGLE3 同步投机解码 | vLLM 差异化录图兼顾 Talker 随机采样与跨模型通用性；SGLang 单图融合（配合 Greedy）在 Dual-AR 场景消除了最后一次跨图开销 | `[A][B]` |
| **6. Diffusion 批调度、MixFusion 与 SP** | **绝对主场**：Request/Step CB（7 步 Tick）、**MixFusion** GCD 混合分辨率切块（H200 `-13.7%`）、4 种 SP（Ulysses/UAA/Ring/USP/Ulysses×AllGather-KV）+ CUDA 零 SM CE + TeaCache/Cache-DiT + AR-Diffusion 会话 KV | 当前聚焦 AR Omni / TTS / ASR / UMM 交替工作流（`UMMController`），不以大型多卡 DiT 序列并行或混合分辨率步级去噪为主攻方向 | 图文/视频扩散与世界模型生产服务目前由 vLLM-Omni 形成绝对代际领先 | `[A][B]` |
| **7. 全双工与持久化会话运行时** | Orchestrator 上叠加 `Session-Oriented Control`（Engine KV vs Typed Session-State 分权、Epoch/Turn Fences、LRU/空闲驱逐），覆盖 `/v1/duplex`（experimental）、Video Realtime、World Models 与 OpenPI | **深度闭环主场**：`Graph → Persistent Session → SPG` 统一 `/v1/realtime` 承载 Native/Turn/Cascaded；`response_id` 穿透取消 + **3 级播放感知历史提交** + `drop-oldest` 反馈边 + Full-Duplex-Bench 实证 | 语音全双工交互正确性与实证完备度 SGLang 遥遥领先；vLLM 的 Session 层横向覆盖视频中途编辑与机器人控制环 | `[A][B]` |
| **8. 异构硬件与 NPU 生态** | **5 大平台 `OmniPlatform`**：CUDA / ROCm / MUSA / **Ascend NPU**（Triton-Ascend+NPUSHMEM、异步 HCCL 侧流、Yuanrong TE、MixFusion 分桶、60s/80s 宽限期）/ **Intel XPU**（`xccl` + NIXL） | 深度锚定 **NVIDIA CUDA + MPS + CUDA IPC** 生态；跨机 Mooncake 在非 CUDA-alike GPU 上直接抛 `NotImplementedError` | 任何非 NVIDIA（尤其是昇腾 Ascend NPU、AMD ROCm、Intel XPU）场景，vLLM-Omni 为唯一生产级选择 | `[A][B]` |
| **9. RL 训推协同与生态广度** | **79 条模型线**、7 大服务表面、统一量化工厂（FP8/NVFP4/GGUF/SVDQuant/MXFP8）、ComfyUI 薄客户端、**VeRL-Omni RL Rollout**（Collective RPC / Worker Extensions / LoRA 热插拔 / Sleep-Wake / logprob 原地切换） | 18 个核心 TTS/ASR/Omni 模型单卡极限打磨（H200 **18/18** 第一）；`UMMController` 交替理解生成；`http_routes` Unix Socket 零 import 托管外部原生 ASGI 服务 | 需要多模态 RL 后训练闭环或统一收敛几十种异构模态模型选 vLLM-Omni；深耕高密语音/UMM 与 SGLang 栈选 SGLang-Omni | `[A][B][C]` |
| **10. 核心工程权衡与技术债** | 7 种 Connector 均走 D2H2D；Step CB 与 Cache/异步 D2H 互斥；MixFusion 限 Qwen-Image 且与 SP/Paged KV 互斥；多 API 拒绝 Diffusion；MRv2 历史曾现停机/WER 回归 | 逻辑 Process **无故障隔离**（单子进程死即级联关停整管线）；`weight_share` 限单引擎 `tp=pp=1` 与固定 `max_total_tokens`；`stranded_slots` 异常累积致 Relay 失败；EAGLE3 截断边界降接受率 | 两者都遵循“显式 fail-closed / 安全优先”原则，但技术债分布在不同平面，需在架构评审期提前兜底 | `[A][B][D]` |

---

### 2.2 逐维深度技术剖析（维度 1 至维度 10）

#### 维度 1 · 抽象层与配置体系：五层强类型解析 vs. SPG 形式化五元组

**核心工程张力**：全模态模型一旦打破“单模型 = 单前向”的纯文本假设，最大的代码腐化来源就是“**模型拓扑、部署放置与引擎参数三者缠绕**”——改一次卡数就得改模型代码，或者增加一个副本就得重写路由逻辑。

- **vLLM-Omni**（详见[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md)）在 2026 年末彻底废除了早期的 `stage_args` YAML 路径，确立了**五层单向配置解析流水线** `[A][B]`：
  - Layer 1 将唯一逻辑拓扑真相源 `PipelineConfig` 与部署期覆盖 `DeployConfig` 严格分离（后者严禁篡改模型图）；
  - Layer 2 的 `resolve_omni_config()` 调用 `StageConfigFactory.create_from_model()` 与 `VllmOmniConfig.from_pipeline_config()` 合并 CLI/Python 覆写，产出三类强类型配置（`VllmOmniARStageConfig` / `VllmOmniGenerationStageConfig` / `VllmOmniDiffusionStageConfig`）；
  - Layer 3 经不可变交接信封 `OmniConfigResolution` 交付启动根；
  - Layer 4 由 `StageRuntime` 展开运行时私有 `ReplicaInitPlan`；
  - Layer 5 才在物理引擎进程内本地物化 `VllmConfig` 与 `OmniDiffusionConfig`，确保控制面全程 transport-safe。
  - 同时，vLLM-Omni 为 Entrypoints、Orchestrator、StageRuntime、AR Runtime、Diffusion Runtime 与 OmniConnector 分别定义了正式的**模块不变量编号**（`ENTRY-INV-*`、`ORCH-INV-*`、`STAGE-INV-*`、`DIFF-RUNTIME-INV-*`、`BATCH-INV-*`、`CONNECTOR-INV-*`），用契约守住大型社区代码库的演进边界 `[A][B]`。

- **SGLang-Omni**（详见[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md)、[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）则在 Issue `#188` 重构中把早期冗余的 8–10 层调用栈削平为极简四层（`Coordinator → Stage → Scheduler → ModelRunner`），并将物理部署抽象为数学上闭合的 **SPG 五元组** `[A][B]`：
  $$\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$$
  其中逻辑阶段图 $\mathcal{G}=(S, E)$ 通过把一切循环反馈封入 Stage 内部而保持 DAG 属性；$\pi$ 划分逻辑进程组，$r_\ell$ 定副本数，$q_\ell$ 定 TP rank 数，$\mu$ 定宿主机与设备放置。配置字段划分为**三消费组**（Stage 顶层由父进程消费、`engine.*` 透传 SGLang `ServerArgs`、`factory.*` 按形参注入且未知键构图期报错），并强制剥离 `device`（仅设备类型）与父进程注入的 `gpu_id`。父进程在 `prepare_pipeline_runtime()` 完成 4 步静态编译与显存比例总和校验后通过 `spawn` 拉起子进程，子进程永不重编译；更进一步，SGLang-Omni 在三条不变式（本地实现正确、固定副本绑定 $\beta_a$、边契约守恒）下通过因果序归纳证明了**任意物理拓扑变换与逻辑图 $\mathcal{G}$ 的语义严格等价** `[B]`。

> **架构裁决**：vLLM-Omni 的 5 层解析链更擅长支撑“79 条异构模型线 + 5 硬件平台 + 多入口表面”的超宽配置矩阵；SGLang-Omni 的 SPG 五元组则在“把部署拓扑变成可编译、可验证、可证明等价的一等对象”上更为优雅凝练 `[D]`。

---

#### 维度 2 · 部署拓扑哲学：独立副本池解耦 vs. 三特征驱动的融合与同卡 MPS

**核心工程张力**：早期行业普遍迷信“把每个模型模块拆成一个独立微服务进程”（Architecture-Transcribed Disaggregation）。2026 年两大框架用实测数据共同宣判了这种朴素解耦的死刑，但随后走出了两条极具启发性的优化分支 `[B][D]`。

- **双方达成的一条铁律——解耦绝非无条件最优**：
  - vLLM-Omni 在 `2610.09307v1` Table 8 中以 **Qwen3-TTS Custom**（H200, Seed-TTS EN, $C=64$）给出了极具说服力的反证：将原本 2 卡分离的 Talker + Vocoder **融合进单卡**后，不仅省掉一半 GPU，吞吐反而从 `234.6` 暴涨至 **`612.1 audio s/s`（`2.61×`）**，TTFP 从 `121.3 ms` 骤降至 **`29.1 ms`**，RTF 从 `0.247` 降至 **`0.100`** `[B]`。
  - SGLang-Omni 则用定量性能剖析揭示了两大深层机理（详见[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md)）：① **逐拍反馈不可拆**（Talker ↔ Code Predictor 每生成 1 帧就必须闭环反馈，拆分等于每帧付一次跨进程同步税，故合并为 `talker_ar`）；② **Host-bound 小模型必须同卡复制**——实测 Qwen3-TTS 1.7B Talker 在 `c=1 → 16` 时，decode step 中位墙钟时间从 `15.2 ms` 涨到 `26.9 ms`，但 GPU 实际忙碌时间仅从 `6.4 ms` 涨到 `7.2 ms`（`c=16` 每步发射 `155` 个 CUDA kernel，GPU 仅 **`27%`** 时间忙碌）`[B]`。同时，Qwen3-TTS Vocoder 的 CUDA Graph 收益呈现强烈的**拓扑耦合**：与 Talker 同进程时开启 CUDA Graph 带来 `+7.0% / +9.7%` 吞吐与 `-10.0% / -9.4%` 平均 chunk 间延迟下降，一旦隔离到独立进程，同一优化的收益立刻变为近似中性 `[B]`。

- **双方的工程分叉**：
  - **SGLang-Omni 强攻“同卡多副本密度”（Same-GPU Replication）**：提出由**同步粒度 × 瓶颈资源 × 常驻状态规模**三特征推导 7 种拓扑模式；对 Host-bound 且状态小的模型，启用 `--mps on --weight-share on`——利用 **CUDA MPS** 实现核函数并发重叠，利用 **CUDA IPC 权重共享**让 Leader 副本托管不可变权重显存并由 Follower 别名挂载（KV Cache、CUDA Graph、sampler 与请求缓冲维持副本私有），单卡 H200 3 副本将 Qwen3-TTS 1.7B 流式吞吐推至单实例 **`1.60×`**（`c=96`），CosyVoice3 非流式吞吐推至 **`2.05×`**（`c=48` vs `c=16`）`[A][B]`。同时通过 `spawn_waves()` 与 `shutdown_waves()` 严格编排“先引擎建 KV → 再同卡辅助 Stage → 最后 `weight_share` Follower”的启动顺序与反向停机顺序 `[A]`。
  - **vLLM-Omni 强攻“无共享集合通信世界的 `StagePool` 水平扩容”**（详见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)、[第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)）：每个逻辑 Stage 独占一个 `StagePool`，池内多个 `EngineCore` 副本彻底隔离集合通信域（TP/DP/PP/EP 封于单副本内），通过 `stage_overrides` 灵活在 GPU 1/2 扩出 2×Talker + 2×Code2Wav；但 `2610.09307v1` Table 7 也极其诚实地揭示了**多阶段 Amdahl 瓶颈回迁陷阱**——在 3×H100 上把下游音频阶段扩为 `replica=2` 后，虽然 $C=8$ 下 RTF 从 `0.236` 改善至 `0.190`，但到了 $C=32$ 时 RTF 反而恶化至 **`0.732`**（劣于 2×H100 的 `0.630`），证明上游单卡 Thinker 准入与交接率先饱和 `[B]`。

---

#### 维度 3 · 控制面、编排与异构调度：事件驱动副本池 vs. 纯 IO 壳与五类调度器

**核心工程张力**：在多阶段、多分支、流式并发输出的请求图里，控制面既要保证绝对的状态机一致性（不泄漏、不串话、不死锁），又不能成为串行吞吐瓶颈。

- **vLLM-Omni 控制面（详见[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md)、[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）**：
  - `AsyncOmniEngine` 担任组合根，**`Orchestrator`** 在 2026-12 主干中已将**事件驱动循环**设为全面默认（PR `#8675`，`VLLM_OMNI_EVENT_DRIVEN_ORCH=0` 回退至 1 ms 轮询）`[A][B]`。
  - 针对全模态并发输出（如 Thinker 吐文本、Code2Wav 吐音频）引入 **`final-output stage set`（Modality-Set Completion）** 语义，并支持纯文本 **Shortcut 跳阶段**（Table 4 实测纯文本 E2EL 全程 `< 1 s`，零语音槽位开销）`[B]`。
  - 路由遵循严密 4 级亲和优先：`Session Sticky → Request Binding (_affinity) → Inherited Affinity (CFG) → LoadBalancer`（本地模式内置双 Talker 交替与共置 Code2Wav 动态分流启发式，参考音频用 `blake2b` 摘要引导缓存亲和；分布式模式经 `OmniCoordClientForHub` 支持 `Random`/`RoundRobin`/`LeastQueueLength`）`[A]`。
  - 前端 CPU 瓶颈可通过 `--api-server-count > 1` 水平扩展多 API 进程（当前拒绝含 Diffusion 的流水线），并在多 Stage-0 副本部署时自动切换上游 **`processor-only cache`** 杜绝跨副本多模态预处理缓存失配 `[A][B]`。
  - **高可用优势**：单副本进程失活（`EngineDeadError`）触发 `StagePool.evict_replica`，若池内尚有存活副本，**仅令绑定在故障副本上的请求失败**，不拖垮全服务 `[A]`。

- **SGLang-Omni 控制面（详见[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）**：
  - **`Coordinator`**（继承 `SessionGraphRunner`）负责 `max_in_flight` 准入、粘性 `replica_bindings`、全局单调 **`generation` 代数防串扰**（丢弃复用 `request_id` 的过期迟到包）、多终止 Stage 合并、Fail-fast 错误传播与 ZMQ `PUB/SUB` 全局 `AbortMessage` 广播 `[A][B]`。
  - 面对单事件循环服务全量流式输出的慢消费者风险，`Coordinator` 设置 `stream_delivery.max_total_backlog_bytes`（默认 `1 GiB`），超限时按 `reader_idle_since_s` **整条失败并清空读端最久空闲流**（`QueueFullError` → HTTP 503），源码明言拒绝按块丢弃以免破坏声码器音频流 `[A]`。
  - **`Stage`** 被刻意设计为**纯粹的 asyncio IO 壳**，对下仅通过 `IncomingMessage` / `OutgoingMessage` 队列对接专属后台线程 `scheduler-<stage>`，**不对 5 类 Scheduler 做任何分支判断**：`OmniScheduler`（复用 SGLang 调度/KV/Radix，禁上游 overlap，支持同步 DFlash/EAGLE3 4 项硬校验）、`SimpleScheduler`（无 KV 非 AR 阶段）、`SessionScheduler`（`SessionHooks` / `BatchedSessionHooks` + `gather_window_ms`）、`UMMController`（交替多阶段理解-生成-检视，支持 `UMMContext.shed()` 主动卸荷 HTTP 503 vs 超时 HTTP 500）与 `Code2WavScheduler`（三消息流式声码器）`[A][B]`。
  - 在异步并发 IO 保序上，接收端以 `(request_id, from_stage)` 为 lane key 维护 `receive_lane_tails` Future 链实现高并发拉取与严格 FIFO 交付；生产端 `drain_outbox_external()` 按 `_OUTBOX_DRAIN_BATCH_SIZE=64` 批量抽取并在 `await` 发送前强制冲刷挂起批包 `[A]`。
  - **容错取舍**：SGLang-Omni 明确声明逻辑 Process **不是故障恢复边界**；`MultiProcessPipelineRunner.monitor_children()` 每 5 s 巡检子进程与 MPS 健康状态，任意子进程异常退出均触发 `fail_runtime()` 级联失败全部在途请求并关停整管线 `[A][B]`。

---

#### 维度 4 · 数据面零拷贝传输与跨范式 KV：四层 D2D 零拷贝 vs. 七后端 D2H2D 与 `AR → DiT` Paged KV

**核心工程张力**：全模态中间产物既有数百字节的 codec 索引，也有数百 MB 的视频潜变量与 KV Cache。如何做到“控制面不搬大张量、跨进程不拷贝冗余字节、并发回收绝不触发 GPU UAF”？这一维度呈现**最明显的“双向互补代差”** `[A][B][D]`。

- **SGLang-Omni 领先一代的四层放置感知零拷贝数据面（详见[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)）**：
  - 不向用户暴露传输后端开关，由 **`CommRouter`** 依放置关系与动态载荷按严格优先级自动路由：
    1. **Tier 1 · 同进程 `LOCAL_OBJECT`**：经 `LocalStageDispatcher` 零序列化直传 Python 引用（Fan-out 时须通过 `is_isolated_projected_payload()` 校验容器隔离，张量叶节点只读共享）`[A]`；
    2. **Tier 2 · 同卡跨进程 Direct PyTorch CUDA IPC**：通过 `ForkingPickler` 导出 CUDA 存储句柄随 `DataReadyMessage` 直传（Payload 无大小上限，Stream 限纯 CUDA 张量且内联元数据 `<= 64 KiB`），**无需 `DataAckMessage`**；若遇到二次导出导入张量触发 `"received from another process"`，自动平滑回退至 Tier 3 `[A][B]`；
    3. **Tier 3 · 同节点 Relay 与小包内联**：
       - 跨卡 P2P 可达（自动探测 `can_device_access_peer`）或同卡回退走 **Pooled `CudaIpcRelay`**——默认 `1024 MiB`（`512 MiB × 2`）扁平 `uint8` 显存池，**`64 KiB`** 槽位粒度经 `ContiguousSlotAllocator` 连续分配（多槽仍属单逻辑传输 + 单逻辑 ACK）；在目标设备导入 `torch.cuda.Event(interprocess=True)` 防跨卡 hang；最核心的安全防线是 **`stranded_slots`**：一旦发送端取消或等待 ACK 超时/失败，宁可永久滞留槽位并标记 Relay 失败也不提前回收，彻底消灭接收端异步读显存引发的 GPU UAF 损坏 `[A]`。更支持 `register_kv_pool` + **`sgl_kernel.transfer_kv_per_layer_mla`** 按页索引表零中转直传分页 KV `[A]`；
       - 非本地小 CPU 流块（`<= 16 KiB` 且 metadata 无张量）按目标打入列式 ZMQ **`StreamChunkBatchMessage`**，免去 Relay 与 ACK `[A]`；
       - 纯 CPU 或无 P2P 回退走 **`ShmRelay`**，`torch.cat(chunks, out=torch.frombuffer(shm.buf))` 实现**单次拷贝直写** `[A]`；
    4. **Tier 4 · 跨节点 `MooncakeRelay`**：基于无 etcd 的 **`P2PHANDSHAKE`**（默认 `rdma`，预注册 `512 MiB × 2` 连续内存池消除逐请求 MR 注册），接收端执行单边 `TransferOpcode.Read` + `TransferNotify`，发送端每 `1 ms` 轮询通知释放 `CreditAllocator` 槽位（另已注册 `NixlRelay` 与 `NcclRelay`）`[A]`。
  - 全链路严格执行 **Control-before-wait** 顺序（先 `put_async` + `register_pending` → 再发 `DataReadyMessage` → 最后异步 `watch_pending` 等 ACK），根除信用制 RDMA 死锁；ZMQ 对 `>= zmq.COPY_THRESHOLD` 的音频字节自动启用 `send_multipart(..., copy=False)` 双帧零拷贝 `[A][B]`。

- **vLLM-Omni 的七后端 D2H2D 现状与跨范式 `AR → DiT` Paged KV 突破（详见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）**：
  - `OmniConnectorBase` 坚持“只传输、不路由、语义无关”（`put`/`get`/`cleanup`/`health`），由上层 `OmniRunnerDataPlane` 按 `{external_req_id}_{stage_id}_{chunk_id}` 编排 4 类强类型载荷（Hidden States/Embeddings、Codec Codes、Paged KV Blocks、DiT/VAE Latents）`[A][B]`。
  - 已落地 **7 种传输后端**：`SharedMemoryConnector`（单机默认）、`MooncakeStoreConnector`、`MooncakeTransferEngineConnector`（最快跨机 RDMA）、`MoriTransferEngineConnector`、`NixlConnector`（唯一覆盖 Intel XPU 的跨机后端）、`YuanrongConnector` 与 `YuanrongTransferEngineConnector`（Ascend NPU `memory_pool_device: "npu"`）`[A][B]`。
  - **关键短板**：官方 `feature/disaggregated_inference/` 坦诚确认，上述 7 种后端当前全部运行在 **D2H2D（Device → Host → Device）** 路径，直接 D2D（NCCL / UCX / CUDA IPC）仍在路线图中 `[B][U]`（在 2026-02 Table 1 的 Qwen2.5-Omni 实测中，SHM 耗时 `5.49 / 0.53 ms`、Mooncake `8.28 / 3.34 ms`，相对数十秒语音推理可接受，但在高并发大图/视频潜变量与高频微块下会放大 PCIe/Host 带宽压力 `[B][D]`）。
  - **独门杀手锏——跨范式 `AR → DiT` Paged KV Transfer**：`Omni KV Transfer Manager` 直接从已完成 AR Stage 的块表提取 KV blocks 并发布，下游 Diffusion Runner 拉取后注入 `past_key_values`；当目标模型（如 **HunyuanImage-3.0**）启用 Scheduler 托管的 **Diffusion Paged KV** 时，载荷直接落地至目标端预留的 paged blocks，无需黑盒连续内存转储；同时 Omni PD 分离保留跨交接的多模态伴随输出，AR Stage 内块命中亦可复用缓存的 hidden states 与多模态伴随张量 `[B]`。

---

#### 维度 5 · AR / Codec / CUDA Graph 策略与异构 KV 管理

**核心工程张力**：全模态语音解码单条请求就要执行数百次极短的前向（Talker + MTP/Fast AR + ConvNet 声码器），Python/PyTorch CPU dispatch 税往往远超 GPU 算力耗时；与此同时，Thinker、Talker、Fast AR/MTP 拥有完全不同的 KV Cache 生命周期与采样随机性约束 `[B][D]`。

- **SGLang-Omni 从模型本质抽离的抽象边界与 Dual-AR 单图融合（详见[第 01 章](./01_全模态模型解剖与计算特征.md)、[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)）**：
  - 维护者通过解剖 Fish Audio S2 Pro 与 Qwen3-Omni 明确了“**4 可统一 vs. 2 必须差异化**”边界：LLM Backbone、四阶段 Staging、Codebook/Vocoder 后处理回调与 Tensor Relay 必须统一；但 **Talker 实体（带独立 Paged KV 的完整服务）不可与 Fast AR（附着于主前向的帧内后处理）硬合同一 Runner**，且三类 KV 必须区别治理——Thinker（`Paged + RadixCache`）、Talker（输入是经 `ResizeMLP` 投影的连续向量，**无法直接用 token-ID RadixCache**，仅 `Paged`，若复用意图前缀需按 speaker/style 定制键）、Fast AR/MTP（长度恒定如 `11`，**预分配 Static KV 每帧 `.zero_()` 清零**）`[B]`。
  - 在 Fish Audio S2 Pro 上（PR `#153`），针对 Slow AR 图外跑 9 步 μs 级 Fast AR 形成瓶颈的问题，SGLang-Omni 未采用双图切换，而是以 **Deferred Graph Capture + Persistent Buffers + In-place Ops + Greedy `torch.argmax`**（消除 `torch.multinomial` 引发的 Host-Device Sync）将 `Slow AR + Constrained Sampling + Fast AR 9 步` 统一录进**单个 CUDA Graph**（多 batch size 共享 `global_graph_memory_pool`，显存锁定仅等于最大 batch high-water mark），把 Speech Codec LLM Backbone 稳态吞吐（不含 Vocoder）从 Eager **`55.6 tok/s`** 推升至单图 **`88 tok/s`（`1.58×`）**、叠加全模型 `torch.compile` 后达 **`126 tok/s`（`2.27×`）** `[A][B]`。

- **vLLM-Omni 按阶段差异化录图、MRv2 转正与 68× 气泡压缩（详见[第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)）**：
  - 针对 Qwen3-Omni Talker 是三阶段中**唯一随机采样阶段**（`temperature=0.9, top_k=50, repetition_penalty=1.05`，无法简单退化为 Greedy）且存在外层 AR + 内层 5L Code Predictor + 非 AR ConvNet 声码器的复合结构，采取**三阶段差异化挂载** `[A][B]`：
    - Thinker：标准外层 `CUDAGraphWrapper`；
    - Talker：外层 `CUDAGraphWrapper` + 内层 5L Predictor 使用 **`torch.compile(dynamic=False, epilogue_fusion=False)`**（CUDA 默认 `use_cuda_graphs=False` 避免内外图冲突，`epilogue_fusion=False` 与强制 `fp32` RMSNorm/RoPE 守住音频质量），并在 `pipeline.py` 声明 `recompute_preemption="fail"`（因 residual layers 1..7 与 `last_talker_hidden` 无法从 layer-0 token ID 重建），靠 `OmniARScheduler` 的 `reserved_blocks` 准入预留防抢占崩坏；
    - Code2Wav：自定义 **`CUDAGraphDecoderWrapper`**，加载期按 Connector 块桶（含首块 `initial_codec_chunk_frames=4` 小桶）录图，捕获前调用 `precompute_snake_caches()` 移出 SnakeBeta 缓存。
  - 2026-12 主干已将 **MRv2 全面转正并移除 V1 Runner**，配合 `OmniAsyncOutput` + `NativeOutputWorker` 在环形槽上异步完成 D2H 拷贝与 Connector 发布，将连续 Talker 解码步间 GPU 气泡从 **`~2.8 ms` 压缩至 `~41 µs`（`~68×`）**；叠加 6 项热路径清理（$O(1)$ 步间 `embed.decode`、`uni` executor、重写 SDPA+GQA Code Predictor、GPU 常驻 `model_intermediate_buffer`）将长上下文单请求 E2EL 从 `21.28 s` 压降至 **`7.37 s`（`-65.4%`）** `[A][B]`。

---

#### 维度 6 · Diffusion 批调度、MixFusion 与 Sequence Parallel

**核心工程张力**：图像与视频扩散模型是“超长二维/三维 token 序列 × 几十步迭代去噪 × 多变输入分辨率”的计算密集型任务，既面临静态分辨率批处理的 FIFO 队头阻塞，又面临超长视频注意力单卡 OOM 与延迟过高 `[B]`。

- **vLLM-Omni 的完整 Diffusion 工程帝国（详见[第 05–07 章](./05_Diffusion_Runtime与Continuous_Batching.md)）**：
  1. **严格解耦的 Runtime 与 Continuous Batching**：以 `DiffusionSchedulerOutput` 隔离策略与执行（`DIFF-RUNTIME-INV-001~005`），由 `step_execution × max_num_seqs` 派生统一四象限模式。Request-mode 支持 `mp` 两阶段异步 D2H/SHM（HunyuanImage-3.0 TP4 `768²` QPS `+1.95%`）；Step-mode 基于 4 方法状态机合约（`prepare_encode` / `denoise_step` / `step_scheduler` / `post_decode`）执行 7 步 Tick 动态插队，允许不同总步数与当前 `step_index` 混批，在 1×H100 Qwen-Image `512²`/20-step 上实现 $C=1 \to 8$ 吞吐 **`1.98×`**（`0.412 → 0.816 req/s`）而峰值显存几乎零增长（`55,147 → 55,152 MiB`）`[A][B]`。
  2. **MixFusion 混合分辨率 GCD 分块（PR `#6711`/`#11865`）**：利用 DiT 中 token-wise 算子可跨图共享大 GEMM 而 Joint Attention 须样本内隔离的二元特性，对各图 token 数取 $\gcd$ 零填充堆叠为规则 `[N_chunks, chunk_size, D]` 张量（省去 `20%` padding 算力），以 `fits_chunk_budget`（默认 `min_chunk_tokens=256`, `max_chunks=128`）自动拦截互质分辨率（如 `1328²` = `6889` tok 令 GCD 崩至 `1`），复用 `image_rope_prepare` 保留真实逐图 2D RoPE，并在 `Attention.forward` 按底层能力分流至 Varlen `cu_seqlens`（CUDA）、masked fixed-length 分桶（Ascend 910B1）或精确等长分组。实测 H200 混合 4 图单步耗时降 **`13.7%`**（kernel 启动 `-59%`、submission gap `155.6 → 4.5 ms`），HTTP 吞吐增 **`+5.9%–6.6%`**，12 请求中位等待由 **`14.33 s` 骤降至 `0.63 s`**，Ascend 910B1 单步降 **`5.8%`**（同长快路径 PR `#11865` 消减冗余 `-21.5%`）`[A][B]`。
  3. **四类正交 Sequence Parallel 与硬件级通信重叠**：通过非侵入式 `_sp_plan` 钩子支持 Strict Ulysses（含 `VLLM_OMNI_PACKED_QKV=1` 与突破整除限制的 UAA）、Ring Attention（`try_fused_ring_merge`）、Hybrid USP 与面向稀疏全局索引的 2D `Ulysses × AllGather-KV`（$\text{sp\_size}=U \times R \times A$），带来 **`1.5×–3.6×`** 加速（4×H100 Qwen-Image `1536²` `Ulysses2+CFG2` `2.87×`，叠加 Cache-DiT `4.54×`）。在 CUDA 上更深入至零 SM 抢占的 **`CEOverlapUlysses`**（`cudaMemcpy2DAsync` + `cuStreamWriteValue32`/`WaitValue32`）与 **`VLLM_OMNI_RING_CE_TRANSPORT=1`** NVLink 双缓冲 DMA `[A][B]`。
  4. **AR–Diffusion 单实例会话 KV**：为长时世界模型（DreamZero-DROID）内置基于 vLLM block manager 的 runner-local paged KV pool，跨分块 rollout 持久化会话注意力 `[B]`。

- **SGLang-Omni 的明确边界**：SGLang-Omni 当前版本将全部火力集中在 AR Omni、TTS、ASR、全双工交互以及通过 **`UMMController`** 支持多阶段交替理解-生成-检视工作流（`orchestrator ↔ reasoner/generator → output`），不把大型多卡 DiT 序列并行、混合分辨率步级去噪或视频扩散缓存作为主赛道 `[A][B]`。

---

#### 维度 7 · 全双工与持久化会话运行时

**核心工程张力**：在“边听边说、随时打断、夹杂附和与背景人声”的实时交互中，传统单次 `generate()` 请求模型彻底失效——打断穿透不了在途队列、历史提交分不清“生成了”与“用户听到了”、进度反馈边会制造有界图死锁 `[B]`。

- **SGLang-Omni 完整闭环的 `Graph → Persistent Session → SPG` 三层交互运行时（详见[第 11 章](./11_Full-Duplex全双工交互式运行时.md)）**：
  - 在 SPG 之上叠加编排层 `Graph` 与跨轮次生命周期层 `Persistent Session`，以单一 **`/v1/realtime`** 接口统一承载三类路线：**Native Full-Duplex**（MiniCPM-o 4.5、Nemotron VoiceChat 11B、PersonaPlex 7B）、**Turn-Based Multimodal**（Qwen3-Omni + 外部 VAD/Smart Turn）与 **Cascaded**（`Qwen3-ASR-1.7B → Qwen3/Qwen3.8-27B → Qwen3-TTS + Qwen3-ForcedAligner-0.6B` + 可插拔 Smart Turn v3）`[B]`。
  - 完整攻克五项生产硬骨头：① 全链路绑定 **`response_id`** 使 `cancel(response_id)` 穿透在途任务而不误杀新回复；② 严格区分生成/送达/真实播放（空缓冲静音不计入），级联侧建立 **3 级播放感知历史提交**（`Qwen3-ForcedAligner-0.6B` 词级对齐 → 残句 ASR 口语单位匹配如 `"3" ≡ "three"` → 服务端送达/整句边界回退）；③ 对进度反馈边赋予 **`drop-oldest`** 语义破除有界有环图死锁；④ 解耦模型时间与播放时间（Native 追赶基线须对齐 `1 s` 自然块防语速畸变，Cascaded 原速播放 + 服务端限速领先约 `1 s`）；⑤ 可朗读文本规范化剥离 Emoji/Markdown/URL 并保留原文偏移 `[B]`。
  - 在单卡 H200 Full-Duplex-Bench 实证中，量化揭示了三路线无绝对全胜者的深层权衡（Native 重叠恰当率 `85.6%` 但停止 `1.61 s`、容量 `8`；Turn-Based UTMOS `4.47`/声线 `83.6` 但误中断 `0%`、容量 `2`；Cascaded 依据分 `87.2%`、停止 `0.17 s`、漏读 `0.4%`、容量 `≥16` 未饱和但声线 `67.9`）`[B][C]`。

- **vLLM-Omni 的广谱 Session-Oriented Control（详见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）**：
  - 选择在同一 `Orchestrator` 上扩展 Session 控制层，核心架构亮点是**显式状态所有权切分**——注意力 Paged KV 留在 `Engine KV Pool`，非 KV 世界模型状态（latent rings、feature buffers）归口 **`Typed Session-State Layer`**（含字节统计、显存紧张时 host offload 与 `allocate/commit/view/reset/evict`），并以 **`Epoch / Turn Fences`** 丢弃旧轮次迟到片段 `[B]`。
  - 覆盖面更广：同时服务 `/v1/realtime?duplex=1`（3-Tier Codec）、`/v1/duplex`、Streaming Video 中途编辑与 **OpenPI 机器人控制环**（msgpack WebSocket）。但官方报告坦诚标注 `/v1/duplex` 仍为 experimental，且 `2610.09307v1` Table 14 对 MiniCPM-o 4.5 仅测试了流式健康度（`C=8` WER `1.6%`），尚未覆盖打断（barge-in）或播放感知历史对齐协议评测 `[B][U]`。

---

#### 维度 8 · 异构硬件与 Ascend / ROCm / XPU 生态

**核心工程张力**：离开 NVIDIA CUDA 单一温室后，图捕获安全性、集体通信异步语义、对称内存机制、Attention 变长能力乃至进程关停时间都会发生剧烈分化 `[A][B]`。

- **vLLM-Omni 的行业最广多硬件工程栈（详见[第 07 章](./07_Diffusion_Sequence_Parallel与异构硬件实现.md)）**：
  - 通过启动期探测的 **`OmniPlatform`** 插件抽象，使控制面、Stage 与 Connector 契约保持设备无关（甚至支持同一流水线不同 Stage 混布异构芯片），已完整覆盖 **CUDA / ROCm / MUSA / Ascend NPU / Intel XPU** 五大平台 `[A][B]`。
  - 其对 **Ascend NPU** 的工程投入已深至底层运行时毛细血管：
    - Qwen3-Omni 三阶段切 `cudagraph_mode: PIECEWISE`（规避 `code_predictor` `MaskedSelect` 不满足 FULL 图安全）；
    - 对称内存 Ulysses 以纯 Python + **Triton-Ascend + NPUSHMEM (`cann-shmem`)** 构建 `NPUUlyssesSymmetricMemory`（明确校验 eager + strict + WORLD 单 HCCS 域约束）；
    - 头分块重叠因 Ascend 无 Copy Engine 与 Stream Memory Ops，改以 `NPUOverlapUlysses` 在独立 `torch.npu.Stream` 发起异步 HCCL `all_to_all_single(async_op=True)`，并精确处理**双向非对称同步**（计算流→侧流用 `NPU Event`，侧流→计算流因流事件不观测异步 HCCL 而必须调 **`Work.wait()`**）；
    - 针对单 HCCS 域每次 HCCL `~0.2 ms` 固定开销，设定单 peer 单张量 **`< 3 MiB`** 自动跳过均分重叠，并独家支持异构分块如 **`[2, 10, 2]`**；在 **Ascend A5** 上强制校验 `hccl_expansion_mode=3` (AIV) 与 Ulysses 重叠互斥（开重叠须选 `2` AICPU）；
    - 连接器层提供 `YuanrongTransferEngineConnector`（`memory_pool_device: "npu"`），MixFusion 自动路由至 masked fixed-length 图长分桶，`mp` 关停宽限期从 15 s 延长至 **`60 s`**（外层 Stage Client 等 **`80 s`**），量化工厂扩展 **MXFP8 / MXFP4 / msModelSlim** `[A][B]`。
  - 同时对 **ROCm**（Stage 2 Code2Wav 强制 `enforce_eager: true` 避 MIOpen `conv_transpose1d`、实验性 Triton 融合 QKV Pack `VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`）与 **Intel XPU**（`xccl`/`ccl` + `NixlConnector`）均有明确平台增量适配 `[A][B]`。

- **SGLang-Omni 的 CUDA 深度聚焦**：
  - 以 **NVIDIA CUDA（尤其是 Hopper/H200）** 为核心战场，深度耦合 CUDA MPS、PyTorch CUDA IPC、interprocess CUDA Event 与 `sgl_kernel.transfer_kv_per_layer_mla`。源码核验显示跨节点 `MooncakeRelay` 在非 CUDA-alike GPU 平台仍直接抛出 `NotImplementedError`，目前不具备与 vLLM-Omni 对等的国产 NPU / XPU / ROCm 全栈支持 `[A][U]`。

---

#### 维度 9 · RL 后训练协同、模型版图与生态广度

- **vLLM-Omni（生态广度与训推一体之王）**：
  - 覆盖 **6 大工作负载族共 79 条模型线**（AR Omni 8、Full-Duplex 2 原生+1 复用、TTS/Audio 24、Image DiT/Hybrid 24、Video DiT 14、World Models 4、VLA 3）与 **7 大服务表面**（含 OpenPI msgpack WS）`[B]`；
  - 内置统一量化工厂（FP8/INT8、ModelOpt FP8/NVFP4、GGUF、AutoRound、SVDQuant W4A4、bitsandbytes、MXFP8/MXFP4），遵循“默认仅量化 DiT 主体或 AR Thinker，声码器/VAE/编码器保持高精度”的克制作用域 `[B]`；
  - 深度接入 **VeRL-Omni** 多模态强化学习训推闭环（FlowGRPO / Omni-PPO / DPO），不侵入训练循环而是暴露窄控制面：异步生成 API、Collective RPC、Worker Extensions、Diffusion LoRA 热插拔、**Level-1 Sleep/Wake**，以及免销毁引擎原地切换至 logprob 流水线的 **Custom Pipeline Re-initialization**；ComfyUI 定位为调用 OpenAI 端点的薄外部客户端 `[B]`。

- **SGLang-Omni（垂直语音/多模态敏捷生态与 UMM 编排）**：
  - 聚焦核心语音与全模态明星模型（18 个 TTS/ASR/Omni 模型在 H200 上实现单实例 `18/18` 全胜），依托 SGLang 社区极速迭代能力快速吃透同步投机解码（DFlash / EAGLE3）与模型专属优化（Dual-AR 单 CUDA Graph）`[A][B][C]`；
  - 独有 **`UMMController`** 支持动态多轮交替理解-生成-检视（并行多 phase 派发 + 乱序按序发布 + 主动 `shed()` HTTP 503 保护）`[A][B]`；
  - 独有 **`http_routes` Unix Socket 透传**机制，允许自带原生 HTTP API 的独立引擎作为单实例 Stage 挂载进 Omni 主进程而不发生 Python 依赖污染 `[A][B]`。

---

#### 维度 10 · 核心工程权衡与技术债透明审计

没有任何全模态推理系统是“零代价完美解”。以下逐一盘点两大框架在 2026 年末仍客观存在的**硬边界与技术债**，供上线前风险评审直查 `[A][B][D]`：

| 归属框架 | 现存技术债 / 硬约束 | 源码或一手文档出处 | 工程规避手段 |
| :--- | :--- | :--- | :--- |
| **vLLM-Omni** | 全部 7 种 `OmniConnector` 仍走 **D2H2D**（直连 D2D 尚在路线图） | `feature/disaggregated_inference/` `[B][U]` | 单机高频微块尽量共置融合（如单卡 Qwen3-TTS）或开启 `async_omni_output` + $O(1)$ `embed.decode` 掩盖 D2H 气泡 |
| **vLLM-Omni** | Step-mode Diffusion CB 暂不支持 **Diffusion Cache** 与 **`mp` 异步 D2H**；MixFusion 仅限 **Qwen-Image** 且与 `SP > 1`/CFG 并行/Paged Diffusion KV 互斥 | `diffusion_continuous_batching/`, `2026-12-07-mixfusion` `[B]` | 低并发追求极致单图延迟走 `Request Mode + SP + Cache-DiT`；高并发混合分辨率文生图走 `MixFusion` |
| **vLLM-Omni** | Graph Capture 同时禁用 CUDA 与 NPU 两种 Ulysses 重叠；`--api-server-count > 1` 拒绝含 Diffusion 流水线；`mp` 异步输出中途 abort 记账回收跟踪中（`#6253/#6439/#6580`） | `sequence_parallel/`, `diffusion_runtime/` `[A][B]` | 扩散高并发前端在外层用 Nginx/Envoy 代理多独立实例；上线前对长尾取消做压测监控 `/dev/shm` |
| **vLLM-Omni** | Talker `recompute_preemption="fail"` 不可抢占重放；深层 Sleep demapping 语义尚不完整 | `qwen3_omni/pipeline.py`, `2610.09307v1 §3.2` `[A][B]` | 调优 `reserved_blocks` 与并发准入防抢占；RL 训推共存优先用稳定验证的 **Level-1 Sleep/Wake** |
| **SGLang-Omni** | 逻辑 Process **无单进程故障隔离**（任一子进程死亡由 `monitor_children()` 触发 `fail_runtime()` 级联关闭整管线） | `process_topology.html`, `mp_runner.py` `[A][B]` | 必须在 Kubernetes / L7 网关层部署多独立 Pod 实例与秒级 `/health` 摘除 |
| **SGLang-Omni** | 同卡 `weight_share=on` 强约束：单 SGLang 引擎、`tp=pp=1`、固定 `max_total_tokens` 且须在模型 allowlist | `process_topology.html` `[A][B]` | 大模型或需动态 KV 伸缩时退回跨卡副本或关闭 `weight_share` |
| **SGLang-Omni** | Pooled `CudaIpcRelay` 超时/取消触发 **`stranded_slots`** 保守不回收并标 `failed_error` 阻止后续分配；TP Stage 为避 NCCL 死锁不中途跳过已扇出工作 | `relay/cuda_ipc.py`, `stage/runtime.py` `[A]` | 监控 `ack_timeout_s` 与槽位耗尽告警，一旦 Relay 标失败立刻走实例重启自愈 |
| **SGLang-Omni** | EAGLE3 同步投机解码在 rewind/history cut 后，边界前位保留旧后继 token 可能降低该处接受率；跨机 Mooncake 不支持非 CUDA-alike GPU | `pipeline.html`, `comm/router.py` `[A][B]` | 高频打断会话评估 DFlash vs EAGLE3 接受率收益；非 NVIDIA 硬件勿选 SGLang-Omni |

---

## 3. 演进时间线、文档-源码漂移与 Benchmark 口径严格审计

在 2026 年这样一周数个核心 PR 合入的高速迭代周期里，**把 2 月的论文、10 月的报告和 12 月的主干代码混为一谈，是 AI Infra 架构评审中最致命的低级错误**。本节对全部 14 份一手资料与上游 `main` 源码做一次彻底的版本考古与口径审计 `[A][B]`。

### 3.1 vLLM-Omni 2026 三级架构跃迁与 `ee8fdab1d` 缺陷透明审计

```mermaid
flowchart LR
    S1["2026-02\narXiv:2602.02204v1\nvLLM 0.12.0\nstage_args 配置\n单 Stage 单引擎"] --> S2["2026-07\nQwen3-Omni 博客\n6 层递进优化栈\n差异 CUDA Graph\nAsync Chunk & Output"]
    S2 --> S3["2026-10\narXiv:2610.09307v1\ncommit ee8fdab1d\n3 层配置 + 79 模型线\nMRv2 opt-in (含3项缺陷)"]
    S3 --> S4["2026-12\n最新文档与 MixFusion\n废除 stage_args 升级 5 层解析\nMRv2 默认并移除 V1 Runner\n事件驱动 Orchestrator 默认"]
```

回顾这条演进曲线，工程师在查阅 vLLM-Omni 历史资料时必须守住三条版本分界线 `[A][B]`：

1. **配置与控制面分界**：2026-02 原始论文依赖 `stage_args` 与手写 `PreProcess/Forward/Transfer Fn`；2026-10 技术报告演进为 3 层组合（`Pipeline Registry + Deploy Overlay + Parallel Strategy`），事件驱动 Orchestrator 仅在两阶段 Qwen3-TTS 默认开启；而 **2026-12 最新主干已彻底删除 `stage_args`**，升级为 5 层 `resolve_omni_config()`，并将事件驱动 Orchestrator 全面设为默认（PR `#8675`）`[A][B]`。
2. **执行器分界（V1 → MRv2）**：2026-10 报告（commit `ee8fdab1d`）阶段支持同一流水线 per-stage 混排 V1 与实验性 MRv2（仅 CUDA 上 Qwen3-TTS 默认 MRv2）；至 **2026-12 最新架构文档，MRv2 已全面转正，历史 V1 后台构建器及 GPU/NPU/XPU V1 Runner 均已从主干移除** `[A][B]`。
3. **`ee8fdab1d` 三项 MRv2 历史缺陷透明审计（升级回归门禁清单）**：在 2026-12 MRv2-only 主干上线前，运维团队必须在自有音频集上强制执行 **“EOS 停机完整性 + Whisper WER + 长压测零退进程”** 三项门禁 `[B][D]`。

<details class="ch02-note">
<summary>核对 <code>ee8fdab1d</code> 上暴露的三项 MRv2 历史 Caveat 详情（另见第 02 章 §3.3）</summary>

- **Caveat 1（跨模型状态属性泄露）**：在 `ee8fdab1d` 上，Qwen3-Omni 的 MRv2 profile（PR `#8223`）默认直接启动失败——共享的 MRv2 model-state 代码无保护地读取了一个仅 fused Qwen3-TTS talker 才定义的 streaming-decoder 属性；论文 Table 3/4 的 MRv2 成绩（$C=32$ 降 TTFP `53.0%`、RTF `2.00×`）是在附加了针对该属性的 **1-line guard** 后测得 `[B]`。
- **Caveat 2（纯文本高并发进程退出）**：在 1×H200 Text-Only 路由评测（Table 5）中，MRv2 在 $C=32$ 下不仅比默认 V1 更慢（TTFT `~1.0 s` / E2EL `~16.5 s` vs V1 `860.1 ms` / `13.73 s`），而且在两次独立运行的第三次 $C=32$ 重复中 Thinker 意外退出导致 **`32/128` 请求失败** `[B]`。
- **Caveat 3（语音停机失效致 WER 暴涨）**：在 MiniCPM-o 4.5 评测（Table 14）中，opt-in turn-mode MRv2 profile（PR `#8222`）虽在 $C=8$ 下跑出 `5.49 req/s`（TTFP `658 ms`），却在 **`13%` 的输出样本中无法可靠停止**（目标句后继续追加无关语音），导致 Whisper **WER 从 V1 默认的 `1.6%` 飙升至 `12.9%`**（原生 chat template 为 `11.0%`），论文因此拒绝将其计入正式对比表 `[B]`。

</details>

---

### 3.2 SGLang-Omni `main` 分支领先 HTML 文档的三处源码漂移

对 SGLang-Omni 官方开发者文档（`main.html`、`pipeline.html`、`communication.html`）与上游 `sgl-project/sglang-omni` `main` 分支 20+ 核心源码文件逐行核验后，汇总以下三处正向演进漂移（代码实现已比静态 HTML 文档更先进；逐文件源码上下文另见 [第 09 章 §7](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）`[A][B]`：

| 漂移点 | 官方 HTML 文档旧描述 | 上游 `main` 分支最新源码实况 | 架构与性能影响 |
| :--- | :--- | :--- | :--- |
| **1. `DataRef.header` 编码** | `communication.html` 称去除张量后的 `StagePayload` 序列化头采用 **base64 编码字符串** | `sglang_omni/comm/data_ref.py` 已演进为直接存放原生二进制 **`bytes`**（经 MessagePack `use_bin_type=True` 直传），同时保留对旧发送端 base64 `str` 的向下兼容解码 `[A]` | 省去 ~33% 的 base64 体积膨胀与 CPU 编解码开销，降低 ZMQ 控制面序列化延迟 `[D]` |
| **2. 小 CPU 流块内联形态** | `communication.html` 称 `<= 16 KiB` 小 CPU 流块作为内联信封随单条 `DataReadyMessage` 传递 | `sglang_omni/pipeline/stage/runtime.py` 在 `drain_outbox_external()` / `route_stream_run()` 中将其进一步升级为跨请求按目标聚包的列式 **`StreamChunkBatchMessage`**（`BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 * 1024`，含 `request_ids`/`chunk_ids`/`dtypes`/`shapes`/`tensor_bytes`/`pickled_metadata`）`[A]` | 在单轮最多 64 条 outbox 排空内将多次 ZMQ `send` 合并为单包，大幅削减高并发小音频块系统调用 `[D]` |
| **3. `OutgoingMessage.type` 枚举** | `pipeline.html` 仅展示 `result` / `stream` / `error` 三种核心业务消息类型 | `sglang_omni/pipeline/stage/runtime.py` 源码已扩展出 **`admitted`**、**`kv_transfer`**（配合 `CudaIpcRelay.put_kv_pages` / `sgl_kernel.transfer_kv_per_layer_mla` 分页 KV 直传）与 **`wakeup`** 三类内部控制消息 `[A]` | 支撑异步准入登记、零中转分页 KV 传输与调度器事件唤醒排空，属于通信与调度深化的关键基础设施 `[D]` |

---

### 3.3 跨来源模型参数口径差异与失效引用清单

在对 14 份一手资料交叉核验时，发现两处关于 Qwen3-Omni 模型结构细节的跨源差异、一处倍数概括口径注记与一处次级参考链接失效，特此透明归档以避免后续引用错误 `[A][B][U]`：

1. **Qwen3-Omni Thinker 层数与 RVQ 码本深度差异**：
   - 在 SGLang-Omni 维护者长文 `Awesome-ML-SYS-Tutorial/transformers/omni/readme.md` **内部**存在前后不一致：前半段架构 Mermaid 图标注 Thinker 为 **`28 层`** MoE Transformer（128 experts, top-8 routing）、Code Predictor 自回归预测 `layers 1–15` 构成 **`16 层` RVQ**；而后半段正文（“五个组件”与“完整推理流程”节）写明 Thinker 为 **`48 层`**（`hidden_size=2048`，从第 24 层取 hidden states），称补全模块为 5 层 `80M` MTP `[B]`。
   - 而在 vLLM-Omni 的 2026-07 Qwen3-Omni 博客与上游源码 `vllm_omni/model_executor/models/qwen3_omni/pipeline.py` 中，Talker 明确记录输出 **`8 层` RVQ**（Codebook 0 + Residual Layers 1..7，配 5 层 MTP Code Predictor，`stop_token_ids=[2150]`）`[A][B]`。
   - **审计铁律**：在任何容量规划、显存账本或内核形状配置中，**绝不以博客示意图替代目标权重仓库的 `config.json`** `[D]`。
2. **Qwen3-TTS Custom 优化倍数的正文概括 vs. 实测表**：`2610.09307v1` §4.2.2 文字将 Qwen3-TTS 单卡融合收益概括为 `1.2–2.2×`，而同文 Table 8 在 $C=64$ 下的实测吞吐为 `234.6 → 612.1 audio s/s`，精确倍率为 **`2.61×`**（$C=1/8/16$ 分别为 `1.31×/1.38×/1.45×`）`[B]`。
3. **次级参考链接 `HTTP 404` 核验记录**：vLLM 2026-07 博客文末 References 指向 `https://github.com/vllm-project/vllm-omni/blob/main/tests/dfx/perf/tests/test_qwen3_omni_multi_replicas.json` 的链接已返回 **`HTTP 404 Not Found`** `[U]`（大概率在后续 DFX 测试重构中重命名/迁移）。该链接失效不影响博客正文与 Figs 7–9 官方 SVG 原图中直接核验提取的全部 60 个受控实测点 `[B]`。
4. **匿名竞品与不可核验项**：SGLang-Omni 2026-10-13 博客将 3 个开源竞品匿名化为 `OSS 1/2/3`（每个模型打乱顺序与配色）且未披露具体版本与配置细节 `[B][C][U]`，因此不可将 `OSS 1/2/3` 简单等同于特定 commit 的 vLLM-Omni。

---

### 3.4 为什么严禁跨框架 Benchmark 裸比 + Apples-to-Apples 公平评测框架设计

把两家官方报告中的 Qwen3-Omni 数据摆在同一张审计表下，跨表裸比的荒谬性立刻一目了然 `[B][C]`：

| 评测套件来源 | 硬件与拓扑 | 负载数据集与序列长度 | 并发度 | 关键流式/吞吐指标口径 | 为什么不能直接做除法比较？ |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **SGLang-Omni SPG 博客**<br>*(2026-10-13)* | **1× H200 (141 GB)**<br>默认单实例（MPS 关） | Qwen3-Omni **256 条子集**，`max_tokens = 256` | `c=16` | `14.4 req/s`、流式 **p95 TTFA `0.41 s`**（对比匿名 OSS `10.9 req/s`, `0.50 s`） | 短输出上限（≤256 tok）、单卡默认单实例、报 **p95 TTFA**、3 轮均值且剔除 WER > 50% runaway |
| **vLLM-Omni Qwen3-Omni 博客**<br>*(2026-07-01)* | **3× GPU**<br>1×Thinker + 2×Talker/Code2Wav | Seed-TTS EN（`10/160/320/640` prompts） | `c=1..64` | `c=16`: `3.60 req/s`, **Mean TTFP `280 ms`**, RTF `0.23`<br>`c=64`: `11.7 req/s`, `632 ms`, RTF `0.47` | 3 卡多副本拓扑、报 **Mean TTFP** 而非 p95 TTFA、未公布具体 GPU 型号且提示词长度与 256 子集不同 |
| **vLLM-Omni 技术报告 Table 3**<br>*(2026-10-07, `ee8fdab1d`)* | **2× H200**<br>V1 Default vs MRv2 (+1-line guard) | **Fixed-Len-2500 / 900**<br>（2500 输入 + 900 输出文本+音频） | `C=1..32` | `C=16` MRv2: **Mean TTFP `379.6 ms`**, E2EL `26.91 s`, RTF `0.147`<br>`C=32` MRv2: `500.4 ms`, `39.53 s`, RTF `0.212` | 长输入（2500 tok）+ 超长输出（900 文本 tok 对应数千音频帧），单请求工作量是 `max 256` 的数倍以上 |
| **vLLM-Omni 技术报告 Table 6/7**<br>*(2026-10-07, Nightly CI)* | **2× / 3× H100** | Fixed-Len-2500 / 900 | `C=1..32` | 2×H100 `C=32`: TTFT `507.8 ms`, E2EL `72.63 s`, RTF `0.630`；3×H100 `C=32` RTF `0.732` | H100 vs H200 显存容量与带宽代差（80 GB vs 141 GB），直接跨卡型对比严重失真 |
| **SGLang-Omni Full-Duplex 博客**<br>*(2026-10-20)* | **1× H200** | Full-Duplex-Bench v1.0/v1.5 + 128 会话容量扫频 | `1..16` | Qwen3-Omni Turn-Based 单卡实时容量 **`2`** 并发（p90 RTF `< 1`），Native MiniCPM-o **`8`**，Cascaded **`16`** | 评测的是实时双工对话会话 SLA（含外部 VAD/打断/持续监听），与离线批处理请求吞吐完全不同维度 |

#### 如何设计一套真正的 Apples-to-Apples 公平评测 Harness（7 条铁律）

若你的团队需要为生产选型自建双框架 AB 压测台，必须同时锁死以下 7 条工程契约 `[D]`：

1. **物理环境严格同台背靠背**：同一台服务器、同一组 GPU（开启持久化模式并锁定频率/功耗上限）、绑定完全一致的 CPU NUMA 核心与内存通道、`HF_HUB_OFFLINE=1` 离线本地 NVMe 加载权重，消除网络与冷缓存抖动。
2. **双轨配置对比（Default Track vs. Tuned Track）**：
   - *Track A（开箱默认单卡/同卡数基线）*：均以官方默认配方运行，不手写偏心参数；
   - *Track B（极限调优同成本基线）*：按**相同 GPU 数量**开放双方全部合法杀手锏（vLLM-Omni 开 MRv2 + `async_chunk` + `async_output` + 融合/副本调优；SGLang-Omni 开 SPG 融合 + `--mps on --weight-share on` 同卡多副本 + Dual-AR 单图/compile），最终按**每张 GPU 单位时间有效产出**（`audio s/s/GPU`、`req/s/GPU`、`img/s/GPU`）归一化比较。
3. **客户端唯一时钟口径**：禁止混用各框架内部日志计时。由独立、引擎中立的客户端（同一进程/同机回环）统一打点：
   - `TTFT`：HTTP 请求发出到收到首个非空文本 delta；
   - `TTFP / TTFA`：HTTP 请求发出到收到首个可解码有效 PCM 音频帧（须剔除仅含 `role="assistant"` 或空静音头部的伪首包）；
   - 同时报告 **p50 / p95 / p99** 与均值，**严禁只比均值掩盖长尾抖动**。
4. **双流量模式全覆盖**：同时执行**闭环并发扫频**（$C \in \{1, 8, 16, 32, 64\}$，测饱和吞吐与排队雪崩）与**开环泊松到达率压测**（Offered Rate $\lambda$ 扫频，真实模拟生产请求不等待上一条完成即到达的队头效应）。
5. **强制对齐输入/输出长度分布**：固定完全相同的提示词集合、固定 `max_tokens` 与音频时长分布，至少覆盖短句交互（Seed-TTS EN）、长上下文（如 `2500/900`）与混合模态（Text-Only shortcut + Audio/Image/Video 混流）三类典型分布。
6. **质量与稳定性一票否决门禁**：所有性能数据必须在同一轮采样的质量门禁通过后才生效——语音输出强制过 `whisper-large-v3` 测 **WER**、统计 **runaway 停机失败率**（如 WER > 50% 或超长尾截断）与说话人相似度/UTMOS；扩散输出强制核验 **PSNR / SSIM** 与同 seed 重复性；连续 3 轮全并发压测零进程退出、零 OOM、零 `/dev/shm` 或 `stranded_slots` 泄漏。
7. **透明公开全量可复现清单**：附带精确 commit SHA、启动命令、YAML/CLI 覆盖、CUDA/PyTorch/CANN 驱动版本及峰值显存（MiB），杜绝匿名黑盒对比。

---

## 4. 2027 下一代统一全模态运行时（Unified Omni Runtime）收敛预测

把 2026 年 vLLM-Omni 与 SGLang-Omni 两条并行高速演进的技术路线叠加在一起，我们几乎已经可以清晰勾勒出 **2027 年下一代统一全模态推理运行时**的终态架构——它不是两家谁消灭谁，而是各自最具第一性原理生命力的组件在五个关键接口上的深度合流 `[D]`：

```mermaid
flowchart TB
    subgraph L1["L1 · 统一协议与交互编排层 (Graph + Persistent Session)"]
        API["统一接入面\nOpenAI HTTP/SSE · /v1/realtime Full-Duplex · OpenPI WS · VeRL-Omni RL"]
        IG["Interactive Graph & Persistent Session\nresponse_id 穿透取消 · drop-oldest 反馈边\n3级播放感知提交 · Engine KV 与 Typed Session-State 分权"]
        API --> IG
    end

    subgraph L2["L2 · 自动拓扑编译器 (Auto-SPG + 5-Layer Config)"]
        PROF["在线特征画像器\n同步粒度 × GPU-Busy% × 常驻状态规模"]
        COMP["拓扑求解器 T=(G, pi, r, q, mu)\n自动决定：反馈融合 · 同卡 MPS+IPC 权重共享 · 跨卡 StagePool 配比"]
        PROF --> COMP
    end

    subgraph L3["L3 · 时间感知异构调度层 (Interaction-Timing-Aware Schedulers)"]
        S_AR["AR / Dual-AR Scheduler\nMRv2 全图 + 同步投机解码 + 异构 KV 池"]
        S_DIF["Unified Diffusion Scheduler\nStep CB + MixFusion 无 HOL + Cache + SP 正交组合"]
        S_RT["Deadline / Headroom 实时调度器\n对齐播放提前量与后台慢思考工具并发"]
    end

    subgraph L4["L4 · 统一四层零拷贝 D2D 数据面与跨范式 KV"]
        DP["Placement-Aware Zero-Copy Bus\nLOCAL_OBJECT → Direct IPC → 64KiB Pooled IPC/NPUSHMEM → 无 etcd RDMA"]
        KV["统一跨范式 Paged KV 交换协议\nOmni PD 多模态保真 + AR → DiT 直落 Diffusion Paged KV + 滑动窗口回收"]
        DP --- KV
    end

    subgraph L5["L5 · 多硬件零 SM 通信与统一执行内核 (OmniPlatform)"]
        HW1["NVIDIA CUDA / Hopper & Blackwell\nCopy-Engine 零 SM SP 重叠 · MPS + IPC · Dual-AR 单图"]
        HW2["Ascend NPU / ROCm / Intel XPU\nTriton-Ascend + NPUSHMEM · 异步 HCCL 侧流 · NIXL / Yuanrong TE"]
    end

    L1 --> L2 --> L3 --> L4 --> L5
```

1. **从“手调 YAML”到“自动 SPG 拓扑编译器”**：vLLM-Omni 的 5 层配置解耦提供了清晰的工程边界，SGLang-Omni 的 SPG 五元组与三特征提供了定量目标函数。下一代运行时将内置轻量 Profiler，实测各 Stage 的同步粒度、GPU-busy 占比与常驻状态体积，**自动求解融合边界、同卡 MPS+IPC 副本数与跨卡 `StagePool` 配比**，在并发爬升时自动识别并规避“局部扩容反打爆上游 Thinker”的 Amdahl 瓶颈迁移 `[D]`。
2. **D2D 零拷贝数据面与跨范式 Paged KV 的彻底合流**：vLLM-Omni 的 7 种 `OmniConnector` 必将补齐 Direct D2D（CUDA IPC / UCX / NVSHMEM / NPUSHMEM）以消灭 D2H2D 带宽税；同时 SGLang-Omni 的 4 层零拷贝平面（`64 KiB` 连续槽位、`stranded_slots` UAF 防线、`transfer_kv_per_layer_mla`）将与 vLLM-Omni 的 **`AR → DiT` Paged KV Transfer** 合流，使任意理解→生成边界都能直接交接分页 KV 块而不退化为文本转述或主机拷贝 `[D]`。
3. **Diffusion 批调度与优化栈的“正交解耦”**：2026 年 MixFusion 与 Step CB 已证明混合分辨率步级去噪的巨大收益，但仍受限于与 Diffusion Cache、SP、异步 D2H、Paged KV 的互斥以及 FIFO 队头阻塞。2027 年的核心攻坚将是用统一的张量布局计划与非 FIFO 准入调度解除这些互斥，让**高吞吐混批与低延迟并行/缓存可自由组合** `[D]`。
4. **交互时序感知（Interaction-Timing-Aware）内核调度**：全双工服务的核心 SLA 不再只是平均吞吐，而是“持续输入节拍 + 客户端播放提前量（playback headroom）+ 异步慢思考工具调用并发”下的全局截止期满足率。下一代调度器将把 `response_id` 取消、播放水位、跨模态滑动窗口内存清理直接纳入批调度优先级函数 `[B][D]`。
5. **多硬件融合内核与训推物理闭环**：CUDA 零 SM Copy-Engine 与 Ascend Triton-Ascend/NPUSHMEM/侧流 HCCL 的工程实践证明，跨硬件不能靠最低公分母抽象，而必须提供**能力驱动（Capability-Driven）的分发接口**（如 MixFusion 三路 Attention 路由）。在此底座之上，同一套 Omni Runtime 将同时支撑在线毫秒级具身 VLA/世界模型控制环与 VeRL-Omni 级多模态 RL 后训练 Rollout `[B][D]`。

---

> **下一站阅读导引**：掌握双框架十维差异与口径审计方法后，请直接翻开本书收官实战包——[附录 · 全模态推理系统工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md)，查阅八大生产选型决策树、六大排障调优 SOP、12 道量化架构推演题与 14 份一手资料及全书符号总目录。

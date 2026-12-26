# 第 02 章：vLLM-Omni 演进与 Stage Graph 范式

## 1. 用户同时要文字和语音，谁决定这次请求何时结束？

给 Qwen3-Omni 一段街景视频，问“前面是什么灯？请说出来”。假设文字已经显示“红灯”，声音却只播到“红”。如果服务此时把请求标成完成，最后一个字就可能丢了。**同一条请求有两个出口，还需要一个只产生中间结果的阶段。** 读下面的图时，先找哪个模块能看到三个阶段的状态，再找哪个模块真正拿到了音频码本。

```arch:vllm-runtime-5layer
```

### 1.1 一条请求里有两种“最后”

以下按固定快照的 Qwen3-Omni-30B-A3B-Instruct 普通单轮请求走读。输入一次交齐，阶段间启用 `async_chunk`，客户端请求 `text` 和 `audio`。用 `R` 代指[前端分配的内部请求 ID](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni.py#L397-L406)，它还会成为阶段间关联数据的标识。后面的顺序示例用于解释控制流，未做 GPU 计时。

打开 [pipeline.py 的三个阶段定义](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L42-L105)。Thinker（0）产生文本，也为 Talker（1）提供生成语音的条件。Talker 输出离散码本。Code2Wav（2）把码本还原为波形。只有 0 和 2 声明 `final_output=True`。因此 [AsyncOmni.generate](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni.py#L476-L497) 需要计算两个量。`[A]`

| 字段 | 这次的值 | 控制哪个决定 |
| :--- | :--- | :--- |
| [final_stage_id](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/utils.py#L205-L213) | `2` | 从后往前找匹配模态的出口，确定这次计算最远需要走到哪里 |
| [final_output_stage_ids](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/omni_base.py#L498-L507) | `[0, 2]` | 列出需要等到结束的所有输出阶段，编排器会转为集合 |

只改一个条件，让同一份模型仅返回文字。两个值会变成 `0` 和 `[0]`。编排器跳过下游预提交，数据面也可[根据终点信息跳过发块](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/worker/omni_data_plane.py#L203-L218)。这只省去本次请求的语音计算。若希望启动时就省掉语音权重，要看[检查点是否关闭音频输出](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L135-L154)。`[A]`

### 1.2 下游还没有输入，为什么先提交请求？

**先把接收者建好，等数据就绪再计算。** 这样 Talker 有机会在 Thinker 仍在写后半句时开始工作。代价是系统要记录已提交但还不能跑的请求，并在失败或取消时清理。沿着 `R` 可以看到四次职责交接。

1. **前端把目标交给引擎。** [AsyncOmni](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni.py#L529-L547) 调用 `add_request_async`。引擎把输入、分阶段采样参数和两个终点字段打包成 [StageSubmissionMessage](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/async_omni_engine.py#L454-L484)，再[等请求队列接受它](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/async_omni_engine.py#L945-L975)。此时接受的是一条命令，模型可以还没执行。
2. **编排器确定要启动哪些阶段。** `_handle_add_request` 在 [request_states 中记录 R](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L4680-L4704)，然后[先提交入口阶段](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L4750-L4771)。提交成功、开启分块且终点超过入口，才调用 `_prewarm_async_chunk_stages`。如果入口没有 `prompt_token_ids`，[只让这条请求失败](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L4001-L4028)，避免下游永远等不到输入。
3. **每个 StagePool 选择自己的执行副本。** 给下游的[占位请求](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L4139-L4183)沿用 `R`，以 `[0] * next_prompt_len` 占住输入长度，清空原始多模态数据，并设置上游发送端信息 `payload_sender_info`。这样不用为 Talker 和 Code2Wav 各复制一份视频。副本绑定及取消见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)。
4. **阶段内调度器决定何时能跑。** [OmniSchedulingCoordinator](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduling_coordinator.py#L469-L508) 在缺块时登记 `OmniChunkRecvHandle`，把 `R` 暂放到 `WAITING_FOR_CHUNK`。同批其他请求仍可参与调度。等本地收到就绪信号，或[需要处理末块、结束标记等情况](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduling_coordinator.py#L533-L548)，`R` 才有机会重新入选。占位的零不会被当成真实语音条件。`[A]`

**那句“红灯”到底从哪儿过去？** Thinker 发给客户端的文字和发给 Talker 的表示走不同路径。[Runner 数据面](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/worker/omni_data_plane.py#L992-L1021) 调用 `send_chunks`，由[模型适配函数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/model_runner/omni_connector_payload_transport.py#L2099-L2133)把一次前向的结果变成可交接的载荷。编排器[判断下一阶段已接收分块后跳过整包转发](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2806-L2814)，否则同一段输入可能被交付两次。第 03 章会拆开第一块和后续块的字段。`[A]`

### 1.3 音频已经生成，为什么还会等 Talker？

假设编排器按 **0、2、1** 的顺序收到三个结束事件。Talker 已将末块直接交给 Code2Wav，它自己的完成消息和统计数据却可能晚到。下面只看 [_route_output 中处理普通输出的分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2744-L2785)，省略中途已发送的数据块。`[A]`

| 刚收到的事件 | 已结束的输出阶段 | 已结束的全部阶段 | 对客户端的动作 |
| :--- | :--- | :--- | :--- |
| 0 文本完成 | `{0}` | `{0}` | 可交付文本，整条请求仍未结束 |
| 2 音频完成 | `{0, 2}` | `{0, 2}` | 出口齐了，先将终态消息存入 `pending_final_output` |
| 1 声学生成完成 | `{0, 2}` | `{0, 1, 2}` | [补发终态并清理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2859-L2866)，保留上游用量与停止原因 |

第一项判断能防止按文本结束过早截断音频。第二项判断只在这里讨论的分块传输、非续传输入等条件下生效，保护晚到的统计信息。若顺序换成 0、1、2，最后一次收到音频时两项条件都已满足，就不用暂存。输出处理器吞掉终止标记时还有[原始终态的补偿分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2622-L2651)。`[A]`

**为什么值得把三个阶段分开调度？** [原论文 `4.2](https://arxiv.org/html/2602.02204v1#S4.SS2) 中，视频任务平均输入 841.6 个 token，输出 150.9 个文本 token 和 545.4 个音频时间步。声学迭代数约为文本的 3.6 倍，波形重建又按块工作。分开后可以为三者选择不同的批大小和并发度。实际收益还受传输、排队和编译影响。`[B][D]`

<details class="ch02-note">
<summary>本章版本基线、系统坐标与 60 秒架构不变量速查卡</summary>

- **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
- **版本与资料基线**：
  - `[Priority S]` [2026-02 原始论文](https://arxiv.org/html/2602.02204v1)（基于 `vLLM 0.12.0`）
  - `[Priority S]` [2026-10 技术报告](https://arxiv.org/html/2610.09307v1)（34 页，按各表说明区分运行版本和启动补丁）
  - `[Priority S]` [2026-12 源码快照与架构说明](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/architecture_overview.md)（`cf03eb5b`）
- **证据分级约定**：`[A]` 官方源码/配置 · `[B]` 官方论文/报告/设计文档 · `[C]` Nightly CI 或第三方基准 · `[D]` 数学推导/工程推论 · `[U]` 未公开/演进中。
- **全栈坐标**：`L2 · vLLM-Omni 核心运行时与配置编排` · 上游 [01 全模态模型解剖](./01_全模态模型解剖与计算特征.md) → **本章** → 下游 [03 副本池与跨 Stage 传输](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) · [04 Qwen3-Omni 六层优化](./04_Qwen3-Omni多阶段推理六层优化复盘.md) · [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) · [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **实验边界**：MiniCPM-o 4.5 的实验性 MRv2 配置存在停止异常，Whisper WER 从 `1.6%` 增至 `12.9%`。见[技术报告表 14 及下文](https://arxiv.org/html/2610.09307v1#S5.T14)。`[B]`

**六条架构不变量清单（Module Invariants）**

1. **Stage 本质定义**：Stage 是拥有独立模型组件、执行策略（batching / attention / parallelism / quantization）、资源所有权与性能目标的**逻辑执行单元**，**不强制等同于一个独立 OS 进程** `[B]`（如 Cosmos3 MoT [Mixture-of-Transformers] 双塔共置单 Diffusion Stage，MiniMax-H3 可选单 Stage 共置或双 Stage 分离）。
2. **Entrypoint 边界（`ENTRY-INV-001/002`）**：Entrypoint 只做参数单次归一化、Stage-0 预处理、输出渲染与连接取消，**绝不实现跨 Stage 路由或生命周期策略**；`vllm_omni/protocol/` 严禁反向依赖 `engine/entrypoints/model_executor/worker/clients` `[A][B]`。
3. **Orchestrator 垄断路由（`ORCH-INV-001/002/100`）**：**仅 Orchestrator 拥有跨 Stage 路由权**，Stage Clients 与 Workers 严禁私自转发下游；请求一旦进入终态必须满足**终态单调性（Terminal Monotonicity）**，严禁再转发新工作 `[A][B]`。
4. **控制与数据分层**：Orchestrator 推进请求。引擎负责阶段内调度、KV 分配和去噪。普通载荷可以走 OmniConnector，原生分页 KV 另有专门的连接器契约。`[A][B]`
5. **配置所有权边界**：历史 `stage_args` 已彻底移除；`PipelineConfig` 是逻辑拓扑唯一真相源，`DeployConfig` 仅管放置/副本/连接器不得改图，per-stage 覆盖优先于全局值，本地 LLM 启动规划会提前构造 `VllmConfig`，详见第 4.1 节`[A][B]`。
6. **AR 运行时边界（`AR-INV-001/002/003`）**：保留上游 vLLM 调度与 KV 语义；多模态数据须经显式适配器（如 `SchedulingMetadataAdapter`）转换；Worker 与 Model Runner 严禁执行跨 Stage 路由 `[A][B]`。

</details>

<details class="ch02-note">
<summary>速查表 · vLLM-Omni 2026 三代演进（02 → 10 → 12）与核心 Serving 指标词表</summary>

**vLLM-Omni 2026 三代演进一页速查**

| 维度 | 第一代 · `2026-02` 原始论文 (`2602.02204v1`) `[B]` | 第二代 · `2026-10` 技术报告 (`2610.09307v1`, `ee8fdab1d`) `[B]` | 第三代 · `2026-12` 最新主干 (`architecture_overview`) `[A][B]` |
| :--- | :--- | :--- | :--- |
| **配置模型** | `stage_args` + 开发者手写 `PreProcess/Forward/Transfer Fn` | **3 层组合**：`Pipeline Registry` + `Deploy Overlay` + `Parallel Strategy` | **废除 `stage_args`**，升级为 **5 层 `resolve_omni_config()`** 强类型流水线 |
| **控制循环** | 简化 `Orchestrator`（轮询 + per-request dict） | `OrchestratorRequestState` + modality-set completion；事件驱动仅 Qwen3-TTS 默认 | **事件驱动全面默认**（PR `#8675`，`VLLM_OMNI_EVENT_DRIVEN_ORCH=0` 回退 1 ms 轮询） |
| **AR/Gen 引擎** | vLLM `0.12.0` 单一 AR 引擎 + 基础 Diffusion 引擎 | **4 类引擎**（AR / Gen / Diffusion / AR–Diffusion）；per-stage 混排 V1 与 opt-in MRv2 | **MRv2 全面转正**，历史 V1 后台构建器与 GPU/NPU/XPU V1 Runner 已移除 |
| **水平扩展与缓存** | 单 Stage 单引擎，Ray 跨机 | 一等 `StagePool` + `Omni DP Coordinator` + 跨范式 `AR→DiT` Paged KV | 多 API 进程 + 多 Stage-0 副本自动切换 **`processor-only cache`** 防缓存失配 |
| **模型与生态规模** | Qwen2.5/3-Omni, BAGEL, MiMo-Audio, 少量 DiT | **6 大工作负载族 79 条模型线**、5 大硬件平台、Session 控制、VeRL-Omni RL | 叠加 MixFusion 混合分辨率 GCD 批处理、CUDA 远端复制引擎和 NPU 分块交换 |

**面向输出模态的核心 Serving 指标词表 `[B]`**（优化目标由输出模态决定，而非模型名称）：

| 指标 | 英文全称与含义 | 适用模态 / 阶段 | 典型健康门槛 |
| :--- | :--- | :--- | :--- |
| **TTFT** | Time to First Text Token（首文本 token 延迟） | AR 理解 / Thinker 文本流 | 交互场景 `< 300–500 ms` |
| **TPOT** | Time Per Output Token（首 token 后单步解码间隔） | AR 文本 / 声学解码 | 取决于阅读/音频帧率 |
| **TTFP** | Time to First Streamed Media Packet（首流式媒体包延迟） | 语音对话 / TTS（首音频帧） | 实时对话 `< 200–500 ms` |
| **E2EL** | End-to-End Latency（请求准入到全模态完成总耗时） | 图像 / 视频 / 动作 / 整句响应 | 依任务分辨率与时长定 |
| **RTF** | Real-Time Factor（墙钟合成耗时 ÷ 生成音频时长） | TTS / Omni 音频合成 | **`< 1.0` 快于实时播放** |
| **Throughput** | `req/s`、`tok/s` 或 **`audio s/s`**（每秒合成音频总时长） | 系统级吞吐衡量 | 高并发下持续接近线性扩张 |

</details>

---

## 2. 第一代破局（2026-02）：Stage Graph 三函数如何拆开单体胶水？

### 2.1 把三次 generate 串起来，会多等什么？

可以先把 Thinker 跑完，收集整段中间表示，再调用 Talker，最后让声码器一次合成整句。这样容易实现，但第一段语音要等后半句文字生成完，三段还需要自己协调批次、缓存和失败恢复。若多个请求有长有短，按整批交接又会让短请求多等一轮。`[D]`

[早期论文](https://arxiv.org/html/2602.02204v1)给出两类典型结构。Qwen 系列串联多个自回归解码器，语音阶段有自己的解码步。另一类让自回归模型给专用生成器提供条件，例如 GLM-Image 给 DiT 传递离散视觉先验。**各阶段可独立组批，关键在于明确什么数据达到什么条件后能交给下一段。** `[B]`

### 2.2 2026-02 破局方案：Stage Graph 三函数抽象

2026 年 2 月，vLLM-Omni 原始论文（arXiv:`2602.02204v1` §3.1–§3.2）基于 `vLLM 0.12.0` 给出了第一代解法——**Stage Graph** 前端抽象，将“模型开发者的计算逻辑”与“运维者的资源部署策略”解耦开来 `[B]`：

```mermaid
flowchart TB
    IN["各请求的输入"] -->|逐条整理模态条件| PRE["PreProcess · 构造本步输入"]
    PRE -->|调度器选中的请求一起计算| FWD["批量前向"]
    FWD -->|本阶段仍需解码，保留状态| PRE
    FWD -->|产生可交接的中间结果| EDGE["Transfer · 按请求整理载荷"]
    EDGE -->|文本表示或声学码本| NEXT["下一阶段独立组批"]
```

这套早期范式要求模型开发者只需实现三类正交钩子函数 `[B]`：
1. **`Forward Fn`（Batched）**：保持与传统 LLM 框架完全一致的 step-centric 批前向接口（如 `thinker_forward`、`talker_forward`、`dit_decode`），使每个 Stage 自动继承底层连续批调度、Chunked Prefill 与算子优化；
2. **`PreProcess Fn`（Per-request，每次迭代调用）**：在 `Model Runner` 每次迭代前，对 `Schedule()` 选出的批次内每条请求 `req` 逐一执行 `PreProcFn(req)`。例如 Thinker 的 `mm_encode` 编码音视频嵌入；而 Talker 的 `process_input` 在**每个解码步**都会执行，动态拼接 Thinker hidden states、多模态嵌入与本步解码嵌入；
3. **`Transfer Fn`（Edge-level，阶段切换调用一次）**：挂在 Stage Graph 的有向边上，由 `Output Processor` 触发，负责把上游产物写入 per-request dictionary 并暂存至 CPU 内存，再经 **Unified Connector**（单机 SHM / 跨机 Ray + Mooncake TCP/RDMA）路由至下游设备。论文同时指出该连接器可统一覆盖 Stage 内部的 `Encode2Prefill`（MM Cache）与 `Prefill2Decode`（KV Cache），原生兼容 EPD 分离，并初步引入了 **Streaming Stage Output** 让下游（如 Vocoder）不必等待上游完全结束即可重叠计算。

### 2.3 2026-02 奠基实测：拆出 Stage Graph 到底值多少钱？

在单机 **2×80GB 加速器、24 CPU cores、192 GB RAM** 的实验床上（对比 Hugging Face Transformers / Diffusers / 各模型官方实现），2026-02 论文报告了整套实现的端到端差异。表中同时改变了引擎和算子等条件，无法单独归因于 Stage Graph `[B]`（`2602.02204v1` §4.1–§4.3, Figs. 6–8, Table 1）：

| 评测模型 | 测试负载与部署配置 | 对比基线 | vLLM-Omni 实测收益 | 暴露出的系统级根因 |
| :--- | :--- | :--- | :--- | :--- |
| **Qwen2.5-Omni** (7B Thinker + Talker + DiT Vocoder) | `librispeech_asr` / `food101` / `ucf101-subset` 各前 100 条；2×80GB（Thinker TP=2, Talker dev-1, Vocoder dev-0） | HF Transformers | RTF 降 **`61.4%`**，JCT 降 **`61.6%`**；Thinker TPS **`1.29×`**，Talker TPS **`1.97×`** | 脱离手工脚本后重获批调度与算子复用 |
| **Qwen3-Omni** (30B Thinker + Talker + CNN Vocoder) | 同上三模态各 100 条；2×80GB 同拓扑 | HF Transformers | RTF 降 **`90.7%`**，JCT 降 **`91.4%`**；Thinker TPS **`12.97×`**，Talker TPS **`7.98×`** | 30B Thinker 更好地摊销执行图编译与流水线收益；视频任务平均输入 `841.6` tok、输出文本 `150.9` tok、输出音频 **`545.4` tok（~3.6× 膨胀）**，**Talker 占主导** |
| **BAGEL** (MoT 理解+生成) | VBench，`1024×1024`，1×80GB | 官方原始实现 | T2I JCT `23.12 → 9.64 s`（**`2.40×`**）；I2I `41.39 → 11.12 s`（**`3.72×`**） | MoT 逻辑拆分为双 Stage 受益于引擎优化 |
| **MiMo-Audio** (Patch Enc + AR + Patch Dec) | SeedTTS，1×80GB | 官方原始实现（RTF `1.39`） | 无图编译 RTF `0.60`；开启图编译 RTF **`0.12`**（**`11.58×`**） | 轻量高频音频解码极度受益于执行图消除 dispatch 税 |
| **DiT 微基准** (Qwen-Image/Edit, Wan2.2 T2V/I2V) | VBench（`1024²` 图 / `480×640, 80f` 视频） | HF Diffusers | 整体加速 **`1.26×`** | 复用 vLLM 算子与 FlashAttention 后端 |
| **Unified Connector 传输开销** (Table 1) | Qwen2.5-Omni 跨 Stage 数据交接 | SHM vs Mooncake | **SHM**：Thinker2Talker `5.49 ms`，Talker2Vocoder `0.53 ms`<br>**Mooncake**：`8.28 ms` / `3.34 ms` | 相对数十秒端到端耗时，连接器纯传输延迟占比极小 |

> [!TIP]
> [论文图 7](https://arxiv.org/html/2602.02204v1#S4.F7) 中 Talker 约占总时间的七到八成。视频任务的 `545.4 / 150.9 ≈ 3.61` 描述输出步数比。后续分析要把步数、每步耗时与阶段重叠分开看，详见[第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)。`[B][D]`

---

## 3. 演进中篇（2026-10）：统一生产运行时与 MRv2 缺陷透明审计

2026-02 论文验证了“解耦可行”，但离大规模在线生产还差得很远：单 Stage 只能起一个实例无法按瓶颈扩容、只有粗粒度 `stage_args` 配置、缺乏在线多协议接入、缺乏长连接会话控制、也没有处理好非自回归声码器与世界模型的引擎特化。

2026 年 10 月，34 页官方技术报告（arXiv:`2610.09307v1`）正式把 vLLM-Omni 推向**统一在线全模态推理运行时（Unified Serving Runtime）** `[B]`。

### 3.1 三层配置组合与 6 大族 / 79 条模型线全景

在 2026-10 报告中，配置体系首先迈出从手写胶水到声明式组合的关键一步——**三层配置组合（Configuration Composition）** `[B]`（§2.1）：
1. **Pipeline Registry**：按 `model_type` 映射逻辑流水线，声明逻辑 Stage 列表、默认引擎类型与 bridge processors；
2. **Deploy Overlay**：在不改动 Pipeline 定义的前提下，特化设备放置、连接器选择、流式边开关、默认采样参数与硬件覆盖项；
3. **Parallel Strategy（可选）**：将副本内并行轴（TP/DP）与 Stage 副本数展开为具体物理拓扑，并由单一工厂路径解析。

[技术报告表 1](https://arxiv.org/html/2610.09307v1#S4.T1) 覆盖 7 类服务接口，包括 HTTP/SSE Chat、HTTP/SSE/WS Speech TTS、HTTP Images、HTTP Async/Sync Videos、WS Video Realtime、实验性 WS `/v1/duplex` 与 OpenPI Robot。[表 2](https://arxiv.org/html/2610.09307v1#S4.T2) 的 79 行记录六类工作负载中受支持的模型线。报告只对其中一部分做了性能实验。`[B]`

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
- **混合图像生成**：HunyuanImage-3.0 可采用[原生 KV 转移](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/hunyuan-image-3-mooncakeconnector.yaml#L54-L65)，由调度器管理 DiT 目标页。与之对照，[GLM-Image](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/glm_image.yaml#L10-L35)传递离散先验 ID。两种连接方式不能按同一套 KV 带宽估算。`[A]`
- **MiniMax-H3**：标准模式在单个注册 Diffusion Stage 内划分 3 个逻辑组件边界（Qwen3-VL Text Encoder + `FL2VA/Ref2VA` DiT + 视听 VAE）；也可切换为分离拓扑 Stage 0（编码器）→ Stage 1（DiT + VAE 解码器）；
- **Cosmos3**：统一 MoT 双塔（Reasoner Tower AR 因果注意力 + Generator Tower Diffusion 全注意力交叉关注 Reasoner K/V）默认在**单个 Diffusion Stage**（`Cosmos3OmniDiffusersPipeline`）内共同实例化，通过模型级 CPU Offload 在两阶段间换入/换出。

### 3.3 Per-Stage V1/MRv2 混排与 commit `ee8fdab1d` 三大缺陷透明审计

在 2026-10 报告阶段，vLLM-Omni 引入了实验性的 **Model Runner V2（MRv2）**，并允许**同一条流水线内不同 Stage 独立选择 V1 或 MRv2**（当时在 CUDA 上仅 Qwen3-TTS 默认启用 MRv2，Qwen3-Omni / MiniCPM-o 4.5 / Higgs Audio v3 / MOSS-TTS-Local / CosyVoice3 默认 V1 并提供 opt-in MRv2 profile，非 CUDA 平台维持 V1）`[B]`。 [原报告 §5.2 与表 3](https://arxiv.org/html/2610.09307v1#S5.T3)给出了默认 V1、MRv2 与已知补丁的对照。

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
> 1. **缺陷一 · 共享状态跨模型属性假设致启动崩溃（Table 3/4 Caveat）**：在 `ee8fdab1d` 上，Qwen3-Omni MRv2 profile（PR `#8223`）**默认直接启动失败**——共享的 MRv2 model-state 代码无条件读取了一个仅在 fused Qwen3-TTS talker 中才定义的 streaming-decoder 属性。报告明确披露 Table 3 与 Table 4 的全部 MRv2 数据都是在附加了**一行属性保护补丁**（one-line guard）后才测得的 `[B]`。
> 2. **缺陷二 · Text-Only 路由吞吐倒退与高并发进程退出（Table 5 Caveat）**：在 1× H200 Fixed-Len-2500/900 纯文本路由测试中，MRv2 在 $C=32$ 下反而慢于 V1（TTFT 约 `1.0 s` vs V1 `860.1 ms`，E2EL 约 `16.5 s` vs V1 `13.73 s`）；更严重的是，在两次独立实验的第三次 $C=32$ 重复测试中，Thinker 意外退出导致 **32/128 请求直接失败**，报告因此拒绝将 MRv2 纳入 Table 5 正式结果 `[B]`。
> 3. **缺陷三 · 13% 停机失败引发 Whisper WER 暴涨 8 倍（§5.6 Table 14 Caveat）**：在 MiniCPM-o 4.5（1× H200）测试中，opt-in turn-mode MRv2 profile（PR `#8222`）表面速度惊人（$C=8$ 下 TTFP 仅 `658 ms`、吞吐高达 `5.49 req/s`，远超 V1 默认的 `1533.4 ms` / `2.100 req/s`），但语音质量核验暴露致命问题——**MRv2 无法可靠触发停止符（does not stop reliably）**，在 **13%** 的输出中会在目标语句结束后继续胡言乱语追加无关语音，导致 128 条输出的 Whisper **WER 从 V1 默认的 `1.6%` 飙升至 `12.9%`**（即便换用原生 chat template 仍高达 `11.0%`）！论文果断拒绝将其列为有效加速结果。此外，MOSS-TTS-Local 的基础 MRv2 吞吐（`144 audio s/s`）亦一度低于 V1 默认（`181.1`），直到引入专属 low-latency profile（PR `#8213`）才提升至 `239.2 audio s/s`（WER `3.9% → 3.6%`）`[B]`。

重构 Runner 或启用图编译时，应把语音转写错误率、音质、正常停止率和首包延迟放在一起比较。生成过短或重复的语音可能使吞吐数据失去可比性。

### 3.4 多硬件平台插件（`OmniPlatform`）、附加式效率栈与上游解耦生态

为了在 79 条模型线与多芯片集群上保持控制面纯净，`2610.09307v1`（§3.1–§3.3）确立了**设备无关可移植不变量**（Portability Invariant）与**附加式效率栈**（Additive Efficiency Stack）`[B]`：

- **`OmniPlatform` 插件光谱**：启动时通过内置探测器（NVML / AMDSMI / `torch.npu` / XPU）或树外 entry-point 解析唯一 `OmniPlatform`，必需钩子仅声明 AR/Gen Worker 类与默认 Stage 配置包根目录，控制面与 Connector 契约完全设备无关（支持异构硬件混布不同 Stage）：
  - **轻量特化**：**CUDA**（默认，含算力感知的 FlashAttention / cuDNN 路由与最全量化支持）、**ROCm**（复用 GPU Worker + Triton attention 默认与补丁）、**MUSA**（复用 GPU Worker + `vllm-musa` 插件）；
  - **深度特化**：**Ascend NPU** 与 **Intel XPU**（专用 AR/Gen Worker、厂商集合通信 `hccl`/`xccl`/`ccl`；Ascend 还在平台层封装 TTS code2wav/tokenizer 路径、Ascend custom ops、NZ 权重格式、fused-MoE forward context 及 NPU 本地连接器变体）。
- **克制作用域的附加式效率栈**：所有优化均挂载在引擎内部、绝不污染 Orchestrator 控制流：
  - **统一量化工厂**：支持 **FP8 / INT8 (W-A)**、**ModelOpt FP8 & NVFP4**、**GGUF**、**AutoRound / INC**、离线 **SVDQuant W4A4**（选定扩散模型）、CUDA-only **bitsandbytes**，Ascend 增配 **MXFP8 / MXFP4 / msModelSlim**。默认策略高度克制——扩散默认仅量化 Transformer 主体（tokenizer / VAE / scheduler 保持原精度），多阶段 Omni/TTS 默认仅量化 AR Thinker/LLM（非 AR 阶段验证前保持高精度）；
  - **编译与互斥扩散缓存**：Codec / Vocoder 采用有界形状桶模型自有 CUDA Graph（超桶自动回退 eager，应用于 Qwen3-TTS Code2Wav 与 fused streaming decoder，以及 opt-in 的 CosyVoice3 HiFT、MOSS-TTS-Local codec、Higgs Audio v3 codec）；扩散默认仅在热块上启用 **regional `torch.compile`**（规避跨分辨率/步数全图编译脆弱性）；迭代去噪步复用一等后端为 **TeaCache** 与 **Cache-DiT**（两者**互斥**不可叠加，且 `step_execution` 调试模式会自动禁用缓存以保障数值可比性；树内另有次级缓存 MagCache）。
- **上游零分叉对齐与 ComfyUI 薄客户端**：vLLM-Omni 跟踪上游 vLLM major/minor 版本线，在 `import` 时显式检测并报告**版本偏移（version skew）**，通过通用插件机制注册模型以避免维护分叉 LLM 引擎；ComfyUI 集成则刻意定位为调用 OpenAI 兼容端点的**薄外部客户端**而非进程内耦合 `[B]`。

---

## 4. 演进终篇（2026-12 最新架构）：5 层配置解析、MRv2 转正与事件驱动 Orchestrator

到了 2026 年 12 月的官方最新架构基线（`design/architecture_overview/` 及五大核心模块设计文档），vLLM-Omni 针对 2026-10 暴露的配置碎片、轮询延迟与双套 Runner 维护负担，完成了三项决定性的架构收敛（可回顾开篇的交互式分镜蓝图）`[A][B]`。

### 4.1 配置解析如何把三个阶段落到具体副本？

早期 `stage_args` 把拓扑、设备和启动参数放在同一处。[当前部署加载器](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/config/stage_config.py#L1473-L1480)发现旧格式会直接报错。现在要把 Talker 从一份增加到两份，首先要分清两种关系。`input_sources=(0,)` 表示它读取 Thinker 产生的数据，`devices` 表示它可以在哪块卡上运行。增加一份 Talker 并不增加从 Thinker 到 Code2Wav 的逻辑步骤。`[A]`

```mermaid
flowchart TB
    P["PipelineConfig"] -->|谁依赖谁，谁能对外输出| R["resolve_omni_config"]
    D["DeployConfig"] -->|设备、副本数、连接器| R
    R -->|交付有效拓扑和逐阶段配置| S["StageRuntime"]
    S -->|校验编号，计算副本布局| L["ReplicaInitPlan"]
    L -->|启动或连接每份引擎| C["Stage 客户端"]
    C -->|同一阶段的客户端归入一个池| POOL["StagePool"]
```

**用一份 CUDA 配置走完五步。** 以下展示本地 LLM / Generation 流水线的依赖顺序。运行前可核查配置和代码，是否有足够显存仍需在目标设备上验证。

1. **定义拓扑。** [QWEN3_OMNI_PIPELINE](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L30-L105)声明两个 `LLM_AR` 和一个 `LLM_GENERATION` 阶段，同时为前两段指定整包与分块的不同适配函数。仅看 YAML 无法推断该用哪个字段给 Talker。
2. **选择部署。** 根据 [Stage 0 和 1 的 devices](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L41-L73)、[Stage 2 的 CUDA 覆盖](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L90-L105)，标准 CUDA 配置把 Thinker 和 Code2Wav 放在 GPU 0，Talker 在 GPU 1。它们仍各自接收请求、维护状态。显存比例和共享设备的并发还受平台配置影响。
3. **交给启动器。** [resolve_omni_config](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/config/resolver.py#L216-L252) 合并覆盖项，在已注册流水线分支调用 `StageConfigFactory.create_from_model`，得到 [OmniConfigResolution](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/config/resolver.py#L26-L48)。启动器拿到有效模型图及与之对应的逐阶段配置，无需再猜测图中缺了哪个阶段。
4. **展开副本。** [StageRuntime._prepare_stage_plans](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L750-L772) 计算副本布局。[编号校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L946-L969)要求 `stage_id` 从零开始并与列表下标一致，因为编排器直接以它索引阶段池。随后[本地 LLM 路径构造 VllmConfig](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L1013-L1068)，再将配置、设备和执行器写入各份 `ReplicaInitPlan`。这一步在启动具体副本前已经发生。
5. **组装运行时。** [本地 LLM 副本初始化](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L1469-L1518)区分已有外部地址和需要自行启动两条路径。最后[按逻辑阶段组装 StagePool](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L1619-L1653)，一个池持有一组副本客户端以及该阶段的输出处理器。`[A]`

**可以自己推演一个变化。** 假设设备和容量允许，保留一份 Thinker，把 Talker 和 Code2Wav 各改为两份。这样产生五份副本计划，但仍有三个池。第 1 节的输出集合仍是 `{0, 2}`。若把副本号也放进完成集合，系统就可能等待根本没有接到 `R` 的另一份 Talker。`[D]`

### 4.2 MRv2 全面转正与 V1 Runner 移除

在修补完 2026-10 暴露的跨模型状态假设、采样域隔离与停机正确性问题后，2026-12 最新 AR & Generation Runtime（`design/module/ar_runtime/`）已将 **MRv2 全面转正**，并**移除了历史 V1 后台构建器及 GPU/NPU/XPU V1 Runner** `[A][B]`。当前标准 AR/Generation 执行栈由六大核心组件协同：

- **`OmniARScheduler` / `OmniGenerationScheduler` + `OmniSchedulingCoordinator`**：复用上游 vLLM 调度主循环，新增 `RequestStatus.WAITING_FOR_CHUNK`（停放等待上游块数据的预热请求，不阻塞同批其它健康请求）；
- **不可重放阶段的抢占策略**：Qwen3-Omni Talker 的 layer-0 token ID 无法恢复[指定模型](https://huggingface.co/Qwen/Qwen3-Omni-30B-A3B-Instruct/blob/12a3ac6661e685620bbc6616b7217b26469a81dd/config.json)的其余 15 组码本与 `last_talker_hidden`。[预留机制](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/preemption_reserve.py#L3-L8)按后续需求估计准入容量，无法保证永不抢占。若仍触发不可重放的抢占，`recompute_preemption="fail"` 将[结束请求并报告输出截断](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduler_mixin.py#L885-L903)。`[A]`
- **`OmniARModelRunner` / `OmniGenerationModelRunner`**：精细化 KV Cache 可用显存估算（主动剔除 PyTorch 缓存分配器中尚未分配的 CUDA Graph pool 保留内存，防止 OOM），并为每个请求暴露 `get_request_errors()` 局部错误掩码——单条请求异常仅标记自身 `FINISHED_ERROR`，**绝不污染同批正在解码的健康请求** `[A][B]`；
- **`OmniAsyncOutput` + `NativeOutputWorker` + `OmniRunnerDataPlane`**：按 dtype/device 分组在环形容量槽位上异步完成 D2H 拷贝与 Connector 发布（详见 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 第 4 层拆解）。

### 4.3 Orchestrator 怎样处理并发事件和取消？

2026-12 快照的 [Orchestrator 默认开关](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L123-L143)启用事件驱动，为可用的 LLM 副本建立读取任务。Diffusion 仍[按池轮询并汇入同一分发队列](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L1676-L1688)。设置 `VLLM_OMNI_EVENT_DRIVEN_ORCH=0` 可退回定时轮询。事件驱动减少了空闲轮询，对尾延迟的影响需在目标负载上测量。`[A][D]`

```mermaid
flowchart TB
    READ["副本读取输出"] -->|阶段号、副本号、结果| Q["串行分发事件"]
    Q -->|单请求错误| FAIL["报告错误，清理受影响请求"]
    Q -->|引擎失联| DEAD["检查共享权重与存活副本"]
    Q -->|正常结果| ROUTE["更新完成集合"]
    ROUTE -->|非终态的文本或音频| STREAM["向客户端交付增量"]
    ROUTE -->|出口已齐，仍缺上游终态| HOLD["暂存最后一条消息"]
    HOLD -->|其余阶段结束| DONE["交付并解绑"]
    ROUTE -->|两项条件都已满足| DONE
```

图中普通输出沿用第 1 节的分块示例。下面逐一检查运行时在不同输入和故障下的分支。`[A]`

1. **多路读取，为什么串行更新状态？** [每个副本的读取任务](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L1694-L1735)可以独立等候输出，[分发循环](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L1870-L1924)处理来自不同副本的事件。同一个请求可能同时收到文本和音频，顺序处理能避免两条路径各自判定“我是最后一个”并重复释放同一份绑定。第 1.3 节的两次集合判断仍然必要，因为事件到达顺序受传输影响。`[A][D]`
2. **纯文本 Shortcut 跳阶段与开销实测**：
   在混合在线流量中，同一实例既要服务语音对话，也要服务纯文本问答。当请求仅要求 `modalities=["text"]` 且流水线声明了 shortcut 时，Orchestrator 跳过 Talker 与 Code2Wav。两者的权重仍可常驻显存，为同时到达的语音请求服务。
   - 2026-10 报告 Table 4（2× H200 Random-MM）实测表明：纯文本跳阶段分支的 E2EL 稳定在 **`0.63–0.92 s`**（均 `< 1 s`）；
   - 但 Table 5（1× H200 Fixed-Len-2500/900）也给出了诚实的基线对比：对比纯 Thinker-only vLLM，$C=1$ 时 Omni text-only 差距在 **6%** 以内（TTFT `75.0 ms` vs `70.9 ms`，E2EL `3.79 s` vs `3.66 s`）；而在 $C=32$ 下，虽然两者 E2EL 几乎持平（`13.73 s` vs `13.67 s`），Omni 的 TTFT 仍高出约 **`298 ms`**（`860.1 ms` vs `562.4 ms`），报告坦承这部分高并发前端/编排开销尚未完全拆解归因 `[B]`。
3. **One-Shot 流式输入契约（Resumable Stage 0）**：
   对于渐进输入（如增量文本 TTS WebSocket），Entrypoint 将首个分片作为 **resumable Stage 0 request** 提交；后续分片携带同一请求 ID 以 `streaming_update` 追加；收到 `end-of-stream` 时清除 resumable 标记；**任何携带未知 ID 的迟到分片会被直接丢弃**，彻底杜绝“复活”已中止或未准入请求。
4. **多 API Worker（`--api-server-count > 1`）与 Stage-0 `processor-only cache`**：
   面对高并发下 CPU 密集型的多模态前处理与 HTTP/JSON 序列化，vLLM-Omni 支持通过 `--api-server-count` 启动多个独立 API Worker 进程（各自拥有前端处理器与独立 Orchestrator，共享同一组后端 Stage 引擎；**当前多 API 模式显式拒绝包含 Diffusion Stage 的流水线** `[B]`）。
   处理多模态输入时，前端可能在选定入口副本前就查到缓存。若这次省略图片张量，而被选中的副本并未缓存该图片，它就拿不到输入。[多副本的前端初始化](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_init_utils.py#L1752-L1775) 对指定类型的 LRU 或 SHM 发送缓存改用 `processor-only cache`，保留前处理复用，每次仍发张量。`[A]`
5. **取消传播与局部故障隔离**。
   - **调用方取消。** [AsyncOmni.generate](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni.py#L588-L595) 使用 `anyio.CancelScope(shield=True)`，让前端在连接断开时仍能执行清理。[中止函数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni_base.py#L547-L573)先处理还在等候入队的提交，再有界等待后端中止。超时后只能尽力清理，不能据此断言 GPU 工作已经停止。[编排器](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L975-L1015)按阶段收集中止结果，最终 AR 阶段可以保留已生成的前缀。扩散阶段按整条样本处理。`[A]`
   - **纯 Diffusion 端点卫生与上游接口拒绝**：`AsyncOmni` 显式拒绝上游 `checkpoint_prepare/restore/state`（抛 `NotImplementedError`）；纯 Diffusion 模式下自动剥离 `/tokenize` 与 `/detokenize` 路由返回 `404` `[A][B]`。
   - **单请求错误与副本宕机**。普通单轮请求收到 `FinishReason.ERROR` 时，编排器[在正常路由前拦截错误](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L1252-L1276)。物理进程失联触发 [Orchestrator._handle_dead_replica](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2128-L2179)。独立副本模式下，若池内还有其他副本，主要影响已绑定到故障副本的请求。若使用共享权重，故障会终止共享组。`[A]`

---

## 5. 工程反模式与避坑指南（Pitfalls & Anti-Patterns）

| # | 反模式 / 错误做法 | 线上后果与实证依据 | 正确工程做法 |
| :---: | :--- | :--- | :--- |
| **1** | **在 `DeployConfig` 或旧式 `stage_args` 思维里篡改模型 Stage 拓扑** | 历史 `stage_args` 已被彻底移除；试图在部署层强加/删减逻辑 Stage 会破坏 `OmniConfigResolution` 拓扑闭合校验 `[A][B]` | 严格遵循“模型图归 `PipelineConfig`、放置/副本/连接器归 `DeployConfig`”原则，由 `resolve_omni_config()` 单向合并 |
| **2** | **只看吞吐与 TTFP 就盲目启用实验性 Runner / 图优化，跳过 WER 与停机率回归** | 2026-10 commit `ee8fdab1d` 实证：MiniCPM-o 4.5 MRv2 $C=8$ 吞吐飙升 `2.6×`，却因 **13%** 停机异常导致 Whisper WER 从 `1.6%` 暴涨至 `12.9%`；Qwen3-Omni text-only $C=32$ 出现 **32/128** 请求失败 `[B]` | 音频/全模态上线必须把 **Whisper WER + 正常 EOS 终止率 + 满并发重复压测** 作为发布硬门禁 |
| **3** | **多 Stage-0 副本下沿用单实例 LRU/SHM 多模态发送端缓存** | OpenAI 前端预处理早于副本选择，不同 Stage-0 副本缓存状态不一致会导致张量缺失或解包崩溃 `[A][B]` | 依赖或显式验证多副本/分布式部署已自动切换为上游 **`processor-only cache`** |
| **4** | **把 `--api-server-count > 1` 直接套用到含 Diffusion Stage 的服务** | 当前多 API Worker 模式显式拒绝包含 Diffusion Stage 的流水线，导致启动直接报错 `[B]` | 仅在纯 AR / 语音类 CPU 前端瓶颈流水线启用多 API Worker；Diffusion 扩展走 Stage/Replica 级方案 |
| **5** | **在 Stage Client 或自定义 Runner 内“走捷径”直接把输出推送给下游 Stage 逻辑** | 违反 `ORCH-INV-001/002` 与 `AR-INV-003`，绕开 `OrchestratorRequestState` 导致取消泄漏、孤儿计算与 `final-output stage set` 提前关闭 `[A][B]` | `Orchestrator` 协调准入、推进、中止与完成，`StagePool` 维护副本绑定，已建立的分块通路可直接传输载荷 |

---

## 6. 本章小结与下章导航

沿着一次请求调试，可以把三个问题分开查。文字有了却没有音频，先核对 `final_stage_id` 和下游预提交。Talker 已登记却迟迟不跑，查缺少哪个块以及 `WAITING_FOR_CHUNK` 的解除条件。末块已到却没有完成通知，再比较 `finished_final_output_stage_ids` 和 `finished_stage_ids`。三处问题需要的证据不同。

请继续阅读 **[第 03 章：vLLM-Omni 副本池、跨 Stage 传输与 Session 控制](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)**；如果你希望直接看到这套运行时在 Qwen3-Omni 上逐层压榨 5.42× 吞吐与 89.3% TTFP 降幅的实战复盘，可跳转 **[第 04 章：Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md)**；若想对比 SGLang-Omni 对同一拓扑与通信问题的不同解法，可交叉参阅 **[第 08 章：SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md)** 与 **[第 12 章：双框架十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)**。

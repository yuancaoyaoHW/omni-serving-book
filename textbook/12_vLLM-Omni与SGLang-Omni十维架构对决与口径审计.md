# 第 12 章：vLLM-Omni 与 SGLang-Omni 如何分工、等待和收尾

## 1. 一条语音请求，两个容易判断错的时刻

沿用 [第 00B 章的语音请求](./00B_全栈因果地图与单请求解剖标本.md)。用户一次说完问题，要求服务端边返回文字边发出声音。为了单独观察框架差异，固定 Qwen3-Omni-30B-A3B-Instruct、单轮、无工具调用，分别采用 vLLM-Omni 标准 CUDA 异步分块和 SGLang-Omni 双卡 `speech`。以下是固定版本的代码推演，事件顺序用来展示可能发生的情况。`[A][D]`

### 1.1 文本已经到达，Talker 可以开始了吗？

**vLLM-Omni 先登记接收者，再判断输入是否可用。** Thinker 的请求提交后，Orchestrator 预先提交下游占位请求。普通首块若只有提示行，生产端会尝试追加首个采样词的表示。输入仍不足时先缓存，等到具备可说的内容再交付。这样可以让下游登记与上游计算重叠，但要额外分辨“下游尚未提交”和“已登记、尚未等到块”。[提交顺序](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L4750-L4771) · [缓存分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L820-L858) · [调度条件](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduling_coordinator.py#L533-L548) `[A][D]`

**SGLang-Omni 要在 Talker 侧合并两路输入。** 预处理与本次活跃的编码器提供提示信息和位置条件。Thinker 另发回答流，首块附带语音对应的隐藏行。这两路可以先后到达，`can_accept_stream_before_payload` 允许先接流块，`is_request_build_ready` 再决定何时构建请求。若双卡配置只收到 4 个有效文本块且上游未结束，即使已显示 4 个 token，也还没达到 5 块的启动门槛。若第 4 个词就是结尾，收到结束信号后可以继续检查短回复。共置配置的门槛为 1。[两路输入](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L214-L244) · [首块内容](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L1196-L1235) · [双卡](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L468-L475) · [共置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L317-L330) · [调度器判断](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_scheduler.py#L83-L128) `[A][D]`

> **为什么要等？** 早开口能缩短启动前的等待，也更容易在下一步缺词。把输入等齐以后再启动，会缩短后续的缺词等待，却推迟首包。比较方案时，应同时记录 Talker 首次被调度的时间、等待输入的次数和持有 KV 的时长。不要拿这里的 5 个文本块去和 Code2Wav 的 4 帧声学码比较。`[D]`

### 1.2 文本和音频都已结束，请求可以立刻删除吗？

先看下图的 **vLLM-Omni 特例**。本例是一次性输入、流式输出，启用了 `async_chunk`。假设上游把最后一批码直接交给声码器，后者已经完成，但 Talker 的统计消息还在路上。

```mermaid
flowchart TB
    T["0 · 文本完成"] -->|先到| C["目标输出已齐"]
    W["2 · 音频完成"] -->|后到| C
    C -->|缺阶段 1 的终态| P["暂存末条消息"]
    P -->|收到 Talker 终态| E["发出末条并清理"]
```

| 依次收到的完成事件 | 已完成的输出阶段 | 已结束的所有阶段 | Orchestrator 的动作 |
| :--- | :--- | :--- | :--- |
| Thinker | `{0}` | `{0}` | 先交付文本，音频继续 |
| Code2Wav | `{0, 2}` | `{0, 2}` | 目标已齐，暂存 `pending_final_output` |
| Talker | `{0, 2}` | `{0, 1, 2}` | 保留上游停止原因与用量，交付末条并释放状态 |

这张表只跟踪结束标记。前面的文本和音频增量仍可持续交付。入口根据请求模态算出 `final_output_stage_ids`。Orchestrator 用它判断用户要求的结果是否齐全，之后再用 `stage_submit_ts` 的键与 `finished_stage_ids` 判断是否还缺已提交阶段的终态。如果 Talker 先结束，末条无需经过暂存分支。[输出集合](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/omni_base.py#L491-L507) · [暂存时机](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2744-L2785) · [补发与清理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2859-L2866) · [原始终态分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2622-L2640) `[A]`

**SGLang-Omni 以逻辑终端为单位收齐结果。** 本例的目标是 `decode` 和 `code2wav`。Coordinator 把各自的结果写入 `partial_results[request_id]`，全部到齐才合并。流读取者在每次出队时扣减积压字节，看到覆盖目标集合的 `CompleteMessage` 后才返回。中间阶段 `talker_ar` 不在终端集合里。因而，若前端迟迟不结束，要分别检查是否缺终端消息、是否仍在排队，以及读端有没有持续消费。[解析终端](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L233-L238) · [合并结果](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1531-L1556) · [逐条交付](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L998-L1032) `[A][D]`

**换一个请求验证理解。** 同样输入语音，仅要求输出文字。vLLM-Omni 的目标集合变成 `{0}`，入口和最终阶段相同，无需预热下面两个阶段。SGLang-Omni 的活跃终端只剩 `decode`，仍然需要音频编码器帮 Thinker 理解问题。若仍在等待音频终端，应先查输出模态解析和路由。[预热判断](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L3978-L4000) · [编码器与终端路由](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L211-L265) `[A][D]`

### 1.3 为什么同一模型的两张成绩单不能直接排快慢？

**比较框架前，先把模型、部署和测量单位分开。** [vLLM-Omni 技术报告表 2](https://arxiv.org/html/2610.09307v1#S4.T2)列出 79 条模型线，表示支持清单。[SGLang-Omni 的 SPG 评测](https://www.sglang.io/blog/spg-topology)对 18 个模型做了 H200 单卡吞吐比较，对手名称匿名且逐模型重排。两组资料分别回答“覆盖哪些模型”和“给定测试中吞吐怎样”，都不能推出跨框架总排名。`[B][C]`

以 Qwen3-Omni 为例，SPG 博客在单卡 H200、256 条提示词子集、`C=16` 下报告 14.4 req/s 和 p95 TTFA 0.41 s。[vLLM-Omni 表 3](https://arxiv.org/html/2610.09307v1#S5.T3)在双 H200、Fixed-Len-2500/900、`C=16` 下报告 MRv2 的平均 TTFP 为 379.6 ms。[另一组三卡实验](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)在 `C=64` 下达到 11.7 req/s。即使两个点并发相同，卡数、输出长度、统计量和触发首包计时的事件也需要再核对。`[B][D]`

**阅读各项结果时先确认三个条件。**
- **计量对象**。TTFT 指首个文本 token，TTFP 和 TTFA 的起止点按对应基准定义。S2 Pro 的 126 tok/s 是语音码本主干吞吐，不含声码器。Qwen3-TTS 的 612.1 audio s/s 衡量单位墙钟内生成的音频时长。[S2 Pro 消融](https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L13)、[TTS 表 8](https://arxiv.org/html/2610.09307v1#S5.T8) `[B]`
- **时间与版本**。论文和博客结果保留其历史版本。本章代码对照锁定在 vLLM-Omni `cf03eb5b9` 和 SGLang-Omni `a75eaf948`。后续主干可能改变默认值。
- **模型配置**。[Qwen3-Omni-30B-A3B-Instruct 官方配置](https://huggingface.co/Qwen/Qwen3-Omni-30B-A3B-Instruct/blob/12a3ac6661e685620bbc6616b7217b26469a81dd/config.json)对应 48 层 Thinker 文本主干、20 层 Talker、5 层 Code Predictor 和 16 组码本。网络深度与每帧的离散码本数要分开。`[A]`

选型时，先确认模型输入与输出要求，再按下表中影响目标的维度核对代码。举例来说，首包达标但经常断音，应查第 3、4、5 项的队列、交接和帧内反馈。只在高并发下失败，则先查第 2、3、10 项的副本、准入和故障范围。`[D]`

---

## 2. 十个维度的比较与适用条件

### 2.1 从需求选择检查项

| 维度 | vLLM-Omni | SGLang-Omni | 适用条件 | 证据 |
| :--- | :--- | :--- | :--- | :---: |
| **1. 配置** | 五层配置解析，分离模型图、部署和启动计划 | SPG 描述阶段、进程组、副本、TP 和放置 | 前馈 DAG 与带回边的阶段配置需要分别理解 | `[A][B]` |
| **2. 拓扑** | StagePool 管理独立副本，部分模型提供融合配置 | 同进程、同卡或跨卡可分别设置 | 同卡副本可不共享权重。核对模型白名单 | `[A]` |
| **3. 调度与异常** | 默认事件驱动。独立副本尚有存活实例时可局部摘除 | Coordinator 管准入与流积压，Stage 连接调度器 | 已发送 HTTP 头后，语音流内错误需客户端处理 | `[A]` |
| **4. 数据面** | 连接器按数据类型与设备池选择路径，原生分页导入另有约束 | 本地引用、同卡直接 IPC、池化 IPC、SHM、跨机 Relay | 普通张量与 KV 页分开核算 | `[A]` |
| **5. 语音与图捕获** | Thinker、Talker 和 Code2Wav 分阶段捕图 | Fish Slow + Fast AR 可合图。编译有独立增益 | 工作负载、采样、计时边界要相同 | `[A][B]` |
| **6. 扩散** | 请求或步级批处理，特定配方可用 MixFusion 或 SP | 可借 UMM 组织迭代式多模态工作流 | 交替编排、去噪批处理与序列并行是不同能力 | `[A][B]` |
| **7. 交互** | 部分模型支持中断及历史校准 | 原生、轮次式、级联均有公开行为测评 | 评测覆盖与正确性分开，不跨基准排名 | `[A][B]` |
| **8. 硬件** | CUDA、ROCm、MUSA、NPU、XPU 等平台配置 | 也有多种平台适配，特定路径依赖 CUDA | 平台类存在不能证明某模型及传输组合已验证 | `[A]` |
| **9. 训练与生态** | 技术报告列出模型及 VeRL-Omni 接口 | SPG 基准覆盖所选的 18 个语音及全模态模型 | 支持清单和已评测集合分开记录 | `[B]` |
| **10. 风险** | 共享组故障、扩散组合约束和真实显存峰值 | 共享白名单、进程级故障和 IPC 保留资源 | 需单独验收异常清理和重启路径 | `[A][D]` |

---

### 2.2 设计取舍与对应源码

#### 维度 1 · 扩到两张卡，哪些配置必须跟着变？

改变设备放置时，Thinker 仍需给 Talker 提供语义条件，Talker 仍需向 Code2Wav 交付离散码。变化的是接收进程、设备、传输方法和资源预算。如果直接把 GPU 编号写进模型的前向函数，换一种放置就要改模型。两套设计都将这部分选择交给部署和启动代码。`[D]`

**vLLM-Omni。** [架构文档的五层](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/architecture_overview.md?plain=1#L319-L366) 描述职责边界。跟踪对象的实际创建时机，要按函数调用顺序读。

1. **先确定阶段和覆盖值。** `PipelineConfig` 表达模型关系，部署文件提供 `stages` 等参数。`resolve_omni_config()` 合并模型、策略与覆盖，返回冻结的外层 `OmniConfigResolution`。它保留阶段配置、路由策略等字段，冻结外层不意味着所有嵌套对象都不可变。[解析入口](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/config/resolver.py#L216-L251) · [返回对象](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/config/resolver.py#L26-L47) `[A]`
2. **再为副本建立计划。** `StageRuntime._prepare_stage_plans()` 计算副本数和设备映射。对非扩散阶段，`_build_logical_stage_init_plans()` 在进入副本循环前已调用 `build_vllm_config()`。它随后逐副本处理覆盖，把 `stage_vllm_config` 与执行器类写入 `ReplicaInitPlan`。因此，若 LLM 配置值错误，应从计划阶段开始核对。[阶段布局](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L750-L772) · [引擎参数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L981-L1024) · [副本计划](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L1026-L1068) `[A]`
3. **分别看不同引擎的启动路径。** LLM 引擎仍需启动进程、建立客户端连接并完成就绪检查。扩散阶段另有 `build_diffusion_config()`，从阶段参数构造 `OmniDiffusionConfig`。不要用一次 LLM 启动的调用顺序推断所有引擎。[EngineCore 启动](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L367-L405) · [扩散配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_init_utils.py#L2169-L2193) `[A]`

**SGLang-Omni。** 执行链可沿 Coordinator、Stage、Scheduler、ModelRunner 跟踪。物理部署则用[SPG 五元组](https://www.sglang.io/blog/spg-topology)描述。`[B]`
  $$\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$$
  其中 $\pi$ 划分进程组，$r_\ell$ 给出副本数，$q_\ell$ 指定 TP 度，$\mu$ 决定宿主机和设备。[父进程配置解析](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/runtime_config.py#L123-L169)准备运行时参数，再展开实际进程。`[A]`

  原文的 $\mathcal{G}$ 是前馈阶段图，逐拍反馈封在阶段内。[Cosmos3 UMM](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/cosmos3/umm_config.py#L40-L98) 则有返回编排器的跨进程边。按轮次展开已执行事件可讨论因果顺序。要验证换一种部署后是否仍输出相同结果，需要对齐采样选择、每一步的输入和实际交付的消息。`[A][D]`

> **工程建议**。改变设备布局时，同时记录解析后的配置、物理进程图和真实分配。这样可以定位差异发生在配置覆盖、进程分组还是模型执行。`[D]`

---

#### 维度 2 · 复制一个阶段，哪些模块也要跟着复制？

**vLLM-Omni 按阶段选副本。** 例如请求甲在 Talker 池命中副本 1，只表示这个池内存在该绑定。不能直接推断 Code2Wav 池也选 1。每个池先查可用的绑定，再为新请求选择副本。好处是可以单独增减某一阶段的处理能力，代价是需要协调各阶段的接收地址、缓存归属和失败清理。[本地选择](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1230-L1274) · [分布式选择](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L589-L642) `[A][D]`

**SGLang-Omni 按逻辑进程选副本。** Coordinator 在准入时沿用请求提供的绑定，或调用 `assign_replica_bindings`。每个有多个副本的逻辑进程只选一次，再把相同编号写给所有成员阶段。若 Talker 和 Code2Wav 在同一逻辑进程组内，复制该组就会同时复制二者。若只想给较慢的阶段加副本，则需要先评估拆分进程后新增的交接成本。[准入与绑定](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1089-L1138) · [成员映射](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/replicas.py#L310-L356) · [共置分组](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L307-L330) `[A][D]`

下面是 **假设共置进程组有两个副本** 时的绑定示意。甲、乙先后进入同一轮询策略，假设计数器从 0 开始。同一列的两个阶段共用一个副本编号，仍可拥有不同的调度器。`[D]`

```mermaid
flowchart TB
    P["按进程组轮询"] -->|甲选 0| A["Talker ₀"]
    P -->|乙选 1| B["Talker ₁"]
    A -->|甲的码本帧| C["Code2Wav ₀"]
    B -->|乙的码本帧| D["Code2Wav ₁"]
```

- **阶段边界与吞吐**
  - [技术报告表 8](https://arxiv.org/html/2610.09307v1#S5.T8)的 Qwen3-TTS Custom 默认音色，H200、Seed-TTS EN、`C=64`。两卡分离配方换成单卡融合配方后，吞吐由 234.6 增至 612.1 audio s/s，约 2.61×。TTFP 中位数 121.3 → 29.1 ms，RTF 中位数 0.247 → 0.100。这是整套配方比较。`[B]`
  - [SPG 博客](https://www.sglang.io/blog/spg-topology)中 Qwen3-TTS 1.7B Talker 在 `C=16` 时单步墙钟中位数为 26.9 ms，GPU 忙碌 7.2 ms。这个差距提示需要检查主机提交和同步。能否通过复制获益还取决于 CPU、显存、到达率和实际批次。`[B][D]`

- **扩大副本数**
  - **SGLang-Omni**。[单卡 H200 三副本实验](https://www.sglang.io/blog/spg-topology)中，Qwen3-TTS 1.7B 的 1.60× 对应 `C=96` 流式吞吐。CosyVoice3 的 2.05× 对应非流式三副本 `C=48` 与单副本 `C=16`。MPS 改变多进程执行的并发条件，IPC 共享只读张量减少显存占用。两个开关[相互独立](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/process_topology.md?plain=1#L144-L188)。这两个模型都不在该版[共享白名单](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/utils/ipc_weights.py#L323-L420)中，按独立权重预算，不能把倍率归给共享。`[A][B]`
  - **vLLM-Omni**。[StagePool](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L205-L238)允许分别扩容下游。在 H100 Fixed-Len-2500/900 上，对照[两卡表 6](https://arxiv.org/html/2610.09307v1#S5.T6)与[三卡表 7](https://arxiv.org/html/2610.09307v1#S5.T7)，Talker 与 Code2Wav 各增为两副本后，平均 RTF 在 `C=8` 从 0.236 降至 0.190，在 `C=32` 从 0.630 升至 0.732。作者提出准入与阶段交接可能成为瓶颈。是否 Thinker 已饱和，要补充阶段队列、实际批大小和设备时间。`[B][D]`

---

#### 维度 3 · 请求断了、阶段报错和进程退出，各由谁处理？

**先辨别什么属于同一条请求。** 多次请求可以使用相同音频，但复用预处理结果不代表某个副本已经收过这段音频。vLLM-Omni 的复制前端对两种发送缓存改用 `processor-only`，保留预处理收益并重新发送张量。另一处阶段内保护针对携带媒体、启用发送缓存且有多个活副本的情况。Orchestrator 预选副本并把编号计入缓存键。实际提交若改选其他副本，StagePool 拒绝这次提交，防止新副本拿到缺了媒体的请求。[前端缓存分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_init_utils.py#L1760-L1775) · [阶段内预选](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L3085-L3118) · [提交校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1795-L1804) `[A]`

SGLang-Omni 则要区分复用同一请求 ID 的先后两次执行。Coordinator 在提交时递增 `generation`，Stage 可据此拒绝迟到的旧流块。对当前执行，Stage 用 `(request_id, from_stage)` 串起同一来源的接收任务。这样甲请求的某个大块尚在传输时，乙请求无需与它共用一条全局 FIFO。不同来源间需要等齐的输入另由合并规则约束。[提交消息](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1174-L1186) · [旧流判断](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3598-L3613) · [交付顺序](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L696-L720) `[A][D]`

**再判断失败影响谁。** 下表中的每一行都是独立情形。前两种只涉及一条请求，第三种要检查还有哪些请求依赖故障进程。

| 发生了什么 | vLLM-Omni | SGLang-Omni |
| :--- | :--- | :--- |
| 消费者在首段语音后断开 | 异步生成器捕获取消，在保护区内尝试有时限的中止。Orchestrator 向各阶段清理请求，带 `rpc_id` 时返回成功或失败。[生成器](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/entrypoints/async_omni.py#L588-L606) · [中止处理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L935-L969) | 流读取器在 `finally` 中检查请求是否还在，若仍活跃则尝试中止。并发中止可共用受保护的任务，先广播再清理请求及部分结果。[流退出](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1033-L1050) · [中止任务](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1284-L1356) |
| 单条请求不能继续 | 例如 Qwen3-Omni Talker 被抢占后无法仅靠首组码重建历史，该阶段选择报错，避免从第 0 帧重新合成。[模型约束](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L83-L90) · [错误处理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduler_mixin.py#L891-L903) | 终端报告失败时，Coordinator 不再等另一个终端成功。若中止广播失败，暂时保留该请求 ID 和准入名额，供后续中止或停机清理。[失败路径](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1464-L1492) |
| 某个副本进程退出 | 若阶段仍有独立健康副本，可摘除故障副本并终止绑定它的请求。该阶段失去全部副本会扩大影响。启用权重共享时走共享组失败分支。[摘除与清理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2136-L2195) | 多进程运行器检测到子进程死亡或 MPS 检查失败后进入 `fail_runtime`，令管线的待处理请求失败。无 MPS 时直接调用 `stop()`，有 MPS 时设置可用的致命事件通知上层。[巡检与失败处理](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1081-L1144) |

**如何验证故障边界。** 同时跟踪甲、乙两条不同副本上的请求，再观察故障后的新请求丙。分别记录谁收到错误、谁继续输出、谁仍持有准入名额。幸存副本能接收丙，无法证明它能接着甲的上一帧继续生成。部分音频已播时还需防止重试造成重复播放。`[D]`

另一个容易混淆的现象是消费者读取过慢。[SGLang-Omni 的全局积压](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1608-L1668) 默认上限为 1 GiB。超限时先驱逐最久未读的整条流。HTTP 响应头发送前，过载可能返回 503。对[已经开始的语音 SSE 接口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/speech_streaming.py#L223-L253)，应检查流内错误，已发部分音频时有 `partial_audio=true` 和 `action="discard"`。这是语音接口的约定，其他端点需分别核对。`[A]`

---

#### 维度 4 · 普通张量、视觉先验和分页 KV 各走哪条路？

先判断跨阶段载荷属于哪类，再确定发送端在哪里打包、接收端在哪里还原、何时可以回收内存。只看后端名称无法推断带宽与复制次数。

**SGLang-Omni 的普通载荷和分页接口**

| 载荷与位置 | 实际行为 | 依据 |
| :--- | :--- | :--- |
| 普通对象，同一进程 | 满足隔离约束后可以传对象引用 | [路由判定](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L148-L169) `[A]` |
| 同卡跨进程 CUDA 张量 | 具备条件时可通过 PyTorch CUDA IPC 传递存储句柄 | [序列化限制](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L204-L258) `[A]` |
| 普通张量，跨卡池化 IPC | 支持 P2P 时可绕过主机中转，仍有发送端写池和接收端设备复制。普通载荷无 P2P 时可退到 SHM | [写池](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1049-L1061)、[设备复制](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1213-L1248) `[A]` |
| 小 CPU 流块或跨节点 Relay | 满足 16 KiB 门槛且元数据无张量时可按目标内联聚包。需要跨机 Relay 时另查 Mooncake 平台限制 | [聚包](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3093-L3112)、[跨机条件](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L369-L390) `[A]` |
| `send_kv_pages` 分页 KV | 要求 CUDA IPC、TP 相同、KV 页池注册与布局兼容。不接受 Mooncake、SHM 或同进程对象回退。按源和目标页索引复制，不分配普通消息的 64 KiB 槽 | [拒绝分支](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L448-L479)、[页复制](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1462-L1491) `[A]` |

需要对端确认的传输先发布描述符，再[异步等 ACK](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1224-L1261)。无法确认读取完成时，普通池可记录搁浅槽，分页路径需保留页租约。终端音频可用[双帧发送](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/control_plane.py#L139-L156)绕开大字节串的 MessagePack 编码。端到端是否有拷贝还需检查[接收端](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/control_plane.py#L66-L82)及后续消费者。`[A]`

**vLLM-Omni 的连接器与两套 KV 导入路径**

- [早期论文表 1](https://arxiv.org/html/2602.02204v1#S4.T1)测得 Qwen2.5-Omni 两条边的 SHM 传输时间分别为 5.49、0.53 ms，Mooncake 为 8.28、3.34 ms。这只代表该次测试，不能跨配置推断哪种协议更快。`[B]`
- [分离式推理综述](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/disaggregated_inference.md?plain=1#L107-L111)概括为 D2H2D。实现需按载荷和内存池细分。[Mooncake TE](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/omni_connectors/mooncake_transfer_engine_connector.md?plain=1#L107-L116)提供 CPU pinned 和 CUDA GPUDirect 两类池。[KV 序列化](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/kv_transfer_manager.py#L763-L773)可先尝试设备张量，失败后退回字节或字典。设备侧打包仍可能发生复制。`[A][B]`
- **HunyuanImage-3.0**。[旧配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/hunyuan_image_3_moe.yaml#L43-L69)用 Omni KV Transfer Manager 接收载荷。[原生配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/hunyuan-image-3-mooncakeconnector.yaml#L54-L65)用 `kv_transfer_config` 和 `paged_scheduler` 导入分页 KV。[配置校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/data.py#L1622-L1647)禁止两条收发路径混用，[原生 Runner](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L299-L302)把旧接收管理器置空。`[A]`
- **GLM-Image**。[原论文图 2(b)](https://arxiv.org/html/2602.02204v1#S2.F2)和[下游处理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/models/glm_image/pipeline_glm_image.py#L752-L770)对应离散视觉先验 `prior_token_ids`。同为 AR → DiT，不代表一定传分页 KV。`[A][B]`

---

#### 维度 5 · AR / Codec / CUDA Graph 策略与异构 KV 管理

同一条回复可能要重复执行数百次短前向。图捕获能减少主机重复发射的开销，但要先弄清楚图中的状态由谁保存、下次重放是否还能读取原来的缓冲区。`[D]`

- **SGLang-Omni 的帧内缓存与图重放（详见[第 01 章](./01_全模态模型解剖与计算特征.md)、[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)）**：
  - 从模型状态看，Thinker 的分页 KV 和前缀复用、Talker 的连续嵌入历史、Fast AR 的帧内临时状态有不同的键与生命周期。应分别检查模型是否允许复用，以及帧间保留哪些缓冲。[Qwen3 Talker](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L98-L193)、[Fish Runner](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/model_runner.py#L105-L170) `[A][D]`
  - [Fish S2 Pro 历史实验](https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L13)中，主干稳态吞吐从纯 eager 的 55.6 tok/s 增至单图的 88 tok/s，部分编译为 121 tok/s，全模型编译叠加单图后为 126 tok/s。最后的 2.27× 包含编译贡献，且不含声码器。[当前采样实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L454-L508)允许语义 token 进行多项式采样，残差循环用 argmax。历史 PR 的 greedy 路径不代表当前全部实现。`[A][B]`

- **vLLM-Omni 分阶段捕图**。下述性能测量来自[2026 年 7 月的 Qwen3-Omni 优化博客](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)，各项开关以实际部署配方为准。
  - [默认部署](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L55-L107)中 Talker 是随机采样阶段，`temperature=0.9, top_k=50, repetition_penalty=1.05`。`[A]`
    - Thinker：标准外层 `CUDAGraphWrapper`；
    - Talker 在该实验中使用外层图与编译后的 5 层预测器。[Talker 侧投影](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1888-L1911)处理文本嵌入与中间层表示。仅靠首组码本 ID 无法恢复 15 组残差与隐藏状态。[预留策略](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/preemption_reserve.py#L3-L9)只能降低抢占风险。若不可重放，[抢占处理](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduler_mixin.py#L891-L903)以错误结束请求。`[A][B]`
    - Code2Wav 按配置选择形状桶。[标准 CUDA 增量](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L113-L128)将 ramp 设为 null，回到首块 4 帧。[单 H200 配方](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe_h200.yaml#L31-L42)的固定斜坡是 `[1,2,4,8,16,25]`。`[A]`
  - [博客图 5 和图 7–9](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)中的 2.8 ms → 41 µs 是追踪窗口内的步间空隙。`C=64` 时平均 RTF 0.63 → 0.47 是并发扫描结果。客户端并发不代表每个 Talker 批次都含 64 条请求，也不能据此给出精确的单步归因。长上下文单请求 21.28 → 7.37 s 为另一次实验。`[B][D]`

---

#### 维度 6 · Diffusion 批调度、MixFusion 与 Sequence Parallel

一批大小不一的图，可能因为分辨率不同无法同时进入前向。单张超大图，即使独占整卡也可能放不下。前一个问题需要调度器识别哪些图能一起算，后一个问题需要评估如何让多卡共同处理长序列。`[D]`

- **vLLM-Omni 的扩散执行与并行**
  1. **调度**。[请求和步级模式](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/diffusion_continuous_batching.md?plain=1#L10-L24)通过 `step_execution` 和 `max_num_seqs` 组合。[调度输出](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L280-L298)记录单周期结果，可在执行前更新。[表 9](https://arxiv.org/html/2610.09307v1#S5.T9)中，单 H100、Qwen-Image 512²、20 步，步级模式将并发 1 提升到 8 后，吞吐从 0.412 增至 0.816 req/s，平均延迟从 2.42 增至 9.66 s。`[A][B]`
  2. **混合分辨率**。设每请求图数 $b_i$、每图 token 数 $n_i$，$g=\gcd(n_i)$。[准入判断](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/scheduling.py#L37-L51)要求块长至少达到所有请求下限的最大值，$\sum_i b_i n_i/g$ 不超过所有上限的最小值。4096、3072、3072 共 10 块，比补到 12,288 个位置少 16.7%。加入 6889 时，默认预算无法容纳。`[A][D]`

     [官方测量](https://vllm.ai/blog/2026-12-07-mixfusion)的四图测试在 H200 和 Ascend 910B1 上分别缩短 13.7% 和 5.8% 的单步时间。H200 HTTP 吞吐增加 5.9%–6.6%，1536² 图像中位延迟增加约 9 秒。14.33 → 0.63 s 来自独立的 12 请求普通批与混分批对照。16 张混分图 PSNR 最低 22.15、中位 30.11 dB，衡量像素一致性，未据此验证语义。`[B]`
  3. **序列并行**。以 Strict Ulysses、Ring、混合 USP 或 Ulysses × AllGather-KV 组织序列。[技术报告表 9](https://arxiv.org/html/2610.09307v1#S5.T9)中，Qwen-Image 1536² 从单 H100 的 23.60 s 变成 4×H100、Ulysses2 + CFG2 的 8.22 s，组合加速 2.87×。四卡缓存配方为 5.20 s，约 4.54×。[表 11](https://arxiv.org/html/2610.09307v1#S5.T11)中 Wan2.2 的 USP2 + HSDP 为 1.45×。这些数字不能单独归给 SP。`[B]`
  4. **AR–Diffusion 单实例会话 KV**：为长时世界模型（DreamZero-DROID）内置基于 vLLM block manager 的 runner-local paged KV pool，跨分块 rollout 持久化会话注意力 `[B]`。

- **SGLang-Omni 的交替式生成**。[Cosmos3 的 UMM 控制器配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/cosmos3/umm_config.py#L40-L98)与上面的 DiT 步级调度不在同一层次。前者组织推理和生成的轮次，后者描述去噪批如何执行。须按目标管线分别核验。`[A][D]`

---

#### 维度 7 · 全双工与持久化会话运行时

比较实时交互系统时，要区分公开实验覆盖、客户端可见协议和模型内部状态。

- **SGLang-Omni 的交互实验与接口**
  - 在 SPG 之上叠加编排层 `Graph` 与跨轮次生命周期层 `Persistent Session`，以单一 **`/v1/realtime`** 接口统一承载三类路线：**Native Full-Duplex**（MiniCPM-o 4.5、Nemotron VoiceChat 11B、PersonaPlex 7B）、**Turn-Based Multimodal**（Qwen3-Omni + 外部 VAD/Smart Turn）与 **Cascaded**（`Qwen3-ASR-1.7B → Qwen3/Qwen3.8-27B → Qwen3-TTS + Qwen3-ForcedAligner-0.6B` + 可插拔 Smart Turn v3）`[B]`。
  - [协议处理](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/protocol.py#L266-L273)中 `response.cancel` 作用于当前回复，`conversation.item.truncate` 用 `item_id`、`content_index` 和 `audio_end_ms` 指定截断位置。客户端还应提供 `event_id`，先检查能力声明。[发送控制器](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/session_delivery.py#L57-L94)限制发送进度，参考部署约 1 秒的提前量不能推成计算浪费上限。`[A][B]`
  - [Full-Duplex-Bench 实验](https://www.sglang.io/blog/omni-interactive-runtime)中，交互行为按单会话录制。MiniCPM-o 重叠处理恰当率 85.6%，Qwen3-Omni UTMOS 4.47。27B 级联的模型评判依据充分率为 87.2%，平均停止耗时 0.17 s。另做容量扫描，原生、轮次、级联分别测得 8、2、16 路。原生看单元迟到率，后两者看 p90 RTF，16 为配置准入上限。`[B]`

- **vLLM-Omni 的会话控制（详见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）**：
  - 选择在同一 `Orchestrator` 上扩展 Session 控制层，核心架构亮点是**显式状态所有权切分**——注意力 Paged KV 留在 `Engine KV Pool`，非 KV 世界模型状态（latent rings、feature buffers）归口 **`Typed Session-State Layer`**（含字节统计、显存紧张时 host offload 与 `allocate/commit/view/reset/evict`），并以 **`Epoch / Turn Fences`** 丢弃旧轮次迟到片段 `[B]`。
  - [表 14](https://arxiv.org/html/2610.09307v1#S5.T14)聚焦 MiniCPM-o 流式表现，未直接测打断与历史回滚。同期实现中，Qwen3-Omni 在特定 duplex 和 ack_only 配置下可选[播放速率推算或 ASR 前缀校准](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/serving/realtime_duplex_api.md?plain=1#L93-L110)，两者互斥且默认关闭。MiniCPM 自动响应还提供[取消和未播 KV 回滚](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/serving/realtime_duplex_api.md?plain=1#L708-L734)。`[A][B]`

**比较结论**。这些材料中 SGLang-Omni 公布了更细的交互行为测量。要比较两者的正确性，需在同一模型、同一播放报告和同一真实插话时间下，核对误打断、残音、历史前缀与取消后资源释放。`[D]`

---

#### 维度 8 · 异构硬件与 Ascend / ROCm / XPU 生态

硬件适配分为平台识别、算子与通信支持、端到端验证三层。只有目标模型和配置实测通过，才能把平台入口计入本次交付范围。

- **vLLM-Omni**
  - [OmniPlatform 枚举](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/platforms/interface.py#L87-L104)中包含 CUDA、ROCm、MUSA、Ascend NPU 和 Intel XPU。枚举未承诺所有模型或并行方式在这些平台可用。`[A]`
  - 对 Ascend 路径，先核对[SP 文档](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/sequence_parallel.md?plain=1#L48-L96)和模型部署增量。
    - [Qwen3-Omni 部署的 NPU 覆盖](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L171-L194)将三阶段图模式设为 `PIECEWISE`（规避 `code_predictor` `MaskedSelect` 不满足 FULL 图安全）；
    - 对称内存 Ulysses 以纯 Python + **Triton-Ascend + NPUSHMEM (`cann-shmem`)** 构建 `NPUUlyssesSymmetricMemory`（明确校验 eager + strict + WORLD 单 HCCS 域约束）；
    - NPU 头分块重叠使用异步 HCCL 侧流。计算结束以 NPU Event 交接，反向等待要检查 HCCL Work 完成。
    - [均分重叠的 3 MiB 判断](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1437-L1493)按单 peer、单张量、**均分后单块**的大小判断。显式 `[2,10,2]` 另验头数，U=4 要求 56 头。[A5 配置校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/distributed/parallel_state.py#L613-L631)拒绝显式 mode 3 与 chunks>0 的组合，可选 mode 2 或关闭分块，未指定模式有默认建组路径。`[A]`
    - 连接器层提供 `YuanrongTransferEngineConnector`（`memory_pool_device: "npu"`），MixFusion 自动路由至 masked fixed-length 图长分桶，`mp` 关停宽限期从 15 s 延长至 **`60 s`**（外层 Stage Client 等 **`80 s`**），量化工厂扩展 **MXFP8 / MXFP4 / msModelSlim** `[A][B]`。
  - 同时对 **ROCm**（Stage 2 Code2Wav 强制 `enforce_eager: true` 避 MIOpen `conv_transpose1d`、实验性 Triton 融合 QKV Pack `VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`）与 **Intel XPU**（`xccl`/`ccl` + `NixlConnector`）均有明确平台增量适配 `[A][B]`。

- **SGLang-Omni**
  - [平台选择](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/platforms/__init__.py#L38-L66)除 CUDA 外还包括 ROCm、XPU、NPU、MUSA、Apple 和 CPU 等分支。[跨机 Mooncake 的设备判断](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L369-L390)对带 GPU 的非 CUDA-alike 设备会报错。这是指定后端的限制，不能外推到整个框架。CUDA MPS 和本书引用的 H200 实验也不能迁到其他设备。`[A][D]`

---

#### 维度 9 · RL 后训练协同、模型版图与生态广度

- **vLLM-Omni 的训练对接与模型覆盖**
  - [技术报告表 1、表 2](https://arxiv.org/html/2610.09307v1#S4.T2)列出 7 类接口和 79 条模型线。要确认部署适用性，还需查目标模型和具体操作的测试。`[B]`
  - 内置统一量化工厂（FP8/INT8、ModelOpt FP8/NVFP4、GGUF、AutoRound、SVDQuant W4A4、bitsandbytes、MXFP8/MXFP4），遵循“默认仅量化 DiT 主体或 AR Thinker，声码器/VAE/编码器保持高精度”的克制作用域 `[B]`；
  - 深度接入 **VeRL-Omni** 多模态强化学习训推闭环（FlowGRPO / Omni-PPO / DPO），不侵入训练循环而是暴露窄控制面：异步生成 API、Collective RPC、Worker Extensions、Diffusion LoRA 热插拔、**Level-1 Sleep/Wake**，以及免销毁引擎原地切换至 logprob 流水线的 **Custom Pipeline Re-initialization**；ComfyUI 定位为调用 OpenAI 端点的薄外部客户端 `[B]`。

- **SGLang-Omni 的模型基准与 UMM 编排**
  - [SPG 基准](https://www.sglang.io/blog/spg-topology)聚焦 10 个 TTS、6 个 ASR 和 2 个语音输出模型。这个分组表示实验入选对象，不能推断框架只支持这 18 个模型。`[B]`
  -  **`UMMController`** 支持动态多轮交替理解-生成-检视（并行多 phase 派发 + 乱序按序发布 + 主动 `shed()` HTTP 503 保护）`[A][B]`；
  -  **`http_routes` Unix Socket 透传**机制，允许自带原生 HTTP API 的独立引擎作为单实例 Stage 挂载进 Omni 主进程而不发生 Python 依赖污染 `[A][B]`。

---

#### 维度 10 · 启动、运行与清理时各要检查什么？

把已知限制写成启动前检查、运行时观测和故障清理三类验证。以下内容适用于本章指定的两个源码快照。

| 归属框架 | 约束或风险 | 源码或一手文档出处 | 工程规避手段 |
| :--- | :--- | :--- | :--- |
| **vLLM-Omni** | CPU 池和设备池的复制路径不同 | [Mooncake TE](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/omni_connectors/mooncake_transfer_engine_connector.md?plain=1#L107-L116) `[A]` | 固定网卡拓扑与载荷，分开测主机中转和 GPU 池 |
| **vLLM-Omni** | 服务层 MixFusion 与 scheduler-paged KV 组合会报错，SP 或 CFG 并行度大于 1 时不能用 packed 路径 | [分页互斥](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L54-L61)、[并行限制](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L124-L134)、[回退](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L154-L164) `[A]` | 分池评估混合分辨率与独立大图 SP 配方，确认实际准入模式 |
| **vLLM-Omni** | 捕图时跳过 CUDA 与 NPU 的分块重叠。多 API 进程启动路径拒绝含扩散阶段的计划 | [重叠条件](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1494-L1502) · [启动检查](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_runtime.py#L395-L406) `[A]` | 核对实际执行路径。扩散服务若要扩展前端，单独评估多实例部署及取消时的资源回收 |
| **vLLM-Omni** | Qwen3-Omni Talker 被抢占后无法仅靠 token 历史重放 | [模型限制](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L83-L90) · [预留策略](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/preemption_reserve.py#L3-L9) `[A]` | 记录并发、剩余块数与抢占失败率，验证准入策略 |
| **SGLang-Omni** | 多进程运行器检测到子进程死亡时令管线的待处理请求失败 | [巡检与清理](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1081-L1144) `[A]` | 按故障切换目标部署独立实例，实测摘除与恢复时间 |
| **SGLang-Omni** | 同卡共享需要单 SGLang 引擎、`tp=pp=1`、固定 `max_total_tokens`、架构获准并满足工厂约束 | [共享规则](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/process_topology.md?plain=1#L160-L188) `[A]` | 不支持时按独立完整权重估算。MOSS TTS Local 需保留私有嵌入 |
| **SGLang-Omni** | 普通 IPC 池收到发送方取消时保留未确认槽位，`mark_relay_failed=False`。超时或失败回调还会标记 Relay 失败。分页 KV 需要独立页租约 | [保留槽位](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1125-L1134)、[KV 传输](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L520-L548) `[A]` | 区分取消与超时，检查槽位计数和 Relay 健康 |
| **SGLang-Omni** | EAGLE3 同步投机解码在 rewind/history cut 后，边界前位保留旧后继 token 可能降低该处接受率；跨机 Mooncake 不支持非 CUDA-alike GPU | [EAGLE3 边界](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/pipeline.md?plain=1#L112-L116) · [设备检查](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L369-L390) `[A][B]` | 高频打断会话评估 DFlash vs EAGLE3 接受率收益；先检查目标硬件的后端能力与跨机测试 |

---

## 3. 如何核对版本与评测口径

以下把论文时间、实验提交与本书代码基线分开，避免用历史限制判断当前可用性。

### 3.1 vLLM-Omni 的配置与引擎版本

版本依据分别是[原始论文](https://arxiv.org/html/2602.02204v1)、[统一运行时报告](https://arxiv.org/html/2610.09307v1)、[版本记录](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/README.md?plain=1#L17-L26)与[配置快照](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/architecture_overview.md?plain=1#L319-L366)。

1. **配置与控制面分界**：2026-02 原始论文依赖 `stage_args` 与手写 `PreProcess/Forward/Transfer Fn`；2026-10 技术报告演进为 3 层组合（`Pipeline Registry + Deploy Overlay + Parallel Strategy`），事件驱动 Orchestrator 仅在两阶段 Qwen3-TTS 默认开启；而 **2026-12 指定快照已彻底删除 `stage_args`**，升级为 5 层 `resolve_omni_config()`，并将事件驱动 Orchestrator 全面设为默认（PR `#8675`）`[A][B]`。
2. **执行器分界（V1 → MRv2）**：2026-10 报告（commit `ee8fdab1d`）阶段支持同一流水线 per-stage 混排 V1 与实验性 MRv2（仅 CUDA 上 Qwen3-TTS 默认 MRv2）；至 **2026-12 指定快照，MRv2 已全面转正，历史 V1 后台构建器及 GPU/NPU/XPU V1 Runner 均已从主干移除** `[A][B]`。
3. **MRv2 历史问题**。下面是[该报告 §5.2](https://arxiv.org/html/2610.09307v1#S5.SS2)和[表 14 附近的限制](https://arxiv.org/html/2610.09307v1#S5.T14)。升级前建议用目标音频样本补测 EOS 停止、WER 与持续运行稳定性。`[B][D]`

<details class="ch02-note">
<summary>核对 <code>ee8fdab1d</code> 上暴露的三项 MRv2 历史 Caveat 详情（另见第 02 章 §3.3）</summary>

- **Caveat 1（跨模型状态属性泄露）**：在 `ee8fdab1d` 上，Qwen3-Omni 的 MRv2 profile（PR `#8223`）默认直接启动失败——共享的 MRv2 model-state 代码无保护地读取了一个仅 fused Qwen3-TTS talker 才定义的 streaming-decoder 属性；论文 Table 3/4 的 MRv2 成绩（$C=32$ 降 TTFP `53.0%`、RTF `2.00×`）是在附加了针对该属性的 **1-line guard** 后测得 `[B]`。
- **Caveat 2（纯文本高并发进程退出）**：在 1×H200 Text-Only 路由评测（Table 5）中，MRv2 在 $C=32$ 下不仅比默认 V1 更慢（TTFT `~1.0 s` / E2EL `~16.5 s` vs V1 `860.1 ms` / `13.73 s`），而且在两次独立运行的第三次 $C=32$ 重复中 Thinker 意外退出导致 **`32/128` 请求失败** `[B]`。
- **Caveat 3（语音停机失效致 WER 暴涨）**：在 MiniCPM-o 4.5 评测（Table 14）中，opt-in turn-mode MRv2 profile（PR `#8222`）虽在 $C=8$ 下跑出 `5.49 req/s`（TTFP `658 ms`），却在 **`13%` 的输出样本中无法可靠停止**（目标句后继续追加无关语音），导致 Whisper **WER 从 V1 默认的 `1.6%` 飙升至 `12.9%`**（原生 chat template 为 `11.0%`），论文因此拒绝将其计入正式对比表 `[B]`。

</details>

---

### 3.2 SGLang-Omni 开发者文档与源码实现的三个差别

阅读简化接口时，以下字段和消息建议回到固定快照确认，详见[第 09 章 §7](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)。

| 漂移点 | 官方 HTML 文档旧描述 | 固定快照 `a75eaf948` | 架构与性能影响 |
| :--- | :--- | :--- | :--- |
| **1. `DataRef.header` 编码** | `communication.html` 称去除张量后的 `StagePayload` 序列化头采用 **base64 编码字符串** | [data_ref.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/data_ref.py#L186-L201) 已演进为直接存放原生二进制 **`bytes`**（经 MessagePack `use_bin_type=True` 直传），同时保留对旧发送端 base64 `str` 的向下兼容解码 `[A]` | 省去 ~33% 的 base64 体积膨胀与 CPU 编解码开销，降低 ZMQ 控制面序列化延迟 `[D]` |
| **2. 小 CPU 流块内联形态** | `communication.html` 称 `<= 16 KiB` 小 CPU 流块作为内联信封随单条 `DataReadyMessage` 传递 | [runtime.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3093-L3112) 在 `drain_outbox_external()` / `route_stream_run()` 中将其进一步升级为跨请求按目标聚包的列式 **`StreamChunkBatchMessage`**（`BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 * 1024`，含 `request_ids`/`chunk_ids`/`dtypes`/`shapes`/`tensor_bytes`/`pickled_metadata`）`[A]` | 在单轮最多 64 条 outbox 排空内将多次 ZMQ `send` 合并为单包，大幅削减高并发小音频块系统调用 `[D]` |
| **3. `OutgoingMessage.type` 枚举** | `pipeline.html` 仅展示 `result` / `stream` / `error` 三种核心业务消息类型 | [runtime.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2251-L2332) 源码已扩展出 **`admitted`**、**`kv_transfer`**（配合 `CudaIpcRelay.put_kv_pages` / `sgl_kernel.transfer_kv_per_layer_mla` 分页 KV 直传）与 **`wakeup`** 三类内部控制消息 `[A]` | 支撑异步准入登记、兼容布局下的注册页传输与调度器事件唤醒排空，属于通信与调度深化的关键基础设施 `[D]` |

---

### 3.3 跨来源模型参数口径差异与失效引用清单

引用模型参数前，先核对模型 ID、配置字段与实际消费端。引用吞吐倍率时回到表格逐行计算。

1. **Qwen3-Omni Thinker 层数与 RVQ 码本深度差异**：
   - [官方模型配置](https://huggingface.co/Qwen/Qwen3-Omni-30B-A3B-Instruct/blob/12a3ac6661e685620bbc6616b7217b26469a81dd/config.json)给出的文本主干为 48 层，`accept_hidden_layer=24`，Talker 为 20 层。Code Predictor 有 5 层网络。`num_code_groups` 和 `num_quantizers` 均为 16。[模型论文 §2.4](https://arxiv.org/html/2509.17765v1#S2.SS4)给出首组与残差补全的关系。`[A][B]`
   - [pipeline.py 的注释](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L84-L89)提到 1…7。实际运行时[由组数减一确定补全步数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L432-L440)，[Code2Wav 校验形状](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni_code2wav.py#L451-L460)。因此本书指定的 Instruct 检查点为首组加 15 组残差。`[A]`
2. **Qwen3-TTS Custom 优化倍数的正文概括 vs. 实测表**：[技术报告 §4.2.2](https://arxiv.org/html/2610.09307v1#S4.SS2.SSS2) 文字将 Qwen3-TTS 单卡融合收益概括为 `1.2–2.2×`，而同文[表 8](https://arxiv.org/html/2610.09307v1#S5.T8) 在 $C=64$ 下的实测吞吐为 `234.6 → 612.1 audio s/s`，按表中展示值计算的近似倍率为 **`2.61×`**（$C=1/8/16$ 分别为 `1.31×/1.38×/1.45×`）`[B]`。
3. **次级引用**。本书快照中未找到旧链接对应的 `tests/dfx/perf/tests/test_qwen3_omni_multi_replicas.json`。参考[7 月博客图 7–9](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)可以检查 60 个展示数值，不能据图反推出全部原始请求和未公开的实验参数。`[B][U]`
4. **匿名竞品与不可核验项**：[SGLang-Omni SPG 博客](https://www.sglang.io/blog/spg-topology)将 3 个开源竞品匿名化为 `OSS 1/2/3`（每个模型打乱顺序与配色）且未披露具体版本与配置细节 `[B][C][U]`，因此不可将 `OSS 1/2/3` 简单等同于特定 commit 的 vLLM-Omni。

---

### 3.4 哪些结果能放在同一组实验里？

把数据放在同一张表，是为了逐项标出需要对齐的差别。

| 评测套件来源 | 硬件与拓扑 | 负载数据集与序列长度 | 并发度 | 关键流式/吞吐指标口径 | 为什么不能直接做除法比较？ |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **SGLang-Omni [SPG 博客](https://www.sglang.io/blog/spg-topology)**<br>*(2026-10-13)* | **1× H200 (141 GB)**<br>默认单实例（MPS 关） | Qwen3-Omni **256 条子集**，`max_tokens = 256` | `c=16` | `14.4 req/s`、流式 **p95 TTFA `0.41 s`**（对比匿名 OSS `10.9 req/s`, `0.50 s`） | 短输出上限（≤256 tok）、单卡默认单实例、报 **p95 TTFA**、3 轮均值且剔除 WER > 50% runaway |
| **vLLM-Omni [Qwen3-Omni 博客](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)**<br>*(2026-07-01)* | **3× GPU**<br>1×Thinker + 2×Talker/Code2Wav | Seed-TTS EN（`10/160/320/640` prompts） | `c=1..64` | `c=16`: `3.60 req/s`, **Mean TTFP `280 ms`**, RTF `0.23`<br>`c=64`: `11.7 req/s`, `632 ms`, RTF `0.47` | 3 卡多副本拓扑、报 **Mean TTFP** 而非 p95 TTFA、未公布具体 GPU 型号且提示词长度与 256 子集不同 |
| **vLLM-Omni [技术报告 Table 3](https://arxiv.org/html/2610.09307v1#S5.T3)**<br>*(2026-10-07, `ee8fdab1d`)* | **2× H200**<br>V1 Default vs MRv2 (+1-line guard) | **Fixed-Len-2500 / 900**<br>（2500 输入 + 900 输出文本+音频） | `C=1..32` | `C=16` MRv2: **Mean TTFP `379.6 ms`**, E2EL `26.91 s`, RTF `0.147`<br>`C=32` MRv2: `500.4 ms`, `39.53 s`, RTF `0.212` | 固定文本输入输出长度与短句限长场景不同，不能从文本长度直接推断音频时长 |
| **vLLM-Omni [技术报告 Table 6/7](https://arxiv.org/html/2610.09307v1#S5.T6)**<br>*(2026-10-07, Nightly CI)* | **2× / 3× H100** | Fixed-Len-2500 / 900 | `C=1..32` | 2×H100 `C=32`: TTFT `507.8 ms`, E2EL `72.63 s`, RTF `0.630`；3×H100 `C=32` RTF `0.732` | H100 vs H200 显存容量与带宽代差（80 GB vs 141 GB），直接跨卡型对比严重失真 |
| **SGLang-Omni [Full-Duplex 博客](https://www.sglang.io/blog/omni-interactive-runtime)**<br>*(2026-10-20)* | **1× H200** | Full-Duplex-Bench v1.0/v1.5 + 128 会话容量扫频 | `1..16` | Qwen3-Omni Turn-Based 单卡实时容量 **`2`** 并发（p90 RTF `< 1`），Native MiniCPM-o **`8`**，Cascaded **`16`**（达到配置准入上限） | 评测的是实时双工对话会话 SLA（含外部 VAD/打断/持续监听），与离线批处理请求吞吐完全不同维度 |

#### 自建对照评测时需要记录的七项条件

下面是一组评测建议。无法固定的条件也要在结果表中注明。`[D]`

1. **物理环境。** 同一台服务器、同一组 GPU（开启持久化模式并锁定频率/功耗上限）、绑定完全一致的 CPU NUMA 核心与内存通道、`HF_HUB_OFFLINE=1` 离线本地 NVMe 加载权重，消除网络与冷缓存抖动。
2. **默认配方和同成本调优分别评估。**
   - *Track A（开箱默认单卡/同卡数基线）*：均以官方默认配方运行，不手写偏心参数；
   - *Track B（同成本调优）*。固定 GPU 数、卡型与可用 CPU。vLLM-Omni 分别测异步分块与副本数，SGLang-Omni 分别测阶段融合和同卡复制。在支持的架构上独立切换 MPS 与共享开关。按卡报告有效吞吐与 p95 首包，保留未通过校验的组合。
3. **客户端统一计时。** 由同一套客户端记录以下事件，服务端日志用于分段归因。
   - `TTFT`：HTTP 请求发出到收到首个非空文本 delta；
   - `TTFP / TTFA`：HTTP 请求发出到收到首个可解码有效 PCM 音频帧（须剔除仅含 `role="assistant"` 或空静音头部的伪首包）；
   - 同时报告 **p50 / p95 / p99** 与均值，以便识别长尾抖动。
4. **流量模式。** 分别执行**闭环并发扫频**（$C \in \{1, 8, 16, 32, 64\}$，测饱和吞吐与排队雪崩）与**开环泊松到达率压测**（Offered Rate $\lambda$ 扫频，真实模拟生产请求不等待上一条完成即到达的队头效应）。
5. **输入与输出长度。** 固定相同的提示词集合和 `max_tokens`，按实际音频时长分桶，至少覆盖短句交互（Seed-TTS EN）、长上下文（如 `2500/900`）与混合模态（Text-Only shortcut + Audio/Image/Video 混流）三类典型分布。
6. **先约定质量与稳定性判据**。同批请求统计语音 WER、停机失败率与说话人相似度。扩散输出用固定种子、配对像素指标与提示遵循或人工盲评分别验收。记录超时、失败、显存峰值、共享内存回收与重启。
7. **复现材料。** 附带精确 commit SHA、启动命令、YAML/CLI 覆盖、CUDA/PyTorch/CANN 驱动版本及峰值显存（MiB）。

---

## 4. 五个值得验证的统一运行时设计问题

以下问题可作为评测计划，结论取决于实际部署和测量结果。`[D]`

1. **拓扑搜索**。能否先过滤非法组合，再按阶段队列时间、GPU-busy 和显存峰值选择融合边界与副本数？以相同硬件预算下的尾延迟和有效吞吐比较手调方案。
2. **按载荷选择传输**。区分普通消息、离散先验和分页 KV。对每条路径记录设备复制次数、是否经主机、首次注册成本与失败后资源释放。
3. **扩散调度**。对比当前混分池和大图 SP 独立池，使用真实分辨率分布衡量收益。研究兼容新组合时，先检查布局一致性与越界访问，再评估吞吐。
4. **交互时序**。把已合成、已发出和已播放进度分别记录。观察取消后多余计算、误打断率和历史一致性是否同步改善。
5. **多硬件执行**。用模型、精度、设备、驱动和拓扑的组合标注实际覆盖。对训练集成还应单独记录权重更新、休眠恢复和数值回归。

---

> 在 [附录 · 工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md) 中，选一道与当前负载相符的推演题，先写下要记录的输入、阶段事件和失败条件，再核对解答。

# 第 09 章：SGLang-Omni 源码调用链与 Pipeline 内部机制

## 1. 文字已经出来了，为什么还听不到声音？

给 Qwen3-Omni 一段语音，要求同时返回字幕和语音。屏幕上已经出现第一个字，此刻模型可能还在**等下一个文本 token**，也可能已经产出声学码本，正在**等足够的帧合成一块波形**。这两个等待分别发生在 Talker 和 Code2Wav。把它们合称为“模型慢”，很容易查错地方。

下面跟踪一条 `/v1/chat/completions` 请求。输入有音频、无图像，设置 `stream=true` 和 `modalities=["text","audio"]`。采用固定快照的 [speech 默认配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L448-L475)，不覆盖设备放置。图中各步是按源码推演的依赖，时序不代表实测用时。`[A][D]`

```arch:sglang-request
```

**先把请求改一个字段。** 输入音频不变，只把 `modalities` 改为 `["text"]`。音频编码器仍须计算，Talker 和 Code2Wav 则从本次请求退出。前者决定模型能否听懂问题，后两者决定是否把答案说出来。[上游路由测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/qwen3_omni/test_pipeline.py#L1935-L1947)正好构造了这个反例。`[A]`

| 改动 | 谁要读输入 | 谁要报告成功才算结束 |
| :--- | :--- | :--- |
| 语音提问，文字和语音回答 | 预处理、音频编码器 | `decode` 和 `code2wav` |
| 语音提问，只要文字 | 预处理、音频编码器 | `decode` |
| 改成文字提问，仍要语音 | 预处理，跳过两个媒体编码器 | `decode` 和 `code2wav` |

表中三行均假定使用同一份 `speech` 部署。切换请求输出与切换部署有区别。独立的 `text` 部署设有 `mm_aggregate` 阶段，`speech` 则让 Thinker 和 Talker 各自汇合输入。[阶段清单](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L259-L305) · [部署入口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L692-L699) · [动态终点测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/qwen3_omni/test_pipeline.py#L904-L942) `[A]`

<details class="ch02-note">
<summary>源码索引与故障边界</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) → **本章** → 下游 [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：父进程解析拓扑 → 按依赖启动进程 → Stage 组织收发和调度器线程 → 按请求与上游来源保序，慢消费者超限时按流处理。
- **反事实警示（违背契约后果）**：TP 阶段收到取消时，跳过已分发的工作可能导致各 rank 进入不同的集合通信。Coordinator 对客户端流的积压统计发生在声码器产生音频之后，按块静默丢弃会让客户端收到不连续的音频。共享权重时，应先关闭引用其他进程显存的 Follower `[A][B]`。
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注。

| 模块 / 机制 | 源码入口与核心类 | 一句话核心契约 | 证据 |
| :--- | :--- | :--- | :---: |
| **HTTP API & Client** | `serve/openai_api.py`, `serve/launcher.py`, `client/client.py` | `create_app()` 只建 FastAPI 壳，`launch_server()` 管全生命周期；`Client` 统一构建 `OmniRequest`、聚合 chat/SSE 与流式 `audio/pcm`。 | `[A][B]` |
| **Coordinator** | `pipeline/coordinator.py` (`Coordinator` 继承 `SessionGraphRunner`) | 校验 `max_in_flight`、固化 `replica_bindings`、递增单调 `generation`、多终止 Stage 合并、1 GiB 流积压**整条驱逐**最久空闲流、全局 Abort 广播。 | `[A][B]` |
| **Stage (纯 IO 壳)** | `pipeline/stage/runtime.py` (`Stage`) | 运行在 asyncio 循环，对 Scheduler 类型完全透明，通过调度器 `enqueue` 或 `inbox` 投递入站消息，从 `outbox` 每轮最多抽 `64` 条；支持单实例 `http_routes` Unix Socket ASGI 透传。 | `[A][B]` |
| **5 类代表性 Scheduler** | `scheduling/`（专属守护线程 `scheduler-<name>`） | `OmniScheduler`（AR + DFlash/EAGLE3）、`SimpleScheduler`（非 AR）、`SessionScheduler`（单游标 / 聚批）、`UMMController`（循环多 phase）、`Code2WavScheduler`（流式声码器）。 | `[A][B]` |
| **Fan-in 与保序** | `stage/input.py` (`AggregatedInput`), `stage/runtime.py` | 静态超集 `wait_for` + 动态非空子集 `wait_for_fn`；以 `(request_id, from_stage)` 维护 `receive_lane_tails` Future 链，允许并发 Relay 读但交付严格 FIFO。 | `[A][B]` |
| **进程与波次** | `pipeline/mp_runner.py`, `pipeline/stage_workers.py` | 父进程预编译后 `spawn`（子进程不重编译）；`spawn_waves()` 先 KV 引擎→同卡辅助→`weight_share` Follower，共享组停机先停 Follower；无单进程容错（5s 巡检任亡即全停）。 | `[A][B]` |

</details>

---

## 2. 从 HTTP 到两个输入汇合点

### 2.1 谁决定把请求发给哪个进程？

启动时，[launch_server](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/launcher.py#L1095-L1135) 组织管线启动，[create_app](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L230-L269) 才负责 Web 应用。运行时每个请求沿已建好的路由前进。按三个环节阅读，观察请求对象如何变化。`[A]`

1. **路由决定输出。** [chat_completions](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L1094-L1128) 构造 `GenerateRequest`。[聊天接口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L1469-L1475)省略 `modalities` 时补 `["text"]`。[Client.build_omni_request](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/client/client.py#L809-L826) 把它写入 `metadata["output_modalities"]`。直接构造内部 `OmniRequest` 且缺失这个键时，[模型自己的判断](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L142-L175)反而允许生成音频。复现问题时必须注明入口。
2. **Coordinator 决定能否接收、何时完成。** [Client.generate](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/client/client.py#L206-L226) 在流式分支迭代 `Coordinator.stream`。[submit_request](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1088-L1156) 先检查 `max_in_flight`，满额可抛 `QueueFullError`。接受后登记预期终点并为读者建队列，接着把含 `raw_inputs` 的 `StagePayload`、副本绑定及递增的 `generation` 装进 [SubmitMessage](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1174-L1186)，发给 `preprocessing`。
3. **Stage 按绑定投递。** 如果没有副本，[assign_replica_bindings](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/replicas.py#L325-L356) 可返回 `None`。复制时，每个复制进程选一次索引，进程内各阶段沿用该索引。后续阶段用 [resolve_target_instance](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L342-L356) 查目标，收到过期消息则按 [generation](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3550-L3584) 检查。若每发一个块就重新轮询，提示可能在副本 0，后续 token 却发给了没有这份状态的副本 1。`[D]`

### 2.2 为什么一份音频要分两路送达？

默认 `speech` 将 Thinker 放在 GPU 0，Talker 放在 GPU 1，Code2Wav 回到 GPU 0。下图只画**首个文本 token 产生之前**的依赖。Thinker 和 Talker 各有一个汇合点。[预处理与编码器的边](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L59-L109) · [Thinker 的等待集合](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L152-L177) · [Talker 的等待集合](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L214-L244) `[A]`

```mermaid
flowchart TB
    P["预处理"] -->|"input_features"| A["音频编码器"]
    P -->|"提示与活跃分支"| T["Thinker 汇合"]
    P -->|"提示与活跃分支"| S["Talker 汇合"]
    A -->|"嵌入和长度"| T
    A -->|"长度"| S
    T -->|"构造模型输入"| F["理解并生成文本"]
    S -->|"构造位置输入"| W["等待语义流"]
```

预处理用 [resolve_preprocessing_next_stages_speech](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L252-L279) 选目标。本例有 `input_features`，没有 `pixel_values`，所以只唤醒音频编码器，并把提示及轻量元信息直接送到两个汇合点。[输入判定](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L560-L613) · [投影函数](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L405-L440) `[A]`

- **Thinker 要理解音频。** 它读取 `audio_embeds` 和长度等编码结果。[merge_for_thinker](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/merge.py#L47-L78) 将输出整理到 `thinker_inputs`，然后清空 `encoder_outs`，避免同一份特征在后续载荷中出现两次。
- **Talker 要知道提示里哪些位置是音频。** [project_encoder_to_talker_ar](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L424-L456) 在这条音频分支只保留 `audio_feature_lengths`，用于计算多模态旋转位置编码（MRoPE）。提示对应的隐藏向量随后由 Thinker 送来，再跨卡传一次完整编码特征只会增加这一步的载荷。`[A][D]`

**如果编码结果比提示先到呢？** [AggregatedInput.receive](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/input.py#L72-L117) 先按请求和来源暂存。看到 `preprocessing` 的结果才知道本次应等谁。这里的集合是 `{preprocessing, audio_encoder}`，到齐才执行 `merge`。静态 `wait_for` 还列出了图像编码器，若照着它等，永远等不到第三份输入。[早到结果测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_stage.py#L107-L135) `[A][D]`

<details class="ch02-note">
<summary>核对四组协议数据结构、目录边界与声明式配置三消费组</summary>

**1. 四组核心协议对象** `[A][B]`：
- **`RequestState` & `RequestInfo`（Coordinator 状态机）**：5 态 `PENDING → RUNNING → COMPLETED | FAILED | ABORTED`；`RequestInfo` 追踪 `request_id`、`state`、`current_stage`、`terminal_stages: set[str] | None`、`counts_toward_admission: bool`（**session close 与 persistent read 旁路准入计数**，防满载无法关会话）、`result` 与 `error`。
- **`OmniRequest`、`StagePayload` & `RoutedPayloads`**：`OmniRequest(inputs, params, metadata, replica_bindings)` 承载业务请求与粘性副本绑定；`StagePayload(request_id, request, data)` 承载跨 Stage 载荷（初始包装 `data={"raw_inputs": request.inputs}`）；源码 `proto/request.py` 中 `prefetched_chunks: list[StreamItem]` 与 `prefetched_stream_done: bool` 刻意排除在 `to_dict()` 之外不入线协议；多目标差异载荷返回 `RoutedPayloads(payloads, keep_request_state=False)`（`keep_request_state=True` 支撑 `UMMController` 循环保留状态）；前置编码 Stage 须释放原始大媒体引用禁止沿跳携带。
- **Stage ↔ Scheduler 消息**。[固定版本的消息定义](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/message.py#L10-L37)中，入站类型包括 `new_request`、`stream_chunk`、`stream_done`、`abort`、`admin`、`stop`、`wakeup`，消息带 `generation`。出站类型有 `result`、`stream`、`error`、`kv_transfer`、`admitted` 和 `wakeup`，可带 `on_sent`。

**2. 框架层 vs. 模型层目录边界（模型特异代码唯一落脚 `models/<model>/`）** `[B]`：

```text
sglang_omni/
|-- pipeline/       # Coordinator、Stage、mp_runner、stage_workers、runtime_config、control_plane、local_dispatch
|-- scheduling/     # 5 类 Scheduler 事件循环与 inbox/outbox 契约
|-- model_runner/   # 公共 Runner 基类与 ThinkerModelRunner
|-- speculative/    # 在 AR Stage 运行 SGLang draft worker 的适配器与 draft_registry
|-- config/         # PipelineConfig、StageConfig、合并校验与拓扑规划
|-- comm/           # DataRef、CommRouter、CommEngine、stage_io（详见第 10 章）
|-- relay/          # 数据面传输后端（cuda_ipc, shm, mooncake, nixl, nccl）
|-- serve/ & client/# OpenAI 兼容 HTTP 适配与内部 Client
|-- proto/          # Request、Payload 与控制面消息定义
`-- models/<model>/ # 模型特异代码示例（各模型文件树可能不同）：
                    #   config.py | stages.py | routing.py | request_builders.py
                    #   payload_types.py | callbacks.py | components/
```

**3. 声明式配置三消费组与 `device`/`gpu_id` 分离契约** `[B]`：

| 消费组 | 归属字段 | 唯一消费者 | 校验与防呆规则 |
| :--- | :--- | :--- | :--- |
| **组 1 · Stage 顶层** | `gpu`, `tp_size`, `process`, `gpu_memory_fraction` 等 | 父进程拓扑编译器 | 决定物理进程划分、副本展开与显存预算；YAML/CLI 只能按 Stage 名覆写，不能增删改图结构 `[B]`。 |
| **组 2 · `engine.*`** | 仅 `EngineStageConfig` 拥有 | 底层 SGLang 引擎 | 透传至 SGLang `ServerArgs` 的 `server_args_overrides` `[B]`。 |
| **组 3 · `factory.*`** | 模型工厂自定义参数 | `models/<model>/stages.py` 工厂函数 | 按 Python 形参名精确注入；**未知键在构图期直接报错，绝不静默忽略** `[B]`。 |

此外，`device` 字段仅允许填设备类型（`"cuda"` / `"cpu"`），**严禁写 `"cuda:1"`**；物理卡号 `gpu_id` 由父进程按 SPG 放置统一注入，经 `resolve_concrete_device(device, gpu_id)` 解析 `[B]`。

</details>

---

## 3. Talker 什么时候才能开始生成？

### 3.1 合并输入仅代表可以交给调度器

收到普通载荷时，[Stage](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L1126-L1136) 调用 `input_handler.receive`。合并成功后，[execute](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L1640-L1663) 构造 `IncomingMessage(type="new_request")`，优先调用 `scheduler.enqueue`，没有这个方法才写 `inbox`。Stage 知道输入来自哪里，模型专属的调度器才知道**这些输入够不够做一次前向**。[Stage 的接口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L160-L207) `[A]`

Talker 还需要 Thinker 的流式输出。[make_thinker_stream_output_builder](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L1168-L1235) 对不同接收方生成不同的 `OutgoingMessage`。这里的 `decode` 指把 token 还原成文字的[流式解码器](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/stages.py#L1217-L1218)。`[A]`

| 接收者 | 首块携带的内容 | 后续块 |
| :--- | :--- | :--- |
| `decode` | 流式请求中的单个 token，`data` 是含一个整数的张量 | 继续还原字幕 |
| `talker_ar` | 本例有多模态提示行，`data` 存放这些行的隐藏向量，`metadata` 保留 `token_id` 和 `prompt_hidden_positions` | 通常只需一个 token 张量和对应的 `token_id` |

[启动时的捕获开关](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/bootstrap.py#L76-L97) 要求启用语音且处于普通请求模式。[创建请求](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L863-L895) 还要找到实际多模态位置才会用 `QwenPromptHiddenRequest`。因此即使同样要求语音回复，输入换成纯文字后首块也可以很小。[第 10 章的通信分析](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)会沿这两种块分别选路。`[A]`

### 3.2 第四个块、第五个块与最后一个块

先假定普通输入已经合并。流块若来得更早，[OmniScheduler.on_stream_chunk](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L4476-L4517) 会按请求暂存到 `pending_stream_ingress`。到达新块或结束信号后，调度器可以重查被暂缓的请求。下面是根据 [is_request_build_ready](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_scheduler.py#L83-L124) 推演的两条分支。`[A][D]`

| 观察到的事件 | 还有下文 | 上游在此结束 |
| :--- | :--- | :--- |
| 收到 4 个可用文本块 | 默认 `speech` 继续等 | `pending_stream_done` 允许用已有 4 块构造请求 |
| 收到第 5 个可用文本块 | 达到 `partial_start_min_chunks`，可构造请求 | 也可构造请求 |
| 只有结尾标记 `im_end` | 配置了相应 ID 时，末尾标记不计入可用块 | 没有可发音 token，普通请求可以 `NO_SPEECH` 结束 |

为何允许提前启动？等全文结束会把文字生成的剩余时间全部加在首音之前。提早启动则可能遇到下一段文字尚未生成，需要保留请求状态。[双卡配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L468-L475) 把门槛设为 5，[单卡共置配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L317-L330) 采用[提示构造所需的最少 1 块](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L35-L37)。这是两种配置的取值，不能直接拿块数推算毫秒数。[最短回复判定](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_scheduler.py#L30-L32) · [构造预填充输入](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L1421-L1447) `[A][D]`

### 3.3 上一句还没说完，下一段文字又迟到了

Talker 每步生成两份结果。[emit_code_chunks_and_feedback](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L177-L233) 把码本交给发往 Code2Wav 的队列，并将本步反馈向量留在 `pending_feedback_queue`。**下一个声学步依赖上一步的反馈和下一行文字。** 波形生成不在这条回路中。`[A]`

```python
def next_row(feedback, next_text, thinker_chunks_done, tts_pad_embed):
    # 简化为返回 None 表示暂缓，忽略设备和数据类型检查
    if feedback is None:
        return None
    if next_text is None:
        if not thinker_chunks_done:
            return None
        next_text = tts_pad_embed
    return feedback + next_text
```

若把“还没到”误当成“已经讲完”，补进去的占位向量就会挤掉尚未送达的真实文字。[Runner 先看队首再组合](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L661-L710)，[测试也要求保留未消费的反馈](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/qwen3_omni/test_talker.py#L217-L239)。[QwenTalkerScheduler.update_running_batch](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_scheduler.py#L142-L183) 暂时让缺输入的请求退出本步，保留其 KV。其他请求可继续，代价是占用未释放的显存。若剩余容量连就绪行都放不下，这一批仍会等待。`[A][D]`

<details class="ch02-note">
<summary>核对 <code>Stage</code> 四阶段启动、主循环与六步有序停机源码细节</summary>

- **阶段 1 · 进程内安全构建（`stage_process_main → run_process`）** `[A]`：① 第一时间注册 `kill_itself_when_parent_died()` 防僵尸 GPU 进程；② 调用 `prewarm_cuda_ipc_export()` 预固定 CUDA IPC 槽防 PyTorch 全局 refcounter 被重置；③ 逐个 `construct_stage()` 注册进 `LocalStageDispatcher`，同卡多 Stage 的 Scheduler 构建受 `gpu_startup_lock` 串行化保护。
- **阶段 2 · 启动就绪（`Stage.start()`）** `[A][B]`：① 启动 `control_plane.start()`（ZMQ `PULL` / Coordinator `PUSH` / Abort `SUB`）与 `comm.start()`；② 拉起守护线程 `scheduler-<stage_name>`，执行 `warm_up_serving_thread()` 待 `serving_thread_ready` 置位后进 `scheduler.start()`；③ 若有 `http_routes`，在亮 `ready_event` **前**完成 Unix Socket ASGI 服务与 `lifespan` 启动。
- **阶段 3 · 异步事件主循环（`Stage.run()`）** `[A]`：同进程多 Stage 经 `asyncio.gather` 共享事件循环，各自并发跑 3 条协程——`abort_listener()`（听 ZMQ `SUB`）、`drain_outbox()`（按 `_OUTBOX_DRAIN_BATCH_SIZE = 64` 批量抽取发送）与 `control_plane.recv()`（TP `leader` 将 `ShutdownMessage` / `FreezeGCMessage` / `ProfilerStart/StopMessage` / `AdminMessage` 经 `tp_fanout.fanout_control()` 扇出给 follower；TP follower 收到 `TPWorkMessage` 直接 `execute()`；业务消息入 `handle_message()`）。
- **阶段 4 · 严格六步有序停机（`Stage.stop()`）** `[A]`：① 先关 `http_server` 截断外部流量；② 取消并等待 `receive_tasks` 与 `receive_lane_tails`；③ 排空 Profiler 异步操作；④ 调用 `scheduler.stop()` 并 join 线程（常规设 `5.0 s` 超时；**开启 speculative overlap 时不设固定短超时，交由父进程总截止期兜底**防 profiling 落盘被强杀）；⑤ `finish_outbox_drain()` 冲刷残留结果；⑥ 逆序释放 `control_plane`、`tp_fanout`、`comm` 与 recorder。

</details>

---

## 4. 从调度器追到一次模型前向

下表挑出 **5 类代表性调度器**，共同遵循[消息接口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/message.py#L40-L76)。声码器和多轮控制器的实现在具体模型或管线目录下。`[A]`

| Scheduler 家族 | 典型适用 Stage | 核心调度循环与状态管理机制 | 关键工程约束与故障边界 |
| :--- | :--- | :--- | :--- |
| **`OmniScheduler`** | Thinker、Talker、TTS Slow AR 等自回归阶段 | 组合复用上游 SGLang Scheduler 的 continuous batching、Paged KV、prefill/decode 调度与 Radix/Tree Cache，而将 Omni 传输与流式簿记留在外部。 | 直接调用[上游同名 overlap 入口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L5988-L5996)会报错。`enable_overlap` 为真时由[异步入口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L6382-L6394)转到 `event_loop_spec_overlap`。`[A]` |
| **`SimpleScheduler`** | 预处理、编码器、聚合。Qwen3-Omni 的 `decode` 使用专门的流式解码器 | 无 KV Cache 与复杂批调度；极简循环 `inbox.get() -> compute / batch_compute -> outbox.put(result or error)`，支持可选本地聚批。 | 单请求计算异常直接包装为 `OutgoingMessage(type="error")` 触发 Coordinator Fail-fast `[B]`。 |
| **`SessionScheduler`** | 持久会话状态阶段（全双工 / 交互式音频单元） | 每个请求对应 `open`、`append` 或 `close`；每 Session 维护**单一游标**保证按到达顺序串行推进。支持 `SessionHooks`（多并发 worker 分治不同 Session）与 `BatchedSessionHooks`（`append_batch` 聚批就绪 Session 最早 unit，空闲最多等 `gather_window_ms`，`0` 表示不等）。 | 超出 `max_state_bytes_per_session` **仅终止该单个 Session**；`append_batch` 抛异常仅终止该批内 Session，批外 Session 正常存活 `[B]`。 |
| **`UMMController`** | 交替多阶段理解-生成-检视（Unified Multimodal）入口 `orchestrator` | 在主 Stage 图上循环调度普通 phase Stage：`orchestrator → reasoner → orchestrator → generation → … → output`。通过 `UMMAdapter` 四回调驱动，支持并行派发多 phase 且乱序返回按模型序暂存再发。 | 静态校验拓扑与 5 项正数硬边界；支持 **`UMMContext.shed()`（HTTP 503）** vs **超时 `expired`（HTTP 500）** `[B]`。 |
| **[Code2WavScheduler](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L231-L249)** | Qwen3-Omni 的流式声码器。Fish 使用[S2ProVocoderScheduler](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/streaming_vocoder.py#L40-L56) | `stream_chunk` 累积码本，`stream_done` 排空尾窗。`new_request` 携带最终确认所需的请求信息。 | 允许流块先于普通载荷到达，必须区分“已发波形”和“可以结束”。见 §4.4。`[A]` |

### 4.1 为什么投机解码遇到历史截断，必须锁死 `NHD` + `page_size = 1`？

在[已启用同步投机解码的会话实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/pipeline.md?plain=1#L101-L116)里，`OmniScheduler` 可通过 **`ARSessionAdapter`** 配对同步 **DFlash** 或 **EAGLE3** 投机解码。这里 **`NHD`** 指 `[Num_tokens, Heads, Head_dim]` 内存布局——每个 token 自身的 K/V 在显存里是一整行独立切片 `[B][D]`。

例如，将第 137 token 的历史回退到 113。单 token 页使目标与草稿缓存可以按同一映射移动、重新定位并释放尾部槽位。TP 大于 1 时各 rank 对自己的分片同步执行。多 token 页仍有其他可能的截断算法，但当前这条路径不支持。`[B][D]`

> **EAGLE3 边界接受率微妙语义 `[B]`**：EAGLE3 draft 在位置 $i$ 缓存的 KV 同时编码了其**后继 token**。正常连续对话无缝衔接；一旦发生 **rewind / history cut**，边界前位留存的仍是**旧分支的后继 token 信息**，不会出错，但会导致该边界处草稿接受率短暂下降。

<details class="ch02-note">
<summary>核对 DFlash / EAGLE3 启动期 4 项硬性校验与准入预留</summary>

1. **KV 池布局限制**：目标模型必须使用未量化（unquantized）的静态 **NHD（`[Num_tokens, Heads, Head_dim]`）** KV pool，且 **`page_size = 1`** `[B]`；
2. **共享映射表**：Target 与 Draft 共享同一张 `request-to-token` 映射表 `[B]`；
3. **RoPE 与窗口限制**：Draft 必须使用共享全维度 Neox RoPE，且关闭 draft windowing `[B]`；
4. **单层 EAGLE3 限制**：使用 EAGLE3 时仅支持单 draft runner（强制关闭 `enable_multi_layer_eagle`）`[B]`。
- 运行期准入必须同时为 draft block（含挂起 append）预留槽位；单轮 turn 完成后保留止于末输出 token 之前的 KV 前缀，由下一 unit prefill 重算 `[B]`。

</details>

### 4.2 3 步看懂 `UMMController`：怎样把“思考→画图→审图→返工”塞进有界循环？

以[Cosmos3 的 UMM 配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/cosmos3/umm_config.py#L40-L98)为例。控制器保存会话状态，`reasoner` 和 `generation` 都有指回编排阶段的边。因此要按每次派发的事件顺序分析，不能假设部署图是 DAG。该配置的 `max_dispatches=17`、`max_outputs=17` 共同约束执行。下例仅示意如何分解“生成图片并核对招牌文字”任务。`[A][D]`

1. **Step 1（规划派发 · `start`）**：`UMMAdapter.start()` 返回 `UMMStep(dispatches={"reasoner": plan_payload})`（凭 `RoutedPayloads(..., keep_request_state=True)` 保留本 Stage 状态），`reasoner` 产出生图提示词回传 `orchestrator`；
2. **Step 2（并发生成 + 审图返工 · `advance`）**：`advance()` 单步可并行派发多路不同 phase（约束同一请求每 phase 至多 1 个在途任务）；即便乱序返回，控制器仍按模型指定顺序暂存；视觉审图若发现灯牌拼错，`advance()` 立即再派一轮 `generator` 二次修图；
3. **Step 3（有序发布或主动卸荷 · `output` / `shed`）**：审图通过后宣告终结，按序推给同进程终止 Stage `output`；若预判来不及在 `timeout_s` 内完成，主动调用 **`UMMContext.shed()`** 以 **HTTP 503** 优雅退避（区别于真正触碰 `timeout_s` 的 **HTTP 500** `expired`）并保证 `close` 每请求精确调用一次 `[B]`。

<details class="ch02-note">
<summary>核对 <code>UMMPipelineConfig</code> 加载期静态拓扑与 5 项硬边界校验</summary>

- **四回调 `UMMAdapter`**：`start`、`advance`（返回 `UMMStep` 指示下批派发或终结并附已接受输出分段）、`usage`（上报保留状态字节数）、`close`（清理资源，每请求精确调用一次）`[B]`。
- **拓扑与资源硬防线** `[B]`：强制要求 `orchestrator`（绑定 `create_umm_controller`, `route_umm`, `umm_stream_done_targets`，`stream_to` 与 `next` 指向 `output`）+ 同进程 `output` 终止 Stage（`create_umm_output_stage`，`can_accept_stream_before_payload=True`）+ 所有 phase Stage 回指 `orchestrator` 且不配 `stream_to`；必填 5 项正数边界：`max_dispatches`、`max_outputs`、`max_active`（同步封顶 Coordinator 准入且不得超引擎 phase Stage running+queued 容量）、`max_retained_bytes` 与 `timeout_s`。

</details>

### 4.3 进入一次前向，谁调用了谁？

以普通、同步、无投机的自回归步为例。这里特意限定分支，便于沿同一条调用链打断点。[启动函数](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L4578-L4585) 还会按开关选择异步循环，异步解码可将发起和收取结果分开。`[A]`

| 调用位置 | 输入怎样变化 | 这一层负责什么 |
| :--- | :--- | :--- |
| [OmniScheduler.event_loop_normal](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L5955-L5979) | 新请求和重新就绪的请求进入 `process_input_requests`，由 `get_next_batch_to_run` 选出 `ScheduleBatch` | 决定本步轮到哪些请求，空闲时让出执行机会 |
| [_run_batch](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/omni_scheduler.py#L3617-L3643) | 包装为 `SchedulerOutput`，调用 `model_runner.execute`，返回后执行 `emit_stream_output` | 批次结果既要推进调度状态，也可产生逐步发往下游的流块 |
| [ModelRunner.execute](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/model_runner/base.py#L456-L503) | 构造 `ForwardBatch`，按预填充或解码进入不同的前后处理 | 给具体模型留出插入多模态嵌入或写回声学反馈的位置 |
| [prepare_and_forward](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/model_runner/base.py#L688-L719) | 若自定义前向没有接管，转入 `tp_worker.forward_batch_generation` | 常规路径由 [ModelWorker](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/model_runner/model_worker.py#L383-L424) 调用底层 `model_runner.forward`，读回 logits 与图执行标记 |

**同一个 Thinker 也未必走同一个类。** [bootstrap.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/bootstrap.py#L152-L167) 为 session 选择 `QwenSessionThinkerModelRunner`。本例是语音请求，若预填充图后端不是 `BREAKABLE`，选 `ThinkerModelRunner`，其余分支才用 `Qwen3OmniThinkerModelRunner`。应先查工厂选了哪个类，再读它的钩子。[Talker 的实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L98-L193) 和 [Fish 的实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/model_runner.py#L105-L170) 也各自处理反馈。`[A]`

### 4.4 为什么同一条回复会有三个“结束”？

沿 Talker 的输出看。[默认配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L224-L244) 下，[Runner](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L195-L233) 把最初 10 行码本逐行发送，后面按 10 行合并，暂留最新一行，因为它可能是 EOS。[收尾钩子](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L274-L313) 把不确定的最后一行单独发出，交给接收方判定。这样做可以在长回复中减少消息次数，同时避免为了逐行识别 EOS 而在发送端同步设备。`[A][D]`

码本张量持续走 `stream_to`。另一路 `next` 发送的[普通请求包](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L319-L325)仍带请求标识和参数，`data` 通常是 `{}`，没有可发音内容时才带 `NO_SPEECH`。[Stage.route_result](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2640-L2693) 先发流结束信号，再转交普通包。由此要区分三件事。`[A]`

1. **Talker 不再发码本。** `stream_done` 表示可以解码剩下的帧。[Code2Wav 的窗口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L537-L554) 默认要凑足 [10 帧](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L1535-L1545)，结束时例外。
2. **Code2Wav 发完音频。** [上游测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/qwen3_omni/test_code2wav_overlap.py#L1469-L1486) 输入 13 帧，先产生一块 10 帧的波形。流结束时即使普通包还没到，剩余 3 帧也会发出。重复的结束信号不会再发一遍。普通包到达后才生成 `result`。按[尾窗处理](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L1382-L1407)与[结果构造](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L959-L977)，流式最终结果只需注明模态和采样率。
3. **整条请求完成。** [Coordinator.stream](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L996-L1032) 可以先逐块交付 `StreamMessage`，正常结束要等 `decode` 与 `code2wav` 的 `CompleteMessage` 都到齐。聊天接口分别填入 [delta.content 与 delta.audio.data](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L1358-L1408)，最后才发[结束标记](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L1410-L1442)。

[另一个测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_coordinator.py#L530-L560)专门在 `decode` 完成后关闭迭代器。可以看到 Coordinator 取消剩余工作并清理局部结果。这解释了为何接入层一看到文本结束就断开，语音尾部会被截断。上面两例读的是测试断言，未用其推算线上延迟。`[A][D]`

---

## 5. 请求怎样保序，怎样处理慢消费者？

### 5.1 同一条流上的小块能抢在大块前面吗？

回到 Thinker 发出的第一块音频提示隐藏向量。假设它经 Relay 送到 Talker，第二个块只有一个 token，接收方可能先读完第二块。若按读完的先后顺序交给模型，第二个 token 会抢占第一块的位置。`[D]`

[Stage.schedule_receive_task](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L659-L721) 按 `(request_id, from_stage)` 记录前一个任务的完成信号。[小块的接收路径](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L768-L808) 检查这条链，[Relay 大块](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L1207-L1251) 读完并回执后也按同一条链交付。下面省略不相关的请求。`[A]`

```mermaid
sequenceDiagram
    participant T as Thinker
    participant S as 接收 Stage
    participant A as Talker 调度器
    T->>S: 首块的描述符与 token_id
    Note over S: 开始读取隐藏向量，记录任务 F1
    T->>S: 第二块带一个 token
    Note over S: 小块已读完，交付要等 F1
    S-->>T: 首块读取成功，回 ACK
    S->>A: 先交付首块，完成 F1
    S->>A: 再交付第二块
```

这里的等待只约束同一请求的同一来源。[上游测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_stage_streaming.py#L683-L780)把两个请求的小块放进同一批，只有存在前驱的那条需要等。全局串行交付也能保序，但一个大块会拖住其他请求。`[A][D]`

### 5.2 为什么遇到慢客户端，Coordinator 宁可整条失败也绝不丢单块？

Coordinator 的多个流共享一份[积压预算](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/config/schema.py#L652-L662)，默认 **1 GiB**，配置 `null` 可关闭。超过预算时，[queue_stream_message](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/coordinator.py#L1608-L1670)按读端空闲时间，依次清空最久未读的非空流，直到降至预算内。受影响的请求收到 `QueueFullError`。这样避免在同一段音频中间悄悄丢块。`[A]`

**客户端要先判断失败发生在哪一步。** 对 `/v1/audio/speech` 的 SSE 客户端，HTTP 状态只覆盖响应开始这一刻。[首包前与部分输出的测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/serve/test_openai_api.py#L2436-L2495)、[断言](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/serve/test_openai_api.py#L2569-L2588)和[流内错误处理](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/speech_streaming.py#L223-L253)给出下列区别。`[A]`

| 故障时刻 | 服务端表现 | 客户端可采取的措施 `[D]` |
| :--- | :--- | :--- |
| 响应头尚未发送 | 队列过载可返回 HTTP 503 和 JSON 错误 | 核对请求是否可重试、剩余超时与重复提交风险，再决定是否退避 |
| SSE 已建立，尚无音频 | 已发送的状态码不能改变。接收 `error` 或 `speech.audio.error` 事件 | 按流内事件结束请求，记录错误码，不能只检查 HTTP 200 |
| 已收到部分音频 | 同一条流中的错误带 `partial_audio=true`、`action="discard"` | 标记结果不完整，丢弃未播缓存，已播进度交给上层处理，防止自动重播 |

<details class="ch02-note">
<summary>核对 <code>AggregatedInput</code> 动态 Fan-in、多终止合并与发送端批冲刷契约</summary>

- **Fan-out / Fan-in 动态裁剪（`pipeline/stage/input.py`）** `[A][B]`：每个 Stage 须且只能声明 `next` 与 `terminal=True` 之一；`route_fn` 返回 `next` 子集并配 `project_payload` 裁掉冗余大张量。多前驱 Stage 用 `AggregatedInput`（静态超集 `wait_for` + `merge_fn` + 动态 `wait_for_fn` / `expected_sources_fn`，如纯音频不等待 `image_encoder`）；`normalize_expected_sources()` 强校验预期集非空且为 `wait_for` 子集，待 `set(pending[req]) == expected_sources` 精确相等时原子弹出并调用 `merge(inputs)` 交给 `Stage.execute`。
- **Coordinator 多终止汇聚** `[A][B]`：`handle_completion()` 将物理实例名（如 `code2wav@r1`）归一化为逻辑 Stage 名写入 `partial_results`，待静态 `terminal_stages` 或动态 `terminal_stages_fn` 预期出口全齐后合并解析 Future。
- **生产端批冲刷与消费端 `StreamQueue`** `[A][B]`：`drain_outbox_external()` 每轮最多抽 `64` 条，连续同进程流走 `send_local_stream_chunks()`，跨进程小 CPU 块（`<= 16 KiB` 且 metadata 无张量）聚为列式 `StreamChunkBatchMessage`；**遇到需 `await` 的大块/IPC/Relay 前必须先强制冲刷挂起批包**防乱序。`StreamQueue` 维护无界队列及上限 `10,000`（超限裁至 `5,000`）的有界 `closed` 集合防迟到块重开已中止流；`route_result()` 先向 `stream_targets` / `stream_done_to_fn` 发 `DataReadyMessage(is_done=True)` 触发下游投递 `stream_done`。

</details>

---

## 6. 进程如何分批启动、停止和取消请求？

无论单进程还是多卡跨进程，底层均由 **`MultiProcessPipelineRunner`** 统一编排 `[A][B]`：父进程在 `prepare_pipeline_runtime()` 一次性完成 SPG 编译、Unix Socket `sun_path` 长度检查（默认预算 `100` 字符）与端点分配后 `spawn` 子进程（子进程永不重编）；TP Stage 每 rank 占一进程，由 `NcclPortAllocator` 分配独立 NCCL 端口，**仅 Rank 0（`leader`, `owns_external_io=True`）连接外部 ZMQ 并向 Follower 扇出 `TPWorkMessage` 与 Abort** `[A][B]`。

[spawn_waves 与 shutdown_waves](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1014-L1079)按依赖决定启动波次。需要探测空闲显存的引擎先启动，同卡其他组后启动。若启用了[通过校验的权重共享组](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/weight_share.py#L233-L266)，Follower 最后启动。下图给出三类都存在的例子，空波次会被省略。停机时只要求 Follower 先退出。`[A]`

```mermaid
flowchart TB
    W1["先探测可用显存的引擎组"] -->|"全部就绪，KV 预算已确定"| W2["同卡辅助进程组"]
    W2 -->|"Leader 提供权重"| W3["共享权重的 Follower"]
    W3 -.->|"停机时先释放引用"| SD["再关闭 Leader"]
```

[monitor_children](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1081-L1121) 每轮等待 5 秒，检查子进程、`failure_event` 与 MPS 服务的健康。子进程出错可能触发 `fail_runtime()`，导致整个管线停机。需要实例级故障切换时，应把独立服务实例和路由也列入部署设计。`[A][D]`

<details class="ch02-note">
<summary>核对取消广播、代数防串扰（Generation Guard）与五类故障传播矩阵</summary>

| 异常 / 取消场景 | 触发与控制面路径 | 清理语义与防死锁/防串扰铁律 |
| :--- | :--- | :--- |
| **主动取消 / 断连（Abort）** | `Client.abort()` / `finally` $\to$ `Coordinator.abort()`（`abort_tasks` + `asyncio.shield` 去重）$\to$ ZMQ `PUB/SUB` 广播 `AbortMessage` $\to$ 各 Stage `abort_listener()`（TP Leader 额外 `fanout_abort`）$\to$ `Stage.on_abort()`。 | 记入有界 `aborted`（10k 裁至 5k），执行 `comm.cleanup`、`clear_request_state` 与 `scheduler.abort`。**TP 安全例外**：`requires_tp_work_fanout=True` 时绝不在中途跳过已扇出工作，须跑完当前步杜绝 NCCL 死锁 `[A]`。 |
| **代数防串扰（Generation）** | Coordinator 每次准入递增单调 `next_request_generation`，随控制消息全链路透传。 | `Stage` 经 `is_stale_request_generation()` 与 `is_retired_stream_request()` 丢弃复用 `request_id` 时的过期迟到包（并释放/回执 Relay 槽）`[A]`。 |
| **单请求错误（Fail-fast）** | Scheduler 推 `error` 或 Relay 读失败 $\to$ `send_failure()` 发 `CompleteMessage(success=False)`。 | Coordinator 立即置 `FAILED` 并广播 `AbortMessage` 释放其余分支（广播失败则暂留 ID/名额）。TP Follower 出错因无外部 IO 权限直接抛 `RuntimeError` 触发进程级失败 `[A]`。 |
| **Scheduler 线程崩溃** | 守护线程未捕获异常 $\to$ `failure_event` $\to$ `Stage.handle_scheduler_crash()`。 | 对全部 `active_requests` 发失败 `CompleteMessage` 并 `comm.cleanup()`，触发父进程全管线停机 `[A]`。 |
| **过载 / 卸荷 / 超时** | 检查准入、全局流积压、透传服务、`UMMContext.shed()` 与 `timeout_s`。 | 响应前过载或卸荷可映射 HTTP 503，UMM 超时 `expired` 可为 500。已开始发送的语音 SSE 见 §5.2，须处理流内错误。`[A][B]` |

</details>

---

## 7. 设计文档与固定快照的三处差别

对读[管线文档](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/pipeline.md?plain=1#L85-L110)和[通信文档](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/communication.md?plain=1#L65-L106)时，要把简化接口和运行时线协议区分开。下表以 `a75eaf948` 为准。`[A][B]`

| 演进点 | 官方 HTML 文档描述 `[B]` | 固定提交的实现 `[A]` | 工程动因与兼容性说明 |
| :--- | :--- | :--- | :--- |
| **1. `DataRef.header` 编码格式** | `communication.html` 称去除张量后的 `StagePayload` 序列化 `header` 使用 **base64 编码字符串**传递。 | [data_ref.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/data_ref.py#L186-L201) 已改为直接存放 **原生二进制 `bytes`**，通过 MessagePack `use_bin_type=True` 直传。 | 消除 33% 的 base64 体积膨胀与编解码 CPU 开销；源码同时保留了对旧发送端 base64 `str` 的向下兼容解码路径。 |
| **2. 小 CPU 流块（`<= 16 KiB`）内联形态** | `communication.html` 称小 CPU 流块作为内联信封随单条 `DataReadyMessage` 发送。 | [stage/runtime.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3093-L3112) 进一步将其演进为跨请求按目标聚包的列式 **`StreamChunkBatchMessage`**（`BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 * 1024`）。 | 在单次 `drain_outbox`（至多 64 条）内将多个小块合并为 1 次 ZMQ `send`，显著压低高并发语音推流下的系统调用频次。 |
| **3. `OutgoingMessage.type` 消息枚举** | `pipeline.html` 仅展示 `result`、`stream`、`error` 三种核心业务类型。 | [stage/runtime.py](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2251-L2332) 源码已扩展 **`admitted`**（异步准入登记）、**`kv_transfer`**（配合 `CudaIpcRelay` 分页 KV 直传）与 **`wakeup`**（唤醒 outbox 排空）三类内部控制类型。 | 支撑 EPD 分离分页 KV 传输与异步调度器解耦唤醒，对外仍完全维持纯 IO 壳抽象。 |

---

## 8. 本章小结与下章导读

沿一次请求排查问题，先判断准入与副本绑定，再看 Stage 是否按序交付，最后看具体调度器和模型前向。断连场景还要单独核对客户端实际收到的最后一个事件。

下一章区分普通张量池与分页 KV 的发送协议，并解释 Dual AR 把 Slow 和 Fast 两段合入一张 CUDA Graph 后，为什么还要单独测量编译带来的增量。见[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)。

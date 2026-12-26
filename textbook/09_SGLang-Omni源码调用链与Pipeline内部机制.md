# 第 09 章：SGLang-Omni 源码调用链与 Pipeline 内部机制

## 1. 一条请求怎样穿过极简四层栈，而不被五种异构模型拖垮？

**请求从 HTTP 走到模型前向，依次经过 Coordinator、Stage、Scheduler 和 ModelRunner。** 每一层的职责都对应一类要单独排查的等待。准入慢查 Coordinator，传输慢查 Stage 和通信引擎，排批慢查 Scheduler，算子慢查 ModelRunner。`[D]`

在早期版本里，一条请求从 HTTP 走到 `torch.forward` 要穿越 `Stage → Worker → Executor → Engine` 等 8–10 层职责重叠的封装，既拖慢热路径又让接新模型极其痛苦；经 [Issue `#188`](https://github.com/sgl-project/sglang-omni/issues/188) 重构后，主干被彻底压平为极简四层（前端再包一层薄的 `HTTP API → Client`）`[A][B]`。

**用一次流式回复区分三类对象。**
- `OmniRequest` 记录用户输入、参数与副本绑定。
- `StagePayload` 携带阶段之间传递的数据。
- `IncomingMessage` 和 `OutgoingMessage` 在阶段内连接事件循环与 Scheduler 线程，按请求标识与消息类型分发任务。

**两个最容易踩中的概念误区**：
- **别把 [create_app](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/openai_api.py#L230-L269) 当成“一键启动管线”**：它只构造 FastAPI 路由对象；真正编译拓扑、拉起全部子进程并托管生命周期的是 [launch_server](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/launcher.py#L1095-L1135) `[B]`。
- **进程分组与故障隔离**。父进程检查子进程和 MPS 服务的健康状态，每轮等待 5 秒。发现子进程失败会调用 `fail_runtime()` 停整条管线。若业务要求故障切换，需要额外独立实例及路由策略。[监控实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1081-L1121) `[A][D]`

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒源码骨架速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) → **本章** → 下游 [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：父进程解析拓扑 → 按依赖启动进程 → Stage 组织收发和调度器线程 → 按请求与上游来源保序，慢消费者超限时按流处理。
- **反事实警示（违背契约后果）**：若在 TP Stage 收到 `AbortMessage` 时中途跳过已扇出的 `TPWorkMessage`，各 TP Rank 将立即陷入 NCCL 集体通信死锁；若 Coordinator 在流式背压超 `1 GiB` 时按单块丢弃而非整条驱逐最久空闲流，下游声码器将直接输出损坏爆音；若停机时先停 `weight_share` Leader 再停 Follower，Follower 的 CUDA IPC 别名显存将触发存活告警异常中止 `[A][B]`。
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注。

| 模块 / 机制 | 源码入口与核心类 | 一句话核心契约 | 证据 |
| :--- | :--- | :--- | :---: |
| **HTTP API & Client** | `serve/openai_api.py`, `serve/launcher.py`, `client/client.py` | `create_app()` 只建 FastAPI 壳，`launch_server()` 管全生命周期；`Client` 统一构建 `OmniRequest`、聚合 chat/SSE 与流式 `audio/pcm`。 | `[A][B]` |
| **Coordinator** | `pipeline/coordinator.py` (`Coordinator` 继承 `SessionGraphRunner`) | 校验 `max_in_flight`、固化 `replica_bindings`、递增单调 `generation`、多终止 Stage 合并、1 GiB 流积压**整条驱逐**最久空闲流、全局 Abort 广播。 | `[A][B]` |
| **Stage (纯 IO 壳)** | `pipeline/stage/runtime.py` (`Stage`) | 运行在 asyncio 循环，对 Scheduler 类型完全透明，仅经 `inbox`/`outbox`（每轮最多抽 `64` 条）通信；支持单实例 `http_routes` Unix Socket ASGI 透传。 | `[A][B]` |
| **5 类代表性 Scheduler** | `scheduling/`（专属守护线程 `scheduler-<name>`） | `OmniScheduler`（AR + DFlash/EAGLE3）、`SimpleScheduler`（非 AR）、`SessionScheduler`（单游标 / 聚批）、`UMMController`（循环多 phase）、`Code2WavScheduler`（流式声码器）。 | `[A][B]` |
| **Fan-in 与保序** | `stage/input.py` (`AggregatedInput`), `stage/runtime.py` | 静态超集 `wait_for` + 动态非空子集 `wait_for_fn`；以 `(request_id, from_stage)` 维护 `receive_lane_tails` Future 链，允许并发 Relay 读但交付严格 FIFO。 | `[A][B]` |
| **进程与波次** | `pipeline/mp_runner.py`, `pipeline/stage_workers.py` | 父进程预编译后 `spawn`（子进程不重编译）；`spawn_waves()` 先 KV 引擎→同卡辅助→`weight_share` Follower，共享组停机先停 Follower；无单进程容错（5s 巡检任亡即全停）。 | `[A][B]` |

</details>

---

## 2. 一条请求如何从 HTTP 走到 `model.forward()`？

SGLang-Omni 把**服务启动编译**与**单请求热路径**彻底分开——父进程只在启动期一次性把 SPG 拓扑编译完毕，运行期子进程只管埋头跑数据 `[A][B]`：

- **服务启动链**：`CLI (sgl-omni serve / sglang_omni/cli/serve.py)` $\to$ `PipelineConfig` $\to$ `launch_server()` (`serve/launcher.py`) $\to$ `prepare_pipeline_runtime()` (`pipeline/runtime_config.py`) $\to$ `MultiProcessPipelineRunner.start()` (`pipeline/mp_runner.py`) $\to$ `Coordinator` $\to$ `Client` $\to$ `FastAPI / Uvicorn`
- **请求执行链**：`HTTP Request` $\to$ `FastAPI Route (serve/openai_api.py)` $\to$ `Client (client/client.py)` $\to$ `Coordinator (pipeline/coordinator.py)` $\to$ `Stage (pipeline/stage/runtime.py)` $\to$ `Scheduler (专用线程)` $\to$ `ModelRunner` $\to$ `model forward` $\to$ `Coordinator 汇总/流式转发` $\to$ `Client 聚合/编码` $\to$ `HTTP JSON / SSE / raw PCM`

```mermaid
flowchart TB
    subgraph BOOT["1 · 启动期（父进程一次性编译拓扑）"]
        direction LR
        CLI["CLI sgl-omni serve\nPipelineConfig"] --> LCH["launch_server()"]
        LCH --> PREP["prepare_pipeline_runtime()\n拓扑编译 / 副本展开 / 端点分配"]
        PREP --> MPR["MultiProcessPipelineRunner\nspawn_waves() 拉起 Worker"]
    end

    subgraph REQ["2 · 运行期（请求七级调用链）"]
        direction TB
        API["HTTP API (openai_api.py)\n/v1/chat/completions, /v1/audio/speech"] --> CLT["Client (client.py)\nbuild_omni_request()"]
        CLT --> CRD["Coordinator (coordinator.py)\n准入 / replica_bindings / generation"]
        CRD -->|"ZMQ PUSH SubmitMessage"| STG["Stage 纯 asyncio IO 壳 (stage/runtime.py)\nInputHandler + StreamQueue"]
        STG -->|"scheduler.inbox"| SCH["Scheduler 专用线程\nOmni / Simple / Session / UMM / Code2Wav"]
        SCH --> MR["ModelRunner\nThinker / Talker → model.forward()"]
        MR -->|"scheduler.outbox (batch ≤ 64)"| STG
        STG -->|"Complete / StreamMessage"| CRD
    end

    subgraph ASGI["3 · Stage 自托管 ASGI 旁路（http_routes）"]
        direction LR
        API2["主 HTTP 进程\n前缀路由匹配"] <-->|"Unix Socket ASGI 双向透传\n{base_dir}/http_{stage}.sock"| UDS["Stage 专属 ASGI 线程\nscheduler.http_app()"]
    end

    BOOT -.->|"托管全生命周期"| REQ
    REQ -.->|"单实例原生引擎透传"| ASGI
```

入口层有两处特别巧妙的工程边界 `[A][B]`：
1. **`create_app()` 路由范围**：`openai_api.py` 中的 `create_app()` 仅构建 FastAPI 应用壳，暴露以下两类路由（不编译 Pipeline，不挂载单进程 profiling 路由）：
   - 业务与健康路由：`/health`、 `/v1/models`、 `/v1/chat/completions`、 `/v1/audio/speech`；
   - 缓存与性能剖析路由：`/flush_cache`、 `/cache_stats`、 `/start_profile`、 `/stop_profile`、 `/start_request_profile`、 `/stop_request_profile`。
2. **不污染主进程的原生引擎接入（`http_routes`）**：当某个 Stage 封装了自带 HTTP API 的独立引擎时，只需配置 `http_routes`（限单实例），Stage 就会在汇报 `ready` **之前**启动独立 ASGI 线程监听 Unix Socket `{base_dir}/http_{stage.name}.sock` 并预跑 `lifespan`；主 HTTP 进程将匹配前缀双向流式透传过去，Stage 停服时立返 **`HTTP 503`** `[A][B]`。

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

## 3. 纯 IO 壳 `Stage` 怎么做到既不碰模型计算、又不乱序？

`Stage` 类的构造签名一眼就能看出它的**极致薄壳化**（Thin Pure-IO Shell）哲学 `[A][B]`：

```python
class Stage:
    def __init__(self, name, control_plane, relay, get_next, input_handler,
                 scheduler, stream_targets, same_gpu_targets):
        self.scheduler = scheduler
```

一个 `Stage` 从拉起到关停严格走完四步生命周期：**① 进程内安全构建**（注册防孤儿钩子 + 预热 CUDA IPC 槽 + 受每卡 `gpu_startup_lock` 串行保护，故同卡多 Stage 冷启动耗时从并行 `max` 退化为串行 `sum`）→ **② 启动就绪**（绑定 ZMQ、拉起 `scheduler-<name>` 线程并等待预热就位、先启 `http_routes` 再亮 `ready_event`）→ **③ 三协程并发主循环**（监听 Abort、每轮最多抽 `64` 条 outbox、收发业务/TP 控制消息）→ **④ 严格六步有序停机**（先断外部 HTTP → 停接收任务 → 排空 Profiler → 停 Scheduler 线程 → 冲刷最后 outbox → 逆序关通信）`[A][B]`。

<details class="ch02-note">
<summary>核对 <code>Stage</code> 四阶段启动、主循环与六步有序停机源码细节</summary>

- **阶段 1 · 进程内安全构建（`stage_process_main → run_process`）** `[A]`：① 第一时间注册 `kill_itself_when_parent_died()` 防僵尸 GPU 进程；② 调用 `prewarm_cuda_ipc_export()` 预固定 CUDA IPC 槽防 PyTorch 全局 refcounter 被重置；③ 逐个 `construct_stage()` 注册进 `LocalStageDispatcher`，同卡多 Stage 的 Scheduler 构建受 `gpu_startup_lock` 串行化保护。
- **阶段 2 · 启动就绪（`Stage.start()`）** `[A][B]`：① 启动 `control_plane.start()`（ZMQ `PULL` / Coordinator `PUSH` / Abort `SUB`）与 `comm.start()`；② 拉起守护线程 `scheduler-<stage_name>`，执行 `warm_up_serving_thread()` 待 `serving_thread_ready` 置位后进 `scheduler.start()`；③ 若有 `http_routes`，在亮 `ready_event` **前**完成 Unix Socket ASGI 服务与 `lifespan` 启动。
- **阶段 3 · 异步事件主循环（`Stage.run()`）** `[A]`：同进程多 Stage 经 `asyncio.gather` 共享事件循环，各自并发跑 3 条协程——`abort_listener()`（听 ZMQ `SUB`）、`drain_outbox()`（按 `_OUTBOX_DRAIN_BATCH_SIZE = 64` 批量抽取发送）与 `control_plane.recv()`（TP `leader` 将 `ShutdownMessage` / `FreezeGCMessage` / `ProfilerStart/StopMessage` / `AdminMessage` 经 `tp_fanout.fanout_control()` 扇出给 follower；TP follower 收到 `TPWorkMessage` 直接 `execute()`；业务消息入 `handle_message()`）。
- **阶段 4 · 严格六步有序停机（`Stage.stop()`）** `[A]`：① 先关 `http_server` 截断外部流量；② 取消并等待 `receive_tasks` 与 `receive_lane_tails`；③ 排空 Profiler 异步操作；④ 调用 `scheduler.stop()` 并 join 线程（常规设 `5.0 s` 超时；**开启 speculative overlap 时不设固定短超时，交由父进程总截止期兜底**防 profiling 落盘被强杀）；⑤ `finish_outbox_drain()` 冲刷残留结果；⑥ 逆序释放 `control_plane`、`tp_fanout`、`comm` 与 recorder。

</details>

---

## 4. 五类透明可插拔 Scheduler 与两类 `ModelRunner`

下表挑出 **5 类代表性调度器**，共同遵循[消息接口](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/scheduling/message.py#L40-L76)。声码器和多轮控制器的实现在具体模型或管线目录下。`[A]`

| Scheduler 家族 | 典型适用 Stage | 核心调度循环与状态管理机制 | 关键工程约束与故障边界 |
| :--- | :--- | :--- | :--- |
| **`OmniScheduler`** | Thinker、Talker、TTS Slow AR 等自回归阶段 | 组合复用上游 SGLang Scheduler 的 continuous batching、Paged KV、prefill/decode 调度与 Radix/Tree Cache，而将 Omni 传输与流式簿记留在外部。 | **显式禁用上游 `event_loop_overlap`**（直接抛异常，因上游 overlap 无法感知 Omni chunk 边界）；携带 speculative worker 时改用 `event_loop_spec_overlap` `[B]`。 |
| **`SimpleScheduler`** | Preprocessing、AuT/SigLIP2 编码器、聚合、文本 Decode | 无 KV Cache 与复杂批调度；极简循环 `inbox.get() -> compute / batch_compute -> outbox.put(result or error)`，支持可选本地聚批。 | 单请求计算异常直接包装为 `OutgoingMessage(type="error")` 触发 Coordinator Fail-fast `[B]`。 |
| **`SessionScheduler`** | 持久会话状态阶段（全双工 / 交互式音频单元） | 每个请求对应 `open`、`append` 或 `close`；每 Session 维护**单一游标**保证按到达顺序串行推进。支持 `SessionHooks`（多并发 worker 分治不同 Session）与 `BatchedSessionHooks`（`append_batch` 聚批就绪 Session 最早 unit，空闲最多等 `gather_window_ms`，`0` 表示不等）。 | 超出 `max_state_bytes_per_session` **仅终止该单个 Session**；`append_batch` 抛异常仅终止该批内 Session，批外 Session 正常存活 `[B]`。 |
| **`UMMController`** | 交替多阶段理解-生成-检视（Unified Multimodal）入口 `orchestrator` | 在主 Stage 图上循环调度普通 phase Stage：`orchestrator → reasoner → orchestrator → generation → … → output`。通过 `UMMAdapter` 四回调驱动，支持并行派发多 phase 且乱序返回按模型序暂存再发。 | 静态校验拓扑与 5 项正数硬边界；支持 **`UMMContext.shed()`（HTTP 503）** vs **超时 `expired`（HTTP 500）** `[B]`。 |
| **[Code2WavScheduler](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L231-L249)** | Qwen3-Omni 的流式声码器。Fish 使用[S2ProVocoderScheduler](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/streaming_vocoder.py#L40-L56) | 三消息状态机：`new_request` 初始化每请求音频滑窗状态 $\to$ `stream_chunk` 增量解码离散音频 code 块 $\to$ `stream_done` 刷出尾部缓冲并发送最终结果。 | 需与上游 `StreamQueue` 配合保持 chunk 严格有序，绝不允许中途丢块 `[B]`。 |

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

### 4.3 同一反馈模式为何有不同的 ModelRunner 实现？

调度器将一批请求交给 Runner。多模态理解要把视觉与音频嵌入注入前向，音频生成还要把本步生成的码本反馈给下一步。`[B]`
- [Qwen3OmniThinkerModelRunner](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/thinker_model_runner.py#L43-L67) 继承 `ThinkerModelRunner`，为多模态输入准备前向数据。`[A]`
- [QwenTalkerModelRunner](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L98-L193) 在解码前准备反馈，在解码后发出码本。Fish 使用独立的 [FishS2ProModelRunner](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/model_runner.py#L105-L170)。`[A]`
- [设计文档](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/pipeline.md?plain=1#L218-L241)用 `FeedbackARModelRunner` 和 `FeedbackStrategy` 抽象上述共性。三个示意钩子适合解释单阶段内的反馈。按类名跟踪固定快照时，应从上面两个模型各自的实现进入。跨 Stage 反馈另受通信与排队约束。`[B]`

---

## 5. 请求怎样保序，怎样处理慢消费者？

### 5.1 为什么小块快、大块慢，音频却不会错位乱序？（`receive_lane_tails`）

假设上游连发同一请求的 Chunk 1（大块，走 Pooled IPC / SHM 读得慢）和 Chunk 2（小块，几微秒读完）。如果接收端每来一条消息就盲目并发读完直接入队，Chunk 2 会反超 Chunk 1 把语音撕碎。

[Stage.schedule_receive_task](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L659-L721) 按 `(request_id, from_stage)` 将任务挂到 `receive_lane_tails` 链。Relay 读取可以并发，[交付前等待前驱](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L850-L886)保证同一条链内有序，不要求不同请求之间同步。`[A]`

```mermaid
sequenceDiagram
    participant U as 上游 Stage (from_stage)
    participant S as 下游 Stage (asyncio loop)
    participant T1 as Receive Task 1 (大块 Chunk 1)
    participant T2 as Receive Task 2 (小块 Chunk 2)
    participant Q as StreamQueue / InputHandler

    U->>S: DataReadyMessage (Chunk 1)
    S->>T1: 挂入 lane=(req, from_stage) 尾节点 tail=F1
    U->>S: DataReadyMessage (Chunk 2)
    S->>T2: 挂入同一 lane, 前驱 pred=F1, 新尾 tail=F2
    par 并发执行耗时 Relay 读取
        T1->>T1: 异步读取大块 Relay (慢)
    and
        T2->>T2: 异步读取小块 Relay (快, 先读完)
    end
    T2->>T2: await wait_for_receive_predecessor(F1) 阻塞等待
    T1->>Q: 交付 Chunk 1 并触发 F1.set_result()
    T2->>Q: F1 就绪, 立即交付 Chunk 2 并触发 F2.set_result()
```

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

- **Fan-out / Fan-in 动态裁剪（`pipeline/stage/input.py`）** `[A][B]`：每个 Stage 须且只能声明 `next` 与 `terminal=True` 之一；`route_fn` 返回 `next` 子集并配 `project_payload` 裁掉冗余大张量。多前驱 Stage 用 `AggregatedInput`（静态超集 `wait_for` + `merge_fn` + 动态 `wait_for_fn` / `expected_sources_fn`，如纯音频不等待 `image_encoder`）；`normalize_expected_sources()` 强校验预期集非空且为 `wait_for` 子集，待 `set(pending[req]) == expected_sources` 精确相等时原子弹出并调用 `merge(inputs)` 推入 `scheduler.inbox`。
- **Coordinator 多终止汇聚** `[A][B]`：`handle_completion()` 将物理实例名（如 `code2wav@r1`）归一化为逻辑 Stage 名写入 `partial_results`，待静态 `terminal_stages` 或动态 `terminal_stages_fn` 预期出口全齐后合并解析 Future。
- **生产端批冲刷与消费端 `StreamQueue`** `[A][B]`：`drain_outbox_external()` 每轮最多抽 `64` 条，连续同进程流走 `send_local_stream_chunks()`，跨进程小 CPU 块（`<= 16 KiB` 且 metadata 无张量）聚为列式 `StreamChunkBatchMessage`；**遇到需 `await` 的大块/IPC/Relay 前必须先强制冲刷挂起批包**防乱序。`StreamQueue` 维护无界队列及上限 `10,000`（超限裁至 `5,000`）的有界 `closed` 集合防迟到块重开已中止流；`route_result()` 先向 `stream_targets` / `stream_done_to_fn` 发 `DataReadyMessage(is_done=True)` 触发下游投递 `stream_done`。

</details>

---

## 6. 进程如何分批启动、停止和取消请求？

无论单进程还是多卡跨进程，底层均由 **`MultiProcessPipelineRunner`** 统一编排 `[A][B]`：父进程在 `prepare_pipeline_runtime()` 一次性完成 SPG 编译、Unix Socket `sun_path` 长度检查（默认预算 `100` 字符）与端点分配后 `spawn` 子进程（子进程永不重编）；TP Stage 每 rank 占一进程，由 `NcclPortAllocator` 分配独立 NCCL 端口，**仅 Rank 0（`leader`, `owns_external_io=True`）连接外部 ZMQ 并向 Follower 扇出 `TPWorkMessage` 与 Abort** `[A][B]`。

[spawn_waves 与 shutdown_waves](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1014-L1079)按依赖决定启动波次。需要探测空闲显存的引擎先启动，同卡其他组后启动。若启用了[通过校验的权重共享组](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/weight_share.py#L233-L266)，Follower 最后启动。下图给出三类都存在的例子，空波次会被省略。停机时只要求 Follower 先退出。`[A]`

```mermaid
flowchart LR
    W1["Wave 1: 主力引擎组\n(依赖空闲显存探测 KV 容量\n及无卡冲突的其他组)"] -->|"ready_event 全部置位"| W2["Wave 2: 同卡共置组\n(与 Wave 1 共享同一张 GPU 的\n辅助 Stage / Vocoder 进程组)"]
    W2 -->|"ready_event 全部置位"| W3["Wave 3: Weight-Share Followers\n(依赖 Leader CUDA IPC 权重句柄\n别名挂载不可变参数)"]
    W3 -.->|"共享组停机"| SD["先停 Follower，再停 Leader 与其他组"]
```

等待波次就绪（`wait_wave_ready()`）期间，父进程每秒核查存活并监控共享 **`startup_progress` 计数器**（每次 `torch.compile` 或等 `gpu_startup_lock` 递增），防重型冷编译被误判假死；停机（`shutdown_waves()`）严格**先关全部 Follower，最后关 Leader** `[A]`；运行期 `monitor_children()` 每 **`5 s`** 巡检子进程、`failure_event` 与 MPS 健康，任一进程异常即 `fail_runtime()` 全管线停机 `[A][B]`。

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

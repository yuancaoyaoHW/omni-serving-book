# 第 09 章 SGLang-Omni 源码调用链与 Pipeline 内部机制

> **本章定位**：深入 `sgl-project/sglang-omni` 主干源码与官方开发者架构文档，完整解剖一条请求如何穿过 `HTTP API → Client → Coordinator → Stage → Scheduler → ModelRunner → model forward` 七级链路（以及单实例 `http_routes` Unix Socket ASGI 零 import 透传路径）；逐层拆解纯 IO 壳 `Stage` 生命周期、**5 类透明可插拔 Scheduler**（含 `OmniScheduler` 的 DFlash/EAGLE3 约束与 `UMMController` 交替多阶段编排）、**DAG Fan-in 与每通道 FIFO 保序**、**流式传播与 1 GiB 整流背压驱逐**、`MultiProcessPipelineRunner` 波次启停、以及取消/Fail-fast/代数守卫机制，最后透明审计官方文档与 `main` 分支源码的三处最新演进差异。
>
> **证据分级约定**：`[A]` 上游 `sgl-project/sglang-omni`（`main` 分支）20+ 核心源码文件核验（`coordinator.py`, `stage/runtime.py`, `stage/input.py`, `stage/stream_queue.py`, `mp_runner.py`, `stage_workers.py`, `proto/request.py`, `proto/messages.py` 等）；`[B]` 官方开发者参考文档（`main.html`, `pipeline.html`, `apiserver_design.html`, `config.html`, `process_topology.html`）及维护者 Issue `#188` 重构笔记；`[C]` 基于代码契约的系统推演；`[U]` 未公开或分支特定边界。

---

> **系统定位锚（Macro ↔ Micro）**  
> - **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) → **本章** → 下游 [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)  
> - **核心因果主链**：SPG 五元组静态预编译 → `MultiProcessPipelineRunner` 波次拉起进程与端点 → `Stage` 纯异步 IO 壳隔离控制面/Relay IO 与后台 Scheduler 线程 → 既支撑 5 类异构 Scheduler 零侵入接入，又保证并发 IO 下严格 FIFO 与不坏音流的整流背压  
> - **反事实警示（违背契约后果）**：若在 TP Stage 收到 `AbortMessage` 时中途跳过已扇出的 `TPWorkMessage`，各 TP Rank 将立即陷入 NCCL 集体通信死锁；若 Coordinator 在流式背压超 `1 GiB` 时按单块丢弃而非整条驱逐最久空闲流，下游声码器将直接输出损坏爆音；若停机时先停 `weight_share` Leader 再停 Follower，Follower 的 CUDA IPC 别名显存将触发存活告警异常中止 `[A][B]`。

---

## 1. 本章技术目标与 60 秒速查卡

在 SGLang-Omni 早期架构中，一条请求从 HTTP 入口走到 `torch.forward` 曾经要穿过 **8–10 层**调用栈，其中 `Stage → Worker → Executor → Engine` 四层职责严重重叠，既拖累热路径延迟又令新增模型举步维艰 `[B]`。通过维护者主导的重构（[Issue `#188`](https://github.com/sgl-project/sglang-omni/issues/188)），运行时被大刀阔斧地收敛为克制的四层执行栈：`Coordinator → Stage → Scheduler → ModelRunner`，再在前端包裹薄而清晰的 `HTTP API → Client` 适配层 `[A][B]`。

读完本章后，你将能够：

1. **打通源码级启动链与执行链**：清楚区分 `create_app()` 与 `launch_server()`、看懂 `http_routes` 如何用 Unix Socket 托管第三方原生 ASGI 应用，并准确说出框架层目录与 `models/<model>/` 7 文件契约以及声明式配置三消费组边界。
2. **掌握纯 IO 壳 `Stage` 的线程与协程模型**：理解 `Stage` 为何绝不对 Scheduler 类型做分支判断、同卡 `gpu_startup_lock` 为何会让冷启动时间从 `max` 退化为 `sum`，以及 6 步有序停机排空顺序。
3. **精通 5 类 Scheduler 与 2 类 `ModelRunner`**：尤其掌握 `OmniScheduler` 对上游 `event_loop_overlap` 的禁用理由、DFlash/EAGLE3 4 项启动硬校验、`UMMController` 主动 `shed()`（503）vs 超时（500）语义，以及 `FeedbackARModelRunner` 的 3 方法 `FeedbackStrategy`。
4. **理清 DAG Fan-in、每通道保序与流式背压**：读懂 `AggregatedInput` 动态裁剪、`receive_lane_tails` Future 链保序、`drain_outbox_external`（每批 `64` 条）冲刷契约、`StreamQueue` 与 Coordinator `1 GiB` 整条流驱逐。
5. **看清多进程波次启停与故障边界**：理解父进程预编译、3 阶段 `spawn_waves()` 与逆序 `shutdown_waves()`、TP Rank 0 独占外部 IO，以及“逻辑 Process 不是故障隔离边界”的运维含义。
6. **避开文档与 `main` 分支的版本坑**：掌握已核验的 3 处 HTML 文档与 `main` 源码演进差异。

### 60 秒源码骨架速查卡（Pipeline Internals Cheat Sheet）

| 模块 / 机制 | 源码入口与核心类 | 一句话核心契约 | 证据 |
| :--- | :--- | :--- | :---: |
| **HTTP API & Client** | `serve/openai_api.py`, `serve/launcher.py`, `client/client.py` | `create_app()` 只建 FastAPI 壳，`launch_server()` 管全生命周期；`Client` 统一构建 `OmniRequest`、聚合 chat/SSE 与流式 `audio/pcm`。 | `[A][B]` |
| **Coordinator** | `pipeline/coordinator.py` (`Coordinator` 继承 `SessionGraphRunner`) | 校验 `max_in_flight`、固化 `replica_bindings`、递增单调 `generation`、多终止 Stage 合并、1 GiB 流积压**整条驱逐**最久空闲流、全局 Abort 广播。 | `[A][B]` |
| **Stage (纯 IO 壳)** | `pipeline/stage/runtime.py` (`Stage`) | 运行在 asyncio 循环，对 Scheduler 类型完全透明，仅经 `inbox`/`outbox`（每轮最多抽 `64` 条）通信；支持单实例 `http_routes` Unix Socket ASGI 透传。 | `[A][B]` |
| **5 类 Scheduler** | `scheduling/`（专属守护线程 `scheduler-<name>`） | `OmniScheduler`（AR + DFlash/EAGLE3）、`SimpleScheduler`（非 AR）、`SessionScheduler`（单游标 / 聚批）、`UMMController`（循环多 phase）、`Code2WavScheduler`（流式声码器）。 | `[A][B]` |
| **Fan-in 与保序** | `stage/input.py` (`AggregatedInput`), `stage/runtime.py` | 静态超集 `wait_for` + 动态非空子集 `wait_for_fn`；以 `(request_id, from_stage)` 维护 `receive_lane_tails` Future 链，允许并发 Relay 读但交付严格 FIFO。 | `[A][B]` |
| **进程与波次** | `pipeline/mp_runner.py`, `pipeline/stage_workers.py` | 父进程预编译后 `spawn`（子进程不重编译）；`spawn_waves()` 先 KV 引擎→同卡辅助→`weight_share` Follower，停机逆序；无单进程容错（5s 巡检任亡即全停）。 | `[A][B]` |

---

## 2. 端到端源码调用链、核心协议类型与配置边界

### 2.1 服务启动链 vs. 请求执行链

SGLang-Omni 将**服务启动初始化**与**单请求执行热路径**清晰分离 `[A][B]`：

- **服务启动链**：
  `CLI (sgl-omni serve / sglang_omni/cli/serve.py)` $\to$ `PipelineConfig` $\to$ `launch_server()` (`serve/launcher.py`) $\to$ `prepare_pipeline_runtime()` (`pipeline/runtime_config.py`) $\to$ `MultiProcessPipelineRunner.start()` (`pipeline/mp_runner.py`) $\to$ `Coordinator` $\to$ `Client` $\to$ `FastAPI / Uvicorn`
- **请求执行链**：
  `HTTP Request` $\to$ `FastAPI Route (serve/openai_api.py)` $\to$ `Client (client/client.py)` $\to$ `Coordinator (pipeline/coordinator.py)` $\to$ `Stage (pipeline/stage/runtime.py)` $\to$ `Scheduler (专用线程)` $\to$ `ModelRunner` $\to$ `model forward` $\to$ `Coordinator 汇总/流式转发` $\to$ `Client 聚合/编码` $\to$ `HTTP JSON / SSE / raw PCM`

```mermaid
flowchart LR
    subgraph BOOT["启动期 (父进程一次性编译)"]
        direction TB
        CLI["CLI sgl-omni serve\nPipelineConfig"] --> LCH["launch_server()"]
        LCH --> PREP["prepare_pipeline_runtime()\n拓扑编译 / 副本展开 / 端点分配"]
        PREP --> MPR["MultiProcessPipelineRunner.start()\nspawn_waves() 拉起 Worker 子进程"]
    end

    subgraph REQ["运行期 (请求全链路)"]
        direction LR
        API["HTTP API\nopenai_api.py\n(/v1/chat, /v1/audio/speech)"] --> CLT["Client\nclient.py\nbuild_omni_request()"]
        CLT --> CRD["Coordinator\ncoordinator.py\n准入 / replica_bindings / generation"]
        CRD -->|"ZMQ PUSH SubmitMessage"| STG["Stage (纯 asyncio IO 壳)\nstage/runtime.py\nInputHandler + StreamQueue"]
        STG -->|"scheduler.inbox"| SCH["Scheduler (专用线程)\nOmni / Simple / Session\nUMM / Code2Wav"]
        SCH --> MR["ModelRunner\nThinker / FeedbackAR\n→ model.forward()"]
        MR -->|"scheduler.outbox (batch ≤ 64)"| STG
        STG -->|"Complete / StreamMessage"| CRD
        CRD --> CLT --> API
    end

    subgraph ASGI["Stage 自托管 ASGI 旁路 (http_routes)"]
        direction LR
        API2["主 HTTP 进程\n前缀路由匹配"] <-->|"Unix Socket ASGI 双向流透传\n{base_dir}/http_{stage}.sock"| UDS["Stage 专属 ASGI 线程\nscheduler.http_app()"]
    end

    BOOT -.->|"托管生命周期"| REQ
```

关于入口层的两处关键源码细节值得格外留意 `[A][B]`：
1. **`create_app()` vs `launch_server()`**：`openai_api.py` 中的 `create_app()` 仅构建 FastAPI 应用对象，暴露 `/health`、`/v1/models`、`/v1/chat/completions`、`/v1/audio/speech`、`/flush_cache`、`/cache_stats`、`/start_profile`、`/stop_profile`、`/start_request_profile`、`/stop_request_profile` 等路由，**并不编译或启动 Pipeline，也不挂载单进程 profiling 路由**；真正托管完整进程拓扑与服务生命周期的是 `launch_server()` `[B]`。
2. **Stage 自托管 ASGI 路由（`http_routes`）**：当某个 Stage 封装了自带 HTTP API 的外部或原生引擎时，无需把整个重型引擎 import 进主 HTTP 进程。只要在 `StageConfig` 上配置 `http_routes`（强制要求该 Stage 仅单实例运行），Stage 就会在向父进程汇报 `ready` **之前**调用 `scheduler.http_app()` 获取 ASGI 应用，在独立线程与事件循环中监听 Unix Socket `{base_dir}/http_{stage.name}.sock`，并预先完成 ASGI `lifespan` 启动；主 HTTP 进程将匹配前缀的 HTTP 请求转化为 ASGI 消息流双向透传（含客户端断连事件透传）；一旦该 Stage 停止服务，对应路由立即返回 **`HTTP 503`** 并附带停服原因 `[A][B]`。

### 2.2 核心协议数据结构与请求状态机

整条管线的数据流转围绕四组高度精炼的协议对象展开 `[A][B]`：

1. **`RequestState` & `RequestInfo`（Coordinator 请求状态机）**：
   - 5 种显式状态：`PENDING` $\to$ `RUNNING` $\to$ `COMPLETED` | `FAILED` | `ABORTED` `[B]`。
   - `RequestInfo` 追踪 `request_id`、`state`、`current_stage`、`terminal_stages: set[str] | None`、`counts_toward_admission: bool`（注意 **session close 与 persistent read 旁路准入计数**，防止满载时无法正常关闭会话！）、`result` 与 `error` `[A][B]`。
2. **`OmniRequest`、`StagePayload` & `RoutedPayloads`（跨 Stage 载荷契约）**：
   - `OmniRequest(inputs, params, metadata, replica_bindings)` 承载规范化请求及粘性副本绑定；`StagePayload(request_id, request, data)` 承载 Stage 间完整载荷（初始由 Coordinator 包装为 `StagePayload(data={"raw_inputs": request.inputs})`） `[A]`。
   - **瞬态非线协议字段**：源码 `proto/request.py` 中 `StagePayload` 还带有仅在接收端本地生效的 `prefetched_chunks: list[StreamItem]` 与 `prefetched_stream_done: bool`，二者被刻意排除在 `to_dict()` 之外，绝不进入跨 Stage 线协议 `[A]`。
   - **多目标独立载荷与循环状态保留**：需要向不同下游分支发送差异化载荷时，支持返回 `RoutedPayloads(payloads: dict[str, StagePayload], keep_request_state: bool = False)`；其中 `keep_request_state=True` 专门支撑循环编排（如 `UMMController`）在发包后继续保留本 Stage 上的请求状态 `[A]`。
   - **防大媒体引用滞留契约**：文档明文规定，把原始音频/图像转为规范化张量的前置 Stage 必须释放原始大体积媒体引用，禁止沿着后续 Stage 跳数一路携带 `[B]`。
3. **`IncomingMessage` & `OutgoingMessage`（Stage ↔ Scheduler 唯一边界）**：
   - `IncomingMessage(request_id, type: Literal["new_request", "stream_chunk", "stream_done"], data, generation)`（附带 `generation` 代数戳防陈旧消息串扰） `[A][B]`。
   - `OutgoingMessage(request_id, type: Literal["result", "stream", "error"], data, target: str | None, metadata: dict[str, Any] | None)`；而在最新 `main` 分支源码中，还扩展了 `admitted`（异步准入登记）、`kv_transfer`（触发分页 KV 直传）与 `wakeup`（唤醒 outbox 排空）三类内部控制消息 `[A][B]`。

### 2.3 框架层 vs. 模型层目录边界与声明式配置三消费组

SGLang-Omni 对“框架代码”和“模型代码”划定了硬边界，绝不允许模型逻辑侵入 `Stage` 或 `Coordinator` `[B]`：

```text
sglang_omni/
|-- pipeline/       # Coordinator、Stage、mp_runner、stage_workers、runtime_config、control_plane、local_dispatch
|-- scheduling/     # 5 类 Scheduler 事件循环与 inbox/outbox 契约
|-- model_runner/   # ThinkerModelRunner、FeedbackARModelRunner 共享抽象
|-- speculative/    # 在 AR Stage 运行 SGLang draft worker 的适配器与 draft_registry
|-- config/         # PipelineConfig、StageConfig、合并校验与拓扑规划
|-- comm/           # DataRef、CommRouter、CommEngine、stage_io（详见第 10 章）
|-- relay/          # 数据面传输后端（cuda_ipc, shm, mooncake, nixl, nccl）
|-- serve/ & client/# OpenAI 兼容 HTTP 适配与内部 Client
|-- proto/          # Request、Payload 与控制面消息定义
`-- models/<model>/ # 模型特异代码唯一允许落脚点（标准 7 项结构）：
                    #   config.py | stages.py | routing.py | request_builders.py
                    #   payload_types.py | callbacks.py | components/
```

配套的**声明式配置三消费组契约**进一步防止了配置黑盒与静默失效 `[B]`：

| 消费组 | 归属字段 | 唯一消费者 | 校验与防呆规则 |
| :--- | :--- | :--- | :--- |
| **组 1 · Stage 顶层** | `gpu`, `tp_size`, `process`, `gpu_memory_fraction` 等 | 父进程拓扑编译器 | 决定物理进程划分、副本展开与显存预算；YAML/CLI 只能按 Stage 名覆写，不能增删改图结构 `[B]`。 |
| **组 2 · `engine.*`** | 仅 `EngineStageConfig` 拥有 | 底层 SGLang 引擎 | 透传至 SGLang `ServerArgs` 的 `server_args_overrides` `[B]`。 |
| **组 3 · `factory.*`** | 模型工厂自定义参数 | `models/<model>/stages.py` 工厂函数 | 按 Python 形参名精确注入；**工厂函数不接受的任何未知键在构图期直接报错，绝不静默忽略** `[B]`。 |

此外，设备放置强制实施 **`device` / `gpu_id` 职责分离契约**：配置里的 `device` 字段只允许填写设备类型（如 `"cuda"`、`"cpu"`），**严禁写入带卡号的字符串（如 `"cuda:1"`）**；物理卡号 `gpu_id` 统一由父进程依据 SPG 放置结果注入，工厂函数再经 `resolve_concrete_device(device, gpu_id)` 解析出具体设备句柄 `[B]`。

---

## 3. 纯 IO 壳 `Stage` 的完整生命周期

`Stage` 类的设计哲学是**极致薄壳化（Thin Pure-IO Shell）**：它运行在子进程的 `asyncio` 事件循环中，全权接管控制面消息收发、Relay 数据面读写、Fan-in 输入聚合与流式路由，但**绝对不对底层的 Scheduler 类型做任何 `if/isinstance` 分支判断** `[A][B]`：

```python
class Stage:
    def __init__(self, name, control_plane, relay, get_next, input_handler,
                 scheduler, stream_targets, same_gpu_targets):
        self.scheduler = scheduler
```

结合 `stage/runtime.py` 与 `stage_workers.py` 源码核验，一个 `Stage` 从子进程拉起到优雅停机严格穿越四个阶段 `[A][B]`：

### 阶段 1：进程内安全构建（`stage_process_main` $\to$ `run_process`）
1. **防孤儿进程**：子进程入口第一时间注册 `kill_itself_when_parent_died()` 钩子，避免父进程异常退出后残留僵尸 GPU 进程占有显存 `[A]`。
2. **CUDA IPC 预热防重置**：配置加速器环境后、构建任何 Stage 前，调用 `prewarm_cuda_ipc_export()` 预先固定一个 CUDA IPC 共享槽，防止 PyTorch 进程全局的 CUDA IPC refcounter 文件在运行期因引用归零被重置 `[A]`。
3. **串行构建锁（`gpu_startup_lock`）与冷启动效应**：按父进程传入的 `StageWorkerProcessSpec` 逐个调用 `construct_stage()` 构建该 OS 进程内的全部 Stage，并注册到进程内共享的 `LocalStageDispatcher`。值得注意的是，**同一张 GPU 上多个 Stage 的 Scheduler 构建受每卡 `gpu_startup_lock` 串行化保护**（避免并发显存探测与初始化互踩），这也意味着同卡共置多 Stage 时，冷启动耗时会从并行 `max` 退化为串行 `sum` `[A]`。

### 阶段 2：启动就绪（`Stage.start()`）
1. 启动 `control_plane.start()`（绑定本 Stage 的 ZMQ `PULL`、连接 Coordinator `PUSH` 与全局 Abort `SUB`）与 `comm.start()` `[A]`。
2. 若配置了 `scheduler`，拉起专属守护线程 `scheduler-<stage_name>`：先绑定 active stage 与设备上下文，调用 `scheduler.warm_up_serving_thread()` 完成线程级预热，待 `threading.Event`（`serving_thread_ready`）置位确认无误后，正式进入 `scheduler.start()` 主循环 `[A]`。
3. 若配置了 `http_routes`，在此刻（汇报 `ready` **之前**）启动 Unix Socket ASGI 服务并执行 `lifespan` 启动钩子 `[A][B]`。
4. 进程内所有 Stage 全部完成 `start()` 后，触发 `ready_event.set()` 唤醒等待中的父进程波次控制器 `[A]`。

### 阶段 3：异步事件主循环（`Stage.run()`）
同一 OS 进程内的多个 Stage 共享一个 `asyncio` 事件循环（通过 `asyncio.gather` 并发驱动） `[A]`。每个 `Stage.run()` 并发挂载两个后台协程与一条主接收协程：
- **后台协程 1 · `abort_listener()`**：持续监听 ZMQ `SUB` 广播的 `AbortMessage`；
- **后台协程 2 · `drain_outbox()`**：持续消费 `scheduler.outbox`（每轮按 `_OUTBOX_DRAIN_BATCH_SIZE = 64` 批量抽取），执行路由、流式批包与发送；
- **主协程 · `control_plane.recv()`**：若本 Stage 是 TP `leader` 且收到控制消息（`ShutdownMessage`, `FreezeGCMessage`, `ProfilerStartMessage`, `ProfilerStopMessage`, `AdminMessage`），第一时间经 `tp_fanout.fanout_control()` 扇出给所有 TP follower；收到 `ShutdownMessage` 退出循环；TP follower 收到 `TPWorkMessage` 直接 `execute()`；其余业务消息交由 `handle_message()` 分发 `[A]`。

### 阶段 4：严格六步有序停机（`Stage.stop()`）
为了防止关机瞬间丢失 profiling 数据、破坏正在进行的异步 Relay 读或放进新请求，`Stage.stop()` 遵循严格的 6 步资源排空顺序 `[A]`：

1. **先关 `http_server`**：立刻截断 `http_routes` 外部 HTTP 流量进入正在关闭的 Scheduler；
2. **取消并等待 `receive_tasks` 与 `receive_lane_tails`**：收尾所有在途接收协程；
3. **排空 Profiler 异步操作**：确保采样数据不截断；
4. **停止并 join Scheduler 线程**：调用 `scheduler.stop()` 后等待线程退出——常规模式设 `5.0 s` 超时；**若启用了 speculative overlap，则不设固定短超时而交由父进程总停机截止期兜底**，防止终止期 profiling 落盘被强杀；
5. **调用 `finish_outbox_drain()`**：冲刷最后残留的 outbox 结果；
6. **逆序关闭通信资源**：依次释放 `control_plane`、`tp_fanout`、`comm`（关闭所有 Relay 连接与显存池）以及 recorder。

---

## 4. 五类透明可插拔 Scheduler 与 `ModelRunner` 分层抽象

因为 `Stage` 只认 `inbox` / `outbox` 契约，SGLang-Omni 得以在完全不改外层编排壳的前提下，用 5 类专职 Scheduler 覆盖从自回归大模型、纯编码器、持久交互会话、循环多阶段理解生成到流式声码器的全部计算范式 `[A][B]`。

### 4.1 五类 Scheduler 深度对比

| Scheduler 家族 | 典型适用 Stage | 核心调度循环与状态管理机制 | 关键工程约束与故障边界 |
| :--- | :--- | :--- | :--- |
| **`OmniScheduler`** | Thinker、Talker、TTS Slow AR 等自回归阶段 | 组合复用上游 SGLang Scheduler 的 continuous batching、Paged KV、prefill/decode 调度与 Radix/Tree Cache，而将 Omni 传输与流式簿记留在外部。 | **显式禁用上游 `event_loop_overlap`**（直接抛异常，因上游 overlap 无法感知 Omni chunk 边界）；携带 speculative worker 时改用 `event_loop_spec_overlap` `[B]`。 |
| **`SimpleScheduler`** | Preprocessing、AuT/SigLIP2 编码器、聚合、文本 Decode | 无 KV Cache 与复杂批调度；极简循环 `inbox.get() -> compute / batch_compute -> outbox.put(result or error)`，支持可选本地聚批。 | 单请求计算异常直接包装为 `OutgoingMessage(type="error")` 触发 Coordinator Fail-fast `[B]`。 |
| **`SessionScheduler`** | 持久会话状态阶段（全双工 / 交互式音频单元） | 每个请求对应 `open`、`append` 或 `close`；每 Session 维护**单一游标**保证按到达顺序串行推进。支持 `SessionHooks`（多并发 worker 分治不同 Session）与 `BatchedSessionHooks`（`append_batch` 单次聚批全部就绪 Session 的最早 unit，空闲最多等 `gather_window_ms`，`0` 表示不等）。 | 超出 `max_state_bytes_per_session` **仅终止该单个 Session**；`append_batch` 抛异常仅终止该批内 Session，批外 Session 正常存活 `[B]`。 |
| **`UMMController`** | 交替多阶段理解-生成-检视（Unified Multimodal）入口 `orchestrator` | 在主 Stage 图上循环调度普通 phase Stage：`orchestrator -> reasoner -> orchestrator -> generator -> ... -> output`。通过 `UMMAdapter` 四回调驱动，支持并行派发多 phase 且乱序返回按模型序暂存再发。 | 静态校验拓扑与 5 项正数硬边界；支持 **`UMMContext.shed()`（HTTP 503）** vs **超时 `expired`（HTTP 500）** `[B]`。 |
| **`Code2WavScheduler`** | Causal ConvNet 流式声码器（Code2Wav / EVA-GAN） | 专为流式音频合成设计的三消息状态机：`new_request` 初始化每请求音频滑窗状态 $\to$ `stream_chunk` 增量累积并解码离散音频 code 块 $\to$ `stream_done` 刷出尾部缓冲并发送最终结果。 | 需与上游 `StreamQueue` 配合保持 chunk 严格有序，绝不允许中途丢块 `[B]`。 |

### 4.2 `OmniScheduler` 的投机解码（DFlash / EAGLE3）会话约束深挖

在持续对话或交互式会话场景中，`OmniScheduler` 可通过 **`ARSessionAdapter`** 配对同步的 **DFlash** 或 **EAGLE3** 投机解码。为了在多轮 KV 复用与历史截断（history cut）下维持绝对的内存安全与数值一致，启动期会执行 **4 项硬性校验** `[B]`：

1. **KV 池布局限制**：目标模型必须使用未量化（unquantized）的静态 NHD KV pool，且 **`page_size = 1`**；
2. **共享映射表**：Target 与 Draft 共享同一张 `request-to-token` 映射表；
3. **RoPE 与窗口限制**：Draft 必须使用共享全维度 Neox RoPE，且关闭 draft windowing；
4. **单层 EAGLE3 限制**：使用 EAGLE3 时仅支持单 draft runner（强制关闭 `enable_multi_layer_eagle`）。

在运行期，Session 准入必须同时为 draft block（包含其他挂起中的 append 操作）预留槽位；单轮 turn 完成后，保留与普通解码一致的 KV 前缀（止于最后一个输出 token 之前，由下一 unit prefill 重算）；若发生 **history cut（历史截断）**，系统会同时搬移重定位 target 与 draft 的 KV 槽位再释放尾部共享槽（TP > 1 时每个 rank 对各自 shard 执行对称编辑） `[B]`。

> **EAGLE3 边界接受率微妙语义（官方源码级提醒） `[B]`**：  
> EAGLE3 draft 模型在位置 $i$ 缓存的 KV 不仅编码当前位置，还同时编码了其**后继 token**。在正常连续对话中，保留前缀末端已经包含下一轮 prefill 的起始 token，因此无缝衔接；但一旦发生 **rewind（回退）或 history cut（截断）**，边界前一个位置上留存的依然是**旧分支的后继 token 信息**，这不会引发错误，但可能导致该边界处的草稿接受率（acceptance rate）短暂下降。

### 4.3 `UMMController`：有界循环编排与 `shed()` vs `expired` 分流

对于需要“思考 → 画图 → 审图 → 再修改”的交替式多模态工作流，`UMMController` 将复杂循环收敛在入口 `orchestrator` Stage 内，而下游 `reasoner`/`generator` 只需作为普通无状态 phase Stage 原样返回结果 `[B]`：
- **四回调 `UMMAdapter` 接口**：`start` 与 `advance` 返回 `UMMStep`（指示下一批要派发的 phase 与请求，或宣告终结，同时附带本步已确认接受的输出分段）；`usage` 上报当前保留状态字节数；`close` 负责清理资源并保证**每请求精确调用一次** `[B]`。
- **并发派发与乱序重排**：`UMMStep.dispatches` 允许单步向多个不同 phase Stage 并行发包（约束同一请求在每个 Stage 至多 1 个在途任务）；不发起新派发的步进入等待状态，即便各 phase 乱序返回，`UMMController` 也会按模型指定顺序暂存后再发布到同进程的 `output` 终止 Stage `[B]`。
- **拓扑与资源硬防线（`UMMPipelineConfig` 加载期强校验）**：强制要求 `orchestrator`（绑定 `create_umm_controller`, `route_umm`, `umm_stream_done_targets`，且 `stream_to` 与 `next` 指向 `output`）+ 同进程 `output` 终止 Stage（`create_umm_output_stage`，开启 `can_accept_stream_before_payload=True`）+ 所有 phase Stage 回指 `orchestrator` 且不配置 `stream_to`；同时必须提供 5 项正数硬边界：`max_dispatches`、`max_outputs`、`max_active`（同步封顶 Coordinator 准入，且不得大于引擎 phase Stage 的 running+queued 容量）、`max_retained_bytes` 与 `timeout_s` `[B]`。
- **精准错误码分流**：当 `UMMAdapter` 预判在截止期前无法完成而主动调用 **`UMMContext.shed()`** 时，截止期清扫器以容量过载错误 **`HTTP 503`** 结束请求（引导客户端退避重试），中止排队与运行中 phase 并以原因 `shed` 调用一次 `close`；而真正触碰 `timeout_s` 硬超时则以 **`HTTP 500`** 结束并以原因 `expired` 关闭 `[B]`。

### 4.4 `ModelRunner` 层：`ThinkerModelRunner` vs `FeedbackARModelRunner`

在 AR Stage 内部，所有模型共享同一前向骨架：`ForwardBatch -> before/custom forward hooks -> model forward -> post hook -> output processing`，公共基类统一封装 `ForwardBatch` 构造、sampling、logit processing、repetition penalty 与输出转换 `[B]`。两大专用子类则精准对应 [第 01 章](./01_全模态模型解剖与计算特征.md) 剖析的模型结构差异：

- **`ThinkerModelRunner`**：面向 Qwen-Omni Thinker 类多模态理解主干，在准备 `ForwardBatch` 时将上游编码器产出的图像、视频、音频嵌入及 deepstack 输入注入前向批次 `[B]`。
- **`FeedbackARModelRunner` & `FeedbackStrategy`**：专门服务于**单个 ModelRunner 内部自包含反馈环**（如 Qwen3-Omni 融合后的 `talker_ar`、Fish Audio S2 Pro 的 Dual AR），显式排除跨 Stage 经 Relay 通信的远程反馈 `[B]`。执行时序为：前向写入上步反馈缓冲 $\to$ `model.forward()` 内同步执行 AR 主干与副头（MTP / Fast AR）$\to$ 后向抽取多码本输出与新反馈张量 $\to$ 推入 `outbox`。不同模型的差异被彻底压缩进 3 个策略方法 `[B]`：

```python
class FeedbackStrategy:
    def write_buffers(self, model, schedule_batch, requests) -> None: ...
    def extract_output(self, model, schedule_batch, requests, outbox) -> None: ...
    def prefill_forward(self, tp_worker, forward_batch, ...) -> object | None: ...
```

---

## 5. DAG Fan-in 同步、保序与流式传播/背压机制

多模态流水线既包含“图像编码 + 音频编码 $\to$ Thinker”的多路汇聚（Fan-in），又包含“Thinker $\to$ Talker $\to$ Code2Wav $\to$ 客户端”的高频流式推送。SGLang-Omni 在这组最容易滋生竞态与内存泄漏的路径上，设计了四道严密契约。

### 5.1 静态超集 + 动态裁剪的 Fan-out / Fan-in（`AggregatedInput`）

SGLang-Omni 在配置中只要求声明**静态超集**，而把按请求模态裁剪的灵活性留给运行期函数 `[A][B]`：

- **Fan-out 定向与投影**：每个 Stage 必须且只能声明 `next`（单目标或列表）与 `terminal=True` 之一；可选 `route_fn(request_id, stage_output)` 在运行期返回静态 `next` 的子集，搭配 `project_payload: dict[str, str]` 在发送前裁去下游不需要的大张量，避免无效广播 `[B]`。
- **Fan-in 汇聚状态机（`pipeline/stage/input.py`）**：单输入 Stage 使用 `DirectInput` 直接透传；多前驱 Stage 使用 `AggregatedInput` `[A][B]`：
  - 配置静态超集 `wait_for`、必填 `merge_fn` 及可选动态函数 `wait_for_fn`（源码中对应 `expected_sources_fn`，例如纯音频请求无需等待 `image_encoder`）；
  - 内部维护 `pending: dict[request_id, dict[from_stage, StagePayload]]` 与 `expected_sources: dict[request_id, set[str]]`；
  - 每次 `receive(request_id, from_stage, data)` 先校验 `from_stage in self.sources`（否则告警忽略）；首次由 `expected_sources_fn` 解析出非空预期集时，调用 `normalize_expected_sources()` 强制校验它必须是**非空字符串集合且为静态 `wait_for` 的子集**，否则抛 `ValueError`；若已到达集合中出现预期集之外的源同样立即报错；
  - 仅当 `set(pending[request_id]) == expected_sources` 精确相等时，原子弹出状态、调用 `merge(inputs)` 并送入 `Stage.execute()` 推入 `scheduler.inbox` `[A]`。
- **Coordinator 多终止汇聚**：当一条请求同时存在多个 `terminal=True` 出口（如文本 `decode` 与音频 `code2wav`），Coordinator 支持静态 `terminal_stages` 或请求级 `terminal_stages_fn`。`handle_completion()` 将物理实例名（如 `code2wav@r1`）归一化为逻辑 Stage 名后写入 `partial_results[request_id][from_stage]`，待所有预期终止 Stage 到齐才合并字典解析 Future `[A][B]`。

### 5.2 并发 Relay IO 下的严格 FIFO 保序（`receive_lane_tails`）

这里隐藏着一个极具代表性的异步系统陷阱：假设上游连续发来同一请求的 Chunk 1（较大，走 Pooled CUDA IPC 或 SHM 需要异步等待拷贝）与 Chunk 2（较小，几微秒读完）。如果接收端为每条控制消息直接并发 `create_task` 去读 Relay 并入队，Chunk 2 就会反超 Chunk 1 造成音频乱序撕裂！

`Stage.schedule_receive_task()` 用极其优雅的 **Per-Lane Future 链** 同时拿到了“高并发异步拉取”与“零乱序交付” `[A]`：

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

以 `(request_id, from_stage)` 为 lane key 维护 `receive_lane_tails` 字典：任何到达消息的耗时 Relay 拷贝都可以并发重叠执行，但在真正把数据交给 `receive_payload_from_stage()` 或入队 `StreamQueue` 之前，必须 `await wait_for_receive_predecessor(predecessor)`，彻底消除跨块超车 `[A]`。

### 5.3 流式输出传播与 Coordinator `1 GiB` 整流驱逐背压

端到端流式数据路径遵循严格的生产端批冲刷与消费端不丢块原则 `[A][B]`：

1. **生产端批抽取与防乱序冲刷**：`Stage.drain_outbox_external()` 每轮最多从 `scheduler.outbox` 连续抽取 `_OUTBOX_DRAIN_BATCH_SIZE = 64` 条消息。连续的定向流消息送入 `route_stream_run()`：同进程连续目标合并为一次 `send_local_stream_chunks()`，跨进程小 CPU 块（`<= 16 KiB` 且 metadata 不含张量）按目标聚拢为单个列式 `StreamChunkBatchMessage`；**关键保序守则：每当遇到需要 `await` 的大块、Direct CUDA IPC 或 Relay 异步发送时，必须先强制冲刷所有挂起的本地 run 与内联批包**，防止先发后至 `[A]`。
2. **消费端 `StreamQueue` 与提前建流**：`StreamQueue` 为每个活跃请求维护一个**无界 `asyncio.Queue[StreamItem | StreamSignal]`**（背压施加在发送端与 Scheduler 准入边界，接收队列绝不丢块），同时维护上限 `10,000`（超限时裁剪至 `5,000`）的有界 `closed` 集合防止已中止请求的迟到流块重新打开队列 `[A]`。像 UMM 的 `output` Stage 可配置 `can_accept_stream_before_payload=True`，允许在主 Payload 抵达前提前接收并转发有序流片段 `[A][B]`。上游产出最终 `result` 时，`route_result()` 先向 `stream_targets`（或 `stream_done_to_fn` 解析的动态子集）发送 `DataReadyMessage(is_done=True)`，触发下游向 `scheduler.inbox` 投递 `stream_done` `[A]`。
3. **Coordinator 慢消费者背压：宁可整条失败，绝不丢单块！**
   Coordinator 仅运行一个 `run_completion_loop()` 协程分发所有请求的事件，因此单个请求的 `stream_queue` 也必须无界，否则一个慢读客户端会卡死整个服务的所有其他用户 `[A]`。为了防止慢消费者无限囤积音频流撑爆宿主内存，`PipelineConfig.stream_delivery.max_total_backlog_bytes`（默认 **`1 GiB`**，可设 `none` 关闭）限制全局未交付流字节总量 `[B]`。一旦新流消息导致全局积压越界，`Coordinator.queue_stream_message()` 按 `reader_idle_since_s` 定位**读端空闲时间最长的那条流**，将其**整条标记为 `QueueFullError`（映射 HTTP 503）并清空其队列**——源码注释直白写明了原因：`fail whole streams; dropping chunks corrupts the audio`（丢弃单个 chunk 会直接损坏音频流，宁可干脆终止最慢的一条流以保全局健康） `[A]`。

---

## 6. 多进程编排、波次启停与故障/取消一致性

### 6.1 `MultiProcessPipelineRunner`：父进程预编译、TP 锁步与三波启停

无论用户部署为单进程还是跨卡多进程拓扑，底层均由 **`MultiProcessPipelineRunner`** 统一编排 `[A][B]`：

- **父进程预编译与 `spawn` 零重编**：父进程在 `prepare_pipeline_runtime()` 中一次性完成 SPG 编译、副本展开、设备校验、Unix Socket 路径长度检查（`_IPC_SUN_PATH_BUDGET`，默认 **`100` 字符**，避免长路径在 Linux/macOS 上超出 `sun_path` 上限）及端点分配，通过 `multiprocessing.get_context("spawn")` 拉起子进程。**子进程永不重新编译 Pipeline** `[A][B]`。
- **TP Rank 0 独占外部 IO**：当某 Stage 配置 `tp_size > 1` 时，每个 TP rank 独占一个 OS 进程（命名为 `{process}_tp{rank}` 或 `{stage_name}_tp{rank}`），由 `NcclPortAllocator` 为每个 TP Stage 分配独立 NCCL 端口。**仅 Rank 0（`role="leader"`, `owns_external_io=True`）连接上游/下游与 Coordinator 的 ZMQ 套接字**，接收请求后向 Follower（`role="follower"`, `owns_external_io=False`）扇出 `TPWorkMessage` 与 Abort；全体 Rank 在 `model.forward()` 内锁步执行 NCCL 集合通信，最终仅 Rank 0 发送输出 `[A][B]`。
- **三阶段启动波次（`spawn_waves()`）与防假死心跳**：为什么不能把所有子进程一股脑同时 `spawn` 出来？因为同卡上的辅助 Stage 如果先抢占显存，会干扰主力 LLM 引擎对剩余空闲显存的 KV Cache 容量探测；而 `weight_share` Follower 必须等 Leader 导出 CUDA IPC 句柄之后才能别名挂载 `[A][B]`。因此启动按严格三波推进 `[A]`：

```mermaid
flowchart LR
    W1["Wave 1: 主力引擎组\n(依赖空闲显存探测 KV 容量\n及无卡冲突的其他组)"] -->|"ready_event 全部置位"| W2["Wave 2: 同卡共置组\n(与 Wave 1 共享同一张 GPU 的\n辅助 Stage / Vocoder 进程组)"]
    W2 -->|"ready_event 全部置位"| W3["Wave 3: Weight-Share Followers\n(依赖 Leader CUDA IPC 权重句柄\n别名挂载不可变参数)"]
    W3 -.->|"停机时严格逆序 shutdown_waves()"| SD["先停全部 Follower 波次\n→ 最后停 Leader 波次"]
```

  在波次等待 `wait_wave_ready()` 期间，父进程每秒检查已就绪组存活状态，并监控共享的 **`startup_progress` 计数器**（每次 `torch.compile` 完成或等待 `gpu_startup_lock` 都会递增），防止重型模型冷编译被误判为启动假死 `[A]`。停机时（`shutdown_waves()`），凡启用 `weight_share` 的拓扑严格**先关闭所有 Follower，再关闭 Leader**，彻底规避 Leader 先释放显存引发 Follower 存活告警中止 `[A]`。

- **架构级运维边界：逻辑 Process 不是故障隔离边界**：官方 `process_topology.html` 与源码 `mp_runner.py` 均明确声明——进程内任一 Stage 抛未捕获异常将直接终止整个子进程；父进程 `monitor_children()` 每 **`5 s`** 巡检一次所有子进程存活状态、`failure_event` 以及 MPS 健康状态，**一旦发现任意一个子进程死亡或降级，立即调用 `fail_runtime()` 失败 Coordinator 上全部在途请求并关闭整条管线** `[A][B]`。生产环境的高可用须在 K8s / 网关层通过多实例副本与健康检查摘除来实现（对比 vLLM-Omni `StagePool.evict_replica` 的单副本局部摘除设计，见 [第 12 章](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)）。

### 6.2 错误传播、Abort 广播与代数防串扰矩阵

高并发多阶段流水线中最隐蔽的 Bug 往往出现在“取消、重试与失败并发交织”的边界瞬间。SGLang-Omni 用五条硬规则守住了清理一致性 `[A][B]`：

| 异常 / 取消场景 | 触发与控制面路径 | 清理语义与防死锁/防串扰铁律 |
| :--- | :--- | :--- |
| **主动取消 / 客户端断开（Abort）** | `Client.abort()` 或 `submit/stream` 的 `finally` $\to$ `Coordinator.abort(req_id)`（经 `abort_tasks` + `asyncio.shield` 去重）$\to$ ZMQ `PUB/SUB` 广播 `AbortMessage` $\to$ 各 Stage `abort_listener()`（TP Leader 额外 `fanout_abort`）$\to$ `Stage.on_abort()`。 | Coordinator 置 `ABORTED` 并清理 Future；Stage 将 ID 记入有界 `aborted` 集合（上限 10k 裁剪至 5k），执行 `comm.cleanup`、`clear_request_state` 与 `scheduler.abort`。**TP 安全例外**：当 `requires_tp_work_fanout=True` 时，TP Rank **绝不在中途跳过已扇出的工作**，必须跑完当前集合通信步以杜绝 Rank 间 NCCL 死锁 `[A]`。 |
| **代数防串扰（Generation Guard）** | Coordinator 每次准入递增全局单调 `next_request_generation`，随 `SubmitMessage`、`DataReadyMessage`、`StreamChunkBatchMessage` 全链路透传。 | `Stage` 维护 `request_generations` 与 `completed_requests`，经 `is_stale_request_generation()` 与 `is_retired_stream_request()` 丢弃过期代数的迟到载荷与流块（同时妥善释放/回执 Relay 槽位），杜绝复用 `request_id` 时的旧消息污染 `[A]`。 |
| **Stage / Scheduler 单请求错误（Fail-fast）** | Scheduler 推 `OutgoingMessage(type="error")` 或 Relay 读/反序列化失败 $\to$ `Stage.send_failure()` 发 `CompleteMessage(success=False)` 给 Coordinator。 | Coordinator 立即执行 **Fail-fast**：置请求 `FAILED`，并立刻广播 `AbortMessage` 释放其他并发分支与下游资源（若 Abort 广播自身失败，则保留 `request_id` 与准入名额待后续回收）。若错误源自 TP Follower，因 Follower 无外部 IO 权限，直接抛 `RuntimeError` 触发进程级失败 `[A]`。 |
| **Scheduler 线程崩溃** | 守护线程捕获未处理异常 $\to$ `process_failure_callback` 置 `failure_event` $\to$ 跨线程调度 `Stage.handle_scheduler_crash()`。 | 对所有 `active_requests` 发送失败 `CompleteMessage` 并 `comm.cleanup()`，关闭控制面，触发父进程 `monitor_children()` 全管线停机 `[A]`。 |
| **过载、UMM 卸荷与超时分流** | Coordinator `max_in_flight` 满 / 流积压超 `1 GiB` / `http_routes` 停服 / `UMMContext.shed()` vs `timeout_s`。 | 前四者统一映射 **`HTTP 503 Service Unavailable`**（`QueueFullError` 或 `shed`，客户端可安全退避重试）；UMM 硬超时映射 **`HTTP 500`**（`close` 原因 `expired`） `[A][B]`。 |

---

## 7. 官方文档 vs. 上游 `main` 分支三处已核验演进差异

在深度阅读 `sgl-project/sglang-omni` 源码时，由于开发迭代极快，官方静态 HTML 文档（`pipeline.html`、`communication.html`）与最新 `main` 分支之间已经出现三处实质性演进。本章将其显式列出，帮助一线开发者在排查协议抓包或二次开发时准确对齐版本 `[A][B]`：

| 演进点 | 官方 HTML 文档描述 `[B]` | 上游 `main` 源码最新实现 `[A]` | 工程动因与兼容性说明 |
| :--- | :--- | :--- | :--- |
| **1. `DataRef.header` 编码格式** | `communication.html` 称去除张量后的 `StagePayload` 序列化 `header` 使用 **base64 编码字符串**传递。 | `sglang_omni/comm/data_ref.py` 已改为直接存放 **原生二进制 `bytes`**，通过 MessagePack `use_bin_type=True` 直传。 | 消除 33% 的 base64 体积膨胀与编解码 CPU 开销；源码同时保留了对旧发送端 base64 `str` 的向下兼容解码路径。 |
| **2. 小 CPU 流块（`<= 16 KiB`）内联形态** | `communication.html` 称小 CPU 流块作为内联信封随单条 `DataReadyMessage` 发送。 | `sglang_omni/pipeline/stage/runtime.py` 进一步将其演进为跨请求按目标聚包的列式 **`StreamChunkBatchMessage`**（`BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 * 1024`）。 | 在单次 `drain_outbox`（至多 64 条）内将多个小块合并为 1 次 ZMQ `send`，显著压低高并发语音推流下的系统调用频次。 |
| **3. `OutgoingMessage.type` 消息枚举** | `pipeline.html` 仅展示 `result`、`stream`、`error` 三种核心业务类型。 | `stage/runtime.py` 源码已扩展 **`admitted`**（异步准入登记）、**`kv_transfer`**（配合 `CudaIpcRelay` 分页 KV 直传）与 **`wakeup`**（唤醒 outbox 排空）三类内部控制类型。 | 支撑 EPD 分离分页 KV 传输与异步调度器解耦唤醒，对外仍完全维持纯 IO 壳抽象。 |

---

## 8. 本章小结与下章导读

纵观本章源码剖析，SGLang-Omni 的 Pipeline 内部机制展现出一种高度克制的工程美学：`Coordinator` 不关心 Stage 内部计算，`Stage` 不关心 Scheduler 是自回归、会话还是循环编排，`MultiProcessPipelineRunner` 将全部拓扑复杂性消灭在父进程启动前的静态编译与三波启停之中。

然而，当数据真正跨越进程、跨越 GPU 乃至跨越物理节点时，为什么 SGLang-Omni 能在单卡与多卡上避免 D2H2D 拷贝税？`CudaIpcRelay` 里的 `64 KiB` 连续槽位分配器与 `stranded_slots` 如何杜绝 GPU Use-After-Free？而在单 Stage 内部，Dual AR（Slow AR + Fast AR）又是如何打破 CUDA Graph 五大硬约束，将 Fish Audio S2 Pro 吞吐从 `55.6` 一路拉升至 `126 tok/s` 的？下一章 [第 10 章：四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) 将为你揭晓底层数据面与单图加速的全部细节。

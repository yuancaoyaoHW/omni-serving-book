# 第 05 章：Diffusion Runtime 与 Continuous Batching

## 1. 为什么文生图不能套用 LLM 批处理？新请求怎样在去噪步间“插队”？

**AR 文本每步只吐 1 个新 token，而扩散模型每步要对整张画布重跑一次完整去噪；只要把调度原子从“整条请求”切细到“单个去噪步”，新请求就能在数百毫秒的步边界无缝插队、先做完的短步请求也能当拍释放显存。** `[B][D]`

**盯住三张错峰涌入的生图请求。** 一张 H100 上正在跑 `Req-A`（20 步），走到第 10 步时，队列里突然来了 `Req-B`（30 步）和 `Req-C`（12 步）：
- **按整请求批处理（Request Batch）**：`Req-B` 与 `Req-C` 必须干等 `Req-A` 走完剩下 10 步和 VAE 解码；更糟的是，不同总步数无法合批，FIFO 队首直接把后面全部堵死 `[B]`；
- **按去噪步调度（Step-Level CB）**。若队列顺序、兼容性和槽位都允许，Tick 10 到来时 Req-B 与 Req-C 可加入当前批次。Req-A 和 Req-C 可以在各自结束后退出。[技术报告表 9](https://arxiv.org/html/2610.09307v1#S5.T9)另测了步级路径内的并发扫描。Qwen-Image 512²、20 步、单张 H100，C=1 到 8 时吞吐由 0.412 增至 0.816 req/s，峰值显存增加 5 MiB。这一对照改变了并发度。`[B][D]`

先通过下方交互式分镜蓝图，一屏看清 **Request Batch 队头阻塞、Step CB 7 步动态插队与下一章 MixFusion 切块** 的递进关系：

```arch:diffusion-cb-mixfusion
```

<details class="ch02-note">
<summary>本章定位、系统坐标与 60 秒 Diffusion Runtime 速查卡</summary>

- **导读定位**：从 AR 流水线（[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)、[第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)）转向图像、视频与世界模型生成的 **Diffusion / Flow-Matching** 阶段，完整解剖进程分层、策略-执行契约、`mp` 两阶段异步输出、统一四象限模式与 7 步 Tick 动态插队循环，为 [第 06 章 MixFusion](./06_MixFusion混合分辨率批处理原理与实测.md) 与 [第 07 章 Diffusion SP](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) 奠定骨架。
- **证据分级约定**：`[A]` 官方源码/配置/API 文档 · `[B]` 官方论文/博客/设计文档 · `[C]` 社区/基准对比或学术参考 · `[D]` 第一性原理工程推导 · `[U]` 未公开/演进中/缺失信息。
- **全栈坐标**：`L2 · vLLM-Omni 运行时与 Diffusion` · 上游 [02 Stage Graph](./02_vLLM-Omni演进与Stage_Graph范式.md) · [03 副本池与传输](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) → **本章** → 下游 [06 MixFusion](./06_MixFusion混合分辨率批处理原理与实测.md) · [07 Diffusion SP](./07_Diffusion_Sequence_Parallel与异构硬件实现.md)。
- **实测锚点**：Qwen-Image `512²`/20-step（1×H100）$C=1\to 8$ 达 **`1.98×`** 吞吐、峰值显存仅增 `+5 MiB` `[B]`；HunyuanImage-3.0（TP4）`mp` 异步 D2H/SHM 使 `768²` QPS **`+1.95%`**、`1024²` **`+0.60%`** `[B]`。 详见[步级实验表](https://arxiv.org/html/2610.09307v1#S5.T9)和[独立异步输出测试](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/async_diffusion_output.md?plain=1#L17-L30)。
- **反事实雪崩**：Scheduler 持有模型张量或在终止请求时未失效缓存 `InputBatch` 会引发持久显存泄漏与张量串扰；Ascend NPU `mp` 沿用 15 s 普通宽限期会被强杀；忽略 `attention_schedule` 来源位误合批会静默绕过步数合法性校验。

**Infra 工程师 60 秒速查卡（Architecture Cheat Sheet） `[A][B]`**

| 维度 | 核心事实 / 不变量 / 配置要点 | 证据 |
| :--- | :--- | :---: |
| **进程分层原则** | **Stage 进程 ≠ Worker 进程**：Stage 可为 inline 或独立 `StageDiffusionProc`（ZMQ）；Worker 依后端选 `uni`（进程内直调，默认 `num_gpus==1`）、`mp`（每卡独立 `WorkerProc` + SHM `MessageQueue`，默认 `num_gpus>1`）或 `ray`（跨节点 `RayDiffusionWorkerWrapper` Actor + `PACK` PG） | `[B]` |
| **唯一策略-执行契约** | **`DiffusionSchedulerOutput`**：承载 `NewRequestData`（含可选 `diffusion_kv_metadata`）、Runner 已有缓存状态的请求 ID、已完成请求 ID 与可选 KV 预取任务；Executor/Worker 严禁自行准入、重排或转发（唯一特例：DLO [Distributed Layerwise Offload，分布式逐层权重卸载] AllGather DP `req[dp_rank % len(req)]`） | `[A][B]` |
| **统一执行模式四象限** | 无独立“串行模式”或“CB 模式”，统一由 `step_execution × max_num_seqs` 派生：`REQUEST_BATCH`（`RequestScheduler` + `execute_batch`）vs `STEP_BATCH`（`StepScheduler` + `execute_step` → `execute_stepwise`） | `[B]` |
| **统一输出流** | 每条异步请求都有按 ID 索引的队列。消费者退出时解绑队列并丢弃未领取输出，尚未结束则触发 abort。Scheduler 继续负责终态与回收 | `[A]` |
| **`mp` 两阶段异步输出** | Request-mode 自动启用 `AsyncOutputThread`（`d2h_stream` 等 `gpu_event` → `pin_memory` + 非阻塞 D2H → `>= 1 MB` 写 `/dev/shm`）+ `ResultPumpThread`；配对消息 `COMPUTE_DONE` / `OUTPUT_READY`；HunyuanImage-3.0 TP4 `768²` QPS **`+1.95%`**、`1024²` **`+0.60%`**；**`step_execution=True` 暂未启用** | `[A][B]` |
| **关键超时与宽限期** | `mp` 关停宽限期：普通平台 **`15 s`**、**Ascend NPU `60 s`**（外层 NPU `mp` Stage Client 等 **`80 s`**）；`ray` 关停 **`5 s`**；`drain_async_outputs` sleep 前最长 **`10.0 s`**；`wait_output_ready()` 默认 **`600.0 s`**（`VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT`） | `[A][B]` |
| **Step 4 方法合约** | `prepare_encode(state)` → `denoise_step(input_batch, *, states=...)` → `step_scheduler(state, noise_pred)` → `post_decode(state)`；支持模型：Qwen-Image（唯一 MixFusion）、BAGEL（要求 `steps >= 2`）、HunyuanImage3（仅 `TORCH_SDPA` 可多请求）、Helios（仅 `max_num_seqs=1`） | `[A][B]` |
| **五大运行时不变量** | `DIFF-RUNTIME-INV-001` 单生命周期所有者（Scheduler）；`002` Executor 严禁自主调度；`003` 终态彻底回收；`004` Cache/Profiling/Offload/SP 仅挂 hooks 不建第二生命周期；`005` 严格按 `request_id` 而非 batch 槽位映射结果 | `[B]` |

</details>

---

## 2. Part A：Diffusion Runtime 架构设计与核心契约

### 2.1 第一性原理：为什么需要独立边界的 Diffusion Runtime？

把一个扩散模型（DiT / Flow-Matching）放进生产级全模态推理引擎时，工程师很快会撞上三堵墙：

1. **不要把 Stage 路由、进程部署和去噪算法拧成一团**：在多阶段全模态图（例如 `AR → DiT` 的 HunyuanImage-3.0 或双阶段视频生成）中，如果把“跨 Stage 转发”、“多卡子进程 IPC”、“请求排队与取消”和“具体模型的 `pipeline.forward()`”混写在同一类里，任何新增模型或切换多卡后端（`uni` → `mp` → `ray`）都会牵一发而动全身。
2. **身份一致性比吞吐更先决**：在流式吐帧、并发批处理、异步 D2H 输出和客户端随时断连的混合场景下，同一个 `request_id` 在排队、执行、取消、失败与重试复用的全生命周期中必须严格唯一归属，绝不能出现“已取消请求复活”或“A 请求的张量写进 B 请求的输出队列”。
3. **策略与设备执行必须物理可测地分离**：调度策略（谁先准入、哪几个请求兼容、每条请求走到第几步）完全是轻量级 CPU 元数据逻辑；而模型加载、分布式通信组、显存池、CUDA Graph 捕获和张量搬运则是重型设备侧逻辑。

因此，vLLM-Omni Diffusion Runtime 在设计伊始就划定了清晰的目标与**非目标（Non-goals）** `[B]`：
- **核心目标**：负责单个 Diffusion Stage 内部的请求准入（admission）、调度（scheduling）、执行（execution）、进度追踪、结果输出、取消（cancellation）与资源清理，以**策略与设备执行彻底解耦**为第一原则 `[B]`。
- **三大非目标**：
  - 跨 Stage 路由属于上层 `Engine orchestration`（[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md)）；
  - 进程放置与副本池生命周期属于 `Stage runtime`（[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)）；
  - 具体模型的去噪数学公式与 Pipeline 加载协议属于 `Diffusion model integration` `[B]`。

---

### 2.2 双层进程模型与九大组件职责矩阵

理解 Diffusion Runtime 时最常见的误区，是把“Stage 进程”和“Worker 进程”混为一谈。在 vLLM-Omni 中，**Stage 进程层级与 Worker 进程层级是两套完全正交的独立抽象** `[B]`：

- **Stage 进程层**：一个部署后的 Diffusion Stage 既可以通过 **inline stage client** 直接内联运行在调用者进程里，也可以作为独立子进程运行在 **`StageDiffusionProc`** 中，通过 ZMQ 与外部 Stage Client 通信 `[B]`。
- **Worker 进程层**：在 Stage 进程内部，`DiffusionEngine` 根据 `distributed_executor_backend` 选择执行后端：
  - `uni`（`num_gpus == 1` 默认）：Worker 与 `DiffusionEngine` 同驻于 `StageDiffusionProc` 同一 OS 进程内，零跨进程 IPC `[B]`；
  - `mp`（`num_gpus > 1` 默认）：`MultiprocDiffusionExecutor` 为每张加速器派生独立的 `WorkerProc` 子进程，经共享内存 `MessageQueue` 通信 `[B]`；
  - `ray`（显式指定）：`RayDiffusionExecutor` 跨节点启动 `RayDiffusionWorkerWrapper` GPU Actor，依托 `PACK` Placement Group 与 TCP rendezvous 组建分布式通信组 `[B]`。

```mermaid
flowchart TB
    client["Stage Client (ZMQ / Inline 调用方)"]

    subgraph stage["Diffusion Stage 进程 (StageDiffusionProc 或 Inline)"]
        stageProc["StageDiffusionProc\nZMQ 传输与 Stage 生命周期"]
        engine["DiffusionEngine\n准入 / 单繁忙循环 / RPC 排序 / Warmup / Abort"]
        sched["BaseScheduler\nRequestScheduler | StepScheduler"]
        exec["DiffusionExecutor\nuni | mp | ray"]
        q["Per-Request asyncio.Queue\n统一每请求输出流"]

        stageProc --> engine
        engine --> sched
        sched -->|"DiffusionSchedulerOutput"| engine
        engine --> exec
        engine --> q
    end

    subgraph workerLayer["Worker 执行层"]
        wproc["WorkerProc\n(仅 mp 后端 IPC 与 AsyncOutputThread)"]
        ractor["RayDiffusionWorkerWrapper\n(仅 ray 后端跨节点 GPU Actor)"]
        worker["DiffusionWorker (WorkerWrapperBase)\n设备 / 通信组 / LoRA / Profiling / Sleep-Wake"]
        runner["DiffusionModelRunner\nPipeline / 编译 / Cache / StepRequestState / InputBatch"]
        pipe["Diffusion Pipeline\n模型前向计算"]

        wproc --> worker
        ractor --> worker
        worker --> runner --> pipe
    end

    client -->|"process-backed: ZMQ"| stageProc
    client -.->|"inline: 直接调用"| engine
    exec -->|"mp: broadcast / result_mq"| wproc
    exec -.->|"uni: 进程内直调"| worker
    exec -->|"ray: Actor RPC"| ractor
```

**别把“Stage 进程”和“Worker 进程”混为一谈**：在 vLLM-Omni 中，Stage 决定对外接不接 ZMQ，Worker 决定内部用单卡直调（`uni`）、多卡子进程（`mp`）还是跨机 Ray Actor（`ray`），两套层级完全正交 `[B]`。

<details class="ch02-note">
<summary>核对九大核心组件职责边界表（Owns vs Does Not Own）</summary>

| 组件 | 负责（Owns） | 绝不负责（Does not own） |
| :--- | :--- | :--- |
| **`StageDiffusionProc`** | ZMQ 传输收发、将 Stage 包装为独立 OS 进程的生命周期管理 | 调度算法、设备张量执行 |
| **`DiffusionEngine`** | 请求准入、单一控制繁忙循环（busy loop）、协调 Scheduler 与 Executor、RPC 顺序串行化、每请求输出流、启动 Warmup、Abort 路由 | 具体合批策略细节、设备初始化、模型前向计算 |
| **`BaseScheduler`** | 请求状态机、`waiting`/`running` 集合、容量上限（`max_num_running_reqs`，默认取自 `od_config.max_num_seqs=1`）、兼容性检查、终态转换 | IPC 通信、Worker 调用、输出格式化、**任何模型张量** |
| **`RequestScheduler`** | 完整请求波次（complete-request waves）调度、请求级批处理的可选准入等待窗口（`request_batch_max_wait_ms`） | 去噪步级进度 |
| **`StepScheduler`** | 每请求的去噪步进度（`step_index`）与步级完成判定 | Pipeline 张量与模型侧状态 |
| **`DiffusionExecutor`** | 执行后端抽象合约、Worker RPC 分发、健康检查、关停清理（三大实现：`UniProcDiffusionExecutor` / `MultiprocDiffusionExecutor` / `RayDiffusionExecutor`） | 请求准入与请求状态机转换 |
| **`WorkerProc`** | 单个 `mp` Worker 子进程的 IPC 主循环、rank-aware 回复规则与后台 `AsyncOutputThread`（`uni` 后端不使用） | 调度策略 |
| **`DiffusionWorker`** | 设备与分布式通信组初始化、构造 ModelRunner、LoRA 激活、Profiling、Sleep/Wake 显存管理、代理 Runner 调用（外层封装于 `WorkerWrapperBase`） | 请求准入与排队 |
| **`DiffusionModelRunner`** | 加载 Pipeline 与编译配置、Cache/Offload 集成、RNG 生成器设置、请求级静态批与步级 `StepRequestState`/`InputBatch` 持久化状态管理与前向执行 | 请求排队与跨 Stage 路由 |

</details>

#### 唯一策略-执行边界契约：`DiffusionSchedulerOutput`

[DiffusionSchedulerOutput](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L280-L304)是单次调度周期内的结构化结果，使用普通 dataclass。调度器可[设置 use_mixfusion 和恢复信息](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/step_scheduler.py#L80-L96)，执行前还可能[过滤取消或超时的请求](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/diffusion_engine.py#L1340-L1367)。`[A]`
1. **新请求记录**。`scheduled_new_reqs[i].diffusion_kv_metadata` 是[单条请求的分页元数据](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L216-L239)。顶层 `kv_connector_metadata` 属于本轮连接器操作。原生 AR → DiT 导入要求调度器分页，详见[第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md)。`[A]`
2. **存量活跃请求引用**：Runner 上已经持久化缓存状态的 `request_id` 列表（Step Mode 下无需重复传完整请求载荷）；
3. **已完成/退休请求 ID**：通知 Runner 立即清理对应状态与失效缓存；
4. **可选 KV 预取任务**：配合数据面掩盖跨 Stage KV 注入延迟 `[B]`。

Executor 与 Worker **只消费 `DiffusionSchedulerOutput`，绝不自行准入、重排或转发请求**（唯一文档化调度特例是下文 2.4 节的 DLO AllGather DP 并发）`[B]`。

---

### 2.3 单繁忙循环串行化、过期控制 RPC 与请求状态机

在并发服务中，推理循环执行的同时，外部可能并发发来 `abort`、动态交互更新（如流式视频 mid-generation prompt update）或状态控制 RPC。如果允许外部协程直接把控制 RPC 塞进 Executor 传输层，就会与正在途中的模型前向调用在共享队列或设备流上撞车。

vLLM-Omni 的解法极其克制且确定性强：**Single Busy Loop（单繁忙循环）严格串行化** `[B]`：

1. **执行优先于控制排空（Strict Ordering）**：所有异步请求共享 `DiffusionEngine` 内部的唯一 busy loop，Worker 执行调用与控制类 RPC 全部经由该循环串行发出。每次执行调用返回后，Engine **必须先调用 `scheduler.update_from_output(...)` 更新请求进度与终态，然后再排空队列中挂起的控制 RPC** `[B]`。
2. **防 `request_id` 复用竞态（Stale-Interaction Expiry）**：假设请求 `req-42` 在第 19 步结束时已自然完成，但客户端此前发出的交互控制 RPC 还在队列里排队，甚至客户端紧接着又以同一 ID `req-42` 提交了新请求。为杜绝误操作，每个排队交互在提交时刻都会**绑定当时 Scheduler 中的具体请求对象实例**；在真正投递前若该实例已完成、被移除或被新实例替换，该交互自动判定为**过期（expired）**——不触发任何 Worker 调用，也不唤醒 Scheduler，直接无报错返回 `[B]`。
   > [!IMPORTANT]
   > **工程语义陷阱**：由于过期控制 RPC 静默无报错返回，**“控制 RPC 未抛异常”并不等价于“控制指令在设备上实际生效”**；而未知 `request_id` 则会在提交入口直接被拒绝 `[B]`。
3. **单请求异常隔离 vs 进程级 Fail-Closed**：单条请求在执行期抛出的常规异常由 Engine 捕获并转化为该请求的 `FINISHED_ERROR` 输出，不影响同引擎内其他请求；但一旦 Worker 进程组死亡或发生致命集体通信超时，Executor 立即将自身标记为死亡（**fail-closed**），后续健康检查抛出 `EngineDeadError`，由外层 Stage Client 接管整 Stage 重启 `[B]`。
4. **完整请求状态机**：

```mermaid
stateDiagram-v2
    [*] --> WAITING: 请求准入入队
    WAITING --> RUNNING: Scheduler 选中并进入 DiffusionSchedulerOutput
    WAITING --> FINISHED_ABORTED: 排队期收到 abort
    RUNNING --> FINISHED_COMPLETED: 全部去噪步完成并 post_decode
    RUNNING --> FINISHED_ABORTED: 执行期收到 abort 并退休状态
    RUNNING --> FINISHED_ERROR: 捕获单请求执行异常
    FINISHED_COMPLETED --> [*]
    FINISHED_ABORTED --> [*]
    FINISHED_ERROR --> [*]
```

> **源码演进标注 `[A][U]`**：`PREEMPTED` 状态与 `BaseScheduler.preempt_request()` 方法已定义在 Scheduler API 中并有单元测试覆盖，但当前 `DiffusionEngine` 主循环**尚未调用抢占路径**。

---

### 2.4 三大 Executor 后端与 `mp` 两阶段异步 D2H/SHM 输出

#### 1. `uni` / `mp` / `ray` 三后端深度对比

| 维度 | `uni` (`UniProcDiffusionExecutor`) | `mp` (`MultiprocDiffusionExecutor`) | `ray` (`RayDiffusionExecutor`) |
| :--- | :--- | :--- | :--- |
| **默认选择条件** | `num_gpus == 1`（或显式指定）`[B]` | `num_gpus > 1`（或显式指定）`[B]` | 显式指定（跨节点/集群部署）`[B]` |
| **Worker 形态** | 同进程内直接持有 `WorkerWrapperBase` `[B]` | 每卡独立派生 `WorkerProc` 子进程 `[B]` | 跨节点 `RayDiffusionWorkerWrapper` GPU Actor，全局 rank 按主机分组，各 Actor 见本地 `device 0`；集体通信走共享 TCP rendezvous `[B]` |
| **IPC 与设备同步** | 无 `MessageQueue` / ZMQ / `/dev/shm`；返回设备侧物化输出（含流式 chunk）前记录 producer-stream 完成事件，消费线程在输出流等待该事件并记录 tensor storage；**无输出的中间去噪步不做同步** `[B]` | 共享内存 broadcast queue + rank-aware `result_mq`；Request-mode 自动启用**双消息异步 D2H/SHM 输出** `[A][B]` | Actor RPC + CPU 拷贝后经 Ray 序列化；最终输出走同步 RPC（无异步泵）；Request-mode `CHUNK_READY`（如 CausVid）经 driver 持有的 `ray.util.queue.Queue` + barrier sentinel 回传 `[A][B]` |
| **超时与取消机制** | RPC `timeout` 参数仅保持接口签名一致，**实际不强制执行**（卡死 Worker 会阻塞调用线程）；黏性加速器故障由失败回调标记死亡 `[B]` | Worker 进程哨兵监控存活；`drain_async_outputs` 在 sleep 前最长阻塞 **`10.0 s`**；`wait_output_ready()` 默认超时 **`600.0 s`**（`VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT`）`[A][B]` | 空闲期持续监控 Actor 存活；合作式取消走专用 `cancel` concurrency group 更新每 Worker 本地标志表，不依赖 POSIX SHM 名称，原生兼容多机 `[A][B]` |
| **关停宽限期** | 关闭进程内 Worker、释放最后模型引用并清缓存；关停失败则拒新请求但保留 Worker 供重试，仅在 `shutdown_complete` 后标记完成 `[B]` | 请求停止并等待宽限期：普通平台 **`15 s`**，**Ascend NPU 为 `60 s` 共享宽限期**，外层 NPU `mp` Stage Client 等待 **`80 s`**（受 `uses_multiproc` 控制），超时后 terminate/kill `[B]` | 给予 Actor 最长 **`5 s`** 关停时间，随后强制 kill 并删除自有 `PACK` Placement Group `[B]` |

#### 2. `mp` 两阶段异步输出（Async Diffusion Output）：消灭 D2H 与 SHM 气泡

**问题直觉**：在 `mp` 多卡部署中，当一张高分辨率图像（例如 `1024×1024` 甚至多帧视频）完成最后一步去噪与 VAE 解码后，结果张量仍躺在 GPU/NPU 显存里。如果 Worker 主线程同步把张量拷回主机内存（D2H）再写入 `/dev/shm` 共享内存段，期间整组 GPU 都会停下来干等 CPU 与 PCIe，形成肉眼可见的 **GPU Bubble**。

**双消息流水线解法 `[A][B]`**：vLLM-Omni 在 `mp` 后端的 Request-mode 中，把“计算完成”与“结果物化就绪”拆分为以 **`async_output_id`** 关联的两条异步消息（封装在 `AsyncDiffusionOutput` 中，经 `_result_mq_lock` 串行写入单写者 `result_mq`）：

```mermaid
sequenceDiagram
    autonumber
    participant Exec as MultiprocDiffusionExecutor
    participant Pump as ResultPumpThread (唯一读线程)
    participant WMain as WorkerProc 主线程 (计算流)
    participant AsyncT as AsyncOutputThread (d2h_stream 侧流)

    Exec->>WMain: 广播 Req 1 前向 RPC (rpc_id)
    WMain->>WMain: GPU 执行 Req 1 Forward + VAE Decode
    WMain->>WMain: record_device_event() 记录 gpu_event
    WMain->>AsyncT: 将 Req 1 (async_output_id, gpu_event) 推入打包队列
    WMain->>Pump: 发送 COMPUTE_DONE (rpc_id, async_output_id)
    Pump->>Exec: 兑现 _rpc_futures[rpc_id] (GPU 立即可调度下一请求)

    par GPU 计算 Req 2 (主计算流)
        Exec->>WMain: 广播 Req 2 前向 RPC (零气泡启动)
        WMain->>WMain: GPU 执行 Req 2 Forward
    and AsyncOutputThread 侧流打包 Req 1 (完全重叠)
        AsyncT->>AsyncT: d2h_stream.wait_event(gpu_event)
        AsyncT->>AsyncT: pin_memory + copy_(non_blocking=True)
        AsyncT->>AsyncT: pack_diffusion_output_shm() (>= 1 MB 写 /dev/shm)
        AsyncT->>Pump: 发送 OUTPUT_READY (async_output_id, shm_meta)
    end

    Pump->>Pump: 解包 SHM 并在 _futures_lock 下兑现 _output_futures[async_output_id]
    Pump->>Exec: 投递 Req 1 最终 DiffusionOutput
```

机制中的四个工程细节决定了它的正确性与高吞吐 `[A][B]`：
1. **防乱序到达竞态**：`WorkerProc` 先把打包任务入队给后台守护线程 `AsyncOutputThread`，再发送 `COMPUTE_DONE`；但操作系统线程调度可能导致 `OUTPUT_READY` 比 `COMPUTE_DONE` 更早到达 Executor。为此，`ResultPumpThread` 作为 `result_mq` 的唯一读取线程，收到 `OUTPUT_READY` 时先解包 SHM，再在 `_futures_lock` 保护下检查：若 `_output_futures[async_output_id]` 已注册则直接兑现，否则暂存进 `_completed_outputs` 字典等待主协程认领 `[A][B]`。
2. **SHM 阈值判定**：`pack_diffusion_output_shm()` 以 **`max(view_bytes, storage_bytes)`** 对比常量 **`_SHM_TENSOR_THRESHOLD = 1 MB`** 决定是否落盘 `/dev/shm`（用 `max` 是为了避免大底层 storage 上的小视图意外通过 pickle 序列化导致隐性内存爆炸）`[A][B]`。
3. **Request-Batch 独立拆分兑现**：当 `execute_model_batch` 同时跑多条请求时，Executor 通过 `_batch_split_map` 将批级 `async_output_id` 拆解为 `{batch_id}/{request_id}`，按每条请求独立兑现输出 Future `[A][B]`。
4. **实测收益与边界（HunyuanImage-3.0, TP4）** `[B]`：
   - `1024×1024`：QPS 从 `0.4773 → 0.4802`（**`+0.60%`**）；
   - `768×768`：QPS 从 `0.8370 → 0.8533`（**`+1.95%`**）。
   - **第一性原理归因 `[D]`**：图像越小，DiT 前向总耗时越短，而固定开销的 D2H + SHM 打包占比相对更高，因此将其隐藏到 `d2h_stream` 后获得的净 QPS 涨幅越显著。
   - **当前限制 `[B][U]`**：当开启 `step_execution=True` 走 `execute_stepwise` 时，系统**不会启动** `ResultPumpThread` 与 `AsyncOutputThread`，仍沿用同步返回路径（未来规划仅在最后一步启用异步 D2H）；此外，`mp` 异步输出在物化期间遭遇 abort 或消费者断连时的自动记账释放仍在跟踪演进中（官方设计文档标注 `pending #6253/#6439/#6580`）`[B][U]`。

---

### 2.5 特殊执行路径、启动 Warmup、取消清理与五大不变量

#### 1. DLO AllGather DP 并发（唯一文档化分发特例）
当部署同时满足 `data_parallel_size > 1`、`enable_distributed_layerwise_offload=True` 且 `dlo_use_allgather=True`（支持 `mp` 与 `ray`）时，每张卡各自只保存模型参数的一个分片，前向时需要通过 AllGather 集体通信临时拼装权重层。如果每张卡都跑同一条请求，算力纯属浪费；但如果直接把多请求合并成大 batch 走融合前向，又会打乱单卡显存预算。

为此，`DiffusionEngine` 进入 **`dp_concurrent = True`** 特殊模式 `[A][B]`：
- 自动将 `scheduler.max_num_running_reqs` 覆写为 `dp_size`；
- 分发前强校验波次内所有请求的采样参数与 `extra_args` 完全一致（确保各 DP rank 迭代步数与权重 AllGather 集体调用序列严格对齐，防止死锁）；
- 路由至 `execute_request()`（而非融合 `execute_model_batch()`），每个 DP rank 按模映射 **`req[dp_rank % len(req)]`** 取出各自负责的请求——于是各卡在同一轮权重 AllGather 集体通信的掩护下，并行计算完全不同的用户请求 `[A][B]`！
- 为提高波次凑满率，支持可选准入汇聚窗口 `min(0.3s, wait/2)`；而在 `hsdp_data_parallel`（HSDP，Hybrid Sharded Data Parallel，混合分片数据并行）配置下，默认将 `request_batch_max_wait_ms` 设为 `500 ms` `[B]`。

#### 2. AR Diffusion Chunk-Step 分组与挂起
对于声明 `supports_chunk_step_grouping` 的流式 AR-Diffusion 模型（如 `ARDiffusionModelRunner`），为了兼顾低 CPU 调度开销与及时响应控制交互，Runner 允许在单次调用内将单流式请求推进到**当前 chunk 的倒数第二步**（把最后一步留到下一次调用），从而让 Scheduler 恰好在每个 chunk 边界获得介入处理控制 RPC 的窗口，并通过 `ar_diffusion_step_wait` / `ar_diffusion_resume_step` 钩子把边界等待截止时间与唤醒原因统一交还给 Scheduler 管辖 `[A][B]`。

> **微型走查示例（4 步 Chunk 响应中途 Prompt 修改）**：假设一条流式视频请求的当前 Chunk 包含 4 个去噪步（Step 0–3），在 Step 1 执行期间客户端发来“中途切换光照风格”的交互控制 RPC。
> 1. **组内连跑（省去 2 次 IPC 往返）**：Runner 在单次调用内连续跑完 Step 0 → 1 → 2，在倒数第二步主动停下交回控制权（刻意留出 Step 3）；
> 2. **边界安全插队更新**：`DiffusionEngine` 单繁忙循环借此间隙无竞态地排空队列里的控制 RPC，将新 prompt 条件嵌入写入该请求状态；
> 3. **末步吐帧并挂起候场**：下一轮调用执行 Step 3 并触发 `post_decode` 输出本 Chunk 帧，随后经 `ar_diffusion_step_wait` 将等待截止时间与唤醒句柄交还 Scheduler，等待下一段 AR 条件块抵达再由 `ar_diffusion_resume_step` 续跑 `[B][D]`。

#### 3. 启动 Warmup 与 Graph Capture 强校验
在线图像/视频服务最怕首条真实请求撞上 JIT 编译与显存池冷启动抖动。`DiffusionEngine.make_engine()` 在构造完 Executor 与 Scheduler 后严格执行两道启动闸门 `[A][B]`：
1. **Dummy Warmup**：默认跑一次虚拟热身（将 warmup frame count 置为 `0` 可跳过）；
2. **Graph Capture 强校验**：若配置了 `additional_config.diffusion_graph_warmup_profiles`（最多支持 2 个 T2I profile），启动期会逐一预热并**强制核验每个 Worker 均真正保留了设备图（CUDA/Device Graph）而未静默回退至 eager 模式**——只要任一 Worker 回退 eager，启动直接失败（fail-fast）`[B]`；
3. **全局设备同步**：任一 warmup 完成后，Engine 对所有 Worker 统一调用 `synchronize_device`，等待所有异步内核与内存分配彻底排空，杜绝冷启动尾延迟泄漏到首条线上请求 `[B]`。

#### 4. 取消回收、LoRA 卸载顺序与 NPU 关停宽限期
- **Abort 级联清理**：`abort()` 将目标 `request_id` 推入中止队列，由 busy loop 标记 `FINISHED_ABORTED` 并清理 Scheduler 簿记；在途执行一返回，Engine 立刻通知 Worker 退休已取消的 step-mode 状态，Runner 不仅删除 `StepRequestState`，还必须**使包含该终止请求的缓存 `InputBatch` 失效**，防止缓存悄悄持有模型私有张量造成隐性 OOM `[A][B]`。
- **共享权重消费者的 LoRA 卸载顺序陷阱**：对于共享权重消费者（shared-weight consumer），Worker 在拆离 Runner 和关闭导入权重之前，**必须先关闭并丢弃 LoRA manager**——因为默认的 LoRA 管理器即便从未加载过任何 adapter，内部也会持有 Pipeline 对象引用，导致权重显存无法释放 `[B]`。
- **Ascend NPU 60 s / 80 s 关停宽限期**：在 `mp` 多进程模式下，普通 GPU 平台给 Worker 的关停宽限期为 `15 s`；但在 Ascend NPU 上，应用层汇报关闭后底层 NPU/HCCL 运行时仍需较长时间完成上下文与设备资源清理，因此 `mp` 后端对 NPU 给予 **`60 s` 共享宽限期**，且外层 NPU `mp` Stage Client 等待 **`80 s`**（由 `uses_multiproc` 控制，`uni` 模式维持常规信号关停）`[B]`。

#### 5. 五大运行时不变量（Candidate Invariants） `[B]`

| 不变量编号 | 强制系统契约 | 违背时的典型故障 |
| :--- | :--- | :--- |
| **`DIFF-RUNTIME-INV-001`** | 每个已准入请求在完成/取消/失败前，必须有且仅有 Scheduler 一个生命周期所有者 | 消费端断连后出现僵尸 `request_id` 或双重释放 |
| **`DIFF-RUNTIME-INV-002`** | Executor/Worker 严格按 `DiffusionSchedulerOutput` 执行，不得自主准入、重排或转发（DLO AllGather DP 映射为唯一文档化特例） | 调度器与设备端状态脱节、取消失效 |
| **`DIFF-RUNTIME-INV-003`** | 所有终态路径（完成/取消/报错）必须彻底释放请求状态、临时张量、钩子与运行时资源 | 长时间线上运行后显存缓慢爬升直至 OOM |
| **`DIFF-RUNTIME-INV-004`** | Cache、Profiling、Offload 与并行特性须通过定义好的 runtime hooks 挂载，不得私建第二套请求生命周期 | 钩子状态在 abort/异常路径残留，污染后续请求 |
| **`DIFF-RUNTIME-INV-005`** | 批处理与异步输出必须按稳定 `request_id` 映射，绝不依赖假设的完成顺序或临时 batch 槽位下标 | 步间插队或异步乱序返回时发生跨用户串图 |

---

## 3. Part B：Diffusion Continuous Batching 深度解析

### 3.1 第一性原理：为什么 Diffusion Continuous Batching 截然不同于 AR LLM？

在纯文本 AR LLM 中，Continuous Batching（迭代级调度）的逻辑非常直观：每条请求每个 decode 步都只产出 1 个 token，所有请求的“单步计算单元”都是统一的 `[1, D]` 向量，只需维护 KV Cache 页表即可随时把新请求拼进当前 batch。

而 Diffusion 模型的计算画像在五个维度上与 AR LLM 截然相反 `[B][D]`：

| 对比维度 | AR LLM Continuous Batching | Diffusion Continuous Batching |
| :--- | :--- | :--- |
| **执行形态** | 变长自回归生成，直至碰到 `EOS` 或 `max_tokens` | 预先给定步数 $T$（`num_inference_steps`，如 20/30/50 步）的**固定步数迭代去噪** |
| **每步状态体积** | 每步只前向 1 个新 token，历史靠 Paged KV Cache 复用 | 每步须对**整张图像/整段视频的全部空间/时空 Latents**（数千至数万 token）重做全量 DiT 前向 |
| **步间采样器状态** | 无状态 Softmax 采样 + RNG（或轻量重复惩罚） | 每条请求持有**强有状态的私有扩散调度器（`state.scheduler`）**（含独立 `timesteps` 序列、一阶/多阶历史噪声缓冲、sigma 曲线与独立 RNG） |
| **输入异构维度** | 仅序列长度不同，词表与隐藏维完全统一 | **提示词长度、图像高/宽/分辨率、CFG 开关、LoRA、注意力调度窗口、总步数、当前步进度**均可各不相同 |
| **首包延迟来源** | Prefill 完成后第 1 步即出首 token | 若按整请求串行/静态合批，新请求必须苦等前一波全部 20–50 步去噪与 VAE 解码结束（排队等待轻易飙升至十余秒！） |

对兼容的请求，DiT 可为各自的 timestep 构造条件，并把同一个去噪步的矩阵运算合并。步级调度让执行器在每一步结束后重新检查准入。若有空闲槽且队首请求满足兼容性约束，就有机会在下一步加入。已完成的请求则退出批次并按协议释放状态。

---

### 3.2 统一四象限执行矩阵与每请求输出流解耦

vLLM-Omni 在架构上做了一项极漂亮的化繁为简：**`DiffusionEngine` 不存在独立的“串行模式”或独立的“Continuous Batching 模式”**，所有执行路径都由 **`step_execution`**（步级开关）与 **`max_num_seqs`**（并发槽位上限）两个正交参数统一派生为四象限矩阵 `[A][B]`：

| 配置组合 | Engine Mode | Scheduler 实现 | Executor 入口 | Runner 路径与执行语义 |
| :--- | :--- | :--- | :--- | :--- |
| `step_execution=False`, `max_num_seqs=1` | `REQUEST_BATCH` | `RequestScheduler` | `execute_batch()` | `execute_model()`：单请求完整 `forward()`（保守串行路径）`[A][B]` |
| `step_execution=False`, `max_num_seqs>1` | `REQUEST_BATCH` | `RequestScheduler` | `execute_batch()` | `execute_model_batch()`：兼容请求的静态波次融合完整 `forward()` `[A][B]` |
| `step_execution=True`, `max_num_seqs=1` | `STEP_BATCH` | `StepScheduler` | `execute_step()` | `execute_stepwise()`：单请求每次 tick 推进 1 个去噪步（适合流式吐帧或细粒度中途取消）`[A][B]` |
| `step_execution=True`, `max_num_seqs>1` | `STEP_BATCH` | `StepScheduler` | `execute_step()` | `execute_stepwise()`：多兼容请求按去噪步波次协同推进，支持步间动态插队与早退（**Diffusion Continuous Batching**）`[A][B]` |

`DiffusionEngine` 的初始化固定遵循严格 5 步：解析模型前后处理钩子 → 按上述矩阵选定 `REQUEST_BATCH` 或 `STEP_BATCH` → 构造 `DiffusionExecutor` → 构造（或接受依赖注入的）`RequestScheduler` / `StepScheduler` → 绑定对应分发方法 `execute_batch` 或 `execute_step` `[B]`。

#### 统一每请求输出流（Unified Per-Request Output Stream）

无论客户端调用的是流式接口还是普通同步接口，Engine 内部只走**唯一一套异步输出流协议**：每条请求准入时，都会创建按 `request_id` 索引的 **`asyncio.Queue[DiffusionOutput]`**，统一经由 `step_streaming()` / `async_add_req_and_stream_response()` 消费（非流式调用方只取最后一条终态输出；旧接口 `step()` 与 `async_add_req_and_wait_for_response()` 已标记弃用封装）`[A][B]`。

**若消费者中途断连会发生什么？** 在[输出流 finally 分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/diffusion_engine.py#L1864-L1876)中，Engine 先检查队列是否仍属于该请求，解绑队列并对未领取的异步输出调用 `executor.drop_output`。若流未正常结束，还会发出 `abort(request_id)`。调度器随后处理取消和状态退休。复查泄漏时需同时观察投递队列、未领取输出与 Worker 的请求状态。`[A]`

---

### 3.3 兼容性键解剖：`RequestBatchSamplingParamsKey` vs `StepBatchSamplingParamsKey`

多请求能否合并进同一个批，由 Scheduler 计算的**兼容性键**（Compatibility Key）严格判定。两种模式都覆盖影响张量形状与计算图契约的全部敏感字段——包括高/宽/分辨率、guidance / CFG 敏感字段、输出图像数、LoRA 身份等——但在**总步数**与**两个注意力调度字段**的处理上存在极为精细的差异 `[A][B]`：

1. **Request-Level (`RequestBatchSamplingParamsKey`)** `[A][B]`：
   - 要求同波内所有请求的**总去噪步数相同**（因为整波共同跑完一次完整的 `pipeline.forward(req_batch)`）。
   - Pipeline 须声明 `supports_request_batch = True`，`forward()` 接收 `DiffusionRequestBatch` 并按请求返回结果。Runner 核验数量后再按请求 ID 映射。[设计文档](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/diffusion_continuous_batching.md?plain=1#L101-L103)列举 Flux、LTX-2、SD3、Qwen-Image 等示例。同期源码另有 [SDXL](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/models/sdxl/pipeline_sdxl.py#L49-L55)与 [Wan2.2 I2V](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/models/wan2_2/pipeline_wan2_2_i2v.py#L207-L218) 的支持声明。`[A][B]`
   - 支持**突发准入汇聚（Admission Coalescing）**：当 `request_batch_max_wait_ms > 0`、Pipeline 支持 request batch、关闭 step execution 且当前无运行请求时，Scheduler 短暂延缓新波次发车以聚合突发请求，直至队列满容、短暂稳定、超时或 Engine 停止 `[B]`。
2. **Step-Level (`StepBatchSamplingParamsKey`)** `[A][B]`：
   - **剥离了总步数与当前步进度限制**（例如 Qwen-Image 默认 `allow_mixed_step_phases=True` `[B]`）：只要形状、CFG、LoRA 与注意力调度键兼容，20 步的请求和 50 步的请求、刚进场第 0 步的请求和快收尾第 19 步的请求，全部可以自由混入同一个去噪步批次！
3. **别把 `attention_schedule` 和 `attention_sigma_schedule` 的合批规则混为一谈** `[A][B]`：
   - **`attention_schedule`（含显式/继承来源位）**：虽然会按服务默认值解析，但兼容性键**显式保留了一个来源位**（source-bit）区分该值是用户显式传入还是继承自服务默认。原因在于：**显式传入的 schedule 会触发步数合法性校验，而继承默认值不触发校验**。因此，用户显式传入 `[]` 永不与省略该参数合批；即便用户显式传入的区间与服务默认值一字不差，也不会共享同一个兼容性键 `[A][B]`！
   - **`attention_sigma_schedule`（不含来源位）**：解析后只比较实际生效窗口，不携带来源位——显式传入与继承默认值只要窗口完全一致即可直接合批，窗口不同则不可合批 `[A][B]`。

---

### 3.4 四方法有状态 Step 合约与 7 步 Tick 动态插队循环

#### 1. 四方法有状态步级合约（Stateful 4-Method Contract）

任何想要接入 `STEP_BATCH` 的 Diffusion Pipeline，必须把原本黑盒的一体式 `forward()` 拆解为以下 4 个职责严明的标准操作 `[A][B]`：

| 方法签名 | 核心职责与不变量约束 |
| :--- | :--- |
| **`prepare_encode(state)`** | 校验输入、执行 Text Encoding、初始化随机噪声 latents 与 `timesteps` 序列、创建该请求私有的扩散采样调度器副本（`state.scheduler`） |
| **`denoise_step(input_batch, *, states=...)`** | 对当前步波次内全部活跃请求的状态执行**单次融合去噪前向**（DiT / UNet Forward），支持不同请求处于各自不同的 `timestep` |
| **`step_scheduler(state, noise_pred)`** | 仅凭该请求切分回来的 `noise_pred`，调用私有 `state.scheduler` 更新其 latents 并推进 `state.step_index`（**文档明令：只允许在此方法内递增步索引和就地更新 latents**） |
| **`post_decode(state)`** | 仅当请求到达流式 chunk 边界（chunk-capable pipeline）或走完最后一步时，执行 VAE 解码与后处理输出 |

以下四个代表性 Pipeline 的步级能力有不同限制。部署前还要确认后端、版本和启用的并行模式。`[A][B]`

| Pipeline | 多请求 Step Batch (`max_num_seqs > 1`) | 核心约束与工程特性 |
| :--- | :---: | :--- |
| **Qwen-Image** | 支持 | 当前**唯一**支持 MixFusion 混合分辨率步级批处理的 Pipeline `[B]` |
| **BAGEL** | 支持（图像生成） | 覆盖默认、think-mode 与单 Stage 部署；要求 `num_inference_steps >= 2`（调度 `num_inference_steps - 1` 次更新）；步级路径暂不支持 SP 与扩散缓存；两 Stage 部署仅 Diffusion Stage 走步级协议；单 Stage 显式文本回退波次派发前，Runner 会先退休已完成步态与 paged diffusion-KV 行 `[B]` |
| **HunyuanImage3** | 有条件支持 | **仅当解析后的 self-attention 后端为 `TORCH_SDPA` 时**允许 `max_num_seqs > 1`，其余后端拒绝大于 1 的分组 `[B]`  本例讨论普通步级路径。调度器分页 KV 的导入使用请求级执行，不能叠加到此处的步级配置。|
| **Helios** | 不支持 | 仅支持单活跃步请求（强制 `max_num_seqs=1`）`[B]` |

#### 2. 7 步 Tick 执行循环与动态插队演练

在 `STEP_BATCH`（`max_num_seqs > 1`）运行时，每一次调度 Tick 在 `DiffusionModelRunner.execute_stepwise()` 中严格按 **7 个阶段**推进 `[B]`：

```mermaid
flowchart LR
    S1["1. KV 接收与\nprepare_encode\n(仅新准入请求)"] --> S2["2. 汇集构建\nInputBatch\n(存量 + 新请求)"]
    S2 --> S3["3. 单次融合前向\ndenoise_step\n(跨不同 step_index)"]
    S3 --> S4["4. 按 request_id\n边界切片 noise_pred"]
    S4 --> S5["5. 逐请求独立推进\nstep_scheduler\n(私有 latents/step++)"]
    S5 --> S6["6. 边界或末步触发\npost_decode\n(推入输出队列)"]
    S6 --> S7["7. 状态回写散射 &\n终态退休/失效\n缓存 InputBatch"]
    S7 -.->|"下一 Tick 步边界\n动态插入新到达请求"| S1
```

下面通过一个**具体推演标本**（Worked Example）直观演示不同总步数、不同到达时刻的 3 条兼容请求如何在步边界无缝插队与早退 `[D]`：

> **推演设定**：`max_num_seqs = 3`，同分辨率兼容配置。
> - **Tick 0**：`Req-A`（总步数 $T_A = 20$）到达。第 1 步对其执行 `prepare_encode`；第 2–5 步批大小为 `1`（`[A: step 0->1]`）。
> - **Tick 10**：`Req-A` 已行进至 `step_index = 10`；此时 **`Req-B`（总步数 $T_B = 30$）** 与 **`Req-C`（总步数 $T_C = 12$）** 刚刚抵达队列！
>   - **Step 1**：`Req-A` 已在 Runner 拥有持久化 `StepRequestState`，**跳过编码**；仅为新准入的 `Req-B` 与 `Req-C` 执行一次 `prepare_encode`，各自拿到私有 `state.scheduler` 与初始噪声 latents。
>   - **Step 2**：构建 `InputBatch`，批内 3 行分别处于完全不同的去噪进度：`row 0 -> Req-A (t_10/20)`、`row 1 -> Req-B (t_0/30)`、`row 2 -> Req-C (t_0/12)`。
>   - **Step 3**：**单次融合 `denoise_step`**，3 条请求凭各自的 timestep conditioning 共享同一次 DiT 大矩阵乘！
>   - **Step 4–5**：按 `request_id` 边界切回 3 份 `noise_pred`，各自调用私有 `step_scheduler`，推进为 `A: 11/20`、`B: 1/30`、`C: 1/12`。
> - **Tick 19**：`Req-A` 完成第 20 步（`step_index == 20`），在 **Step 6** 立即触发 `post_decode(A)` 并将生成图像推入 `Req-A` 的 `asyncio.Queue`；在 **Step 7**，Runner 退休 `StepRequestState[A]` 并**立刻失效缓存的 `InputBatch`**，释放 1 个并发槽位，而 `Req-B (10/30)` 与 `Req-C (10/12)` 无缝继续！
> - **Tick 21**：`Req-C`（虽然比 `Req-B` 同批到达，但总步数只有 12 步）完成最终步并早退解码，释放槽位供新到达的 `Req-D` 在 Tick 22 直接插队，全程无需等待长达 30 步的 `Req-B` 结束！

读者可以在下方交互组件中亲手调节请求到达时间与步数，实时观察 Request-level 静态批与 Step-level Continuous Batching 的排队甘特图差异：

```widget:step-cb-timeline
```

---

### 3.5 零张量 Scheduler、Runner 状态隔离与防泄漏不变量

动态插队与早退意味着同一个请求在 `InputBatch` 中的物理行下标几乎每步都在漂移，且并发请求可能随时被取消。vLLM-Omni 通过四条模块级不变量（`BATCH-INV-001`–`004`）筑起内存安全与正确性防线 `[A][B]`：

1. **Scheduler 零张量原则（Zero-Tensor Scheduler）**：`StepScheduler` 只保存轻量级排队状态与步索引元数据（整数与 ID），**绝不持有任何模型张量或设备引用** `[B]`。
2. **Runner 持久化状态隔离（`StepRequestState`）**：所有模型侧活跃状态严格收拢于 Runner 托管的每请求 `StepRequestState` 实例中，包含：
   - **`state.scheduler`**：每请求独立拷贝的扩散调度器（杜绝多请求误用同一个 scheduler 实例导致步索引或高阶噪声历史缓冲区串扰）；
   - **`latents`、独立 RNG 生成器、`step_index`**；
   - **`state.extra`**：存放该 Pipeline 特有的请求局部张量（如条件 latents、mask 等）——**架构规范明令禁止把任何请求局部张量挂在共享的 Pipeline 实例属性上** `[A][B]`。
3. **弱引用泄漏防线（`InputBatch` Cache Invalidation）**：请求完成或取消时，仅仅从字典中删除 `StepRequestState` 还不够——如果 Runner 缓存的上一拍 `InputBatch` 仍持有对已退休请求张量的引用，显存就会在空闲期悬空不释放。因此每次请求退休必须显式使包含该请求的缓存 `InputBatch` 失效，并由跨 Engine / Executor / Worker / Runner 的单元测试 `test_step_request_lifecycle.py` 验证空闲态弱引用 100% 归零 `[A][B]`。
4. **结果映射与批行号彻底解耦（`BATCH-INV-004` / `DIFF-RUNTIME-INV-005`）**：因为 Tick 19 退掉 `Req-A` 后，`Req-B` 从第 1 行变成了第 0 行，整个系统严禁依赖临时 batch 下标回写结果，所有切片、状态更新与输出投递均强制以 `request_id` 为唯一主键 `[A][B]`。

---

### 3.6 实测收益、延迟/吞吐权衡与当前工程限制

#### 1. Qwen-Image Step-Execution 并发实测（1× NVIDIA H100）
[技术报告表 9](https://arxiv.org/html/2610.09307v1#S5.T9)的 Qwen-Image 512²、20 步、单张 H100 数据分两种比较。首先在 C=1 检查执行模式切换开销，再固定 Step 模式把并发从 1 增至 8。`[B]`
在 2026-10 官方技术报告（`arXiv:2610.09307v1` Table 9，H100 Nightly CI）中，针对 Qwen-Image `512²` / 20-step 开启 `step-exec` 扫频 $C=1 \to 8$，测得一组极具启发性的结果 `[B]`：

| 并发度 $C$ | 模式 | 单请求平均延迟 | 吞吐（req/s） | 峰值显存（MiB） | 关键观察 |
| :---: | :--- | :---: | :---: | :---: | :--- |
| **1** | 基线（静态单请求） | `2.41 s` | `0.415` | `55,121` | 单图基准 |
| **1** | `step-exec` | `2.42 s` | `0.412` | `55,147` | 步级框架开销可忽略（`+10 ms`） |
| **2** | `step-exec` | `2.99 s` | `0.671` | `55,148` | 吞吐立即跳涨 **`1.63×`** |
| **4** | `step-exec` | `5.93 s` | `0.667` | `55,150` | 单请求延迟随共批算力分摊上升 |
| **8** | `step-exec` | `9.66 s` | **`0.816`** | **`55,152`** | 相对 C=1 步级配置吞吐约 1.98 倍，峰值显存增加 5 MiB，平均延迟接近四倍。该显存差值限于此实验 `[B][D]` |

#### 2. Request-Level vs Step-Level 全维权衡与已知限制

| 权衡维度 | Request-Level (`REQUEST_BATCH`) | Step-Level (`STEP_BATCH`) |
| :--- | :--- | :--- |
| **排队等待延迟（Queue Wait）** | 同一执行器上的新波次通常须等待整批完成，还可能有凑批等待 | 步边界提供准入机会，仍受容量、队首顺序与请求兼容性限制。第 06 章的 12 请求追踪比较混分与普通批处理，不能据此量化两种执行粒度的差异 `[B]` |
| **长短请求共批干扰** | 必须同总步数、同分辨率；长步数波次阻塞后续所有请求 | 允许不同总步数与进度混批，短步/小图早退释放槽位；但**共批成员共享每步计算耗时**，高并发下会拉长单请求端到端延迟（如上表 `2.42 s → 9.66 s`）`[B]` |
| **`mp` 异步 D2H/SHM 重叠** | **支持**（自动开启 `AsyncOutputThread` + `ResultPumpThread`）`[B]` | **暂不支持**（`execute_stepwise` 走同步返回路径；仅末步异步化在演进计划中）`[B][U]` |
| **Diffusion Cache 兼容性** | 支持（同波共享 TeaCache / Cache-DiT 刷新）`[B]` | **当前全部 Diffusion Cache 后端在 Step Mode 下均不支持**（且调试模式会自动禁用缓存以保数值可比）`[B]` |
| **流式中间输出 (`streaming_output`)** | 仅限绑定独立 chunk emitter 的特例（如 CausVid `CHUNK_READY`）`[B]` | **原生主路径**；开启 `streaming_output=True` 自动激活步级执行，支持 chunk-capable pipeline 逐块吐帧 `[B]` |
| **FIFO 队头阻塞（HOL Blocking）** | **存在**：FIFO 保守准入，队首遇到不兼容请求即停止扫描后续队列 `[B]` | **依然存在**：普通 `StepBatchSamplingParamsKey` 仍锁定 `height/width/resolution`，只要队首来了不同分辨率的请求就会阻断整批合批！`[B]` |
| **生产成熟度** | 代表性管线（Flux / LTX-2 / SD3 / Qwen-Image）`[B]` | 多请求 Continuous Batching 当前标注为 **experimental**；保守步级路径建议使用 `max_num_seqs=1` `[B]` |

---

## 4. 小结与承上启下

本章完成了 vLLM-Omni Diffusion 子系统的“骨架”解剖：
- 在**运行时层**，通过 Stage/Worker 双层进程模型、`DiffusionSchedulerOutput` 唯一边界契约、单繁忙循环的过期 RPC 防护、`mp` 两阶段异步 D2H/SHM 重叠以及五大不变量 `DIFF-RUNTIME-INV-001`–`005`，建立了高并发、可取消、可跨硬件（含 Ascend NPU 60 s / 80 s 宽限期）的生产执行底座；
- 在**批调度层**，通过统一的 `step_execution × max_num_seqs` 四象限、4 方法步级合约与 7 步 Tick 动态插队循环，首次打破了扩散模型“按整请求排队”的僵局。

然而，3.6 节最后暴露了一道绕不过去的现实裂缝：**真实线上的生图请求从来不是整齐划一的同一尺寸**——方形封面（`1024²`）、横版插画（`1024×768`）、竖版海报（`768×1024`）与小图预览（`512²`）交错涌来时，普通 `StepBatchSamplingParamsKey` 仍会把它们挡在 FIFO 队头之外，让步级批处理瞬间退回“一图一批”的空转状态。下一章 [第 06 章：MixFusion 混合分辨率批处理原理与实测](./06_MixFusion混合分辨率批处理原理与实测.md) 将揭示 vLLM-Omni 如何用 **1D Token 序列 GCD 切块 + 预算门控 + 能力自适应三路 Attention 隔离**，在不浪费一丁点无效 padding 算力的前提下彻底击穿混合分辨率批处理壁垒。

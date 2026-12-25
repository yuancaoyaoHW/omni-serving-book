# 第 10 章 四层放置感知通信平面与 Dual-AR CUDA Graph

> **本章定位**：本章拆解 SGLang-Omni 性能领先的两大底层引擎支柱——**Part A（跨 Stage 四层放置感知零拷贝通信平面）** 与 **Part B（Stage 内 Dual-AR 统一单 CUDA Graph 优化）**。Part A 从 `CommRouter`、`CommEngine`、`stage_io` 与 `relay/*` 源码出发，完整剖析 ZMQ 控制面大音频零拷贝双帧、`LOCAL_OBJECT` 容器隔离、Direct PyTorch CUDA IPC、Pooled `CudaIpcRelay`（`64 KiB` 连续槽位分配器、**`stranded_slots` 防 GPU UAF 机制**与 `sgl_kernel.transfer_kv_per_layer_mla` 分页 KV 直传）、`<= 16 KiB` 列式内联批包与单拷贝 `ShmRelay`、无 etcd 的 `P2PHANDSHAKE` `MooncakeRelay`（及 `NixlRelay`/`NcclRelay`），以及严格防死锁的 **Control-before-wait ACK** 生命周期；Part B 深入维护者一手实录（PR `#153`），用五条 CUDA Graph 硬约束与四项工程技巧还原 Fish Audio S2 Pro 如何将 Speech Codec LLM Backbone 稳态吞吐从 **`55.6 → 88 → 121 → 126 tok/s`** 逐步推高。
>
> **证据分级约定**：`[A]` 上游 `sgl-project/sglang-omni` (`main`) 源码与 PR `#153` 核验（`comm/{data_ref,router,engine,stage_io}.py`, `pipeline/{control_plane,local_dispatch}.py`, `relay/{base,cuda_ipc,shm,mooncake,nixl,nccl}.py`）；`[B]` 官方开发者文档（`communication.html`）、SPG 博客（2026-10-13）与维护者长文（`Awesome-ML-SYS-Tutorial/transformers/omni/readme.md` 及配套 `torch/cuda-graph/readme-2.md`）；`[C]` 基于代码契约的机理推导；`[U]` 未公开或分支特定边界。

---

> **系统定位锚（Macro ↔ Micro）**  
> - **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) · [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) → **本章** → 下游 [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)  
> - **核心因果主链**：① 节点内全链路消除 D2H2D 中转拷贝（4 层按位置自动降级），以 Control-before-wait + `stranded_slots` 守住零死锁与零 GPU UAF；② 单 Stage 内部将 Slow AR + Sampling + Fast AR 9 步压缩进 1 次 `cudaGraphLaunch()`，消灭 μs 级小算子 Host 发射税  
> - **反事实警示（破坏不变量后果）**：若在 Pooled `CudaIpcRelay` 发送超时/取消时抢先回收未确认槽位，接收端异步 GPU 拷贝将读到被下个请求覆写的脏显存（静默 GPU UAF）；若先等待 `PutOperation` 完成再发 ZMQ `DataReadyMessage`，信用制后端（NIXL/Mooncake）将陷入发送等接收、接收等元数据的永久死锁；若 Dual AR 录图前未延迟至 `setup_vq_decode()` 之后，CUDA Graph 将录下缺少 Fast AR 分支的残缺图 `[A][B]`。

---

## 1. 本章技术目标与 60 秒速查卡

在 [第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md) 与 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 中，我们看到 SPG 拓扑把逻辑阶段自由地映射到“同进程 / 同卡跨进程 / 同机跨卡 / 跨物理节点”四种空间关系。如果跨 Stage 的每次张量交接都要先 D2H 拷回 CPU 内存、再序列化、再 H2D 拷回 GPU（即 D2H2D 路径），那么 SPG 带来的流水线收益很快就会被显存带宽税和延迟抖动吞噬；而反过来，在单个 Stage 内部（例如融合后的 Dual AR），如果只把大 GEMM 放进 CUDA Graph 却把 9 步 μs 级 Fast AR 留在图外 eager 执行，CPU Launch 瓶颈依然会卡死吞吐。

读完本章后，你将能够：

1. **吃透 SGLang-Omni 四层放置感知通信架构**：画出从 `Stage` $\to$ `CommEngine` / `CommRouter` $\to$ `ZMQ 控制面` + `4 层零拷贝数据面` 的精确调用路径，并掌握不暴露后端开关的全自动路由优先级。
2. **掌握 `CudaIpcRelay` 的底层硬核工程**：看懂 `64 KiB` `ContiguousSlotAllocator` 单逻辑传输模型、跨卡目标设备导入 IPC Event 防 hang、**`stranded_slots` 防 GPU UAF** 的安全哲学，以及 `sgl_kernel.transfer_kv_per_layer_mla` 分页 KV 直传。
3. **理解 `DataRef` v1 与 Control-before-wait 协议**：能够逐字段还原序列化格式，并证明为何先发控制消息再挂异步 ACK 观察是避免 NIXL/Mooncake 信用死锁的充要条件。
4. **精通 Dual AR 统一单 CUDA Graph（PR `#153`）**：针对 Fish Audio S2 Pro（Slow AR + Fast AR）的不对称计算特征，掌握 Deferred Capture、Persistent Buffers、In-place 边界协议与 Greedy `argmax` 四大技巧，理解 `55.6 → 88 → 121 → 126 tok/s` 的每一阶跃升来源与统计口径。

### 60 秒核心架构速查卡（Communication & Dual-AR Cheat Sheet）

| 维度 | 核心机制与关键常量 | 证据 |
| :--- | :--- | :---: |
| **控制面（ZMQ）** | 点对点 `PUSH/PULL`（`ipc://{base_dir}/stage_{name}.sock`）+ 全局 Abort `PUB/SUB`（`abort.sock`, 绑定后 `sleep(0.1)`）；MessagePack（`use_bin_type=True`）；`audio_data >= zmq.COPY_THRESHOLD` 走**双帧零拷贝** `send_multipart((header, audio), copy=False)`。 | `[A][B]` |
| **Tier 1 · 同进程** | `LOCAL_OBJECT`（`LocalStageDispatcher`）：零序列化、无 ZMQ、无 ACK；只读契约；Fan-out 要求 `is_isolated_projected_payload()` 校验容器隔离（张量叶节点只读共享）。 | `[A][B]` |
| **Tier 2 · 同卡跨进程** | Direct PyTorch CUDA IPC：`TorchCudaIpcPayload` v1（`ForkingPickler`、无大小上限、无 ACK、二次导出失败自动回退 Pooled）；`TorchCudaIpcStreamChunk` v1（纯 CUDA、内联元数据 `<= 64 KiB`）。 | `[A][B]` |
| **Tier 3 · 同机 Relay/内联** | ① Pooled `CudaIpcRelay`：`64 KiB` 连续槽、默认 `512 MiB × 2 = 1024 MiB` 池、`receiver_id` 句柄缓存、**目标设备导入 IPC Event**、**`stranded_slots` 防 UAF**、`transfer_kv_per_layer_mla` 分页 KV；② `<= 16 KiB` 小 CPU 块走列式 `StreamChunkBatchMessage`；③ `ShmRelay` 单拷贝 `put_chunks_async`。 | `[A][B]` |
| **Tier 4 · 跨节点** | `MooncakeRelay`：无 etcd **`P2PHANDSHAKE`**（`rdma`/`tcp`/`nvlink`）、预注册 MR 池（`512 MiB × 2`）、接收端单边 RDMA Read + `TransferNotify`、发送端 `1 ms` 轮询回收；另注册 `NixlRelay` / `NcclRelay`。 | `[A][B]` |
| **Dual AR 单 CUDA Graph** | PR `#153`：Deferred Capture + Persistent Buffers + In-place Ops + Greedy `argmax`，单次 `cudaGraphLaunch()` 覆盖 Slow AR + Sampling + Fast AR 9 步；S2 Pro Speech Codec LLM Backbone（**不含 Vocoder**）：`55.6 → 88 → 121 → 126 tok/s`（`2.27×`）。 | `[A][B]` |

> **全局交互架构蓝图**：点击下方 SVG 蓝图中的各层节点，可联动查看 SPG 拓扑、4 层放置感知通信路径（含 64 KiB Pooled CUDA IPC 槽位机制）与 Dual AR 统一单 CUDA Graph 的完整组件关系。

```arch:sglang-spg-4tier-comm
```

---

## Part A：四层放置感知零拷贝通信平面

### 2. 控制面与数据面彻底正交

SGLang-Omni 通信子系统恪守**“Stage 只认逻辑名，Router 决定物理层，Relay 只搬扁平字节”**的极简分层原则 `[A][B]`：

| 源码文件 | 核心角色与职责边界 `[A][B]` |
| :--- | :--- |
| `sglang_omni/pipeline/control_plane.py` | ZMQ `PUSH/PULL` 与 `PUB/SUB` 套接字封装、MessagePack 编解码、大音频零拷贝双帧优化、`on_submitted` 投递回执。 |
| `sglang_omni/pipeline/local_dispatch.py` | `LocalStageDispatcher`：同 OS 进程内 Stage 间的 Python 引用直传。 |
| `sglang_omni/comm/data_ref.py` | 强类型 `DataRef` v1 线协议与 `BackendRef` / `TensorMeta` / `MetadataTensorRef` 序列化。 |
| `sglang_omni/comm/stage_io.py` | 递归抽离张量、`dtype_alignment` 对齐打包、解包还原、Direct CUDA IPC 编解码与小块流式列式批包。 |
| `sglang_omni/comm/router.py` | `CommRouter`：局部性判定、NVLink/PCIe P2P 探测、传输路径自动选择与 Relay 惰性实例化。 |
| `sglang_omni/comm/engine.py` | `CommEngine`：面向 Stage 的门面，管理每目标异步发送队列/worker、Control-before-wait ACK 追踪与分页 KV 传输。 |
| `sglang_omni/relay/{base,cuda_ipc,shm,mooncake,nixl,nccl}.py` | `Relay` / `RelayOperation` 抽象、`RELAY_REGISTRY`、`CreditAllocator` 与五大物理传输后端实现。 |

#### ZMQ 控制面与大音频双帧零拷贝优化
控制面分为两条物理通道 `[A][B]`：
- **点对点协调（`PUSH` $\to$ `PULL`）**：每 Stage 绑定 `ipc://{base_dir}/stage_{name}.sock`，Coordinator 绑定 `ipc://{base_dir}/completion.sock`，分页 KV 控制面绑定 `ipc://{base_dir}/comm_{name}_rank{r}.sock`。承载 `SubmitMessage`、`DataReadyMessage`、`StreamChunkBatchMessage`、`DataAckMessage`、`CompleteMessage`、`StreamMessage`、`ShutdownMessage`、`FreezeGCMessage`、`ProfilerStart/StopMessage`、`AdminMessage`、`KVTransferPrepare/ReadyMessage`。
- **全局取消广播（`PUB` $\to$ `SUB`）**：Coordinator 绑定 `ipc://{base_dir}/abort.sock` 后显式 `sleep(0.1)` 等待慢加入订阅者就绪，全部 Stage 以空前缀 `b""` 订阅 `AbortMessage` `[A]`。

常规控制消息使用 `msgpack.packb(msg.to_dict(), use_bin_type=True)` 打包。针对终止 Stage 向 Coordinator 回传大段合成 PCM 音频的热路径，`PushSocket.send()` 内置了**零拷贝双帧优化** `[A]`：
- 当 `CompleteMessage.result` 或 `StreamMessage.chunk` 为字典，且 `audio_data` 是 `bytes` 或只读 C 连续 `memoryview`，同时长度 `>= zmq.COPY_THRESHOLD` 时：
- 发送端将信封中的 `audio_data` 临时置为 `None`，仅对轻量元数据信封做 MessagePack 打包，然后调用 `socket.send_multipart((header, audio), copy=False)` 原子发出双帧；
- 接收端 `PullSocket.recv()` 调用 `recv_multipart(copy=False)`，在 `decode_frames()` 中零拷贝将第二帧塞回 `payload["audio_data"]`，避免对数 MB 音频做无意义的 MessagePack 拷贝。
- 此外，`PushSocket.send(..., on_submitted=...)` 在 `finally` 中严格检测底层 ZMQ Future 是否已完成且无取消/异常，向持有缓冲所有权的 Scheduler 精准汇报“传输已接管” `[A]`。

---

### 3. 四层放置感知数据面逐层深挖

#### Tier 1：`LOCAL_OBJECT`（同进程引用直传）
当上游与下游属于 SPG 同一 `process` 组时，数据流**完全绕过 Relay、序列化与 ZMQ**，经 `LocalStageDispatcher.send_payload()` / `send_stream_chunks()` / `send_stream_signal()` 直接以 Python 对象引用投递到目标 Stage 的 `receive_local_*()` 回调，且无需任何 `DataAckMessage` `[A][B]`。

为防止多线程/多分支写冲突，框架施加两条只读与隔离契约 `[A][B]`：
- 接收端必须将载荷、嵌套字典/列表、张量与元数据全部视为**不可变只读对象**，发送端与投影函数在派发后严禁修改或复用原对象；
- **Fan-out 容器隔离校验**：当完整载荷扇出给多个下游时，仅当每个下游都通过 `project_payload` 产出独立的 `StagePayload`，且经 `is_isolated_projected_payload()` 递归验证任意两个下游载荷的**可变容器对象 ID 集合完全不相交**时，才允许走 `LOCAL_OBJECT`（叶节点张量仍可只读共享）；否则自动降级至跨进程路径。

#### Tier 2：Direct PyTorch CUDA IPC（同卡跨进程零池直传）
当上游与下游位于**不同 OS 进程但映射在同一张物理 GPU** 上时，无需经过额外的显存拷贝池，直接把生产者的 CUDA 显存句柄交给消费者 `[A][B]`：

1. **完整载荷（`TorchCudaIpcPayload` v1）**：
   - `extract_cuda_tensors()` 仅抽离载荷树中的 CUDA 张量叶节点；若树中混有 CPU 张量且它只是一个更大底层 Storage 的 view，会先调用 `.clone()` 避免 `pickle` 把整块冗余 Storage 一起序列化 `[A]`；
   - 剩余结构经 `pickle.dumps()` 打包为普通 ZMQ `header`（**大小不受 Pooled CUDA IPC 槽位限制，绝不拆片**），每个 CUDA 张量通过 `ForkingPickler`（PyTorch 多进程 CUDA reducer）序列化为存储句柄 `tensor_bytes`，整体嵌入单条 `DataReadyMessage`；
   - **无 `DataAckMessage`**：显存生命周期完全由 PyTorch CUDA IPC 跨进程引用计数自动托管 `[A][B]`。
   - **二次导出防崩自动回退**：PyTorch 不允许把一个“从别进程通过 CUDA IPC 导入的 CUDA 张量”再次直接导出给第三进程（会抛出含 `"received from another process"` 的 `RuntimeError`）。`Stage.send_to_stage()` 精准捕获该异常并**无缝回退至 Tier 3 Pooled `CudaIpcRelay`** `[A]`。
2. **流式分块（`TorchCudaIpcStreamChunk` v1）**：
   - 触发条件更严格：`data` 必须含 CUDA 张量、`data` 与 `metadata` **均不得含 CPU 张量**，且内联 CPU 元数据 pickle 体积 **`<= 64 KiB`**（`_DIRECT_CUDA_IPC_STREAM_INLINE_BYTES_LIMIT`） `[A]`。

#### Tier 3A：Pooled `CudaIpcRelay`（同机池化 GPU 直传、防 UAF 与分页 KV）
当跨卡 P2P 可达（NVLink / PCIe P2P）或同卡触发二次导出回退时，数据面落入 SGLang-Omni 最精密的设备端中继——**Pooled `CudaIpcRelay`** (`sglang_omni/relay/cuda_ipc.py`) `[A][B]`：

1. **有界显存池与 `64 KiB` `ContiguousSlotAllocator`**：
   - 发送端惰性分配一整块扁平 `uint8` GPU 池 `pool_tensor`：槽位粒度 `slot_size` 默认 **`64 KiB`**（`cuda_ipc_slot_size_kb`），默认总池大小 `slot_size_mb * credits = 512 MiB * 2 = 1024 MiB`（可由 `cuda_ipc_pool_size_mb` 直接覆写） `[A]`。
   - 给定大小为 $B$ 字节的扁平打包张量，分配器计算所需连续槽数：
     $$N_{\text{slots}} = \max\!\left(1,\; \left\lceil \frac{B}{64 \times 1024} \right\rceil\right)$$
     在槽位位图中执行首次适配连续空闲区搜索（`find_contiguous()`）；池满时在 `asyncio.Event` 上异步挂起等待槽位归还 `[A]`。
   - **单逻辑传输原则**：文档着重强调——连续保留 $N_{\text{slots}}$ 个槽位在协议上仍只是**一次逻辑传输**：只发 1 条 `DataReadyMessage`、接收端只做 1 次异步拷贝、最终只回 1 条逻辑 `DataAckMessage` 并一次性释放全部 $N_{\text{slots}}$ 个连续槽；`64 KiB` 仅是分配器防碎片的物理粒度，绝非应用层分页 `[B]`。
2. **按 `receiver_id` 缓存句柄与“目标设备导入 Event”防 Hang**：
   - PyTorch 每次 `pool_tensor.untyped_storage()._share_cuda_()` 仅生成一个单消费者引用计数 token，因此发送端必须按 **`receiver_id` 维度缓存导出句柄**（`pool_storage_handles[receiver_id]`） `[A]`。
   - 同步数据链如下：发送端在当前 CUDA stream 上发起 `pool_slice.copy_(flat, non_blocking=True)` 并记录跨进程事件 `ready_event = torch.cuda.Event(interprocess=True)`，将 `ready_event.ipc_handle()` 写入元数据 $\to$ 接收端校验 `ensure_peer_access(src, dst)` 并按 `pool_id` 查缓存映射远端池 $\to$ **必须在目标设备上调用 `torch.cuda.Event.from_ipc_handle(dst_device, ...)`**（源码特别防坑：跨卡场景若在源设备导入事件会导致 GPU hang！）$\to$ 执行 `stream.wait_event(ready_event)` 后发起异步 D2D `dst.copy_(src, non_blocking=True)` 并记录本地 `done_event` $\to$ 在专用 8 线程 `ThreadPoolExecutor`（`_DEFAULT_WAIT_THREADS = 8`）中等待 `done_event` 同步完成，再回发 `DataAckMessage` `[A]`。
3. **`stranded_slots`：宁可搁浅显存，绝不冒 GPU Use-After-Free 风险！**
   考虑一个致命竞态：发送端发出 `DataReadyMessage` 后，因请求被 Abort 取消或等待 `DataAckMessage` 超时，发送端协程退出了。此时它**能不能立刻把刚才那段显存槽位归还给 `ContiguousSlotAllocator` 给下一个请求覆写**？
   **绝对不能！** 因为发送端的超时或取消，**在物理上无法证明远端接收进程的 GPU DMA 拷贝已经停止读取那段显存**。一旦草率回收，新请求的张量就会覆写正在被旧接收端读取的 VRAM，酿成极难排查的静默 GPU Use-After-Free（UAF）数值损坏！
   因此 `CudaIpcRelay` 实现了保守安全策略 **`stranded_slots`**：凡发送端取消或 ACK 超时/报错，**刻意不归还槽位**，而是调用 `record_stranded_slots()` 将其永久标记为搁浅槽位；若是超时或错误，还同时将 Relay 置为 `failed_error` 阻止后续分配，宁可暴露故障也绝不引入静默数据腐化 `[A]`。
4. **扩展能力：分页 KV Cache 零中转直传**：
   面向 [第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md) 中的 EPD 分离拓扑，`CudaIpcRelay` 内置 `register_kv_pool()` / `put_kv_pages()` / `get_kv_pages()` 接口（要求每页字节数为 `8` 的倍数），接收端直接调用 **`sgl_kernel.transfer_kv_per_layer_mla`** 按页索引表从源 KV 池零中转直拷至目标 KV 池 `[A]`。

#### 推演算例：Pooled `CudaIpcRelay` 连续槽位与单逻辑 ACK 账单 `[C][D]`
假设一个跨卡（NVLink P2P 可达）的 `thinker → talker_ar` 交接载荷包含 `1,000` 个音频/视觉位置的 BF16 中间层 hidden states（`hidden_size = 2048`，单元素 `2 B`）以及对齐元数据，打包后扁平张量总字节数为：

$$B = 1000 \times 2048 \times 2 = 4{,}096{,}000\text{ B} \approx 3.91\text{ MiB}$$

套用默认参数（`cuda_ipc_slot_size_kb = 64`，默认总池 `512 MiB × 2 = 1024 MiB`，共 `16,384` 个 `64 KiB` 槽位）：
1. **槽位申请**：$N_{\text{slots}} = \max(1, \lceil 4{,}096{,}000 / 65{,}536 \rceil) = \mathbf{63}$ **个连续槽位**（物理占用 $63 \times 64\,\text{KiB} = 4{,}128{,}768\,\text{B}$，内部碎片仅 `32 KiB`，占比 `< 0.8%`），远优于传统粗粒度固定 `512 MiB` 槽位造成的 `99%` 空间浪费 `[C][D]`；
2. **单逻辑传输**：即便占用了 `63` 个槽位，发送端仍只发起 **1 次** `pool_slice.copy_(flat, non_blocking=True)`、记录 **1 个** `interprocess=True` CUDA Event、经 ZMQ 发送 **1 条** `DataReadyMessage`；
3. **跨卡同步与释放**：接收端在**目标 GPU** 上导入 IPC Event，执行 `stream.wait_event()` 后发起 1 次异步 D2D 拷贝，待本地 `done_event` 在 8 线程 wait pool 中确认完毕后，回发 **1 条** `DataAckMessage` 一次性归还全部 `63` 个连续槽位；若中途发生取消或超时，这 `63` 个槽位会被写入 `stranded_slots` 刻意滞留，绝不提前复用给下一条请求 `[A][C]`。

#### Tier 3B：`<= 16 KiB` 列式内联批包与单拷贝 `ShmRelay`
对于非本地 CPU 张量（或跨卡 P2P 不可达时的自动回退路径），数据面提供快慢两条主机内存通道 `[A][B]`：
- **`<= 16 KiB` 小 CPU 流块内联批包（`StreamChunkBatchMessage`）**：非本地 CPU 流块若满足 `data.nbytes <= 16 KiB`（`BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 * 1024`）且 `metadata` 不含张量，在 `route_stream_run()` 中直接按目标聚拢进单条列式 ZMQ 消息（字段：`request_ids`, `chunk_ids`, `dtypes`, `shapes`, `tensor_bytes`, `pickled_metadata`），自持字节无需 Relay 也无需 `DataAckMessage` `[A]`。
- **`ShmRelay`（POSIX SharedMemory 单次拷贝优化）**：以 `asyncio.Semaphore(credits)`（默认 `credits=2`）限流。针对多张量打包，`stage_io.write_payload()` 检测目标为 `ShmRelay` 时调用 **`relay.put_chunks_async(chunks)`**——直接创建 `max(size_bytes, 1)` 字节（规避 POSIX `SharedMemory` 拒绝 0 字节分配）的共享内存段，用 `torch.cat(chunks, out=torch.frombuffer(shm.buf, ...))` **一次拼入 SHM**，彻底消除“先 `torch.cat` 到临时 CPU 张量、再拷进 SHM”的二次拷贝税；接收端 `ShmGetOperation` 拷出后在 `finally` 中立即 `close()` + `unlink()` 再发 ACK `[A]`。

#### Tier 4：跨节点无 etcd `MooncakeRelay`（及 `NixlRelay` / `NcclRelay`）
跨越物理节点时，SGLang-Omni 默认启用 **`MooncakeRelay`** (`sglang_omni/relay/mooncake.py`)，并同时在 `RELAY_REGISTRY` 中注册了 `NixlRelay` 与 `NcclRelay` `[A][B]`：

1. **无 etcd 的 `P2PHANDSHAKE` 建链**：`MooncakeConnection` 调用 `mooncake.engine.TransferEngine.initialize(hostname, "P2PHANDSHAKE", protocol, device_name)`，**无需外部部署 etcd 协调集群**，直接以 `session_id = "{hostname}:{rpc_port}"` 建链，支持 `rdma`（`CommRouter` 默认）、`tcp`、`nvlink` 协议并可指定 RDMA 网卡（如 `mlx5_0`） `[A]`。
2. **预注册 MR 池 + 单边 RDMA Read + Notify**：
   - 启动期在 `cuda:{gpu_id}` 或 `cpu` 上一次性预分配连续 `uint8` 池（默认 `512 MiB * 2`）并调用 `engine.register_memory(pool_ptr, total_pool_bytes)` 注册 RDMA Memory Region，消灭逐请求注册 MR 的微秒级高开销，由 `CreditAllocator` 管理槽位偏移 `[A]`；
   - 发送端（`put_async`）校验大小 `<= slot_size`、生成 `transfer_id` 注册 `asyncio.Event`、占槽拷入张量后将 `{session_id, protocol, transfer_id, mooncake: {buffer_ptr, device_id}, transfer_info}` 填入 `DataRef.buffer.info`；
   - 接收端（`get_async`）在线程池中调用 `TransferEngine.transfer_sync(remote_session_id, local_ptr, remote_ptr, data_size, TransferOpcode.Read, TransferNotify(transfer_id, "transfer_complete"))` 执行单边 RDMA Read 并携带完成通知，读毕拷入目标张量并释放本地 credit；
   - 发送端后台协程 `notification_listener_loop()` 每 **`1 ms`** 轮询 `engine.get_notifies()`，命中 `transfer_id` 后唤醒对应 Event 并释放发送端 `CreditAllocator` 槽位 `[A]`。
3. **其余已注册后端**：
   - **`NixlRelay` (`@register_relay("nixl")`)**：预注册 NIXL Agent 内存池，经 `agent_meta` 绑定远端代理（`add_remote_agent`），接收端 `prep_xfer_dlist` 发起 `"READ"` + `notif_msg=b"done"`，分别以 `10 µs` / `100 µs` 间隔轮询 `check_xfer_state` 与 `get_new_notifs` `[A]`；
   - **`NcclRelay` (`@register_relay("nccl")`)**：按 `send_ranks`/`recv_ranks` 初始化独立 NCCL 进程组并做 warmup `isend`/`irecv` + `barrier`，数据面走零拷贝 `dist.isend`/`dist.irecv` + `CreditAllocator` `[A]`。

---

### 4. `DataRef` v1、Control-before-wait ACK 与 `CommRouter` 决策树

#### 4.1 `DataRef` v1 强类型序列化契约
除同进程引用、Direct CUDA IPC 与小块列式批包外，所有 Relay 托管传输均在 `DataReadyMessage.data_ref` 中携带后端无关的 **`DataRef` (version=1)** `[A][B]`：

| 字段 | 类型与线协议语义 |
| :--- | :--- |
| `kind` | `DataKind`：`stage_payload`、`stream_chunk`、`stream_metadata_tensor`、`kv_pages`、`weight_bucket`、`moe_expert_payload` |
| `object_id` | 全局对象 ID，形如 `{req_id}:payload:{from}:{to}` 或 `{req_id}:stream:{from}:{to}:{chunk_id}:{seq}` |
| `transport` | `TransportKind`：`local_object`、`cuda_ipc`、`shm`、`mooncake` |
| `layout` | `DataLayout`：`packed_tensors`（多张量扁平拼接）、`raw_tensor`（单张量）、`paged`、`bucketed`、`scatter` |
| `buffer` | `BackendRef(transport, info, length)`：`info` 透传各 Relay 私有元数据（如 `shm_name`、CUDA IPC pool/event 句柄、`mooncake.buffer_ptr`） |
| `header` | 去除张量后的 `StagePayload` 序列化字节——**最新 `main` 为二进制 `bytes`（MessagePack `use_bin_type=True`），同时向下兼容解码旧版 base64 `str`** `[A]` |
| `tensors` | `tuple[TensorMeta(path, shape, dtype, device, offset, size)]`：按 `dtype_alignment` 对齐填充（`pad_offset`）后的切片重建目录 |
| `metadata` / `metadata_tensors` | 流式元数据；若元数据本身夹带张量，`with_stream_metadata()` 将其抽出以 `STREAM_METADATA_TENSOR` 单独写入 Relay 并记录为 `MetadataTensorRef(path, ref)`，与主块共用同一组 `pending_ops` |

*注：任何跨进程发送前，`strip_process_local_metadata()` 都会自动剥离仅在单进程内有效的 `torch.Event` 对象 `[A]`。*

#### 4.2 Control-before-wait ACK 内存回收生命周期
`CommEngine` 为每个目标 Stage 维护独立的异步发送队列与工作协程（`send_queue_for(to_stage)` $\to$ `run_send_worker()`），严格强制 **Control-before-wait** 时序 `[A][B]`：

```mermaid
sequenceDiagram
    participant SW as Sender CommEngine (run_send_worker)
    participant SR as Sender Relay (Pool / Credit)
    participant ZQ as ZMQ Control Plane
    participant R as Receiver Stage + Relay

    SW->>SR: 1. stage_io.write_payload → put_async() 占槽写数据
    SW->>SW: 2. register_pending(object_id, ops) 登记挂起表
    SW->>ZQ: 3. 先发 DataReadyMessage(DataRef) [Control-before-wait!]
    SW->>SW: 4. arm_pending() → 异步启动 watch_pending() (不阻塞队列继续发下一包)
    ZQ->>R: 5. 接收端收到 DataReadyMessage
    R->>SR: 6. get_async(DataRef.buffer.info) 零中转拉取 + 等待完成事件
    R->>ZQ: 7. 回发 DataAckMessage(object_id)
    ZQ->>SW: 8. watch_pending() 收到成功 ACK → mark_receiver_done()
    SW->>SR: 9. wait_for_completion() → 安全释放槽位 / Credit
```

**为何必须“先发控制消息、再异步等完成”？** `[B]`
如果发送端在 `put_async()` 后同步 `await op.wait_for_completion()` 才去发 `DataReadyMessage`，那么对于单边拉取与信用制后端（如 `MooncakeRelay`、`NixlRelay` 与等待 ACK 的 `CudaIpcRelay`），接收端永远等不到包含句柄/地址的 `DataReadyMessage`，从而永远不会发起 `READ` 或回发 ACK，导致整个数据通道立即**永久死锁**！

下表汇总全部 7 种传输路径的 ACK 与内存回收生命周期 `[A][B]`：

| 传输机制 | 是否需 `DataAckMessage` | 正常回收时机 | 取消 / 超时 / 停机兜底策略 |
| :--- | :---: | :--- | :--- |
| **`LOCAL_OBJECT`** | 否 | Python 引用计数与 GC | 依赖只读契约，无后端状态 |
| **Direct CUDA IPC** | 否 | PyTorch 跨进程存储引用计数归零 | 依赖 PyTorch IPC 托管 |
| **Inline CPU Batch (`<=16 KiB`)** | 否 | 随控制消息帧字节释放 | 无后端状态 |
| **Pooled `CudaIpcRelay`** | **是**（整包 1 条） | 接收端 GPU `done_event` 同步完成 $\to$ 发 ACK $\to$ 释放全部连续槽 | **`stranded_slots` 保守不回收**（防 GPU UAF），超时/错置 `failed_error`；`close()` 等待已提交 GPU wait 结束 |
| **`ShmRelay`** | **是** | 接收端 `finally` 立即 `close()` + `unlink()` $\to$ 发 ACK $\to$ 释 Semaphore | 发送端超时/异常主动 `unlink_if_present()` 并释 credit |
| **`MooncakeRelay` / `NixlRelay`** | 是（+ RDMA Notify） | RDMA Read 附带完成 Notify $\to$ 发送端轮询命中释放 `CreditAllocator` | `close()` 停监听协程并 `deregister_memory()` 注销 MR |
| **`NcclRelay`** | 是 | `dist.isend` 对应 `work.wait()` 完成释放 credit | `close()` 调用 `dist.destroy_process_group()` |

#### 4.3 `CommRouter` 全自动决策树与默认参数
SGLang-Omni **不向用户暴露手工指定后端的开关**（`CommConfig` 仅开放缓冲参数：默认 `slot_size_mb=512`、`credits=2`、`cuda_ipc_slot_size_kb=64`、`cuda_ipc_pool_size_mb=None`、`mooncake_protocol="rdma"`、`mooncake_hostname=None`、`mooncake_device_name=""` `[A]`），而是由 `Stage` 与 `CommRouter` 按以下严格 5 级优先级自动选路，并在开启 comm trace 时发出 `comm_transport_selected` 事件记录首次选路与运行期降级切换 `[A][B]`：

```text
[1] 同 OS 进程? (target in same_process_targets)
    ├─ Stream chunk ──────────────────────────────────────────────────────► Tier 1: LOCAL_OBJECT
    └─ Payload: 单目标 OR (Fan-out 且每个 projector 容器隔离) ─────────────► Tier 1: LOCAL_OBJECT
        (不满足隔离则落入跨进程路径)
[2] 跨物理节点? (target in remote_stage_names) ───────────────────────────► Tier 4: MOONCAKE
    (注: GPU 非 CUDA-alike 平台抛 NotImplementedError)
[3] Stream chunk 为小 CPU 张量 (nbytes <= 16 KiB 且 metadata 无张量)? ────► Tier 3B: INLINE ZMQ Batch (无 ACK)
[4] 满足同卡跨进程 Direct PyTorch CUDA IPC 条件?
    条件: 同节点跨进程 ∧ src.gpu_id == src.placement_gpu_id
          ∧ target_gpu_ids == (src.placement_gpu_id,) ∧ 平台支持 CUDA_IPC
    ├─ Payload: 未禁用 direct ∧ 含 CUDA 张量 ∧ 非二次转发导入张量 ────────► Tier 2: Direct CUDA IPC (无 ACK)
    └─ Stream:  data.is_cuda ∧ data/metadata 无 CPU 张量 ∧ pickle<=64KiB ─► Tier 2: Direct CUDA IPC (无 ACK)
[5] 其余同节点 Relay 兜底路由:
    ├─ Payload 无张量或全 CPU 张量 / Stream 为 CPU 张量 ──────────────────► Tier 3B: SHM
    ├─ 含加速器张量 且 源/目标均为 GPU Stage:
    │    ├─ 同卡 (如二次转发回退) ────────────────────────────────────────► Tier 3A: Pooled CUDA_IPC
    │    └─ 跨卡: 未重映射 ∧ 可见 ∧ torch.cuda.can_device_access_peer(dst, src)
    │         ├─ P2P 可达 ────────────────────────────────────────────────► Tier 3A: Pooled CUDA_IPC
    │         └─ P2P 不可达 / 重映射 / 探测失败 (告警一次并缓存) ─────────► 自动回退 Tier 3B: SHM
    └─ 源或目标非 GPU Stage:
         ├─ Payload (CPU+GPU 混合发往 CPU Stage) ─────────────────────────► Tier 3B: SHM
         └─ Stream (GPU 张量发往非 GPU Stage) ────────────────────────────► 抛出 ValueError
```

> **交互实验指引**：操作下方的 `四层通信路由决策器`，自由组合生产者/消费者放置关系（同进程 / 同卡 / 同机跨卡 / 跨节点）、载荷类型（Tensor / KV / Audio PCM）与字节大小（`1 KiB` 至 `64 MiB`），实时比对 SGLang-Omni `CommRouter` 命中的精准层级与 vLLM-Omni D2H2D `OmniConnector` 的路径差异。

```widget:comm-tier-router
```

---

## Part B：Dual-AR 统一单 CUDA Graph 优化（PR `#153`）

如果说 Part A 解决了**跨 Stage 边界的传输税**，那么 Part B 则直击**单 Stage 内部最凶险的 CPU Launch 税**。这一优化源自 SGLang-Omni 核心维护者针对 **Fish Audio S2 Pro（~5B Dual AR TTS 模型）** 合入主干的 [PR `#153`](https://github.com/sgl-project/sglang-omni/pull/153) 及姊妹篇技术剖析 `[A][B]`。

### 5. Dual AR 极致计算不对称性与“单图 vs 双图”之辩

回顾 [第 01 章](./01_全模态模型解剖与计算特征.md) 对 RVQ（残差矢量量化）不对称性的剖析：在 24kHz、`12.5 Hz` 的 EnCodec 类声学编码器中，时间压缩比高达 `1920:1`，每帧对应多层离散 codebook token（前层编码核心语义，后层补充音色与声学细节）。Fish Audio S2 Pro 没有把 10 层 codebook 展平成单一长序列（那样会让上下文窗口暴涨 `10×`、拖垮 KV Cache 与 Attention），而是拆成串行嵌套的 **Slow AR + Fast AR** `[B]`：

| 组件 | 架构与计算规模 | KV Cache 与执行节拍 | 计算特征与系统瓶颈 |
| :--- | :--- | :--- | :--- |
| **Slow AR (`S2ProSGLangTextModel`)** | Qwen3-4B（36 层 dense, `d=2560`, 4B 参数） | 每帧 1 次 forward；持续增长的 **Paged KV Cache + Continuous Batching + RadixAttention** | 每层 4 个大 GEMM（如 `mm(8×2560, 2560×6144)`），单算子 **ms 级**；输出 `4096` 维 logits 采样第 0 层 semantic token 与 `2560` 维 hidden state `[B]`。 |
| **Fast AR (`FishQwen3AudioDecoder`)** | 4 层小 Transformer（~400M 参数） | 接收 `[hidden_proj, semantic_emb]` 2 位置前缀，沿码本深度**固定自回归 9 步**（总长恒为 **`11`**）；**预分配 Static KV，每帧用完 `.zero_()` 清零** | 每步仅 `[bs, 1, fast_dim]` 级极小 GEMM，单算子 **μs 级**，9 步循环产生极其密集的小 Kernel Launch `[B]`。 |
| **MCF（Multi-Codebook Fusion）** | 10 个独立 codebook embedding + Slow AR semantic embedding | 共 **11 个向量逐元素相加**合成单个 `2560` 维向量作为 $t+1$ 步 Slow AR 输入 | 轻量融合；对框架的唯一特殊要求是输入为聚合向量而非纯离散 token lookup `[B]`。 |
| **Codec Decoder (EVA-GAN)** | Causal ConvNet 声码器 | 每凑齐 1 帧 10 个 token 查量化码本残差相加，立吐约 **`48 ms`** PCM 波形 | Compute-bound，与 LLM 的 memory-bandwidth bound 互补 `[B]`。 |

#### 为什么朴素优化会失效？
- **失效方案 1（只对 Slow AR 录图，Fast AR 留在图外）**：在 PR `#153` 之前，Slow AR 的 ms 级大 GEMM 走了 CUDA Graph（其实大算子原本就受限显存带宽，去 launch 收益有限），而真正被 CPU launch 卡死喉咙的 Fast AR 9 步 μs 级小算子循环却在图外按请求 eager 发射，导致稳态吞吐被拖死 `[B]`。
- **失效方案 2（Slow Graph + Fast Graph 双图分录）**：Fish Audio 早期采用过双图方案，但每帧仍要执行 2 次 `cudaGraphLaunch()`，且两张图之间残留 CPU 侧张量交接、条件分支与采样调度开销 `[B]`。
- **终极方案（统一单 CUDA Graph）**：把 **Slow AR + Constrained Sampling + Fast AR 9 步循环** 完整写进同一个 `forward()`，用**单个 CUDA Graph 一次 `cudaGraphLaunch()` 覆盖整帧双 AR Decode Step**！同时两套 KV Cache 各行其道——Slow AR 走 SGLang `req_to_token_pool` 间接寻址的 Paged KV，Fast AR 走 `setup_caches()` 预分配的 Static KV，二者天然都满足虚拟地址固定不变 `[A][B]`。

### 6. CUDA Graph 五大硬约束与 PR `#153` 四大工程突破

CUDA Graph 的本质是用**静态固化换取零 CPU Dispatch 的空间换时间 Cache**（`Capture` $\to$ `Instantiate` $\to$ `Replay`），它对模型执行施加五条不可违背的硬约束 `[B]`：
1. **指针稳定性**：所有输入/输出/状态张量的 GPU 虚拟地址在 `cudaGraphExec_t` 中彻底固化，Replay 时严禁改变；
2. **禁止动态显存分配**：Capture 期间不得触发动态 `cudaMalloc`；
3. **禁止 Host-Device Sync**：如 `.item()` 或依赖主机同步/动态随机状态的 `torch.multinomial` 会立刻打断 stream capture；
4. **静态控制流**：分支与循环次数在录制期固化（故每张图仅服务一个固定 batch size，如 `bs ∈ {1, 2, 4, 8, ...}`）；
5. **录制后不自动更新**：执行路径变化必须重新捕获。

在显存控制上，由于不同 batch size 的多张 Graph 在 Decode 期互斥执行，SGLang-Omni 通过 `torch.cuda.graph(pool=...)` 让全部 batch size 共享同一个 **`global_graph_memory_pool`**，从而将整套多图锁定的显存压缩至**仅等于最大 batch size 单图的 high-water mark（峰值）** `[B]`。

围绕上述五大约束，PR `#153` 落地了四项教科书级的工程实现 `[A][B]`：

1. **Deferred Graph Capture（延迟捕获，防录残缺图）**：
   在 `factory.py::create_s2pro_sglang_engine()` 启动序列中，Step 1 先刻意置 `server_args.disable_cuda_graph = True`，阻止 `ModelWorker.__init__()` 在 Fast AR 尚未挂载时过早录图；接着按序完成 `ModelWorker` 建树 $\to$ BF16 RoPE 精度截断 $\to$ `audio_decoder.setup_caches()` 预分配 Fast Static KV $\to$ `text_model.setup_vq_decode()` 挂载音频解码器并置 `_vq_ready = True` $\to$ 最后在 Step 6 显式调用 **`model_worker.model_runner.init_device_graphs()`**，确保录下的单图完整覆盖 Slow + Fast 全路径 `[A][B]`。
2. **Pre-allocated Persistent Buffers（预分配持久缓冲区）**：
   在 `setup_vq_decode()` 中一次性预分配固定虚拟地址的 GPU 缓冲区：`_vq_codes (max_bs, num_codebooks)`、`_vq_mask (max_bs)`、`_output_codes (max_bs, num_codebooks+1)`、`_output_semantic_ids (max_bs)`、`_semantic_bias (vocab_size, -inf)`，并直接复用 `audio_decoder.codebook_embeddings` 消除多余副本 `[A][B]`。
3. **Graph 边界就地读写协议（In-place Ops 守指针稳定）**：
   - **图外写入**：`S2ProSGLangModelRunner` 在 Replay 前调用 `_update_vq_buffers()`，用 `.copy_()` 把动态批次数据就地写入 `_vq_codes` 与 `_vq_mask`；
   - **图内计算**：9 步常量循环展开，每步用 `input_pos.fill_(codebook_idx)`（`register_buffer` 注册的持久张量）更新位置、用切片赋值 `tensor[:bs] = value` 写入输出、每步用 `reset_caches()` 的 `.zero_()` 就地清空 Fast Static KV；
   - **图外读回**：Replay 结束后由 `_build_outputs()` 从 `_output_codes` 读取结果。全程所有操作只改显存内容、不改虚拟地址 `[A][B]`。
4. **Greedy `argmax` 消除 Host-Device Sync**：
   将原本依赖 `torch.multinomial` 与动态随机状态的 `_sample_with_topk` 替换为完全确定性、无状态的 **`torch.argmax(biased_logits, dim=-1)`**，以 TTS 可接受的采样权衡换取 100% 单图无同步兼容 `[A][B]`。

#### 单帧执行追踪：PR `#153` 统一单图在时间步 $t$ 的完整内存与指令轨迹 `[A][B]`
把四项技术串成一条单帧（约 `48 ms` 声学时长）的逐微步执行流水，就能直观看到“图外写入 $\to$ 单次 Replay $\to$ 图外读回”如何彻底消灭 CPU 气泡：

| 步骤 | 执行域 | 关键操作与缓冲变化 | 为何满足 CUDA Graph 五大硬约束 |
| :--- | :---: | :--- | :--- |
| **Step 1 · 图外准备** | CPU Host（图外） | `S2ProSGLangModelRunner._update_vq_buffers()` 将上一步 10 层码本与有效掩码经 `.copy_()` 写入预分配的 `_vq_codes[:bs]`、`_vq_mask[:bs]`。 | 修改内容而不改变 `_vq_codes` 固定虚拟地址（守住指针稳定性）。 |
| **Step 2 · 单次发射** | CPU $\to$ GPU | 宿主仅发 **1 次** `cudaGraphLaunch()`，把控制权彻底交给 GPU 命令处理器。 | 全帧消除上百次 Python Dispatcher 与逐算子 Launch 税。 |
| **Step 3 · MCF + Slow AR** | GPU（图内） | 读取 `_vq_codes[:bs]` 做 11 向量逐元素相加送入 36 层 Qwen3-4B，通过 SGLang `req_to_token_pool` 间接寻址写入持续增长的 **Paged KV Cache**，产出 `hidden_state` 与 `4096` 维 logits。 | Paged KV 底层页池地址固定，仅靠页表索引寻址，零动态分配。 |
| **Step 4 · 约束 Greedy 采样** | GPU（图内） | `logits + _semantic_bias` 后执行 `torch.argmax(..., dim=-1)`，切片写入 `_output_semantic_ids[:bs]`。 | 零随机数主机同步、零 `.item()` 回读，绝不打断 Stream Capture。 |
| **Step 5 · Fast AR 9 步展开** | GPU（图内） | 调用 `reset_caches()` 的 `.zero_()` 清空固定长度 `11` 的 **Static KV**；以 `[hidden_proj, semantic_emb]` 构造 2-pos 前缀，沿常量展开循环 `idx = 0..8` 执行 `input_pos.fill_(idx)` + 4 层小 Transformer + `argmax`，切片写入 `_output_codes[:bs, 1..9]`。 | 循环次数（9 步）与 Static KV 指针完全固化；`fill_`/`zero_` 全为就地算子。 |
| **Step 6 · 图外读回** | CPU Host（图外） | Replay 结束后，`_build_outputs()` 读回 `_output_codes[:bs]`，交由后处理回调送入 EVA-GAN Causal ConvNet 声码器推流 `48 ms` PCM。 | 计算与声码器流式后处理清晰解耦，多 batch size 共享 `global_graph_memory_pool`。 |

### 7. 实测递进收益与框架抽象边界回响

在 Fish Audio S2 Pro 上的受控消融实测清晰地展示了每一步底层优化的叠加威力（**严格口径说明：以下指标为 Speech Codec LLM Backbone 生成离散声学 Token 的稳态吞吐，不含 Vocoder 波形解码耗时**） `[B]`：

| 优化阶段 | 稳态吞吐（Steady-State TPS） | 相对 Eager 加速比 | 消除的核心瓶颈 |
| :--- | :---: | :---: | :--- |
| **1. Eager（无 CUDA Graph、无 Compile）** | `55.6 tok/s` | `1.00×` | 基线：Slow AR + Fast AR 9 步逐算子 Python/PyTorch 发射 |
| **2. Unified Single CUDA Graph（PR `#153`）** | **`88 tok/s`** | **`1.58×`** | 单次 `cudaGraphLaunch()` 消除 Slow + Fast 全部主机 Launch 税 |
| **3. Partial `torch.compile`（Fast Head）+ CUDA Graph** | `121 tok/s` | `2.18×` | 融合 Fast AR 内部逐元素/Norm/RoPE 细碎算子，压减 HBM 往返 |
| **4. Full-Model `torch.compile` + CUDA Graph** | **`126 tok/s`** | **`2.27×`** | 全模型算子融合与单图零发射开销完全叠加 |

**回到框架抽象第一性原理（4 可统一 vs 2 必须差异化）**：
把本章的 Fish Audio S2 Pro（Dual AR）与 [第 01 章](./01_全模态模型解剖与计算特征.md) 和 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 的 Qwen3-Omni（Thinker-Talker）放在一起对照，就彻底理解了 SGLang-Omni 的抽象边界 `[B]`：
- **必须统一的 4 项框架能力**：① LLM Backbone Serving（Slow AR / Thinker / Talker 复用 continuous batching、Paged KV、CUDA Graph）；② 四阶段 Pipeline Staging 对称契约；③ Codebook 补全 + Causal Vocoder 作为每步后处理回调；④ 后端无关的 4 层放置感知 Tensor Relay 接口。
- **必须保留差异化的 2 条硬边界**：① **Talker 实体不可与 Fast AR 强行塞进同一 `ModelRunner`**（Fast AR 只是主前向内的固定长度后处理，而 Qwen3-Omni Talker 是拥有独立 Paged KV 与独立批调度的完整服务实体）；② **异构 KV Cache 组合体系**（S2 Pro 是单 forward 内的 `Paged + Static`，而 Qwen3-Omni 是 Thinker `Paged + RadixCache` + Talker `仅 Paged`［连续投影输入无法直接走 token-ID RadixCache］+ MTP `帧内 Static`）。

---

## 8. 本章小结与下章导读

至此，SGLang-Omni 的底座能力已经完全拼齐：[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md) 解决了“算子与模块该放哪”，[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 解决了“请求与多进程怎么编排”，本章则把跨 Stage 通信压低到 4 层零拷贝直通（配合 `stranded_slots` 与 Control-before-wait 守住并发安全），又把单 Stage 内 Dual AR 压缩到单次 `cudaGraphLaunch()` 实现 `2.27×` 稳态加速。

但是，当语音助手真正走进嘈杂的真实世界——用户在模型话说到一半时随时插话打断（barge-in）、随口附和“嗯哼”、转头跟旁边同事聊两句，系统又该如何决定“该闭嘴还是该继续说”？被打断后，怎样确保对话历史只提交“用户耳朵真正听到的那半句话”，而反向回传的播放进度又不会把有界流图锁死？请进入第三篇的压轴篇章：[第 11 章：Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md)。

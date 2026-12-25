# 第 10 章：四层放置感知通信平面与 Dual-AR CUDA Graph

## 1. 一张 4 MB 的隐状态怎样跨卡零拷贝交接，又为何宁可“搁浅显存”也不敢提前回收？

**SGLang-Omni 在跨 Stage 边界用四层放置感知通道把节点内 D2H2D 拷贝压成零，并用 `stranded_slots` 守住 GPU 内存安全；在单 Stage 内部则把 Slow AR 和 9 步 μs 级 Fast AR 缝进同一个 CUDA Graph，把主机发射税一刀砍光。** `[A][B]`

**先盯住一张跨卡交接的真实张量。** 假设 `thinker` 刚算完 `1,000` 个音频/视觉位置的 BF16 隐藏状态（`hidden_size = 2048`），打包后总字节数为：

$$B = 1000 \times 2048 \times 2 = 4{,}096{,}000\text{ B} \approx \mathbf{3.91\text{ MiB}}$$

如果按传统框架走 D2H2D，这近 4 MB 数据要先跨 PCIe 拷回 Host 内存、再经共享内存写读、最后再跨 PCIe 拷进下游 GPU。而在 SGLang-Omni 里，`CommRouter` 探测到两卡之间 NVLink P2P 可达后，直接从发送端 `1 GiB` GPU 显存池里划出 **63 个连续的 `64 KiB` 槽位**（$N_{\text{slots}} = \lceil 4{,}096{,}000 / 65{,}536 \rceil = 63$，内部碎片仅 `32 KiB`、`< 0.8%`），发完 **1 条** ZMQ `DataReadyMessage` 就异步等待接收端回传 `DataAckMessage` `[A][D]`。

**现在假设用户突然断开了连接——发送端超了时，能不能把这 63 个槽位立刻还给下一个请求覆写？绝对不行！** 因为发送端超时或取消，**在物理上无法证明远端 GPU 的异步 DMA 拷贝已经停手**。一旦抢先回收，新请求的数据就会当场盖掉旧请求正在读的显存，制造出极难复现的 **GPU Use-After-Free（静默数值损坏）**。因此 `CudaIpcRelay` 宁可把这 63 个槽位记入 **`stranded_slots` 永久搁浅**、超时更直接将 Relay 标为 `failed_error` 熔断，也绝不放出半字节脏数据 `[A]`！

**两个最容易混淆的边界**：
- **别把“`64 KiB` 槽位粒度”误以为“应用层拆成 63 条消息发送”**：`64 KiB` 只是分配器防碎片的物理粒度；这 63 个连续槽位在协议上永远是 **1 次逻辑拷贝、1 条 `DataReadyMessage`、1 条 `DataAckMessage`**，收到 ACK 后一次性归还全部 63 槽 `[A][B]`。
- **也别把 Part B 的 `126 tok/s` 当成包含声码器的端到端语音速度**：PR `#153` 实测的 `55.6 → 88 → 121 → 126 tok/s`（`2.27×`）严格指 Fish Audio S2 Pro 的 **Speech Codec LLM Backbone（Slow + Fast AR）** 稳态吞吐，**不含 EVA-GAN 波形解码耗时** `[B]`。

> **全局交互架构蓝图**：点击下方蓝图中的各层节点或切换场景 Tab，可直观查看 SPG 拓扑、4 层放置感知零拷贝路径（含 `64 KiB` Pooled CUDA IPC 与 `stranded_slots`）与 Dual-AR 统一单 CUDA Graph。

```arch:sglang-spg-4tier-comm
```

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒通信/单图速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) · [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) → **本章** → 下游 [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：① 节点内全链路消除 D2H2D 中转拷贝（4 层按位置自动降级），以 Control-before-wait + `stranded_slots` 守住零死锁与零 GPU UAF；② 单 Stage 内部将 Slow AR + Sampling + Fast AR 9 步压缩进 1 次 `cudaGraphLaunch()`，消灭 μs 级小算子 Host 发射税。
- **反事实警示（破坏不变量后果）**：若在 Pooled `CudaIpcRelay` 发送超时/取消时抢先回收未确认槽位，接收端异步 GPU 拷贝将读到被下个请求覆写的脏显存（静默 GPU UAF）；若先等待 `PutOperation` 完成再发 ZMQ `DataReadyMessage`，信用制后端（NIXL/Mooncake）将陷入发送等接收、接收等元数据的永久死锁；若 Dual AR 录图前未延迟至 `setup_vq_decode()` 之后，CUDA Graph 将录下缺少 Fast AR 分支的残缺图 `[A][B]`。
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注。

| 维度 | 核心机制与关键常量 | 证据 |
| :--- | :--- | :---: |
| **控制面（ZMQ）** | 点对点 `PUSH/PULL`（`ipc://{base_dir}/stage_{name}.sock`）+ 全局 Abort `PUB/SUB`（`abort.sock`, 绑定后 `sleep(0.1)`）；MessagePack（`use_bin_type=True`）；`audio_data >= zmq.COPY_THRESHOLD` 走**双帧零拷贝** `send_multipart((header, audio), copy=False)`。 | `[A][B]` |
| **Tier 1 · 同进程** | `LOCAL_OBJECT`（`LocalStageDispatcher`）：零序列化、无 ZMQ、无 ACK；只读契约；Fan-out 要求 `is_isolated_projected_payload()` 校验容器隔离（张量叶节点只读共享）。 | `[A][B]` |
| **Tier 2 · 同卡跨进程** | Direct PyTorch CUDA IPC：`TorchCudaIpcPayload` v1（`ForkingPickler`、无大小上限、无 ACK、二次导出失败自动回退 Pooled）；`TorchCudaIpcStreamChunk` v1（纯 CUDA、内联元数据 `<= 64 KiB`）。 | `[A][B]` |
| **Tier 3 · 同机 Relay/内联** | ① Pooled `CudaIpcRelay`：`64 KiB` 连续槽、默认 `512 MiB × 2 = 1024 MiB` 池、`receiver_id` 句柄缓存、**目标设备导入 IPC Event**、**`stranded_slots` 防 UAF**、`transfer_kv_per_layer_mla` 分页 KV；② `<= 16 KiB` 小 CPU 块走列式 `StreamChunkBatchMessage`；③ `ShmRelay` 单拷贝 `put_chunks_async`。 | `[A][B]` |
| **Tier 4 · 跨节点** | `MooncakeRelay`：无 etcd **`P2PHANDSHAKE`**（`rdma`/`tcp`/`nvlink`）、预注册 MR 池（`512 MiB × 2`）、接收端单边 RDMA Read + `TransferNotify`、发送端 `1 ms` 轮询回收；另注册 `NixlRelay` / `NcclRelay`。 | `[A][B]` |
| **Dual AR 单 CUDA Graph** | PR `#153`：Deferred Capture + Persistent Buffers + In-place Ops + Greedy `argmax`，单次 `cudaGraphLaunch()` 覆盖 Slow AR + Sampling + Fast AR 9 步；S2 Pro Speech Codec LLM Backbone（**不含 Vocoder**）：`55.6 → 88 → 121 → 126 tok/s`（`2.27×`）。 | `[A][B]` |

</details>

---

## Part A：四层放置感知零拷贝通信平面

### 2. 控制面与数据面怎么分工，四层零拷贝各走哪条路？

SGLang-Omni 通信子系统恪守“**Stage 只认逻辑名，Router 决定物理层，Relay 只搬扁平字节**”的极简分层原则，**不向用户暴露手工指定传输后端的开关**（`CommConfig` 仅开放缓冲池与协议参数），完全由 `CommRouter` 按放置关系自动走通四层零拷贝通道 `[A][B]`：

1. **Tier 1 · 同进程 `LOCAL_OBJECT`**：同属 SPG 一个 `process` 组时，绕过 ZMQ 与序列化，经 `LocalStageDispatcher` 直接递交 Python 对象引用（无 ACK）。发送后严禁修改原对象；Fan-out 扇出时必须经 `is_isolated_projected_payload()` 校验各下游可变容器对象 ID 完全不相交（叶节点张量可只读共享），否则自动降级跨进程 `[A][B]`。
2. **Tier 2 · 同卡跨进程 Direct PyTorch CUDA IPC**：不同 OS 进程却落在同一张物理 GPU 时，通过 `ForkingPickler` 直接把 CUDA 存储句柄嵌入单条 `DataReadyMessage` 交给下游，**零池化拷贝、无需 `DataAckMessage`**（生命周期由 PyTorch 跨进程引用计数托管）`[A][B]`。完整载荷 `TorchCudaIpcPayload` v1 无大小上限（若含 CPU view 张量会先 `.clone()` 防序列化整块底层 Storage）；流式 `TorchCudaIpcStreamChunk` v1 要求纯 CUDA 张量且内联元数据 `<= 64 KiB`。若遇到 PyTorch 禁止的“二次导出导入张量”（抛 `"received from another process"`），`Stage.send_to_stage()` 自动无缝回退至 Tier 3 Pooled `CudaIpcRelay` `[A]`。
3. **Tier 3A · 同机跨卡 Pooled `CudaIpcRelay`（含分页 KV 直传）**：跨卡 P2P 可达或同卡二次转发回退时，发送端按 `64 KiB` 连续槽（默认总池 `512 MiB × 2 = 1024 MiB` = `16,384` 槽）划出 $N_{\text{slots}} = \max(1, \lceil B / 65536 \rceil)$ 槽，异步拷入并附 `interprocess=True` CUDA Event；接收端校验 `ensure_peer_access` 后，**必须在目标 GPU 上调用 `torch.cuda.Event.from_ipc_handle(dst_device, ...)`**（跨卡若在源设备导入会导致 GPU hang！）再做异步 D2D 拷贝，在 8 线程 wait pool 等待 `done_event` 后回发 `DataAckMessage` 一次性归还全部连续槽 `[A]`。遇到取消/超时则永久冻结为 **`stranded_slots`** 杜绝 GPU UAF；此外内置 `register_kv_pool()` + **`sgl_kernel.transfer_kv_per_layer_mla`** 支持 EPD 分离的分页 KV 零中转直传（每页字节须为 `8` 的倍数）`[A]`。
4. **Tier 3B · 小块列式内联与单拷贝 `ShmRelay`**：非本地 CPU 流块若 `<= 16 KiB`（`BATCHED_STREAM_CHUNK_BYTES_LIMIT`）且 metadata 无张量，直接打进列式 ZMQ **`StreamChunkBatchMessage`**（无 Relay、无 ACK）；更大 CPU 张量或 P2P 不可达回退走 **`ShmRelay`**（`asyncio.Semaphore(credits=2)`），通过 `put_chunks_async()` 用 `torch.cat(chunks, out=torch.frombuffer(shm.buf, ...))` **一次拼入共享内存**，彻底消除临时 CPU 张量二次拷贝税，接收端在 `finally` 立即 `close() + unlink()` `[A]`。
5. **Tier 4 · 跨物理节点无 etcd `MooncakeRelay`（及 `NixlRelay` / `NcclRelay`）**：通过 `TransferEngine.initialize(hostname, "P2PHANDSHAKE", protocol, device_name)` **免外部 etcd** 建链（支持 `rdma` / `tcp` / `nvlink`），启动期预注册 `512 MiB × 2` 连续 MR 池消灭逐请求注册开销；接收端执行单边 `TransferOpcode.Read` + `TransferNotify`，发送端每 **`1 ms`** 轮询通知释放 `CreditAllocator` 槽位。另已注册 `NixlRelay`（`10 µs`/`100 µs` 轮询）与 `NcclRelay`（独立 NCCL 组 `dist.isend`/`irecv`）`[A]`。

<details class="ch02-note">
<summary>核对通信子系统 7 个核心源码文件、ZMQ 双帧大音频零拷贝与 <code>CudaIpcRelay</code> 句柄缓存</summary>

| 源码文件 | 核心角色与职责边界 `[A][B]` |
| :--- | :--- |
| `sglang_omni/pipeline/control_plane.py` | ZMQ `PUSH/PULL`（`stage_{name}.sock` / `completion.sock` / `comm_{name}_rank{r}.sock`）与全局 Abort `PUB/SUB`（`abort.sock` 绑定后 `sleep(0.1)`）、MessagePack（`use_bin_type=True`）、大音频零拷贝双帧、`on_submitted` 回执。 |
| `sglang_omni/pipeline/local_dispatch.py` | `LocalStageDispatcher`：同 OS 进程内 Stage 间的 Python 引用直传。 |
| `sglang_omni/comm/data_ref.py` | 强类型 `DataRef` v1 线协议与 `BackendRef` / `TensorMeta` / `MetadataTensorRef` 序列化。 |
| `sglang_omni/comm/stage_io.py` | 递归抽离张量、`dtype_alignment` 对齐打包、解包还原、Direct CUDA IPC 编解码与小块流式列式批包。 |
| `sglang_omni/comm/router.py` | `CommRouter`：局部性判定、NVLink/PCIe P2P 探测、传输路径自动选择与 Relay 惰性实例化。 |
| `sglang_omni/comm/engine.py` | `CommEngine`：面向 Stage 的门面，管理每目标异步发送队列/worker、Control-before-wait ACK 追踪与分页 KV 传输。 |
| `sglang_omni/relay/{base,cuda_ipc,shm,mooncake,nixl,nccl}.py` | `Relay` / `RelayOperation` 抽象、`RELAY_REGISTRY`、`CreditAllocator` 与五大物理传输后端实现。 |

- **ZMQ 终止音频双帧零拷贝** `[A]`：当 `CompleteMessage.result` 或 `StreamMessage.chunk` 字典中的 `audio_data` 为 `bytes`/只读 C 连续 `memoryview` 且 `>= zmq.COPY_THRESHOLD` 时，`PushSocket.send()` 暂置 `audio_data=None`，仅对轻量信封 MessagePack 后调用 `send_multipart((header, audio), copy=False)`；接收端 `recv_multipart(copy=False)` 零拷贝塞回，免去数 MB 音频编解码拷贝。
- **按 `receiver_id` 缓存 CUDA IPC 句柄** `[A]`：PyTorch 每次 `pool_tensor.untyped_storage()._share_cuda_()` 仅生成单消费者引用计数 token，故发送端必须按 `receiver_id` 维度维护 `pool_storage_handles[receiver_id]`。

</details>

---

### 3. 为什么必须“先发控制消息、再异步等完成”？（Control-before-wait 防死锁）

`CommEngine` 为每个目标 Stage 维护独立发送队列与协程（`send_queue_for` → `run_send_worker`），严格强制 **Control-before-wait** 时序 `[A][B]`：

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

**反证法一眼看穿为何颠倒必死锁 `[B]`**：如果发送端在 `put_async()` 之后先同步 `await op.wait_for_completion()` 才去发 `DataReadyMessage`，那么在单边拉取与信用制后端（`MooncakeRelay`、`NixlRelay`、等待 ACK 的 `CudaIpcRelay`）下，接收端永远收不到包含远端地址/句柄的 `DataReadyMessage`，永远不会发起 `READ` 或回发 ACK——双方在第 1 个包就陷入永久死锁！

下表汇总全部 7 条数据面路径的 ACK 与内存回收生命周期 `[A][B]`：

| 传输机制 | 是否需 `DataAckMessage` | 正常回收时机 | 取消 / 超时 / 停机兜底策略 |
| :--- | :---: | :--- | :--- |
| **`LOCAL_OBJECT`** | 否 | Python 引用计数与 GC | 依赖只读契约，无后端状态 |
| **Direct CUDA IPC** | 否 | PyTorch 跨进程存储引用计数归零 | 依赖 PyTorch IPC 托管 |
| **Inline CPU Batch (`<=16 KiB`)** | 否 | 随控制消息帧字节释放 | 无后端状态 |
| **Pooled `CudaIpcRelay`** | **是**（整包 1 条） | 接收端 GPU `done_event` 同步完成 $\to$ 发 ACK $\to$ 释放全部连续槽 | **`stranded_slots` 保守不回收**（防 GPU UAF），超时/错置 `failed_error`；`close()` 等待已提交 GPU wait 结束 |
| **`ShmRelay`** | **是** | 接收端 `finally` 立即 `close()` + `unlink()` $\to$ 发 ACK $\to$ 释 Semaphore | 发送端超时/异常主动 `unlink_if_present()` 并释 credit |
| **`MooncakeRelay` / `NixlRelay`** | 是（+ RDMA Notify） | RDMA Read 附带完成 Notify $\to$ 发送端轮询命中释放 `CreditAllocator` | `close()` 停监听协程并 `deregister_memory()` 注销 MR |
| **`NcclRelay`** | 是 | `dist.isend` 对应 `work.wait()` 完成释放 credit | `close()` 调用 `dist.destroy_process_group()` |

<details class="ch02-note">
<summary>核对 <code>DataRef</code> v1 线协议 8 字段、默认参数与 <code>CommRouter</code> 五级决策源码树</summary>

**1. `DataRef` (version=1) 强类型线协议** `[A][B]`（跨进程发送前 `strip_process_local_metadata()` 自动剥离进程内 `torch.Event`）：

| 字段 | 类型与线协议语义 |
| :--- | :--- |
| `kind` | `DataKind`：`stage_payload`、`stream_chunk`、`stream_metadata_tensor`、`kv_pages`、`weight_bucket`、`moe_expert_payload` |
| `object_id` | 全局对象 ID，形如 `{req_id}:payload:{from}:{to}` 或 `{req_id}:stream:{from}:{to}:{chunk_id}:{seq}` |
| `transport` | `TransportKind`：`local_object`、`cuda_ipc`、`shm`、`mooncake` |
| `layout` | `DataLayout`：`packed_tensors`、`raw_tensor`、`paged`、`bucketed`、`scatter` |
| `buffer` | `BackendRef(transport, info, length)`：`info` 透传各 Relay 私有元数据（`shm_name`、CUDA IPC pool/event、`mooncake.buffer_ptr`） |
| `header` | 去除张量后的 `StagePayload` 序列化字节——**最新 `main` 为原生二进制 `bytes`（MessagePack `use_bin_type=True`），同时向下兼容解码旧版 base64 `str`** `[A]` |
| `tensors` | `tuple[TensorMeta(path, shape, dtype, device, offset, size)]`：按 `dtype_alignment` 对齐填充（`pad_offset`）后的切片重建目录 |
| `metadata` / `metadata_tensors` | 流式元数据；若夹带张量则以 `STREAM_METADATA_TENSOR` 单独写入 Relay 并记为 `MetadataTensorRef(path, ref)` 共用 `pending_ops` |

**2. `CommConfig` 默认缓冲参数** `[A]`：`slot_size_mb=512`、`credits=2`、`cuda_ipc_slot_size_kb=64`、`cuda_ipc_pool_size_mb=None`、`mooncake_protocol="rdma"`、`mooncake_hostname=None`、`mooncake_device_name=""`；开启 comm trace 时发射 `comm_transport_selected` 记录选路与运行期降级。

**3. `CommRouter` 五级自动选路源码决策树** `[A][B]`：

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

</details>

试着在下方交互路由决策器里组合放置关系、载荷类型与字节大小，并触发“模拟超时”亲眼看 `64 KiB` 连续槽如何锁死为 `stranded_slots`：

```widget:comm-tier-router
```

---

## Part B：Dual-AR 统一单 CUDA Graph 优化（PR `#153`）

### 4. 为什么只给 Slow AR 录图没用，必须把 9 步 Fast AR 一起缝进单张 CUDA Graph？

> **前置架构速览（完整四组件解剖详见 [第 01 章 §3.1](./01_全模态模型解剖与计算特征.md)）** `[B]`：  
> Fish Audio S2 Pro（~5B）将 10 层 RVQ 解码拆为 **Slow AR**（`S2ProSGLangTextModel`, Qwen3-4B 36L, **ms 级大 GEMM** + 持续增长的 Paged KV）与 **Fast AR**（`FishQwen3AudioDecoder`, 4L 400M, 每帧沿码本深度固定展开 **9 步 μs 级极小 GEMM** + 总长恒为 `11`、每帧 `.zero_()` 清零的 Static KV），经 MCF 11 向量相加反馈回下一帧 Slow AR，最后由 EVA-GAN Causal ConvNet 吐出约 `48 ms` PCM 波形。这种“ms 级大算子嵌套 9 步 μs 级小算子”的极端不对称，正是 CUDA Graph 选型成败的物理根因。

在 [PR `#153`](https://github.com/sgl-project/sglang-omni/pull/153) 之前，两种朴素方案都折戟沉沙 `[B]`：
- **只录 Slow AR**：Slow AR 的大 GEMM 本来就是显存带宽受限，去 launch 收益微薄；真正被 CPU 发射卡死喉咙的 9 步 μs 级 Fast AR 却留在图外 eager 跑，稳态吞吐只有 `55.6 tok/s`；
- **Slow + Fast 双图分录**：每帧仍要发 2 次 `cudaGraphLaunch()`，两图间残留 CPU 张量交接、条件分支与采样开销。

**终极破局是统一单 CUDA Graph**：把 **Slow AR + Constrained Sampling + Fast AR 9 步循环** 完整写进同一个 `forward()`，用**单个 CUDA Graph 一次 `cudaGraphLaunch()`** 覆盖整帧双 AR Decode Step！两套 KV 各行其道——Slow AR 走 `req_to_token_pool` 间接寻址的 Paged KV，Fast AR 走 `setup_caches()` 预分配的 Static KV，虚拟地址天然全固化；多 batch size（`bs ∈ {1, 2, 4, 8, ...}`）互斥重放并共享同一 **`global_graph_memory_pool`**，整套多图锁定的显存仅等于最大 batch 单图的 high-water mark `[A][B]`。

### 5. PR `#153` 怎样绕过 CUDA Graph 五大硬约束，拉出 `2.27×` 稳态跃升？

PR `#153` 用四项精准手术逐一击破 CUDA Graph 的“指针稳定、禁止动态分配、禁止 Host-Device Sync、静态控制流、录制固化”五大铁律 `[A][B]`：

1. **Deferred Graph Capture（延迟捕获，防录残缺图）**：在 `factory.py::create_s2pro_sglang_engine()` Step 1 先刻意置 `disable_cuda_graph = True`，阻止 `ModelWorker.__init__()` 在 Fast AR 尚未挂载时过早录图；依次完成建树 → BF16 RoPE 截断 → `audio_decoder.setup_caches()` → `text_model.setup_vq_decode()`（置 `_vq_ready = True`）后，Step 6 才显式调用 **`init_device_graphs()`** 一次录全 Slow + Fast 路径 `[A][B]`。
2. **Pre-allocated Persistent Buffers（固定虚拟地址缓冲）**：在 `setup_vq_decode()` 一次性预分配 `_vq_codes (max_bs, num_codebooks)`、`_vq_mask (max_bs)`、`_output_codes (max_bs, num_codebooks+1)`、`_output_semantic_ids (max_bs)`、`_semantic_bias (vocab_size, -inf)`，并复用 `audio_decoder.codebook_embeddings` `[A][B]`。
3. **图内外就地读写协议（In-place Ops）**：图外 `_update_vq_buffers()` 用 `.copy_()` 写入批次数据 → 图内 9 步常量展开，全用 `input_pos.fill_(codebook_idx)`、切片赋值 `tensor[:bs] = value`、`reset_caches()` 的 `.zero_()` 只改内容不改地址 → 图外 `_build_outputs()` 读回结果 `[A][B]`。
4. **Greedy `argmax` 消除 Host-Device Sync**：用确定性、无状态的 **`torch.argmax(biased_logits, dim=-1)`** 替代依赖 `torch.multinomial` 与动态随机状态的 `_sample_with_topk`，彻底消灭打断 Stream Capture 的隐式同步 `[A][B]`。

**受控消融实测（Speech Codec LLM Backbone 稳态吞吐，不含 Vocoder 波形解码）** `[B]`：

| 优化阶段 | 稳态吞吐（Steady-State TPS） | 相对 Eager 加速比 | 消除的核心瓶颈 |
| :--- | :---: | :---: | :--- |
| **1. Eager（无 CUDA Graph、无 Compile）** | `55.6 tok/s` | `1.00×` | 基线：Slow AR + Fast AR 9 步逐算子 Python/PyTorch 发射 |
| **2. Unified Single CUDA Graph（PR `#153`）** | **`88 tok/s`** | **`1.58×`** | 单次 `cudaGraphLaunch()` 消除 Slow + Fast 全部主机 Launch 税 |
| **3. Partial `torch.compile`（Fast Head）+ CUDA Graph** | `121 tok/s` | `2.18×` | 融合 Fast AR 内部逐元素/Norm/RoPE 细碎算子，压减 HBM 往返 |
| **4. Full-Model `torch.compile` + CUDA Graph** | **`126 tok/s`** | **`2.27×`** | 全模型算子融合与单图零发射开销完全叠加 |

<details class="ch02-note">
<summary>核对 PR <code>#153</code> 单帧（48 ms）6 步内存与指令轨迹</summary>

| 步骤 | 执行域 | 关键操作与缓冲变化 | 为何满足 CUDA Graph 五大硬约束 |
| :--- | :---: | :--- | :--- |
| **Step 1 · 图外准备** | CPU Host（图外） | `S2ProSGLangModelRunner._update_vq_buffers()` 将上一步 10 层码本与有效掩码经 `.copy_()` 写入预分配的 `_vq_codes[:bs]`、`_vq_mask[:bs]`。 | 修改内容而不改变 `_vq_codes` 固定虚拟地址（守住指针稳定性）。 |
| **Step 2 · 单次发射** | CPU $\to$ GPU | 宿主仅发 **1 次** `cudaGraphLaunch()`，把控制权彻底交给 GPU 命令处理器。 | 全帧消除上百次 Python Dispatcher 与逐算子 Launch 税。 |
| **Step 3 · MCF + Slow AR** | GPU（图内） | 读取 `_vq_codes[:bs]` 做 11 向量逐元素相加送入 36 层 Qwen3-4B，通过 SGLang `req_to_token_pool` 间接寻址写入持续增长的 **Paged KV Cache**，产出 `hidden_state` 与 `4096` 维 logits。 | Paged KV 底层页池地址固定，仅靠页表索引寻址，零动态分配。 |
| **Step 4 · 约束 Greedy 采样** | GPU（图内） | `logits + _semantic_bias` 后执行 `torch.argmax(..., dim=-1)`，切片写入 `_output_semantic_ids[:bs]`。 | 零随机数主机同步、零 `.item()` 回读，绝不打断 Stream Capture。 |
| **Step 5 · Fast AR 9 步展开** | GPU（图内） | 调用 `reset_caches()` 的 `.zero_()` 清空固定长度 `11` 的 **Static KV**；以 `[hidden_proj, semantic_emb]` 构造 2-pos 前缀，沿常量展开循环 `idx = 0..8` 执行 `input_pos.fill_(idx)` + 4 层小 Transformer + `argmax`，切片写入 `_output_codes[:bs, 1..9]`。 | 循环次数（9 步）与 Static KV 指针完全固化；`fill_`/`zero_` 全为就地算子。 |
| **Step 6 · 图外读回** | CPU Host（图外） | Replay 结束后，`_build_outputs()` 读回 `_output_codes[:bs]`，交由后处理回调送入 EVA-GAN Causal ConvNet 声码器推流 `48 ms` PCM。 | 计算与声码器流式后处理清晰解耦，多 batch size 共享 `global_graph_memory_pool`。 |

</details>

**回到框架抽象第一性原理（详见 [第 01 章 §4](./01_全模态模型解剖与计算特征.md)）** `[B]`：把本章的 Dual AR（PR `#153` 单图覆盖 `Paged + Static` KV）与 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 的 Thinker-Talker 对照，正好印证了 SGLang-Omni 的“**4 可统一 vs. 2 必须差异化**”边界——LLM 主干、四阶段 Staging、后处理回调与 4 层 Tensor Relay 全部统一复用，而 **Talker 独立服务实体 vs. Fast AR 帧内后处理** 以及 **三类异构 KV 生命周期**（Thinker `Paged+Radix` / Talker 连续投影 `Paged-only` / Fast AR 帧内 `Static`）则严守差异化底线，绝不强行揉进同一 Runner。

---

## 6. 本章小结与下章导读

至此，SGLang-Omni 的底座能力已经完全拼齐：[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md) 解决了“算子与模块该放哪”，[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 解决了“请求与多进程怎么编排”，本章则把跨 Stage 通信压低到 4 层零拷贝直通（配合 `stranded_slots` 与 Control-before-wait 守住并发安全），又把单 Stage 内 Dual AR 压缩到单次 `cudaGraphLaunch()` 实现 `2.27×` 稳态加速。

但是，当语音助手真正走进嘈杂的真实世界——用户在模型话说到一半时随时插话打断（barge-in）、随口附和“嗯哼”、转头跟旁边同事聊两句，系统又该如何决定“该闭嘴还是该继续说”？被打断后，怎样确保对话历史只提交“用户耳朵真正听到的那半句话”，而反向回传的播放进度又不会把有界流图锁死？请进入第三篇的压轴篇章：[第 11 章：Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md)。

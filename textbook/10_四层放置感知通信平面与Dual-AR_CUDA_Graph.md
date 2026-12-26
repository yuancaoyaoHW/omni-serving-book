# 第 10 章：四层放置感知通信平面与 Dual-AR CUDA Graph

## 1. 一份 4 MB 的隐藏状态跨卡要拷几次，为什么不立刻回收槽位？

**先看传的是什么，再看进程与设备在哪里。** 一份普通张量可以共享引用、通过 GPU 池搬运，也可能回退到主机内存。分页 KV 使用另一套协议。对普通张量，池化 IPC 能省去主机中转，但仍有设备复制。[路由选择](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L215-L252) `[A]`

假设 `thinker` 交付 1,000 个音视频位置的 BF16 隐藏状态，`hidden_size=2048`。只计张量本体，可得

$$B = 1000 \times 2048 \times 2 = 4{,}096{,}000\text{ B} \approx \mathbf{3.91\text{ MiB}}$$

若同机两张 GPU 支持对等访问（P2P），普通张量走池化 CUDA IPC 时需 $\lceil 4{,}096{,}000/65{,}536\rceil=63$ 个连续槽，未占用 32 KiB。[发送端将数据写入池](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1045-L1061)，[接收端导入事件并复制到目标缓冲](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1213-L1247)。若无法使用 P2P，[同机路由](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L159-L169)可降级为 SHM，预算中要重新计入主机传输。`[A][D]`

**发送端已超时，可以把槽位借给下一条请求吗？** 远端 GPU 可能仍在读旧数据。池化 IPC 在无法确认读取结束时将槽位计入 `stranded_slots`，防止在当前池生命周期内被过早复用。发送方取消时，`cancel_callback` 显式传入 `mark_relay_failed=False`，保留未确认的槽位，其他可用槽仍可服务。超时或失败进入 `fail_cb` 时使用默认值，标记 Relay 失败。[处理失败与取消](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L904-L916)、[操作回调](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1123-L1135) `[A]`

**两个最容易混淆的边界**：
- **消息数和复制次数**。上例的 63 个槽表示一次分配。普通单张量包经 1 条 `DataReadyMessage` 通知，接收后用 1 条 `DataAckMessage` 确认。一次交付仍可能包含多次复制。`[A][D]`
- **吞吐测量范围**。[维护者的消融实验](https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L13)只统计 Fish Audio S2 Pro 语音生成主干，不含声码器。55.6 → 88 tok/s 对应 eager 到单图，126 tok/s 还启用了全模型编译。`[B]`

> **全局交互架构蓝图**：点击下方蓝图中的各层节点或切换场景 Tab，可直观查看 SPG 拓扑、普通载荷的 4 层放置感知路径（含 `64 KiB` Pooled CUDA IPC 与 `stranded_slots`）与 Dual-AR 统一单 CUDA Graph。

```arch:sglang-spg-4tier-comm
```

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒通信/单图速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) · [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) → **本章** → 下游 [11 Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：普通张量按放置选路，结合 ACK、设备完成事件与超时处理管理内存。分页 KV 先核对页池、TP 和传输能力。Dual AR 则关注单阶段内反复启动小内核的开销。
- **反事实警示（破坏不变量后果）**：若在 Pooled `CudaIpcRelay` 发送超时/取消时抢先回收未确认槽位，接收端异步 GPU 拷贝将读到被下个请求覆写的脏显存（静默 GPU UAF）；若先等待 `PutOperation` 完成再发 ZMQ `DataReadyMessage`，信用制后端（NIXL/Mooncake）将陷入发送等接收、接收等元数据的循环等待；若 Dual AR 录图前未延迟至 `setup_vq_decode()` 之后，CUDA Graph 将录下缺少 Fast AR 分支的残缺图 `[A][B]`。
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注。

| 维度 | 核心机制与关键常量 | 证据 |
| :--- | :--- | :---: |
| **控制面（ZMQ）** | 点对点 `PUSH/PULL`（`ipc://{base_dir}/stage_{name}.sock`）+ 全局 Abort `PUB/SUB`（`abort.sock`, 绑定后 `sleep(0.1)`）；MessagePack（`use_bin_type=True`）；`audio_data >= zmq.COPY_THRESHOLD` 走**双帧发送** `send_multipart((header, audio), copy=False)`。 | `[A][B]` |
| **Tier 1 · 同进程** | `LOCAL_OBJECT`（`LocalStageDispatcher`）：零序列化、无 ZMQ、无 ACK；只读契约；Fan-out 要求 `is_isolated_projected_payload()` 校验容器隔离（张量叶节点只读共享）。 | `[A][B]` |
| **Tier 2 · 同卡跨进程** | Direct PyTorch CUDA IPC：`TorchCudaIpcPayload` v1（`ForkingPickler`、无大小上限、无 ACK、二次导出失败自动回退 Pooled）；`TorchCudaIpcStreamChunk` v1（纯 CUDA、内联元数据 `<= 64 KiB`）。 | `[A][B]` |
| **Tier 3 · 同机 Relay/内联** | ① Pooled `CudaIpcRelay`：`64 KiB` 连续槽、默认 `512 MiB × 2 = 1024 MiB` 池、`receiver_id` 句柄缓存、**目标设备导入 IPC Event**、**`stranded_slots` 防 UAF**（分页 KV 另走注册页接口）；② `<= 16 KiB` 小 CPU 块走列式 `StreamChunkBatchMessage`；③ `ShmRelay` 单拷贝 `put_chunks_async`。 | `[A][B]` |
| **Tier 4 · 跨节点** | `MooncakeRelay`：无 etcd **`P2PHANDSHAKE`**（`rdma`/`tcp`/`nvlink`）、预注册 MR 池（`512 MiB × 2`）、接收端单边 RDMA Read + `TransferNotify`、发送端 `1 ms` 轮询回收；另注册 `NixlRelay` / `NcclRelay`。 | `[A][B]` |
| **Dual AR 单 CUDA Graph** | 历史 PR `#153`：Deferred Capture + Persistent Buffers + In-place Ops + Greedy `argmax`，单次 `cudaGraphLaunch()` 覆盖 Slow AR + Sampling + Fast AR 9 步；S2 Pro Speech Codec LLM Backbone（**不含 Vocoder**）：`55.6 → 88 → 121 → 126 tok/s`（全量编译与单图叠加 `2.27×`）。 | `[A][B]` |

</details>

---

## Part A：四层放置感知通信平面

### 2. 普通载荷与分页 KV 分别怎么选路？

普通载荷与流块先检查同进程交付、可用的直接 IPC 和内联条件，再按[设备放置与对等能力](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L53-L112)选取传输路径。下面的层次表示适用场景。它们不保证固定的延迟排序。`[A][D]`

1. **Tier 1 · 同进程 `LOCAL_OBJECT`**：同属 SPG 一个 `process` 组时，绕过 ZMQ 与序列化，经 `LocalStageDispatcher` 直接递交 Python 对象引用（无 ACK）。发送后严禁修改原对象；Fan-out 扇出时必须经 `is_isolated_projected_payload()` 校验各下游可变容器对象 ID 完全不相交（叶节点张量可只读共享），否则自动降级跨进程 `[A][B]`。
2. **Tier 2 · 同卡跨进程 Direct PyTorch CUDA IPC**：不同 OS 进程却落在同一张物理 GPU 时，通过 `ForkingPickler` 直接把 CUDA 存储句柄嵌入单条 `DataReadyMessage` 交给下游，**零池化拷贝、无需 `DataAckMessage`**（生命周期由 PyTorch 跨进程引用计数托管）`[A][B]`。[完整载荷序列化](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L204-L258)要求至少有一个 CUDA 张量，且请求对象本身不能含张量（若含 CPU view 张量会先 `.clone()` 防序列化整块底层 Storage）；流式 `TorchCudaIpcStreamChunk` v1 要求纯 CUDA 张量且内联元数据 `<= 64 KiB`。若遇到 PyTorch 禁止的“二次导出导入张量”（抛 `"received from another process"`），`Stage.send_to_stage()` 自动无缝回退至 Tier 3 Pooled `CudaIpcRelay` `[A]`。
3. **Tier 3A · 同机普通张量池化 IPC**。以默认 1 GiB 池、64 KiB 分配粒度为例，可分 16,384 槽。连续块需求为 $N_{\text{slots}}=\max(1,\lceil B/65536\rceil)$。写入后以进程间事件标记就绪。接收端在目标设备导入事件、等待数据并执行 D2D 复制。只有对端完成读取且本地操作完成才能回收槽位。[复制与完成事件](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1213-L1255) `[A]`
4. **Tier 3B · 小块列式内联与单拷贝 `ShmRelay`**：非本地 CPU 流块若 `<= 16 KiB`（`BATCHED_STREAM_CHUNK_BYTES_LIMIT`）且 metadata 无张量，直接打进列式 ZMQ **`StreamChunkBatchMessage`**（无 Relay、无 ACK）；更大 CPU 张量或 P2P 不可达回退走 **`ShmRelay`**（`asyncio.Semaphore(credits=2)`），通过 `put_chunks_async()` 用 `torch.cat(chunks, out=torch.frombuffer(shm.buf, ...))` **一次拼入共享内存**，避免额外拼接临时张量，详见[小块条件](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3095-L3109)与[SHM 分配](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/shm.py#L49-L75)，接收端在 `finally` 立即 `close() + unlink()` `[A]`。
5. **Tier 4 · 跨物理节点无 etcd `MooncakeRelay`（及 `NixlRelay` / `NcclRelay`）**：通过 `TransferEngine.initialize(hostname, "P2PHANDSHAKE", protocol, device_name)` **免外部 etcd** 建链（支持 `rdma` / `tcp` / `nvlink`），启动期预注册 `512 MiB × 2` 连续 MR 池消灭逐请求注册开销；接收端执行单边 `TransferOpcode.Read` + `TransferNotify`，发送端每 **`1 ms`** 轮询通知释放 `CreditAllocator` 槽位。另已注册 `NixlRelay`（`10 µs`/`100 µs` 轮询）与 `NcclRelay`（独立 NCCL 组 `dist.isend`/`irecv`）`[A]`。

**单独跟踪 EPD 的分页 KV。** 在该快照，`send_kv_pages()` 只接受 `TransportKind.CUDA_IPC`，且发送端与目标端的 TP 必须相等。跨机、同机无 P2P 回退到 SHM、同进程路由为 LOCAL_OBJECT 或 TP 不匹配时，这个接口会抛出 `NotImplementedError`。不能用普通载荷可回退的规则替代它。[入口校验](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L448-L479)、[拒绝非 IPC 的测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_kv_transfer.py#L861-L892) `[A]`

| 阶段 | 分页 KV 的实际操作 | 检查点 |
| :--- | :--- | :--- |
| 注册 | 注册源和目标 KV 池，检查页布局，每页字节数需为 8 的倍数 | [KV 池校验](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1276-L1301) |
| 发送 | 传递源页索引、句柄与就绪事件，持有页租约，等待终态确认 | [登记与持有](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L520-L565)、[构造页描述](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1344-L1392) |
| 接收 | 等待就绪事件后由 `transfer_kv_per_layer_mla` 按源和目标页索引复制 | [设备页复制](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1462-L1491) |
| 失败 | 未知对端是否完成时保留未完成传输，避免过早复用页 | [保留逻辑](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1246-L1261) |

例如，256 KiB **普通张量**在上例中占 4 槽。相同字节数的**分页 KV**需要按对应页池与页索引核算，不能套用 4 槽结论。`[D]`

<details class="ch02-note">
<summary>核对通信子系统 7 个核心源码文件、ZMQ 大音频双帧传输与 <code>CudaIpcRelay</code> 句柄缓存</summary>

| 源码文件 | 核心角色与职责边界 `[A][B]` |
| :--- | :--- |
| `sglang_omni/pipeline/control_plane.py` | ZMQ `PUSH/PULL`（`stage_{name}.sock` / `completion.sock` / `comm_{name}_rank{r}.sock`）与全局 Abort `PUB/SUB`（`abort.sock` 绑定后 `sleep(0.1)`）、MessagePack（`use_bin_type=True`）、大音频双帧发送、`on_submitted` 回执。 |
| `sglang_omni/pipeline/local_dispatch.py` | `LocalStageDispatcher`：同 OS 进程内 Stage 间的 Python 引用直传。 |
| `sglang_omni/comm/data_ref.py` | 强类型 `DataRef` v1 线协议与 `BackendRef` / `TensorMeta` / `MetadataTensorRef` 序列化。 |
| `sglang_omni/comm/stage_io.py` | 递归抽离张量、`dtype_alignment` 对齐打包、解包还原、Direct CUDA IPC 编解码与小块流式列式批包。 |
| `sglang_omni/comm/router.py` | `CommRouter`：局部性判定、NVLink/PCIe P2P 探测、传输路径自动选择与 Relay 惰性实例化。 |
| `sglang_omni/comm/engine.py` | `CommEngine`：面向 Stage 的门面，管理每目标异步发送队列/worker、Control-before-wait ACK 追踪与分页 KV 传输。 |
| `sglang_omni/relay/{base,cuda_ipc,shm,mooncake,nixl,nccl}.py` | `Relay` / `RelayOperation` 抽象、`RELAY_REGISTRY`、`CreditAllocator` 与五大物理传输后端实现。 |

- **ZMQ 终止音频的双帧发送**。满足大小和只读连续条件时，[发送端](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/control_plane.py#L139-L156)调用 `send_multipart((header, audio), copy=False)`，仅把信封编码为 MessagePack。[接收端](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/control_plane.py#L66-L82)通过 `frames[1].bytes` 恢复音频内容。不能据发送选项推断全链路无需复制。`[A]`
- **按 `receiver_id` 缓存 CUDA IPC 句柄** `[A]`：PyTorch 每次 `pool_tensor.untyped_storage()._share_cuda_()` 仅生成单消费者引用计数 token，故发送端必须按 `receiver_id` 维度维护 `pool_storage_handles[receiver_id]`。

</details>

---

### 3. 为什么必须“先发控制消息、再异步等完成”？（Control-before-wait 防死锁）

对需要 ACK 的普通载荷，[CommEngine](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1138-L1204)先登记操作、发布描述符，再[异步等待 ACK 和本地完成](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1224-L1246)。以池化 IPC 为例。`[A]`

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
    R->>SR: 6. 根据描述符等待就绪并复制到本地设备
    R->>ZQ: 7. 回发 DataAckMessage(object_id)
    ZQ->>SW: 8. watch_pending() 收到成功 ACK → mark_receiver_done()
    SW->>SR: 9. wait_for_completion() → 安全释放槽位 / Credit
```

**为什么先发控制消息？** 若后端完成依赖对端拉取或 ACK，而发送方在发描述符前同步等完成，接收方拿不到地址就无法读数据。这样双方会互等，直到超时、取消或连接中断。`[D]`

普通消息各条路径的确认与资源回收如下。分页 KV 的租约单独按第 2 节核对。`[A][B]`

| 传输机制 | 是否需 `DataAckMessage` | 正常回收时机 | 取消 / 超时 / 停机兜底策略 |
| :--- | :---: | :--- | :--- |
| **`LOCAL_OBJECT`** | 否 | Python 引用计数与 GC | 依赖只读契约，无后端状态 |
| **Direct CUDA IPC** | 否 | PyTorch 跨进程存储引用计数归零 | 依赖 PyTorch IPC 托管 |
| **Inline CPU Batch (`<=16 KiB`)** | 否 | 随控制消息帧字节释放 | 无后端状态 |
| **Pooled `CudaIpcRelay`** | **是**（整包 1 条） | 接收端 GPU `done_event` 同步完成 $\to$ 发 ACK $\to$ 释放全部连续槽 | **`stranded_slots` 保守不回收**（防 GPU UAF），发送方取消仅保留槽位，超时或失败还会置 `failed_error`；`close()` 等待已提交 GPU wait 结束 |
| **`ShmRelay`** | **是** | 接收端 `finally` 立即 `close()` + `unlink()` $\to$ 发 ACK $\to$ 释 Semaphore | 发送端超时/异常主动 `unlink_if_present()` 并释 credit |
| **`MooncakeRelay` / `NixlRelay`** | 是（+ RDMA Notify） | RDMA Read 附带完成 Notify $\to$ 发送端轮询命中释放 `CreditAllocator` | `close()` 停监听协程并 `deregister_memory()` 注销 MR |
| **`NcclRelay`** | 是 | `dist.isend` 对应 `work.wait()` 完成释放 credit | `close()` 调用 `dist.destroy_process_group()` |

<details class="ch02-note">
<summary>核对 <code>DataRef</code> v1 线协议 主要字段、默认参数与 <code>CommRouter</code> 五级决策源码树</summary>

**1. `DataRef` (version=1) 强类型线协议** `[A][B]`（跨进程发送前 `strip_process_local_metadata()` 自动剥离进程内 `torch.Event`）：

| 字段 | 类型与线协议语义 |
| :--- | :--- |
| `kind` | `DataKind`：`stage_payload`、`stream_chunk`、`stream_metadata_tensor`、`kv_pages`、`weight_bucket`、`moe_expert_payload` |
| `object_id` | 全局对象 ID，形如 `{req_id}:payload:{from}:{to}` 或 `{req_id}:stream:{from}:{to}:{chunk_id}:{seq}` |
| `transport` | `TransportKind`：`local_object`、`cuda_ipc`、`shm`、`mooncake` |
| `layout` | `DataLayout`：`packed_tensors`、`raw_tensor`、`paged`、`bucketed`、`scatter` |
| `buffer` | `BackendRef(transport, info, length)`：`info` 透传各 Relay 私有元数据（`shm_name`、CUDA IPC pool/event、`mooncake.buffer_ptr`） |
| `header` | 去除张量后的 `StagePayload` 序列化字节——**[a75eaf948 的实现](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/data_ref.py#L186-L201) 为原生二进制 `bytes`（MessagePack `use_bin_type=True`），同时向下兼容解码旧版 base64 `str`** `[A]` |
| `tensors` | `tuple[TensorMeta(path, shape, dtype, device, offset, size)]`：按 `dtype_alignment` 对齐填充（`pad_offset`）后的切片重建目录 |
| `metadata` / `metadata_tensors` | 流式元数据；若夹带张量则以 `STREAM_METADATA_TENSOR` 单独写入 Relay 并记为 `MetadataTensorRef(path, ref)` 共用 `pending_ops` |
| `version`、`shape`、`dtype`、`device`、`offset` | 版本和可选张量描述。参看[DataRef 字段定义](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/data_ref.py#L117-L134)。 |
**2. `CommConfig` 默认缓冲参数** `[A]`：`slot_size_mb=512`、`credits=2`、`cuda_ipc_slot_size_kb=64`、`cuda_ipc_pool_size_mb=None`、`mooncake_protocol="rdma"`、`mooncake_hostname=None`、`mooncake_device_name=""`；开启 comm trace 时发射 `comm_transport_selected` 记录选路与运行期降级。

**3. 普通载荷与流块的典型选路**。以下不适用于 `send_kv_pages()`。跨机条件描述的是需要 Relay 的路径。`[A][B]`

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

在下面的组件里，先用普通张量观察连续槽与超时保留，再切到分页 KV，对照不同放置下的接口约束。

```widget:comm-tier-router
```

---

## Part B：Dual-AR 统一单 CUDA Graph 优化（PR `#153`）

### 4. Slow AR 与 Fast AR 合图能省去什么开销？

> **前置架构速览（完整四组件解剖详见 [第 01 章 §3.1](./01_全模态模型解剖与计算特征.md)）** `[B]`：  
> Fish Audio S2 Pro（~5B）将 10 层 RVQ 解码拆为 **Slow AR**（`S2ProSGLangTextModel`, Qwen3-4B 36L, **ms 级大 GEMM** + 持续增长的 Paged KV）与 **Fast AR**（`FishQwen3AudioDecoder`, 4L 400M, 每帧沿码本深度固定展开 **9 步 μs 级极小 GEMM** + 总长恒为 `11`、每帧 `.zero_()` 清零的 Static KV），经 MCF 11 向量相加反馈回下一帧 Slow AR，最后由 EVA-GAN Causal ConvNet 吐出约 `48 ms` PCM 波形。这种“ms 级大算子嵌套 9 步 μs 级小算子”的极端不对称，正是 CUDA Graph 选型成败的物理根因。

对[历史 PR #153](https://github.com/sgl-project/sglang-omni/pull/153)涉及的单帧计算，可以提出两个简化对照。以下只推导开销来源，维护者没有给出这两个对照的独立吞吐值。`[D]`
- **只录 Slow AR**。Fast AR 在图外逐步执行，仍可能受主机提交频率限制。
- **两段分图**。每帧需提交两个图，若采样或中间结果读取仍在主机端，图间还会发生等待。

**统一捕图**。在输入形状与控制流允许时，Slow AR、采样和 Fast AR 的 9 步解码可以在一次图提交内运行。Slow AR 通过映射表访问分页 KV，Fast AR 复用帧内静态缓存。不同批形状共享图池需要满足重放顺序和张量生命周期约束。实际峰值还包括权重、持久输入输出缓冲和分配器开销。[实现讨论](https://github.com/sgl-project/sglang-omni/pull/153) `[B][D]`

### 5. 如何区分统一捕图与编译的贡献？

下列步骤来自[维护者对 PR #153 的说明](https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L13)。历史代码中的符号与本书固定快照存在差异。`[B]`

1. **Deferred Graph Capture（延迟捕获，防录残缺图）**：在 `factory.py::create_s2pro_sglang_engine()` Step 1 先刻意置 `disable_cuda_graph = True`，阻止 `ModelWorker.__init__()` 在 Fast AR 尚未挂载时过早录图；依次完成建树 → BF16 RoPE 截断 → `audio_decoder.setup_caches()` → `text_model.setup_vq_decode()`（置 `_vq_ready = True`）后，Step 6 才显式调用 **`init_device_graphs()`** 一次录全 Slow + Fast 路径 `[B]`。
2. **Pre-allocated Persistent Buffers（固定虚拟地址缓冲）**：在 `setup_vq_decode()` 一次性预分配 `_vq_codes (max_bs, num_codebooks)`、`_vq_mask (max_bs)`、`_output_codes (max_bs, num_codebooks+1)`、`_output_semantic_ids (max_bs)`、`_semantic_bias (vocab_size, -inf)`，并复用 `audio_decoder.codebook_embeddings` `[B]`。
3. **图内外就地读写协议（In-place Ops）**：图外 `_update_vq_buffers()` 用 `.copy_()` 写入批次数据 → 图内 9 步常量展开，全用 `input_pos.fill_(codebook_idx)`、切片赋值 `tensor[:bs] = value`、`reset_caches()` 的 `.zero_()` 只改内容不改地址 → 图外 `_build_outputs()` 读回结果 `[B]`。
4. **采样路径要注明版本**。历史实现使用受约束的 greedy 选择。[固定快照的语义采样与残差循环](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L454-L508)对语义 token 支持 top-k / top-p 与有种子、无种子的多项式采样，后续残差码本再取 `argmax`。不能据早期方案推断图内只允许 greedy。`[A][B]`

**[主干稳态吞吐消融](https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L13)**。四行均不计声码器。单独开 CUDA Graph 得到 **88 ÷ 55.6 ≈ 1.58×**，再加全模型编译得到 **126 ÷ 55.6 ≈ 2.27×**。后者的分母仍是 eager。`[B][D]`

| 优化阶段 | 稳态吞吐（Steady-State TPS） | 相对 Eager 加速比 | 消除的核心瓶颈 |
| :--- | :---: | :---: | :--- |
| **1. Eager（无 CUDA Graph、无 Compile）** | `55.6 tok/s` | `1.00×` | 基线：Slow AR + Fast AR 9 步逐算子 Python/PyTorch 发射 |
| **2. Unified Single CUDA Graph（PR `#153`）** | **`88 tok/s`** | **`1.58×`** | 单次 `cudaGraphLaunch()` 消除 Slow + Fast 全部主机 Launch 税 |
| **3. Partial `torch.compile`（Fast Head）+ CUDA Graph** | `121 tok/s` | `2.18×` | 融合 Fast AR 内部逐元素/Norm/RoPE 细碎算子，压减 HBM 往返 |
| **4. Full-Model `torch.compile` + CUDA Graph** | **`126 tok/s`** | **`2.27×`** | 单图加全模型编译，相对仅单图约 1.43× |

<details class="ch02-note">
<summary>历史示意，核对 PR <code>#153</code> 单帧（48 ms）6 步内存与指令轨迹</summary>

| 步骤 | 执行域 | 关键操作与缓冲变化 | 为何满足 CUDA Graph 五大硬约束 |
| :--- | :---: | :--- | :--- |
| **Step 1 · 图外准备** | CPU Host（图外） | `S2ProSGLangModelRunner._update_vq_buffers()` 将上一步 10 层码本与有效掩码经 `.copy_()` 写入预分配的 `_vq_codes[:bs]`、`_vq_mask[:bs]`。 | 修改内容而不改变 `_vq_codes` 固定虚拟地址（守住指针稳定性）。 |
| **Step 2 · 单次发射** | CPU $\to$ GPU | 宿主仅发 **1 次** `cudaGraphLaunch()`，把控制权彻底交给 GPU 命令处理器。 | 全帧消除上百次 Python Dispatcher 与逐算子 Launch 税。 |
| **Step 3 · MCF + Slow AR** | GPU（图内） | 读取 `_vq_codes[:bs]` 做 11 向量逐元素相加送入 36 层 Qwen3-4B，通过 SGLang `req_to_token_pool` 间接寻址写入持续增长的 **Paged KV Cache**，产出 `hidden_state` 与 `4096` 维 logits。 | Paged KV 底层页池地址固定，仅靠页表索引寻址，零动态分配。 |
| **Step 4 · PR 时期的 Greedy 采样** | GPU（图内） | `logits + _semantic_bias` 后执行 `torch.argmax(..., dim=-1)`，切片写入 `_output_semantic_ids[:bs]`。 | 零随机数主机同步、零 `.item()` 回读，绝不打断 Stream Capture。 |
| **Step 5 · Fast AR 9 步展开** | GPU（图内） | 调用 `reset_caches()` 的 `.zero_()` 清空固定长度 `11` 的 **Static KV**；以 `[hidden_proj, semantic_emb]` 构造 2-pos 前缀，沿常量展开循环 `idx = 0..8` 执行 `input_pos.fill_(idx)` + 4 层小 Transformer + `argmax`，切片写入 `_output_codes[:bs, 1..9]`。 | 循环次数（9 步）与 Static KV 指针完全固化；`fill_`/`zero_` 全为就地算子。 |
| **Step 6 · 图外读回** | CPU Host（图外） | Replay 结束后，`_build_outputs()` 读回 `_output_codes[:bs]`，交由后处理回调送入 EVA-GAN Causal ConvNet 声码器推流 `48 ms` PCM。 | 计算与声码器流式后处理清晰解耦，多 batch size 共享 `global_graph_memory_pool`。 |

</details>

**回到框架抽象第一性原理（详见 [第 01 章 §4](./01_全模态模型解剖与计算特征.md)）** `[B]`：把本章的 Dual AR（PR `#153` 单图覆盖 `Paged + Static` KV）与 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) 的 Thinker-Talker 对照，正好印证了 SGLang-Omni 的“**4 可统一 vs. 2 必须差异化**”边界——LLM 主干、四阶段 Staging、后处理回调与 4 层 Tensor Relay 全部统一复用，而 **Talker 独立服务实体 vs. Fast AR 帧内后处理** 以及 **三类异构 KV 生命周期**（Thinker `Paged+Radix` / Talker 连续投影 `Paged-only` / Fast AR 帧内 `Static`）则严守差异化底线，绝不强行揉进同一 Runner。

---

## 6. 本章小结与下章导读

跨阶段时，先确定载荷对应的接口，再看数据实际经过何种内存，以及谁能确认读取完成。单阶段内，还要将图捕获与编译的收益分别计量。这样才能把第 08 章的放置决策与第 09 章的执行时序联系起来。

但是，当语音助手真正走进嘈杂的真实世界——用户在模型话说到一半时随时插话打断（barge-in）、随口附和“嗯哼”、转头跟旁边同事聊两句，系统又该如何决定“该闭嘴还是该继续说”？被打断后，怎样确保对话历史只提交“用户耳朵真正听到的那半句话”，而反向回传的播放进度又不会把有界流图锁死？请进入第三篇的压轴篇章：[第 11 章：Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md)。

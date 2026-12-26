# 第 10 章：四层放置感知通信平面与 Dual-AR CUDA Graph

## 1. 为什么同一条边，第一块走设备池，第二块却能直接发消息？

回到[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)的语音问题。给同一个 Talker 发两次数据，目标设备和进程都没有变。**第一次可能送一整片提示隐藏向量，第二次只送一个整数。** 一条逻辑边可以对应多条物理传输路径。[Thinker 发出的两种块](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/request_builders.py#L1196-L1235) `[A]`

```arch:sglang-spg-4tier-comm
```

### 1.1 对照两条真实的发送分支

这次选 Qwen3-Omni `speech` 的[双卡放置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L448-L475)，Thinker 和 Talker 是同机不同进程。看 [Stage.send_stream_to_target](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3180-L3225) 时，从参数 `data` 的设备类型读起。`[A]`

| 交接 | 判断条件 | 实际交给谁 |
| :--- | :--- | :--- |
| 首块含 GPU 上的多模态隐藏行，还带位置列表与词号 | 数据在 GPU，跨卡无法用同卡直传 | [CommRouter.outbound_stream](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L233-L252) 选择 Relay。CUDA IPC 可用且可对等访问时走设备池，否则可能走主机共享内存 |
| 后续 `torch.long` 词号张量在 CPU，只有一个元素 | 8 字节，低于[16 KiB 上限](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L114-L115)，元数据没有张量 | [batched_stream_chunk](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3087-L3139) 把它放进按目标打包的控制消息，省去给每个词号分配池槽和等待 ACK 的成本 |
| 假如元数据又加了一个张量 | 即使主数据仍是 8 字节，也不再符合小块内联条件 | [元数据测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_stage_streaming.py#L505-L554) 展示了重新走 Relay 的情形 |

再换一条边，观察 Talker 到 Code2Wav 的码本。[普通双卡配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L270-L305) 将 Code2Wav 放回 Thinker 所在的卡，[单卡共置配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L317-L330) 则让它与 Talker 共用进程。共用进程后，[Talker 在生产流记录事件](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/talker_model_runner.py#L235-L256)，本地消息携带 `codes_ready_event`，[Code2Wav 的解码流](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/components/code2wav_scheduler.py#L306-L317)可以等待它。Python 已拿到对象时，GPU 仍可能没有写完码本。因此直接交付对象也要考虑计算流的先后关系。`[A][D]`

### 1.2 用首块估算占用，什么时候能还给池？

假设 `thinker` 交付 1,000 个音视频位置的 BF16 隐藏状态，`hidden_size=2048`。只计张量本体，可得

$$B = 1000 \times 2048 \times 2 = 4{,}096{,}000\text{ B} \approx \mathbf{3.91\text{ MiB}}$$

若同机两张 GPU 支持对等访问（P2P），普通张量走池化 CUDA IPC 时需 $\lceil 4{,}096{,}000/65{,}536\rceil=63$ 个连续槽，未占用 32 KiB。[发送端将数据写入池](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1045-L1061)，[接收端导入事件并复制到目标缓冲](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1213-L1247)。若无法使用 P2P，[同机路由](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L159-L169)可降级为 SHM，预算中要重新计入主机传输。`[A][D]`

**发送端已超时，可以把槽位借给下一条请求吗？** 远端 GPU 可能仍在读旧数据。池化 IPC 在无法确认读取结束时将槽位计入 `stranded_slots`，防止在当前池生命周期内被过早复用。发送方取消时，`cancel_callback` 显式传入 `mark_relay_failed=False`，保留未确认的槽位，其他可用槽仍可服务。超时或失败进入 `fail_cb` 时使用默认值，标记 Relay 失败。[处理失败与取消](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L904-L916)、[操作回调](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1123-L1135) `[A]`

**一次分配、两次设备复制和一次确认。** 对上述单张量示例，63 个槽属于同一次分配。发送方把张量写入池，接收方再把数据读到自己的目标缓冲区。[DataReadyMessage 的发送](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1170-L1204)和[读取后的 ACK](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L1207-L1232)标识这次交付。它们的条数无法告诉你设备复制了多少次，也不能用来推断声码器是否已经发出波形。`[A][D]`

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
| **Tier 2 · 同卡跨进程** | Direct PyTorch CUDA IPC：`TorchCudaIpcPayload` v1（`ForkingPickler`、无流块内联上限、无 ACK、特定二次导出错误转 Relay）；`TorchCudaIpcStreamChunk` v1（纯 CUDA、内联元数据 `<= 64 KiB`）。 | `[A][B]` |
| **Tier 3 · 同机 Relay/内联** | ① Pooled `CudaIpcRelay`：`64 KiB` 连续槽、默认 `512 MiB × 2 = 1024 MiB` 池、`receiver_id` 句柄缓存、**目标设备导入 IPC Event**、**`stranded_slots` 防 UAF**（分页 KV 另走注册页接口）；② `<= 16 KiB` 小 CPU 块走列式 `StreamChunkBatchMessage`；③ `ShmRelay` 单拷贝 `put_chunks_async`。 | `[A][B]` |
| **Tier 4 · 跨节点** | `MooncakeRelay`：无 etcd **`P2PHANDSHAKE`**（`rdma`/`tcp`/`nvlink`）、预注册 MR 池（`512 MiB × 2`）、接收端单边 RDMA Read + `TransferNotify`、发送端 `1 ms` 轮询回收；另注册 `NixlRelay` / `NcclRelay`。 | `[A][B]` |
| **Dual AR 单 CUDA Graph** | 历史 PR `#153`：Deferred Capture + Persistent Buffers + In-place Ops + Greedy `argmax`，单次 `cudaGraphLaunch()` 覆盖 Slow AR + Sampling + Fast AR 9 步；S2 Pro Speech Codec LLM Backbone（**不含 Vocoder**）：`55.6 → 88 → 121 → 126 tok/s`（全量编译与单图叠加 `2.27×`）。 | `[A][B]` |

</details>

---

## Part A：四层放置感知通信平面

### 2. 普通载荷与分页 KV 分别怎么选路？

普通载荷与流块先检查同进程交付、可用的直接 IPC 和内联条件，再按[设备放置与对等能力](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L53-L112)选取传输路径。下面的层次表示适用场景。它们不保证固定的延迟排序。`[A][D]`

| 放置与载荷 | 数据怎样交付 | 选择的理由与限制 |
| :--- | :--- | :--- |
| 同进程 | [LocalStageDispatcher](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3030-L3085) 递交 Python 引用 | 对一份普通包扇出时，[隔离检查](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2880-L2920)比较投影和原始数据是否共享可变容器。容器隔离后仍可能共享张量，接收方应只读访问。 |
| 同卡、不同进程 | 符合条件时，[直接 IPC](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L223-L256) 将 CUDA 存储句柄装入消息 | 无须分配池槽。普通包的 `request` 不能带张量。[普通包的特定二次导出错误](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2820-L2872)转回 Relay 选路。 |
| 同机、设备间 | [池化 CUDA IPC](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/cuda_ipc.py#L1036-L1072) 写入连续槽并记录就绪事件 | GPU 之间要能对等访问。默认示例按 1 GiB 池与 64 KiB 粒度，可划分 16,384 槽，实际可用连续空间还受其他分配影响。 |
| 同机、主机侧 | 小 CPU 流块可内联，较大块可经 [ShmRelay](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/relay/shm.py#L49-L75) | 非内联数据有独立存储和生命周期。设备对等访问失败也可触发[同机回退](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L159-L169)。 |
| 跨节点 | [普通包](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L301-L320)和[需要 Relay 的流块](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L233-L252)对远端选择 Mooncake | 注册其他传输后端不代表该路由自动选择它们。部署时还要检查设备支持和网络配置。 |

**有两个容易误用的“64 KiB”。** 池化 IPC 用它做分配粒度。[直接 IPC 流块](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L64)则用它限制**内联部分**的大小，检查时会排除 CUDA 张量本体。若同卡 CUDA 流块已经进入直接 IPC 分支，却带了不合要求的元数据，[序列化函数](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L351-L368) 会抛 `ValueError`。普通包的二次导出回退规则不能套在这里。[内联资格](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L204-L216) · [体积估算](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L990-L1027) · [普通包二次导出测试](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/tests/unit_test/pipeline/test_stage.py#L1509-L1546) `[A]`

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
    participant S as 发送端
    participant P as 发送端设备池
    participant R as 接收端
    S->>P: 写入张量并记录就绪事件
    S->>S: 按 object_id 登记操作
    S->>R: DataReadyMessage 携带 DataRef
    R->>P: 等待写入就绪后复制
    R-->>S: 读完后确认 object_id
    S->>S: 检查本地操作完成
    S->>P: 归还连续槽
```

**为什么必须先发描述符？** [run_stream_send](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1074-L1112) 把硬件相关的写入交给 [write_stream_chunk](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/stage_io.py#L689-L724)。它返回 `DataRef` 和待确认的操作，前者给对端定位数据，后者留给发送端追踪资源。若此刻就等对方确认，对方连该读哪块内存都不知道，双方会一直等到超时或中断。`[A][D]`

**为什么登记又要早于通知？** 很小的包可能很快读完。若 ACK 先回来，发送端却还没有对应的 `object_id`，就无法把它和待释放的操作配对。[publish_data_ready](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1138-L1167) 先登记，再发通知，最后开始异步等待。`[A][D]`

还有一处容易漏看。[接收侧](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L1207-L1251)成功读取后就会回 ACK，然后才等同一请求的前一个块交付。于是即使收到成功确认，数据也可能尚未进入调度器。排查首音延迟时，应分开观测发送队列等待、数据写入、控制消息发送和下游模型排队。[前三项的源码计时字段](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L1113-L1126) `[A][D]`

普通消息各条路径的确认与资源回收如下。分页 KV 的租约单独按第 2 节核对。`[A][B]`

| 传输机制 | 是否需 `DataAckMessage` | 正常回收时机 | 取消 / 超时 / 停机兜底策略 |
| :--- | :---: | :--- | :--- |
| **`LOCAL_OBJECT`** | 否 | Python 引用计数与 GC | 依赖只读契约，无后端状态 |
| **Direct CUDA IPC** | 否 | PyTorch 跨进程存储引用计数归零 | 依赖 PyTorch IPC 托管 |
| **Inline CPU Batch (`<=16 KiB`)** | 否 | 随控制消息帧字节释放 | 无后端状态 |
| **Pooled `CudaIpcRelay`** | **是**（整包 1 条） | 接收端等待 GPU 复制完成 $\to$ 发 ACK $\to$ 释放全部连续槽 | **`stranded_slots` 保守不回收**（防 GPU UAF），发送方取消仅保留槽位，超时或失败还会置 `failed_error`；`close()` 等待已提交 GPU wait 结束 |
| **`ShmRelay`** | **是** | 接收端 `finally` 立即 `close()` + `unlink()` $\to$ 发 ACK $\to$ 释 Semaphore | 发送端超时/异常主动 `unlink_if_present()` 并释 credit |
| **`MooncakeRelay` / `NixlRelay`** | 是（+ RDMA Notify） | RDMA Read 附带完成 Notify $\to$ 发送端轮询命中释放 `CreditAllocator` | `close()` 停监听协程并 `deregister_memory()` 注销 MR |
| **`NcclRelay`** | 是 | `dist.isend` 对应 `work.wait()` 完成释放 credit | `close()` 调用 `dist.destroy_process_group()` |

<details class="ch02-note">
<summary>核对 <code>DataRef</code> 字段、默认缓冲与两类发送入口</summary>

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

**3. 断点顺序。** 下列步骤按发送侧实际调用顺序简化。分页 KV 另见第 2 节。`[A]`

```text
普通包 send_to_stage
  1. 解析目标副本并执行 project_payload
  2. 同进程且满足本地交付条件，交给本地分派器
  3. 同卡、支持直接 IPC 且允许导出，尝试序列化
  4. 其余由 outbound_payload 检查远端标记和张量设备

流块 send_stream_to_target
  1. 同进程直接投递
  2. 小 CPU 块且元数据无张量，尝试打包内联
  3. 同卡 CUDA 直传分支，检查内联大小与元数据
  4. 其余由 outbound_stream 选择远端或同机 Relay
```

[普通包路由](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L2762-L2825)还要考虑该请求之前是否用过非本地流路径。[流块路由](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3180-L3225)在交给 [Relay](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/stage/runtime.py#L3264-L3289) 之前已经检查过小块。不能从 `outbound_stream` 的第一项“远端”推导每个小块都必须走 Mooncake。

</details>

在下面的组件里，先用普通张量观察连续槽与超时保留，再切到分页 KV，对照不同放置下的接口约束。

```widget:comm-tier-router
```

---

## Part B：Dual-AR 统一单 CUDA Graph 优化（PR `#153`）

### 4. Slow AR 与 Fast AR 合图能省去什么开销？

[第 01 章](./01_全模态模型解剖与计算特征.md)讲了双自回归的两个方向。Fish S2 Pro 的 Slow AR 沿时间预测，Fast AR 在当前帧内补全码本。假如把两者放进不同进程，那么每帧都要发出主干状态，并在下一帧需要反馈前等码本结果传回来。固定快照把这条短回路留在一次主干前向里。`[A][D]`

1. [bootstrap_text_model_for_decode](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/bootstrap.py#L168-L191) 为音频解码头准备缓存，然后调用 `setup_vq_decode`。[主干缓冲区](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L286-L309) 包括上一帧的 `vq_codes`、本步的 `output_codes` 和语义词号，重放时可以原地更新。
2. [主干前向](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L386-L425) 取得 logits 和隐藏行后，若 `vq_ready` 已启用，直接调用 `decode_codebooks`。[帧内循环](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L474-L510) 先选语义 token，重置短缓存，用投影后的隐藏状态初始化解码头，再逐次补残差码。每一步把选出的码变成下一步的输入。
3. [Runner 收集结果](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/model_runner.py#L50-L78) 时跳过结束标记，将有效码本行留作 `last_codebook_values`，同时更新 `latest_stream_code_chunk`。前者供下一帧使用，后者可以交给声码器。如果下一帧还要等声码器合成完波形，主干就多了一次本来不需要的等待。

**10 组码本，9 步残差，为什么还有一个 11？** 对这组配置，Fast AR 先以 `codebook_idx=0` 初始化，再执行 `1..9` 九步残差预测。[静态 KV 缓存的容量](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/fish_speech/models/text2semantic/audio_decoder.py#L591-L612)是 `num_codebooks + 1 = 11` 个位置。另一个 11 来自下一步的多码本融合。在 `vq_mask` 生效的行上，[主干输入](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L369-L382)把一个主干嵌入和 10 个码本嵌入求和，再乘[缩放系数](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/fishaudio_s2_pro/sglang_model.py#L283-L287) `1/√11`。两个数字都不表示 Fast AR 要生成 11 次。`[A]`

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
| **2. Unified Single CUDA Graph（PR `#153`）** | **`88 tok/s`** | **`1.58×`** | 把 Slow 与 Fast 的多次算子提交合并为一次图提交 |
| **3. Partial `torch.compile`（Fast Head）+ CUDA Graph** | `121 tok/s` | `2.18×` | 融合 Fast AR 内部逐元素/Norm/RoPE 细碎算子，压减 HBM 往返 |
| **4. Full-Model `torch.compile` + CUDA Graph** | **`126 tok/s`** | **`2.27×`** | 单图加全模型编译，相对仅单图约 1.43× |

<details class="ch02-note">
<summary>历史示意，核对 PR <code>#153</code> 单帧（48 ms）6 步内存与指令轨迹</summary>

| 步骤 | 执行域 | 关键操作与缓冲变化 | 为何满足 CUDA Graph 五大硬约束 |
| :--- | :---: | :--- | :--- |
| **Step 1 · 图外准备** | CPU Host（图外） | `S2ProSGLangModelRunner._update_vq_buffers()` 将上一步 10 层码本与有效掩码经 `.copy_()` 写入预分配的 `_vq_codes[:bs]`、`_vq_mask[:bs]`。 | 修改内容而不改变 `_vq_codes` 固定虚拟地址（守住指针稳定性）。 |
| **Step 2 · 单次发射** | CPU $\to$ GPU | 宿主仅发 **1 次** `cudaGraphLaunch()`，把控制权彻底交给 GPU 命令处理器。 | 全帧消除上百次 Python Dispatcher 与逐算子 Launch 税。 |
| **Step 3 · MCF + Slow AR** | GPU（图内） | 读取 `_vq_codes[:bs]` 与主干嵌入进行多码本融合后送入 36 层 Qwen3-4B，通过 SGLang `req_to_token_pool` 间接寻址写入持续增长的 **Paged KV Cache**，产出 `hidden_state` 与 `4096` 维 logits。 | Paged KV 底层页池地址固定，仅靠页表索引寻址，零动态分配。 |
| **Step 4 · PR 时期的 Greedy 采样** | GPU（图内） | `logits + _semantic_bias` 后执行 `torch.argmax(..., dim=-1)`，切片写入 `_output_semantic_ids[:bs]`。 | 零随机数主机同步、零 `.item()` 回读，绝不打断 Stream Capture。 |
| **Step 5 · Fast AR 9 步展开** | GPU（图内） | 调用 `reset_caches()` 的 `.zero_()` 清空容量为 11 个位置的 **Static KV**；以 `[hidden_proj, semantic_emb]` 构造 2-pos 前缀，沿常量展开循环 `idx = 0..8` 执行 `input_pos.fill_(idx)` + 4 层小 Transformer + `argmax`，切片写入 `_output_codes[:bs, 1..9]`。 | 循环次数（9 步）与 Static KV 指针完全固化；`fill_`/`zero_` 全为就地算子。 |
| **Step 6 · 图外读回** | CPU Host（图外） | Replay 结束后，`_build_outputs()` 读回 `_output_codes[:bs]`，交由后处理回调送入 EVA-GAN Causal ConvNet 声码器推流 `48 ms` PCM。 | 计算与声码器流式后处理清晰解耦，多 batch size 共享 `global_graph_memory_pool`。 |

</details>

对照[第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)时，有个实用的判断方法。沿着输出反查“下一步需要谁的结果”。Qwen 的 Talker 要等新文字，也要用自己上一步的反馈。Fish 的残差解码要用本帧上一个码。两者都能把已经生成的码本另送给声码器，同时保留下一步所需的状态。适合单独排批的是有独立输入节奏的部分，必须频繁往返的计算则应先估算拆分成本。`[D]`

---

## 6. 本章小结与下章导读

跨阶段时，先确定载荷对应的接口，再看数据实际经过何种内存，以及谁能确认读取完成。单阶段内，还要将图捕获与编译的收益分别计量。这样才能把第 08 章的放置决策与第 09 章的执行时序联系起来。

但是，当语音助手真正走进嘈杂的真实世界——用户在模型话说到一半时随时插话打断（barge-in）、随口附和“嗯哼”、转头跟旁边同事聊两句，系统又该如何决定“该闭嘴还是该继续说”？被打断后，怎样确保对话历史只提交“用户耳朵真正听到的那半句话”，而反向回传的播放进度又不会把有界流图锁死？请进入第三篇的压轴篇章：[第 11 章：Full-Duplex 全双工交互式运行时](./11_Full-Duplex全双工交互式运行时.md)。

# 第 03 章：vLLM-Omni 副本池、跨 Stage 传输与 Session 控制

## 1. 为什么多加一张卡反而更慢？跨阶段究竟传什么？

**先确认各阶段传递的数据和持有的状态，再根据吞吐、等待与显存选择部署。** 下游复制能增加服务能力，也会改变交接开销。同样是 AR 接 DiT，有的模型传离散视觉先验，有的模型转移注意力 KV。`[A][B]`

**两组基准和一个量级估算**
- **融合部署**。在 [H200、Seed-TTS English 的 Qwen3-TTS 实验](https://arxiv.org/html/2610.09307v1#S5.T8) 中，单卡融合吞吐为双卡分离的 1.20–2.61 倍。Custom/default 在 C=64 时从 234.6 升至 612.1 audio s/s，首包中位数从 121.3 降至 29.1 ms。`[B]`
- **下游复制**。Qwen3-Omni 在 H100 上把 Talker 与 Code2Wav 都扩为两个副本。C=8 的 RTF 改善，C=32 却由两卡的 0.630 升至三卡的 0.732。要解释原因，还需检查上游准入、实际批大小与跨阶段等待。`[B][D]`
- **KV 大小**。假设每 token 的 KV 占 128 KiB，则 2,048 个 token 对应 256 MiB。该教学假设不代表 HunyuanImage 的固定规格。`[D]`

先通过下方交互式架构蓝图，一屏看透本章的三大生产支柱——**`StagePool` 水平副本池、跨范式 `AR → DiT` Paged KV 与 Session / VeRL-Omni 控制延伸**：

```arch:vllm-pool-ar2dit-kv
```

<details class="ch02-note">
<summary>本章版本基线、系统坐标与 60 秒架构/7 种连接器速查卡</summary>

- **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
- **版本与资料基线**：`arXiv:2610.09307v1`（§2.3–§2.6, §3.1–§3.3, §5.2–§5.3, Tables 6–8, Figs. 4–7）；2026-12 最新文档 `design/module/{stage_runtime,omni_connector,entrypoints}/`、`design/feature/disaggregated_inference/`；上游源码 `stage_pool.py`、`load_balancer.py`、`omni_connectors/`、`protocol/{realtime,duplex}/`。
- **证据分级约定**：`[A]` 官方源码/配置 · `[B]` 官方论文/报告/设计文档 · `[C]` Nightly CI 基准口径 · `[D]` 严格数学/工程推导 · `[U]` 未公开/演进中/路线图特性。
- **全栈坐标**：`L2 · vLLM-Omni 扩展面、数据面与会话控制` · 上游 [02 Stage Graph 范式](./02_vLLM-Omni演进与Stage_Graph范式.md) → **本章** → 下游 [04 Qwen3-Omni 六层优化](./04_Qwen3-Omni多阶段推理六层优化复盘.md) · [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) · [10 SGLang-Omni 放置感知通信](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **阅读边界**：第 2 节把观测到的曲线和瓶颈假设分开讨论。第 3 节对照两份 HunyuanImage YAML。第 4 节解释长期会话怎样防止迟到音频污染新回复。

**四大核心机制硬约束**

1. **`StagePool` 隔离与路由四级序**：一个逻辑 Stage 对应唯一一个 `StagePool`，**池内各 `EngineCore` 副本间无共享集合通信世界（no shared collective world）**；TP/DP/PP/EP 均封装在单副本内；Ray 退居单副本正交启动器，跨机成员由可选 **`Omni DP Coordinator`** 维护 `[A][B]`。路由严格遵守四级优先级：
   $$\text{Session Sticky} \;\succ\; \text{Request Binding } (\texttt{\_affinity}) \;\succ\; \text{Inherited Affinity (CFG)} \;\succ\; \text{Load Balancing}$$
2. **`OmniConnectorBase` 传输契约**。常见操作包括 `put`、`get`、`cleanup` 和 `health`。实际数据是否经主机，取决于载荷格式与内存池。`[A]`
3. **跨阶段和引擎内 KV**。HunyuanImage 可用旧式整包传输，或者启用原生 KV Connector 导入调度器预留的物理页，二者互斥。单实例内部的 AR–Diffusion KV 由本地块管理器维护。`[A][B]`
4. **Session 状态显式分权**：注意力 Paged KV 留在 **Engine KV Pool**；非 KV 世界模型状态（latent rings、feature buffers）归 **Typed Session-State Layer**（字节计数 + Host Offload + `allocate/commit/view/reset/evict`），并由 **Epoch / Turn Fences** 阻断跨轮污染 `[B]`。

**[7 种 OmniConnector 后端](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/factory.py#L142-L150)选型速查表** `[A][B]`

| 拓扑与硬件场景 | 推荐 Connector 实现类 | 传输底座与关键依赖 | 选型定位 |
| :--- | :--- | :--- | :--- |
| **单节点（默认）** | `SharedMemoryConnector` | OS `/dev/shm` + 控制面传递句柄 | 未显式配置边时的零配置默认回退 |
| **多节点 · 对象存储风格** | `MooncakeStoreConnector` | TCP，依赖 Mooncake Master + Metadata Server | 通用跨节点对象式暂存 |
| **多节点 · 高速 RDMA** | `MooncakeTransferEngineConnector` | 受管内存池 RDMA / TCP 直传 | CPU 固定内存池或 CUDA GPUDirect 池，收益取决于 NIC 拓扑 |
| **多节点 · Mori RDMA** | `MoriTransferEngineConnector` | Mori IOEngine RDMA 直传 | 适配 Mori 网络栈集群 |
| **多节点 / Intel XPU** | `NixlConnector` | UCX 之上的 NIXL `READ` | 按平台构建与传输能力选择 |
| **多节点 · Yuanrong** | `YuanrongConnector` | Yuanrong Datasystem + `etcd` | Yuanrong 数据系统集群 |
| **Ascend NPU P2P** | `YuanrongTransferEngineConnector` | 直连 Yuanrong TransferEngine（NPU IPv4 + `memory_pool_device: "npu"`） | 华为昇腾 NPU 跨卡/跨节点专用路径 |

</details>

---

## 2. `StagePool` 水平扩展：无共享通信世界、亲和路由与容量陷阱

### 2.1 为什么要区分“副本内并行”与“Stage 级水平副本”？

在单 Stage 内部，遇到显存放不下（如 30B Thinker 或 14B 视频 DiT）时，我们用 **TP / PP / EP / SP** 把一次前向计算切分到多张卡上——这些卡组成一个紧密耦合的集合通信组（NCCL / HCCL AllReduce / All-to-All），同生共死。

若瓶颈阶段能装入单卡，可分别测试两种策略。TP 可以降低每卡权重占用，同时带来集合通信。独立副本把不同请求分到不同设备，能增加并发服务能力，但每个副本都需独立维护自己的请求状态。

对照[技术报告图 4](https://arxiv.org/html/2610.09307v1#S2.F4)与[本地副本选择代码](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1230-L1274)，可以看清 `StagePool` 的两项职责。`[A][B]`
- **一阶段一池，无共享集合通信世界**：每个逻辑 Stage 拥有且仅拥有一个 `StagePool`，池内管理若干独立 `EngineCore` 副本。**不同副本之间绝对没有共享的 NCCL/HCCL 集合通信世界（no shared collective world across the pool）**——TP、DP、PP、EP 全部收敛在单个 Replica 内部。故障传播范围还取决于是否共享权重和剩余副本状态。
- **跨节点成员与 Ray 定位**：跨主机部署的远程 Worker 副本成员关系通过可选的 **`Omni DP Coordinator`**（与分布式 Hub）维护；**Ray 退居为单 Replica 内部的正交进程启动器**，不再充当 Stage 级水平扩展的替代品 `[B]`。

### 2.2 为什么不能做无状态 Round-Robin？四级亲和路由与故障局部摘除

在全模态服务里，**有状态路由（Stateful Affinity）是正确性底线**：`async_chunk` 预热占位请求必须与后续增量块落到同一副本；多轮/全双工会话的 KV 历史固定驻留在原副本；Diffusion CFG 的正负条件对必须跟随父请求。因此 `StagePool` 严格执行**四级路由顺序** `[A][B]`：

1. **优先级 1 · `Session Sticky`**：长连接多轮或全双工会话永远锁在原绑定副本；
2. **优先级 2 · Request Binding**：本地使用 `_request_bindings`，分布式路径以 `_affinity` 记录地址。若既有绑定已失效，重新选路还要满足会话状态的恢复条件。
3. **优先级 3 · `Inherited Affinity`**：伴随子请求（如 CFG 条件对）自动继承父请求绑定；
4. **优先级 4 · 新请求负载均衡**：本地部署优先靠共置启发式（交替轮询双 Talker、按负载上限保护共置副卡、按参考音频哈希聚合缓存命中），分布式部署则通过 Hub 拉取健康节点并走最小队列长度均衡 `[A][B]`。

**单副本故障会影响哪些请求？** [Orchestrator 的故障分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2136-L2172)会在共享权重模式下终止共享组。独立副本模式中，若本阶段还有存活副本，失败范围主要是绑定到故障副本的请求。若本阶段已无存活副本，经过它的请求均会失败。历史会话丢失后还需考虑[冷启动和显式重置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1067-L1099)。`[A]`

<details class="ch02-note">
<summary>核对 <code>StagePool</code> 选路源码符号与 3 卡 Qwen3-Omni 单副本宕机演练（Worked Trace）</summary>

- **本地部署路径（`StagePool.select_replica_id`）**：无 Hub 时默认存活副本 Round-Robin，另内置三项启发式 `[A]`：
  - **双副本 Talker**：`_select_talker_replica` 在双副本间交替轮询均衡声学解码；
  - **共置 Code2Wav 动态分流**：当 Code2Wav 副副本与 Thinker/Talker 共享同一 GPU 时，`select_code2wav_replica` / `_prefer_secondary_code2wav` 综合实时在途与预热负载 `_replica_load()`、副卡上限 `_code2wav_secondary_limit` 以及主副权重 `_code2wav_primary_weight` 动态权衡，防止副卡把同卡上的 Thinker/Talker 显存或 SM 打爆；
  - **参考音频编码缓存亲和**：`select_reference_replica` 对参考音频计算 **`blake2b` 摘要**，将相同音色参考稳定引导至同一副本提高前缀/参考特征缓存命中率。
- **分布式部署路径（`StagePool.pick` + `OmniCoordClientForHub` + `LoadBalancer`）**：向 Hub 查询 `UP` 副本（瞬时无可用副本则在 `DISPATCH_WAIT_TIMEOUT_S` 内有界等待重试），再委托 `vllm_omni/distributed/omni_coordinator/load_balancer.py` 中的 `LoadBalancingPolicy`（`RandomBalancer` / 线程安全 `RoundRobinBalancer` / 选最小 `queue_length` 的 `LeastQueueLengthBalancer`）选点并立即写入 `request_id -> input_addr` 亲和映射 `[A]`。
- **故障驱逐与优雅缩容**：本地抛出 `EngineDeadError` 触发 `StagePool.evict_replica`；分布式下线由 `MembershipController.handle_unregister` **先使地址失效并断开客户端连接，再触发清理回调**，防止飞行中新请求打到幽灵节点 `[A][B]`。

**Worked Trace（3-GPU Qwen3-Omni：GPU 0 跑 Thinker，GPU 1/2 各跑 Talker + Code2Wav）**

1. **正常选路**：多轮会话 `R_chat` 命中第 1 级 **`Session Sticky`** 锁定 GPU 1 副本 0；已预热的 `R_tts` 命中第 2 级 **`Request Binding`**（`_request_bindings["R_tts"] = replica_1`）落入 GPU 2 副本 1；新请求 `R_dup` 走第 4 级负载均衡（本地 `_select_talker_replica` / `select_code2wav_replica`，或分布式 `LeastQueueLengthBalancer`）。
2. **故障推演（独立权重，假定只有 GPU 2 的 Talker 副本 1 退出）**：抛出 `EngineDeadError` → `Orchestrator._handle_dead_replica` 调用 `StagePool.evict_replica(replica_1)` 摘除故障副本 → 池内仍存健康副本 0，故**仅 `R_tts` 精准失败并清理上游预留资源**，GPU 1 上的 `R_chat` 毫发无损，新到达的 `R_dup` 自动转至副本 0 `[A][B]`。

</details>

### 2.3 两大颠覆直觉的扩容实证：何时该融合？何时触发瓶颈回迁？

[技术报告表 6](https://arxiv.org/html/2610.09307v1#S5.T6)、[表 7](https://arxiv.org/html/2610.09307v1#S5.T7)和[表 8](https://arxiv.org/html/2610.09307v1#S5.T8)使用的模型与工作负载不同。第一组对比完整部署方案，第二组检查下游复制后的性能走势。`[B]`

#### 实证教训 A：单卡融合完胜双卡解耦（Qwen3-TTS 1-GPU vs 2-GPU，Table 8）

在 NVIDIA H200、Seed-TTS English 数据集上，2026-10 报告对比了 Qwen3-TTS 的“默认 2-GPU 分离（Talker 与 Code2Wav 分卡）”与“1-GPU 融合优化（PR `#8259`，两者均为 MRv2）”，并同步给出同平台 CosyVoice3 与 Higgs Audio v3 的优化曲线 `[B]`：

| 模型 / 任务 | GPU 数 (默认 → 优化) | 并发 $C$ | TTFP 中位数 (ms)<br>默认 → 优化 | RTF 中位数<br>默认 → 优化 | 吞吐 (`audio s/s`)<br>默认 → 优化 | 核心收益倍数与 WER 核验 |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Qwen3-TTS Custom / default** | `2 → 1` | `1` / `8` / `16` / **`64`** | `21.5→15.3` / `26.6→20.3` / `29.7→21.8` / **`121.3→29.1`** | `0.085→0.064` / `0.095→0.068` / `0.108→0.073` / **`0.247→0.100`** | `11.9→15.6` / `81.1→111.6` / `138.0→199.9` / **`234.6→612.1`** | **少用一半 GPU**，全并发吞吐提 **`1.31×–2.61×`**（报告 §4.2.2 泛指常见区间 `1.2–2.2×`，Table 8 $C=64$ 最高达 `2.61×`；三项 Qwen3-TTS 任务在 $C=1$ 区间为 `1.20×–1.33×`，在 $C=1\text{–}64$ 全并发区间总体横跨 **`1.20×–2.61×`**） |
| **Qwen3-TTS Base / clone** | `2 → 1` | `1` / `8` / `16` / **`64`** | `37.7→24.9` / `48.6→30.8` / `72.6→37.2` / **`552.8→220.9`** | `0.080→0.067` / `0.095→0.077` / `0.119→0.089` / **`0.347→0.198`** | `12.5→15.0` / `80.5→99.5` / `126.6→169.2` / **`170.4→282.1`** | 少用一半 GPU，吞吐提 **`1.20×–1.66×`**（注：冷启动未缓存参考音频时 $C=1$ TTFP 约 `131 ms`） |
| **Qwen3-TTS Custom / design** | `2 → 1` | `1` / `8` | `22.2→16.8` / `29.9→21.6` | `0.086→0.065` / `0.102→0.071` | `11.6→15.4` / `74.4→104.7` | 少用一半 GPU，吞吐提 **`1.33×–1.41×`** |
| **CosyVoice3 / clone** | `1 → 1` | **`64`** | `51145.9 → 1673.8` | `11.450 → 0.608` | `4.9 → 78.4` | Packed streaming（PRs `#8224, #8420`）跨请求批处理 Flow+HiFT，提 **`16.0×`**；WER `3.9% → 3.6%` |
| **Higgs Audio v3 / default** | `1 → 1` | **`64`** | `7208.8 → 148.2` | `1.879 → 0.175` | `29.1 → 311.0` | MRv2 H200 profile（PR `#8226`），提 **`10.7×`**；WER `5.3% → 4.9%` |

**如何用这张表选型？** 单卡融合在所测 Qwen3-TTS 场景中同时提高了吞吐和每卡产出。若两个独立副本能各自复现单卡吞吐，且负载充足、前端无共享瓶颈，两卡理论总吞吐可为原分离配置的 `2 × (1.20–2.61) = 2.40–5.22` 倍。这个外推还需实测，表 8 没有单独测量通信开销的贡献。`[D]`

#### 实证教训 B：下游局部扩容的收益随负载变化（Qwen3-Omni，表 6–7）

另一个经典陷阱发生在重型三阶段流水线里。在 `2610.09307v1` 的 Nightly CI（NVIDIA H100, Fixed-Len-2500/900, `async_chunk` ON）测试中，团队将 Qwen3-Omni 从 2 卡（1×Thinker + 1×Talker/Code2Wav）扩容至 3 卡（**1×Thinker + 2×Talker/Code2Wav**），结果出现了极具启发性的反转 `[B][C]`：

| 并发 $C$ | 2×H100（Table 6, `async_chunk` ON）<br>TTFT / RTF | 3×H100（Table 7, `replica=2` 下游）<br>TTFT / TTFP / TPOT / RTF | 直接观察 |
| :---: | :---: | :---: | :--- |
| **$C=8$** | `271.9 ms` / `0.236` | **`130.6 ms`** / `486.5 ms` / `8.0 ms` / **`0.190`** | TTFT 砍半、RTF 降 `19.5%` |
| **$C=16$** | — | `278.6 ms` / `954.2 ms` / `11.1 ms` / `0.396` | 缺少同档两卡对照 |
| **$C=24$** | — | `324.7 ms` / `1289.7 ms` / `16.2 ms` / `0.410` | 缺少同档两卡对照 |
| **$C=32$** | **`507.8 ms`** / **`0.630`** | **`911.6 ms`** / `2196.8 ms` / `20.7 ms` / **`0.732`** | 3 卡 RTF 高约 16.2%，TTFT 也更长 |

**能据此断定 Thinker 已经饱和吗？** [表 7 前的分析](https://arxiv.org/html/2610.09307v1#S5.T7)提出上游准入与跨阶段交接可能占主导。现有数据没有拆开两者，更不能据此断定 KV 带宽达到上限。建议固定卡型、版本、请求集、并发与下游放置，仅改变副本数，追踪各阶段队列时间、实际批大小、GPU 时间与交接等待。再固定拓扑，单独改变输入长度。第 04 章的 Seed-TTS 实验可作另一种负载参照。`[B][D]`

---

## 3. 跨 Stage 数据面：载荷、放置与接收方式

当逻辑 Stage 分布在不同进程、设备或节点时，先区分路由决策、载荷语义与字节搬运。常规对象传递、旧式 KV 整包收发、原生 KV 页导入在这三个层次上的分工各有不同。

### 3.1 四类强类型载荷与两种交付模式

[技术报告 §2.4 图 5](https://arxiv.org/html/2610.09307v1#S2.F5)把典型跨阶段中间数据归为四类。接入新模型时，应继续核对实际的生产和消费字段。`[B]`

| 载荷类别 | 典型边与代表模型 | 载荷张量与必带元数据 | 消费端消费方式 |
| :--- | :--- | :--- | :--- |
| **1. Hidden States & Embeddings** | `Thinker → Talker`（Qwen3-Omni） | 选定层 hidden states、prompt embeddings、TTS special embeddings + 用于计算 Talker prompt 长度的 token-id 元数据 | 每解码步融合进 Talker 前向输入 |
| **2. Codec Codes** | `Talker → Code2Wav`（Qwen3-Omni, TTS） | 离散音频编解码矩阵（RVQ rows），以 `codes.audio` 键发布 + 块边界元数据（`left-context size` 与 `finished` 标志） | 声码器按块解码并裁剪左上下文拼装 PCM |
| **3. KV 状态** | Prefill → Decode，HunyuanImage 的 AR → DiT | 依据源端块表提取 KV 或按原生连接器契约传输 | 按配置由载荷接收器注入，或由调度器管理目标页 |
| **4. Latents & Multimodal Tensors** | `DiT → VAE`、Diffusion / World Model 边 | DiT/VAE 潜变量张量与相关伴随张量（既非 AR 激活也非 KV 块） | VAE 解码或跨步条件化输入 |

在交付节奏上，系统按边支持两种模式 `[A][B]`：
- **`async_chunk`（增量块流式）**。下游可在完整结果产生前消费分块，边上明确块序号和结束标识。Qwen3-Omni 的[固定帧数斜坡](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L1174-L1193)依次调整窗口。标准 CUDA 覆盖将 [ramp 设为 null](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L117-L124)，恢复 4 帧首块。[H200 专用配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe_h200.yaml#L35-L39)可用 `[1,2,4,8,16,25]`。按反馈改变块长的 [AdaptiveChunkController](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_tts.py#L343-L367)属于 Qwen3-TTS 的另一条实现。`[A]`
- **`full-payload`（整段屏障交接）**：上游累积至 Stage 完成时一次性发布，下游在调度门控后等待载荷就绪。在 `full-payload` 模式下，`OmniRunnerDataPlane` 依据调度器给出的终态信号与 `discarded_req_ids` 精确管理落盘与回收，并在发生抢占续跑时自动执行 **token 边界去重合并**，避免重复拼接中间激活 `[A][B]`。

### 3.2 同一个 OmniConnector 接口会经过哪些内存？

[OmniConnectorBase](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/connectors/base.py#L16-L91)定义 `put`、`get`、`cleanup` 和 `health` 等操作，还提供超时读取和关闭入口。实现需遵守三项约束。`[A][B]`
- `CONNECTOR-INV-001`：**只传输、不路由**——严禁在 Connector 中决策下一跳逻辑 Stage 或夹带模型执行策略；
- `CONNECTOR-INV-002`：生产端与消费端对张量身份、形状、dtype、设备放置与完成语义严格一致；
- `CONNECTOR-INV-003`：正常完成、取消、异常与关停时确定性回收共享内存段与远端句柄，防止孤儿数据泄漏。

[分离推理概览](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/disaggregated_inference.md?plain=1#L107-L111)把连接器概括为 D2H2D，并把专用 D2D 后端列入路线图。实际选型还要读同一提交的[传输引擎内存池说明](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/omni_connectors/mooncake_transfer_engine_connector.md?plain=1#L107-L116)和[设备载荷打包分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/kv_transfer_manager.py#L763-L773)。`[A][B]`

| 载荷与配置 | 典型数据流 | 仍有哪些成本 |
| :--- | :--- | :--- |
| GPU 张量经普通 SHM 交接，目标仍为 GPU | GPU → Host SHM → GPU | D2H、主机处理与 H2D，可尝试和计算重叠 |
| Mooncake TE，`memory_pool_device: cpu` | GPU → CPU 固定池 → RDMA → CPU 固定池 → GPU | 主机中转、网卡传输与完成通知 |
| Mooncake TE，支持原始载荷且设备打包成功，使用 CUDA 池和 GPUDirect | 设备打包 → GPU 池 → RDMA → GPU 池 | [打包仍有设备复制](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/kv_transfer_manager.py#L220-L233)，需检查 GPU 与 NIC 的 PCIe 拓扑 |

支持原始载荷的 KV 连接器会优先尝试设备侧打包。失败后可改用字节串，再退到对象表示。仅看到连接器名称，不能确定本次传输实际经过的内存，更不能推断全程无复制。`[A]`

[早期论文表 1](https://arxiv.org/html/2602.02204v1#S4.T1)测的是 Qwen2.5-Omni。Thinker 到 Talker、Talker 到 Vocoder 经 SHM 分别耗时 5.49 和 0.53 ms，经 Mooncake 分别为 8.28 和 3.34 ms。做新的性能对比要固定载荷大小、设备拓扑和软件版本，并把首次连接和稳态传输分开测。`[B][D]`

### 3.3 先识别 AR 到 DiT 的模型契约

**Prefill → Decode** 延续同一自回归任务，需保留缓存寻址和后续解码需要的多模态伴随输出。**AR → DiT** 的条件由模型定义，仅凭拓扑不能决定载荷类型。`[B]`

- **GLM-Image**。看[原论文图 2(b)](https://arxiv.org/html/2602.02204v1#S2.F2)和[部署文件](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/glm_image.yaml#L10-L35)。AR 生成离散视觉先验，[DiT 消费端](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/models/glm_image/pipeline_glm_image.py#L752-L770)读取 `prior_token_ids`。图像编辑路径还会用 [prior_token_image_ids](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/models/glm_image/pipeline_glm_image.py#L829-L836) 构造本地 KV。计算这条边的带宽时应统计先验 ID。`[A][B]`
- **HunyuanImage-3.0**。两阶段配置可以复用 AR 注意力状态。以下两张图各对应一份完整部署文件，控制消息省略了重试和错误路径。`[A]`

#### 方案 A · 旧式整包收发，DiT 接收并使用 past_key_values

[部署文件 hunyuan_image_3_moe.yaml](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/hunyuan_image_3_moe.yaml#L8-L69) 的基础 CUDA 配置在 AR 与 DiT 各使用 TP=2。生产端打开 `omni_kv_config.need_send_cache`，消费端打开 `need_recv_cache`，通过 Mooncake Transfer Engine 的 CPU 池走 RDMA。`[A]`

```mermaid
sequenceDiagram
    participant AR as AR Worker
    participant KV as OmniKVTransferManager
    participant TE as Mooncake TE
    participant D as DiT Worker
    AR->>KV: 交付请求标识、块表与序列长度
    KV->>KV: 提取 KV 并打包
    KV->>TE: put 载荷
    D->>TE: 经接收端 Manager 取回或预取
    TE-->>D: 返回 KV 载荷
    D->>D: 注入 past_key_values 并执行去噪
```

[旧式接收逻辑](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L1003-L1027)负责消费预取结果或同步接收，随后[给请求写入状态](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/kv_transfer_manager.py#L1595-L1625)。源端使用块表提取 KV，并不要求目标端直接导入调度器预留的物理页。`[A]`

#### 方案 B · 原生分页导入，DiT 调度器管理目标页

[部署文件 hunyuan-image-3-mooncakeconnector.yaml](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/hunyuan-image-3-mooncakeconnector.yaml#L5-L66) 的两个 Stage 各有两个 TP=2 的副本。双方通过 `kv_transfer_config` 分别声明 `kv_producer` 和 `kv_consumer`，使用原生 MooncakeConnector 与 TCP。DiT 配置 `diffusion_kv_mode: paged_scheduler`，禁用 sleep，保证已注册的页保持映射。`[A]`

```mermaid
sequenceDiagram
    participant A as AR 生产端
    participant S as DiT 调度器
    participant K as 原生 KV Connector
    participant D as DiT Worker
    A-->>S: 经请求路由传递寻址元数据
    S->>S: 为请求预留目标页
    S->>K: 注册接收并关联目标页
    A->>K: 提供源 KV
    K-->>D: 在注册页完成传输
    D->>D: 使用已计算长度与页表执行注意力
    D-->>S: 结束后按传输完成状态回收
```

[调度器预留页与登记传输](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L237-L286)时，需区分两个层次的字段。

1. [新请求记录](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L216-L239)上的 `scheduled_new_reqs[i].diffusion_kv_metadata` 描述该请求的分页状态。
2. [调度输出顶层](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L280-L304)的 `kv_connector_metadata` 用于本轮连接器操作。Worker 初始化 [ActiveKVConnector](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L841-L858)，执行时记录 [kv_computed_tokens 并构造分页注意力元数据](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L1182-L1201)。传输未结束时，[不能提前释放目标页](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L695-L707)。`[A]`

> [!IMPORTANT]
> [配置校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/data.py#L1622-L1647)禁止 `paged_scheduler` 配合旧式 `need_recv_cache`，也禁止原生传输与旧式收发同时启用。原生模式下，[Runner 的旧式 KV 接收管理器为 None](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L299-L302)。同名的 Mooncake 产品族既有通用载荷后端也有原生 KV 连接器，判断时先看 YAML 字段位置。`[A]`

**再算一次字节数。** 假设 2,048 个上下文 token 每个占 128 KiB，则单请求含 256 MiB 逻辑 KV。实际传输还取决于分片、页填充、已复用前缀和协议开销。按 [附录 Q8](./附录_全模态推理系统工程实战与推演手册.md) 的带宽假设可以估计理想耗时，不能替代两份部署各自的端到端测量。`[D]`

**同一实例的状态复用**另有实现。例如 AR–Diffusion 后端可在同一引擎内以本地块管理器持有跨分块的会话 KV，无需为每次 rollout 配跨 Stage 传输。见[技术报告 §2.3–2.5](https://arxiv.org/html/2610.09307v1#S2.SS3)。`[B]`

---

## 4. Session-Oriented Control 与 VeRL-Omni RL Rollout 协同

### 4.1 为什么不另起第二套引擎？Session 控制层的四大支柱

当业务从“一问一答（one-shot `generate()`）”升级为：
- **全双工实时语音（Full-Duplex）**：边听边说、随时打断（barge-in）；
- **世界模型长时推演（World Models）**：每 100 ms 输入一帧动作、连续滚动生成未来视频帧；
- **流式视频中途编辑 / OpenPI 机器人闭环控制**：基于连续观测流高频产出动作序列（`obs → actions`）——

很多团队的第一反应是“给全双工或机器人单独重写一套服务框架”。vLLM-Omni 的架构选择恰好相反：**拒绝分叉第二套运行时，而是在既有 `Orchestrator` 之上原生叠加一层 Session-Oriented Control Extension**，全面复用底层的 `StagePool`、亲和路由、`OmniConnector` 与多硬件插件栈 `[B]`（`2610.09307v1` §2.6 Fig. 6）。

```mermaid
flowchart TB
    subgraph Proto["Realtime / Duplex 协议层 (vllm_omni/protocol/)"]
        T1["Tier 1: OpenAI Realtime 基线\n(30 服务端事件 / 10 客户端命令)"]
        T2["Tier 2: 协议扩展子类"]
        T3["Tier 3: vLLM-Omni 扩展与错误码\n(ENTRY-INV-002 零反向依赖)"]
        T1 --> T2 --> T3
    end

    subgraph SessCtrl["Session-Oriented 控制扩展 (Orchestrator 之上)"]
        LIFE["1. 会话生命周期\nFull-Duplex: open/update/signal/close\nVideo & OpenPI: start/infer/reset"]
        ADMIT["2. 准入与驱逐治理\nFull-Duplex 硬上限 · World LRU\nVideo / OpenPI 空闲租约超时"]
        FENCE["3. Epoch & Turn Fences\n单调轮次栅栏 · 丢弃过期迟到块"]
        IO["4. 并发双向 I/O\n复用 streaming_update\n边听边说 / 边读边去噪"]
    end

    subgraph StateSplit["显式状态所有权切分"]
        KV["Engine KV Pool\n注意力 Paged KV\n(AR & AR-Diffusion 块池\n与注意力核紧耦合)"]
        TS["Typed Session-State Layer\n非 KV 世界模型状态\n(latent rings + 字节统计 + Offload\nallocate/commit/view/reset/evict)"]
    end

    Proto --> SessCtrl
    SessCtrl --> KV
    SessCtrl --> TS
```

[技术报告图 6](https://arxiv.org/html/2610.09307v1#S2.F6)将长期会话中的共同需求和模型专属状态分开。下面按协议、状态、轮次与资源治理四项说明。`[B]`

1. **三层 Realtime/Duplex 线协议编解码（`vllm_omni/protocol/{realtime,duplex}/`）**：
   面向 WebSocket `/v1/realtime?duplex=1` 与 `/v1/duplex` 构建纯净协议层——Tier 1 完整对齐 OpenAI Realtime 协议的 **30 个服务端事件与 10 个客户端命令**；Tier 2 提供协议扩展子类；Tier 3 封装 vLLM-Omni 专属全双工扩展与错误码。且受 **`ENTRY-INV-002`** 严格保护：`vllm_omni/protocol/` 严禁反向导入 `engine / entrypoints / model_executor / worker / clients`，保证协议包可独立测试与复用 `[A][B]`。OpenPI 机器人控制面则采用二进制 **msgpack WebSocket**（`ServingRealtimeRobotOpenPI`），连接建立时通告 action horizon、keys 与分辨率，以单序列粘性亲和执行 `obs → actions` 闭环 `[B]`。
2. **有意识的状态所有权切分（Deliberate State Ownership Split）**：
   把会话状态一锅炖进黑盒字典，必然导致显存失控和算子低效。vLLM-Omni 划出一条极其清晰的分界线 `[B]`：
   - **注意力 Paged KV**（包括 AR 对话 KV 与 AR–Diffusion 会话级 KV）：全部保留在 **Engine KV Pool** 内，与块表分配及 FlashAttention / PagedAttention 算子紧耦合；
   - **非 KV 连续状态**（例如世界模型的 latent rings、滑窗特征缓冲 feature buffers）：交由 **Typed Session-State Layer** 统一托管，提供精确的**设备驻留字节统计**（byte accounting）、显存吃紧时的**主机内存卸载**（host offload）以及标准五原语 **`allocate` / `commit` / `view` / `reset` / `evict`**。
3. **Epoch / Turn Fences（代际与轮次栅栏）**：
   在全双工“边听边说”的并发双向 I/O 中，用户随时可能开启新一轮发言，而旧轮次的音频分片或控制信号可能仍在流水线通道中飞行。Session 层为每个轮次打上单调递增的 **Epoch / Turn Fence** 元数据——任何携带过期栅栏号的迟到分片在进入下游前被无条件丢弃，彻底杜绝跨轮次状态污染 `[B]`。
   - [Qwen3-Omni 的播放校准](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/serving/realtime_duplex_api.md?plain=1#L93-L110)可按 token 速率估计或基于 ASR 匹配已播前缀，两种实验选项默认关闭且互斥。[MiniCPM 自动回复](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/serving/realtime_duplex_api.md?plain=1#L708-L734)能结合播放确认处理打断后的保留范围。评测覆盖与具体版本的能力需分别核对。`[B]`
4. **分场景准入与显存回收治理**：
   - **Full-Duplex**：强制施加**硬并发会话上限（hard session caps）**，防止实时长连接耗尽 GPU 预算；
   - **World Models**：超出显存或会话上限时触发 **LRU 驱逐**回收非活跃世界状态；
   - **Video Realtime & OpenPI**：配置**空闲租约超时**（idle timeouts）与显式 `reset`，防止异常断连客户端长期锁死宝贵显存 `[B]`。

> [!NOTE]
> **全双工成熟度诚实边界 `[B][U]`**：`2610.09307v1`（§2.6, §4.2.6, §5.6）明确标注——Full-Duplex 与 World-Model Session State 仍属于演进中的能力层（capability layers）而非常驻全局默认；原生 `/v1/duplex` 协议当前标注为 **experimental**；且原生打断（barge-in）取决于模型本体能力——**MiniCPM-o 4.5** 声明支持打断，而 **PersonaPlex** 与 **Nemotron VoiceChat** 不支持原生打断；报告 Table 14 实测的 4-turn 实时流（TTFT/TTFP `341.7 ms`, RTF `1.088`）检验的是流式健康度而非完整打断协议（与 SGLang-Omni 全双工打断与播放感知提交的深度对比，请看 [第 11 章](./11_Full-Duplex全双工交互式运行时.md)）。

### 4.2 VeRL-Omni 强化学习 Rollout 协同控制面

在多模态大模型后训练时代（FlowGRPO、Omni-PPO、DPO 等），推理引擎不再只是线上推理服务，还是强化学习循环里最耗时的 **Rollout Engine**。如果每次更新 Actor 权重都重启推理进程并重新加载 30B+ 模型、重录 CUDA Graph，训练效率会瞬间崩盘。

vLLM-Omni 通过与 **VeRL-Omni** 的深度协作，展示了极克制的架构边界：**vLLM-Omni 绝不拥有训练循环、优化器状态或奖励计算，而是向外部训练编排器（Actor 侧支持 DiffusersFSDP2 / VeOmni / Megatron，经 TransferQueue / RPC 联动视觉与音频 Reward Engine）暴露一套 6 项窄控制面原语** `[B]`（`2610.09307v1` §2.2, §3.2–§3.3 Fig. 7）：

| 控制面原语 | 暴露入口与作用 | 在 RL 训推共存闭环中的工程价值 |
| :--- | :--- | :--- |
| **1. 异步生成 + 中止保留前缀** | `AsyncOmni` / OpenAI API + `finish_reason="abort"` | 并发产出多模态 rollout 样本；对最终 AR 阶段支持中途取消并返回已生成前缀供训练续跑 `[A][B]` |
| **2. `pause` / `resume`** | `AsyncOmni` 运维接口（面向 AR Stage） | 在不销毁 Orchestrator 或重载流水线的情况下，瞬间冻结在线请求准入以切入权重同步窗口 `[B]` |
| **3. `Level-1 sleep` / `wake`** | AR（经 `AsyncOmni`）与 DiT 均支持 | 将推理侧权重安全卸载至 CPU 内存，把整卡 HBM 让渡给同卡共置的 Actor 训练前反向计算，训练结束后快速 `wake` 恢复 `[B]` |
| **4. Collective RPC & Worker Extensions** | 引擎分布式控制通道 | **免重启**向推理 Worker 动态注入训练侧权重同步方法，通过集合通信把新步 Actor 权重原地广播刷新至推理引擎 `[B]` |
| **5. Diffusion LoRA 热插拔** | Diffusion LoRA `add` / `remove` API | 面向扩散模型轻量微调/RL，无需重载基础 DiT 权重即可在每轮 rollout 间切换 LoRA 适配器 `[B]` |
| **6. Custom Pipeline Re-initialization** | 原地流水线重初始化钩子 | **免销毁引擎进程**，原地将推理生成流水线切换为训练期计算参考策略对数概率（`logprob`）的专用流水线 `[B]` |

> [!WARNING]
> **Sleep Mode 成熟度边界提醒 `[B][U]`**：2026-10 报告 §3.2 特别提示，**Level-1 sleep**（权重卸载至 CPU 并恢复）在 AR 与 DiT 侧已可稳定 `wake`；但更深层的显存地址空间解映射（deep demapping）钩子其 wake/reload 语义尚不完备，现阶段应仅视作局部控制面钩子使用，生产共置训练应优先锁定 Level-1 sleep 路径。

---

## 5. 工程反模式与避坑指南（Pitfalls & Anti-Patterns）

| # | 典型反模式 | 实证后果与底层根因 | 推荐工程策略 |
| :---: | :--- | :--- | :--- |
| **1** | 统一按每个 Stage 独占一张卡部署 | H200 上 Qwen3-TTS 三类任务单卡融合吞吐为双卡分离的 1.20–2.61 倍 `[B]` | 确认显存和模型兼容后，在相同负载上对比融合与拆分 |
| **2** | 排队变慢后只给下游扩容 | Fixed-Len-2500/900 在 C=32 时，2 卡到 3 卡的 RTF 从 0.630 升到 0.732 `[B]` | 分别采集准入等待、交接耗时和各阶段批大小，再定位瓶颈 |
| **3** | **在 `OmniConnector` 插件里夹带选路逻辑或直接访问模型内部状态** | 破坏 `CONNECTOR-INV-001`（只传输、不路由）与多硬件可移植性，导致跨节点/异构芯片回退失败 `[A][B]` | Connector 严守 `put/get/cleanup/health` 窄契约；路由归 `Orchestrator`/`StagePool`，载荷语义归 `OmniRunnerDataPlane`/KV Manager |
| **4** | 看到 AR → DiT 就启用所有 KV 开关 | GLM-Image 传递视觉先验，HunyuanImage 的两种 KV 收发模式互斥 `[A]` | 先核对模型消费字段，选择一份完整 YAML，再检查版本与设备映射 |
| **5** | **全双工 / 实时会话开发忽略 Epoch/Turn Fence 与硬并发上限** | 并发双向 I/O 中旧轮次迟到音频帧混入新回复引发逻辑错乱，且长连接无限堆积直接打爆显存 `[B]` | 强制开启 Epoch/Turn Fence 丢弃过期分片，并针对负载分别配齐 hard caps（Full-Duplex）、LRU（World Models）或 idle timeout（Video/OpenPI） |

---

## 6. 本章小结与下章导航

本章补齐了 vLLM-Omni 从“单实例运行时”迈向“大规模多模态生产集群”的三块核心拼图：
- **扩展面**：StagePool 支持独立副本和有状态亲和路由。评估扩容时要比较相同工作负载，同时确认共享权重组的故障边界。
- **数据面**：先识别先验 ID、嵌入、码本或 KV 等载荷，再区分整包收发和原生分页导入。内存池、序列化与拓扑共同决定实际复制路径。
- **控制延伸面**：通过 Engine KV 与 Typed Session-State 分权、Epoch/Turn Fence 与三层协议栈承接全双工/世界模型/机器人闭环，并以 6 项窄控制面原语支撑 VeRL-Omni 强化学习 Rollout。

[第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md)将拆解 Qwen3-Omni 的五档配置对照和第六项独立优化。对照 [第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)和[第 11 章](./11_Full-Duplex全双工交互式运行时.md)，可进一步比较不同放置下的通信与打断协议。

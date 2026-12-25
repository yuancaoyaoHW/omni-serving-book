# 第 03 章：vLLM-Omni 副本池、跨 Stage 传输与 Session 控制

> **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
> **核心主题**：`StagePool` 水平扩容与亲和均衡、融合 vs 解耦与瓶颈回迁实证、4 类强类型载荷、7 种 D2H2D `OmniConnector` 与直接 D2D 演进、跨范式 `AR → DiT` Paged KV 块表交接、Session 分权控制面与 VeRL-Omni RL 训推协同
> **版本与资料基线**：
> - `[Priority S]` 2026-10 官方技术报告：`arXiv:2610.09307v1`（§2.3–§2.6, §3.1–§3.3, §5.2–§5.3, Tables 6–8, Figs. 4–7）
> - `[Priority S]` 2026-12 最新官方模块与特性文档：`design/module/{stage_runtime,omni_connector,entrypoints}/`、`design/feature/disaggregated_inference/`
> - `[Priority S]` 上游 `main` 核心源码：`vllm_omni/engine/stage_pool.py`、`vllm_omni/distributed/omni_coordinator/load_balancer.py`、`vllm_omni/distributed/omni_connectors/`、`vllm_omni/protocol/{realtime,duplex}/`
>
> **证据分级约定**：`[A]` 官方源码/配置 · `[B]` 官方论文/报告/设计文档 · `[C]` Nightly CI 基准口径 · `[D]` 严格数学/工程推导 · `[U]` 未公开/演进中/路线图特性

---

> **系统定位锚（Macro ↔ Micro）**
> - **全栈坐标与上下游**：`L2 · vLLM-Omni 扩展面、数据面与会话控制` · 上游 [02 演进与 Stage Graph 范式](./02_vLLM-Omni演进与Stage_Graph范式.md) → **本章** → 下游 [04 Qwen3-Omni 六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md) · [05 Diffusion Runtime 与 Continuous Batching](./05_Diffusion_Runtime与Continuous_Batching.md) · [10 SGLang-Omni 四层零拷贝通信平面](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 全双工运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 双框架十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)
> - **解决的核心工程问题**：如何做到**只扩瓶颈 Stage 而不浪费显存**？如何让大张量与 Paged KV **绕开 Orchestrator 直连流转**？如何在同一运行时内承载**长生命周期双向交互与 RL 训推切换**？
> - **反事实雪崩（缺省/写坏后果）**：忽视融合收益盲目把轻型 TTS 拆成双卡，吞吐反跌 **`1.24×–2.61×`** `[B]`；单边倍增 Talker 却卡死单卡 Thinker，在 $C=32$ 时 RTF 反从 `0.630` 恶化至 `0.732` `[B][C]`；省略 Epoch/Turn Fence 将在并发双向全双工会话中让旧轮次迟到音频污染新回复 `[B]`。

---

## 1. 本章技术目标

在 [第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md) 中，我们把单个请求沿逻辑 Stage Graph 跑通了。但当业务真正进入高并发在线生产，三个远比“跑通”更棘手的系统工程难题会迎面扑来：

1. **吞吐扩容难题**：一条流水线里 Thinker 占 30B 显存但解码步数少，Talker 只有 3B 但要跑五百多步。如果把整条流水线整体复制一份，昂贵的 Thinker 显存直接翻倍；如果只给 Talker 加副本，流式请求又该怎么保持亲和路由？什么时候干脆不该拆 Stage 而应该合在一张卡上？
2. **数据面搬运难题**：跨 Stage 传递的不只是几个字符串，而是几百 MB 的 Hidden States、离散 RVQ Codec 块、DiT Latents，甚至是上百层 Transformer 的 **Paged KV Cache Block Table**。怎么保证它们绝不挤爆 Orchestrator 进程？为什么 vLLM-Omni 当前全系连接器仍是 D2H2D？跨范式 `AR → DiT` 怎么避免把上下文退化为纯文本再重编码？
3. **长会话与训推协同难题**：全双工语音对话、世界模型长时滚动推演、机器人高频控制环以及强化学习（RL）Rollout，生命周期全部超越单次 `generate()`。如何不另起第二套引擎就能安全管理显存配额、轮次隔离与权重热更新？

读完本章，你将彻底掌握 vLLM-Omni 的 **水平副本池（`StagePool`）**、**跨 Stage 数据面与 `AR → DiT` Paged KV**、**Session-Oriented Control** 以及 **VeRL-Omni RL Rollout** 四大生产级子系统。

---

## 1.5 Infra 工程师 60 秒速查卡（Architecture Cheat Sheet）

> [!NOTE]
> 以下为线上容量规划、连接器选型、跨范式 KV 排障与会话治理的高频硬约束，均经 `[A]` 源码与 `[B]` 官方报告核验。

### 四大核心机制硬约束

1. **`StagePool` 隔离与路由四级序**：一个逻辑 Stage 对应唯一一个 `StagePool`，**池内各 `EngineCore` 副本间无共享集合通信世界（no shared collective world）**；TP/DP/PP/EP 均封装在单副本内；Ray 退居单副本正交启动器，跨机成员由可选 **`Omni DP Coordinator`** 维护 `[A][B]`。路由严格遵守四级优先级：
   $$\text{Session Sticky} \;\succ\; \text{Request Binding } (\texttt{\_affinity}) \;\succ\; \text{Inherited Affinity (CFG)} \;\succ\; \text{Load Balancing}$$
2. **`OmniConnectorBase` 窄契约（`CONNECTOR-INV-001~003`）**：仅暴露 **`put` / `get` / `cleanup` / `health`** 四个语义无关原语——**只传输、不路由**；当前 7 种后端全部工作在 **D2H2D** 模式，Direct D2D（NCCL/UCX/IPC）仍在演进路线图 `[B][U]`。
3. **跨范式 `AR → DiT` KV vs 单实例 AR–Diffusion KV**：前者由 **Omni KV Transfer Manager** 从独立 AR 阶段块表抽出 KV 经 Connector 注入目标 Diffusion 阶段的 `past_key_values`（可直落 Scheduler 托管的 **Diffusion Paged KV**，如 HunyuanImage-3.0）；后者是单模型实例内置的 runner-local vLLM block manager（如 DreamZero-DROID），两者职责严格正交 `[B]`。
4. **Session 状态显式分权**：注意力 Paged KV 留在 **Engine KV Pool**；非 KV 世界模型状态（latent rings、feature buffers）归 **Typed Session-State Layer**（字节计数 + Host Offload + `allocate/commit/view/reset/evict`），并由 **Epoch / Turn Fences** 阻断跨轮污染 `[B]`。

### 7 种 `OmniConnector` D2H2D 后端选型速查表 `[A][B]`

| 拓扑与硬件场景 | 推荐 Connector 实现类 | 传输底座与关键依赖 | 选型定位 |
| :--- | :--- | :--- | :--- |
| **单节点（默认）** | `SharedMemoryConnector` | OS `/dev/shm` + 控制面传递句柄 | 未显式配置边时的零配置默认回退 |
| **多节点 · 对象存储风格** | `MooncakeStoreConnector` | TCP，依赖 Mooncake Master + Metadata Server | 通用跨节点对象式暂存 |
| **多节点 · 高速 RDMA** | `MooncakeTransferEngineConnector` | 受管内存池 RDMA / TCP 直传 | **文档标注最快跨节点路径** |
| **多节点 · Mori RDMA** | `MoriTransferEngineConnector` | Mori IOEngine RDMA 直传 | 适配 Mori 网络栈集群 |
| **多节点 / Intel XPU** | `NixlConnector` | UCX 之上的 NIXL `READ` | **目前唯一覆盖 Intel XPU 的多节点后端** |
| **多节点 · Yuanrong** | `YuanrongConnector` | Yuanrong Datasystem + `etcd` | Yuanrong 数据系统集群 |
| **Ascend NPU P2P** | `YuanrongTransferEngineConnector` | 直连 Yuanrong TransferEngine（NPU IPv4 + `memory_pool_device: "npu"`） | 华为昇腾 NPU 跨卡/跨节点专用路径 |

---

## 2. `StagePool` 水平扩展：无共享通信世界、亲和路由与容量陷阱

### 2.1 为什么要区分“副本内并行”与“Stage 级水平副本”？

在单 Stage 内部，遇到显存放不下（如 30B Thinker 或 14B 视频 DiT）时，我们用 **TP / PP / EP / SP** 把一次前向计算切分到多张卡上——这些卡组成一个紧密耦合的集合通信组（NCCL / HCCL AllReduce / All-to-All），同生共死。

但在多阶段全模态流水线里，**吞吐瓶颈常常是一个显存很小、单卡完全放得下的高步数阶段**（例如 Qwen3-Omni 的 3B Talker 或 200M Code2Wav）。如果你对一个 3B 模型做 TP=2，不仅省不了多少算力，反而白白引入每层两次 AllReduce 延迟税！正确的解法是**水平复制两个完全独立的单卡实例**，让偶数请求跑副本 0、奇数请求跑副本 1。

vLLM-Omni 将这一抽象工程化为一等对象 **`StagePool`**（`vllm_omni/engine/stage_pool.py`）`[A][B]`（`2610.09307v1` §2.3 Fig. 4）：
- **一阶段一池，无共享集合通信世界**：每个逻辑 Stage 拥有且仅拥有一个 `StagePool`，池内管理若干独立 `EngineCore` 副本。**不同副本之间绝对没有共享的 NCCL/HCCL 集合通信世界（no shared collective world across the pool）**——TP、DP、PP、EP 全部收敛在单个 Replica 内部。因此一个副本宕机不会牵连池内其它健康副本，也无需全池重同步；
- **跨节点成员与 Ray 定位**：跨主机部署的远程 Worker 副本成员关系通过可选的 **`Omni DP Coordinator`**（与分布式 Hub）维护；**Ray 退居为单 Replica 内部的正交进程启动器**，不再充当 Stage 级水平扩展的替代品 `[B]`。

### 2.2 源码级四级亲和路由、本地启发式与分布式负载均衡

为什么 `StagePool` 不能简单做一个无状态 Round-Robin？因为在全模态服务里，**有状态路由（Stateful Affinity）是正确性底线**：`async_chunk` 的预热占位请求必须与后续增量块落到同一副本；多轮/全双工 Session 的 KV 历史驻留在固定副本；CFG（Classifier-Free Guidance）的伴随请求需要跟随父请求。

结合 `module/stage_runtime/`、`stage_pool.py` 与 `load_balancer.py` 源码核验，vLLM-Omni 执行严格的**四级路由优先级** `[A][B]`：

1. **优先级 1 · `Session Sticky`**：长连接多轮或全双工会话固定落入其绑定的唯一副本；
2. **优先级 2 · `Request Binding (_affinity)`（`STAGE-INV-100`）**：同一 `request_id` 的所有后续提交、增量更新与取消必须路由至已绑定逻辑副本，仅在该副本被标记失活（DOWN）时才触发重选；
3. **优先级 3 · `Inherited Affinity`**：伴随子请求（如 Diffusion CFG 正/负条件对）自动继承父请求的副本绑定；
4. **优先级 4 · 新请求负载均衡（区分本地与分布式两条路径）**：
   - **本地部署路径（`StagePool.select_replica_id`）**：无 Hub 时默认在存活可用副本间做 Round-Robin；但针对多阶段语音共置场景，源码内置了三项极其务实的启发式调度 `[A]`：
     - **双副本 Talker**：`_select_talker_replica` 在双副本间交替轮询均衡声学解码；
     - **共置 Code2Wav 动态分流**：当 Code2Wav 副副本与 Thinker/Talker 共享同一张 GPU 时，`select_code2wav_replica` / `_prefer_secondary_code2wav` 会综合实时在途与预热负载 `_replica_load()`、副卡上限 `_code2wav_secondary_limit` 以及主副权重 `_code2wav_primary_weight` 动态权衡分流，防止副卡把同卡上的 Thinker/Talker 显存或 SM 打爆；
     - **参考音频编码缓存亲和**：`select_reference_replica` 对参考音频计算 **`blake2b` 摘要**，将相同音色参考稳定引导到同一副本以提高前缀/参考特征缓存命中率，并在冷启动期兼顾均衡。
   - **分布式部署路径（`StagePool.pick` + `OmniCoordClientForHub` + `LoadBalancer`）**：向 Hub 查询 `UP` 且可服务副本列表（若瞬时无可用副本，则在 `DISPATCH_WAIT_TIMEOUT_S` 内有界等待重试），再委托 `vllm_omni/distributed/omni_coordinator/load_balancer.py` 中的三策略枚举 `LoadBalancingPolicy` 选点 `[A]`：
     - `RandomBalancer`：均匀随机选点；
     - `RoundRobinBalancer`：带 `threading.Lock` 保护的线程安全轮询；
     - `LeastQueueLengthBalancer`：挑选当前 `queue_length` 最小的副本（并列时随机打破平局），选中后立即写入 `request_id -> input_addr` 亲和映射。
- **故障驱逐与下线闭环**：本地进程崩溃抛出 `EngineDeadError` 时触发 `StagePool.evict_replica`；分布式副本下线时由 `MembershipController.handle_unregister` **先使地址失效并断开客户端连接，再触发清理回调**，防止飞行中的新请求打到正在退出的幽灵节点 `[A][B]`。

#### Worked Trace：`StagePool` 双模式选路与单副本故障局部降级演练

假设线上部署了一套 3-GPU Qwen3-Omni 服务（GPU 0 跑 1× Thinker，GPU 1 与 GPU 2 各部署 1× Talker + 1× Code2Wav），同时进入三条请求 `R_chat`（多轮会话）、`R_tts`（单轮语音）与 `R_dup`（新到的独立请求）`[A][B][D]`：

1. **正常路由与亲和锁定**：
   - `R_chat` 带有已绑定的 Session ID → 命中第 1 级 **`Session Sticky`**，直接锁定 GPU 1 上的 Talker 副本 0，不进入负载均衡器；
   - `R_tts` 在请求准入阶段已由 `_prewarm_async_chunk_stages` 预热至副本 1 并登记 `_affinity["R_tts"] = replica_1` → 后续流式更新与取消指令一律命中第 2 级 **`Request Binding`**，稳稳落入副本 1（遵守 `STAGE-INV-100`）；
   - `R_dup` 为未绑定新请求 → 落入第 4 级负载均衡：本地模式下 `_select_talker_replica` 按轮询选点，Code2Wav 侧调用 `select_code2wav_replica` 检查副卡实时 `_replica_load()` 与 `_code2wav_secondary_limit` 防止拥塞共置卡；若切至分布式集群，则由 `OmniCoordClientForHub` 拉取 `UP` 列表并交由 `LeastQueueLengthBalancer` 挑最小队列副本后写回亲和表。
2. **极端故障注入（GPU 2 上 Talker 副本 1 进程 OOM 崩溃）**：
   - **本地故障检测**：Talker 副本 1 抛出 `EngineDeadError` → `Orchestrator._handle_dead_replica` 立即调用 `StagePool.evict_replica(replica_1)` 将其移出活跃表；
   - **爆炸半径严格隔离**：此时 Stage 1 池内尚存健康的 GPU 1 副本 0，因此**仅绑定在副本 1 上的 `R_tts` 被精准标记失败并清理上游预留资源**；正在 GPU 1 上解码的 `R_chat` 毫发无损，随后新到达的 `R_dup` 也自动路由至健康副本 0，避免单卡抖动演变为全局雪崩（仅当最后一个存活副本也失活时，才令所有经过该 Stage 的请求整体失败）；
   - **分布式优雅缩容**：若是计划内下线节点，`MembershipController.handle_unregister` 严格按“先失效路由地址 → 断开客户端通道 → 执行清理回调”三步走，杜绝新请求在退场窗口误入 `[A][B]`。

### 2.3 两大颠覆直觉的扩容实证：何时该融合？何时触发瓶颈回迁？

掌握了 `StagePool` 机制之后，最危险的工程误区就是“手里拿着锤子，看什么都想拆卡加副本”。`2610.09307v1` 第 5 节给出两组极具含金量的对照实验，直接划定了多阶段部署的两条红线 `[B][C]`。

#### 实证教训 A：单卡融合完胜双卡解耦（Qwen3-TTS 1-GPU vs 2-GPU，Table 8）

在 NVIDIA H200、Seed-TTS English 数据集上，2026-10 报告对比了 Qwen3-TTS 的“默认 2-GPU 分离（Talker 与 Code2Wav 分卡）”与“1-GPU 融合优化（PR `#8259`，两者均为 MRv2）”，并同步给出同平台 CosyVoice3 与 Higgs Audio v3 的优化曲线 `[B]`：

| 模型 / 任务 | GPU 数 (默认 → 优化) | 并发 $C$ | TTFP 中位数 (ms)<br>默认 → 优化 | RTF 中位数<br>默认 → 优化 | 吞吐 (`audio s/s`)<br>默认 → 优化 | 核心收益倍数与 WER 核验 |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Qwen3-TTS Custom / default** | `2 → 1` | `1` / `8` / `16` / **`64`** | `21.5→15.3` / `26.6→20.3` / `29.7→21.8` / **`121.3→29.1`** | `0.085→0.064` / `0.095→0.068` / `0.108→0.073` / **`0.247→0.100`** | `11.9→15.6` / `81.1→111.6` / `138.0→199.9` / **`234.6→612.1`** | **少用一半 GPU**，全并发吞吐提 **`1.31×–2.61×`**（报告 §4.2.2 泛指常见区间 `1.2–2.2×`，Table 8 $C=64$ 最高达 `2.61×`；$C=1$ 区间总体横跨 `1.24×–2.61×`） |
| **Qwen3-TTS Base / clone** | `2 → 1` | `1` / `8` / `16` / **`64`** | `37.7→24.9` / `48.6→30.8` / `72.6→37.2` / **`552.8→220.9`** | `0.080→0.067` / `0.095→0.077` / `0.119→0.089` / **`0.347→0.198`** | `12.5→15.0` / `80.5→99.5` / `126.6→169.2` / **`170.4→282.1`** | 少用一半 GPU，吞吐提 **`1.20×–1.66×`**（注：冷启动未缓存参考音频时 $C=1$ TTFP 约 `131 ms`） |
| **Qwen3-TTS Custom / design** | `2 → 1` | `1` / `8` | `22.2→16.8` / `29.9→21.6` | `0.086→0.065` / `0.102→0.071` | `11.6→15.4` / `74.4→104.7` | 少用一半 GPU，吞吐提 **`1.33×–1.41×`** |
| **CosyVoice3 / clone** | `1 → 1` | **`64`** | `51145.9 → 1673.8` | `11.450 → 0.608` | `4.9 → 78.4` | Packed streaming（PRs `#8224, #8420`）跨请求批处理 Flow+HiFT，提 **`16.0×`**；WER `3.9% → 3.6%` |
| **Higgs Audio v3 / default** | `1 → 1` | **`64`** | `7208.8 → 148.2` | `1.879 → 0.175` | `29.1 → 311.0` | MRv2 H200 profile（PR `#8226`），提 **`10.7×`**；WER `5.3% → 4.9%` |

**深层启示**：当下游声码器足够轻量、整条流水线可以稳妥装进单张 80–141 GB GPU 时，**强行拆卡带来的跨进程调度与 D2H2D 传输税会彻底吞噬并行收益**。相反，用单卡融合把省下来的第二张卡做数据并行独立副本，整体集群单位卡吞吐直接放大 `2.5×–5.2×` `[D]`！这也完美印证了 [第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md) 的设计哲学——**逻辑上按 Stage 解耦，部署上由 `DeployConfig` 自由选择融合或拆离**（更多理论推导见 [第 08 章 SPG 拓扑第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md)）。

#### 实证教训 B：局部加副本触发 Amdahl 瓶颈回迁（Qwen3-Omni 3×H100 vs 2×H100，Tables 6–7）

另一个经典陷阱发生在重型三阶段流水线里。在 `2610.09307v1` 的 Nightly CI（NVIDIA H100, Fixed-Len-2500/900, `async_chunk` ON）测试中，团队将 Qwen3-Omni 从 2 卡（1×Thinker + 1×Talker/Code2Wav）扩容至 3 卡（**1×Thinker + 2×Talker/Code2Wav**），结果出现了极具启发性的反转 `[B][C]`：

| 并发 $C$ | 2×H100（Table 6, `async_chunk` ON）<br>TTFT / RTF | 3×H100（Table 7, `replica=2` 下游）<br>TTFT / TTFP / TPOT / RTF | 瓶颈定位与系统诊断 |
| :---: | :---: | :---: | :--- |
| **$C=8$** | `271.9 ms` / `0.236` | **`130.6 ms`** / `486.5 ms` / `8.0 ms` / **`0.190`** | 下游排队主导 → 扩 2× Talker/Code2Wav 立竿见影，TTFT 砍半、RTF 降 `19.5%` |
| **$C=16$** | — | `278.6 ms` / `954.2 ms` / `11.1 ms` / `0.396` | 整体线性爬坡 |
| **$C=24$** | — | `324.7 ms` / `1289.7 ms` / `16.2 ms` / `0.410` | 接近单卡 Thinker 拐点 |
| **$C=32$** | **`507.8 ms`** / **`0.630`** | **`911.6 ms`** / `2196.8 ms` / `20.7 ms` / **`0.732`** | **瓶颈回迁警告**：3 卡 RTF 反高于 2 卡！单卡 Thinker 准入与跨 Stage 交接成为新瓶颈 |

为什么多加了一张 H100，在 $C=32$ 下反而变慢了？因为 Fixed-Len-2500/900 拥有长达 2500 token 的重输入与 900 token 文本输出，单卡 Thinker 在 $C=32$ 下已经逼近计算与 KV 带宽上限，叠加多副本交接扇出与调度争用，**瓶颈已经从下游 Talker 迁移回上游 Thinker**。在多阶段流水线中，**盲目对单一 Stage 叠副本无法突破串联链路的最小吞吐环节**（我们将在 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 进一步对比 Seed-TTS 短句 vs 2500/900 长句为何扩容曲线不同）。

---

## 3. 跨 Stage 数据面：4 类强类型载荷、7 种 D2H2D 连接器与 `AR → DiT` Paged KV

当逻辑 Stage 被分布在不同进程、不同 GPU 甚至不同物理节点上，如何把大张量高效、确定性地交给下游？vLLM-Omni 实施了彻底的 **Control / Data Plane Split（控制/数据面分离）**，并进一步在数据面内部把**载荷语义管理（`OmniRunnerDataPlane` & 专用 KV Manager）**与**底层字节传输（`OmniConnectorBase`）**一分为二 `[A][B]`。

```arch:vllm-pool-ar2dit-kv
```

### 3.1 四类强类型载荷与两种交付模式

vLLM-Omni 不允许各 Stage 往消息队列里乱塞无契约的 Python dict，而是由 Stage Runners 与 Bridge Processors 将跨阶段产物规范为 **4 类强类型中间载荷（Typed Payloads）** `[B]`（`2610.09307v1` §2.4 Fig. 5）：

| 载荷类别 | 典型边与代表模型 | 载荷张量与必带元数据 | 消费端消费方式 |
| :--- | :--- | :--- | :--- |
| **1. Hidden States & Embeddings** | `Thinker → Talker`（Qwen3-Omni） | 选定层 hidden states、prompt embeddings、TTS special embeddings + 用于计算 Talker prompt 长度的 token-id 元数据 | 每解码步融合进 Talker 前向输入 |
| **2. Codec Codes** | `Talker → Code2Wav`（Qwen3-Omni, TTS） | 离散音频编解码矩阵（RVQ rows），以 `codes.audio` 键发布 + 块边界元数据（`left-context size` 与 `finished` 标志） | 声码器按块解码并裁剪左上下文拼装 PCM |
| **3. Paged KV Blocks** | `Prefill → Decode`（Omni PD）、`AR → DiT`（GLM-Image, HunyuanImage-3.0） | 直接从 vLLM 分页块表提取的 Key/Value 注意力缓存块（注意：**是注意力 KV 块而非隐藏层激活**） | 注入 Decode KV 或目标 Diffusion Paged KV |
| **4. Latents & Multimodal Tensors** | `DiT → VAE`、Diffusion / World Model 边 | DiT/VAE 潜变量张量与相关伴随张量（既非 AR 激活也非 KV 块） | VAE 解码或跨步条件化输入 |

在交付节奏上，系统按边支持两种模式 `[A][B]`：
- **`async_chunk`（增量块流式）**：上游一产出一批 tokens 或 codec frames，即由 `OmniRunnerDataPlane` 按 `{external_req_id}_{stage_id}_{chunk_id}` 键写入连接器，下游已预热至 `WAITING_FOR_CHUNK` 并持续消费，Orchestrator 抑制逐块控制面转发。针对 TTS 场景，vLLM-Omni 还引入了 **Adaptive Chunk Ramp（自适应块斜坡）**，结合下游声码器缓冲区水位动态调节 chunk 大小（例如 Qwen3-Omni 最新主干演进出 `codec_chunk_ramp: [1, 2, 4, 8, 16, 25]`），兼顾极低首包 TTFP 与长句零音频欠载（underrun）`[A][B]`。
- **`full-payload`（整段屏障交接）**：上游累积至 Stage 完成时一次性发布，下游在调度门控后等待载荷就绪。在 `full-payload` 模式下，`OmniRunnerDataPlane` 依据调度器给出的终态信号与 `discarded_req_ids` 精确管理落盘与回收，并在发生抢占续跑时自动执行 **token 边界去重合并**，避免重复拼接中间激活 `[A][B]`。

### 3.2 `OmniConnectorBase` 窄契约：为什么当前全是 D2H2D？Direct D2D 路线图在哪？

`OmniConnectorBase`（`vllm_omni/distributed/omni_connectors/`）刻意设计为极简的**纯传输契约**，仅暴露 4 个接口：`put(from_stage, to_stage, put_key, data) -> (success, size, metadata)`、`get(from_stage, to_stage, get_key, metadata=None) -> (obj, size)`、`cleanup` 与 `health`，恪守三条硬不变量 `[A][B]`：
- `CONNECTOR-INV-001`：**只传输、不路由**——严禁在 Connector 中决策下一跳逻辑 Stage 或夹带模型执行策略；
- `CONNECTOR-INV-002`：生产端与消费端对张量身份、形状、dtype、设备放置与完成语义严格一致；
- `CONNECTOR-INV-003`：正常完成、取消、异常与关停时确定性回收共享内存段与远端句柄，防止孤儿数据泄漏。

同时，**每条逻辑边可以异构组合不同的 Connector 后端**——例如单机内 `Thinker → Talker` 走 `SharedMemoryConnector` 传 hidden-state chunks，而跨节点的 `Prefill → Decode` 或 `AR → Remote DiT` 走 `MooncakeTransferEngineConnector`（RDMA）传打包 KV 块，并可配合预取（prefetch）掩盖注入延迟 `[B]`。

**与上游 vLLM 分布式传输原语的定位区分**：上游 vLLM 原生内置三类专有通信原语——`kv_transfer`（专管 PD 分离 KV Cache）、`ec_transfer`（专管视觉 Encoder Embedding）与 `device_communicators`（专管集合通信 NCCL/SHM）。vLLM-Omni 没有推翻它们，而是用 `OmniConnectorBase` 在其之上抽象出**任意 DAG 边、任意多模态载荷统一的 `put/get` 泛化层**，既可按边热插拔 7 种后端，也能在底层封装 vLLM 原生 KV 传输路径 `[A][B]`。此外，在 `full-payload` 交接下，`OmniRunnerDataPlane` 结合调度器终态信号与 `discarded_req_ids` 精准控制落盘、放弃与抢占续跑时的 **token 边界去重合并**，防止上游被抢占重算后向下游重复投递同一段前缀激活 `[A][B]`。

> [!IMPORTANT]
> **深度追问：为什么 vLLM-Omni 目前全部 7 种 Connector 均工作在 D2H2D（Device → Host → Device）模式？直接 D2D 难在哪？** `[B][D][U]`
>
> 1. **为什么现在是 D2H2D？**
>    - **多硬件平台可移植不变量**：vLLM-Omni 同时覆盖 CUDA、ROCm、MUSA、Ascend NPU 与 Intel XPU 五大生态，且支持异构硬件混布不同 Stage（如某节点 NPU 跑 AR、另一节点 GPU 跑 DiT）。统一落到 Host 共享内存或受管 Host 内存池再由 RDMA/SHM 搬运，能让上层控制面、序列化格式与 7 种后端共享同一套 `put/get` 语义；
>    - **与独立异步生命周期解耦**：Producer 完成 D2H 写入 SHM / Mooncake 缓冲区后即可立刻释放自身 GPU 显存进入下一解码步，无需与尚未调度到该请求的 Consumer GPU 保持显存同步锁定（避免 GPU 显存死锁或 UAF 悬垂指针，对比 [第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) SGLang-Omni 为实现同机 Direct/Pooled CUDA IPC 所必须专门设计的 64 KiB 槽位分配器与 `stranded_slots` 延迟回收机制）。
> 2. **D2H2D 的真实代价与直接 D2D 路线图 `[U]`**：
>    - 2026-02 Table 1 实测显示，对于 Qwen2.5-Omni 常规中小型载荷，SHM 耗时 `5.49 ms`（Thinker2Talker）/ `0.53 ms`（Talker2Vocoder），Mooncake 耗时 `8.28 ms` / `3.34 ms`，在数十秒端到端推理中占比可控 `[B]`；
>    - 但在**超高并发逐 token 流式交接**或**百兆级 `AR → DiT` 长序列 KV 块搬运**场景下，PCIe D2H + Host 内存拷贝 + H2D 的双倍带宽税与 CPU 调度开销会显著抬升尾延迟。官方 `feature/disaggregated_inference/` 文档明确将 **基于 NCCL / UCX / IPC 的直接 D2D（Device-to-Device）Connector** 列为下一步演进路线图 `[B][U]`。

### 3.3 专有 KV 传输双路径：Omni PD 分离与跨范式 `AR → DiT` Paged KV

虽然 KV Blocks 的字节搬运复用底层 `OmniConnector`，但其**提取、寻址与注入绝不混入普通 hidden-state/codec 通道**，而是由专用的 **Omni KV Transfer Manager** 驱动两条高阶路径 `[B]`（`2610.09307v1` §2.4）：

1. **路径一 · Omni Prefill–Decode（PD）分离**：
   把相邻两个 AR Stage 标记为 producer/consumer 并绑定 KV 连接器（如 `MooncakeTransferEngineConnector`）。与纯文本 PD 分离的关键差异在于：`OrchestratorRequestState` 不仅向 Decode 阶段的采样参数注入 **remote bootstrap 与 request identifiers**，还会**保留必须跨越交接的多模态伴随输出（multimodal side outputs）**，确保 Decode 端接续生成时不丢失音视频多模态上下文，无需绕回客户端 API 重构请求。此外，AR Stage 内部前缀缓存命中（block hit）时，亦支持**可选复用缓存的 hidden states 与多模态伴随张量** `[B]`。
2. **路径二 · 跨范式 `AR → DiT` Paged KV Transfer**：
   在多模态理解+图像生成混合模型（如 **HunyuanImage-3.0**、**GLM-Image**）中，如果 AR Stage 做完多模态推理后，只把一段“改写后的文本提示词”交给 DiT，那么 AR 辛苦编码的高维细粒度视觉/语义上下文就会在文本瓶颈中严重失真，且 DiT 还得再跑一遍重型 Text Encoder！
   vLLM-Omni 通过 **跨范式 `AR → DiT` Paged KV Transfer** 彻底打通了两个异构计算范式的注意力记忆——直接把 AR Stage 的分页注意力键值块搬进 Diffusion Stage 的注意力池中。

#### Worked Trace：一条 HunyuanImage-3.0 请求的 `AR → DiT` Paged KV 块表交接全链路

下面我们逐步追踪一条开启跨范式 `AR → DiT` Paged KV（且目标端启用 Scheduler 托管 **Diffusion Paged KV**）的 HunyuanImage-3.0 请求如何完成零信息损失交接 `[B][D]`：

```mermaid
sequenceDiagram
    autonumber
    participant Orch as Orchestrator (Control Plane)
    participant AR as Stage 0: AR Engine (Hunyuan-A13B)
    participant KVM as Omni KV Transfer Manager
    participant Conn as OmniConnector (SHM / Mooncake RDMA)
    participant DiTSched as Stage 1: Diffusion Scheduler
    participant DiTRun as Stage 1: Diffusion Runner (DiT)

    Orch->>AR: Submit Stage-0 multimodal AR reasoning request
    AR->>AR: Causal Prefill + Reasoning -> populate vLLM Paged Block Table
    AR->>KVM: Stage-0 complete, pass block_table & seq_len
    KVM->>KVM: Gather K/V blocks directly from AR paged block table
    KVM->>Conn: put(from=0, to=1, key=kv_key, payload=PagedKVBlocks)
    Conn-->>KVM: Return lightweight connector metadata (SHM handle / RDMA addr)
    KVM-->>Orch: Emit Stage-0 completion + KV connector metadata (NO bulk bytes)
    Orch->>DiTSched: Forward Stage-1 request with KV metadata
    DiTSched->>DiTSched: Reserve target Diffusion Paged KV physical blocks
    DiTSched->>DiTRun: Dispatch DiffusionSchedulerOutput (with diffusion_kv_metadata)
    DiTRun->>Conn: get(from=0, to=1, key=kv_key, metadata) [optional prefetch]
    Conn-->>DiTRun: Stream Paged KV blocks into reserved target paged blocks
    DiTRun->>DiTRun: Bind as past_key_values -> execute DiT denoising steps
    DiTRun->>Conn: cleanup(kv_key) -> deterministically reclaim SHM / remote pool
```

**四个关键工程细节值得反复咀嚼**：
1. **为什么不用“黑盒连续内存转储（opaque contiguous dump）”？**
   早期跨框架传 KV 往往把块表拼成一大块连续 tensor 扔给下游，下游 DiT 只能在模型私有属性里挂一个临时大缓冲区，结果既无法和 Diffusion Continuous Batching 共享显存池，又极易在多请求并发时造成显存碎片与 OOM。启用 Scheduler 托管的 **Diffusion Paged KV** 后（`DiffusionSchedulerOutput.diffusion_kv_metadata`），KV 块被直接纳入目标侧分页块管理器统一调度与回收 `[A][B]`。
2. **与单实例 `AR–Diffusion Backend` 的清晰边界**：
   不要把这里的跨 Stage `AR → DiT` KV 传输与世界模型（如 DreamZero-DROID）的 `AR–Diffusion Backend` 混淆——后者是在**同一个引擎进程、同一个模型实例内部**用 runner-local vLLM block manager 跨分块 rollout 持久化会话级 KV，完全不走 `OmniConnector` `[B]`。
3. **控制面零字节税**：
   Orchestrator 在第 7–8 步传递的只是几十字节的 `connector metadata`，绝不碰动辄数百 MB 的 K/V 张量本体。
4. **成熟度透明标注 `[U]`**：
   2026-10 报告 §2.4 与 §7 明确指出，目标端 **Diffusion Paged KV** 与 cache-aware admission 在各模型族间的覆盖率仍在持续演进中，目前以 HunyuanImage-3.0 等代表模型先行落地，尚未覆盖全部混合扩散模型线 `[B][U]`。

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
    subgraph Proto["Realtime / Duplex Protocol Layer (vllm_omni/protocol/)"]
        T1["Tier 1: OpenAI Realtime Baseline\n(30 Server Events / 10 Client Commands)"]
        T2["Tier 2: Extension Subclasses"]
        T3["Tier 3: vLLM-Omni Extensions & Error Codes\n(ENTRY-INV-002: Zero Reverse Deps)"]
        T1 --> T2 --> T3
    end

    subgraph SessCtrl["Session-Oriented Control Extension (on Orchestrator)"]
        LIFE["1. Session Lifecycle\nFull-Duplex: open / update(append) / signal / close\nVideo & OpenPI: start / interaction(infer) / stop(reset)"]
        ADMIT["2. Admission & Eviction\nHard Session Caps (Realtime GPU Budget)\nLRU Eviction (World Models)\nIdle Leases & Timeouts (Video / OpenPI)"]
        FENCE["3. Epoch & Turn Fences\nFence metadata tags each turn;\ndrop stale chunks from superseded turns"]
        IO["4. Concurrent Bidirectional I/O\nReuses streaming_update & mid-gen hooks\n(Listen-while-speak / Ingest-while-denoise)"]
    end

    subgraph StateSplit["Deliberate State Ownership Split"]
        KV["Engine KV Pool\nAttention Paged KV\n(AR & AR-Diffusion block pools;\ntightly coupled to attention kernels)"]
        TS["Typed Session-State Layer\nNon-KV World-Model State\n(latent rings, feature buffers;\nbyte accounting + host offload;\nallocate / commit / view / reset / evict)"]
    end

    Proto --> SessCtrl
    SessCtrl --> KV
    SessCtrl --> TS
```

这套 Session 控制面由四大工程支柱构成 `[A][B]`：

1. **三层 Realtime/Duplex 线协议编解码（`vllm_omni/protocol/{realtime,duplex}/`）**：
   面向 WebSocket `/v1/realtime?duplex=1` 与 `/v1/duplex` 构建纯净协议层——Tier 1 完整对齐 OpenAI Realtime 协议的 **30 个服务端事件与 10 个客户端命令**；Tier 2 提供协议扩展子类；Tier 3 封装 vLLM-Omni 专属全双工扩展与错误码。且受 **`ENTRY-INV-002`** 严格保护：`vllm_omni/protocol/**` 严禁反向导入 `engine / entrypoints / model_executor / worker / clients`，保证协议包可独立测试与复用 `[A][B]`。OpenPI 机器人控制面则采用二进制 **msgpack WebSocket**（`ServingRealtimeRobotOpenPI`），连接建立时通告 action horizon、keys 与分辨率，以单序列粘性亲和执行 `obs → actions` 闭环 `[B]`。
2. **有意识的状态所有权切分（Deliberate State Ownership Split）**：
   把会话状态一锅炖进黑盒字典，必然导致显存失控和算子低效。vLLM-Omni 划出一条极其清晰的分界线 `[B]`：
   - **注意力 Paged KV**（包括 AR 对话 KV 与 AR–Diffusion 会话级 KV）：全部保留在 **Engine KV Pool** 内，与块表分配及 FlashAttention / PagedAttention 算子紧耦合；
   - **非 KV 连续状态**（例如世界模型的 latent rings、滑窗特征缓冲 feature buffers）：交由 **Typed Session-State Layer** 统一托管，提供精确的**设备驻留字节统计（byte accounting）**、显存吃紧时的**主机内存卸载（host offload）**以及标准五原语 **`allocate` / `commit` / `view` / `reset` / `evict`**。
3. **Epoch / Turn Fences（代际与轮次栅栏）**：
   在全双工“边听边说”的并发双向 I/O 中，用户随时可能开启新一轮发言，而旧轮次的音频分片或控制信号可能仍在流水线通道中飞行。Session 层为每个轮次打上单调递增的 **Epoch / Turn Fence** 元数据——任何携带过期栅栏号的迟到分片在进入下游前被无条件丢弃，彻底杜绝跨轮次状态污染 `[B]`。
4. **分场景准入与显存回收治理**：
   - **Full-Duplex**：强制施加**硬并发会话上限（hard session caps）**，防止实时长连接耗尽 GPU 预算；
   - **World Models**：超出显存或会话上限时触发 **LRU 驱逐**回收非活跃世界状态；
   - **Video Realtime & OpenPI**：配置**空闲租约超时（idle timeouts）**与显式 `reset`，防止异常断连客户端长期锁死宝贵显存 `[B]`。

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
| **1** | **不测显存余量，把所有多阶段模型一律按“1 Stage = 1 GPU”拆卡部署** | Qwen3-TTS H200 Table 8 铁证：双卡分离比单卡融合多花一倍 GPU，吞吐反跌 **`1.24×–2.61×`**，TTFP 从 `29.1 ms` 暴涨至 `121.3 ms` `[B]` | 凡单卡能容纳且无需异构精度隔离的轻型多阶段流水线（尤其 TTS），优先通过 `DeployConfig` 启用单卡融合 + 多卡数据并行 |
| **2** | **高并发排队变慢后，盲目只给 Talker/Code2Wav 翻倍加副本而不看上游饱和度** | Qwen3-Omni 3×H100 Table 7 铁证：长句 2500/900 在 $C=32$ 时单卡 Thinker 率先饱和，下游 `replica=2` 反致 RTF 从 `0.630` 劣化至 `0.732` `[B][C]` | 扩容前先测各 Stage 独立队列深度与 TPOT 拐点，按端到端服务率比例配平上下游副本数 |
| **3** | **在 `OmniConnector` 插件里夹带选路逻辑或直接访问模型内部状态** | 破坏 `CONNECTOR-INV-001`（只传输、不路由）与多硬件可移植性，导致跨节点/异构芯片回退失败 `[A][B]` | Connector 严守 `put/get/cleanup/health` 窄契约；路由归 `Orchestrator`/`StagePool`，载荷语义归 `OmniRunnerDataPlane`/KV Manager |
| **4** | **把 `AR → DiT` 跨 Stage KV 传输与单实例 `AR–Diffusion Backend` 混为一谈** | 错误地为 DreamZero-DROID 强配跨 Stage Connector，或为分卡 HunyuanImage-3.0 遗漏 Omni KV Transfer Manager 配置 `[B]` | 单实例跨 rollout 状态走内置 runner-local vLLM block manager；跨物理 Stage 传递则显式配置 `AR → DiT` KV 边与目标 Diffusion Paged KV |
| **5** | **全双工 / 实时会话开发忽略 Epoch/Turn Fence 与硬并发上限** | 并发双向 I/O 中旧轮次迟到音频帧混入新回复引发逻辑错乱，且长连接无限堆积直接打爆显存 `[B]` | 强制开启 Epoch/Turn Fence 丢弃过期分片，并针对负载分别配齐 hard caps（Full-Duplex）、LRU（World Models）或 idle timeout（Video/OpenPI） |

---

## 6. 本章小结与下章导航

本章补齐了 vLLM-Omni 从“单实例运行时”迈向“大规模多模态生产集群”的三块核心拼图：
- **扩展面**：`StagePool` 以无共享集合通信世界的独立副本 + 四级亲和路由实现按需扩容，同时用实测划清“轻型模型优先单卡融合”与“重型流水线谨防上游 Amdahl 瓶颈回迁”两条部署红线；
- **数据面**：以 4 类强类型载荷与 7 种 D2H2D `OmniConnector` 实现控制/数据解耦，并用跨范式 `AR → DiT` Paged KV 打通自回归与扩散模型的注意力记忆（同时也如实直面了当前 D2H2D 带宽税与 Direct D2D 演进缺口）；
- **控制延伸面**：通过 Engine KV 与 Typed Session-State 分权、Epoch/Turn Fence 与三层协议栈承接全双工/世界模型/机器人闭环，并以 6 项窄控制面原语支撑 VeRL-Omni 强化学习 Rollout。

接下来，让我们把前两章学到的全部控制面、副本池、数据面与 MRv2 机制，全部投放到最经典、数据最详实的一只生产标本上——请进入 **[第 04 章：Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md)**，亲手复盘一套三阶段全模态流水线是如何通过六层正交优化实现 **5.4× 吞吐跃升**与 **89.3% TTFP 暴降**的！如果你想横向对比 SGLang-Omni 如何用四层零拷贝通信（Direct/Pooled CUDA IPC）和全双工打断协议解决同一组挑战，可同时对照阅读 **[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)** 与 **[第 11 章](./11_Full-Duplex全双工交互式运行时.md)**。

# 第 03 章：vLLM-Omni 副本池、跨 Stage 传输与 Session 控制

## 1. 为什么同一条语音请求不能每一帧都换一张卡？

接着[第 02 章的请求 R](./02_vLLM-Omni演进与Stage_Graph范式.md)。Thinker 还在生成文字，Talker 的副本 1 已经算出了第一帧。这时副本 0 空了，能让它直接接手第二帧吗？先看上一帧留下了什么，再看阶段池如何记录这些状态的位置。

```arch:vllm-pool-ar2dit-kv
```

### 1.1 跟着第一块数据读两条边

这里继续用 Qwen3-Omni-30B-A3B-Instruct、普通单轮输入和标准 CUDA 部署，假定没有工具调用、续传和推测解码。下文以 `R` 表示传输层解析出的外部请求标识。示例中的块号从零开始，省略传输后端可能增加的命名空间。

**第一条边，Thinker 给 Talker 的条件。** 在 [thinker2talker_async_chunk](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L788-L847) 中，只有提示词的首块可能先留在 `request_payload[R]`。Talker 的输入末尾还需要首个生成词的嵌入。如果采样步骤已经给出该嵌入，就直接拼入，否则先等下一步。这样 Talker 不会拿着缺少首词的输入启动。`[A]`

打开发送端的 [_merge_talker_prefill_rows](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L90-L109) 和接收端的 [_get_talker_user_parts](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1888-L1912)，看同一个位置如何写、如何读。

| 用户输入中的位置 | Thinker 保留的行 | Talker 为什么要区分 |
| :--- | :--- | :--- |
| 文本词元 | 词嵌入 | 通过 `text_projection` 映射到 Talker 的文本空间 |
| 视频等多模态占位 | 指定层的隐藏状态 | 占位符 ID 只能标出位置，`hidden_projection` 需要该位置的内容表示 |

因此，普通首块 `R_0_0` 的 [embed.prefill](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L848-L858) 能按行合并两类数据，只传一份主矩阵，并保留 `ids` 和 `meta.prefill_holds_accept_hidden` 等信息。[接收端读这个标志](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1444-L1459)，避免额外索取第二份矩阵。后续普通解码块改传 [embed.decode](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L894-L931)。这项节省只对应合并的矩阵，整包还包括其他字段。`[A]`

**Talker 把一次计算的结果分成两路。** [talker_preprocess_decode](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1815-L1852) 取出上一步的 `last_talker_hidden` 和当前文字条件 `text_step`。[talker_mtp](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1382-L1394) 调用码本预测器，把码本嵌入之和加上 `text_step`，供自身解码使用，同时交出整帧离散码本。若把下一帧随意转给空闲副本，它只有传来的文字条件，缺失上一步的本地状态。仅重放第 0 组码本 ID 也无法恢复完整输入，所以 [Talker 明确禁止抢占后按令牌重算](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L79-L90)。`[A]`

### 1.2 第二条边，为什么 29 帧只增加 25 帧声音？

在标准 CUDA 配置里，[通用参数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L20-L35)规定首块 4 帧、稳态 25 帧、最多 25 帧左上下文。[CUDA 覆盖](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L117-L135)清空了通用斜坡，关闭 Talker 直接输出首帧，并配置 64 个解码状态槽。用 [固定窗口算法](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L1099-L1104)和 [talker2code2wav_async_chunk](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L1215-L1251) 手算一段有 34 个有效帧的回复。以下假设第 34 帧处结束。`[A][D]`

| 传输键 | 本次带上的历史帧 | 本次新增帧 | `left_context_size` | `codes.audio` 中的帧数 |
| :--- | :--- | :--- | :---: | :---: |
| `R_1_0` | 无 | 1–4 | 0 | 4 |
| `R_1_1` | 1–4 | 5–29 | 4 | 29 |
| `R_1_2` | 5–29 | 30–34 | 25 | 30 |

发送方把帧按码本优先顺序展平，另附左上下文长度、块序号和结束标志。上表累计携带 63 帧，只有 34 帧属于新增内容。左上下文帮助解码器衔接块边界。如果把三个窗口的完整波形直接拼接，前面的声音会重复。`[D]`

Code2Wav [根据请求标识、序号和状态选择路径](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L938-L969)。[连续命中状态槽时](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/codec_stream.py#L178-L236)，用 `frames = length - left` 取得新增帧数，只把新增部分复制到图输入。状态槽失配或不可用时，可退回整窗解码，再[按左上下文、上采样倍数和边缘样本裁剪](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni_code2wav.py#L642-L657)。传输多少帧、实际解码多少帧、最终输出多少采样点应分别统计。`[A]`

**谁保证两个“第 0 块”不会混在一起？** [发送端排队逻辑](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/model_runner/omni_connector_payload_transport.py#L1933-L1979)用外部请求 ID、源阶段号、该生产者的块号组成键。所以 `R_0_0` 装语音条件，`R_1_0` 装离散码本。若适配器返回 `None`，[传输层](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/model_runner/omni_connector_payload_transport.py#L2033-L2072)还要检查请求是否结束。中途没凑足帧就继续等，终止时没有新数据也能发结束标志。否则恰好凑满最后一块的请求可能一直等下一个块。`[A]`

<details class="ch02-note">
<summary>本章版本基线、系统坐标与 60 秒架构/7 种连接器速查卡</summary>

- **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
- **版本与资料基线**：`arXiv:2610.09307v1`（§2.3–§2.6, §3.1–§3.3, §5.2–§5.3, Tables 6–8, Figs. 4–7）；2026-12 最新文档 `design/module/{stage_runtime,omni_connector,entrypoints}/`、`design/feature/disaggregated_inference/`；上游源码 `stage_pool.py`、`load_balancer.py`、`omni_connectors/`、`protocol/{realtime,duplex}/`。
- **证据分级约定**：`[A]` 官方源码/配置 · `[B]` 官方论文/报告/设计文档 · `[C]` Nightly CI 基准口径 · `[D]` 严格数学/工程推导 · `[U]` 未公开/演进中/路线图特性。
- **全栈坐标**：`L2 · vLLM-Omni 扩展面、数据面与会话控制` · 上游 [02 Stage Graph 范式](./02_vLLM-Omni演进与Stage_Graph范式.md) → **本章** → 下游 [04 Qwen3-Omni 六层优化](./04_Qwen3-Omni多阶段推理六层优化复盘.md) · [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) · [10 SGLang-Omni 放置感知通信](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [11 Full-Duplex 运行时](./11_Full-Duplex全双工交互式运行时.md) · [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **阅读边界**：第 2 节把观测到的曲线和瓶颈假设分开讨论。第 3 节对照两份 HunyuanImage YAML。第 4 节解释长期会话怎样防止迟到音频污染新回复。

**四大核心机制硬约束**

1. **`StagePool` 隔离与路由四级序**：一个逻辑 Stage 对应唯一一个 `StagePool`，**池内各 `EngineCore` 副本间无共享集合通信世界（no shared collective world）**；TP/DP/PP/EP 均封装在单副本内；Ray 退居单副本正交启动器，跨机成员由可选 **`Omni DP Coordinator`** 维护 `[A][B]`。未显式指定副本时，普通选路按以下顺序检查适用条件：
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

### 2.2 StagePool 什么时候能重新选路？

假设部署了两个 Talker，`R` 已提交给副本 1。随后新请求 `S` 到来，`R` 的客户端又断开连接。先看三个动作分别读取了哪张表。这里的“请求更新”是前端或编排器的追加提交，阶段间的每个码本块仍由第 1 节的传输机制交付。

1. **新请求 S 可以择优选路。** [本地 select_replica_id](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1230-L1274) 在有相应参数时先查会话持有者、已有请求绑定和父请求。均未命中才从存活且可用的副本中选，并写入 `_request_bindings[S]`。[分布式 pick](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L581-L645) 以 `_affinity[S]` 记录输入地址，还会核对 Hub 所见的可服务副本。双 Talker [交替选路有开关和副本集合限制](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1148-L1165)，其余情况可交给配置的负载均衡器。`[A]`
2. **已准入的 R 需要找到原副本。** [submit_update](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1876-L1906) 未显式指定目标时先查原绑定。某些路径有更强的限制。若多模态缓存键已指向特定副本而提交时副本变了，[submit_initial 会拒绝](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1786-L1804)。因为前端按缓存命中省略的媒体数据，新副本可能从未收到。`[A]`
3. **取消 R 也要先查绑定。** [abort_requests](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L2248-L2295) 按副本分组，在支持收集前缀的 AR 路径上先以 `commit_state=False` 取得已生成内容和引擎内部 ID，再向仍在线的目标发中止，之后提交输出处理器的清理。若先删 `_request_bindings[R]`，取消操作就可能找不到还在生成语音的副本。`[A]`

**还有一个容易漏掉的失败窗口。** [提交代码](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1823-L1864) 先在输出处理器登记，再调用客户端的 `add_request_async`。发送方收到异常时，引擎有可能已经接单。此时先尝试中止，成功才撤销登记和绑定。中止也失败就保留清理所需的信息，供上层重试。正常结束和取消最终都会通过[编排器的清理路径](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2457-L2475)释放资源。`[A]`

**副本 1 宕机时能让 0 接着说吗？** [Orchestrator 的故障分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L2136-L2180)在独立权重模式下摘除副本 1。若 0 仍存活，新请求可以交给它，原来绑定到 1 的在途请求则会失败。若本阶段已无存活副本，已提交至该阶段的请求都会受影响。共享权重模式另有一条终止整个共享组的分支。`[A]`

**会话历史丢失时的另一种保护。** 在 [Diffusion 会话续传](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/stage_pool.py#L1740-L1761)中，若 `session_chunk_base_of(params) > 0`、没有存活的会话持有者且调用方没有请求重置，系统会抛出 `StageUnavailableError`。把这种续传当新请求处理，会让当前帧突然失去前文。这个检查针对有状态的扩散会话。`[A]`

### 2.3 副本越多越好吗？对比两组部署实验

[技术报告表 6](https://arxiv.org/html/2610.09307v1#S5.T6)、[表 7](https://arxiv.org/html/2610.09307v1#S5.T7)和[表 8](https://arxiv.org/html/2610.09307v1#S5.T8)使用的模型与工作负载不同。第一组对比完整部署方案，第二组检查下游复制后的性能走势。`[B]`

#### Qwen3-TTS 在什么负载下单卡融合更快？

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
| **1. Hidden States & Embeddings** | `Thinker → Talker`（Qwen3-Omni） | 普通单轮分块首包按行合并隐藏状态和词嵌入，另带 ID 与 TTS 特殊嵌入。后续块可传 `embed.decode` | 按位置选择投影，再构造当前步的输入 |
| **2. Codec Codes** | `Talker → Code2Wav`（Qwen3-Omni, TTS） | 离散音频编解码矩阵（RVQ rows），以 `codes.audio` 键发布 + 块边界元数据（`left-context size` 与 `finished` 标志） | 连续状态槽可只解新增帧，整窗路径需裁剪左上下文 |
| **3. KV 状态** | Prefill → Decode，HunyuanImage 的 AR → DiT | 依据源端块表提取 KV 或按原生连接器契约传输 | 按配置由载荷接收器注入，或由调度器管理目标页 |
| **4. Latents & Multimodal Tensors** | `DiT → VAE`、Diffusion / World Model 边 | DiT/VAE 潜变量张量与相关伴随张量（既非 AR 激活也非 KV 块） | VAE 解码或跨步条件化输入 |

在交付节奏上，系统按边支持两种模式 `[A][B]`：
- **`async_chunk`（增量块流式）**。下游可在完整结果产生前消费分块，边上明确块序号和结束标识。Qwen3-Omni 的[固定帧数斜坡](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L1174-L1193)依次调整窗口。标准 CUDA 覆盖将 [ramp 设为 null](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L117-L124)，恢复 4 帧首块。[H200 专用配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe_h200.yaml#L35-L39)可用 `[1,2,4,8,16,25]`。按反馈改变块长的 [AdaptiveChunkController](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_tts.py#L343-L367)属于 Qwen3-TTS 的另一条实现。`[A]`
- **`full-payload`（整段屏障交接）**：上游累积至 Stage 完成时一次性发布，下游在调度门控后等待载荷就绪。在 `full-payload` 模式下，`OmniRunnerDataPlane` 依据调度器给出的终态信号与 `discarded_req_ids` 精确管理落盘与回收，并在发生抢占续跑时自动执行 **token 边界去重合并**，避免重复拼接中间激活 `[A][B]`。

**下游收到数据时，请求可能已经取消。** [接收轮询](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/model_runner/omni_connector_payload_transport.py#L1452-L1477)用上游编号、外部请求标识和期望块号构造取数参数。连接器返回后，[再次持锁检查接收请求是否还在](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/distributed/omni_connectors/model_runner/omni_connector_payload_transport.py#L1493-L1526)，仍有效才推进块号。这样就算 `get` 和取消发生交错，迟到的块也不会重新建立已撤销的交付状态。`[A]`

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
    participant S as DiT 调度器
    participant K as KV Connector
    participant P as 页管理器
    S->>K: 查询各序列可匹配的长度
    K-->>S: 全部已知才继续
    S->>P: reserve_request 预留目标页
    P-->>S: 页表与分配代次
    alt 复查时已不能调度
        S->>P: 页尚未注册，可直接撤回
    else 条件仍满足
        S->>K: commit_kv_load 注册目标页
        K-->>S: 返回传输 ID
        S->>K: 结束时询问 request_finished
        K-->>S: 报告能否释放
        S->>P: 确认可释放后才归还
    end
```

**为何查完一次还要再查？** [匹配长度尚未返回时](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L237-L252)，调度器延后请求，避免等待期间占住目标页。[完成预留再检查调度条件](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L253-L294)，若发现条件改变，连接器尚无写入权限，可以安全撤回。`commit_kv_load` 一旦登记，旧传输就可能仍在写这些页。此后遇到无法确认回滚的异常，代码选择保留已分配的页，避免新请求读到迟到的旧数据。`[A]`

[调度器预留页与登记传输](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L237-L286)时，需区分两个层次的字段。

1. [新请求记录](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L216-L239)上的 `scheduled_new_reqs[i].diffusion_kv_metadata` 描述该请求的分页状态。
2. [调度输出顶层](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/interface.py#L280-L304)的 `kv_connector_metadata` 用于本轮连接器操作。Worker 初始化 [ActiveKVConnector](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L841-L858)，执行时记录 [kv_computed_tokens 并构造分页注意力元数据](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L1182-L1201)。传输未结束时，[不能提前释放目标页](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L695-L707)。`[A]`

> [!IMPORTANT]
> [配置校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/data.py#L1622-L1647)禁止 `paged_scheduler` 配合旧式 `need_recv_cache`，也禁止原生传输与旧式收发同时启用。原生模式下，[Runner 的旧式 KV 接收管理器为 None](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/worker/diffusion_model_runner.py#L299-L302)。同名的 Mooncake 产品族既有通用载荷后端也有原生 KV 连接器，判断时先看 YAML 字段位置。`[A]`

**再算一次字节数。** 假设 2,048 个上下文 token 每个占 128 KiB，则单请求含 256 MiB 逻辑 KV。实际传输还取决于分片、页填充、已复用前缀和协议开销。按 [附录 Q8](./附录_全模态推理系统工程实战与推演手册.md) 的带宽假设可以估计理想耗时，不能替代两份部署各自的端到端测量。`[D]`

**同一实例的状态复用**另有实现。例如 AR–Diffusion 后端可在同一引擎内以本地块管理器持有跨分块的会话 KV，无需为每次 rollout 配跨 Stage 传输。见[技术报告 §2.3–2.5](https://arxiv.org/html/2610.09307v1#S2.SS3)。`[B]`

---

## 4. Session-Oriented Control 与 VeRL-Omni RL Rollout 协同

### 4.1 用户打断后，谁拦住上一轮的声音？

第 2 节的副本绑定能找到请求实际在哪儿执行。进入长连接后，即使副本、会话 ID 都不变，前一轮的声音也可能已经过期。假设模型正在回答时用户插话，服务决定取消旧回复并把当前代次 `epoch` 从 7 推到 8。下图只追踪触发代次切换的这一条路径。

```mermaid
flowchart TB
    A["会话进入第 8 代"] -->|用旧标识找回请求| B["旧轮请求 ID"]
    B -->|按绑定中止| C["阶段清理"]
    C -->|成功才释放，失败可重试| D["更新资源记录"]
    A -->|新代次作为接收条件| F{"输出检查"}
    E["输出与终止事件"] -->|携带 epoch| F
    F -->|7 已过期| G["丢弃迟到事件"]
    F -->|8 且其余检查通过| H["投递当前事件"]
```

**一边回收，一边过滤。** [prepare_cancel_fence](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/duplex/session/engine_session.py#L478-L496) 检查会话身份与代次前进，返回被取消请求的 ID。[signal_cancel_fence](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/duplex/session/model_channel.py#L895-L909) 只在中止成功后才释放捕获到的那批记录。等待清理期间，新一轮可能已经注册了新请求，因此不能清掉整个会话的资源表。`[A]`

[事件出口](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/duplex/session/emitter.py#L212-L242)分别检查模型输出和终止事件。在这个例子中，明确带有 `epoch=7` 的旧输出会被拒绝。若仅取消后端计算，网络或队列里还可能有上一轮的音频。若只过滤旧输出，后台又可能继续消耗资源。两条路径各自解决一个问题。已播放的声音无法由服务端撤回，下一轮历史如何校准还需看播放进度。`[A][D]`

[技术报告图 6](https://arxiv.org/html/2610.09307v1#S2.F6)将长期会话中的共同需求和模型专属状态分开。下面按协议、状态、轮次与资源治理四项说明。`[B]`

1. **三层 Realtime/Duplex 线协议编解码（`vllm_omni/protocol/{realtime,duplex}/`）**：
   面向 WebSocket `/v1/realtime?duplex=1` 与 `/v1/duplex` 构建纯净协议层——Tier 1 完整对齐 OpenAI Realtime 协议的 **30 个服务端事件与 10 个客户端命令**；Tier 2 提供协议扩展子类；Tier 3 封装 vLLM-Omni 专属全双工扩展与错误码。且受 **`ENTRY-INV-002`** 严格保护：`vllm_omni/protocol/` 严禁反向导入 `engine / entrypoints / model_executor / worker / clients`，保证协议包可独立测试与复用 `[A][B]`。OpenPI 机器人控制面则采用二进制 **msgpack WebSocket**（`ServingRealtimeRobotOpenPI`），连接建立时通告 action horizon、keys 与分辨率，以单序列粘性亲和执行 `obs → actions` 闭环 `[B]`。
2. **有意识的状态所有权切分（Deliberate State Ownership Split）**：
   把会话状态一锅炖进黑盒字典，必然导致显存失控和算子低效。vLLM-Omni 划出一条极其清晰的分界线 `[B]`：
   - **注意力 Paged KV**（包括 AR 对话 KV 与 AR–Diffusion 会话级 KV）：全部保留在 **Engine KV Pool** 内，与块表分配及 FlashAttention / PagedAttention 算子紧耦合；
   - **非 KV 连续状态**（例如世界模型的 latent rings、滑窗特征缓冲 feature buffers）：交由 **Typed Session-State Layer** 统一托管，提供精确的**设备驻留字节统计**（byte accounting）、显存吃紧时的**主机内存卸载**（host offload）以及标准五原语 **`allocate` / `commit` / `view` / `reset` / `evict`**。
3. **Epoch / Turn Fences（代际与轮次栅栏）**：
   轮次用于区分本次交互，取消时前进的代次用于淘汰过期输出。`turn_id` 和 `epoch` 在 [DuplexFence 校验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/duplex/session/engine_session.py#L478-L496)中分别参与比较。每次用户说话是否打断旧回复，取决于模型与交互策略。`[A]`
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

# 第 08 章：SPG 拓扑理论与部署决策第一性原理

## 1. 为什么“1 个模块拆成 1 个进程”反而更慢？

**部署前先量两件事。哪些模块每一步都得相互等待？哪些模块一直有活干，GPU 却经常空闲？** 前者适合尝试融合，后者值得比较单实例和同卡多副本。[SPG 拓扑原文](https://www.sglang.io/blog/spg-topology) `[B]`

在单卡 H200 上，Qwen3-TTS 1.7B Talker 从 `c=1` 到 `c=16` 的采样结果如下。[官方测量与实验条件](https://www.sglang.io/blog/spg-topology) `[B]`

| 并发度（Concurrency） | Decode Step 中位墙钟时间（Wall Time） | GPU 实际忙碌时间（GPU-Busy Time） | GPU 忙碌占比 | 每步 CUDA Kernel 发射数 |
| :---: | :---: | :---: | :---: | :---: |
| `c = 1` | `15.2 ms` | `6.4 ms` | `42.1%` `[D]` | — |
| `c = 16` | **`26.9 ms`** | **`7.2 ms`** | **`~27%`**（`7.2 / 26.9 = 26.8%`） | **`155` kernels/step** |

在 `c=16` 时，单步墙钟与 GPU-busy 之差为 19.7 ms，比 `c=1` 时的 8.8 ms 多 10.9 ms。这里的 27% 是该步内 GPU 忙碌时间的比例，与单个内核占用了多少 SM 是两种指标。结合提交次数和同步开销，作者将 Talker 归为 **Host-side Dispatch Bound（主机发射受限）**。若要把空隙分别归到 Python 调度、同步或后处理，还需要逐段时间线。`[B][D]`

**更反直觉的是拓扑与 CUDA Graph 的耦合实验。** 在 `c=16` 下为 Qwen3-TTS 的 **Vocoder** 开启 CUDA Graph，居然测出两种截然相反的结果 `[B]`：
- **Vocoder 与 Talker 共享同一进程（默认）**：两次独立运行吞吐分别提速 **`+7.0%`** 和 **`+9.7%`**，平均 chunk 间延迟降低 **`10.0%`** 和 **`9.4%`**；
- **把 Vocoder 拆进独立 OS 进程（`--vocoder.process vocoder`）**：对完全相同的模型与硬件开完全相同的 CUDA Graph，端到端收益瞬间变成**近似中性** `[B]`！

可能的解释是同进程时，Vocoder 发射内核占用了 Talker 所在的主机提交路径。拆到独立进程后，一部分开销可能与 Talker 重叠。应在相同拓扑上测开关的边际收益。`[D]`

**如何理解这几种部署手段？** 张量并行（TP）让多卡分担单个副本的一次计算。同卡复制让多个进程分别服务请求。若平台支持，CUDA MPS 可以让这些进程的内核并发执行。CUDA IPC 权重共享解决重复驻留的显存成本，需另过模型白名单。[部署约束与开关独立性](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/process_topology.md?plain=1#L127-L188) `[A]`

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒 SPG 速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [04 Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md) → **本章** → 下游 [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) · [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：先检查模块间的同步粒度、瓶颈资源与常驻状态规模，再用五元组描述分组、复制和放置。对可行方案分别验证语义、显存和吞吐。
- **反事实警示**：拆开逐拍反馈模块会引入额外交接。复制已饱和的主干可能增加争用。低 GPU-busy 值提示需要排查提交与等待，单凭这一指标无法预测 TP 或多副本的实际收益。`[D]`
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注（如 H200 18 模型基准中的匿名 `OSS 1/2/3` 竞品名与版本）。

| 维度 | 核心结论与一手锚定事实 | 证据 |
| :--- | :--- | :---: |
| **策略起点** | 逐拍反馈可先考虑融合，空闲时间多的阶段可尝试复制。选择仍受显存、尾延迟和实现限制。 | `[B][D]` |
| **三大可测特征** | ① **同步粒度**（边属性：One-shot / Bufferable stream / Per-step feedback）决定能否切边界；② **瓶颈资源**（模块属性：Host-dispatch vs Device bound）决定调度与能否同卡复制；③ **常驻状态规模**（权重 + KV + 激活 + 流缓冲）决定 VRAM 预算。 | `[B]` |
| **测量样本** | Qwen3-TTS 1.7B Talker（`c=1→16`）：中位步长 `15.2→26.9 ms`，GPU-busy 仅 `6.4→7.2 ms`；`c=16` 下每步 **`155` 个 kernel**，GPU 仅忙碌 **`~27%`**。Vocoder 开 CUDA Graph 在同进程提速 `+7.0% / +9.7%`，独立进程隔离后收益趋近**中性**。 | `[B]` |
| **形式化五元组** | $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$：SPG 原文的前馈 DAG $\mathcal{G}=(S,E)$、进程分组 $\pi$（`stages.<stage>.process`）、副本数 $r_\ell$（`processes.<group>.num_replicas`）、TP 数 $q_\ell$（`stages.<stage>.tp_size`）、设备放置 $\mu$（`gpu`/`replica_devices` + `gpu_memory_fraction`）。 | `[B][A]` |
| **同卡复制** | `replica_devices: [0, 0]` 表示两个副本放在同卡。MPS 和 IPC 共享分别控制并发与权重驻留。Qwen3-TTS、CosyVoice3 的官方复制基准不能用于推算 IPC 节省量。 | `[A][B]` |
| **H200 18 模型基准** | 单卡 H200 (141 GB)、各引擎默认单实例（MPS 关）、3 轮均值：所选匿名对照中 `18/18` 吞吐第一（TTS `1.10×–3.68×`、ASR `1.16×–1.81×`、Qwen3-Omni `1.32×`、MiniCPM-o 4.5 `6.41×`），`9/10` TTS 流式 p95 TTFA 最低（MOSS-TTS Local 并列 `0.45 s`）。 | `[B][C][U]` |

```text
                       模块瓶颈特征（GPU 计数器 + 调频检验）
                                        ▲
          [Host-dispatch Bound]         │         [Device Compute / BW Bound]
          (GPU-busy 低, 如 27%)         │         (SM / HBM 已饱和)
                                        │
  常驻状态小 ───────────────────────────┼───────────────────────────► 常驻状态大
  (单卡可放多份)                        │                           (接近单卡上限)
    • 策略: Same-GPU Replication        │   • 策略: Cross-GPU Replication (num_replicas>1)
      (独立估算每副本显存)              │     或 Tensor Parallelism (tp_size > 1)
    • 案例: Qwen3-TTS 1.7B             │   • 案例: Qwen3-Omni Talker/Code2Wav 跨 GPU 1/2
            CosyVoice3                 │           EPD 分离且 Prefill/Decode TP 相等
                                        │
  若边为 Per-step Feedback ─────────────┼───► 无论何象限，先融合进单一 Stage (Feedback Fusion)
  若串行阶段总权重超单卡 VRAM ──────────┼───► 保持拓扑不变，启用 Stage Offload (权重大轮换, KV留卡)
```

</details>

### 1.1 三种常见部署方式的代价

当一条请求穿越多模态编码器、大语言主干（Thinker）、声学自回归头（Talker）、残差码本预测器（Code Predictor / MTP）和因果声码器（Vocoder）时，**每个模块拥有不同的常驻状态与推进节拍** `[B]`。把这套逻辑计算映射为物理阶段、进程边界、并行度与显存预算的整套决策，称为**执行策略**（Execution Strategy）`[B]`。既有系统普遍栽在**架构直译式执行**（Architecture-Transcribed Execution）的误区里 `[B]`：

| 既有部署范式 | 进程与调度器组织 | 核心系统瓶颈与失效机制 | 证据 |
| :--- | :--- | :--- | :---: |
| **单体引擎（Monolithic Engine）** | 1 进程 · 1 调度器 | 异构计算被迫共享同一批调度时钟：在 Qwen3-Omni 中，大 Batch 的 Thinker Prefill 直接阻塞延迟敏感的 Talker 首帧；Talker 极轻量的逐帧 Decode 又不断打碎 Thinker 的合并批。 | `[B]` |
| **完全按模块拆散（Architecture-Transcribed Full Disaggregation）** | 模型声明 $K$ 个模块就强拆 $K$ 个进程（如 5 进程 · 5 调度器） | 把模型类边界硬编码成 OS 进程边界。凡存在逐拍反馈（如 `Talker ↔ Code Predictor`）的边，**每生成 1 帧都要付一次跨进程同步与序列化税**；想合回来还得改引擎源码。 | `[B]` |
| **无原则声明式编排（Ad-hoc Orchestration）** | 允许用户手写任意 YAML 分组 | 把复杂系统性能调优甩给用户，缺乏可测量指标指导，只能盲目试错。 | `[B]` |

---

## 2. 上线前怎么定量决定“融合、拆进程、同卡复制还是跨卡”？

[SPG 原文](https://www.sglang.io/blog/spg-topology)用以下三个特征缩小搜索范围。它们给出值得测试的候选方案。实际选择还要匹配任务长度分布、服务目标和硬件。`[B][D]`

| 可测量特征 | 归属对象 | 测量 / 获取手段 | 直接推导的拓扑决策 |
| :--- | :--- | :--- | :--- |
| **1. 同步粒度（Synchronization Granularity）** | 模块间有向边 $e \in E$ | 读取解码算法的数据依赖语义 | 决定某条边上**能不能切分 Stage / 进程边界** |
| **2. 瓶颈资源（Bottleneck Resource）** | 单个模块 / Stage | GPU 利用率计数器 + **GPU 调频检验（Frequency-Scaling Check）** | 决定批调度策略，以及**同卡加副本能否回收空闲算力** |
| **3. 常驻状态规模（Resident State Size）** | 单个模块 / Stage | 权重字节 + per-token KV + 峰值激活 + 流式缓冲 | 决定每阶段 **VRAM 预算**与单卡可容纳的副本上限 |

- **特征一 · 同步粒度定红线**：**One-shot handoff**（如编码器→Thinker，每请求只跨 1 次边界）最易拆分；**Bufferable stream**（如 Thinker→Talker→Code2Wav，允许缓冲异步消费）最适合跨进程流水；而 **Per-step feedback（逐拍反馈）**——例如 `Talker ↔ Code Predictor` 每个声学帧都有一次反馈（Qwen3-Omni 每帧代表 80 ms 音频），算法上不收到反馈无法启动下一帧——**为减少同步开销可优先尝试融合为单一 Stage**（如 `talker_ar`）`[B]`。
- **特征二 · 对照 GPU 时间线与调频实验**：若降低 GPU 核心时钟后步长变化很小，只能说明对该时钟不敏感。内存带宽、通信和主机提交都有可能成为瓶颈。结合 CPU 采样、设备空闲区间与 HBM 带宽进一步区分。`[D]`
- **特征三 · 常驻状态算上限**：单阶段显存需求为 $M_s = M_{\text{weights}}(s) + M_{\text{KV}}(s, B_{\max}, L_{\max}) + M_{\text{act\_peak}}(s) + M_{\text{stream\_buf}}(s)$ `[B]`。

用这三个特征生成候选部署方案，再用本地压测筛选。

```mermaid
flowchart TD
    START["输入: 模型逻辑模块集合与依赖边"] --> Q1{"边依赖是否为\nPer-step Feedback?"}
    Q1 -->|"是 (如 Talker ↔ Code Predictor)"| A1["向内融合为单一 Stage\n(Feedback-Coupled Fusion)"]
    Q1 -->|"否 (One-shot / Bufferable Stream)"| Q2{"阶段是否饱和 GPU?\n(计数器 + 调频检验)"}
    Q2 -->|"Host-Bound (GPU 大量空闲)"| Q3{"单卡剩余 VRAM 能否\n容纳多份常驻状态?"}
    Q3 -->|"能"| A2["同卡复制\n先按独立权重预算"]
    A2 --> M["CUDA 设备可评估 MPS"]
    A2 --> IPC{"共享白名单与布局通过？"}
    IPC -->|"是"| W["可选 IPC 共享只读权重"]
    IPC -->|"否"| P["各副本保留完整权重"]
    Q3 -->|"不能 (需多阶段共置同卡)"| A3["进程分组 / 优先级流\n(Process Grouping) 或 Stage Offload"]
    Q2 -->|"Device-Bound (SM/HBM 已饱和)"| Q4{"单副本显存/算力是否\n超过单张 GPU?"}
    Q4 -->|"未超单卡但吞吐不足"| A4["跨卡多副本复制\n(Cross-GPU Replication:\nnum_replicas > 1)"]
    Q4 -->|"超出单卡或需压低单请求延迟"| A5["张量并行 TP (tp_size > 1)\n+ EPD 阶段分离"]
```

---

## 3. SPG 五元组：怎样把部署策略变成“可编译、可证明等价”的一等对象？

[SPG 拓扑原文](https://www.sglang.io/blog/spg-topology)把逻辑阶段图 $\mathcal{G}=(S,E)$ 与物理部署分开。用以下五元组描述一组候选方案。`[B]`

$$\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$$

在原文讨论的**前馈模型**中，高频反馈封在阶段内部，阶段之间的图是 DAG。每条边声明一次性交付或有序流式交付的契约。`[B]`

**反例与适用范围**。[Cosmos3 UMM 配置](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/cosmos3/umm_config.py#L40-L98)允许 `orchestrator → reasoner / generation → orchestrator` 跨进程回边，`max_dispatches=17` 限制派发次数。分析一条请求时，可把各次调度展开为带轮次的事件，例如 `编排₀ → 推理₀ → 编排₁ → 生成₁`。原始配置中的环与展开后的因果顺序可以同时成立。`[A][D]`

| 符号 | 形式化定义 | SGLang-Omni 配置键 | 物理映射与硬约束 |
| :---: | :--- | :--- | :--- |
| $\mathcal{G}$ | 逻辑阶段图 $(S, E)$ | 模型 `config.py` 中的 `StageConfig` 列表与 `next`/`wait_for` 声明 | 拓扑唯一真相源；YAML/CLI 仅可按名覆写参数，禁止私自增删改 Stage 与路由边 `[B]`。 |
| $\pi$ | 分区映射 $\pi: S \to \mathcal{L}$，将逻辑 Stage 划分至逻辑进程组 | `stages.<stage>.process` | 非 TP Stage 必须显式指定 `process`；多个单 rank Stage 可共享同一 OS 进程与 CUDA Context，但保留各自独立 Scheduler；**TP Stage 独占其进程组** `[A][B]`。 |
| $r$ | 副本向量 $\{r_\ell\}_{\ell \in \mathcal{L}}$，定义每个逻辑进程组 $\ell$ 的副本数 | `processes.<group>.num_replicas` | **复制粒度是整个逻辑进程组而非单个 Stage**；同组 Stage 成套复制为 `<name>@r0`, `<name>@r1`, ... `[A][B]`。 |
| $q$ | 张量并行度向量 $\{q_\ell\}_{\ell \in \mathcal{L}}$，定义每个副本内的 TP rank 数 | `stages.<stage>.tp_size` | 物理进程集合为合法三元组 $(\ell, \text{replica}, \text{rank})$ 的笛卡尔积 `[B]`。 |
| $\mu$ | 放置映射 $\mu(p) = (h_p, d_p)$，分配宿主机 $h_p$ 与设备 $d_p$（GPU ID 或 CPU $\bot$） | `stages.<stage>.gpu`、`processes.<group>.replica_devices`、`gpu_memory_fraction` | 允许跨组或同组副本落同卡；同卡多进程必须在编译期强制校验 `gpu_memory_fraction` 总和 `[A][B]`。 |

### 3.1 实战展开：把 Qwen3-Omni 3 卡 YAML 编译成物理进程全景

以下取自[官方 SPG 博客](https://www.sglang.io/blog/spg-topology)的 Qwen3-Omni 跨卡示例，说明逻辑副本怎样展开。复用配置时还应检查当前模型的[默认进程分组](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/models/qwen3_omni/config.py#L274-L320)和设备预算。`[B]`

```yaml
config_cls: Qwen3OmniSpeechPipelineConfig
model_path: Qwen/Qwen3-Omni-30B-A3B-Instruct

stages:
  talker_ar:
    gpu_memory_fraction: 0.123
  code2wav:
    gpu_memory_fraction: 0.014

processes:
  talker_ar:
    num_replicas: 2
    replica_devices: [1, 2]
  code2wav:
    num_replicas: 2
    replica_devices: [1, 2]
```

经五元组 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 编译展开后的物理进程全景如下 `[B][D]`：

| 宿主机/设备 $d_p$ | 物理进程实例 $(\ell, \text{replica}, \text{rank})$ | 参数状态 ($r_\ell, q_\ell$) | 职责与显存预留 |
| :--- | :--- | :---: | :--- |
| **Host CPU** ($\bot$) | `preprocessing`、`decode` | $r=1, q=1$ | 多模态预处理与文本解码，不占 GPU 显存 |
| **GPU 0** | `image_encoder`、`audio_encoder`、`thinker` | $r=1, q=1$ | 视觉/音频编码 + 30B-A3B Thinker 独占首卡 |
| **GPU 1** | `talker_ar@r0`、`code2wav@r0` | $r=2, q=1$ | 副本 0 承载 Talker+Code Predictor 融合体（`0.123`）与声码器（`0.014`），合计占卡预算 `0.137` |
| **GPU 2** | `talker_ar@r1`、`code2wav@r1` | $r=2, q=1$ | 副本 1 同构镜像，合计占卡预算 `0.137` |

新请求 $a$ 在准入时取得副本绑定 $\beta_a$。若两个不同进程组的副本恰好都落在 GPU 2，且双方允许直接 IPC，`talker_ar@r1 → code2wav@r1` 可使用该通道。仅凭副本编号无法断定选路，还要检查[直接 IPC 的条件](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/router.py#L148-L169)与载荷类型。`[A][D]`

**怎样判断部署变化是否保留了语义？** [SPG 原文的语义保持论证](https://www.sglang.io/blog/spg-topology)假设局部状态转移和采样选择固定。满足下面三条不变式，可推得每个输出端按同样的顺序收到相应数据。改变批形状、数值内核或随机数使用次序后，波形逐字节一致需另做对照测试。`[B][D]`

<details class="ch02-note">
<summary>核对启动前四步静态编译校验与因果序语义等价证明</summary>

- **启动前四步静态编译校验（[prepare_pipeline_runtime](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/runtime_config.py#L123-L169)）** `[A][B]`：
  1. **解析 Stage 声明与进程归属**：校验模型 `config.py` 与 YAML/CLI 覆写，确保 TP Stage 不与其他 Stage 混居同一进程组；
  2. **无侵入展开副本**：因为模型路由（`next`、`route_fn`、`wait_for`）全按逻辑 Stage 名书写，运行时直接按 $r_\ell$ 展开为 `<stage>@r0 .. <stage>@r(r_l-1)`，零改模型代码；
  3. **校验设备放置、显存预算与不可拆边**：汇总同卡 `gpu_memory_fraction` 越界即报错；若某边契约声明传递进程内状态（process-local state），配置试图将两端拆入不同 `process` 时编译期直接拒绝启动；
  4. **物化通信端点**：按 $\mu(p)$ 预分配 ZMQ IPC Socket 路径（受 Unix `sun_path` 长度预算约束）与位置感知端点，打包为可 pickle 的 `StageWorkerProcessSpec` 分发给子进程。
- **三条不变式与结构归纳证明骨架** `[B][D]`：
  - **I1（本地忠实性）**：每个物理 Stage 实例严格忠实实现逻辑函数 $F_s$ 与本地状态转移 $x_s \mapsto x_s'$；
  - **I2（副本状态粘性）**：请求 $a$ 在任何逻辑 Stage 上的状态更新与输入交付固定归属同一副本绑定 $\beta_a$；
  - **I3（边契约守恒）**：无论底层走进程内引用、CUDA IPC、SHM 还是 Mooncake RDMA，每条边严格保持就绪条件、流内 FIFO 与完整交付语义。
  - 将已完成请求的事件按因果顺序展开。I3 确保前驱数据按契约交付，I2 确保更新归属正确的状态，I1 及固定采样假设确保相同的状态转移。该论证不保证任意带环配置都能终止。

</details>

---

## 4. 七种部署拓扑怎么落位？重点拆解同卡复制与显存共享

[原文列举的七种形态](https://www.sglang.io/blog/spg-topology)可以用同一套 SPG 符号描述。具体能否启动，还取决于模型工厂、放置校验和通信后端。`[B]`

| 拓扑模式 | SPG 五元组参数化 | 核心触发特征 | 核心机制与工程权衡 |
| :--- | :--- | :--- | :--- |
| **1. Feedback-Coupled Fusion（反馈耦合融合）** | 将强耦合模块合入单个 $s \in S$ | 边为 **Per-step feedback** | 通过模型 Runner 的前后处理在单 Stage 内闭环更新反馈状态（① Prefill 初始化 ② Forward 前写入 ③ Backbone 与副头执行后更新，设计角色与实际类见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。例：Qwen3-Omni 合并 `talker` + `code predictor` 为 `talker_ar`，每帧省一次跨 Stage 同步 `[B]`。 |
| **2. Process Grouping（进程分组）** | 多个单 rank Stage 设为相同 `process` | 低开销进程内交接 / 避免单卡上下文时间片抢占 | 共享同一 OS 进程、Python 堆与 CUDA Context，但**各自保留独立 Scheduler 与计算循环**；编译期禁止拆分进程内状态边。例：Qwen3-TTS 默认 vocoder 与主干同进程（可 `--vocoder.process vocoder` 拆出）；单卡共置 Qwen3-Omni 将 `code2wav` 放在 `talker` 进程内的 **priority CUDA stream** 上 `[B]`。 |
| **3. Cross-GPU Replication（跨卡复制）** | 进程组 `num_replicas > 1` 且 `replica_devices` 指向不同卡 | **Device-bound** 阶段水平扩容 | 准入期固定绑定 $\beta_a$，同组 Stage 自动落同一副本。例：前节 Qwen3-Omni 3 卡拓扑，GPU 0 放 Thinker，GPU 1/2 各放一套 `talker_ar + code2wav` `[B]`。 |
| **4. Same-GPU Replication（同卡复制）** | `num_replicas: 2` 与 `replica_devices: [0, 0]` | **Host-bound + 小常驻状态** | 先按完整副本计算显存。能否使用 MPS、能否共享不可变权重分别判断。KV、采样及图缓冲均为副本私有。`[A][B]` |
| **5. EPD Disaggregation with TP（含 TP 的 EPD 分离）** | Encoder($q=1$)、Prefill($q>1$)、Decode($q>1$) 分属不同进程组 | Prefill 计算密集 vs Decode 访存密集 | Encoder 一次性交接 Prefill；[同机 CUDA IPC 可用、分页布局兼容且两端 TP 相同](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/comm/engine.py#L460-L479)时，Prefill 各 rank 通过 **CUDA IPC** 把 KV shard 直传对应 Decode rank；TP 集合通信封在各副本内部 `[B]`。 |
| **6. EPD with Replication（含副本的 EPD）** | 各阶段组独立设 $r_\ell$ 与 $\mu$ | 各阶段吞吐配比失衡 | 官方 3 卡实例：**GPU 0** 放 3 个 Encoder；**GPU 1** 放 1 个 Prefill + 1 个 Decode；**GPU 2** 放另外 2 个 Decode，精细匹配 E:P:D 容量比 `[B]`。 |
| **7. Stage Offload（阶段卸载）** | $\mathcal{T}$ 与 $\beta_a$ 不变，同卡串行 Stage 轮换权重 | 串行阶段总权重超单卡 VRAM | 前置 Stage 完成后权重卸载至 Host，后置执行前加载。**关键边界：只搬权重不改拓扑与 $\beta_a$；KV Cache 始终留卡并计入 VRAM 预算** `[B]`。 |

### 4.1 同卡复制、MPS 和权重共享各改变什么？

1. **复制请求处理能力**。同一逻辑进程组可用多个副本处理不同请求。先按 $r$ 份权重和 $r$ 份私有状态做容量预算。复制会增加主机线程数，设备已饱和时还可能加剧争用。`[D]`
2. **让多个 CUDA 进程并发提交**。兼容设备上可评估 `--mps auto` 或 `--mps on`。MPS 本身不合并权重，在不支持 MPS 的平台上强制开启会报错。[MPS 选项](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/process_topology.md?plain=1#L127-L141) `[A]`
3. **节约重复的只读权重**。`--weight-share on` 默认关闭，与 MPS 独立。若模型通过校验，Leader 持有可共享张量，Follower 导入 CUDA IPC 句柄。令 $W_s$ 是可共享张量大小，$P_i$ 包含第 $i$ 个副本的私有权重、KV、激活、图池与请求状态。理想常驻量从 $rW_s+\sum_iP_i$ 降到 $W_s+\sum_iP_i$。启动峰值与碎片还需实测。[权重共享契约](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/process_topology.md?plain=1#L144-L188) `[A][D]`

**白名单对照**。在本书固定的 `a75eaf948` 快照，[架构策略及拒绝分支](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/utils/ipc_weights.py#L323-L420)允许 `MossTTSLocalSGLangModel` 共享不可变张量，保留写入反馈的私有嵌入。Qwen3-TTS、Qwen3-Omni、Fish S2 Pro 属于仅审计名单，CosyVoice3 也不在允许名单中。对这些模型保留 `--weight-share off`，不能从预算里扣掉重复权重。[逐模型验证记录](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/basic_usage/mps_dp.md?plain=1#L320-L346) `[A]`

**两组实测分别说明什么？** [SPG 博客的同卡复制实验](https://www.sglang.io/blog/spg-topology)中，单卡 H200 的 Qwen3-TTS 1.7B 在 `c=96` 的流式三副本吞吐达到单副本的 **1.60×**。CosyVoice3 的非流式 **2.05×** 比较的是三副本 `c=48` 与单副本 `c=16`，并发也发生了变化。两组都不能分离出 IPC 权重共享的收益，也不能迁移到昇腾或任意并发下。`[B]`

<details class="ch02-note">
<summary>核对 <code>weight_share=on</code> 源码硬约束与波次启停要求</summary>

- **四条源码校验硬约束** `[A]`：① 目标进程组仅包含单个 SGLang 引擎 Stage；② 满足 `tp=pp=1`；③ 显式固定 **`max_total_tokens`**（防止 Follower 启动时因显存探测差异造成不稳定）；④ 模型架构在已验证 allowlist 中，且编译期强制校验同卡所有副本的 `gpu_memory_fraction` 总和合法。
- **停机波次铁律** `[A][B]`：Leader 在全部 Follower 存活期间持有权重显存分配，因此 [shutdown_waves](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/mp_runner.py#L1062-L1084) 严格保证**先停全部 Follower，最后停 Leader**（详见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。

</details>

在下面的规划器里先估算各副本独立持有权重的成本。只有通过共享条件的预设才能按共享量扣减。把示意估算与原实验条件逐项核对。

```widget:spg-mps-planner
```

---

## 5. 单卡 H200 18 模型实测：数据怎么看，哪些坑不能踩？

下表整理自[官方单卡 H200 对照实验](https://www.sglang.io/blog/spg-topology)。各引擎均为默认单实例、MPS 关闭。TTS 吞吐使用非流式请求，TTFA 用流式请求。3 个对照引擎名称匿名且编号逐模型打乱，结果不能映射成对某个特定版本 vLLM-Omni 的胜率。`[B][C][U]`

在这组候选引擎、模型与负载中，SGLang-Omni 的 18 个模型吞吐均居首。10 个 TTS 模型中，9 个的流式 p95 TTFA 最低，MOSS-TTS Local 与对手并列 0.45 s。`[B][C]`

| 类别与负载口径 | 模型名称 | SGLang-Omni 吞吐 (req/s) | 最快竞品吞吐 (req/s) `[C][U]` | 吞吐倍率 | SGLang-Omni 流式 p95 TTFA (s) | 最快竞品 TTFA (s) `[C][U]` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **TTS** (`c=16`, 1,088 条 SeedTTS EN) | Qwen3-TTS 0.6B Base | **`22.1`** | `15.8` | `1.40×` | **`0.06`** | `0.27` |
| | Qwen3-TTS 1.7B Base | **`25.3`** | `15.7` | `1.61×` | **`0.07`** | `0.26` |
| | Qwen3-TTS 0.6B CustomVoice | **`30.1`** | `20.7` | `1.45×` | **`0.03`** | `0.05` |
| | Qwen3-TTS 1.7B CustomVoice | **`28.1`** | `19.5` | `1.44×` | **`0.03`** | `0.05` |
| | Fun-CosyVoice3 0.5B | **`13.4`** | `12.2` | `1.10×` | **`0.79`** | `0.87` |
| | Higgs Audio v3 | **`22.2`** | `6.81` | **`3.26×`** | **`0.29`** | `0.40` |
| | MOSS-TTS v1.5 (delay) | **`11.4`** | `3.09` | **`3.68×`** | **`0.90`** | `5.80` |
| | MOSS-TTS Local v1.5 | **`13.9`** | `11.7` | `1.19×` | **`0.45`** | `0.45`（平手） |
| | Fish Audio S2-Pro | **`7.04`** | `2.57` | **`2.74×`** | **`1.28`** | `5.51` |
| | Voxtral TTS | **`18.3`** | `10.8` | `1.69×` | **`0.11`** | `0.17` |
| **ASR** (`c=32`, 1,088 条音频, `temp=0`) | Qwen3-ASR 0.6B | **`178`** | `140` | `1.27×` | — | — |
| | Qwen3-ASR 1.7B | **`171`** | `134` | `1.28×` | — | — |
| | Whisper base | **`156`** | `85.9` | **`1.81×`** | — | — |
| | Whisper large-v3 | **`76.8`** | `66.0` | `1.16×` | — | — |
| | Fun-ASR Nano-2512 | **`121`** | `93.0` | `1.30×` | — | — |
| | MOSS-Transcribe-Diarize | **`119`** | `95.6` | `1.24×` | — | — |
| **Omni** (`c=16`) | Qwen3-Omni 30B-A3B（256 子集, max 256 tok） | **`14.4`** | `10.9` | **`1.32×`** | **`0.41`** | `0.50` |
| | MiniCPM-o 4.5（1,088 条克隆, 离线） | **`14.3`** | `2.23` | **`6.41×`** | n/a（离线） | n/a |

**读表时必须盯紧的三条边界红线**：
1. **参数量不足以推断吞吐**。Qwen3-TTS 1.7B Base 的 25.3 req/s 高于 0.6B Base 的 22.1 req/s。要解释排序，还需对齐输出时长、采样和内核时间线。`[B][D]`
2. **绝对禁止的跨报告裸比红线**：绝不能拿本表的单卡 H200 Qwen3-Omni（256 子集、`max 256 tok`、`c=16`、`14.4 req/s`、p95 TTFA `0.41 s`）去直接除以 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 中 vLLM-Omni 的 3×GPU / 2×H200 数据（Seed-TTS EN `c=64` 或 Fixed-Len-2500/900、Mean TTFP）——卡数、序列长度、并发度与延迟采样点全部不同（详审见 [第 12 章](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)）。
3. **竞品匿名化与 WER 质量校验**：官方把 3 个开源竞品匿名化为 `OSS 1/2/3` 且按模型随机打乱编号与配色，未披露具体名称、Commit 与参数 `[B][C][U]`。

<details class="ch02-note">
<summary>核对评测环境基线、PR 清单与 SeedTTS WER / 说话人相似度细节</summary>

- **硬件与隔离条件**：单卡 NVIDIA H200（141 GB HBM3e），所有引擎在同一张 GPU、绑定同一组 CPU 核心背靠背运行，`HF_HUB_OFFLINE=1`，统一引擎中立 HTTP 客户端取 **3 轮均值** `[B]`。
- **代码基线**：SGLang-Omni `main`（2026-10-14）叠加 PRs `#2798 / #2799 / #2800 / #2801 / #2804 / #2805` `[B]`。
- **WER 与音色保真度校准**：用 `whisper-large-v3` 在首轮输出测 SeedTTS WER（单样本 WER `> 50%` 判 runaway 剔除）。除 MOSS-TTS Local 外，SGLang-Omni 与最优竞品 WER 差距均在 `0.15` 个百分点以内；在 MOSS-TTS Local 上 SGLang-Omni WER 为 `1.79%`（对比某竞品 `1.43%`），但核查确认 SGLang-Omni 输出与官方参考实现一致，而该低 WER 竞品的**说话人相似度比官方参考低了约 10 分** `[B]`。

</details>

---

## 6. 本章小结与下章导读

先用同步粒度确定融合边界，再用瓶颈资源和常驻状态选择同卡或跨卡候选。完成架构与设备校验之后，分别测正确性、峰值显存和目标并发的吞吐。

但五元组终究只是纸面上的部署蓝图——在真实运行期，Coordinator 如何管理请求准入、副本绑定 $\beta_a$ 与代数防串扰？纯 IO 壳 `Stage` 如何做到对 5 类异构 Scheduler 完全透明？`MultiProcessPipelineRunner` 又如何按波次拉起与关停包含 `weight_share` 的多进程拓扑？带着这些问题，请翻开 [第 09 章：SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)。

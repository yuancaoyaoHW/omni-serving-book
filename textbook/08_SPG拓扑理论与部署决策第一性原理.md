# 第 08 章 SPG 拓扑理论与部署决策第一性原理

> **本章定位**：从分布式推理系统架构师与性能工程视角，系统拆解 SGLang-Omni 的核心部署理论——**SPG（Stage–Process–GPU）三层拓扑**。本章先用第一性原理与 Qwen3-TTS 1.7B 实测证据剖析为何“单体引擎”与“1 模块 = 1 进程”架构直译均会失效，随后完整展开决定部署拓扑的三大可测量计算特征（同步粒度、瓶颈资源、常驻显存状态）、形式化五元组 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 与因果序语义等价证明、七大典型拓扑实例（重点剖析**同卡 CUDA MPS + CUDA IPC 权重共享**多副本），最后逐行审读单卡 H200 上 18 个模型的端到端基准数据与统计口径。
>
> **证据分级约定**：`[A]` 上游 `sgl-project/sglang-omni` (`main`) 源码与 PR/Issue 直证；`[B]` 官方技术博客（`sglang.io/blog/spg-topology` 2026-10-13）及官方开发者文档（`process_topology.html`、`config.html`、`main.html`）；`[C]` 基于已证实公式或架构机制的解析推导；`[D]` 明确标明边界假设的推演算例；`[U]` 公开资料未披露或经匿名化处理的项（如 H200 18 模型基准中的 `OSS 1/2/3` 竞品名与版本）。

---

> **系统定位锚（Macro ↔ Micro）**  
> - **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [04 Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md) → **本章** → 下游 [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) · [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)  
> - **核心因果主链**：模型边同步粒度 / 模块 Host-vs-Device 瓶颈 / 常驻状态规模 → SPG 五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ 映射 → 融合消除逐帧同步、同卡 MPS+IPC 权重共享回收空闲 SM → 决定单卡密度与多卡扩展效率  
> - **反事实警示（误配拓扑后果）**：若将存在逐拍反馈的 `talker` 与 `code predictor` 拆入两个独立进程，每帧音频都需额外支付一次跨调度器序列化与同步税；若对 GPU 忙碌率仅 `27%` 的 Host-bound 小模型盲目做跨卡 TP 而不做同卡 MPS 复制，单卡吞吐将长期卡在 SM 利用率 `< 30%` 的低谷；反之若对 Device-bound 大主干盲目做同卡复制，反而会因显存切片缩水与 SM 争抢导致吞吐倒退 `[B][C]`。

---

## 1. 本章技术目标与 60 秒速查卡

在 [第 01 章](./01_全模态模型解剖与计算特征.md) 中我们看到，全模态（Omni）与语音生成模型已不再是单一自回归循环，而是由 Modal Encoders、Thinker、Talker、Code Predictor（MTP / Fast AR）与 Causal ConvNet Vocoder 等异构模块组成的复杂计算图。在 [第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md) 至 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 中，我们分析了 vLLM-Omni 如何通过 Stage Graph、`StagePool` 与六层递进优化解决这一挑战。从本章起，我们进入 **第三篇：SGLang-Omni 体系**，回答一个更底层的系统设计问题：

> **给定一个多阶段全模态模型的逻辑计算图，究竟是否存在一套可定量测量、可静态验证、且能自动推导出最优物理进程与 GPU 部署形态的第一性原理？**

读完本章后，你将能够：

1. **看穿“架构直译式执行”的本质缺陷**：用 Qwen3-TTS 1.7B 的真实剖析数据（155 kernels/step、27% GPU-busy）与 Vocoder CUDA Graph 的拓扑耦合现象，说明为何不能孤立地谈“拆分”或“单算子优化”。
2. **掌握 SPG 三大可测量计算特征与组合律**：能够依据同步粒度、瓶颈资源（GPU 计数器 + 调频校验）与常驻显存状态规模，推导出每个阶段应当**融合、同进程分组、同卡复制、跨卡复制还是卸载**。
3. **精通 SPG 五元组形式化与语义等价性证明**：写出任意部署形态对应的 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 配置，理解启动前 4 步静态编译校验与 3 条语义守恒不变式。
4. **落地七大典型部署拓扑**：特别是用 `--mps on --weight-share on` 实现同卡多副本权重共享的显存隔离契约与前置约束，以及跨卡副本、EPD+TP 和 Stage Offload 的工程取舍。
5. **严谨审读单卡 H200 18 模型基准**：分辨单实例默认配置 vs. 同卡 3 副本加速数据，理解匿名 `OSS 1/2/3` 对照边界，杜绝跨框架裸比陷阱。

### 60 秒架构速查卡（SPG Topology Cheat Sheet）

| 维度 | 核心结论与一手锚定事实 | 证据 |
| :--- | :--- | :---: |
| **核心批判** | 抛弃“单体引擎（异构批争抢）”与“1 模块 = 1 进程（架构直译式全解耦）”；最优物理部署同时向两个相反方向偏离模型声明：**融合（Fusion）**强反馈模块 + **复制（Replication）**欠饱和模块。 | `[B]` |
| **三大可测特征** | ① **同步粒度**（边属性：One-shot / Bufferable stream / Per-step feedback）决定能否切边界；② **瓶颈资源**（模块属性：Host-dispatch vs Device bound）决定调度与能否同卡复制；③ **常驻状态规模**（权重 + KV + 激活 + 流缓冲）决定 VRAM 预算。 | `[B]` |
| **定量铁证** | Qwen3-TTS 1.7B Talker（`c=1→16`）：中位步长 `15.2→26.9 ms`，GPU-busy 仅 `6.4→7.2 ms`；`c=16` 下每步 **`155` 个 kernel**，GPU 仅忙碌 **`~27%`**。Vocoder 开 CUDA Graph 在同进程提速 `+7.0% / +9.7%`，独立进程隔离后收益趋近**中性**。 | `[B]` |
| **形式化五元组** | $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$：逻辑 DAG $\mathcal{G}=(S,E)$、进程分组 $\pi$（`stages.<stage>.process`）、副本数 $r_\ell$（`processes.<group>.num_replicas`）、TP 数 $q_\ell$（`stages.<stage>.tp_size`）、设备放置 $\mu$（`gpu`/`replica_devices` + `gpu_memory_fraction`）。 | `[B][A]` |
| **同卡复制黑科技** | `replica_devices: [0, 0]` + `--mps on --weight-share on`：CUDA MPS 并发核函数 + Leader 经 CUDA IPC 共享不可变权重，Follower 保持 KV Cache / CUDA Graph / Sampler 私有；单卡 H200 3 副本令 Qwen3-TTS 1.7B 达 **`1.60×`**、CosyVoice3 达 **`2.05×`**。 | `[B][A]` |
| **H200 18 模型基准** | 单卡 H200 (141 GB)、各引擎默认单实例（MPS 关）、3 轮均值：`18/18` 吞吐第一（TTS `1.10×–3.68×`、ASR `1.16×–1.81×`、Qwen3-Omni `1.32×`、MiniCPM-o 4.5 `6.41×`），`9/10` TTS 流式 p95 TTFA 最低（MOSS-TTS Local 并列 `0.45 s`）。 | `[B][U]` |

```text
                       模块瓶颈特征（GPU 计数器 + 调频检验）
                                        ▲
          [Host-dispatch Bound]         │         [Device Compute / BW Bound]
          (GPU-busy 低, 如 27%)         │         (SM / HBM 已饱和)
                                        │
  常驻状态小 ───────────────────────────┼───────────────────────────► 常驻状态大
  (单卡可放多份)                        │                           (接近单卡上限)
    • 策略: Same-GPU Replication        │   • 策略: Cross-GPU Replication (num_replicas>1)
      (CUDA MPS + IPC 权重共享)         │     或 Tensor Parallelism (tp_size > 1)
    • 案例: Qwen3-TTS 1.7B (1.60x)      │   • 案例: Qwen3-Omni Talker/Code2Wav 跨 GPU 1/2
            CosyVoice3 (2.05x)          │           EPD 分离 Prefill/Decode TP=q
                                        │
  若边为 Per-step Feedback ─────────────┼───► 无论何象限，先融合进单一 Stage (Feedback Fusion)
  若串行阶段总权重超单卡 VRAM ──────────┼───► 保持拓扑不变，启用 Stage Offload (权重大轮换, KV留卡)
```

---

## 2. 为什么“1 模块 = 1 进程”的架构直译会失败？

在纯文本 LLM 推理时代，模型只有一个核心自回归循环，部署拓扑的选择空间非常窄（无非是 TP/PP/DP 与 Prefill-Decode 分离）。但当一个请求穿越多模态编码器、大语言主干（Thinker）、声学自回归头（Talker）、残差码本预测器（Code Predictor / MTP）和因果声码器（Vocoder）时，**每个模块拥有不同的常驻状态（KV Cache、feedback buffer、音频滑窗）与截然不同的推进节拍（one-shot、per text token、per codec frame、per waveform window）** `[B]`。

将这套逻辑计算组织为调度阶段（stages），并确定其调度策略、进程边界、并行度、副本数与显存预算的整套决策，被称为**执行策略（Execution Strategy）** `[B]`。SGLang-Omni 团队指出，既有推理系统在面对多阶段模型时，普遍陷入**架构直译式执行（Architecture-Transcribed Execution）**的误区 `[B]`：

| 既有部署范式 | 进程与调度器组织 | 核心系统瓶颈与失效机制 | 证据 |
| :--- | :--- | :--- | :---: |
| **单体引擎（Monolithic Engine）** | 1 进程 · 1 调度器 | 异构计算被迫共享同一批调度时钟：在 Qwen3-Omni 中，大 Batch 的 Thinker Prefill 会直接阻塞延迟敏感的 Talker 首帧生成；反过来，Talker 极轻量的逐帧 Decode step 又会不断打碎 Thinker 的合并批，造成“两头不讨好”。 | `[B]` |
| **完全按模块拆散（Architecture-Transcribed Full Disaggregation）** | 模型声明 $K$ 个模块就强行拆为 $K$ 个进程 / 调度器（例：5 进程 · 5 调度器） | 将**模型代码里的类边界**硬编码为**操作系统的进程与调度边界**。凡是存在逐拍反馈（如 `Talker ↔ Code Predictor`）或紧耦合流的边，**每生成 1 帧就必须付一次跨进程同步、序列化与缓冲拷贝代价**；而且一旦想把两个强耦合模块合回来，必须修改引擎代码而非改动配置。 | `[B]` |
| **无原则声明式编排（Ad-hoc Orchestration）** | 允许用户任意写 YAML 分组 | 把复杂的系统性能调优直接甩给终端用户，缺乏可测量指标指导：到底哪些模块该合并、哪些该隔离、何时该同卡加副本？全靠盲目试错。 | `[B]` |

### 2.1 最优部署为何向两个相反方向偏离模型声明？

生产实测反复揭示了一个反直觉的事实：**最优物理执行策略几乎从来不等于“1 模型模块 = 1 服务进程”**，而是同时向两个相反的方向偏离架构图 `[B]`：

1. **向内融合（Fusion）**：把架构论文中画成两个方框的模块合并进同一个 Stage。最典型的例子是 Qwen3-Omni 的 `talker` 与 `code predictor`——二者存在严格的逐帧反馈依赖，合入同一个 `talker_ar` 前向循环后，每帧直接消灭一次跨 Stage 往返同步 `[B]`。
2. **向外复制（Replication）**：把模型声明中只出现一次的模块在同一张 GPU 上实例化出多份独立副本。例如，一个已经高度调优的 3B TTS 管线在单张 GPU 上以单实例运行时，SM 活跃度仍低于 **`30%`**；在同一张 GPU 上并发运行 3 个完整管线副本，可将单卡吞吐直接抬升约 **`2×`** `[B]`。

### 2.2 定量实证：155 个 Kernel、27% GPU-busy 与拓扑×CUDA Graph 交互效应

为什么一个已经做过算子优化的现代 TTS 模型，在并发度拉到 16 时 GPU 依然处于“摸鱼”状态？SGLang-Omni 对 **Qwen3-TTS 1.7B Talker** 给出了极为锋利的剖析数据 `[B]`：

| 并发度（Concurrency） | Decode Step 中位墙钟时间（Wall Time） | GPU 实际忙碌时间（GPU-Busy Time） | GPU 忙碌占比 | 每步 CUDA Kernel 发射数 |
| :---: | :---: | :---: | :---: | :---: |
| `c = 1` | `15.2 ms` | `6.4 ms` | `42.1%` `[C]` | — |
| `c = 16` | **`26.9 ms`** | **`7.2 ms`** | **`~27%`**（`7.2 / 26.9 = 26.8%`） | **`155` kernels/step** |

这组数字一针见血地揭示了小参数全模态自回归阶段的真实物理画像：并发度翻了 16 倍，GPU 真正做算术和访存的时间只涨了 `0.8 ms`（`6.4 → 7.2 ms`），但墙钟时间却暴涨了 `11.7 ms`（`15.2 → 26.9 ms`）！多出来的将近 **`20 ms`** 几乎全部耗费在 **CPU 侧 Python 调度、155 次 CUDA Kernel Launch 提交、主机同步以及输出后处理** 上 `[B]`。这类阶段不是 GPU 算不动，而是 **Host-side Dispatch Bound（主机发射受限）**。

更深刻的系统启示来自 **拓扑结构与底层图优化之间的交互耦合效应**。SGLang-Omni 在并发 `c=16` 下测试了为 Qwen3-TTS 的 **Vocoder** 开启 CUDA Graph 的收益，却得到了截然不同的两种结果 `[B]`：

- **情形 A：Vocoder 与 Talker 共享同一进程（默认配置）**：开启 Vocoder CUDA Graph 后，两次独立运行分别带来 **`+7.0%`** 和 **`+9.7%`** 的吞吐提升，同时将平均 chunk 间延迟（mean inter-chunk latency）降低 **`10.0%`** 和 **`9.4%`** `[B]`。
- **情形 B：Vocoder 隔离至独立 OS 进程（`--vocoder.process vocoder`）**：对完全相同的模型与硬件开启完全相同的 Vocoder CUDA Graph，其端到端收益变为**近似中性（approximately neutral）** `[B]`！

> **第一性原理解读（为什么同一个 CUDA Graph 换个进程拓扑就“失效”了？）**：  
> 当 Vocoder 与 Talker 共享同一个 Python 进程与调度主线时，Vocoder 频繁的 Host 侧 kernel launch 开销直接挤占了 Talker（本就是 Host-bound！）的 CPU 提交关键路径，因此 CUDA Graph 压缩 Vocoder launch 时间立即释放了 Talker 的 CPU 瓶颈；而一旦将 Vocoder 迁出到独立 OS 进程，它的 Host 侧 kernel 提交开销就已经天然移出了 Talker 关键路径，在异步流缓冲的掩盖下，Vocoder 自身是不是用 CUDA Graph 发射已不再决定端到端墙钟时间 `[B][C]`。**结论：脱离部署拓扑去孤立评估单个算子或图优化，极易得出误导性结论。**

---

## 3. 决定部署拓扑的三大可测量计算特征

既然“拍脑袋拆进程”和“静态照搬架构图”都不可取，SGLang-Omni 提出了一套极其克制的工程诊断框架：任何多阶段全模态管线的物理拓扑，都完全由**三个可在上线前定量测量的计算特征**唯一决定 `[B]`：

| 可测量特征 | 归属对象 | 测量 / 获取手段 | 直接推导的拓扑决策 |
| :--- | :--- | :--- | :--- |
| **1. 同步粒度（Synchronization Granularity）** | 模块间有向边 $e \in E$ | 直接读取解码算法的数据依赖语义 | 决定某条边上**能不能切分 Stage / 进程边界** |
| **2. 瓶颈资源（Bottleneck Resource）** | 单个模块 / Stage | GPU 利用率计数器 + **GPU 调频检验（Frequency-Scaling Check）** | 决定批调度策略，以及**同卡加副本能否回收空闲算力** |
| **3. 常驻状态规模（Resident State Size）** | 单个模块 / Stage | 模型定义解析：权重字节 + per-token KV + 峰值激活 + 流式缓冲 | 决定每阶段 **VRAM 预算**与单卡可容纳的阶段/副本上限 |

### 3.1 特征一：同步粒度——划定“不可切分”的红线

模块间的数据交接按同步频次与阻塞特性，严格归为三类 `[B]`：

1. **One-shot handoff（一次性交接）**：上游对每个请求仅产出一份完整载荷并一次性发往下游（如 `preprocessing → image_encoder / audio_encoder → thinker`）。每请求仅穿越边界 1 次，跨进程通信与同步开销相对整条推理耗时微乎其微，**最容易沿此边界做物理拆分** `[B]`。
2. **Bufferable stream（可缓冲流）**：上游按序增量产出 chunk，下游允许通过缓冲窗口异步消费（如 `thinker → decode`、`thinker → talker_ar`、`talker_ar → code2wav`）。生产者不必等待消费者消费完上一块才算下一块，只需满足流式传输带宽与背压契约，**非常适合跨 Stage / 跨进程流水线化** `[B]`。
3. **Per-step feedback（逐拍反馈）**：生产者在收到消费者本步的反馈结果之前，**算法上无法启动下一步**。典型代表正是 Qwen3-Omni 的 `Talker ↔ Code Predictor`（以及 Fish Audio S2 Pro 的 `Slow AR ↔ Fast AR`，见 [第 01 章](./01_全模态模型解剖与计算特征.md) 与 [第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)）：第 $t$ 帧先由 Talker 生成第 0 层语义码本，再由 Code Predictor 补全其余声学码本，所有码本嵌入聚合并反馈回 Talker 才能推算第 $t+1$ 帧。若强行在这条边上切分 Stage 或进程，每帧音频（仅 48–80 ms 声学时长）都要付出一次跨调度器往返通信，因此**第一性原则是：凡 Per-step Feedback 边，必须向内融合为单一 Stage** `[B]`。

### 3.2 特征二：瓶颈资源——用调频测试戳破假象

仅看 `nvidia-smi` 的粗粒度 Utilization 极易被欺骗（只要有零散小 kernel 在跑，利用率就可能显示偏高）。SGLang-Omni 采用 **GPU 硬件利用率计数器 + GPU 调频检验（Frequency-Scaling Check）** `[B]` 来做精确归因：
- 将 GPU 核心频率下调一档（例如降频 20%），若某 Stage 的端到端步长几乎不变（或涨幅远小于频率降幅），说明该 Stage 被锁死在 **Host-side Dispatch Bound**（CPU 提交、Python/框架开销、同步气泡），正如 Qwen3-TTS 1.7B Talker 在 `27%` GPU-busy 下的表现 `[B][C]`；
- 若步长随降频近线性拉长，则证明该 Stage 真正处于 **Device Compute / Memory Bandwidth Bound**（设备算力或显存带宽已饱和） `[B][C]`。

### 3.3 特征三：常驻状态规模与三大特征组合律

常驻状态规模 $M_s$ 由四部分构成 `[B]`：

$$M_s = M_{\text{weights}}(s) + M_{\text{KV}}(s, B_{\max}, L_{\max}) + M_{\text{act\_peak}}(s) + M_{\text{stream\_buf}}(s)$$

将三大特征联立，便得到清晰、无歧义的 **SPG 拓扑决策树**：

```mermaid
flowchart TD
    START["输入: 模型逻辑模块集合与依赖边"] --> Q1{"边依赖是否为\nPer-step Feedback?"}
    Q1 -->|"是 (如 Talker ↔ Code Predictor)"| A1["向内融合为单一 Stage\n(Feedback-Coupled Fusion)"]
    Q1 -->|"否 (One-shot / Bufferable Stream)"| Q2{"阶段是否饱和 GPU?\n(计数器 + 调频检验)"}
    Q2 -->|"Host-Bound (GPU 大量空闲)"| Q3{"单卡剩余 VRAM 能否\n容纳多份常驻状态?"}
    Q3 -->|"能 (状态小, 如 0.5B-3B TTS)"| A2["同卡多副本复制\n(Same-GPU Replication:\nCUDA MPS + IPC 权重共享)"]
    Q3 -->|"不能 (需多阶段共置同卡)"| A3["进程分组 / 优先级流\n(Process Grouping) 或 Stage Offload"]
    Q2 -->|"Device-Bound (SM/HBM 已饱和)"| Q4{"单副本显存/算力是否\n超过单张 GPU?"}
    Q4 -->|"未超单卡但吞吐不足"| A4["跨卡多副本复制\n(Cross-GPU Replication:\nnum_replicas > 1)"]
    Q4 -->|"超出单卡或需压低单请求延迟"| A5["张量并行 TP (tp_size > 1)\n+ EPD 阶段分离"]
```

这一组合律的数学直觉极其朴素：
- **Host-bound + 小常驻状态 $\Rightarrow$ 同卡多副本（Same-GPU Replication）**：既然单个 Python/CUDA 控制流喂不饱一张 H200 的 SM，就用多个独立 OS 进程从多条 CPU 核并行往同一张卡发射核函数，并用 **CUDA MPS** 实现核函数空间复用、用 **CUDA IPC 权重共享**消除多份只读权重对显存的重复挤占 `[B]`；
- **Device-bound $\Rightarrow$ 跨卡复制（Cross-GPU Replication）或 TP**：GPU 已经跑满时同卡加副本不会创造任何新算力，反而挤占 KV 显存、加剧缓存抖动，必须向外扩展到多张物理 GPU `[B]`。

---

## 4. SPG 三层拓扑形式化：逻辑图、五元组与语义等价性证明

为了把上述原则转化为可编译、可校验、且变更部署零改模型代码的运行时基础设施，SGLang-Omni 将**模型逻辑计算**与**物理部署策略**进行了严格的形式化分离 `[B]`。

### 4.1 逻辑阶段图 $\mathcal{G} = (S, E)$

逻辑层定义为有向无环图（DAG）$\mathcal{G} = (S, E)$ `[B]`：
- **节点集 $S$（Logical Stages）**：每个逻辑阶段 $s \in S$ 封装三要素——本地计算函数 $F_s$、本地状态 $x_s$（如 KV Cache、声码器滑窗状态或反馈缓冲）与独立调度策略。每次调度步消费就绪输入集合 $I_s$，读写更新 $x_s$，并产生输出事件序列。因为所有逐拍循环反馈（recurrence）都已经被封装在单个 Stage 的内部执行路径中，所以逻辑阶段图 $\mathcal{G}$ **在架构上严格保持无环（DAG）** `[B]`（注：面向多轮迭代推理的 `UMMController` 通过在调度器内部维护状态并经逻辑环路回传实现，其框架契约详见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。
- **有向边集 $E$（Typed Delivery Contracts）**：每条边 $e = (u \to v) \in E$ 不仅表示依赖方向，还携带**数据 Schema 与交付契约（Delivery Contract）**——明确规定该边传递的是完整载荷（One-shot）还是有序分块流（Stream）、何时满足下游就绪条件（包括 Fan-out 投影、Fan-in 汇聚以及流式消费者在生产者未结束前的提前启动），以及数据缓冲区何时允许释放 `[B]`。

### 4.2 SPG 部署拓扑五元组 $\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$

在固定的逻辑图 $\mathcal{G}$ 之上，物理部署由一个五元组完全刻画 `[B]`：

$$\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$$

五个分量的数学含义、约束条件及 SGLang-Omni 配置键映射如下表所示 `[A][B]`：

| 符号 | 形式化定义 | SGLang-Omni 配置键 | 物理映射与硬约束 |
| :---: | :--- | :--- | :--- |
| $\mathcal{G}$ | 逻辑阶段 DAG $(S, E)$ | 模型 `config.py` 中的 `StageConfig` 列表与 `next`/`wait_for` 声明 | 拓扑唯一真相源；YAML/CLI 仅可按名覆写参数，禁止私自增删改 Stage 与路由边 `[B]`。 |
| $\pi$ | 分区映射 $\pi: S \to \mathcal{L}$，将逻辑 Stage 划分至逻辑进程组（Logical Process Groups） | `stages.<stage>.process` | 非 TP Stage 必须显式指定 `process`；多个单 rank Stage 可归属同一进程组（共享 1 个 OS 进程与 1 个 CUDA Context，但保留各自独立 Scheduler）；**TP Stage 独占其进程组** `[A][B]`。 |
| $r$ | 副本向量 $\{r_\ell\}_{\ell \in \mathcal{L}}$，定义每个逻辑进程组 $\ell$ 的副本数 | `processes.<group>.num_replicas` | **复制粒度是整个逻辑进程组而非单个 Stage**；同一组内的所有 Stage 共享相同的副本数 $r_\ell$ 并成套复制为 `<name>@r0`, `<name>@r1`, ... `[A][B]`。 |
| $q$ | 张量并行度向量 $\{q_\ell\}_{\ell \in \mathcal{L}}$，定义每个副本内的 TP rank 数 | `stages.<stage>.tp_size` | 物理进程集合恰好是所有合法三元组 $(\ell, \text{replica}, \text{rank})$ 的笛卡尔积，其中 $\text{replica} \in \{0,\dots,r_\ell-1\}$，$\text{rank} \in \{0,\dots,q_\ell-1\}$ `[B]`。 |
| $\mu$ | 放置映射 $\mu(p) = (h_p, d_p)$，为每个物理进程 $p$ 分配宿主机 $h_p$ 与设备 $d_p$（GPU ID 或 CPU $\bot$） | `stages.<stage>.gpu`、`processes.<group>.replica_devices`、`gpu_memory_fraction` | 允许不同组或同组不同副本映射到同一张物理 GPU；多进程共享同卡时必须在编译期强制校验 `gpu_memory_fraction` 总和 `[A][B]`。 |

### 4.3 四步静态编译校验与算例推演

在 `spawn` 任何 Worker 子进程之前，SGLang-Omni 父进程（`prepare_pipeline_runtime()`，源码路径详见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）对五元组 $\mathcal{T}$ 执行严格的 **4 步静态编译校验** `[B][A]`：

1. **解析 Stage 声明与进程归属**：读取模型 `config.py` 声明与 YAML/CLI 覆写，验证每个 Stage 归属合法的进程组 $\pi(s)$，确保 TP Stage 不与其他 Stage 混居同一进程组。
2. **无侵入展开副本**：因为模型路由逻辑（`next`、`route_fn`、`wait_for`）全部按**逻辑 Stage 名**书写，运行时直接按 $r_\ell$ 将物理实例展开为 `<stage>@r0 .. <stage>@r(r_l-1)`，**无需改动任何一行模型路由代码** `[B]`。
3. **校验设备放置、显存预算与不可拆边**：汇总映射到同一张 GPU 的所有物理 Stage 的 `gpu_memory_fraction`，越界即在启动前报错；若某条边在契约中声明传递进程内本地结构（process-local state），而配置试图将两端划入不同 `process`，**编译期直接拒绝启动** `[B]`。
4. **物化通信端点**：依据 $\mu(p)$ 的位置关系预分配 ZMQ IPC Socket 路径（受 Unix `sun_path` 长度预算约束）与位置感知通信端点，打包为可 pickle 的 `StageWorkerProcessSpec` 分发给子进程 `[A][B]`。

#### 推演算例：将 Qwen3-Omni 3 卡 YAML 展开为 SPG 五元组

以官方 SPG 博客 Figure 3 给出的 **Qwen3-Omni 跨卡双副本语音生成配置** 为例 `[B]`：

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

套用五元组 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 展开后的物理进程全景如下 `[B][C]`：

| 宿主机/设备 $d_p$ | 物理进程实例 $(\ell, \text{replica}, \text{rank})$ | 参数状态 ($r_\ell, q_\ell$) | 职责与显存预留 |
| :--- | :--- | :---: | :--- |
| **Host CPU** ($\bot$) | `preprocessing`、`decode` | $r=1, q=1$ | 多模态预处理与文本解码，不占 GPU 显存 |
| **GPU 0** | `image_encoder`、`audio_encoder`、`thinker` | $r=1, q=1$ | 视觉/音频编码 + 30B-A3B Thinker 独占首卡 |
| **GPU 1** | `talker_ar@r0`、`code2wav@r0` | $r=2, q=1$ | 副本 0 承载 Talker+Code Predictor 融合体（`0.123`）与声码器（`0.014`），合计占卡预算 `0.137` |
| **GPU 2** | `talker_ar@r1`、`code2wav@r1` | $r=2, q=1$ | 副本 1 同构镜像，合计占卡预算 `0.137` |

当一个新请求 $a$ 抵达 Coordinator 时，准入模块为其随机/轮询锁定一条贯穿全生命周期的副本绑定 $\beta_a$（例如将 `talker_ar` 与 `code2wav` 统一绑定至 `@r1` 即 GPU 2）。此后，该请求的载荷交接、流式音频块、完成信号乃至中途取消（Abort）全部沿 $\beta_a$ 定向路由，既避免跨卡漂移，又让同卡上的 `talker_ar@r1 → code2wav@r1` 自动命中零拷贝 Direct CUDA IPC（详见 [第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)） `[B][C]`。

### 4.4 语义等价性定理（为什么怎么变拓扑都不破坏正确性？）

工程师最关心的一个问题是：当我们把模块融合、拆进程、加副本、开 MPS 或跨卡放置后，会不会因为批处理组合、交付时序或并发乱序改变模型输出语义？SGLang-Omni 给出了简洁的三条不变式与数学归纳证明 `[B]`：

- **不变式 I1（本地忠实性）**：每个物理 Stage 实例的本地执行严格忠实实现逻辑函数 $F_s$ 与本地状态转移 $x_s \mapsto x_s'$。
- **不变式 I2（副本状态粘性）**：请求 $a$ 在任何逻辑 Stage 上的所有状态更新与输入交付，均固定归属准入时建立的同一副本绑定 $\beta_a$（绝不会第 1 帧落到 `r0`、第 2 帧飘到 `r1`）。
- **不变式 I3（边契约守恒）**：无论底层通信走进程内引用、CUDA IPC、SHM 还是 Mooncake RDMA，每条边 $e \in E$ 严格保持就绪条件、流内 FIFO 顺序与完整交付语义。

**归纳证明骨架 `[B][C]`**：对给定已完成请求 $a$ 及固定转移语义（包含确定性或固定随机种子的采样选择），沿逻辑 DAG $\mathcal{G}$ 的因果事件偏序做结构归纳——入口 Stage 收到完全相同的初始输入；归纳假设某节点 $s$ 的全部前驱事件序列与逻辑执行完全一致，由 I3 可知 $s$ 按完全相同的顺序接收到完全相同的输入集合 $I_s$，由 I2 可知全部事件作用于同一个副本状态 $x_s$，再由 I1 可知 $s$ 产出的输出事件序列必然与纯逻辑图 $\mathcal{G}$ 完全一致。因此，**任意合法的五元组变换 $(\pi, r, q, \mu)$ 对终端输出序列保持严格语义等价**。

---

## 5. 七大典型 SPG 部署拓扑深度剖析与工程权衡

基于同一套 SPG 五元组，SGLang-Omni 无需引入任何特例引擎代码，即可通过参数组合表达七种覆盖单卡极致密度到多机集群的全部主流部署形态 `[B]`：

| 拓扑模式 | SPG 五元组参数化 | 核心触发特征 | 核心机制与工程权衡 |
| :--- | :--- | :--- | :--- |
| **1. Feedback-Coupled Fusion（反馈耦合融合）** | 将强耦合模块合入单个 $s \in S$ | 边为 **Per-step feedback** | 通过 3 个模型 Hook 在单 Stage 内部闭环反馈状态：① Prefill 初始化；② 下次 Forward 前写入；③ Backbone 与副头执行后更新（`FeedbackStrategy`，见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。例：Qwen3-Omni 合并 `talker` + `code predictor` 为 `talker_ar`，每帧省一次跨 Stage 同步 `[B]`。 |
| **2. Process Grouping（进程分组）** | 多个单 rank Stage 设为相同 `process` | 低开销进程内交接 / 避免单卡上下文时间片抢占 | 共享同一 OS 进程、Python 堆与 CUDA Context，但**各自保留独立 Scheduler 与计算循环**；编译期禁止拆分声明了进程内状态传递的边。例：Qwen3-TTS 默认 vocoder 与主干同进程（可用 `--vocoder.process vocoder` 拆出）；单卡共置 Qwen3-Omni 时将 `code2wav` 放在 `talker` 进程内的 **priority CUDA stream** 上，避免独立进程引发单卡 GPU 上下文切换抢占 `[B]`。 |
| **3. Cross-GPU Replication（跨卡复制）** | 进程组 `num_replicas > 1` 且 `replica_devices` 指向不同卡 | **Device-bound** 阶段水平扩容 | 请求准入期建立绑定 $\beta_a$，同组 Stage 自动落同一副本。例：前节 Qwen3-Omni 3 卡拓扑，GPU 0 放 Thinker，GPU 1/2 各放一套 `talker_ar + code2wav` `[B]`。 |
| **4. Same-GPU Replication（同卡复制）** | `replica_devices: [0, 0]` + `--mps on --weight-share on` | **Host-bound + 小常驻状态** | **CUDA MPS** 并发执行多副本核函数；**CUDA IPC 权重共享**消除多份不可变权重显存重复占用，同时保持 KV Cache、Sampler、CUDA Graph 与请求缓冲完全副本私有 `[A][B]`。 |
| **5. EPD Disaggregation with TP（含 TP 的 EPD 分离）** | Encoder($q=1$)、Prefill($q>1$)、Decode($q>1$) 分属不同进程组 | Prefill 计算密集 vs Decode 访存密集，需不同并行度 | Encoder 输出一次性交接给 Prefill；同机且 KV 布局兼容时，Prefill 各 rank 通过 **CUDA IPC** 直接把各自 KV shard 传给对应 Decode rank（零 Host 中转）；TP 集合通信保留在各副本内部 `[B]`。 |
| **6. EPD with Replication（含副本的 EPD）** | 各阶段组独立设置 $r_\ell$ 与 $\mu$ | 各阶段吞吐配比失衡 | 官方 3 卡实例（单 rank 组）：**GPU 0** 放 3 个 Encoder 副本；**GPU 1** 放 1 个 Prefill + 1 个 Decode 副本；**GPU 2** 放另外 2 个 Decode 副本，精细匹配 E:P:D 容量比 `[B]`。 |
| **7. Stage Offload（阶段卸载）** | $\mathcal{T}$ 与 $\beta_a$ 不变，同卡两串行单副本 Stage 轮换权重 | 串行阶段权重总和超单卡 VRAM | 前置 Stage 完成后把权重卸载至 Host 内存，后置 Stage 执行前再加载权重。**关键边界：只搬运权重，不改变逻辑拓扑与绑定 $\beta_a$；KV Cache 始终留在 GPU 上并继续计入 VRAM 预算** `[B]`。 |

### 5.1 深度拆解：同卡多副本复制（CUDA MPS + CUDA IPC 权重共享）

在七种拓扑中，**第 4 种（Same-GPU Replication）** 是 SGLang-Omni 在单卡 TTS/语音服务密度上建立断层优势的核心武器。对于 Host-bound 且权重仅数 GB 的模型（如 Qwen3-TTS 1.7B、CosyVoice3 0.5B），如果直接在同一张卡上起 3 个普通进程，会同时撞上两堵墙：

1. **GPU 上下文串行时间片墙**：不开启 CUDA MPS 时，来自 3 个独立 OS 进程的 CUDA Context 只能由 GPU 驱动分时切换，难以在同一 SM 阵列上真正空间重叠，吞吐增幅大打折扣 `[B][C]`。
2. **只读权重显存翻倍墙**：3 个进程各自加载一份完整的 BF16 模型权重，白白浪费 $2\times$ 权重显存，直接挤压各副本可用的 KV Cache 槽位与最大并发上限 `[B][C]`。

SGLang-Omni 用 **`--mps on --weight-share on`** 一次性打穿这两堵墙 `[A][B]`：

- **CUDA MPS 托管**：运行时按设备 UUID 托管 MPS 守护进程（配置项 `mps: off / auto / on`），允许同卡上多个副本的 CUDA Context 在硬件层面并发发射和重叠执行小核函数 `[A][B]`。
- **Leader-Follower CUDA IPC 权重共享契约**：
  - 同一进程组副本中索引最低的副本作为 **Leader**，在启动波次中率先加载完整模型权重，并将不可变权重张量与只读 buffer 导出为 **CUDA IPC 句柄**；Leader 在全部 Follower 存活期间保持这部分权重显存分配（因此停机波次严格保证**先停全部 Follower，最后停 Leader**，详见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)） `[A][B]`。
  - **Follower** 副本使用 dummy 权重完成模型结构建树后，直接将不可变参数与 buffer 别名挂载到 Leader 的显存地址上，**零额外权重显存开销** `[A][B]`。
  - **严格私有隔离区**：各副本的 **KV Cache、Sampler 状态、CUDA Graph 实例与请求缓冲完全保持私有**，杜绝副本间状态污染 `[B]`。
- **使用前置硬约束（源码校验）** `[A]`：`weight_share=on` 要求目标进程组仅包含单个 SGLang 引擎 Stage、满足 `tp=pp=1`、显式固定 `max_total_tokens`（防止 Follower 启动时因显存探测差异造成不稳定），且模型架构在已验证的 allowlist 之中；同时启动前强制校验同卡所有副本的 `gpu_memory_fraction` 总和合法。

**单卡 H200 实测收益（官方 SPG 博客实证）** `[B]`：
- **Qwen3-TTS 1.7B（3 副本，总并发 `c=96`）**：单卡流式吞吐达到单实例的 **`1.60×`**；
- **CosyVoice3（3 副本，总并发 `c=48` vs 单实例 `c=16`）**：单卡非流式吞吐达到单实例的 **`2.05×`**。

> **交互实验指引**：下方嵌入的 `SPG 显存与 MPS 副本规划器` 可以让你直接切换 Qwen3-TTS 1.7B、CosyVoice3、Qwen3-Omni 与 Qwen-Image 预设，拖动副本数 $r \in [1, 4]$ 并开关 CUDA MPS 与 CUDA IPC 权重共享，直观观察权重共享省下的 VRAM 预算、GPU-busy 饱和拐点以及多阶段模型单侧扩容时的瓶颈漂移预警。

```widget:spg-mps-planner
```

---

## 6. 单卡 H200 18 模型端到端评测与口径审读

在系统论文与工程博客中，脱离实验条件背诵倍率毫无意义。本节完整还原 SGLang-Omni 官方 SPG 博客（2026-10-13）的 **单卡 H200 18 模型评测**，并显式标出所有复现边界与口径限制 `[B][U]`。

### 6.1 评测环境、方法学与匿名化边界

- **硬件与隔离条件**：单卡 **NVIDIA H200（141 GB HBM3e）**；所有参与对比的引擎在同一张 GPU、绑定同一组 CPU 核心上背靠背运行 `[B]`。
- **引擎配置口径**：**各引擎均使用自身默认单实例配置（CUDA MPS 关闭、`HF_HUB_OFFLINE=1`）** `[B]`。注意这意味着下方 18 模型主表测的是“单实例基准实力”，尚未叠加同卡 3 副本 MPS+IPC 的额外 `1.60×–2.05×` 增益！
- **代码基线与客户端**：SGLang-Omni 基线为 `main`（2026-10-14）叠加 PRs `#2798 / #2799 / #2800 / #2801 / #2804 / #2805`；统一采用引擎中立 HTTP 客户端，结果取 **3 轮均值** `[B]`。
- **质量核验口径**：使用 `whisper-large-v3` 在首轮输出上评估 SeedTTS WER（词错率），单条样本 WER `> 50%` 判定为 runaway 并剔除统计 `[B]`。
- **竞品匿名化说明 `[U]`**：官方对比了 3 个主流开源全模态/语音推理引擎，但在博客中将其匿名化为 `OSS 1 / OSS 2 / OSS 3` 且按模型随机打乱编号与图例颜色——**公开资料未披露各竞品引擎的具体名称、Git Commit 与启动参数**，因此我们在下表中如实标注为“最快竞品（匿名 `OSS 1/2/3` 中最优）” `[B][U]`。

### 6.2 单卡 H200 18 模型全量战绩表

总体结论：**SGLang-Omni 在 18/18 全部模型上吞吐排名第一**，在 **9/10 TTS 模型上实现最低流式 p95 TTFA**（仅 MOSS-TTS Local 以 `0.45 s` 与最快竞品并列） `[B]`：

| 类别与负载口径 | 模型名称 | SGLang-Omni 吞吐 (req/s) | 最快竞品吞吐 (req/s) `[U]` | 吞吐倍率 | SGLang-Omni 流式 p95 TTFA (s) | 最快竞品 TTFA (s) `[U]` |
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

### 6.3 质量核验细则与跨框架口径红线

1. **SeedTTS WER 质量一致性**：在所有 TTS 模型中，除 **MOSS-TTS Local** 外，SGLang-Omni 的 WER 与最优竞品差距均控制在 **`0.15` 个百分点以内**。在 MOSS-TTS Local 上，SGLang-Omni 的 WER 为 `1.79%`（对比某竞品 `1.43%`），但官方核查确认 SGLang-Omni 输出与模型官方参考实现一致，而该低 WER 竞品的**说话人相似度（Speaker Similarity）比官方参考低了约 10 分** `[B]`——这也再次说明在 TTS 评测中只看单一 WER 容易遮蔽音色保真度退化。
2. **为什么 Qwen3-TTS 1.7B Base（25.3 req/s）反而比 0.6B Base（22.1 req/s）吞吐更高？** 表面反直觉的现象恰恰印证了第 2 节的诊断：在 `c=16`、单卡 H200 环境下，0.6B 与 1.7B 均远未吃满 GPU 算力，主导墙钟时间的是 Host 侧发射与生成步数分布差异，而非单纯的 FLOPs 规模 `[B][C]`。
3. **绝对禁止的跨报告裸比红线**：切勿将本表中的单卡 H200 Qwen3-Omni 数据（256 样本子集、`max 256 tok`、`c=16`、`14.4 req/s`、p95 TTFA `0.41 s`）与 [第 04 章](./04_Qwen3-Omni多阶段推理六层优化复盘.md) 中 vLLM-Omni 的 3×GPU / 2×H200 数据（Seed-TTS EN `c=64` 或 Fixed-Len-2500/900）直接做除法对比！二者在 GPU 卡数、输入上下文长度、最大生成 token、并发度与流式延迟采样点（p95 TTFA vs Mean TTFP）上**全部不同**。完整的口径审计详见 [第 12 章](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。

---

## 7. 本章小结与下章导读

SPG 三层拓扑把过去依赖手工试错的“多阶段模型部署艺术”，降维成了一套可测量、可验证的工程科学：先用**同步粒度**定融合边界，再用**瓶颈资源 + 常驻状态规模**定同卡 MPS+IPC 复制或跨卡扩容，最后以五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ 静态编译并凭三条不变式守住输出语义等价。

但五元组终究只是纸面上的部署蓝图——在真实运行期，Coordinator 如何管理请求准入、副本绑定 $\beta_a$ 与代数防串扰？纯 IO 壳 `Stage` 如何做到对 5 类异构 Scheduler 完全透明？`MultiProcessPipelineRunner` 又如何按波次拉起与关停包含 `weight_share` 的多进程拓扑？带着这些问题，请翻开 [第 09 章：SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)。

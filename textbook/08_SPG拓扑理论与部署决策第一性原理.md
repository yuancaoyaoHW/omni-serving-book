# 第 08 章：SPG 拓扑理论与部署决策第一性原理

## 1. 为什么“1 个模块拆成 1 个进程”反而更慢？

**最优物理部署从来不是照抄论文架构图，而是同时向两个相反方向偏离它：把逐帧强反馈模块向内融合，把喂不饱 GPU 的轻量模块在同一张卡上向外复制。** `[B]`

**先盯住一组扎眼的实测数字。** 在单卡 H200 上运行 **Qwen3-TTS 1.7B Talker**，把并发度从 `c=1` 一口气拉高 16 倍到 `c=16`，结果却让人大跌眼镜 `[B]`：

| 并发度（Concurrency） | Decode Step 中位墙钟时间（Wall Time） | GPU 实际忙碌时间（GPU-Busy Time） | GPU 忙碌占比 | 每步 CUDA Kernel 发射数 |
| :---: | :---: | :---: | :---: | :---: |
| `c = 1` | `15.2 ms` | `6.4 ms` | `42.1%` `[D]` | — |
| `c = 16` | **`26.9 ms`** | **`7.2 ms`** | **`~27%`**（`7.2 / 26.9 = 26.8%`） | **`155` kernels/step** |

**看懂这组数字，就摸到了小模型声学推理的命门。** 并发度翻了 16 倍，GPU 真正做算术和访存的时间只涨了 `0.8 ms`（`6.4 → 7.2 ms`），可墙钟时间却暴涨了 `11.7 ms`（`15.2 → 26.9 ms`）！多出来的将近 **`20 ms`** 全耗在了 CPU 侧 Python 调度、**155 次 CUDA Kernel Launch**、主机同步与后处理上——GPU 有超过 `70%` 的时间都在空等，这就是典型的 **Host-side Dispatch Bound（主机发射受限）** `[B]`。

**更反直觉的是拓扑与 CUDA Graph 的耦合实验。** 在 `c=16` 下为 Qwen3-TTS 的 **Vocoder** 开启 CUDA Graph，居然测出两种截然相反的结果 `[B]`：
- **Vocoder 与 Talker 共享同一进程（默认）**：两次独立运行吞吐分别提速 **`+7.0%`** 和 **`+9.7%`**，平均 chunk 间延迟降低 **`10.0%`** 和 **`9.4%`**；
- **把 Vocoder 拆进独立 OS 进程（`--vocoder.process vocoder`）**：对完全相同的模型与硬件开完全相同的 CUDA Graph，端到端收益瞬间变成**近似中性** `[B]`！

原因极其朴素：同进程时，Vocoder 频繁的 Host 发射直接挤占了 Talker（本就是 Host-bound）紧缺的 CPU 提交通道，CUDA Graph 立刻释放了关键路径；拆出独立进程后，Vocoder 本就退出了 Talker 的 CPU 关键路径，在异步流缓冲掩盖下是否录图不再决定端到端墙钟 `[B][D]`。**脱离部署拓扑去孤立评判单个优化，极易得出误导性结论。**

**别把“同卡多副本（CUDA MPS + IPC 权重共享）”和“张量并行（TP）”混为一谈。** TP 是单副本太重或单请求太慢时，拿多张卡合算一次大矩阵乘法；同卡 MPS 多副本恰恰相反——当单实例太轻（如 `27%` GPU-busy）吃不饱一张卡时，在同一张 GPU 上并发跑 `2–3` 个独立进程喂满空闲 SM，同时用 CUDA IPC 让所有副本共享 **1 份只读权重**（单卡 H200 3 副本将 Qwen3-TTS 1.7B 推至 **`1.60×`**、CosyVoice3 推至 **`2.05×`**）`[B][D]`。

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒 SPG 速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [01 全模态模型解剖与计算特征](./01_全模态模型解剖与计算特征.md) · [04 Qwen3-Omni 多阶段推理六层优化复盘](./04_Qwen3-Omni多阶段推理六层优化复盘.md) → **本章** → 下游 [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) · [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **核心因果主链**：模型边同步粒度 / 模块 Host-vs-Device 瓶颈 / 常驻状态规模 → SPG 五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ 映射 → 融合消除逐帧同步、同卡 MPS+IPC 权重共享回收空闲 SM → 决定单卡密度与多卡扩展效率。
- **反事实警示（误配拓扑后果）**：若将存在逐拍反馈的 `talker` 与 `code predictor` 拆入两个独立进程，每帧音频都需额外支付一次跨调度器序列化与同步税；若对 GPU 忙碌率仅 `27%` 的 Host-bound 小模型盲目做跨卡 TP 而不做同卡 MPS 复制，单卡吞吐将长期卡在 SM 利用率 `< 30%` 的低谷；反之若对 Device-bound 大主干盲目做同卡复制，反而会因显存切片缩水与 SM 争抢导致吞吐倒退 `[B][D]`。
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注（如 H200 18 模型基准中的匿名 `OSS 1/2/3` 竞品名与版本）。

| 维度 | 核心结论与一手锚定事实 | 证据 |
| :--- | :--- | :---: |
| **核心批判** | 抛弃“单体引擎（异构批争抢）”与“1 模块 = 1 进程（架构直译式全解耦）”；最优物理部署同时向两个相反方向偏离模型声明：**融合**（Fusion）强反馈模块 + **复制**（Replication）欠饱和模块。 | `[B]` |
| **三大可测特征** | ① **同步粒度**（边属性：One-shot / Bufferable stream / Per-step feedback）决定能否切边界；② **瓶颈资源**（模块属性：Host-dispatch vs Device bound）决定调度与能否同卡复制；③ **常驻状态规模**（权重 + KV + 激活 + 流缓冲）决定 VRAM 预算。 | `[B]` |
| **定量铁证** | Qwen3-TTS 1.7B Talker（`c=1→16`）：中位步长 `15.2→26.9 ms`，GPU-busy 仅 `6.4→7.2 ms`；`c=16` 下每步 **`155` 个 kernel**，GPU 仅忙碌 **`~27%`**。Vocoder 开 CUDA Graph 在同进程提速 `+7.0% / +9.7%`，独立进程隔离后收益趋近**中性**。 | `[B]` |
| **形式化五元组** | $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$：逻辑 DAG $\mathcal{G}=(S,E)$、进程分组 $\pi$（`stages.<stage>.process`）、副本数 $r_\ell$（`processes.<group>.num_replicas`）、TP 数 $q_\ell$（`stages.<stage>.tp_size`）、设备放置 $\mu$（`gpu`/`replica_devices` + `gpu_memory_fraction`）。 | `[B][A]` |
| **同卡复制黑科技** | `replica_devices: [0, 0]` + `--mps on --weight-share on`：CUDA MPS 并发核函数 + Leader 经 CUDA IPC 共享不可变权重，Follower 保持 KV Cache / CUDA Graph / Sampler 私有；单卡 H200 3 副本令 Qwen3-TTS 1.7B 达 **`1.60×`**、CosyVoice3 达 **`2.05×`**。 | `[B][A]` |
| **H200 18 模型基准** | 单卡 H200 (141 GB)、各引擎默认单实例（MPS 关）、3 轮均值：`18/18` 吞吐第一（TTS `1.10×–3.68×`、ASR `1.16×–1.81×`、Qwen3-Omni `1.32×`、MiniCPM-o 4.5 `6.41×`），`9/10` TTS 流式 p95 TTFA 最低（MOSS-TTS Local 并列 `0.45 s`）。 | `[B][C][U]` |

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

</details>

### 1.1 既有三种部署范式为什么都会翻车？

当一条请求穿越多模态编码器、大语言主干（Thinker）、声学自回归头（Talker）、残差码本预测器（Code Predictor / MTP）和因果声码器（Vocoder）时，**每个模块拥有不同的常驻状态与推进节拍** `[B]`。把这套逻辑计算映射为物理阶段、进程边界、并行度与显存预算的整套决策，称为**执行策略**（Execution Strategy）`[B]`。既有系统普遍栽在**架构直译式执行**（Architecture-Transcribed Execution）的误区里 `[B]`：

| 既有部署范式 | 进程与调度器组织 | 核心系统瓶颈与失效机制 | 证据 |
| :--- | :--- | :--- | :---: |
| **单体引擎（Monolithic Engine）** | 1 进程 · 1 调度器 | 异构计算被迫共享同一批调度时钟：在 Qwen3-Omni 中，大 Batch 的 Thinker Prefill 直接阻塞延迟敏感的 Talker 首帧；Talker 极轻量的逐帧 Decode 又不断打碎 Thinker 的合并批。 | `[B]` |
| **完全按模块拆散（Architecture-Transcribed Full Disaggregation）** | 模型声明 $K$ 个模块就强拆 $K$ 个进程（如 5 进程 · 5 调度器） | 把模型类边界硬编码成 OS 进程边界。凡存在逐拍反馈（如 `Talker ↔ Code Predictor`）的边，**每生成 1 帧都要付一次跨进程同步与序列化税**；想合回来还得改引擎源码。 | `[B]` |
| **无原则声明式编排（Ad-hoc Orchestration）** | 允许用户手写任意 YAML 分组 | 把复杂系统性能调优甩给用户，缺乏可测量指标指导，只能盲目试错。 | `[B]` |

---

## 2. 上线前怎么定量决定“融合、拆进程、同卡复制还是跨卡”？

SGLang-Omni 给出了一套极克制的诊断框架：任意多阶段管线的最优物理拓扑，完全由**三个上线前可定量测量的计算特征**唯一决定 `[B]`：

| 可测量特征 | 归属对象 | 测量 / 获取手段 | 直接推导的拓扑决策 |
| :--- | :--- | :--- | :--- |
| **1. 同步粒度（Synchronization Granularity）** | 模块间有向边 $e \in E$ | 读取解码算法的数据依赖语义 | 决定某条边上**能不能切分 Stage / 进程边界** |
| **2. 瓶颈资源（Bottleneck Resource）** | 单个模块 / Stage | GPU 利用率计数器 + **GPU 调频检验（Frequency-Scaling Check）** | 决定批调度策略，以及**同卡加副本能否回收空闲算力** |
| **3. 常驻状态规模（Resident State Size）** | 单个模块 / Stage | 权重字节 + per-token KV + 峰值激活 + 流式缓冲 | 决定每阶段 **VRAM 预算**与单卡可容纳的副本上限 |

- **特征一 · 同步粒度定红线**：**One-shot handoff**（如编码器→Thinker，每请求只跨 1 次边界）最易拆分；**Bufferable stream**（如 Thinker→Talker→Code2Wav，允许缓冲异步消费）最适合跨进程流水；而 **Per-step feedback（逐拍反馈）**——例如 `Talker ↔ Code Predictor` 每 `48–80 ms` 声学帧就强耦合一次，算法上不收到反馈无法启动下一帧——**第一性原则是必须向内融合为单一 Stage**（如 `talker_ar`）`[B]`。
- **特征二 · 调频检验戳破 `nvidia-smi` 假象**：把 GPU 核心频率下调一档（如降频 20%）。若端到端步长几乎不变，说明被锁死在 **Host-side Dispatch Bound**（如 Qwen3-TTS 1.7B 的 `27%` GPU-busy）；若步长近线性拉长，才是真正的 **Device Compute / Memory Bandwidth Bound** `[B][D]`。
- **特征三 · 常驻状态算上限**：单阶段显存需求为 $M_s = M_{\text{weights}}(s) + M_{\text{KV}}(s, B_{\max}, L_{\max}) + M_{\text{act\_peak}}(s) + M_{\text{stream\_buf}}(s)$ `[B]`。

三特征联立，即得无歧义的 **SPG 拓扑决策树**：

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

---

## 3. SPG 五元组：怎样把部署策略变成“可编译、可证明等价”的一等对象？

为了做到“换部署拓扑不改一行模型代码”，SGLang-Omni 把固定的逻辑阶段图 $\mathcal{G}=(S, E)$ 与物理部署严格分离，用五元组完全刻画任意物理形态 `[B]`：

$$\mathcal{T} = (\mathcal{G}, \pi, r, q, \mu)$$

其中所有逐拍循环反馈都封进单个逻辑节点 $s \in S$ 内部，使 $\mathcal{G}$ 在架构上严格保持无环 DAG（面向多轮循环推理的 `UMMController` 通过在调度器内部维护状态实现，见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）；每条边 $e=(u \to v)$ 显式携带 One-shot / Stream 交付契约 `[B]`。五个分量的配置键映射如下 `[A][B]`：

| 符号 | 形式化定义 | SGLang-Omni 配置键 | 物理映射与硬约束 |
| :---: | :--- | :--- | :--- |
| $\mathcal{G}$ | 逻辑阶段 DAG $(S, E)$ | 模型 `config.py` 中的 `StageConfig` 列表与 `next`/`wait_for` 声明 | 拓扑唯一真相源；YAML/CLI 仅可按名覆写参数，禁止私自增删改 Stage 与路由边 `[B]`。 |
| $\pi$ | 分区映射 $\pi: S \to \mathcal{L}$，将逻辑 Stage 划分至逻辑进程组 | `stages.<stage>.process` | 非 TP Stage 必须显式指定 `process`；多个单 rank Stage 可共享同一 OS 进程与 CUDA Context，但保留各自独立 Scheduler；**TP Stage 独占其进程组** `[A][B]`。 |
| $r$ | 副本向量 $\{r_\ell\}_{\ell \in \mathcal{L}}$，定义每个逻辑进程组 $\ell$ 的副本数 | `processes.<group>.num_replicas` | **复制粒度是整个逻辑进程组而非单个 Stage**；同组 Stage 成套复制为 `<name>@r0`, `<name>@r1`, ... `[A][B]`。 |
| $q$ | 张量并行度向量 $\{q_\ell\}_{\ell \in \mathcal{L}}$，定义每个副本内的 TP rank 数 | `stages.<stage>.tp_size` | 物理进程集合为合法三元组 $(\ell, \text{replica}, \text{rank})$ 的笛卡尔积 `[B]`。 |
| $\mu$ | 放置映射 $\mu(p) = (h_p, d_p)$，分配宿主机 $h_p$ 与设备 $d_p$（GPU ID 或 CPU $\bot$） | `stages.<stage>.gpu`、`processes.<group>.replica_devices`、`gpu_memory_fraction` | 允许跨组或同组副本落同卡；同卡多进程必须在编译期强制校验 `gpu_memory_fraction` 总和 `[A][B]`。 |

### 3.1 实战展开：把 Qwen3-Omni 3 卡 YAML 编译成物理进程全景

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

经五元组 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 编译展开后的物理进程全景如下 `[B][D]`：

| 宿主机/设备 $d_p$ | 物理进程实例 $(\ell, \text{replica}, \text{rank})$ | 参数状态 ($r_\ell, q_\ell$) | 职责与显存预留 |
| :--- | :--- | :---: | :--- |
| **Host CPU** ($\bot$) | `preprocessing`、`decode` | $r=1, q=1$ | 多模态预处理与文本解码，不占 GPU 显存 |
| **GPU 0** | `image_encoder`、`audio_encoder`、`thinker` | $r=1, q=1$ | 视觉/音频编码 + 30B-A3B Thinker 独占首卡 |
| **GPU 1** | `talker_ar@r0`、`code2wav@r0` | $r=2, q=1$ | 副本 0 承载 Talker+Code Predictor 融合体（`0.123`）与声码器（`0.014`），合计占卡预算 `0.137` |
| **GPU 2** | `talker_ar@r1`、`code2wav@r1` | $r=2, q=1$ | 副本 1 同构镜像，合计占卡预算 `0.137` |

新请求 $a$ 抵达 Coordinator 时，准入模块为其锁定贯穿全生命周期的副本绑定 $\beta_a$（例如将 `talker_ar` 与 `code2wav` 统一绑定至 `@r1` 即 GPU 2）。此后载荷、音频流、完成信号乃至中途取消（Abort）全沿 $\beta_a$ 定向路由，让同卡 `talker_ar@r1 → code2wav@r1` 自动命中零拷贝 Direct CUDA IPC（详见 [第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)）`[B][D]`。

**为什么怎么变拓扑都不破坏输出正确性？** 一句话大白话：只要满足三条底线——“每张卡算得一样（I1）、同一请求从头到尾认准同一个副本不跳槽（I2）、跨卡管道按序送达不丢包（I3）”，无论怎么融合、拆进程、扩副本或开 MPS，最终吐给用户的文本和语音波形都与单机逻辑图分毫不差 `[B][D]`。

<details class="ch02-note">
<summary>核对启动前四步静态编译校验与因果序语义等价证明</summary>

- **启动前四步静态编译校验（`prepare_pipeline_runtime()`）** `[A][B]`：
  1. **解析 Stage 声明与进程归属**：校验模型 `config.py` 与 YAML/CLI 覆写，确保 TP Stage 不与其他 Stage 混居同一进程组；
  2. **无侵入展开副本**：因为模型路由（`next`、`route_fn`、`wait_for`）全按逻辑 Stage 名书写，运行时直接按 $r_\ell$ 展开为 `<stage>@r0 .. <stage>@r(r_l-1)`，零改模型代码；
  3. **校验设备放置、显存预算与不可拆边**：汇总同卡 `gpu_memory_fraction` 越界即报错；若某边契约声明传递进程内状态（process-local state），配置试图将两端拆入不同 `process` 时编译期直接拒绝启动；
  4. **物化通信端点**：按 $\mu(p)$ 预分配 ZMQ IPC Socket 路径（受 Unix `sun_path` 长度预算约束）与位置感知端点，打包为可 pickle 的 `StageWorkerProcessSpec` 分发给子进程。
- **三条不变式与结构归纳证明骨架** `[B][D]`：
  - **I1（本地忠实性）**：每个物理 Stage 实例严格忠实实现逻辑函数 $F_s$ 与本地状态转移 $x_s \mapsto x_s'$；
  - **I2（副本状态粘性）**：请求 $a$ 在任何逻辑 Stage 上的状态更新与输入交付固定归属同一副本绑定 $\beta_a$；
  - **I3（边契约守恒）**：无论底层走进程内引用、CUDA IPC、SHM 还是 Mooncake RDMA，每条边严格保持就绪条件、流内 FIFO 与完整交付语义。
  - 沿逻辑 DAG $\mathcal{G}$ 因果事件偏序做结构归纳：入口收到相同初始输入；归纳假设 $s$ 的全部前驱事件序列与逻辑执行一致，由 I3 得 $s$ 按同序收同输入 $I_s$，由 I2 得全部事件作用于同一副本状态 $x_s$，由 I1 得输出序列必然严格一致。

</details>

---

## 4. 七种部署拓扑怎么落位？重点拆解同卡 MPS + IPC 权重共享

基于同一套 SPG 五元组，SGLang-Omni 不引入任何特例引擎代码即可表达七种覆盖单卡密度到多机集群的全部主流部署形态 `[B]`：

| 拓扑模式 | SPG 五元组参数化 | 核心触发特征 | 核心机制与工程权衡 |
| :--- | :--- | :--- | :--- |
| **1. Feedback-Coupled Fusion（反馈耦合融合）** | 将强耦合模块合入单个 $s \in S$ | 边为 **Per-step feedback** | 通过 3 个模型 Hook 在单 Stage 内闭环反馈状态（① Prefill 初始化 ② Forward 前写入 ③ Backbone 与副头执行后更新，`FeedbackStrategy` 见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。例：Qwen3-Omni 合并 `talker` + `code predictor` 为 `talker_ar`，每帧省一次跨 Stage 同步 `[B]`。 |
| **2. Process Grouping（进程分组）** | 多个单 rank Stage 设为相同 `process` | 低开销进程内交接 / 避免单卡上下文时间片抢占 | 共享同一 OS 进程、Python 堆与 CUDA Context，但**各自保留独立 Scheduler 与计算循环**；编译期禁止拆分进程内状态边。例：Qwen3-TTS 默认 vocoder 与主干同进程（可 `--vocoder.process vocoder` 拆出）；单卡共置 Qwen3-Omni 将 `code2wav` 放在 `talker` 进程内的 **priority CUDA stream** 上 `[B]`。 |
| **3. Cross-GPU Replication（跨卡复制）** | 进程组 `num_replicas > 1` 且 `replica_devices` 指向不同卡 | **Device-bound** 阶段水平扩容 | 准入期固定绑定 $\beta_a$，同组 Stage 自动落同一副本。例：前节 Qwen3-Omni 3 卡拓扑，GPU 0 放 Thinker，GPU 1/2 各放一套 `talker_ar + code2wav` `[B]`。 |
| **4. Same-GPU Replication（同卡复制）** | `replica_devices: [0, 0]` + `--mps on --weight-share on` | **Host-bound + 小常驻状态** | **CUDA MPS** 并发执行多副本核函数；**CUDA IPC 权重共享**消除多份只读权重显存重复占用，KV Cache / Sampler / CUDA Graph / 缓冲保持副本私有 `[A][B]`。 |
| **5. EPD Disaggregation with TP（含 TP 的 EPD 分离）** | Encoder($q=1$)、Prefill($q>1$)、Decode($q>1$) 分属不同进程组 | Prefill 计算密集 vs Decode 访存密集 | Encoder 一次性交接 Prefill；同机布局兼容时，Prefill 各 rank 通过 **CUDA IPC** 把 KV shard 直传对应 Decode rank；TP 集合通信封在各副本内部 `[B]`。 |
| **6. EPD with Replication（含副本的 EPD）** | 各阶段组独立设 $r_\ell$ 与 $\mu$ | 各阶段吞吐配比失衡 | 官方 3 卡实例：**GPU 0** 放 3 个 Encoder；**GPU 1** 放 1 个 Prefill + 1 个 Decode；**GPU 2** 放另外 2 个 Decode，精细匹配 E:P:D 容量比 `[B]`。 |
| **7. Stage Offload（阶段卸载）** | $\mathcal{T}$ 与 $\beta_a$ 不变，同卡串行 Stage 轮换权重 | 串行阶段总权重超单卡 VRAM | 前置 Stage 完成后权重卸载至 Host，后置执行前加载。**关键边界：只搬权重不改拓扑与 $\beta_a$；KV Cache 始终留卡并计入 VRAM 预算** `[B]`。 |

### 4.1 深度拆解：同卡多副本为何必须 `--mps on --weight-share on` 双管齐下？

对于 Host-bound 且权重仅数 GB 的模型（Qwen3-TTS 1.7B、CosyVoice3 0.5B），如果只是粗暴地在同一张卡上起 3 个普通进程，会同时撞上两堵墙 `[B][D]`：
1. **GPU 上下文串行时间片墙**：不开 CUDA MPS，3 个独立 OS 进程的 CUDA Context 只能由驱动分时切换，难以在同一 SM 阵列上空间重叠；
2. **只读权重显存翻倍墙**：3 个进程各自加载完整 BF16 权重，白白浪费 $2\times$ 权重显存，直接挤压各副本的 KV Cache 与并发上限。

SGLang-Omni 用 **`--mps on --weight-share on`** 一次性打穿这两堵墙 `[A][B]`：按设备 UUID 托管 **CUDA MPS**（`mps: off / auto / on`）让小核函数硬件并发；同时让最低索引副本作为 **Leader** 率先加载完整权重并导出 **CUDA IPC 句柄**，**Follower** 用 dummy 权重建树后直接别名挂载 Leader 显存（零额外权重显存），而 **KV Cache、Sampler、CUDA Graph 与请求缓冲严格保持副本私有**。

单卡 H200 实测显示：3 副本将 **Qwen3-TTS 1.7B**（`c=96`）流式吞吐推至单实例的 **`1.60×`**，将 **CosyVoice3**（`c=48` vs `c=16`）非流式吞吐推至 **`2.05×`** `[B]`！

<details class="ch02-note">
<summary>核对 <code>weight_share=on</code> 源码硬约束与波次启停要求</summary>

- **四条源码校验硬约束** `[A]`：① 目标进程组仅包含单个 SGLang 引擎 Stage；② 满足 `tp=pp=1`；③ 显式固定 **`max_total_tokens`**（防止 Follower 启动时因显存探测差异造成不稳定）；④ 模型架构在已验证 allowlist 中，且编译期强制校验同卡所有副本的 `gpu_memory_fraction` 总和合法。
- **停机波次铁律** `[A][B]`：Leader 在全部 Follower 存活期间持有权重显存分配，因此 `shutdown_waves()` 严格保证**先停全部 Follower，最后停 Leader**（详见 [第 09 章](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)）。

</details>

试着在下方规划器中切换 Qwen3-TTS、CosyVoice3、Qwen3-Omni 与 Qwen-Image 预设，拖动副本数并开关 MPS 与 IPC 权重共享，直观观察省下的 VRAM 与饱和拐点：

```widget:spg-mps-planner
```

---

## 5. 单卡 H200 18 模型实测：数据怎么看，哪些坑不能踩？

在系统工程里，脱离实验条件背倍率毫无意义。下表完整还原 SGLang-Omni 官方 SPG 博客（2026-10-13）的 **单卡 H200（141 GB）18 模型背靠背评测**——注意全部引擎均以**默认单实例**（MPS 关）运行，尚未叠加同卡 3 副本 MPS+IPC 的额外 `1.60×–2.05×` 增益 `[B][C][U]`！

总体结论：**SGLang-Omni 在 18/18 全部模型上吞吐第一**，在 **9/10 TTS 模型上实现最低流式 p95 TTFA**（仅 MOSS-TTS Local 以 `0.45 s` 与最快竞品平手）`[B][C]`：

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
1. **为什么 Qwen3-TTS 1.7B Base（`25.3 req/s`）反而比 0.6B Base（`22.1 req/s`）更快？** 这恰恰印证了第 1 节的诊断：在 `c=16`、H200 上二者都远未吃满 GPU 算力，主导墙钟的是 Host 发射与生成步数分布差异，而非 FLOPs 规模 `[B][D]`。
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

SPG 三层拓扑把过去依赖手工试错的“多阶段模型部署艺术”，降维成了一套可测量、可验证的工程科学：先用**同步粒度**定融合边界，再用**瓶颈资源 + 常驻状态规模**定同卡 MPS+IPC 复制或跨卡扩容，最后以五元组 $\mathcal{T}=(\mathcal{G},\pi,r,q,\mu)$ 静态编译并凭三条不变式守住输出语义等价。

但五元组终究只是纸面上的部署蓝图——在真实运行期，Coordinator 如何管理请求准入、副本绑定 $\beta_a$ 与代数防串扰？纯 IO 壳 `Stage` 如何做到对 5 类异构 Scheduler 完全透明？`MultiProcessPipelineRunner` 又如何按波次拉起与关停包含 `weight_share` 的多进程拓扑？带着这些问题，请翻开 [第 09 章：SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md)。

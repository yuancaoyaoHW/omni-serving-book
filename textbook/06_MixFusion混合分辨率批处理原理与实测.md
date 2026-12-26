# 第 06 章：MixFusion 混合分辨率批处理原理与实测

## 1. 三张尺寸不同的图，怎样合批而不增加图像填充？

**先把各图的一维 token 序列按最大公约数切成等长行，堆成规则三维张量。在 Joint Attention 边界按原图拼回、隔离计算。** 这是 [vLLM-Omni 落地版 MixFusion](https://vllm.ai/blog/2026-12-07-mixfusion)的主要思想。`[B]`

**盯住队列里同时到达的三张 Qwen-Image 请求**（每 `16 × 16 px` 对应 `1` 个图像 token）：方形封面 `1024×1024`（**`4,096`** 项）、横版插画 `1024×768`（**`3,072`** 项）、竖版海报 `768×1024`（**`3,072`** 项）：
- **按尺寸拆开算？** 不同网格会分属不同兼容组。这样可以避免填充，但每组的矩阵乘规模更小，队首还可能出现等待。`[B]`
- **补零到最大图？** 三图有效位置共 10,240 个，补齐后共 12,288 个，新增 2,048 个填充位置。`[D]`
- **按最大公约数切块？** $\gcd(4096, 3072, 3072) = \mathbf{1024}$。三张图刚好零填充切成 `4 + 3 + 3 = 10` 条等长行，堆成规则三维张量 **`[10, 1024, D]`** 直接喂给所有 Linear / MLP / Norm；每到 Joint Attention 边界再按原图拼回完整序列并保留各自真实的 2D RoPE `[B]`！

**先厘清最容易混掉的两件事：**
1. **一维序列切片**保留每幅图的空间坐标和注意力范围。改变矩阵布局后仍可能产生浮点舍入差异。`[B]`
2. **先明确分母**。填充位置占补齐后总位置数的 `2048 / 12288 ≈ 16.7%`，相对有效位置数是 `2048 / 10240 = 20.0%`。两项比例只数图像 token，不能直接换算为总算力或延迟节省。`[D]`

**悬念留给 §3：如果突然插进来一张 `1328×1328` 的高分图怎么办？** `1328 ÷ 16 = 83`，而 **83 是质数**！它的 `6,889` 个 token 与 `1,024` 互质，会把最大公约数直接打穿成 `1`、碎裂出 `17,129` 个块——这就是 `fits_chunk_budget` 准入防线存在的全部理由 `[A][B]`。

<details class="ch02-note">
<summary>本章版本背景（PR #6711 / #11865）、系统坐标与 60 秒 MixFusion 速查卡</summary>

- **导读与演进背景**：承接 [第 05 章](./05_Diffusion_Runtime与Continuous_Batching.md) Step-Level Continuous Batching，拆解 vLLM-Omni v0.34.0（PR `#6711` / `#11865`，学术背景 PPoPP 2026 *MixFusion*）的混合分辨率步级批处理架构——涵盖 1D GCD 零填充切块、`fits_chunk_budget` 防碎片门控、双 Plan 解耦、逐请求 2D RoPE 保留与面向 CUDA / Ascend 910B1 的能力驱动三路 Attention 隔离。
- **证据分级约定**：`[A]` 官方源码/配置/API 文档 · `[B]` 官方论文/博客/设计文档 · `[C]` 社区/基准对比或学术参考 · `[D]` 第一性原理工程推导 · `[U]` 未公开/演进中。
- **全栈坐标**：`L2 · vLLM-Omni 运行时与 Diffusion` · 上游 [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) → **本章** → 下游 [07 Diffusion SP 与异构硬件](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) · [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **端到端实测锚点**：Qwen-Image（Eager BF16, TP=1, seq CFG=4.0）混合 4 图单步耗时在 **H200 下降 `13.7%`**（`793.1 → 684.4 ms`）、**Ascend 910B1 下降 `5.8%`**（`2635.0 → 2483.4 ms`，PR `#11865` 使同尺寸快路径再降 **`21.5%`**）；H200 端到端 HTTP 吞吐 **`+5.9%–6.6%`**，12 请求中位排队等待从 **`14.33 s` 暴降至 `0.63 s`** `[B]`。
- **反事实雪崩**：缺 `fits_chunk_budget` 门控混入 `1328²`（`6889` tokens）会把 GCD 打穿至 `1`、切出 `17,129` 个碎片 chunk 彻底击垮吞吐；混淆 `64×48` 与 `48×64`（同为 `3072` tokens）的 2D RoPE 网格会致空间结构崩坏。

**Infra 工程师 60 秒速查卡（Architecture Cheat Sheet） `[A][B]`**

| 维度 | 核心事实 / 参数 / 实测结论 | 证据 |
| :--- | :--- | :---: |
| **支持范围与历史** | 首次合入 vLLM-Omni **v0.34.0 / PR `#6711`**，同尺寸快路径由 **PR `#11865`** 补齐；学术背景见 **PPoPP 2026**（DOI `10.1145/3774934.3786420`）；当前唯一接入模型为 **Qwen-Image 文生图**（每 `16 × 16 px` 对应 `1` token：`VAE 8× × patch 2×`） | `[B][C]` |
| **核心切块公式** | 1D 图像 token 序列切片（**非 2D 空间 crop**）：$\text{chunk\_size} = \gcd(n_1,\dots,n_k)$，$\text{chunk\_count} = \sum_i \frac{b_i \cdot n_i}{\text{chunk\_size}}$；三图 `4096/3072/3072` 零填充堆叠为 **`[10, 1024, D]`** | `[B]` |
| **准入预算闸门** | `fits_chunk_budget` 联合检查运行批 + 候选请求：块长下限取各请求最大值，块数上限取最小值。默认 `mixfusion_min_chunk_tokens=256`、`mixfusion_max_chunks=128`；混入 `1328²`（`6889` tokens）致 GCD 跌至 `1`、`17,129` chunks 直接被拒 | `[A][B]` |
| **双 Plan 解耦** | 静态 **`_mixfusion_plan`**（仅声明 `MixFusionRoot` + `image_rope_prepare` / `img_mod` / `norm_out` 边界钩子）与动态 **`PackedExecutionPlan`**（形状与文本长度不变时跨步、跨 CFG 复用） | `[A][B]` |
| **3 路能力自适应 Attention** | ① **多文档 Varlen**（CUDA FlashAttn，`cu_seqlens`）；② **固定长 + Mask**（Ascend 910B1 `FLASH_ATTN` 图长分桶 + **PR `#11865`** 同长直连省去每层 gather/scatter）；③ **固定长无 Mask**（总长精确分组）。分桶仅限 Attention 内，其余全层维持 `[N_chunks, C, D]` | `[A][B]` |
| **关键实测红利** | • **H200 混合 4 图单步**：`793.1 → 684.4 ms`（**`-13.7%`**）；QKV/MLP 调用 `480 → 120`；kernels `17,116 → 6,976–6,982`；submission gap `155.6 → 4.5 ms`<br>• **H200 HTTP Serving**：吞吐 **`+5.9%–6.6%`**。**独立追踪**中 12 请求中位排队等待 **`14.33 s → 0.63 s`**；`512²` 快约 `9.5 s`、`1536²` 慢约 `9.0 s`<br>• **Ascend 910B1 混合 4 图**：`2635.0 → 2483.4 ms`（**`-5.8%`**）；同尺寸 4×`768²` 经 PR `#11865` 从 `2050.5 → 1608.9 ms`（**`-21.5%`**）<br>• **PSNR 质量**：混合中位 **`30.11 dB`**，与普通 batch-1 vs batch-4（`30.50 dB`）同量级 | `[B]` |
| **启动与限制** | `--enable-mixfusion` 需要步级执行。图像编辑、SP 或 CFG 并行不能用打包路径。服务端与 `diffusion_kv_mode=paged_scheduler` 同开时配置校验拒绝启动 | `[A][B]` |

</details>

---

## 2. 第一性原理：混合分辨率的“三难困境”与 DiT 计算二元性

[PPoPP 2026 原工作](https://ppopp26.sigplan.org/details/PPoPP-2026-papers/10/MixFusion-A-Patch-Level-Parallel-Serving-System-for-Mixed-Resolution-Diffusion-Model)研究了包含 patch 级缓存、在线延迟预测与 SLO 感知调度的完整系统，论文摘要报告的是服务目标满足率。[vLLM-Omni 的工程复盘](https://vllm.ai/blog/2026-12-07-mixfusion#sources-and-reproduction)评估的是按块共享计算和 FIFO 步级准入。[调度器源码](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/sched/base_scheduler.py#L224-L236)显示，在这里遇到暂时不能调度的队首请求会停止这轮扫描。本章表格采用工程版的单步时间、请求吞吐和等待时间。`[A][B]`

### 2.1 为什么 Naive Padding 与串行分组双双失效？

设想一台 H200 或 Ascend 910B1 正在服务 Qwen-Image 文生图请求，队列里瞬间涌入 3 条不同画幅的请求：
- **样本 A（方形封面）**：`1024×1024`（`64×64 = 4096` 个图像 tokens）
- **样本 B（横版插画）**：`1024×768`（`64×48 = 3072` 个图像 tokens）
- **样本 C（竖版海报）**：`768×1024`（`48×64 = 3072` 个图像 tokens）

比较下面三种朴素实现，分别观察矩阵规模、填充位置和代码改动。`[B][D]`

1. **陷阱一：按分辨率严格分组串行（Ordinary Step Batching）**
   - 普通 `StepBatchSamplingParamsKey` 把 `height`、`width`、`resolution` 纳入兼容性键（[第 05 章 3.3 节](./05_Diffusion_Runtime与Continuous_Batching.md)）。哪怕 A、B、C 完全共用同一套 DiT 权重、同一 CFG 策略与同一 LoRA，也会被硬拆成三个极小的单图/双图批次串行执行。
   - 单图小批可能使矩阵乘效率下降，队列也可能等待。后文的 17,116 个 kernel 来自四图 Nsight 测试，14.33 秒来自独立的 12 请求调度追踪。这里的三图仅用于推演布局。
2. **陷阱二：Naive Padding 补齐至批内最大长度**
   - 把 B、C 从 3,072 个位置补到 4,096 个位置，新增填充相对有效 token 为 20.0%，占补齐后总位置的 16.7%。`[D]`
   - 再看两张相差较大的图。`512²` 和 `1536²` 各有 1,024 和 9,216 个位置。小图独自补齐后，8,192 个填充位置约占该行的 88.9%。若两行一起统计，填充比例为 `8192 / (2 × 9216) ≈ 44.4%`。按尺寸分组的普通基线本身没有这部分图像填充。`[D]`
3. **陷阱三：Flat 1D 扁平流 `[sum(tokens), D]` 的侵入代价**
   - 数学上，把所有图像的 tokens 压成一条一维超长序列 `[10240, D]` 既无 padding 又能合并 GEMM；但代价比想象中大得多：**模型内部每一个 Block、Modulation、Norm 和位置编码模块都默认输入是三维 `[batch_rows, seq_tokens, D]`**。若全面改成扁平流，就必须在整套模型的每一层里透传样本边界与逐 token 条件索引，维护成本极高且极易破坏上游模型兼容性 `[B]`。

### 2.2 破局钥匙：DiT 架构的二元计算特征

MixFusion 抓住了一个在所有 DiT（Diffusion Transformer）中普遍成立的结构性事实——Transformer 层内的全部算子可以一刀切分为两大类 `[B]`：

| 算子类别 | 代表层 | 跨样本依赖关系 | 批处理自由度 |
| :--- | :--- | :--- | :--- |
| **Token-wise 独立运算** | Linear 投影、QKV 投影、MLP/FFN、LayerNorm / RMSNorm、Modulation（AdaLN） | **零跨 token 依赖**：每个 token 只依赖自身隐藏向量、归属请求的 timestep 调制向量与 2D RoPE | **完全可以打散重组为任意规则等长行**，合并为超大型 GEMM 吃满矩阵算力！ |
| **Token-interaction 运算** | Joint Attention（图像 token + 对应文本 token 的联合注意力） | **强样本内全连接依赖**：必须覆盖单张图像的全部完整图像 tokens 与对应的文本 tokens，严禁跨样本泄露 | 只能在 Attention 算子边界内部做**逻辑重组与严格样本隔离**，算完立即散射回合并块布局 |

这就引出了 MixFusion 的神来之笔：**既然不能用 Padding（浪费算力），又不想全模型改 Flat 1D（入侵代码），那就对所有图像的 1D token 序列求最大公约数（GCD），切成严格等长、零填充的等宽行，堆叠成规则三维张量 `[num_chunks, chunk_size, D]`！** `[B]`

---

## 3. 核心算法：1D Token 序列 GCD 切块与准入预算门控

### 3.1 关键澄清：1D 序列切片 ≠ 2D 空间裁剪（Spatial Cropping）

阅读 MixFusion 时必须先纠偏一个直觉误区：**MixFusion 里的 Chunk 是“展平后的一维图像 token 序列切片”，绝对不是“把画布切成几块独立去噪的 2D 图像裁剪块（crops）”** `[B]`。

- **如果是 2D 独立裁剪**：每块各自做局部注意力，拼回整图时会出现拼接缝隙与全局语义割裂；
- **MixFusion 的 1D 序列切片**：只是把已经展平的 latent token 序列按固定长度折行堆叠，以便在 Linear / MLP / Norm 层共享 3D GEMM；每到一层 Joint Attention 边界，属于同一张图的全部 chunks 都会与该图的文本 tokens **重新拼接为完整的全局单样本序列**，带着各自精确的 2D RoPE 坐标完成 100% 全局注意力，数学上与单图独立去噪完全等价 `[B]`！

### 3.2 六步打包执行流（One Batch, Six Steps）逐行演练

以 Qwen-Image 为例，VAE 空间下采样因子为 `8`，latent patch size 为 `2`，因此输出图像每轴每 $8 \times 2 = 16\text{ px}$ 对应 `1` 个 DiT 图像 token `[B]`。沿用上一节的三图批次 **A / B / C**（设每条请求文本长 128 tokens）：

| 样本 | 输出分辨率 $W \times H$ | Latent Token 网格（宽 × 高） | 图像 Token 总数 $n_i$ | GCD 切分行数（`chunk_size=1024`） | 完整 Joint Attention 逻辑序列长（含 128 文本） |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **A（方形）** | `1024×1024` | `64×64` | `4096` | `4` 行（`A0, A1, A2, A3`） | `128 + 4096 = 4224` |
| **B（横版）** | `1024×768` | `64×48` | `3072` | `3` 行（`B0, B1, B2`） | `128 + 3072 = 3200` |
| **C（竖版）** | `768×1024` | `48×64` | `3072` | `3` 行（`C0, C1, C2`） | `128 + 3072 = 3200` |

单个去噪步内，MixFusion 严格流经以下 **6 个阶段** `[B]`：

1. **统计各请求图像 Token 总数**：测得三张图的真实图像 token 数为 $n_A = 4096,\; n_B = 3072,\; n_C = 3072$。
2. **计算 GCD 块长与总块数**：
   $$\text{chunk\_size} = \gcd(n_1, \dots, n_k) = \gcd(4096, 3072, 3072) = 1024$$
   $$\text{chunk\_count} = \sum_{i=1}^{k} \frac{b_i \cdot n_i}{\text{chunk\_size}} = \frac{4096}{1024} + \frac{3072}{1024} + \frac{3072}{1024} = 4 + 3 + 3 = 10$$
   其中 $b_i$ 为请求 $i$ 包含的图像数 `[B]`。
3. **零填充切片**：将 A 切为 4 条长 1024 的切片（`A0..A3`），B 切为 3 条（`B0..B2`），C 切为 3 条（`C0..C2`），**零字节图像 padding**。
4. **规则三维堆叠（Chunk-Stacking）**：将 10 条切片沿第 0 维堆叠为规则三维张量 **`[10, 1024, D]`**，贯穿整个 Transformer Block 中所有 token-wise 层（Linear、QKV 投影、Norm、MLP、Modulation），原封不动沿用 Qwen-Image 原生 `[rows, tokens, features]` 3D 算子接口 `[B]`。
5. **Joint Attention 边界重组与严格隔离**：在每一层 Joint Attention 入口，将 A 的 128 文本 tokens 与 `A0..A3` 拼回长度 `4224` 的完整逻辑序列（B、C 同理各拼回 `3200`），按后端能力完成严格样本内隔离的注意力计算，随后立即把图像输出散射回 `[10, 1024, D]`、把文本输出还原回按请求排列的 `[3, 128, D]` 文本流 `[A][B]`。
6. **Transformer 末尾解包还原**：全部 Block 跑完后，依据 `PackedExecutionPlan` 记录的块归属映射，将各样本对应的 chunks 沿序列维重新拼接——A 拼回 `4096`，B 拼回 `3072`，C 拼回 `3072`——还原为**每请求一个预测张量的列表**，严格按原 `request_id` 交回 `step_scheduler` 更新各自私有 latents `[A][B]`。

```mermaid
flowchart TB
    subgraph IN["1-3. 异构输入与零填充 GCD 切片 (gcd = 1024)"]
        A["Req A: 1024x1024\n64x64 = 4096 tok -> A0..A3"]
        B["Req B: 1024x768\n64x48 = 3072 tok -> B0..B2"]
        C["Req C: 768x1024\n48x64 = 3072 tok -> C0..C2"]
    end

    STACK["4. 规则 3D 堆叠张量: [10, 1024, D]\n(零 Padding! 原生 3D 接口贯穿 Linear / Norm / MLP / Modulation)"]
    ATTN["5. Joint Attention 边界重组与能力自适应隔离\nA: 128+4096=4224 | B: 128+3072=3200 | C: 128+3072=3200\n(CUDA Varlen cu_seqlens / Ascend 图长分桶 + Mask / 无 Mask 精确分组)"]
    SCAT["散射回 [10, 1024, D] 图像流 + [3, 128, D] 文本流\n继续后续 Block 直到末尾"]
    UNPACK["6. PackedExecutionPlan 末尾解包还原\nReq A: [4096, D] | Req B: [3072, D] | Req C: [3072, D]"]

    A & B & C --> STACK --> ATTN --> SCAT --> UNPACK
```

> **为什么选 GCD 而不是调优某种固定块长？** `[B]`  
> 选用最大公约数的唯一工程动机是在**零 padding 前提下最小化 chunk 行数**，而并非为了针对某个硬件做 kernel autotuning。官方团队做了独立消融实验，在固定相同批次上分别强制使用 `chunk_size = 256`、`512`、`1024`，结果不仅数值输出完全一致，而且三者之间并没有明显的耗时胜者 `[B]`。

---

### 3.3 `fits_chunk_budget` 准入预算闸门与 `1328²` 互质反例

GCD 切块有一个天然的数论软肋：**如果两个分辨率的 token 数互质（或最大公约数极小），GCD 会瞬间塌缩！**

假设上述 A/B/C（`4096 / 3072 / 3072`）正在批内运行，此时等待队列队首来了一张 **`1328×1328`** 的高分图像 `[B]`：
- 按每 `16 px = 1 token` 计算，单边长 $1328 / 16 = 83$（注意：**83 是质数！**）；
- 图像 token 总数为 $n_D = 83 \times 83 = 6889$；
- 由于 $6889 = 83^2$ 与 $1024 = 2^{10}$ 互质：
  $$\gcd(4096,\; 3072,\; 3072,\; 6889) = 1$$
  $$\text{chunk\_count} = 4096 + 3072 + 3072 + 6889 = 17{,}129 \text{ chunks!}$$

如果盲目把 `1328²` 塞进当前批次，张量会碎裂成 `[17129, 1, D]`——调制参数被复制 17,129 份、RoPE 查表与重组索引爆炸、内存局部性荡然无存！

[fits_chunk_budget 实现](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/scheduling.py#L37-L51)计算运行中请求和候选请求联合后的预算。令 $n_i$ 为每张图的 token 数，$b_i$ 为请求中的图数，$m_i$ 和 $M_i$ 分别为该请求的最小块长和最大块数。`[A]`
- **块长**。$g = \gcd(n_1,\ldots,n_k)$ 必须满足 $g \ge \max_i m_i$。要让每个请求都接受同一个块长，就得满足最大的下限。默认下限为 256 tokens。
- **块数**。$\sum_i b_i(n_i/g) \le \min_i M_i$。总块数不能超过任何一个请求的上限。默认上限为 128 块。

| 函数输入（每请求 1 张图） | 块长 | 块数 | 判定 |
| :--- | ---: | ---: | :--- |
| 4096、3072、3072，默认限制 | 1024 | 10 | 通过 |
| 上例再加 6889，默认限制 | 1 | 17,129 | 不能加入当前批，后续可重新尝试 |
| 4096、1536，最小块长分别为 1024、256，上限均为 128 | 512 | 11 | 拒绝。512 小于 1024，虽满足较小的 256 仍不够 |

**移出请求会怎样？** 若 `prepare_encode` 失败后剩下非空子集，GCD 不减，总块数不增。与此同时，块长下限的最大值不增，块数上限的最小值不减。因此移除请求不会使原先通过的预算失效。`[D]`

读者可以通过下方交互式切块计算器，自由勾选不同分辨率（特别是勾选 `1328²` 观察 GCD 崩塌！），并在 CUDA FlashAttention 与 Ascend 910B1 后端间实时切换查看打包张量形状与注意力路由：

```widget:mixfusion-gcd
```

---

## 4. 深入架构内部：双 Plan 解耦、调制/2D RoPE 保留与三路 Attention 隔离

### 4.1 静态 `_mixfusion_plan` vs 动态 `PackedExecutionPlan` 与六层框架

MixFusion 复用并延展了 [第 07 章](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) `_sp_plan` 的声明式钩子哲学，把**静态模型边界声明**与**动态批次执行布局**彻底解耦，令模型主干代码几乎零感知 `[A][B]`：

1. **静态模型级声明 `_mixfusion_plan`**：只在 Transformer 类上声明 4 处极简布局切换边界（以 Qwen-Image 为例）`[A][B]`：
   - 根节点配置 **`MixFusionRoot`** + **`MixFusionImageRequest(default_true_cfg_scale=4.0)`**，同时显式声明安全护栏：`disabled_if=("zero_cond_t",)`、`required_inputs=("img_shapes", "txt_seq_lens")`、`unsupported_inputs=("image_latents",)`；
   - **`image_rope_prepare`** 挂 **`MixFusionChunkOutputs`**（负责逐请求生成真实 2D RoPE 再切块堆叠）；
   - **`transformer_blocks.*.img_mod`** 挂 **`MixFusionExpandRows`**（负责按各样本块数复制调制参数）；
   - **`norm_out`** 挂 **`MixFusionExpandArg(arg_name="conditioning_embedding")`**（输出归一化层条件嵌入同样按块行展开）。
2. **动态批次级布局 `PackedExecutionPlan`**：由 `ChunkedJointAdapter` 在真实准备好的 latents 上实测计算 GCD 生成，记录 chunk 归属、序列边界与 gather/scatter 索引。只要当前批内**有序 latent 形状、文本宽度与真实文本长度均未变化**，该计划就能**跨多个去噪步、跨 CFG 正/负两路分支持续缓存复用**；一旦有请求插队到达、早退离开、顺序重排或文本长度变动，缓存立刻失效重建 `[A][B]`。

整套框架分布于 `vllm_omni/diffusion/mixfusion/` 与 `hooks/mixfusion.py` 六个职责清晰的层次中；单条请求的生命周期串线十分顺畅：**启动期（L6）完成校验接线 → 调度期（L1）凭轻量几何信息放行并仅向 Worker 下发 `use_mixfusion` 布尔信号 → 执行期（L2→L3→L4）按实测 GCD 动态构建并缓存 `PackedExecutionPlan`、借惰性钩子零填充堆叠为 `[N, C, D]` → 仅在注意力边界（L5）按后端能力隔离计算后散射还原** `[A][B]`。

<details class="ch02-note">
<summary>核对 MixFusion 六层源码模块与符号映射表</summary>

| 层次 | 核心模块与符号 | 核心职责与不变量 |
| :--- | :--- | :--- |
| **1. Scheduler Policy** | `mixfusion/scheduling.py` + `StepScheduler` | 宿主机无文本编码/无设备张量的轻量几何预处理（`MixFusionRequestInfo`）、放宽分辨率键（`relax_step_batch_key`）、整批 `fits_chunk_budget` 准入；向 Worker **仅发布布尔标志 `use_mixfusion`**（绝不跨 IPC 发布 chunk size 或张量映射表） |
| **2. Driver** | `mixfusion/driver.py` (`MixFusionDriver`, `MixFusionStep`) | 执行前核验真实图像/token 计数与运行时兼容性，激活/恢复 `MixFusionStep` 并调用常规 `pipeline.denoise_step`；坚持 **fail-closed 原则**——调度后若实测形状或能力不符直接抛错，绝不静默拆批回退 |
| **3. Hooks & Plan Types** | `hooks/mixfusion.py`, `mixfusion/plan.py` | 在模型边界挂载惰性前向钩子；当不存在已激活（armed）的 `MixFusionStep` 时，自动退化为零开销普通稠密前向 |
| **4. Chunked Packing** | `mixfusion/chunked.py` (`ChunkedJointAdapter`), `execution_plan.py` | 实测 GCD、构造与缓存 `PackedExecutionPlan`、逐请求触发 RoPE 边界、chunk 切片堆叠与末尾输出还原 |
| **5. Joint Attention** | `Attention.forward` + `mixfusion/packed_attention.py` | 检测 `MIXFUSION_PLAN_KEY` 进行分流重组，按后端能力自动分发至三条隔离路由 |
| **6. Startup Wiring** | `mixfusion/setup.py`, `mixfusion/request.py` | 启动期强校验：在不支持 `supports_mixfusion` 的管道上或与 `diffusion_kv_mode=paged_scheduler` 同开时直接拒绝服务端启动；CLI `--enable-mixfusion` 自动开启 `step_execution`；请求级 `extra_args={"enable_mixfusion": True}` 在不支持管道上安全退化为 no-op |

</details>

> **扩展性设计 `[A][B]`**：对于无法用上述声明式边界表达的其他模型布局族（如拼接图文单流块，或带前缀 KV 的类 LLM 统一序列），开发者无需按每个模型硬编码特判，只需实现 **`MixFusionAdapter`** 协议并配合 **`MixFusionReplaceOutput`** 钩子即可按布局族扩展。

---

### 4.2 调制归属展开与“同长度异形状”的 2D RoPE 保留

把三张不同画幅的图像压进 `[10, 1024, D]` 之后，必须解决两个保真度难题，否则生成出来的只会是一团乱码 `[B]`：

#### 1. 逐请求 Timestep 调制归属（Modulation Ownership）
在 Step-Level Continuous Batching 下，A、B、C 三张图不仅尺寸不同，甚至可能处于不同的去噪步（例如 A 在第 15 步、B 在第 2 步、C 在第 8 步）！MixFusion 让每条请求的 timestep/conditioning 调制参数只计算一次（输出行数等于 `num_requests = 3`，即 $s_A, s_B, s_C$），随后在 `img_mod` 与 `norm_out` 边界由 `MixFusionExpandRows` / `MixFusionExpandArg` 按各自 chunk 行数复制展开，对齐到 `[10, 1024, D]` `[A][B]`：
```text
Chunk Rows [0..3] :  A0  A1  A2  A3   <--   sA, sA, sA, sA   (Req A timestep)
Chunk Rows [4..6] :  B0  B1  B2       <--   sB, sB, sB       (Req B timestep)
Chunk Rows [7..9] :  C0  C1  C2       <--   sC, sC, sC       (Req C timestep)
```

#### 2. 逐请求真实 2D RoPE：破解“同 token 数、异空间网格”陷阱
仔细看样本 B（`1024×768` → **`64×48`**）和样本 C（`768×1024` → **`48×64`**）：两者的图像 token 总数**完全相等（都是 `3072`）**，但二维高宽网格互为转置！如果按 token 总数或 chunk 维度粗暴生成位置编码，横版图和竖版图的空间坐标系就会彻底错乱 `[B]`。

MixFusion 复用与 `_sp_plan` 的 `split_output` 相同的模型边界 `image_rope_prepare`（挂 `MixFusionChunkOutputs`），用一种构造上不可能出错的方式彻底根治该问题 `[A][B]`：
1. 框架对批内的每一条请求，用其**真实独立的几何参数 `(hidden_states, img_shapes)`** 各自单独调用一次 `image_rope_prepare`，从根源上保证每张图的二维旋转位置频率表与单图独立执行 100% 一致；
2. 随后将每个请求的 `hidden_states` 与图像位置频率 `vid_freqs` 沿 chunk 维度切片堆叠，形成**逐行（per-row）RoPE 表**——`[10, 1024, ...]` 中的每一 chunk 行都携带着专属于它自己的真实二维空间坐标！而文本频率 `txt_freqs` 则标记为 `PerRequestOutput()` 按请求维堆叠（`3` 行）；
3. **RoPE 算子路径约束**：正因为文本流有 `num_requests = 3` 行而图像流有 `num_chunks = 10` 行，二者行数不等，无法共享同一张合并查表，因此框架在 MixFusion 激活时会**显式跳过融合的 joint QK-norm-RoPE 查表路径**；SDPA eager 参考路径则保留 FP32 复数 RoPE 计算（原生支持 per-row 表），并在任何文本/图像拼接发生之前统一汇入 packed attention 边界 `[A][B]`。

---

### 4.3 能力驱动的三路 Attention 隔离（CUDA vs Ascend 910B1）

**Attention 是整个模型里唯一感知 packed 布局的算子边界**，由框架在 `Attention.forward` 与 `mixfusion/packed_attention.py` 中全权接管 `[A][B]`：
- 在已激活的 `MixFusionStep` 下，图像 Q/K/V 通过常规位置参数传入，文本流放入 `extra[MIXFUSION_STREAMS_KEY]`，当前批计划放入 `extra[MIXFUSION_PLAN_KEY]`。
- 当 `Attention.forward` 重入调用底层注意力内核时，会主动剥离 `MIXFUSION_PLAN_KEY`；若意外检测到嵌套携带 plan key 的递归调用，直接抛错拦截 `[A][B]`。
- 最精彩的系统设计在于：**路由分流严格依据底层 Attention 后端上报的能力（Capability-Driven），绝不硬编码硬件厂商名！** `[B]`

| 路由分级 | 后端能力声明 | 典型代表 | 样本隔离与内核执行方式 |
| :--- | :--- | :--- | :--- |
| **路线 1：多文档 Varlen** | 声明支持多文档 varlen（且 KV 量化策略校验兼容 varlen） | **NVIDIA CUDA FlashAttention** `[B]` | 将所有样本重组后的完整序列首尾拼成单一扁平缓冲，构造累积长度向量 **`cu_seqlens = [0, 4224, 7424, 10624]`**，**仅用 1 次 packed varlen kernel** 完成全部样本计算，以累积偏移硬隔离注意力矩阵 `[A][B]` |
| **路线 2：固定长度 + Mask** | 声明支持 attention mask，但**不声明**多文档 varlen | **Ascend 910B1 `FLASH_ATTN`**（`flash_attn.py#L357` 仅上报 mask）、及部分仅 mask CUDA 后端 `[A][B]` | **按相同图像 token 长度分桶**：A 独占 `4096` 桶；B 与 C 共享 `3072` 桶，但保持**独立 batch 行与独立 2D RoPE**！桶内只对不等长文本补零并附加 key mask（计算前将 padded 文本流 Q/K/V 显式清零以保输出恒零），key mask 首次构造后随当前布局缓存复用。<br>**同图长直连快路径（PR `#11865`）**：当批内所有图像 token 长度相等时（例如 4×`768²` 对照组），直接把 chunk 流 reshape 为 batch 行并与文本流拼接，**彻底省去每层 Transformer 的 per-document gather/scatter 拷贝**，且保证所有输出流在投影前连续（覆盖 CFG 正负双分支）`[A][B]` |
| **路线 3：固定长度无 Mask** | 既不支持 varlen 也不支持 mask | 无 mask 稠密参考后端 `[B]` | 按**完全相等的文本 + 图像总长**精确分组执行，无需任何 mask `[B]` |

> **关键架构辨析**：即使在 Ascend 910B1 上走了路线 2（按图像长度分桶），**分桶也严格局限于 Attention 算子内部**！一旦离开 Attention 输出散射回 `[10, 1024, D]`，后续所有的 Linear、MLP、Norm 与 Modulation 依然全程保持全局 chunk-stacked 合并大 GEMM，绝不会退化为按尺寸分组串行去噪 `[B]`。

---

## 5. 单步、端到端和像素一致性分别测到什么？

以下数据来自 [vLLM-Omni 官方 MixFusion 博客](https://vllm.ai/blog/2026-12-07-mixfusion)。单步测试采用 Qwen-Image、Eager BF16、TP=1、顺序 CFG=4.0，计时包含组批与两次 CFG 前向。H200 和 910B1 的实现版本见表中说明。`[B]`

### 5.1 单步去噪延迟与显存：H200 vs Ascend 910B1

| 硬件与软件栈基线 | 4 图负载组合 | Ordinary → MixFusion 单步耗时 | 变化率 | 峰值显存 / 关键工程注解 |
| :--- | :--- | :---: | :---: | :--- |
| **NVIDIA H200**<br>（FlashAttention, commit `f56cd71`） | 混合 4 图：`512²`, `1024×768`, `768×1024`, `1024²` | `793.1 ms → 684.4 ms` | **`−13.7%`** | `52.83 → 53.38 GiB`（仅 `+0.55 GiB`）；独立 12 组未插桩复现同样录得 **`−13.0%`** `[B]` |
| **NVIDIA H200**（同尺寸对照） | 均匀 4 图：四张 `768²` | `543.3 ms → 547.3 ms` | `+0.7%` | `53.22 → 53.22 GiB`（均匀尺寸本就可直接静态合批，MixFusion 几乎零开销）`[B]` |
| **Ascend 910B1**<br>（PyTorch/torch-npu 2.10, MindIE-SD 3.3.0, `bb35947` + PR `#11865` `57b4214`） | 混合 4 图：同上 4 种分辨率 | `2635.0 ms → 2483.4 ms` | **`−5.8%`** | 走路线 2（masked fixed-length 图长分桶）依然在所有非 Attention 层收获显著 GEMM 合并收益 `[B]` |
| **Ascend 910B1**（同尺寸对照 + PR `#11865` 收益） | 均匀 4 图：四张 `768²` | `1607.2 ms → 1608.9 ms` | **`+0.1%`** | 早期实现因同长也要走逐层 gather/scatter 耗时高达 `2050.5 ms`；**PR `#11865`** 直接保留 batch 行并缓存文本 mask，将其压降至 `1608.9 ms`（**`−21.5%`**），且 20 步去噪后 8 张图的 latent/误差/PNG 保持一致 `[B]` |

### 5.2 钱花在了哪里？H200 Nsight Systems 与孤立算子归因

单步削减 `13.7%` 耗时究竟来自“更少的 padding”还是“更少的算子发射”？前面已证明普通分组本来就零 padding，Nsight Systems 与固定权重 Graph Replay 消融实验揭开了真正的加速来源 `[B]`：

| 剖析维度 | Ordinary 串行分组 | MixFusion GCD 合并 | 降幅 / 机制解释 |
| :--- | :---: | :---: | :--- |
| **单步 QKV 投影 & MLP 调用次数** | `480` 次 | **`120` 次** | **`−75.0%`**（4 张图跨 60 层原本各调 1 次 → 合并为全局大矩阵乘）`[B]` |
| **Graph Replay 纯 GEMM 算子增益**（等 token 数合并） | 独立小矩阵 | 合并大矩阵 | `11,264` tokens 时 QKV / MLP 缩 **`3.2% / 3.6%`**；小图 **`704` tokens** 时大幅缩短 **`22.1% / 40.5%`** `[B]` |
| **单步 GPU Kernel 总启动数**（3 组配对 Nsight Profile） | `17,116` 个 | **`6,976–6,982` 个** | **`~−59%`**，大幅消除小算子碎片化 `[B]` |
| **宿主机中位提交空隙（Submission Gap）** | **`155.6 ms`** | **`4.5 ms`** | **`−97.1%`**！该指标测量进入下一次主机提交 API 前的间隙，不能直接等同于 GPU 空闲 `[B]` |

**如何解释收益？** 单算子测试显示小矩阵合并后耗时减少，Nsight 也记录到内核次数减少、提交更连续。整步还包含布局转换和注意力执行，不能把不同实验的降幅相加。`[B][D]`

### 5.3 端到端 HTTP Serving 实测与“小图快、大图慢”的延迟权衡

[H200 HTTP 回放与图 5](https://vllm.ai/blog/2026-12-07-mixfusion#serving-throughput-and-earlier-admission)使用批次上限 4、客户端并发 4，每种模式每轮重放 32 条请求，两轮对调顺序，共 128 条均成功。表中另列一组**独立的 12 请求调度追踪**，两边都按步调度，比较普通批处理和 MixFusion 对混合分辨率的准入。`[B]`

| 评测维度 | Ordinary Step Batching | MixFusion | 变化与系统洞察 |
| :--- | :---: | :---: | :--- |
| **Round 1 吞吐 / 中位延迟** | `0.1519 req/s` / `22.90 s` | **`0.1620 req/s`** / **`21.30 s`** | 吞吐 **`+6.6%`**，中位延迟降 `1.60 s` `[B]` |
| **Round 2 吞吐 / 中位延迟** | `0.1532 req/s` / `22.74 s` | **`0.1622 req/s`** / **`21.26 s`** | 吞吐 **`+5.9%`**，中位延迟降 `1.48 s`（换序复现稳定）`[B]` |
| **12 请求调度追踪**（共 300 个去噪步） | 总步执行 `245` 次<br>平均批大小 `1.22`<br>中位排队等待 **`14.33 s`** | 总步执行 **`93` 次**<br>平均批大小 **`3.23`**<br>中位排队等待 **`0.63 s`** | 步执行次数压减 **62%**，平均批成员数为原来的 **2.65 倍**，**排队等待暴降 95.6%！** `[B]` |
| **分分辨率中位端到端延迟：小图 `512²`** | `29.9–30.3 s` | **`20.5–20.6 s`** | **提速约 9.5 s（约 −31%）**：摆脱被大图堵在 FIFO 队尾的命运 `[B]` |
| **分分辨率中位端到端延迟：大图 `1536²`** | **`40.5–40.7 s`** | `49.5–49.6 s` | **变慢约 9.0 s（约 +22%）**：共批成员共享每步耗时，原本独占 GPU 的大图现在须与同批小图分摊单步算力 `[B]` |

> [!TIP]
> **部署建议**。大图在这组 HTTP 回放中的中位延迟增加约 9 秒。若 1536² 业务对尾延迟敏感，可将其路由到独立副本池，关闭 MixFusion 后单独测试[序列并行](./07_Diffusion_Sequence_Parallel与异构硬件实现.md)。同一执行路径上 SP 会阻止混分打包。`[A][D]`

### 5.4 像素级数值一致性与 PSNR 的边界

[官方数值验证](https://vllm.ai/blog/2026-12-07-mixfusion#numerical-validation)包含 286 项 CPU 测试、12,288 组准入用例和 20 组注意力参考种子。全模型以相同初始状态在 H200 上对照 8 个提示和 2 组种子，每组比较 16 张图的 float RGB 输出。25 dB 仅是历史数值参考线。`[B]`

| 对比组 | 样本数 | PSNR 最小值 | PSNR 中位数 | 结论解读 |
| :--- | :---: | :---: | :---: | :--- |
| **混合分辨率**：MixFusion vs Ordinary | 16 | `22.15 dB` | **`30.11 dB`** | 中位数高于参考线，最低值低于参考线 `[B]` |
| **均匀 `768²`**：MixFusion vs Ordinary batch-4 | 16 | `17.28 dB` | **`31.09 dB`** | 中位数超过 31 dB `[B]` |
| **均匀 768² 对照**：普通 batch-1 vs 普通 batch-4 | 16 | `16.63 dB` | **`30.50 dB`** | 普通路径只改变批次大小也产生差异 `[B]` |

PSNR 测量像素一致性。上述样本无法单独证明结构保持或语义一致。上线前应固定提示和初始噪声，逐对核查提示遵循、结构、伪影和偏好，优先检查低分样本。`[D]`

---

## 6. 生产部署配置与当前功能互斥边界

开启 MixFusion 的生产启动命令非常简洁（启用 `--enable-mixfusion` 会自动打开 `step_execution`）`[B]`：

```bash
vllm serve Qwen/Qwen-Image \
  --omni \
  --port 8091 \
  --enable-mixfusion \
  --max-num-seqs 4 \
  --mixfusion-min-chunk-tokens 256 \
  --mixfusion-max-chunks 128
```

启动校验失败和成功启动后退回普通路径的表现不同。可对照以下六项检查日志与最终路径。
1. **模型覆盖**：当前仅 **Qwen-Image 文生图** 原生接入 `_mixfusion_plan`；其他管道不启用（请求级 `extra_args={"enable_mixfusion": True}` 在不支持管道上安全退化为 no-op，而服务端 `--enable-mixfusion` 会直接报错拒绝）`[B]`。
2. **图像编辑/条件参考图**：输入包含 `image_latents` 或 `zero_cond_t` 时自动退出 MixFusion 退化为常规稠密路径（由 `_mixfusion_plan` 静态声明 `disabled_if` 与 `unsupported_inputs` 守卫）`[A][B]`。
3. **序列并行**。若 `sequence_parallel_size > 1`，[能力检查](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L124-L134)会禁用打包布局。未取得打包配置时，[调度器保留普通准入](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L154-L164)。`[A]`
4. **CFG 并行**。测试支持顺序 CFG。`cfg_parallel_size > 1` 同样会阻止打包。`[A][B]`
5. **调度器分页 KV**。同时配置 `--enable-mixfusion` 和 `diffusion_kv_mode=paged_scheduler` 会在[配置检查](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/setup.py#L44-L61)时拒绝启动。`[A]`
6. **冲突前向钩子**：若模型同时挂载了冲突的前向钩子（例如 Step Mode 下本就不支持的 Diffusion Cache 钩子），不允许启用 MixFusion `[B]`。

---

## 7. 小结与承上启下

MixFusion 以 GCD 组织等长行，用预算约束避免碎片，并保留每张图的空间坐标与注意力边界。四图混合时，单步时间在 H200 和 Ascend 910B1 分别下降 13.7% 和 5.8%。910B1 的 21.5% 来自同尺寸快路径与早期实现的对比。线上还需看实际尺寸分布与分档延迟。`[B][D]`

但当我们面对单张就极其庞大的 `1536×1536` 超清图像，或者单条请求动辄数万 token 的 `1280×720 × 121 帧` 视频生成（如 Wan2.2、MiniMax-H3）时，**单张卡连压低单请求延迟或装下激活显存都力不从心**——这时必须把单条超长序列拆到多张 GPU/NPU 上并行计算。下一章 [第 07 章：Diffusion Sequence Parallel 与异构硬件实现](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) 将彻底剖析 Ulysses、UAA、Ring、Hybrid USP 与 2D Ulysses×AllGather-KV 五大序列并行算法，并深入硅片底层对比 **NVIDIA CUDA 零 SM Copy-Engine 重叠** 与 **Huawei Ascend NPU Triton-Ascend / NPUSHMEM / 非对称侧流 HCCL** 的硬核实现差异。

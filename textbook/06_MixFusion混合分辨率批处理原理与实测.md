# 第 06 章：MixFusion 混合分辨率批处理原理与实测

## 1. 三张尺寸不同的图，怎样零浪费塞进同一个 Batch？

**不补零，也不改模型主干代码：先把各图的一维 token 序列按最大公约数切成等长行堆成规则三维张量，只在 Joint Attention 边界按原图拼回隔离计算。** 这就是 MixFusion 的全部核心直觉 `[B]`。

**盯住队列里同时到达的三张 Qwen-Image 请求**（每 `16 px` = `1` 个图像 token）：方形封面 `1024×1024`（**`4,096`** 项）、横版插画 `1024×768`（**`3,072`** 项）、竖版海报 `768×1024`（**`3,072`** 项）：
- **按尺寸拆开算？** 60 层 Transformer 被迫发射 **`17,116`** 个碎核，CPU 提交空泡高达 **`155.6 ms`**，后排请求在 FIFO 队列里干等 **`14.33 s`** `[B]`；
- **补零对齐到最大图？** 总长度从 `10,240` 暴涨到 `12,288`，相对真实 token 凭空多烧 **`+20.0%`** 额外无效算力（即占补零后总算力的 **`16.7%`**）；若混进 `512²` 和 `1536²`，浪费更是飙到 **`89%`** `[B][D]`；
- **按最大公约数切块？** $\gcd(4096, 3072, 3072) = \mathbf{1024}$。三张图刚好零填充切成 `4 + 3 + 3 = 10` 条等长行，堆成规则三维张量 **`[10, 1024, D]`** 直接喂给所有 Linear / MLP / Norm；每到 Joint Attention 边界再按原图拼回完整序列并保留各自真实的 2D RoPE `[B]`！

**先厘清最容易混掉的两件事：**
1. **1D 序列切片 ≠ 2D 空间裁剪（Spatial Cropping）**：MixFusion 切的只是展平后的一维序列行，每层注意力依然看得到整张图的全部 token，数学上与单图独立去噪完全等价 `[B]`。
2. **`16.7%` 省算力 vs `+20.0%` 填充浪费**：三图场景里，相对补零后的 `12,288` token，MixFusion 省掉了 **`16.7%`**（$2048/12288$）的总算力；换个分母看，它避免了相对真实 `10,240` token 额外多出 **`+20.0%`**（$2048/10240$）的无效补零开销 `[D]`。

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
| **支持范围与历史** | 首次合入 vLLM-Omni **v0.34.0 / PR `#6711`**，同尺寸快路径由 **PR `#11865`** 补齐；学术背景见 **PPoPP 2026**（DOI `10.1145/3774934.3786420`）；当前唯一接入模型为 **Qwen-Image 文生图**（每 `16 px` = `1` token：`VAE 8× × patch 2×`） | `[B][C]` |
| **核心切块公式** | 1D 图像 token 序列切片（**非 2D 空间 crop**）：$\text{chunk\_size} = \gcd(n_1,\dots,n_k)$，$\text{chunk\_count} = \sum_i \frac{b_i \cdot n_i}{\text{chunk\_size}}$；三图 `4096/3072/3072` 零填充堆叠为 **`[10, 1024, D]`** | `[B]` |
| **准入预算闸门** | `fits_chunk_budget` 联合检查运行批 + 候选请求：默认 `mixfusion_min_chunk_tokens=256`、`mixfusion_max_chunks=128`；混入 `1328²`（`6889` tokens）致 GCD 跌至 `1`、`17,129` chunks 直接被拒 | `[A][B]` |
| **双 Plan 解耦** | 静态 **`_mixfusion_plan`**（仅声明 `MixFusionRoot` + `image_rope_prepare` / `img_mod` / `norm_out` 边界钩子）与动态 **`PackedExecutionPlan`**（形状与文本长度不变时跨步、跨 CFG 复用） | `[A][B]` |
| **3 路能力自适应 Attention** | ① **多文档 Varlen**（CUDA FlashAttn，`cu_seqlens`）；② **固定长 + Mask**（Ascend 910B1 `FLASH_ATTN` 图长分桶 + **PR `#11865`** 同长直连省去每层 gather/scatter）；③ **固定长无 Mask**（总长精确分组）。分桶仅限 Attention 内，其余全层维持 `[N_chunks, C, D]` | `[A][B]` |
| **关键实测红利** | • **H200 混合 4 图单步**：`793.1 → 684.4 ms`（**`-13.7%`**）；QKV/MLP 调用 `480 → 120`；kernels `17,116 → 6,976–6,982`；submission gap `155.6 → 4.5 ms`<br>• **H200 HTTP Serving**：吞吐 **`+5.9%–6.6%`**；12 请求中位排队等待 **`14.33 s → 0.63 s`**；`512²` 快约 `9.5 s`、`1536²` 慢约 `9.0 s`<br>• **Ascend 910B1 混合 4 图**：`2635.0 → 2483.4 ms`（**`-5.8%`**）；同尺寸 4×`768²` 经 PR `#11865` 从 `2050.5 → 1608.9 ms`（**`-21.5%`**）<br>• **PSNR 质量**：混合中位 **`30.11 dB`**，与普通 batch-1 vs batch-4（`30.50 dB`）同量级 | `[B]` |
| **启动 CLI 与互斥约束** | `vllm serve Qwen/Qwen-Image --omni --port 8091 --enable-mixfusion --max-num-seqs 4 --mixfusion-min-chunk-tokens 256 --mixfusion-max-chunks 128`（自动开启 `step_execution`）；**不支持**图像编辑（`image_latents`/`zero_cond_t`）、`SP > 1`、CFG 并行、以及服务端 `diffusion_kv_mode=paged_scheduler` | `[A][B]` |

</details>

---

## 2. 第一性原理：混合分辨率的“三难困境”与 DiT 计算二元性

### 2.1 为什么 Naive Padding 与串行分组双双失效？

设想一台 H200 或 Ascend 910B1 正在服务 Qwen-Image 文生图请求，队列里瞬间涌入 3 条不同画幅的请求：
- **样本 A（方形封面）**：`1024×1024`（`64×64 = 4096` 个图像 tokens）
- **样本 B（横版插画）**：`1024×768`（`64×48 = 3072` 个图像 tokens）
- **样本 C（竖版海报）**：`768×1024`（`48×64 = 3072` 个图像 tokens）

在传统扩散引擎中，工程师只有两种朴素选择，却都落入严重的性能陷阱 `[B][D]`：

1. **陷阱一：按分辨率严格分组串行（Ordinary Step Batching）**
   - 普通 `StepBatchSamplingParamsKey` 把 `height`、`width`、`resolution` 纳入兼容性键（[第 05 章 3.3 节](./05_Diffusion_Runtime与Continuous_Batching.md)）。哪怕 A、B、C 完全共用同一套 DiT 权重、同一 CFG 策略与同一 LoRA，也会被硬拆成三个极小的单图/双图批次串行执行。
   - **双重恶果**：① 在 FIFO 准入策略下触发严重的**队头阻塞（HOL Blocking）**，后排请求空等十余秒；② 每张小图独自跑一遍 60 层 Transformer，GEMM 矩阵行数过小导致 Tensor Core / Cube 单元严重吃不饱，同时 Python 侧疯狂提交成千上万个微核——Nsight Systems 实测 4 图混合串行单步竟需发射 **`17,116` 个 GPU kernel**，宿主机提交间隙（submission gap）高达 **`155.6 ms`** `[B]`！
2. **陷阱二：Naive Padding 补齐至批内最大长度**
   - 如果把 B（`3072`）和 C（`3072`）强行补零填充到与 A（`4096`）等长，总图像 token 位置将从 $4096 + 3072 + 3072 = 10{,}240$ 暴涨到 $3 \times 4096 = 12{,}288$——相对有效 token 凭空多出 **`+20.0%`** 的纯无效算力（即占补零后总算力的 **`16.7%`**）`[B][D]`！
   - 更致命的是：**普通按分辨率分组本来就没有一丁点图像 padding**。如果你的合批方案靠引入 20% 甚至 50%（当 `512²` = `1024` tokens 与 `1536²` = `9216` tokens 同批时，padding 浪费高达 89%！）的冗余计算来换取算子合并，最终往往反倒比串行分组更慢 `[B][D]`！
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

| 样本 | 输出分辨率 $H \times W$ | Latent Token 网格 | 图像 Token 总数 $n_i$ | GCD 切分行数（`chunk_size=1024`） | 完整 Joint Attention 逻辑序列长（含 128 文本） |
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

为此，Scheduler 在准入阶段设立了硬性预算守门员——公共谓词 **`fits_chunk_budget`** `[A][B]`：
- 联合检验**当前全部运行中请求 + 候选请求**合并后的切块形态，必须同时满足两条硬约束：
  1. **最小块长下限**：$\text{chunk\_size} \ge \min(\texttt{mixfusion\_min\_chunk\_tokens})$（默认 **`256 tokens`**）；
  2. **最大块数上限**：$\text{chunk\_count} \le \min(\texttt{mixfusion\_max\_chunks})$（默认 **`128 chunks`**）。
- 面对 `1328²`（`chunk_size = 1 < 256` 且 `chunk_count = 17,129 > 128`），`fits_chunk_budget` 立即返回 `False`，将该请求拒于当前批之外，留在等待队列中按 FIFO 顺序在后续单独执行 `[B]`。
- **优雅的单调安全性质（Monotonic Safety）** `[B][D]`：如果某个已通过预算审查的请求在 `prepare_encode` 准备阶段意外失败并被移出批次，剩余子集的 $\gcd$ **只可能保持不变或增大**，总 $\text{chunk\_count}$ **只可能减少**——因此移除异常请求**绝不可能恶化或破坏已批准的切块预算**，调度器无需回滚重审！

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

## 5. 完整实测 Benchmark、Nsight 归因剖析与 PSNR 质量验证

所有实测数据严格取自 vLLM 官方 MixFusion 博客（`vllm.ai/blog/2026-12-07-mixfusion`），统一模型与基准设定为：**Qwen-Image，Eager BF16，TP=1，Sequential CFG=4.0** `[B]`。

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
| **宿主机中位提交空隙（Submission Gap）** | **`155.6 ms`** | **`4.5 ms`** | **`−97.1%`**！设备计算时间线几乎彻底填满，消灭 Python 侧发射气泡 `[B]` |

**核心系统启示 `[B][D]`**：在大型 DiT 上，MixFusion 的加速是**算子合并（小图 GEMM 效率跃升 22%–40%）与消除 CPU/Launch 税（Submission Gap 狂砍 97%）的双重叠加**！

### 5.3 端到端 HTTP Serving 实测与“小图快、大图慢”的延迟权衡

在 H200 上搭建真实在线 HTTP Serving 评测：batch 上限 `4`、并发客户端 `4`、每轮回放 `32` 条混合分辨率请求（均匀覆盖 `512²`、`768²`、`1024²`、`1536²`），两轮反转模式顺序共 `128` 条请求 100% 成功 `[B]`：

| 评测维度 | Ordinary Step Batching | MixFusion | 变化与系统洞察 |
| :--- | :---: | :---: | :--- |
| **Round 1 吞吐 / 中位延迟** | `0.1519 req/s` / `22.90 s` | **`0.1620 req/s`** / **`21.30 s`** | 吞吐 **`+6.6%`**，中位延迟降 `1.60 s` `[B]` |
| **Round 2 吞吐 / 中位延迟** | `0.1532 req/s` / `22.74 s` | **`0.1622 req/s`** / **`21.26 s`** | 吞吐 **`+5.9%`**，中位延迟降 `1.48 s`（换序复现稳定）`[B]` |
| **12 请求调度追踪**（共 300 个去噪步） | 总步执行 `245` 次<br>平均批大小 `1.22`<br>中位排队等待 **`14.33 s`** | 总步执行 **`93` 次**<br>平均批大小 **`3.23`**<br>中位排队等待 **`0.63 s`** | 步执行次数压减 **62%**，批利用率提升 **2.65×**，**排队等待暴降 95.6%！** `[B]` |
| **分分辨率中位端到端延迟：小图 `512²`** | `29.9–30.3 s` | **`20.5–20.6 s`** | **提速约 9.5 s（约 −31%）**：摆脱被大图堵在 FIFO 队尾的命运 `[B]` |
| **分分辨率中位端到端延迟：大图 `1536²`** | **`40.5–40.7 s`** | `49.5–49.6 s` | **变慢约 9.0 s（约 +22%）**：共批成员共享每步耗时，原本独占 GPU 的大图现在须与同批小图分摊单步算力 `[B]` |

> [!TIP]
> **线上 SLA 设计提醒**：MixFusion 并非在每个尺寸上都无条件降延迟——它用“降低总排队时间 + 提升全系统吞吐 + 显著提速小图”换取了“超大图在满载共批时的单请求延迟小幅上浮”。如果业务对 `1536²` 存在极严苛的 VIP 低延迟 SLA，应考虑使用 [第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) 的专用隔离副本池或叠加 [第 07 章](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) 的 Sequence Parallelism。

### 5.4 数值一致性与 PSNR 质量验证

打散重组 token、跳过融合 QK-norm-RoPE 查表、在 CUDA 上改走 varlen FlashAttention 后，生成图像质量会不会出现肉眼可见的偏移？官方团队先通过 **286 项 CPU 单元测试、12,288 组准入边界用例与 20 组注意力参考种子**完成确定性验证，再在 H200 完整模型 float RGB 输出上跨 `8 prompts × 2 seeds`（每组 `16` 张图，以 `25 dB` 作为历史数值参考线）测得 PSNR 分布 `[B]`：

| 对比组 | 样本数 | PSNR 最小值 | PSNR 中位数 | 结论解读 |
| :--- | :---: | :---: | :---: | :--- |
| **混合分辨率**：MixFusion vs Ordinary | 16 | `22.15 dB` | **`30.11 dB`** | 高保真一致，无结构/语义漂移 `[B]` |
| **均匀 `768²`**：MixFusion vs Ordinary batch-4 | 16 | `17.28 dB` | **`31.09 dB`** | 中位数超过 31 dB `[B]` |
| **对照基线**：普通 batch-1 vs 普通 batch-4（均 `768²`） | 16 | `16.63 dB` | **`30.50 dB`** | **决定性证据**：MixFusion 引入的 BF16 舍入差异（源于联合注意力与矩阵布局差异）与普通批处理自身改变 batch size 产生的数值漂移处于**完全同一量级**，且相同配置重复运行输出严格一致 `[B]` |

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

部署前务必核对当前架构下的六条明确互斥/退化边界（驱动层遵循 fail-closed 原则，绝不静默出错）`[A][B]`：
1. **模型覆盖**：当前仅 **Qwen-Image 文生图** 原生接入 `_mixfusion_plan`；其他管道不启用（请求级 `extra_args={"enable_mixfusion": True}` 在不支持管道上安全退化为 no-op，而服务端 `--enable-mixfusion` 会直接报错拒绝）`[B]`。
2. **图像编辑/条件参考图**：输入包含 `image_latents` 或 `zero_cond_t` 时自动退出 MixFusion 退化为常规稠密路径（由 `_mixfusion_plan` 静态声明 `disabled_if` 与 `unsupported_inputs` 守卫）`[A][B]`。
3. **Sequence Parallelism 互斥**：当前 MixFusion **暂不支持与 `SP > 1` 组合**——单卡吞吐靠 MixFusion，多卡超大图低延迟靠 SP（详见下一章）`[B]`。
4. **CFG 并行互斥**：支持顺序 true-CFG（`default_true_cfg_scale=4.0`），暂不支持跨卡 CFG 并行 `[B]`。
5. **Paged Diffusion KV 互斥**：服务端配置期若同时开启 `--enable-mixfusion` 与 `diffusion_kv_mode=paged_scheduler`，直接报错拒绝启动 `[B]`。
6. **冲突前向钩子**：若模型同时挂载了冲突的前向钩子（例如 Step Mode 下本就不支持的 Diffusion Cache 钩子），不允许启用 MixFusion `[B]`。

---

## 7. 小结与承上启下

MixFusion 解决的是“**单卡上把多条不同尺寸请求榨满吞吐与压低排队等待**”的横向并发难题：利用 1D 序列 GCD 切块保住 3D GEMM 契约、用 `fits_chunk_budget` 挡住互质分辨率碎片、用 `image_rope_prepare` 守住 2D 空间坐标、并用能力自适应三路 Attention 同时拿下 H200（`-13.7%`）与 Ascend 910B1（`-5.8%` / PR `#11865` `-21.5%`）。

但当我们面对单张就极其庞大的 `1536×1536` 超清图像，或者单条请求动辄数万 token 的 `1280×720 × 121 帧` 视频生成（如 Wan2.2、MiniMax-H3）时，**单张卡连压低单请求延迟或装下激活显存都力不从心**——这时必须把单条超长序列拆到多张 GPU/NPU 上并行计算。下一章 [第 07 章：Diffusion Sequence Parallel 与异构硬件实现](./07_Diffusion_Sequence_Parallel与异构硬件实现.md) 将彻底剖析 Ulysses、UAA、Ring、Hybrid USP 与 2D Ulysses×AllGather-KV 五大序列并行算法，并深入硅片底层对比 **NVIDIA CUDA 零 SM Copy-Engine 重叠** 与 **Huawei Ascend NPU Triton-Ascend / NPUSHMEM / 非对称侧流 HCCL** 的硬核实现差异。

# 第 07 章：Diffusion Sequence Parallel 与异构硬件实现

> **导读定位**：[第 05 章](./05_Diffusion_Runtime与Continuous_Batching.md) 与 [第 06 章](./06_MixFusion混合分辨率批处理原理与实测.md) 解决了单卡维度上的多请求步级插队与混合分辨率吞吐榨取；但当面对单条请求就高达数千至数万 token 的超高清图像（如 `1536×1536`）与长时视频生成（如 `1280×720 × 121 帧`）时，二次方复杂度 $O(S^2)$ 的全局时空注意力瞬间击穿单卡延迟与显存天花板。本章深入剖析 vLLM-Omni 的 **Sequence Parallelism（SP，对应 Diffusers 中的 Context Parallelism）**：从非侵入式 `_sp_plan` 钩子与正交注意力策略工厂，到 Ulysses / UAA / Ring / Hybrid USP / 2D Ulysses×AllGather-KV 五大算法机理，最终落脚于**硬件级通信-计算重叠对决**——全面对比 **NVIDIA CUDA 零 SM Copy-Engine（DMA + Stream Memory Ops）** 与 **Huawei Ascend NPU（Triton-Ascend + NPUSHMEM + 非对称侧流 HCCL 与 A5 引擎约束）** 的底层实现差异。
>
> **证据分级约定**（贯穿全书）：`[A]` 官方源码/配置/API 文档直接证实；`[B]` 官方论文/博客/设计文档证实；`[C]` 社区/基准对比或学术参考；`[D]` 第一性原理工程推导；`[U]` 未公开/演进中/缺失信息（严禁编造）。

---

> **系统定位锚（Macro ↔ Micro）**
> - **全栈坐标与上下游**：`L2 · vLLM-Omni Diffusion / L4 · 硬件与并行实现` · 上游 [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) · [06 MixFusion 混合分辨率批处理](./06_MixFusion混合分辨率批处理原理与实测.md) → **本章** → 下游 [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md) · [附录 工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md)
> - **服务的因果主链**：超清图文/视频 $O(S^2)$ 注意力与激活显存墙 → 三轴并行 $\text{sp\_size}=U\times R\times A$ 与非侵入式 `_sp_plan` → 传统 NCCL 集合通信抢占 SM 拖慢 Attention → CUDA 零 SM Copy-Engine DMA 重叠 vs Ascend NPU 非对称侧流 HCCL（`NPU Event` / `Work.wait()` + `3 MiB` 门限 + `[2,10,2]` 异构分块）
> - **端到端实测锚点**：高分图像/视频 SP 提供 **`1.5×–3.6×`** 加速 `[B]`；Qwen-Image `1536²`/35-step（4×H100 `Ulysses2+CFG2`）单图延迟从 `23.60 s → 8.22 s`（**`2.87×`** 且降单卡峰值显存 `~10.6 GiB`），叠加 Cache-DiT 达 `5.20 s`（**`4.54×`**）`[B]`；Wan2.2-I2V-A14B `832×480` 81f（2×H100 `USP2+HSDP`）从 `26.20 s → 18.04 s`（**`1.45×`**）`[B]`
> - **反事实雪崩（缺省/写坏后果）**：在 Ascend NPU 侧流重叠中若误用 `NPU Event` 等待异步 HCCL（侧流→计算流），由于事件不观测 `async_op=True` HCCL 任务，计算流会读到未写完的脏通信缓冲导致静默出乱图；在 Ascend A5 上若将 `hccl_expansion_mode=3` (AIV) 与 `ulysses_overlap_chunks > 0` 同开，会触及硬件调度互斥并在建组前 fail-fast；开启 CUDA/Device Graph Capture 时，CUDA 与 NPU 的 Ulysses 重叠均会被强制禁用

---

## 1. 本章技术目标与 60 秒速查卡

读完本章后，你将能够：

1. **掌握非侵入式模型切分与正交并行策略架构**：理解 `_sp_plan` 的三大标准注入模式、为什么钩子无法拦截 `forward()` 内的内联操作（及 Z-Image `UnifiedPrepare` 子模块提取解法），以及 `ParallelAttentionStrategy` 与 `AttentionImpl` 如何实现完全正交解耦 `[A][B]`。
2. **穿透五大 Sequence Parallel 算法的张量变换与边界约束**：精算 Ulysses（含 `VLLM_OMNI_PACKED_QKV=1` 与 ROCm Triton staging）、实验性 `advanced_uaa`（对比 `auto_pad=True`，走通 Z-Image-Turbo 30 头在 `U=4` 下的切分）、Ring Attention（`valid_kv_length` 与 `try_fused_ring_merge`）、Hybrid USP（强制 post-Ulysses 等长 `S_global`）以及 2D `Ulysses × AllGather-KV`（`p % U` / `p // U` rank 布局与 `defer_joint=True`）`[A][B]`。
3. **直击硅片底层：CUDA 零 SM Copy-Engine vs Ascend NPU 工程差异**：彻底看懂 NVIDIA CUDA 上如何用 `cudaMemcpy2DAsync` + `cuStreamWriteValue32`/`WaitValue32`（Ulysses）与双缓冲 NVLink DMA（Ring `VLLM_OMNI_RING_CE_TRANSPORT=1`）实现 **0 SM 抢占重叠**；并对比 Ascend NPU 如何以 **Triton-Ascend + NPUSHMEM**、**异步侧流 HCCL + `NPU Event`/`Work.wait()` 非对称同步**、`0.2 ms` / `3 MiB` 阈值、`[2, 10, 2]` 异构头分块与 A5 `hccl_expansion_mode` 顺应 NPU 硬件特性榨取性能 `[A][B]`。

### Infra 工程师 60 秒速查卡（Architecture Cheat Sheet） `[A][B]`

| 维度 | 核心公式 / 符号 / 硬件规则 | 证据 |
| :--- | :--- | :---: |
| **三轴总并行度** | $\text{sp\_size} = \text{ulysses\_degree} \times \text{ring\_degree} \times \text{allgather\_degree}$；不支持三轴同开（`Ulysses × AllGather-KV` 强制 `ring_degree=1`） | `[A][B]` |
| **模型非侵入注入** | 推荐声明类属性 **`_sp_plan`**（`SequenceParallelInput` / `SequenceParallelOutput` 挂前向钩子）；`forward()` 内联 `torch.cat`/`reshape` 须抽出子模块（如 `UnifiedPrepare`）；动态条件切分用显式 `sp_shard()` / `sp_gather()` | `[A][B]` |
| **头数/序列不整除解法** | **`ulysses_mode="advanced_uaa"`**（实验性）：`@torch.compiler.disable` `_all_gather_int()` 变长交换 + 内部临时头维填充（如 Z-Image-Turbo 30 头配 `U=4`），优于仅修序列且依赖 mask 的 `auto_pad=True` | `[A][B]` |
| **Packed QKV 融合通信** | **`VLLM_OMNI_PACKED_QKV=1`**（默认关）：`[world_size, B, S_local, H_local, 3, D]` 将 3 次正向 A2A 合并为 1 次（须实测 staging 拷贝代价）；ROCm 实验性 **`VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`** 用 Triton 1 pack + 1 unpack 替代 3+3 拷贝 | `[A][B]` |
| **CUDA 零 SM 重叠** | • **Ulysses (`--ulysses-overlap-chunks N`)**：`CEOverlapUlysses` 走 per-peer 流 DMA `cudaMemcpy2DAsync` + **0 SM `cuStreamWriteValue32`/`WaitValue32`**；本卡行留计算流防饿死；首调 bit-identical `VERDICTS` 守卫<br>• **Ring (`VLLM_OMNI_RING_CE_TRANSPORT=1`)**：NVLink 双缓冲 DMA `[2 slots][K,V][B,S_local,H,D]`（Wan2.2 720p `R=8` 仅 387 MB/卡），`FREE`/`READY` 零 staging 乒乓 | `[A][B]` |
| **Ascend NPU 四大特化** | ① 对称内存 **`NPUUlyssesSymmetricMemory`**：Python + **Triton-Ascend** + **NPUSHMEM** (`cann-shmem`)，限 eager / strict Ulysses / 单 HCCS 域全 `WORLD` rank（拒配 AllGather-KV）<br>② 侧流重叠 **`NPUOverlapUlysses`**：独立 `torch.npu.Stream` 发异步 HCCL，跨流同步**非对称**（计算→侧流用 **`NPU Event`**，侧流→计算必须用 **`Work.wait()`**）<br>③ 启动税防护：单次 HCCL 固定 **`~0.2 ms`**，单 peer 单张量 **`< 3 MiB`** 自动跳过均分重叠；支持异构分块 **`ulysses_overlap_chunk_sizes`**（如 14 头配 **`[2, 10, 2]`**）<br>④ 引擎互斥：Ascend A5 上 **`hccl_expansion_mode=3` (AIV)** 强制 `ulysses_overlap_chunks=0`，开重叠须设 **`2` (AICPU)** | `[A][B]` |
| **Graph Capture 互斥** | **开启 Graph Capture 会同时禁用 CUDA 与 Ascend NPU 两种 Ulysses 重叠** | `[B]` |

---

## 2. 为什么超清图文与视频生成必须依赖 Sequence Parallel？

在 [第 06 章](./06_MixFusion混合分辨率批处理原理与实测.md) 中，单张 `512²` 图像仅有 `1024` 个 token，单张 H200 甚至可以一次吞下 4 张混批。但一旦分辨率跃升至超清图像或长时视频，序列长度 $S$ 会呈爆发式膨胀 `[B][D]`：

- **超清图像**：Qwen-Image `1536×1536`（`96×96` 网格）单图即达 `9,216` tokens，在单卡 H100 上跑 35 步去噪需长达 **`23.60 s`**，峰值显存飙升至 **`65,118 MiB`** `[B]`；
- **长时视频**：以 Wan2.2 720p 视频为例，即便在 `ring_degree = 8` 八卡切分后，每张卡本地序列长 $S_{\text{local}}$ 依然高达 **`9,450` tokens**（全序列总长 $S = 75{,}600$ tokens！）`[A][B]`。

由于 DiT 内部是全连接双向注意力（非因果），注意力矩阵的算力与显存访问随序列长度呈 **$O(S^2)$** 增长；同时前向激活显存随 $S$ 线性暴涨。张量并行（TP）虽然可以切分 MLP/Linear 权重，却无法降低单卡上激活张量在序列维的显存占用，而且每层都需要 2 次全张量 AllReduce。

**Sequence Parallelism（SP）直接沿序列维 $S$ 切分所有激活张量**，让每张卡在 Linear、Norm、MLP、Modulation 层只处理 $S / \text{sp\_size}$ 的本地片段（零通信！），仅在 Attention 边界协同完成全局序列交互。在 vLLM-Omni 中，总并行度由三个正交轴的乘积定义 `[A][B]`：
$$\text{sp\_size} = \text{ulysses\_degree} \times \text{ring\_degree} \times \text{allgather\_degree}$$

官方在 H100 上已验证了可观的端到端收益（`arXiv:2610.09307v1` Tables 9 & 11，`1.5×–3.6×` 典型加速区间）`[B]`：

| 模型与任务规格 | 单卡基线（1×H100） | SP 多卡部署配置 | SP 延迟 / 吞吐 | 加速比与显存变化 |
| :--- | :---: | :--- | :---: | :--- |
| **Qwen-Image** `1536²` / 35-step ($C=1$) | `23.60 s` (`65,118 MiB`) | 4×H100 `Ulysses2 + CFG2` | **`8.22 s`** (`54,501 MiB`) | **`2.87×`** 提速，单卡显存降 **`~10.6 GiB`** `[B]` |
| **Qwen-Image** `1536²` / 35-step ($C=1$) | `23.60 s` (`65,118 MiB`) | 4×H100 `Ulysses2 + CFG2 + Cache-DiT` | **`5.20 s`** (`64,839 MiB`) | **`4.54×`** 叠加提速 `[B]` |
| **Wan2.2-I2V-A14B** `832×480`, 81f / 4-step ($C=1$) | `26.20 s` (`0.038 req/s`) | 2×H100 `USP2 + HSDP slicing` | **`18.04 s`** (`0.055 req/s`) | **`1.45×`** 提速 `[B]` |

---

## 3. 非侵入式注入架构：`_sp_plan` 与正交注意力并行工厂

vLLM-Omni 覆盖了 38 条图像与视频扩散模型线（[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md)）。如果每接入一个新 DiT 模型都要侵入式重写它的 `forward()` 和注意力算子，维护成本将是灾难性的。因此，vLLM-Omni 的 SP 架构围绕**两层彻底解耦**构建 `[A][B]`：

### 3.1 模型边界层：声明式 `_sp_plan` vs 侵入式 `sp_shard` / `sp_gather`

1. **推荐首选：声明式 `_sp_plan`（Non-Intrusive Hooks）** `[A][B]`
   - 模型开发者只需在 Transformer 类上声明一个静态类属性字典 `_sp_plan`。当运行期 `sequence_parallel_size > 1` 时，`vllm_omni/diffusion/hooks/sequence_parallel.py` 自动在指定 `nn.Module` 边界挂载 PyTorch 前向钩子，**无需修改模型 `forward()` 一行主体代码**。
   - 核心声明类型定义于 `sp_plan.py` `[A]`：
     - **`SequenceParallelInput(split_dim, expected_dims, split_output=False, auto_pad=False, clone_shard=False)`**：当 `split_output=False` 时，字典 key 为参数名（`str`），在模块前向入口切分输入张量；当 `split_output=True` 时，key 为输出元组索引（`int`），在模块出口切分返回值。参数 **`clone_shard=True`** 会为各 rank 的分片分配独立连续显存（而非原大张量的非连续视图）——注意**只有当调用方及时释放对原始完整张量的引用时，clone 才能真正省下显存** `[A][B]`。
     - **`SequenceParallelOutput(gather_dim, expected_dims)`**：挂载于输出投影层（如 `proj_out`），在离开 Transformer 主体时沿序列维聚合各 rank 分片还原完整输出 `[A]`。
   - **三大标准声明模式** `[B]`：
     - **Pattern 1（单流主干切分/聚合）**：在首块 `blocks.0` 切分 `hidden_states`，在末尾 `proj_out` 聚合输出；
     - **Pattern 2（独立 RoPE 模块出口切分）**：对独立的 `rope` 模块使用 `split_output=True`，直接在出口切分 `cos`/`sin` 位置编码表；
     - **Pattern 3（双流多模态模型，如 LongCat / Qwen-Image）**：文本 RoPE 保持全量复制不切分，仅对图像 RoPE 的输出元组索引 `2` 和 `3` 执行切分 `[B]`。

2. **Inline 算子陷阱与子模块提取（Submodule Extraction）** `[B]`
   - PyTorch 的 `register_forward_pre_hook` / `register_forward_hook` 只能拦截 `nn.Module` 边界，**完全无法拦截 `forward()` 函数体内部直接写的内联操作**（如 `torch.cat`、`pad_sequence`、`reshape`）。
   - **标准工程解法**：把需要作为切分边界的内联操作提取为极轻量的 `nn.Module` 子模块。例如 **Z-Image** 将原本散落在 `forward()` 里的图文拼接封装为 **`UnifiedPrepare`** 子模块，从而顺滑接入 `_sp_plan` `[B]`。
   - **动态条件切分逃生舱**：对于依赖运行时控制流、无法用静态边界描述的模型，系统仍保留显式侵入式原语 **`sp_shard()`** 与 **`sp_gather()`** 供直接调用 `[B]`。

### 3.2 注意力边界层：`ParallelAttentionStrategy` 与 `AttentionImpl` 正交解耦

模型边界切分完张量后，中间几十层 Transformer 的 Linear、Norm、MLP 全部自动在本地片段 `[B, S/P, D]` 上独立运行。唯一需要感知跨卡通信的，只剩下 `Attention.forward` 内部——vLLM-Omni 将其拆为两根完全正交的轴 `[A]`：

- **内核实现轴（`attention/selector.py`）**：只管选当前硬件上最快的单卡注意力内核 `AttentionImpl`（FA2 / FA3 / FA4 / FlashInfer / AITER / PyTorch SDPA / Ascend `FLASH_ATTN` 等）；
- **并行通信轴（`attention/parallel/factory.py`）**：`build_parallel_attention_strategy()` 依据并行配置与已初始化通信组，实例化以下五种 `ParallelAttentionStrategy` 之一，仅通过统一的 **`pre_attention()`** 与 **`post_attention()`** 两个钩子嵌入 `Attention.forward` `[A]`：
  - `NoParallelAttention`
  - `UlyssesParallelAttention`
  - `RingParallelAttention`
  - `AllGatherKVParallelAttention`
  - `UlyssesAllGatherKVParallelAttention`

```mermaid
flowchart LR
    subgraph MODEL["模型边界层 (_sp_plan 非侵入式前向钩子)"]
        IN["blocks.0 / rope / UnifiedPrepare\nSequenceParallelInput\n(split_dim, split_output, auto_pad, clone_shard)"]
        MID["Transformer 非注意力层\nLinear / Norm / MLP / Modulation\n全程运行在 [B, S/P, D] 零通信"]
        OUT["proj_out\nSequenceParallelOutput\n(gather_dim, expected_dims)"]
    end

    subgraph ATTN["Attention.forward 正交双轴"]
        PRE["ParallelAttentionStrategy.pre_attention()\nUlysses A2A / Ring K-V / AllGather-KV"]
        IMPL["AttentionImpl (attention/selector.py)\nFA2 / FA3 / FA4 / FlashInfer / SDPA / Ascend FLASH_ATTN"]
        POST["ParallelAttentionStrategy.post_attention()\n逆向 A2A / FP32 LSE 融合归并"]
        PRE --> IMPL --> POST
    end

    IN --> MID --> PRE
    POST --> OUT
```

---

## 4. 五大 Sequence Parallel 算法深度解剖

### 4.1 Strict Ulysses All-to-All、`Packed QKV` 与实验性 UAA

#### 1. 标准 Strict Ulysses（`UlyssesParallelAttention`）
Ulysses 的核心直觉是**用一次对称的“序列维 ↔ 注意力头维”转置（All-to-All），把长序列难题转换成每张卡只算一部分头、但看到 100% 完整序列的常规注意力** `[A][B]`：

1. **正向 All-to-All**（`scatter_idx=2, gather_idx=1`）：将 $Q, K, V$ 从序列切分形态 **`[B, S/U, H, D]`** 变换为头切分形态 **`[B, S, H/U, D]`**；
2. **本地完整序列注意力**：各 rank 在完整的 $S$ 上对自己拥有的 $H/U$ 个头调用标准 `AttentionImpl`（零算法近似、无缝复用任意 FlashAttention 内核！）；
3. **逆向 All-to-All**（`scatter_idx=1, gather_idx=2`）：将输出 $O$ 从 **`[B, S, H/U, D]`** 还原回 **`[B, S/U, H, D]`**，继续后续投影与 MLP 层。

- **双流 Joint Attention 语义** `[A]`：当 `AttentionMetadata` 携带文本流 `joint_*` 时，默认 `joint_key`/`joint_value` 在 SP rank 间全量复制，每卡仅按自身的 Ulysses head rank 切出对应的 $H/U$ 个头再与图像序列拼接；如果显式标记了 **`AttentionMetadata.joint_sharded`**，则文本流本身也沿序列维切分，并随图像 $Q/K/V$ 一同经历正向与逆向 All-to-All `[A]`。
- **传输后端自动探测（`ulysses_a2a_backend`: `auto` / `nccl` / `copy_engine`）** `[A][B]`：
  - CUDA 下 `a2a_permute` 将 Copy-Engine 融合 All-to-All 封装为带有 `register_fake` 的纯函数式自定义算子（`ulysses_qkv_ce` / `ulysses_o_rev`），确保 `torch.compile` 保持**零 graph break**；
  - `auto` 模式遵循 vLLM `CustomAllreduce` 的严苛准入条件：单机 NVIDIA CUDA、超过 2 卡须全 NVLink 互联（或 2 卡支持 PCIe P2P）、GPU P2P + `torch.distributed._symmetric_memory` 可用、严格纯 Ulysses 且未开启 CUDA Graph，并在全组一次性探测后**按最弱节点达成一致**（注：Qwen-Image-2.1 与 Turbo 在 CUDA 上默认走 NCCL，除非显式开启 `ulysses_overlap_chunks > 0`）`[A][B]`。

#### 2. Packed QKV 融合交换（`VLLM_OMNI_PACKED_QKV=1`）与 ROCm Triton Staging
标准 Ulysses 正向需要对 $Q$、$K$、$V$ 连续发起 **3 次**独立 `all_to_all_single`（加上逆向 $O$ 共 4 次）。开启平台中立开关 **`VLLM_OMNI_PACKED_QKV=1`**（默认关闭，须全 Ulysses 组一致）后 `[A][B]`：
- 在 strict 模式下，对于等形、同 dtype/device、无梯度且未启用 `gate_compress` 的 $Q/K/V$，先拷入 destination-major 线协议缓冲 **`[world_size, B, S_local, H_local, 3, D]`**，以 **1 次正向 + 1 次逆向** `all_to_all_single` 替代 3 次正向 + 1 次逆向（完全保持多 batch、掩码与前后置 joint 语义不变）。
- **官方实测警示 `[B]`**：合包虽减少了集体通信启动次数，但引入了更大的单次消息与额外 staging 拷贝开销——二者可能互相抵消甚至倒挂，**严禁想当然开启，务必在目标模型与硬件上实测对比**。
- **ROCm 实验性 Triton 融合 Staging（`VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`）** `[A][B]`：针对 AMD ROCm，用 **1 个融合 pack kernel** 替代 3 次输入拷贝、**1 个融合 unpack kernel** 替代 3 次输出物化（限制条件：BF16/FP16/FP32/int32 正步长且在 32 位地址跨度内的张量；不融合前方的 QKV 投影 GEMM）。

#### 3. 实验性 UAA（`ulysses_mode="advanced_uaa"`）vs `auto_pad=True`

**核心痛点**：Strict Ulysses 有两条死板的整除约束——序列总长 $S$ 和注意力头数 $H$ **必须同时被 `ulysses_degree` 整除**。但现实模型偏偏不守规矩：例如 **`Tongyi-MAI/Z-Image-Turbo`** 拥有 **$H = 30$ 个注意力头**，一旦部署到 4 卡（`ulysses_degree = 4`），$30 \bmod 4 = 2 \neq 0$，Strict Ulysses 当场罢工 `[B]`！

| 维度 | 传统 `auto_pad=True`（`_sp_plan` 序列补零） | 实验性 **`ulysses_mode="advanced_uaa"`**（Ulysses Anything Attention） |
| :--- | :--- | :--- |
| **解决序列长度不整除** | 在序列维末尾补零凑齐倍数；模型必须从 `get_forward_context()` 读取 `sp_original_seq_len` / `sp_padding_size` 手动构造 `AttentionMetadata(attn_mask=...)` `[A][B]` | 交换前通过 **`@torch.compiler.disable`** 修饰的 **`_all_gather_int()`**（防止标量 `.item()` 被 TorchDynamo 追踪破坏编译）收集各卡真实本地序列长，直接执行变长 **`all_to_all_single(..., output_split_sizes=seq_lens)`**，**零 padding、无需注意力掩码** `[A][B]` |
| **解决头数不整除**（如 30 头 / 4 卡） | **完全无法解决** `[B]` | 若 `head_cnt % ulysses_degree != 0`，仅在 Ulysses 交换内部将头维临时补齐至 `ulysses_degree` 的下一个倍数（30 → 32，每卡算 8 头），逆向 All-to-All 后切去多出的 2 个临时填充头（同样无缝覆盖 `joint_*` 张量）`[A][B]` |
| **注意力后端限制** | 仅 `TORCH_SDPA` 与 `FLASH_ATTN` 支持；配合 `mask_sp_padding=True` 会落入较慢的 varlen 路径 `[B]` | 无需掩码补齐，全内核通用 `[B]` |

---

### 4.2 Ring Attention、Hybrid USP 与 2D `Ulysses × AllGather-KV`

当卡数继续扩大（例如 8 卡或跨节点），或者模型的注意力头数 $H$ 较小（例如 GQA 模型 KV 头很少）时，Ulysses 会撞上 $U \le H$ 的头数上限和跨节点 All-to-All 带宽墙。vLLM-Omni 为此提供了三种高阶拓扑：

#### 1. Ring Attention（`RingParallelAttention` + `RingFlashAttnFunc`）
- **核心机制**：全程保持序列维切分 **`[B, S/R, H, D]`**，不切分注意力头。各卡组成逻辑环，通过 $R-1$ 步环形 P2P 通信轮转 $K/V$ 块；每步对本地 $Q$ 与刚收到的远端 $K/V$ 块调用支持返回 Softmax Log-Sum-Exp（LSE）的注意力内核——覆盖 **FA2、Hopper/SAIL PPU FA3、Blackwell FA4/vLLM bundled FA、AITER、FlashInfer 与 PyTorch SDPA** `[A][B]`。
- **CUDA 融合 LSE 归并**：推理路径通过 **`try_fused_ring_merge`** 将每步块输出与归一化 `(B, S, H, 1)` LSE 融合为 FP32 累加更新，避免多步显存反复读写与数值精度损失 `[A]`。
- **双流、编译与后缀裁剪** `[A][B]`：
  - 双流模型将 `joint_query` 拼入图像 `query`，而 `joint_key`/`joint_value` 独立保留在 metadata 中充当 Ring 内核的静态前缀；
  - 在 PyTorch $\ge 2.14$ 上支持通过 **`TORCHDYNAMO_ENABLE_P2P_COMPILATION=1`** 开启实验性原生 P2P 编译；
  - **重要限制**：Ring **不支持任意 `attention_mask`**，因此与 `auto_pad=True` 不兼容；若模型存在连续后缀填充，可发布全局 **`valid_kv_length`** 前缀，由 Ring 对每个轮转到达的 $K/V$ 块执行裁剪 `[B]`。

#### 2. Hybrid SP / USP（`ulysses_degree × ring_degree`）
- 将卡群划分为二维网格（例如 4 卡 `2×2` 或 8 卡 `4×2`）：**机内高带宽 NVLink/HCCS 跑内层 Ulysses**（延迟低、吞吐高），**外层/跨机跑 Ring 轮转 K/V**（绕开头数上限与全互联 All-to-All 拥塞）`[B]`。
- **容易踩坑的硬性形状约束** `[A][B]`：即便同时启用了 `ulysses_mode="advanced_uaa"`，Ring 层仍然强制要求**同一 Ring 组内所有 rank 在 Ulysses 交换后观察到完全一致的 post-Ulysses 序列长度 `S_global`**！UAA 会在进入 Ring 之前显式校验各 rank 的 `S_global`，一旦不一致立即报错拦截。

#### 3. 2D 替代拓扑：`Ulysses × AllGather-KV`（`ulysses_degree × allgather_degree`, `ring_degree=1`）
某些高级稀疏注意力后端（特别是需要根据完整全局序列动态计算**稀疏掩码**的内核）无法接受 Ring Attention 每次只看局部 $K/V$ 块的增量语义——它们需要**稳定的全局 $K/V$ 索引** `[B]`。

为此，vLLM-Omni 实现了二维替代方案 **`UlyssesAllGatherKVParallelAttention`** `[A][B]`：
- **严格 Rank 映射不变量（`build_ulysses_allgather_rank_groups`）** `[A]`：对 SP 组内位置 $p \in [0, U\cdot A)$，映射规则为：
  $$\text{ulysses\_rank} = p \bmod U, \qquad \text{allgather\_rank} = \lfloor p / U \rfloor$$
  以 4 卡（`U=2, A=2`）为例：SP 组 `[0, 1, 2, 3]` 切分为连续 Ulysses 组 `[0, 1]`、`[2, 3]` 与步长为 $U=2$ 的 AllGather 组 `[0, 2]`、`[1, 3]`。这样每个 Ulysses 组先拼出连续的子序列段，随后 AllGather 组按序一拼即还原完整的无乱序全局序列！
- **五步数据流与 `defer_joint=True` 技巧** `[A][B]`：
  $$[B, \frac{S}{U\cdot A}, H, D] \xrightarrow[\texttt{defer\_joint=True}]{\text{Ulysses A2A}} [B, \frac{S}{A}, \frac{H}{U}, D] \xrightarrow{\text{AllGather } K/V} K,V:[B, S, \frac{H}{U}, D] \xrightarrow{\text{Local-}Q/\text{Global-}KV} [B, \frac{S}{A}, \frac{H}{U}, D] \xrightarrow{\text{Rev Ulysses}} [B, \frac{S}{U\cdot A}, H, D]$$
  注意 Ulysses 阶段特意设置 **`defer_joint=True`**，推迟拼接文本 `joint_key/value`，避免文本在随后的 AllGather 阶段被荒谬地重复复制 $A$ 份！
- **五大约束** `[A][B]`：不支持三维度叠加（必须 `ring_degree = 1`）、仅限非因果注意力、要求各 rank 序列等长（或 `auto_pad` + 全局 2D mask / `mask_sp_padding=True`）、不支持 Scheduler-paged KV、不支持 `TRTLLM_ATTN`。

---

## 5. 硬件级通信-计算重叠对决：CUDA 零 SM Copy-Engine vs Ascend NPU

即使有了 Ulysses 和 Ring，如果在传统 NCCL / HCCL 上做“通信-计算重叠（把通信放到侧流、Attention 放到计算流同时跑）”，很快就会撞上一堵残酷的微架构墙：**传统集体通信内核本身就要占用大量 SM（Streaming Multiprocessors）或 AI Core 算力来搬运和规约数据**！当你把通信与占满 SM 的 FlashAttention 并行启动时，二者在片上争抢 SM 与寄存器，结果往往是“通信没藏住、Attention 还变慢了” `[A][B]`！

vLLM-Omni 在 **NVIDIA CUDA** 与 **Huawei Ascend NPU** 上分别沿着各自芯片的硬件原语，演进出了截然不同的两条巅峰工程路线。

```arch:sp-cuda-vs-ascend
```

> [!WARNING]
> **双平台共通硬边界**：开启 **CUDA/Device Graph Capture** 会**同时禁用 CUDA 与 Ascend NPU 两种 Ulysses 重叠路径** `[B]`。

### 5.1 NVIDIA CUDA：真正的“零 SM 抢占”Copy-Engine 重叠

NVIDIA GPU 硬件上有独立于 SM 计算阵列之外的异步 **DMA Copy Engine**，并且驱动支持无需启动 GPU kernel 即可在流上读写内存信号量的 **Stream Memory Operations**（`cuStreamWriteValue32` / `cuStreamWaitValue32`）。vLLM-Omni 把这两项硬件特性榨到了极致 `[A]`：

#### 1. `CEOverlapUlysses`（`--ulysses-overlap-chunks N`） `[A]`
- **头分块流水线**：将每卡本地负责的注意力头均分为 `chunks` 组。借助对称内存与跨卡 DMA，当计算流正在算第 `c` 个 chunk 的 FlashAttention 时，Copy Engine 正在后台同步接收第 `c+1` 块的输入 $Q/K/V$，同时把第 `c-1` 块刚算完的 $O$ 写回对端显卡！
- **0 SM 抢占机制**：
  - 跨卡传输全部经由每个 peer 独立的 **`t_in` / `t_out` 流**调用 **`cudaMemcpy2DAsync`** 直写对端对称内存（每 peer 独立流以重叠单次操作启动延迟）；
  - 跨卡栅栏同步完全由硬件级 **`cuStreamWriteValue32` / `cuStreamWaitValue32`** 完成，**整个交换与同步过程占用 0 个 SM**，绝不从 FlashAttention 手里抢走哪怕一个 Warp！
- **一个反直觉的精妙细节——本卡自环行必须留在计算流** `[A]`：在同一张卡内部执行“自己拷贝给自己”的 strided copy 时，CUDA 驱动底层并不是用 Copy Engine，而是派发一个 **SM kernel**。如果把它放到侧流里，就会被占满 SM 的 FlashAttention 活活饿死！因此 `CEOverlapUlysses` 刻意把本卡自身行留在**主计算流**执行（输入在首块之前做一次 strided copy，各块输出紧随该块注意力完成立即拷贝）。
- **Epoch 无锁状态机与零拷贝工作区** `[A]`：
  - 对称内存头部放置单调递增的 `uint32` epoch 标志数组：**`READY[N]`**（声明本卡接收区可安全写入）、**`IN[chunks][N]`**（声明对端第 `c` 块输入已落位）、**`OUT[N]`**（声明对端全部块输出已落位）；
  - 共享工作区全组锁步**只增不缩**（遇到混合分辨率请求不反复重分配），并且采用**零 copy-out 设计**——调用方直接读取工作区视图，直到下一次交换确认前一次计算彻底消费完毕后才发布下一 epoch 的 `READY`；
- **逐内核首调精确性守卫（Exactness Guard）** `[A][B]`：首次遇到某种注意力内核与张量形状组合时，全部 rank 会同时跑一遍重叠路径与标准参考路径，**仅当所有 rank 输出逐 bit 完全一致（bit-identical）时**，才将判定结果记入 `VERDICTS` 保留重叠！

#### 2. Ring Copy-Engine K/V 传输（`VLLM_OMNI_RING_CE_TRANSPORT=1`, `ring/ce_transport.py`） `[A]`
- **根治 Ring SM 抢占**：传统 `RingComm` 用 NCCL send/recv 与 FlashAttention 重叠，NCCL kernel 抢占 SM 拖慢注意力内核。开启 `VLLM_OMNI_RING_CE_TRANSPORT=1` 后，Ring 改由 NVLink 上的 DMA **`cudaMemcpyAsync`** 直接把 $K/V$ 块写进后继卡（`succ`）的双缓冲对称内存 **`[2 slots][K, V][B, S_local, H, D]`**，SM 上仅残留极轻量的单 warp 信号核 `[A]`。
- **显存预算实数** `[A]`：以 Wan2.2 720p BF16 为例，在 `ring_degree = 8`（$S_{\text{local}} = 9450$）下每卡对称双缓冲仅占 **`387 MB`**；在 `ring_degree = 2` 下约占 **`1.55 GB`**。
- **双槽位零中转流水**：依靠 **`FREE[j]`** 与 **`READY[j]`** 两组标志位交替乒乓——在 step $s$ 中，注意力直接从 `slot (s % 2)` 读取当前 $K/V$ 参与计算，同时 Copy Engine 直接从同一个槽位把数据转发写入后继卡的另一个空槽位（step 0 读取本地 $K/V$ 并直写后继 `slot 1`），全程零额外 staging 拷贝 `[A]`。

---

### 5.2 Huawei Ascend NPU：顺应芯片原语的四重差异化实现

如果把 CUDA 的 `CEOverlapUlysses` 生搬硬套到华为昇腾 NPU 上，第一行就会撞墙：**Ascend NPU 既没有 NVIDIA 独立的异步 DMA Copy Engine 语义，也不提供 Stream Memory Operations（`cuStreamWriteValue32`/`WaitValue32`）** `[A][B]`。vLLM-Omni 团队没有强行模拟不存在的硬件，而是沿着 Ascend 910B / A5 的真实软件栈（实测基线 `torch_npu 2.10.0.post7`, `torch 2.10.0`, 单 HCCS 域）打造了一套极具硬件洞察力的原生实现 `[A][B]`：

#### 1. 对称内存 Ulysses：`NPUUlyssesSymmetricMemory`（Triton-Ascend + NPUSHMEM） `[A][B]`
- **纯 Python 栈实现**：基于 **Python + Triton-Ascend**（无需维护仓库内 C++/AscendC 编译扩展）+ TorchNPU **NPUSHMEM** 分配器（`symm_mem.empty` + `rendezvous`）+ `cann-shmem` wheel / `libshmem.so`，内核直接读取对端对称内存并写入最终注意力布局。
- **严苛运行时契约**：
  1. 仅支持 **eager 执行**；
  2. 仅支持 strict Ulysses（`ulysses_degree > 1, ring_degree = 1, allgather_degree = 1`）；
  3. Ulysses 组必须覆盖**同一 HCCS 域内按完全相同顺序排列的全部 `WORLD` rank**（因受限于 `WORLD` 级 barrier，NPU 策略工厂**显式拒绝将其与 `Ulysses × AllGather-KV` 组合**）；
  4. 单流对称发起；每次交换前置 **publication barrier**、后置 **reuse barrier**；输出返回**自有存储**（非 CUDA 式零拷贝视图），且可增长的共享 staging 区必须在销毁 Process Group 前全组集体释放 `[A][B]`。

#### 2. 侧流 HCCL 重叠：`NPUOverlapUlysses` 与“非对称跨流同步”陷阱 `[A][B]`
对于不需要额外安装 `cann-shmem` 的默认 `auto`/`nccl` 路径，Ascend 通过在独立 **`torch.npu.Stream`** 侧流上发起异步 **HCCL `all_to_all_single(async_op=True)`** 来重叠头分块通信与主计算流上的注意力计算。

这里隐藏着整份源码中最硬核、最容易踩爆的**硬件运行时不对称性（Asymmetric Cross-Stream Sync）** `[A][B]`：

```mermaid
sequenceDiagram
    autonumber
    participant Main as 计算流 (Main NPU Stream)
    participant Side as 通信侧流 (torch.npu.Stream)

    Note over Main,Side: 方向 1 (计算流 → 侧流) 允许使用轻量 NPU Event
    Main->>Main: 计算 Chunk c 注意力输出 O_c
    Main->>Side: record NPU Event 并在侧流 side.wait_event(evt)
    Note right of Side: 侧流可以准确观测计算流记录的 NPU Event
    Side->>Side: 发起 HCCL all_to_all_single(O_c, async_op=True)

    Note over Main,Side: 方向 2 (侧流 → 计算流) 禁止 NPU Event 必须 Work.wait()
    Side->>Side: 发起 HCCL all_to_all_single(QKV_c+1, async_op=True) 返回 Work
    Side-->>Main: 调用 Work.wait() (严禁用 side.record_event)
    Note left of Main: 根因：async_op=True 提交的 HCCL 集合任务不被后续流事件观测
    Main->>Main: 安全读取 QKV_c+1 并计算 Chunk c+1 注意力
```

- **计算流 → 侧流**（等待注意力算完 O 再发逆向 HCCL）：使用 **`NPU Event`**，因为计算流上记录的 NPU Event 能被通信侧流准确观测；
- **侧流 → 计算流**（等待正向 HCCL 把下一块 Q/K/V 收到再算注意力）：**绝对不能用流事件！** 在 TorchNPU/HCCL 底层语义下，`async_op=True` 提交的集合通信任务**不会被后续在同一流上记录的 stream event 所观测**——如果用 `wait_event`，计算流会立刻越过未完成的通信去读脏数据！唯一正确的同步方式是对 HCCL 返回的 `Work` 句柄显式调用 **`Work.wait()`** 保证流序（宿主机是否阻塞取决于具体运行时实现）`[A][B]`。

#### 3. 克服 `0.2 ms` HCCL 启动税：`3 MiB` 门限与 `[2, 10, 2]` 异构头分块 `[A][B]`
- **固定开销与小消息保护**：在单 HCCS 域上，每次 HCCL 集体通信自带约 **`0.2 ms`** 的固定启动开销。如果张量太小还要强行切块，多出来的多次 `0.2 ms` 启动税会彻底吃光重叠收益。因此当用户未指定显式分块大小时，若单 peer 单张量大小 **`< 3 MiB`**，系统**自动跳过均分重叠**退回单次标准交换 `[A][B]`。
- **异构分块大小（Asymmetric Chunk Sizes）**：与 CUDA `CEOverlapUlysses` 仅支持均分头块（传入 `chunk_sizes` 会直接抛 `ValueError`）不同，Ascend 专门支持 **`additional_config.ulysses_overlap_chunk_sizes`** `[A][B]`！
  - **经典调优实战（MiniMax-H3 等 BSND 布局）**：假设某层共 `56` 个头跑在 `4` 张 NPU 上，每卡分得 `14` 个头。如果均分 `[7, 7]`，首块通信等待和末块排空延迟都偏长；如果均分太多小块，每块又吃满 `0.2 ms` HCCL 启动税。配置 **`[2, 10, 2]`** 完美破局——首块仅 `2` 头让计算流最快起跑，中间 `10` 头大块彻底摊薄 `0.2 ms` 通信税并掩盖全部计算，末块 `2` 头让流水线迅速排空（框架按前缀和切分/还原；若模型中个别层的头数总和与列表不匹配，仅该层安全回退标准交换并记录一次告警）`[A][B]`！

#### 4. `hccl_expansion_mode` 引擎选择与 Ascend A5 硬件互斥 `[A][B]`
- Ascend 允许通过 **`additional_config.hccl_expansion_mode`** 覆写 Ulysses 与 AllGather-KV 通信组的底层执行引擎：
  - **`2` = AICPU**
  - **`3` = AIV**
- **Ascend A5 强制校验规则**：在 **Ascend A5** 架构上，mode `3`（AIV）与原生 Ulysses 头分块重叠存在硬件资源/调度互斥，**强制要求 `ulysses_overlap_chunks = 0`**；如果需要在 Ascend A5 上启用原生 Ulysses 重叠，**必须显式选择 mode `2`（AICPU）**——Worker 会在创建通信组之前主动校验该组合，不合法则立即报错 `[B]`。

读者可以在下方交互计算器中切换 NVIDIA H200 与 Ascend 910B/A5，调整 `ulysses_degree`、`ring_degree`、序列长度与隐藏维，直观看到每 chunk 传输 MiB 大小、`3 MiB` 门限触发线、`0.2 ms` 通信成本与双平台同步时间线差异：

```widget:sp-overlap-calc
```

---

## 6. 全景对照：NVIDIA CUDA vs Huawei Ascend NPU 跨子系统总表

将 [第 05 章](./05_Diffusion_Runtime与Continuous_Batching.md)、[第 06 章](./06_MixFusion混合分辨率批处理原理与实测.md) 与本章的底层差异收束为一张生产部署速查矩阵 `[A][B]`：

| 差异维度 | NVIDIA CUDA 实现 | Huawei Ascend NPU 实现 | 根本硬件/运行时动因 |
| :--- | :--- | :--- | :--- |
| **对称内存 Ulysses** (`copy_engine`) | `a2a_permute`（CUDA Copy Engine + `torch.distributed._symmetric_memory`，带 `register_fake` 兼容 `torch.compile`，零拷贝视图） | `NPUUlyssesSymmetricMemory`（Python + **Triton-Ascend** + **NPUSHMEM** / `cann-shmem`；限 eager / strict Ulysses / 全 `WORLD` 单 HCCS 域；自有存储输出；拒配 AllGather-KV） | 依托 `cann-shmem` 避开仓库 C++/AscendC 扩展；受限于 `WORLD` 级 barrier |
| **头分块重叠机制** (`--ulysses-overlap-chunks`) | `CEOverlapUlysses`：每 peer 独立流 DMA `cudaMemcpy2DAsync` + **0 SM `cuStreamWriteValue32`/`WaitValue32`**；本卡行留计算流；`VERDICTS` bit-identical 守卫 | `NPUOverlapUlysses`：默认 `auto`/`nccl` 路径（无需 `cann-shmem`），独立 `torch.npu.Stream` 发异步 HCCL `all_to_all_single(async_op=True)` | Ascend 无独立 Copy Engine 与 Stream Memory Ops |
| **跨流同步原语** | 双向对称 CUDA Event / Stream Memory Op | **双向不对称**：计算→侧流用 **`NPU Event`**；侧流→计算**严禁用事件**，必须 **`Work.wait()`** | TorchNPU/HCCL（`2.10.0.post7` / 910B）流事件不观测 `async_op=True` HCCL |
| **分块调优与小消息保护** | 仅支持均分头块（传 `chunk_sizes` 抛 `ValueError`）；另提供 `VLLM_OMNI_RING_CE_TRANSPORT=1` 双缓冲 NVLink DMA | 支持异构分块 **`ulysses_overlap_chunk_sizes`**（如 `[2, 10, 2]`）；单次 HCCL **`~0.2 ms`** 开销，单 peer 单张量 **`< 3 MiB`** 自动跳过均分重叠 | 压制 HCCL 固定启动税，优化首尾流水线排空 |
| **集合执行引擎互斥** | 不适用 | `hccl_expansion_mode`：`2`=AICPU / `3`=AIV；**Ascend A5** 下 mode `3` 强制 `ulysses_overlap_chunks=0`，开重叠须用 `2` | A5 架构下 AIV 模式与原生 Ulysses 重叠硬件互斥 |
| **MixFusion Attention（Ch 06）** | FlashAttention 原生多文档 Varlen（`cu_seqlens`） | `FLASH_ATTN` 不声明多文档 varlen → Masked 图长分桶 + **PR `#11865`** 同长直连优化（同尺寸 `-21.5%`） | Ascend `FLASH_ATTN` 契约暂不支持任意独立多样本 varlen |
| **`mp` 进程关停宽限期（Ch 05）** | 普通平台 **`15 s`** | NPU 共享宽限期 **`60 s`**，外层 NPU `mp` Stage Client 等待 **`80 s`**（`uses_multiproc` 控制） | NPU 底层运行时在应用关闭后仍需较长时间完成上下文与设备清理 |

---

## 7. 第二篇总结与通向第三篇

至此，本书第二篇（[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md) 至本章）完整解剖了 **vLLM-Omni** 的全栈架构——从 5 层 `resolve_omni_config()` 与事件驱动 Orchestrator、`StagePool` 与 7 种 D2H2D `OmniConnector`、Qwen3-Omni 6 层优化复盘，一直深入到 Diffusion Runtime、Step Continuous Batching、MixFusion 与异构硬件 Sequence Parallel。我们看到了 vLLM-Omni 极强的**工作负载广度（79 条模型线）与多芯片底层工程深度（CUDA 零 SM Copy-Engine 到 Ascend NPU Triton-Ascend / NPUSHMEM / 侧流 HCCL）**，也如实记录了它的结构性权衡（D2H2D 连接器、Step Mode 暂不兼容 Cache/异步输出、MixFusion 与 SP 互斥）。

下一篇（[第 08 章：SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) 起）我们将切换视角，走进另一座工程哲学截然不同的高峰——**SGLang-Omni**：看它如何用严格的五元组 $\mathcal{T}=(\mathcal{G}, \pi, r, q, \mu)$ 颠覆“1 模块 = 1 进程”直觉、如何用 CUDA MPS + CUDA IPC 权重共享榨干单卡密度、如何构建 4 层放置感知零拷贝数据面与 Dual-AR 统一单 CUDA Graph，并在全双工实时语音交互上完成端到端闭环。

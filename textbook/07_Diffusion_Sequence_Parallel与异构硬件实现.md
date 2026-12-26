# 第 07 章：Diffusion Sequence Parallel 与异构硬件实现

## 1. 一张超清图或一段长视频，为什么单卡算不动、多卡还要比谁“不抢 SM”？

**当单张超清图膨胀到近万 token、长视频飙到 7.5 万 token 时，双向注意力 $O(S^2)$ 瞬间击穿单卡延迟和显存；把序列切到多卡后，真正的胜负手变成了“通信能不能别跟 FlashAttention 抢计算核心（SM）”。** `[B][D]`

**先盯住两条真实生成任务。** 在 [第 06 章](./06_MixFusion混合分辨率批处理原理与实测.md) 里，单张 `512²` 图像只有 `1,024` 个 token，一张 H200 能同时吞下 4 张混批。但一旦分辨率跃升至超清图像或长时视频，单请求序列长度 $S$ 就会爆发式膨胀 `[A][B]`：

- **超清图像**：Qwen-Image `1536×1536`（`96×96` 网格）单图就达 **`9,216` tokens**，在单卡 H100 上跑 35 步去噪要耗 **`23.60 s`**、吃掉 **`65,118 MiB`** 显存 `[B]`；
- **长时视频**：Wan2.2 720p 视频全序列长达 **`75,600` tokens**——即便用 8 卡（`ring_degree = 8`）切开，每张卡本地序列长 $S_{\text{local}}$ 依然高达 **`9,450` tokens** `[A][B]`。

**别把 Sequence Parallel（SP）和 Tensor Parallel（TP）混为一谈。** TP 切的是层内权重矩阵，每层要付 2 次全张量 AllReduce，却降不下激活张量在序列维的显存占用；**SP（对应 Diffusers 中的 Context Parallelism）直接沿序列维 $S$ 切分全部激活张量**——每张卡在 Linear、Norm、MLP、Modulation 层只处理 $S / \text{sp\_size}$ 的本地片段（**零通信！**），只在 Attention 边界协同完成全局序列交互 `[A][B][D]`。总并行度由三根正交轴相乘定义：

$$\text{sp\_size} = \text{ulysses\_degree} \times \text{ring\_degree} \times \text{allgather\_degree}$$

[技术报告表 9](https://arxiv.org/html/2610.09307v1#S5.T9)和[表 11](https://arxiv.org/html/2610.09307v1#S5.T11)分别报告了图像和视频配置的端到端耗时。下表中的 2.87 倍与 1.45 倍都来自多项改动，不能直接视作单独开启 SP 的收益。增加 Cache-DiT 的行另列。`[B]`

| 模型与任务规格 | 单卡基线（1×H100） | SP 多卡部署配置 | SP 延迟 / 吞吐 | 加速比与显存变化 |
| :--- | :---: | :--- | :---: | :--- |
| **Qwen-Image** `1536²` / 35-step ($C=1$) | `23.60 s` (`65,118 MiB`) | 4×H100 `Ulysses2 + CFG2` | **`8.22 s`** (`54,501 MiB`) | **`2.87×`** 提速，单卡显存降 **`~10.4 GiB`**（`10,617 MiB`）`[B]` |
| **Qwen-Image** `1536²` / 35-step ($C=1$) | `23.60 s` (`65,118 MiB`) | 4×H100 `Ulysses2 + CFG2 + Cache-DiT` | **`5.20 s`** (`64,839 MiB`) | **`4.54×`** 叠加提速 `[B]` |
| **Wan2.2-I2V-A14B** `832×480`, 81f / 4-step ($C=1$) | `26.20 s` (`0.038 req/s`) | 2×H100 `USP2 + HSDP slicing` | **`18.04 s`** (`0.055 req/s`) | **`1.45×`** 提速 `[B]` |

**更关键的一层：别把“把通信扔到侧流”当成“零代价重叠”。** 传统 NCCL/HCCL 集合通信内核本身要抢占大量 SM 或 AI Core 算力搬运数据；与满载的 FlashAttention 并行跑，结果往往是通信没藏住、计算反变慢 `[A][B]`。本章会沿着“不改模型代码的非侵入切分 → 五种 SP 算法 → CUDA 零 SM Copy-Engine 与华为昇腾 Ascend NPU 硬件级对决”三条线彻底拆透。

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒速查卡</summary>

- **全栈坐标与上下游**：`L2 · vLLM-Omni Diffusion / L4 · 硬件与并行实现` · 上游 [05 Diffusion Runtime 与 CB](./05_Diffusion_Runtime与Continuous_Batching.md) · [06 MixFusion 混合分辨率批处理](./06_MixFusion混合分辨率批处理原理与实测.md) → **本章** → 下游 [12 十维架构对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md) · [附录 工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md)。
- **服务的因果主链**：超清图文/视频 $O(S^2)$ 注意力与激活显存墙 → 三轴并行 $\text{sp\_size}=U\times R\times A$ 与非侵入式 `_sp_plan` → 传统 NCCL 集合通信抢占 SM 拖慢 Attention → CUDA 零 SM Copy-Engine DMA 重叠 vs Ascend NPU 非对称侧流 HCCL（`NPU Event` / `Work.wait()` + 均分时的单块 `3 MiB` 门槛或显式 `[2,10,2]` 分块）。
- **配置边界**。侧流 HCCL 的完成要用返回的 Work 对象确认。在 Ascend A5 上，当前实现会拒绝显式 `hccl_expansion_mode=3` 与 `ulysses_overlap_chunks > 0` 同时启用。进行图捕获时，CUDA 与 NPU 均跳过该分块重叠路径。`[A][B]`
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档 · `[C]` 第三方/社区基准对照 · `[D]` 基于一手参数的工程推导/分析估算 · `[U]` 未公开/演进中/404 标注。

| 维度 | 核心公式 / 符号 / 硬件规则 | 证据 |
| :--- | :--- | :---: |
| **三轴总并行度** | $\text{sp\_size} = \text{ulysses\_degree} \times \text{ring\_degree} \times \text{allgather\_degree}$；不支持三轴同开（`Ulysses × AllGather-KV` 强制 `ring_degree=1`） | `[A][B]` |
| **模型非侵入注入** | 推荐声明类属性 **`_sp_plan`**（`SequenceParallelInput` / `SequenceParallelOutput` 挂前向钩子）；`forward()` 内联 `torch.cat`/`reshape` 须抽出子模块（如 `UnifiedPrepare`）；动态条件切分用显式 `sp_shard()` / `sp_gather()` | `[A][B]` |
| **头数/序列不整除解法** | **`ulysses_mode="advanced_uaa"`**（实验性）：`@torch.compiler.disable` `_all_gather_int()` 变长交换 + 内部临时头维填充（如 Z-Image-Turbo 30 头配 `U=4`），优于仅修序列且依赖 mask 的 `auto_pad=True` | `[A][B]` |
| **Packed QKV 融合通信** | **`VLLM_OMNI_PACKED_QKV=1`**（默认关）：`[world_size, B, S_local, H_local, 3, D]` 将 3 次正向 A2A 合并为 1 次（须实测 staging 拷贝代价）；ROCm 实验性 **`VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`** 用 Triton 1 pack + 1 unpack 替代 3+3 拷贝 | `[A][B]` |
| **CUDA 零 SM 重叠** | • **Ulysses (`--ulysses-overlap-chunks N`)**：`CEOverlapUlysses` 走 per-peer 流 DMA `cudaMemcpy2DAsync` + **0 SM `cuStreamWriteValue32`/`WaitValue32`**；本卡行留计算流防饿死；首调 bit-identical `VERDICTS` 守卫<br>• **Ring (`VLLM_OMNI_RING_CE_TRANSPORT=1`)**：NVLink 双缓冲 DMA `[2 slots][K,V][B,S_local,H,D]`（Wan2.2 720p `R=8` 仅 387 MB/卡），`FREE`/`READY` 零 staging 乒乓 | `[A][B]` |
| **Ascend NPU 四大特化** | ① 对称内存 **`NPUUlyssesSymmetricMemory`**：Python + **Triton-Ascend** + **NPUSHMEM** (`cann-shmem`)，限 eager / strict Ulysses / 单 HCCS 域全 `WORLD` rank（拒配 AllGather-KV）<br>② 侧流重叠 **`NPUOverlapUlysses`**：独立 `torch.npu.Stream` 发异步 HCCL，跨流同步**非对称**（计算→侧流用 **`NPU Event`**，侧流→计算必须用 **`Work.wait()`**）<br>③ 只给分块数时，均分后的单 peer 单张量每块小于 3 MiB 就退回标准交换。显式头数如 `[2,10,2]` 另验布局<br>④ A5 软件校验拒绝显式 mode 3 和正重叠块数同时出现 | `[A][B]` |
| **图捕获期间** | 检测到当前流正在捕获时，两种设备都跳过该 Ulysses 分块重叠分支 | `[A]` |

</details>

---

## 2. 怎么在不改模型代码的前提下，把多卡切分挂上去？

vLLM-Omni 覆盖了 38 条图像与视频扩散模型线（[第 02 章](./02_vLLM-Omni演进与Stage_Graph范式.md)）。如果每接入一个新 DiT 模型都要重写它的 `forward()` 和注意力算子，维护成本将是灾难性的。因此，vLLM-Omni 把序列并行拆成**模型边界**与**注意力内核**两根彻底正交的轴 `[A][B]`：

1. **模型边界层：只在首尾模块挂钩子，中间几十层全无感知**。模型类只需声明一个静态字典 **[_sp_plan](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/sequence_parallel.md?plain=1#L207-L222)**，运行期自动在首块（如 `blocks.0`、独立 `rope`）把输入沿序列维切开，在末尾 `proj_out` 再拼回。中间所有 Linear、Norm、MLP、Modulation 自动在本地切片 `[B, S/P, D]` 上零通信运行 `[A][B]`。
2. **注意力边界层：策略与内核正交解耦**。唯一需要跨卡通信的 `Attention.forward` 被一分为二——`attention/selector.py` 只管挑选单卡最快的注意力内核 `AttentionImpl`（FA2 / FA3 / FA4 / FlashInfer / AITER / SDPA / Ascend `FLASH_ATTN`），`attention/parallel/factory.py` 只管实例化五种 `ParallelAttentionStrategy` 之一，仅靠统一的 **`pre_attention()`** 与 **`post_attention()`** 两个钩子挂进前向 `[A]`。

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

> **读图指引**：左侧 `_sp_plan` 只在模型首尾模块切分与还原序列，中间全部 Linear / Norm / MLP 全程零通信；右侧 `Attention.forward` 把“跨卡通信策略”与“单卡最快注意力内核”彻底解耦，换内核不改并行、换并行不改内核 `[A][B]`。

<details class="ch02-note">
<summary>核对 <code>_sp_plan</code> 三大注入模式、Inline 陷阱与五种并行策略类</summary>

- **钩子源码与核心类型**（`vllm_omni/diffusion/hooks/sequence_parallel.py`、`sp_plan.py`）`[A]`：
  - **`SequenceParallelInput(split_dim, expected_dims, split_output=False, auto_pad=False, clone_shard=False)`**：`split_output=False` 时字典 key 为参数名（`str`），在模块入口切分输入；`split_output=True` 时 key 为输出元组索引（`int`），在模块出口切分返回值。参数 **`clone_shard=True`** 为各 rank 分配独立连续显存——注意**只有调用方及时释放对原始完整张量的引用时，clone 才能真正省下显存** `[A][B]`。
  - **`SequenceParallelOutput(gather_dim, expected_dims)`**：挂在输出投影层（如 `proj_out`），沿序列维还原完整输出 `[A]`。
- **三大标准声明模式** `[B]`：
  - **Pattern 1（单流主干）**：首块 `blocks.0` 切分 `hidden_states`，末尾 `proj_out` 聚合输出；
  - **Pattern 2（独立 RoPE 出口切分）**：对 `rope` 模块用 `split_output=True` 直接在出口切分 `cos`/`sin`；
  - **Pattern 3（双流多模态，如 LongCat / Qwen-Image）**：文本 RoPE 保持全量复制，仅切分图像 RoPE 输出元组索引 `2` 和 `3`。
- **Inline 算子陷阱与逃生舱** `[B]`：PyTorch 前向钩子只能拦截 `nn.Module` 边界，无法拦截 `forward()` 内联的 `torch.cat` / `pad_sequence` / `reshape`。工程解法是把边界操作抽成轻量 `nn.Module`（例如 **Z-Image** 抽出 **`UnifiedPrepare`** 子模块）；动态控制流切分仍保留显式侵入原语 **`sp_shard()`** / **`sp_gather()`**。
- **五种 `ParallelAttentionStrategy` 实现**（`build_parallel_attention_strategy()`）：`NoParallelAttention`、`UlyssesParallelAttention`、`RingParallelAttention`、`AllGatherKVParallelAttention`、`UlyssesAllGatherKVParallelAttention` `[A]`。

</details>

---

## 3. 五种序列并行算法怎么选？——先看 Ulysses，再看 Ring 与 2D 组合

### 3.1 Ulysses：把“长序列难题”转置成“少头全序列”

Ulysses（`UlyssesParallelAttention`）的直觉极其干净：**用一次对称的“序列维 ↔ 注意力头维”转置（All-to-All），让每张卡只负责一部分注意力头，却看到 100% 完整的序列** `[A][B]`：

1. **正向 All-to-All**（`scatter_idx=2, gather_idx=1`）：把 $Q, K, V$ 从序列切分 **`[B, S/U, H, D]`** 变成头切分 **`[B, S, H/U, D]`**；
2. **本地完整序列注意力**：各卡在完整序列 $S$ 上对自己拥有的 $H/U$ 个头直接调标准 `AttentionImpl`（零算法近似、全内核通用）；
3. **逆向 All-to-All**（`scatter_idx=1, gather_idx=2`）：把输出 $O$ 从 **`[B, S, H/U, D]`** 还原回 **`[B, S/U, H, D]`**，继续后续 MLP。

**遇到头数或序列除不尽怎么办？（以 Z-Image-Turbo 30 头配 4 卡为例）** Strict Ulysses 死板地要求序列长 $S$ 和注意力头数 $H$ 同时被 `ulysses_degree` 整除。但 **`Tongyi-MAI/Z-Image-Turbo`** 偏偏有 **$H = 30$ 个头**，落到 4 卡上 $30 \bmod 4 = 2 \neq 0$，Strict Ulysses 当场罢工 `[B]`！

| 维度 | 传统 `auto_pad=True`（`_sp_plan` 序列补零） | 实验性 **`ulysses_mode="advanced_uaa"`**（Ulysses Anything Attention） |
| :--- | :--- | :--- |
| **解决序列长度不整除** | 在序列维末尾补零凑齐倍数；模型必须从 `get_forward_context()` 读取 `sp_original_seq_len` / `sp_padding_size` 手动构造 `AttentionMetadata(attn_mask=...)` `[A][B]` | 交换前通过 **`@torch.compiler.disable`** 修饰的 **`_all_gather_int()`**（防止标量 `.item()` 被 TorchDynamo 追踪破坏编译）收集各卡真实本地序列长，直接执行变长 **`all_to_all_single(..., output_split_sizes=seq_lens)`**，**零 padding、无需注意力掩码** `[A][B]` |
| **解决头数不整除**（如 30 头 / 4 卡） | **完全无法解决** `[B]` | 若 `head_cnt % ulysses_degree != 0`，仅在 Ulysses 交换内部将头维临时补齐至 `ulysses_degree` 的下一个倍数（30 → 32，每卡算 8 头），逆向 All-to-All 后切去多出的 2 个临时填充头（同样无缝覆盖 `joint_*` 张量）`[A][B]` |
| **注意力后端限制** | 仅 `TORCH_SDPA` 与 `FLASH_ATTN` 支持；配合 `mask_sp_padding=True` 会落入较慢的 varlen 路径 `[B]` | 无需掩码补齐，全内核通用 `[B]` |

<details class="ch02-note">
<summary>核对双流 Joint 语义、<code>copy_engine</code> 自动探测与 <code>VLLM_OMNI_PACKED_QKV</code> 开关细节</summary>

- **双流 Joint Attention 语义** `[A]`：当 `AttentionMetadata` 携带文本流 `joint_*` 时，默认 `joint_key`/`joint_value` 在 SP rank 间全量复制，每卡仅按 Ulysses head rank 切出对应的 $H/U$ 个头再与图像拼接；若显式标记 **`AttentionMetadata.joint_sharded`**，则文本流本身也沿序列维切分并随图像一同参与正/逆 All-to-All。
- **传输后端自动探测（`ulysses_a2a_backend`: `auto` / `nccl` / `copy_engine`）** `[A][B]`：CUDA 下 `a2a_permute` 将 Copy-Engine 融合 All-to-All 封装为带 `register_fake` 的纯函数式自定义算子（`ulysses_qkv_ce` / `ulysses_o_rev`），确保 `torch.compile` **零 graph break**；`auto` 遵循 vLLM `CustomAllreduce` 准入条件（单机 CUDA、>2 卡须全 NVLink 或 2 卡 PCIe P2P、GPU P2P + `torch.distributed._symmetric_memory` 可用、严格纯 Ulysses 且未开 CUDA Graph），全组一次性探测后按最弱节点一致（注：Qwen-Image-2.1 与 Turbo 在 CUDA 上默认走 NCCL，除非显式开启 `ulysses_overlap_chunks > 0`）。
- **Packed QKV 融合交换（`VLLM_OMNI_PACKED_QKV=1`，默认关）** `[A][B]`：标准 Ulysses 正向需对 $Q, K, V$ 发 **3 次**独立 `all_to_all_single`（加逆向 $O$ 共 4 次）。开启该平台中立开关后（须全组一致），在 strict 模式下对等形、同 dtype/device、无梯度且未启 `gate_compress` 的 $Q/K/V$ 拷入 destination-major 线协议缓冲 **`[world_size, B, S_local, H_local, 3, D]`**，以 **1 正 + 1 逆** 替代 3 正 + 1 逆。**官方实测警示 `[B]`**：合包减少通信启动次数，但引入了更大的单次消息与 staging 拷贝开销——二者可能抵消甚至倒挂，**务必在目标模型与硬件上实测对比**。
- **ROCm 实验性 Triton 融合 Staging（`VLLM_OMNI_ROCM_FUSED_QKV_PACK=1`）** `[A][B]`：用 **1 个融合 pack kernel** 替代 3 次输入拷贝、**1 个融合 unpack kernel** 替代 3 次输出物化（限 BF16/FP16/FP32/int32 正步长且在 32 位地址跨度内；不融合前方 QKV 投影 GEMM）。

</details>

---

### 3.2 Ring Attention、Hybrid USP 与 2D `Ulysses × AllGather-KV`

当卡数扩大到 8 卡或跨节点、或者模型 KV 头数很少时，Ulysses 会撞上 $U \le H$ 的头数上限和跨机 All-to-All 带宽墙。vLLM-Omni 提供三种高阶拓扑：

#### 1. Ring Attention（`RingParallelAttention` + `RingFlashAttnFunc`）

**先看直觉：把 $K/V$ 当作“接力棒”沿逻辑环击鼓传花，配合 Online Softmax LSE 边传边算。** `[B][D]`

与 Ulysses 互换序列和头不同，Ring Attention 全程把本地查询 $Q_i$ 死死**钉在本地显卡上**（形状始终为 `[B, S/R, H, D]`，不切分头），只让键值对 $(K_j, V_j)$ 沿 $R$ 张卡组成的逻辑环逐拍传 $R-1$ 步：第 $t$ 拍一边拿本地 $Q_i$ 和刚收到的 $(K_j, V_j)$ 算局部注意力，一边异步把 $(K_j, V_j)$ 发给下一张卡。以 **4 卡逻辑环（$R=4$）** 为例，4 拍无重复扫完 100% 全局 $K/V$：

| 轮转拍次 | Rank 0（本地 $Q_0$）计算块 | Rank 1（本地 $Q_1$）计算块 | Rank 2（本地 $Q_2$）计算块 | Rank 3（本地 $Q_3$）计算块 | 后台并行 P2P 环传动作 |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **Step 0** | $(K_0, V_0)$ | $(K_1, V_1)$ | $(K_2, V_2)$ | $(K_3, V_3)$ | 各卡异步将当前 $(K, V)$ 发往下一跳 $(r+1)\bmod 4$ |
| **Step 1** | $(K_3, V_3)$ | $(K_0, V_0)$ | $(K_1, V_1)$ | $(K_2, V_2)$ | 异步轮转下一块，与本地 FlashAttention 重叠 |
| **Step 2** | $(K_2, V_2)$ | $(K_3, V_3)$ | $(K_0, V_0)$ | $(K_1, V_1)$ | 异步轮转最后一块，与本地 FlashAttention 重叠 |
| **Step 3** | $(K_1, V_1)$ | $(K_2, V_2)$ | $(K_3, V_3)$ | $(K_0, V_0)$ | 末拍无需再发，完成全部 $4$ 块全局归一化输出 |

**没看全 $K/V$ 怎么能边算边合并？—— Online Softmax LSE 归一化。** 只要单卡内核在返回当前块局部输出 $O_b$ 时附带标量对数分母 **LSE**（Log-Sum-Exp，$\ell_b = \log \sum_k e^{s_{b,k}}$），就能在 FP32 中按权重精确并入历史累加态 $(O_{\text{acc}}, \ell_{\text{acc}})$，无需回看旧块 `[B][D]`：
$$\ell_{\text{new}} = \operatorname{logaddexp}(\ell_{\text{acc}}, \ell_b), \qquad O_{\text{new}} = O_{\text{acc}}\cdot e^{\ell_{\text{acc}}-\ell_{\text{new}}} + O_b\cdot e^{\ell_b-\ell_{\text{new}}}$$

vLLM-Omni 在推理路径中通过 **`try_fused_ring_merge`** 把上述 FP32 重标定融合为单次累加更新（支持返回 LSE 的 **FA2、Hopper/SAIL PPU FA3、Blackwell FA4/vLLM bundled FA、AITER、FlashInfer 与 PyTorch SDPA**）`[A][B]`。注意 Ring **不支持任意 `attention_mask`**（与 `auto_pad=True` 不兼容）；若存在连续后缀填充，须发布全局 **`valid_kv_length`** 由 Ring 逐块裁剪 `[B]`（双流模型将 `joint_query` 拼入图像 `query`，`joint_key`/`joint_value` 作为静态前缀保留；PyTorch $\ge 2.14$ 支持实验性 `TORCHDYNAMO_ENABLE_P2P_COMPILATION=1` `[A][B]`）。

#### 2. Hybrid SP / USP（`ulysses_degree × ring_degree`）
将卡群拆成二维网格：**机内高带宽 NVLink/HCCS 跑内层 Ulysses，外层/跨机跑 Ring 轮转 $K/V$** `[B]`。注意一个容易踩坑的硬约束：即便开了 `ulysses_mode="advanced_uaa"`，Ring 层依然强制要求**同一 Ring 组内各 rank 在 Ulysses 交换后看到完全一致的 post-Ulysses 序列长度 `S_global`**，不一致则在进入 Ring 前立即报错拦截 `[A][B]`。

#### 3. 2D 替代拓扑：`Ulysses × AllGather-KV`（`ulysses_degree × allgather_degree`, `ring_degree=1`）
某些稀疏注意力内核需要基于完整全局序列计算动态稀疏掩码，无法接受 Ring 逐块增量的语义——它们要**稳定的全局 $K/V$ 索引** `[B]`。`UlyssesAllGatherKVParallelAttention` 先在机内做 Ulysses，再沿跨组维度把 $K/V$ 全量拼齐，同时保持 $Q$ 本地切分 `[A][B]`：
$$[B, \frac{S}{U\cdot A}, H, D] \xrightarrow[\texttt{defer\_joint=True}]{\text{Ulysses A2A}} [B, \frac{S}{A}, \frac{H}{U}, D] \xrightarrow{\text{AllGather } K/V} K,V:[B, S, \frac{H}{U}, D] \xrightarrow{\text{Local-}Q/\text{Global-}KV} [B, \frac{S}{A}, \frac{H}{U}, D] \xrightarrow{\text{Rev Ulysses}} [B, \frac{S}{U\cdot A}, H, D]$$

这里有一个极巧的防呆设计：**Ulysses 阶段特意设置 `defer_joint=True`**，推迟拼接文本 `joint_key/value`，避免文本在随后的 AllGather 阶段被荒谬地重复复制 $A$ 份 `[A][B]`！

<details class="ch02-note">
<summary>核对 <code>Ulysses × AllGather-KV</code> Rank 布局公式与五大约束</summary>

- **严格 Rank 映射不变量（[build_ulysses_allgather_rank_groups](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/distributed/parallel_state.py#L572-L610)）** `[A]`：对 SP 组内位置 $p \in [0, U\cdot A)$，映射为 $\text{ulysses\_rank} = p \bmod U$、$\text{allgather\_rank} = \lfloor p / U \rfloor$。以 4 卡（`U=2, A=2`）为例：连续 Ulysses 组 `[0, 1]`、`[2, 3]` 先拼出连续子段，步长 $U=2$ 的 AllGather 组 `[0, 2]`、`[1, 3]` 再按序一拼即还原无乱序全局序列。
- **五大硬约束** `[A][B]`：不支持三维度叠加（必须 `ring_degree = 1`）、仅限非因果注意力、要求各 rank 序列等长（或 `auto_pad` + 全局 2D mask / `mask_sp_padding=True`）、不支持 Scheduler-paged KV、不支持 `TRTLLM_ATTN`。

</details>

---

## 4. 硬件级重叠对决：为什么 CUDA 能做到“0 SM 抢占”，而 Ascend NPU 必须“非对称同步”？

把通信放到侧流、Attention 放到计算流同时跑，很快会撞上一堵微架构墙：**传统 NCCL / HCCL 集合内核本身就要吃掉大量 SM 或 AI Core 算力搬运数据**。vLLM-Omni 在 **NVIDIA CUDA** 与 **Huawei Ascend NPU** 上分别顺应各自硅片原语，演化出两条截然不同的底层工程路线 `[A][B]`。

```arch:sp-cuda-vs-ascend
```

> [!WARNING]
> **双平台共通硬边界**：开启 **CUDA/Device Graph Capture** 会**同时禁用 CUDA 与 Ascend NPU 两种 Ulysses 重叠路径** `[B]`。

### 4.1 NVIDIA CUDA：独立 DMA Copy Engine + 无内核信号量，实现真正“0 SM 抢占”

NVIDIA GPU 上有独立于 SM 阵列的异步 **DMA Copy Engine**，驱动也提供无需启动 GPU kernel 的 **Stream Memory Operations**（`cuStreamWriteValue32` / `cuStreamWaitValue32`）。vLLM-Omni 用这两项特性实现了两条零 SM 抢占通道 `[A]`：

1. **Ulysses 零 SM 重叠（[CEOverlapUlysses](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/parallel/ulysses_ce_overlap.py#L60-L96), `--ulysses-overlap-chunks N`）**：把本地头均分为 `chunks` 组——当计算流算第 `c` 块 FlashAttention 时，Copy Engine 通过每 peer 独立的 `t_in`/`t_out` 流调用 `cudaMemcpy2DAsync` 后台接收第 `c+1` 块 $Q/K/V$ 并写回第 `c-1` 块 $O$；跨卡栅栏全靠 `cuStreamWriteValue32`/`WaitValue32` 完成，**占用 0 个 SM**，不抢 FlashAttention 一个 Warp `[A]`！
   - **反直觉细节——本卡自环行必须留在主计算流**：同卡内做“自己拷给自己”的 strided copy 时，CUDA 驱动派发的是 **SM kernel** 而非 Copy Engine；若放进侧流会被占满 SM 的 FlashAttention 活活饿死，因此本卡自身行刻意留在主计算流执行 `[A]`。
2. **Ring NVLink 双缓冲 DMA（`VLLM_OMNI_RING_CE_TRANSPORT=1`, `ring/ce_transport.py`）**：用 NVLink DMA `cudaMemcpyAsync` 把 $K/V$ 块直接写入后继卡（`succ`）的双缓冲对称内存 **`[2 slots][K, V][B, S_local, H, D]`**，SM 上只残留极轻单 warp 信号核 `[A]`。Wan2.2 720p BF16 下，`ring_degree = 8`（$S_{\text{local}} = 9450$）每卡双缓冲仅占 **`387 MB`**，`ring_degree = 2` 约 **`1.55 GB`**；靠 `FREE[j]`/`READY[j]` 乒乓交替，全程零额外 staging 拷贝 `[A]`。

<details class="ch02-note">
<summary>核对 <code>CEOverlapUlysses</code> Epoch 状态机、零拷贝工作区与 bit-identical 守卫</summary>

- **Epoch 无锁状态机**：对称内存头部放置单调递增的 `uint32` epoch 标志数组：`READY[N]`（本卡接收区可安全写入）、`IN[chunks][N]`（对端第 `c` 块输入已落位）、`OUT[N]`（对端全部块输出已落位）`[A]`。
- **只增不缩的零拷贝工作区**：共享工作区全组锁步只增不缩（混合分辨率请求不反复重分配），采用零 copy-out 设计——调用方直接读工作区视图，直到下一次交换确认前次计算彻底消费完才发布下一 epoch 的 `READY` `[A]`。
- **首调 bit-identical 精确性守卫（`VERDICTS`）**：首次遇到某种注意力内核与张量形状组合时，全部 rank 同时跑一遍重叠路径与标准参考路径，**仅当所有 rank 输出逐 bit 完全一致时**，才写入 `VERDICTS` 保留重叠，详见[校验逻辑](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1519-L1548) `[A][B]`。

</details>

---

### 4.2 Huawei Ascend NPU：为什么必须“非对称同步”，又怎么用 `[2, 10, 2]` 破 `0.2 ms` 启动税？

CUDA 版本的流内存操作依赖平台 API。Ascend 路径采用 HCCL 侧流和独立的同步顺序，可对照[设计文档](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/sequence_parallel.md?plain=1#L81-L101)与 [NPUOverlapUlysses 实现](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/parallel/ulysses_overlap_npu.py#L43-L108)。`[A][B]`

1. **最容易踩爆的硬件陷阱——双向非对称跨流同步（`NPUOverlapUlysses`）**：
   默认 `auto`/`nccl` 路径在独立 **`torch.npu.Stream`** 侧流上发起异步 **HCCL `all_to_all_single(async_op=True)`** 重叠通信与计算。但两个方向的同步原语**绝不能对称写** `[A][B]`：
   - **计算流 → 侧流**（等注意力算完 $O$ 再发逆向 HCCL）：用轻量 **`NPU Event`**，侧流能准确观测计算流记录的事件；
   - **侧流 → 计算流**（等正向 HCCL 把下一块 $Q/K/V$ 收到再算注意力）：**严禁使用流事件！** 在 TorchNPU/HCCL 语义下，`async_op=True` 提交的集合任务**不被后续同流上的 stream event 观测**——误用 `wait_event` 会让计算流越过未完通信直接读脏数据！唯一正确写法是对 HCCL 返回句柄显式调用 **`Work.wait()`** `[A][B]`。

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

2. **先判断能否进入重叠分支，再算分块字节数**。[源码](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1437-L1517)要求 strict Ulysses、U 大于 1、R 等于 1，且未启用分页注意力。形状、掩码、布局和图捕获等检查也要通过。单 HCCS 域每次 HCCL 约 0.2 ms 的开销来自特定测试环境。`[A][B]`

   - **均分**。一个分区、批大小为 1 时，设全局序列长为 $S$，头数为 $H$，每头维度为 $D$，均分为 $c$ 块，每元素 $w$ 字节。头数须能被 $Uc$ 整除。以单个 Q 张量为例，发送到单 peer 的单块字节数为
     $$B_{\text{chunk}} = \frac{S}{U}\times\frac{H}{Uc}\times D\times w.$$
     [3 MiB 门槛](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1489-L1493)用于这个单块值。小于门槛就返回 0，改走标准交换。
   - **可复算反例**。取 `S=8192, U=4, R=1, H=24, D=128`，BF16，每元素 2 字节。不分块时每个 peer 有 3 MiB 的 Q。均分两块后，每块只有 `2048 × 3 × 128 × 2 = 1,572,864 B = 1.5 MiB`，该分支关闭。若 S 增至 16,384，每块恰为 3 MiB，通过大小检查。`[A][D]`
   - **显式头数**。若指定 `ulysses_overlap_chunk_sizes=[2,10,2]`，[该分支](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py#L1470-L1493)要求 3 块共 14 个头，U=4 时全局须有 56 个头。此时不执行上述均分的 3 MiB 检查。头数不符的层仍走标准交换。`[A]`
   - **实际收益**。返回 2 或 3 表示候选分块数。首次运行还要验证所有 rank 的输出一致性。能掩盖多少通信时间需在真实设备上追踪。`[A][D]`

3. **Ascend A5 建组前的配置检查**。[validate_hccl_overlap_config](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/distributed/parallel_state.py#L613-L635)对显式 `hccl_expansion_mode=3`（AIV）并开启分块重叠的组合报错，理由是该组合尚未通过性能验证。可选择 mode 2（AICPU）或关闭分块重叠。若未指定 mode，建组函数允许走默认配置，实际策略取决于环境。`[A]`

<details class="ch02-note">
<summary>核对 Ascend 对称内存 <code>NPUUlyssesSymmetricMemory</code>（Triton-Ascend + NPUSHMEM）四项契约</summary>

- **纯 Python 栈实现**：基于 **Python + Triton-Ascend**（无需维护仓库 C++/AscendC 编译扩展）+ TorchNPU **NPUSHMEM** 分配器（`symm_mem.empty` + `rendezvous`）+ `cann-shmem` wheel / `libshmem.so`，内核直读对端对称内存并写入最终注意力布局 `[A][B]`。
- **四项严苛运行时契约** `[A][B]`：
  1. 仅支持 **eager 执行**；
  2. 仅支持 strict Ulysses（`ulysses_degree > 1, ring_degree = 1, allgather_degree = 1`）；
  3. Ulysses 组必须覆盖**同一 HCCS 域内按完全相同顺序排列的全部 `WORLD` rank**（因受限于 `WORLD` 级 barrier，NPU 策略工厂**显式拒绝将其与 `Ulysses × AllGather-KV` 组合**）；
  4. 单流对称发起；每次交换前置 **publication barrier**、后置 **reuse barrier**；输出返回**自有存储**（非 CUDA 式零拷贝视图），可增长共享 staging 区须在销毁 Process Group 前全组集体释放。

</details>

可在下方计算器切换设备和分块参数，先比较均分前后的单 peer 载荷，再检查显式头数是否匹配。时间线用于说明依赖顺序。

```widget:sp-overlap-calc
```

---

## 5. 全景对照：NVIDIA CUDA vs Huawei Ascend NPU 跨子系统总表

把 [第 05 章](./05_Diffusion_Runtime与Continuous_Batching.md)、[第 06 章](./06_MixFusion混合分辨率批处理原理与实测.md) 与本章的底层差异收束为一张生产部署速查矩阵 `[A][B]`：

| 差异维度 | NVIDIA CUDA 实现 | Huawei Ascend NPU 实现 | 根本硬件/运行时动因 |
| :--- | :--- | :--- | :--- |
| **对称内存 Ulysses** (`copy_engine`) | `a2a_permute`（CUDA Copy Engine + `torch.distributed._symmetric_memory`，带 `register_fake` 兼容 `torch.compile`，零拷贝视图） | `NPUUlyssesSymmetricMemory`（Python + **Triton-Ascend** + **NPUSHMEM** / `cann-shmem`；限 eager / strict Ulysses / 全 `WORLD` 单 HCCS 域；自有存储输出；拒配 AllGather-KV） | 依托 `cann-shmem` 避开仓库 C++/AscendC 扩展；受限于 `WORLD` 级 barrier |
| **头分块重叠机制** (`--ulysses-overlap-chunks`) | `CEOverlapUlysses`：每 peer 独立流 DMA `cudaMemcpy2DAsync` + **0 SM `cuStreamWriteValue32`/`WaitValue32`**；本卡行留计算流；`VERDICTS` bit-identical 守卫 | `NPUOverlapUlysses`：默认 `auto`/`nccl` 路径（无需 `cann-shmem`），独立 `torch.npu.Stream` 发异步 HCCL `all_to_all_single(async_op=True)` | Ascend 无独立 Copy Engine 与 Stream Memory Ops |
| **跨流同步原语** | 双向对称 CUDA Event / Stream Memory Op | **双向不对称**：计算→侧流用 **`NPU Event`**；侧流→计算**严禁用事件**，必须 **`Work.wait()`** | TorchNPU/HCCL（`2.10.0.post7` / 910B）流事件不观测 `async_op=True` HCCL |
| **分块调优与小消息保护** | 当前路径只支持均分头块 | 均分后单 peer、单张量、单块小于 3 MiB 时跳过重叠。显式头数走独立检查 | 单 HCCS 域约 0.2 ms 启动代价只作参考 |
| **集合执行引擎校验** | 不适用 | Ascend A5 拒绝显式 mode 3 配合正重叠块数。可选 mode 2，未指定时按默认方式建组 | 该组合尚未通过性能验证 |
| **MixFusion Attention（Ch 06）** | FlashAttention 原生多文档 Varlen（`cu_seqlens`） | `FLASH_ATTN` 不声明多文档 varlen → Masked 图长分桶 + **PR `#11865`** 同长直连优化（同尺寸 `-21.5%`） | Ascend `FLASH_ATTN` 契约暂不支持任意独立多样本 varlen |
| **`mp` 进程关停宽限期（Ch 05）** | 普通平台 **`15 s`** | NPU 共享宽限期 **`60 s`**，外层 NPU `mp` Stage Client 等待 **`80 s`**（`uses_multiproc` 控制） | NPU 底层运行时在应用关闭后仍需较长时间完成上下文与设备清理 |

---

## 6. 第二篇总结与通向第三篇

本篇从逻辑阶段、独立副本和数据传输，讲到语音分块、扩散调度与序列并行。对照论文与代码时，注意三个层次。模型决定传先验 ID 还是转移 KV。连接器、内存池与拓扑决定字节搬运路径。执行模式和实际的硬件能力决定能否打包、重叠或回退。MixFusion 打包与 SP 需要分别评估。

下一篇从[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md)开始，讨论 SGLang-Omni 如何根据计算依赖选择进程、设备与副本布局。比较时请分别核对 CUDA MPS、同卡权重共享白名单、普通张量传输与分页 KV 的接口限制。

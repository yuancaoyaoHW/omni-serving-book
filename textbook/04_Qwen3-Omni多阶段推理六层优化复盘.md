# 第 04 章：Qwen3-Omni 多阶段推理六层优化复盘

## 1. 同一套三阶段语音模型，怎么从“卡顿慢于实时”压榨出 `5.42×` 吞吐？

**在 3 张 GPU、64 路并发的 Seed-TTS EN 实验中，平均音频 RTF 从 1.15 降到 0.47，首包延迟从 5.884 秒降到 0.632 秒。** 这些数字来自[官方复盘图 7–9](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)的五档配置。第六项热路径优化另用长上下文单请求评估。`[B]`

**先看相邻配置的变化，再算累计收益。**
- **起点（L1 Batch）**：刚拆开三阶段并开了批处理，吞吐只有 `2.16 req/s`，用户要干等 **`5.88 秒`** 才听到第一个音节，且 `RTF = 1.15 > 1.0`（生成跟不上播放）`[B]`；
- **L2 差异化 CUDA Graph**：三阶段各套不冲突的图捕获方案，干掉高频小步的 Python 发射税，吞吐一口气暴涨 **`+299%`**（`2.16 → 8.60 req/s`），RTF 首次跌破 1.0（`0.59`）`[B]`；
- **L3 Async Chunk 异步分块**：打破整段屏障，首块只需 `4` 帧就开播，TTFP 断崖式暴降 **`−77%`**（`2790 → 655 ms`）——**但监控却抓到一个反常回弹：RTF 居然从 `0.59` 倒退回 `0.63`！** `[B]`
- **L4 Async Output**。图 5 追踪窗口内的 Talker 步间空隙由约 2.8 ms 降至 41 µs。另在并发扫描中，C=64 的平均 RTF 降至 0.47，吞吐增至 11.3 req/s。`[B]`
- **L5 选择性副本**。Thinker 保持一份，下游两个阶段各扩为两份，吞吐达 11.7 req/s，比 L4 高约 3.5%，为 L1 的 5.42 倍。`[B][D]`
- **L6 长上下文单请求实验**。清理热路径后，独立测试的 E2EL 从 21.28 降至 7.37 秒，降幅 65.4%。`[B]`

下图并列展示六项工作。前五档按顺序比较，第六项单看它自己的前后对照。

```arch:qwen3-omni-6stack
```

<details class="ch02-note">
<summary>本章版本基线、三阶段硬规格与 60 秒六层优化总账卡</summary>

- **所属教材**：《全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni》
- **版本与资料基线**：2026-07-01 官方工程复盘博客（vLLM-Omni Team & Ant Group SCT Team，正文及 Figures 7–9 原图精确数值）；上游源码 `qwen3_omni/pipeline.py`、`qwen3_omni_moe.yaml`、`stage_pool.py`、`load_balancer.py`；官方设计文档 `design/feature/{async_chunk,omni_async_output_materialization}/` 与 `arXiv:2610.09307v1`（Tables 3, 6, 7）。
- **不可用次级引用透明标注 `[U]`**：2026-07 博客文末指向 `tests/dfx/perf/tests/test_qwen3_omni_multi_replicas.json` 的上游 raw 链接实测返回 **`HTTP 404 Not Found`**；本章所有数字均直接取自官方博客正文、Figures 7–9 原图矢量数据点及 `design/feature/`、`2610.09307v1` 中的展示数据。假设计算单列为 `[D]`。
- **证据分级约定**：`[A]` 官方源码/配置 · `[B]` 官方论文/博客/设计文档 · `[C]` 公开 CI 基准口径 · `[D]` 严格数学/工程推导 · `[U]` 未公开/演进中/不可达引用。
- **全栈坐标**：`L2 · 全模态语音流水线端到端性能调优标本` · 上游 [02 Stage Graph](./02_vLLM-Omni演进与Stage_Graph范式.md) · [03 副本池与传输](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) → **本章** → 下游 [05 Diffusion Runtime](./05_Diffusion_Runtime与Continuous_Batching.md) · [08 SPG 拓扑](./08_SPG拓扑理论与部署决策第一性原理.md) · [10 放置感知通信与 Dual-AR 单图](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) · [12 十维对决](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。
- **测量边界**：图 5 中固定窗口的步间差值约为 2.759 ms。把它外推到连续 545 步，只是估算，需验证每步都存在该空隙以及计算与拷贝的实际重叠。并发数不等于每个 Talker 批次的大小。`[B][D]`

**Qwen3-Omni 三阶段硬规格对照表（`pipeline.py` & `qwen3_omni_moe.yaml`）**

| 维度 | Stage 0 · Thinker | Stage 1 · Talker | Stage 2 · Code2Wav |
| :--- | :--- | :--- | :--- |
| **执行类型** | `LLM_AR` | `LLM_AR` | `LLM_GENERATION`（非 AR 声码器） |
| **模型结构与规模** | AuT 音频编码器 + SigLIP2 视觉编码器 + `30B-total / 3B-active` MoE | `3B-total / 0.3B-active` MoE + 5 层 MTP，输出共 16 组码本 | `~200M` 并行 ConvNet 声码器 |
| **默认显存占比（CUDA）** | `0.92` | 独立/共置按部署分配 | 仅 `0.06` |
| **采样随机性** | `temperature: 0.0`（贪婪） | **唯一随机采样阶段**：`seed: 42, temperature: 0.9, top_k: 50, repetition_penalty: 1.05, max_tokens: 4096, stop_token_ids: [2150]` | `temperature: 0.0`（确定性解码） |
| **Prefix Caching** | **`enable_prefix_caching: true`**（复用 KV + hidden rows） | 关闭 | 关闭 |
| **抢占策略** | 上游标准重算/换出 | 强制 **`recompute_preemption="fail"`** + `reserved_blocks` 准入预留 | 分块无跨步 AR KV |
| **CUDA Graph 挂载** | 外层 vLLM `CUDAGraphWrapper` | 外层 `CUDAGraphWrapper` + 内层 Predictor `torch.compile(dynamic=False, epilogue_fusion=False)`（无第二图） | 内层自定义 `CUDAGraphDecoderWrapper` + `precompute_snake_caches()` |

**六层优化“对症下药”总账表（前五档为 3-GPU、`c=64`、Seed-TTS EN，第六项单独评估 `[B]`）**

| 层级 | 核心 PR | 攻克的头号瓶颈 | 主打收益指标（`c=64` 相对上步） | 副作用与联动修正 |
| :---: | :--- | :--- | :--- | :--- |
| **L1 · Batch** | 基础层 | 单体耦合 + 微计算 SM 饥饿 | 基线：`2.16 req/s` / TTFP `5884 ms` / RTF `1.15` | RTF `> 1.0`，慢于实时播放 |
| **L2 · CUDA Graph** | `#523, #669, #2376` | 高频短解码步的 Python CPU dispatch 税 | **吞吐暴涨 `+299%`**（`2.16→8.60`）、TTFP `−53%`、RTF `−49%`（`0.59`） | 单步吞吐跃升最大的一层；但跨阶段仍全量同步阻塞 |
| **L3 · Async Chunk** | `#727, #951, #1656` | 阶段间全量屏障同步锁死 TTFP | **TTFP 暴降 `−77%`**（`2790→655 ms`，`c=1` 至 `129 ms`）、吞吐 `+8%` | 单步 TTFP 降幅最大；观察到 RTF 回升（`0.59→0.63`） |
| **L4 · Async Output** | `#4476` | 同步构建 Connector 载荷产生 `~2.8 ms` 步间 GPU 气泡 | **步间隙缩 `~68×`**（`2.8 ms→41 µs`）、吞吐 **`+22%`**（`11.3`）、RTF **`−25%`**（`0.47`） | 同时记录到 TTFP 为 `631 ms` |
| **L5 · Stage Replicas** | `#2396, #3855` | 语音侧数百步短循环高并发排队饱和 | `c=64` 达峰值 **`11.7 req/s`（总 `5.42×`）**，`c=32` 达 `6.77`（`6.21×`） | 长输出重载下需警惕上游单卡 Thinker 瓶颈回迁（对照 Ch 03 Table 7） |
| **L6 · Hot-Path Cleanup** | `#3007, #3164, #3878` | 随句长线性膨胀的 $O(L)$ 通信、D2H 与 HF `generate()` 税 | 长上下文单请求：E2EL **`21.28→7.37 s`（−65.4%）**、TTFP `−43.8%`、RTF `−60.6%` | 必须叠加 **fp32 RMSNorm/RoPE** 数值护栏防音质退化 |

</details>

---

## 2. 标本解剖：Qwen3-Omni 三阶段流水线与源码级约束

以下对照 [Qwen3-Omni 部署文件](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L20-L135)和[阶段定义](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/pipeline.py#L30-L105)。12 月配置用于解释当前代码。7 月三卡基准使用独立部署配置，不能只凭默认 YAML 复现。`[A][B]`

### 2.1 三阶段不对称计算画像与端点契约

[原始论文图 7](https://arxiv.org/html/2602.02204v1#S4.F7)及随文说明记录了视频任务上的文本和音频输出均值，分别为 150.9 和 545.4 个时间步。这一比值约 3.6，不能套用到任意语音请求。`[B]`

1. **Stage 0 · Thinker（`LLM_AR`）**：重型多模态理解与文本大脑——前置 AuT 音频编码器与 SigLIP2 视觉编码器，主干为 `30B-total / 3B-active` MoE Transformer。其文本 token 流直接发往客户端，同时将 hidden states 与 embeddings 通过 `SharedMemoryConnector` 推向 Talker。
   - **端点约束与自动降级**：`QWEN3_OMNI_PIPELINE` 通过 `EndpointRestriction` 拒绝普通 `/v1/completions`，建议对话请求走 `/v1/chat/completions`（因 Thinker → Talker 交接严格依赖 Chat Template 边界结构），请求体以 `modalities: ["text"]` 或 `["text", "audio"]` 选择模态；若加载的检查点 `enable_audio_output=False`（如纯理解 Captioner 变体），`resolve_qwen3_omni_pipeline()` 会自动降级解析为单阶段 `QWEN3_OMNI_THINKER_ONLY_PIPELINE` `[A]`。
2. **Stage 1 · Talker（`LLM_AR`）**。在[指定 Instruct 检查点](https://huggingface.co/Qwen/Qwen3-Omni-30B-A3B-Instruct/blob/12a3ac6661e685620bbc6616b7217b26469a81dd/config.json)中，Talker 主干为 20 层，预测器为 5 层。首组加 15 个残差组构成一帧。代码[按 num_code_groups 减一计算补全步数](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L432-L440)，[Code2Wav 校验 16 组输入](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni_code2wav.py#L451-L460)。阶段停止 ID 为 `2150`。`[A]`
3. **Stage 2 · Code2Wav（`LLM_GENERATION`）**：约 `200M` 参数的非自回归并行 ConvNet 声码器，无自回归解码循环，按分块长度并行把离散 codec 还原为 PCM 音频波形，裁剪左上下文与 padding 后实时流式吐给客户端。

### 2.2 源码级两大“隐藏护栏”：不可重算抢占与随机采样域隔离

读懂下面两条来自 `pipeline.py` 的源码级硬约束，就能避开线上最难排查的两类灵异故障 `[A]`：

- **护栏一 · 为什么 Talker 必须声明 `recompute_preemption="fail"`？**
  Talker 每步的输入融合了帧内多码本嵌入和 Thinker 的文本条件。仅靠首组 ID 无法恢复其余 15 个残差组及 `last_talker_hidden`。调度器按[需求估计](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/preemption_reserve.py#L3-L8)预留容量，减少抢占风险。若仍被抢占，则[终止请求并报告截断](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/core/sched/omni_scheduler_mixin.py#L885-L903)，防止重播不一致的音频。`[A]`
- **护栏二 · 唯一随机采样阶段的确定性隔离**：
  [默认部署](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L74-L88)的 Talker 使用 `seed: 42, temperature: 0.9, top_k: 50, repetition_penalty: 1.05, max_tokens: 4096`。首组与残差组采用请求级随机流，有助于控制随机性。仍须复核模型版本、算子与精度，不应由种子推出跨硬件波形逐位一致。`[A][D]`

---

## 3. 六层递进式优化全拆解（Why → Mechanism → Payoff）

官方 2026-07 复盘博客在 **3 张可见 GPU（编号 `0/1/2`）**、Seed-TTS `en` 数据集上进行了严格的逐层受控叠加实验（L1 到 L5 每档独立重启服务并跑满 `c = 1 / 16 / 32 / 64` 四档并发，对应 `10 / 160 / 320 / 640` 条 prompts，每轮 `5` 次 warmup）。请结合下方交互式流水线甘特仿真器，一层一层剥开每一毫秒延迟和每一分吞吐是从哪里抠出来的！

```widget:async-chunk-gantt
```

### 3.1 第 1 层：Stage Decomposition & Per-Stage Batching（Baseline `Batch`）

- **痛点（Why）**：如果不拆分，Thinker、Talker、Code2Wav 绑在一条循环里互相掣肘；但拆成独立 Stage 后立刻面临第二个坑——**微计算饥饿（Single-request micro-work）**。单条请求的每次 Talker MTP 前向和 Code2Wav 分块前向计算量极小，在 `c=64` 并发下逐条串行发射会让 GPU SM 在 kernel 启动间隙大量空转。
- **机制（How）**：将三阶段提升为一等运行时对象，各自配置独立 `max_num_seqs`（如 `64`）、采样参数与批调度策略：
  - Talker 将并发活跃请求的 MTP 前向聚合成整批执行；
  - Code2Wav 在 `Qwen3OmniMoeForConditionalGeneration` 中按 `seq_token_counts` 切分扁平 codec 输入，pad 成统一三维张量 `[batch_size, num_quantizers, max_seq_len]` 批量并行跑声码器，再按每条请求的真实码长与左上下文长度精确裁剪对齐 `[A][B]`。
- **基线**。`c=64` 时吞吐 2.16 req/s，Mean Audio TTFP 为 5,884 ms，Mean Audio RTF 为 1.15。平均生成耗时长于合成音频时长。是否发生播放中断还取决于预缓冲、块间隔和网络抖动。`[B][D]`

### 3.2 第 2 层：差异化 CUDA Graph 捕获（PRs `#523, #669, #2376`）

- **痛点**。Talker 反复执行短步解码，主机发射多个小核可能造成 GPU 空闲。测量时需区分文本 TPOT、音频生成 RTF 和逐步时间线。
- **机制（How）**：**切忌给三个结构迥异的阶段套同一种 CUDA Graph！** 团队针对每个 Stage 的计算图拓扑设计了三套精准差异化挂载方案 `[A][B]`：

```mermaid
flowchart TB
    subgraph S0["Stage 0 · Thinker (LLM_AR)"]
        G0["外层: CUDAGraphWrapper\n(enforce_eager=False)\n消除 AR 解码 Python 发射税"]
    end

    subgraph S1["Stage 1 · Talker (LLM_AR + 5L MTP)"]
        G1A["外层: CUDAGraphWrapper\n捕获 Talker 外层解码循环"]
        G1B["内层 5L Code Predictor\ntorch.compile(dynamic=False,\nepilogue_fusion=False)\n默认 use_cuda_graphs=False 防嵌套冲突"]
        G1A --> G1B
    end

    subgraph S2["Stage 2 · Code2Wav (ConvNet)"]
        G2A["内层: CUDAGraphDecoderWrapper\n按 (B, Q, F) 形状桶捕获\n(含首块小帧桶)"]
        G2B["录图前: precompute_snake_caches()\n移出 SnakeBeta 缓存计算\n流式直走 chunked_decode_with_cudagraph"]
        G2A --> G2B
    end
```

这里有两个极其关键的工程细节，是线上踩过坑才换来的经验 `[A][B]`：
1. **为什么 Talker 内层 5L Code Predictor 不开第二层 CUDA Graph？** 因为外层 Talker 已经套了 vLLM `CUDAGraphWrapper`，如果在内层 Predictor 再启嵌套图捕获会直接触发 CUDA Graph 捕获冲突；因此内层改用 **`torch.compile(dynamic=False, epilogue_fusion=False)`** 并在 CUDA 上默认置 `use_cuda_graphs=False`（仅在需要时经由 connector extra 开启稳定的 `code_predictor_prefix_graphs`）。其中 **`epilogue_fusion=False`** 是生死攸关的精度开关——它阻止编译器将 RMSNorm / RoPE 尾融合掉，确保与参考路径数值一致！
2. **为什么 Code2Wav 捕获前必须跑 `precompute_snake_caches()`？** 声码器中的 SnakeBeta 激活函数依赖静态预计算缓存，若留在前向里会触发动态分配破坏录图；将其提前至加载期 `enable_cudagraph()` 之前算好，并枚举包含首块小帧桶（`initial_codec_chunk_frames`）在内的 `(batch, num_quantizers, frames)` 静态桶，流式模式下由 `chunked_decode_streaming` 直接命中 `_cudagraph_wrapper.chunked_decode_with_cudagraph` `[A][B]`。

- **收益（Payoff）**：这是整个六层优化中**单层吞吐增幅最大**的一步！在 `c=64` 下 `[B]`：
  - 吞吐从 `2.16` 飙升至 **`8.60 req/s`（`+299%` / 近 `4×`）**；
  - Mean Audio TTFP 从 `5884 ms` 砍半至 **`2790 ms`（`−53%`）**；
  - Mean Audio RTF 从 `1.15` 暴降至 **`0.59`（`−49%`）**，首次稳稳跨越 `1.0` 实时红线！

### 3.3 第 3 层：Async Chunk 跨阶段异步分块流水（PRs `#727, #951, #1656`）

- **痛点（Why）**：虽然吞吐涨了 4 倍，但 `c=64` 下用户依然要干等 **`2.79 秒`**（`c=1` 也要等 `745 ms`）才能听到第一个音节！根源在于阶段间依然是**全量屏障同步（barrier-synchronized）**：Talker 必须傻等 Thinker 把整段文本写完才开工，Code2Wav 必须傻等 Talker 把整段语音码本吐完才开始合波——哪怕生成首段可听音频只需要区区 **4 帧** codec。
- **机制（How）**：把“整段接力”改造成“流水线并行咬合” `[A][B]`：
  1. **下游预热**。[Orchestrator](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/engine/orchestrator.py#L3978-L4014)预先提交下游占位请求，让建档和选路与上游计算重叠。若请求只返回文本，不必预热语音阶段。
     - 占位 token 用于长度估计。物理页准入受调度与实时容量制约，不能把预热时间视为全部 KV 已经分配完成的时间。
     - [Thinker 输出嵌入等原料](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1029-L1044)。[Talker 构造用户片段](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L1888-L1911)时，才按位置把文本嵌入送入 `text_projection`，将多模态中间层特征送入 `hidden_projection`。两条路径都将 2048 维输入映射到 1024 维。`[A]`
  2. **非对称块尺寸设计**：
     - `Thinker → Talker` 的[首块](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/stage_input_processors/qwen3_omni.py#L795-L857)需要完整提示相关的行与特殊嵌入。在博客介绍的精简路径中，后续每步仅发送新增嵌入行。单行 BF16 的 `2048 × 2 = 4096 B` 不含元数据或序列化成本。`[A][B][D]`
     - `Talker → Code2Wav` 在标准 CUDA 配置下以 4 帧开始，稳态每 25 帧合成一次，最多带 25 帧左上下文。单 H200 专用配置采用固定斜坡。须检查平台覆盖后的最终值。`[A]`
  3. **计算与 IO 异步解耦**：`OmniRunnerDataPlane` 以 `{external_req_id}_{stage_id}_{chunk_id}` 为键在后台线程异步执行 `OmniConnector.put()/get()`，凭 `OmniConnectorOutput` 通知 `OmniSchedulingCoordinator` 唤醒就绪请求；等待数据的请求绝不阻塞同阶段其它就绪请求；
  4. **高并发微批护栏（`design/feature/async_chunk/`）**：在极端高并发下，新到的单条小块可能频繁把连续 decode 步打散成低效混合 prefill 步，Connector `extra` 提供 `ar_prefill_admission_min_batch` / `ar_prefill_admission_max_wait_ms` / `ar_prefill_admission_min_running` 与统一的 `generation_min_batch_size` / `generation_max_wait_ms` 用于聚拢微批 `[A][B]`。
- **收益（Payoff）**：这是前五档中**单层 TTFP 降幅最大**的一步！
  - 3-GPU Sweep（`c=64`）：Mean Audio TTFP 从 `2790 ms` 断崖式暴降至 **`655 ms`（`−77%`）**，`c=1` 从 `745 ms` 压至 **`129 ms`**；吞吐再增 `+8%`（`8.60 → 9.30 req/s`）`[B]`；
  - 补充独立消融印证：在 [H800 独立实验](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/docs/design/feature/async_chunk.md?plain=1#L39-L55)（CUDA Graph 开，100→100+audio，50 prompts）上，`async_chunk` 在 `c=1` 将 TTFP 从 `6459.34` 砍至 `522.99 ms`（**`−92%`**），`c=10` 从 `13410.44` 砍至 `1628.88 ms`（**`−87.9%`**）、E2EL 降 `17%` `[B]`；在 [技术报告表 6](https://arxiv.org/html/2610.09307v1#S5.T6)（2× H100, Fixed-Len-2500/900）上，$C=32$ 下关闭 `async_chunk` 会引发级联排队，使 TTFT 暴涨 **`6.74×`**（`507.8 → 3420.1 ms`）、E2EL 恶化 **`1.88×`**（`72.63 → 136.62 s`）`[B][C]`。
  - 在三卡 C=64 下，Mean Audio RTF 从 0.59 回升至 0.63。要定位原因，应查看步间时间线，不能从 RTF 单独反推某段 GPU 空闲的长度。

### 3.4 第 4 层：Async Output 非阻塞载荷物化（PR `#4476`）

- **问题**。[优化博客图 5](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)展示了一段 Talker 解码的时间线。同步构包需要等待输出就绪、搬运与组装数据，这段工作进入相邻两次解码之间的关键路径。`[B]`
- **机制（How）**：模型阶段属性 [`use_async_omni_output`](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py#L257-L396) 控制异步物化，不能把它直接写成通用 YAML 开关（在最新 MRv2 架构中落地为 `OmniAsyncOutput` + `NativeOutputWorker` + `OmniRunnerDataPlane.publish_output()`）`[A][B]`：
  - 主解码线程只把输出张量快照移交至环形槽位容量缓冲（按 dtype/device 分组复用单个容量槽，等待上一轮 D2H Copy Event 后安全覆盖，避免按 prefill 长度无限膨胀显存），降低对下一步 GPU 解码的阻塞；
  - 后台守护线程 `NativeOutputWorker` 与 GPU 计算并行，异步完成 D2H 拷贝、载荷拼装与 `OmniConnector.put()` 发布，并在已走原生数据面发布时主动清除 `pooler_output` 别名，防止调度器重复序列化。
- **收益（Payoff）**：
  - **Profiler 实测（Figure 5）**：连续 Talker 解码步间的 GPU 空闲气泡从 **`~2.8 ms` 压缩至 `~41 µs`（紧凑约 `68×`）** `[B]`！
  - **3-GPU Sweep（`c=64`）**：不仅彻底收复第 3 层的 RTF 反弹，还反超一大截——吞吐从 `9.30` 跃升至 **`11.3 req/s`（`+22%`）**，Mean Audio RTF 从 `0.63` 暴降至 **`0.47`（`−25%`）**，TTFP 也顺势微降至 **`631 ms`（`−4%`）** `[B]`！

以下时序图示意标准 4 帧首块路径。控制面预热下游，数据面异步交接，实际时长取决于调度、窗口与批大小。`[A][D]`

```mermaid
sequenceDiagram
    autonumber
    participant Orch as Orchestrator (Control Plane)
    participant T0 as Stage 0: Thinker (AR GPU)
    participant W0 as NativeOutputWorker + DataPlane
    participant Conn as SharedMemoryConnector
    participant K1 as Stage 1: Talker (AR GPU)
    participant C2 as Stage 2: Code2Wav (CUDAGraph)

    Orch->>K1: _prewarm_async_chunk_stages (zero placeholder -> WAITING_FOR_CHUNK)
    Orch->>C2: _prewarm_async_chunk_stages (zero placeholder -> WAITING_FOR_CHUNK)
    Orch->>T0: Submit real multimodal prompt (Stage 0)
    T0->>W0: Chunk 0 prefill snapshot -> ring buffer slot (non-blocking)
    T0->>T0: Start next Thinker step when ready
    W0->>Conn: Async D2H + put(key=ext_id_0_0)
    Conn-->>K1: Deliver chunk after input becomes ready
    K1->>K1: Project text and multimodal rows
    K1->>Conn: Async publish first 4 codec frames (initial_codec_chunk_frames=4)
    Conn-->>C2: Wake Code2Wav -> chunked_decode_with_cudagraph (small initial bucket)
    C2-->>Orch: Stream first PCM packet
    loop Steady-state streaming (chunk_size=1 text / 25 codec frames + 25 left ctx)
        T0->>W0: O(1) single-row embed.decode -> async publish
        K1->>Conn: Publish next 25-frame chunk
        C2-->>Orch: Trim left context & stream continuous audio chunks
    end
```

**微批与斜坡配置。** 线上可调 `ar_prefill_admission_min_batch` 和 `generation_max_wait_ms` 等参数，观察合批收益和等待代价。[标准 CUDA 平台覆盖](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe.yaml#L117-L124)清空斜坡并关闭 Talker 直出首帧。[单 H200 专用配置](https://github.com/vllm-project/vllm-omni/blob/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/deploy/qwen3_omni_moe_h200.yaml#L29-L40)使用 `[1, 2, 4, 8, 16, 25]` 并开启首帧路径。固定序列不测量用户端缓冲水位。`[A]`

#### 步间空隙如何换算为时间？哪些问题仍需测量？

[图 5](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)中约 2.8 ms 和 41 µs 是特定窗口的步间空隙。[Qwen3-Omni 模型报告](https://arxiv.org/html/2509.17765v1#S2.SS4)给出的 12.5 Hz 意味着每帧对应 80 ms 音频。二者的量纲不同。下面按恒定间隔作假设计算。`[B][D]`

1. **单请求估算**。若每个间隙都等长，且全部串行处在关键路径上，N 步有 N−1 个间隙。`[D]`
   - **常规 `10 s` 语音回答（`125` 步，`124` 个步间隙）**：同步构包累计气泡为 $124 \times 2.8\text{ ms} = \mathbf{347.2\text{ ms}}$，异步物化后压缩至 $124 \times 0.041\text{ ms} \approx \mathbf{5.1\text{ ms}}$（详见 [附录 Q5](./附录_全模态推理系统工程实战与推演手册.md)）。
   - **假设一段 545 步的回复**。按平均帧率换算约 43.6 秒，包含 544 个步间隙。时长取整参照早期论文，并未在这次追踪中测量。
     $$T_{\text{bubble, sync}} = 544 \times 2.8\text{ ms} = 1523.2\text{ ms} \approx \mathbf{1.52\text{ s}}, \qquad T_{\text{bubble, async}} = 544 \times 0.041\text{ ms} \approx \mathbf{22.3\text{ ms}}$$
     假设成立时，两种步间空隙累计相差约 1.50 秒。实际端到端收益还受其他阶段和队列影响。
   - 若只看每个同步间隙相对一帧语音的长度，$2.8/80=0.035$。在 N 帧整段音频中还要乘以 $(N-1)/N$。表 4-2 中 C=1 的平均 RTF 从 0.16 降至 0.14，这个观测应独立报告。
2. **高并发敏感性分析**。C=64 表示客户端并发，连续批处理下每拍的有效批大小可变。假设一个批步纯计算耗时为 8–11 ms、同步间隙均为 2.8 ms，且无重叠，则间隙占该步墙钟时间的 $2.8/(11+2.8)$ 至 $2.8/(8+2.8)$，约为 20%–26%。这是说明用的假设区间。`[D]`
3. **可证实的收益**。官方 C=64 的 RTF 从 0.63 降至 0.47，吞吐从 9.30 升至 11.3 req/s。要把 25.4% 的 RTF 降幅分配给特定原因，还需要同一批次的实际批大小、计算和间隙分布、异步重叠率及各段排队时间。`[B][D]`

### 3.5 第 5 层：选择性 Stage 副本扩展与亲和负载均衡（PRs `#2396, #3855`）

- **痛点（Why）**：前四层打满之后，在 3 卡 `1 Stage / GPU` 拓扑下继续拉高并发至 `c=32/64`，监控显示 30B Thinker 所在的 GPU 0 仍有算力余量，而承载数百步短循环的 Talker（GPU 1）与 Code2Wav（GPU 2）率先形成排队瓶颈。
- **机制（How）**：保持 GPU 0 上单副本 Thinker 不变（省下复制 30B 权重的巨额显存），仅通过部署覆盖将 GPU 1 与 GPU 2 重排为 **`2× Talker + 2× Code2Wav`** 水平副本池 `[A][B]`：
  ```json
  {
    "stage_overrides": {
      "1": {"num_replicas": 2, "devices": "1,2"},
      "2": {"num_replicas": 2, "devices": "1,2"}
    }
  }
  ```
  路由由 [第 03 章](./03_vLLM-Omni副本池_跨Stage传输与Session控制.md) 剖析的 `StagePool` 承接：遵循 `Session Sticky → Request Binding (_affinity) → Inherited Affinity → Load Balancing` 序列；本地模式下双 Talker 由 `_select_talker_replica` 交替轮询，共置 Code2Wav 由 `select_code2wav_replica` 结合 `_replica_load()` 与主副权重动态分流；分布式模式则通过 `OmniCoordClientForHub` + `LoadBalancer`（`Random` / `RoundRobin` / `LeastQueueLength`）选点并锁定亲和 `[A]`。
- **收益与负载边界辨析（Payoff & Boundary）**：
  - C=64 下，峰值 11.7 req/s，相对 L4 增约 3.5%，相对 Batch 为 5.42 倍，TTFP 为 632 ms，RTF 为 0.47。C=32 的吞吐为 6.77 req/s。`[B][D]`
  - 对比[技术报告表 6](https://arxiv.org/html/2610.09307v1#S5.T6)和[表 7](https://arxiv.org/html/2610.09307v1#S5.T7)，Fixed-Len-2500/900 在 C=32 时，三卡 RTF 反而高于两卡（0.732 与 0.630）。上游准入和交接可能限制扩容。和 Seed-TTS 的比较同时改变了拓扑、负载与基准版本，不能据此锁定单一瓶颈。`[B][D]`

### 3.6 第 6 层：Hot-Path Cleanup 热路径微优化与 fp32 数值护栏（PRs `#3007, #3164, #3878`）

前五层全部是框架级结构优化；但把长上下文单请求放进细粒度 Profiler 后，团队又揪出六处**随句子长度线性累积（$O(L)$）的隐形性能蛀虫**，一次性连根拔除 `[A][B]`：

1. **Decode-Only Connector Handoffs（通信从 $O(L)$ 降至 $O(1)$/step）**：只有 Chunk 0 传递完整的 Thinker Prefill 隐藏态；此后每个解码步**仅发送新增的单行 `embed.decode`**，彻底消灭长语音下每步重复 CPU 序列化与全量拷贝；
2. **单卡回落 `uni` Executor**：移除 `distributed_executor_backend` 的隐式 `"mp"` 默认值，单卡场景直接回落至进程内 `uni` executor，削掉多进程 IPC 与 Worker 同步税；
3. **连接器载荷构造瘦身**：以逐 token 追加 decode embedding 取代每块边界反复 `torch.cat` 全量复制；且当请求的最终阶段已在本地、无需喂给下游时，直接跳过构造 pooler / multimodal CPU 载荷，杜绝无谓 D2H；
4. **Talker Code Predictor 彻底重写**：废弃驱动极短序列的 Hugging Face `generate()`（摆脱其每步 Python dispatch、动态张量分配与笨重 KV-cache 封装），改写为 **re-prefill + SDPA + 原生 GQA + 内联 top-k 采样 + 缓存模块引用 + `torch.compile`**，严丝合缝嵌于外层 Talker CUDA Graph 之下；
5. **GPU 常驻解码状态与 Stage-Local 快路径**：将 `hidden_states.last`、`hidden_states.trailing_text`、`embed.tts_pad_projected` 与 `codes.audio` 全部留在 GPU 常驻缓冲 **`model_intermediate_buffer`** 中片上复用，杜绝逐 Talker 步的 D2H→H2D 往返同步；Talker 与 Code2Wav 跳过昂贵的多模态 `get_mrope_input_positions` 改用轻量线性位置编码；`_store_value` 检查张量设备，避免对已在 CPU 的张量做冗余 `.to("cpu")`；
6. **数值精度护栏（Numerical Precision Guardrail）**：速度再快，声音糊了也是零分。重写路径强制 **RMSNorm 方差计算与 RoPE 保持 `fp32`**（配合 `epilogue_fusion=False`），并为每次调用分配独立的 embedding 缓冲，防止跨请求内存别名污染（aliasing）引发爆音或乱码 `[A][B]`。

- **长上下文单请求实测收益（Payoff）**（该层已融入底层 DFX [Design for X，性能与可靠性工程] perf 基线，单独报告前后对照 `[B]`）：
  - **E2EL**：`21.28 s → 7.37 s`（**`−65.4%` / `2.89×` 提速**）；
  - **Audio TTFP**：`3197 ms → 1796 ms`（**`−43.8%`**）；
  - **Audio RTF**：`0.71 → 0.28`（**`−60.6%`**）。

---

## 4. 并发扫描的 60 个图示数据点与独立消融

> [2026-07 官方博客](https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization)的图 7–9 分别给出[吞吐](https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-reqps.svg)、[音频 RTF](https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-rtf.svg)、[音频 TTFP](https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-ttfp.svg)。以下按图中展示精度与原文圆整百分比列出，使用已圆整数字重新计算时会有细微差异。`[B]`

### 表 4-1：3-GPU 并发 `c = 64` 逐层递进汇总（Seed-TTS EN, 640 prompts + 5 warmup `[B]`）

| 优化步骤 | 新增核心机制 | Talker / Code2Wav 副本 | 吞吐 (`req/s`)<br>图示值（博客圆整） | 相对上步增幅 | Mean Audio TTFP | 相对上步变化 | Mean Audio RTF | 相对上步变化 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Baseline (Batch)** | 三阶段拆分 + 独立 `max_num_seqs=64` 批处理 | `1 / 1` | `2.16`（2.2） | — | `5884 ms` | — | `1.15` | — |
| **2. + CUDA Graph** | Thinker/Talker 外图 + Predictor compile + Code2Wav 内图 | `1 / 1` | `8.60`（8.6） | **`+299%`** (~4×) | `2790 ms` | **`−53%`** | `0.59` | **`−49%`** |
| **3. + Async Chunk** | 占位预热 `WAITING_FOR_CHUNK` + 分块流水 | `1 / 1` | `9.30`（9.3） | `+8%` | **`655 ms`** | **`−77%`** | `0.63` | `+6.8%` |
| **4. + Async Output** | 非阻塞异步物化（步间隙 `2.8 ms → 41 µs`） | `1 / 1` | **`11.3`** | **`+22%`** | **`631 ms`** | `−4%` | **`0.47`** | **`−25%`** |
| **5. + Stage Replicas** | GPU 1,2 选择性扩为 `2× Talker + 2× Code2Wav` | `2 / 2` | **`11.7`** | `+4%` | `632 ms` | 持平 | **`0.47`** | 持平 |
| **累计总提升 (1 → 5)** | L1 基线至 L5 组合 | `1/1 → 2/2` | **`2.16 → 11.7` (`5.42×`)** | — | **`5884 → 632 ms` (`−89.3%`)** | — | **`1.15 → 0.47` (`−59.1%`)** | — |

### 表 4-2：3-GPU 全并发扫描完整矩阵（`c = 1, 16, 32, 64`，按展示精度读取 Figures 7–9 SVG `[B]`）

| 指标 | 并发度（Prompt 数） | 1. Batch | 2. + CUDA Graph | 3. + Async Chunk | 4. + Async Output | 5. + Stage Replicas | 累计变化 (1 → 5) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Request Throughput (`req/s`)**<br>*(Figure 7)* | **`c = 1`** (10) | `0.29` | `1.34` | `1.67` | `1.91` | `1.90` | **`6.55×`** |
| | **`c = 16`** (160) | `0.55` | `2.74` | `3.01` | `3.49` | **`3.60`** | **`6.55×`** |
| | **`c = 32`** (320) | `1.09` | `5.72` | `5.69` | `6.55` | **`6.77`** | **`6.21×`** |
| | **`c = 64`** (640) | `2.16` | `8.60` | `9.30` | `11.3` | **`11.7`** | **`5.42×`** |
| **Mean Audio RTF**<br>*(Figure 8, `< 1.0` 快于实时)* | **`c = 1`** (10) | `0.82` | `0.19` | `0.16` | `0.14` | **`0.13`** | **`−84.1%`** |
| | **`c = 16`** (160) | `0.93` | `0.27` | `0.29` | `0.23` | **`0.23`** | **`−75.3%`** |
| | **`c = 32`** (320) | `0.99` | `0.38` | `0.39` | `0.31` | **`0.31`** | **`−68.7%`** |
| | **`c = 64`** (640) | `1.15` | `0.59` | `0.63` | `0.47` | **`0.47`** | **`−59.1%`** |
| **Mean Audio TTFP (`ms`)**<br>*(Figure 9, 对数坐标)* | **`c = 1`** (10) | `3456` | `745` | `129` | **`121`** | `129` | **`−96.3%`** |
| | **`c = 16`** (160) | `6377` | `1624` | `315` | **`279`** | `280` | **`−95.6%`** |
| | **`c = 32`** (320) | `5824` | `1932` | `425` | `433` | **`409`** | **`−93.0%`** |
| | **`c = 64`** (640) | `5884` | `2790` | `655` | **`631`** | `632` | **`−89.3%`** |

### 表 4-3：专项补充实测对照（第 6 层清理、Profiler 气泡与跨硬件消融 `[B][C]`）

| 专项测试与口径来源 | 对比基线 → 优化配置 | 核心实测结果 |
| :--- | :--- | :--- |
| **L6 · Hot-Path Cleanup**（博客 §6）<br>长上下文单请求测试 | 清理前 → 清理后 | E2EL: `21.28 s → 7.37 s`（**`−65.4%` / `2.89×`**）<br>TTFP: `3197 ms → 1796 ms`（**`−43.8%`**）；RTF: `0.71 → 0.28`（**`−60.6%`**） |
| **L4 · Async Output Trace**（博客 Fig. 5）<br>连续 Talker 解码步间 GPU 空隙 | 同步载荷构造 → 异步输出 | Step-to-step GPU idle gap: **`~2.8 ms → ~41 µs`（紧凑 `~68×`）** |
| **Async Chunk 独立消融**（`feature/async_chunk/`）<br>H800 + CUDA Graph，随机文本 100→100+audio，50 prompts | `async_chunk=False` (`bs=1`) → `True` (`bs=1`)<br>（另对比 `False` + Code2Wav `bs=64`） | `c=1`: TTFP `6459.34 → 522.99 ms`（**`−92%`**）、E2EL `6581.80 → 6179.79 ms`、RTF `0.24 → 0.22`<br>`c=10`: TTFP `13410.44 → 1628.88 ms`（**`−87.9%`**）、E2EL `13522.99 → 11152.71 ms`（`−17%`）、RTF `0.49 → 0.41`；关闭 `async_chunk` 时单开 Code2Wav `bs=64` 可使 `c=10` E2EL `13.5 → 9.5 s`（`−30%`） |
| **MRv2 vs V1 Default**（`2610.09307v1` Table 3）<br>2× H200, `ee8fdab1d` (+1-line guard), Fixed-Len-2500/900 | V1 Default → MRv2（`C=32`, `async_chunk` ON） | TTFP `1064.6 → 500.4 ms`（`−53.0%`）；E2EL `75.06 → 39.53 s`（`1.90×`）；RTF `0.423 → 0.212`（`2.00×`） |

> [!NOTE]
> **引用完整性声明 `[U]`**：博客参考列表中的 `tests/dfx/perf/tests/test_qwen3_omni_multi_replicas.json` 在上游仓库 `main` 分支核验时返回 `HTTP 404 Not Found`（对应单机测试 `test_qwen3_omni_async_chunk.json` 可正常访问 `HTTP 200`）。因多副本完整实测已直接承载于博客正文及 Figures 7–9 原图中，该 JSON 链接失效不影响任何数据准确性。

---

## 5. 四大异构硬件平台适配差异（CUDA / ROCm / Ascend NPU / Intel XPU）

将 Qwen3-Omni 从单一 CUDA 集群迁移到多硬件生产环境时，**最大的现实落差不是控制面，而是各厂商执行图捕获与算子支持碎片化**。vLLM-Omni 通过 `vllm_omni/deploy/qwen3_omni_moe.yaml` 中的 `platforms:` 分节与 `OmniPlatform` 启动探测器（NVML / AMDSMI / `torch.npu` / XPU），让用户只需执行同一条命令 `vllm serve Qwen/Qwen3-Omni-30B-A3B-Instruct --omni --port 8091` 即可自动合并硬件增量 `[A][B]`：

| 硬件平台 | 拓扑 / 并行默认 | 执行图与编译策略 | 平台特有算子与关键避坑原因 |
| :--- | :--- | :--- | :--- |
| **NVIDIA CUDA** | 默认单卡/多卡灵活；`cuda_mps: true`；Stage 0 显存 `0.92`、Stage 2 `0.06` | Thinker/Talker 外层图 + Predictor `torch.compile(epilogue_fusion=False)` + Code2Wav `CUDAGraphDecoderWrapper` | 必须显式配置 **`custom_ops: ["+rotary_embedding"]`**（防止上游 compiled native MRoPE 垂直融合 Q/K RMSNorm 引发音频失真）；`main` 持续演进 `code_predictor_kv_cache`、`codec_fused_snake`、`atomic_chunk_shm`、`prefill_cudagraph_capture_token_sizes` `[A]` |
| **AMD ROCm** | 复用 GPU Worker + Triton attention 默认 | Stage 0/1 可用图优化；**Stage 2（Code2Wav）强制 `enforce_eager: true`** | Code2Wav 内部的 `UpSample1d` 调用 `F.conv_transpose1d`，在 ROCm 上需走 MIOpen 非图捕获安全路径，强开图捕获会失败 `[A][B]` |
| **华为 Ascend NPU** | **Stage 0 TP=2**（设备 `0,1`），**Stage 1 & 2 共置设备 `2`**；通信后端 `hccl` | **三阶段统一 `cudagraph_mode: PIECEWISE`** | Qwen3-Omni 在 NPU 上不满足 FULL graph 安全约束，且 `code_predictor` 含有 `MaskedSelect` 动态控制流算子；平台层另封装 Ascend custom ops、NZ 权重格式、fused-MoE forward context 与 `YuanrongTransferEngineConnector` `[A][B]` |
| **Intel XPU** | **Stage 0 TP=4**；通信后端 `xccl` / `ccl` | **三阶段全部 `enforce_eager: true` 且 `max_cudagraph_capture_size: 0`** | 当前全 eager 稳态运行；按实际平台验证 NIXL 与跨节点路径 `[A][B]` |

---

## 6. 工程反模式、实战诊断决策表与避坑指南（Pitfalls & Triage）

### 6.1 线上症状 → 根因快速定位矩阵（Production Triage）

以下症状对应排查假设。先核对配置，再结合设备追踪、阶段队列与请求分布做单变量验证。`[D]`

| 观测到的线上症状 | 优先怀疑的根因层 | 验证手段与针对性修复 |
| :--- | :--- | :--- |
| **`c=64` 下 RTF `> 1.0`、TTFP 达数秒、GPU 利用率毛刺极密** | 缺失 **L2 差异化 CUDA Graph**（或某阶段意外回退 eager） | 检查日志是否命中 `CUDAGraphWrapper` 与 `CUDAGraphDecoderWrapper` 形状桶；确认未在非目标平台误设 `enforce_eager: true` |
| **RTF 很健康（`< 0.6`），但 TTFP 依然高达 `2–3 s`** | **L3 `async_chunk` 未生效**（退回全量屏障同步） | 核验 Connector 边配置与 `_prewarm_async_chunk_stages` 预热日志；调小 `initial_codec_chunk_frames`（默认 `4`）或启用 `codec_chunk_ramp` |
| **分块显著缩短 TTFP，RTF 却反弹** | 同步构包、合批变化或交接等待 | 对齐单请求和批次时间线，控制并发对照异步输出开关 |
| **高并发下增加下游副本后 RTF 反而变大** | 上游准入、交接或下游合批效率可能受限 | 检查各阶段的批大小、队列时间、TPOT 与连接器延迟，再调整副本数 |
| **短句正常、长上下文单请求 E2EL 飙至 `20 s+`** | 触发 **L6 $O(L)$ 热路径回归**（重复 `torch.cat`/全量拷贝/HF `generate()`） | 核验 Chunk 0 后仅发单行 `embed.decode`、解码状态常驻 `model_intermediate_buffer` 且 Code Predictor 走 SDPA+GQA 重写路径 |
| **性能极快，但合成语音爆音、含糊或长尾追加乱码（WER 飙升）** | 破坏了 **fp32 数值护栏** 或命中 Talker 采样/停机异常 | 确认 CUDA 配置含 `custom_ops: ["+rotary_embedding"]`、`epilogue_fusion=False`、RMSNorm/RoPE 保持 `fp32`，并用 Whisper WER 回归门禁核查 |

### 6.2 高频工程反模式清单

| # | 实战反模式 | 线上故障现象与根因 | 正确修复做法 |
| :---: | :--- | :--- | :--- |
| **1** | **在 Talker 内层 5L Code Predictor 上再开一层 CUDA Graph** | 与外层 Talker `CUDAGraphWrapper` 发生嵌套图捕获冲突，导致启动录图崩溃 `[A][B]` | 保持外层 Talker 图 + 内层 Predictor `torch.compile(dynamic=False, epilogue_fusion=False)` 且 CUDA 默认 `use_cuda_graphs=False` |
| **2** | **仅凭异步分块的首包收益判断总吞吐** | 该基准 C=64 开启异步输出后吞吐从 9.30 增至 11.3 req/s，RTF 从 0.63 降至 0.47 `[B]` | 分开测量两项开关，比较首包、稳态吞吐和排队 |
| **3** | **CUDA 上遗漏 `custom_ops: ["+rotary_embedding"]` 或开启 `epilogue_fusion=True`** | 上游编译融合改变 Q/K RMSNorm 与 RoPE 数值精度，导致合成语音失真、杂音或 WER 升高 `[A][B]` | 坚守数值精度护栏：保留 `["+rotary_embedding"]`、`epilogue_fusion=False`、RMSNorm 方差与 RoPE 强制 `fp32` |
| **4** | **忽视 Talker `recompute_preemption="fail"` 盲目塞满显存配额** | 显存吃紧触发抢占时，因 Talker 无法由 layer-0 token ID 重建第 1 至 15 组残差码本和解码状态，请求直接报错失败 `[A]` | 核查 `OmniARScheduler` 的 `reserved_blocks` 准入预留，并为 Talker 预留合理 KV 安全余量 |
| **5** | **把 CUDA 录图配置直接套用到 ROCm / Ascend NPU** | ROCm 上 Code2Wav `conv_transpose1d` 录图失败；Ascend NPU 因 `MaskedSelect` 触发 FULL graph 崩溃 `[A][B]` | 善用 `qwen3_omni_moe.yaml` 的 `platforms:` 自动合并策略（ROCm Stage 2 eager，Ascend 三阶段 `PIECEWISE`，XPU 全 eager） |

---

## 7. 本章小结与下章导航

**三卡、Seed-TTS EN、C=64 下，Batch 到 Replicas 的吞吐为原来的 5.42 倍，平均音频首包延迟降低 89.3%。** 若已启用异步输出，单看增加下游副本，收益约 3.5%。热路径清理另测长上下文单请求，不能把那项结果再乘上并发实验的倍率。`[B][D]`

至此，我们已经完整打通了 vLLM-Omni 的 **AR / Generation 多阶段主线（第 02–04 章）**。接下来，vLLM-Omni 的另一半江山——**视觉与视频 Diffusion 生成引擎**——将正式登场：
- 想看 Diffusion 如何实现 Request-Level 与 Step-Level Continuous Batching、让新请求在去噪步间无缝插队？请继续阅读 **[第 05 章：Diffusion Runtime 与 Continuous Batching](./05_Diffusion_Runtime与Continuous_Batching.md)**；
- 想看不同分辨率图像如何零填充打包进同一大 GEMM？见 **[第 06 章：MixFusion 混合分辨率批处理原理与实测](./06_MixFusion混合分辨率批处理原理与实测.md)**；
- 想横向对比 SGLang-Omni 如何把 Slow AR + Sampling + Fast AR 融进**单个统一 CUDA Graph**，以及哪些模型允许同卡共享权重？可直达 **[第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md)** 与 **[第 10 章](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md)**，或在 **[第 12 章](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)** 查看双框架硬核对决。

#!/usr/bin/env python3
"""Deterministic builder for the offline Omni-Serving Interactive Reader Portal.

Reads:
  - textbook/*.md (all 15 chapters across 5 parts; tolerates missing chapters gracefully during parallel drafting)

Outputs:
  - docs/data/book_data.js  (window.OMNI_BOOK_DATA, 100% offline, zero CORS for file:// & http://)
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEXTBOOK = ROOT / "textbook"
DOCS_DIR = ROOT / "docs"
DOCS_DATA = DOCS_DIR / "data"

PART_DEFS = [
    ("overview", "总览与因果骨架", [
        "00_总览与技术地图.md",
        "00B_全栈因果地图与单请求解剖标本.md",
    ]),
    ("part1", "第一篇 · 模型计算特征与第一性原理", [
        "01_全模态模型解剖与计算特征.md",
    ]),
    ("part2", "第二篇 · vLLM-Omni 全栈架构与 Diffusion 引擎", [
        "02_vLLM-Omni演进与Stage_Graph范式.md",
        "03_vLLM-Omni副本池_跨Stage传输与Session控制.md",
        "04_Qwen3-Omni多阶段推理六层优化复盘.md",
        "05_Diffusion_Runtime与Continuous_Batching.md",
        "06_MixFusion混合分辨率批处理原理与实测.md",
        "07_Diffusion_Sequence_Parallel与异构硬件实现.md",
    ]),
    ("part3", "第三篇 · SGLang-Omni 拓扑理论与实时交互运行时", [
        "08_SPG拓扑理论与部署决策第一性原理.md",
        "09_SGLang-Omni源码调用链与Pipeline内部机制.md",
        "10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md",
        "11_Full-Duplex全双工交互式运行时.md",
    ]),
    ("part4", "第四篇 · 双框架对决与工程实战手册", [
        "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md",
        "附录_全模态推理系统工程实战与推演手册.md",
    ]),
]

SYSTEM_LAYERS = [
    {"id": "L0", "short": "L0 全局/对比", "title": "全局地图、因果链、十维架构对决与工程手册", "color": "#8b9ab0"},
    {"id": "L1", "short": "L1 模型与Codec", "title": "全模态模型解剖、RVQ 1920:1、Dual-AR 与 Thinker-Talker 计算特征", "color": "#3b82f6"},
    {"id": "L2", "short": "L2 vLLM-Omni栈", "title": "vLLM-Omni Stage Graph、StagePool、MRv2、Async Chunk 与 Diffusion 引擎", "color": "#a855f7"},
    {"id": "L3", "short": "L3 SGLang-Omni栈", "title": "SGLang-Omni SPG 五元组、4 层零拷贝通信、Dual-AR 单图与全双工运行时", "color": "#06b6d4"},
    {"id": "L4", "short": "L4 硬件/并行/实战", "title": "Sequence Parallel、CUDA Copy-Engine vs Ascend NPU 与多硬件生产实战", "color": "#10b981"},
]

CHAPTER_SYSTEM_META = {
    "00_总览与技术地图": {
        "layerId": "L0",
        "role": "14 份 S/A 一手主源总目、2026 双框架演进时间线、证据分级规范与四角色阅读路线",
        "upstream": [],
        "downstream": [
            "00B_全栈因果地图与单请求解剖标本",
            "01_全模态模型解剖与计算特征",
            "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
        ],
        "causalChains": ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"],
        "traceSteps": ["S1", "S2", "S5", "S10", "S13"],
        "ripple": "若跳过版本时间线与口径审计，极易混淆 vLLM-Omni stage_args/MRv2 代际差异或直接裸比异构 Benchmark。",
    },
    "00B_全栈因果地图与单请求解剖标本": {
        "layerId": "L0",
        "role": "8 条全栈因果传导链 (C1–C8)、Qwen3-Omni 语音流式 & HunyuanImage-3.0 跨范式统一标本与 10 条核心 ADR",
        "upstream": ["00_总览与技术地图"],
        "downstream": [
            "01_全模态模型解剖与计算特征",
            "02_vLLM-Omni演进与Stage_Graph范式",
            "08_SPG拓扑理论与部署决策第一性原理",
        ],
        "causalChains": ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"],
        "traceSteps": ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11", "S12", "S13", "S14"],
        "ripple": "脱离端到端单请求标本精读源码，容易把局部吞吐当全局目标而踩入瓶颈回迁或 D2H 气泡陷阱。",
    },
    "01_全模态模型解剖与计算特征": {
        "layerId": "L1",
        "role": "4 阶段全模态范式、VQ/RVQ 1920:1 压缩、Dual-AR vs Thinker-Talker 异构 KV 与“4 可统一 vs 2 必须差异化”边界",
        "upstream": ["00_总览与技术地图", "00B_全栈因果地图与单请求解剖标本"],
        "downstream": [
            "02_vLLM-Omni演进与Stage_Graph范式",
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "08_SPG拓扑理论与部署决策第一性原理",
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
        ],
        "causalChains": ["C1", "C2", "C3"],
        "traceSteps": ["S3", "S4", "S6", "S7"],
        "ripple": "把 Talker 与 Fast AR 硬合为同一 ModelRunner 或对连续投影输入误套 token-ID RadixCache，将直接破坏批调度与缓存正确性。",
    },
    "02_vLLM-Omni演进与Stage_Graph范式": {
        "layerId": "L2",
        "role": "vLLM-Omni 三阶段演进、5 层 resolve_omni_config() 解析、事件驱动 Orchestrator 与 MRv2 转正审计",
        "upstream": ["00B_全栈因果地图与单请求解剖标本", "01_全模态模型解剖与计算特征"],
        "downstream": [
            "03_vLLM-Omni副本池_跨Stage传输与Session控制",
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "05_Diffusion_Runtime与Continuous_Batching",
        ],
        "causalChains": ["C1", "C4", "C8"],
        "traceSteps": ["S1", "S2", "S4", "S8"],
        "ripple": "沿用已废除的 stage_args 或忽略 modality-set completion 与纯文本 shortcut，会导致音频流过早截断或无谓占用 Talker 槽位。",
    },
    "03_vLLM-Omni副本池_跨Stage传输与Session控制": {
        "layerId": "L2",
        "role": "StagePool 无共享集合副本池、7 种 D2H2D OmniConnector、跨范式 AR→DiT Paged KV、Session 分权与 VeRL-Omni",
        "upstream": ["02_vLLM-Omni演进与Stage_Graph范式"],
        "downstream": [
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "05_Diffusion_Runtime与Continuous_Batching",
            "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
        ],
        "causalChains": ["C1", "C4", "C8"],
        "traceSteps": ["S2", "S5", "S10", "S13"],
        "ripple": "脱离阶段吞吐比盲目扩下游副本会在高并发触发上游 Thinker 瓶颈回迁；强拆小 TTS 为双卡分离更会令吞吐下跌 61.7%。",
    },
    "04_Qwen3-Omni多阶段推理六层优化复盘": {
        "layerId": "L2",
        "role": "Thinker/Talker/Code2Wav 6 层递进优化（差异化 CUDA Graph、Async Chunk、Async Output 2.8ms→41µs、选择性副本与热路径 O(1)）",
        "upstream": ["01_全模态模型解剖与计算特征", "02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"],
        "downstream": ["12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计", "附录_全模态推理系统工程实战与推演手册"],
        "causalChains": ["C1", "C4"],
        "traceSteps": ["S4", "S5", "S6", "S7", "S8"],
        "ripple": "未开启 Async Output 时 Talker 步间残留 ~2.8 ms GPU 气泡；Talker 内外双开 CUDA Graph 或误开 epilogue_fusion 会导致冲突或音频失真。",
    },
    "05_Diffusion_Runtime与Continuous_Batching": {
        "layerId": "L2",
        "role": "Diffusion Stage/Worker 五大不变量、uni/mp/ray 后端、mp 两阶段异步 D2H 与 Step-Level 7 步 Tick 动态插队",
        "upstream": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"],
        "downstream": [
            "06_MixFusion混合分辨率批处理原理与实测",
            "07_Diffusion_Sequence_Parallel与异构硬件实现",
        ],
        "causalChains": ["C5"],
        "traceSteps": ["S9", "S10"],
        "ripple": "StepRequestState 若挂在共享 Pipeline 属性上或退休未失效缓存 InputBatch，将触发跨请求状态串扰与显存泄漏。",
    },
    "06_MixFusion混合分辨率批处理原理与实测": {
        "layerId": "L2",
        "role": "1D Token GCD 零填充切块、fits_chunk_budget 门控 (1328² 拒入)、逐请求 2D RoPE 与 3 路能力自适应 Attention 隔离",
        "upstream": ["05_Diffusion_Runtime与Continuous_Batching"],
        "downstream": ["07_Diffusion_Sequence_Parallel与异构硬件实现", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        "causalChains": ["C5"],
        "traceSteps": ["S9", "S10", "S11"],
        "ripple": "缺失预算门控时混入 1328×1328 (6889 tok) 会令 GCD 塌缩至 1、chunk 暴涨至 17,129；且当前与 SP > 1 及 Paged KV 互斥。",
    },
    "07_Diffusion_Sequence_Parallel与异构硬件实现": {
        "layerId": "L4",
        "role": "_sp_plan 钩子、Ulysses/UAA/Ring/USP/2D 并行与 CUDA 零 SM Copy-Engine vs Ascend NPU Triton-Ascend/NPUSHMEM/非对称侧流 HCCL",
        "upstream": ["05_Diffusion_Runtime与Continuous_Batching", "06_MixFusion混合分辨率批处理原理与实测"],
        "downstream": ["12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计", "附录_全模态推理系统工程实战与推演手册"],
        "causalChains": ["C6", "C8"],
        "traceSteps": ["S11"],
        "ripple": "Ascend 侧流用 NPU Event 等待异步 HCCL 会因语义不对称导致脏读；A5 上 AIV 模式与 Ulysses 重叠互斥；<3 MiB 小张量重叠会被 0.2 ms 启动税反噬。",
    },
    "08_SPG拓扑理论与部署决策第一性原理": {
        "layerId": "L3",
        "role": "SPG 五元组 T=(G,π,r,q,μ)、3 大可测特征、7 种拓扑模式、CUDA MPS+IPC 权重共享与单卡 H200 18 模型全胜基准",
        "upstream": ["00B_全栈因果地图与单请求解剖标本", "01_全模态模型解剖与计算特征"],
        "downstream": [
            "09_SGLang-Omni源码调用链与Pipeline内部机制",
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
            "11_Full-Duplex全双工交互式运行时",
        ],
        "causalChains": ["C2", "C3"],
        "traceSteps": ["S1", "S2", "S6"],
        "ripple": "将“1 模块 = 1 进程”直译用于强反馈或 Host-bound (27% GPU-busy) 小模型，会白白浪费 73% SM 或付出高频跨进程同步税。",
    },
    "09_SGLang-Omni源码调用链与Pipeline内部机制": {
        "layerId": "L3",
        "role": "HTTP→Client→Coordinator→Stage→Scheduler→ModelRunner 调用链、5 类 Scheduler、UMMController 与 StreamQueue 1 GiB 整流驱逐",
        "upstream": ["08_SPG拓扑理论与部署决策第一性原理"],
        "downstream": [
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
            "11_Full-Duplex全双工交互式运行时",
        ],
        "causalChains": ["C3", "C4", "C8"],
        "traceSteps": ["S1", "S2", "S3", "S4", "S8"],
        "ripple": "单音频流丢弃单个 chunk 会破坏声码器相位连续性；SGLang-Omni 逻辑 Process 非故障隔离边界，单子进程崩掉将级联停服。",
    },
    "10_四层放置感知通信平面与Dual-AR_CUDA_Graph": {
        "layerId": "L3",
        "role": "CommRouter 4 层零拷贝平面 (LOCAL_OBJECT / Direct IPC / 64 KiB Pooled CudaIpcRelay + stranded_slots / Mooncake P2P) 与 Dual-AR 单 CUDA Graph",
        "upstream": ["01_全模态模型解剖与计算特征", "08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "downstream": ["11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        "causalChains": ["C2", "C4"],
        "traceSteps": ["S5", "S6", "S7"],
        "ripple": "Pooled IPC 超时若草率回收槽位将引发跨进程 GPU UAF；先 wait 后发控制消息会在信用制 RDMA 下死锁；Fast AR 留图外会损失 1.58×–2.27× 吞吐。",
    },
    "11_Full-Duplex全双工交互式运行时": {
        "layerId": "L3",
        "role": "Graph → Persistent Session → SPG 统一 /v1/realtime、response_id 穿透打断、3 级播放感知历史提交、drop-oldest 反馈边与 Full-Duplex-Bench",
        "upstream": ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"],
        "downstream": ["12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        "causalChains": ["C7"],
        "traceSteps": ["S12", "S13", "S14"],
        "ripple": "仅清空队列无法拦住在途已出队 chunk；播放反馈边若不用 drop-oldest 会造成有环图死锁；误用“已生成文本”提交历史会让模型产生幻觉记忆。",
    },
    "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计": {
        "layerId": "L0",
        "role": "十维硬核横向对比、文档 vs main 分支演进差审计、Benchmark 裸比红线与下代融合架构收敛研判",
        "upstream": [
            "03_vLLM-Omni副本池_跨Stage传输与Session控制",
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "06_MixFusion混合分辨率批处理原理与实测",
            "07_Diffusion_Sequence_Parallel与异构硬件实现",
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
            "11_Full-Duplex全双工交互式运行时",
        ],
        "downstream": ["附录_全模态推理系统工程实战与推演手册"],
        "causalChains": ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"],
        "traceSteps": ["S1", "S5", "S10", "S12", "S14"],
        "ripple": "脱离硬件、并发度、序列长度与流式口径直接把 SGLang 1×H200 18 模型表与 vLLM 2×/3×GPU 表相除，必得失真选型结论。",
    },
    "附录_全模态推理系统工程实战与推演手册": {
        "layerId": "L4",
        "role": "场景化选型决策树与八大生产选型矩阵、六大排障 SOP、12 道硬核定量推演题与 14 份一手资料/符号总目录",
        "upstream": [
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "07_Diffusion_Sequence_Parallel与异构硬件实现",
            "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
        ],
        "downstream": [],
        "causalChains": ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"],
        "traceSteps": ["S5", "S11", "S14"],
        "ripple": "上线前忽略特性互斥矩阵（Step CB × Cache、MixFusion × SP、MPS weight_share × TP>1、Ascend A5 AIV × Ulysses）将直接诱发线上事故。",
    },
}

CAUSAL_CHAINS = [
    {
        "id": "C1",
        "title": "Codec 1920:1 & 3.6× 音频膨胀 → Async Chunk / Async Output / StagePool 副本回迁",
        "topConstraint": "输出 24 kHz 音频经 12.5 Hz RVQ (1920:1) 压缩后仍比文本多 3.6× tokens（Qwen3-Omni 545.4 vs 150.9），导致 Talker 吞噬 >70%–80% 总延迟",
        "modelMechanism": "Thinker (30B-A3B) 输出文本语义锚点 + 中间层 hidden states；Talker (3B-A0.3B) + 5L MTP 逐帧合成多层 RVQ 码本",
        "engineMechanism": "vLLM-Omni 启用 Async Chunk (首块 4 帧 / 稳态 25 帧) + Async Output + 下游 StagePool 扩容（须匹配上游 Thinker 产能）",
        "lowLevelMechanism": "NativeOutputWorker 环形槽将 Talker 步间 GPU 气泡从 ~2.8 ms 压至 ~41 µs (~68×)，Chunk 0 后 O(1) embed.decode 交接",
        "rippleFailure": "关闭 async_chunk 使 2×H100 C=32 TTFT 恶化 6.74× (507.8→3420.1 ms)；仅扩下游副本不扩 Thinker 会在 3×H100 C=32 令 RTF 反升至 0.732",
        "chapters": [
            "01_全模态模型解剖与计算特征",
            "04_Qwen3-Omni多阶段推理六层优化复盘",
            "03_vLLM-Omni副本池_跨Stage传输与Session控制",
        ],
    },
    {
        "id": "C2",
        "title": "轻量声学 27% GPU 忙 → 同卡 MPS+IPC 权重共享 & Dual-AR 单图",
        "topConstraint": "轻量声学模型（1.7B Talker / 400M Fast AR）单步发射 155 个 µs 级核函数，c=16 下 GPU 仅忙碌 27% (7.2 / 26.9 ms)",
        "modelMechanism": "Qwen3-TTS 1.7B / CosyVoice3 0.5B 常驻状态小；Fish Audio S2 Pro 每帧 Slow AR 嵌套 9 步 Fast AR (Static KV 固定长 11)",
        "engineMechanism": "SGLang-Omni SPG 判定 Host-bound + 小状态 → 同卡多副本复制 (replica_devices: [0,0])；PR #153 合并 Slow+Sampling+Fast 9 步进单 CUDA Graph",
        "lowLevelMechanism": "CUDA MPS + CUDA IPC 只读权重共享 (H200 3 副本 1.60×/2.05×)；Deferred Capture + Persistent Buffers + Greedy argmax (55.6→88→126 tok/s)",
        "rippleFailure": "单实例硬撑并发只能吃 27% SM；Fast AR 留在 CUDA Graph 外或保留 torch.multinomial 流同步直接令吞吐腰斩",
        "chapters": [
            "08_SPG拓扑理论与部署决策第一性原理",
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
        ],
    },
    {
        "id": "C3",
        "title": "逐拍反馈强耦合 → Feedback 融合 talker_ar 与同进程 priority stream",
        "topConstraint": "Talker ↔ Code Predictor 存在每 80 ms 一拍的强反馈，按“1 模块 = 1 进程”直译会爆发高频跨进程序列化与上下文抢占税",
        "modelMechanism": "每帧须等声学残差补全聚合后才能启动下一帧；单卡共置时 Code2Wav 亦需避免独立进程 CUDA Context 时间片抢占",
        "engineMechanism": "SGLang-Omni 明确反对架构直译，将强反馈融合进单 Stage (talker_ar)，并将 code2wav 编组进 talker 同进程",
        "lowLevelMechanism": "FeedbackARModelRunner 3-Hook (write_buffers/extract_output/prefill_forward) + priority CUDA stream；vLLM-Omni 单卡融合 Qwen3-TTS 胜双卡分离 2.61×",
        "rippleFailure": "强拆强反馈模块每生成 1 帧就付跨进程同步税；将 Qwen3-TTS 拆为双卡分离多耗 2× GPU 却令 C=64 吞吐暴跌 61.7%",
        "chapters": [
            "08_SPG拓扑理论与部署决策第一性原理",
            "09_SGLang-Omni源码调用链与Pipeline内部机制",
        ],
    },
    {
        "id": "C4",
        "title": "跨阶段异构大张量 → 4 层零拷贝 (stranded_slots + Control-before-wait) & AR→DiT Paged KV",
        "topConstraint": "Hidden States、音频码本、AR→DiT 分页 KV 与 Latents 频繁跨越进程/卡/节点边界，拷贝与并发槽位生命周期决定延迟与安全",
        "modelMechanism": "理解→生成需传递完整连续上下文表征（HunyuanImage-3.0 AR→DiT Paged KV 或 Thinker→Talker 连续 hidden states）",
        "engineMechanism": "SGLang-Omni CommRouter 自动分级 4 层零拷贝；vLLM-Omni 以 7 种 D2H2D Connector 与专用 Omni KV Transfer Manager 承载跨范式 KV",
        "lowLevelMechanism": "CudaIpcRelay 64 KiB 连续槽 + stranded_slots 保守防 GPU UAF + Control-before-wait ACK + transfer_kv_per_layer_mla；HunyuanImage-3.0 KV 直落 Diffusion 块池",
        "rippleFailure": "跳过 Control-before-wait 会在信用制 RDMA 触发死锁；超期激进复用 IPC 槽位引发跨进程 GPU UAF 内存踩踏",
        "chapters": [
            "03_vLLM-Omni副本池_跨Stage传输与Session控制",
            "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
        ],
    },
    {
        "id": "C5",
        "title": "混合分辨率填充/队头阻塞 → MixFusion 1D GCD 切块 + fits_chunk_budget + 3 路 Attention",
        "topConstraint": "生产环境多分辨率生图请求按尺寸分桶导致 14 s+ FIFO 队头阻塞，直接补零对齐浪费 16.7%–31.25% Token-wise 算力",
        "modelMechanism": "DiT 中 Linear/MLP/Norm 为 Token-wise 可跨图共享大 GEMM，仅 Joint Attention 要求严格样本内隔离并保留逐请求 2D RoPE",
        "engineMechanism": "StepScheduler 支持异总步/异 step_index 在去噪步边界动态插队；MixFusion 对展平 token 数求 GCD 堆叠为 [N_chunks, C, D]",
        "lowLevelMechanism": "fits_chunk_budget (C>=256, N<=128) 拒绝 1328² (6889 tok) 互质崩塌；Attention 按后端能力自动路由 CUDA Varlen / Ascend 分桶 / PR #11865 快路径",
        "rippleFailure": "无预算门控混入 1328² 会令 GCD 塌缩至 1、chunk 暴涨至 17,129；无 MixFusion 时 H200 中位等待飙至 14.33 s (vs 0.63 s)",
        "chapters": [
            "05_Diffusion_Runtime与Continuous_Batching",
            "06_MixFusion混合分辨率批处理原理与实测",
        ],
    },
    {
        "id": "C6",
        "title": "高分图/长视频 O(S²) 墙 → 4 维 Sequence Parallel + CUDA Zero-SM CE vs Ascend 侧流 HCCL",
        "topConstraint": "1536² 图像与 81 帧长视频注意力呈 O(S²) 爆炸，单卡延迟超 20 s 且显存告急，而标准 NCCL/HCCL 通信会抢占 SM",
        "modelMechanism": "总序列并行度 sp_size = U × R × A，通过非侵入 _sp_plan 钩子在模块边界透明切分并叠加 Cache-DiT (1536² Ulysses2+CFG2 提速 2.87× / 4.54×)",
        "engineMechanism": "4 种 SP 拓扑（Strict Ulysses/UAA、Ring、Hybrid USP、2D Ulysses×AllGather-KV）与 AttentionImpl 正交解耦",
        "lowLevelMechanism": "CUDA 用 CEOverlapUlysses 零 SM cuStreamWriteValue32/WaitValue32 DMA；Ascend NPU 用 Triton-Ascend/NPUSHMEM 或侧流异步 HCCL (NPU Event + Work.wait() 非对称同步 + [2,10,2])",
        "rippleFailure": "Ascend 误用流事件等异步 HCCL 引发静默数据竞态；A5 混用 AIV (mode=3) 与重叠直接冲突；<3 MiB 强切被 0.2 ms 启动税反噬",
        "chapters": [
            "07_Diffusion_Sequence_Parallel与异构硬件实现",
        ],
    },
    {
        "id": "C7",
        "title": "全双工三重时间漂移 → response_id 穿透打断 + 3 级播放感知提交 + drop-oldest 反馈边",
        "topConstraint": "全双工对话中模型生成、网络发出与客户端真实播放存在三重时间漂移，简单清队列拦不住在途 chunk 且有环反馈易死锁",
        "modelMechanism": "统一 /v1/realtime 承载 Native Full-Duplex (MiniCPM-o 4.5)、Turn-Based (Qwen3-Omni+VAD) 与 Cascaded (ASR→LLM→TTS+ForcedAligner)",
        "engineMechanism": "Graph → Persistent Session → SPG 全链路绑定 response_id 实施在途过滤，并按客户端已播时长执行 3 级历史截断提交",
        "lowLevelMechanism": "cancel(response_id) 路由拦截 + Qwen3-ForcedAligner-0.6B → ASR → 粗粒度 3 级对齐 + 播放进度边 drop-oldest 非阻塞语义",
        "rippleFailure": "无 response_id 穿透会漏放旧回复音频串音；反馈边用阻塞队列立即触发有环图死锁；按生成文本写历史造成多轮上下文幻觉",
        "chapters": [
            "11_Full-Duplex全双工交互式运行时",
        ],
    },
    {
        "id": "C8",
        "title": "广度生态 vs 极简单卡密度 → OmniPlatform/VeRL/单副本摘除 vs 四层栈/波次级联失败",
        "topConstraint": "生产落地必须在多芯片异构/多模态 RL/局部容错广度与 NVIDIA 单卡极致密度/四层极简运行时之间做深层权衡",
        "modelMechanism": "vLLM-Omni 覆盖 79 模型线 + 5 大芯片 + VeRL-Omni；SGLang-Omni 聚焦四层极简栈与单卡 H200 18/18 全胜",
        "engineMechanism": "vLLM-Omni 用 OmniPlatform 插件 + StagePool 单副本 evict_replica 摘除 + VeRL-Omni 窄控制面；SGLang-Omni 用 MultiProcessPipelineRunner 波次启停",
        "lowLevelMechanism": "vLLM Level-1 CPU 卸载 Sleep/Wake + 原地 logprob 重初始化；SGLang 5 s 巡检 + fail_runtime() 整管线级联停服 + 1 GiB 流积压整条驱逐 (HTTP 503)",
        "rippleFailure": "忽视 SGLang-Omni 无单进程故障隔离而不做网关级多实例冗余会致单子进程打挂整实例；误跨异构口径裸比 Benchmark 必得失真选型",
        "chapters": [
            "02_vLLM-Omni演进与Stage_Graph范式",
            "03_vLLM-Omni副本池_跨Stage传输与Session控制",
            "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
        ],
    },
]

TRACE_STEPS = [
    {
        "id": "S1",
        "phase": "接入与配置解析",
        "title": "请求接入与拓扑静态配置物化",
        "layerId": "L2",
        "chapterId": "02_vLLM-Omni演进与Stage_Graph范式",
        "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1", "C8"],
        "tensorShape": "HTTP/SSE 或 /v1/realtime JSON/PCM 帧",
        "vllm": {
            "component": "Entrypoints + 5-Layer Config",
            "symbol": "AsyncOmni / resolve_omni_config() -> OmniConfigResolution",
            "dataFlow": "PipelineConfig + DeployConfig 合并为强类型 StageConfig，Stage 0 分词与多模态预处理留在 Entrypoint",
            "detail": "多 API 进程 (--api-server-count>1) 与多 Stage-0 副本自动切换上游 processor-only cache，防止跨副本 SHM/LRU 失配。",
            "metric": "5 层单向解析，彻底废除旧 stage_args [A][B]",
        },
        "sglang": {
            "component": "FastAPI + Static SPG Compile",
            "symbol": "openai_api.py -> client.py (OmniRequest) / prepare_pipeline_runtime()",
            "dataFlow": "拓扑静态声明在模型 config.py（Stage 顶层 / engine.* / factory.* 三消费组），父进程预编译展开全部副本与端点后 spawn",
            "detail": "启动前执行 4 步静态校验（显存比例之和、进程内不可拆边、端点分配）及 prewarm_cuda_ipc_export()。",
            "metric": "因果序归纳证明拓扑变换语义等价 [B]",
        },
        "keyDifference": "vLLM-Omni 强调 5 层配置解析与每进程延迟物化 VllmConfig；SGLang-Omni 由父进程将 SPG 五元组一次性预编译并校验单卡显存和后再 spawn。",
    },
    {
        "id": "S2",
        "phase": "控制面准入与路由",
        "title": "全局编排器准入、粘性亲和与副本绑定",
        "layerId": "L2",
        "chapterId": "03_vLLM-Omni副本池_跨Stage传输与Session控制",
        "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1", "C2", "C8"],
        "tensorShape": "request_id + affinity / replica_bindings 元数据",
        "vllm": {
            "component": "Event-Driven Orchestrator + StagePool",
            "symbol": "OrchestratorRequestState / StagePool.select_replica_id / OmniCoordClientForHub",
            "dataFlow": "按 Session Sticky → Request Binding (_affinity) → Inherited Affinity → LB (RR/Random/LeastQueue) 选择无共享 collective 副本",
            "detail": "默认事件驱动循环 (PR #8675)；若仅需纯文本输出则触发 Shortcut 直接跳过 Talker/Code2Wav；同步对下游发起 _prewarm_async_chunk_stages 占位预热。",
            "metric": "纯文本 Shortcut E2EL < 1 s [B]",
        },
        "sglang": {
            "component": "Coordinator (SessionGraphRunner)",
            "symbol": "Coordinator: max_in_flight / replica_bindings (β_a) / generation",
            "dataFlow": "校验 max_in_flight 准入，为请求固化全生命周期副本绑定 β_a 并递增单调 generation 代数守卫防 ID 复用串扰",
            "detail": "支持同卡多副本 (CUDA MPS + IPC 权重共享) 与跨卡副本无缝路由；单请求出错触发 Fail-fast 并通过 ZMQ PUB/SUB 广播 Abort。",
            "metric": "同卡 3 副本 Qwen3-TTS 1.60× / CosyVoice3 2.05× [B]",
        },
        "keyDifference": "vLLM-Omni 的 StagePool 支持单副本故障摘除 (evict_replica) 隔离影响；SGLang-Omni 的逻辑 Process 非故障隔离边界，单子进程死亡级联关闭整管线。",
    },
    {
        "id": "S3",
        "phase": "多模态编码",
        "title": "音视频特征编码与 Fan-in 汇聚",
        "layerId": "L1",
        "chapterId": "01_全模态模型解剖与计算特征",
        "chapters": ["01_全模态模型解剖与计算特征", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1"],
        "tensorShape": "16 kHz PCM (1280:1) -> 12.5 Hz AuT 特征 + SigLIP2 视觉 token",
        "vllm": {
            "component": "Stage 0 Frontend / Encoder",
            "symbol": "AuT (650M) + SigLIP2 (540M) -> Stage 0 Thinker 输入嵌入",
            "dataFlow": "5 秒 80,000 采样点经 AuT (16 kHz, 1280:1) 压缩为 63 帧 12.5 Hz 连续特征，与文本/视觉 token 拼接入 Thinker",
            "detail": "参考音频编码利用 blake2b 摘要引导副本缓存亲和；Stage 0 开启 enable_prefix_caching 复用 KV 与 hidden rows。",
            "metric": "输入 AuT 1280:1 时间压缩（区别于输出 EnCodec 24 kHz / 1920:1），Audio/Visual 位置保留中间层 hidden [B]",
        },
        "sglang": {
            "component": "Encoder Stage + SimpleScheduler",
            "symbol": "SimpleScheduler + AggregatedInput (wait_for / wait_for_fn / merge_fn)",
            "dataFlow": "非 AR 编码阶段由无 KV 的 SimpleScheduler 执行，多路编码输出经 AggregatedInput Fan-in 原子汇聚后投递主干",
            "detail": "接收端按 (request_id, from_stage) 维护 receive_lane_tails Future 链，并发拉取数据面但严格 FIFO 交付。",
            "metric": "One-shot handoff 边低同步压力，可独立 EPD 扩缩 [B]",
        },
        "keyDifference": "SGLang-Omni 将编码器抽象为标准 SimpleScheduler Stage 并支持 EPD 独立复制（如 GPU0 放 3×Encoder）；vLLM-Omni 在 Qwen3-Omni 中默认将编码与 Thinker 合入 Stage 0。",
    },
    {
        "id": "S4",
        "phase": "主干 AR 理解",
        "title": "Thinker / Slow AR 连续批处理与双路信息吐出",
        "layerId": "L1",
        "chapterId": "04_Qwen3-Omni多阶段推理六层优化复盘",
        "chapters": ["01_全模态模型解剖与计算特征", "02_vLLM-Omni演进与Stage_Graph范式", "04_Qwen3-Omni多阶段推理六层优化复盘", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1"],
        "tensorShape": "Thinker 30B-A3B MoE (d=2048) -> discrete text token + hidden [1, d]",
        "vllm": {
            "component": "AR Worker (MRv2)",
            "symbol": "OmniARScheduler + OmniARModelRunner + CUDAGraphWrapper",
            "dataFlow": "复用 vLLM Continuous Batching 与 Paged KV，外层捕获标准 CUDA Graph，逐解码 token 吐出文本流 + 单行 embed.decode",
            "detail": "热路径清理后 Chunk 0 之后每步仅传单行 decode 嵌入，将通信复杂度从 O(L) 压至 O(1)/step；MRv2 状态常驻 GPU。",
            "metric": "c=64 CUDA Graph 一步提速 +299% (2.16→8.60 req/s) [B]",
        },
        "sglang": {
            "component": "OmniScheduler + ThinkerModelRunner",
            "symbol": "OmniScheduler (RadixCache) + ThinkerModelRunner (禁用 event_loop_overlap)",
            "dataFlow": "复用 SGLang Paged KV + RadixAttention；Thinker 输出 discrete text token 锚点与音视频位置中间层 hidden states",
            "detail": "因 chunk 边界语义禁用上游 event_loop_overlap；配对 DFlash/EAGLE3 时走 event_loop_spec_overlap 并强制 4 项静态 KV/RoPE 校验。",
            "metric": "1×H200 Qwen3-Omni c=16 吞吐 14.4 req/s (1.32×) [B]",
        },
        "keyDifference": "两者均复用上游 AR 批调度与 Paged KV，但 SGLang-Omni 明确区分 Thinker (RadixCache) 与 Talker (连续投影不可用 token-ID RadixCache)。",
    },
    {
        "id": "S5",
        "phase": "跨阶段数据面",
        "title": "Hidden States / Codes 跨 Stage 传输与异步物化",
        "layerId": "L3",
        "chapterId": "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
        "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "04_Qwen3-Omni多阶段推理六层优化复盘", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"],
        "causalChains": ["C1", "C4"],
        "tensorShape": "Payload: Hidden States / Codec Codes / <=16 KiB 小包 / 64 KiB IPC 槽",
        "vllm": {
            "component": "OmniRunnerDataPlane + OmniConnectorBase",
            "symbol": "OmniAsyncOutput + NativeOutputWorker -> put/get(req_stage_chunk)",
            "dataFlow": "环形槽异步 D2H 拷贝并通过 7 种 D2H2D Connector（SHM / Mooncake / Mori / NIXL / Yuanrong）发往下游，唤醒 WAITING_FOR_CHUNK",
            "detail": "Async Output 将连续 Talker 步间 GPU 气泡从 ~2.8 ms 压缩 68× 至 ~41 µs；直接 D2D 仍在路线图中。",
            "metric": "气泡 ~2.8 ms → ~41 µs；c=64 吞吐 9.30 → 11.3 req/s [B]",
        },
        "sglang": {
            "component": "CommRouter + CommEngine + 4-Tier Relay",
            "symbol": "LOCAL_OBJECT -> Direct CUDA IPC -> Pooled CudaIpcRelay (64 KiB) -> MooncakeRelay",
            "dataFlow": "按放置自动选路：同进程零拷贝引用、同卡 Direct IPC、跨卡 64 KiB 连续槽 + interprocess Event、<=16 KiB 聚包 StreamChunkBatchMessage、跨机 P2PHANDSHAKE RDMA Read",
            "detail": "严守 Control-before-wait（先发 ZMQ DataReady 再等 ACK）；超时/取消触发 stranded_slots 保守不回收防 GPU UAF。",
            "metric": "同机全路径 GPU 直传零 D2H2D 中转 [A][B]",
        },
        "keyDifference": "这是两大引擎最核心的数据面代差：vLLM-Omni 目前 7 后端均为 D2H2D 但原生覆盖 Ascend NPU/Intel XPU；SGLang-Omni 已落地 4 层零拷贝 GPU IPC 与防 UAF 槽位管理。",
    },
    {
        "id": "S6",
        "phase": "声学合成与帧内反馈",
        "title": "Talker + MTP / Dual-AR Fast AR 多码本自回归生成",
        "layerId": "L3",
        "chapterId": "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
        "chapters": ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"],
        "causalChains": ["C1", "C2", "C3"],
        "tensorShape": "Qwen3-Omni 8/16 层 RVQ (5L MTP) | Fish S2 Pro 10 Codebook (9 步 Static KV 长 11)",
        "vllm": {
            "component": "Talker AR Worker (recompute_preemption='fail')",
            "symbol": "外层 CUDAGraphWrapper + 内层 Predictor torch.compile(epilogue_fusion=False)",
            "dataFlow": "接收上游增量嵌入后按 Paged KV 预测 Layer 0，内层 5L MTP 用 re-prefill + SDPA + 原生 GQA 补全残差层；依赖 reserved_blocks 防抢占崩溃",
            "detail": "CUDA 上内层 Predictor 默认关闭独立 CUDA Graph 防与外图冲突，并强制 RMSNorm/RoPE fp32 守住音质。",
            "metric": "热路径重写后长上下文 E2EL 21.28 → 7.37 s (-65.4%) [B]",
        },
        "sglang": {
            "component": "FeedbackARModelRunner + Dual-AR Single CUDA Graph",
            "symbol": "FeedbackStrategy (write_buffers/extract_output/prefill_forward) + init_device_graphs()",
            "dataFlow": "强反馈 Talker+Predictor 融合为 talker_ar 单 Stage；Dual-AR 将 Slow AR + Greedy Sampling + Fast AR 9 步统一录进单个 CUDA Graph",
            "detail": "Deferred Graph Capture + 预分配 Persistent Buffers (_vq_codes/_output_codes) + 共享 global_graph_memory_pool。",
            "metric": "S2 Pro Backbone 55.6 → 88 (单图) → 126 tok/s (Full compile) [B]",
        },
        "keyDifference": "vLLM-Omni 采用“外层 CUDA Graph + 内层 torch.compile”避开双图冲突；SGLang-Omni 在 Dual-AR 上走得更激进，用延迟捕图与持久地址把整拍 Slow+Fast 压入单个 CUDA Graph。",
    },
    {
        "id": "S7",
        "phase": "流式声码重建",
        "title": "分块声码器波形解码与流式背压整流",
        "layerId": "L2",
        "chapterId": "04_Qwen3-Omni多阶段推理六层优化复盘",
        "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1", "C3"],
        "tensorShape": "首块 4 帧 (或 ramp [1,2,4,8,16,25]) + 稳态 25 帧 + 25 帧左上下文 -> 24 kHz PCM",
        "vllm": {
            "component": "Generation Worker (Code2Wav)",
            "symbol": "CUDAGraphDecoderWrapper + precompute_snake_caches() + seq_token_counts",
            "dataFlow": "按 (batch, num_quantizers, frames) 形状桶捕获 ConvNet 声码器 CUDA Graph，批量 pad 解码后裁剪左上下文输出音频块",
            "detail": "显存仅占 0.06；同卡副副本通过 _code2wav_secondary_limit 动态分流；ROCm 上强制 enforce_eager 规避 MIOpen 录图限制。",
            "metric": "c=1 TTFP 3456 → 121 ms (-96.5%, L4) / 129 ms (-96.3%, L5)；c=64 TTFP 5884 → 631 ms [B]",
        },
        "sglang": {
            "component": "Code2WavScheduler + StreamQueue",
            "symbol": "new_request -> stream_chunk -> stream_done + ZMQ 双帧零拷贝",
            "dataFlow": "三消息状态机增量吐出 24 kHz PCM；单卡部署常置于 talker 同进程 priority CUDA stream 避免上下文抢占",
            "detail": "大音频 bytes >= zmq.COPY_THRESHOLD 走 send_multipart copy=False 双帧透传；Coordinator 全局 1 GiB 积压上限触发整条最久空闲流驱逐 (HTTP 503)，绝不丢单块。",
            "metric": "Qwen3-TTS CustomVoice p95 TTFA 0.03 s [B]",
        },
        "keyDifference": "vLLM-Omni 通过形状桶 CUDA Graph 与可配置 chunk ramp 压榨高并发声码吞吐；SGLang-Omni 用 priority CUDA stream 同进程分组与 1 GiB 整流驱逐守护音流完整度。",
    },
    {
        "id": "S8",
        "phase": "多模态完结与取消",
        "title": "多终点完结同步、状态清理与异常中止",
        "layerId": "L2",
        "chapterId": "02_vLLM-Omni演进与Stage_Graph范式",
        "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        "causalChains": ["C1", "C8"],
        "tensorShape": "Text EOS + Audio Finished 集合完成屏障",
        "vllm": {
            "component": "Orchestrator Modality-Set Completion",
            "symbol": "final-output stage set / _abort_internal_requests (asyncio.shield)",
            "dataFlow": "仅当 Thinker 文本流与 Code2Wav 音频流全部排空才宣告请求完结并清理 connector key；遵循终态单调性 ORCH-INV-100",
            "detail": "ASGI 断连经有界 abort 通知已绑定副本，最终 AR 阶段保留已生成前缀返回 finish_reason='abort' 供 VeRL-Omni 续跑。",
            "metric": "单请求 FinishReason.ERROR 局部隔离不拖垮集群 [A][B]",
        },
        "sglang": {
            "component": "Coordinator Terminal Merge + Abort PUB/SUB",
            "symbol": "CompleteMessage / AbortMessage / UMMContext.shed() (HTTP 503)",
            "dataFlow": "多终端输出合并完成才标记 COMPLETED；AbortMessage 经 ZMQ PUB/SUB 广播，TP Stage 为防 NCCL 死锁不中途跳过已扇出工作",
            "detail": "UMMController 交替理解-生成场景支持基于 max_retained_bytes / max_active 的主动卸荷返回 HTTP 503。",
            "metric": "StreamQueue closed 集上限 10,000 裁剪至 5,000 防竞态 [A]",
        },
        "keyDifference": "vLLM-Omni 的 abort 专为 RL 共置保留截断前缀；SGLang-Omni 明确规定 TP Stage 不中途打断已扇出集合计算以根除 NCCL 死锁。",
    },
    {
        "id": "S9",
        "phase": "扩散步级调度",
        "title": "Diffusion 准入、Step-Level 7 步 Tick 与动态插队",
        "layerId": "L2",
        "chapterId": "05_Diffusion_Runtime与Continuous_Batching",
        "chapters": ["05_Diffusion_Runtime与Continuous_Batching", "06_MixFusion混合分辨率批处理原理与实测"],
        "causalChains": ["C5"],
        "tensorShape": "DiffusionSchedulerOutput + StepRequestState (异总步/异 step_index)",
        "vllm": {
            "component": "DiffusionEngine + StepScheduler",
            "symbol": "prepare_encode -> denoise_step -> step_scheduler -> post_decode",
            "dataFlow": "单一 busy loop 串行化调度与控制 RPC；每 tick 将存量与新入队请求组装为 InputBatch 推进一步去噪，新请求在步边界无缝插队",
            "detail": "遵守 DIFF-RUNTIME-INV-001~005 与 BATCH-INV-001~004；mp Request-mode 支持侧流 d2h_stream 两阶段异步 D2H (+1.95% 768² QPS)。",
            "metric": "1×H100 Qwen-Image 512² C=1→8 吞吐 1.98×，显存仅增 5 MiB [B]",
        },
        "sglang": {
            "component": "UMMController (Alternating Gen)",
            "symbol": "UMMAdapter (start / advance / usage / close)",
            "dataFlow": "当前以 AR Omni/TTS/ASR 与 UMM 交替理解-生成编排为主，未内置专用 DiT Step-Level 去噪步动态插队调度器",
            "detail": "可通过单实例 Stage 的 http_routes Unix Socket 零 import 挂载外部原生生成服务。",
            "metric": "非当前核心赛道；Diffusion 步级调度为 vLLM-Omni 绝对主场 [B]",
        },
        "keyDifference": "vLLM-Omni 构建了 38 条扩散模型线的完整 Request/Step Continuous Batching；SGLang-Omni 当前专注 AR/Speech/UMM 与全双工赛道。",
    },
    {
        "id": "S10",
        "phase": "跨范式 Paged KV 与切块",
        "title": "AR→DiT Paged KV 直落与 MixFusion GCD 零填充切块",
        "layerId": "L2",
        "chapterId": "06_MixFusion混合分辨率批处理原理与实测",
        "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "06_MixFusion混合分辨率批处理原理与实测"],
        "causalChains": ["C4", "C5"],
        "tensorShape": "HunyuanImage-3.0 Paged KV | MixFusion [10, 1024, D] (A:4096 + B:3072 + C:3072)",
        "vllm": {
            "component": "Omni KV Transfer Manager + MixFusion Planner",
            "symbol": "diffusion_kv_metadata / fits_chunk_budget(C>=256, N<=128) / PackedExecutionPlan",
            "dataFlow": "AR 块表提取 KV 直落目标 Diffusion Paged KV；MixFusion 对混合分辨率图像 token 数求 GCD 堆叠为规则 3D 张量，经 3 路后端自适应 Attention 隔离",
            "detail": "遇 1328² (6889 tok 互质) 触发预算门控拒绝；CUDA 走 Varlen cu_seqlens，Ascend 910B1 走图长分桶 + PR #11865 同尺寸快路径。",
            "metric": "H200 4 图单步 -13.7%，中位等待 14.33→0.63 s，PSNR 30.11 dB [B]",
        },
        "sglang": {
            "component": "Paged KV IPC 直传 (EPD)",
            "symbol": "CudaIpcRelay.register_kv_pool + sgl_kernel.transfer_kv_per_layer_mla",
            "dataFlow": "在同机兼容 KV 布局的 EPD 分离下，各 Prefill rank 经 CUDA IPC 零中转将分页 KV shard 直传至对应 Decode rank",
            "detail": "同机 AR Prefill→Decode 分页 KV 传输已达零拷贝 D2D，但暂未覆盖跨范式 DiT Diffusion Paged KV 或 MixFusion。",
            "metric": "同机 AR EPD 分页 KV 零中转直传 [A][B]",
        },
        "keyDifference": "vLLM-Omni 率先打通跨范式 AR→DiT Paged KV 与混合分辨率 MixFusion；SGLang-Omni 则在同机 AR 分页 KV 传输上实现了无 Host 中转的 CUDA IPC 直写。",
    },
    {
        "id": "S11",
        "phase": "序列并行与异构硬件",
        "title": "Diffusion Sequence Parallel 通信-计算重叠（CUDA vs Ascend NPU）",
        "layerId": "L4",
        "chapterId": "07_Diffusion_Sequence_Parallel与异构硬件实现",
        "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现", "附录_全模态推理系统工程实战与推演手册"],
        "causalChains": ["C6", "C8"],
        "tensorShape": "[B, S/U, H, D] <-> [B, S, H/U, D] | sp_size = U × R × A",
        "vllm": {
            "component": "ParallelAttentionStrategy + OmniPlatform (5 硬件)",
            "symbol": "CEOverlapUlysses (cuStreamWriteValue32) vs NPUOverlapUlysses (NPU Event + Work.wait())",
            "dataFlow": "CUDA 用 Copy-Engine DMA 零 SM 重叠 + Ring CE 双缓冲；Ascend NPU 用 Triton-Ascend/NPUSHMEM 或侧流异步 HCCL + 异构头分块 [2,10,2]",
            "detail": "支持 Strict Ulysses/UAA、Ring、USP 与 2D Ulysses×AllGather-KV；Ascend <3 MiB 跳过均分重叠，A5 须设 hccl_expansion_mode=2 (AICPU)。",
            "metric": "4×H100 Qwen-Image 1536² Ulysses2+CFG2 提速 2.87× (加 Cache-DiT 4.54×) [B]",
        },
        "sglang": {
            "component": "NVIDIA CUDA 深度特化栈",
            "symbol": "CUDA MPS + CUDA IPC + sgl_kernel + Mooncake P2P",
            "dataFlow": "将全部底层优化聚焦于 NVIDIA GPU 单卡极致密度与多卡 NVLink/RDMA 通信",
            "detail": "跨节点 Mooncake 在非 CUDA-alike GPU 平台仍抛 NotImplementedError，当前无 Ascend NPU/Intel XPU 对等栈。",
            "metric": "5 硬件生态广度由 vLLM-Omni 领先 [A][B]",
        },
        "keyDifference": "vLLM-Omni 的 OmniPlatform 深入适配 5 大芯片并精细处理 Ascend 非对称同步与启动税；SGLang-Omni 专注把 NVIDIA CUDA 栈做到极致。",
    },
    {
        "id": "S12",
        "phase": "全双工交互编排",
        "title": "全双工持久会话与三路线统一实时编排",
        "layerId": "L3",
        "chapterId": "11_Full-Duplex全双工交互式运行时",
        "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "11_Full-Duplex全双工交互式运行时"],
        "causalChains": ["C7"],
        "tensorShape": "/v1/realtime 双向音频流 + unit/frame s(t)→s(t+1)",
        "vllm": {
            "component": "Session-Oriented Control Extension",
            "symbol": "open/update/signal/close + Engine KV vs Typed Session-State",
            "dataFlow": "在既有 Orchestrator 上叠加会话控制层：注意力 KV 留 Engine KV Pool，世界模型/视频状态由 Typed Session-State 管理并支持 host offload",
            "detail": "同时覆盖 /v1/duplex (experimental)、流式视频编辑、世界模型 (DreamZero) 与 OpenPI 机器人策略 (msgpack WS)。",
            "metric": "AR-Diffusion 单实例会话 KV + LRU/空闲租约驱逐 [B]",
        },
        "sglang": {
            "component": "Graph → Persistent Session → SPG",
            "symbol": "/v1/realtime + Interactive Graph + Smart Turn v3 (speech-boundary)",
            "dataFlow": "单一 /v1/realtime 统一承载 Native Full-Duplex (MiniCPM-o 4.5)、Turn-Based (Qwen3-Omni+VAD) 与 Cascaded (ASR→LLM→TTS)",
            "detail": "支持外挂异步工具/深度推理节点 (call/result) 不阻塞主对话；完整接入 Full-Duplex-Bench 实证评估。",
            "metric": "单卡 H200 实时容量: Native=8 / Turn-Based=2 / Cascade≥16 [B]",
        },
        "keyDifference": "vLLM-Omni 的 Session 抽象偏向跨模态广度（兼顾世界模型与 VLA 机器人）；SGLang-Omni 则把实时语音全双工交互的工程闭环做到生产级完备。",
    },
    {
        "id": "S13",
        "phase": "实时打断与环路防护",
        "title": "在途任务穿透打断与非阻塞反馈边防死锁",
        "layerId": "L3",
        "chapterId": "11_Full-Duplex全双工交互式运行时",
        "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "11_Full-Duplex全双工交互式运行时"],
        "causalChains": ["C7"],
        "tensorShape": "cancel(response_id) 控制边 + drop-oldest 播放进度反馈边",
        "vllm": {
            "component": "Epoch / Turn Fences",
            "symbol": "Epoch-Turn Fences + Duplex 3-Tier Codec",
            "dataFlow": "通过单调递增的 Epoch/Turn 栅栏丢弃旧轮次迟到分片，防止并发双向 I/O 污染新一轮回复",
            "detail": "底层复用 Orchestrator 有界 cancel 机制，但原生 /v1/duplex 仍标注为 experimental。",
            "metric": "双向栅栏防迟到分片串轮 [B]",
        },
        "sglang": {
            "component": "response_id 穿透 + drop-oldest 反馈边",
            "symbol": "cancel(response_id) + drop-oldest bounded feedback edge",
            "dataFlow": "计算/路由/播放全链路绑定 response_id，广播取消后路由层直弃在途已出队 chunk；播放进度回传边显式设 drop-oldest 永不阻塞生产者",
            "detail": "破除有环播放反馈图背压死锁；级联服务端推流限速领先播放约 1 s 平衡抗抖动与打断浪费。",
            "metric": "Cascade 停止延迟 0.17 s (vs Native 1.61 s) [B]",
        },
        "keyDifference": "SGLang-Omni 对“在途已出队 chunk 击穿打断”和“有环进度反馈边反压死锁”两大隐藏并发 Bug 给出了显式协议级解法。",
    },
    {
        "id": "S14",
        "phase": "播放感知提交与训推闭环",
        "title": "3 级播放感知历史提交与多模态 RL 训推协同",
        "layerId": "L4",
        "chapterId": "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
        "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计", "附录_全模态推理系统工程实战与推演手册"],
        "causalChains": ["C7", "C8"],
        "tensorShape": "Played-Time -> 词级对齐历史前缀 | VeRL-Omni Level-1 Sleep/Wake",
        "vllm": {
            "component": "VeRL-Omni RL Rollout Control Plane",
            "symbol": "Collective RPC / Diffusion LoRA 热插拔 / Level-1 Sleep-Wake / Custom Pipeline Re-init",
            "dataFlow": "作为多模态 Rollout Engine 接入 FlowGRPO / Omni-PPO / DPO，免销毁原地切换 logprob 流水线并支持权重同步与 CPU 卸载",
            "detail": "生产训推共存推荐已稳定验证的 Level-1 CPU 权重卸载 Sleep/Wake；覆盖 79 条模型线与 5 大芯片。",
            "metric": "79 模型线 + VeRL-Omni RL 原生闭环 [B]",
        },
        "sglang": {
            "component": "3-Tier Playback-Aware History Commit",
            "symbol": "Tier 1 Qwen3-ForcedAligner-0.6B -> Tier 2 ASR 口语单位匹配 -> Tier 3 句边界回退",
            "dataFlow": "依据客户端上报 response_id + played time 精确截断“用户真正听到的文本前缀”写入对话历史，绝不把未播放的已生成文本当既成事实",
            "detail": "明确区分“截断文本历史”≠“回滚原生全双工 KV 状态”；级联路径漏读率低至 0.4%、事实依据分 87.2。",
            "metric": "Cascade 事实依据 87.2 / 漏读率 0.4% [B]",
        },
        "keyDifference": "演进终局呈现清晰互补：vLLM-Omni 补齐了 RL 训推一体与物理世界/扩散生态，SGLang-Omni 闭环了以用户真实听觉为准绳的全双工交互语义。",
    },
]

GLOSSARY = [
    {"key": "stage graph", "term": "Stage Graph", "aliases": ["阶段图"], "fullName": "Heterogeneous Multi-Stage Execution Graph", "definition": "vLLM-Omni 的核心执行范式：将全模态模型拆分为拥有独立引擎、批策略与硬件放置的逻辑阶段节点，通过有向边与统一 Connector 编排。", "formula": "Stage = (PreProcess / Forward / Transfer) + 独立资源所有权", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "pipelineconfig", "term": "PipelineConfig", "aliases": [], "fullName": "vLLM-Omni Layer-1 Topology Source of Truth", "definition": "vLLM-Omni 5 层配置解析的唯一拓扑真相源，声明逻辑 Stage 列表、执行类型、模型能力与有向依赖边。", "formula": "Layer 1 Authoring Input (与 DeployConfig 解耦)", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "deployconfig", "term": "DeployConfig", "aliases": [], "fullName": "vLLM-Omni Deployment Overlay", "definition": "部署期覆盖配置，仅定义设备放置、num_replicas、Connector 与默认采样参数，严禁篡改 PipelineConfig 的逻辑模型图。", "formula": "Deploy Overlay ∩ Model Graph = ∅", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "resolve_omni_config", "term": "resolve_omni_config()", "aliases": ["resolve_omni_config"], "fullName": "5-Layer Configuration Resolution Boundary", "definition": "vLLM-Omni 2026-12 主干中替代旧 stage_args 的配置解析边界，合并 CLI/Python 覆盖生成强类型 StageConfig 树与不可变 OmniConfigResolution。", "formula": "Layer 1 → resolve_omni_config() → OmniConfigResolution → StageRuntime → Engine", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "omniconfigresolution", "term": "OmniConfigResolution", "aliases": [], "fullName": "Immutable Startup Hand-off Envelope", "definition": "配置解析完成后交接给运行时启动层的不可变信封，保证逻辑 pipeline_config 与强类型 stage_configs 拓扑严格一致。", "formula": "Layer 3 Startup Hand-off", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "stageruntime", "term": "StageRuntime", "aliases": ["ReplicaInitPlan"], "fullName": "Runtime Launch Planner", "definition": "展开运行时私有 ReplicaInitPlan，统一管控单机/跨机设备锁、环境变量叠加与启动失败回滚。", "formula": "Layer 4 Launch Planning", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "orchestrator", "term": "Orchestrator", "aliases": ["AsyncOmniEngine"], "fullName": "vLLM-Omni Event-Driven Stage Orchestrator", "definition": "垄断跨 Stage 路由与请求状态机的控制面核心（PR #8675 默认事件驱动），不介入 Stage 内 token 调度或大张量字节拷贝。", "formula": "ORCH-INV-001/002 + VLLM_OMNI_EVENT_DRIVEN_ORCH=1", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "modality-set completion", "term": "Modality-Set Completion", "aliases": ["final-output stage set"], "fullName": "Multi-Modality Request Completion Barrier", "definition": "OrchestratorRequestState 维护的完结语义：多模态输出请求须待所有终态模态流（如 Thinker 文本 + Code2Wav 音频）全部排空后才宣告完成。", "formula": "Done(req) ⇔ ∀ s ∈ FinalOutputStages, Drained(req, s)", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"key": "stagepool", "term": "StagePool", "aliases": ["OmniCoordClientForHub"], "fullName": "Independent EngineCore Replica Pool", "definition": "vLLM-Omni 为每个逻辑 Stage 维护的水平副本池，副本间不存在共享集合通信世界（TP/DP/PP/EP 封装于单副本内），支持粘性亲和与故障摘除。", "formula": "Affinity: Session Sticky → Request Binding → Inherited → LB", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "omni dp coordinator", "term": "Omni DP Coordinator", "aliases": [], "fullName": "Distributed Replica Discovery & Hub", "definition": "维护跨主机远程副本 UP 成员关系的控制面发现组件，配合 Random / RoundRobin / LeastQueueLength 负载均衡器完成分布式路由。", "formula": "DISPATCH_WAIT_TIMEOUT_S 重试护栏", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "mrv2", "term": "MRv2", "aliases": ["Model Runner V2", "OmniARModelRunner"], "fullName": "vLLM-Omni Model Runner Version 2", "definition": "将每请求采样/生成状态常驻 GPU、支持辅助张量 FULL CUDA Graph 与异步 D2H 的新一代执行器；2026-12 主干已全面转正并移除旧 V1 Runner。", "formula": "2×H200 C=32: TTFP -53.0%, RTF 2.00× vs V1", "category": "vLLM-Omni 执行器", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "async_chunk", "term": "Async Chunk", "aliases": ["async_chunk", "_prewarm_async_chunk_stages"], "fullName": "Cross-Stage Asynchronous Chunk Streaming", "definition": "打破多阶段全量屏障同步的流水线机制：请求到达时即向下游预热占位 (WAITING_FOR_CHUNK)，上游逐 token/分块增量投递数据面。", "formula": "首块 4 帧 (或 ramp [1,2,4,8,16,25]) + 稳态 25 帧 + 左上下文 25 帧", "category": "vLLM-Omni 优化", "framework": "vLLM-Omni", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "waiting_for_chunk", "term": "WAITING_FOR_CHUNK", "aliases": ["OmniSchedulingCoordinator"], "fullName": "Async Chunk Placeholder Request Status", "definition": "下游 Stage 预热占位请求的调度状态：在数据面尚未送达下一分片前暂停占用计算槽位，收到 Connector 输出即刻唤醒。", "formula": "Prewarm → WAITING_FOR_CHUNK → RUNNING", "category": "vLLM-Omni 执行器", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "omniasyncoutput", "term": "OmniAsyncOutput", "aliases": ["async_omni_output", "NativeOutputWorker"], "fullName": "Non-Blocking Ring-Buffer Payload Materializer", "definition": "在环形容量槽上由 NativeOutputWorker 异步完成跨阶段张量 D2H 拷贝与 Connector 发送，避免阻塞主解码 GPU 流。", "formula": "Talker 步间 GPU 气泡: ~2.8 ms → ~41 µs (~68×)", "category": "vLLM-Omni 优化", "framework": "vLLM-Omni", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "recompute_preemption", "term": "recompute_preemption", "aliases": ["reserved_blocks"], "fullName": "Non-Recomputable Stage Preemption Guard", "definition": "Talker 解码输入依赖无法由 layer-0 token ID 重建的残差层与 hidden states，故须声明 recompute_preemption='fail' 并靠 reserved_blocks 预留防抢占崩溃。", "formula": "recompute_preemption = 'fail' + reserved_blocks 准入", "category": "vLLM-Omni 执行器", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "omniconnectorbase", "term": "OmniConnectorBase", "aliases": ["OmniRunnerDataPlane", "OmniConnector"], "fullName": "Transport-Only Cross-Stage Connector Interface", "definition": "恪守“只传输、不路由、语义无关”的数据面抽象，暴露 put/get/cleanup/health 四原语，底层含 7 种 D2H2D 后端实现。", "formula": "key = {external_req_id}_{stage_id}_{chunk_id}", "category": "vLLM-Omni 数据面", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "d2h2d", "term": "D2H2D", "aliases": ["Device-to-Host-to-Device"], "fullName": "Host-Staged Cross-Stage Transfer Path", "definition": "vLLM-Omni 当前 7 种 OmniConnector 共同采用的经由 Host 内存中转的传输路径（直接 D2D 仍在路线图中），与 SGLang-Omni 的 CUDA IPC D2D 形成对比。", "formula": "GPU Src → Host Pin/SHM/RDMA → GPU Dst", "category": "数据面通信", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
    {"key": "diffusion paged kv", "term": "Diffusion Paged KV", "aliases": ["AR→DiT Paged KV", "AR->DiT Paged KV"], "fullName": "Cross-Paradigm AR-to-DiT Paged KV Transfer", "definition": "Omni KV Transfer Manager 直接从 AR Stage 块表提取 KV blocks 并落入 Diffusion Scheduler 托管的分页 KV 块池（如 HunyuanImage-3.0）。", "formula": "AR Block Table → KV Connector → Diffusion Paged Blocks", "category": "vLLM-Omni 数据面", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "05_Diffusion_Runtime与Continuous_Batching"]},
    {"key": "ar-diffusion backend", "term": "AR-Diffusion Backend", "aliases": ["AR–Diffusion"], "fullName": "Single-Instance Session-Scoped World Model Engine", "definition": "面向长时世界模型（如 DreamZero-DROID）的扩展扩散引擎，内置基于 vLLM block manager 的 runner-local paged KV 池跨分块 rollout 持久化。", "formula": "Runner-Local Paged KV (区分于跨 Stage AR→DiT KV)", "category": "vLLM-Omni 执行器", "framework": "vLLM-Omni", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "session-oriented control", "term": "Session-Oriented Control", "aliases": ["Typed Session-State Layer", "Epoch-Turn Fences"], "fullName": "Long-Lived Interactive Session Control Plane", "definition": "vLLM-Omni 叠加在 Orchestrator 上的长会话控制层，将 Engine KV Pool 与非 KV 状态（Typed Session-State）分权管理，并以 Epoch/Turn Fences 隔离轮次。", "formula": "open / update / signal / close + LRU/Idle Eviction", "category": "vLLM-Omni 控制面", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"key": "verl-omni", "term": "VeRL-Omni", "aliases": ["Level-1 Sleep/Wake", "Custom Pipeline Re-initialization"], "fullName": "Multimodal RL Rollout Control Integration", "definition": "vLLM-Omni 面向 FlowGRPO / Omni-PPO / DPO 暴露的窄控制面，提供 Collective RPC、Diffusion LoRA 热插拔、Level-1 CPU 卸载 Sleep/Wake 与免重启 logprob 原地切换。", "formula": "Rollout Engine ≠ Trainer (无优化器状态)", "category": "RL 训推协同", "framework": "vLLM-Omni", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
    {"key": "diffusionscheduleroutput", "term": "DiffusionSchedulerOutput", "aliases": ["RequestScheduler", "StepScheduler"], "fullName": "Sole Policy-Execution Contract in Diffusion Runtime", "definition": "Diffusion 策略层（Scheduler）与执行层（Executor/Worker/Runner）间的唯一边界契约，封装 NewRequestData、缓存 ID、完成 ID 与可选 KV 元数据。", "formula": "DIFF-RUNTIME-INV-001~005 边界契约", "category": "Diffusion 引擎", "framework": "vLLM-Omni", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"key": "steprequeststate", "term": "StepRequestState", "aliases": ["step_execution", "InputBatch"], "fullName": "Per-Request Isolated Step-Level Denoising State", "definition": "Step Continuous Batching 中每请求的独立状态容器（含私有 state.scheduler 与 latents），严禁挂载共享 Pipeline 属性，终态退休须失效缓存 InputBatch。", "formula": "7-Step Tick: prepare_encode → denoise_step → step_scheduler → post_decode", "category": "Diffusion 引擎", "framework": "vLLM-Omni", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"key": "mixfusion", "term": "MixFusion", "aliases": ["PackedExecutionPlan"], "fullName": "Mixed-Resolution GCD Chunk Batching for Diffusion", "definition": "基于 DiT 算子二元性（Token-wise 共享 GEMM vs Attention 严格样本隔离）的零填充 1D GCD 切块批处理框架，消除混合分辨率填充浪费与 FIFO 队头阻塞。", "formula": "chunk_size = gcd(n_1..n_k), chunk_count = Σ b_i·n_i / chunk_size", "category": "Diffusion 引擎", "framework": "vLLM-Omni", "chapters": ["06_MixFusion混合分辨率批处理原理与实测"]},
    {"key": "fits_chunk_budget", "term": "fits_chunk_budget", "aliases": ["min_chunk_tokens", "max_chunks"], "fullName": "MixFusion Dynamic Admission Budget Gate", "definition": "联合检查运行批与候选请求的 GCD 切块质量门控：默认要求 chunk_size >= 256 且 chunk_count <= 128，自动拒入 1328² (6889 tok) 等互质碎片尺寸。", "formula": "gcd ≥ 256 ∧ N_chunks ≤ 128（具备单调安全退化性）", "category": "Diffusion 引擎", "framework": "vLLM-Omni", "chapters": ["06_MixFusion混合分辨率批处理原理与实测"]},
    {"key": "ulysses", "term": "Ulysses", "aliases": ["_sp_plan", "UAA", "advanced_uaa"], "fullName": "Head-Parallel Sequence Parallelism via All-to-All", "definition": "通过 All-to-All 在序列维与注意力头维间转置张量；UAA (advanced_uaa) 支持变长序列与非整除头数（如 30 头在 U=4）免 auto_pad/mask。", "formula": "[B, S/U, H, D] ↔ [B, S, H/U, D]", "category": "Sequence Parallel", "framework": "vLLM-Omni", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"key": "ring attention", "term": "Ring Attention", "aliases": ["USP", "try_fused_ring_merge"], "fullName": "Ring K/V Circulation & Hybrid USP", "definition": "保持序列切分在卡间轮转 K/V 块并以 FP32 LSE 融合归并；与内层 Ulysses 组合构成 Hybrid USP，总并行度 sp_size = U × R × A。", "formula": "sp_size = ulysses_degree × ring_degree × allgather_degree", "category": "Sequence Parallel", "framework": "vLLM-Omni", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"key": "ceoverlapulysses", "term": "CEOverlapUlysses", "aliases": ["copy_engine", "a2a_permute"], "fullName": "CUDA Zero-SM Copy-Engine Ulysses Overlap", "definition": "CUDA 上每 peer 独立流发 cudaMemcpy2DAsync DMA 并以零 SM 抢占的 cuStreamWriteValue32/WaitValue32 同步，实现头分块通信-计算零 SM 重叠。", "formula": "0 SM 抢占 DMA + 首调 bit-identical VERDICTS 守卫", "category": "Sequence Parallel", "framework": "vLLM-Omni", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"key": "npuoverlapulysses", "term": "NPUOverlapUlysses", "aliases": ["NPUUlyssesSymmetricMemory", "hccl_expansion_mode"], "fullName": "Ascend NPU Side-Stream HCCL Overlap", "definition": "Ascend 910B/A5 上在独立 npu Stream 发异步 HCCL all_to_all_single，采用计算→侧流 NPU Event、侧流→计算 Work.wait() 非对称同步，支持 [2,10,2] 异构分块。", "formula": "<3 MiB 跳过均分重叠 (~0.2 ms 启动税); A5 须用 mode=2 (AICPU)", "category": "Sequence Parallel", "framework": "vLLM-Omni", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"key": "spg", "term": "SPG", "aliases": ["SPG 五元组", "SPG Topology"], "fullName": "Stage-Process-GPU Deployment Formalization", "definition": "SGLang-Omni 的三层部署拓扑形式化五元组 T=(G,π,r,q,μ)，解耦逻辑阶段图 G 与物理进程分组 π、副本数 r、TP 度 q 及设备放置 μ。", "formula": "T = (G, π, r, q, μ)，由同步粒度 × 瓶颈资源 × 常驻状态推导", "category": "SGLang-Omni 拓扑", "framework": "SGLang-Omni", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"key": "feedbackarmodelrunner", "term": "FeedbackARModelRunner", "aliases": ["FeedbackStrategy", "talker_ar"], "fullName": "In-Stage Feedback-Coupled AR Runner", "definition": "SGLang-Omni 面向强逐拍反馈模块（如 Talker + Code Predictor）的融合执行器，经 3 方法 FeedbackStrategy 在单 Stage 内闭环避免跨进程往返。", "formula": "write_buffers / extract_output / prefill_forward", "category": "SGLang-Omni 拓扑", "framework": "SGLang-Omni", "chapters": ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "cuda mps", "term": "CUDA MPS", "aliases": ["weight_share", "Same-GPU Replication"], "fullName": "Multi-Process Service + CUDA IPC Weight Sharing", "definition": "针对 Host-bound 小状态模型（如 Qwen3-TTS 27% GPU-busy），同卡运行多进程副本并发执行核函数，并由 Leader 经 CUDA IPC 共享不可变权重显存。", "formula": "1×H200 3 副本: Qwen3-TTS 1.60× / CosyVoice3 2.05× (限 tp=pp=1)", "category": "SGLang-Omni 拓扑", "framework": "SGLang-Omni", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"key": "stage offload", "term": "Stage Offload", "aliases": [], "fullName": "Single-GPU Time-Sliced Weight Offloading", "definition": "SPG 七大拓扑模式之一：保持逻辑图与 β_a 不变，在单卡串行轮换两阶段权重（仅移动权重至 Host，KV Cache 留在 GPU 并计入显存预算）。", "formula": "Weight Offload ↔ Host DRAM, KV Cache Resident in GPU", "category": "SGLang-Omni 拓扑", "framework": "SGLang-Omni", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"key": "coordinator", "term": "Coordinator", "aliases": ["SessionGraphRunner", "replica_bindings"], "fullName": "SGLang-Omni Request Lifecycle Coordinator", "definition": "管理请求准入 max_in_flight、全生命周期副本绑定 β_a、单调 generation 防串扰、多终点合并、1 GiB 流积压整流驱逐与 Abort PUB/SUB 广播。", "formula": "PENDING → RUNNING → {COMPLETED | FAILED | ABORTED}", "category": "SGLang-Omni 管线", "framework": "SGLang-Omni", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "aggregatedinput", "term": "AggregatedInput", "aliases": ["receive_lane_tails"], "fullName": "DAG Fan-in Barrier & Per-Lane Ordering", "definition": "Fan-in Stage 依据静态 wait_for 与动态 wait_for_fn 全量到齐后调用 merge_fn 原子弹出；配合 receive_lane_tails Future 链保障并发 IO 下的严格 FIFO。", "formula": "lane_key = (request_id, from_stage)", "category": "SGLang-Omni 管线", "framework": "SGLang-Omni", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "streamqueue", "term": "StreamQueue", "aliases": ["max_total_backlog_bytes"], "fullName": "Lossless Streaming Queue with Whole-Stream Eviction", "definition": "单请求无界异步音频流队列；当 Coordinator 全局积压超过 1 GiB 上限时按 reader_idle_since_s 整条驱逐最久空闲流 (HTTP 503)，严禁丢弃单个音频块。", "formula": "Backlog > 1 GiB → 整条驱逐 (QueueFullError / 503)", "category": "SGLang-Omni 管线", "framework": "SGLang-Omni", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "ummcontroller", "term": "UMMController", "aliases": ["UMMAdapter", "UMMContext.shed"], "fullName": "Unified Multimodal Alternating Orchestration Scheduler", "definition": "SGLang-Omni 5 类 Scheduler 之一，驱动理解-生成-检视多阶段交替派发，支持乱序暂存、正数硬边界校验及主动 shed() 返回 HTTP 503。", "formula": "UMMAdapter: start / advance / usage / close", "category": "SGLang-Omni 管线", "framework": "SGLang-Omni", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "omnischeduler", "term": "OmniScheduler", "aliases": ["ARSessionAdapter", "Code2WavScheduler"], "fullName": "SGLang-Omni AR Batch & Speculative Scheduler", "definition": "复用上游 SGLang 批调度与 RadixCache（禁用不兼容 chunk 的 event_loop_overlap），支持 DFlash/EAGLE3 同步投机解码 4 项静态 KV/RoPE 强校验。", "formula": "page_size=1 + shared req_to_token + full Neox RoPE + single draft", "category": "SGLang-Omni 管线", "framework": "SGLang-Omni", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"key": "commrouter", "term": "CommRouter", "aliases": ["CommEngine", "LOCAL_OBJECT"], "fullName": "4-Tier Placement-Aware Zero-Copy Router", "definition": "根据生产/消费进程位置与动态载荷自动决策传输层级（Tier 1 LOCAL_OBJECT → Tier 2 Direct IPC → Tier 3 Pooled IPC/Inline/SHM → Tier 4 Mooncake RDMA），无需用户手配后端。", "formula": "Tier 1 (0 copy) → Tier 2 (IPC) → Tier 3 (64 KiB Pool) → Tier 4 (RDMA)", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "cudaipcrelay", "term": "CudaIpcRelay", "aliases": ["ContiguousSlotAllocator", "transfer_kv_per_layer_mla"], "fullName": "Pooled 64 KiB GPU IPC Relay & Paged KV Direct Transfer", "definition": "同机 P2P 可达时的池化 GPU 零拷贝通道：扁平 uint8 池按 64 KiB 槽首次适配分配连续区，配合 interprocess Event 同步与 sgl_kernel 分页 KV 直传。", "formula": "默认 64 KiB 槽 × (512 MiB × 2 = 1024 MiB 池)", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "stranded_slots", "term": "stranded_slots", "aliases": ["record_stranded_slots"], "fullName": "Conservative Slot Quarantine Against Cross-Process GPU UAF", "definition": "CudaIpcRelay 的核心安全机制：发送端被取消或等 ACK 超时失败时刻意不回收已分配 GPU 槽位，宁可滞留也不冒接收端仍在异步读显存导致 UAF 损坏的风险。", "formula": "ACK Timeout / Cancel → Quarantine Slot (No Reuse)", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "streamchunkbatchmessage", "term": "StreamChunkBatchMessage", "aliases": ["BATCHED_STREAM_CHUNK_BYTES_LIMIT"], "fullName": "Columnar Inline Batching for Small CPU Stream Chunks", "definition": "SGLang-Omni main 分支演进的小包优化：将 <=16 KiB 且无张量元数据的非本地 CPU 流块按目标聚包为列式 ZMQ 帧，省去 Relay 与 ACK 往返。", "formula": "nbytes ≤ 16 KiB → 列式内联批包 (无 Relay / 无 ACK)", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
    {"key": "shmrelay", "term": "ShmRelay", "aliases": [], "fullName": "Single-Copy POSIX Shared Memory Fallback Relay", "definition": "纯 CPU 载荷或 P2P 不可达时的自动回退通道，通过 torch.cat(..., out=torch.frombuffer(shm.buf)) 单次拷贝直写共享内存，接收端 finally 立即 close+unlink。", "formula": "1-Copy Direct Write → close() + unlink() + ACK", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "mooncake", "term": "MooncakeRelay", "aliases": ["P2PHANDSHAKE", "MooncakeTransferEngineConnector"], "fullName": "RDMA TransferEngine Cross-Node Data Plane", "definition": "跨节点高速 RDMA 数据通道。SGLang-Omni 采用无 etcd P2PHANDSHAKE + 预注册 1024 MiB 池 + 单边 RDMA Read+Notify；vLLM-Omni 提供 Store (TCP) 与 TransferEngine 两种 Connector。", "formula": "TransferOpcode.Read + TransferNotify (1 ms 轮询释放 Credit)", "category": "跨节点 RDMA", "framework": "Both", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "control-before-wait", "term": "Control-before-wait", "aliases": ["DataReadyMessage", "DataAckMessage", "DataRef"], "fullName": "Deadlock-Free Relay Lifecyle Protocol", "definition": "所有 Relay 传输严守的协议序：先 put_async 并登记挂起，再发 ZMQ DataReadyMessage(DataRef)，最后异步 watch_pending 等 DataAckMessage，根除信用制后端死锁。", "formula": "put_async → register_pending → send DataReady → await DataAck", "category": "SGLang-Omni 通信", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "rvq", "term": "RVQ", "aliases": ["VQ", "1920:1"], "fullName": "Residual Vector Quantization", "definition": "分层残差矢量量化：24 kHz 音频以 12.5 Hz (80 ms/帧) 实现 1920:1 压缩，第 0 层编码核心语义，后续残差层逐级补全音色与韵律细节。", "formula": "24,000 Hz / 12.5 Hz = 1920:1 (5 s = 63 frames)", "category": "模型与 Codec", "framework": "Both", "chapters": ["01_全模态模型解剖与计算特征"]},
    {"key": "dual ar", "term": "Dual AR", "aliases": ["Slow AR", "Fast AR", "MCF"], "fullName": "Nested Slow-Time / Fast-Codebook Autoregressive Architecture", "definition": "以 Fish Audio S2 Pro 为代表的串行嵌套架构：Slow AR (Paged KV) 预测时间轴第 0 层语义，Fast AR (4L Static KV 固定长 11) 帧内自回归补全 9 层声学码本，经 MCF 11 向量相加馈入下拍。", "formula": "Single CUDA Graph: 55.6 → 88 → 126 tok/s (Backbone)", "category": "模型与 Codec", "framework": "SGLang-Omni", "chapters": ["01_全模态模型解剖与计算特征", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "thinker-talker", "term": "Thinker-Talker", "aliases": ["ResizeMLP", "MTP"], "fullName": "Decoupled Understanding-Synthesis Omni Architecture", "definition": "以 Qwen3-Omni 为代表的异步双循环架构：Thinker (30B-A3B) 输出文本语义锚点与音视频中间层 hidden states，Talker (3B-A0.3B) 经双路 ResizeMLP 接收后配合 5L MTP 异步合成语音码本。", "formula": "Thinker (Paged+Radix) → Talker (Paged-only) → Code2Wav (ConvNet)", "category": "模型与 Codec", "framework": "Both", "chapters": ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"key": "deferred graph capture", "term": "Deferred Graph Capture", "aliases": ["init_device_graphs", "global_graph_memory_pool"], "fullName": "Post-Initialization Unified CUDA Graph Recording", "definition": "SGLang-Omni Dual-AR 录图技巧：初始化先 disable_cuda_graph=True，待 RoPE、Static KV 与 VQ 解码缓冲区全部就绪后再调 init_device_graphs() 录制完整单图。", "formula": "多 Batch Size 共享同一 global_graph_memory_pool 高水位显存", "category": "CUDA Graph 优化", "framework": "SGLang-Omni", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"key": "full-duplex runtime", "term": "Full-Duplex Runtime", "aliases": ["Persistent Session", "/v1/realtime"], "fullName": "Graph → Persistent Session → SPG Interactive Runtime", "definition": "SGLang-Omni 叠加在 SPG 之上的全双工交互三层运行时，通过单一 /v1/realtime 统一承载 Native Full-Duplex、Turn-Based 与 Cascaded 三种交互范式。", "formula": "Graph (编排) → Persistent Session (跨轮状态) → SPG (执行)", "category": "全双工运行时", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时"]},
    {"key": "response_id", "term": "response_id", "aliases": ["cancel(response_id)"], "fullName": "End-to-End In-Flight Barge-In Identifier", "definition": "贯穿计算、Graph 路由与播放缓冲的回复唯一 ID：打断时广播 cancel(response_id)，使刚出队的在途旧音频被路由层直接拦截而不误杀新回复。", "formula": "Barge-In = 跨时间持久过滤规则，而非一次性清队列", "category": "全双工运行时", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时"]},
    {"key": "playback-aware history commit", "term": "Playback-Aware History Commit", "aliases": ["Qwen3-ForcedAligner-0.6B"], "fullName": "3-Tier User-Heard Conversation History Reconciliation", "definition": "区分“已生成”、“已送达”与“用户真实听到”的三级对账提交机制：Tier 1 词级 ForcedAligner → Tier 2 残句 ASR 口语单位匹配 → Tier 3 完整句边界回退。", "formula": "Committed History = Prefix(Generated, client_played_ms)", "category": "全双工运行时", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时"]},
    {"key": "drop-oldest", "term": "drop-oldest", "aliases": ["Feedback Edge"], "fullName": "Non-Blocking Bounded Feedback Edge Semantics", "definition": "全双工有环图中播放进度回传边的显式队列策略：新进度覆盖旧进度、永不阻塞生产者，彻底根除有环图背压死锁。", "formula": "Control/Data 边可靠保序 ∧ Progress Feedback 边 drop-oldest", "category": "全双工运行时", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时"]},
    {"key": "smart turn v3", "term": "Smart Turn v3", "aliases": ["speech-boundary"], "fullName": "Semantic + VAD Turn-Taking Endpoint Detector", "definition": "结合 VAD 静音检测与语义完整度打分动态调整等待窗口的可插拔端点检测节点，向 Interactive Graph 发射标准 speech-boundary 事件。", "formula": "VAD Silence + Semantic Completeness → speech-boundary", "category": "全双工运行时", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时"]},
    {"key": "ttfp", "term": "TTFP", "aliases": ["TTFA", "TTFV"], "fullName": "Time to First Audio Packet / First Audio / First Voice", "definition": "流式语音生成的首包响应延迟指标：vLLM-Omni 博客多用 TTFP（首音频包到达客户端时间），SGLang-Omni 18 模型套件多用 p95 TTFA，不同口径切勿裸比。", "formula": "TTFP = t_first_audio_packet − t_request_arrival", "category": "性能口径", "framework": "Both", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
    {"key": "rtf", "term": "RTF", "aliases": ["Real-Time Factor"], "fullName": "Real-Time Factor (Generation Time / Audio Duration)", "definition": "语音合成实时率：生成墙钟耗时与输出音频总时长之比；RTF < 1.0 代表快于实时播放，全双工实时 SLA 通常要求 p90 RTF < 1.0 且零失败。", "formula": "RTF = T_gen / T_audio  (< 1.0 快于实时)", "category": "性能口径", "framework": "Both", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘", "11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
    {"key": "utmos", "term": "UTMOS", "aliases": ["WER"], "fullName": "Neural MOS Speech Naturalness Metric", "definition": "全双工听感质量客观评估分（越高越自然）：Full-Duplex-Bench 实测 Qwen3-Omni Turn-Based 达 4.47 领先，Cascade 4.24，MiniCPM-o 4.5 4.17。", "formula": "结合 ASR 漏读率与声线一致性三维综合评估", "category": "性能口径", "framework": "SGLang-Omni", "chapters": ["11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"]},
]

CONFIG_ITEMS = [
    # --- vLLM-Omni Env Vars ---
    {"name": "VLLM_OMNI_EVENT_DRIVEN_ORCH", "framework": "vLLM-Omni", "category": "环境变量 · 控制面", "type": "bool (0/1)", "default": "1 (默认开启, PR #8675)", "scope": "Orchestrator", "description": "控制 Orchestrator 是否使用事件驱动唤醒循环；设为 0 可回退至 1 ms 轮询循环。", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"name": "VLLM_OMNI_PACKED_QKV", "framework": "vLLM-Omni", "category": "环境变量 · 序列并行", "type": "bool (0/1)", "default": "0", "scope": "Ulysses SP", "description": "开启后将 Ulysses 正向 3 次独立 Q/K/V All-to-All 合并为 1 次 destination-major 传输（需实测 staging 代价）。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "VLLM_OMNI_RING_CE_TRANSPORT", "framework": "vLLM-Omni", "category": "环境变量 · 序列并行", "type": "bool (0/1)", "default": "0", "scope": "CUDA Ring SP", "description": "在 CUDA 平台启用 NVLink 双缓冲 Copy-Engine DMA 替代 NCCL send/recv 轮转 Ring Attention K/V 块。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT", "framework": "vLLM-Omni", "category": "环境变量 · Diffusion", "type": "float (s)", "default": "600.0 s", "scope": "mp Async D2H", "description": "控制 Diffusion mp 后端两阶段异步 D2H/SHM 输出泵（ResultPumpThread）的等待超时保护（默认 600.0 s）。", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"name": "VLLM_OMNI_ROCM_FUSED_QKV_PACK", "framework": "vLLM-Omni", "category": "环境变量 · 异构硬件", "type": "bool (0/1)", "default": "0", "scope": "ROCm SP", "description": "控制 ROCm 平台 Ulysses 序列并行的 QKV 融合打包路径开关。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},

    # --- vLLM-Omni CLI & Stage Configs ---
    {"name": "--omni", "framework": "vLLM-Omni", "category": "CLI · 服务入口", "type": "flag", "default": "false", "scope": "vllm serve", "description": "启动 vLLM-Omni OpenAI 兼容多模态 HTTP/SSE/WebSocket 服务入口（AsyncOmniEngine 组合根）。", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式"]},
    {"name": "--api-server-count", "framework": "vLLM-Omni", "category": "CLI · 水平扩展", "type": "int", "default": "1", "scope": "API Frontend", "description": "启动多个带独立前端和 Orchestrator 的 API 进程共享后端引擎（当前拒绝含 Diffusion 的流水线；多 Stage-0 副本自动切 processor-only cache）。", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "async_chunk", "framework": "vLLM-Omni", "category": "配置 · 流式流水线", "type": "bool", "default": "模型级默认", "scope": "Stage / Orchestrator", "description": "开启跨阶段异步分块流水线与 _prewarm_async_chunk_stages 占位预热；2×H100 C=32 降 TTFT 6.74×。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "async_omni_output", "framework": "vLLM-Omni", "category": "配置 · 执行器", "type": "bool", "default": "true (MRv2)", "scope": "AR Worker", "description": "启用 OmniAsyncOutput + NativeOutputWorker 环形异步 D2H 物化，将 Talker 步间 GPU 气泡从 ~2.8 ms 压至 ~41 µs。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "initial_codec_chunk_frames", "framework": "vLLM-Omni", "category": "配置 · 语音流式", "type": "int", "default": "4", "scope": "Talker→Code2Wav", "description": "首音频包触发声码解码的帧数阈值（4 帧压低首响 TTFP；最新 main 支持 codec_chunk_ramp: [1,2,4,8,16,25]）。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "codec_chunk_ramp", "framework": "vLLM-Omni", "category": "配置 · 语音流式", "type": "list[int]", "default": "[1,2,4,8,16,25]", "scope": "Talker→Code2Wav", "description": "渐进式声码分块斜坡，首块极小压低 TTFP，后续平滑增至稳态 25 帧 + 25 帧左上下文保证音质与吞吐。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "max_num_seqs", "framework": "vLLM-Omni", "category": "配置 · 批调度", "type": "int", "default": "64 (AR) / 模型默认", "scope": "Per-Stage / Diffusion", "description": "单 Stage 最大并发序列数；在 Diffusion 中与 step_execution 构成四象限执行模式矩阵。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘", "05_Diffusion_Runtime与Continuous_Batching"]},
    {"name": "num_replicas", "framework": "vLLM-Omni", "category": "配置 · DeployConfig", "type": "int", "default": "1", "scope": "StagePool", "description": "部署期为逻辑 Stage 水平展开的独立 EngineCore 副本数（无共享 collective world）；须警惕仅扩下游致 Thinker 瓶颈回迁。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "recompute_preemption", "framework": "vLLM-Omni", "category": "配置 · 调度护栏", "type": "str", "default": "'fail' (Talker)", "scope": "OmniARScheduler", "description": "无法从 token ID 重建连续状态/残差码本的阶段须设为 'fail'，配合 reserved_blocks 准入预留防止抢占重算崩溃。", "chapters": ["02_vLLM-Omni演进与Stage_Graph范式", "04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "ar_prefill_admission_min_batch", "framework": "vLLM-Omni", "category": "配置 · 微批护栏", "type": "int", "default": "模型调优", "scope": "Async Chunk AR", "description": "高并发异步分块场景下控制 AR Prefill 准入最小批规模（配套 generation_min_batch_size），避免碎片微批抖动。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘"]},
    {"name": "cudagraph_mode", "framework": "vLLM-Omni", "category": "配置 · CUDA Graph", "type": "str", "default": "FULL / PIECEWISE (NPU)", "scope": "Stage Worker", "description": "控制图捕获模式：MRv2 CUDA 支持含辅助张量输出的 FULL Graph；Ascend NPU 三阶段须设为 PIECEWISE；ROCm Code2Wav 设 enforce_eager。", "chapters": ["04_Qwen3-Omni多阶段推理六层优化复盘", "07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "step_execution", "framework": "vLLM-Omni", "category": "配置 · Diffusion CB", "type": "bool", "default": "false", "scope": "DiffusionEngine", "description": "开启 StepScheduler 步级连续批处理（7 步 Tick 允许异总步请求在步边界动态插队）；当前暂不兼容 Diffusion Cache 与 mp 异步 D2H。", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"name": "request_batch_max_wait_ms", "framework": "vLLM-Omni", "category": "配置 · Diffusion CB", "type": "float (ms)", "default": "0", "scope": "RequestScheduler", "description": "Request-Level 批调度凑批最大等待窗口，用于短突发流量下攒齐同兼容键请求合并前向。", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"name": "diffusion_graph_warmup_profiles", "framework": "vLLM-Omni", "category": "配置 · Diffusion", "type": "list", "default": "[]", "scope": "DiffusionWorker", "description": "启动期预热图捕获配置集，强校验未静默回退 eager 并执行 synchronize_device 消除首请求延迟毛刺。", "chapters": ["05_Diffusion_Runtime与Continuous_Batching"]},
    {"name": "--enable-mixfusion", "framework": "vLLM-Omni", "category": "CLI · MixFusion", "type": "flag", "default": "false", "scope": "Qwen-Image Diffusion", "description": "开启混合分辨率 1D GCD 零填充步级批处理（H200 单步降 13.7%、中位等待 14.33→0.63 s）；当前与 SP>1、CFG 并行、Paged KV 互斥。", "chapters": ["06_MixFusion混合分辨率批处理原理与实测"]},
    {"name": "--mixfusion-min-chunk-tokens", "framework": "vLLM-Omni", "category": "CLI · MixFusion", "type": "int", "default": "256", "scope": "fits_chunk_budget", "description": "MixFusion 预算门控允许的最小 GCD 行长下限，自动拒绝 1328×1328 (6889 tok) 等导致 GCD 跌至 1 的互质尺寸。", "chapters": ["06_MixFusion混合分辨率批处理原理与实测"]},
    {"name": "--mixfusion-max-chunks", "framework": "vLLM-Omni", "category": "CLI · MixFusion", "type": "int", "default": "128", "scope": "fits_chunk_budget", "description": "MixFusion 预算门控允许的单批最大 chunk 行数上限，防止碎片化放大调度与调制展开开销。", "chapters": ["06_MixFusion混合分辨率批处理原理与实测"]},
    {"name": "--ulysses-a2a-backend", "framework": "vLLM-Omni", "category": "CLI · 序列并行", "type": "choice", "default": "auto / nccl", "scope": "Ulysses SP", "description": "选择 Ulysses All-to-All 传输后端：设为 copy_engine 在 CUDA 启用对称内存零 SM Copy-Engine，在 Ascend 启用 Triton-Ascend + NPUSHMEM (仅 eager/strict)。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "--ulysses-overlap-chunks", "framework": "vLLM-Omni", "category": "CLI · 序列并行", "type": "int", "default": "1 (关闭)", "scope": "Ulysses SP", "description": "将注意力头切分为 N 块执行通信-计算流水线重叠（CUDA 走 CEOverlapUlysses，Ascend 走侧流异步 HCCL；Graph Capture 禁用双平台重叠）。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "ulysses_mode", "framework": "vLLM-Omni", "category": "配置 · 序列并行", "type": "str", "default": "'strict'", "scope": "Ulysses SP", "description": "设为 'advanced_uaa' (UAA) 支持变长 seq_lens 与非整除头数（如 30 头在 U=4）免 auto_pad 与 mask 开销。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "ulysses_degree / ring_degree / allgather_degree", "framework": "vLLM-Omni", "category": "配置 · 序列并行", "type": "int × 3", "default": "1 / 1 / 1", "scope": "Parallel Config", "description": "三维序列并行度乘积满足 sp_size = U × R × A；支持 Strict Ulysses、Ring、Hybrid USP (U×R) 及 2D Ulysses×AllGather-KV (U×A, R=1)。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "additional_config.ulysses_overlap_chunk_sizes", "framework": "vLLM-Omni", "category": "配置 · Ascend NPU", "type": "list[int]", "default": "None (均分)", "scope": "Ascend NPUOverlapUlysses", "description": "Ascend NPU 专属异构头分块调优（如 56 头 4 卡每卡 14 头配 [2, 10, 2]），加速首块启动与尾块排空。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},
    {"name": "additional_config.hccl_expansion_mode", "framework": "vLLM-Omni", "category": "配置 · Ascend NPU", "type": "int (2/3)", "default": "硬件默认", "scope": "Ascend A5", "description": "Ascend A5 硬件约束：mode=3 (AIV) 与 Ulysses 通信重叠互斥，开启重叠时必须显式配置为 2 (AICPU)。", "chapters": ["07_Diffusion_Sequence_Parallel与异构硬件实现"]},

    # --- vLLM-Omni 7 Connectors ---
    {"name": "SharedMemoryConnector", "framework": "vLLM-Omni", "category": "Connector · 单机默认", "type": "OmniConnectorBase", "default": "单节点回退默认", "scope": "D2H2D SHM", "description": "零配置单节点默认连接器，通过控制面 metadata 传递 POSIX SHM 句柄，Qwen2.5-Omni 实测跨阶段仅 0.53–5.49 ms。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "MooncakeStoreConnector", "framework": "vLLM-Omni", "category": "Connector · 多节点", "type": "OmniConnectorBase", "default": "可选", "scope": "D2H2D TCP", "description": "基于 Mooncake Master + Metadata Server 的多节点对象存储连接器（TCP 路径）。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "MooncakeTransferEngineConnector", "framework": "vLLM-Omni", "category": "Connector · 多节点 RDMA", "type": "OmniConnectorBase", "default": "多节点推荐", "scope": "D2H2D RDMA/TCP", "description": "基于受管内存池的 RDMA/TCP 直传连接器，官方文档标注为 vLLM-Omni 最快跨节点路径。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "MoriTransferEngineConnector", "framework": "vLLM-Omni", "category": "Connector · 多节点 RDMA", "type": "OmniConnectorBase", "default": "可选", "scope": "D2H2D Mori IOEngine", "description": "基于 Mori IOEngine 的跨节点 RDMA 直传连接器。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "NixlConnector", "framework": "vLLM-Omni", "category": "Connector · 多节点 / XPU", "type": "OmniConnectorBase", "default": "Intel XPU 唯一多节点", "scope": "D2H2D UCX READ", "description": "基于 UCX 的 NIXL 单边 READ 连接器，也是目前唯一覆盖 Intel XPU 多节点传输的后端。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "YuanrongConnector", "framework": "vLLM-Omni", "category": "Connector · 多节点", "type": "OmniConnectorBase", "default": "可选", "scope": "Yuanrong + etcd", "description": "依赖 Yuanrong Datasystem 与 etcd 元数据服务的多节点连接器。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制"]},
    {"name": "YuanrongTransferEngineConnector", "framework": "vLLM-Omni", "category": "Connector · Ascend NPU", "type": "OmniConnectorBase", "default": "NPU P2P 推荐", "scope": "NPU IPv4 / memory_pool_device='npu'", "description": "直连 Yuanrong TransferEngine 的 Ascend NPU 高速跨机连接器，支持 NPU IPv4 与 NPU 内存池配置。", "chapters": ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "07_Diffusion_Sequence_Parallel与异构硬件实现"]},

    # --- SGLang-Omni SPG, Runtime & Comm Configs ---
    {"name": "stages.<stage>.process", "framework": "SGLang-Omni", "category": "SPG · 拓扑五元组 π", "type": "str", "default": "独立同名组", "scope": "Process Grouping", "description": "将多个单 rank Stage 划入同一逻辑进程组 π，共享 OS 进程与 CUDA Context（如将 code2wav 放进 talker 进程 priority CUDA stream）同时保留独立 Scheduler。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"name": "processes.<group>.num_replicas", "framework": "SGLang-Omni", "category": "SPG · 拓扑五元组 r", "type": "int", "default": "1", "scope": "Replication", "description": "指定逻辑进程组的物理副本数 r_ℓ，父进程按逻辑名无侵入展开并在请求准入期固化绑定 β_a。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"name": "stages.<stage>.tp_size", "framework": "SGLang-Omni", "category": "SPG · 拓扑五元组 q", "type": "int", "default": "1", "scope": "Tensor Parallel", "description": "单副本内部张量并行度 q_ℓ；每 rank 起独立进程，仅 Rank 0 (leader) 持有外部 ZMQ IO 并扇出 TPWorkMessage。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "replica_devices", "framework": "SGLang-Omni", "category": "SPG · 拓扑五元组 μ", "type": "list[int]", "default": "自动映射", "scope": "GPU Placement", "description": "显式映射每个物理副本的 GPU ID；填入重复卡号如 [0, 0, 0] 即构成同卡多副本复制，配合 gpu_memory_fraction 校验总显存不超限。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"name": "gpu_memory_fraction", "framework": "SGLang-Omni", "category": "SPG · 显存预算", "type": "float", "default": "按 Stage 静态校验", "scope": "Static Compile", "description": "声明单进程组在目标 GPU 上的显存配额，静态拓扑编译器在 spawn 前强制校验同卡各进程配额总和。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "--mps / --weight-share", "framework": "SGLang-Omni", "category": "CLI · 同卡高密复制", "type": "on/off", "default": "off", "scope": "Same-GPU Replication", "description": "开启 CUDA MPS 并发核执行 + Leader 导出不可变权重 CUDA IPC 供 Follower 别名挂载（要求单 SGLang 引擎、tp=pp=1、固定 max_total_tokens）。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"name": "max_total_tokens", "framework": "SGLang-Omni", "category": "配置 · KV 池", "type": "int", "default": "自动推导", "scope": "weight_share 必选", "description": "同卡启用 --weight-share on 时必须显式固定每副本 KV 池令牌上限，避免 Follower 误测剩余显存导致超分。", "chapters": ["08_SPG拓扑理论与部署决策第一性原理"]},
    {"name": "max_in_flight", "framework": "SGLang-Omni", "category": "配置 · Coordinator", "type": "int", "default": "配置上限", "scope": "Admission Control", "description": "Coordinator 层全局并发在途请求硬上限，超出即拒绝准入保护延迟 SLA。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "stream_delivery.max_total_backlog_bytes", "framework": "SGLang-Omni", "category": "配置 · 流式背压", "type": "int (bytes)", "default": "1 GiB (1073741824)", "scope": "Coordinator StreamQueue", "description": "全局流式音频积压硬上限；超限时按 reader_idle_since_s 整条驱逐最久空闲流返回 HTTP 503，绝不丢弃单个音频块。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "cuda_ipc_slot_size_kb / cuda_ipc_pool_size_mb", "framework": "SGLang-Omni", "category": "配置 · Pooled IPC", "type": "int / int", "default": "64 KiB / 512 MiB × 2", "scope": "CudaIpcRelay", "description": "Tier 3 池化 GPU IPC 的槽位分配粒度（64 KiB 连续多槽分配）与默认双池总容（1024 MiB）。", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"name": "ack_timeout_s", "framework": "SGLang-Omni", "category": "配置 · 通信安全", "type": "float (s)", "default": "Relay 默认", "scope": "CommEngine / CudaIpcRelay", "description": "等待接收端 DataAckMessage 的超时阈值；CudaIpcRelay 超时将槽位记入 stranded_slots 保守不回收以杜绝 GPU UAF。", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"name": "gather_window_ms", "framework": "SGLang-Omni", "category": "配置 · Session", "type": "float (ms)", "default": "BatchedSessionHooks", "scope": "SessionScheduler", "description": "跨持久 Session 聚批执行时，空闲状态下最多等待凑批的毫秒窗口；配合 max_state_bytes_per_session 隔离单会话 OOM。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "max_state_bytes_per_session", "framework": "SGLang-Omni", "category": "配置 · Session", "type": "int (bytes)", "default": "会话配额", "scope": "SessionScheduler", "description": "单个持久化 Session 状态字节硬上限，超限时仅终止该异常 Session 而不波及其他在线会话。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "enable_multi_layer_eagle", "framework": "SGLang-Omni", "category": "配置 · 投机解码", "type": "bool", "default": "false (强校验关闭)", "scope": "OmniScheduler + EAGLE3", "description": "ARSessionAdapter 配对 DFlash/EAGLE3 同步投机解码时强制校验为 false（单 draft runner + 未量化 page_size=1 KV + 全维 Neox RoPE）。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "disable_cuda_graph", "framework": "SGLang-Omni", "category": "配置 · Dual-AR", "type": "bool", "default": "true (初始化暂关)", "scope": "Deferred Graph Capture", "description": "Dual-AR 启动期先暂关自动录图，待 RoPE、Fast AR Static KV 与 VQ 缓冲就绪后由 init_device_graphs() 统一捕获单 CUDA Graph。", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
    {"name": "http_routes", "framework": "SGLang-Omni", "category": "配置 · 扩展挂载", "type": "ASGI route spec", "default": "None", "scope": "Single-Instance Stage", "description": "允许单实例 Stage 在就绪前通过 Unix Socket 托管独立原生 ASGI 应用，由主 HTTP 进程零 import 双向透传。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "UMMController (max_dispatches / max_retained_bytes / timeout_s)", "framework": "SGLang-Omni", "category": "配置 · 交替编排", "type": "positive limits", "scope": "UMMController", "description": "交替理解-生成编排器的加载期正数硬边界校验集合，支持主动 shed() 返回 HTTP 503（超时返回 HTTP 500）。", "chapters": ["09_SGLang-Omni源码调用链与Pipeline内部机制"]},
    {"name": "MooncakeRelay (P2PHANDSHAKE)", "framework": "SGLang-Omni", "category": "Relay · Tier 4 跨节点", "type": "Relay", "default": "512 MiB × 2 预注册池", "scope": "rdma / tcp / nvlink", "description": "无 etcd 跨节点 RDMA 数据面：初始化一次性预注册连续内存池消 MR 税，接收端单边 RDMA Read + Notify，发送端 1 ms 轮询释放 Credit。", "chapters": ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"]},
]

WHATIF_SCENARIOS = [
    {
        "id": "wi-qwen3-cudagraph",
        "title": "关闭 Qwen3-Omni 差异化 CUDA Graph（回退纯 Batch）",
        "framework": "vLLM-Omni",
        "chain": "C1",
        "toggleLabel": "禁用 Thinker/Talker/Code2Wav 差异化 CUDA Graph",
        "baseline": "3-GPU c=64: 吞吐 8.60 req/s · TTFP 2790 ms · RTF 0.59 (快于实时)",
        "mutation": "3-GPU c=64: 吞吐跌至 2.16 req/s (−74.9%) · TTFP 飙至 5884 ms (+111%) · RTF 恶化至 1.15 (慢于实时)",
        "latencyDelta": "+111% TTFP / RTF > 1.0",
        "throughputDelta": "-74.9% (1/4×)",
        "memoryOrRisk": "单步 CPU kernel launch 税全面暴露，语音生成跌破实时播放线",
        "explanation": "Qwen3-Omni 三阶段需差异化捕图：Thinker/Talker 外层 CUDAGraphWrapper + 内层 5L Predictor torch.compile(epilogue_fusion=False) + Code2Wav 形状桶 CUDAGraphDecoderWrapper；缺失该层将丧失最大单步吞吐跃升 (+299%)。",
        "chapter": "04_Qwen3-Omni多阶段推理六层优化复盘",
    },
    {
        "id": "wi-qwen3-async-chunk",
        "title": "关闭 async_chunk 退回阶段间全量屏障同步",
        "framework": "vLLM-Omni",
        "chain": "C1",
        "toggleLabel": "关闭跨阶段异步分块流水线 (async_chunk=false)",
        "baseline": "3-GPU c=64 TTFP 655 ms (c=1 129 ms)；2×H100 C=32 TTFT 507.8 ms",
        "mutation": "3-GPU c=64 TTFP 飙至 2790 ms (+326%，c=1 745 ms)；2×H100 C=32 TTFT 恶化 6.74× 至 3420.1 ms",
        "latencyDelta": "+326% TTFP / 6.74× TTFT",
        "throughputDelta": "2×H100 E2EL 恶化 1.88×",
        "memoryOrRisk": "Talker 必须苦等 Thinker 生成完全部文本后才启动，实时语音首响崩溃",
        "explanation": "Async Chunk 通过 _prewarm_async_chunk_stages 占位预热与首块 4 帧增量投递实现三阶段并行流水，是降低语音首包延迟 (TTFP) 收益最大的单一架构手段。",
        "chapter": "04_Qwen3-Omni多阶段推理六层优化复盘",
    },
    {
        "id": "wi-qwen3-async-output",
        "title": "关闭 async_omni_output 改回同步载荷构包",
        "framework": "vLLM-Omni",
        "chain": "C1",
        "toggleLabel": "关闭 OmniAsyncOutput 异步环形 D2H 物化",
        "baseline": "Talker 步间气泡 ~41 µs · 3-GPU c=64 吞吐 11.3 req/s · RTF 0.47",
        "mutation": "Talker 步间气泡暴增 68× 至 ~2.8 ms · c=64 吞吐跌至 9.30 req/s (−17.7%) · RTF 恶化至 0.63 (+34%)",
        "latencyDelta": "步间气泡 68× / RTF +34%",
        "throughputDelta": "-17.7%",
        "memoryOrRisk": "高频异步分块下同步 D2H 拷贝与构包反复打断 GPU 解码流水线",
        "explanation": "PR #4476 引入 NativeOutputWorker 在环形容量槽异步物化输出，在不增加首响成本的前提下彻底抹平 Async Chunk 带来的 RTF 反弹。",
        "chapter": "04_Qwen3-Omni多阶段推理六层优化复盘",
    },
    {
        "id": "wi-unbalanced-replica",
        "title": "3×H100 仅扩容 2×Talker/Code2Wav 而不匹配 Thinker 产能",
        "framework": "vLLM-Omni",
        "chain": "C1",
        "toggleLabel": "1×Thinker + 2×Talker/Code2Wav 在高并发 C=32 压测",
        "baseline": "2×H100 Table 6 C=32: RTF 0.630 (C=8: RTF 0.236)",
        "mutation": "3×H100 Table 7 C=8 提速至 RTF 0.190，但 C=32 RTF 反升至 0.732 (+16.2% 劣化)",
        "latencyDelta": "C=32 RTF 0.630 → 0.732",
        "throughputDelta": "多花 1 张 H100 高并发反降效",
        "memoryOrRisk": "Amdahl 容量瓶颈回迁至上游单卡 Thinker 准入与交接队列",
        "explanation": "2026-10 报告 Table 7 揭示的经典反直觉教训：下游副本翻倍在低并发 (C=8) 显著加速，但在 C=32 迅速打爆上游单卡 Thinker，扩缩容必须按实测阶段吞吐比配齐。",
        "chapter": "03_vLLM-Omni副本池_跨Stage传输与Session控制",
    },
    {
        "id": "wi-tts-disagg-vs-fuse",
        "title": "将 Qwen3-TTS 强拆为 2-GPU 分离部署（违背融合边界）",
        "framework": "vLLM-Omni",
        "chain": "C3",
        "toggleLabel": "Qwen3-TTS Custom 从 1-GPU 融合改为 2-GPU 分离",
        "baseline": "1×H200 融合 C=64: 吞吐 612.1 audio s/s · TTFP 29.1 ms · RTF 0.100",
        "mutation": "2×H200 分离 C=64: 耗 2× GPU 吞吐反跌至 234.6 audio s/s (−61.7%) · TTFP 121.3 ms (4.17×) · RTF 0.247",
        "latencyDelta": "TTFP 4.17× / RTF 2.47×",
        "throughputDelta": "-61.7% (且多耗 2× GPU)",
        "memoryOrRisk": "跨进程 D2H2D 传输与双端排队开销完全淹没小模型计算收益",
        "explanation": "2026-10 报告 Table 8 与 SGLang-Omni SPG 共同印证：小规模 TTS 不应朴素解耦，单卡融合部署可同时省一半 GPU 并全面击败双卡分离。",
        "chapter": "03_vLLM-Omni副本池_跨Stage传输与Session控制",
    },
    {
        "id": "wi-spg-mps-share",
        "title": "关闭同卡 CUDA MPS + CUDA IPC 权重共享（回退单实例）",
        "framework": "SGLang-Omni",
        "chain": "C2",
        "toggleLabel": "Qwen3-TTS 1.7B / CosyVoice3 关闭同卡 3 副本 MPS+IPC",
        "baseline": "1×H200 3 副本 (MPS+IPC): Qwen3-TTS 流式 1.60× · CosyVoice3 非流式 2.05×",
        "mutation": "单实例 c=16 下每步发 155 kernel，GPU 忙碌仅 27% (7.2 / 26.9 ms)，73% SM 算力空转",
        "latencyDelta": "单卡高并发排队拉长",
        "throughputDelta": "-37.5% 至 -51.2%",
        "memoryOrRisk": "若开启多副本但关闭 --weight-share，权重显存将线性膨胀 3× 挤压 KV 池",
        "explanation": "Host-dispatch-bound 且常驻状态小的模型天然适合同卡多副本复制，以 MPS 并发核执行 + IPC 只读权重共享回收空闲 SM（须满足 tp=pp=1 且固定 max_total_tokens）。",
        "chapter": "08_SPG拓扑理论与部署决策第一性原理",
    },
    {
        "id": "wi-dual-ar-graph",
        "title": "将 Dual-AR Fast AR 9 步移出统一单 CUDA Graph",
        "framework": "SGLang-Omni",
        "chain": "C2",
        "toggleLabel": "Fish Audio S2 Pro 回退 Eager 或仅录 Slow AR",
        "baseline": "统一单 CUDA Graph: 88 tok/s (1.58×) · 叠加 Full torch.compile: 126 tok/s (2.27×)",
        "mutation": "Eager 仅 55.6 tok/s；双图方案在 Slow/Fast 间仍残留两次 cudaGraphLaunch CPU 调度税",
        "latencyDelta": "每帧步耗增加 1.58×–2.27×",
        "throughputDelta": "-36.8% 至 -55.9%",
        "memoryOrRisk": "图外 9 步微秒级 Fast AR 与 torch.multinomial 流同步成为主瓶颈",
        "explanation": "PR #153 借 Deferred Graph Capture、Persistent Buffers 就地读写与 Greedy argmax 将 Slow+Sampling+Fast 9 步压进单个 CUDA Graph，彻底消除帧内 Host 调度气泡。",
        "chapter": "10_四层放置感知通信平面与Dual-AR_CUDA_Graph",
    },
    {
        "id": "wi-mixfusion-prime",
        "title": "MixFusion 绕过预算门控强混 1328×1328 (6889 tok) 分辨率",
        "framework": "vLLM-Omni",
        "chain": "C5",
        "toggleLabel": "在 [1024², 1024×768, 768×1024] 批中强行塞入 1328×1328",
        "baseline": "合法 3 图 GCD=1024 (10 chunks, [10,1024,D])；4 图 H200 基准为 11 chunks ([11,1024,D])，单步 684.4 ms (−13.7%) · 中位等待 0.63 s",
        "mutation": "6889 (83×83) 与 1024 互质 → GCD 塌缩至 1，3 图+1328² 的 chunk_count 暴涨至 17,129（4 图+1328² 达 18,153），触发门控拒绝",
        "latencyDelta": "无门控则 kernel 碎片化崩溃",
        "throughputDelta": "丧失 -13.7% 步耗与 14.33→0.63 s 等待收益",
        "memoryOrRisk": "调制参数与 RoPE 展开行暴增千倍引发 OOM 与调度瘫痪",
        "explanation": "fits_chunk_budget (chunk_size>=256, chunk_count<=128) 是 MixFusion 的安全生命线，且具备单调安全性质（剔除异常请求必增大 GCD、减少 chunk 数）。",
        "chapter": "06_MixFusion混合分辨率批处理原理与实测",
    },
    {
        "id": "wi-ascend-sp-trap",
        "title": "Ascend NPU 序列并行误用流事件同步异步 HCCL 或 A5 混开 AIV",
        "framework": "vLLM-Omni",
        "chain": "C6",
        "toggleLabel": "Ascend NPUOverlapUlysses 误配对称 Event / AIV mode=3 / <3 MiB 强切",
        "baseline": "正确非对称同步 (NPU Event + Work.wait()) + [2,10,2] + A5 mode=2 (AICPU)",
        "mutation": "流事件不观测异步 HCCL 引发数据竞态；A5 AIV(3) 与重叠硬件互斥；<3 MiB 强切被 ~0.2 ms 启动税反噬",
        "latencyDelta": "小张量重叠负加速 / 竞态错误",
        "throughputDelta": "A5 调度冲突或数值损坏",
        "memoryOrRisk": "Ascend 910B/A5 异构运行时语义与 CUDA Copy-Engine 截然不同",
        "explanation": "Ascend 无独立 Copy Engine，必须区分计算流→侧流 (NPU Event) 与侧流→计算流 (HCCL Work.wait()) 的双向不对称原语，并遵守 3 MiB 阈值与 A5 AICPU 约束。",
        "chapter": "07_Diffusion_Sequence_Parallel与异构硬件实现",
    },
    {
        "id": "wi-fullduplex-feedback",
        "title": "全双工去掉 response_id 穿透并将播放反馈边改为阻塞队列",
        "framework": "SGLang-Omni",
        "chain": "C7",
        "toggleLabel": "用普通清队列 + 阻塞反馈队列替代 response_id 与 drop-oldest",
        "baseline": "Cascade 停止延迟 0.17 s · 漏读率 0.4% · 3 级播放感知提交准确对账历史",
        "mutation": "在途已出队旧音频击穿打断污染新轮次；有环播放进度回传反压触发环路死锁；历史混入未听文本产生幻觉",
        "latencyDelta": "死锁挂死或旧语音串音",
        "throughputDelta": "会话可用性崩溃",
        "memoryOrRisk": "有环图反压死锁 + 幻觉上下文记忆不可恢复",
        "explanation": "全双工交互的工程底线是“response_id 全链路过滤 + drop-oldest 非阻塞反馈边 + ForcedAligner 3 级播放感知历史提交”三位一体。",
        "chapter": "11_Full-Duplex全双工交互式运行时",
    },
]

SOURCES = [
    {"id": "#1", "priority": "S", "framework": "vLLM-Omni", "date": "2026-02-02", "title": "vLLM-Omni: Fully Disaggregated Serving for Any-to-Any Multimodal Models (arXiv:2602.02204v1)", "url": "https://arxiv.org/abs/2602.02204v1", "summary": "提出 Stage Graph 三函数抽象（PreProcess/Forward/Transfer）与 Unified Connector，打破传统 LLM Step-Centric 范式。"},
    {"id": "#2", "priority": "S", "framework": "vLLM-Omni", "date": "2026-07-01", "title": "Experience and Lessons Learned from Serving Multi-Stage Qwen3-Omni in vLLM-Omni", "url": "https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization", "summary": "复盘 Qwen3-Omni 三阶段 6 层递进优化，3 卡 c=64 吞吐提 5.42×、TTFP 降 89.3%，Talker 步间气泡 2.8 ms→41 µs。"},
    {"id": "#3", "priority": "S", "framework": "vLLM-Omni", "date": "2026-10-07", "title": "vLLM-Omni Technical Report: A Unified Serving Runtime for Omni-Modality Generation (arXiv:2610.09307v1)", "url": "https://arxiv.org/abs/2610.09307v1", "summary": "34 页系统全景：3 层配置、4 类引擎、StagePool、AR→DiT Paged KV、Session 控制、5 硬件平台、VeRL-Omni 与 79 模型线评测。"},
    {"id": "#4", "priority": "S", "framework": "vLLM-Omni", "date": "2026-12-21", "title": "vLLM-Omni Architecture Overview (Latest Docs)", "url": "https://docs.vllm.ai/projects/vllm-omni/en/latest/design/architecture_overview/", "summary": "锚定 2026 年末代码基线：废除 stage_args 升级 5 层 resolve_omni_config()、MRv2 转正移除 V1、事件驱动 Orchestrator 默认与 7 种 D2H2D Connector。"},
    {"id": "#5", "priority": "S", "framework": "vLLM-Omni", "date": "2026-12", "title": "Diffusion Runtime Design", "url": "https://docs.vllm.ai/projects/vllm-omni/en/latest/design/module/diffusion/diffusion_runtime/", "summary": "划定 Diffusion Stage/Worker 进程边界、唯一调度契约 DiffusionSchedulerOutput、五大不变量与 mp 两阶段异步 D2H。"},
    {"id": "#6", "priority": "S", "framework": "vLLM-Omni", "date": "2026-12", "title": "Diffusion Continuous Batching", "url": "https://docs.vllm.ai/projects/vllm-omni/en/latest/design/feature/diffusion_continuous_batching/", "summary": "统一 step_execution × max_num_seqs 四象限，详述 Request vs Step 4 方法合约、7 步 Tick 动态插队与零泄漏状态隔离。"},
    {"id": "#7", "priority": "S", "framework": "vLLM-Omni", "date": "2026-12-07", "title": "MixFusion: Mixed-Resolution Batching for Diffusion", "url": "https://vllm.ai/blog/2026-12-07-mixfusion", "summary": "提出 1D token GCD 零填充切块、预算门控与 3 路能力自适应 Attention 隔离，H200 单步降 13.7%、Ascend 910B1 降 5.8%。"},
    {"id": "#8", "priority": "A", "framework": "vLLM-Omni", "date": "2026-12", "title": "Sequence Parallel Source Design", "url": "https://docs.vllm.ai/projects/vllm-omni/en/latest/design/feature/sequence_parallel/", "summary": "揭示 _sp_plan 钩子、Ulysses/UAA/Ring/USP/2D 并行源码机制及 CUDA 零 SM Copy-Engine vs Ascend NPU 侧流 HCCL 底层差异。"},
    {"id": "#9", "priority": "S", "framework": "SGLang-Omni", "date": "2026-10+", "title": "SGLang-Omni Official Architecture (Developer Reference)", "url": "https://sgl-project.github.io/sglang-omni/developer_reference/main.html", "summary": "定义 HTTP→Client→Coordinator→Stage→Scheduler→ModelRunner 极简分层调用链与静态配置三消费组边界。"},
    {"id": "#10", "priority": "S", "framework": "SGLang-Omni", "date": "2026-10+", "title": "Pipeline Internal Design (Developer Reference)", "url": "https://sgl-project.github.io/sglang-omni/developer_reference/pipeline.html", "summary": "深入剖析纯 IO 壳 Stage、5 类 Scheduler（含 UMMController 与 DFlash/EAGLE3 校验）、AggregatedInput Fan-in 与 1 GiB 整流驱逐。"},
    {"id": "#11", "priority": "S", "framework": "SGLang-Omni", "date": "2026-10+", "title": "Communication Design (Developer Reference)", "url": "https://sgl-project.github.io/sglang-omni/developer_reference/communication.html", "summary": "详述 ZMQ 控制面与 4 层放置感知零拷贝数据面（LOCAL_OBJECT / Direct & 64 KiB Pooled CUDA IPC + stranded_slots / SHM / Mooncake P2P）。"},
    {"id": "#12", "priority": "S", "framework": "SGLang-Omni", "date": "2026-10-13", "title": "SPG Topology: High-Performance Multi-Stage Pipeline Framework for Omni Models", "url": "https://www.sglang.io/blog/spg-topology", "summary": "提出 SPG 五元组 T=(G,π,r,q,μ)、3 大可测特征、7 种拓扑模式（含同卡 MPS+IPC 权重共享）与单卡 H200 18 模型全胜基准。"},
    {"id": "#13", "priority": "S", "framework": "SGLang-Omni", "date": "2026", "title": "Maintainer 中文指南：Codec、RVQ、Dual AR、Thinker-Talker & CUDA Graph 姊妹篇", "url": "https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/main/transformers/omni/readme.md", "summary": "从 Fish Audio S2 Pro 与 Qwen3-Omni 模型本质反推“4 可统一 vs 2 必须差异化”边界，揭秘 Dual-AR 统一单 CUDA Graph (55.6→88→126 tok/s)。"},
    {"id": "#14", "priority": "A", "framework": "SGLang-Omni", "date": "2026-10-20", "title": "Unified Runtime for Full-Duplex Interactive Intelligence with SGLang Omni", "url": "https://www.sglang.io/blog/omni-interactive-runtime", "summary": "提出 Graph→Persistent Session→SPG 统一全双工运行时，攻克 response_id 打断、3 级播放感知提交、drop-oldest 反馈边与 Full-Duplex-Bench。"},
]

HEADING_RE = re.compile(r"^(#{1,4})\s+(.+?)\s*$", re.MULTILINE)
EVIDENCE_RE = re.compile(r"\[([ABCDU])\]")
URL_RE = re.compile(r"https?://[^\s\)\]>\"']+")
ARCH_RE = re.compile(r"```arch:([a-zA-Z0-9_-]+)")
WIDGET_RE = re.compile(r"```widget:([a-zA-Z0-9_-]+)")


def extract_title(md: str, fallback: str) -> str:
    for line in md.splitlines():
        s = line.strip()
        if s.startswith("# "):
            return s[2:].strip()
    return fallback.replace(".md", "")


def short_label(filename: str) -> str:
    if filename.startswith("附录"):
        return "附录 · 工程实战与推演手册"
    base = filename.replace(".md", "")
    parts = base.split("_", 1)
    if len(parts) == 2 and re.match(r"^\d+[A-Z]?$", parts[0]):
        return f"{parts[0]} {parts[1].replace('_', ' ')}"
    return base.replace("_", " ")


def main() -> int:
    chapters = []
    search_index = []
    parts_out = []
    missing_chapters = []
    config_chapter_mentions: dict[str, set[str]] = {}
    all_arch_ids: list[str] = []
    all_widget_ids: list[str] = []

    expected_count = sum(len(fnames) for _, _, fnames in PART_DEFS)

    for part_id, part_title, fnames in PART_DEFS:
        ch_ids = []
        for fname in fnames:
            fpath = TEXTBOOK / fname
            if not fpath.exists():
                missing_chapters.append(fname)
                print(f"[build_site] WARNING: missing chapter {fpath.relative_to(ROOT)}", file=sys.stderr)
                continue

            md = fpath.read_text(encoding="utf-8")
            cid = fname.replace(".md", "")
            title = extract_title(md, fname)
            headings = []
            for hm in HEADING_RE.finditer(md):
                lvl = len(hm.group(1))
                htext = hm.group(2).strip()
                if lvl >= 2:
                    headings.append({"level": lvl, "text": htext})

            ev = {k: 0 for k in "ABCDU"}
            for e in EVIDENCE_RE.findall(md):
                ev[e] += 1

            n_mermaid = len(re.findall(r"```mermaid\b", md))
            arch_ids = ARCH_RE.findall(md)
            widget_ids = WIDGET_RE.findall(md)
            all_arch_ids.extend(arch_ids)
            all_widget_ids.extend(widget_ids)

            n_links = len(URL_RE.findall(md))
            n_lines = len(md.splitlines())
            n_bytes = len(md.encode("utf-8"))

            found_cfgs = []
            for item in CONFIG_ITEMS:
                primary_tok = item["name"].split(" ")[0].split("/")[0].strip()
                if primary_tok and len(primary_tok) >= 4 and primary_tok in md:
                    found_cfgs.append(item["name"])
                    config_chapter_mentions.setdefault(item["name"], set()).add(cid)

            chapters.append({
                "id": cid,
                "filename": fname,
                "label": short_label(fname),
                "title": title,
                "partId": part_id,
                "partTitle": part_title,
                "lines": n_lines,
                "kb": round(n_bytes / 1024, 1),
                "mermaidCount": n_mermaid,
                "archCount": len(arch_ids),
                "widgetCount": len(widget_ids),
                "archIds": arch_ids,
                "widgetIds": widget_ids,
                "linkCount": n_links,
                "evidence": ev,
                "headings": headings[:160],
                "configs": found_cfgs,
                "systemMeta": CHAPTER_SYSTEM_META.get(cid, {
                    "layerId": "L0",
                    "role": title,
                    "upstream": [],
                    "downstream": [],
                    "causalChains": [],
                    "traceSteps": [],
                    "ripple": "",
                }),
                "markdown": md,
            })

            search_index.append({
                "id": cid,
                "label": short_label(fname),
                "title": title,
                "partTitle": part_title,
                "headings": " | ".join(h["text"] for h in headings[:80]),
                "configs": " ".join(found_cfgs),
            })
            ch_ids.append(cid)

        if ch_ids:
            parts_out.append({"id": part_id, "title": part_title, "chapters": ch_ids})

    # Merge curated chapter links with scanned chapter mentions on CONFIG_ITEMS
    config_items_out = []
    for item in CONFIG_ITEMS:
        merged_chs = list(item.get("chapters", []))
        for cid in sorted(config_chapter_mentions.get(item["name"], set())):
            if cid not in merged_chs:
                merged_chs.append(cid)
        entry = dict(item)
        entry["chapters"] = merged_chs
        config_items_out.append(entry)

    # Build unified glossary (curated terms + config entries not already present)
    glossary_out = [dict(g) for g in GLOSSARY]
    glossary_keys = {g["key"].lower() for g in glossary_out}
    for cfg in config_items_out:
        tok = cfg["name"].split(" ")[0].split("/")[0].strip()
        k = tok.lower()
        if tok and len(tok) >= 4 and k not in glossary_keys:
            glossary_keys.add(k)
            glossary_out.append({
                "key": k,
                "term": tok,
                "aliases": [cfg["name"]] if cfg["name"] != tok else [],
                "fullName": f"{cfg['framework']} · {cfg['category']}",
                "definition": cfg["description"],
                "formula": f"type={cfg['type']} | default={cfg['default']}",
                "category": cfg["category"],
                "framework": cfg["framework"],
                "chapters": cfg["chapters"],
            })

    payload = {
        "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "version": "v2.0",
        "title": "全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni",
        "stats": {
            "expectedChapters": expected_count,
            "chapterCount": len(chapters),
            "missingChapters": missing_chapters,
            "totalLines": sum(c["lines"] for c in chapters),
            "totalKB": round(sum(c["kb"] for c in chapters), 1),
            "totalMermaid": sum(c["mermaidCount"] for c in chapters),
            "totalArchBlueprints": len(set(all_arch_ids)),
            "totalWidgets": len(set(all_widget_ids)),
            "totalLinks": sum(c["linkCount"] for c in chapters),
            "sourceCount": len(SOURCES),
            "configCount": len(config_items_out),
            "glossaryCount": len(glossary_out),
            "causalChainCount": len(CAUSAL_CHAINS),
            "traceStepCount": len(TRACE_STEPS),
            "whatIfCount": len(WHATIF_SCENARIOS),
        },
        "parts": parts_out,
        "chapters": chapters,
        "searchIndex": search_index,
        "systemLayers": SYSTEM_LAYERS,
        "chapterSystemMeta": CHAPTER_SYSTEM_META,
        "causalChains": CAUSAL_CHAINS,
        "traceSteps": TRACE_STEPS,
        "glossary": glossary_out,
        "configItems": config_items_out,
        "whatIfScenarios": WHATIF_SCENARIOS,
        "sources": SOURCES,
    }

    DOCS_DATA.mkdir(parents=True, exist_ok=True)
    out_file = DOCS_DATA / "book_data.js"
    js_content = "window.OMNI_BOOK_DATA = " + json.dumps(payload, ensure_ascii=False) + ";\n"
    out_file.write_text(js_content, encoding="utf-8")

    size_kb = out_file.stat().st_size / 1024
    print(f"Built {out_file} ({size_kb:.1f} KiB)")
    print(
        f"Summary: chapters={len(chapters)}/{expected_count}, "
        f"missing={len(missing_chapters)}, "
        f"configs={len(config_items_out)}, "
        f"glossary={len(glossary_out)}, "
        f"chains={len(CAUSAL_CHAINS)}, "
        f"traces={len(TRACE_STEPS)}, "
        f"whatIf={len(WHATIF_SCENARIOS)}, "
        f"sources={len(SOURCES)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

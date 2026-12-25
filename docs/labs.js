/* Omni-Serving 6 Full-Screen Interactive Engineering Labs
 * 100% offline, zero external deps, pure CSS-variable dark/light theming.
 * Exposes window.OMNI_LABS = { render(labId, container, data, helpers) }.
 */
(function () {
  "use strict";

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b !== 0) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a || 1;
  }

  function gcdList(arr) {
    return arr.length ? arr.reduce((x, y) => gcd(x, y)) : 1;
  }

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-labs-style")) return;
    const style = document.createElement("style");
    style.id = "omni-labs-style";
    style.textContent = `
      .ol-wrap { display: flex; flex-direction: column; gap: 14px; }
      .ol-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 10px; }
      .ol-head h1 { margin: 0 0 4px; font-size: 22px; color: var(--text, #e6edf3); }
      .ol-head p { margin: 0; font-size: 13px; color: var(--text-muted, #8b9ab0); max-width: 780px; }
      .ol-card {
        background: var(--bg-panel, #161d27);
        border: 1px solid var(--border, #263142);
        border-radius: 11px;
        padding: 15px 17px;
      }
      .ol-card h3 { margin: 0 0 10px; font-size: 14px; color: var(--text, #e6edf3); }
      .ol-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; border-bottom: 1px solid var(--border-soft, #1d2635); padding-bottom: 8px; }
      .ol-tab {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 7px;
        padding: 6px 12px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .ol-tab:hover { border-color: var(--accent, #58a6ff); color: var(--text, #e6edf3); }
      .ol-tab.active { background: var(--accent-bg, rgba(88,166,255,0.14)); border-color: var(--accent, #58a6ff); color: var(--accent, #58a6ff); }
      .ol-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .ol-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
      .ol-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .ol-kpi {
        background: var(--bg, #0d1117);
        border: 1px solid var(--border, #263142);
        border-radius: 9px;
        padding: 10px 12px;
      }
      .ol-kpi-lbl { font-size: 11px; color: var(--text-muted, #8b9ab0); }
      .ol-kpi-val { font-family: var(--font-mono, monospace); font-size: 18px; font-weight: 700; color: var(--accent, #58a6ff); margin-top: 3px; }
      .ol-kpi-sub { font-size: 10.8px; color: var(--text-dim, #627086); margin-top: 2px; }
      .ol-ctrl { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; font-size: 12.2px; color: var(--text-muted, #8b9ab0); }
      .ol-ctrl-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .ol-ctrl strong { font-family: var(--font-mono, monospace); color: var(--text, #e6edf3); }
      .ol-ctrl input[type="range"] { width: 100%; accent-color: var(--accent, #58a6ff); cursor: pointer; }
      .ol-select, .ol-input {
        background: var(--bg, #0d1117);
        border: 1px solid var(--border, #263142);
        color: var(--text, #e6edf3);
        border-radius: 7px;
        padding: 6px 10px;
        font-size: 12.5px;
        font-family: var(--font-mono, monospace);
      }
      .ol-chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .ol-btn {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 7px;
        padding: 5px 10px;
        font-size: 12px;
        cursor: pointer;
      }
      .ol-btn:hover { border-color: var(--accent, #58a6ff); color: var(--text, #e6edf3); }
      .ol-btn.active { background: var(--accent-bg, rgba(88,166,255,0.14)); border-color: var(--accent, #58a6ff); color: var(--accent, #58a6ff); font-weight: 700; }
      .ol-btn.primary { background: var(--accent, #58a6ff); border-color: var(--accent, #58a6ff); color: #0b0f14; font-weight: 700; }
      [data-theme="light"] .ol-btn.primary { color: #fff; }
      .ol-btn.warn.active { background: rgba(248, 81, 73, 0.16); border-color: var(--danger, #f85149); color: var(--danger, #f85149); }
      .ol-svg-box { width: 100%; overflow-x: auto; background: var(--bg-code, #0b0f14); border: 1px solid var(--border-soft, #1d2635); border-radius: 9px; padding: 8px; }
      .ol-svg-box svg { display: block; width: 100%; min-width: 640px; height: auto; }
      .ol-svg-node { cursor: pointer; outline: none; }
      .ol-svg-node:hover rect.nbox, .ol-svg-node.is-sel rect.nbox { stroke: var(--accent, #58a6ff); stroke-width: 2.3; }
      .ol-svg-edge { cursor: pointer; }
      .ol-svg-edge:hover path, .ol-svg-edge.is-sel path { stroke: var(--accent, #58a6ff); stroke-width: 2.6; }
      .ol-insp {
        background: var(--bg-code, #0b0f14);
        border: 1px solid var(--border-soft, #1d2635);
        border-left: 3px solid var(--accent, #58a6ff);
        border-radius: 8px;
        padding: 11px 14px;
        font-size: 12.5px;
        line-height: 1.6;
      }
      .ol-insp.danger { border-left-color: var(--danger, #f85149); background: rgba(248,81,73,0.08); }
      .ol-insp.ok { border-left-color: var(--ok, #3fb950); }
      .ol-ch-link {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--accent, #58a6ff);
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 11.5px;
        cursor: pointer;
        margin: 2px 4px 2px 0;
      }
      .ol-ch-link:hover { background: var(--accent-bg, rgba(88,166,255,0.14)); border-color: var(--accent, #58a6ff); }
      .ol-table-wrap { overflow-x: auto; }
      .ol-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .ol-table th, .ol-table td { border: 1px solid var(--border-soft, #1d2635); padding: 7px 9px; text-align: left; vertical-align: top; }
      .ol-table th { background: var(--bg-elev, #131922); color: var(--text-muted, #8b9ab0); font-weight: 700; white-space: nowrap; }
      .ol-table tr:hover td { background: var(--bg-hover, #1e2736); }
      .ol-table tr.is-hi td { background: var(--accent-bg, rgba(88,166,255,0.14)); }
      .ol-code {
        font-family: var(--font-mono, monospace);
        font-size: 11.3px;
        padding: 1px 5px;
        border-radius: 4px;
        background: var(--bg-code, #0b0f14);
        border: 1px solid var(--border-soft, #1d2635);
        color: var(--ev-b, #58a6ff);
      }
      .ol-badge {
        display: inline-block;
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        font-weight: 700;
        padding: 1px 7px;
        border-radius: 999px;
        border: 1px solid var(--border, #263142);
      }
      .ol-badge.vllm { color: var(--ev-b, #58a6ff); border-color: var(--ev-b, #58a6ff); background: var(--ev-b-bg, rgba(88,166,255,0.14)); }
      .ol-badge.sgl { color: var(--ev-a, #3fb950); border-color: var(--ev-a, #3fb950); background: var(--ev-a-bg, rgba(63,185,80,0.14)); }
      .ol-badge.both { color: var(--ev-c, #bc8cff); border-color: var(--ev-c, #bc8cff); background: var(--ev-c-bg, rgba(188,140,255,0.14)); }
      .ol-badge.warn { color: var(--danger, #f85149); border-color: var(--danger, #f85149); background: rgba(248,81,73,0.14); }
      .ol-step-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(122px, 1fr)); gap: 6px; margin-top: 10px; }
      .ol-step-pill {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 7px;
        padding: 6px 8px;
        text-align: left;
        cursor: pointer;
        font-size: 11.4px;
        line-height: 1.35;
      }
      .ol-step-pill strong { display: block; font-family: var(--font-mono, monospace); font-size: 11px; color: var(--accent, #58a6ff); }
      .ol-step-pill.active { background: var(--accent-bg, rgba(88,166,255,0.14)); border-color: var(--accent, #58a6ff); color: var(--text, #e6edf3); }
      .ol-whatif-card {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        border-radius: 9px;
        padding: 11px 13px;
        cursor: pointer;
        transition: border-color 0.14s ease, background 0.14s ease;
      }
      .ol-whatif-card:hover { border-color: var(--accent, #58a6ff); }
      .ol-whatif-card.active { border-color: var(--ev-d, #d29922); background: var(--ev-d-bg, rgba(210,153,34,0.14)); }
      .ol-chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12.2px; color: var(--text, #e6edf3); cursor: pointer; }
      .ol-chk input { accent-color: var(--accent, #58a6ff); cursor: pointer; }
      @media (max-width: 900px) {
        .ol-grid-2, .ol-grid-3, .ol-grid-4 { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  function makeChapterOpener(data, helpers) {
    const chapters = (data && data.chapters) || [];
    const byId = new Map(chapters.map((c) => [c.id, c]));
    return {
      resolve(cid) {
        if (!cid) return null;
        if (byId.has(cid)) return cid;
        const clean = String(cid).replace(/\.md$/, "");
        if (byId.has(clean)) return clean;
        const pref = clean.split("_")[0];
        const found = chapters.find((c) => c.id.startsWith(pref + "_") || c.filename === cid);
        return found ? found.id : clean;
      },
      label(cid) {
        const id = this.resolve(cid);
        const ch = byId.get(id);
        return ch ? ch.label : String(cid || "").replace(/\.md$/, "");
      },
      open(cid) {
        const id = this.resolve(cid);
        if (id && helpers && typeof helpers.openChapter === "function") {
          helpers.openChapter(id);
        }
      },
      renderButtons(cids) {
        const list = (Array.isArray(cids) ? cids : [cids]).filter(Boolean);
        return list
          .map((c) => `<button type="button" class="ol-ch-link" data-ol-ch="${esc(c)}">↗ ${esc(this.label(c))}</button>`)
          .join("");
      },
      bind(root) {
        root.querySelectorAll("[data-ol-ch]").forEach((btn) => {
          btn.addEventListener("click", () => this.open(btn.dataset.olCh));
        });
      },
    };
  }

  // =========================================================================
  // LAB 1: topology — 全模态 SPG 拓扑解剖器
  // =========================================================================
  function renderTopologyLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const MODELS = {
      qwen3_omni: {
        name: "Qwen3-Omni (30B-A3B)",
        summary: "全模态音视频理解 + 文本/语音双流输出，呈现典型的三阶段异构流水线（Thinker + Talker/MTP + Code2Wav）。",
        chapters: ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理"],
        views: {
          vllm: {
            headline: "vLLM-Omni · 3×GPU StagePool 异步分块拓扑（1×Thinker + 2×Talker/Code2Wav）",
            metrics: "3×GPU c=64: 11.7 req/s (5.42×) · TTFP 632 ms · RTF 0.47 | 注意 Table 7 3×H100 C=32 瓶颈回迁至 Thinker",
            stages: [
              { id: "s0", x: 20, y: 90, w: 206, h: 112, tone: "b", title: "Stage 0 · Thinker", sub: "30B-A3B MoE · GPU 0", proc: "Stage0 EngineCore (MRv2)", gpu: "GPU 0 (1× Replica)", sched: "OmniARScheduler + Prefix Cache", sync: "Bufferable Stream (逐 step)", bottle: "Prefill Compute / C=32 准入瓶颈", detail: "唯一开 <code>enable_prefix_caching</code> 的阶段；外层 <code>CUDAGraphWrapper</code>；Chunk 0 后每步发单行 <code>O(1) embed.decode</code>；支持纯文本 Shortcut 直出。" },
              { id: "s1", x: 382, y: 36, w: 236, h: 92, tone: "c", title: "Stage 1 · Talker R0/R1", sub: "3B-A0.3B + 5L MTP · GPU 1/2", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2", sched: "OmniARScheduler (recompute=fail)", sync: "Async Chunk (4→25f + 25ctx)", bottle: "原步间 2.8ms → AsyncOut 41µs", detail: "外层 CUDA Graph + 内层 5L Predictor <code>torch.compile(epilogue_fusion=False)</code>；依赖 <code>reserved_blocks</code> 防抢占崩溃；<code>OmniAsyncOutput</code> 异步 D2H。" },
              { id: "s2", x: 774, y: 90, w: 206, h: 112, tone: "a", title: "Stage 2 · Code2Wav R0/R1", sub: "200M ConvNet · GPU 1/2 共置", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2 (VRAM 0.06)", sched: "OmniGenerationScheduler", sync: "流式波形输出 (24 kHz PCM)", bottle: "Compute-bound (与 LLM 互补)", detail: "自定义 <code>CUDAGraphDecoderWrapper</code> 形状桶 + <code>precompute_snake_caches()</code>；按 <code>_code2wav_secondary_limit</code> 与 Talker 动态分流。" },
              { id: "s1b", x: 382, y: 174, w: 236, h: 86, tone: "n", title: "Orchestrator (PR #8675)", sub: "事件驱动控制面 · 亲和路由", proc: "AsyncOmniEngine Process", gpu: "CPU Control Plane", sched: "modality-set completion", sync: "_prewarm_async_chunk_stages", bottle: "零数据面大张量接触", detail: "负责请求预热占位（<code>WAITING_FOR_CHUNK</code>）、粘性亲和路由、纯文本 Shortcut 与 <code>EngineDeadError</code> 单副本驱逐。" },
            ],
            edges: [
              { id: "e01", x1: 226, y1: 132, x2: 382, y2: 86, px: 304, py: 58, pw: 136, label: "D2H2D SHM · O(1)", tier: "SharedMemoryConnector (D2H2D)", sync: "Bufferable Stream (per-step)", detail: "vLLM-Omni 通过 <code>OmniRunnerDataPlane</code> (key=<code>req_stage_chunk</code>) 经 Host 内存中转发送单行 <code>embed.decode</code>；直连 D2D 在路线图。" },
              { id: "e12", x1: 618, y1: 86, x2: 774, y2: 132, px: 696, py: 58, pw: 136, label: "4→25 帧 + 25Ctx", tier: "SharedMemoryConnector (D2H2D)", sync: "Bufferable Stream (chunked)", detail: "Talker 按首块 4 帧（或 <code>codec_chunk_ramp</code>）、稳态 25 帧携带 25 帧左上下文传给同卡 Code2Wav。" },
            ],
          },
          sglang: {
            headline: "SGLang-Omni · SPG 反馈融合 + 进程分组 + 4 层零拷贝拓扑",
            metrics: "1×H200 默认单实例 c=16 (256 子集): 14.4 req/s (1.32× 最快竞品) · p95 TTFA 0.41 s",
            stages: [
              { id: "s0", x: 20, y: 90, w: 206, h: 112, tone: "b", title: "Stage · thinker", sub: "30B-A3B MoE · GPU 0", proc: "process: thinker (r=1)", gpu: "GPU 0", sched: "OmniScheduler (RadixCache)", sync: "Bufferable Stream", bottle: "Prefill / 长上下文 KV", detail: "<code>ThinkerModelRunner</code> 注入音视频与 deepstack 嵌入；禁用上游 <code>event_loop_overlap</code> 以严格对齐 chunk 边界。" },
              { id: "s1", x: 382, y: 36, w: 236, h: 96, tone: "a", title: "Stage · talker_ar (融合!)", sub: "Talker + MTP 单 Stage 闭环", proc: "process: talker_group (r=1..2)", gpu: "GPU 0 (单卡) / GPU 1-2", sched: "OmniScheduler + FeedbackAR", sync: "Per-step Feedback 内聚融合", bottle: "消除 Talker↔MTP 跨进程税", detail: "SPG 核心原则：把逐拍强反馈的 Talker 与 Code Predictor 通过 <code>FeedbackStrategy</code> 融合进单 Stage，杜绝「架构直译」带来的高频 IPC。" },
              { id: "s2", x: 774, y: 90, w: 206, h: 112, tone: "c", title: "Stage · code2wav", sub: "200M · priority CUDA stream", proc: "同进程共享 Context (独立 Sched)", gpu: "与 Talker 同卡共享", sched: "Code2WavScheduler (3 消息状态机)", sync: "new_request / stream_chunk / done", bottle: "低占空比 · 优先级流防抢占", detail: "单卡部署时通过 SPG Process Grouping 与 <code>talker_ar</code> 共享 CUDA Context 但保留独立 Scheduler，在 priority CUDA stream 避免时间片抖动。" },
              { id: "s1b", x: 382, y: 174, w: 236, h: 86, tone: "d", title: "Coordinator + Stage IO 壳", sub: "固定 β_a · 1 GiB 整流驱逐", proc: "Main Coordinator Process", gpu: "CPU Control Plane", sched: "AggregatedInput + lane_tails", sync: "ZMQ PUSH/PULL + PUB/SUB Abort", bottle: "无单进程故障隔离 (全管线 fail-fast)", detail: "准入期固化请求副本绑定 <code>β_a</code> 与 <code>generation</code>；<code>StreamQueue</code> 永不丢块，超 1 GiB 整条驱逐最久空闲流返回 HTTP 503。" },
            ],
            edges: [
              { id: "e01", x1: 226, y1: 132, x2: 382, y2: 86, px: 304, py: 58, pw: 136, label: "Tier 2/3 CUDA IPC", tier: "Direct / 64KiB Pooled CudaIpcRelay", sync: "Bufferable Stream (零拷贝)", detail: "同卡跨进程走 Direct CUDA IPC；跨卡 P2P 走 64 KiB 连续槽 <code>CudaIpcRelay</code> + 目标卡导入 Event + <code>stranded_slots</code> 防 GPU UAF。" },
              { id: "e12", x1: 618, y1: 86, x2: 774, y2: 132, px: 696, py: 58, pw: 136, label: "Tier 1 LOCAL_OBJ", tier: "LocalStageDispatcher (Python Ref)", sync: "零序列化 · 无 ZMQ · 无 ACK", detail: "同进程 Process Grouping 下直接传递只读 Python 对象引用，彻底消灭数据面拷贝与同步开销。" },
            ],
          },
        },
      },
      fish_s2: {
        name: "Fish Audio S2 Pro (Dual AR ~5B)",
        summary: "纯 TTS Dual AR 经典范本：Slow AR (Qwen3-4B 36L) 沿时间轴推进，Fast AR (4L ~400M) 帧内嵌套 9 步补全 10 层 RVQ 码本。",
        chapters: ["01_全模态模型解剖与计算特征", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"],
        views: {
          sglang: {
            headline: "SGLang-Omni · PR #153 统一单 CUDA Graph（Slow + Sampling + Fast 9 步）",
            metrics: "1×H200 c=16: 7.04 req/s (2.74× 最快竞品) · p95 TTFA 1.28 s (竞品 5.51 s) · Backbone 55.6→88→126 tok/s",
            stages: [
              { id: "s0", x: 20, y: 76, w: 236, h: 132, tone: "a", title: "Unified Dual-AR Stage", sub: "Slow AR (36L) + Fast AR (4L×9)", proc: "Single FeedbackAR Process", gpu: "1×H200 (单 CUDA Graph)", sched: "OmniScheduler (Paged + Static KV)", sync: "单 decode 循环串行嵌套", bottle: "原图外 Fast AR 9 步 μs 发射税", detail: "Deferred Capture + Pre-allocated Persistent Buffers + Greedy <code>argmax</code> 把 Slow + Sampling + Fast 9 步融进<b>单个 CUDA Graph</b>（共享 <code>global_graph_memory_pool</code>）；Fast AR Static KV 恒长 11 每帧 <code>.zero_()</code>。" },
              { id: "s1", x: 406, y: 76, w: 196, h: 132, tone: "c", title: "MCF 特征融合", sub: "11 向量逐元素相加", proc: "同 Stage 图内融合", gpu: "同卡零拷贝", sched: "In-graph Tensor Op", sync: "逐帧就地回写", bottle: "Zero-overhead", detail: "将 10 层 codebook embedding + Slow AR semantic embedding 共 11 向量逐元素相加作为 t+1 步输入，无需额外进程边界。" },
              { id: "s2", x: 752, y: 76, w: 228, h: 132, tone: "b", title: "EVA-GAN Vocoder", sub: "Causal ConvNet (~48 ms/帧)", proc: "同进程 / 独立 Vocoder", gpu: "同卡 GPU", sched: "Code2WavScheduler", sync: "流式音频块", bottle: "计算平稳，与 AR 互补", detail: "流式解码 10 层 RVQ 码本为高质量 PCM 波形；在 1×H200 18 模型套件中实现 <b>2.74×</b> 吞吐领先与 <b>4.3×</b> 更低 p95 TTFA。" },
            ],
            edges: [
              { id: "e01", x1: 256, y1: 142, x2: 406, y2: 142, px: 331, py: 112, pw: 134, label: "图内 Persistent Buf", tier: "GPU 固定虚拟地址就地读写", sync: "单 Graph 零 CPU 中断", detail: "通过 <code>_vq_codes / _output_codes / _semantic_bias</code> 固定地址保持 CUDA Graph 指针稳定性。" },
              { id: "e12", x1: 602, y1: 142, x2: 752, y2: 142, px: 677, py: 112, pw: 134, label: "Tier 1/2 零拷贝", tier: "LOCAL_OBJECT / Direct IPC", sync: "Bufferable Stream", detail: "逐帧产出离散码本直交 EVA-GAN 声码器流式吐出 PCM。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Stage Graph AR + Generation 解耦视角",
            metrics: "AR Stage 承载 Slow+Fast 解码，Generation Stage 承载 Vocoder，经 OmniConnector (SHM) 异步分块连接",
            stages: [
              { id: "s0", x: 40, y: 76, w: 330, h: 132, tone: "b", title: "Stage 0 · AR Worker (MRv2)", sub: "Slow AR + Fast Decoder + AsyncOutput", proc: "StagePool Replica", gpu: "1×GPU", sched: "OmniARScheduler", sync: "Async Chunk", bottle: "D2H2D 跨阶段边界开销", detail: "MRv2 承载设备端状态与异步 D2H 输出；与 SGLang-Omni 的核心差异在于缺乏 Slow+Fast 9 步单图深度融合与零拷贝 IPC。" },
              { id: "s2", x: 630, y: 76, w: 330, h: 132, tone: "a", title: "Stage 1 · Generation Worker", sub: "Causal Vocoder 波形重建", proc: "StagePool Replica", gpu: "同卡 / 异卡", sched: "OmniGenerationScheduler", sync: "流式 PCM 输出", bottle: "受限于单卡/跨卡 SHM", detail: "通过 <code>OmniGenerationScheduler</code> 批量 pad 解码声学码本。" },
            ],
            edges: [
              { id: "e01", x1: 370, y1: 142, x2: 630, y2: 142, px: 500, py: 112, pw: 170, label: "SharedMemoryConnector", tier: "OmniConnector (D2H2D)", sync: "Async Chunk", detail: "经由 Host SHM 中转码本块并支持 <code>OmniRunnerDataPlane</code> 异步读写。" },
            ],
          },
        },
      },
      qwen3_tts: {
        name: "Qwen3-TTS 1.7B",
        summary: "小参数强 Host-dispatch-bound 标杆模型（c=16 下每步发射 155 kernel，GPU 仅 27% 忙碌），是验证“融合 vs 分离”与“同卡 MPS 多副本”的最佳试金石。",
        chapters: ["04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理"],
        views: {
          sglang: {
            headline: "SGLang-Omni · 1×H200 同卡 3 副本 CUDA MPS + CUDA IPC 权重共享",
            metrics: "单实例 c=16: 25.3–28.1 req/s (TTFA 30–70 ms) | 3 副本 c=96 流式吞吐达单实例 1.60×",
            stages: [
              { id: "s0", x: 20, y: 38, w: 218, h: 214, tone: "b", title: "共享只读权重池 (1×)", sub: "CUDA IPC Leader Export", proc: "Leader 导出不可变权重显存", gpu: "GPU 0 (仅占 1 份权重显存)", sched: "spawn_waves 先启 Leader", sync: "只读别名零拷贝挂载", bottle: "要求 tp=pp=1 + 固定 max_total_tokens", detail: "<code>--weight-share on</code> 由 Leader 导出模型权重 CUDA IPC 句柄，3 个副本共享同一份显存；关停按 <code>shutdown_waves()</code> 严格先停 Follower 再停 Leader。" },
              { id: "s1", x: 384, y: 32, w: 236, h: 64, tone: "a", title: "Replica 0 (Talker+Vocoder)", sub: "私有 KV + CUDA Graph · MPS", proc: "Process r0 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 β_a 绑定", bottle: "单副本 27% → 3 副本填满 SM", detail: "单副本下 c=16 仅 27% GPU-busy（26.9ms 墙钟中仅 7.2ms GPU 忙）；MPS 并发核函数大幅压榨剩余 SM。" },
              { id: "s2", x: 384, y: 112, w: 236, h: 64, tone: "a", title: "Replica 1 (Talker+Vocoder)", sub: "私有 KV + CUDA Graph · MPS", proc: "Process r1 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 β_a 绑定", bottle: "消除 Python/CPU Dispatch 墙", detail: "独立 Python 解释器与发射线程并行向 CUDA MPS 队列提交核函数，绕过单进程 GIL/CPU 调度瓶颈。" },
              { id: "s3", x: 384, y: 192, w: 236, h: 64, tone: "a", title: "Replica 2 (Talker+Vocoder)", sub: "私有 KV + CUDA Graph · MPS", proc: "Process r2 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 β_a 绑定", bottle: "实测 c=96 达 1.60× 吞吐", detail: "3 副本配置在 1×H200 上把 Qwen3-TTS 1.7B 流式吞吐推升至单实例 <b>1.60×</b>（CosyVoice3 达 <b>2.05×</b>）。" },
              { id: "s4", x: 766, y: 80, w: 214, h: 128, tone: "c", title: "拓扑×优化耦合律", sub: "同进程 vs 独立进程 Vocoder", proc: "SPG 实证发现", gpu: "GPU 0", sched: "CUDA Graph 收益翻转", sync: "Bufferable Stream", bottle: "Host Launch 移出关键路径", detail: "同进程时 Vocoder 开 CUDA Graph 提吞吐 <b>+7.0%–9.7%</b>；将 Vocoder 迁至独立进程后，同样 CUDA Graph 收益变中性——证明底层优化与拓扑强耦合。" },
            ],
            edges: [
              { id: "e01", x1: 238, y1: 144, x2: 384, y2: 144, px: 311, py: 114, pw: 126, label: "IPC 权重别名", tier: "CUDA IPC Weight Share", sync: "启动期一次绑定", detail: "Follower 直接映射 Leader 只读权重显存，KV Cache / CUDA Graph / Sampler 保持副本私有。" },
              { id: "e14", x1: 620, y1: 144, x2: 766, y2: 144, px: 693, py: 114, pw: 126, label: "MPS 聚合吞吐", tier: "CUDA MPS Hardware Queue", sync: "多流并发发射", detail: "合并 3 个独立发射进程的 GPU 占空比，直击 Host-bound 小模型算力闲置。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · 1-GPU 融合全面击败 2-GPU 分离（Table 8 实证）",
            metrics: "H200 Seed-TTS EN C=64: 1-GPU 融合 612.1 vs 2-GPU 分离 234.6 audio s/s (2.61×) · TTFP 29.1 vs 121.3 ms",
            stages: [
              { id: "s0", x: 40, y: 74, w: 330, h: 136, tone: "a", title: "1-GPU 融合 Stage (MRv2 默认)", sub: "Talker + Vocoder 共置单卡", proc: "单卡 MRv2 (省 50% GPU!)", gpu: "1×H200", sched: "OmniARScheduler + AsyncChunk", sync: "同机零跨卡通信", bottle: "TTFP 29.1 ms · RTF 0.100", detail: "2026-10 Table 8 实证：Qwen3-TTS Custom 单卡融合不仅省一半 GPU，且在全并发下吞吐 <b>1.24×–2.61×</b> 完胜双卡分离（234.6 → 612.1 audio s/s）。" },
              { id: "s1", x: 630, y: 74, w: 330, h: 136, tone: "r", title: "反面教材：2-GPU 朴素分离", sub: "GPU 0 Talker + GPU 1 Vocoder", proc: "双卡双进程 D2H2D", gpu: "2×H200 (浪费 1 卡)", sched: "跨卡 SHM/RDMA 中转", sync: "每次小块跨卡 D2H2D 税", bottle: "TTFP 恶化 4.2× (121.3 ms)", detail: "证明绝不能盲目做「1 模块 = 1 卡」解耦：小模型高频传输在 D2H2D 路径下得不偿失。" },
            ],
            edges: [
              { id: "e01", x1: 370, y1: 142, x2: 630, y2: 142, px: 500, py: 112, pw: 158, label: "融合 2.61× 胜分离", tier: "同卡融合 vs 跨卡 D2H2D", sync: "Table 8 实证对照", detail: "同表 CosyVoice3 Packed Streaming 提 <b>16.0×</b>（4.9→78.4），Higgs Audio v3 MRv2 提 <b>10.7×</b>（29.1→311.0）。" },
            ],
          },
        },
      },
      hunyuan_img: {
        name: "HunyuanImage-3.0 (AR → DiT)",
        summary: "跨范式理解生成代表：AR Stage 产出语义上下文 Paged KV，经跨范式 KV Manager 直接落入 Diffusion Scheduler 托管的 Diffusion Paged KV。",
        chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "05_Diffusion_Runtime与Continuous_Batching", "07_Diffusion_Sequence_Parallel与异构硬件实现"],
        views: {
          vllm: {
            headline: "vLLM-Omni · 跨范式 AR → DiT Paged KV + TP4 mp 异步 D2H",
            metrics: "TP4 mp Async D2H: 768² QPS +1.95% (0.837→0.853) · 1024² +0.60% | 支持 AR-only / DiT-only / AR→DiT",
            stages: [
              { id: "s0", x: 20, y: 76, w: 224, h: 132, tone: "b", title: "Stage 0 · AR Stage", sub: "语义理解与条件编码", proc: "AR EngineCore (MRv2)", gpu: "AR GPU Pool", sched: "OmniARScheduler", sync: "One-shot Handoff", bottle: "Prefill Compute", detail: "完成图文理解后将上下文留存在 AR 块表，不退化为有损文本 prompt，保留完整多模态语义表征。" },
              { id: "s1", x: 392, y: 76, w: 226, h: 132, tone: "c", title: "Stage 1 · Diffusion Stage", sub: "DiT 去噪 + Diffusion Paged KV", proc: "DiffusionEngine + mp WorkerProc", gpu: "TP4 / SP GPU Pool", sched: "Request/StepScheduler (TORCH_SDPA)", sync: "DiffusionSchedulerOutput", bottle: "高分辨率 DiT 算力与显存", detail: "Scheduler 直接托管块表化的 <b>Diffusion Paged KV</b>，接收上游 KV 直落预留 blocks，避免黑盒连续内存转储。" },
              { id: "s2", x: 764, y: 76, w: 216, h: 132, tone: "a", title: "Async Diffusion Output", sub: "d2h_stream + AsyncOutputThread", proc: "mp Executor + ResultPumpThread", gpu: "独立 D2H 侧流 + /dev/shm", sched: "COMPUTE_DONE / OUTPUT_READY", sync: "两阶段异步解耦 (>=1 MB SHM)", bottle: "768² 小图 D2H 占比高 (+1.95%)", detail: "前向结束即发 <code>COMPUTE_DONE</code> 启动下个请求，侧流异步 <code>pin_memory</code> + <code>/dev/shm</code> 写回（注意 Step Mode 暂未启用该异步泵）。" },
            ],
            edges: [
              { id: "e01", x1: 244, y1: 142, x2: 392, y2: 142, px: 318, py: 112, pw: 132, label: "AR→DiT Paged KV", tier: "Omni KV Transfer Manager (D2H2D)", sync: "One-shot Block Extraction", detail: "按 AR 块表抽取 KV blocks 并以专用 KV Key 发布，目标端注入 <code>past_key_values</code> 直落 Paged Blocks。" },
              { id: "e12", x1: 618, y1: 142, x2: 764, y2: 142, px: 691, py: 112, pw: 128, label: "async_output_id", tier: "d2h_stream + /dev/shm", sync: "两阶段非阻塞交接", detail: "由 Executor 侧唯一 <code>ResultPumpThread</code> 解包兑现，普通关停宽限 15s、Ascend NPU 60s/80s。" },
            ],
          },
          sglang: {
            headline: "SGLang-Omni · UMMController 交替理解-生成视角（能力边界对照）",
            metrics: "SGLang-Omni 聚焦 AR/TTS/ASR/UMM 与全双工交互，不以大型多卡 DiT SP/MixFusion 为当前主赛道",
            stages: [
              { id: "s0", x: 40, y: 76, w: 330, h: 132, tone: "d", title: "UMMController (交替理解-生成)", sub: "orchestrator ↔ reasoner / generator", proc: "UMM Stage Scheduler", gpu: "CUDA GPU", sched: "UMMAdapter (4 回调)", sync: "并行多 phase · 按模型序暂存", bottle: "主动卸荷 shed() 返回 HTTP 503", detail: "SGLang-Omni 提供 <code>UMMController</code> 与 <code>http_routes</code> Unix Socket 零 import 托管能力，但大型 DiT 序列并行、MixFusion 与 Diffusion Paged KV 是 vLLM-Omni 的绝对主场。" },
              { id: "s1", x: 630, y: 76, w: 330, h: 132, tone: "b", title: "工程选型结论", sub: "大型图像/视频扩散首选 vLLM-Omni", proc: "79 条模型线 (含 38 条扩散)", gpu: "CUDA / Ascend / XPU / ROCm", sched: "Step CB + MixFusion + 4 模 SP", sync: "Diffusion Paged KV", bottle: "按延迟(SP+Cache) vs 吞吐(CB)权衡", detail: "参见第 12 章十维架构对决：高分辨率图像/视频生成、世界模型与国产 NPU 集群优先采用 vLLM-Omni。" },
            ],
            edges: [
              { id: "e01", x1: 370, y1: 142, x2: 630, y2: 142, px: 500, py: 112, pw: 140, label: "能力边界对照", tier: "架构分工而非替代", sync: "场景化选型", detail: "双框架在 Diffusion vs 全双工语音两条赛道形成清晰结构性互补。" },
            ],
          },
        },
      },
      minicpm_o: {
        name: "MiniCPM-o 4.5 (Native Full-Duplex)",
        summary: "原生全双工代表：单模型连续按 unit/frame 推进内部状态 s(t)→s(t+1)，抗附和（96%）与抗背景人声（84%）全场最强。",
        chapters: ["11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        views: {
          sglang: {
            headline: "SGLang-Omni · /v1/realtime → Interactive Graph → Persistent Session → SPG",
            metrics: "1×H200 离线克隆 14.3 req/s (6.41× 最快竞品) | Full-Duplex-Bench: 重叠 85.6% · 附和 96% · 8 并发会话",
            stages: [
              { id: "s0", x: 20, y: 76, w: 222, h: 132, tone: "b", title: "Interactive Graph (/v1/realtime)", sub: "单 Node 连续推进 s(t)→s(t+1)", proc: "Realtime WS Server", gpu: "CPU Orchestration", sched: "Data / Control / drop-oldest 边", sync: "1 s 自然输出块节拍", bottle: "误追赶 1 s 块会致语速畸变", detail: "输入音频单元可只更新隐状态而不吐语音；有界缓冲 + 追赶播放 + 超限跳帧保障新鲜度；可旁路外挂慢思考工具而不阻塞对话。" },
              { id: "s1", x: 394, y: 76, w: 222, h: 132, tone: "c", title: "Persistent Session", sub: "response_id 穿透取消 + 历史提交", proc: "SessionScheduler", gpu: "跨轮次状态机", sched: "单 Session 单游标串行", sync: "drop-oldest 进度回传", bottle: "截断文本 ≠ 回滚原生声学 KV", detail: "全链路绑定 <code>response_id</code> 丢弃在途块；明确区分文本对话历史裁剪与原生全双工 KV/声学状态。" },
              { id: "s2", x: 766, y: 76, w: 214, h: 132, tone: "a", title: "SPG Native Execution", sub: "1×H200 · 实时 SLA 8 并发", proc: "SPG Model Group", gpu: "1×H200 (late 率 ≤ 1%)", sched: "OmniScheduler", sync: "单 unit <= 1 s 截止期", bottle: "持续监听占算力 (停止 1.61 s)", detail: "Full-Duplex-Bench 实测：重叠恰当率 <b>85.6%</b>、附和继续 <b>96%</b>、背景人声继续 <b>84%</b>、UTMOS <b>4.17</b>。" },
            ],
            edges: [
              { id: "e01", x1: 242, y1: 142, x2: 394, y2: 142, px: 318, py: 112, pw: 136, label: "drop-oldest 反馈边", tier: "Non-blocking Bounded Edge", sync: "新覆盖旧防环路死锁", detail: "播放进度回传构成有环图，<code>drop-oldest</code> 语义确保永不反压阻塞音频生产者。" },
              { id: "e12", x1: 616, y1: 142, x2: 766, y2: 142, px: 691, py: 112, pw: 134, label: "cancel(resp_id)", tier: "ZMQ Control + Direct IPC", sync: "全链路穿透取消", detail: "打断信号直达执行与路由层，确保新回复不被旧在途块污染。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Session-Oriented Control + /v1/duplex (Experimental)",
            metrics: "2026-10 报告审计：V1 WER 1.6% vs 早期实验 MRv2 13% 停机失败致 WER 12.9%（2026-12 已全面迭代 MRv2）",
            stages: [
              { id: "s0", x: 40, y: 76, w: 330, h: 132, tone: "c", title: "Session-Oriented Control", sub: "open / update / signal / close", proc: "Orchestrator Extension", gpu: "硬并发上限准入", sched: "Epoch / Turn Fences", sync: "丢弃旧轮次迟到片段", bottle: "/v1/duplex 标注为 experimental", detail: "在同一 Orchestrator 上叠加 Session 控制层，显式分权 <code>Engine KV Pool</code> 与 <code>Typed Session-State Layer</code>。" },
              { id: "s1", x: 630, y: 76, w: 330, h: 132, tone: "d", title: "质量与版本演进警示", sub: "2026-10 commit ee8fdab1d 透明审计", proc: "V1 vs MRv2 回归监控", gpu: "H200 基准验证", sched: "停机检测回归门禁", sync: "音频终态判定", bottle: "升级版本务必跑 WER 回归", detail: "2026-10 报告曾透明披露 MiniCPM-o 4.5 在早期 MRv2 上有 13% 停机失败致 WER 飙至 12.9%（V1 为 1.6%）；2026-12 MRv2 已转正，上线仍须跑全量 WER 校验。" },
            ],
            edges: [
              { id: "e01", x1: 370, y1: 142, x2: 630, y2: 142, px: 500, py: 112, pw: 144, label: "Epoch Fence 隔离", tier: "Orchestrator Session State", sync: "单调轮次栅栏", detail: "通过 Epoch/Turn Fences 拦截并发双向 I/O 中旧轮次的迟到块。" },
            ],
          },
        },
      },
    };

    let curModel = "qwen3_omni";
    let curFw = "sglang";
    let selKey = null;

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 1 · 全模态 SPG 拓扑解剖器</h1>
            <p>对比 5 大旗舰全模态模型在 <b>vLLM-Omni</b> 与 <b>SGLang-Omni</b> 下的物理部署拓扑。点击任意 <b>Stage 节点</b>或<b>数据边</b>，透视进程划分、GPU 放置、调度器、同步粒度、瓶颈类型与通信层。</p>
          </div>
        </div>
        <div class="ol-card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin-bottom:12px">
            <div class="ol-chips" data-grp="model">
              ${Object.entries(MODELS).map(([k, v]) => `<button type="button" class="ol-btn${k === curModel ? " active" : ""}" data-val="${k}">${esc(v.name)}</button>`).join("")}
            </div>
            <div class="ol-chips" data-grp="fw">
              <button type="button" class="ol-btn" data-val="vllm">vLLM-Omni 拓扑视角</button>
              <button type="button" class="ol-btn active" data-val="sglang">SGLang-Omni SPG 视角</button>
              <button type="button" class="ol-btn" data-zoom="1">⤢ 放大拓扑图</button>
            </div>
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px" data-headline></div>
          <div class="ol-svg-box" data-svg></div>
          <div style="margin-top:12px" class="ol-insp" data-insp></div>
        </div>
      </div>
    `;

    const TONE_MAP = {
      a: { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", txt: "var(--ev-a)" },
      b: { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", txt: "var(--ev-b)" },
      c: { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", txt: "var(--ev-c)" },
      d: { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", txt: "var(--ev-d)" },
      r: { fill: "rgba(248,81,73,0.14)", stroke: "var(--danger)", txt: "var(--danger)" },
      n: { fill: "var(--bg-panel)", stroke: "var(--border)", txt: "var(--text)" },
    };

    function renderView() {
      const m = MODELS[curModel];
      const v = m.views[curFw];
      container.querySelector("[data-headline]").innerHTML =
        `<b style="color:var(--text)">${esc(v.headline)}</b><br/><span>${esc(m.summary)}</span> · <span style="font-family:var(--font-mono);color:var(--ev-a)">${esc(v.metrics)}</span>`;

      if (!selKey || (!v.stages.some((s) => s.id === selKey) && !v.edges.some((e) => e.id === selKey))) {
        selKey = v.stages[0].id;
      }

      const W = 1000, H = 282;
      let edgesSvg = "";
      v.edges.forEach((e) => {
        const px = e.px != null ? e.px : (e.x1 + e.x2) / 2;
        const py = e.py != null ? e.py : (e.y1 + e.y2) / 2 - 22;
        const pw = e.pw || 132;
        const sel = selKey === e.id;
        edgesSvg += `<g class="ol-svg-edge${sel ? " is-sel" : ""}" data-pick="${esc(e.id)}">
          <path d="M ${e.x1} ${e.y1} L ${e.x2} ${e.y2}" fill="none" stroke="${sel ? "var(--accent)" : "var(--ev-d)"}" stroke-width="${sel ? 2.6 : 1.8}" marker-end="url(#topo-arr)"/>
          <rect x="${px - pw / 2}" y="${py}" width="${pw}" height="20" rx="10" fill="var(--bg-panel)" stroke="${sel ? "var(--accent)" : "var(--ev-d)"}" stroke-width="1.1"/>
          <text x="${px}" y="${py + 13.5}" font-size="9.5" font-weight="700" fill="${sel ? "var(--accent)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">${esc(e.label)}</text>
        </g>`;
      });

      let stagesSvg = "";
      v.stages.forEach((st) => {
        const t = TONE_MAP[st.tone] || TONE_MAP.n;
        const sel = selKey === st.id;
        stagesSvg += `<g class="ol-svg-node${sel ? " is-sel" : ""}" data-pick="${esc(st.id)}" tabindex="0" role="button">
          <rect class="nbox" x="${st.x}" y="${st.y}" width="${st.w}" height="${st.h}" rx="9" fill="${t.fill}" stroke="${sel ? "var(--accent)" : t.stroke}" stroke-width="${sel ? 2.4 : 1.4}"/>
          <text x="${st.x + st.w / 2}" y="${st.y + 24}" font-size="11.6" font-weight="700" fill="var(--text)" text-anchor="middle" style="font-family:var(--font-sans)">${esc(st.title)}</text>
          <text x="${st.x + st.w / 2}" y="${st.y + 43}" font-size="9.8" fill="${t.txt}" text-anchor="middle" style="font-family:var(--font-mono)">${esc(st.sub)}</text>
          <text x="${st.x + st.w / 2}" y="${st.y + st.h - 12}" font-size="9.4" fill="var(--text-muted)" text-anchor="middle" style="font-family:var(--font-sans)">${esc(st.gpu)}</text>
        </g>`;
      });

      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(v.headline)}">
        <defs><marker id="topo-arr" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 1 1.4 L 8.8 5 L 1 8.6 z" fill="var(--ev-d)"/></marker></defs>
        <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="9" fill="var(--bg-code)" stroke="var(--border-soft)"/>
        ${stagesSvg}
        ${edgesSvg}
      </svg>`;

      const svgBox = container.querySelector("[data-svg]");
      svgBox.innerHTML = svgMarkup;
      svgBox.querySelectorAll("[data-pick]").forEach((g) => {
        g.addEventListener("click", () => {
          selKey = g.dataset.pick;
          renderView();
        });
      });

      // Inspector
      const st = v.stages.find((x) => x.id === selKey);
      const ed = v.edges.find((x) => x.id === selKey);
      const insp = container.querySelector("[data-insp]");
      if (st) {
        insp.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:8px">
            <div><span class="ol-badge ${curFw === "sglang" ? "sgl" : "vllm"}">STAGE</span> <strong style="font-size:14px;margin-left:6px">${esc(st.title)}</strong></div>
            <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ev-b)">${esc(st.proc)}</div>
          </div>
          <div class="ol-grid-4" style="margin-bottom:10px">
            <div class="ol-kpi"><div class="ol-kpi-lbl">物理放置 (GPU)</div><div class="ol-kpi-val" style="font-size:13px">${esc(st.gpu)}</div></div>
            <div class="ol-kpi"><div class="ol-kpi-lbl">调度器 / 引擎</div><div class="ol-kpi-val" style="font-size:12.5px">${esc(st.sched)}</div></div>
            <div class="ol-kpi"><div class="ol-kpi-lbl">同步粒度</div><div class="ol-kpi-val" style="font-size:12.5px">${esc(st.sync)}</div></div>
            <div class="ol-kpi"><div class="ol-kpi-lbl">主要瓶颈</div><div class="ol-kpi-val" style="font-size:12.5px;color:var(--ev-d)">${esc(st.bottle)}</div></div>
          </div>
          <div style="margin-bottom:8px">${st.detail}</div>
          <div>相关章节：${chNav.renderButtons(m.chapters)}</div>
        `;
      } else if (ed) {
        insp.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:8px">
            <div><span class="ol-badge warn">DATA EDGE</span> <strong style="font-size:14px;margin-left:6px">${esc(ed.label)}</strong></div>
            <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ev-d)">${esc(ed.tier)}</div>
          </div>
          <div style="margin-bottom:8px"><b>同步契约：</b><code>${esc(ed.sync)}</code> — ${ed.detail}</div>
          <div>相关章节：${chNav.renderButtons(m.chapters)}</div>
        `;
      }
      chNav.bind(insp);
    }

    container.querySelector('[data-grp="model"]').addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      curModel = btn.dataset.val;
      selKey = null;
      container.querySelectorAll('[data-grp="model"] .ol-btn').forEach((b) => b.classList.toggle("active", b === btn));
      renderView();
    });
    container.querySelector('[data-grp="fw"]').addEventListener("click", (e) => {
      const zoom = e.target.closest("[data-zoom]");
      if (zoom) {
        const svg = container.querySelector("[data-svg] svg");
        if (svg && helpers && typeof helpers.openLightbox === "function") {
          helpers.openLightbox(svg.outerHTML, `${MODELS[curModel].name} · ${curFw === "sglang" ? "SGLang-Omni" : "vLLM-Omni"} 拓扑`);
        }
        return;
      }
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      curFw = btn.dataset.val;
      selKey = null;
      container.querySelectorAll('[data-grp="fw"] [data-val]').forEach((b) => b.classList.toggle("active", b === btn));
      renderView();
    });

    renderView();
    return null;
  }

  // =========================================================================
  // LAB 2: vram — SPG 显存与 MPS 副本预算器
  // =========================================================================
  function renderVramLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const PRESETS = {
      qwen3_omni: { name: "Qwen3-Omni 30B-A3B", s0W: 60.0, s1W: 6.2, s2W: 0.4, kvPerReqMB: 220, graphGB: 3.4, s0CapQps: 11.2, s1CapQps: 5.8, busy: 68, mpsGain: [1, 1.24, 1.18, 1.05], multiStage: true },
      qwen3_tts: { name: "Qwen3-TTS 1.7B", s0W: 3.4, s1W: 0.4, s2W: 0.0, kvPerReqMB: 36, graphGB: 1.8, s0CapQps: 26.0, s1CapQps: 26.0, busy: 27, mpsGain: [1, 1.38, 1.60, 1.66], multiStage: false },
      cosyvoice3: { name: "CosyVoice3 0.5B", s0W: 1.4, s1W: 0.3, s2W: 0.0, kvPerReqMB: 24, graphGB: 1.2, s0CapQps: 13.4, s1CapQps: 13.4, busy: 22, mpsGain: [1, 1.62, 2.05, 2.18], multiStage: false },
      fish_s2: { name: "Fish Audio S2 Pro (~5B)", s0W: 10.2, s1W: 0.8, s2W: 0.0, kvPerReqMB: 85, graphGB: 2.6, s0CapQps: 7.04, s1CapQps: 7.04, busy: 46, mpsGain: [1, 1.28, 1.42, 1.45], multiStage: false },
      qwen_image: { name: "Qwen-Image (DiT)", s0W: 42.0, s1W: 0.0, s2W: 0.0, kvPerReqMB: 512, graphGB: 4.5, s0CapQps: 0.82, s1CapQps: 0.82, busy: 91, mpsGain: [1, 0.96, 0.88, 0.78], multiStage: false },
    };

    const GPUS = {
      h200: { name: "NVIDIA H200 (141 GB)", cap: 141 },
      h100: { name: "NVIDIA H100 (80 GB)", cap: 80 },
      a910b: { name: "Ascend 910B (64 GB)", cap: 64 },
    };

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 2 · SPG 显存与 MPS 副本预算器</h1>
            <p>量化计算多阶段全模态部署的显存拆分（共享权重 vs 副本私有 KV/CUDA Graph）、同卡 <code>CUDA MPS + IPC Weight Share</code> 收益，并实时检测 <b>Amdahl 阶段瓶颈迁移</b>（如 Qwen3-Omni 仅扩 Talker/Code2Wav 在 C=32 时打爆单卡 Thinker）。</p>
          </div>
        </div>
        <div class="ol-card ol-grid-2">
          <div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>目标模型</span></div>
              <select class="ol-select" data-in="model">
                ${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("")}
              </select>
            </div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>单卡加速器型号</span></div>
              <select class="ol-select" data-in="gpu">
                ${Object.entries(GPUS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("")}
              </select>
            </div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>上游 / 主干副本数 (Thinker / Backbone)</span><strong data-out="r0">1</strong></div>
              <input type="range" min="1" max="4" step="1" value="1" data-in="r0"/>
            </div>
          </div>
          <div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>下游 / 同卡副本数 (Talker+Vocoder 或同卡 MPS 副本)</span><strong data-out="r1">2</strong></div>
              <input type="range" min="1" max="4" step="1" value="2" data-in="r1"/>
            </div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>目标并发请求数 C</span><strong data-out="conc">32</strong></div>
              <input type="range" min="1" max="96" step="1" value="32" data-in="conc"/>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px">
              <label class="ol-chk"><input type="checkbox" data-chk="mps" checked/><span>CUDA MPS + IPC 权重共享</span></label>
              <label class="ol-chk"><input type="checkbox" data-chk="offload"/><span>Stage Offload / Level-1 Sleep</span></label>
            </div>
          </div>
        </div>
        <div class="ol-grid-4" data-kpis></div>
        <div class="ol-card">
          <h3>显存预算拆解与 Amdahl 阶段吞吐平衡诊断</h3>
          <div class="ol-svg-box" data-svg></div>
          <div style="margin-top:12px" class="ol-insp" data-diag></div>
        </div>
      </div>
    `;

    const st = { model: "qwen3_omni", gpu: "h200", r0: 1, r1: 2, conc: 32, mps: true, offload: false };

    function update() {
      const p = PRESETS[st.model];
      const g = GPUS[st.gpu];
      container.querySelector('[data-out="r0"]').textContent = `${st.r0}×`;
      container.querySelector('[data-out="r1"]').textContent = `${st.r1}×`;
      container.querySelector('[data-out="conc"]').textContent = `C=${st.conc}`;

      const kvTotalGB = (st.conc * p.kvPerReqMB) / 1024;
      let peakGpuGB = 0;
      let weightGB = 0;
      let savedGB = 0;
      let privGB = 0;
      let bottleneckMsg = "";
      let isDanger = false;

      if (p.multiStage) {
        // Multi-stage Qwen3-Omni: GPU0 holds Thinker (r0), GPUs 1..r1 hold Talker+Code2Wav
        const s0PerGpu = p.s0W + (kvTotalGB * 0.72) / st.r0 + p.graphGB;
        const s1PerGpu = p.s1W + p.s2W + (kvTotalGB * 0.28) / st.r1 + p.graphGB * 0.65;
        weightGB = st.offload ? Math.max(p.s0W, p.s1W + p.s2W) : p.s0W + p.s1W + p.s2W;
        privGB = kvTotalGB + p.graphGB * (st.r0 + st.r1 * 0.65);
        peakGpuGB = Math.max(s0PerGpu, s1PerGpu);
        const s0Eff = p.s0CapQps * st.r0;
        const s1Eff = p.s1CapQps * st.r1;
        const sysQps = Math.min(s0Eff, s1Eff);
        if (s1Eff > s0Eff && st.conc >= 24) {
          isDanger = true;
          bottleneckMsg = `<b>⚠ Amdahl 瓶颈回迁警报：</b>下游 Talker/Code2Wav 扩容至 ${st.r1}×（上限 ~${s1Eff.toFixed(1)} req/s）已超过单卡 Thinker（~${s0Eff.toFixed(1)} req/s）！正如 vLLM-Omni Table 7 实测（3×H100 1×Thinker + 2×Talker/Code2Wav 在 C=32 时 RTF 反由 0.630 恶化至 0.732），高并发下须同步按比例扩容 Thinker。`;
        } else if (s0Eff > s1Eff) {
          bottleneckMsg = `<b>下游合成受限：</b>当前 Talker/Code2Wav（~${s1Eff.toFixed(1)} req/s）仍是主瓶颈（音频 token 3.6× 膨胀），增加下游副本可线性拉升吞吐至 ~${s0Eff.toFixed(1)} req/s。`;
        } else {
          bottleneckMsg = `<b>阶段配比均衡：</b>上游 Thinker (~${s0Eff.toFixed(1)} req/s) 与下游 Talker/Code2Wav (~${s1Eff.toFixed(1)} req/s) 吞吐匹配良好，系统稳态上限约 <b>${sysQps.toFixed(1)} req/s</b>。`;
        }
      } else {
        // Same-GPU replication mode (e.g., Qwen3-TTS / CosyVoice3 / Fish S2 / Qwen-Image)
        const r = st.r1;
        const baseW = p.s0W + p.s1W;
        weightGB = st.mps ? baseW : baseW * r;
        savedGB = st.mps ? baseW * (r - 1) : 0;
        privGB = kvTotalGB + p.graphGB * r;
        peakGpuGB = (st.offload ? weightGB * 0.55 : weightGB) + privGB;
        const gain = r === 1 ? 1.0 : st.mps ? p.mpsGain[r - 1] : Math.max(0.75, 1 + (p.mpsGain[r - 1] - 1) * 0.42);
        if (p.busy >= 85 && r > 1) {
          isDanger = true;
          bottleneckMsg = `<b>⚠ Device-bound 过度复制警告：</b>${p.name} 单实例已达 ${p.busy}% GPU-busy，同卡堆叠 ${r} 个 MPS 副本导致 SM 与显存争抢（吞吐预估 <b>${gain.toFixed(2)}×</b>）；请改用跨卡复制、Step CB 或 MixFusion！`;
        } else if (p.busy <= 35 && r >= 2) {
          bottleneckMsg = `<b>✓ Host-bound 甜点命中：</b>${p.name} 单实例仅 <b>${p.busy}% GPU-busy</b>，同卡 ${r} 副本 ${st.mps ? "MPS + IPC 权重共享" : "独立进程"} 预估吞吐提升至 <b>${gain.toFixed(2)}×</b>${st.mps ? `，并省下 ${savedGB.toFixed(1)} GB 重复权重显存` : ""}（记得满足 <code>tp=pp=1</code> 与固定 <code>max_total_tokens</code>）。`;
        } else {
          bottleneckMsg = `<b>稳态评估：</b>同卡 ${r} 副本预估吞吐 <b>${gain.toFixed(2)}×</b>，单卡峰值显存 <b>${peakGpuGB.toFixed(1)} GB</b>（${g.name}）。`;
        }
      }

      const oom = peakGpuGB > g.cap;
      if (oom) isDanger = true;

      container.querySelector("[data-kpis]").innerHTML = `
        <div class="ol-kpi"><div class="ol-kpi-lbl">单卡峰值显存估算</div><div class="ol-kpi-val" style="color:${oom ? "var(--danger)" : "var(--accent)"}">${peakGpuGB.toFixed(1)} GB</div><div class="ol-kpi-sub">${oom ? `超出 ${g.name}!` : `余量 ${(g.cap - peakGpuGB).toFixed(1)} GB`}</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">KV / Chunk 缓存占用</div><div class="ol-kpi-val">${kvTotalGB.toFixed(2)} GB</div><div class="ol-kpi-sub">C=${st.conc} × ${p.kvPerReqMB} MB/req</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">IPC 权重共享节省</div><div class="ol-kpi-val" style="color:var(--ok)">${savedGB.toFixed(1)} GB</div><div class="ol-kpi-sub">${st.mps ? "Leader 导出只读别名" : "未启用权重共享"}</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">单实例 GPU-Busy</div><div class="ol-kpi-val">${p.busy}%</div><div class="ol-kpi-sub">${p.busy < 40 ? "Host-dispatch-bound" : p.busy > 80 ? "Device-compute-bound" : "混合瓶颈"}</div></div>
      `;

      // SVG chart: Left VRAM stack, Right Stage Balance / MPS Gain
      const W = 880, H = 178;
      const vMaxW = 360;
      const wFill = Math.min(vMaxW, (Math.min(peakGpuGB, g.cap) / g.cap) * vMaxW);
      const wtRatio = peakGpuGB > 0 ? Math.min(1, (p.multiStage ? p.s0W : weightGB) / peakGpuGB) : 0.6;
      const wtPx = wFill * wtRatio;
      const kvPx = Math.max(0, wFill - wtPx);

      let rightSvg = "";
      if (p.multiStage) {
        const s0Eff = p.s0CapQps * st.r0, s1Eff = p.s1CapQps * st.r1;
        const maxQ = Math.max(s0Eff, s1Eff, 1);
        const b0 = (s0Eff / maxQ) * 206, b1 = (s1Eff / maxQ) * 206;
        rightSvg = `
          <text x="458" y="28" font-size="11.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">Amdahl 阶段吞吐上限对照</text>
          <text x="458" y="62" font-size="10.5" fill="var(--text-muted)" style="font-family:var(--font-mono)">Thinker (${st.r0}×)</text>
          <rect x="568" y="48" width="${b0.toFixed(1)}" height="22" rx="5" fill="${s0Eff < s1Eff ? "var(--danger)" : "var(--ev-b)"}"/>
          <text x="${(576 + b0).toFixed(1)}" y="63" font-size="10.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-mono)">${s0Eff.toFixed(1)} req/s</text>
          <text x="458" y="106" font-size="10.5" fill="var(--text-muted)" style="font-family:var(--font-mono)">Talker/Wav (${st.r1}×)</text>
          <rect x="568" y="92" width="${b1.toFixed(1)}" height="22" rx="5" fill="${s1Eff < s0Eff ? "var(--ev-d)" : "var(--ev-a)"}"/>
          <text x="${(576 + b1).toFixed(1)}" y="107" font-size="10.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-mono)">${s1Eff.toFixed(1)} req/s</text>
          <text x="458" y="148" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-sans)">系统净吞吐受限于 min(Thinker, Talker) = ${Math.min(s0Eff, s1Eff).toFixed(1)} req/s</text>
        `;
      } else {
        rightSvg = `<text x="458" y="28" font-size="11.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">同卡 1→4 副本吞吐曲线（${st.mps ? "MPS+IPC ON" : "MPS OFF"}）</text>`;
        [1, 2, 3, 4].forEach((r, idx) => {
          const gVal = r === 1 ? 1.0 : st.mps ? p.mpsGain[idx] : Math.max(0.75, 1 + (p.mpsGain[idx] - 1) * 0.42);
          const x = 472 + idx * 96;
          const bh = Math.min(96, (gVal / 2.3) * 96);
          const sel = r === st.r1;
          rightSvg += `<rect x="${x}" y="${144 - bh}" width="54" height="${bh.toFixed(1)}" rx="5" fill="${sel ? "var(--ev-a)" : "var(--ev-b-bg)"}" stroke="${sel ? "var(--ev-a)" : "var(--ev-b)"}" stroke-width="${sel ? 2 : 1}"/>`;
          rightSvg += `<text x="${x + 27}" y="${138 - bh}" font-size="10.2" font-weight="700" fill="${sel ? "var(--ev-a)" : "var(--text-muted)"}" text-anchor="middle" style="font-family:var(--font-mono)">${gVal.toFixed(2)}×</text>`;
          rightSvg += `<text x="${x + 27}" y="160" font-size="10" fill="var(--text-muted)" text-anchor="middle" style="font-family:var(--font-mono)">r=${r}</text>`;
        });
      }

      container.querySelector("[data-svg]").innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="SPG 显存与吞吐预算图">
          <text x="16" y="28" font-size="11.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">单卡 HBM 水位（${esc(g.name)}）</text>
          <rect x="16" y="46" width="${vMaxW}" height="34" rx="7" fill="var(--bg-panel)" stroke="${oom ? "var(--danger)" : "var(--border)"}" stroke-width="1.4"/>
          <rect x="16" y="46" width="${wtPx.toFixed(1)}" height="34" rx="6" fill="var(--ev-b)" opacity="0.86"/>
          <rect x="${(16 + wtPx).toFixed(1)}" y="46" width="${kvPx.toFixed(1)}" height="34" rx="4" fill="var(--ev-c)" opacity="0.86"/>
          <text x="16" y="102" font-size="10.2" fill="var(--ev-b)" style="font-family:var(--font-mono)">■ 权重显存 (${(p.multiStage ? p.s0W : weightGB).toFixed(1)} GB)</text>
          <text x="200" y="102" font-size="10.2" fill="var(--ev-c)" style="font-family:var(--font-mono)">■ KV + CUDA Graph (${(peakGpuGB - (p.multiStage ? p.s0W : weightGB)).toFixed(1)} GB)</text>
          <text x="16" y="132" font-size="10.5" font-weight="700" fill="${oom ? "var(--danger)" : "var(--ok)"}" style="font-family:var(--font-mono)">${oom ? "✕ OOM 风险：请减少副本 / 开权重共享 / 启用 Stage Offload" : `✓ 安全运行（利用率 ${((peakGpuGB / g.cap) * 100).toFixed(1)}%）`}</text>
          <line x1="436" y1="16" x2="436" y2="164" stroke="var(--border-soft)" stroke-dasharray="4 3"/>
          ${rightSvg}
        </svg>
      `;

      const diag = container.querySelector("[data-diag]");
      diag.className = `ol-insp ${isDanger ? "danger" : "ok"}`;
      diag.innerHTML = `${bottleneckMsg}<div style="margin-top:8px">延伸精读：${chNav.renderButtons(["08_SPG拓扑理论与部署决策第一性原理", "04_Qwen3-Omni多阶段推理六层优化复盘"])}</div>`;
      chNav.bind(diag);
    }

    container.querySelectorAll("[data-in]").forEach((el) => {
      el.addEventListener("input", () => { st[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; update(); });
      el.addEventListener("change", () => { st[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; update(); });
    });
    container.querySelectorAll("[data-chk]").forEach((el) => {
      el.addEventListener("change", () => { st[el.dataset.chk] = el.checked; update(); });
    });
    update();
    return null;
  }

  // =========================================================================
  // LAB 3: pipeline — Async Chunk 流水线仿真器
  // =========================================================================
  function renderPipelineLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    // Exact 60 verified points from 2026-07 Qwen3-Omni blog Table A
    const TABLE_A = [
      { id: 0, label: "L1 · Batch 基线", m: { 1: [0.29, 3456, 0.82], 16: [0.55, 6377, 0.93], 32: [1.09, 5824, 0.99], 64: [2.16, 5884, 1.15] } },
      { id: 1, label: "L2 · + CUDA Graph", m: { 1: [1.34, 745, 0.19], 16: [2.74, 1624, 0.27], 32: [5.72, 1932, 0.38], 64: [8.60, 2790, 0.59] } },
      { id: 2, label: "L3 · + Async Chunk", m: { 1: [1.67, 129, 0.16], 16: [3.01, 315, 0.29], 32: [5.69, 425, 0.39], 64: [9.30, 655, 0.63] } },
      { id: 3, label: "L4 · + Async Output", m: { 1: [1.91, 121, 0.14], 16: [3.49, 279, 0.23], 32: [6.55, 433, 0.31], 64: [11.3, 631, 0.47] } },
      { id: 4, label: "L5 · + 2× Replicas", m: { 1: [1.90, 129, 0.13], 16: [3.60, 280, 0.23], 32: [6.77, 409, 0.31], 64: [11.7, 632, 0.47] } },
    ];

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 3 · Async Chunk 流水线仿真器（Qwen3-Omni 三阶段）</h1>
            <p>调节 <code>initial_codec_chunk_frames</code>、<code>codec_chunk_frames</code>、<code>CUDA Graph</code>、<code>Async Output</code>（步间气泡 <b>2.8 ms → 41 µs</b>）与副本配置，直观观察 Thinker → Talker → Code2Wav 首包音频延迟（TTFP）与实测 6 层阶梯。</p>
          </div>
        </div>
        <div class="ol-card">
          <div class="ol-chips" data-presets style="margin-bottom:12px">
            <span style="font-size:12px;color:var(--text-muted);align-self:center">快速切换官方优化阶梯：</span>
            ${TABLE_A.map((r, i) => `<button type="button" class="ol-btn${i === 4 ? " active" : ""}" data-preset="${i}">${esc(r.label)}</button>`).join("")}
          </div>
          <div class="ol-grid-3">
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>首块帧数 initial_codec_chunk_frames</span><strong data-out="initF">4 帧</strong></div>
              <input type="range" min="1" max="16" step="1" value="4" data-in="initF"/>
            </div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>稳态块帧数 codec_chunk_frames</span><strong data-out="steadyF">25 帧</strong></div>
              <input type="range" min="12" max="50" step="1" value="25" data-in="steadyF"/>
            </div>
            <div class="ol-ctrl">
              <div class="ol-ctrl-top"><span>并发度 (Seed-TTS EN 3×GPU)</span><strong data-out="conc">c=64</strong></div>
              <div class="ol-chips" data-grp="conc">
                ${[1, 16, 32, 64].map((c) => `<button type="button" class="ol-btn${c === 64 ? " active" : ""}" data-val="${c}">c=${c}</button>`).join("")}
              </div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:14px;margin-top:4px">
            <label class="ol-chk"><input type="checkbox" data-chk="graph" checked/><span>差异化 CUDA Graph</span></label>
            <label class="ol-chk"><input type="checkbox" data-chk="chunk" checked/><span>Async Chunk 异步分块</span></label>
            <label class="ol-chk"><input type="checkbox" data-chk="asyncOut" checked/><span>Async Output (2.8ms → 41µs)</span></label>
            <label class="ol-chk"><input type="checkbox" data-chk="rep2" checked/><span>2× Talker / Code2Wav 副本</span></label>
          </div>
        </div>
        <div class="ol-grid-4" data-kpis></div>
        <div class="ol-card">
          <h3>三阶段流水线实时 Gantt（含首包 TTFP 标尺与步间气泡放大视图）</h3>
          <div class="ol-svg-box" data-svg></div>
        </div>
        <div class="ol-card">
          <h3>官方 3×GPU 实测完整对照表（2026-07 博客 Figs 7–9 · 并发 <span data-tbl-c>c=64</span>）</h3>
          <div class="ol-table-wrap" data-tbl></div>
          <div style="margin-top:10px">关联精读：${chNav.renderButtons(["04_Qwen3-Omni多阶段推理六层优化复盘", "03_vLLM-Omni副本池_跨Stage传输与Session控制"])}</div>
        </div>
      </div>
    `;

    const st = { initF: 4, steadyF: 25, conc: 64, graph: true, chunk: true, asyncOut: true, rep2: true };

    function matchedLayer() {
      if (!st.graph) return 0;
      if (!st.chunk) return 1;
      if (!st.asyncOut) return 2;
      if (!st.rep2) return 3;
      return 4;
    }

    function update() {
      container.querySelector('[data-out="initF"]').textContent = `${st.initF} 帧 (${(st.initF * 80).toFixed(0)} ms 音频)`;
      container.querySelector('[data-out="steadyF"]').textContent = `${st.steadyF} 帧 (+25 左上下文)`;
      container.querySelector('[data-out="conc"]').textContent = `c=${st.conc}`;
      container.querySelector("[data-tbl-c]").textContent = `c=${st.conc}`;

      const lIdx = matchedLayer();
      container.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("active", Number(b.dataset.preset) === lIdx));

      const [qps, baseTtfp, rtf] = TABLE_A[lIdx].m[st.conc];
      const [bQps, bTtfp] = TABLE_A[0].m[st.conc];
      // Adjust simulated TTFP smoothly when user tunes initial_codec_chunk_frames away from default 4 under async chunk
      const ttfpSim = st.chunk ? Math.max(85, Math.round(baseTtfp * (0.72 + 0.07 * st.initF))) : baseTtfp;
      const stepGap = !st.chunk ? "全量屏障" : st.asyncOut ? "41 µs" : "2.8 ms";

      container.querySelector("[data-kpis]").innerHTML = `
        <div class="ol-kpi"><div class="ol-kpi-lbl">实测阶梯吞吐 (c=${st.conc})</div><div class="ol-kpi-val">${qps} req/s</div><div class="ol-kpi-sub">相对 Batch: ${(qps / bQps).toFixed(2)}×</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">仿真首包延迟 TTFP</div><div class="ol-kpi-val">${ttfpSim} ms</div><div class="ol-kpi-sub">默认 4 帧实测 ${baseTtfp} ms (降 ${((1 - baseTtfp / bTtfp) * 100).toFixed(1)}%)</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">Mean Audio RTF</div><div class="ol-kpi-val" style="color:${rtf < 1 ? "var(--ok)" : "var(--danger)"}">${rtf.toFixed(2)}</div><div class="ol-kpi-sub">${rtf < 1 ? "快于实时 (<1.0)" : "慢于实时"}</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">Talker 步间 GPU 气泡</div><div class="ol-kpi-val">${stepGap}</div><div class="ol-kpi-sub">${st.asyncOut && st.chunk ? "OmniAsyncOutput 缩减 ~68×" : "存在同步构建气泡"}</div></div>
      `;

      // Full-width Gantt SVG
      const W = 880, H = 205;
      const x0 = 128, span = 724;
      let g = "";
      let ttfpX = x0 + 500;
      if (!st.chunk) {
        const sc = st.graph ? 0.48 : 1.0;
        const w0 = 230 * sc, w1 = 330 * sc, w2 = 120 * sc;
        g += `<rect x="${x0}" y="28" width="${w0}" height="30" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.3"/>`;
        g += `<text x="${x0 + w0 / 2}" y="47" font-size="10.5" font-weight="700" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Thinker 全量解码</text>`;
        g += `<rect x="${x0 + w0}" y="78" width="${w1}" height="30" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.3"/>`;
        g += `<text x="${x0 + w0 + w1 / 2}" y="97" font-size="10.5" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Talker 全量等待后执行</text>`;
        g += `<rect x="${x0 + w0 + w1}" y="128" width="${w2}" height="30" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.3"/>`;
        g += `<text x="${x0 + w0 + w1 + w2 / 2}" y="147" font-size="10.5" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Code2Wav</text>`;
        ttfpX = x0 + w0 + w1 + 26;
      } else {
        const initW = Math.max(30, Math.min(90, 20 + st.initF * 4.5));
        const steadyW = Math.max(46, Math.min(115, 24 + st.steadyF * 1.9));
        const gap = st.asyncOut ? 3 : 18;
        const chunks = [initW, steadyW, steadyW, steadyW, steadyW];
        let tx = x0;
        chunks.forEach((cw, i) => {
          const w = cw * 0.78;
          g += `<rect x="${tx}" y="28" width="${w.toFixed(1)}" height="28" rx="4" fill="var(--ev-b-bg)" stroke="var(--ev-b)"/>`;
          g += `<text x="${(tx + w / 2).toFixed(1)}" y="46" font-size="9.5" font-weight="700" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">T${i}</text>`;
          tx += w + 5;
        });
        let lx = x0 + 34;
        chunks.forEach((cw, i) => {
          const lane = st.rep2 ? i % 2 : 0;
          const cy = st.rep2 ? (lane === 0 ? 70 : 96) : 78;
          const ch = st.rep2 ? 22 : 28;
          const xPos = st.rep2 ? x0 + 34 + Math.floor(i / 2) * (steadyW + gap + 8) + lane * 32 : lx;
          if (xPos + cw < x0 + span) {
            g += `<rect x="${xPos.toFixed(1)}" y="${cy}" width="${cw.toFixed(1)}" height="${ch}" rx="4" fill="var(--ev-c-bg)" stroke="var(--ev-c)"/>`;
            g += `<text x="${(xPos + cw / 2).toFixed(1)}" y="${cy + ch / 2 + 3.5}" font-size="9.2" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">${i === 0 ? st.initF + "f首" : st.steadyF + "f"}${st.rep2 ? "·R" + lane : ""}</text>`;
            if (!st.asyncOut && i < chunks.length - 1) {
              g += `<rect x="${(xPos + cw).toFixed(1)}" y="${cy + 3}" width="${gap}" height="${ch - 6}" fill="rgba(248,81,73,0.4)"/>`;
            }
          }
          // Code2Wav corresponding chunk
          const vx = xPos + cw + 6;
          const vw = cw * 0.72;
          const vy = st.rep2 ? (lane === 0 ? 128 : 152) : 132;
          const vh = st.rep2 ? 20 : 28;
          if (vx + vw < x0 + span) {
            g += `<rect x="${vx.toFixed(1)}" y="${vy}" width="${vw.toFixed(1)}" height="${vh}" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/>`;
            g += `<text x="${(vx + vw / 2).toFixed(1)}" y="${vy + vh / 2 + 3.5}" font-size="9" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">PCM${i}</text>`;
          }
          if (i === 0) ttfpX = vx + vw;
          lx += cw + gap;
        });
      }

      container.querySelector("[data-svg]").innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Async Chunk 流水线仿真图">
          <text x="14" y="46" font-size="11" font-weight="700" fill="var(--ev-b)" style="font-family:var(--font-mono)">S0 Thinker</text>
          <text x="14" y="96" font-size="11" font-weight="700" fill="var(--ev-c)" style="font-family:var(--font-mono)">S1 Talker${st.rep2 ? " (2×)" : ""}</text>
          <text x="14" y="148" font-size="11" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-mono)">S2 Code2Wav${st.rep2 ? " (2×)" : ""}</text>
          <line x1="${x0}" y1="18" x2="${x0}" y2="180" stroke="var(--border)"/>
          <line x1="${x0}" y1="180" x2="${W - 20}" y2="180" stroke="var(--border)"/>
          ${g}
          <line x1="${ttfpX.toFixed(1)}" y1="16" x2="${ttfpX.toFixed(1)}" y2="180" stroke="var(--ev-d)" stroke-width="2" stroke-dasharray="4 2"/>
          <text x="${Math.min(W - 150, ttfpX + 6).toFixed(1)}" y="22" font-size="10.5" font-weight="700" fill="var(--ev-d)" style="font-family:var(--font-mono)">⚡ TTFP ≈ ${ttfpSim} ms</text>
          <text x="${x0}" y="196" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-sans)">红条=同步构包气泡 (2.8 ms)；开启 Async Output 后压缩至 ~41 µs；主干另支持 codec_chunk_ramp: [1,2,4,8,16,25]</text>
        </svg>
      `;

      container.querySelector("[data-tbl]").innerHTML = `
        <table class="ol-table">
          <thead><tr><th>优化阶梯</th><th>Throughput (req/s)</th><th>相对基线</th><th>Mean Audio TTFP</th><th>Mean Audio RTF</th></tr></thead>
          <tbody>
            ${TABLE_A.map((r, i) => {
              const [rq, rt, rr] = r.m[st.conc];
              return `<tr class="${i === lIdx ? "is-hi" : ""}">
                <td><b>${esc(r.label)}</b></td>
                <td><span class="ol-code">${rq}</span></td>
                <td>${(rq / bQps).toFixed(2)}×</td>
                <td><span class="ol-code">${rt} ms</span></td>
                <td style="color:${rr < 1 ? "var(--ok)" : "var(--danger)"};font-weight:700">${rr.toFixed(2)}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      `;
    }

    container.querySelector("[data-presets]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset]");
      if (!btn) return;
      const p = Number(btn.dataset.preset);
      st.graph = p >= 1;
      st.chunk = p >= 2;
      st.asyncOut = p >= 3;
      st.rep2 = p >= 4;
      container.querySelector('[data-chk="graph"]').checked = st.graph;
      container.querySelector('[data-chk="chunk"]').checked = st.chunk;
      container.querySelector('[data-chk="asyncOut"]').checked = st.asyncOut;
      container.querySelector('[data-chk="rep2"]').checked = st.rep2;
      update();
    });
    container.querySelector('[data-grp="conc"]').addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      st.conc = Number(btn.dataset.val);
      container.querySelectorAll('[data-grp="conc"] .ol-btn').forEach((b) => b.classList.toggle("active", b === btn));
      update();
    });
    container.querySelectorAll("[data-in]").forEach((el) => {
      el.addEventListener("input", () => { st[el.dataset.in] = Number(el.value); update(); });
    });
    container.querySelectorAll("[data-chk]").forEach((el) => {
      el.addEventListener("change", () => { st[el.dataset.chk] = el.checked; update(); });
    });
    chNav.bind(container);
    update();
    return null;
  }

  // =========================================================================
  // LAB 4: mixfusion — MixFusion 切块与序列并行实验室
  // =========================================================================
  function renderMixFusionLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const RES = [
      { id: "512", lbl: "512²", tok: 1024, c: "var(--ev-d)" },
      { id: "768", lbl: "768²", tok: 2304, c: "var(--ev-c)" },
      { id: "1024x768", lbl: "1024×768", tok: 3072, c: "var(--ev-a)" },
      { id: "768x1024", lbl: "768×1024", tok: 3072, c: "var(--ev-c)" },
      { id: "1024", lbl: "1024²", tok: 4096, c: "var(--ev-b)" },
      { id: "1328", lbl: "1328² (6889 素数陷阱)", tok: 6889, c: "var(--danger)", trap: true },
      { id: "1536", lbl: "1536²", tok: 9216, c: "var(--ev-b)" },
    ];

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 4 · MixFusion 切块与序列并行（SP）联合实验室</h1>
            <p>左侧/标签 A 验证 <b>MixFusion</b> 混合分辨率 1D GCD 零填充切块、<code>fits_chunk_budget</code> 门控与 3 路 Attention 隔离；标签 B 验证 4 模 <b>Sequence Parallel</b> 与 CUDA 零 SM Copy-Engine vs Ascend 侧流 HCCL 重叠。</p>
          </div>
        </div>
        <div class="ol-card">
          <div class="ol-tabs" data-tabs>
            <button type="button" class="ol-tab active" data-tab="mf">① MixFusion 混合分辨率切块台</button>
            <button type="button" class="ol-tab" data-tab="sp">② 4 模 Sequence Parallel & CUDA/Ascend 重叠台</button>
          </div>
          <div data-pane="mf">
            <div style="margin-bottom:10px">
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">选择 2–5 张混批分辨率（patch=16 px；勾选 <code>1328²</code> 验证 <code>83×83=6889</code> 互质门控拒绝）：</div>
              <div class="ol-chips" data-res-grp>
                ${RES.map((r) => `<button type="button" class="ol-btn${r.trap ? " warn" : ""}${["512", "1024x768", "768x1024", "1024"].includes(r.id) ? " active" : ""}" data-res="${r.id}">${esc(r.lbl)} (${r.tok})</button>`).join("")}
              </div>
            </div>
            <div class="ol-grid-2" style="margin-bottom:10px">
              <div class="ol-ctrl">
                <div class="ol-ctrl-top"><span>Attention 后端路由</span></div>
                <select class="ol-select" data-mf="be">
                  <option value="cuda">CUDA FlashAttention (多文档 Varlen cu_seqlens)</option>
                  <option value="ascend">Ascend 910B1 FLASH_ATTN (图长分桶 + Key Mask)</option>
                  <option value="nomask">Fixed-Length 无 Mask (总长一致分组)</option>
                </select>
              </div>
              <div class="ol-ctrl" style="justify-content:center">
                <label class="ol-chk"><input type="checkbox" data-mf="pr" checked/><span>启用 PR #11865 同图长直连快路径（Ascend 4×768² -21.5%）</span></label>
              </div>
            </div>
            <div class="ol-grid-4" data-mf-kpis style="margin-bottom:12px"></div>
            <div class="ol-svg-box" data-mf-svg></div>
            <div style="margin-top:12px" class="ol-insp" data-mf-note></div>
          </div>

          <div data-pane="sp" style="display:none">
            <div class="ol-grid-3">
              <div class="ol-ctrl">
                <div class="ol-ctrl-top"><span>SP 拓扑模式</span></div>
                <select class="ol-select" data-sp="mode">
                  <option value="ulysses">Strict Ulysses (+ Packed QKV / UAA)</option>
                  <option value="ring">Ring Attention (+ FP32 LSE / RING_CE)</option>
                  <option value="usp">Hybrid USP (U × R)</option>
                  <option value="agkv">2D Ulysses × AllGather-KV (U × A, R=1)</option>
                </select>
              </div>
              <div class="ol-ctrl">
                <div class="ol-ctrl-top"><span>硬件通信后端</span></div>
                <select class="ol-select" data-sp="hw">
                  <option value="cuda">NVIDIA CUDA (0-SM Copy-Engine DMA)</option>
                  <option value="ascend910">Ascend 910B (Side-Stream HCCL)</option>
                  <option value="ascendA5">Ascend A5 (检查 hccl_expansion_mode)</option>
                </select>
              </div>
              <div class="ol-ctrl">
                <div class="ol-ctrl-top"><span>序列长度 S / 隐藏维 D</span><strong data-sp-out="seq">16,384 × 3072</strong></div>
                <input type="range" min="4096" max="65536" step="4096" value="16384" data-sp="seq"/>
              </div>
            </div>
            <div class="ol-grid-3">
              <div class="ol-ctrl"><div class="ol-ctrl-top"><span>ulysses_degree (U)</span><strong data-sp-out="u">4</strong></div><input type="range" min="1" max="8" step="1" value="4" data-sp="u"/></div>
              <div class="ol-ctrl"><div class="ol-ctrl-top"><span>ring_degree (R)</span><strong data-sp-out="r">1</strong></div><input type="range" min="1" max="4" step="1" value="1" data-sp="r"/></div>
              <div class="ol-ctrl"><div class="ol-ctrl-top"><span>allgather_degree (A)</span><strong data-sp-out="a">1</strong></div><input type="range" min="1" max="4" step="1" value="1" data-sp="a"/></div>
            </div>
            <div class="ol-grid-4" data-sp-kpis style="margin-bottom:12px"></div>
            <div class="ol-svg-box" data-sp-svg></div>
            <div style="margin-top:12px" class="ol-insp" data-sp-note></div>
          </div>
        </div>
      </div>
    `;

    const selRes = new Set(["512", "1024x768", "768x1024", "1024"]);
    const mfSt = { be: "cuda", pr: true };
    const spSt = { mode: "ulysses", hw: "cuda", seq: 16384, u: 4, r: 1, a: 1 };

    function renderMF() {
      const items = RES.filter((r) => selRes.has(r.id));
      const toks = items.map((r) => r.tok);
      const C = gcdList(toks);
      const sumTok = toks.reduce((x, y) => x + y, 0);
      const N = Math.round(sumTok / C);
      const ok = C >= 256 && N <= 128;
      const padded = Math.max(...toks) * items.length;
      const savePct = padded ? ((1 - sumTok / padded) * 100) : 0;
      const cu = [0];
      items.forEach((it) => cu.push(cu[cu.length - 1] + it.tok + 128));
      const buckets = new Map();
      items.forEach((it) => buckets.set(it.tok, (buckets.get(it.tok) || 0) + 1));

      container.querySelector("[data-mf-kpis]").innerHTML = `
        <div class="ol-kpi"><div class="ol-kpi-lbl">GCD 行长 C</div><div class="ol-kpi-val" style="color:${ok ? "var(--ok)" : "var(--danger)"}">${C} tok</div><div class="ol-kpi-sub">门控 min_chunk_tokens=256</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">总切块数 N_chunks</div><div class="ol-kpi-val" style="color:${ok ? "var(--accent)" : "var(--danger)"}">${N.toLocaleString()}</div><div class="ol-kpi-sub">门控 max_chunks=128</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">Packed Tensor 形状</div><div class="ol-kpi-val" style="font-size:15px">${ok ? `[${N}, ${C}, D]` : "REJECTED"}</div><div class="ol-kpi-sub">${ok ? "保留原生 3D 算子契约" : "Fail-closed 拒绝混批"}</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">零填充节省算力</div><div class="ol-kpi-val" style="color:var(--ok)">${savePct.toFixed(1)}%</div><div class="ol-kpi-sub">${sumTok.toLocaleString()} vs Pad ${padded.toLocaleString()}</div></div>
      `;

      const W = 880, H = 188;
      let svg = "";
      if (!ok) {
        svg += `<rect x="16" y="20" width="${W - 32}" height="146" rx="9" fill="rgba(248,81,73,0.12)" stroke="var(--danger)" stroke-width="1.8" stroke-dasharray="5 3"/>`;
        svg += `<text x="${W / 2}" y="72" font-size="15" font-weight="700" fill="var(--danger)" text-anchor="middle" style="font-family:var(--font-sans)">✕ fits_chunk_budget 拦截：GCD = ${C} (< 256)，碎片化为 ${N.toLocaleString()} 块 (> 128)</text>`;
        svg += `<text x="${W / 2}" y="108" font-size="11.5" fill="var(--text)" text-anchor="middle" style="font-family:var(--font-mono)">互质样本（如 1328² = 83×83 = 6889）退回独立成批，移除后单调安全恢复大块</text>`;
      } else {
        svg += `<text x="16" y="26" font-size="11.5" font-weight="700" fill="var(--text)" style="font-family:var(--font-mono)">Token-wise 层零填充堆叠：[${N}, ${C}, D]（展示前 ${Math.min(N, 26)} 块）</text>`;
        let idx = 0;
        items.forEach((it) => {
          const cnt = Math.round(it.tok / C);
          for (let k = 0; k < cnt; k++) {
            if (idx < 26) {
              const x = 16 + idx * 31;
              svg += `<rect x="${x}" y="38" width="27" height="50" rx="4" fill="${it.c}" opacity="0.86"/>`;
              svg += `<text x="${x + 13.5}" y="66" font-size="8.6" font-weight="700" fill="#fff" text-anchor="middle" style="font-family:var(--font-mono)">${it.id.slice(0, 4)}</text>`;
            }
            idx++;
          }
        });
        const rHead = mfSt.be === "cuda"
          ? "CUDA FlashAttention · 多文档 Varlen 单次 Kernel 硬隔离"
          : mfSt.be === "ascend"
            ? (buckets.size === 1 && mfSt.pr ? "Ascend 910B1 · PR #11865 同图长直连快路径 (零 gather/scatter)" : "Ascend 910B1 · 图像长度分桶 + 文本缓存 Key Mask")
            : "Fixed-Length 无 Mask · 按 text+img 总长完全一致分组";
        const rSub = mfSt.be === "cuda"
          ? `cu_seqlens = [${cu.join(", ")}]（每请求含 128 text tok）`
          : mfSt.be === "ascend"
            ? (buckets.size === 1 && mfSt.pr ? `同图长 ${toks[0]} tok 直连（4×768² 实测 2050.5→1608.9 ms, -21.5%）` : `分桶分布：${Array.from(buckets.entries()).map(([l, c]) => `${l}桶×${c}`).join(" + ")} · 逐请求 2D RoPE`)
            : `共拆分为 ${buckets.size} 组独立执行（Fail-closed 兜底）`;
        svg += `<rect x="16" y="106" width="${W - 32}" height="62" rx="7" fill="var(--bg-panel)" stroke="var(--accent)"/>`;
        svg += `<text x="28" y="129" font-size="11.2" font-weight="700" fill="var(--accent)" style="font-family:var(--font-sans)">Attention 隔离路径 ⟶ ${esc(rHead)}</text>`;
        svg += `<text x="28" y="152" font-size="10.4" fill="var(--text-muted)" style="font-family:var(--font-mono)">${esc(rSub)}</text>`;
      }
      container.querySelector("[data-mf-svg]").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="MixFusion 切块视图">${svg}</svg>`;

      const note = container.querySelector("[data-mf-note]");
      note.className = `ol-insp ${ok ? "ok" : "danger"}`;
      note.innerHTML = `<b>实测与互斥红线：</b>H200 混合 4 图单步 <b>793.1 → 684.4 ms (-13.7%)</b>，HTTP 中位等待 <b>14.33 → 0.63 s</b>，PSNR <b>30.11 dB</b>；Ascend 910B1 混合 4 图 <b>-5.8%</b>。注意 MixFusion 当前仅支持 Qwen-Image 文生图，暂与 <code>SP > 1</code>、CFG 并行及 <code>diffusion_kv_mode=paged_scheduler</code> 互斥。
        <div style="margin-top:8px">${chNav.renderButtons(["06_MixFusion混合分辨率批处理原理与实测", "05_Diffusion_Runtime与Continuous_Batching"])}</div>`;
      chNav.bind(note);
    }

    function renderSP() {
      // Enforce mode consistency
      const effU = spSt.mode === "ring" ? 1 : Math.max(1, spSt.u);
      const effR = spSt.mode === "ring" || spSt.mode === "usp" ? Math.max(2, spSt.r) : 1;
      const effA = spSt.mode === "agkv" ? Math.max(2, spSt.a) : 1;
      const spSize = effU * effR * effA;
      const localS = Math.round(spSt.seq / spSize);
      const perPeerMiB = (localS * (3072 / Math.max(1, effU)) * 2) / (1024 * 1024);
      const isAscend = spSt.hw !== "cuda";
      const warnSmall = isAscend && effU > 1 && perPeerMiB < 3.0;
      const warnSymConflict = isAscend && spSt.mode === "agkv";

      container.querySelector('[data-sp-out="seq"]').textContent = `${spSt.seq.toLocaleString()} × 3072`;
      container.querySelector('[data-sp-out="u"]').textContent = String(effU);
      container.querySelector('[data-sp-out="r"]').textContent = String(effR);
      container.querySelector('[data-sp-out="a"]').textContent = String(effA);

      container.querySelector("[data-sp-kpis]").innerHTML = `
        <div class="ol-kpi"><div class="ol-kpi-lbl">总 SP 卡数 (U×R×A)</div><div class="ol-kpi-val">${spSize} 卡</div><div class="ol-kpi-sub">每卡局部序列 ${localS.toLocaleString()} tok</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">单 Peer A2A 载荷</div><div class="ol-kpi-val" style="color:${warnSmall ? "var(--danger)" : "var(--accent)"}">${perPeerMiB.toFixed(2)} MiB</div><div class="ol-kpi-sub">Ascend <3 MiB 跳过均分重叠</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">底层通信原语</div><div class="ol-kpi-val" style="font-size:13.5px">${isAscend ? "Side-Stream HCCL" : "0-SM Copy-Engine"}</div><div class="ol-kpi-sub">${isAscend ? "NPU Event 去 / Work.wait() 回" : "WriteValue32 / WaitValue32"}</div></div>
        <div class="ol-kpi"><div class="ol-kpi-lbl">实测加速区间</div><div class="ol-kpi-val" style="color:var(--ok)">1.5×–4.54×</div><div class="ol-kpi-sub">4×H100 1536² U2+CFG2+Cache</div></div>
      `;

      const W = 880, H = 152;
      const svg = isAscend
        ? `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ascend SP 侧流重叠图">
            <text x="16" y="26" font-size="11.5" font-weight="700" fill="var(--ev-d)" style="font-family:var(--font-sans)">Ascend NPU · 异构分块 [2, 10, 2] 侧流 HCCL 重叠（非对称同步：蓝=NPU Event，红=Work.wait()）</text>
            <rect x="120" y="44" width="120" height="28" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)"/><text x="180" y="62" font-size="10" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 2H 首块</text>
            <rect x="256" y="44" width="380" height="28" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)"/><text x="446" y="62" font-size="10" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 10H 主体计算（掩盖 HCCL 通信）</text>
            <rect x="652" y="44" width="120" height="28" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)"/><text x="712" y="62" font-size="10" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 2H 尾块</text>
            <rect x="50" y="96" width="110" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="105" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 2H (~0.2ms)</text>
            <rect x="176" y="96" width="260" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="306" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 10H (async_op=True)</text>
            <rect x="452" y="96" width="150" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="527" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 2H 尾</text>
            <line x1="150" y1="96" x2="150" y2="72" stroke="var(--danger)" stroke-width="1.6"/>
            <line x1="420" y1="96" x2="420" y2="72" stroke="var(--danger)" stroke-width="1.6"/>
            <text x="16" y="142" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">NPUUlyssesSymmetricMemory (Triton-Ascend+NPUSHMEM) 限 eager + strict Ulysses 全 WORLD；A5 开重叠须选 hccl_expansion_mode=2 (AICPU)</text>
          </svg>`
        : `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CUDA 零 SM Copy-Engine 重叠图">
            <text x="16" y="26" font-size="11.5" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-sans)">NVIDIA CUDA · CEOverlapUlysses（DMA 零 SM 抢占 + 对称 cuStreamWriteValue32/WaitValue32）</text>
            <rect x="40" y="44" width="150" height="28" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)"/><text x="115" y="62" font-size="10" font-weight="700" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Local Row (防饿死)</text>
            <rect x="206" y="44" width="210" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/><text x="311" y="62" font-size="10" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn Chunk 0 (100% SM)</text>
            <rect x="432" y="44" width="210" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/><text x="537" y="62" font-size="10" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn Chunk 1 (100% SM)</text>
            <rect x="658" y="44" width="190" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/><text x="753" y="62" font-size="10" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn Chunk 2</text>
            <rect x="40" y="96" width="180" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="130" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C0</text>
            <rect x="236" y="96" width="190" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="331" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C1</text>
            <rect x="442" y="96" width="190" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="537" y="113" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C2</text>
            <text x="16" y="142" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">a2a_permute 带 register_fake 零 compile break · 首调 VERDICTS 位级守卫 · Ring 支持 VLLM_OMNI_RING_CE_TRANSPORT=1</text>
          </svg>`;
      container.querySelector("[data-sp-svg]").innerHTML = svg;

      const note = container.querySelector("[data-sp-note]");
      const danger = warnSmall || warnSymConflict || spSt.hw === "ascendA5";
      note.className = `ol-insp ${danger ? "danger" : "ok"}`;
      note.innerHTML = warnSymConflict
        ? `<b>⚠ 工厂约束：</b>Ascend <code>NPUUlyssesSymmetricMemory</code> 仅支持 strict Ulysses（R=A=1）且覆盖全部单 HCCS WORLD rank，工厂会拒绝与 2D <code>Ulysses × AllGather-KV</code> 组合；请使用侧流 HCCL 路径。`
        : spSt.hw === "ascendA5"
          ? `<b>⚠ Ascend A5 硬件红线：</b>A5 上 <code>hccl_expansion_mode=3</code> (AIV) 与 Ulysses 重叠存在硬件调度互斥，必须设 <code>hccl_expansion_mode=2</code> (AICPU)。`
          : `<b>架构解读：</b>通过非侵入式 <code>_sp_plan</code> 钩子与 <code>build_parallel_attention_strategy()</code> 解耦模型与底层 Attention 实现。` +
            `<div style="margin-top:8px">${chNav.renderButtons(["07_Diffusion_Sequence_Parallel与异构硬件实现"])}</div>`;
      chNav.bind(note);
    }

    container.querySelector("[data-tabs]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn) return;
      const t = btn.dataset.tab;
      container.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      container.querySelector('[data-pane="mf"]').style.display = t === "mf" ? "" : "none";
      container.querySelector('[data-pane="sp"]').style.display = t === "sp" ? "" : "none";
    });
    container.querySelector("[data-res-grp]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-res]");
      if (!btn) return;
      const id = btn.dataset.res;
      if (selRes.has(id)) {
        if (selRes.size <= 2) return;
        selRes.delete(id);
      } else {
        selRes.add(id);
      }
      container.querySelectorAll("[data-res]").forEach((b) => b.classList.toggle("active", selRes.has(b.dataset.res)));
      renderMF();
    });
    container.querySelectorAll("[data-mf]").forEach((el) => {
      el.addEventListener("change", () => { mfSt[el.dataset.mf] = el.type === "checkbox" ? el.checked : el.value; renderMF(); });
    });
    container.querySelectorAll("[data-sp]").forEach((el) => {
      el.addEventListener("input", () => { spSt[el.dataset.sp] = el.type === "range" ? Number(el.value) : el.value; renderSP(); });
      el.addEventListener("change", () => { spSt[el.dataset.sp] = el.type === "range" ? Number(el.value) : el.value; renderSP(); });
    });

    renderMF();
    renderSP();
    return null;
  }

  // =========================================================================
  // LAB 5: tracer — 双框架单请求步进追踪器
  // =========================================================================
  const DEFAULT_TRACE_STEPS = [
    { id: "S1", phase: "入口协议归一化", vllm: "AsyncOmni / FastAPI 接收 HTTP/SSE 或 /v1/duplex，参数单次归一化；多 Stage-0 副本切 processor-only cache", sglang: "openai_api.py (FastAPI) / /v1/realtime WS → Client (client.py) 组装 OmniRequest", dataPlane: "原始音视频 / 文本 Prompt", latency: "~0.2–1 ms", chapter: "02_vLLM-Omni演进与Stage_Graph范式" },
    { id: "S2", phase: "启动配置与拓扑解析", vllm: "5 层 resolve_omni_config() 产 OmniConfigResolution → StageRuntime → 进程内物化 VllmConfig", sglang: "静态 SPG 五元组 T=(G,π,r,q,μ) 4 步编译校验 → MultiProcessPipelineRunner spawn_waves()", dataPlane: "不可变拓扑描述符（启动期）", latency: "启动期一次性校验", chapter: "08_SPG拓扑理论与部署决策第一性原理" },
    { id: "S3", phase: "准入控制与副本亲和绑定", vllm: "OrchestratorRequestState 建档；StagePool 按 Session Sticky → _affinity → LB (RR/LeastQueue) 选定副本", sglang: "Coordinator 校验 max_in_flight，分配全生命周期固定副本绑定 β_a 与单调 generation", dataPlane: "请求元信息 + 粘性句柄", latency: "< 0.1 ms", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { id: "S4", phase: "下游预热 / 阶段路由", vllm: "_prewarm_async_chunk_stages 向下游提交全零占位入 WAITING_FOR_CHUNK；纯文本可走 Shortcut", sglang: "route_fn 动态裁剪下游边，project_payload 剔除无关大张量；Fan-in 走 AggregatedInput", dataPlane: "控制面 ZMQ PUSH/PULL 或事件唤醒", latency: "< 0.2 ms", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "S5", phase: "音频/视觉多模态编码", vllm: "AuT (650M, 12.5Hz) + SigLIP2 (540M) 执行 1920:1 帧压缩（24kHz 5s → 63 帧）", sglang: "SimpleScheduler 后台线程跑 Encoder Stage，inbox→batch→outbox 对 Stage 透明", dataPlane: "连续多模态特征张量", latency: "~8–25 ms", chapter: "01_全模态模型解剖与计算特征" },
    { id: "S6", phase: "Stage 0 · Thinker Prefill & Decode", vllm: "MRv2 OmniARScheduler 复用 Prefix Cache (KV+hidden)，外层 CUDAGraphWrapper 逐 token 解码", sglang: "OmniScheduler + ThinkerModelRunner (RadixCache, 关 event_loop_overlap) 注入 deepstack 嵌入", dataPlane: "流式文本 token + 音视频位 Hidden", latency: "TTFT ~120–330 ms", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "S7", phase: "Thinker → Talker 数据面交接", vllm: "OmniRunnerDataPlane (O(1) 单行 embed.decode) 经 7 种 D2H2D OmniConnector (默认 SHM)", sglang: "CommRouter 自动选 Tier 1 LOCAL / Tier 2 Direct CUDA IPC / Tier 3 64KiB Pooled CudaIpcRelay (stranded_slots)", dataPlane: "单步嵌入/隐藏态 (KiB–MiB)", latency: "SHM ~0.5–5.5 ms vs IPC ~µs", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { id: "S8", phase: "Stage 1 · Talker + MTP / Dual AR", vllm: "Talker (recompute_preemption=fail + reserved_blocks) + 5L MTP torch.compile(epilogue_fusion=False)", sglang: "FeedbackARModelRunner 单 Stage 融合 Talker+MTP；Dual AR 单 CUDA Graph (S2 Pro 55.6→126 tok/s)", dataPlane: "首块 4 帧 → 稳态 25 帧 + 25 左Ctx", latency: "step ~6–15 ms", chapter: "01_全模态模型解剖与计算特征" },
    { id: "S9", phase: "异步载荷物化消除 GPU 气泡", vllm: "OmniAsyncOutput + NativeOutputWorker 环形槽异步 D2H，Talker 步间气泡 2.8 ms → 41 µs (~68×)", sglang: "Control-before-wait：put_async → ZMQ DataReady(DataRef) → 目标卡 Event wait → DataAck", dataPlane: "Codec Codes (codes.audio)", latency: "~41 µs 步间空洞", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "S10", phase: "Stage 2 · Code2Wav 流式声码器", vllm: "OmniGenerationScheduler + CUDAGraphDecoderWrapper 形状桶 + precompute_snake_caches() (2× 副本)", sglang: "Code2WavScheduler 三消息状态机，单卡走 priority CUDA stream；大音频 ZMQ 双帧 copy=False", dataPlane: "24 kHz PCM 音频流", latency: "c=1 TTFP 121 ms / RTF 0.13", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "S11", phase: "跨范式 AR → DiT Paged KV", vllm: "Omni KV Transfer Mgr 提取 AR 块表按专用 KV Key 发布，直落 Diffusion Paged KV (HunyuanImage-3.0)", sglang: "同机 EPD 走 register_kv_pool + sgl_kernel.transfer_kv_per_layer_mla 分页 KV 零中转直传", dataPlane: "Paged KV Blocks", latency: "免连续转储 / 零文本转述损失", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { id: "S12", phase: "Diffusion Step CB + MixFusion", vllm: "StepScheduler 7 步 Tick 动态插队 (1.98×) + MixFusion GCD [10,1024,D] 3 路 Attention 隔离 (-13.7%)", sglang: "UMMController 多轮交替理解-生成-检视 + 主动卸荷 shed() HTTP 503", dataPlane: "DiT Latents [N_chunks, C, D]", latency: "H200 单步 684.4 ms / 30.11 dB", chapter: "06_MixFusion混合分辨率批处理原理与实测" },
    { id: "S13", phase: "Sequence Parallel 跨卡重叠", vllm: "4 模 SP (Ulysses/Ring/USP/AG-KV)；CUDA 0-SM Copy-Engine vs Ascend 侧流 HCCL ([2,10,2] + Work.wait())", sglang: "单卡优先 CUDA MPS + IPC 权重共享 3 副本 (1.60×–2.05×)；跨机走 MooncakeRelay P2P RDMA", dataPlane: "All-to-All / KV 分片", latency: "4×H100 1536² 2.87×–4.54×", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { id: "S14", phase: "完成判定、背压与实时打断回收", vllm: "Orchestrator modality-set completion 全部排空才释放；asyncio.shield 有界取消 + Epoch/Turn Fences", sglang: "Coordinator 1 GiB 整流驱逐；/v1/realtime response_id 穿透取消 + ForcedAligner 3 级播放感知提交", dataPlane: "StreamDone / Cancel / History Commit", latency: "级联停止 0.17 s · Native 1.61 s", chapter: "11_Full-Duplex全双工交互式运行时" },
  ];

  function normalizeSide(val, fbText) {
    if (val && typeof val === "object") {
      return {
        component: val.component || "",
        symbol: val.symbol || "",
        dataFlow: val.dataFlow || "",
        detail: val.detail || "",
        metric: val.metric || "",
      };
    }
    return { component: "", symbol: "", dataFlow: String(val || fbText || ""), detail: "", metric: "" };
  }

  function normalizeTraceSteps(raw) {
    if (!Array.isArray(raw) || raw.length === 0) {
      return DEFAULT_TRACE_STEPS.map((fb) => ({
        id: fb.id,
        phase: fb.phase,
        title: fb.phase,
        vllm: normalizeSide(fb.vllm, ""),
        sglang: normalizeSide(fb.sglang, ""),
        dataPlane: fb.dataPlane,
        latency: fb.latency,
        keyDifference: "",
        chapters: [fb.chapter],
      }));
    }
    return raw.map((it, idx) => {
      const fb = DEFAULT_TRACE_STEPS[idx] || DEFAULT_TRACE_STEPS[0];
      const chs = Array.isArray(it.chapters) && it.chapters.length
        ? it.chapters
        : [it.chapterId || it.chapter || fb.chapter];
      return {
        id: it.id || `S${idx + 1}`,
        phase: it.phase || it.title || it.name || fb.phase,
        title: it.title || it.phase || fb.phase,
        vllm: normalizeSide(it.vllm || it.vllmOmni || it.vllm_omni, fb.vllm),
        sglang: normalizeSide(it.sglang || it.sglangOmni || it.sglang_omni, fb.sglang),
        dataPlane: it.tensorShape || it.dataPlane || it.payload || fb.dataPlane,
        latency: it.latency || it.budget || (it.vllm && it.vllm.metric) || fb.latency,
        keyDifference: it.keyDifference || "",
        chapters: chs,
      };
    });
  }

  function renderTracerLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);
    const steps = normalizeTraceSteps(data && data.traceSteps);
    let cur = 0;
    if (helpers && helpers.initialStepId) {
      const found = steps.findIndex((s) => s.id === helpers.initialStepId);
      if (found >= 0) cur = found;
    }
    let timer = null;
    let speedMs = 2400;

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      const pb = container.querySelector("[data-play]");
      if (pb) pb.textContent = "▶ 自动播放";
    }

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 5 · 双框架单请求步进追踪器（S1 → S${steps.length}）</h1>
            <p>同步步进解剖一条全模态请求在 <b>vLLM-Omni</b>（<code>AsyncOmni → Orchestrator → StagePool → OmniConnector → MRv2</code>）与 <b>SGLang-Omni</b>（<code>HTTP → Client → Coordinator → Stage → Scheduler → ModelRunner → CommRouter</code>）中的完整生命周期。</p>
          </div>
          <div class="ol-chips">
            <button type="button" class="ol-btn" data-prev>⏮ 上一步</button>
            <button type="button" class="ol-btn primary" data-play>▶ 自动播放</button>
            <button type="button" class="ol-btn" data-next>⏭ 下一步</button>
            <button type="button" class="ol-btn" data-speed>速度 1×</button>
          </div>
        </div>
        <div class="ol-card">
          <div class="ol-svg-box" data-rail></div>
          <div class="ol-step-grid" data-pills>
            ${steps.map((s, i) => `<button type="button" class="ol-step-pill" data-idx="${i}"><strong>${esc(s.id)}</strong>${esc(s.phase)}</button>`).join("")}
          </div>
        </div>
        <div class="ol-grid-2" data-cards></div>
        <div class="ol-insp" data-foot></div>
      </div>
    `;

    function draw() {
      const s = steps[cur];
      container.querySelectorAll("[data-idx]").forEach((b) => b.classList.toggle("active", Number(b.dataset.idx) === cur));

      // Dual-rail progress SVG
      const W = 880, H = 114;
      const x0 = 96, stepW = (W - x0 - 24) / Math.max(1, steps.length - 1);
      let nodes = "";
      steps.forEach((st, i) => {
        const x = x0 + i * stepW;
        const active = i === cur;
        const past = i < cur;
        nodes += `<circle cx="${x.toFixed(1)}" cy="38" r="${active ? 8 : 5}" fill="${active ? "var(--ev-b)" : past ? "var(--ev-b-bg)" : "var(--bg-panel)"}" stroke="var(--ev-b)" stroke-width="${active ? 2.2 : 1.2}"/>`;
        nodes += `<circle cx="${x.toFixed(1)}" cy="78" r="${active ? 8 : 5}" fill="${active ? "var(--ev-a)" : past ? "var(--ev-a-bg)" : "var(--bg-panel)"}" stroke="var(--ev-a)" stroke-width="${active ? 2.2 : 1.2}"/>`;
        if (active) {
          nodes += `<line x1="${x.toFixed(1)}" y1="16" x2="${x.toFixed(1)}" y2="98" stroke="var(--accent)" stroke-dasharray="3 2" stroke-width="1.4"/>`;
        }
        nodes += `<text x="${x.toFixed(1)}" y="106" font-size="9" font-weight="${active ? 700 : 400}" fill="${active ? "var(--accent)" : "var(--text-dim)"}" text-anchor="middle" style="font-family:var(--font-mono)">${esc(st.id)}</text>`;
      });

      container.querySelector("[data-rail]").innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="双框架请求追踪进度轨">
          <text x="12" y="42" font-size="10.8" font-weight="700" fill="var(--ev-b)" style="font-family:var(--font-mono)">vLLM-Omni</text>
          <text x="12" y="82" font-size="10.8" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-mono)">SGLang-Omni</text>
          <line x1="${x0}" y1="38" x2="${W - 24}" y2="38" stroke="var(--ev-b)" stroke-opacity="0.35" stroke-width="2"/>
          <line x1="${x0}" y1="78" x2="${W - 24}" y2="78" stroke="var(--ev-a)" stroke-opacity="0.35" stroke-width="2"/>
          ${nodes}
        </svg>
      `;

      const renderSideCard = (badgeCls, fwName, borderCol, side) => `
        <div class="ol-card" style="border-top:3px solid ${borderCol}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px">
            <span class="ol-badge ${badgeCls}">${fwName}</span>
            ${side.component ? `<strong style="font-size:12.5px;color:var(--text)">${esc(side.component)}</strong>` : `<span class="ol-code">${esc(s.id)} · ${esc(s.phase)}</span>`}
          </div>
          ${side.symbol ? `<div style="margin-bottom:8px"><span class="ol-code" style="display:inline-block;word-break:break-all">${esc(side.symbol)}</span></div>` : ""}
          ${side.dataFlow ? `<div style="font-size:12.8px;line-height:1.62;color:var(--text);margin-bottom:6px">${esc(side.dataFlow)}</div>` : ""}
          ${side.detail ? `<div style="font-size:12px;line-height:1.58;color:var(--text-muted);margin-bottom:6px">${esc(side.detail)}</div>` : ""}
          ${side.metric ? `<div style="font-family:var(--font-mono);font-size:11.2px;color:${borderCol};padding-top:6px;border-top:1px dashed var(--border-soft)">指标锚点：${esc(side.metric)}</div>` : ""}
        </div>
      `;

      container.querySelector("[data-cards]").innerHTML =
        renderSideCard("vllm", "vLLM-Omni", "var(--ev-b)", s.vllm) +
        renderSideCard("sgl", "SGLang-Omni", "var(--ev-a)", s.sglang);

      const foot = container.querySelector("[data-foot]");
      foot.innerHTML = `
        <div style="margin-bottom:6px">
          <b>步骤标题：</b>${esc(s.id)} · ${esc(s.title)} &nbsp;|&nbsp;
          <b>张量/载荷：</b><span class="ol-code">${esc(s.dataPlane)}</span>
        </div>
        ${s.keyDifference ? `<div style="margin-bottom:8px;color:var(--text)"><b>双框架核心分叉：</b>${esc(s.keyDifference)}</div>` : ""}
        <div>深入相关章节：${chNav.renderButtons(s.chapters)}</div>
      `;
      chNav.bind(foot);
    }

    container.querySelector("[data-prev]").addEventListener("click", () => { stop(); cur = (cur - 1 + steps.length) % steps.length; draw(); });
    container.querySelector("[data-next]").addEventListener("click", () => { stop(); cur = (cur + 1) % steps.length; draw(); });
    container.querySelector("[data-play]").addEventListener("click", (e) => {
      if (timer) {
        stop();
      } else {
        e.currentTarget.textContent = "⏸ 暂停";
        timer = setInterval(() => {
          cur = (cur + 1) % steps.length;
          draw();
        }, speedMs);
      }
    });
    container.querySelector("[data-speed]").addEventListener("click", (e) => {
      speedMs = speedMs === 2400 ? 1200 : 2400;
      e.currentTarget.textContent = speedMs === 1200 ? "速度 2×" : "速度 1×";
      if (timer) {
        clearInterval(timer);
        timer = setInterval(() => { cur = (cur + 1) % steps.length; draw(); }, speedMs);
      }
    });
    container.querySelector("[data-pills]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-idx]");
      if (!btn) return;
      stop();
      cur = Number(btn.dataset.idx);
      draw();
    });

    draw();
    return stop;
  }

  // =========================================================================
  // LAB 6: sandbox — 配置/通信速查与反事实沙盘
  // =========================================================================
  const DEFAULT_CONFIGS = [
    { key: "VLLM_OMNI_EVENT_DRIVEN_ORCH", fw: "vLLM-Omni", cat: "控制面", def: "1 (默认事件驱动)", desc: "PR #8675 默认启用事件驱动 Orchestrator；设为 0 可回退至 1 ms 轮询循环。", chapter: "02_vLLM-Omni演进与Stage_Graph范式" },
    { key: "resolve_omni_config()", fw: "vLLM-Omni", cat: "配置解析", def: "5-Layer Pipeline", desc: "2026-12 废除 stage_args，合并 PipelineConfig + DeployConfig 为不可变 OmniConfigResolution。", chapter: "02_vLLM-Omni演进与Stage_Graph范式" },
    { key: "initial_codec_chunk_frames", fw: "vLLM-Omni", cat: "Async Chunk", def: "4 (ramp [1..25])", desc: "Talker→Code2Wav 首块小帧加速 TTFP（c=64 降 77%），稳态默认 25 帧 + 25 左上下文。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { key: "async_omni_output", fw: "vLLM-Omni", cat: "执行优化", def: "True (MRv2)", desc: "启用 OmniAsyncOutput + NativeOutputWorker 异步 D2H，Talker 步间气泡由 2.8 ms 压至 41 µs。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { key: "recompute_preemption", fw: "vLLM-Omni", cat: "调度安全", def: "\"fail\" (Talker)", desc: "Talker 残差层不可由 layer-0 token 重建，须配 reserved_blocks 准入预留防抢占崩溃。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { key: "SharedMemoryConnector", fw: "vLLM-Omni", cat: "连接器", def: "单机默认 D2H2D", desc: "零配置单节点回退连接器；实测 Qwen2.5-Omni 传输耗时 5.49 ms / 0.53 ms。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { key: "MooncakeTransferEngineConnector", fw: "vLLM-Omni", cat: "连接器", def: "多机 RDMA D2H2D", desc: "受管内存池 RDMA/TCP 直传，vLLM-Omni 文档标注最快跨节点路径。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { key: "NixlConnector", fw: "vLLM-Omni", cat: "连接器", def: "UCX READ", desc: "目前唯一覆盖 Intel XPU 的跨节点 OmniConnector 后端。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { key: "YuanrongTransferEngineConnector", fw: "vLLM-Omni", cat: "连接器", def: "NPU IPv4 P2P", desc: "配 memory_pool_device=\"npu\" 服务昇腾 Ascend NPU 跨节点传输。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { key: "step_execution", fw: "vLLM-Omni", cat: "Diffusion CB", def: "False / True", desc: "True 启用 StepScheduler 7 步 Tick 动态插队（H100 512² 1.98×）；暂不兼容 Diffusion Cache 与 mp 异步 D2H。", chapter: "05_Diffusion_Runtime与Continuous_Batching" },
    { key: "fits_chunk_budget", fw: "vLLM-Omni", cat: "MixFusion", def: "C≥256, N≤128", desc: "MixFusion 准入预算门控，拦截 1328² (6889 互质) 防止 GCD 退化为 1。", chapter: "06_MixFusion混合分辨率批处理原理与实测" },
    { key: "VLLM_OMNI_PACKED_QKV", fw: "vLLM-Omni", cat: "Sequence Parallel", def: "0 / 1", desc: "设为 1 将 Ulysses 3 次正向 All-to-All 合并为 1 次 destination-major 传输。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { key: "VLLM_OMNI_RING_CE_TRANSPORT", fw: "vLLM-Omni", cat: "Sequence Parallel", def: "0 / 1", desc: "CUDA Ring Attention 启用 NVLink 双缓冲 Copy-Engine DMA 替代 NCCL send/recv。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { key: "ulysses_overlap_chunk_sizes", fw: "vLLM-Omni", cat: "Ascend NPU", def: "如 [2, 10, 2]", desc: "Ascend NPU 支持异构头分块加速首尾排空；单 peer 单张量 <3 MiB 自动跳过避 ~0.2ms HCCL 税。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { key: "hccl_expansion_mode", fw: "vLLM-Omni", cat: "Ascend NPU", def: "2 (AICPU) on A5", desc: "Ascend A5 上 3 (AIV) 与 Ulysses 侧流重叠互斥，开重叠必须设为 2。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { key: "--mps on --weight-share on", fw: "SGLang-Omni", cat: "SPG 副本", def: "单卡多副本", desc: "CUDA MPS + Leader CUDA IPC 只读权重共享（要求 tp=pp=1 + 固定 max_total_tokens）；3 副本提速 1.60×–2.05×。", chapter: "08_SPG拓扑理论与部署决策第一性原理" },
    { key: "stream_delivery.max_total_backlog_bytes", fw: "SGLang-Omni", cat: "背压治理", def: "1 GiB", desc: "超限时按 reader_idle_since_s 整条驱逐最久空闲流返回 HTTP 503，绝不丢单个音频 chunk。", chapter: "09_SGLang-Omni源码调用链与Pipeline内部机制" },
    { key: "CudaIpcRelay (64 KiB slot)", fw: "SGLang-Omni", cat: "通信平面", def: "512 MiB × 2 池", desc: "ContiguousSlotAllocator 首次适配连续槽 + 目标卡导入 Event + stranded_slots 严防 GPU UAF。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { key: "BATCHED_STREAM_CHUNK_BYTES_LIMIT", fw: "SGLang-Omni", cat: "通信平面", def: "16 KiB", desc: "main 分支对 <=16 KiB 无张量元数据小 CPU 流块按目标聚包为列式 StreamChunkBatchMessage。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { key: "MooncakeRelay (P2PHANDSHAKE)", fw: "SGLang-Omni", cat: "通信平面", def: "无 etcd RDMA", desc: "预注册 512 MiB×2 池消除逐请求 MR 税，单边 TransferOpcode.Read + 1 ms Notify 轮询。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { key: "drop-oldest Feedback Edge", fw: "SGLang-Omni", cat: "Full-Duplex", def: "有界非阻塞", desc: "播放进度回传构成有环图，反馈边设 drop-oldest 永不反压死锁，控制边保持可靠保序。", chapter: "11_Full-Duplex全双工交互式运行时" },
    { key: "Qwen3-ForcedAligner-0.6B", fw: "SGLang-Omni", cat: "Full-Duplex", def: "Tier 1 对齐", desc: "独立 Worker 映射合成音频词时间戳，支撑 3 级播放感知历史提交（Aligner→ASR→Fallback）。", chapter: "11_Full-Duplex全双工交互式运行时" },
  ];

  const DEFAULT_WHATIFS = [
    { id: "W1", chain: "C1", title: "关闭 Qwen3-Omni Async Chunk（回退全量屏障）", baseline: "c=64 TTFP 655 ms · 2×H100 C=32 TTFT 507.8 ms", mutated: "c=64 TTFP 暴涨至 2790 ms (+326%)；2×H100 C=32 TTFT 恶化 6.74× 至 3420.1 ms", ripple: "Talker 必须等待 Thinker 吐完最后一个 token 才能启动，下游声码器彻底丧失流水线重叠。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "W2", chain: "C2", title: "关闭 Async Output（在 Talker 同步构包 D2H）", baseline: "Talker 步间 GPU 气泡 ~41 µs · c=64 吞吐 11.3 req/s · RTF 0.47", mutated: "步间气泡反弹 ~68× 至 ~2.8 ms · 吞吐跌至 9.30 req/s (-17.7%) · RTF 升至 0.63", ripple: "每个解码步都阻塞在 CPU 序列化与同步 D2H 拷贝上，GPU 在两个 step 之间陷入毫秒级空转。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "W3", chain: "C3", title: "3×H100 仅扩容 2×Talker/Code2Wav 但保留 1×Thinker (C=32)", baseline: "2×H100 Fixed-Len 2500/900 C=32: RTF 0.630", mutated: "3×H100 多花 1 卡但 C=32 RTF 反恶化至 0.732（Table 7 实证）", ripple: "Amdahl 瓶颈从下游合成回迁至上游单卡 Thinker 准入与交接，盲目局部扩容出现负收益。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "W4", chain: "C4", title: "Qwen3-TTS 1.7B 强行拆为 2-GPU 分离（而非 1-GPU 融合）", baseline: "1×H200 融合 C=64: 612.1 audio s/s · TTFP 29.1 ms · RTF 0.100", mutated: "2×H200 分离 C=64: 跌至 234.6 audio s/s (-61.7%) · TTFP 恶化 4.2× 至 121.3 ms", ripple: "小模型高频跨卡通信在 D2H2D 路径下引入严重延迟与序列化税，双倍 GPU 反而吞吐腰斩。", chapter: "08_SPG拓扑理论与部署决策第一性原理" },
    { id: "W5", chain: "C5", title: "向 MixFusion 混合批硬塞入 1328×1328 分辨率", baseline: "A(4096)+B(3072)+C(3072) → GCD=1024 · [10, 1024, D] 省 20% 算力", mutated: "1328²=83×83=6889 互质 → GCD 暴跌至 1 · chunks 飙至 17,129 → 触发门控拦截", ripple: "若无 fits_chunk_budget (C≥256, N≤128) fail-closed 保护，GEMM 将彻底退化为单 token 碎片。", chapter: "06_MixFusion混合分辨率批处理原理与实测" },
    { id: "W6", chain: "C6", title: "Ascend A5 开 Ulysses 侧流重叠时误用 hccl_expansion_mode=3", baseline: "hccl_expansion_mode=2 (AICPU) + 异构 [2,10,2] 正常侧流重叠", mutated: "AIV 展开与侧流异步 HCCL 产生硬件资源互斥冲突/性能雪崩", ripple: "同时若忽略 <3 MiB 跳过守卫，每次 ~0.2 ms HCCL 固定开销会反超小张量通信本身。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { id: "W7", chain: "C7", title: "Dual AR（Fish Audio S2 Pro）退回图外 Eager 跑 Fast AR 9 步", baseline: "PR #153 统一单 CUDA Graph + full compile: 126 tok/s (单图 88 tok/s)", mutated: "退回 Eager 跌至 55.6 tok/s（-55.9%），且双图仍残留两次 launch 调度税", ripple: "Fast AR 每帧 9 步 μs 级小算子使 CPU launch 成为绝对主瓶颈，必须统一录图并去 H2D 同步。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { id: "W8", chain: "C7", title: "移除 Pooled CudaIpcRelay 的 stranded_slots 保护（超时立回收）", baseline: "ACK 超时/取消时保守滞留槽位，零显存越界损坏", mutated: "接收端异步 CUDA 流仍在读该槽位时被发送端新写入覆盖 → 静默 GPU UAF 数据损坏", ripple: "跨进程异步 CUDA 内存复用绝不能仅靠发送端超时猜测完成，必须严格遵守 Control-before-wait + ACK。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { id: "W9", chain: "C8", title: "Full-Duplex 播放进度反馈边改为普通阻塞有界队列", baseline: "drop-oldest 反馈边永不阻塞，级联停止延迟 0.17 s", mutated: "客户端进度回报与服务端音频生成构成有环反压死锁，会话卡死", ripple: "实时交互环路必须区分边语义：进度反馈 drop-oldest，回复内容与 cancel(response_id) 保序可靠。", chapter: "11_Full-Duplex全双工交互式运行时" },
    { id: "W10", chain: "C8", title: "用粗粒度 VAD 替代 Native 全双工面对背景人声干扰", baseline: "MiniCPM-o 4.5 Native: 附和继续 96% · 背景人声继续 84% · 重叠恰当 85.6%", mutated: "Turn-Based + 粗 VAD: 旁人对话/背景人声继续率跌至 0% / 0%，频繁误打断", ripple: "Full-Duplex-Bench 证明三路线无绝对全胜：需在抗噪（Native）、音质（Turn）与并发/依据（Cascaded）间显式权衡。", chapter: "11_Full-Duplex全双工交互式运行时" },
  ];

  function normalizeConfigs(raw) {
    if (!Array.isArray(raw) || !raw.length) return DEFAULT_CONFIGS;
    return raw.map((it) => ({
      key: it.key || it.name || it.flag || "",
      fw: it.fw || it.framework || it.engine || "Omni",
      cat: it.cat || it.category || it.type || "配置",
      def: it.def || it.default || it.value || "—",
      desc: it.desc || it.description || it.doc || it.summary || "",
      chapter: it.chapter || (Array.isArray(it.chapters) && it.chapters[0]) || "附录_全模态推理系统工程实战与推演手册",
    }));
  }

  function normalizeWhatIfs(raw) {
    if (!Array.isArray(raw) || !raw.length) return DEFAULT_WHATIFS;
    return raw.map((it, i) => ({
      id: it.id || `W${i + 1}`,
      chain: it.chain || it.causalChain || (Array.isArray(it.chains) && it.chains[0]) || `C${(i % 8) + 1}`,
      fw: it.framework || "",
      title: it.title || it.name || it.toggleLabel || `实验 ${i + 1}`,
      baseline: it.baseline || it.before || "生产推荐基线",
      mutated: it.mutation || it.mutated || it.after || it.impact || it.delta || "",
      latencyDelta: it.latencyDelta || "",
      throughputDelta: it.throughputDelta || "",
      risk: it.memoryOrRisk || "",
      ripple: it.explanation || it.ripple || it.mechanism || it.rootCause || "",
      chapter: it.chapter || (Array.isArray(it.chapters) && it.chapters[0]) || "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
    }));
  }

  function renderSandboxLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);
    const configs = normalizeConfigs(data && data.configItems);
    const whatifs = normalizeWhatIfs(data && data.whatIfScenarios);
    const chains = Array.isArray(data && data.causalChains) ? data.causalChains : [];

    const focusedChain = helpers && helpers.focusedChainId ? helpers.focusedChainId : null;
    let activeTab = focusedChain ? "whatif" : "config";
    let fwFilter = "全部";
    let catFilter = "全部";
    let query = "";
    let selectedW = focusedChain
      ? (whatifs.find((w) => w.chain === focusedChain) || whatifs[0]).id
      : whatifs[0].id;

    const cats = ["全部", ...Array.from(new Set(configs.map((c) => c.cat)))];

    container.innerHTML = `
      <div class="ol-wrap">
        <div class="ol-head">
          <div>
            <h1>Lab 6 · 配置/通信速查与反事实工程沙盘</h1>
            <p>一页双用：(a) 实时检索 <b>${configs.length}</b> 项 vLLM-Omni 与 SGLang-Omni 核心配置/环境变量/通信后端（点击即复制）；(b) 拨动 <b>${whatifs.length}</b> 个反事实架构开关，推演性能雪崩与根因传导链。</p>
          </div>
        </div>
        <div class="ol-card">
          <div class="ol-tabs" data-tabs>
            <button type="button" class="ol-tab${activeTab === "config" ? " active" : ""}" data-tab="config">⌘ 配置 / 环境变量 / 通信速查 (${configs.length})</button>
            <button type="button" class="ol-tab${activeTab === "whatif" ? " active" : ""}" data-tab="whatif">⇄ What-If 反事实沙盘 (${whatifs.length})</button>
          </div>

          <div data-pane="config" style="${activeTab === "config" ? "" : "display:none"}">
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;align-items:center">
              <input type="text" class="ol-input" style="flex:1;min-width:220px" placeholder="搜索配置名、环境变量、Connector、IPC、Ascend…" data-q/>
              <div class="ol-chips" data-fw>
                ${["全部", "vLLM-Omni", "SGLang-Omni"].map((f) => `<button type="button" class="ol-btn${f === "全部" ? " active" : ""}" data-val="${esc(f)}">${esc(f)}</button>`).join("")}
              </div>
            </div>
            <div class="ol-chips" data-cat style="margin-bottom:10px">
              ${cats.map((c) => `<button type="button" class="ol-btn${c === "全部" ? " active" : ""}" data-val="${esc(c)}">${esc(c)}</button>`).join("")}
            </div>
            <div class="ol-table-wrap" data-cfg-tbl></div>
          </div>

          <div data-pane="whatif" style="${activeTab === "whatif" ? "" : "display:none"}">
            <div class="ol-insp danger" data-w-detail style="margin-bottom:14px"></div>
            <div class="ol-grid-2" data-w-grid></div>
            ${chains.length ? `
              <div style="margin-top:16px">
                <h3>全书因果传导链总览（点击跳转对应反事实实验）</h3>
                <div class="ol-table-wrap">
                  <table class="ol-table">
                    <thead><tr><th>ID</th><th>因果链</th><th>顶层约束 → 机制 → 失效后果</th><th>关联章节</th></tr></thead>
                    <tbody>
                      ${chains.map((c) => `<tr class="${focusedChain === c.id ? "is-hi" : ""}">
                        <td><span class="ol-code">${esc(c.id)}</span></td>
                        <td><b>${esc(c.title || c.name || "")}</b></td>
                        <td>${esc(c.summary || c.chain || [c.topConstraint, c.engineMechanism || c.modelMechanism, c.rippleFailure].filter(Boolean).join(" → "))}</td>
                        <td>${chNav.renderButtons(c.chapters || [])}</td>
                      </tr>`).join("")}
                    </tbody>
                  </table>
                </div>
              </div>` : ""}
          </div>
        </div>
      </div>
    `;

    function renderConfigs() {
      const ql = query.trim().toLowerCase();
      const rows = configs.filter((c) => {
        if (fwFilter !== "全部" && !c.fw.toLowerCase().includes(fwFilter.toLowerCase().split("-")[0])) return false;
        if (catFilter !== "全部" && c.cat !== catFilter) return false;
        if (!ql) return true;
        return `${c.key} ${c.fw} ${c.cat} ${c.def} ${c.desc}`.toLowerCase().includes(ql);
      });
      const wrap = container.querySelector("[data-cfg-tbl]");
      wrap.innerHTML = rows.length
        ? `<table class="ol-table">
            <thead><tr><th>配置 / 符号（点击复制）</th><th>框架</th><th>分类</th><th>默认值 / 规格</th><th>工程语义与约束</th><th>章节</th></tr></thead>
            <tbody>
              ${rows.map((r) => {
                const fwCls = r.fw.toLowerCase().includes("sgl") ? "sgl" : r.fw.toLowerCase().includes("vllm") ? "vllm" : "both";
                return `<tr>
                  <td><button type="button" class="ol-code" style="cursor:pointer" data-copy-key="${esc(r.key)}" title="点击复制">${esc(r.key)}</button></td>
                  <td><span class="ol-badge ${fwCls}">${esc(r.fw)}</span></td>
                  <td>${esc(r.cat)}</td>
                  <td><span class="ol-code">${esc(r.def)}</span></td>
                  <td>${esc(r.desc)}</td>
                  <td>${chNav.renderButtons([r.chapter])}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`
        : `<div class="ol-insp">未找到匹配项，请尝试清空关键词或切换分类过滤。</div>`;

      wrap.querySelectorAll("[data-copy-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = btn.dataset.copyKey;
          navigator.clipboard?.writeText(val).catch(() => {});
          if (helpers && typeof helpers.showToast === "function") {
            helpers.showToast(`已复制 ${val}`);
          }
        });
      });
      chNav.bind(wrap);
    }

    function renderWhatIfs() {
      const curW = whatifs.find((w) => w.id === selectedW) || whatifs[0];
      const detail = container.querySelector("[data-w-detail]");
      const deltas = [curW.throughputDelta, curW.latencyDelta].filter(Boolean).map((d) => `<span class="ol-badge warn" style="margin-left:5px">${esc(d)}</span>`).join("");
      detail.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div>
            <span class="ol-badge warn">${esc(curW.chain)}</span>
            ${curW.fw ? `<span class="ol-badge ${curW.fw.toLowerCase().includes("sgl") ? "sgl" : "vllm"}" style="margin-left:4px">${esc(curW.fw)}</span>` : ""}
            <strong style="font-size:14px;margin-left:6px">${esc(curW.title)}</strong>${deltas}
          </div>
          <div>${chNav.renderButtons([curW.chapter])}</div>
        </div>
        <div class="ol-grid-2" style="margin-bottom:8px">
          <div class="ol-kpi" style="border-left:3px solid var(--ok)"><div class="ol-kpi-lbl">推荐基线 (Baseline)</div><div style="font-family:var(--font-mono);font-size:12px;color:var(--ok);margin-top:4px">${esc(curW.baseline)}</div></div>
          <div class="ol-kpi" style="border-left:3px solid var(--danger)"><div class="ol-kpi-lbl">反事实突变后果 (Mutated)</div><div style="font-family:var(--font-mono);font-size:12px;color:var(--danger);margin-top:4px">${esc(curW.mutated)}</div></div>
        </div>
        ${curW.risk ? `<div style="margin-bottom:6px;color:var(--ev-d)"><b>系统风险 / 显存影响：</b>${esc(curW.risk)}</div>` : ""}
        <div><b>根因传导链：</b>${esc(curW.ripple)}</div>
      `;
      chNav.bind(detail);

      const grid = container.querySelector("[data-w-grid]");
      grid.innerHTML = whatifs
        .map(
          (w) => `
          <div class="ol-whatif-card${w.id === curW.id ? " active" : ""}" data-wid="${esc(w.id)}">
            <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:4px">
              <strong style="font-size:12.8px;color:var(--text)">${esc(w.title)}</strong>
              <span class="ol-code">${esc(w.chain)}</span>
            </div>
            <div style="font-size:11.6px;color:var(--danger);font-family:var(--font-mono)">${esc(w.mutated)}</div>
          </div>`
        )
        .join("");

      grid.querySelectorAll("[data-wid]").forEach((card) => {
        card.addEventListener("click", () => {
          selectedW = card.dataset.wid;
          renderWhatIfs();
        });
      });
    }

    container.querySelector("[data-tabs]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn) return;
      activeTab = btn.dataset.tab;
      container.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      container.querySelector('[data-pane="config"]').style.display = activeTab === "config" ? "" : "none";
      container.querySelector('[data-pane="whatif"]').style.display = activeTab === "whatif" ? "" : "none";
    });
    container.querySelector("[data-q]").addEventListener("input", (e) => { query = e.target.value; renderConfigs(); });
    container.querySelector("[data-fw]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      fwFilter = btn.dataset.val;
      container.querySelectorAll("[data-fw] .ol-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderConfigs();
    });
    container.querySelector("[data-cat]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      catFilter = btn.dataset.val;
      container.querySelectorAll("[data-cat] .ol-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderConfigs();
    });

    chNav.bind(container);
    renderConfigs();
    renderWhatIfs();
    return null;
  }

  // =========================================================================
  // Exported API
  // =========================================================================
  const LAB_RENDERERS = {
    topology: renderTopologyLab,
    vram: renderVramLab,
    pipeline: renderPipelineLab,
    mixfusion: renderMixFusionLab,
    tracer: renderTracerLab,
    sandbox: renderSandboxLab,
  };

  window.OMNI_LABS = {
    ids: Object.keys(LAB_RENDERERS),
    render(labId, container, data, helpers) {
      ensureStyles();
      if (!container) return null;
      const fn = LAB_RENDERERS[labId];
      if (!fn) {
        container.innerHTML = `<div class="ol-card"><h3 style="color:var(--danger)">未知工程实验室：<code>${esc(labId)}</code></h3></div>`;
        return null;
      }
      return fn(container, data || window.OMNI_BOOK_DATA || {}, helpers || {});
    },
  };
})();

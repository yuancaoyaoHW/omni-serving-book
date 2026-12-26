/* Omni-Serving 6 Full-Screen Interactive Engineering Labs (v3.0 · Calm Light-First DeepSeek layer-lab Aesthetic)
 * 100% offline, shared gates loaded from widgets.js, pure CSS-variable Light/Dark theming.
 * Exposes window.OMNI_LABS = { ids, render(labId, container, data, helpers) }.
 */
(function () {
  "use strict";

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const { citations, chunkBudget, mixEvidence, replicaModels, replicaBudget, sharingNote,
    overlapPlan, overlapExplanation, overlapTimeline } = window.OMNI_WIDGETS.experiments;


  const prefersReducedMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Minimalist crisp 16px stroke SVG icons (DeepSeek layer-lab style)
  const ICO = {
    first: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4v10M13.5 4.5 7.5 9l6 4.5Z"/><path d="M9.5 4.5 4.8 9l4.7 4.5"/></svg>',
    prev: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 4v10M13.5 4.5 7 9l6.5 4.5Z"/></svg>',
    play: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 3.5 14.5 9 5 14.5Z"/></svg>',
    pause: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M6 3.5v11M12 3.5v11"/></svg>',
    next: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M13 4v10M4.5 4.5 11 9l-6.5 4.5Z"/></svg>',
    last: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M14 4v10M4.5 4.5 10.5 9l-6 4.5Z"/><path d="M8.5 4.5 13.2 9l-4.7 4.5"/></svg>',
    zoom: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3.5 7V3.5H7M11 3.5h3.5V7M14.5 11v3.5H11M7 14.5H3.5V11"/></svg>',
    arrow: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M4 10 10 4M5.5 4H10v4.5"/></svg>',
    search: '<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5"/><path d="m12 12 3.2 3.2"/></svg>',
    labTopology: '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="2.5" y="10" width="6.5" height="8" rx="1.8"/><rect x="11" y="4" width="6.5" height="7" rx="1.8"/><rect x="11" y="17" width="6.5" height="7" rx="1.8"/><rect x="19.5" y="10" width="6.5" height="8" rx="1.8"/><path d="M9 12.5 11 9.5M9 15.5 11 18.5M17.5 9.5 19.5 12.5M17.5 18.5 19.5 15.5"/></svg>',
    labVram: '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="4" y="5" width="20" height="5" rx="1.5"/><rect x="4" y="12" width="20" height="5" rx="1.5"/><rect x="4" y="19" width="13" height="4.5" rx="1.5"/><path d="M20 21.2h4"/></svg>',
    labPipeline: '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="3" y="5" width="9" height="4.5" rx="1.3"/><rect x="8.5" y="11.8" width="11" height="4.5" rx="1.3"/><rect x="15" y="18.5" width="10" height="4.5" rx="1.3"/><path d="M16 3v22" stroke-dasharray="2.5 2.5"/></svg>',
    labMixfusion: '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="3.5" y="4" width="9.5" height="9.5" rx="1.5"/><rect x="15" y="4" width="9.5" height="5.5" rx="1.5"/><rect x="15" y="11.5" width="9.5" height="12.5" rx="1.5"/><rect x="3.5" y="15.5" width="9.5" height="8.5" rx="1.5"/></svg>',
    labTracer: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M4 9h20M4 19h20"/><circle cx="8" cy="9" r="2.2"/><circle cx="15" cy="9" r="2.2"/><circle cx="22" cy="9" r="2.2"/><circle cx="8" cy="19" r="2.2"/><circle cx="15" cy="19" r="2.2"/><circle cx="22" cy="19" r="2.2"/><path d="M15 4v20" stroke-dasharray="2 2"/></svg>',
    labSandbox: '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M5 9h18M5 19h18"/><circle cx="11" cy="9" r="2.6"/><circle cx="18" cy="19" r="2.6"/></svg>',
  };

  // Canonical C1-C8 causal chains (matching textbook/00B & build_site.py v3.0)
  const CANONICAL_CHAINS = [
    { id: "C1", short: "Codec 1920:1 & Async Chunk", title: "Codec 1920:1 & 3.6× 音频膨胀 → Async Chunk / Async Output / 副本回迁", chapters: ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘"] },
    { id: "C2", short: "同卡副本与单图", title: "区分同卡复制、MPS、权重共享及 Dual-AR 单图", chapters: ["08_SPG拓扑理论与部署决策第一性原理", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "C3", short: "逐拍反馈融合", title: "逐拍反馈强耦合 → Feedback 融合 talker_ar 与同进程 priority stream", chapters: ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"] },
    { id: "C4", short: "传输与分页 KV", title: "先分载荷种类，再看放置、设备池和 API 约束", chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "C5", short: "MixFusion & Step CB", title: "混合分辨率填充/队头阻塞 → MixFusion 1D GCD 切块 + fits_chunk_budget + 3 路 Attention", chapters: ["05_Diffusion_Runtime与Continuous_Batching", "06_MixFusion混合分辨率批处理原理与实测"] },
    { id: "C6", short: "4 种 SP & CUDA/Ascend", title: "高分图/长视频 O(S²) 墙 → 4 维 Sequence Parallel + CUDA Zero-SM CE vs Ascend 侧流 HCCL", chapters: ["07_Diffusion_Sequence_Parallel与异构硬件实现"] },
    { id: "C7", short: "全双工打断与提交", title: "全双工三重时间漂移 → response_id 穿透打断 + 3 级播放感知提交 + drop-oldest 反馈边", chapters: ["11_Full-Duplex全双工交互式运行时"] },
    { id: "C8", short: "故障与状态归属", title: "副本绑定、权重依赖与故障范围", chapters: ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"] },
  ];

  // Canonical C1-C8 mapping for S1..S14 trace steps (matches build_site.py step semantics)
  const STEP_CANONICAL_CHAINS = {
    S1: ["C8"],
    S2: ["C2", "C8"],
    S3: ["C1"],
    S4: ["C1"],
    S5: ["C1", "C4"],
    S6: ["C1", "C2", "C3"],
    S7: ["C1", "C3"],
    S8: ["C8"],
    S9: ["C5"],
    S10: ["C5"],
    S10K: ["C4"],
    S11: ["C6"],
    S12: ["C7"],
    S13: ["C7"],
    S14: ["C7", "C8"],
  };

  // Canonical C1-C8 mapping for build_site.py's 10 WHATIF_SCENARIOS
  const WHATIF_CANONICAL_CHAIN = {
    "wi-qwen3-cudagraph": "C1",
    "wi-qwen3-async-chunk": "C1",
    "wi-qwen3-async-output": "C1",
    "wi-unbalanced-replica": "C1",
    "wi-tts-disagg-vs-fuse": "C3",
    "wi-spg-mps-share": "C2",
    "wi-dual-ar-graph": "C2",
    "wi-mixfusion-prime": "C5",
    "wi-ascend-sp-trap": "C6",
    "wi-fullduplex-feedback": "C7",
  };

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-labs-style")) return;
    const style = document.createElement("style");
    style.id = "omni-labs-style";
    style.textContent = `
      .omni-lab-shell {
        --ols-paper: var(--bg-panel, #ffffff);
        --ols-canvas: #f2f6fc;
        --ols-border: #d6e0ec;
        --ols-border-soft: #e6ecf2;
        --ols-ink: var(--text, #101e34);
        --ols-muted: var(--text-muted, #51657e);
        --ols-dim: var(--text-dim, #5d6b7a);
        --ols-accent: var(--accent, #1456c8);
        --ols-accent-bg: var(--accent-bg, rgba(20, 86, 200, 0.08));
        background: var(--ols-paper);
        color: var(--ols-ink);
        border: 1px solid var(--ols-border);
        border-radius: 16px;
        overflow: hidden;
        font-variant-numeric: tabular-nums;
        box-shadow: 0 1px 3px rgba(16, 30, 52, 0.04);
        max-width: 100%;
        min-width: 0;
        container-type: inline-size;
      }
      [data-theme="dark"] .omni-lab-shell {
        --ols-paper: var(--bg-panel, #121a27);
        --ols-canvas: #0c1524;
        --ols-border: #2a3a50;
        --ols-border-soft: #1d2a3d;
      }
      .omni-lab-shell * { box-sizing: border-box; }
      .omni-lab-shell :is(button:disabled, label:has(input:disabled)) { opacity: 0.6; cursor: not-allowed; }
      .ols-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 16px;
        padding: 14px 20px;
        background: var(--ols-paper);
        border-bottom: 1px solid var(--ols-border);
      }
      .ols-brand {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .ols-emblem {
        width: 34px;
        height: 34px;
        border-radius: 9px;
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--ols-accent);
        flex-shrink: 0;
      }
      .ols-emblem svg {
        width: 22px;
        height: 22px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.65;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .ols-kicker {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        font-weight: 600;
        color: var(--ols-muted);
        letter-spacing: 0.02em;
        line-height: 1.3;
      }
      .ols-head h1 {
        margin: 0;
        font-size: 18.5px;
        font-weight: 670;
        letter-spacing: -0.02em;
        color: var(--ols-ink);
        line-height: 1.28;
      }
      .ols-sub {
        margin: 0;
        padding: 9px 20px;
        background: var(--ols-paper);
        border-bottom: 1px solid var(--ols-border-soft);
        font-size: 12.8px;
        line-height: 1.58;
        color: var(--ols-muted);
      }
      .ols-sub b, .ols-sub code { color: var(--ols-ink); }
      .ols-sub code {
        font-family: var(--font-mono, monospace);
        font-size: 11.4px;
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border-soft);
        border-radius: 4px;
        padding: 1px 4px;
      }
      .ols-transport {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px;
        border-radius: 9px;
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border);
        flex-wrap: wrap;
      }
      .ols-tbtn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 28px;
        min-width: 28px;
        padding: 0 9px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--ols-muted);
        font-size: 12px;
        font-weight: 600;
        font-family: var(--font-sans, sans-serif);
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .ols-tbtn svg {
        width: 15px;
        height: 15px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.75;
        stroke-linecap: round;
        stroke-linejoin: round;
        flex-shrink: 0;
      }
      .ols-tbtn:hover { background: var(--ols-paper); color: var(--ols-ink); }
      .ols-tbtn.is-primary {
        background: var(--ols-accent);
        color: #ffffff;
      }
      .ols-tbtn.is-primary:hover { filter: brightness(1.06); }
      .ols-tbtn.mono { font-family: var(--font-mono, monospace); font-size: 11.5px; }
      .ols-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 14px;
        padding: 12px 20px;
        background: var(--ols-paper);
        border-bottom: 1px solid var(--ols-border-soft);
        min-width: 0;
      }
      .ols-tabs {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ols-tab {
        border: 1px solid var(--ols-border);
        background: var(--ols-paper);
        color: var(--ols-muted);
        border-radius: 8px;
        padding: 6px 12px;
        font-size: 12.6px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
      }
      .ols-tab:hover { border-color: var(--ols-accent); color: var(--ols-ink); }
      .ols-tab.active {
        background: var(--ols-accent-bg);
        border-color: var(--ols-accent);
        color: var(--ols-accent);
      }
      .ols-stage {
        padding: 16px 20px;
        background: var(--ols-canvas);
        border-bottom: 1px solid var(--ols-border);
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
      }
      .ols-foot {
        padding: 16px 20px 18px;
        background: var(--ols-paper);
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
      }
      .ols-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; min-width: 0; }
      .ols-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; min-width: 0; }
      .ols-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; min-width: 0; }
      .ols-ctrl-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }
      .ols-ctrl-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        color: var(--ols-muted);
        min-width: 0;
      }
      .ols-ctrl-head strong {
        font-family: var(--font-mono, monospace);
        font-size: 12px;
        color: var(--ols-ink);
        white-space: nowrap;
      }
      .ols-ctrl-block input[type="range"] {
        width: 100%;
        min-width: 0;
        accent-color: var(--ols-accent);
        cursor: pointer;
        margin: 0;
      }
      .ols-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        min-width: 0;
      }
      .ols-pill {
        border: 1px solid var(--ols-border);
        background: var(--ols-paper);
        color: var(--ols-muted);
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 11.8px;
        font-weight: 500;
        line-height: 1.38;
        cursor: pointer;
        max-width: 100%;
        transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
      }
      .ols-pill.mono { font-family: var(--font-mono, monospace); font-size: 11.4px; }
      .ols-pill:hover { border-color: var(--ols-accent); color: var(--ols-ink); }
      .ols-pill.active {
        background: var(--ols-accent-bg);
        border-color: var(--ols-accent);
        color: var(--ols-accent);
        font-weight: 650;
      }
      .ols-pill.is-warn.active {
        background: var(--danger-bg, rgba(207, 34, 46, 0.10));
        border-color: var(--danger, #cf222e);
        color: var(--danger, #cf222e);
      }
      .ols-chk {
        display: inline-flex;
        align-items: flex-start;
        gap: 7px;
        font-size: 12.2px;
        line-height: 1.4;
        color: var(--ols-ink);
        cursor: pointer;
        min-width: 0;
        max-width: 100%;
      }
      .ols-chk input {
        margin-top: 2px;
        accent-color: var(--ols-accent);
        cursor: pointer;
        flex-shrink: 0;
      }
      .ols-chk span { min-width: 0; overflow-wrap: anywhere; }
      .ols-metric-strip {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 1px;
        background: var(--ols-border-soft);
        border: 1px solid var(--ols-border);
        border-radius: 10px;
        overflow: hidden;
      }
      .ols-metric {
        background: var(--ols-paper);
        padding: 10px 12px;
        min-width: 0;
      }
      .ols-metric-k {
        font-size: 11px;
        color: var(--ols-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ols-metric-v {
        font-family: var(--font-mono, monospace);
        font-size: 15px;
        font-weight: 700;
        color: var(--ols-ink);
        margin-top: 2px;
        overflow-wrap: anywhere;
      }
      .ols-metric-s {
        font-size: 11px;
        color: var(--ols-dim);
        margin-top: 2px;
        overflow-wrap: anywhere;
      }
      .ols-svg-frame {
        background: var(--ols-paper);
        border: 1px solid var(--ols-border);
        border-radius: 11px;
        padding: 10px 12px;
        overflow-x: auto;
        max-width: 100%;
        min-width: 0;
      }
      .ols-svg-frame svg {
        display: block;
        width: 100%;
        max-width: 100%;
        height: auto;
      }
      .ols-svg-node { cursor: pointer; outline: none; }
      .ols-svg-node:hover rect.ols-nbox,
      .ols-svg-node.is-sel rect.ols-nbox {
        stroke: var(--ols-accent);
        stroke-width: 2;
      }
      .ols-svg-edge { cursor: pointer; }
      .ols-svg-edge:hover path.ols-epath,
      .ols-svg-edge.is-sel path.ols-epath {
        stroke: var(--ols-accent);
        stroke-width: 2.4;
      }
      /* DeepSeek Ch-02 proportional bars inside Labs */
      .ols-bars { display: flex; flex-direction: column; gap: 8px; }
      .ols-bar-row {
        display: grid;
        grid-template-columns: minmax(112px, 165px) minmax(0, 1fr) minmax(96px, auto);
        align-items: center;
        gap: 10px;
        font-size: 12.2px;
      }
      .ols-bar-row > span {
        color: var(--ols-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ols-bar-track {
        height: 13px;
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border-soft);
        border-radius: 4px;
        overflow: hidden;
        display: flex;
      }
      .ols-bar-seg {
        display: block;
        height: 100%;
        transition: width 160ms ease-out;
      }
      .ols-bar-row > b {
        font-family: var(--font-mono, monospace);
        font-size: 11.8px;
        font-weight: 650;
        color: var(--ols-ink);
        text-align: right;
        white-space: nowrap;
      }
      /* Calm paper card (3px top accent, NO thick left border) */
      .ols-paper-card {
        background: var(--ols-paper);
        border: 1px solid var(--ols-border);
        border-radius: 10px;
        padding: 12px 14px;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .ols-paper-card.top-b { border-top: 3px solid var(--ev-b); }
      .ols-paper-card.top-a { border-top: 3px solid var(--ev-a); }
      .ols-paper-card.top-d { border-top: 3px solid var(--ev-d); }
      .ols-paper-card.top-r { border-top: 3px solid var(--danger); }
      .ols-readout {
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border-soft);
        border-radius: 9px;
        padding: 10px 13px;
        font-size: 12.6px;
        line-height: 1.62;
        color: var(--ols-muted);
        overflow-wrap: anywhere;
      }
      .ols-readout b, .ols-readout strong { color: var(--ols-ink); font-weight: 650; }
      .ols-readout code {
        font-family: var(--font-mono, monospace);
        font-size: 11.4px;
        background: var(--ols-paper);
        border: 1px solid var(--ols-border-soft);
        border-radius: 4px;
        padding: 1px 4px;
        color: var(--ols-ink);
      }
      .ols-readout.is-warn {
        border-color: color-mix(in srgb, var(--danger, #cf222e) 42%, var(--ols-border));
        background: var(--danger-bg, rgba(207, 34, 46, 0.07));
      }
      .ols-badge {
        display: inline-block;
        font-family: var(--font-mono, monospace);
        font-size: 10.4px;
        font-weight: 700;
        padding: 1px 6px;
        border-radius: 4px;
        white-space: nowrap;
      }
      .ols-badge.b { color: var(--ev-b); background: var(--ev-b-bg); }
      .ols-badge.a { color: var(--ev-a); background: var(--ev-a-bg); }
      .ols-badge.c { color: var(--ev-c); background: var(--ev-c-bg); }
      .ols-badge.d { color: var(--ev-d); background: var(--ev-d-bg); }
      .ols-badge.r { color: var(--danger); background: var(--danger-bg); }
      .ols-code {
        font-family: var(--font-mono, monospace);
        font-size: 11.4px;
        padding: 2px 6px;
        border-radius: 5px;
        background: var(--ols-canvas);
        border: 1px solid var(--ols-border-soft);
        color: var(--ols-accent);
        overflow-wrap: anywhere;
      }
      .ols-ch-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--ols-muted);
      }
      .ols-ch-link {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 1px solid var(--ols-border);
        background: var(--ols-paper);
        color: var(--ols-accent);
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 11.6px;
        cursor: pointer;
        transition: background-color 140ms ease, border-color 140ms ease;
      }
      .ols-ch-link svg {
        width: 12px;
        height: 12px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .ols-ch-link:hover { background: var(--ols-accent-bg); border-color: var(--ols-accent); }
      /* DeepSeek ced-csa2 style clickable S1-S14 strip */
      .ols-step-strip {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
        gap: 6px;
      }
      .ols-step-cell {
        appearance: none;
        border: 1px solid var(--ols-border);
        border-top-width: 3px;
        border-radius: 7px;
        background: var(--ols-paper);
        color: var(--ols-ink);
        padding: 7px 8px;
        text-align: left;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        transition: background-color 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
      }
      .ols-step-cell.L1 { border-top-color: var(--ev-b); }
      .ols-step-cell.L2 { border-top-color: var(--ev-a); }
      .ols-step-cell.L3 { border-top-color: var(--ev-d); }
      .ols-step-cell.L4 { border-top-color: var(--ev-c); }
      .ols-step-cell:hover { background: var(--bg-hover, #edf2f7); }
      .ols-step-cell.is-dim { opacity: 0.36; }
      .ols-step-cell.active {
        background: var(--ols-accent-bg);
        box-shadow: 0 0 0 1.5px var(--ols-accent);
        opacity: 1;
      }
      .ols-step-id {
        font-family: var(--font-mono, monospace);
        font-size: 10.8px;
        font-weight: 700;
        color: var(--ols-accent);
        display: flex;
        justify-content: space-between;
        gap: 4px;
      }
      .ols-step-lbl {
        font-size: 11px;
        line-height: 1.3;
        color: var(--ols-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ols-step-cell.active .ols-step-lbl { color: var(--ols-ink); font-weight: 600; }
      /* MixFusion light-tinted sliced tiles */
      .ols-tile-grid { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .ols-tile {
        border-radius: 6px;
        border: 1px solid var(--ols-border);
        padding: 5px 7px;
        min-width: 54px;
        text-align: center;
        font-family: var(--font-mono, monospace);
        font-size: 10.6px;
        font-weight: 650;
        line-height: 1.25;
      }
      .ols-tile small { display: block; font-size: 9.4px; font-weight: 500; opacity: 0.78; }
      .ols-tile.tone-b { background: var(--ev-b-bg); border-color: color-mix(in srgb, var(--ev-b) 44%, transparent); color: var(--ev-b); }
      .ols-tile.tone-a { background: var(--ev-a-bg); border-color: color-mix(in srgb, var(--ev-a) 44%, transparent); color: var(--ev-a); }
      .ols-tile.tone-d { background: var(--ev-d-bg); border-color: color-mix(in srgb, var(--ev-d) 44%, transparent); color: var(--ev-d); }
      .ols-tile.tone-c { background: var(--ev-c-bg); border-color: color-mix(in srgb, var(--ev-c) 44%, transparent); color: var(--ev-c); }
      .ols-tile.tone-r { background: var(--danger-bg); border-color: color-mix(in srgb, var(--danger) 48%, transparent); color: var(--danger); }
      /* Search & Tables (Lab 6) */
      .ols-search-wrap {
        position: relative;
        flex: 1 1 220px;
        min-width: 0;
        max-width: 100%;
      }
      .ols-search-wrap svg {
        position: absolute;
        left: 10px;
        top: 50%;
        transform: translateY(-50%);
        width: 15px;
        height: 15px;
        fill: none;
        stroke: var(--ols-dim);
        stroke-width: 1.8;
        pointer-events: none;
      }
      .ols-input {
        width: 100%;
        max-width: 100%;
        min-width: 0;
        background: var(--ols-paper);
        border: 1px solid var(--ols-border);
        color: var(--ols-ink);
        border-radius: 8px;
        padding: 7px 10px 7px 32px;
        font-size: 12.6px;
        font-family: var(--font-sans, sans-serif);
      }
      .ols-input:focus { outline: 2px solid var(--ols-accent-bg); border-color: var(--ols-accent); }
      .ols-table-wrap {
        overflow-x: auto;
        max-width: 100%;
        border: 1px solid var(--ols-border);
        border-radius: 10px;
        background: var(--ols-paper);
      }
      .ols-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .ols-table th, .ols-table td {
        padding: 8px 10px;
        border-bottom: 1px solid var(--ols-border-soft);
        text-align: left;
        vertical-align: top;
      }
      .ols-table th {
        background: var(--ols-canvas);
        color: var(--ols-muted);
        font-weight: 650;
        white-space: nowrap;
      }
      .ols-table tr:last-child td { border-bottom: 0; }
      .ols-table tbody tr:hover td { background: var(--bg-hover, #edf2f7); }
      .ols-table tr.is-hi td { background: var(--ols-accent-bg); }
      .ols-whatif-card {
        border: 1px solid var(--ols-border);
        border-top: 3px solid var(--ols-border);
        background: var(--ols-paper);
        border-radius: 9px;
        padding: 10px 12px;
        cursor: pointer;
        text-align: left;
        width: 100%;
        min-width: 0;
        transition: border-color 140ms ease, background-color 140ms ease;
      }
      .ols-whatif-card:hover { border-color: var(--ols-accent); }
      .ols-whatif-card.active {
        border-color: var(--ev-d);
        border-top-color: var(--ev-d);
        background: var(--ev-d-bg);
      }
      @container (max-width: 820px) {
        .ols-step-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        .ols-metric-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .ols-grid-3, .ols-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @container (max-width: 580px) {
        .ols-head, .ols-bar, .ols-stage, .ols-foot, .ols-sub { padding-inline: 14px; }
        .ols-grid-2, .ols-grid-3, .ols-grid-4 { grid-template-columns: minmax(0, 1fr); }
        .ols-step-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .ols-bar-row { grid-template-columns: 98px minmax(0, 1fr) auto; gap: 7px; font-size: 11.4px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .ols-bar-seg, .ols-pill, .ols-tab, .ols-tbtn, .ols-step-cell, .ols-whatif-card {
          transition: none !important;
        }
      }
      /* Compact model/framework pill strip inside flagship #omni-flow */
      #omni-flow .of-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding: 10px var(--pad);
        background: var(--paper);
        border-bottom: 1px solid var(--border);
      }
      #omni-flow .of-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        min-width: 0;
      }
      #omni-flow .of-pill {
        border: 1px solid var(--border);
        background: var(--paper);
        color: var(--muted);
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 550;
        line-height: 1.38;
        transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
      }
      #omni-flow .of-pill:hover {
        border-color: var(--cobalt);
        color: var(--ink);
      }
      #omni-flow .of-pill[aria-pressed="true"] {
        background: color-mix(in srgb, var(--cobalt) 10%, var(--paper));
        border-color: var(--cobalt);
        color: var(--cobalt);
        font-weight: 650;
      }
      #omni-flow .of-stage-code {
        font: 700 20px/1.15 var(--mono);
        letter-spacing: -0.03em;
        color: var(--cobalt);
      }
      #omni-flow .extra-detail-body {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--border);
        color: var(--muted);
        line-height: 1.65;
      }
      #omni-flow .extra-detail-body code {
        font-family: var(--mono);
        font-size: 11.5px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--canvas);
        border: 1px solid var(--border);
        color: var(--ink);
      }
      #omni-flow .extra-detail-body b { color: var(--ink); }
      .layer-notes nav button {
        border: 0;
        background: transparent;
        color: var(--accent, #1456c8);
        font: inherit;
        cursor: pointer;
        padding: 0;
      }
      .layer-notes nav button:hover { text-decoration: underline; }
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
          .map((c) => `<button type="button" class="ols-ch-link" data-ol-ch="${esc(c)}">${ICO.arrow}<span>${esc(this.label(c))}</span></button>`)
          .join("");
      },
      bind(root) {
        root.querySelectorAll("[data-ol-ch]").forEach((btn) => {
          btn.addEventListener("click", () => this.open(btn.dataset.olCh));
        });
      },
    };
  }

  function renderStackedBar(label, valueText, segments) {
    const segHtml = segments
      .map(([pct, color]) => `<i class="ols-bar-seg" style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%;background:${color}"></i>`)
      .join("");
    return `<div class="ols-bar-row">
      <span>${esc(label)}</span>
      <div class="ols-bar-track">${segHtml}</div>
      <b>${valueText}</b>
    </div>`;
  }

  // =========================================================================
  // LAB 1: topology — Flagship DeepSeek #omni-flow Isometric 3D Hardware Workbench
  // =========================================================================
  function renderTopologyLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const MODELS = {
      qwen3_omni: {
        name: "Qwen3-Omni 30B-A3B",
        summary: "此处只画三个计算阶段与协调器。完整的编码分支、预热与收尾请看总览。",
        chapters: ["00_总览与技术地图", "02_vLLM-Omni演进与Stage_Graph范式", "09_SGLang-Omni源码调用链与Pipeline内部机制"],
        views: {
          sglang: {
            headline: "SGLang-Omni · speech-colocated 单卡共置",
            kpi: "14.4 req/s · p95 TTFA 0.41 s",
            metrics: "1×H200，C=16，SeedTTS EN 256 条子集，Thinker 上限 256 tokens，流式 14.4 req/s、p95 TTFA 0.41 s [B]",
            stages: [
              { id: "S0", kind: "b", die: "S0", short: "Thinker", title: "Stage · thinker", sub: "30B-A3B MoE", gpuGroup: "GPU 0", commGroup: "Proc: thinker", proc: "process: thinker (r=1)", gpu: "GPU 0", sched: "OmniScheduler (RadixCache)", sync: "Bufferable Stream", bottle: "Prefill / 长上下文 KV", insight: "单卡示例中，Thinker 在 GPU 0 产出文本和多模态表示。跨进程且满足条件时，直接传递 CUDA 存储句柄。", detail: "<code>ThinkerModelRunner</code> 注入音视频与 deepstack 嵌入；禁用上游 <code>event_loop_overlap</code> 严格对齐 chunk 边界。" },
              { id: "S1", kind: "t", die: "S1", short: "Talker+MTP", title: "Stage · talker_ar (融合)", sub: "16 组码本 · 5 层预测器", gpuGroup: "GPU 0", commGroup: "同进程 LOCAL_OBJ", proc: "process: talker_ar", gpu: "GPU 0", sched: "QwenTalkerModelRunner", sync: "Per-step Feedback 内聚", bottle: "帧内预测无需进程往返", insight: "SPG 原则将逐拍强反馈的 Talker 与 Code Predictor 融合为 <b class=\"top\">talker_ar</b> 单 Stage，零跨进程往返。", detail: "首组由 Talker 预测，预测器补其余 15 组。此例为 Qwen3-Omni-30B-A3B-Instruct。" },
              { id: "S2", kind: "k", die: "S2", short: "Code2Wav", title: "Stage · code2wav", sub: "200M · priority stream", gpuGroup: "GPU 0", commGroup: "同进程 LOCAL_OBJ", proc: "process: talker_ar", gpu: "与 Talker 同卡共享", sched: "Code2WavScheduler (3 消息)", sync: "new_req / chunk / done", bottle: "优先级流防时间片抖动", insight: "与 <b class=\"top\">talker_ar</b> 同进程共享 CUDA Context，经 <b class=\"key\">码本帧ECT</b> 零序列化直收码本，在 priority stream 合成 24 kHz PCM。", detail: "同进程可传对象引用。大音频回传 Coordinator 的 ZMQ 双帧 copy=False 仅描述发送端。" },
              { id: "CTRL", kind: "v", die: "IO", short: "Coordinator", title: "Coordinator + Stage IO", sub: "固定 βₐ · 1 GiB 驱逐", gpuGroup: "CPU 控制面", commGroup: "ZMQ 控制面", proc: "Main Coordinator", gpu: "CPU Control Plane", sched: "AggregatedInput + lane_tails", sync: "ZMQ PUSH/PULL + Abort", bottle: "全管线 fail-fast", insight: "存在复制进程时，准入期固化请求副本绑定 <b class=\"draft\">βₐ</b> 与单调 <b>generation</b>；全局音频积压超 <b>1 GiB</b> 整条驱逐最久空闲流，绝不丢单块。", detail: "流积压超限时按 reader_idle_since_s 优先结束最久未读的整条流。语音 SSE 首包前可返回 HTTP 503，已发音频则在流内报告 partial_audio 和 discard。" },
            ],
            edges: [
              { from: 0, to: 1, label: "隐藏行 / 词号", color: "t", dashed: false, tier: "Direct / 64 KiB Pooled CudaIpcRelay", sync: "Bufferable Stream", detail: "多模态首块可带隐藏行与位置，之后通常只发词号。首块和后续小张量可能走不同传输分支，满足条件时才走直接 IPC。" },
              { from: 1, to: 2, label: "码本帧", color: "k", dashed: false, tier: "LocalStageDispatcher (Python Ref)", sync: "零序列化 · 无 ZMQ · 无 ACK", detail: "共置时码本可用本地对象交接。codes_ready_event 标记设备写入进度，Python 对象到达时写入可能还没完成。" },
              { from: 3, to: 0, label: "准入", color: "b", dashed: true, tier: "ZMQ PUSH/PULL 控制面", sync: "Control-before-wait", detail: "实际入口是 preprocessing。图中虚线概括控制关系。有复制时按进程选定副本，避免后续词号落到没有首块的实例。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · 3×GPU StagePool 异步分块（1×Thinker + 2×Talker/Code2Wav）",
            kpi: "11.7 req/s (5.42×) · TTFP 632 ms",
            metrics: "三张 GPU · Seed-TTS EN · C=64 · 11.7 req/s（相对 Batch 5.42×） · TTFP 632 ms · RTF 0.47 [B]",
            stages: [
              { id: "S0", kind: "b", die: "S0", short: "Thinker", title: "Stage 0 · Thinker", sub: "30B-A3B MoE · GPU 0", gpuGroup: "GPU 0", commGroup: "D2H2D SHM", proc: "Stage0 EngineCore (MRv2)", gpu: "GPU 0 (1× Replica)", sched: "OmniARScheduler + Prefix Cache", sync: "Bufferable Stream (O(1))", bottle: "关注准入及交接等待", insight: "唯一开启 <b class=\"cobalt\">Prefix Cache</b> 的阶段，外层 <code>CUDAGraphWrapper</code>；Chunk 0 后每步只传单行 <b>O(1) embed.decode</b>。", detail: "报告表 6–7 的另一组 H100 定长实验，C=32 时 RTF 为 0.630 与 0.732。定位瓶颈还须队列和 GPU 轨迹。" },
              { id: "S1", kind: "t", die: "S1", short: "Talker 2×", title: "Stage 1 · Talker R0/R1", sub: "3B-A0.3B + 5L MTP", gpuGroup: "GPU 1/2", commGroup: "D2H2D SHM", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2", sched: "OmniARScheduler (recompute=fail)", sync: "Async Chunk (4→25f + 25ctx)", bottle: "AsyncOut 压气泡 2.8ms→41µs", insight: "局部追踪中，Talker 步间空隙从 2.8 ms 减至 41 µs。不能仅据客户端并发推断实际解码批大小。", detail: "Talker 侧执行 text_projection 和 hidden_projection。reserved_blocks 降低抢占风险，recompute_preemption=fail 表示不能恢复时终止该请求。" },
              { id: "S2", kind: "k", die: "S2", short: "Code2Wav 2×", title: "Stage 2 · Code2Wav R0/R1", sub: "分块解码 · 24 kHz", gpuGroup: "GPU 1/2", commGroup: "D2H2D SHM", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2 共置", sched: "OmniGenerationScheduler", sync: "流式 24 kHz PCM", bottle: "与 LLM 互补的卷积计算", insight: "首块 4 帧对应 320 ms 音频。示例中稳态每 25 帧合成一块，再裁掉重复的左上下文。", detail: "图表测得 C=1 加异步输出后 TTFP 为 121 ms，继续扩副本为 129 ms。" },
              { id: "CTRL", kind: "v", die: "ORC", short: "Orchestrator", title: "Orchestrator (PR #8675)", sub: "事件驱动控制面 · 故障摘除", gpuGroup: "CPU 控制面", commGroup: "事件驱动", proc: "AsyncOmniEngine Process", gpu: "CPU Control Plane", sched: "modality-set completion", sync: "_prewarm_async_chunk_stages", bottle: "零大张量数据面接触", insight: "先让下游进入 WAITING_FOR_CHUNK。独立副本故障且有健康副本时可局部摘除，共享权重组有不同的失败边界。", detail: "执行粘性亲和路由、纯文本 Shortcut 与 <code>modality-set completion</code> 全部终态排空屏障。" },
            ],
            edges: [
              { from: 0, to: 1, label: "语义增量", color: "t", dashed: false, tier: "SharedMemoryConnector (D2H2D)", sync: "per-step embed.decode", detail: "图示的 SharedMemoryConnector 经过主机。Mooncake TE 等后端还需看设备池配置和载荷。" },
              { from: 1, to: 2, label: "码本与历史", color: "k", dashed: false, tier: "SharedMemoryConnector (D2H2D)", sync: "Async Chunk (chunked)", detail: "标准 CUDA 合并配置关闭 ramp，首窗 4 帧，第二个完整窗含 4 帧历史和 25 帧新增。更换部署文件后应重查窗口。" },
              { from: 3, to: 0, label: "提交入口", color: "b", dashed: true, tier: "Event-Driven Control", sync: "PR #8675 事件唤醒", detail: "事件驱动控制面唤醒下游。独立副本与共享权重组的故障处理不同。" },
            ],
          },
        },
      },
      fish_s2: {
        name: "Fish Audio S2 Pro",
        summary: "纯 TTS Dual AR 标杆：Slow AR (36L) 沿时间轴推进，Fast AR (4L) 帧内嵌套 9 步补全 10 层 RVQ。",
        chapters: ["01_全模态模型解剖与计算特征", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"],
        views: {
          sglang: {
            headline: "SGLang-Omni · PR #153 统一单 CUDA Graph（Slow + Sampling + Fast 9 步）",
            kpi: "主干单图 88 tok/s",
            metrics: "主干独立消融，不含声码器。Eager 55.6，单图 88，叠加局部或全模型编译分别 121 和 126 tok/s [B]",
            stages: [
              { id: "S0", kind: "b", die: "PRE", short: "预处理", title: "preprocessing", sub: "参考音频编码与输入准备", gpuGroup: "GPU 0", commGroup: "预处理进程", proc: "preprocessing", gpu: "GPU 0", sched: "create_preprocessing_executor", sync: "请求级", bottle: "参考音频与输入长度", insight: "此配置把 GPU 预处理放在独立进程，参考音频的编码与文本准备先于语音生成。", detail: "预处理的显存预留独立计算，GPU 预处理不与流水线阶段共用进程。" },
              { id: "S1", kind: "t", die: "DUAL", short: "Dual-AR", title: "tts_engine", sub: "Slow + Sampling + Fast", gpuGroup: "GPU 0", commGroup: "pipeline", proc: "pipeline", gpu: "GPU 0", sched: "FishS2ProModelRunner", sync: "帧内补全", bottle: "短步骤的发射开销", insight: "一张图覆盖 Slow AR、采样与 Fast AR。主干纯 eager 为 55.6 tok/s，单图为 88，叠加全模型编译为 126。", detail: "当前实现允许语义 token 按概率采样，残差码本取 argmax。码本嵌入求和后与语义嵌入相加，再乘 vq_scale。" },
              { id: "S2", kind: "k", die: "DAC", short: "Vocoder", title: "vocoder", sub: "流式解码 DAC", gpuGroup: "GPU 0", commGroup: "pipeline", proc: "pipeline", gpu: "GPU 0", sched: "S2ProVocoderScheduler", sync: "流式 PCM 音频块", bottle: "声码器分块", insight: "声码器将分帧码本合成为音频。主干 tok/s 不包括这一阶段。", detail: "不同模型的每帧音频时长可能不同，不能直接比较 token 吞吐。" },
            ],
            edges: [
              { from: 0, to: 1, label: "输入交接", color: "b", dashed: false, tier: "跨进程", sync: "请求级", detail: "预处理完成后由 tts_engine 接收上下文。" },
              { from: 1, to: 2, label: "码本流", color: "k", dashed: false, tier: "同进程", sync: "Bufferable Stream", detail: "声码器与生成引擎同属 pipeline 进程，可在收到完整请求前消费流块。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Stage Graph AR + Generation 解耦视图",
            kpi: "AR + Generation 两阶段",
            metrics: "AR Stage 承载 Slow+Fast 解码，Generation Stage 承载 Vocoder，经 SHM 异步分块连接",
            stages: [
              { id: "S0", kind: "b", die: "AR", short: "AR Worker", title: "Stage 0 · AR Worker (MRv2)", sub: "Slow AR 与帧内补全", gpuGroup: "GPU 0", commGroup: "D2H2D SHM", proc: "StagePool Replica", gpu: "1×GPU", sched: "OmniARScheduler", sync: "Async Chunk", bottle: "D2H2D 跨阶段边界", insight: "本视图展示 AR 与波形重建分阶段、共享内存交接的配置。", detail: "与另一套运行时对比需要固定生成长度、声码器、硬件和采样参数。" },
              { id: "S1", kind: "k", die: "VOC", short: "Vocoder", title: "Stage 1 · Generation Worker", sub: "DAC 波形重建", gpuGroup: "GPU 0", commGroup: "D2H2D SHM", proc: "StagePool Replica", gpu: "GPU 0", sched: "OmniGenerationScheduler", sync: "流式 PCM 输出", bottle: "SHM 序列化开销", insight: "本配置的 DAC 阶段 max_num_seqs=1，按分块音频码本合成 PCM。", detail: "经由 Host SHM 中转码本块，支持 <code>OmniRunnerDataPlane</code> 异步读写。" },
            ],
            edges: [
              { from: 0, to: 1, label: "SharedMemoryConnector", color: "t", dashed: false, tier: "OmniConnector (D2H2D)", sync: "Async Chunk", detail: "经由 POSIX 共享内存中转帧码本块。" },
            ],
          },
        },
      },
      qwen3_tts: {
        name: "Qwen3-TTS 1.7B",
        summary: "独立副本、CUDA MPS 与 IPC 权重共享需分别确认。",
        chapters: ["04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理"],
        views: {
          sglang: {
            headline: "SGLang-Omni · 单卡 3 副本，各自加载权重",
            kpi: "H200 · C=96 流式 1.60×",
            metrics: "H200 流式 C=96 三副本相对单副本 1.60× [B]。图示 MPS 为可选调度方式，未单独测定其贡献。",
            stages: [
              { id: "RT", kind: "k", die: "IO", short: "准入路由", title: "Coordinator", sub: "请求选择一个副本", gpuGroup: "CPU", commGroup: "副本绑定", proc: "Coordinator", gpu: "CPU", sched: "请求级路由", sync: "固定副本", bottle: "负载均衡", insight: "每个请求只交给一个副本。此版 Qwen3TTSTalker 未进入共享白名单，三个副本按三份权重预算。", detail: "同卡复制增加独立进程，CUDA MPS 可并发调度多个上下文。只有通过白名单和部署约束的模型才能用 IPC 共享只读权重。" },
              { id: "R0", kind: "b", die: "r0", short: "Replica 0", title: "Replica 0", sub: "独立权重 + 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "MPS 可选", proc: "进程 r0", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "发射与排队", insight: "单副本在 C=16 的样本中 GPU-busy 约 27%（7.2 / 26.9 ms）。这是另一组负载的诊断信息。", detail: "每副本保有私有 KV Cache、CUDA Graph 与 Sampler，互不干扰。" },
              { id: "R1", kind: "t", die: "r1", short: "Replica 1", title: "Replica 1", sub: "独立权重 + 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "MPS 可选", proc: "进程 r1", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "发射与排队", insight: "MPS 允许不同进程的上下文并发，是否提速需在同一工作负载下开关 MPS 做对照。", detail: "SPG 实证：同进程 Vocoder 开 CUDA Graph 提 +7.0%–9.7%，迁至独立进程则变中性——证明底层优化与拓扑强耦合。" },
              { id: "R2", kind: "b", die: "r2", short: "Replica 2", title: "Replica 2", sub: "独立权重 + 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "MPS 可选", proc: "进程 r2", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "发射与排队", insight: "H200 上 C=96 三副本的流式吞吐是单副本的 1.60×。该比较没有单独识别 IPC 收益。", detail: "每份权重、KV、图与请求状态独立计费。共享演示请在 Lab 2 选择 MOSS。" },
            ],
            edges: [
              ...[1, 2, 3].map(i => ({ from: 0, to: i, label: `绑定 r${i-1}`, color: "t", dashed: true,
                tier: "请求路由", sync: "固定副本", detail: "三个副本平行接收请求，副本间不串行移交权重。" })),
            ],
          },
          vllm: {
            headline: "vLLM-Omni · CustomVoice 单卡融合与双卡分离",
            kpi: "612.1 vs 234.6 s/s (2.61×)",
            metrics: "H200 Seed-TTS EN C=64: 1-GPU 融合 612.1 vs 2-GPU 分离 234.6 audio s/s (2.61×) [B]",
            stages: [
              { id: "FUSE", kind: "k", die: "1GPU", short: "1-GPU 融合", title: "1-GPU 融合", sub: "Talker + Vocoder 共置单卡", gpuGroup: "1×H200 (省 50% 卡)", commGroup: "单卡共置", proc: "单卡 MRv2", gpu: "1×H200", sched: "OmniARScheduler + AsyncChunk", sync: "同卡低延迟", bottle: "TTFP 29.1 ms · RTF 0.100", insight: "表 8 的 CustomVoice 配置在 C=64 测得 612.1 audio s/s。", detail: "同一模型有多种部署方式。比较时需固定任务、并发和语音条件。" },
              { id: "DIS", kind: "t", die: "2GPU", short: "2-GPU 分离", title: "2-GPU 分离", sub: "GPU 0 Talker + GPU 1 Vocoder", gpuGroup: "2×H200", commGroup: "跨卡 D2H2D 税", proc: "双卡双进程 D2H2D", gpu: "2×H200", sched: "跨卡 SHM/RDMA 中转", sync: "高频小块 D2H2D", bottle: "TTFP 恶化 4.17× (121.3 ms)", insight: "表 8 同任务双卡分离为 234.6 audio s/s。该差值还包含调度与执行配置差异。", detail: "比较的是两套部署，无法单独估计传输成本。" },
            ],
            edges: [
              { from: 0, to: 1, label: "两种配置对照", color: "k", dashed: true, tier: "Table 8 实证对照", sync: "C=64 612.1 vs 234.6", detail: "虚线仅表示两组实验的比较，不是串联执行。" },
            ],
          },
        },
      },
      hunyuan_img: {
        name: "HunyuanImage-3.0",
        summary: "原生 KV 连接器传递 AR 条件页，接收端由调度器管理。",
        chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "05_Diffusion_Runtime与Continuous_Batching", "07_Diffusion_Sequence_Parallel与异构硬件实现"],
        views: {
          vllm: {
            headline: "vLLM-Omni · 原生 MooncakeConnector 与调度器分页",
            kpi: "每副本 TP=2 · TCP",
            metrics: "HunyuanImage 配置示例 [A]。每阶段 2 副本，每副本 TP=2。未关联其他配置的性能数据。",
            stages: [
              { id: "S0", kind: "b", die: "AR", short: "AR Stage", title: "Stage 0 · AR Stage", sub: "语义理解与条件编码", gpuGroup: "GPU 0–3", commGroup: "kv_producer", proc: "AR EngineCore (MRv2)", gpu: "GPU 0–3 · TP=2", sched: "OmniARScheduler", sync: "原生 KV Connector", bottle: "Prefill Compute", insight: "将多模态理解上下文保留在 <b class=\"cobalt\">AR 块表</b>，不退化为有损文本 prompt，保留完整跨模态表征。", detail: "kv_transfer_config 指定 MooncakeConnector，生产端发布页传输信息。此例传输协议为 TCP。" },
              { id: "S1", kind: "v", die: "DiT", short: "Diffusion DiT", title: "Stage 1 · Diffusion Stage", sub: "DiT + Diffusion Paged KV", gpuGroup: "GPU 4–7", commGroup: "kv_consumer", proc: "DiffusionEngine + mp Worker", gpu: "GPU 4–7 · TP=2", sched: "RequestScheduler", sync: "DiffusionSchedulerOutput", bottle: "高分 DiT 算力与显存", insight: "DiT 端使用 paged_scheduler 预留目标页，由原生连接器导入 AR 缓存。", detail: "接收端不调用旧版 OmniKVTransferManager 收取 past_key_values，不能同时启用旧式 need_recv_cache。" },
              { id: "S2", kind: "k", die: "OUT", short: "图像输出", title: "解码与结果回传", sub: "mp 执行器", gpuGroup: "GPU 4–7", commGroup: "执行器回传", proc: "mp Executor", gpu: "GPU 4–7", sched: "执行结果", sync: "按请求交付", bottle: "输出阶段", insight: "图像回传与 AR 条件页导入是两个独立边界。", detail: "mp 支持异步输出时，COMPUTE_DONE 和 OUTPUT_READY 分开。这里不假设已启用。" },
            ],
            edges: [
              { from: 0, to: 1, label: "AR→DiT Paged KV", color: "b", dashed: false, tier: "原生 kv_transfer_config", sync: "producer / consumer", detail: "旧版 omni_kv_config 收发与本例原生路径互斥。GLM-Image 则传 prior_token_ids。" },
              { from: 1, to: 2, label: "结果回传", color: "k", dashed: false, tier: "mp Executor", sync: "请求完成", detail: "结果回传的时序由输出模式决定。" },
            ],
          },
          sglang: {
            headline: "SGLang-Omni · 独立对照 Cosmos3 的循环图",
            kpi: "机制对照 · 非 Hunyuan 实测",
            metrics: "不同模型的编排方式对照 [A]，不能据此排名。",
            stages: [
              { id: "UMM", kind: "t", die: "UMM", short: "UMMController", title: "UMMController (交替理解-生成)", sub: "orchestrator ↔ reasoner/gen", gpuGroup: "CUDA GPU", commGroup: "UMMAdapter", proc: "UMM Stage Scheduler", gpu: "CUDA GPU", sched: "UMMAdapter (4 回调)", sync: "并行多 phase · 模型序暂存", bottle: "主动卸荷 shed() HTTP 503", insight: "Cosmos3 通过 orchestrator 在 reasoner 和 generation 之间调度。这是另一个模型的示例。", detail: "跨阶段回边通过 max_dispatches 约束。" },
              { id: "SEL", kind: "b", die: "DiT", short: "分派与返回", title: "Reasoner / Generation", sub: "返回 orchestrator", gpuGroup: "GPU 0", commGroup: "控制器回边", proc: "独立进程", gpu: "按配置放置", sched: "阶段内部调度", sync: "有界分派", bottle: "阶段交接", insight: "配置可以包含回边。前馈 DAG 的解释适用于特定建模假设。", detail: "Reasoner 或 Generation 的结果返回控制器，再决定后续动作。" },
            ],
            edges: [
              { from: 0, to: 1, label: "有界分派", color: "b", dashed: true, tier: "Cosmos3", sync: "派发后返回", detail: "下一阶段可重新指向 orchestrator。" },
            ],
          },
        },
      },
      minicpm_o: {
        name: "MiniCPM-o 4.5",
        summary: "原生全双工代表：单模型连续按 unit/frame 推进 s(t)→s(t+1)，附和与背景人声下继续说话率分别为 96% 和 84%。",
        chapters: ["11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        views: {
          sglang: {
            headline: "SGLang-Omni · /v1/realtime → Interactive Graph → Persistent Session → SPG",
            kpi: "重叠 85.6% · 附和 96% · 8 并发",
            metrics: "Full-Duplex-Bench: 重叠 85.6% · 附和 96% · 背景 84% · 1×H200 8 并发 [B]",
            stages: [
              { id: "G0", kind: "b", die: "WS", short: "Interactive Graph", title: "Interactive Graph (/v1/realtime)", sub: "单 Node 连续推进 s(t)→s(t+1)", gpuGroup: "CPU 编排层", commGroup: "drop-oldest 反馈边", proc: "Realtime WS Server", gpu: "CPU Orchestration", sched: "Data / Control / Feedback 边", sync: "1 s 自然输出块节拍", bottle: "误追赶 1 s 块致语速畸变", insight: "以单一 <b class=\"cobalt\">/v1/realtime</b> 统一编排 Native / Turn-Based / Cascaded 三范式，支持旁路异步慢思考工具。", detail: "有界缓冲 + 追赶播放 + 超限跳帧守住实时新鲜度。" },
              { id: "PS", kind: "t", die: "SES", short: "Persistent Session", title: "Persistent Session", sub: "旧回复过滤与播放进度", gpuGroup: "跨轮状态层", commGroup: "drop-oldest 反馈边", proc: "SessionScheduler", gpu: "跨轮次状态机", sched: "单 Session 单游标串行", sync: "drop-oldest 进度回传", bottle: "截断文本 ≠ 回滚声学 KV", insight: "按回复标识过滤迟到块。对外截断事件 conversation.item.truncate 使用 event_id、item_id、content_index 和 audio_end_ms。", detail: "级联模型的前缀对齐策略不代表原生模型的 KV 回滚能力。" },
              { id: "SPG", kind: "k", die: "SPG", short: "SPG Native", title: "SPG Native Execution", sub: "1×H200 · 实时 SLA 8 并发", gpuGroup: "1×H200", commGroup: "Direct IPC", proc: "SPG Model Group", gpu: "1×H200 (late 率 ≤ 1%)", sched: "OmniScheduler", sync: "单 unit ≤ 1 s 截止期", bottle: "持续监听算力 (停止 1.61 s)", insight: "单会话录制重叠处理恰当率 85.6%、附和继续率 96%。另一次容量测试在 1×H200 上达到 8 并发。", detail: "这里的实时容量按客户端单元延迟和失败率单独评估。" },
            ],
            edges: [
              { from: 0, to: 1, label: "drop-oldest 反馈", color: "t", dashed: true, tier: "Non-blocking Bounded Edge", sync: "新覆盖旧防死锁", detail: "播放进度回传构成有环图，<code>drop-oldest</code> 保证永不反压阻塞音频生产者。" },
              { from: 1, to: 2, label: "截断与取消", color: "k", dashed: false, tier: "ZMQ Control + Direct IPC", sync: "按模型能力取消", detail: "播放进度与内部取消标识分开处理。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Session-Oriented Control + /v1/duplex (Experimental)",
            kpi: "Epoch Fence · WER 回归门禁",
            metrics: "2026-10 审计：早期实验 MRv2 13% 停机失败致 WER 12.9% vs V1 1.6%（上线须跑 WER 回归）[B]",
            stages: [
              { id: "SC", kind: "v", die: "SES", short: "Session Control", title: "Session-Oriented Control", sub: "open / update / signal / close", gpuGroup: "Orchestrator", commGroup: "Epoch Fence", proc: "Orchestrator Extension", gpu: "硬并发上限准入", sched: "Epoch / Turn Fences", sync: "丢弃旧轮次迟到片段", bottle: "/v1/duplex 标注 experimental", insight: "在 Orchestrator 上叠加 <b class=\"draft\">Typed Session-State Layer</b>，与 <code>Engine KV Pool</code> 显式分权，兼顾世界模型与 VLA 机器人。", detail: "同期版本中，MiniCPM 自动回复可取消旧输出，参考播放 ACK 回退未播放状态。" },
              { id: "WER", kind: "t", die: "QA", short: "WER 回归门禁", title: "版本回归门禁警示", sub: "commit ee8fdab1d 透明审计", gpuGroup: "H200 验证", commGroup: "Epoch Fence", proc: "V1 vs MRv2 回归监控", gpu: "H200 基准验证", sched: "停机检测门禁", sync: "音频终态判定", bottle: "升级务必跑全量 WER 校验", insight: "2026-10 报告透明披露早期实验 MRv2 出现 <b class=\"top\">13% 停机失败</b>（WER 12.9% vs V1 1.6%）；2026-12 转正后上线仍须做 WER 回归。", detail: "体现全书“版本演进与口径透明”的工程底线。" },
            ],
            edges: [
              { from: 0, to: 1, label: "Epoch Fence 隔离", color: "t", dashed: true, tier: "Orchestrator Session State", sync: "单调轮次栅栏", detail: "阻止并发流中旧轮次迟到音频污染新轮次。" },
            ],
          },
        },
      },
    };

    let curModel = "qwen3_omni";
    let curFw = "sglang";
    let curIdx = 0;
    let lens = "path";
    let infoDrawer = "";
    let selEdgeIdx = 0;
    let speed = 1;
    let timer = null;

    const f = (x) => Math.round(x * 100) / 100;
    const pts = (a) => a.map((p) => p.map(f).join(",")).join(" ");
    const poly = (a, fill, extra = "") => `<polygon points="${pts(a)}" fill="${fill}" ${extra}/>`;
    const svgLine = (d, c, w = 1, attrs = "") =>
      `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>`;
    const dot = (x, y, r, c, extra = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" ${extra}/>`;
    const word = (x, y, s, c = "var(--ink)", size = 13, weight = 560, font = "", anchor = "middle") =>
      `<text x="${f(x)}" y="${f(y)}" fill="${c}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" style="${font ? "font-family:" + font : ""}">${esc(s)}</text>`;

    const colorMap = { k: "var(--key)", t: "var(--top)", b: "var(--cobalt)", v: "var(--draft)" };
    const grad = (s) => "url(#of-" + s + ")";
    const iso = (u, v, z = 0) => [u - v, (u + v) * 0.45 - z];
    const quad = (u, v, size, z) =>
      [[u, v], [u + size, v], [u + size, v + size], [u, v + size]].map(([a, b]) => iso(a, b, z));

    const defs = `<defs><filter id="of-s" x="-60%" y="-60%" width="220%" height="250%"><feGaussianBlur stdDeviation="6.5"/></filter>
      ${[["k", "var(--key)"], ["t", "var(--top)"], ["b", "var(--cobalt)"], ["v", "var(--draft)"]].map(([id, c]) =>
        `<marker id="of-${id}" markerWidth="10" markerHeight="10" refX="8.5" refY="5" markerUnits="userSpaceOnUse" orient="auto"><path d="M2 1.2 L8.5 5 L2 8.8" fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></marker>`
      ).join("")}
      ${Object.entries({
        kt: ["#a7ffef", "#2fd2ba", "#00a49e"],
        kl: ["#11b4a5", "#047673"],
        kr: ["#088780", "#004e56"],
        tt: ["#fff1b1", "#ffc04d", "#f2861d"],
        tl: ["#ffae37", "#cb6210"],
        tr: ["#db700a", "#934311"],
        bt: ["#9dd8ff", "#3d90ff", "#1b55cf"],
        bl: ["#3183fc", "#1346b4"],
        br: ["#114db1", "#0a2665"],
        die: ["#2569e4", "#0a2c88", "#071e62"],
        vl: ["#9372eb", "#5537a5"],
        vr: ["#7355c1", "#3e297a"],
        vt: ["#e4d9ff", "#bc97fb", "#8156f3"],
        grey: ["#e1ebf8", "#97b1d1", "#7994bd"],
      }).map(([id, colors]) =>
        `<linearGradient id="of-${id}" x1="0" y1="0" x2=".85" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>`
      ).join("")}
    </defs>`;

    const tile = (r, z, h, kind, opacity = 1, roof = "") => {
      const l = [-r, -z], a = [0, r * 0.45 - z], b = [r, -z], lo = [-r, h - z], ao = [0, r * 0.45 + h - z], bo = [r, h - z];
      return (
        `<g opacity="${opacity}" stroke-linejoin="round">` +
        poly([l, a, ao, lo], grad(kind + "l")) +
        poly([a, b, bo, ao], grad(kind + "r")) +
        poly([l, [0, -r * 0.45 - z], b, a], grad(roof || kind + "t"), 'stroke="#e5faff" stroke-opacity=".75" stroke-width=".9"') +
        svgLine(`M${-r} ${h - z - 0.8}l${r} ${r * 0.45} ${r} ${-r * 0.45}`, "white", 0.9, 'opacity=".32"') +
        "</g>"
      );
    };

    // Isometric 3D hardware chips ported directly from DeepSeek layer-lab.js
    function solid(kind, x, y, r, label) {
      let a = `<g transform="translate(${f(x)} ${f(y)}) scale(${f(r / 100)})">`;
      a += poly(quad(-49, -49, 98, -38), "#193963", 'filter="url(#of-s)" opacity=".24"');
      const slots = (z, count, c) => {
        let s = "";
        for (let j = 0; j < count; j++) {
          const sx = 8 + j * (82 / count);
          s += svgLine(`M${sx} ${45 - 0.45 * sx - z + 2}l0 3.5`, c, 1.7, 'opacity=".85"');
        }
        return s;
      };
      if (kind === "k" || kind === "v") {
        for (let j = 0; j < 4; j++) {
          const z = -20 + j * 15;
          a += tile(98, z, 10, kind) + slots(z, 13, kind === "k" ? "#60ffda" : "#cdb9ff");
          a += svgLine(`M-83 ${11 - z}l46 20.7`, "#faffff", 1.8, 'opacity=".78"');
          for (let k = 0; k < 3; k++) a += dot(-22 + 5 * k, 38 - z + 2.25 * k, 1.2, "#c2fff0");
        }
        a += poly(quad(-43, -43, 86, 25), "none", 'stroke="#e1ffff" stroke-opacity=".86"');
        for (let j = 0; j < 7; j++) {
          for (let i = 0; i < 7; i++) {
            const emph = (j === 1 || j === 4 || j === 5) && i % 4 !== 1;
            a += poly(
              quad(-39 + i * 11.4, -39 + j * 11.4, 9.1, 25.6),
              emph ? "#f1ffff" : kind === "k" ? "#007870" : "#6241b2",
              `opacity="${emph ? 0.86 : 0.42}"`
            );
          }
        }
      } else if (kind === "t") {
        a += tile(98, -18, 11, "t") + slots(-18, 16, "#ffe798") + tile(98, -3, 11, "t");
        for (let j = 0; j < 8; j++) {
          for (let i = 0; i < 8; i++) {
            const u = -42 + i * 10.8, v = -42 + j * 10.8;
            a += poly(quad(u, v, 8.6, -2.3), "#b54a05", 'opacity=".52"');
            const emph = [1, 4, 13, 17, 20, 22, 27, 32, 36, 42, 46, 52, 55, 58, 61].includes(j * 8 + i);
            const h = emph ? 15 + ((j + i * 2) % 4) * 5 : 2 + ((i + j) % 3) * 1.5;
            const [l, b, p, d] = quad(u, v, 8.6, h - 3), base = quad(u, v, 8.6, -3);
            a +=
              poly([base[2], base[3], d, p], emph ? "#dd720a" : "#e49a44") +
              poly([p, b, base[1], base[2]], emph ? "#af4d14" : "#d68830") +
              poly([l, b, p, d], emph ? "#fff3b2" : "#ffd16a", 'stroke="#fff5c3" stroke-width=".4"');
          }
        }
        a += svgLine("M-80 16l48 21.6m6 2.7 10 4.5", "#ffda75", 2);
      } else {
        a += tile(99, -18, 11, "b") + slots(-18, 16, "#a1ceff") + tile(99, -2, 12, "b") + slots(-2, 16, "#96d9ff") + tile(99, 14, 12, "b");
        for (let k = 0; k < 4; k++) {
          for (let j = 0; j < 10; j++) {
            const u = -28 + j * 6.2;
            const rot = (x0, y0) => [[x0, y0], [y0, -x0], [-x0, -y0], [-y0, x0]][k];
            const path = [rot(u, -30), rot(u, -34), rot(u * 1.4, -39), rot(u * 1.4, -45)].map(([x0, y0]) => iso(x0, y0, 14.8));
            a += svgLine("M" + pts(path), "#d9f4ff", 1, 'opacity=".88"') + dot(path[3][0], path[3][1], 1.25, "#daedff");
          }
        }
        a += tile(59, 23, 9, "b", 1, "die") + poly(quad(-25, -25, 50, 23.3), "none", 'stroke="#83c9ff" stroke-width="1.4"');
        a += `<g transform="translate(0 -23) matrix(1 .45 -.82 .5 0 0)">` +
          word(0, 6, label || "S0", "#e7fbff", (label || "").length > 3 ? 13 : 19, 700, "var(--mono)") +
          "</g>";
        a += svgLine("M-85 -2l18 8m6 2.8 22 9.9", "#b0faff", 2.2);
      }
      return a + "</g>";
    }

    function route(d, colKey, dashed = false) {
      const c = colorMap[colKey] || "var(--cobalt)";
      let a = svgLine(d, "var(--canvas)", 5) + svgLine(d, c, 1.8, dashed ? 'stroke-dasharray="4 4"' : "");
      a += `<path d="${d}" stroke="none" fill="none" marker-end="url(#of-${colKey})"/>`;
      if (!prefersReducedMotion()) {
        a += `<circle class="pulse" fill="${c}" stroke="var(--paper)" stroke-width="1.2" r="3.4"><animateMotion path="${d}" dur="${dashed ? 2.4 : 3.0}s" repeatCount="indefinite"/></circle>`;
      }
      return a;
    }

    container.innerHTML = `
      <section id="omni-flow" lang="zh-CN" aria-label="Omni-Serving 全模态 SPG 拓扑与数据流">
        <header>
          <div class="lab-name">
            <svg width="31" height="33" viewBox="0 0 32 34" aria-hidden="true">
              <path fill="#1c53c9" d="M1 18 16 11 31 18 31 24 16 32 1 24Z"/>
              <path fill="#2989fe" d="M1 12 16 5 31 12 31 17 16 25 1 17Z"/>
              <path fill="#66c3fb" d="M1 8.5 16 1 31 8.5 16 16Z"/>
              <path d="M1 8.5 16 16 31 8.5V12L16 20 1 12Z" fill="#1268de"/>
              <path d="M16 16 31 8.5V12L16 20ZM16 25 31 17V20L16 28Z" fill="#0a3fa1"/>
            </svg>
            <div>
              <div class="model"><span class="prefix">Lab 1 · </span>Omni-Serving SPG Topology</div>
              <h1>全模态 SPG 拓扑与数据流</h1>
            </div>
          </div>
          <div class="transport">
            <button type="button" data-step="-1" aria-label="上一阶段"><svg viewBox="0 0 20 20"><path d="M5 4v12M15 5l-7 5 7 5Z"/></svg></button>
            <button type="button" data-play><svg viewBox="0 0 20 20"><path d="M5 3.5 16 10 5 16.5Z"/></svg><span>逐阶段播放</span></button>
            <button type="button" data-step="1" aria-label="下一阶段"><svg viewBox="0 0 20 20"><path d="M15 4v12M5 5l7 5-7 5Z"/></svg></button>
            <button type="button" data-speed aria-label="切换播放速度">1×</button>
          </div>
        </header>
        <div class="of-bar">
          <div class="of-pills" data-grp="model">
            ${Object.entries(MODELS).map(([k, v]) => `<button type="button" class="of-pill" data-val="${k}" aria-pressed="${k === curModel}">${esc(v.name)}</button>`).join("")}
          </div>
          <div class="of-pills" data-grp="fw">
            <button type="button" class="of-pill" data-val="sglang" aria-pressed="true">SGLang-Omni SPG</button>
            <button type="button" class="of-pill" data-val="vllm" aria-pressed="false">vLLM-Omni Stage Graph</button>
          </div>
        </div>
        <div class="stage">
          <div class="mode-row">
            <div class="selected-layer">
              <span class="of-stage-code" data-stage-code></span>
              <span class="phase" data-stage-phase></span>
              <span class="mode" data-stage-mode></span>
            </div>
            <div class="lens" role="group" aria-label="观察镜头">
              <button type="button" data-lens="path" aria-pressed="true"><svg viewBox="0 0 18 18"><rect x="2" y="3" width="4" height="4" rx="1"/><rect x="12" y="11" width="4" height="4" rx="1"/><path d="M6 5h5q3 0 3 3v3M12 13H7q-3 0-3-3V7"/></svg>数据路径</button>
              <button type="button" data-lens="resource" aria-pressed="false"><svg viewBox="0 0 18 18"><path d="M9 3v4M3 12V9q0-2 2-2h8q2 0 2 2v3M9 7v5"/><circle cx="3" cy="14" r="1.5"/><circle cx="9" cy="14" r="1.5"/><circle cx="15" cy="14" r="1.5"/></svg>资源/GPU映射</button>
            </div>
          </div>
          <div class="drawing"></div>
          <div class="reading">
            <div class="insight" aria-live="polite"></div>
            <div class="increment"></div>
          </div>
        </div>
        <div class="nav-wrap">
          <div class="rail"></div>
          <div class="markers">
            <div class="roles">
              <span><b style="color:var(--cobalt)">■</b> 主干计算硅片</span>
              <span><b style="color:var(--top)">■</b> 高频合成/会话</span>
              <span><b style="color:var(--key)">■</b> 声码/权重叠片</span>
              <span><b style="color:var(--draft)">■</b> DiT/编排控制</span>
            </div>
            <div class="special">
              <button type="button" data-zoom="1">放大查看 SVG ↗</button>
            </div>
          </div>
        </div>
        <div class="expanders">
          <button type="button" data-info="detail" aria-expanded="false">
            <span class="mini-icon"><svg viewBox="0 0 20 20"><rect x="4" y="4" width="12" height="12" rx="2"/><path d="M8 1v3m4-3v3M8 16v3m4-3v3M1 8h3m-3 4h3m12-4h3m-3 4h3M8 8h4v4H8z"/></svg></span>
            <span class="detail-title"></span>
            <span class="detail-mini"></span>
            <svg class="down" viewBox="0 0 14 14"><path d="m3 5 4 4 4-4"/></svg>
          </button>
          <button type="button" data-info="budget" aria-expanded="false">
            <span class="mini-icon"><svg viewBox="0 0 20 20"><ellipse cx="10" cy="5" rx="7" ry="3"/><path d="M3 5v10c0 4 14 4 14 0V5M3 10c0 4 14 4 14 0"/></svg></span>
            <span>数据边契约与证据</span>
            <b class="budget-mini"></b>
            <svg class="down" viewBox="0 0 14 14"><path d="m3 5 4 4 4-4"/></svg>
          </button>
        </div>
        <div class="extra" hidden></div>
      </section>
      <div class="layer-notes">
        <span data-note-left></span>
        <nav aria-label="相关章节" data-note-nav></nav>
        <span>支持键盘 ← / → 步进 · 点击芯片直达对应阶段</span>
      </div>
    `;

    const app = container.querySelector("#omni-flow");
    const art = app.querySelector(".drawing");

    function stopPlay() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      const pb = app.querySelector("[data-play]");
      if (pb) {
        pb.innerHTML = `<svg viewBox="0 0 20 20"><path d="M5 3.5 16 10 5 16.5Z"/></svg><span>逐阶段播放</span>`;
      }
    }

    function mergeRuns(arr) {
      const runs = [];
      arr.forEach((val, idx) => {
        if (runs.length && runs[runs.length - 1].val === val) {
          runs[runs.length - 1].len++;
        } else {
          runs.push({ val, start: idx + 1, len: 1 });
        }
      });
      return runs;
    }

    // Narrow columns cannot fit two rows of chips, crossing routes and their labels.
    // Keep the endpoints explicit so a fan-out never looks like a chain of replicas.
    function drawCompactTopology(v, w, h) {
      let s = "", hits = "";
      const pitch = h / v.stages.length;
      v.stages.forEach((st, i) => {
        const top = pitch * i, cy = top + pitch / 2;
        const fg = colorMap[st.kind], inset = w < 300 ? 66 : 82;
        if (i === curIdx) {
          s += `<rect x="1" y="${top + 2}" width="${w - 2}" height="${pitch - 4}" rx="10" fill="var(--paper)" stroke="${fg}"/>`;
        }
        s += solid(st.kind, inset / 2, cy, inset * 0.36, st.die);
        s += word(inset, cy - 15, st.id + " · " + st.short, fg, 13, 680, "", "start");
        if (lens === "resource") {
          s += word(inset, cy + 5, st.gpuGroup, "var(--key)", 12, 600, "", "start");
          s += word(inset, cy + 24, st.commGroup, "var(--top)", 12, 560, "", "start");
        } else {
          const edge = v.edges.find(e => e.to === i);
          const source = edge ? v.stages[edge.from].id : "";
          s += word(inset, cy + 5, st.gpu, "var(--muted)", 12, 550, "", "start");
          const label = edge ? source + " → " + st.id + " · " + edge.label : "起点";
          s += word(inset, cy + 24, label, edge ? colorMap[edge.color] : fg, 11.5, 600, "", "start");
        }
        hits += `<button type="button" data-pick="${i}" class="hit" aria-pressed="${i === curIdx}" style="left:0;top:${top + 2}px;width:100%;height:${pitch - 4}px" aria-label="选择 ${esc(st.title)}"></button>`;
      });
      return [s, hits];
    }

    function drawPathLens(v, w, h) {
      const stages = v.stages, n = stages.length;
      const r = Math.min(h * 0.23, w / (n * 3.4), 68);
      const margin = n === 2 ? w * 0.24 : w * 0.13;
      const step = (w - 2 * margin) / (n - 1);
      const cx = stages.map((_, i) => margin + i * step);
      const cy = stages.map(() => h * 0.5);

      let s = "";
      let hits = "";
      const fsLbl = 12;

      v.edges.forEach((e) => {
        const ax = cx[e.from], ay = cy[e.from], bx = cx[e.to], by = cy[e.to];
        if (ax == null || bx == null) return;
        const col = colorMap[e.color] || "var(--cobalt)";
        if (Math.abs(e.to - e.from) === 1) {
          const dir = bx > ax ? 1 : -1;
          const x1 = ax + dir * (r + 6);
          const x2 = bx - dir * (r + 8);
          s += route(`M${f(x1)} ${f(ay)}H${f(x2)}`, e.color, e.dashed);
          s += word((x1 + x2) / 2, ay - 12, e.label, col, fsLbl, 640, "var(--mono)");
        } else {
          // Separate the two upper branches of the three-replica selector.
          const sky = Math.abs(e.to - e.from) > 2 ? 23 : 52;
          const edgeY = ay - r * 0.62 - 6;
          const dir = bx > ax ? 1 : -1;
          s += route(
            `M${f(ax)} ${f(edgeY)}V${f(sky + 12)}Q${f(ax)} ${f(sky)} ${f(ax + dir * 12)} ${f(sky)}H${f(bx - dir * 12)}Q${f(bx)} ${f(sky)} ${f(bx)} ${f(sky + 12)}V${f(edgeY)}`,
            e.color,
            e.dashed
          );
          s += word((ax + bx) / 2, sky - 7, e.label, col, fsLbl, 640, "var(--mono)");
        }
      });

      stages.forEach((st, i) => {
        const x = cx[i], dy = cy[i];
        const fg = colorMap[st.kind] || "var(--cobalt)";
        const sel = i === curIdx;
        if (sel) {
          s += poly(
            quad(-0.56 * r, -0.56 * r, 1.12 * r, -r * 0.37).map(([a, b]) => [x + a, dy + b]),
            "none",
            `stroke="${fg}" stroke-width="1.5" opacity=".82"`
          );
        }
        s += solid(st.kind, x, dy, r, st.die);
        const lo = Math.min(h - 24, dy + r * 0.88 + 22);
        s += word(x, lo, `${st.id} · ${st.short}`, fg, 13.8, 700, "var(--mono)");
        s += word(x, lo + 17, st.gpu, "var(--muted)", 12, 540);
        const hw = Math.min(w / n - 8, 170);
        hits += `<button type="button" data-pick="${i}" class="hit" style="left:${f(x - hw / 2)}px;top:${f(Math.max(0, dy - r * 0.75))}px;width:${f(hw)}px;height:${f(Math.min(h, lo + 24 - Math.max(0, dy - r * 0.75)))}px" aria-label="选择 ${esc(st.title)}"></button>`;
      });
      return [s, hits];
    }

    function drawResourceLens(v, w, h) {
      const stages = v.stages;
      const n = stages.length;
      const margin = w * 0.07;
      const pitch = (w - 2 * margin) / Math.max(1, n);
      const X = (i) => margin + pitch * (i + 0.5);
      const Y = h * 0.5;
      const rw = Math.min(34, pitch * 0.24);
      const dep = rw * 0.55;
      const bh = 66;

      let s = "";
      let hits = "";

      // Overhead GPU ownership spans (teal) & underneath Process/Comm spans (amber)
      const gpuRuns = mergeRuns(stages.map((st) => st.gpuGroup));
      const commRuns = mergeRuns(stages.map((st) => st.commGroup));

      const yTopSpan = Y - bh / 2 - 32;
      gpuRuns.forEach((run) => {
        const i0 = run.start - 1, i1 = i0 + run.len - 1;
        const x1 = X(i0) - rw * 0.7, x2 = X(i1) + rw * 0.7;
        const isCur = curIdx >= i0 && curIdx <= i1;
        s += svgLine(`M${f(x1)} ${f(yTopSpan)}H${f(x2)}`, "var(--key)", isCur ? 2.4 : 1.4, isCur ? "" : 'opacity=".55"');
        for (let i = i0; i <= i1; i++) {
          s += svgLine(`M${f(X(i))} ${f(yTopSpan)}V${f(Y - bh / 2 - 8)}`, "var(--key)", i === curIdx ? 2 : 1, i === curIdx ? "" : 'opacity=".45"');
          s += dot(X(i), yTopSpan, i === curIdx ? 3.6 : 2, "var(--key)");
        }
        s += word((x1 + x2) / 2, yTopSpan - 10, run.val, "var(--key)", 12, 650, "var(--mono)");
      });

      const yBotSpan = Y + bh / 2 + 34;
      commRuns.forEach((run) => {
        const i0 = run.start - 1, i1 = i0 + run.len - 1;
        const x1 = X(i0) - rw * 0.7, x2 = X(i1) + rw * 0.7;
        const isCur = curIdx >= i0 && curIdx <= i1;
        s += svgLine(`M${f(x1)} ${f(yBotSpan)}H${f(x2)}`, "var(--top)", isCur ? 2.4 : 1.4, isCur ? "" : 'opacity=".55"');
        for (let i = i0; i <= i1; i++) {
          s += svgLine(`M${f(X(i))} ${f(Y + bh / 2 + 8)}V${f(yBotSpan)}`, "var(--top)", i === curIdx ? 2 : 1, i === curIdx ? "" : 'opacity=".45"');
          s += dot(X(i), yBotSpan, i === curIdx ? 3.6 : 2, "var(--top)");
        }
        s += word((x1 + x2) / 2, yBotSpan + 17, run.val, "var(--top)", 12, 650, "var(--mono)");
      });

      // Isometric extruded vertical prisms (exact DeepSeek rangeView style!)
      stages.forEach((st, i) => {
        const x = X(i), y = Y - bh / 2;
        const sel = i === curIdx;
        const sameGpu = st.gpuGroup === stages[curIdx].gpuGroup;
        const fill = sel ? "b" : sameGpu ? st.kind : "grey";
        const fade = sel || sameGpu ? 1 : 0.82;
        s += `<g opacity="${fade}">`;
        s += poly([[x - rw, y + 4], [x - rw + dep, y - 4], [x + rw + dep, y - 4], [x + rw, y + 4]], grad(fill === "grey" ? "grey" : fill + "t"));
        s += poly([[x + rw, y + 4], [x + rw + dep, y - 4], [x + rw + dep, y + bh - 4], [x + rw, y + bh + 2]], grad(fill === "grey" ? "grey" : fill + "r"));
        s += poly([[x - rw, y + 4], [x + rw, y + 4], [x + rw, y + bh + 2], [x - rw, y + bh + 2]], grad(fill === "grey" ? "grey" : fill + "l"));
        s += word(x, y + bh / 2 + 6, st.id, fill === "grey" ? "#112e52" : "#fff", 14, 700, "var(--mono)");
        s += "</g>";
        s += word(x, yTopSpan - 34, st.short, "var(--ink)", 13, 640);
        hits += `<button type="button" data-pick="${i}" class="hit" style="left:${f(x - pitch * 0.44)}px;top:${f(y - 8)}px;width:${f(pitch * 0.88)}px;height:${f(bh + 20)}px" aria-label="选择 ${esc(st.title)}"></button>`;
      });

      return [s, hits];
    }

    function renderRail(v, small) {
      if (small) {
        app.querySelector(".rail").innerHTML = `<div class="compact-rail">
          <div><span>逻辑阶段</span><span>GPU 归属</span><span>进程/通信</span></div>
          ${v.stages.map((st, i) => `<button type="button" data-pick="${i}" aria-pressed="${i === curIdx}"><span>${esc(st.id)} · ${esc(st.short)}</span><span>${esc(st.gpuGroup)}</span><span>${esc(st.commGroup)}</span></button>`).join("")}
        </div>`;
        return;
      }
      const stages = v.stages;
      const n = stages.length;
      const gpuRuns = mergeRuns(stages.map((st) => st.gpuGroup));
      const commRuns = mergeRuns(stages.map((st) => st.commGroup));
      const curSt = stages[curIdx];

      const colsHtml = stages.map((st, i) =>
        `<button type="button" class="col${i === curIdx ? " src" : ""}" style="grid-column:${i + 1};grid-row:1 / 4" data-pick="${i}" aria-pressed="${i === curIdx}"><span>${esc(st.id)} · ${esc(st.short)}</span></button>`
      ).join("");

      const gpuSegs = gpuRuns.map((run) => {
        const active = run.val === curSt.gpuGroup;
        return `<div class="segment key${active ? " active" : ""}" style="grid-column:${run.start} / span ${run.len};grid-row:2">${esc(run.val)}</div>`;
      }).join("");

      const commSegs = commRuns.map((run) => {
        const active = run.val === curSt.commGroup;
        return `<div class="segment top${active ? " active" : ""}" style="grid-column:${run.start} / span ${run.len};grid-row:3">${esc(run.val)}</div>`;
      }).join("");

      app.querySelector(".rail").innerHTML = `
        <div class="bank current" style="--count:${n}">
          <h3>${esc(MODELS[curModel].name)} <small>${curFw === "sglang" ? "SGLang-Omni SPG" : "vLLM-Omni Stage Graph"}</small></h3>
          <div class="rows">
            <div class="rowname" style="top:0">逻辑阶段</div>
            <div class="rowname key" style="top:31px">GPU 归属</div>
            <div class="rowname top" style="top:58px">进程/通信</div>
            ${colsHtml}
            ${gpuSegs}
            ${commSegs}
          </div>
        </div>
      `;
    }

    function renderDrawer(m, v) {
      const extra = app.querySelector(".extra");
      app.querySelectorAll(".expanders button").forEach((b) =>
        b.setAttribute("aria-expanded", String(b.dataset.info === infoDrawer))
      );
      if (!infoDrawer) {
        extra.hidden = true;
        extra.innerHTML = "";
        return;
      }
      extra.hidden = false;
      const st = v.stages[curIdx];
      if (infoDrawer === "detail") {
        extra.innerHTML = `
          <dl>
            <div><dt>物理放置 (GPU)</dt><dd>${esc(st.gpu)}</dd></div>
            <div><dt>进程归属 (π)</dt><dd>${esc(st.proc)}</dd></div>
            <div><dt>调度器 / 引擎</dt><dd>${esc(st.sched)}</dd></div>
            <div><dt>同步粒度</dt><dd>${esc(st.sync)}</dd></div>
            <div><dt>关注点</dt><dd style="color:var(--top)">${esc(st.bottle)}</dd></div>
          </dl>
          <div class="extra-detail-body">${st.detail}</div>
        `;
      } else {
        const e = v.edges[Math.min(selEdgeIdx, v.edges.length - 1)] || v.edges[0];
        extra.innerHTML = `
          <div style="font-size:12px;color:var(--muted);margin-bottom:6px">点击任意跨阶段数据边查看传输契约与同步协议：</div>
          <div class="allocation">
            ${v.edges.map((ed, idx) => `<button type="button" data-edge="${idx}" aria-pressed="${idx === selEdgeIdx}">${esc(ed.label)}<span>${esc(v.stages[ed.from].id)} → ${esc(v.stages[ed.to].id)}</span></button>`).join("")}
          </div>
          ${e ? `<div class="extra-detail-body" style="margin-top:8px"><b>${esc(e.label)}</b>（<code>${esc(e.tier)}</code> · <code>${esc(e.sync)}</code>）：${e.detail}</div>` : ""}
          <div style="margin-top:10px;font-size:12px;color:var(--key)">${esc(v.metrics)}</div>
        `;
      }
      const evidence = {
        qwen3_omni: curFw === "sglang" ? ["sPlan", "sStream", "sChoose", "sLocal", "spg"] : ["vStart", "vPrefill", "vCodes", "profile", "sweep"],
        fish_s2: curFw === "sglang" ? ["fish", "dualBench", "spg"] : ["report"],
        qwen3_tts: curFw === "sglang" ? ["weights", "mps", "spg"] : ["report"],
        hunyuan_img: curFw === "sglang" ? ["cycle"] : ["native", "kvMode", "kvRunner", "prior"],
        minicpm_o: ["duplex", "truncate", "vAck", "report"],
      };
      const sources = [citations(...evidence[curModel])];
      if (curModel === "fish_s2") {
        if (curFw === "sglang") {
          sources.push(codeLink("SGLang-Omni", "models/fishaudio_s2_pro/config.py", "23-68", "三阶段配置"));
          sources.push(codeLink("SGLang-Omni", "models/fishaudio_s2_pro/streaming_vocoder.py", "40-57", "声码器调度"));
        } else {
          sources.push(codeLink("vLLM-Omni", "deploy/fish_qwen3_omni.yaml", "1-58", "两阶段配置"));
        }
      }
      extra.insertAdjacentHTML("beforeend", `<div style="font-size:12px;margin-top:6px">${sources.join(" · ")}</div>`);
    }

    function renderAll() {
      const m = MODELS[curModel];
      const v = m.views[curFw];
      if (curIdx >= v.stages.length) curIdx = 0;
      if (selEdgeIdx >= v.edges.length) selEdgeIdx = 0;
      const st = v.stages[curIdx];

      app.querySelector("[data-stage-code]").textContent = st.id;
      app.querySelector("[data-stage-phase]").textContent = st.title;
      app.querySelector("[data-stage-mode]").textContent = st.sub;
      app.querySelector(".insight").innerHTML = st.insight;
      app.querySelector(".increment").innerHTML = `<span>${esc(st.gpu)}</span><strong>${esc(v.kpi)}</strong>`;
      app.querySelector(".detail-title").textContent = `${st.id} 调度与源码契约`;
      app.querySelector(".detail-mini").textContent = `${st.proc}`;
      app.querySelector(".budget-mini").textContent = `${v.edges.length} 条数据边`;

      const w = Math.round(art.clientWidth || 920);
      const small = w < 720;
      art.style.height = small ? (v.stages.length * 82) + "px" : "";
      const h = Math.round(art.clientHeight || 290);
      const [svgBody, hits] = small ? drawCompactTopology(v, w, h)
        : lens === "path" ? drawPathLens(v, w, h) : drawResourceLens(v, w, h);
      art.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(v.headline)}">${defs}${svgBody}</svg>${hits}`;

      renderRail(v, small);
      renderDrawer(m, v);

      container.querySelector("[data-note-left]").textContent = v.headline;
      const navEl = container.querySelector("[data-note-nav]");
      navEl.innerHTML = m.chapters.map((cid) => `<button type="button" data-ol-ch="${esc(cid)}">${esc(chNav.label(cid))}</button>`).join("");
      chNav.bind(navEl);
    }

    app.addEventListener("click", (e) => {
      const pick = e.target.closest("[data-pick]");
      if (pick) {
        stopPlay();
        curIdx = Number(pick.dataset.pick);
        renderAll();
        return;
      }
      const modBtn = e.target.closest('[data-grp="model"] [data-val]');
      if (modBtn) {
        stopPlay();
        curModel = modBtn.dataset.val;
        curIdx = 0;
        selEdgeIdx = 0;
        app.querySelectorAll('[data-grp="model"] .of-pill').forEach((b) => b.setAttribute("aria-pressed", String(b === modBtn)));
        renderAll();
        return;
      }
      const fwBtn = e.target.closest('[data-grp="fw"] [data-val]');
      if (fwBtn) {
        stopPlay();
        curFw = fwBtn.dataset.val;
        curIdx = 0;
        selEdgeIdx = 0;
        app.querySelectorAll('[data-grp="fw"] .of-pill').forEach((b) => b.setAttribute("aria-pressed", String(b === fwBtn)));
        renderAll();
        return;
      }
      const lensBtn = e.target.closest("[data-lens]");
      if (lensBtn) {
        lens = lensBtn.dataset.lens;
        app.querySelectorAll("[data-lens]").forEach((b) => b.setAttribute("aria-pressed", String(b === lensBtn)));
        renderAll();
        return;
      }
      const stepBtn = e.target.closest("[data-step]");
      if (stepBtn) {
        stopPlay();
        const len = MODELS[curModel].views[curFw].stages.length;
        curIdx = (curIdx + Number(stepBtn.dataset.step) + len) % len;
        renderAll();
        return;
      }
      const playBtn = e.target.closest("[data-play]");
      if (playBtn) {
        if (timer) {
          stopPlay();
          return;
        }
        playBtn.innerHTML = `<svg viewBox="0 0 20 20"><path d="M6 4v12M14 4v12"/></svg><span>暂停播放</span>`;
        timer = setInterval(() => {
          if (!container.isConnected) { stopPlay(); return; }
          const len = MODELS[curModel].views[curFw].stages.length;
          curIdx = (curIdx + 1) % len;
          renderAll();
        }, speed === 1 ? 1800 : 950);
        return;
      }
      const speedBtn = e.target.closest("[data-speed]");
      if (speedBtn) {
        speed = speed === 1 ? 2 : 1;
        speedBtn.textContent = `${speed}×`;
        if (timer) {
          clearInterval(timer);
          timer = setInterval(() => {
            if (!container.isConnected) { stopPlay(); return; }
            const len = MODELS[curModel].views[curFw].stages.length;
            curIdx = (curIdx + 1) % len;
            renderAll();
          }, speed === 1 ? 1800 : 950);
        }
        return;
      }
      const infoBtn = e.target.closest("[data-info]");
      if (infoBtn) {
        infoDrawer = infoDrawer === infoBtn.dataset.info ? "" : infoBtn.dataset.info;
        renderDrawer(MODELS[curModel], MODELS[curModel].views[curFw]);
        return;
      }
      const edgeBtn = e.target.closest("[data-edge]");
      if (edgeBtn) {
        selEdgeIdx = Number(edgeBtn.dataset.edge);
        renderDrawer(MODELS[curModel], MODELS[curModel].views[curFw]);
        return;
      }
      const zoomBtn = e.target.closest("[data-zoom]");
      if (zoomBtn) {
        const svg = art.querySelector("svg");
        if (svg && helpers && typeof helpers.openLightbox === "function") {
          helpers.openLightbox(svg.outerHTML, `${MODELS[curModel].name} · ${curFw === "sglang" ? "SGLang-Omni" : "vLLM-Omni"} SPG 拓扑`);
        }
      }
    });

    const onKey = (e) => {
      if (!container.isConnected || e.target.closest("input,textarea,select")) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        stopPlay();
        const len = MODELS[curModel].views[curFw].stages.length;
        curIdx = (curIdx + (e.key === "ArrowRight" ? 1 : -1) + len) % len;
        renderAll();
      } else if (e.key === "Escape" && infoDrawer) {
        infoDrawer = "";
        renderDrawer(MODELS[curModel], MODELS[curModel].views[curFw]);
      }
    };
    window.addEventListener("keydown", onKey);

    let ro = null;
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(() => {
        if (container.isConnected) renderAll();
      });
      ro.observe(art);
    }

    renderAll();
    return () => {
      stopPlay();
      window.removeEventListener("keydown", onKey);
      if (ro) ro.disconnect();
    };
  }

  // =========================================================================
  // LAB 2: vram — SPG 显存与 MPS 副本预算器
  // MPS and IPC weight sharing are gated independently.
  // Fixes audit-facts P1-6 ([B] verified anchors vs [D] modeled parameters)
  // =========================================================================
  function renderVramLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const PRESETS = replicaModels;

    const GPUS = {
      h200: { name: "H200 (141 GB)", cap: 141 },
      h100: { name: "H100 (80 GB)", cap: 80 },
      a910b: { name: "Ascend 910B (64 GB)", cap: 64 },
    };

    container.innerHTML = `
      <div class="omni-lab-shell">
        <header class="ols-head">
          <div class="ols-brand">
            <span class="ols-emblem">${ICO.labVram}</span>
            <div>
              <div class="ols-kicker">Lab 2 · SPG VRAM & MPS Replica Planner</div>
              <h1>SPG 显存与 MPS 副本预算器</h1>
            </div>
          </div>
          <div class="ols-pills" data-grp="gpu">
            ${Object.entries(GPUS).map(([k, v]) => `<button type="button" class="ols-pill mono${k === "h200" ? " active" : ""}" data-val="${k}">${esc(v.name)}</button>`).join("")}
          </div>
        </header>
        <p class="ols-sub">用十进制 GB 估算常驻权重、私有 KV 与图缓冲 [D]。下方的同卡复制、CUDA MPS 与权重共享分别判断。仅 MOSS 示例通过共享架构校验。${citations("weights", "mps", "spg")}</p>
        <div class="ols-bar">
          <div class="ols-pills" data-grp="model">
            ${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="ols-pill${k === "qwen3_omni" ? " active" : ""}" data-val="${k}">${esc(v.name)}</button>`).join("")}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:12px">
            <label class="ols-chk"><input type="checkbox" data-chk="mps" checked/><span>CUDA MPS</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="share"/><span>IPC 权重共享</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="offload"/><span>假设空闲时卸载 45% 权重</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="stream" checked/><span>流式输出</span></label>
          </div>
        </div>
        <div class="ols-stage">
          <div class="ols-grid-3">
            <div class="ols-ctrl-block">
              <div class="ols-ctrl-head"><span data-lbl="r0">上游 Thinker 副本数</span><strong data-out="r0">1×</strong></div>
              <input type="range" min="1" max="4" step="1" value="1" data-in="r0"/>
            </div>
            <div class="ols-ctrl-block">
              <div class="ols-ctrl-head"><span data-lbl="r1">下游 Talker+Code2Wav 副本数</span><strong data-out="r1">2×</strong></div>
              <input type="range" min="1" max="4" step="1" value="2" data-in="r1"/>
            </div>
            <div class="ols-ctrl-block">
              <div class="ols-ctrl-head"><span>目标并发请求数 C</span><strong data-out="conc">C=32</strong></div>
              <input type="range" min="1" max="96" step="1" value="32" data-in="conc"/>
            </div>
          </div>
          <div class="ols-metric-strip" data-metrics></div>
          <div class="ols-paper-card">
            <div style="font-size:12px;font-weight:650;color:var(--ols-ink);margin-bottom:8px" data-bar-title></div>
            <div class="ols-bars" data-bars></div>
          </div>
          <div class="ols-svg-frame" data-svg></div>
        </div>
        <div class="ols-foot">
          <div class="ols-readout" data-diag></div>
          <div class="ols-ch-row"><span>延伸精读：</span>${chNav.renderButtons(["08_SPG拓扑理论与部署决策第一性原理", "04_Qwen3-Omni多阶段推理六层优化复盘"])}</div>
        </div>
      </div>
    `;

    const st = { model: "qwen3_omni", gpu: "h200", r0: 1, r1: 2, conc: 32, mps: true, share: false, offload: false, stream: true };

    function update() {
      const p = PRESETS[st.model];
      const g = GPUS[st.gpu];

      container.querySelector('[data-lbl="r0"]').textContent = p.multiStage ? "上游 Thinker 副本数 (GPU 0..)" : "水平副本卡数";
      container.querySelector('[data-lbl="r1"]').textContent = p.multiStage ? "下游 Talker+Code2Wav 副本数" : "单卡同卡副本数 r";
      container.querySelector('[data-out="r0"]').textContent = p.multiStage ? `${st.r0}×` : `${st.r0} 卡`;
      container.querySelector('[data-out="r1"]').textContent = `${st.r1}×`;
      container.querySelector('[data-out="conc"]').textContent = `C=${st.conc}`;

      const cuda = st.gpu !== "a910b";
      function gate(key, allowed) {
        const box = container.querySelector(`[data-chk="${key}"]`);
        if (!allowed) st[key] = false;
        box.disabled = !allowed;
        box.checked = st[key];
      }
      gate("mps", cuda);
      gate("share", cuda && p.canShare && st.r1 > 1 && !st.offload);
      gate("offload", !st.share);
      const fraction = st.offload ? 0.45 : 0;
      const assigned = Math.ceil(st.conc / st.r0);
      const upstream = { w: 60, graph: 3.4, kvMB: 160 };
      const downstream = { w: 6.6, graph: 2.2, kvMB: 60 };
      // Multi-stage preset has one card per Thinker, plus a single downstream card.
      function layout(replicas) {
        const budgets = p.multiStage
          ? [replicaBudget(upstream, 1, assigned, false, fraction),
             replicaBudget(downstream, replicas, st.conc, false, fraction)]
          : [replicaBudget(p, replicas, assigned, st.share, fraction)];
        return { budgets, peak: Math.max(...budgets.map(b => b.total)) };
      }
      const { budgets, peak } = layout(st.r1);
      const shared = budgets[0].saved;
      const oom = peak > g.cap;
      const offload = Math.max(...budgets.map(b => b.offload));
      const metric = (k, value, unit, color = "var(--ols-accent)") => `<div class="ols-metric">
        <div class="ols-metric-k">${k}</div><div class="ols-metric-v" style="color:${color}">${value}</div>
        <div class="ols-metric-s">${unit}</div></div>`;
      const match = st.gpu === "h200" && st.r0 === 1 && st.r1 === 3 && !st.offload && !st.share && !oom;
      const tts = match && st.model === "qwen3_tts" && st.conc === 96 && st.stream;
      const cosy = match && st.model === "cosyvoice3" && st.conc === 48 && !st.stream;
      const gain = tts ? "1.60×" : cosy ? "2.05×" : "未测";
      const note = tts ? "流式 C=96 对单副本 C=96" : cosy ? "非流式 C=48 对单副本 C=16" : "未匹配公开副本实验";
      container.querySelector("[data-metrics]").innerHTML =
        metric(st.offload ? "空闲期单卡占用 [D]" : "最大单卡预算 [D]", `${peak.toFixed(1)} GB`,
          oom ? "超出示例容量" : `余量 ${(g.cap-peak).toFixed(1)} GB`, oom ? "var(--danger)" : "var(--ols-accent)") +
        metric("IPC 去重 [D]", `${shared.toFixed(1)} GB`, st.share ? "仅去重只读部分" : "独立计权重") +
        metric("单卡最大卸载量 [D]", `${offload.toFixed(1)} GB`, "KV 与图仍常驻") +
        metric("扩副本文献对照", gain, note);
      container.querySelector("[data-bar-title]").textContent = `${g.name} · 蓝色为常驻权重，紫色为 KV 与图缓冲。按均匀分流估算。`;
      container.querySelector("[data-bars]").innerHTML = budgets.map((b, i) =>
        renderStackedBar(p.multiStage ? i === 0 ? "每张 Thinker 卡" : "下游同卡副本" : "每张卡",
          `${b.weights.toFixed(1)} + ${b.privateGB.toFixed(1)} GB`,
          [[b.weights / g.cap * 100, "var(--ev-b)"], [b.privateGB / g.cap * 100, "var(--ev-c)"]])).join("");
      const series = [1, 2, 3, 4].map(n => layout(n).peak);
      const max = Math.max(g.cap, ...series);
      container.querySelector("[data-svg]").innerHTML = `<svg viewBox="0 0 760 160" role="img" aria-label="副本数与最大单卡占用" font-size="12" fill="var(--text)">
        <text x="14" y="17">${p.multiStage ? "下游" : "同卡"}副本数与最大单卡占用 [D] · ${st.mps ? "MPS 开" : "MPS 关"} · ${st.share ? "共享只读权重" : "独立加载"}</text>
        <line x1="22" x2="738" y1="${130-82*g.cap/max}" y2="${130-82*g.cap/max}" stroke="var(--danger)" stroke-dasharray="4 4"/>
        ${series.map((gb, i) => {
          const y = 130-82*gb/max;
          const color = gb > g.cap ? "var(--danger)" : i+1 === st.r1 ? "var(--ev-a)" : "var(--ev-b)";
          return `<g transform="translate(${95+189*i} 0)" text-anchor="middle">
            <rect x="-43" y="${y}" width="86" height="${130-y}" fill="${color}" opacity="${i+1 === st.r1 ? 0.85 : 0.3}" rx="4"/>
            <text y="${y-9}">${gb.toFixed(1)} GB</text><text y="149">r=${i+1}</text></g>`;
        }).join("")}</svg>`;
      const diag = container.querySelector("[data-diag]");
      diag.className = `ols-readout${oom ? " is-warn" : ""}`;
      const inputs = p.multiStage ? "上游每卡 60 GB 权重、3.4 GB 图与每请求 160 MB KV。下游每副本 6.6 GB 权重、2.2 GB 图，按每请求 60 MB KV 估算。"
        : `每副本权重 ${p.w} GB、图 ${p.graph} GB，每请求 KV ${p.kvMB} MB。`;
      diag.innerHTML = `<b>${esc(p.name)}</b>　${sharingNote(p, st.r1, cuda)} ${inputs} 红色虚线表示容量。${st.offload ? "空闲卸载不保证运行峰值可容纳。" : ""}
        ${tts || cosy ? " [B] 文献只给出整体复制效果，未分离 MPS 或 IPC 的贡献。" : " 不预测吞吐。"}
        ${p.multiStage ? " H100 定长实验提示上游排队或交接可能受限，需结合每阶段时间线判断。 " + citations("replicas") : ""}`;
    }

    container.querySelector('[data-grp="model"]').addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      st.model = btn.dataset.val;
      container.querySelectorAll('[data-grp="model"] .ols-pill').forEach((b) => b.classList.toggle("active", b === btn));
      update();
    });
    container.querySelector('[data-grp="gpu"]').addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      st.gpu = btn.dataset.val;
      container.querySelectorAll('[data-grp="gpu"] .ols-pill').forEach((b) => b.classList.toggle("active", b === btn));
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
  // LAB 3: pipeline — Async Chunk 流水线仿真器
  // Fixes audit-facts P1-8 (out-of-order toggles compute coherent [D] estimate vs monotonic [B] Table A!)
  // Fixes audit-live-ux P2-4 (single-line output + non-overlapping TTFP label)
  // =========================================================================
  function renderPipelineLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const labels = ["L1 · Batch 基线", "L2 · + CUDA Graph", "L3 · + Async Chunk", "L4 · + Async Output", "L5 · + 2× Replicas"];
    const TABLE_A = data.qwenSweep.map((measurements, id) => ({
      id, label: labels[id],
      m: Object.fromEntries(Object.entries(measurements).map(([c, {qps, ttfp, rtf}]) => [c, [qps, ttfp, rtf]])),
    }));

    container.innerHTML = `
      <div class="omni-lab-shell">
        <header class="ols-head">
          <div class="ols-brand">
            <span class="ols-emblem">${ICO.labPipeline}</span>
            <div>
              <div class="ols-kicker">Lab 3 · Qwen3-Omni Async Chunk Simulator</div>
              <h1>Async Chunk 流水线仿真器</h1>
            </div>
          </div>
          <div class="ols-pills" data-grp="conc">
            ${[1, 16, 32, 64].map((c) => `<button type="button" class="ols-pill mono${c === 64 ? " active" : ""}" data-val="${c}">c=${c}</button>`).join("")}
          </div>
        </header>
        <p class="ols-sub">官方三卡 Seed-TTS EN 阶梯按图 7–9 查值 [B]。自定义组合用相邻结果的倍率连乘 [D]，假设各项独立，首块帧数修正 TTFP，稳态块长仅调整图示。甘特图及步间空隙仅作解释，客户端并发与每步实际批量可能不同。 ${citations("sweep")}</p>
        <div class="ols-bar">
          <div class="ols-pills" data-presets>
            ${TABLE_A.map((r, i) => `<button type="button" class="ols-pill${i === 4 ? " active" : ""}" data-preset="${i}">${esc(r.label)}</button>`).join("")}
          </div>
        </div>
        <div class="ols-stage">
          <div class="ols-grid-2">
            <div class="ols-ctrl-block">
              <div class="ols-ctrl-head"><span>首块帧数 initial_codec_chunk_frames</span><strong data-out="initF">4 帧 · 320 ms</strong></div>
              <input type="range" min="1" max="16" step="1" value="4" data-in="initF"/>
            </div>
            <div class="ols-ctrl-block">
              <div class="ols-ctrl-head"><span>稳态块帧数 codec_chunk_frames</span><strong data-out="steadyF">25 帧 + 25 ctx</strong></div>
              <input type="range" min="12" max="50" step="1" value="25" data-in="steadyF"/>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px 18px">
            <label class="ols-chk"><input type="checkbox" data-chk="graph" checked/><span>差异化 CUDA Graph</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="chunk" checked/><span>Async Chunk 异步分块</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="asyncOut" checked/><span>Async Output (2.8 ms → 41 µs)</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="rep2" checked/><span>2× Talker / Code2Wav 副本</span></label>
          </div>
          <div class="ols-metric-strip" data-metrics></div>
          <div class="ols-svg-frame" data-svg></div>
        </div>
        <div class="ols-foot">
          <div class="ols-table-wrap" data-tbl></div>
          <div class="ols-ch-row"><span>关联精读：</span>${chNav.renderButtons(["04_Qwen3-Omni多阶段推理六层优化复盘", "03_vLLM-Omni副本池_跨Stage传输与Session控制"])}</div>
        </div>
      </div>
    `;

    const st = { initF: 4, steadyF: 25, conc: 64, graph: true, chunk: true, asyncOut: true, rep2: true };

    function exactMonotonicLadder() {
      if (st.initF !== 4 || st.steadyF !== 25) return null;
      const sig = `${+st.graph}${+st.chunk}${+st.asyncOut}${+st.rep2}`;
      const map = { "0000": 0, "1000": 1, "1100": 2, "1110": 3, "1111": 4 };
      return Object.prototype.hasOwnProperty.call(map, sig) ? map[sig] : null;
    }

    function computeMetrics() {
      const exactIdx = exactMonotonicLadder();
      const [bQps, bTtfp, bRtf] = TABLE_A[0].m[st.conc];
      const [gQps, gTtfp, gRtf] = TABLE_A[1].m[st.conc];
      const [cQps, cTtfp, cRtf] = TABLE_A[2].m[st.conc];
      const [aQps, aTtfp, aRtf] = TABLE_A[3].m[st.conc];
      const [rQps, rTtfp, rRtf] = TABLE_A[4].m[st.conc];

      if (exactIdx !== null) {
        const [qps, ttfp, rtf] = TABLE_A[exactIdx].m[st.conc];
        return { qps, ttfp, rtf, isVerified: true, exactIdx, bQps, bTtfp };
      }

      // Illustrative, separable factors. No measured interactions between toggles.
      let qps = bQps;
      let ttfp = bTtfp;
      let rtf = bRtf;
      if (st.graph) {
        qps *= gQps / bQps;
        ttfp *= gTtfp / bTtfp;
        rtf *= gRtf / bRtf;
      }
      if (st.chunk) {
        qps *= cQps / gQps;
        ttfp *= (cTtfp / gTtfp) * (0.72 + 0.07 * st.initF);
        rtf *= cRtf / gRtf;
      }
      if (st.asyncOut) {
        qps *= st.chunk ? aQps / cQps : 1.06;
        ttfp *= st.chunk ? aTtfp / cTtfp : 0.98;
        rtf *= st.chunk ? aRtf / cRtf : 0.94;
      }
      if (st.rep2) {
        qps *= rQps / aQps;
        ttfp *= rTtfp / aTtfp;
        rtf *= rRtf / aRtf;
      }
      return {
        qps: Number(qps.toFixed(2)),
        ttfp: Math.max(85, Math.round(ttfp)),
        rtf: Number(rtf.toFixed(2)),
        isVerified: false,
        exactIdx: null,
        bQps,
        bTtfp,
      };
    }

    function update() {
      container.querySelector('[data-out="initF"]').textContent = `${st.initF} 帧 · ${(st.initF * 80).toFixed(0)} ms`;
      container.querySelector('[data-out="steadyF"]').textContent = `${st.steadyF} 帧 + 25 ctx`;

      const res = computeMetrics();
      container.querySelectorAll("[data-preset]").forEach((b) =>
        b.classList.toggle("active", res.exactIdx !== null && Number(b.dataset.preset) === res.exactIdx)
      );

      const badge = res.isVerified
        ? '<span class="ols-badge b">[B] 实测锚点</span>'
        : '<span class="ols-badge d">[D] 模拟组合估算</span>';
      const stepGap = !st.chunk ? "全量屏障" : st.asyncOut ? "41 µs" : "2.8 ms";

      container.querySelector("[data-metrics]").innerHTML = `
        <div class="ols-metric"><div class="ols-metric-k">吞吐 (c=${st.conc}) ${badge}</div><div class="ols-metric-v" style="color:var(--ols-accent)">${res.qps} req/s</div><div class="ols-metric-s">相对 Batch: ${(res.qps / res.bQps).toFixed(2)}×</div></div>
        <div class="ols-metric"><div class="ols-metric-k">首包延迟 TTFP</div><div class="ols-metric-v">${res.ttfp} ms</div><div class="ols-metric-s">相对 Batch 降 ${((1 - res.ttfp / res.bTtfp) * 100).toFixed(1)}%</div></div>
        <div class="ols-metric"><div class="ols-metric-k">Mean Audio RTF</div><div class="ols-metric-v" style="color:${res.rtf < 1 ? "var(--ev-a)" : "var(--danger)"}">${res.rtf.toFixed(2)}</div><div class="ols-metric-s">${res.rtf < 1 ? "快于实时 (< 1.0)" : "慢于实时 (≥ 1.0)"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">步间空隙示意</div><div class="ols-metric-v">${stepGap}</div><div class="ols-metric-s">图 5 局部追踪，非逐档测量</div></div>
      `;

      const W = 860, H = 194;
      const x0 = 122, xEnd = 838, span = xEnd - x0;
      let g = "";
      let ttfpX = x0 + 500;

      if (!st.chunk) {
        const sc = st.graph ? 0.5 : 0.96;
        const w0 = 224 * sc, w1 = 318 * sc, w2 = 120 * sc;
        g += `<rect x="${x0}" y="28" width="${w0}" height="28" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.2"/>`;
        g += `<text x="${(x0 + w0 / 2).toFixed(1)}" y="46" font-size="10.4" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Thinker 全量</text>`;
        g += `<rect x="${(x0 + w0).toFixed(1)}" y="76" width="${w1}" height="28" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.2"/>`;
        g += `<text x="${(x0 + w0 + w1 / 2).toFixed(1)}" y="94" font-size="10.4" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">Talker 全量等待</text>`;
        g += `<rect x="${(x0 + w0 + w1).toFixed(1)}" y="124" width="${w2}" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/>`;
        g += `<text x="${(x0 + w0 + w1 + w2 / 2).toFixed(1)}" y="142" font-size="10.4" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Code2Wav</text>`;
        ttfpX = x0 + w0 + w1 + 26;
      } else {
        const speedSc = st.graph ? 1.0 : 1.28;
        const initW = Math.max(34, Math.min(92, (22 + st.initF * 4.2) * speedSc));
        const steadyW = Math.max(48, Math.min(110, (24 + st.steadyF * 1.7) * speedSc));
        const gap = st.asyncOut ? 3 : 16;
        const chunks = [initW, steadyW, steadyW, steadyW, steadyW];
        let tx = x0;
        chunks.forEach((cw, i) => {
          const w = cw * 0.74;
          if (tx + w < xEnd) {
            g += `<rect x="${tx.toFixed(1)}" y="28" width="${w.toFixed(1)}" height="26" rx="4" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.15"/>`;
            g += `<text x="${(tx + w / 2).toFixed(1)}" y="45" font-size="9.5" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">T${i}</text>`;
          }
          tx += w + 5;
        });
        let lx = x0 + 36;
        chunks.forEach((cw, i) => {
          const lane = st.rep2 ? i % 2 : 0;
          const cy = st.rep2 ? (lane === 0 ? 66 : 92) : 76;
          const ch = st.rep2 ? 21 : 27;
          const xPos = st.rep2 ? x0 + 36 + Math.floor(i / 2) * (steadyW + gap + 8) + lane * 30 : lx;
          if (xPos + cw < xEnd) {
            g += `<rect x="${xPos.toFixed(1)}" y="${cy}" width="${cw.toFixed(1)}" height="${ch}" rx="4" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.15"/>`;
            g += `<text x="${(xPos + cw / 2).toFixed(1)}" y="${(cy + ch / 2 + 3.4).toFixed(1)}" font-size="9.2" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">${i === 0 ? st.initF + "f首" : st.steadyF + "f"}${st.rep2 ? "·R" + lane : ""}</text>`;
            if (!st.asyncOut && i < chunks.length - 1 && xPos + cw + gap < xEnd) {
              g += `<rect x="${(xPos + cw + 1).toFixed(1)}" y="${cy + 3}" width="${gap - 2}" height="${ch - 6}" rx="2" fill="var(--danger-bg)" stroke="var(--danger)" stroke-width="0.7"/>`;
            }
          }
          const vx = xPos + cw + 7;
          const vw = cw * 0.7;
          const vy = st.rep2 ? (lane === 0 ? 124 : 148) : 126;
          const vh = st.rep2 ? 20 : 26;
          if (vx + vw < xEnd) {
            g += `<rect x="${vx.toFixed(1)}" y="${vy}" width="${vw.toFixed(1)}" height="${vh}" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.15"/>`;
            g += `<text x="${(vx + vw / 2).toFixed(1)}" y="${(vy + vh / 2 + 3.4).toFixed(1)}" font-size="9" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">PCM${i}</text>`;
          }
          if (i === 0) ttfpX = Math.min(xEnd - 12, vx + vw);
          lx += cw + gap;
        });
      }

      const flipLeft = ttfpX > xEnd - 165;
      const lblX = flipLeft ? ttfpX - 8 : ttfpX + 8;
      const lblAnchor = flipLeft ? "end" : "start";

      container.querySelector("[data-svg]").innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Async Chunk 流水线仿真图">
          <text x="12" y="45" font-size="10.8" font-weight="650" fill="var(--ev-b)" style="font-family:var(--font-mono)">S0 Thinker</text>
          <text x="12" y="93" font-size="10.8" font-weight="650" fill="var(--ev-d)" style="font-family:var(--font-mono)">S1 Talker${st.rep2 ? " (2×)" : ""}</text>
          <text x="12" y="142" font-size="10.8" font-weight="650" fill="var(--ev-a)" style="font-family:var(--font-mono)">S2 Code2Wav${st.rep2 ? " (2×)" : ""}</text>
          <line x1="${x0}" y1="16" x2="${x0}" y2="172" stroke="var(--border)"/>
          <line x1="${x0}" y1="172" x2="${xEnd}" y2="172" stroke="var(--border)"/>
          ${g}
          <line x1="${ttfpX.toFixed(1)}" y1="16" x2="${ttfpX.toFixed(1)}" y2="172" stroke="var(--danger)" stroke-width="1.8" stroke-dasharray="4 3"/>
          <text x="${lblX.toFixed(1)}" y="21" font-size="10.2" font-weight="700" fill="var(--danger)" text-anchor="${lblAnchor}" style="font-family:var(--font-mono)">TTFP ${res.isVerified ? "" : "≈ "}${res.ttfp} ms</text>
          <text x="${x0}" y="187" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-sans)">${res.isVerified ? "指标来自官方阶梯 [B] · 阶段时长示意 [D]" : "自定义组合 [D] · 各层倍率独立近似，未复测"}</text>
        </svg>
      `;

      const rRatio = (to, from) => TABLE_A[to].m[st.conc][0] / TABLE_A[from].m[st.conc][0];
      container.querySelector("[data-tbl]").innerHTML = `
        <table class="ols-table">
          <thead><tr><th>官方 3×GPU 递进阶梯 (c=${st.conc})</th><th>Throughput</th><th>相对 Batch</th><th>Mean TTFP</th><th>Mean RTF</th></tr></thead>
          <tbody>
            ${TABLE_A.map((r, i) => {
              const [rq, rt, rr] = r.m[st.conc];
              return `<tr class="${res.exactIdx === i ? "is-hi" : ""}">
                <td><b>${esc(r.label)}</b></td>
                <td><span class="ols-code">${rq} req/s</span></td>
                <td>${(rq / res.bQps).toFixed(2)}×</td>
                <td><span class="ols-code">${rt} ms</span></td>
                <td style="color:${rr < 1 ? "var(--ev-a)" : "var(--danger)"};font-weight:700">${rr.toFixed(2)}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
        <div class="ols-readout">C=${st.conc} 时，累计提升 ${(rRatio(4,0)).toFixed(2)}×。只看最后增加副本，吞吐为前一步的 ${rRatio(4,3).toFixed(3)}×。这两项均取自上表，不随自定义估算变化。</div>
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
      st.initF = 4;
      st.steadyF = 25;
      container.querySelector('[data-in="initF"]').value = "4";
      container.querySelector('[data-in="steadyF"]').value = "25";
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
      container.querySelectorAll('[data-grp="conc"] .ols-pill').forEach((b) => b.classList.toggle("active", b === btn));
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
  // Fixes audit-live-ux P1-2 (zero <select>, mobile 390px 0 overflow), P2-2 (no dup 6889),
  // audit-facts P1-7 (U=1 pure Ring zero Ulysses A2A), P1-2 (16.7% vs +20.0%), P2-4 (1.45x-4.54x)
  // =========================================================================
  function renderMixFusionLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const RES = [
      { id: "512", lbl: "512²", tok: 1024, tone: "d" },
      { id: "768", lbl: "768²", tok: 2304, tone: "c" },
      { id: "1024x768", lbl: "1024×768", tok: 3072, tone: "a" },
      { id: "768x1024", lbl: "768×1024", tok: 3072, tone: "c" },
      { id: "1024", lbl: "1024²", tok: 4096, tone: "b" },
      { id: "1328", lbl: "1328² 互质示例", tok: 6889, tone: "r", trap: true },
      { id: "1536", lbl: "1536²", tok: 9216, tone: "b" },
    ];

    container.innerHTML = `
      <div class="omni-lab-shell">
        <header class="ols-head">
          <div class="ols-brand">
            <span class="ols-emblem">${ICO.labMixfusion}</span>
            <div>
              <div class="ols-kicker">Lab 4 · MixFusion & Sequence Parallel Workbench</div>
              <h1>MixFusion 切块与序列并行实验室</h1>
            </div>
          </div>
          <div class="ols-tabs" data-tabs>
            <button type="button" class="ols-tab active" data-tab="mf">① MixFusion 切块台</button>
            <button type="button" class="ols-tab" data-tab="sp">② Sequence Parallel 重叠台</button>
          </div>
        </header>
        <p class="ols-sub">两个独立实验。Qwen-Image 的 MixFusion 开启时不能使用调度器分页 KV，SP 或并行 CFG 会使打包退回普通准入。切到 SP 页即按关闭 MixFusion 演示。 ${citations("mixSetup", "overlap")}</p>

        <div data-pane="mf">
          <div class="ols-bar">
            <div class="ols-ctrl-block" style="width:100%">
              <div class="ols-ctrl-head"><span>选择 2–5 张混批分辨率（patch=16 px；试勾选 1328² 触发 6889 互质门控拒绝）</span></div>
              <div class="ols-pills" data-res-grp>
                ${RES.map((r) => `<button type="button" class="ols-pill mono${r.trap ? " is-warn" : ""}${["512", "1024x768", "768x1024", "1024"].includes(r.id) ? " active" : ""}" data-res="${r.id}">${esc(r.lbl)} (${r.tok})</button>`).join("")}
              </div>
              <label class="ols-chk"><input type="checkbox" data-mf-limits/><span>复算异阈值反例 · 4096 与 1536 tokens，最小块长分别为 1024 与 256</span></label>
            </div>
          </div>
          <div class="ols-stage">
            <div class="ols-grid-2">
              <div class="ols-ctrl-block">
                <div class="ols-ctrl-head"><span>Attention 隔离后端</span></div>
                <div class="ols-pills" data-mf-be>
                  <button type="button" class="ols-pill active" data-val="cuda">CUDA Varlen</button>
                  <button type="button" class="ols-pill" data-val="ascend">Ascend 910B1 分桶</button>
                  <button type="button" class="ols-pill" data-val="nomask">Fixed-Length 无 Mask</button>
                </div>
              </div>
              <div class="ols-ctrl-block" style="justify-content:center">
                <label class="ols-chk"><input type="checkbox" data-mf-pr checked/><span>启用 PR #11865 同图长直连快路径（Ascend 4×768² -21.5%）</span></label>
              </div>
            </div>
            <div class="ols-metric-strip" data-mf-metrics></div>
            <div class="ols-paper-card" data-mf-tiles></div>
            <div class="ols-paper-card"><div class="ols-bars" data-mf-bars></div></div>
          </div>
          <div class="ols-foot">
            <div class="ols-readout" data-mf-note></div>
            <div class="ols-ch-row"><span>关联精读：</span>${chNav.renderButtons(["06_MixFusion混合分辨率批处理原理与实测", "05_Diffusion_Runtime与Continuous_Batching"])}</div>
          </div>
        </div>

        <div data-pane="sp" style="display:none">
          <div class="ols-bar">
            <div class="ols-pills" data-sp-mode>
              <button type="button" class="ols-pill active" data-val="ulysses">Strict Ulysses</button>
              <button type="button" class="ols-pill" data-val="ring">Ring Attention (U=1)</button>
              <button type="button" class="ols-pill" data-val="usp">Hybrid USP (U×R)</button>
              <button type="button" class="ols-pill" data-val="agkv">2D Ulysses×AG-KV (U×A)</button>
            </div>
            <div class="ols-pills" data-sp-hw>
              <button type="button" class="ols-pill active" data-val="cuda">CUDA Zero-SM CE</button>
              <button type="button" class="ols-pill" data-val="ascend910">Ascend 910B HCCL</button>
              <button type="button" class="ols-pill" data-val="ascendA5">Ascend A5 AICPU</button>
            </div>
          </div>
          <div class="ols-stage">
            <div class="ols-grid-2">
              <div class="ols-ctrl-block">
                <div class="ols-ctrl-head"><span>序列长度 S (BF16, D=128)</span><strong data-sp-out="seq">16,384 tok</strong></div>
                <input type="range" min="4096" max="65536" step="4096" value="16384" data-sp-seq/>
              </div>
              <div class="ols-grid-3">
                <div class="ols-ctrl-block">
                  <div class="ols-ctrl-head"><span>Ulysses (U)</span><strong data-sp-out="u">4</strong></div>
                  <div class="ols-pills" data-sp-u>
                    ${[1, 2, 4, 8].map((v) => `<button type="button" class="ols-pill mono${v === 4 ? " active" : ""}" data-val="${v}">${v}</button>`).join("")}
                  </div>
                </div>
                <div class="ols-ctrl-block">
                  <div class="ols-ctrl-head"><span>Ring (R)</span><strong data-sp-out="r">1</strong></div>
                  <div class="ols-pills" data-sp-r>
                    ${[1, 2, 4].map((v) => `<button type="button" class="ols-pill mono${v === 1 ? " active" : ""}" data-val="${v}">${v}</button>`).join("")}
                  </div>
                </div>
                <div class="ols-ctrl-block">
                  <div class="ols-ctrl-head"><span>AG-KV (A)</span><strong data-sp-out="a">1</strong></div>
                  <div class="ols-pills" data-sp-a>
                    ${[1, 2, 4].map((v) => `<button type="button" class="ols-pill mono${v === 1 ? " active" : ""}" data-val="${v}">${v}</button>`).join("")}
                  </div>
                </div>
              </div>
            </div>
            <div class="ols-pills" data-sp-chunks>
              <span>头分块</span>
              <button type="button" class="ols-pill active" data-val="2">均分 2 块 · 24 头</button>
              <button type="button" class="ols-pill" data-val="split">[2,10,2] · 56 头</button>
            </div>
            <div class="ols-metric-strip" data-sp-metrics></div>
            <div class="ols-svg-frame" data-sp-svg></div>
          </div>
          <div class="ols-foot">
            <div class="ols-readout" data-sp-note></div>
            <div class="ols-ch-row"><span>关联精读：</span>${chNav.renderButtons(["07_Diffusion_Sequence_Parallel与异构硬件实现"])}</div>
          </div>
        </div>
      </div>
    `;

    const selRes = new Set(["512", "1024x768", "768x1024", "1024"]);
    const mfSt = { be: "cuda", pr: true, limits: false };
    const spSt = { mode: "ulysses", hw: "cuda", seq: 16384, u: 4, r: 1, a: 1, chunks: 2 };

    function renderMF() {
      const items = mfSt.limits
        ? [{lbl:"1024²", tok:4096, minTokens:1024, tone:"b"}, {lbl:"512×768", tok:1536, minTokens:256, tone:"c"}]
        : RES.filter((r) => selRes.has(r.id));
      const toks = items.map((r) => r.tok);
      const { C, N, minimum, maximum, fits: ok } = chunkBudget(items);
      const sumTok = toks.reduce((x, y) => x + y, 0);
      container.querySelectorAll("[data-res]").forEach(el => {
        el.disabled = mfSt.limits;
        el.classList.toggle("active", !mfSt.limits && selRes.has(el.dataset.res));
      });
      const padded = Math.max(...toks) * items.length;
      const savePct = padded > 0 ? (1 - sumTok / padded) * 100 : 0;
      const wastePct = sumTok > 0 ? ((padded - sumTok) / sumTok) * 100 : 0;
      const cu = [0];
      items.forEach((it) => cu.push(cu[cu.length - 1] + it.tok + 128));
      const buckets = new Map();
      items.forEach((it) => buckets.set(it.tok, (buckets.get(it.tok) || 0) + 1));

      container.querySelector("[data-mf-metrics]").innerHTML = `
        <div class="ols-metric"><div class="ols-metric-k">GCD 切块行长 C</div><div class="ols-metric-v" style="color:${ok ? "var(--ev-a)" : "var(--danger)"}">${C} tok</div><div class="ols-metric-s">门控 min_chunk=${minimum}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">总切块数 N_chunks</div><div class="ols-metric-v" style="color:${ok ? "var(--ols-accent)" : "var(--danger)"}">${N.toLocaleString("en-US")}</div><div class="ols-metric-s">门控 max_chunks=${maximum}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">Packed Tensor</div><div class="ols-metric-v" style="font-size:13.8px">${ok ? `[${N}, ${C}, D]` : "REJECT"}</div><div class="ols-metric-s">${ok ? "保留原生 3D 算子契约" : "Fail-closed 拒绝"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">补零位置占比</div><div class="ols-metric-v" style="color:var(--ev-a)">${savePct.toFixed(1)}%</div><div class="ols-metric-s">避免 +${wastePct.toFixed(1)}% 补零浪费</div></div>
      `;

      const tilesEl = container.querySelector("[data-mf-tiles]");
      if (!ok) {
        tilesEl.innerHTML = `<div style="border:1px dashed var(--danger);background:var(--danger-bg);border-radius:8px;padding:12px 14px;font-size:12.6px;line-height:1.6">
          <b style="color:var(--danger)">REJECT · fits_chunk_budget 拦截</b><br/>
          <code>gcd(${toks.join(", ")}) = ${C}</code>，共 ${N.toLocaleString("en-US")} 块。
          ${C < minimum ? `行长小于最严格下限 ${minimum}。` : ""}${N > maximum ? `总块数超过最小上限 ${maximum}。` : ""}
          ${mfSt.limits ? "两条请求的下限是 1024 和 256。512 满足后者，却不满足前者。" : "拒绝加入当前批次，请求留待重新调度。"}
        </div>`;
      } else {
        let html = `<div style="font-size:12px;color:var(--ols-muted);margin-bottom:8px"><b style="color:var(--ols-ink)">PASS</b> · 零填充 1D 切块 <code>[${N}, ${C}, D]</code>（展示前 ${Math.min(N, 26)} 块）</div><div class="ols-tile-grid">`;
        let shown = 0;
        items.forEach((it) => {
          const cnt = Math.round(it.tok / C);
          for (let k = 0; k < cnt; k++) {
            if (shown < 26) {
              html += `<span class="ols-tile tone-${it.tone}">${esc(it.lbl)}<small>${C}</small></span>`;
            }
            shown++;
          }
        });
        if (N > 26) html += `<span style="font-family:var(--font-mono);font-size:11px;color:var(--ols-muted)">+${N - 26}</span>`;
        html += `</div>`;

        const rHead = mfSt.be === "cuda"
          ? "CUDA FlashAttention · 多文档 Varlen 单 Kernel 硬隔离"
          : mfSt.be === "ascend"
            ? (buckets.size === 1 && mfSt.pr ? "Ascend 910B1 · PR #11865 同图长直连快路径" : "Ascend 910B1 · 图长分桶 + 文本 Key Mask")
            : "Fixed-Length 无 Mask · 按 text+img 总长分组";
        const rSub = mfSt.be === "cuda"
          ? `cu_seqlens = [${cu.join(", ")}]（含 128 text tok/req）`
          : mfSt.be === "ascend"
            ? (buckets.size === 1 && mfSt.pr ? `同图长 ${toks[0]} tok 减少 gather/scatter，收益需按当前负载测量` : `分桶：${Array.from(buckets.entries()).map(([l, c]) => `${l}×${c}`).join(" + ")}`)
            : `拆分为 ${buckets.size} 组独立执行`;
        html += `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--ols-border-soft);font-size:12px;color:var(--ols-muted)"><b style="color:var(--ols-ink)">Attention 路由：</b>${esc(rHead)} · <span class="ols-code">${esc(rSub)}</span></div>`;
        tilesEl.innerHTML = html;
      }

      container.querySelector("[data-mf-bars]").innerHTML =
        renderStackedBar("Pad-to-Max 补零基线", `${padded.toLocaleString("en-US")} tok`, [[100, "var(--text-dim)"]]) +
        renderStackedBar("未补零 token 数", `${sumTok.toLocaleString("en-US")} tok (省 ${savePct.toFixed(1)}%)`, [[(sumTok / Math.max(padded, 1)) * 100, ok ? "var(--ev-a)" : "var(--danger)"]]);

      const note = container.querySelector("[data-mf-note]");
      note.className = `ols-readout${ok ? "" : " is-warn"}`;
      note.innerHTML = `[A] 取各请求最小行长的最大值和最大块数的最小值，按每个请求的图数累加切块。这里每请求 1 张图。${mixEvidence()}`;
    }

    function renderSP() {
      const effU = spSt.mode === "ring" ? 1 : Math.max(2, spSt.u);
      const effR = spSt.mode === "ring" || spSt.mode === "usp" ? Math.max(2, spSt.r) : 1;
      const effA = spSt.mode === "agkv" ? Math.max(2, spSt.a) : 1;
      const spSize = effU * effR * effA;
      const axes = { ...spSt, u: effU, r: effR, a: effA, chunks: spSt.mode === "ulysses" ? spSt.chunks : 2 };
      const plan = overlapPlan(axes);
      container.querySelector('[data-sp-out="seq"]').textContent = `${spSt.seq.toLocaleString("en-US")} tok`;
      container.querySelector('[data-sp-out="u"]').textContent = String(effU);
      container.querySelector('[data-sp-out="r"]').textContent = String(effR);
      container.querySelector('[data-sp-out="a"]').textContent = String(effA);
      container.querySelectorAll("[data-sp-u] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effU));
      container.querySelectorAll("[data-sp-r] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effR));
      container.querySelectorAll("[data-sp-a] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effA));

      container.querySelectorAll("[data-sp-u], [data-sp-r], [data-sp-a]").forEach((group, i) => {
        const fixed = [spSt.mode === "ring", effR === 1, effA === 1][i];
        group.querySelectorAll("button").forEach(b => b.disabled = fixed || b.dataset.val === "1");
      });
      container.querySelectorAll("[data-sp-chunks] button").forEach(b => {
        b.disabled = spSt.mode !== "ulysses";
        b.classList.toggle("active", !b.disabled && b.dataset.val === String(spSt.chunks));
      });
      const metric = (name, value) => `<div class="ols-metric"><div class="ols-metric-k">${name}</div><div class="ols-metric-v" style="font-size:15px">${value}</div></div>`;
      container.querySelector("[data-sp-metrics]").innerHTML =
        metric("总 SP 并行度", `${spSize} 卡`) + metric("本卡序列", `${plan.local} tokens`) +
        metric("单 peer A2A · Q", `${plan.peer.toFixed(2)} MiB`) +
        (effR > 1 ? metric("每轮 K/V", `${plan.ring.toFixed(2)} MiB`) :
          metric("每块 Q（MiB）", plan.reason && !plan.reason.includes("MiB") ? "无分块" : plan.payloads.map(n => n.toFixed(2)).join(" / ")));
      container.querySelector("[data-sp-svg]").innerHTML = overlapTimeline(axes, plan);
      const note = container.querySelector("[data-sp-note]");
      note.className = `ols-readout${plan.reason && effU > 1 ? " is-warn" : ""}`;
      note.innerHTML = overlapExplanation(axes, plan);
    }

    container.querySelector("[data-mf-limits]").addEventListener("change", e => {
      mfSt.limits = e.target.checked;
      renderMF();
    });
    container.querySelector("[data-sp-chunks]").addEventListener("click", e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      spSt.chunks = btn.dataset.val === "split" ? "split" : 2;
      renderSP();
    });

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
        if (selRes.size >= 5) selRes.delete(selRes.values().next().value);
        selRes.add(id);
      }
      container.querySelectorAll("[data-res]").forEach((b) => b.classList.toggle("active", selRes.has(b.dataset.res)));
      renderMF();
    });
    container.querySelector("[data-mf-be]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      mfSt.be = btn.dataset.val;
      container.querySelectorAll("[data-mf-be] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderMF();
    });
    container.querySelector("[data-mf-pr]").addEventListener("change", (e) => { mfSt.pr = e.target.checked; renderMF(); });

    container.querySelector("[data-sp-mode]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      spSt.mode = btn.dataset.val;
      if (spSt.mode === "ring") { spSt.u = 1; spSt.r = Math.max(2, spSt.r); spSt.a = 1; }
      else if (spSt.mode === "ulysses") { spSt.u = Math.max(2, spSt.u); spSt.r = 1; spSt.a = 1; }
      else if (spSt.mode === "usp") { spSt.u = Math.max(2, spSt.u); spSt.r = Math.max(2, spSt.r); spSt.a = 1; }
      else if (spSt.mode === "agkv") { spSt.u = Math.max(2, spSt.u); spSt.r = 1; spSt.a = Math.max(2, spSt.a); }
      container.querySelectorAll("[data-sp-mode] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderSP();
    });
    container.querySelector("[data-sp-hw]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      spSt.hw = btn.dataset.val;
      container.querySelectorAll("[data-sp-hw] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderSP();
    });
    container.querySelector("[data-sp-seq]").addEventListener("input", (e) => { spSt.seq = Number(e.target.value); renderSP(); });
    ["u", "r", "a"].forEach((axis) => {
      container.querySelector(`[data-sp-${axis}]`).addEventListener("click", (e) => {
        const btn = e.target.closest("[data-val]");
        if (!btn) return;
        spSt[axis] = Number(btn.dataset.val);
        renderSP();
      });
    });

    chNav.bind(container);
    renderMF();
    renderSP();
    return null;
  }

  // =========================================================================
  // LAB 5: tracer — 双框架单请求步进追踪器 (DeepSeek layer-lab transport + S1..S14 strip + C1..C8 chips)
  // Fixes audit-facts P0-2 (AuT 16 kHz / 1280:1) & P1-1 (-96.5%)
  // =========================================================================
  const TRACE_REFS = {
    S1: ["vInit", "sPlan"], S2: ["vStart", "vWait", "sRoute", "sReplicas"], S3: ["sJoin", "sProject", "model"],
    S4: ["vPrefill", "vDecode", "sStream"], S5: ["gpuPool", "ipc", "ipcRead"], S6: ["mtp", "sFeedback", "sReady"],
    S7: ["profile", "vCodes", "sRows", "sWindow"], S8: ["vEnd", "sDone", "backlog", "speechError"], S9: ["step", "perf"],
    S10: ["mixGate", "mixSetup", "mixBlog"], S10K: ["native", "kvMode", "kvRunner", "kvSend"],
    S11: ["overlap", "hccl", "perf"], S12: ["duplex", "report"], S13: ["truncate", "pacer"],
    S14: ["vAck", "vDuplex", "duplex"],
  };

  // Keep the chapter IDs stable, but never present the independent workloads
  // as if each step fed into the next on one physical execution path.
  const PATHS = {
    voice: { title: "语音生成", ids: ["S1","S2","S3","S4","S5","S6","S7","S8"] },
    mixed: { title: "Qwen-Image 混分", ids: ["S9","S10"] },
    native: { title: "原生分页 KV", ids: ["S10K"] },
    sp: { title: "独立 SP", ids: ["S11"] },
    dialogue: { title: "全双工", ids: ["S12","S13","S14"] },
  };
  function renderTracerLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);
    const table = new Map(data.traceSteps.map(it => [it.id, {
      ...it, chains: STEP_CANONICAL_CHAINS[it.id] || it.causalChains,
      dataPlane: it.tensorShape || it.dataPlane,
    }]));
    const initial = helpers?.initialStepId;
    let path = Object.keys(PATHS).find(k => PATHS[k].ids.includes(initial)) || "voice";
    let steps = PATHS[path].ids.map(id => table.get(id));
    let cur = Math.max(0, steps.findIndex(step => step.id === initial));
    let chainFilter = "ALL";
    let timer = null;
    let speedMs = 2200;

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      const pb = container.querySelector("[data-play]");
      if (pb) {
        pb.innerHTML = `${ICO.play}<span>逐步播放</span>`;
        pb.classList.remove("is-primary");
      }
    }

    container.innerHTML = `
      <div class="omni-lab-shell">
        <header class="ols-head">
          <div class="ols-brand">
            <span class="ols-emblem">${ICO.labTracer}</span>
            <div>
              <div class="ols-kicker">Lab 5 · Dual-Framework Request Tracer</div>
              <h1>双框架分路径追踪器</h1>
            </div>
          </div>
          <div class="ols-transport" aria-label="步进控制">
            <button type="button" class="ols-tbtn" data-first aria-label="第一步">${ICO.first}</button>
            <button type="button" class="ols-tbtn" data-prev aria-label="上一步">${ICO.prev}</button>
            <button type="button" class="ols-tbtn" data-play>${ICO.play}<span>逐步播放</span></button>
            <button type="button" class="ols-tbtn" data-next aria-label="下一步">${ICO.next}</button>
            <button type="button" class="ols-tbtn" data-last aria-label="最后一步">${ICO.last}</button>
            <button type="button" class="ols-tbtn mono" data-speed aria-label="播放速度">1×</button>
          </div>
        </header>
        <p class="ols-sub">先选一条请求路径。步进和播放仅在当前路径内进行。单步页面展示独立机制。蓝绿两栏是实现对照，未必运行同一模型。可用 C1–C8 高亮路径中的相关步骤。</p>
        <div class="ols-bar"><div class="ols-pills" data-paths>
          ${Object.entries(PATHS).map(([k, v]) => `<button type="button" class="ols-pill" data-path="${k}">${v.title} · ${v.ids.length} 步</button>`).join("")}
        </div></div>
        <div class="ols-bar">
          <div class="ols-pills" data-chains>
            <button type="button" class="ols-pill active" data-chain="ALL">本路径全部</button>
            ${CANONICAL_CHAINS.map((c) => `<button type="button" class="ols-pill mono" data-chain="${c.id}" title="${esc(c.title)}">${c.id} · ${esc(c.short)}</button>`).join("")}
          </div>
        </div>
        <div class="ols-stage">
          <div class="ols-svg-frame" data-rail></div>
          <div class="ols-step-strip" data-strip></div>
        </div>
        <div class="ols-foot">
          <div class="ols-grid-2" data-cards></div>
          <div class="ols-readout" data-foot></div>
        </div>
      </div>
    `;

    function draw() {
      const s = steps[cur];
      container.querySelectorAll("[data-path]").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.path === path);
        btn.setAttribute("aria-pressed", String(btn.dataset.path === path));
      });
      container.querySelectorAll("[data-chain]").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.chain === chainFilter);
        btn.disabled = btn.dataset.chain !== "ALL" && !steps.some(step => step.chains.includes(btn.dataset.chain));
      });
      container.querySelectorAll(".ols-transport button").forEach(btn => btn.disabled = steps.length === 1);

      // Dual-rail progress SVG with WCAG AA legible labels (uses --text-muted, NOT faint --text-dim)
      const W = 860, H = 104;
      const x0 = 106, stepW = (W - x0 - 26) / Math.max(1, steps.length - 1);
      let nodes = "";
      steps.forEach((st, i) => {
        const x = steps.length === 1 ? W / 2 : x0 + i * stepW;
        const active = i === cur;
        const matched = chainFilter === "ALL" || st.chains.includes(chainFilter);
        const op = matched ? 1 : 0.28;
        nodes += `<g style="cursor:pointer;opacity:${op}" data-rail-idx="${i}">`;
        if (active) {
          nodes += `<line x1="${x.toFixed(1)}" y1="12" x2="${x.toFixed(1)}" y2="84" stroke="var(--accent)" stroke-dasharray="3 2" stroke-width="1.3"/>`;
        }
        nodes += `<circle cx="${x.toFixed(1)}" cy="32" r="${active ? 7.2 : 4.5}" fill="${active ? "var(--ev-b)" : "var(--bg-panel)"}" stroke="var(--ev-b)" stroke-width="${active ? 2.2 : 1.3}"/>`;
        nodes += `<circle cx="${x.toFixed(1)}" cy="68" r="${active ? 7.2 : 4.5}" fill="${active ? "var(--ev-a)" : "var(--bg-panel)"}" stroke="var(--ev-a)" stroke-width="${active ? 2.2 : 1.3}"/>`;
        nodes += `<text x="${x.toFixed(1)}" y="96" font-size="9.6" font-weight="${active ? 700 : 500}" fill="${active ? "var(--accent)" : "var(--text-muted)"}" text-anchor="middle" style="font-family:var(--font-mono)">${esc(st.id)}</text>`;
        nodes += `</g>`;
      });

      const railEl = container.querySelector("[data-rail]");
      railEl.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="双框架请求追踪轨">
          <text x="12" y="36" font-size="10.8" font-weight="650" fill="var(--ev-b)" style="font-family:var(--font-mono)">vLLM-Omni</text>
          <text x="12" y="72" font-size="10.8" font-weight="650" fill="var(--ev-a)" style="font-family:var(--font-mono)">SGLang-Omni</text>
          <line x1="${x0}" y1="32" x2="${W - 26}" y2="32" stroke="var(--ev-b)" stroke-opacity="0.32" stroke-width="1.8"/>
          <line x1="${x0}" y1="68" x2="${W - 26}" y2="68" stroke="var(--ev-a)" stroke-opacity="0.32" stroke-width="1.8"/>
          ${nodes}
        </svg>
      `;
      railEl.querySelectorAll("[data-rail-idx]").forEach((g) => {
        g.addEventListener("click", () => {
          stop();
          cur = Number(g.dataset.railIdx);
          draw();
        });
      });

      container.querySelector("[data-strip]").innerHTML = steps
        .map((st, i) => {
          const matched = chainFilter === "ALL" || st.chains.includes(chainFilter);
          return `<button type="button" class="ols-step-cell ${st.layerId}${i === cur ? " active" : ""}${!matched ? " is-dim" : ""}" data-idx="${i}">
            <span class="ols-step-id"><span>${esc(st.id)}</span><span style="font-size:9.6px;color:var(--ols-dim)">${esc(st.chains.join("/"))}</span></span>
            <span class="ols-step-lbl">${esc(st.phase)}</span>
          </button>`;
        })
        .join("");

      const renderSide = (badgeCls, fwName, topCls, side) => `
        <div class="ols-paper-card ${topCls}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px">
            <span class="ols-badge ${badgeCls}">${fwName}</span>
            <strong style="font-size:12.6px;color:var(--ols-ink)">${esc(side.component || `${s.id} · ${s.phase}`)}</strong>
          </div>
          ${side.symbol ? `<div style="margin-bottom:8px"><span class="ols-code" style="display:inline-block">${esc(side.symbol)}</span></div>` : ""}
          ${side.dataFlow ? `<div style="font-size:12.6px;line-height:1.62;color:var(--ols-ink);margin-bottom:6px">${esc(side.dataFlow)}</div>` : ""}
          ${side.detail ? `<div style="font-size:12px;line-height:1.56;color:var(--ols-muted);margin-bottom:6px">${esc(side.detail)}</div>` : ""}
          ${side.metric ? `<div style="font-family:var(--font-mono);font-size:11.2px;color:var(--ols-accent);padding-top:6px;border-top:1px solid var(--ols-border-soft)">${esc(side.metric)}</div>` : ""}
        </div>
      `;

      container.querySelector("[data-cards]").innerHTML =
        renderSide("b", "vLLM-Omni", "top-b", s.vllm) +
        renderSide("a", "SGLang-Omni", "top-a", s.sglang);

      const foot = container.querySelector("[data-foot]");
      foot.innerHTML = `
        <div style="margin-bottom:6px">
          <b>${esc(s.id)} · ${esc(s.title)}</b>
          ${s.chains.map((c) => ` <span class="ols-badge c">${esc(c)}</span>`).join("")}
          &nbsp;·&nbsp; <b>载荷：</b><code>${esc(s.dataPlane)}</code>
        </div>
        ${s.keyDifference ? `<div style="margin-bottom:8px"><b>双框架核心分叉：</b>${esc(s.keyDifference)}</div>` : ""}
        <div>${citations(...TRACE_REFS[s.id])}</div><div class="ols-ch-row"><span>关联章节：</span>${chNav.renderButtons(s.chapters)}</div>
      `;
      chNav.bind(foot);
    }

    container.querySelector("[data-first]").addEventListener("click", () => { stop(); cur = 0; draw(); });
    container.querySelector("[data-last]").addEventListener("click", () => { stop(); cur = steps.length - 1; draw(); });
    container.querySelector("[data-prev]").addEventListener("click", () => { stop(); cur = (cur - 1 + steps.length) % steps.length; draw(); });
    container.querySelector("[data-next]").addEventListener("click", () => { stop(); cur = (cur + 1) % steps.length; draw(); });
    container.querySelector("[data-play]").addEventListener("click", (e) => {
      if (timer) {
        stop();
        return;
      }
      const pb = e.currentTarget;
      pb.innerHTML = `${ICO.pause}<span>暂停</span>`;
      pb.classList.add("is-primary");
      timer = setInterval(() => {
        if (!container.isConnected) {
          stop();
          return;
        }
        cur = (cur + 1) % steps.length;
        draw();
      }, speedMs);
    });
    container.querySelector("[data-speed]").addEventListener("click", (e) => {
      speedMs = speedMs === 2200 ? 1100 : 2200;
      e.currentTarget.textContent = speedMs === 1100 ? "2×" : "1×";
      if (timer) {
        clearInterval(timer);
        timer = setInterval(() => {
          if (!container.isConnected) { stop(); return; }
          cur = (cur + 1) % steps.length;
          draw();
        }, speedMs);
      }
    });
    container.querySelector("[data-paths]").addEventListener("click", e => {
      const btn = e.target.closest("[data-path]");
      if (!btn) return;
      stop();
      path = btn.dataset.path;
      steps = PATHS[path].ids.map(id => table.get(id));
      cur = 0;
      chainFilter = "ALL";
      draw();
    });
    container.querySelector("[data-chains]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-chain]");
      if (!btn) return;
      stop();
      chainFilter = btn.dataset.chain;
      container.querySelectorAll("[data-chains] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      if (chainFilter !== "ALL") {
        const firstMatch = steps.findIndex((st) => st.chains.includes(chainFilter));
        if (firstMatch >= 0) cur = firstMatch;
      }
      draw();
    });
    container.querySelector("[data-strip]").addEventListener("click", (e) => {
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
  // Fixes audit-live-ux P2-3 (7 broad category pills instead of 34-chip wall),
  // audit-facts P0-5 (3-img 10 vs 4-img 11 chunks), P1-2 (16.7% vs +20.0%), P1-9 (600.0 s), canonical C1-C8
  // =========================================================================
  const BROAD_CATS = [
    "全部",
    "控制面与配置",
    "流式与调度",
    "SPG 与副本",
    "通信与连接器",
    "Diffusion / MixFusion",
    "序列并行与硬件",
    "Session 与 Full-Duplex",
  ];

  function mapBroadCategory(rawCat, key) {
    const s = `${rawCat || ""} ${key || ""}`.toLowerCase();
    if (/full-duplex|session|gather_window|max_state_bytes|forcedaligner|drop-oldest/.test(s)) return "Session 与 Full-Duplex";
    if (/mixfusion|diffusion|step_execution|request_batch|async_output_timeout/.test(s)) return "Diffusion / MixFusion";
    if (/序列并行|ascend|rocm|ulysses|ring_ce|packed_qkv|hccl|异构硬件/.test(s)) return "序列并行与硬件";
    if (/connector|relay|通信|ipc|mooncake|shm|nixl|mori|yuanrong|ack_timeout|streamchunkbatch/.test(s)) return "通信与连接器";
    if (/spg|副本|mps|weight-share|replica|gpu_memory_fraction|tp_size|max_total_tokens/.test(s)) return "SPG 与副本";
    if (/流式|async|chunk|调度|preemption|批|背压|stream_delivery|投机|eagle|dual-ar|cudagraph|cuda graph|执行器|交替/.test(s)) return "流式与调度";
    return "控制面与配置";
  }

  const SCENARIO_REFS = {
    "wi-qwen3-cudagraph": ["sweep"], "wi-qwen3-async-chunk": ["sweep", "report"],
    "wi-qwen3-async-output": ["sweep"], "wi-unbalanced-replica": ["replicas"],
    "wi-tts-disagg-vs-fuse": ["report"], "wi-spg-mps-share": ["mps", "weights", "spg"],
    "wi-dual-ar-graph": ["fish", "dualBench"], "wi-mixfusion-prime": ["mixGate", "mixBlog"],
    "wi-ascend-sp-trap": ["hccl", "overlap"], "wi-fullduplex-feedback": ["truncate", "pacer", "duplex"],
  };
  // Configuration definitions absent from the chapter bibliography. Resolve
  // their paths against precisely the same snapshots as the chapter citations.
  const CLI = "entrypoints/cli/serve.py";
  const SCHEMA = "config/schema.py";
  const TRANSFER = "distributed/omni_connectors/connectors/";
  const CONFIG_LOCATIONS = {
    VLLM_OMNI_PACKED_QKV: ["diffusion/envs.py", "37-38"],
    VLLM_OMNI_ROCM_FUSED_QKV_PACK: ["diffusion/envs.py", "37-38"],
    VLLM_OMNI_RING_CE_TRANSPORT: ["diffusion/attention/backends/ring_flash_attn.py", "84-97"],
    VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT: ["diffusion/diffusion_engine.py", "102-126"],
    "--omni": [CLI, "235-272"],
    "--api-server-count": [CLI, "285-316"],
    use_async_omni_output: ["model_executor/models/qwen3_omni/qwen3_omni.py", "347-396"],
    max_num_seqs: ["config/stage_config.py", "710-736"],
    num_replicas: ["config/omni_config.py", "850-860"],
    recompute_preemption: ["config/omni_config.py", "675-689"],
    ar_prefill_admission_min_batch: ["core/sched/omni_ar_scheduler.py", "662-669"],
    cudagraph_mode: ["deploy/qwen3_omni_moe.yaml", "178-193"],
    step_execution: ["diffusion/data.py", "1422-1433"],
    request_batch_max_wait_ms: ["diffusion/data.py", "1696-1699"],
    diffusion_graph_warmup_profiles: ["diffusion/diffusion_engine.py", "309-326"],
    "--enable-mixfusion": ["diffusion/data.py", "1422-1424"],
    "--mixfusion-min-chunk-tokens": ["diffusion/data.py", "1422-1424"],
    "--mixfusion-max-chunks": ["diffusion/data.py", "1422-1424"],
    "--ulysses-a2a-backend": [CLI, "882-895"],
    "--ulysses-overlap-chunks": [CLI, "897-909"],
    ulysses_mode: [CLI, "872-879"],
    ulysses_degree: ["config/omni_config.py", "930-940"],
    "additional_config.ulysses_overlap_chunk_sizes": [CLI, "897-909"],
    SharedMemoryConnector: [TRANSFER + "shm_connector.py", "30-65"],
    MooncakeStoreConnector: [TRANSFER + "mooncake_store_connector.py", "23-50"],
    MoriTransferEngineConnector: [TRANSFER + "mori_transfer_engine_connector.py", "197-205"],
    NixlConnector: [TRANSFER + "nixl_connector.py", "80-112"],
    YuanrongConnector: [TRANSFER + "yuanrong_connector.py", "19-42"],
    YuanrongTransferEngineConnector: ["platforms/npu/omni_connectors/yuanrong_transfer_engine_connector.py", "80-112"],
    "stages.<stage>.process": [SCHEMA, "437-451"],
    "processes.<group>.num_replicas": [SCHEMA, "318-341"],
    "stages.<stage>.tp_size": [SCHEMA, "437-451"],
    replica_devices: [SCHEMA, "318-341"],
    gpu_memory_fraction: [SCHEMA, "444-451"],
    max_total_tokens: [SCHEMA, "161-178"],
    max_in_flight: ["pipeline/coordinator.py", "156-183"],
    "stream_delivery.max_total_backlog_bytes": [SCHEMA, "655-661"],
    cuda_ipc_slot_size_kb: [SCHEMA, "137-144"],
    ack_timeout_s: ["comm/engine.py", "146-152"],
    gather_window_ms: ["scheduling/session.py", "152-161"],
    max_state_bytes_per_session: ["scheduling/session.py", "75-78"],
    enable_multi_layer_eagle: ["scheduling/omni_scheduler.py", "1187-1204"],
    disable_cuda_graph: [SCHEMA, "163-171"],
    http_routes: [SCHEMA, "477-486"],
    UMMController: ["pipeline/umm.py", "112-142"],
    MooncakeRelay: ["relay/mooncake.py", "351-375"],
  };

  function codeLink(fw, path, lines, label = "源码") {
    const vllm = fw === "vLLM-Omni";
    const repo = vllm ? "vllm-project/vllm-omni" : "sgl-project/sglang-omni";
    const prefix = vllm ? "vllm_omni" : "sglang_omni";
    const sha = window.OMNI_BOOK_DATA.sourceRevisions[fw];
    const url = `https://github.com/${repo}/blob/${sha}/${prefix}/${path}#L${lines.replace("-", "-L")}`;
    return `<a href="${esc(url)}" title="${esc(path)} · ${lines}" target="_blank" rel="noopener noreferrer" style="color:var(--ev-b);text-decoration:underline">${esc(label)} ↗</a>`;
  }

  function configLinks({ key, fw }) {
    const symbol = key.split(" ")[0].replace(/^async_omni_output$/, "use_async_omni_output");
    const location = CONFIG_LOCATIONS[symbol];
    const source = location ? codeLink(fw, ...location) : "";
    const related = [
      [/--weight-share|--mps|replica_devices|max_total_tokens/i, ["weights", "mps"]],
      [/mixfusion/i, ["mixSetup", "mixGate"]],
      [/overlap/i, ["overlap"]],
      [/hccl/i, ["hccl"]],
      [/send_kv_pages|kv_pool/i, ["kvSend", "kvPages"]],
      [/kv_transfer_config|omni_kv_config|diffusion_kv_mode/i, ["kvMode"]],
      [/mooncaketransferengine/i, ["gpuPool"]],
      [/CudaIpcRelay|ack_timeout/i, ["ipcCancel"]],
      [/backlog/i, ["backlog", "speechError"]],
      [/codec_chunk|prefix_caching|^async_chunk$/i, ["profile"]],
      [/VLLM_OMNI_EVENT_DRIVEN_ORCH/, ["orch"]],
    ].find(([pattern]) => pattern.test(key));
    const links = [source, related ? citations(...related[1]) : ""].filter(Boolean);
    return `<div style="font-size:11.5px">${links.join(" · ")}</div>`;
  }
  function normalizeConfigs(raw) {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((it) => {
      const key = it.key || it.name || it.flag || "";
      const rawCat = it.cat || it.category || it.type || "配置";
      let def = it.def || it.default || it.value || "—";
      if (key === "VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT" && def === "默认宽限期") def = "600.0 s";
      return {
        key,
        fw: it.fw || it.framework || it.engine || "Omni",
        rawCat,
        broadCat: mapBroadCategory(rawCat, key),
        def,
        desc: it.desc || it.description || it.doc || it.summary || "",
        chapter: it.chapter || (Array.isArray(it.chapters) && it.chapters[0]) || "附录_全模态推理系统工程实战与推演手册",
      };
    });
  }

  function normalizeWhatIfs(raw) {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((it, i) => {
      const id = it.id || `W${i + 1}`;
      const canonicalChain = WHATIF_CANONICAL_CHAIN[id] || it.chain || it.causalChain || `C${(i % 8) + 1}`;
      const baseline = it.baseline || it.before || "示例基线";
      return {
        id,
        chain: canonicalChain,
        fw: it.fw || it.framework || "",
        title: it.title || it.name || it.toggleLabel || `实验 ${i + 1}`,
        baseline,
        mutated: it.mutation || it.mutated || it.after || it.impact || "",
        latencyDelta: it.latencyDelta || "",
        throughputDelta: it.throughputDelta || "",
        risk: it.memoryOrRisk || "",
        ripple: it.explanation || it.ripple || it.mechanism || "",
        chapter: it.chapter || (Array.isArray(it.chapters) && it.chapters[0]) || "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计",
      };
    });
  }

  function renderSandboxLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);
    const configs = normalizeConfigs(data && data.configItems);
    const whatifs = normalizeWhatIfs(data && data.whatIfScenarios);

    const focusedChain = helpers && helpers.focusedChainId ? helpers.focusedChainId : null;
    let activeTab = focusedChain ? "whatif" : "config";
    let fwFilter = "全部";
    let catFilter = "全部";
    let query = "";
    let chainFilter = focusedChain || "ALL";
    let selectedW = focusedChain
      ? (whatifs.find((w) => w.chain === focusedChain) || whatifs[0]).id
      : whatifs[0].id;

    container.innerHTML = `
      <div class="omni-lab-shell">
        <header class="ols-head">
          <div class="ols-brand">
            <span class="ols-emblem">${ICO.labSandbox}</span>
            <div>
              <div class="ols-kicker">Lab 6 · Config Reference & Counterfactual Sandbox</div>
              <h1>配置/通信速查与反事实沙盘</h1>
            </div>
          </div>
          <div class="ols-tabs" data-tabs>
            <button type="button" class="ols-tab${activeTab === "config" ? " active" : ""}" data-tab="config">① ${configs.length} 项配置/通信速查</button>
            <button type="button" class="ols-tab${activeTab === "whatif" ? " active" : ""}" data-tab="whatif">② ${whatifs.length} 大反事实沙盘</button>
          </div>
        </header>
        <p class="ols-sub">检索双框架配置和通信后端。配置条目附同期源码。沙盘以指定实验或教学假设作比较，请核对版本、设备与负载条件再复用。</p>

        <div data-pane="config" style="${activeTab === "config" ? "" : "display:none"}">
          <div class="ols-bar">
            <div class="ols-search-wrap">
              ${ICO.search}
              <input type="text" class="ols-input" placeholder="搜索配置名、环境变量、Connector、IPC、Ascend…" data-q/>
            </div>
            <div class="ols-pills" data-fw>
              ${["全部", "vLLM-Omni", "SGLang-Omni"].map((f) => `<button type="button" class="ols-pill${f === "全部" ? " active" : ""}" data-val="${esc(f)}">${esc(f)}</button>`).join("")}
            </div>
          </div>
          <div class="ols-stage">
            <div class="ols-pills" data-cat>
              ${BROAD_CATS.map((c) => `<button type="button" class="ols-pill${c === "全部" ? " active" : ""}" data-val="${esc(c)}">${esc(c)}</button>`).join("")}
            </div>
            <div class="ols-table-wrap" data-cfg-tbl></div>
          </div>
        </div>

        <div data-pane="whatif" style="${activeTab === "whatif" ? "" : "display:none"}">
          <div class="ols-bar">
            <div class="ols-pills" data-w-chains>
              <button type="button" class="ols-pill${chainFilter === "ALL" ? " active" : ""}" data-chain="ALL">全部 (${whatifs.length})</button>
              ${CANONICAL_CHAINS.map((c) => `<button type="button" class="ols-pill mono${chainFilter === c.id ? " active" : ""}" data-chain="${c.id}">${c.id} · ${esc(c.short)}</button>`).join("")}
            </div>
          </div>
          <div class="ols-stage">
            <div data-w-detail></div>
            <div class="ols-grid-2" data-w-grid></div>
          </div>
          <div class="ols-foot">
            <div style="font-size:12.4px;font-weight:650;color:var(--ols-ink)">全书规范因果传导链（C1–C8 · 点击筛选对应沙盘）</div>
            <div class="ols-table-wrap">
              <table class="ols-table">
                <thead><tr><th>ID</th><th>因果传导链（对齐 00B）</th><th>关联章节</th></tr></thead>
                <tbody data-chain-tbl>
                  ${CANONICAL_CHAINS.map((c) => `<tr class="${chainFilter === c.id ? "is-hi" : ""}" style="cursor:pointer" data-pick-chain="${c.id}">
                    <td><span class="ols-badge c">${c.id}</span></td>
                    <td>${esc(c.title)}</td>
                    <td>${chNav.renderButtons(c.chapters)}</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    function renderConfigs() {
      const ql = query.trim().toLowerCase();
      const rows = configs.filter((c) => {
        if (fwFilter !== "全部" && !c.fw.toLowerCase().includes(fwFilter.toLowerCase().split("-")[0])) return false;
        if (catFilter !== "全部" && c.broadCat !== catFilter) return false;
        if (!ql) return true;
        return `${c.key} ${c.fw} ${c.rawCat} ${c.broadCat} ${c.def} ${c.desc}`.toLowerCase().includes(ql);
      });
      const wrap = container.querySelector("[data-cfg-tbl]");
      wrap.innerHTML = rows.length
        ? `<table class="ols-table">
            <thead><tr><th>配置 / 符号（点击复制）</th><th>框架</th><th>分类</th><th>默认值 / 规格</th><th>工程语义与约束</th><th>章节</th></tr></thead>
            <tbody>
              ${rows.map((r) => {
                const fwCls = r.fw.toLowerCase().includes("sgl") ? "a" : r.fw.toLowerCase().includes("vllm") ? "b" : "c";
                return `<tr>
                  <td><button type="button" class="ols-code" style="cursor:pointer;text-align:left" data-copy-key="${esc(r.key)}" title="点击复制">${esc(r.key)}</button></td>
                  <td><span class="ols-badge ${fwCls}">${esc(r.fw)}</span></td>
                  <td style="white-space:nowrap;color:var(--ols-muted)">${esc(r.rawCat)}</td>
                  <td><span class="ols-code">${esc(r.def)}</span></td>
                  <td>${esc(r.desc)}${configLinks(r)}</td>
                  <td>${chNav.renderButtons([r.chapter])}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`
        : `<div class="ols-readout">未找到匹配项，请尝试清空关键词或切换分类过滤。</div>`;

      wrap.querySelectorAll("[data-copy-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = btn.dataset.copyKey;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(val).catch(() => {});
          }
          if (helpers && typeof helpers.showToast === "function") {
            helpers.showToast(`已复制 ${val}`);
          }
        });
      });
      chNav.bind(wrap);
    }

    function renderWhatIfs() {
      const visible = chainFilter === "ALL" ? whatifs : whatifs.filter((w) => w.chain === chainFilter);
      const list = visible.length ? visible : whatifs;
      if (!list.some((w) => w.id === selectedW)) selectedW = list[0].id;
      const curW = list.find((w) => w.id === selectedW) || list[0];

      const deltas = [curW.throughputDelta, curW.latencyDelta]
        .filter(Boolean)
        .map((d) => `<span class="ols-badge r" style="margin-left:4px">${esc(d)}</span>`)
        .join("");

      const detail = container.querySelector("[data-w-detail]");
      detail.innerHTML = `
        <div class="ols-paper-card" style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
            <div>
              <span class="ols-badge c">${esc(curW.chain)}</span>
              ${curW.fw ? `<span class="ols-badge ${curW.fw.toLowerCase().includes("sgl") ? "a" : "b"}" style="margin-left:4px">${esc(curW.fw)}</span>` : ""}
              <strong style="font-size:14px;margin-left:6px">${esc(curW.title)}</strong>${deltas}
            </div>
            <div>${chNav.renderButtons([curW.chapter])}</div>
          </div>
          <div class="ols-grid-2">
            <div class="ols-paper-card top-a">
              <div style="font-size:11px;font-weight:650;color:var(--ev-a);margin-bottom:4px">对照基线 (Baseline)</div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--ols-ink);line-height:1.5">${esc(curW.baseline)}</div>
            </div>
            <div class="ols-paper-card top-r">
              <div style="font-size:11px;font-weight:650;color:var(--danger);margin-bottom:4px">变更情形 (Counterfactual)</div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--danger);line-height:1.5">${esc(curW.mutated)}</div>
            </div>
          </div>
          <div class="ols-readout">
            ${curW.risk ? `<div style="margin-bottom:4px"><b style="color:var(--ev-d)">系统风险：</b>${esc(curW.risk)}</div>` : ""}
            <b>条件与解释</b>　${esc(curW.ripple)}<div>${citations(...(SCENARIO_REFS[curW.id] || ["report"]))}</div>
          </div>
        </div>
      `;
      chNav.bind(detail);

      const grid = container.querySelector("[data-w-grid]");
      grid.innerHTML = list
        .map((w) => `<button type="button" class="ols-whatif-card${w.id === curW.id ? " active" : ""}" data-wid="${esc(w.id)}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:4px">
            <strong style="font-size:12.6px;color:var(--ols-ink)">${esc(w.title)}</strong>
            <span class="ols-badge c">${esc(w.chain)}</span>
          </div>
          <div style="font-size:11.4px;color:var(--danger);font-family:var(--font-mono);line-height:1.45">${esc(w.mutated)}</div>
        </button>`)
        .join("");

      grid.querySelectorAll("[data-wid]").forEach((card) => {
        card.addEventListener("click", () => {
          selectedW = card.dataset.wid;
          renderWhatIfs();
        });
      });

      container.querySelectorAll("[data-chain-tbl] tr").forEach((tr) => {
        tr.classList.toggle("is-hi", tr.dataset.pickChain === chainFilter);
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
      container.querySelectorAll("[data-fw] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderConfigs();
    });
    container.querySelector("[data-cat]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      catFilter = btn.dataset.val;
      container.querySelectorAll("[data-cat] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderConfigs();
    });
    container.querySelector("[data-w-chains]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-chain]");
      if (!btn) return;
      chainFilter = btn.dataset.chain;
      container.querySelectorAll("[data-w-chains] .ols-pill").forEach((b) => b.classList.toggle("active", b === btn));
      renderWhatIfs();
    });
    container.querySelector("[data-chain-tbl]").addEventListener("click", (e) => {
      if (e.target.closest("[data-ol-ch]")) return;
      const tr = e.target.closest("[data-pick-chain]");
      if (!tr) return;
      chainFilter = tr.dataset.pickChain;
      container.querySelectorAll("[data-w-chains] .ols-pill").forEach((b) => b.classList.toggle("active", b.dataset.chain === chainFilter));
      renderWhatIfs();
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
        container.innerHTML = `<div class="omni-lab-shell"><div class="ols-foot"><div class="ols-readout is-warn">未知工程实验室：<code>${esc(labId)}</code></div></div></div>`;
        return null;
      }
      return fn(container, data || window.OMNI_BOOK_DATA || {}, helpers || {});
    },
  };
})();

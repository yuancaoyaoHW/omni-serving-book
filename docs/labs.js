/* Omni-Serving 6 Full-Screen Interactive Engineering Labs (v2.0 · Calm Light-First DeepSeek layer-lab Aesthetic)
 * 100% offline, zero external deps, pure CSS-variable Light/Dark theming.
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

  // Canonical C1-C8 causal chains (matching textbook/00B & build_site.py v2.0)
  const CANONICAL_CHAINS = [
    { id: "C1", short: "Codec 1920:1 & Async Chunk", title: "Codec 1920:1 & 3.6× 音频膨胀 → Async Chunk / Async Output / 副本回迁", chapters: ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘"] },
    { id: "C2", short: "MPS+IPC & Dual-AR 单图", title: "轻量声学 27% GPU 忙 → 同卡 MPS+IPC 权重共享 & Dual-AR 单图", chapters: ["08_SPG拓扑理论与部署决策第一性原理", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "C3", short: "逐拍反馈融合", title: "逐拍反馈强耦合 → Feedback 融合 talker_ar 与同进程 priority stream", chapters: ["08_SPG拓扑理论与部署决策第一性原理", "09_SGLang-Omni源码调用链与Pipeline内部机制"] },
    { id: "C4", short: "4 层零拷贝 & Paged KV", title: "跨阶段异构大张量 → 4 层零拷贝 (stranded_slots) & AR→DiT Paged KV", chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "C5", short: "MixFusion & Step CB", title: "混合分辨率填充/队头阻塞 → MixFusion 1D GCD 切块 + fits_chunk_budget + 3 路 Attention", chapters: ["05_Diffusion_Runtime与Continuous_Batching", "06_MixFusion混合分辨率批处理原理与实测"] },
    { id: "C6", short: "4 模 SP & CUDA/Ascend", title: "高分图/长视频 O(S²) 墙 → 4 维 Sequence Parallel + CUDA Zero-SM CE vs Ascend 侧流 HCCL", chapters: ["07_Diffusion_Sequence_Parallel与异构硬件实现"] },
    { id: "C7", short: "全双工打断与提交", title: "全双工三重时间漂移 → response_id 穿透打断 + 3 级播放感知提交 + drop-oldest 反馈边", chapters: ["11_Full-Duplex全双工交互式运行时"] },
    { id: "C8", short: "生态广度 vs 单卡密度", title: "广度生态 vs 极简单卡密度 → OmniPlatform/VeRL/单副本摘除 vs 四层栈/波次级联失败", chapters: ["02_vLLM-Omni演进与Stage_Graph范式", "03_vLLM-Omni副本池_跨Stage传输与Session控制", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"] },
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
    S10: ["C4", "C5"],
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
        grid-template-columns: repeat(7, minmax(0, 1fr));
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
        summary: "音视频理解 + 文本/语音双流输出，三阶段异构流水线（Thinker + Talker/MTP + Code2Wav）。",
        chapters: ["01_全模态模型解剖与计算特征", "04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理"],
        views: {
          sglang: {
            headline: "SGLang-Omni · SPG 反馈融合 + 进程分组 + 4 层零拷贝",
            kpi: "14.4 req/s · p95 TTFA 0.41 s",
            metrics: "1×H200 c=16: 14.4 req/s (1.32× 最快竞品) · p95 TTFA 0.41 s [B]",
            stages: [
              { id: "S0", kind: "b", die: "S0", short: "Thinker", title: "Stage · thinker", sub: "30B-A3B MoE", gpuGroup: "GPU 0", commGroup: "Proc: thinker", proc: "process: thinker (r=1)", gpu: "GPU 0", sched: "OmniScheduler (RadixCache)", sync: "Bufferable Stream", bottle: "Prefill / 长上下文 KV", insight: "主干理解阶段在 <b class=\"cobalt\">GPU 0</b> 产出文本 token 与音视频位 hidden states，经 <b class=\"top\">Tier 1 CUDA IPC</b> 零拷贝喂给下游。", detail: "<code>ThinkerModelRunner</code> 注入音视频与 deepstack 嵌入；禁用上游 <code>event_loop_overlap</code> 严格对齐 chunk 边界。" },
              { id: "S1", kind: "t", die: "S1", short: "Talker+MTP", title: "Stage · talker_ar (融合)", sub: "Talker + 5L MTP 闭环", gpuGroup: "GPU 1/2", commGroup: "同进程 LOCAL_OBJ", proc: "process: talker_group", gpu: "GPU 0 / GPU 1-2", sched: "OmniScheduler + FeedbackAR", sync: "Per-step Feedback 内聚", bottle: "消灭 Talker↔MTP 跨进程税", insight: "SPG 原则将逐拍强反馈的 Talker 与 Code Predictor 融合为 <b class=\"top\">talker_ar</b> 单 Stage，零跨进程往返。", detail: "通过 <code>FeedbackStrategy</code> 融合 Talker 与 MTP，杜绝“架构直译”带来的高频 IPC 发射税。" },
              { id: "S2", kind: "k", die: "S2", short: "Code2Wav", title: "Stage · code2wav", sub: "200M · priority stream", gpuGroup: "GPU 1/2", commGroup: "同进程 LOCAL_OBJ", proc: "同进程共享 Context", gpu: "与 Talker 同卡共享", sched: "Code2WavScheduler (3 消息)", sync: "new_req / chunk / done", bottle: "优先级流防时间片抖动", insight: "与 <b class=\"top\">talker_ar</b> 同进程共享 CUDA Context，经 <b class=\"key\">Tier 0 LOCAL_OBJECT</b> 零序列化直收码本，在 priority stream 合成 24 kHz PCM。", detail: "保留独立 <code>Code2WavScheduler</code> 同时消除数据面拷贝；大音频回传 Coordinator 走 ZMQ 双帧 <code>copy=False</code>。" },
              { id: "CTRL", kind: "v", die: "IO", short: "Coordinator", title: "Coordinator + Stage IO", sub: "固定 βₐ · 1 GiB 驱逐", gpuGroup: "CPU 控制面", commGroup: "ZMQ 控制面", proc: "Main Coordinator", gpu: "CPU Control Plane", sched: "AggregatedInput + lane_tails", sync: "ZMQ PUSH/PULL + Abort", bottle: "全管线 fail-fast", insight: "准入期固化请求副本绑定 <b class=\"draft\">βₐ</b> 与单调 <b>generation</b>；全局音频积压超 <b>1 GiB</b> 整条驱逐最久空闲流，绝不丢单块。", detail: "<code>StreamQueue</code> 严保音频连续性，超限按 <code>reader_idle_since_s</code> 整条返回 HTTP 503；子进程死亡触发全管线波次退出。" },
            ],
            edges: [
              { from: 0, to: 1, label: "Tier 1 CUDA IPC", color: "t", dashed: false, tier: "Direct / 64 KiB Pooled CudaIpcRelay", sync: "Bufferable Stream (零拷贝)", detail: "同卡跨进程走 Direct CUDA IPC；跨卡 P2P 走 64 KiB 连续槽 <code>CudaIpcRelay</code> + 目标卡导入 Event + <code>stranded_slots</code> 防 GPU UAF。" },
              { from: 1, to: 2, label: "Tier 0 LOCAL_OBJ", color: "k", dashed: false, tier: "LocalStageDispatcher (Python Ref)", sync: "零序列化 · 无 ZMQ · 无 ACK", detail: "同进程 Process Grouping 直接传递只读 Python 对象引用，彻底消灭数据面拷贝与同步开销。" },
              { from: 3, to: 0, label: "βₐ 准入路由", color: "b", dashed: true, tier: "ZMQ PUSH/PULL 控制面", sync: "Control-before-wait", detail: "Coordinator 负责准入、副本绑定与 Abort PUB/SUB，数据面大张量旁路直传。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · 3×GPU StagePool 异步分块（1×Thinker + 2×Talker/Code2Wav）",
            kpi: "11.7 req/s (5.42×) · TTFP 632 ms",
            metrics: "3×GPU c=64: 11.7 req/s (5.42×) · TTFP 632 ms · RTF 0.47 [B]",
            stages: [
              { id: "S0", kind: "b", die: "S0", short: "Thinker", title: "Stage 0 · Thinker", sub: "30B-A3B MoE · GPU 0", gpuGroup: "GPU 0", commGroup: "D2H2D SHM", proc: "Stage0 EngineCore (MRv2)", gpu: "GPU 0 (1× Replica)", sched: "OmniARScheduler + Prefix Cache", sync: "Bufferable Stream (O(1))", bottle: "C=32 准入瓶颈回迁", insight: "唯一开启 <b class=\"cobalt\">Prefix Cache</b> 的阶段，外层 <code>CUDAGraphWrapper</code>；Chunk 0 后每步只传单行 <b>O(1) embed.decode</b>。", detail: "支持纯文本 Shortcut 直出（E2EL < 1 s）；注意 Table 7 警示：<code>3×H100 C=32</code> 下瓶颈会回迁至单卡 Thinker（RTF 0.630→0.732）。" },
              { id: "S1", kind: "t", die: "S1", short: "Talker 2×", title: "Stage 1 · Talker R0/R1", sub: "3B-A0.3B + 5L MTP", gpuGroup: "GPU 1/2", commGroup: "D2H2D SHM", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2", sched: "OmniARScheduler (recompute=fail)", sync: "Async Chunk (4→25f + 25ctx)", bottle: "AsyncOut 压气泡 2.8ms→41µs", insight: "通过 <b class=\"top\">OmniAsyncOutput</b> 环形异步 D2H 将步间 GPU 气泡缩减 <b>68×</b>（2.8 ms → 41 µs），外层 Graph + 内层 <code>torch.compile</code>。", detail: "声明 <code>recompute_preemption='fail'</code> 并配合 <code>reserved_blocks</code> 防残差码本不可重算导致的抢占崩溃。" },
              { id: "S2", kind: "k", die: "S2", short: "Code2Wav 2×", title: "Stage 2 · Code2Wav R0/R1", sub: "200M ConvNet · VRAM 0.06", gpuGroup: "GPU 1/2", commGroup: "D2H2D SHM", proc: "StagePool (2× 独立副本)", gpu: "GPU 1 & GPU 2 共置", sched: "OmniGenerationScheduler", sync: "流式 24 kHz PCM", bottle: "与 LLM 互补的卷积计算", insight: "按形状桶录制的 <b class=\"key\">CUDAGraphDecoderWrapper</b> + <code>precompute_snake_caches()</code>，首块 4 帧将 <code>c=1</code> TTFP 压至 <b>121 ms (-96.5%)</b>。", detail: "与 Talker 共置 GPU 1/2（仅占 6% 显存），按 <code>_code2wav_secondary_limit</code> 动态分流。" },
              { id: "CTRL", kind: "v", die: "ORC", short: "Orchestrator", title: "Orchestrator (PR #8675)", sub: "事件驱动控制面 · 故障摘除", gpuGroup: "CPU 控制面", commGroup: "事件驱动", proc: "AsyncOmniEngine Process", gpu: "CPU Control Plane", sched: "modality-set completion", sync: "_prewarm_async_chunk_stages", bottle: "零大张量数据面接触", insight: "请求抵达即发起下游 <b class=\"draft\">WAITING_FOR_CHUNK</b> 预热占位，并在 <code>EngineDeadError</code> 时精准摘除单故障副本。", detail: "执行粘性亲和路由、纯文本 Shortcut 与 <code>modality-set completion</code> 全部终态排空屏障。" },
            ],
            edges: [
              { from: 0, to: 1, label: "D2H2D SHM · O(1)", color: "t", dashed: false, tier: "SharedMemoryConnector (D2H2D)", sync: "per-step embed.decode", detail: "经 <code>OmniRunnerDataPlane</code> (key=<code>req_stage_chunk</code>) 通过 Host SHM 中转；直连 D2D 仍在路线图。" },
              { from: 1, to: 2, label: "4→25 帧 + 25Ctx", color: "k", dashed: false, tier: "SharedMemoryConnector (D2H2D)", sync: "Async Chunk (chunked)", detail: "首块 4 帧（或 <code>codec_chunk_ramp: [1,2,4,8,16,25]</code>），稳态 25 帧携带 25 帧左上下文。" },
              { from: 3, to: 0, label: "Prewarm 占位", color: "b", dashed: true, tier: "Event-Driven Control", sync: "PR #8675 事件唤醒", detail: "控制面事件驱动零 1 ms 轮询税，单副本失效支持 <code>evict_replica</code> 局部隔离。" },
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
            kpi: "7.04 req/s (2.74×) · 126 tok/s",
            metrics: "1×H200 c=16: 7.04 req/s (2.74×) · p95 TTFA 1.28 s · Backbone 55.6→88→126 tok/s [B]",
            stages: [
              { id: "S0", kind: "b", die: "DUAL", short: "Dual-AR 单图", title: "Unified Dual-AR Stage", sub: "Slow (36L) + Fast (4L×9)", gpuGroup: "GPU 0 (单卡融合)", commGroup: "图内 Persistent Buf", proc: "Single FeedbackAR Process", gpu: "1×H200 (单 CUDA Graph)", sched: "OmniScheduler (Paged+Static)", sync: "单 decode 循环串行嵌套", bottle: "消灭图外 9 步 μs 发射税", insight: "PR #153 借 <b class=\"cobalt\">Deferred Capture</b> 把 Slow + Greedy Sampling + Fast 9 步融进<b>单个 CUDA Graph</b>，Backbone <b>55.6→126 tok/s</b>。", detail: "Fast AR Static KV 恒长 11 每帧 <code>.zero_()</code>；多 Batch Size 共享同一 <code>global_graph_memory_pool</code> 高水位显存。" },
              { id: "S1", kind: "v", die: "MCF", short: "MCF 融合", title: "MCF 特征融合", sub: "11 向量逐元素相加", gpuGroup: "GPU 0 (单卡融合)", commGroup: "图内 Persistent Buf", proc: "同 Stage 图内算子", gpu: "同卡零拷贝", sched: "In-graph Tensor Op", sync: "逐帧就地回写", bottle: "Zero-overhead", insight: "在图内将 10 层 codebook embedding 与 Slow 语义嵌入共 <b class=\"draft\">11 向量</b>就地相加，指针地址恒定零 CPU 中断。", detail: "固定地址缓冲 <code>_vq_codes / _output_codes / _semantic_bias</code> 保障单 CUDA Graph 录图指针稳定性。" },
              { id: "S2", kind: "k", die: "GAN", short: "EVA-GAN", title: "EVA-GAN Vocoder", sub: "Causal ConvNet (~48 ms/帧)", gpuGroup: "GPU 0 (单卡融合)", commGroup: "Tier 0/1 零拷贝", proc: "同进程 / 同卡 Vocoder", gpu: "1×H200", sched: "Code2WavScheduler", sync: "流式 PCM 音频块", bottle: "平稳计算与 AR 互补", insight: "零拷贝接收 10 层 RVQ 离散码本流式解码为 PCM，1×H200 套件实现 <b class=\"key\">2.74×</b> 吞吐与 <b>4.3×</b> 更低 p95 TTFA。", detail: "EVA-GAN 帧长 ~48 ms（~20.8 Hz），与 EnCodec 12.5 Hz (80 ms) 的差异已在 Ch 01 与附录 Q1 明确区分。" },
            ],
            edges: [
              { from: 0, to: 1, label: "Persistent Buf", color: "b", dashed: false, tier: "GPU 固定虚拟地址", sync: "单 Graph 零 CPU 中断", detail: "Slow AR 与 Fast AR 9 步在单张 CUDA Graph 内零中断连续执行。" },
              { from: 1, to: 2, label: "Tier 0/1 零拷贝", color: "k", dashed: false, tier: "LOCAL_OBJECT / Direct IPC", sync: "Bufferable Stream", detail: "逐帧产出离散码本零拷贝交接 EVA-GAN 声码器。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Stage Graph AR + Generation 解耦视图",
            kpi: "AR + Generation 两阶段",
            metrics: "AR Stage 承载 Slow+Fast 解码，Generation Stage 承载 Vocoder，经 SHM 异步分块连接",
            stages: [
              { id: "S0", kind: "b", die: "AR", short: "AR Worker", title: "Stage 0 · AR Worker (MRv2)", sub: "Slow + Fast + AsyncOut", gpuGroup: "GPU 0", commGroup: "D2H2D SHM", proc: "StagePool Replica", gpu: "1×GPU", sched: "OmniARScheduler", sync: "Async Chunk", bottle: "D2H2D 跨阶段边界", insight: "MRv2 承载设备端状态与异步 D2H，但缺乏 <b class=\"cobalt\">Slow+Fast 9 步单图深度融合</b>与零拷贝 IPC。", detail: "适用于统一多后端生态（CUDA/Ascend/ROCm），单卡极限 TTS 密度由 SGLang-Omni PR #153 领先。" },
              { id: "S1", kind: "k", die: "VOC", short: "Vocoder", title: "Stage 1 · Generation Worker", sub: "Causal Vocoder 波形重建", gpuGroup: "GPU 0/1", commGroup: "D2H2D SHM", proc: "StagePool Replica", gpu: "同卡 / 异卡", sched: "OmniGenerationScheduler", sync: "流式 PCM 输出", bottle: "SHM 序列化开销", insight: "由 <b class=\"key\">OmniGenerationScheduler</b> 批量 pad 解码声学码本并流式吐出 PCM。", detail: "经由 Host SHM 中转码本块，支持 <code>OmniRunnerDataPlane</code> 异步读写。" },
            ],
            edges: [
              { from: 0, to: 1, label: "SharedMemoryConnector", color: "t", dashed: false, tier: "OmniConnector (D2H2D)", sync: "Async Chunk", detail: "经由 POSIX 共享内存中转帧码本块。" },
            ],
          },
        },
      },
      qwen3_tts: {
        name: "Qwen3-TTS 1.7B",
        summary: "强 Host-dispatch-bound 标杆（c=16 仅 27% GPU-busy，155 kernels/step），验证融合边界与同卡 MPS+IPC。",
        chapters: ["04_Qwen3-Omni多阶段推理六层优化复盘", "08_SPG拓扑理论与部署决策第一性原理"],
        views: {
          sglang: {
            headline: "SGLang-Omni · 1×H200 同卡 3 副本 CUDA MPS + IPC 权重共享",
            kpi: "3 副本 1.60× · 仅 1× 权重显存",
            metrics: "单实例 c=16 仅 27% GPU-busy · 3 副本 MPS+IPC 流式吞吐 1.60× [B]",
            stages: [
              { id: "WT", kind: "k", die: "1×W", short: "IPC 权重池", title: "共享只读权重池 (1×)", sub: "CUDA IPC Leader Export", gpuGroup: "GPU 0 (1×H200)", commGroup: "CUDA IPC 别名", proc: "Leader 导出不可变权重", gpu: "GPU 0 (仅占 1× 权重)", sched: "spawn_waves 先启 Leader", sync: "启动期只读别名挂载", bottle: "限 tp=pp=1 + 固定 max_total_tokens", insight: "<b class=\"key\">Leader</b> 经 CUDA IPC 导出不可变权重，3 副本共享同一份显存；关停按 <code>shutdown_waves()</code> 先停 Follower。", detail: "启用 <code>--weight-share on</code> 必须显式固定每副本 <code>max_total_tokens</code>，防止 Follower 误测剩余显存超分。" },
              { id: "R0", kind: "b", die: "r0", short: "Replica 0", title: "Replica 0 (MPS 进程)", sub: "Talker + Vocoder 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "CUDA MPS 并发", proc: "Process r0 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "单副本 27% → 3 副本填满 SM", insight: "单副本 c=16 仅 <b class=\"cobalt\">27% GPU-busy</b>（7.2 / 26.9 ms），独立进程绕过 Python GIL/CPU 发射墙。", detail: "每副本保有私有 KV Cache、CUDA Graph 与 Sampler，互不干扰。" },
              { id: "R1", kind: "t", die: "r1", short: "Replica 1", title: "Replica 1 (MPS 进程)", sub: "Talker + Vocoder 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "CUDA MPS 并发", proc: "Process r1 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "并发核函数回收空闲 SM", insight: "通过 <b class=\"top\">CUDA MPS</b> 硬件并发队列将 3 个发射进程的微核函数拼满 SM，1×H200 流式吞吐达 <b>1.60×</b>（CosyVoice3 达 <b>2.05×</b>）。", detail: "SPG 实证：同进程 Vocoder 开 CUDA Graph 提 +7.0%–9.7%，迁至独立进程则变中性——证明底层优化与拓扑强耦合。" },
              { id: "R2", kind: "b", die: "r2", short: "Replica 2", title: "Replica 2 (MPS 进程)", sub: "Talker + Vocoder 私有 KV", gpuGroup: "GPU 0 (1×H200)", commGroup: "CUDA MPS 并发", proc: "Process r2 (MPS)", gpu: "GPU 0", sched: "独立 OmniScheduler", sync: "固定 βₐ 绑定", bottle: "c=96 满载压榨", insight: "3 副本在不增加卡数的前提下把单卡吞吐拉升至 <b class=\"cobalt\">1.60×</b> <span class=\"key\">[B]</span>，且仅多消耗私有 KV/Graph 显存。", detail: "仅适用于 Host-dispatch-bound 小模型；Device-bound 大 DiT 同卡堆叠反而劣化。" },
            ],
            edges: [
              { from: 0, to: 1, label: "IPC 权重别名", color: "k", dashed: false, tier: "CUDA IPC Weight Share", sync: "启动期一次绑定", detail: "Follower 直接映射 Leader 只读权重显存，省去 (r-1)× 重复权重。" },
              { from: 1, to: 2, label: "MPS 硬件队列", color: "t", dashed: true, tier: "CUDA MPS Multi-Process", sync: "并发核函数发射", detail: "多个独立 Python 发射线程并发填满 H200 空闲 SM。" },
              { from: 2, to: 3, label: "c=96 1.60×", color: "b", dashed: true, tier: "Fixed βₐ Load Balance", sync: "请求级均衡", detail: "Coordinator 按请求准入期固化分配至 r0 / r1 / r2。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · 1-GPU 融合全面击败 2-GPU 分离（Table 8 实证）",
            kpi: "612.1 vs 234.6 s/s (2.61×)",
            metrics: "H200 Seed-TTS EN C=64: 1-GPU 融合 612.1 vs 2-GPU 分离 234.6 audio s/s (2.61×) [B]",
            stages: [
              { id: "FUSE", kind: "k", die: "1GPU", short: "1-GPU 融合", title: "1-GPU 融合 Stage (推荐)", sub: "Talker + Vocoder 共置单卡", gpuGroup: "1×H200 (省 50% 卡)", commGroup: "单卡零跨卡税", proc: "单卡 MRv2", gpu: "1×H200", sched: "OmniARScheduler + AsyncChunk", sync: "同卡低延迟", bottle: "TTFP 29.1 ms · RTF 0.100", insight: "Table 8 实证：三项 Qwen3-TTS 任务在 C=1–64 全区间单卡融合 <b class=\"key\">1.20×–2.61×</b> 完胜双卡分离。", detail: "同时节省一半 GPU 硬件成本，每卡吞吐效率高出 <b>2.4×–5.2×</b>。" },
              { id: "DIS", kind: "t", die: "2GPU", short: "2-GPU 分离", title: "反面教材：2-GPU 朴素分离", sub: "GPU 0 Talker + GPU 1 Vocoder", gpuGroup: "2×H200 (反面对照)", commGroup: "跨卡 D2H2D 税", proc: "双卡双进程 D2H2D", gpu: "2×H200", sched: "跨卡 SHM/RDMA 中转", sync: "高频小块 D2H2D", bottle: "TTFP 恶化 4.17× (121.3 ms)", insight: "盲目按「1 模块 = 1 卡」拆解小模型，高频跨卡 <b class=\"top\">D2H2D</b> 令吞吐腰斩至 <b>234.6</b>、TTFP 恶化 <b>4.17×</b>。", detail: "验证第一性原理：融合还是分离由同步粒度 × 瓶颈资源决定，绝非越拆越快。" },
            ],
            edges: [
              { from: 0, to: 1, label: "融合 2.61× 胜分离", color: "k", dashed: true, tier: "Table 8 实证对照", sync: "C=64 612.1 vs 234.6", detail: "同表 CosyVoice3 Packed Streaming 提 16.0×，Higgs Audio v3 MRv2 提 10.7×。" },
            ],
          },
        },
      },
      hunyuan_img: {
        name: "HunyuanImage-3.0",
        summary: "跨范式理解生成代表：AR Stage 产出语义 Paged KV，经跨范式 KV Manager 直落 Diffusion Paged KV。",
        chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制", "05_Diffusion_Runtime与Continuous_Batching", "07_Diffusion_Sequence_Parallel与异构硬件实现"],
        views: {
          vllm: {
            headline: "vLLM-Omni · 跨范式 AR → DiT Paged KV + TP4 mp 异步 D2H",
            kpi: "768² +1.95% · 跨范式 KV 直落",
            metrics: "TP4 mp Async D2H: 768² QPS +1.95% · 1024² +0.60% [B]",
            stages: [
              { id: "S0", kind: "b", die: "AR", short: "AR Stage", title: "Stage 0 · AR Stage", sub: "语义理解与条件编码", gpuGroup: "AR GPU Pool", commGroup: "KV Transfer Mgr", proc: "AR EngineCore (MRv2)", gpu: "AR GPU Pool", sched: "OmniARScheduler", sync: "One-shot Block Extract", bottle: "Prefill Compute", insight: "将多模态理解上下文保留在 <b class=\"cobalt\">AR 块表</b>，不退化为有损文本 prompt，保留完整跨模态表征。", detail: "按 AR 块表抽取 Paged KV blocks 并以专用 KV Key 发布给下游 Diffusion Stage。" },
              { id: "S1", kind: "v", die: "DiT", short: "Diffusion DiT", title: "Stage 1 · Diffusion Stage", sub: "DiT + Diffusion Paged KV", gpuGroup: "TP4 / SP Pool", commGroup: "KV Transfer Mgr", proc: "DiffusionEngine + mp Worker", gpu: "TP4 / SP GPU Pool", sched: "Request / StepScheduler", sync: "DiffusionSchedulerOutput", bottle: "高分 DiT 算力与显存", insight: "Scheduler 直接托管块表化的 <b class=\"draft\">Diffusion Paged KV</b>，上游 KV 直落预留 blocks，避免黑盒连续内存转储。", detail: "支持 Step-Level CB（H100 1.98×）与 4 模 Sequence Parallel。" },
              { id: "S2", kind: "k", die: "D2H", short: "Async D2H 泵", title: "Async Diffusion Output", sub: "d2h_stream + ResultPump", gpuGroup: "侧流 + /dev/shm", commGroup: "两阶段非阻塞交接", proc: "mp Executor + ResultPumpThread", gpu: "独立 D2H 侧流", sched: "COMPUTE_DONE / READY", sync: "两阶段异步解耦 (≥1 MB SHM)", bottle: "768² 小图 D2H 占比高 (+1.95%)", insight: "前向结束即发 <b class=\"key\">COMPUTE_DONE</b> 启动下个请求，侧流异步 <code>pin_memory</code> + <code>/dev/shm</code> 写回（超时默认 <code>600.0 s</code>）。", detail: "注意 Step Mode 暂未启用该异步输出泵；Ascend NPU 关停宽限 60s/80s。" },
            ],
            edges: [
              { from: 0, to: 1, label: "AR→DiT Paged KV", color: "b", dashed: false, tier: "Omni KV Transfer Mgr (D2H2D)", sync: "One-shot Block Extraction", detail: "按块表抽取 KV 直落目标端 <code>past_key_values</code> Paged Blocks。" },
              { from: 1, to: 2, label: "async_output_id", color: "k", dashed: false, tier: "d2h_stream + /dev/shm", sync: "COMPUTE_DONE / READY", detail: "由 Executor 侧唯一 <code>ResultPumpThread</code> 异步兑现结果。" },
            ],
          },
          sglang: {
            headline: "SGLang-Omni · UMMController 交替理解-生成（能力边界对照）",
            kpi: "架构分工对照 · UMM / 扩散选型",
            metrics: "SGLang-Omni 聚焦 AR/Speech/UMM 与全双工；大型多卡 DiT SP/MixFusion 由 vLLM-Omni 主导",
            stages: [
              { id: "UMM", kind: "t", die: "UMM", short: "UMMController", title: "UMMController (交替理解-生成)", sub: "orchestrator ↔ reasoner/gen", gpuGroup: "CUDA GPU", commGroup: "UMMAdapter", proc: "UMM Stage Scheduler", gpu: "CUDA GPU", sched: "UMMAdapter (4 回调)", sync: "并行多 phase · 模型序暂存", bottle: "主动卸荷 shed() HTTP 503", insight: "提供 <b class=\"top\">UMMController</b> 与 <code>http_routes</code> Unix Socket 零 import 托管，但大型 DiT SP/MixFusion 为 vLLM-Omni 主场。", detail: "支持正数硬边界校验与主动 <code>shed()</code> 卸荷保护在线延迟。" },
              { id: "SEL", kind: "b", die: "DiT", short: "选型边界", title: "工程选型结论", sub: "大型图像/视频扩散首选 vLLM-Omni", gpuGroup: "5 硬件生态", commGroup: "SP + MixFusion", proc: "79 模型线 (38 条扩散)", gpu: "CUDA / Ascend / XPU / ROCm", sched: "Step CB + MixFusion + 4 模 SP", sync: "Diffusion Paged KV", bottle: "按延迟(SP) vs 吞吐(CB)权衡", insight: "高分辨率图像/视频生成、世界模型与国产 NPU 集群优先采用 <b class=\"cobalt\">vLLM-Omni</b>。", detail: "双框架在大型 Diffusion 与全双工实时语音两条赛道形成结构性互补。" },
            ],
            edges: [
              { from: 0, to: 1, label: "结构性分工边界", color: "b", dashed: true, tier: "赛道互补对照", sync: "按负载第一性选型", detail: "详见第 12 章十维架构对决。" },
            ],
          },
        },
      },
      minicpm_o: {
        name: "MiniCPM-o 4.5",
        summary: "原生全双工代表：单模型连续按 unit/frame 推进 s(t)→s(t+1)，抗附和（96%）与背景人声（84%）最强。",
        chapters: ["11_Full-Duplex全双工交互式运行时", "12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"],
        views: {
          sglang: {
            headline: "SGLang-Omni · /v1/realtime → Interactive Graph → Persistent Session → SPG",
            kpi: "重叠 85.6% · 附和 96% · 8 并发",
            metrics: "Full-Duplex-Bench: 重叠 85.6% · 附和 96% · 背景 84% · 1×H200 8 并发 [B]",
            stages: [
              { id: "G0", kind: "b", die: "WS", short: "Interactive Graph", title: "Interactive Graph (/v1/realtime)", sub: "单 Node 连续推进 s(t)→s(t+1)", gpuGroup: "CPU 编排层", commGroup: "drop-oldest 反馈边", proc: "Realtime WS Server", gpu: "CPU Orchestration", sched: "Data / Control / Feedback 边", sync: "1 s 自然输出块节拍", bottle: "误追赶 1 s 块致语速畸变", insight: "以单一 <b class=\"cobalt\">/v1/realtime</b> 统一编排 Native / Turn-Based / Cascaded 三范式，支持旁路异步慢思考工具。", detail: "有界缓冲 + 追赶播放 + 超限跳帧守住实时新鲜度。" },
              { id: "PS", kind: "t", die: "SES", short: "Persistent Session", title: "Persistent Session", sub: "response_id 取消 + 3 级提交", gpuGroup: "跨轮状态层", commGroup: "drop-oldest 反馈边", proc: "SessionScheduler", gpu: "跨轮次状态机", sched: "单 Session 单游标串行", sync: "drop-oldest 进度回传", bottle: "截断文本 ≠ 回滚声学 KV", insight: "全链路绑定 <b class=\"top\">response_id</b> 拦截在途旧音频，进度回传边显式设 <code>drop-oldest</code> 破除有环反压死锁。", detail: "通过 ForcedAligner → ASR → 比例回退 3 级对账，只将用户真正听到的前缀写入历史。" },
              { id: "SPG", kind: "k", die: "SPG", short: "SPG Native", title: "SPG Native Execution", sub: "1×H200 · 实时 SLA 8 并发", gpuGroup: "1×H200", commGroup: "Direct IPC", proc: "SPG Model Group", gpu: "1×H200 (late 率 ≤ 1%)", sched: "OmniScheduler", sync: "单 unit ≤ 1 s 截止期", bottle: "持续监听算力 (停止 1.61 s)", insight: "1×H200 满载 <b class=\"key\">8 并发实时会话</b>，重叠恰当 <b>85.6%</b>、附和继续 <b>96%</b>、背景人声继续 <b>84%</b>、UTMOS <b>4.17</b>。", detail: "离线语音克隆达 14.3 req/s（6.41× 最快竞品）。" },
            ],
            edges: [
              { from: 0, to: 1, label: "drop-oldest 反馈", color: "t", dashed: true, tier: "Non-blocking Bounded Edge", sync: "新覆盖旧防死锁", detail: "播放进度回传构成有环图，<code>drop-oldest</code> 保证永不反压阻塞音频生产者。" },
              { from: 1, to: 2, label: "cancel(resp_id)", color: "k", dashed: false, tier: "ZMQ Control + Direct IPC", sync: "全链路穿透取消", detail: "打断信号直达计算与路由层，在途旧块自动静默丢弃。" },
            ],
          },
          vllm: {
            headline: "vLLM-Omni · Session-Oriented Control + /v1/duplex (Experimental)",
            kpi: "Epoch Fence · WER 回归门禁",
            metrics: "2026-10 审计：早期实验 MRv2 13% 停机失败致 WER 12.9% vs V1 1.6%（上线须跑 WER 回归）[B]",
            stages: [
              { id: "SC", kind: "v", die: "SES", short: "Session Control", title: "Session-Oriented Control", sub: "open / update / signal / close", gpuGroup: "Orchestrator", commGroup: "Epoch Fence", proc: "Orchestrator Extension", gpu: "硬并发上限准入", sched: "Epoch / Turn Fences", sync: "丢弃旧轮次迟到片段", bottle: "/v1/duplex 标注 experimental", insight: "在 Orchestrator 上叠加 <b class=\"draft\">Typed Session-State Layer</b>，与 <code>Engine KV Pool</code> 显式分权，兼顾世界模型与 VLA 机器人。", detail: "通过单调递增 Epoch/Turn 栅栏拦截并发双向 I/O 中旧轮次的迟到块。" },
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
            <span>数据边契约与实测锚点</span>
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

    function drawPathLens(v, w, h, small) {
      const stages = v.stages;
      const n = stages.length;
      const r = small ? Math.min(44, w * 0.125) : Math.min(h * 0.255, w / (n * 3.15), 70);
      let cx = [], cy = [];
      if (small && n >= 3) {
        const topN = Math.ceil(n / 2);
        const botN = n - topN;
        for (let i = 0; i < topN; i++) {
          cx.push((w * (i + 0.5)) / topN);
          cy.push(h * 0.26);
        }
        for (let i = 0; i < botN; i++) {
          cx.push((w * (i + 0.5)) / botN);
          cy.push(h * 0.72);
        }
      } else {
        const margin = n === 2 ? w * 0.24 : w * 0.13;
        const step = n > 1 ? (w - 2 * margin) / (n - 1) : 0;
        for (let i = 0; i < n; i++) {
          cx.push(margin + i * step);
          cy.push(h * 0.45);
        }
      }

      let s = "";
      let hits = "";
      const fsLbl = small ? 10.2 : 11.5;

      v.edges.forEach((e) => {
        const ax = cx[e.from], ay = cy[e.from], bx = cx[e.to], by = cy[e.to];
        if (ax == null || bx == null) return;
        const col = colorMap[e.color] || "var(--cobalt)";
        const sameRow = Math.abs(ay - by) < 12;
        if (sameRow && Math.abs(e.to - e.from) === 1) {
          const dir = bx > ax ? 1 : -1;
          const x1 = ax + dir * (r + 6);
          const x2 = bx - dir * (r + 8);
          s += route(`M${f(x1)} ${f(ay)}H${f(x2)}`, e.color, e.dashed);
          s += word((x1 + x2) / 2, ay - 12, e.label, col, fsLbl, 640, "var(--mono)");
        } else if (sameRow) {
          // Overhead arch route (like DeepSeek Global KV sky arch!)
          const sky = Math.max(22, ay - r * 0.85 - 24);
          const edgeY = ay - r * 0.62 - 6;
          const dir = bx > ax ? 1 : -1;
          s += route(
            `M${f(ax)} ${f(edgeY)}V${f(sky + 12)}Q${f(ax)} ${f(sky)} ${f(ax + dir * 12)} ${f(sky)}H${f(bx - dir * 12)}Q${f(bx)} ${f(sky)} ${f(bx)} ${f(sky + 12)}V${f(edgeY)}`,
            e.color,
            e.dashed
          );
          s += word((ax + bx) / 2, sky - 7, e.label, col, fsLbl, 640, "var(--mono)");
        } else {
          // Cross-row rounded orthogonal connector (mobile stacked)
          const midY = (ay + by) / 2;
          const y1 = ay < by ? ay + r * 0.72 + 26 : ay - r * 0.65;
          const y2 = ay < by ? by - r * 0.68 - 6 : by + r * 0.72 + 26;
          s += route(`M${f(ax)} ${f(y1)}V${f(midY)}H${f(bx)}V${f(y2)}`, e.color, e.dashed);
          s += word((ax + bx) / 2, midY - 6, e.label, col, 10, 640, "var(--mono)");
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
        const lo = Math.min(h - 24, dy + r * 0.72 + (small ? 18 : 22));
        s += word(x, lo, `${st.id} · ${st.short}`, fg, small ? 11.8 : 13.8, 700, "var(--mono)");
        s += word(x, lo + (small ? 14 : 17), st.gpu, "var(--muted)", small ? 10 : 11.4, 540);
        const hw = Math.min(w / n - 8, 170);
        hits += `<button type="button" data-pick="${i}" class="hit" style="left:${f(x - hw / 2)}px;top:${f(Math.max(0, dy - r * 0.75))}px;width:${f(hw)}px;height:${f(Math.min(h, lo + 24 - Math.max(0, dy - r * 0.75)))}px" aria-label="选择 ${esc(st.title)}"></button>`;
      });
      return [s, hits];
    }

    function drawResourceLens(v, w, h, small) {
      const stages = v.stages;
      const n = stages.length;
      const margin = small ? 28 : w * 0.1;
      const pitch = (w - 2 * margin) / Math.max(1, n);
      const X = (i) => margin + pitch * (i + 0.5);
      const Y = h * 0.5;
      const rw = Math.min(34, pitch * 0.24);
      const dep = rw * 0.55;
      const bh = small ? 56 : 74;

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
        s += word((x1 + x2) / 2, yTopSpan - 10, run.val, "var(--key)", small ? 10.5 : 12, 650, "var(--mono)");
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
        s += word((x1 + x2) / 2, yBotSpan + 17, run.val, "var(--top)", small ? 10.2 : 11.6, 650, "var(--mono)");
      });

      // Isometric extruded vertical prisms (exact DeepSeek rangeView style!)
      stages.forEach((st, i) => {
        const x = X(i), y = Y - bh / 2;
        const sel = i === curIdx;
        const sameGpu = st.gpuGroup === stages[curIdx].gpuGroup;
        const fill = sel ? "b" : sameGpu ? st.kind : "grey";
        const fade = sel || sameGpu ? 1 : 0.48;
        s += `<g opacity="${fade}">`;
        s += poly([[x - rw, y + 4], [x - rw + dep, y - 4], [x + rw + dep, y - 4], [x + rw, y + 4]], grad(fill === "grey" ? "grey" : fill + "t"));
        s += poly([[x + rw, y + 4], [x + rw + dep, y - 4], [x + rw + dep, y + bh - 4], [x + rw, y + bh + 2]], grad(fill === "grey" ? "grey" : fill + "r"));
        s += poly([[x - rw, y + 4], [x + rw, y + 4], [x + rw, y + bh + 2], [x - rw, y + bh + 2]], grad(fill === "grey" ? "grey" : fill + "l"));
        s += word(x, y + bh * 0.48, st.id, "#ffffff", small ? 11.5 : 13.5, 700, "var(--mono)");
        s += word(x, y + bh * 0.78, st.short, "#eef7ff", small ? 9.2 : 10.2, 560);
        s += "</g>";
        hits += `<button type="button" data-pick="${i}" class="hit" style="left:${f(x - pitch * 0.44)}px;top:${f(y - 8)}px;width:${f(pitch * 0.88)}px;height:${f(bh + 20)}px" aria-label="选择 ${esc(st.title)}"></button>`;
      });

      return [s, hits];
    }

    function renderRail(v) {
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
            <div><dt>核心瓶颈</dt><dd style="color:var(--top)">${esc(st.bottle)}</dd></div>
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
          <div style="margin-top:10px;font-family:var(--mono);font-size:12px;color:var(--key)">实测锚点：${esc(v.metrics)}</div>
        `;
      }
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

      const w = Math.max(320, Math.round(art.clientWidth || 920));
      const h = Math.max(230, Math.round(art.clientHeight || 290));
      const small = w < 520;
      const [svgBody, hits] = lens === "path" ? drawPathLens(v, w, h, small) : drawResourceLens(v, w, h, small);
      art.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(v.headline)}">${defs}${svgBody}</svg>${hits}`;

      renderRail(v);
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
  // Fixes audit-facts P1-5 & audit-live-ux P1-4 (MPS + Offload live updates on ALL models incl. Qwen3-Omni!)
  // Fixes audit-facts P1-6 ([B] verified anchors vs [D] modeled parameters)
  // =========================================================================
  function renderVramLab(container, data, helpers) {
    const chNav = makeChapterOpener(data, helpers);

    const PRESETS = {
      qwen3_omni: { name: "Qwen3-Omni 30B-A3B", s0W: 60.0, s1W: 6.2, s2W: 0.4, kvPerReqMB: 220, graphGB: 3.4, s0CapQps: 11.2, s1CapQps: 5.8, busy: 68, busyVerified: false, mpsGain: [1, 1.24, 1.18, 1.05], verifiedR: null, multiStage: true },
      qwen3_tts: { name: "Qwen3-TTS 1.7B", s0W: 3.4, s1W: 0.4, s2W: 0.0, kvPerReqMB: 36, graphGB: 1.8, s0CapQps: 26.0, s1CapQps: 26.0, busy: 27, busyVerified: true, mpsGain: [1, 1.38, 1.60, 1.66], verifiedR: 3, multiStage: false },
      cosyvoice3: { name: "CosyVoice3 0.5B", s0W: 1.4, s1W: 0.3, s2W: 0.0, kvPerReqMB: 24, graphGB: 1.2, s0CapQps: 13.4, s1CapQps: 13.4, busy: 22, busyVerified: false, mpsGain: [1, 1.62, 2.05, 2.18], verifiedR: 3, multiStage: false },
      fish_s2: { name: "Fish Audio S2 Pro", s0W: 10.2, s1W: 0.8, s2W: 0.0, kvPerReqMB: 85, graphGB: 2.6, s0CapQps: 7.04, s1CapQps: 7.04, busy: 46, busyVerified: false, mpsGain: [1, 1.28, 1.42, 1.45], verifiedR: null, multiStage: false },
      qwen_image: { name: "Qwen-Image (DiT)", s0W: 42.0, s1W: 0.0, s2W: 0.0, kvPerReqMB: 512, graphGB: 4.5, s0CapQps: 0.82, s1CapQps: 0.82, busy: 91, busyVerified: false, mpsGain: [1, 0.96, 0.88, 0.78], verifiedR: null, multiStage: false },
    };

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
        <p class="ols-sub">量化拆解多阶段全模态显存预算（共享权重 vs 私有 KV/Graph）、<b>CUDA MPS + IPC 权重共享</b>与 <b>Stage Offload / Level-1 Sleep</b>（KV 常驻 GPU），并诊断 <b>Amdahl 瓶颈回迁</b>。</p>
        <div class="ols-bar">
          <div class="ols-pills" data-grp="model">
            ${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="ols-pill${k === "qwen3_omni" ? " active" : ""}" data-val="${k}">${esc(v.name)}</button>`).join("")}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:12px">
            <label class="ols-chk"><input type="checkbox" data-chk="mps" checked/><span>CUDA MPS + IPC 权重共享</span></label>
            <label class="ols-chk"><input type="checkbox" data-chk="offload"/><span>Stage Offload / Level-1 Sleep</span></label>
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

    const st = { model: "qwen3_omni", gpu: "h200", r0: 1, r1: 2, conc: 32, mps: true, offload: false };

    function update() {
      const p = PRESETS[st.model];
      const g = GPUS[st.gpu];

      container.querySelector('[data-lbl="r0"]').textContent = p.multiStage ? "上游 Thinker 副本数 (GPU 0..)" : "跨卡水平分片卡数 (Nodes)";
      container.querySelector('[data-lbl="r1"]').textContent = p.multiStage ? "下游 Talker+Code2Wav 副本数" : "单卡同卡副本数 r";
      container.querySelector('[data-out="r0"]').textContent = p.multiStage ? `${st.r0}×` : `${st.r0} 卡`;
      container.querySelector('[data-out="r1"]').textContent = `${st.r1}×`;
      container.querySelector('[data-out="conc"]').textContent = `C=${st.conc}`;

      const kvTotalGB = (st.conc * p.kvPerReqMB) / 1024;
      let peakGpuGB = 0;
      let savedIpcGB = 0;
      let savedOffloadGB = 0;
      let diagHtml = "";
      let isDanger = false;
      let barsHtml = "";
      let rightSvg = "";

      if (p.multiStage) {
        // Multi-stage Qwen3-Omni:
        // - GPU0..r0-1 run Thinker; Level-1 Sleep / Stage Offload offloads 55% inactive weights to Host DRAM (KV stays resident on GPU!)
        // - Downstream GPU packs Talker (6.2 GB) + Code2Wav (0.4 GB) across r1 replicas:
        //   When MPS+IPC ON: co-located Talker+Code2Wav share 1× read-only weight (6.6 GB) across r1 replicas (saving 6.6*(r1-1) GB, or 0.4 GB shared context overhead at r1=1)!
        //   When MPS+IPC OFF: each replica holds private weights (6.6 * r1 GB) + higher context overhead.
        const s0WeightActive = st.offload ? p.s0W * 0.45 : p.s0W;
        savedOffloadGB = st.offload ? p.s0W * 0.55 : 0;
        const s0KvPerGpu = (kvTotalGB * 0.72) / st.r0;
        const s0PerGpu = s0WeightActive + s0KvPerGpu + p.graphGB;

        const downUnitW = p.s1W + p.s2W; // 6.6 GB
        const downWeightRaw = downUnitW * st.r1;
        const downWeightActive = (st.mps ? downUnitW : downWeightRaw) * (st.offload ? 0.72 : 1.0);
        savedIpcGB = st.mps ? (st.r1 > 1 ? downUnitW * (st.r1 - 1) : 0.4) : 0;
        if (st.offload) savedOffloadGB += (st.mps ? downUnitW : downWeightRaw) * 0.28;
        const downPriv = kvTotalGB * 0.28 + p.graphGB * 0.65 * st.r1 + (st.mps ? 0 : 0.4 * st.r1);
        const downGpuTotal = downWeightActive + downPriv;

        peakGpuGB = Math.max(s0PerGpu, downGpuTotal);

        const s0Eff = p.s0CapQps * st.r0;
        const mpsMult = st.mps ? 1.0 : 0.86;
        const s1Eff = p.s1CapQps * st.r1 * mpsMult;
        const sysQps = Math.min(s0Eff, s1Eff);

        container.querySelector("[data-bar-title]").textContent = `单卡 HBM 预算拆解（${g.name} · 蓝=常驻权重 / 紫=私有 KV+Graph · KV 常驻 GPU）`;
        barsHtml =
          renderStackedBar(
            `GPU 0 · Thinker (${st.r0}×)`,
            `${s0PerGpu.toFixed(1)} / ${g.cap} GB`,
            [
              [(s0WeightActive / g.cap) * 100, "var(--ev-b)"],
              [((s0KvPerGpu + p.graphGB) / g.cap) * 100, "var(--ev-c)"],
            ]
          ) +
          renderStackedBar(
            `下游共享卡 · Talker+Wav (${st.r1}×)`,
            `${downGpuTotal.toFixed(1)} / ${g.cap} GB`,
            [
              [(downWeightActive / g.cap) * 100, "var(--ev-a)"],
              [(downPriv / g.cap) * 100, "var(--ev-d)"],
            ]
          );

        const maxQ = Math.max(s0Eff, s1Eff, 1);
        const b0 = (s0Eff / maxQ) * 440, b1 = (s1Eff / maxQ) * 440;
        rightSvg = `<svg viewBox="0 0 760 116" role="img" aria-label="Amdahl 阶段吞吐平衡">
          <text x="12" y="20" font-size="11" font-weight="650" fill="var(--text)" style="font-family:var(--font-sans)">Amdahl 阶段吞吐上限对照 [D] 估算（净吞吐受限于 min = ${sysQps.toFixed(1)} req/s）</text>
          <text x="12" y="54" font-size="10.4" fill="var(--text-muted)" style="font-family:var(--font-mono)">Thinker (${st.r0}×)</text>
          <rect x="150" y="38" width="${b0.toFixed(1)}" height="22" rx="4" fill="${s0Eff < s1Eff ? "var(--danger-bg)" : "var(--ev-b-bg)"}" stroke="${s0Eff < s1Eff ? "var(--danger)" : "var(--ev-b)"}" stroke-width="1.2"/>
          <text x="${(158 + b0).toFixed(1)}" y="53" font-size="10.4" font-weight="650" fill="var(--text)" style="font-family:var(--font-mono)">${s0Eff.toFixed(1)} req/s</text>
          <text x="12" y="92" font-size="10.4" fill="var(--text-muted)" style="font-family:var(--font-mono)">Talker/Wav (${st.r1}×)</text>
          <rect x="150" y="76" width="${b1.toFixed(1)}" height="22" rx="4" fill="${s1Eff < s0Eff ? "var(--ev-d-bg)" : "var(--ev-a-bg)"}" stroke="${s1Eff < s0Eff ? "var(--ev-d)" : "var(--ev-a)"}" stroke-width="1.2"/>
          <text x="${(158 + b1).toFixed(1)}" y="91" font-size="10.4" font-weight="650" fill="var(--text)" style="font-family:var(--font-mono)">${s1Eff.toFixed(1)} req/s</text>
        </svg>`;

        if (s1Eff > s0Eff && st.conc >= 24) {
          isDanger = true;
          diagHtml =
            `<b>Amdahl 瓶颈回迁警报</b> <span class="ols-badge b">[B] 实测警示</span>：下游 Talker/Code2Wav（~${s1Eff.toFixed(1)} req/s）已超过 Thinker（~${s0Eff.toFixed(1)} req/s）。正如 vLLM-Omni Table 7 实测（<code>3×H100 1×Thinker + 2×Talker/Code2Wav</code> 在 <code>C=32</code> 时 RTF 反由 <b>0.630 恶化至 0.732</b>），高并发须同步扩容 Thinker。` +
            (st.offload ? ` 已开启 <b>Level-1 Sleep / Offload</b> 卸载非活跃权重 <b>${savedOffloadGB.toFixed(1)} GB</b>（KV 仍常驻 GPU）。` : "") +
            (st.mps ? ` 下游同卡 <b>MPS+IPC</b> 节省 <b>${savedIpcGB.toFixed(1)} GB</b> 重复权重/上下文显存。` : "");
        } else {
          diagHtml =
            `<b>Qwen3-Omni 多阶段预算</b> <span class="ols-badge d">[D] 估算</span>：系统净吞吐上限约 <b>${sysQps.toFixed(1)} req/s</b>。` +
            `下游共享卡 <b>MPS+IPC</b> ${st.mps ? `已省 <b>${savedIpcGB.toFixed(1)} GB</b>` : "关闭（多副本权重完全复制）"}；` +
            `<b>Stage Offload / Level-1 Sleep</b> ${st.offload ? `已将 <b>${savedOffloadGB.toFixed(1)} GB</b> 非活跃权重移至 Host DRAM（KV 保持 GPU 常驻）` : "关闭（权重全量常驻 HBM）"}。`;
        }
      } else {
        // Single-stage / co-located replication mode (r0 = horizontal GPU nodes, r1 = same-GPU replicas)
        const r = st.r1;
        const nodes = st.r0;
        const baseW = p.s0W + p.s1W;
        const weightNoOffload = st.mps ? baseW : baseW * r;
        const weightActive = st.offload ? weightNoOffload * 0.55 : weightNoOffload;
        savedIpcGB = st.mps ? baseW * (r - 1) : 0;
        savedOffloadGB = st.offload ? weightNoOffload * 0.45 : 0;
        const kvPerNode = kvTotalGB / nodes;
        const privGB = kvPerNode + p.graphGB * r;
        peakGpuGB = weightActive + privGB;

        const gain = r === 1 ? 1.0 : st.mps ? p.mpsGain[r - 1] : Math.max(0.75, 1 + (p.mpsGain[r - 1] - 1) * 0.42);
        const clusterQps = p.s0CapQps * gain * nodes;
        const isAnchor = st.mps && p.verifiedR === r;

        container.querySelector("[data-bar-title]").textContent = `单卡 HBM 预算拆解（${g.name} · ${nodes} 节点 × 每卡 ${r} 副本）`;
        barsHtml =
          renderStackedBar(
            st.mps ? "共享只读权重 (1×)" : `独立权重 (${r}×)`,
            `${weightActive.toFixed(1)} GB${savedIpcGB > 0 ? ` (IPC 省 ${savedIpcGB.toFixed(1)} GB)` : ""}`,
            [[(weightActive / g.cap) * 100, "var(--ev-b)"]]
          ) +
          renderStackedBar(
            `私有 KV + Graph (${r}×)`,
            `${privGB.toFixed(1)} GB · 合计 ${peakGpuGB.toFixed(1)} / ${g.cap} GB`,
            [
              [(weightActive / g.cap) * 100, "var(--ev-b)"],
              [(privGB / g.cap) * 100, peakGpuGB > g.cap ? "var(--danger)" : "var(--ev-c)"],
            ]
          );

        let cols = "";
        [1, 2, 3, 4].forEach((rv, idx) => {
          const gVal = rv === 1 ? 1.0 : st.mps ? p.mpsGain[idx] : Math.max(0.75, 1 + (p.mpsGain[idx] - 1) * 0.42);
          const x = 66 + idx * 172;
          const bh = Math.min(72, (gVal / 2.3) * 72);
          const sel = rv === r;
          const anchor = st.mps && p.verifiedR === rv;
          cols += `<rect x="${x}" y="${102 - bh}" width="74" height="${bh.toFixed(1)}" rx="5" fill="${sel ? "var(--ev-a-bg)" : "var(--ev-b-bg)"}" stroke="${sel ? "var(--ev-a)" : "var(--ev-b)"}" stroke-width="${sel ? 1.8 : 1}"/>`;
          cols += `<text x="${x + 37}" y="${96 - bh}" font-size="10.2" font-weight="700" fill="${sel ? "var(--ev-a)" : "var(--text-muted)"}" text-anchor="middle" style="font-family:var(--font-mono)">${gVal.toFixed(2)}×${anchor ? " [B]" : " [D]"}</text>`;
          cols += `<text x="${x + 37}" y="118" font-size="10" fill="var(--text-muted)" text-anchor="middle" style="font-family:var(--font-mono)">r=${rv}</text>`;
        });
        rightSvg = `<svg viewBox="0 0 760 128" role="img" aria-label="同卡副本吞吐缩放曲线">
          <text x="12" y="18" font-size="11" font-weight="650" fill="var(--text)" style="font-family:var(--font-sans)">单卡 1→4 副本吞吐缩放（${st.mps ? "MPS+IPC ON" : "MPS OFF"} · 集群 ${nodes} 卡预估 ~${clusterQps.toFixed(1)} req/s）</text>
          ${cols}
        </svg>`;

        if (p.busy >= 85 && r > 1) {
          isDanger = true;
          diagHtml = `<b>Device-bound 过度复制警告</b> <span class="ols-badge d">[D] 估算</span>：${esc(p.name)} 单实例 SM 占空比已达 ~${p.busy}%，同卡堆叠 ${r} 副本引发 SM 与显存争抢（预估 <b>${gain.toFixed(2)}×</b>）；请改用跨卡水平扩展（提高 Nodes）、Step CB 或 MixFusion。`;
        } else if (p.busy <= 35 && r >= 2) {
          diagHtml = `<b>Host-bound 甜点命中</b> ${isAnchor ? '<span class="ols-badge b">[B] 实测锚点</span>' : '<span class="ols-badge d">[D] 插值估算</span>'}：${esc(p.name)} 单实例 GPU-busy ${p.busy}% ${p.busyVerified ? '<span class="ols-badge b">[B]</span>' : '<span class="ols-badge d">[D]</span>'}，同卡 ${r} 副本吞吐 <b>${gain.toFixed(2)}×</b>${savedIpcGB > 0 ? `，IPC 省 <b>${savedIpcGB.toFixed(1)} GB</b>` : ""}${savedOffloadGB > 0 ? `，Offload 再释放 <b>${savedOffloadGB.toFixed(1)} GB</b> 权重显存` : ""}（须满足 <code>tp=pp=1</code> 与固定 <code>max_total_tokens</code>）。`;
        } else {
          diagHtml = `<b>稳态评估</b> <span class="ols-badge d">[D] 估算</span>：${nodes} 卡 × 同卡 ${r} 副本吞吐倍率 <b>${gain.toFixed(2)}×</b>（集群 ~${clusterQps.toFixed(1)} req/s），单卡峰值 <b>${peakGpuGB.toFixed(1)} GB</b>（${g.name}）。`;
        }
      }

      const oom = peakGpuGB > g.cap;
      if (oom) isDanger = true;

      container.querySelector("[data-metrics]").innerHTML = `
        <div class="ols-metric"><div class="ols-metric-k">单卡峰值显存</div><div class="ols-metric-v" style="color:${oom ? "var(--danger)" : "var(--ols-accent)"}">${peakGpuGB.toFixed(1)} GB</div><div class="ols-metric-s">${oom ? `超出 ${g.cap} GB 上限` : `余量 ${(g.cap - peakGpuGB).toFixed(1)} GB`}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">IPC 权重共享节省</div><div class="ols-metric-v" style="color:var(--ev-a)">${savedIpcGB.toFixed(1)} GB</div><div class="ols-metric-s">${st.mps ? (p.multiStage ? "下游共享卡 IPC 复用" : "Leader 导出只读别名") : "未启用权重共享"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">Offload / Sleep 释放</div><div class="ols-metric-v" style="color:var(--ev-b)">${savedOffloadGB.toFixed(1)} GB</div><div class="ols-metric-s">${st.offload ? "权重移至 Host · KV 常驻" : "权重全量常驻 HBM"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">单实例 GPU-Busy</div><div class="ols-metric-v">${p.busy}% <span class="ols-badge ${p.busyVerified ? "b" : "d"}">${p.busyVerified ? "[B]" : "[D]"}</span></div><div class="ols-metric-s">${p.busy < 40 ? "Host-dispatch-bound" : p.busy > 80 ? "Device-compute-bound" : "混合瓶颈"}</div></div>
      `;
      container.querySelector("[data-bars]").innerHTML = barsHtml;
      container.querySelector("[data-svg]").innerHTML = rightSvg;
      const diag = container.querySelector("[data-diag]");
      diag.className = `ols-readout${isDanger ? " is-warn" : ""}`;
      diag.innerHTML = diagHtml;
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

    const TABLE_A = [
      { id: 0, label: "L1 · Batch 基线", m: { 1: [0.29, 3456, 0.82], 16: [0.55, 6377, 0.93], 32: [1.09, 5824, 0.99], 64: [2.16, 5884, 1.15] } },
      { id: 1, label: "L2 · + CUDA Graph", m: { 1: [1.34, 745, 0.19], 16: [2.74, 1624, 0.27], 32: [5.72, 1932, 0.38], 64: [8.60, 2790, 0.59] } },
      { id: 2, label: "L3 · + Async Chunk", m: { 1: [1.67, 129, 0.16], 16: [3.01, 315, 0.29], 32: [5.69, 425, 0.39], 64: [9.30, 655, 0.63] } },
      { id: 3, label: "L4 · + Async Output", m: { 1: [1.91, 121, 0.14], 16: [3.49, 279, 0.23], 32: [6.55, 433, 0.31], 64: [11.3, 631, 0.47] } },
      { id: 4, label: "L5 · + 2× Replicas", m: { 1: [1.90, 129, 0.13], 16: [3.60, 280, 0.23], 32: [6.77, 409, 0.31], 64: [11.7, 632, 0.47] } },
    ];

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
        <p class="ols-sub">调节首块帧数、稳态块长与 4 项独立优化开关，观察 Thinker → Talker → Code2Wav 首包音频延迟（TTFP）与步间气泡（<b>2.8 ms → 41 µs</b>）。官方递进组合显示 Table A <code>[B] 实测锚点</code>，自由乱序组合自动切换为一致的 <code>[D] 模拟组合估算</code>。</p>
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

      // Factorized physically consistent estimate (fixes audit-facts P1-8!)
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
        <div class="ols-metric"><div class="ols-metric-k">Talker 步间气泡</div><div class="ols-metric-v">${stepGap}</div><div class="ols-metric-s">${st.asyncOut && st.chunk ? "OmniAsyncOutput 缩减 ~68×" : st.chunk ? "同步构包 D2H 阻塞" : "串行阶段屏障"}</div></div>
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
          <text x="${x0}" y="187" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-sans)">${res.isVerified ? "当前精确命中官方 Table A 递进阶梯 [B]" : "自由开关/帧长组合：指标按各层独立增益因子估算 [D]，与上方甘特图严格一致"}</text>
        </svg>
      `;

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
      { id: "1328", lbl: "1328² 素数陷阱", tok: 6889, tone: "r", trap: true },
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
        <p class="ols-sub">两套 Diffusion 核心并发与并行机制同台验证：MixFusion 1D GCD 零填充切块（<code>C ≥ 256, N ≤ 128</code>）与 4 模 Sequence Parallel（CUDA Zero-SM Copy-Engine vs Ascend 侧流 HCCL）。</p>

        <div data-pane="mf">
          <div class="ols-bar">
            <div class="ols-ctrl-block" style="width:100%">
              <div class="ols-ctrl-head"><span>选择 2–5 张混批分辨率（patch=16 px；试勾选 1328² 触发 6889 互质门控拒绝）</span></div>
              <div class="ols-pills" data-res-grp>
                ${RES.map((r) => `<button type="button" class="ols-pill mono${r.trap ? " is-warn" : ""}${["512", "1024x768", "768x1024", "1024"].includes(r.id) ? " active" : ""}" data-res="${r.id}">${esc(r.lbl)} (${r.tok})</button>`).join("")}
              </div>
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
                <div class="ols-ctrl-head"><span>序列长度 S (BF16, D=3072)</span><strong data-sp-out="seq">16,384 tok</strong></div>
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
      const savePct = padded > 0 ? (1 - sumTok / padded) * 100 : 0;
      const wastePct = sumTok > 0 ? ((padded - sumTok) / sumTok) * 100 : 0;
      const cu = [0];
      items.forEach((it) => cu.push(cu[cu.length - 1] + it.tok + 128));
      const buckets = new Map();
      items.forEach((it) => buckets.set(it.tok, (buckets.get(it.tok) || 0) + 1));

      container.querySelector("[data-mf-metrics]").innerHTML = `
        <div class="ols-metric"><div class="ols-metric-k">GCD 切块行长 C</div><div class="ols-metric-v" style="color:${ok ? "var(--ev-a)" : "var(--danger)"}">${C} tok</div><div class="ols-metric-s">门控 min_chunk=256</div></div>
        <div class="ols-metric"><div class="ols-metric-k">总切块数 N_chunks</div><div class="ols-metric-v" style="color:${ok ? "var(--ols-accent)" : "var(--danger)"}">${N.toLocaleString("en-US")}</div><div class="ols-metric-s">门控 max_chunks=128</div></div>
        <div class="ols-metric"><div class="ols-metric-k">Packed Tensor</div><div class="ols-metric-v" style="font-size:13.8px">${ok ? `[${N}, ${C}, D]` : "REJECT"}</div><div class="ols-metric-s">${ok ? "保留原生 3D 算子契约" : "Fail-closed 拒绝"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">零填充节省算力</div><div class="ols-metric-v" style="color:var(--ev-a)">${savePct.toFixed(1)}%</div><div class="ols-metric-s">避免 +${wastePct.toFixed(1)}% 补零浪费</div></div>
      `;

      const tilesEl = container.querySelector("[data-mf-tiles]");
      if (!ok) {
        tilesEl.innerHTML = `<div style="border:1px dashed var(--danger);background:var(--danger-bg);border-radius:8px;padding:12px 14px;font-size:12.6px;line-height:1.6">
          <b style="color:var(--danger)">REJECT · fits_chunk_budget 拦截</b><br/>
          <code>gcd(${toks.join(", ")}) = ${C}</code>（&lt; 256）导致碎片化为 <b>${N.toLocaleString("en-US")} 块</b>（&gt; 128）。互质尺寸（如 <code>1328² = 83×83 = 6889</code>）退回独立成批，移除后单调安全恢复大块。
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
            ? (buckets.size === 1 && mfSt.pr ? `同图长 ${toks[0]} tok 零 gather/scatter（4×768² 实测 -21.5%）` : `分桶：${Array.from(buckets.entries()).map(([l, c]) => `${l}×${c}`).join(" + ")}`)
            : `拆分为 ${buckets.size} 组独立执行`;
        html += `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--ols-border-soft);font-size:12px;color:var(--ols-muted)"><b style="color:var(--ols-ink)">Attention 路由：</b>${esc(rHead)} · <span class="ols-code">${esc(rSub)}</span></div>`;
        tilesEl.innerHTML = html;
      }

      container.querySelector("[data-mf-bars]").innerHTML =
        renderStackedBar("Pad-to-Max 补零基线", `${padded.toLocaleString("en-US")} tok`, [[100, "var(--text-dim)"]]) +
        renderStackedBar("MixFusion 实际计算", `${sumTok.toLocaleString("en-US")} tok (省 ${savePct.toFixed(1)}%)`, [[(sumTok / Math.max(padded, 1)) * 100, ok ? "var(--ev-a)" : "var(--danger)"]]);

      const note = container.querySelector("[data-mf-note]");
      note.className = `ols-readout${ok ? "" : " is-warn"}`;
      note.innerHTML = `<b>实测锚点与互斥边界</b> <span class="ols-badge b">[B]</span>：H200 混合 4 图（<code>11 chunks</code>）单步 <b>793.1 → 684.4 ms (-13.7%)</b>、中位等待 <b>14.33 → 0.63 s</b>、PSNR <b>30.11 dB</b>；Ascend 910B1 混分 <b>-5.8%</b>。MixFusion 当前支持 Qwen-Image 文生图，暂与 <code>SP &gt; 1</code>、CFG 并行及 <code>diffusion_kv_mode=paged_scheduler</code> 互斥。`;
    }

    function renderSP() {
      const effU = spSt.mode === "ring" ? 1 : spSt.mode === "ulysses" ? Math.max(2, spSt.u) : Math.max(1, spSt.u);
      const effR = spSt.mode === "ring" || spSt.mode === "usp" ? Math.max(2, spSt.r) : 1;
      const effA = spSt.mode === "agkv" ? Math.max(2, spSt.a) : 1;
      const spSize = effU * effR * effA;
      const localS = Math.round(spSt.seq / spSize);
      const isAscend = spSt.hw !== "cuda";
      const pureRing = effU === 1 && effR > 1;

      // Fixes audit-facts P1-7: ZERO Ulysses A2A payload when effU === 1!
      const ulyssesMiB = effU > 1 ? (localS * (3072 / effU) * 2) / 1048576 : 0;
      const ringKvMiB = effR > 1 ? (2 * localS * 3072 * 2) / 1048576 : 0;
      const warnSmall = isAscend && effU > 1 && ulyssesMiB < 3.0;
      const warnSym = isAscend && spSt.mode === "agkv";

      container.querySelector('[data-sp-out="seq"]').textContent = `${spSt.seq.toLocaleString("en-US")} tok`;
      container.querySelector('[data-sp-out="u"]').textContent = String(effU);
      container.querySelector('[data-sp-out="r"]').textContent = String(effR);
      container.querySelector('[data-sp-out="a"]').textContent = String(effA);
      container.querySelectorAll("[data-sp-u] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effU));
      container.querySelectorAll("[data-sp-r] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effR));
      container.querySelectorAll("[data-sp-a] .ols-pill").forEach((b) => b.classList.toggle("active", Number(b.dataset.val) === effA));

      const payloadTitle = pureRing ? "Ring P2P K/V 载荷" : "单 Peer Ulysses A2A";
      const payloadVal = pureRing ? `${ringKvMiB.toFixed(1)} MiB` : `${ulyssesMiB.toFixed(2)} MiB`;
      const payloadSub = pureRing ? "纯 Ring · 无 Ulysses A2A" : "Ascend < 3.0 MiB 跳过重叠";

      container.querySelector("[data-sp-metrics]").innerHTML = `
        <div class="ols-metric"><div class="ols-metric-k">总 SP 并行度 (U×R×A)</div><div class="ols-metric-v">${spSize} 卡</div><div class="ols-metric-s">每卡 ${localS.toLocaleString("en-US")} tok</div></div>
        <div class="ols-metric"><div class="ols-metric-k">${payloadTitle}</div><div class="ols-metric-v" style="color:${warnSmall ? "var(--danger)" : "var(--ols-accent)"}">${payloadVal}</div><div class="ols-metric-s">${payloadSub}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">底层通信原语</div><div class="ols-metric-v" style="font-size:13px">${isAscend ? "Side-Stream HCCL" : "0-SM Copy-Engine"}</div><div class="ols-metric-s">${isAscend ? "NPU Event 去 / Work.wait() 回" : "WriteValue32 / WaitValue32"}</div></div>
        <div class="ols-metric"><div class="ols-metric-k">实测加速锚点 [B]</div><div class="ols-metric-v" style="color:var(--ev-a)">1.45×–4.54×</div><div class="ols-metric-s">USP2 1.45× · U2+CFG2 2.87× · +Cache 4.54×</div></div>
      `;

      const W = 840, H = 140;
      let svg = "";
      if (pureRing) {
        const segW = Math.floor(690 / effR);
        let blocks = "";
        for (let i = 0; i < effR; i++) {
          const x = 96 + i * (segW + 8);
          blocks += `<rect x="${x}" y="40" width="${segW}" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/>`;
          blocks += `<text x="${x + segW / 2}" y="57" font-size="9.8" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn Step ${i} + FP32 LSE</text>`;
          if (i < effR - 1) {
            blocks += `<rect x="${x + 14}" y="82" width="${segW}" height="24" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.15"/>`;
            blocks += `<text x="${x + 14 + segW / 2}" y="98" font-size="9.4" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Ring P2P K/V (${ringKvMiB.toFixed(1)} MiB)</text>`;
          }
        }
        svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pure Ring Attention 流水图">
          <text x="14" y="22" font-size="11" font-weight="650" fill="var(--ev-b)" style="font-family:var(--font-sans)">Pure Ring Attention (U=1, R=${effR}) · 零 Ulysses A2A · ${isAscend ? "HCCL Ring P2P" : "VLLM_OMNI_RING_CE_TRANSPORT=1 NVLink DMA 双缓冲"}</text>
          <text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>
          <text x="14" y="98" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Ring P2P</text>
          ${blocks}
          <text x="14" y="128" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">无 Ulysses 跨头转置；每步轮转 K/V 块并以 try_fused_ring_merge (FP32 LSE) 归并</text>
        </svg>`;
      } else if (isAscend) {
        svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ascend NPU 侧流重叠图">
          <text x="14" y="22" font-size="11" font-weight="650" fill="${warnSmall ? "var(--danger)" : "var(--ev-d)"}" style="font-family:var(--font-sans)">Ascend NPU · 异构分块 [2, 10, 2] 侧流 HCCL 重叠（蓝=NPU Event 去，红=Work.wait() 回）</text>
          <text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>
          <text x="14" y="98" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">SideHCCL</text>
          <rect x="112" y="40" width="116" height="26" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.2"/><text x="170" y="57" font-size="9.8" font-weight="650" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 2H 首块</text>
          <rect x="242" y="40" width="386" height="26" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.2"/><text x="435" y="57" font-size="9.8" font-weight="650" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 10H 主体计算（掩盖 HCCL）</text>
          <rect x="642" y="40" width="116" height="26" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.2"/><text x="700" y="57" font-size="9.8" font-weight="650" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn 2H 尾块</text>
          <rect x="92" y="82" width="104" height="24" rx="5" fill="${warnSmall ? "var(--danger-bg)" : "var(--ev-d-bg)"}" stroke="${warnSmall ? "var(--danger)" : "var(--ev-d)"}"/><text x="144" y="98" font-size="9.4" font-weight="650" fill="${warnSmall ? "var(--danger)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 2H</text>
          <rect x="210" y="82" width="286" height="24" rx="5" fill="${warnSmall ? "var(--danger-bg)" : "var(--ev-d-bg)"}" stroke="${warnSmall ? "var(--danger)" : "var(--ev-d)"}"/><text x="353" y="98" font-size="9.4" font-weight="650" fill="${warnSmall ? "var(--danger)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 10H (async_op=True)</text>
          <rect x="510" y="82" width="136" height="24" rx="5" fill="${warnSmall ? "var(--danger-bg)" : "var(--ev-d-bg)"}" stroke="${warnSmall ? "var(--danger)" : "var(--ev-d)"}"/><text x="578" y="98" font-size="9.4" font-weight="650" fill="${warnSmall ? "var(--danger)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">HCCL 2H 尾</text>
          <text x="14" y="128" font-size="9.8" fill="${warnSmall ? "var(--danger)" : "var(--text-muted)"}" style="font-family:var(--font-mono)">${warnSmall ? "单 peer < 3 MiB → 自动跳过分块重叠（规避每次 ~0.2 ms HCCL 启动税）" : "NPUUlyssesSymmetricMemory 限 eager + strict Ulysses 全 WORLD；A5 开重叠须用 hccl_expansion_mode=2"}</text>
        </svg>`;
      } else {
        svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CUDA 零 SM Copy-Engine 重叠图">
          <text x="14" y="22" font-size="11" font-weight="650" fill="var(--ev-a)" style="font-family:var(--font-sans)">NVIDIA CUDA · CEOverlapUlysses（0-SM DMA 拷贝 + 对称 cuStreamWriteValue32 / WaitValue32）</text>
          <text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>
          <text x="14" y="98" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">CopyEng</text>
          <rect x="92" y="40" width="142" height="26" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.2"/><text x="163" y="57" font-size="9.6" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Local Row 防饿死</text>
          <rect x="248" y="40" width="186" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/><text x="341" y="57" font-size="9.6" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn C0 (100% SM)</text>
          <rect x="448" y="40" width="186" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/><text x="541" y="57" font-size="9.6" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn C1 (100% SM)</text>
          <rect x="648" y="40" width="172" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/><text x="734" y="57" font-size="9.6" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn C2</text>
          <rect x="92" y="82" width="184" height="24" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="184" y="98" font-size="9.4" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C0</text>
          <rect x="290" y="82" width="184" height="24" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="382" y="98" font-size="9.4" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C1</text>
          <rect x="488" y="82" width="184" height="24" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/><text x="580" y="98" font-size="9.4" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">cudaMemcpy2DAsync C2</text>
          <text x="14" y="128" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">a2a_permute 带 register_fake 零 compile break · 首调 VERDICTS 位级校验 · 支持 VLLM_OMNI_PACKED_QKV=1</text>
        </svg>`;
      }
      container.querySelector("[data-sp-svg]").innerHTML = svg;

      const note = container.querySelector("[data-sp-note]");
      const danger = warnSmall || warnSym || (spSt.hw === "ascendA5" && effU > 1);
      note.className = `ols-readout${danger ? " is-warn" : ""}`;
      note.innerHTML = warnSym
        ? `<b>工厂约束拦截：</b>Ascend <code>NPUUlyssesSymmetricMemory</code> 仅支持 strict Ulysses（<code>R=A=1</code>）且覆盖全 HCCS WORLD，工厂拒绝 2D <code>Ulysses × AllGather-KV</code>；请改走侧流 HCCL。`
        : spSt.hw === "ascendA5" && effU > 1
          ? `<b>Ascend A5 硬件红线：</b>A5 上 <code>hccl_expansion_mode=3</code> (AIV) 与 Ulysses 侧流重叠硬件互斥，必须设为 <code>hccl_expansion_mode=2</code> (AICPU)。`
          : pureRing
            ? `<b>Pure Ring 模式（U=1, R=${effR}）：</b>无 Ulysses All-to-All，仅沿环传输 <b>${ringKvMiB.toFixed(1)} MiB</b> K/V；适合超长视频序列突破显存墙，可叠加 <code>VLLM_OMNI_RING_CE_TRANSPORT=1</code>。`
            : `<b>非侵入式策略路由：</b>通过 <code>_sp_plan</code> 钩子与 <code>build_parallel_attention_strategy()</code> 解耦模型定义与底层 Attention 重叠实现。`;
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
  const DEFAULT_TRACE_STEPS = [
    { id: "S1", layerId: "L1", phase: "入口与配置解析", vllm: "AsyncOmni / 5 层 resolve_omni_config() 产不可变 OmniConfigResolution", sglang: "openai_api.py → Client (OmniRequest) / 静态 SPG 五元组预编译校验", dataPlane: "HTTP/SSE 或 /v1/realtime JSON/PCM", chapters: ["02_vLLM-Omni演进与Stage_Graph范式"] },
    { id: "S2", layerId: "L2", phase: "准入与副本亲和", vllm: "Event-Driven Orchestrator + StagePool 粘性亲和选择副本 + 预热占位", sglang: "Coordinator 校验 max_in_flight，固化副本绑定 βₐ 与单调 generation", dataPlane: "request_id + affinity / βₐ", chapters: ["03_vLLM-Omni副本池_跨Stage传输与Session控制"] },
    { id: "S3", layerId: "L1", phase: "多模态编码", vllm: "AuT (650M, 16 kHz→12.5 Hz, 1280:1, 5 s=80,000 点→63 帧) + SigLIP2 (540M)", sglang: "Encoder Stage + SimpleScheduler + AggregatedInput Fan-in 原子汇聚", dataPlane: "16 kHz PCM (1280:1) → 12.5 Hz AuT + SigLIP2", chapters: ["01_全模态模型解剖与计算特征"] },
    { id: "S4", layerId: "L1", phase: "主干 AR 理解", vllm: "MRv2 OmniARScheduler (Prefix Cache) + CUDAGraphWrapper 逐 token 解码", sglang: "OmniScheduler (RadixCache, 关 event_loop_overlap) + ThinkerModelRunner", dataPlane: "discrete text token + hidden [1, d]", chapters: ["04_Qwen3-Omni多阶段推理六层优化复盘"] },
    { id: "S5", layerId: "L3", phase: "跨阶段数据面", vllm: "OmniAsyncOutput 异步 D2H (气泡 2.8 ms→41 µs) + 7 种 D2H2D Connector", sglang: "CommRouter 4 层零拷贝 (LOCAL / Direct & 64 KiB Pooled IPC + stranded_slots / SHM / RDMA)", dataPlane: "Hidden / Codes / ≤16 KiB / 64 KiB 槽", chapters: ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "S6", layerId: "L3", phase: "声学合成与反馈", vllm: "Talker (recompute_preemption='fail') + 5L MTP torch.compile(epilogue_fusion=False)", sglang: "FeedbackARModelRunner 融合 talker_ar；Dual-AR 单 CUDA Graph (55.6→126 tok/s)", dataPlane: "8/16 层 RVQ 或 10 码本 (Static KV 长 11)", chapters: ["10_四层放置感知通信平面与Dual-AR_CUDA_Graph"] },
    { id: "S7", layerId: "L2", phase: "流式声码重建", vllm: "Code2Wav CUDAGraphDecoderWrapper + precompute_snake_caches (c=1 TTFP 3456→121 ms, -96.5%)", sglang: "Code2WavScheduler 同进程 priority stream + 1 GiB 整条流驱逐 + ZMQ 双帧零拷贝", dataPlane: "4→25 帧 + 25 ctx → 24 kHz PCM (1920:1)", chapters: ["04_Qwen3-Omni多阶段推理六层优化复盘"] },
    { id: "S8", layerId: "L2", phase: "完结同步与取消", vllm: "Modality-Set Completion 屏障 + asyncio.shield 有界取消 (保留前缀供 VeRL-Omni)", sglang: "多终点合并 + ZMQ PUB/SUB Abort (TP Stage 不中途跳集合计算防 NCCL 死锁)", dataPlane: "Text EOS + Audio Finished", chapters: ["02_vLLM-Omni演进与Stage_Graph范式"] },
    { id: "S9", layerId: "L2", phase: "扩散步级调度", vllm: "DiffusionEngine + StepScheduler 7 步 Tick 动态插队 (H100 1.98×, +5 MiB)", sglang: "UMMController 交替理解-生成编排 + 主动卸荷 shed() HTTP 503", dataPlane: "DiffusionSchedulerOutput + StepRequestState", chapters: ["05_Diffusion_Runtime与Continuous_Batching"] },
    { id: "S10", layerId: "L2", phase: "跨范式 KV 与切块", vllm: "AR→DiT Paged KV + MixFusion 1D GCD ([10,1024,D] 3图 / [11,1024,D] 4图 -13.7%)", sglang: "同机 EPD Paged KV 经 CudaIpcRelay + transfer_kv_per_layer_mla 零中转直传", dataPlane: "Paged KV / Packed [N, C, D]", chapters: ["06_MixFusion混合分辨率批处理原理与实测"] },
    { id: "S11", layerId: "L4", phase: "序列并行重叠", vllm: "4 模 SP；CUDA 0-SM Copy-Engine vs Ascend 侧流 HCCL ([2,10,2] + Work.wait())", sglang: "NVIDIA CUDA 深度特化（MPS+IPC 单卡密度 + Mooncake P2P RDMA）", dataPlane: "sp_size = U × R × A", chapters: ["07_Diffusion_Sequence_Parallel与异构硬件实现"] },
    { id: "S12", layerId: "L3", phase: "全双工持久会话", vllm: "Session-Oriented Control + Engine KV / Typed Session-State 分权", sglang: "/v1/realtime Interactive Graph → Persistent Session → SPG (3 路线统一)", dataPlane: "双向音频流 + unit s(t)→s(t+1)", chapters: ["11_Full-Duplex全双工交互式运行时"] },
    { id: "S13", layerId: "L3", phase: "打断与环路防护", vllm: "Epoch / Turn Fences 拦截旧轮次迟到分片", sglang: "cancel(response_id) 全链路穿透过滤 + drop-oldest 反馈边防死锁", dataPlane: "cancel(response_id) + drop-oldest", chapters: ["11_Full-Duplex全双工交互式运行时"] },
    { id: "S14", layerId: "L4", phase: "听觉提交与 RL", vllm: "VeRL-Omni Rollout 控制面 (Level-1 Sleep/Wake + LoRA 热插拔 + 79 模型线)", sglang: "3 级播放感知提交 (ForcedAligner → ASR → 比例回退，依据分 87.2 / 漏读 0.4%)", dataPlane: "Played-Time 前缀 / Level-1 Sleep", chapters: ["12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计"] },
  ];

  // Sanitize any stale P0-2 / P1-1 wording if book_data.js has not yet been rebuilt
  function sanitizeStepText(str) {
    if (!str) return "";
    return String(str)
      .replace(/24 kHz PCM \(1920:1\) -> 12\.5 Hz AuT/g, "16 kHz PCM (1280:1) -> 12.5 Hz AuT")
      .replace(/5 秒 120,000 采样点压缩为 63 帧 12\.5 Hz 连续特征/g, "5 秒 16 kHz (80,000 采样点) 压缩为 63 帧 12.5 Hz 连续特征")
      .replace(/1920:1 时间压缩，Audio\/Visual 位置/g, "1280:1 输入时间压缩（16 kHz→12.5 Hz），Audio/Visual 位置")
      .replace(/3456 → 121 ms \(-96\.3%\)/g, "3456 → 121 ms (-96.5%)");
  }

  function normalizeSide(val, fbText) {
    if (val && typeof val === "object") {
      return {
        component: sanitizeStepText(val.component || ""),
        symbol: sanitizeStepText(val.symbol || ""),
        dataFlow: sanitizeStepText(val.dataFlow || ""),
        detail: sanitizeStepText(val.detail || ""),
        metric: sanitizeStepText(val.metric || ""),
      };
    }
    return { component: "", symbol: "", dataFlow: sanitizeStepText(val || fbText || ""), detail: "", metric: "" };
  }

  function normalizeTraceSteps(raw) {
    const list = Array.isArray(raw) && raw.length ? raw : DEFAULT_TRACE_STEPS;
    return list.map((it, idx) => {
      const fb = DEFAULT_TRACE_STEPS[idx] || DEFAULT_TRACE_STEPS[0];
      const id = it.id || `S${idx + 1}`;
      const chs = Array.isArray(it.chapters) && it.chapters.length ? it.chapters : [it.chapterId || it.chapter || fb.chapters[0]];
      const chains = STEP_CANONICAL_CHAINS[id] || (Array.isArray(it.causalChains) ? it.causalChains : ["C1"]);
      return {
        id,
        layerId: it.layerId || fb.layerId || "L1",
        phase: it.phase || it.title || fb.phase,
        title: it.title || it.phase || fb.phase,
        chains,
        vllm: normalizeSide(it.vllm || it.vllmOmni, fb.vllm),
        sglang: normalizeSide(it.sglang || it.sglangOmni, fb.sglang),
        dataPlane: sanitizeStepText(it.tensorShape || it.dataPlane || fb.dataPlane),
        keyDifference: sanitizeStepText(it.keyDifference || ""),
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
              <h1>双框架单请求步进追踪器（S1 → S${steps.length}）</h1>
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
        <p class="ols-sub">并排步进对比 <b>vLLM-Omni</b> 与 <b>SGLang-Omni</b> 的全链路控制面、数据面与运行时机制。可按全书规范因果链 <b>C1–C8</b> 筛选高亮对应步骤。</p>
        <div class="ols-bar">
          <div class="ols-pills" data-chains>
            <button type="button" class="ols-pill active" data-chain="ALL">全部 (S1–S${steps.length})</button>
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

      // Dual-rail progress SVG with WCAG AA legible labels (uses --text-muted, NOT faint --text-dim)
      const W = 860, H = 104;
      const x0 = 106, stepW = (W - x0 - 26) / Math.max(1, steps.length - 1);
      let nodes = "";
      steps.forEach((st, i) => {
        const x = x0 + i * stepW;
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
        <div class="ols-ch-row"><span>关联章节：</span>${chNav.renderButtons(s.chapters)}</div>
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

  const DEFAULT_CONFIGS = [
    { key: "VLLM_OMNI_EVENT_DRIVEN_ORCH", fw: "vLLM-Omni", cat: "环境变量 · 控制面", def: "1 (PR #8675)", desc: "默认启用事件驱动 Orchestrator；设为 0 回退 1 ms 轮询循环。", chapter: "02_vLLM-Omni演进与Stage_Graph范式" },
    { key: "VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT", fw: "vLLM-Omni", cat: "环境变量 · Diffusion", def: "600.0 s", desc: "控制 Diffusion mp 两阶段异步 D2H/SHM 输出泵（ResultPumpThread）的等待超时保护。", chapter: "05_Diffusion_Runtime与Continuous_Batching" },
    { key: "initial_codec_chunk_frames", fw: "vLLM-Omni", cat: "配置 · 语音流式", def: "4 (ramp [1..25])", desc: "Talker→Code2Wav 首块小帧加速 TTFP（c=64 降 77%），稳态默认 25 帧 + 25 左上下文。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { key: "async_omni_output", fw: "vLLM-Omni", cat: "配置 · 执行器", def: "true (MRv2)", desc: "启用 OmniAsyncOutput 环形异步 D2H，Talker 步间气泡由 2.8 ms 压至 41 µs。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { key: "fits_chunk_budget", fw: "vLLM-Omni", cat: "CLI · MixFusion", def: "C≥256, N≤128", desc: "MixFusion 预算门控，拦截 1328² (6889 互质) 防止 GCD 退化为 1。", chapter: "06_MixFusion混合分辨率批处理原理与实测" },
    { key: "VLLM_OMNI_RING_CE_TRANSPORT", fw: "vLLM-Omni", cat: "环境变量 · 序列并行", def: "0 / 1", desc: "CUDA Ring Attention 启用 NVLink 双缓冲 Copy-Engine DMA 替代 NCCL send/recv。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { key: "--mps / --weight-share", fw: "SGLang-Omni", cat: "CLI · 同卡高密复制", def: "off / on", desc: "CUDA MPS + Leader CUDA IPC 只读权重共享（限 tp=pp=1 + 固定 max_total_tokens）；3 副本提速 1.60×–2.05×。", chapter: "08_SPG拓扑理论与部署决策第一性原理" },
    { key: "stream_delivery.max_total_backlog_bytes", fw: "SGLang-Omni", cat: "配置 · 流式背压", def: "1 GiB", desc: "超限时按 reader_idle_since_s 整条驱逐最久空闲流返回 HTTP 503，永不丢单块。", chapter: "09_SGLang-Omni源码调用链与Pipeline内部机制" },
    { key: "cuda_ipc_slot_size_kb / pool", fw: "SGLang-Omni", cat: "配置 · Pooled IPC", def: "64 KiB / 512M×2", desc: "ContiguousSlotAllocator 连续槽 + 目标卡导入 Event + stranded_slots 防 GPU UAF。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { key: "MooncakeRelay (P2PHANDSHAKE)", fw: "SGLang-Omni", cat: "Relay · Tier 4 跨节点", def: "512 MiB × 2 池", desc: "无 etcd 预注册连续池单边 RDMA Read + 1 ms Notify 轮询。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
  ];

  const DEFAULT_WHATIFS = [
    { id: "wi-qwen3-cudagraph", chain: "C1", fw: "vLLM-Omni", title: "关闭 Qwen3-Omni 差异化 CUDA Graph（回退纯 Batch）", baseline: "3-GPU c=64: 吞吐 8.60 req/s · TTFP 2790 ms · RTF 0.59", mutated: "3-GPU c=64: 吞吐跌至 2.16 req/s (-74.9%) · TTFP 5884 ms · RTF 1.15 (慢于实时)", throughputDelta: "-74.9%", latencyDelta: "+111% TTFP", ripple: "Thinker/Talker 外层 Graph + 5L Predictor torch.compile(epilogue_fusion=False) + Code2Wav 形状桶是单步吞吐最大跃升来源（+299%）。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "wi-qwen3-async-chunk", chain: "C1", fw: "vLLM-Omni", title: "关闭 async_chunk 退回阶段间全量屏障同步", baseline: "3-GPU c=64 TTFP 655 ms (c=1 129 ms)；2×H100 C=32 TTFT 507.8 ms", mutated: "3-GPU c=64 TTFP 飙至 2790 ms (+326%)；2×H100 C=32 TTFT 恶化 6.74× 至 3420.1 ms", throughputDelta: "E2EL 1.88×", latencyDelta: "+326% TTFP", ripple: "Talker 须苦等 Thinker 吐完最后一个 token 才启动，彻底丧失三阶段流水线重叠。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "wi-qwen3-async-output", chain: "C1", fw: "vLLM-Omni", title: "关闭 async_omni_output 改回同步载荷构包", baseline: "Talker 步间气泡 ~41 µs · c=64 吞吐 11.3 req/s · RTF 0.47", mutated: "步间气泡暴增 68× 至 ~2.8 ms · c=64 吞吐跌至 9.30 req/s (-17.7%) · RTF 升至 0.63", throughputDelta: "-17.7%", latencyDelta: "气泡 68×", ripple: "同步 D2H 拷贝与构包在每步 batch 间插入 2.8 ms 空洞，直接吃掉 c=64 下 ~25% GPU 占空比。", chapter: "04_Qwen3-Omni多阶段推理六层优化复盘" },
    { id: "wi-unbalanced-replica", chain: "C1", fw: "vLLM-Omni", title: "3×H100 仅扩容 2×Talker/Code2Wav 但保留 1×Thinker", baseline: "2×H100 Table 6 C=32: RTF 0.630 (C=8: 0.236)", mutated: "3×H100 Table 7 C=8 提速至 0.190，但 C=32 RTF 反恶化至 0.732 (+16.2%)", throughputDelta: "高并发反降效", latencyDelta: "RTF 0.630→0.732", ripple: "Amdahl 瓶颈从下游合成回迁至上游单卡 Thinker，局部盲目扩容出现负收益。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { id: "wi-tts-disagg-vs-fuse", chain: "C3", fw: "vLLM-Omni", title: "将 Qwen3-TTS 强拆为 2-GPU 分离（违背融合边界）", baseline: "1×H200 融合 C=64: 612.1 audio s/s · TTFP 29.1 ms · RTF 0.100", mutated: "2×H200 分离 C=64: 跌至 234.6 audio s/s (-61.7%) · TTFP 121.3 ms (4.17×)", throughputDelta: "-61.7% (2× GPU)", latencyDelta: "TTFP 4.17×", ripple: "小规模语音模型高频跨卡 D2H2D 税完全淹没计算收益，单卡融合全区间 1.20×–2.61× 完胜双卡分离。", chapter: "03_vLLM-Omni副本池_跨Stage传输与Session控制" },
    { id: "wi-spg-mps-share", chain: "C2", fw: "SGLang-Omni", title: "关闭同卡 CUDA MPS + IPC 权重共享（回退单实例）", baseline: "1×H200 3 副本: Qwen3-TTS 流式 1.60× · CosyVoice3 非流式 2.05×", mutated: "单实例 c=16 仅 27% GPU-busy (7.2 / 26.9 ms)，73% SM 算力空转", throughputDelta: "-37.5% 至 -51.2%", latencyDelta: "高并发排队拉长", ripple: "Host-dispatch-bound 小模型应以同卡 MPS+IPC 回收空闲 SM（须 tp=pp=1 且固定 max_total_tokens）。", chapter: "08_SPG拓扑理论与部署决策第一性原理" },
    { id: "wi-dual-ar-graph", chain: "C2", fw: "SGLang-Omni", title: "将 Dual-AR Fast AR 9 步移出统一单 CUDA Graph", baseline: "PR #153 统一单图: 88 tok/s (1.58×) · + Full compile: 126 tok/s (2.27×)", mutated: "退回 Eager 跌至 55.6 tok/s (-55.9%)；双图仍残留两次 launch 调度税", throughputDelta: "-36.8% 至 -55.9%", latencyDelta: "步耗 1.58×–2.27×", ripple: "Fast AR 帧内 9 步微秒级小算子必须经 Deferred Capture + Persistent Buffers 融进单个 CUDA Graph。", chapter: "10_四层放置感知通信平面与Dual-AR_CUDA_Graph" },
    { id: "wi-mixfusion-prime", chain: "C5", fw: "vLLM-Omni", title: "MixFusion 绕过预算门控强混 1328×1328 (6889 tok)", baseline: "合法 3 图 GCD=1024 (10 chunks，相对补零省 16.7% 算力/避免 +20.0% 浪费)；4 图 H200 为 11 chunks，单步 684.4 ms (-13.7%)", mutated: "6889 (83×83) 与 1024 互质 → GCD 塌缩至 1，chunk_count 飙至 17,129，触发门控拒绝", throughputDelta: "丧失 -13.7% 步耗", latencyDelta: "碎片化崩溃", ripple: "fits_chunk_budget (C≥256, N≤128) 是 MixFusion 生命线，剔除异常请求单调安全增大 GCD。", chapter: "06_MixFusion混合分辨率批处理原理与实测" },
    { id: "wi-ascend-sp-trap", chain: "C6", fw: "vLLM-Omni", title: "Ascend NPU SP 误用对称 Event 或 A5 混开 AIV mode=3", baseline: "非对称同步 (NPU Event + Work.wait()) + [2,10,2] + A5 mode=2 (AICPU)", mutated: "流事件不观测异步 HCCL 引发竞态；A5 mode=3 互斥；<3 MiB 强切被 ~0.2 ms 启动税反噬", throughputDelta: "小张量负加速", latencyDelta: "竞态或调度冲突", ripple: "Ascend 无独立 Copy Engine，必须区分双向同步原语并遵守 3 MiB 阈值与 A5 AICPU 约束。", chapter: "07_Diffusion_Sequence_Parallel与异构硬件实现" },
    { id: "wi-fullduplex-feedback", chain: "C7", fw: "SGLang-Omni", title: "全双工去掉 response_id 穿透并将反馈边改为阻塞队列", baseline: "Cascade 停止 0.17 s · 漏读 0.4% · 3 级播放感知提交准确对账", mutated: "在途旧音频击穿打断串音；有环进度回传触发反压死锁；历史混入未听文本产生幻觉", throughputDelta: "会话卡死", latencyDelta: "旧语音串音", ripple: "response_id 穿透过滤 + drop-oldest 非阻塞反馈边 + ForcedAligner 3 级提交三位一体缺一不可。", chapter: "11_Full-Duplex全双工交互式运行时" },
  ];

  function normalizeConfigs(raw) {
    const list = Array.isArray(raw) && raw.length ? raw : DEFAULT_CONFIGS;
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
    const list = Array.isArray(raw) && raw.length ? raw : DEFAULT_WHATIFS;
    return list.map((it, i) => {
      const id = it.id || `W${i + 1}`;
      const canonicalChain = WHATIF_CANONICAL_CHAIN[id] || it.chain || it.causalChain || `C${(i % 8) + 1}`;
      let baseline = it.baseline || it.before || "生产推荐基线";
      // Guard P0-5 / P1-2 if book_data.js hasn't been regenerated yet
      if (id === "wi-mixfusion-prime" && baseline.includes("合法 4 图 GCD=1024 (10 chunks)")) {
        baseline = "合法 3 图 GCD=1024 (10 chunks，省 16.7% / 避免 +20.0% 浪费)；4 图 H200 为 11 chunks，单步 684.4 ms (-13.7%) · 中位等待 0.63 s";
      }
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
        <p class="ols-sub">实时检索双框架全部核心环境变量、配置项与通信后端（点击符号即复制），或按规范因果链 <b>C1–C8</b> 拨动反事实架构开关推演性能雪崩。</p>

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
                  <td>${esc(r.desc)}</td>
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
              <div style="font-size:11px;font-weight:650;color:var(--ev-a);margin-bottom:4px">推荐基线 (Baseline)</div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--ols-ink);line-height:1.5">${esc(curW.baseline)}</div>
            </div>
            <div class="ols-paper-card top-r">
              <div style="font-size:11px;font-weight:650;color:var(--danger);margin-bottom:4px">反事实突变后果 (Counterfactual)</div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--danger);line-height:1.5">${esc(curW.mutated)}</div>
            </div>
          </div>
          <div class="ols-readout">
            ${curW.risk ? `<div style="margin-bottom:4px"><b style="color:var(--ev-d)">系统风险：</b>${esc(curW.risk)}</div>` : ""}
            <b>根因传导链：</b>${esc(curW.ripple)}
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

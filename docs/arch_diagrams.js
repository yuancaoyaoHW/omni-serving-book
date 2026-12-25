/* Omni-Serving Precision Interactive Architecture Blueprints
 * 100% offline, zero external deps, pure CSS-variable dark/light theming.
 * Exposes window.OMNI_ARCH_DIAGRAMS = { has, meta, mount, mountAll }.
 */
(function () {
  "use strict";

  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-arch-style")) return;
    const style = document.createElement("style");
    style.id = "omni-arch-style";
    style.textContent = `
      .omni-arch-card {
        margin: 18px 0 22px;
        border: 1px solid var(--border, #263142);
        border-left: 3px solid var(--accent, #58a6ff);
        border-radius: 11px;
        background: var(--bg-panel, #161d27);
        overflow: hidden;
      }
      .omni-arch-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding: 9px 14px;
        background: var(--bg-elev, #131922);
        border-bottom: 1px solid var(--border-soft, #1d2635);
      }
      .omni-arch-head {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .omni-arch-badge {
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        font-weight: 700;
        color: var(--accent, #58a6ff);
        background: var(--accent-bg, rgba(88,166,255,0.14));
        border: 1px solid var(--accent, #58a6ff);
        border-radius: 999px;
        padding: 1px 8px;
        white-space: nowrap;
      }
      .omni-arch-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--text, #e6edf3);
      }
      .omni-arch-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .omni-arch-hint {
        font-size: 11px;
        color: var(--text-dim, #627086);
      }
      .omni-arch-zoom {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 6px;
        padding: 3px 9px;
        font-size: 11.5px;
        cursor: pointer;
        white-space: nowrap;
      }
      .omni-arch-zoom:hover {
        border-color: var(--accent, #58a6ff);
        color: var(--accent, #58a6ff);
        background: var(--bg-hover, #1e2736);
      }
      .omni-arch-canvas {
        padding: 12px 14px 10px;
        overflow-x: auto;
        background: var(--bg-panel, #161d27);
      }
      .omni-arch-canvas svg.arch-svg {
        display: block;
        width: 100%;
        min-width: 680px;
        height: auto;
      }
      svg.arch-svg .arch-node {
        cursor: pointer;
        outline: none;
      }
      svg.arch-svg .arch-node .node-box {
        transition: stroke-width 0.14s ease, filter 0.14s ease;
      }
      svg.arch-svg .arch-node:hover .node-box,
      svg.arch-svg .arch-node:focus-visible .node-box {
        stroke: var(--accent, #58a6ff);
        stroke-width: 2;
      }
      svg.arch-svg .arch-node.is-selected .node-box {
        stroke: var(--accent, #58a6ff);
        stroke-width: 2.4;
      }
      .omni-arch-inspector {
        margin: 0 14px 13px;
        padding: 10px 12px;
        background: var(--bg-code, #0b0f14);
        border: 1px solid var(--border-soft, #1d2635);
        border-left: 3px solid var(--accent, #58a6ff);
        border-radius: 8px;
        font-size: 12.2px;
        line-height: 1.55;
        color: var(--text-muted, #8b9ab0);
      }
      .omni-arch-insp-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 10px;
        margin-bottom: 5px;
      }
      .omni-arch-insp-tag {
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        font-weight: 700;
        padding: 1px 7px;
        border-radius: 999px;
        border: 1px solid var(--accent, #58a6ff);
        color: var(--accent, #58a6ff);
        background: var(--accent-bg, rgba(88,166,255,0.14));
      }
      .omni-arch-insp-name {
        font-weight: 700;
        font-size: 12.8px;
        color: var(--text, #e6edf3);
      }
      .omni-arch-insp-meta {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        color: var(--ev-b, #58a6ff);
        margin-left: auto;
      }
      .omni-arch-insp-desc {
        color: var(--text, #e6edf3);
        margin-bottom: 7px;
      }
      .omni-arch-insp-desc code {
        font-family: var(--font-mono, monospace);
        font-size: 11.2px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--bg-panel, #161d27);
        border: 1px solid var(--border-soft, #1d2635);
        color: var(--ev-b, #58a6ff);
      }
      .omni-arch-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        padding-top: 6px;
        border-top: 1px dashed var(--border-soft, #1d2635);
      }
      .omni-arch-pill {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 6px;
        padding: 2px 8px;
        font-size: 11px;
        cursor: pointer;
      }
      .omni-arch-pill:hover {
        border-color: var(--accent, #58a6ff);
        color: var(--text, #e6edf3);
      }
      .omni-arch-pill.active {
        background: var(--accent-bg, rgba(88,166,255,0.14));
        border-color: var(--accent, #58a6ff);
        color: var(--accent, #58a6ff);
        font-weight: 600;
      }
      @media (max-width: 720px) {
        .omni-arch-hint { display: none; }
        .omni-arch-insp-meta { margin-left: 0; }
      }
    `;
    document.head.appendChild(style);
  }

  // ---------- SVG Primitive Helpers ----------
  function defsBlock(id) {
    const mk = (sfx, color) =>
      `<marker id="${id}-arr-${sfx}" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">` +
      `<path d="M 1 1.4 L 8.8 5 L 1 8.6 z" fill="${color}"/></marker>`;
    return `<defs>
      ${mk("n", "var(--text-muted)")}
      ${mk("a", "var(--ev-a)")}
      ${mk("b", "var(--ev-b)")}
      ${mk("c", "var(--ev-c)")}
      ${mk("d", "var(--ev-d)")}
      ${mk("r", "var(--danger)")}
      ${mk("ac", "var(--accent)")}
      <pattern id="${id}-hatch" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="8" stroke="var(--danger)" stroke-width="1.3" stroke-opacity="0.32"/>
      </pattern>
    </defs>`;
  }

  function svgOpen(id, w, h, label) {
    return `<svg class="arch-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
      ${defsBlock(id)}
      <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="var(--bg-code)" stroke="var(--border-soft)"/>`;
  }

  function box(x, y, w, h, opts = {}) {
    const {
      fill = "var(--bg-panel)",
      stroke = "var(--border)",
      sw = 1.2,
      rx = 7,
      dash = "",
      opacity = 1,
      cls = "",
    } = opts;
    return `<rect${cls ? ` class="${cls}"` : ""} x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}${opacity !== 1 ? ` opacity="${opacity}"` : ""}/>`;
  }

  function txt(x, y, text, opts = {}) {
    const {
      size = 11.5,
      weight = 400,
      fill = "var(--text)",
      anchor = "start",
      mono = false,
      opacity = 1,
    } = opts;
    const fam = mono ? "var(--font-mono)" : "var(--font-sans)";
    return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" style="font-family:${fam}"${opacity !== 1 ? ` opacity="${opacity}"` : ""}>${esc(text)}</text>`;
  }

  function line(x1, y1, x2, y2, opts = {}) {
    const { stroke = "var(--text-muted)", sw = 1.4, dash = "", arrow = "", arrowStart = "" } = opts;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}${arrow ? ` marker-end="url(#${arrow})"` : ""}${arrowStart ? ` marker-start="url(#${arrowStart})"` : ""}/>`;
  }

  function path(d, opts = {}) {
    const { stroke = "var(--text-muted)", fill = "none", sw = 1.4, dash = "", arrow = "", arrowStart = "" } = opts;
    return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ""}${arrow ? ` marker-end="url(#${arrow})"` : ""}${arrowStart ? ` marker-start="url(#${arrowStart})"` : ""}/>`;
  }

  function pill(x, y, w, h, label, opts = {}) {
    const {
      fill = "var(--accent-bg)",
      stroke = "var(--accent)",
      color = "var(--accent)",
      size = 9.5,
      mono = true,
    } = opts;
    return (
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>` +
      txt(x + w / 2, y + h / 2 + size * 0.35, label, { size, weight: 700, fill: color, anchor: "middle", mono })
    );
  }

  function band(x, y, w, h, title, tone) {
    const stroke = tone ? `var(--ev-${tone})` : "var(--border)";
    const fill = tone ? `var(--ev-${tone}-bg)` : "var(--bg-elev)";
    const color = tone ? `var(--ev-${tone})` : "var(--text-muted)";
    return (
      box(x, y, w, h, { fill, stroke, sw: 1, rx: 9, dash: "4 3" }) +
      txt(x + 12, y + 17, title, { size: 11, weight: 700, fill: color })
    );
  }

  const TONES = {
    a: { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", accent: "var(--ev-a)" },
    b: { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", accent: "var(--ev-b)" },
    c: { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", accent: "var(--ev-c)" },
    d: { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", accent: "var(--ev-d)" },
    r: { fill: "rgba(248, 81, 73, 0.14)", stroke: "var(--danger)", accent: "var(--danger)" },
    n: { fill: "var(--bg-panel)", stroke: "var(--border)", accent: "var(--text)" },
  };

  function nodeCard(nodeId, x, y, w, h, opts = {}) {
    const {
      tone = "n",
      title = "",
      sub1 = "",
      sub2 = "",
      tag = "",
      monoSub = false,
    } = opts;
    const t = TONES[tone] || TONES.n;
    const cx = x + w / 2;
    let inner = box(x, y, w, h, { fill: t.fill, stroke: t.stroke, sw: 1.35, rx: 8, cls: "node-box" });
    if (tag) {
      inner += `<rect x="${x + 7}" y="${y + 6}" width="${Math.min(w - 14, Math.max(44, tag.length * 6.5 + 12))}" height="15" rx="7.5" fill="var(--bg-code)" stroke="${t.stroke}" stroke-width="0.9"/>`;
      inner += txt(x + 13, y + 16.5, tag, { size: 9, weight: 700, fill: t.accent, mono: true });
    }
    const baseY = tag ? y + 34 : (sub2 ? y + 21 : sub1 ? y + 24 : y + h / 2 + 4);
    inner += txt(cx, baseY, title, { size: 11.6, weight: 700, fill: "var(--text)", anchor: "middle" });
    if (sub1) {
      inner += txt(cx, baseY + 16, sub1, { size: 9.8, fill: "var(--text-muted)", anchor: "middle", mono: monoSub });
    }
    if (sub2) {
      inner += txt(cx, baseY + 30, sub2, { size: 9.6, fill: t.accent, anchor: "middle", mono: true });
    }
    return `<g class="arch-node" data-node-id="${esc(nodeId)}" tabindex="0" role="button" aria-label="${esc(title)}">${inner}</g>`;
  }

  // =========================================================================
  // 10 Precision Blueprints
  // =========================================================================
  const BLUEPRINTS = {};

  // 1. omni-landscape
  BLUEPRINTS["omni-landscape"] = {
    title: "图 0-1 · 2026 全模态推理系统五层全景与 vLLM-Omni × SGLang-Omni 坐标蓝图",
    badge: "全景蓝图 · Ch 00",
    nodes: [
      {
        id: "v-proto",
        tag: "L0 · vLLM-Omni",
        title: "vLLM-Omni 入口与 RL/具身协议",
        meta: "OpenAI HTTP / /v1/duplex / OpenPI / VeRL-Omni",
        desc: "以 <code>AsyncOmni</code> 统一承接离线 Python、OpenAI HTTP/SSE、实验性 <code>/v1/duplex</code>、OpenPI msgpack WS 与 <b>VeRL-Omni</b> RL Rollout（Collective RPC、Diffusion LoRA 热插拔、Level-1 Sleep/Wake、原地 logprob 切换）。",
      },
      {
        id: "s-proto",
        tag: "L0 · SGLang-Omni",
        title: "SGLang-Omni 实时交互统一入口",
        meta: "/v1/realtime · Graph + Persistent Session",
        desc: "在 SPG 之上构建 <code>Graph → Persistent Session → SPG</code>，以单一 <code>/v1/realtime</code> 承载 Native（MiniCPM-o 4.5）、Turn-Based（Qwen3-Omni+VAD）与 Cascaded 三类交互，配 <code>response_id</code> 穿透取消与 3 级播放感知提交。",
      },
      {
        id: "v-ctrl",
        tag: "L1 · vLLM-Omni",
        title: "5 层配置解析 + 事件驱动 Orchestrator",
        meta: "resolve_omni_config() · PR #8675 · StagePool",
        desc: "2026-12 废除 <code>stage_args</code>，收敛为 5 层 <code>resolve_omni_config()</code>；默认事件驱动 <code>Orchestrator</code> 管理 modality-set 完成与纯文本 Shortcut；<code>StagePool</code> 水平扩容无共享 collective 的独立副本。",
      },
      {
        id: "s-ctrl",
        tag: "L1 · SGLang-Omni",
        title: "SPG 五元组 + Coordinator + 5 类 Scheduler",
        meta: "T=(G, π, r, q, μ) · 1 GiB 整流驱逐",
        desc: "由同步粒度 × 瓶颈资源 × 状态规模推导拓扑五元组；<code>Coordinator</code> 固化请求副本绑定 <code>β_a</code> 与 1 GiB 流积压整流驱逐；纯 IO 壳 <code>Stage</code> 透明驱动 5 类后台 Scheduler（含 <code>UMMController</code>）。",
      },
      {
        id: "v-exec",
        tag: "L2 · vLLM-Omni",
        title: "4 类执行引擎（MRv2 转正 + Diffusion CB/MixFusion）",
        meta: "AR / Gen / Diffusion / AR-Diffusion",
        desc: "MRv2 全面转正并移除 V1 Runner；Diffusion 支持 7 步 Tick <code>StepScheduler</code>（512² C=1→8 提 <b>1.98×</b>）与 <b>MixFusion</b> GCD 混合分辨率切块（H200 单步 <b>-13.7%</b>）；AR-Diffusion 承载世界模型长会话 KV。",
      },
      {
        id: "s-exec",
        tag: "L2 · SGLang-Omni",
        title: "FeedbackAR 融合 + Dual AR 单图 + 同卡 MPS 副本",
        meta: "S2 Pro 55.6→126 tok/s · 3 副本 1.60×–2.05×",
        desc: "<code>FeedbackARModelRunner</code> 合并 Talker+MTP 消除逐拍跨进程同步；PR #153 将 Slow+Sampling+Fast 9 步纳入单 CUDA Graph；同卡 <code>--mps on --weight-share on</code> 回收 Qwen3-TTS <b>27% GPU-busy</b> 空闲算力。",
      },
      {
        id: "v-data",
        tag: "L3 · vLLM-Omni",
        title: "7 种 OmniConnector (D2H2D) + AR→DiT Paged KV",
        meta: "SHM / Mooncake / Mori / NIXL / Yuanrong",
        desc: "<code>OmniRunnerDataPlane</code> 统一承载 4 类张量载荷，7 种后端当前均为 D2H2D（直连 D2D 在路线图）；率先工程化跨范式 <code>AR → DiT</code> Paged KV 传输直落 Scheduler 托管的 Diffusion Paged KV（HunyuanImage-3.0）。",
      },
      {
        id: "s-data",
        tag: "L3 · SGLang-Omni",
        title: "4 层放置感知零拷贝通信平面",
        meta: "LOCAL → Direct IPC → 64KiB Pooled → Mooncake P2P",
        desc: "<code>CommRouter</code> 零开关自动路由：同进程对象引用 → 同卡 Direct CUDA IPC → 同机 64 KiB 连续槽 <code>CudaIpcRelay</code>（<code>stranded_slots</code> 防 GPU UAF + 分页 KV 直传）/ <code><=16 KiB</code> 批包 → 跨机无 etcd <code>P2PHANDSHAKE</code> RDMA。",
      },
      {
        id: "v-hw",
        tag: "L4 · vLLM-Omni",
        title: "5 硬件平台 + 4 模 Sequence Parallel + 79 模型线",
        meta: "CUDA / ROCm / MUSA / Ascend / XPU",
        desc: "覆盖 6 大工作负载族 <b>79 条模型线</b>；SP 涵盖 Ulysses/UAA/Ring/USP/2D AllGather-KV，含 CUDA 零 SM Copy-Engine 与 Ascend Triton-Ascend/NPUSHMEM/非对称 HCCL 侧流重叠（最高提速 <b>4.54×</b>）。",
      },
      {
        id: "s-hw",
        tag: "L4 · SGLang-Omni",
        title: "NVIDIA H200 极致单卡密度（18/18 基准第一）",
        meta: "1×H200 默认单实例 · 9/10 TTS p95 TTFA 最低",
        desc: "以 NVIDIA CUDA + MPS/IPC 为绝对重心，单卡 H200 18 模型套件实现 <b>18/18</b> 吞吐第一（MiniCPM-o 4.5 <b>6.41×</b>、MOSS-TTS <b>3.68×</b>、Higgs Audio v3 <b>3.26×</b>）；暂未铺开国产 NPU 与大型 DiT SP。",
      },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // Column headers (zero overlap with cards)
      s += pill(118, 12, 344, 24, "vLLM-Omni（广度 · Diffusion · 多硬件 · VeRL）", { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", color: "var(--ev-b)", size: 10.2, mono: false });
      s += pill(468, 13, 30, 22, "VS", { fill: "var(--bg-elev)", stroke: "var(--border)", color: "var(--text-muted)", size: 9.5, mono: true });
      s += pill(504, 12, 440, 24, "SGLang-Omni（极致单卡密度 · SPG · 零拷贝 · 全双工）", { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 10.2, mono: false });

      // Central spine divider in clean gutter (x=483 between 466 and 500)
      s += line(483, 44, 483, 504, { stroke: "var(--border)", sw: 1.2, dash: "4 4" });

      const layers = [
        { y: 46, lbl: "L0 协议交互", tone: "c" },
        { y: 138, lbl: "L1 控制拓扑", tone: "b" },
        { y: 230, lbl: "L2 执行优化", tone: "a" },
        { y: 322, lbl: "L3 数据平面", tone: "d" },
        { y: 414, lbl: "L4 硬件并行", tone: "n" },
      ];
      layers.forEach((L) => {
        s += box(16, L.y, 92, 78, { fill: "var(--bg-elev)", stroke: "var(--border)", rx: 7 });
        s += txt(62, L.y + 36, L.lbl.split(" ")[0], { size: 12, weight: 700, fill: L.tone === "n" ? "var(--text)" : `var(--ev-${L.tone})`, anchor: "middle", mono: true });
        s += txt(62, L.y + 54, L.lbl.split(" ")[1], { size: 10.5, weight: 600, fill: "var(--text-muted)", anchor: "middle" });
      });

      // Left column (vLLM-Omni): x=118..466 (w=348)
      s += nodeCard("v-proto", 118, 46, 348, 78, { tone: "c", title: "AsyncOmni · HTTP / Duplex / OpenPI / VeRL-Omni", sub1: "统一归一化入口 · Session 分权控制 · RL Rollout", sub2: "Level-1 Sleep/Wake · LoRA 热插拔 · 原地 logprob" });
      s += nodeCard("v-ctrl", 118, 138, 348, 78, { tone: "b", title: "5 层 resolve_omni_config() · 事件驱动 Orchestrator", sub1: "PipelineConfig + DeployConfig 彻底废除 stage_args", sub2: "StagePool 独立副本 · 纯文本 Shortcut · PR #8675" });
      s += nodeCard("v-exec", 118, 230, 348, 78, { tone: "a", title: "4 类引擎（MRv2 转正）· Step CB · MixFusion", sub1: "AR / Gen / Diffusion / AR-Diffusion 世界模型", sub2: "Step CB 1.98× · MixFusion H200 -13.7% · 30.11dB" });
      s += nodeCard("v-data", 118, 322, 348, 78, { tone: "d", title: "7 种 OmniConnectorBase + AR→DiT Paged KV", sub1: "SHM / Mooncake / Mori / NIXL / Yuanrong", sub2: "当前 D2H2D (D2D 路线图) · 直落 Diffusion Paged KV" });
      s += nodeCard("v-hw", 118, 414, 348, 78, { tone: "n", title: "5 硬件 OmniPlatform · 4 模 SP · 79 条模型线", sub1: "CUDA / ROCm / MUSA / Ascend NPU / Intel XPU", sub2: "CUDA 零 SM CE · Ascend 侧流 HCCL · 最高 4.54×" });

      // Right column (SGLang-Omni): x=500..944 (w=444)
      s += nodeCard("s-proto", 500, 46, 444, 78, { tone: "c", title: "/v1/realtime · Graph → Persistent Session → SPG", sub1: "统一 Native / Turn-Based / Cascaded · 异步慢思考旁路", sub2: "response_id 穿透打断 · ForcedAligner 3 级提交 · drop-oldest" });
      s += nodeCard("s-ctrl", 500, 138, 444, 78, { tone: "b", title: "SPG 五元组 T=(G, π, r, q, μ) · Coordinator · 5 Scheduler", sub1: "同步粒度 × 瓶颈资源 × 状态规模 · 归纳证明语义等价", sub2: "Stage 纯 IO 壳 · 1 GiB 整流驱逐 · UMMController" });
      s += nodeCard("s-exec", 500, 230, 444, 78, { tone: "a", title: "FeedbackAR 融合 · Dual AR 单图 · 同卡 MPS+IPC 共享", sub1: "Slow+Sample+Fast 9 步单 CUDA Graph · DFlash/EAGLE3", sub2: "S2 Pro 55.6→126 tok/s · Qwen3-TTS 27% busy → 3 副本 1.60×" });
      s += nodeCard("s-data", 500, 322, 444, 78, { tone: "d", title: "CommRouter 4 层放置感知零拷贝数据面", sub1: "LOCAL_OBJECT → Direct IPC → 64KiB Pooled → Mooncake P2P", sub2: "stranded_slots 防 GPU UAF · <=16KiB 批包 · KV 直传" });
      s += nodeCard("s-hw", 500, 414, 444, 78, { tone: "n", title: "NVIDIA CUDA/H200 深度压榨（18/18 吞吐全胜）", sub1: "1×H200 单实例默认配置 · 9/10 TTS p95 TTFA 最低", sub2: "CosyVoice3 3 副本 2.05× · MiniCPM-o 4.5 6.41×" });

      // Vertical flow arrows on both sides
      [124, 216, 308, 400].forEach((y) => {
        s += line(292, y, 292, y + 14, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
        s += line(722, y, 722, y + 14, { stroke: "var(--ev-a)", sw: 1.5, arrow: `${id}-arr-a` });
      });

      return s + "</svg>";
    },
  };

  // 2. causal-specimen
  BLUEPRINTS["causal-specimen"] = {
    title: "图 0B-1 · 统一单请求解剖标本（Specimen A：Qwen3-Omni 流式语音 × Specimen B：HunyuanImage-3.0 跨范式生成）",
    badge: "解剖标本 · Ch 00B",
    nodes: [
      { id: "a1", tag: "Specimen A · 入口", title: "多模态预处理与编码器", meta: "AuT 650M (12.5 Hz) + SigLIP2 540M", desc: "音频 24 kHz 波形经 <b>1920:1</b> 压为 12.5 Hz 帧序列（5 s → 63 帧）；多 API Worker 下 Stage-0 切换为上游 <code>processor-only cache</code> 防跨副本 SHM 失配。" },
      { id: "a2", tag: "Specimen A · Stage 0", title: "Thinker 主干理解（30B-A3B MoE）", meta: "Paged KV + Radix / Prefix Cache", desc: "自回归输出离散文本流（直达客户端）+ 仅音视频输入位置中间层 hidden states；纯文本请求可触发 Orchestrator <b>Shortcut</b> 跳过后续两阶段（E2EL < 1 s）。" },
      { id: "a3", tag: "Specimen A · 数据面", title: "跨阶段增量传输对比", meta: "vLLM D2H2D vs SGLang CUDA IPC", desc: "vLLM-Omni Chunk 0 后每步仅发单行 <code>embed.decode</code>（O(1)），经 D2H2D SHM/RDMA；SGLang-Omni 经同卡 Direct CUDA IPC 或 64 KiB Pooled <code>CudaIpcRelay</code> 零中转直传。" },
      { id: "a4", tag: "Specimen A · Stage 1", title: "Talker + 5L MTP Code Predictor", meta: "3B-A0.3B MoE · 4→25 帧 · 41 µs 间隙", desc: "接收 <code>text_projection + hidden_projection</code> 双路锚点；首块 <code>initial_codec_chunk_frames=4</code>（或 ramp <code>[1,2,4,8,16,25]</code>），稳态 25 帧 + 25 左上下文；<code>Async Output</code> 将步间气泡由 <b>2.8 ms → 41 µs</b>。" },
      { id: "a5", tag: "Specimen A · Stage 2", title: "Code2Wav 声码器流式输出", meta: "200M ConvNet · 24 kHz PCM", desc: "批量 pad 解码并裁剪左上下文输出 24 kHz PCM；VRAM 仅占 <b>0.06</b>，可与 Talker 同卡共享（SGLang 用 priority CUDA stream）；3×GPU <code>c=1</code> TTFP 低至 <b>121 ms</b>、RTF <b>0.13</b>。" },
      { id: "b1", tag: "Specimen B · Stage 0", title: "AR Understanding / Prompt 编码", meta: "HunyuanImage-3.0 AR Stage", desc: "以自回归 LLM 完成图文理解与语义条件编码，将上下文状态写入自身 Paged KV 块表，而非退化为有损纯文本转述。" },
      { id: "b2", tag: "Specimen B · 跨范式 KV", title: "Omni KV Transfer Manager", meta: "AR Block Table → 专用 KV Key", desc: "从 AR 阶段块表直接抽取 Paged KV blocks，经 <code>OmniConnectorBase</code> 按专用 KV Key 发布，彻底打通 AR 与 Diffusion 两种异构范式。" },
      { id: "b3", tag: "Specimen B · 调度层", title: "Diffusion StepScheduler + MixFusion", meta: "7-Step Tick · [10, 1024, D] GCD", desc: "直接把跨阶段 KV 落入 Scheduler 托管的 <b>Diffusion Paged KV</b>；对 Qwen-Image 多分辨率请求按 GCD 切块（<code>chunk_size>=256, chunks<=128</code>）消除 20% 填充浪费。" },
      { id: "b4", tag: "Specimen B · 去噪主干", title: "DiT 去噪前向 + 4 模 Sequence Parallel", meta: "Ulysses / Ring / USP / AllGather-KV", desc: "高分辨率图像/视频经非侵入 <code>_sp_plan</code> 切分序列，在 CUDA 上启用零 SM Copy-Engine 重叠或在 Ascend NPU 上启用侧流 HCCL 重叠（4×H100 1536² 提速 <b>2.87×–4.54×</b>）。" },
      { id: "b5", tag: "Specimen B · 输出泵", title: "VAE 解码 + mp 两阶段异步 D2H/SHM", meta: "COMPUTE_DONE → OUTPUT_READY", desc: "独立 <code>d2h_stream</code> + <code>AsyncOutputThread</code> 在 GPU 前向完成即发 <code>COMPUTE_DONE</code> 启动下个请求，异步将 <code>>=1 MB</code> 张量写入 <code>/dev/shm</code>（768² QPS <b>+1.95%</b>）。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // Track A
      s += band(16, 16, 928, 236, "Specimen A · Qwen3-Omni 全模态语音流式请求（Audio/Video In → Text + 24 kHz PCM Stream Out）", "a");
      s += nodeCard("a1", 30, 52, 158, 96, { tone: "n", tag: "INPUT", title: "AuT + SigLIP2", sub1: "24kHz → 12.5Hz", sub2: "1920:1 · 63 帧/5s" });
      s += nodeCard("a2", 214, 52, 166, 96, { tone: "b", tag: "STAGE 0", title: "Thinker 30B-A3B", sub1: "MoE · Prefix Cache", sub2: "文本流 + 音视频 Hidden" });
      s += nodeCard("a3", 406, 52, 152, 96, { tone: "d", tag: "DATA PLANE", title: "增量张量交接", sub1: "O(1) embed.decode", sub2: "D2H2D / CUDA IPC" });
      s += nodeCard("a4", 584, 52, 174, 96, { tone: "c", tag: "STAGE 1", title: "Talker + 5L MTP", sub1: "3B-A0.3B · RVQ 码本", sub2: "4→25 帧 · 41 µs 间隙" });
      s += nodeCard("a5", 784, 52, 146, 96, { tone: "a", tag: "STAGE 2", title: "Code2Wav 200M", sub1: "Causal ConvNet", sub2: "TTFP 121ms · RTF 0.13" });

      [[188, 214], [380, 406], [558, 584], [758, 784]].forEach(([x1, x2]) => {
        s += line(x1, 100, x2, 100, { stroke: "var(--ev-a)", sw: 1.6, arrow: `${id}-arr-a` });
      });

      // Specimen A latency/shortcut strip
      s += box(30, 168, 900, 68, { fill: "var(--bg-panel)", stroke: "var(--border-soft)", rx: 7 });
      s += pill(44, 179, 106, 20, "纯文本 Shortcut", { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", color: "var(--ev-b)", size: 9.5, mono: false });
      s += txt(162, 193, "仅需文本时 Thinker 直出客户端，绕过 Stage 1/2（零槽位与连接器开销，Table 4 E2EL < 1 s）", { size: 10.6, fill: "var(--text-muted)" });
      s += pill(44, 206, 106, 20, "流式异步叠加", { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 9.5, mono: false });
      s += txt(162, 220, "Async Chunk + Async Output 消除全量屏障与 2.8 ms 同步气泡；c=64 TTFP 5884 → 631 ms (-89.3%)，吞吐 5.42×", { size: 10.6, fill: "var(--text-muted)" });

      // Track B
      s += band(16, 268, 928, 236, "Specimen B · HunyuanImage-3.0 / Qwen-Image 跨范式 AR → DiT 图像生成请求", "b");
      s += nodeCard("b1", 30, 304, 158, 96, { tone: "b", tag: "AR STAGE", title: "AR Prompt 理解", sub1: "HunyuanImage-3.0", sub2: "写入 AR Block Table" });
      s += nodeCard("b2", 214, 304, 166, 96, { tone: "d", tag: "KV TRANSFER", title: "Omni KV Manager", sub1: "按块表提取 Paged KV", sub2: "专用 KV Key 发布" });
      s += nodeCard("b3", 406, 304, 164, 96, { tone: "c", tag: "SCHEDULER", title: "StepCB / MixFusion", sub1: "Diffusion Paged KV", sub2: "GCD [10,1024,D] -20%" });
      s += nodeCard("b4", 596, 304, 162, 96, { tone: "a", tag: "DIT + SP", title: "DiT 去噪 × 4 模 SP", sub1: "Ulysses / Ring / USP", sub2: "CE 0-SM / HCCL 侧流" });
      s += nodeCard("b5", 784, 304, 146, 96, { tone: "n", tag: "ASYNC D2H", title: "VAE + Async Pump", sub1: "d2h_stream / SHM", sub2: "768² QPS +1.95%" });

      [[188, 214], [380, 406], [570, 596], [758, 784]].forEach(([x1, x2]) => {
        s += line(x1, 352, x2, 352, { stroke: "var(--ev-b)", sw: 1.6, arrow: `${id}-arr-b` });
      });

      s += box(30, 420, 900, 68, { fill: "var(--bg-panel)", stroke: "var(--border-soft)", rx: 7 });
      s += pill(44, 431, 106, 20, "不变量边界", { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", color: "var(--ev-c)", size: 9.5, mono: false });
      s += txt(162, 445, "DiffusionSchedulerOutput 为策略层与执行层唯一契约；StepRequestState 严禁挂共享 Pipeline 防跨请求污染", { size: 10.6, fill: "var(--text-muted)" });
      s += pill(44, 458, 106, 20, "互斥与取舍", { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", color: "var(--ev-d)", size: 9.5, mono: false });
      s += txt(162, 472, "延迟优先选 SP + Cache-DiT（4×H100 1536² 4.54×）；吞吐优先选 Step CB (1.98×) / MixFusion（当前与 SP/Paged KV 互斥）", { size: 10.6, fill: "var(--text-muted)" });

      return s + "</svg>";
    },
  };

  // 3. codec-dual-ar
  BLUEPRINTS["codec-dual-ar"] = {
    title: "图 01-1 · VQ/RVQ 1920:1 压缩 + Fish Audio S2 Pro（Dual AR）vs Qwen3-Omni（Thinker-Talker）解剖",
    badge: "模型机理 · Ch 01",
    nodes: [
      { id: "pcm", tag: "RVQ · 时域压缩", title: "24 kHz PCM → 12.5 Hz 帧网格（1920:1）", meta: "80 ms/帧 · 5 s = 120,000 → 63 帧", desc: "EnCodec 类语音编解码器以 1920:1 压缩率把连续波形离散为 12.5 Hz 帧序列；第 0 层 RVQ 承载语义与主韵律，残差层 1..D-1 逐级补全音色、气息与声学细节。" },
      { id: "inflate", tag: "RVQ · 瓶颈来源", title: "3.6× 音文 Token 膨胀 → 合成主导延迟", meta: "音频 545.4 vs 文本 150.9 tok (Qwen2.5-Omni)", desc: "2026-02 原始论文视频基准实测：音频 token 均值约为文本的 <b>3.6×</b>，直接导致 Talker 阶段占据端到端延迟的 <b>>70%–80%</b>，倒逼系统优先优化合成阶段与异步分块。" },
      { id: "s2-slow", tag: "Dual AR · Slow AR", title: "Fish Audio S2 Pro — Slow AR (Qwen3-4B)", meta: "36L Dense · d=2560 · Paged KV + RadixAttention", desc: "纯 TTS（~5B）架构主干：沿时间轴每帧前向 1 步，输出 Layer 0 semantic token 与 hidden state；完整复用 SGLang Continuous Batching、Paged KV 与 RadixAttention。" },
      { id: "s2-fast", tag: "Dual AR · Fast AR", title: "FishQwen3AudioDecoder（帧内 9 步串行嵌套）", meta: "4L ~400M · Static KV 恒长 11 · 每帧 .zero_()", desc: "以 <code>[hidden_proj, semantic_emb]</code> 2 位置为前缀，沿 codebook 深度固定自回归 9 步（总长恒为 <b>11</b>），与 Slow AR 共用单 decode 循环；MCF 将 11 向量逐元素相加送入 t+1 步，后接 EVA-GAN（~48 ms/帧）。" },
      { id: "s2-graph", tag: "Dual AR · PR #153", title: "统一单 CUDA Graph（Slow + Sampling + Fast）", meta: "55.6 → 88 (1.58×) → 126 tok/s (2.27×)", desc: "Deferred Graph Capture + Pre-allocated Persistent Buffers + Greedy <code>argmax</code> 消除图外 9 步 eager 开销与 Host-Device 同步；S2 Pro Speech Codec Backbone 稳态吞吐跃升至 <b>126 tok/s</b>（不含 Vocoder）。" },
      { id: "q-think", tag: "Thinker-Talker · S0", title: "Qwen3-Omni Thinker（全模态理解主干）", meta: "30B-A3B MoE · d=2048 · Paged + RadixCache", desc: "消费连续编码表示（AuT 650M + SigLIP2 540M），自回归吐文本；源码口径提示：维护者指南内存在 28L vs 48L（取 L24 hidden）与 16 vs 8 RVQ 口径差异，部署以目标 <code>config.json</code> 为准。" },
      { id: "q-bridge", tag: "双路锚点投影", title: "ResizeMLP 双路信息流（text + hidden）", meta: "text_projection + hidden_projection", desc: "只传文本丢副语言韵律，只传连续 hidden 易致字音偏移；因此以离散 text token 作语义锚点，同时仅在音视频输入位注入 Thinker 中间层 hidden states，兼顾稳定与外部 RAG/安全审核。" },
      { id: "q-talk", tag: "Thinker-Talker · S1/2", title: "Talker + 5L MTP + Code2Wav（独立异步循环）", meta: "3B-A0.3B · 独立 Paged KV · 200M ConvNet", desc: "Talker 为带独立 Paged KV 与批调度的完整服务实体（连续投影输入无法直接用 token-ID RadixCache）；5L MTP（~80M）用 Static KV 补全残差码本；Code2Wav（200M）与 LLM 算力/访存互补可同卡 MPS。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // Top RVQ band
      s += band(16, 14, 928, 128, "第一性原理 · VQ / RVQ 1920:1 帧率压缩与语义-声学层间不对称性", "d");
      s += nodeCard("pcm", 30, 44, 466, 84, { tone: "d", tag: "1920:1 COMPRESSION", title: "24 kHz 连续波形 (5 s = 120,000 点) → 12.5 Hz (63 帧 × RVQ)", sub1: "Layer 0：核心语义与韵律锚点（重上下文） | Layers 1..D-1：音色/气息残差（重局部）", sub2: "催生「大主干 AR 管时间轴 + 小网络帧内补码本」两类核心模型架构" });
      s += line(496, 86, 524, 86, { stroke: "var(--ev-d)", sw: 1.6, arrow: `${id}-arr-d` });
      s += nodeCard("inflate", 528, 44, 402, 84, { tone: "r", tag: "SYSTEM BOTTLENECK", title: "音频 Token 相对文本膨胀 ~3.6× → 合成主导尾延迟", sub1: "Qwen2.5-Omni 视频实测：音频均值 545.4 vs 文本 150.9 tok", sub2: "Talker 占总延迟 >70%–80% → 必须差异化调度、异步分块与局部扩容" });

      // Bottom Left: Dual AR
      s += band(16, 158, 456, 346, "范式 A · Fish Audio S2 Pro（Dual AR · 单循环串行嵌套 · ~5B 纯 TTS）", "a");
      s += nodeCard("s2-slow", 32, 190, 424, 76, { tone: "b", tag: "SLOW AR", title: "S2ProSGLangTextModel (Qwen3-4B 36L, d=2560)", sub1: "每帧 1 步输出 Layer 0 semantic token + hidden state", sub2: "Paged KV + Continuous Batching + RadixAttention" });
      s += line(244, 266, 244, 290, { stroke: "var(--ev-a)", sw: 1.5, arrow: `${id}-arr-a` });
      s += txt(256, 282, "[hidden_proj, semantic_emb] 前缀长 2", { size: 9.8, fill: "var(--ev-a)", mono: true });
      s += nodeCard("s2-fast", 32, 292, 424, 86, { tone: "a", tag: "FAST AR (嵌套)", title: "FishQwen3AudioDecoder (4L ~400M) + MCF + EVA-GAN", sub1: "沿 codebook 深度固定自回归 9 步 → 11 向量逐元素相加", sub2: "Static KV 恒长 11 (每帧 .zero_()) · EVA-GAN ~48ms/帧" });
      s += line(244, 378, 244, 402, { stroke: "var(--ev-a)", sw: 1.5, arrow: `${id}-arr-a` });
      s += nodeCard("s2-graph", 32, 404, 424, 84, { tone: "c", tag: "PR #153 单图优化", title: "统一单 CUDA Graph（Slow + Greedy + Fast 9 步）", sub1: "Deferred Capture + 固定地址 Persistent Buffers + 零 H2D 同步", sub2: "Backbone 稳态吞吐：55.6 → 88 (1.58×) → 126 tok/s (2.27×)" });

      // Bottom Right: Thinker-Talker
      s += band(488, 158, 456, 346, "范式 B · Qwen3-Omni（Thinker-Talker · 双循环异步流水 · 全模态）", "b");
      s += nodeCard("q-think", 504, 190, 424, 76, { tone: "b", tag: "STAGE 0 · THINKER", title: "Thinker (30B-A3B MoE, d=2048) + AuT/SigLIP2", sub1: "全模态理解输出流式文本 + 音视频位中间层 Hidden", sub2: "Paged KV + RadixCache（注意 28L/48L、8/16 RVQ 口径）" });
      s += line(716, 266, 716, 290, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      s += nodeCard("q-bridge", 504, 292, 424, 74, { tone: "d", tag: "DUAL PROJECTION", title: "双路 ResizeMLP：text_projection + hidden_projection", sub1: "离散文本 token 防字音漂移 · 连续 hidden 保韵律情感", sub2: "Decode 经 trailing_text_hidden + 码本嵌入逐元素相加" });
      s += line(716, 366, 716, 390, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      s += nodeCard("q-talk", 504, 392, 424, 96, { tone: "c", tag: "STAGE 1+2 · 异步", title: "Talker (3B-A0.3B) + 5L MTP (~80M) → Code2Wav (200M)", sub1: "独立 Paged KV (难用 token-ID Radix) + 帧内 Static KV", sub2: "设计铁律：4 项能力可统一 · 2 条底层边界必须差异化" });

      return s + "</svg>";
    },
  };

  // 4. vllm-runtime-5layer
  BLUEPRINTS["vllm-runtime-5layer"] = {
    title: "图 02-1 · vLLM-Omni 5 层 resolve_omni_config() + 事件驱动 Orchestrator + 4 类引擎架构图",
    badge: "vLLM 运行时 · Ch 02",
    nodes: [
      { id: "c1", tag: "Config L1", title: "Authoring Inputs（PipelineConfig + DeployConfig）", meta: "彻底废除历史 stage_args YAML", desc: "<code>PipelineConfig</code> 是唯一拓扑真相源（逻辑 Stage、执行类型、有向依赖边）；<code>DeployConfig</code> 仅做部署期覆盖（设备放置、<code>num_replicas</code>、Connector、采样默认值），严禁篡改模型图。" },
      { id: "c2", tag: "Config L2", title: "Resolution Boundary（resolve_omni_config）", meta: "StageConfigFactory + VllmOmniConfig", desc: "合并 CLI/Python 覆盖（per-stage 覆盖优先于全局值），产出强类型配置树：<code>VllmOmniARStageConfig</code>、<code>VllmOmniGenerationStageConfig</code>、<code>VllmOmniDiffusionStageConfig</code>。" },
      { id: "c3", tag: "Config L3", title: "Startup Hand-off（OmniConfigResolution）", meta: "不可变交接信封", desc: "确保 <code>pipeline_config</code> 与类型化 <code>stage_configs</code> 的拓扑严格一致，作为控制面与启动器的单一不可变契约。" },
      { id: "c4", tag: "Config L4", title: "Runtime Launch Planning（StageRuntime）", meta: "ReplicaInitPlan · 设备锁 · 失败回滚", desc: "将逻辑配置展开为运行时私有 <code>ReplicaInitPlan</code>，集中处理 GPU/NPU 设备锁、环境变量叠加与部分副本启动失败时的统一回滚。" },
      { id: "c5", tag: "Config L5", title: "Engine Materialization（进程内本地物化）", meta: "VllmConfig / OmniDiffusionConfig", desc: "只在拥有该引擎的物理进程内本地物化底层配置对象，保证控制面跨进程配置传递 100% transport-safe。" },
      { id: "entry", tag: "Entrypoints", title: "AsyncOmni 与多协议入口层", meta: "Offline / HTTP / Duplex / OpenPI", desc: "执行参数单次归一化、输出解复用、<code>pause/resume</code> 与 <code>sleep/wake</code>；多 API Worker (<code>--api-server-count > 1</code>) 在多 Stage-0 副本时自动切上游 <code>processor-only cache</code>。" },
      { id: "orch", tag: "Control Plane", title: "默认事件驱动 Orchestrator（PR #8675）", meta: "ORCH-INV-001/002/100", desc: "垄断跨 Stage 路由与请求状态机（<code>VLLM_OMNI_EVENT_DRIVEN_ORCH=0</code> 可回退 1 ms 轮询）；维护 <code>final-output stage set</code> 模态集合完成、纯文本 Shortcut、<code>_prewarm_async_chunk_stages</code> 与 <code>asyncio.shield</code> 取消。" },
      { id: "sess", tag: "Session Layer", title: "Session-Oriented Control + VeRL-Omni RL", meta: "Engine KV vs Typed Session-State", desc: "支持 Full-Duplex（<code>open/update/signal/close</code>）与 Video/OpenPI（<code>start/interaction/stop</code>）；以 Epoch/Turn Fences 隔离旧轮次；面向 RL 暴露 Collective RPC、LoRA 热插拔与原地 logprob 重初始化。" },
      { id: "eng-ar", tag: "Engine 1 & 2", title: "AR Worker & Generation Worker（MRv2 转正）", meta: "历史 V1 Runner 已移除", desc: "MRv2 将状态常驻设备端，支持 FULL CUDA Graph、<code>OmniAsyncOutput</code> + <code>NativeOutputWorker</code> 异步 D2H、<code>WAITING_FOR_CHUNK</code> 与 <code>reserved_blocks</code> 预留；Generation Worker 专职声码器等非自回归张量重建。" },
      { id: "eng-diff", tag: "Engine 3 & 4", title: "Diffusion Engine & AR–Diffusion Backend", meta: "Diffusion Paged KV · DreamZero", desc: "Diffusion 引擎支持 Request/Step CB、MixFusion、4 模 SP 与 Scheduler 托管的 Diffusion Paged KV；AR–Diffusion 在单实例内建 runner-local <code>vLLM block manager</code> 跨分块持久化长时世界模型会话 KV。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // 5-Layer config band
      s += band(16, 14, 928, 114, "5 层单向强类型配置解析流水线（2026-12 最新基线 · 彻底废除 stage_args）", "b");
      const cfgs = [
        ["c1", 28, "L1 Authoring", "Pipeline + Deploy", "拓扑与部署解耦"],
        ["c2", 214, "L2 Resolution", "resolve_omni_config", "强类型配置树"],
        ["c3", 400, "L3 Hand-off", "OmniConfigResolution", "不可变拓扑信封"],
        ["c4", 586, "L4 Launch Plan", "StageRuntime", "ReplicaInitPlan"],
        ["c5", 772, "L5 Materialize", "进程内本地物化", "Vllm/DiffConfig"],
      ];
      cfgs.forEach(([nid, x, tag, title, sub], idx) => {
        s += nodeCard(nid, x, 44, 160, 72, { tone: idx === 1 ? "b" : "n", tag, title, sub1: sub, monoSub: idx === 1 || idx === 3 });
        if (idx < 4) s += line(x + 160, 80, x + 186, 80, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      });

      // Middle Control Plane
      s += band(16, 144, 928, 174, "控制面 Control Plane（严格不变量 ORCH-INV-001/002/100 · 绝不触碰 Stage 内 token 调度与大张量字节）", "c");
      s += nodeCard("entry", 30, 176, 232, 126, { tone: "n", tag: "ENTRYPOINTS", title: "AsyncOmni 统一入口", sub1: "HTTP / Duplex / OpenPI WS", sub2: "Stage-0 processor-only cache" });
      s += nodeCard("orch", 290, 176, 372, 126, { tone: "c", tag: "PR #8675 DEFAULT", title: "AsyncOmniEngine + 事件驱动 Orchestrator", sub1: "modality-set completion · 纯文本 Shortcut · prewarm", sub2: "asyncio.shield 有界取消 · EngineDeadError 单副本驱逐" });
      s += nodeCard("sess", 690, 176, 240, 126, { tone: "d", tag: "SESSION + RL", title: "Session 控制 & VeRL-Omni", sub1: "Engine KV vs Typed Session-State", sub2: "Epoch/Turn Fences · Level-1 Sleep" });

      s += line(262, 239, 290, 239, { stroke: "var(--ev-c)", sw: 1.6, arrow: `${id}-arr-c` });
      s += line(662, 239, 690, 239, { stroke: "var(--ev-d)", sw: 1.5, dash: "4 3", arrow: `${id}-arr-d`, arrowStart: `${id}-arr-d` });
      s += path(`M 480 128 V 176`, { stroke: "var(--ev-b)", sw: 1.4, dash: "4 3", arrow: `${id}-arr-b` });

      // Bottom Execution Plane
      s += band(16, 334, 928, 170, "执行面 Execution Plane（4 类异构执行引擎 · MRv2 全面转正且 V1 Runner 已移除）", "a");
      s += nodeCard("eng-ar", 30, 368, 438, 120, { tone: "a", tag: "ENGINE 1 & 2 · MRv2", title: "Autoregressive Worker & Generation Worker", sub1: "OmniARScheduler / OmniGenerationScheduler · WAITING_FOR_CHUNK", sub2: "FULL CUDA Graph · OmniAsyncOutput + NativeOutputWorker · reserved_blocks" });
      s += nodeCard("eng-diff", 492, 368, 438, 120, { tone: "b", tag: "ENGINE 3 & 4 · DIT / WORLD", title: "Diffusion Engine & AR–Diffusion Backend", sub1: "Request/StepScheduler · MixFusion · 4 模 SP · Diffusion Paged KV", sub2: "AR-Diffusion 单实例 runner-local vLLM Block Manager (DreamZero-DROID)" });

      s += path(`M 410 302 V 334 L 249 334 V 368`, { stroke: "var(--ev-a)", sw: 1.6, arrow: `${id}-arr-a` });
      s += path(`M 540 302 V 334 L 711 334 V 368`, { stroke: "var(--ev-b)", sw: 1.6, arrow: `${id}-arr-b` });

      return s + "</svg>";
    },
  };

  // 5. vllm-pool-ar2dit-kv
  BLUEPRINTS["vllm-pool-ar2dit-kv"] = {
    title: "图 03-1 · StagePool 副本池 + 7 种 OmniConnector D2H2D + 跨范式 AR → DiT Paged KV 传输",
    badge: "副本与数据面 · Ch 03",
    nodes: [
      { id: "router", tag: "StagePool 路由", title: "亲和优先路由 + Omni DP Coordinator", meta: "Session → Request → Inherited → LB", desc: "严格执行 <code>Session Sticky → Request Binding (_affinity) → Inherited (CFG) → LoadBalancer</code>；分布式由 <code>OmniCoordClientForHub</code> 拉取 <code>UP</code> 副本，支持 Random / RoundRobin / LeastQueueLength。" },
      { id: "replicas", tag: "独立副本世界", title: "无共享集合通信的 EngineCore 副本池", meta: "TP/DP/PP/EP 封闭于单副本内", desc: "副本间绝无共享 collective world，Ray 退居单副本内进程启动器；单副本失活（<code>EngineDeadError</code>）由 <code>StagePool.evict_replica</code> 局部摘除，不影响存活副本；语音共置支持 <code>_code2wav_secondary_limit</code> 与 <code>blake2b</code> 音频亲和。" },
      { id: "ar2dit", tag: "跨范式突破", title: "Omni KV Transfer Manager（AR → DiT Paged KV）", meta: "HunyuanImage-3.0 · 兼容 Omni PD 分离", desc: "直接从 AR 块表提取 KV blocks 并以专用 KV key 发布，Diffusion 端拉取后直落 Scheduler 托管的 <b>Diffusion Paged KV</b>（零连续内存转储）；同时支持 Omni PD 分离保留多模态伴随张量。" },
      { id: "dataplane", tag: "D2H2D 数据面", title: "OmniRunnerDataPlane（4 类强类型载荷）", meta: "key: external_req_id_stage_id_chunk_id", desc: "恪守 <code>CONNECTOR-INV-001~003</code>（只传输、不路由、语义无关），暴露 <code>put/get/cleanup/health</code> 四原语，承载 Hidden States、Codec Codes、Paged KV 与 DiT/VAE Latents。当前全线 D2H2D，直连 D2D 在路线图。" },
      { id: "c-shm", tag: "单节点默认", title: "SharedMemoryConnector", meta: "零配置 · /dev/shm 句柄", desc: "单机默认回退连接器，通过控制面 metadata 传递 SHM 句柄；2026-02 实测 Qwen2.5-Omni 传输开销仅 <b>5.49 ms</b>（Thinker→Talker）/ <b>0.53 ms</b>（Talker→Vocoder）。" },
      { id: "c-mc", tag: "多节点高速", title: "Mooncake Store & TransferEngine", meta: "TCP 对象存储 / 最快 RDMA 直传", desc: "<code>MooncakeStoreConnector</code> 走 TCP + Master/Metadata；<code>MooncakeTransferEngineConnector</code> 基于受管内存池提供文档标注最快的跨节点 RDMA/TCP 路径。" },
      { id: "c-mori", tag: "多节点 RDMA", title: "MoriTransferEngineConnector", meta: "Mori IOEngine RDMA", desc: "基于 Mori IOEngine 的跨节点 RDMA 直传后端，与 Mooncake TE 共同覆盖高性能 RDMA 集群拓扑。" },
      { id: "c-nixl", tag: "多节点 / XPU", title: "NixlConnector（UCX READ）", meta: "唯一覆盖 Intel XPU 的多节点后端", desc: "基于 UCX 的 NIXL <code>READ</code> 语义，既服务 NVIDIA GPU 集群，也是当前唯一支撑 <b>Intel XPU</b> 跨阶段多节点传输的连接器。" },
      { id: "c-yr", tag: "Ascend NPU", title: "Yuanrong Store & TransferEngine", meta: "Datasystem+etcd / NPU IPv4 P2P", desc: "<code>YuanrongConnector</code> 依托 Datasystem + etcd；<code>YuanrongTransferEngineConnector</code> 直连 NPU IPv4 并配置 <code>memory_pool_device: \"npu\"</code> 服务昇腾集群。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 515, this.title);
      // Top Left: StagePool
      s += band(16, 14, 456, 236, "StagePool 副本池与亲和优先负载均衡（STAGE-INV-100）", "b");
      s += nodeCard("router", 30, 44, 428, 76, { tone: "b", tag: "AFFINITY → LB", title: "Session Sticky → _affinity → Inherited → LB", sub1: "OmniCoordClientForHub (UP 副本) · Random / RR / LeastQueue", sub2: "本地语音共置：_code2wav_secondary_limit + blake2b 缓存亲和" });
      s += line(120, 120, 120, 144, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      s += line(244, 120, 244, 144, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      s += line(368, 120, 368, 144, { stroke: "var(--ev-b)", sw: 1.5, arrow: `${id}-arr-b` });
      s += nodeCard("replicas", 30, 146, 428, 90, { tone: "a", tag: "NO SHARED COLLECTIVE", title: "Replica 0  |  Replica 1  |  Replica k（独立 EngineCore）", sub1: "TP / DP / PP / EP 全封装于副本内部 · Ray 仅作正交启动器", sub2: "EngineDeadError → StagePool.evict_replica 单副本故障隔离" });

      // Top Right: AR->DiT KV
      s += band(488, 14, 456, 236, "跨范式 AR → DiT Paged KV 与 Omni PD 分离专有路径", "c");
      s += nodeCard("ar2dit", 502, 44, 428, 192, { tone: "c", tag: "CROSS-PARADIGM KV", title: "AR Block Table → Omni KV Manager → Diffusion Paged KV", sub1: "① 提取已完成 AR 块表按专用 KV Key 发布（无需连续内存转储）", sub2: "② 落入 Diffusion Scheduler 预留 Paged Blocks (HunyuanImage-3.0)" });
      // Mini sub-diagram cleanly centered inside ar2dit lower half
      s += pill(522, 146, 114, 24, "AR Paged Blocks", { fill: "var(--bg-code)", stroke: "var(--ev-b)", color: "var(--ev-b)", size: 9.5 });
      s += line(636, 158, 666, 158, { stroke: "var(--ev-c)", sw: 1.6, arrow: `${id}-arr-c` });
      s += pill(668, 146, 108, 24, "KV专用Key直传", { fill: "var(--bg-code)", stroke: "var(--ev-c)", color: "var(--ev-c)", size: 9.5, mono: false });
      s += line(776, 158, 804, 158, { stroke: "var(--ev-a)", sw: 1.6, arrow: `${id}-arr-a` });
      s += pill(806, 146, 110, 24, "DiT Paged KV", { fill: "var(--bg-code)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 9.5 });
      s += txt(716, 200, "同支持 Omni PD 分离：跨交接保留多模态伴随张量，不退化为纯文本", { size: 9.8, fill: "var(--text-muted)", anchor: "middle" });

      // Connectors down to DataPlane
      s += line(244, 250, 244, 274, { stroke: "var(--ev-d)", sw: 1.5, arrow: `${id}-arr-d` });
      s += line(716, 250, 716, 274, { stroke: "var(--ev-d)", sw: 1.5, arrow: `${id}-arr-d` });

      // Bottom Band: 7 Connectors
      s += band(16, 272, 928, 228, "OmniRunnerDataPlane + 7 种 OmniConnectorBase 后端（CONNECTOR-INV-001~003 · 当前 D2H2D）", "d");
      s += nodeCard("dataplane", 30, 300, 900, 62, { tone: "d", title: "OmniRunnerDataPlane · put / get / cleanup / health · key={req}_{stage}_{chunk}", sub1: "4 类强类型载荷：Hidden States | Codec Codes (left-ctx+finished) | Paged KV Blocks | DiT/VAE Latents（直连 D2D 在路线图）" });

      // 5 grouped cards covering all 7 backends cleanly
      s += nodeCard("c-shm", 30, 376, 170, 110, { tone: "n", tag: "1 · 单节点", title: "SharedMemory", sub1: "零配置默认回退", sub2: "5.49 / 0.53 ms" });
      s += nodeCard("c-mc", 212, 376, 174, 110, { tone: "b", tag: "2-3 · MOONCAKE", title: "Store + TE", sub1: "TCP / RDMA 内存池", sub2: "最快跨节点路径" });
      s += nodeCard("c-mori", 398, 376, 164, 110, { tone: "n", tag: "4 · MORI", title: "Mori TE", sub1: "Mori IOEngine", sub2: "多节点 RDMA" });
      s += nodeCard("c-nixl", 574, 376, 170, 110, { tone: "a", tag: "5 · NIXL", title: "NixlConnector", sub1: "UCX READ 协议", sub2: "唯一覆盖 Intel XPU" });
      s += nodeCard("c-yr", 756, 376, 174, 110, { tone: "c", tag: "6-7 · YUANRONG", title: "Store + TE", sub1: "Datasystem / P2P", sub2: "Ascend NPU 专用" });

      return s + "</svg>";
    },
  };

  // 6. qwen3-omni-6stack
  BLUEPRINTS["qwen3-omni-6stack"] = {
    title: "图 04-1 · Qwen3-Omni 三阶段异步分块流水线与 6 层优化递进阶梯（3×GPU · Seed-TTS EN · c=64）",
    badge: "六层优化 · Ch 04",
    nodes: [
      { id: "st0", tag: "Stage 0 · Thinker", title: "Thinker (30B-A3B MoE · GPU 0)", meta: "enable_prefix_caching · 外层 CUDAGraphWrapper", desc: "唯一开启 <code>enable_prefix_caching</code> 的阶段（复用 KV 与 hidden rows）；Chunk 0 后每步仅发送单行 <code>embed.decode</code>（O(1)）；CUDA 上启 <code>+rotary_embedding</code> 防 MRoPE 垂直融合致音频失真。" },
      { id: "st1", tag: "Stage 1 · Talker", title: "Talker (3B-A0.3B) + 5L MTP Code Predictor", meta: "recompute_preemption=fail · reserved_blocks", desc: "外层 <code>CUDAGraphWrapper</code> + 内层 5L Predictor 走 <code>torch.compile(dynamic=False, epilogue_fusion=False)</code>；因残差层不可由 layer-0 token 重建，靠 <code>reserved_blocks</code> 防抢占崩溃。" },
      { id: "st2", tag: "Stage 2 · Code2Wav", title: "Code2Wav (200M ConvNet · VRAM 0.06)", meta: "CUDAGraphDecoderWrapper · precompute_snake_caches()", desc: "按 Connector 块参数枚举 <code>(batch, num_quantizers, frames)</code> 形状桶并预计算 SnakeBeta 缓存；ROCm 强制 <code>enforce_eager=True</code> 避 MIOpen <code>conv_transpose1d</code> 录图缺陷。" },
      { id: "l1", tag: "Layer 1 · Baseline", title: "Stage Decomposition & Per-Stage Batching", meta: "c=64: 2.16 req/s · TTFP 5884 ms · RTF 1.15", desc: "三阶段独立配置 <code>max_num_seqs=64</code> 与各自批策略，但全量屏障同步与 CPU dispatch 税导致 <code>c=64</code> 下 RTF 1.15（慢于实时）。" },
      { id: "l2", tag: "Layer 2 · CUDA Graph", title: "差异化 CUDA Graph（PR #523/#669/#2376）", meta: "c=64: 8.60 req/s (+299%) · TTFP 2790 ms · RTF 0.59", desc: "单步吞吐跃升最大的一层：吞吐暴涨 <b>+299%</b>，TTFP 降 53%，RTF 首次快于实时（0.59）。" },
      { id: "l3", tag: "Layer 3 · Async Chunk", title: "Async Chunk 跨阶段异步分块（PR #727/#951/#1656）", meta: "c=64: 9.30 req/s · TTFP 655 ms (-77%) · RTF 0.63", desc: "<code>_prewarm_async_chunk_stages</code> 提交全零占位入 <code>WAITING_FOR_CHUNK</code>；首块 4 帧（ramp <code>[1,2,4,8,16,25]</code>）/稳态 25+左上下文 25；单步 TTFP 降幅最大（<b>-77%</b>，c=1 达 129 ms）。" },
      { id: "l4", tag: "Layer 4 · Async Output", title: "Async Output 非阻塞物化（PR #4476）", meta: "c=64: 11.3 req/s (+22%) · TTFP 631 ms · RTF 0.47", desc: "<code>OmniAsyncOutput</code> + <code>NativeOutputWorker</code> 环形槽异步 D2H，将 Talker 步间 GPU 气泡从 <b>~2.8 ms 压至 ~41 µs（~68×）</b>，RTF 暴降 25%。" },
      { id: "l5", tag: "Layer 5 · Replicas", title: "2× Talker / Code2Wav 局部扩容（PR #2396/#3855）", meta: "c=64: 11.7 req/s (5.42×) · c=32: 6.77 req/s (6.21×)", desc: "保持 GPU 0 单 Thinker，GPU 1/2 扩双 Talker+Code2Wav。但 Table 7 警示：3×H100 在固定长 2500/900 负载 C=32 时 RTF 反升至 <b>0.732</b>（瓶颈回迁至单卡 Thinker）。" },
      { id: "l6", tag: "Layer 6 · Hot-Path", title: "六项热路径 O(L)→O(1) 清理（PR #3007/#3164/#3878）", meta: "长上下文 E2EL 21.28→7.37 s (-65.4% / 2.89×)", desc: "单行 <code>embed.decode</code>、单卡 <code>uni</code> 去 IPC、消除重复 <code>torch.cat</code>、重写 Code Predictor 弃 HF <code>generate()</code>、常驻 GPU 缓冲跳过 MRoPE、RMSNorm/RoPE <code>fp32</code> 护栏（RTF 0.71→0.28）。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // Top Pipeline Band
      s += band(16, 14, 928, 166, "Qwen3-Omni 三阶段异步分块流水线（_prewarm_async_chunk_stages → WAITING_FOR_CHUNK）", "a");
      s += nodeCard("st0", 30, 46, 266, 118, { tone: "b", tag: "STAGE 0 · GPU 0", title: "Thinker (30B-A3B MoE)", sub1: "Prefix Cache · 外层 CUDAGraphWrapper", sub2: "O(1) embed.decode · +rotary_embedding" });
      s += nodeCard("st1", 346, 46, 286, 118, { tone: "c", tag: "STAGE 1 · GPU 1/2", title: "Talker (3B-A0.3B) + 5L MTP", sub1: "Predictor torch.compile(epilogue=False)", sub2: "reserved_blocks · 气泡 2.8ms → 41µs" });
      s += nodeCard("st2", 682, 46, 248, 118, { tone: "a", tag: "STAGE 2 · GPU 1/2", title: "Code2Wav (200M ConvNet)", sub1: "CUDAGraphDecoderWrapper 形状桶", sub2: "VRAM 0.06 · 2× 副本水平扩展" });

      s += line(296, 105, 346, 105, { stroke: "var(--ev-b)", sw: 1.8, arrow: `${id}-arr-b` });
      s += txt(321, 95, "1 tok", { size: 9.5, weight: 700, fill: "var(--ev-b)", anchor: "middle", mono: true });
      s += line(632, 105, 682, 105, { stroke: "var(--ev-c)", sw: 1.8, arrow: `${id}-arr-c` });
      s += txt(657, 95, "4→25f", { size: 9.5, weight: 700, fill: "var(--ev-c)", anchor: "middle", mono: true });
      s += txt(657, 121, "+25ctx", { size: 9, fill: "var(--text-muted)", anchor: "middle", mono: true });

      // Bottom 6-Layer Ladder
      s += band(16, 196, 928, 308, "6 层递进优化阶梯（点击每层查看 PR 与实测归因；柱高按 c=64 吞吐比例缩放，L6 为长上下文单请求专项）", "b");
      const ladder = [
        { id: "l1", x: 30, name: "L1 Batch", qps: "2.16 req/s", ttfp: "5884 ms", rtf: "RTF 1.15", barH: 20, tone: "r", sub: "基线 (慢于实时)" },
        { id: "l2", x: 182, name: "L2 CUDA Graph", qps: "8.60 req/s", ttfp: "2790 ms", rtf: "RTF 0.59", barH: 79, tone: "b", sub: "吞吐 +299%" },
        { id: "l3", x: 334, name: "L3 Async Chunk", qps: "9.30 req/s", ttfp: "655 ms", rtf: "RTF 0.63", barH: 86, tone: "c", sub: "TTFP -77%" },
        { id: "l4", x: 486, name: "L4 Async Output", qps: "11.3 req/s", ttfp: "631 ms", rtf: "RTF 0.47", barH: 104, tone: "a", sub: "气泡 -68×" },
        { id: "l5", x: 638, name: "L5 2× Replicas", qps: "11.7 req/s", ttfp: "632 ms", rtf: "RTF 0.47", barH: 108, tone: "a", sub: "累计 5.42×" },
        { id: "l6", x: 790, name: "L6 Hot-Path", qps: "E2EL 2.89×", ttfp: "-43.8% TTFP", rtf: "RTF 0.28", barH: 108, tone: "d", sub: "长上下文专项" },
      ];
      const baseLine = 398;
      s += line(26, baseLine, 934, baseLine, { stroke: "var(--border)", sw: 1 });
      ladder.forEach((it) => {
        const t = TONES[it.tone];
        const barY = baseLine - it.barH;
        let g = `<g class="arch-node" data-node-id="${it.id}" tabindex="0" role="button" aria-label="${esc(it.name)}">`;
        g += box(it.x, 228, 140, 260, { fill: "var(--bg-panel)", stroke: t.stroke, sw: 1.25, rx: 8, cls: "node-box" });
        g += txt(it.x + 70, 246, it.name, { size: 10.8, weight: 700, fill: "var(--text)", anchor: "middle" });
        g += `<rect x="${it.x + 36}" y="${barY}" width="68" height="${it.barH}" rx="5" fill="${t.fill}" stroke="${t.stroke}" stroke-width="1.3"${it.id === "l6" ? ' stroke-dasharray="4 3"' : ""}/>`;
        g += txt(it.x + 70, barY - 6, it.qps, { size: 10.2, weight: 700, fill: t.accent, anchor: "middle", mono: true });
        g += txt(it.x + 70, 418, it.ttfp, { size: 10.2, weight: 600, fill: "var(--text)", anchor: "middle", mono: true });
        g += txt(it.x + 70, 436, it.rtf, { size: 10, fill: "var(--text-muted)", anchor: "middle", mono: true });
        g += pill(it.x + 14, 450, 112, 22, it.sub, { fill: t.fill, stroke: t.stroke, color: t.accent, size: 9.5, mono: false });
        g += `</g>`;
        s += g;
      });

      return s + "</svg>";
    },
  };

  // 7. diffusion-cb-mixfusion
  BLUEPRINTS["diffusion-cb-mixfusion"] = {
    title: "图 06-1 · Diffusion Step Continuous Batching 7 步 Tick + MixFusion GCD 切块与 3 路 Attention 隔离",
    badge: "Diffusion 调度 · Ch 05–06",
    nodes: [
      { id: "sched", tag: "Runtime 边界", title: "DiffusionEngine + StepScheduler（不变量 001–005）", meta: "DiffusionSchedulerOutput 唯一契约", desc: "<code>DiffusionEngine</code> 单 busy loop 串行化调度与控制 RPC；<code>StepScheduler</code> 允许不同总步数与 <code>step_index</code> 混批（1×H100 512² 20-step C=1→8 吞吐 <b>1.98×</b>，显存 55,147→55,152 MiB）。" },
      { id: "tick13", tag: "Tick 1–3", title: "准入编码 → InputBatch → 融合去噪", meta: "prepare_encode → denoise_step", desc: "① 新入队请求接收跨 Stage KV 并执行一次 <code>prepare_encode</code> 初始化私有 <code>state.scheduler</code>；② 聚合存量与新请求构建 <code>InputBatch</code>；③ 单次融合 <code>denoise_step</code> 推进全部活跃请求 1 步。" },
      { id: "tick47", tag: "Tick 4–7", title: "切分预测 → 独立步进 → 末步解码 → 退休失效", meta: "BATCH-INV-001~004 零泄漏", desc: "④ 按 <code>request_id</code> 切分 <code>noise_pred</code>；⑤ 逐请求 <code>step_scheduler</code> 更新私有 latents；⑥ 到达 chunk/末步 <code>post_decode</code> 投递队列；⑦ 写回未完成态，退休终态并失效缓存 <code>InputBatch</code> 防弱引用泄漏。" },
      { id: "mf-in", tag: "MixFusion · 输入", title: "混合分辨率输入与 1328² 素数陷阱", meta: "A:1024²(4096) B:1024×768(3072) C:768×1024(3072)", desc: "常规 Step CB 将分辨率纳入兼容性键引发 FIFO 队头阻塞；MixFusion 以 16 px/token 展平为 1D 长度。若混入 <code>1328²</code>（83×83=6889，与 1024 互质），GCD 跌至 1、chunks 飙至 17,129，被预算门控拒绝。" },
      { id: "mf-gcd", tag: "MixFusion · 切块", title: "GCD 零填充切块 + fits_chunk_budget 门控", meta: "[10, 1024, D] · 省 20% 算力 · 逐请求 2D RoPE", desc: "取 <code>chunk_size=gcd(n_i)>=256</code> 且 <code>chunk_count<=128</code>，零填充堆叠为原生 3D <code>[rows, tokens, D]</code> 贯穿全部 Linear/MLP/Norm；经 <code>MixFusionExpandRows</code> 展开调制并按真实 2D 网格独立算 RoPE。" },
      { id: "att-cuda", tag: "路由 1 · CUDA", title: "多文档 Varlen FlashAttention 硬隔离", meta: "cu_seqlens = [0, 4224, 7424, 10624]", desc: "在 <code>Attention.forward</code> 按后端能力自动路由：拼为扁平缓冲，通过单次 varlen kernel 在样本边界硬隔离，零跨图注意力泄漏。" },
      { id: "att-npu", tag: "路由 2 · Ascend", title: "固定长 + Mask 图长分桶 + PR #11865 直连快路径", meta: "Ascend 910B1 FLASH_ATTN · 4096 桶 + 3072 桶", desc: "仅在 Attention 内按相同图像 token 长分桶（B/C 共享 3072 桶但保持独立 batch 行与独立 RoPE），仅对文本补零加缓存 key mask；PR #11865 对同图长走直连快路径省去每层 gather/scatter（4×768² <b>-21.5%</b>）。" },
      { id: "att-fix", tag: "路由 3 · 兜底", title: "固定长无 Mask（总长完全一致分组）", meta: "text_len + img_len 精确分组", desc: "对既不支持 varlen 也不支持 key mask 的后端，按「文本+图像总长」完全一致分组执行，保持 fail-closed 安全降级。" },
      { id: "mf-bench", tag: "实测收益", title: "H200 & Ascend 910B1 端到端实测", meta: "H200 -13.7% · PSNR 30.11 dB · Ascend -5.8%", desc: "H200 单步混合 4 图 <b>793.1→684.4 ms (-13.7%)</b>，kernel 启动 -59%，submission gap -97%；HTTP 中位等待 <b>14.33→0.63 s</b>；Ascend 910B1 单步 <b>2635.0→2483.4 ms (-5.8%)</b>。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 535, this.title);
      // Top Half: Step CB 7-Step Tick
      s += band(16, 14, 928, 206, "Step-Level Continuous Batching · 7 步 Tick 动态插队闭环（1×H100 512² C=1→8 吞吐 1.98×）", "b");
      s += nodeCard("sched", 30, 46, 224, 158, { tone: "b", tag: "SCHEDULER", title: "DiffusionEngine + StepScheduler", sub1: "不同总步数 & step_index 混批", sub2: "唯一契约: DiffusionSchedulerOutput" });

      // Right area: 7-Step U-flow grouped into two clickable zones + clear numbered step pills
      s += `<g class="arch-node" data-node-id="tick13" tabindex="0" role="button" aria-label="Tick 1-3 准入与融合去噪">`;
      s += box(276, 46, 654, 72, { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", sw: 1.3, rx: 8, cls: "node-box" });
      s += txt(288, 63, "前向阶段（Tick 1 → 3）：去噪步边界动态接纳新请求并融合前向", { size: 10.5, weight: 700, fill: "var(--ev-a)" });
      const topSteps = [
        [290, "① prepare_encode", "新请求编码 + 接 KV"],
        [504, "② InputBatch", "汇集存量与新请求"],
        [718, "③ denoise_step", "跨 step_index 融合去噪"],
      ];
      topSteps.forEach(([x, t1, t2], i) => {
        s += box(x, 71, 192, 38, { fill: "var(--bg-panel)", stroke: "var(--ev-a)", sw: 1, rx: 6 });
        s += txt(x + 96, 87, t1, { size: 10.5, weight: 700, fill: "var(--text)", anchor: "middle", mono: true });
        s += txt(x + 96, 102, t2, { size: 9.3, fill: "var(--text-muted)", anchor: "middle" });
        if (i < 2) s += line(x + 192, 90, x + 214, 90, { stroke: "var(--ev-a)", sw: 1.5, arrow: `${id}-arr-a` });
      });
      s += `</g>`;

      s += `<g class="arch-node" data-node-id="tick47" tabindex="0" role="button" aria-label="Tick 4-7 切分步进与退休">`;
      s += box(276, 132, 654, 72, { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", sw: 1.3, rx: 8, cls: "node-box" });
      s += txt(288, 149, "提交与退休阶段（Tick 4 → 7）：按 request_id 严格隔离与零泄漏回收", { size: 10.5, weight: 700, fill: "var(--ev-c)" });
      const botSteps = [
        [290, "⑦ Retire/Invalidate", "终态退休失效缓存"],
        [450, "⑥ post_decode", "chunk/末步出队"],
        [610, "⑤ step_scheduler", "私有状态独立步进"],
        [770, "④ Split noise_pred", "按 request_id 切分"],
      ];
      botSteps.forEach(([x, t1, t2], i) => {
        s += box(x, 157, 146, 38, { fill: "var(--bg-panel)", stroke: "var(--ev-c)", sw: 1, rx: 6 });
        s += txt(x + 73, 173, t1, { size: 10, weight: 700, fill: "var(--text)", anchor: "middle", mono: true });
        s += txt(x + 73, 188, t2, { size: 9.2, fill: "var(--text-muted)", anchor: "middle" });
        if (i < 3) s += line(x + 160, 176, x + 146, 176, { stroke: "var(--ev-c)", sw: 1.5, arrow: `${id}-arr-c` });
      });
      s += `</g>`;

      // Connectors between scheduler and tick loop
      s += line(254, 82, 276, 82, { stroke: "var(--ev-b)", sw: 1.6, arrow: `${id}-arr-b` });
      s += line(842, 118, 842, 132, { stroke: "var(--ev-c)", sw: 1.5, arrow: `${id}-arr-c` });
      s += line(276, 176, 254, 176, { stroke: "var(--ev-c)", sw: 1.5, arrow: `${id}-arr-c` });

      // Bottom Half: MixFusion
      s += band(16, 236, 928, 284, "MixFusion 混合分辨率 GCD 切块与 3 路能力自适应 Attention 隔离（PR #6711 / #11865 · Qwen-Image）", "d");
      s += nodeCard("mf-in", 30, 268, 190, 236, { tone: "n", tag: "MIXED INPUTS", title: "异构分辨率队列", sub1: "A: 1024² → 4096 tok", sub2: "B/C: 1024×768 → 3072" });
      // Add visual mini-bars inside mf-in
      s += pill(44, 388, 162, 22, "A: 4 × 1024 (64×64)", { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", color: "var(--ev-b)", size: 9.3 });
      s += pill(44, 416, 128, 22, "B: 3 × 1024 (64×48)", { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 9.3 });
      s += pill(44, 444, 128, 22, "C: 3 × 1024 (48×64)", { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", color: "var(--ev-c)", size: 9.3 });
      s += pill(44, 472, 162, 22, "✕ 1328²=6889 互质拒绝", { fill: "rgba(248,81,73,0.14)", stroke: "var(--danger)", color: "var(--danger)", size: 9.2, mono: false });

      s += line(220, 386, 244, 386, { stroke: "var(--ev-d)", sw: 1.6, arrow: `${id}-arr-d` });

      s += nodeCard("mf-gcd", 246, 268, 228, 236, { tone: "d", tag: "GCD + GATE", title: "1D GCD 零填充切块", sub1: "gcd(4096,3072,3072) = 1024", sub2: "fits_chunk_budget: C≥256, N≤128" });
      s += box(262, 376, 196, 114, { fill: "var(--bg-code)", stroke: "var(--border-soft)", rx: 6 });
      s += txt(360, 395, "Packed Tensor [10, 1024, D]", { size: 10.2, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      s += txt(360, 415, "• 保留原生 3D Linear/MLP 契约", { size: 9.6, fill: "var(--text-muted)", anchor: "middle" });
      s += txt(360, 433, "• 比 Pad-to-4096 省 20% 算力", { size: 9.6, fill: "var(--ev-a)", anchor: "middle" });
      s += txt(360, 451, "• MixFusionExpandRows 调制展开", { size: 9.4, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(360, 469, "• image_rope_prepare 逐请求 2D RoPE", { size: 9.2, fill: "var(--text-muted)", anchor: "middle", mono: true });

      // Arrows to 3 Attention routes
      s += path(`M 474 386 H 492 V 304 H 506`, { stroke: "var(--ev-b)", sw: 1.4, arrow: `${id}-arr-b` });
      s += path(`M 474 386 H 506`, { stroke: "var(--ev-a)", sw: 1.4, arrow: `${id}-arr-a` });
      s += path(`M 474 386 H 492 V 468 H 506`, { stroke: "var(--text-muted)", sw: 1.4, arrow: `${id}-arr-n` });

      s += nodeCard("att-cuda", 508, 268, 224, 72, { tone: "b", tag: "ROUTE 1 · CUDA", title: "多文档 Varlen FlashAttn", sub1: "cu_seqlens=[0,4224,7424,10624]", monoSub: true });
      s += nodeCard("att-npu", 508, 350, 224, 72, { tone: "a", tag: "ROUTE 2 · ASCEND", title: "图长分桶 + PR #11865 直连", sub1: "4096/3072 桶 + Key Mask", monoSub: false });
      s += nodeCard("att-fix", 508, 432, 224, 72, { tone: "n", tag: "ROUTE 3 · NO-MASK", title: "固定长无 Mask 分组", sub1: "按 text+img 总长一致分组", monoSub: false });

      // Merge to output benchmark box
      s += path(`M 732 304 H 746 V 386 H 760`, { stroke: "var(--ev-b)", sw: 1.3 });
      s += path(`M 732 386 H 760`, { stroke: "var(--ev-a)", sw: 1.5, arrow: `${id}-arr-a` });
      s += path(`M 732 468 H 746 V 386 H 760`, { stroke: "var(--text-muted)", sw: 1.3 });

      s += nodeCard("mf-bench", 762, 268, 168, 236, { tone: "a", tag: "UNPACK & VERIFIED", title: "按 Plan 还原输出", sub1: "H200 单步 -13.7%", sub2: "793.1 → 684.4 ms" });
      s += txt(846, 396, "Kernel 启动 -59%", { size: 9.8, fill: "var(--text)", anchor: "middle" });
      s += txt(846, 415, "Gap 155.6→4.5 ms", { size: 9.6, fill: "var(--ev-a)", anchor: "middle", mono: true });
      s += txt(846, 434, "等待 14.33→0.63 s", { size: 9.6, fill: "var(--ev-b)", anchor: "middle", mono: true });
      s += txt(846, 453, "PSNR 30.11 dB", { size: 9.6, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(846, 474, "910B1 -5.8% / -21.5%", { size: 9.5, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });

      return s + "</svg>";
    },
  };

  // 8. sp-cuda-vs-ascend
  BLUEPRINTS["sp-cuda-vs-ascend"] = {
    title: "图 07-1 · Sequence Parallel 4 模拓扑 + CUDA 零 SM Copy-Engine vs Ascend NPU 侧流 HCCL 对比",
    badge: "序列并行 · Ch 07",
    nodes: [
      { id: "sp-u", tag: "Mode 1 · Ulysses", title: "Strict Ulysses + Packed QKV + UAA", meta: "[B, S/U, H, D] ↔ [B, S, H/U, D]", desc: "<code>VLLM_OMNI_PACKED_QKV=1</code> 将 3 次正向 All-to-All 合并为 1 次；<code>ulysses_mode=\"advanced_uaa\"</code> 处理非整除头数（如 Z-Image-Turbo 30 头 / U=4 免除 <code>auto_pad</code> 与 mask）。" },
      { id: "sp-r", tag: "Mode 2 · Ring", title: "Ring Attention（轮转 K/V + FP32 LSE 融合）", meta: "VLLM_OMNI_RING_CE_TRANSPORT=1", desc: "保持序列切分轮转 K/V，经 <code>try_fused_ring_merge</code> 做 FP32 LSE 融合；不支持任意 mask（可用 <code>valid_kv_length</code> 裁剪连续后缀）；CUDA 可启 NVLink 双缓冲 DMA 替代 NCCL send/recv。" },
      { id: "sp-usp", tag: "Mode 3 · USP", title: "Hybrid USP（U × R）", meta: "4×H100 Qwen-Image 1536²: 2.87× / 4.54×", desc: "内层 Ulysses + 外层 Ring；要求同 Ring 组各 rank 在 Ulysses 后观察到一致 <code>S_global</code>。实测 4×H100 1536² 经 Ulysses2+CFG2 从 23.60→8.22 s（<b>2.87×</b>），叠加 Cache-DiT 达 5.20 s（<b>4.54×</b>）。" },
      { id: "sp-ag", tag: "Mode 4 · 2D AG-KV", title: "2D Ulysses × AllGather-KV（U × A, R=1）", meta: "ulysses_rank=p%U · defer_joint=True", desc: "面向需要稳定全局 K/V 索引的稀疏掩码注意力；Ulysses 阶段设 <code>defer_joint=True</code> 避免 joint K/V 重复 A 份，再 AllGather 全局 K/V 执行 local-Q / global-KV。" },
      { id: "cu-sym", tag: "CUDA · SymMem", title: "a2a_permute（对称内存 + 零 compile break）", meta: "torch.distributed._symmetric_memory", desc: "通过函数式自定义算子与 <code>register_fake</code> 消除 <code>torch.compile</code> 图断裂，直接输出零拷贝视图工作区。" },
      { id: "cu-ov", tag: "CUDA · CE Overlap", title: "CEOverlapUlysses（0 SM 抢占 DMA 流水）", meta: "cudaMemcpy2DAsync + cuStreamWriteValue32/WaitValue32", desc: "每 peer 独立流发 DMA 并以 Stream Memory Ops 对称同步（不抢占任何 SM 算力）；本卡行保留在计算流防饿死；首调运行 bit-identical <code>VERDICTS</code> 守卫（Graph Capture 下禁用重叠）。" },
      { id: "npu-sym", tag: "Ascend · SymMem", title: "NPUUlyssesSymmetricMemory（Triton-Ascend）", meta: "Python + Triton-Ascend + NPUSHMEM + cann-shmem", desc: "仓库内零 C++/AscendC 扩展；强约束：仅 eager、strict Ulysses（R=A=1）、须覆盖单 HCCS 域全部 <code>WORLD</code> rank（工厂拒绝与 2D AllGather-KV 组合）。" },
      { id: "npu-ov", tag: "Ascend · Side-Stream", title: "NPUOverlapUlysses（非对称同步 + 异构分块）", meta: "NPU Event (去) ≠ Work.wait() (回) · <3 MiB 跳过", desc: "独立 <code>torch.npu.Stream</code> 跑异步 HCCL；因 NPU 流事件不观测异步 HCCL，回程必须调 <b><code>Work.wait()</code></b>！支持异构分块 <code>[2,10,2]</code>（56 头/4 卡），单 peer 单张量 <code><3 MiB</code> 自动跳过避 <b>~0.2 ms</b> HCCL 固定开销；Ascend A5 开重叠须设 <code>hccl_expansion_mode=2</code> (AICPU)。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 520, this.title);
      // Top SP Modes Band
      s += band(16, 14, 928, 152, "两层正交 SP 架构（非侵入 _sp_plan 钩子 × ParallelAttentionStrategy）· sp_size = U × R × A", "b");
      s += nodeCard("sp-u", 30, 44, 214, 108, { tone: "b", tag: "ULYSSES + UAA", title: "Strict Ulysses / UAA", sub1: "Packed QKV 3→1 A2A", sub2: "Z-Image 30头/U=4 免Pad" });
      s += nodeCard("sp-r", 258, 44, 214, 108, { tone: "a", tag: "RING ATTN", title: "Ring Attention", sub1: "FP32 LSE 融合更新", sub2: "RING_CE_TRANSPORT=1" });
      s += nodeCard("sp-usp", 486, 44, 214, 108, { tone: "c", tag: "HYBRID USP", title: "Hybrid USP (U × R)", sub1: "内 Ulysses + 外 Ring", sub2: "1536² 2.87× / 4.54×" });
      s += nodeCard("sp-ag", 714, 44, 216, 108, { tone: "d", tag: "2D U×A", title: "Ulysses × AllGather-KV", sub1: "defer_joint=True 防重复", sub2: "稀疏掩码全局 K/V" });

      // Bottom Left: CUDA
      s += band(16, 182, 456, 322, "NVIDIA CUDA 底层实现（零 SM 抢占 Copy Engine + 对称同步）", "a");
      s += nodeCard("cu-sym", 30, 212, 428, 72, { tone: "a", tag: "SYMMETRIC MEM", title: "a2a_permute · _symmetric_memory + register_fake", sub1: "零 torch.compile break · 零拷贝视图工作区 · 仅均分头块" });
      s += `<g class="arch-node" data-node-id="cu-ov" tabindex="0" role="button" aria-label="CUDA CEOverlapUlysses">`;
      s += box(30, 298, 428, 192, { fill: "var(--bg-panel)", stroke: "var(--ev-a)", sw: 1.35, rx: 8, cls: "node-box" });
      s += txt(44, 318, "CEOverlapUlysses · 双流零 SM 流水线（首调 VERDICTS 守卫）", { size: 11, weight: 700, fill: "var(--ev-a)" });
      // Compute stream row
      s += txt(44, 352, "Compute", { size: 9.8, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(106, 336, 98, 24, { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", rx: 4 });
      s += txt(155, 352, "Local Row", { size: 9.5, weight: 700, fill: "var(--ev-b)", anchor: "middle", mono: true });
      s += box(214, 336, 106, 24, { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", rx: 4 });
      s += txt(267, 352, "Attn Chunk 0", { size: 9.5, weight: 700, fill: "var(--ev-a)", anchor: "middle", mono: true });
      s += box(330, 336, 114, 24, { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", rx: 4 });
      s += txt(387, 352, "Attn Chunk 1", { size: 9.5, weight: 700, fill: "var(--ev-a)", anchor: "middle", mono: true });
      // CE DMA stream row
      s += txt(44, 412, "CopyEng", { size: 9.8, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(106, 396, 102, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(157, 412, "DMA C0 (0 SM)", { size: 9.2, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      s += box(218, 396, 102, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(269, 412, "DMA C1 (0 SM)", { size: 9.2, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      s += box(330, 396, 114, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(387, 412, "Out DMA C0", { size: 9.2, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      // Symmetric sync arrows
      s += line(194, 396, 224, 360, { stroke: "var(--ev-a)", sw: 1.4, arrow: `${id}-arr-a` });
      s += line(310, 396, 340, 360, { stroke: "var(--ev-a)", sw: 1.4, arrow: `${id}-arr-a` });
      s += pill(44, 434, 400, 22, "对称原语：cuStreamWriteValue32 / cuStreamWaitValue32（0 SM 抢占）", { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 9.4, mono: false });
      s += txt(244, 476, "注：CUDA/Ascend 双平台在 Graph Capture 时均禁用 Overlap", { size: 9.6, fill: "var(--text-muted)", anchor: "middle" });
      s += `</g>`;

      // Bottom Right: Ascend NPU
      s += band(488, 182, 456, 322, "Huawei Ascend NPU 底层实现（侧流 HCCL + 非对称同步 + 异构分块）", "d");
      s += nodeCard("npu-sym", 502, 212, 428, 72, { tone: "c", tag: "TRITON-ASCEND", title: "NPUUlyssesSymmetricMemory · NPUSHMEM + cann-shmem", sub1: "无 C++ 扩展 · 限 eager + strict Ulysses + 满单 HCCS WORLD" });
      s += `<g class="arch-node" data-node-id="npu-ov" tabindex="0" role="button" aria-label="Ascend NPUOverlapUlysses">`;
      s += box(502, 298, 428, 192, { fill: "var(--bg-panel)", stroke: "var(--ev-d)", sw: 1.35, rx: 8, cls: "node-box" });
      s += txt(516, 318, "NPUOverlapUlysses · 默认 auto/nccl（无需 cann-shmem）", { size: 11, weight: 700, fill: "var(--ev-d)" });
      // Compute stream row (heterogeneous [2, 10, 2])
      s += txt(516, 352, "Compute", { size: 9.8, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(580, 336, 62, 24, { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", rx: 4 });
      s += txt(611, 352, "QKV", { size: 9.3, weight: 700, fill: "var(--ev-b)", anchor: "middle", mono: true });
      s += box(652, 336, 64, 24, { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", rx: 4 });
      s += txt(684, 352, "2H 首块", { size: 9.2, weight: 700, fill: "var(--ev-c)", anchor: "middle" });
      s += box(724, 336, 126, 24, { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", rx: 4 });
      s += txt(787, 352, "10H 主体计算", { size: 9.3, weight: 700, fill: "var(--ev-c)", anchor: "middle" });
      s += box(858, 336, 58, 24, { fill: "var(--ev-c-bg)", stroke: "var(--ev-c)", rx: 4 });
      s += txt(887, 352, "2H 尾", { size: 9.2, weight: 700, fill: "var(--ev-c)", anchor: "middle" });
      // Side stream row
      s += txt(516, 412, "SideHCCL", { size: 9.5, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(598, 396, 58, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(627, 412, "A2A 2H", { size: 9, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      s += box(664, 396, 98, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(713, 412, "A2A 10H", { size: 9, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      s += box(770, 396, 68, 24, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 4 });
      s += txt(804, 412, "A2A 2H", { size: 9, weight: 700, fill: "var(--ev-d)", anchor: "middle", mono: true });
      // Asymmetric arrows (clean label clearance)
      s += line(611, 360, 611, 396, { stroke: "var(--ev-b)", sw: 1.4, arrow: `${id}-arr-b` });
      s += txt(605, 382, "NPU Event", { size: 8.6, fill: "var(--ev-b)", anchor: "end", mono: true });
      s += line(656, 396, 672, 360, { stroke: "var(--danger)", sw: 1.5, arrow: `${id}-arr-r` });
      s += txt(678, 382, "Work.wait()!", { size: 8.8, weight: 700, fill: "var(--danger)", mono: true });
      s += pill(516, 434, 400, 22, "异构分块 [2,10,2] · <3 MiB 跳过 (~0.2ms HCCL 税)", { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", color: "var(--ev-d)", size: 9.4, mono: false });
      s += txt(716, 476, "Ascend A5 警告：开重叠须设 hccl_expansion_mode=2 (AICPU)，禁选 3 (AIV)", { size: 9.4, weight: 600, fill: "var(--danger)", anchor: "middle" });
      s += `</g>`;

      return s + "</svg>";
    },
  };

  // 9. sglang-spg-4tier-comm
  BLUEPRINTS["sglang-spg-4tier-comm"] = {
    title: "图 10-1 · SGLang-Omni SPG 三层拓扑 + 4 层零拷贝通信平面与 Dual AR 单 CUDA Graph",
    badge: "SPG 与零拷贝 · Ch 08–10",
    nodes: [
      { id: "spg-math", tag: "SPG 五元组", title: "T = (G, π, r, q, μ) 与 3 大可测特征", meta: "Qwen3-TTS 27% GPU-busy → 3 副本 1.60×", desc: "拒绝「1 模块 = 1 进程」直译：按同步粒度 × 瓶颈资源 × 常驻状态规模推导融合与同卡复制（<code>--mps on --weight-share on</code> 共享只读权重，1×H200 3 副本 Qwen3-TTS <b>1.60×</b>、CosyVoice3 <b>2.05×</b>）。" },
      { id: "coord", tag: "控制面", title: "Coordinator（SessionGraphRunner）", meta: "max_in_flight · β_a · 1 GiB 整流驱逐", desc: "准入期固化请求全生命周期副本绑定 <code>β_a</code> 与单调 <code>generation</code>；流积压超 <b>1 GiB</b> 时按读端最久空闲<b>整条驱逐</b>（HTTP 503），严禁丢单个音频 chunk 损坏声码器；子进程死亡触发全管线 fail-fast。" },
      { id: "stage", tag: "纯 IO 壳", title: "Stage（对 Scheduler 完全透明）", meta: "AggregatedInput · receive_lane_tails · StreamQueue", desc: "以 <code>(request_id, from_stage)</code> 维护 Future 链在并发 Relay 下严格保序；<code>drain_outbox_external()</code> 每批抽 <=64 条并聚拢 <code>StreamChunkBatchMessage</code>；支持 <code>http_routes</code> Unix Socket 零 import 托管 ASGI。" },
      { id: "sched5", tag: "5 类 Scheduler", title: "Omni / Simple / Session / UMMController / Code2Wav", meta: "DFlash/EAGLE3 同步校验 · UMM shed() 503", desc: "<code>OmniScheduler</code> 复用 SGLang 批调度与 RadixCache（禁用 <code>event_loop_overlap</code>）；<code>UMMController</code> 支持交替多轮理解-生成-检视与主动卸荷 <code>shed()</code>；<code>ModelRunner</code> 含 <code>FeedbackARModelRunner</code> + Dual AR 单图。" },
      { id: "t1", tag: "Tier 1 · 同进程", title: "LOCAL_OBJECT（LocalStageDispatcher）", meta: "零序列化 · 无 ZMQ · 无 ACK", desc: "直接传递 Python 对象引用；接收端只读；Fan-out 多目标经 <code>is_isolated_projected_payload()</code> 校验容器独立性后允许零拷贝共享叶节点张量。" },
      { id: "t2", tag: "Tier 2 · 同卡跨进程", title: "Direct PyTorch CUDA IPC", meta: "TorchCudaIpcPayload v1 · Stream <=64 KiB meta", desc: "<code>ForkingPickler</code> 编码 CUDA 存储句柄，无大小上限、无 ACK；若遇到上游导入张量二次导出被 PyTorch 拒绝，自动捕获平滑回退至 Tier 3 Pooled <code>CudaIpcRelay</code>。" },
      { id: "t3", tag: "Tier 3 · 同节点 Relay", title: "Pooled CudaIpcRelay (64 KiB 槽) + Inline <=16 KiB + ShmRelay", meta: "512 MiB×2 · stranded_slots 防 GPU UAF · MLA KV 直传", desc: "<code>ContiguousSlotAllocator</code> 首次适配连续 64 KiB 槽位，目标设备导入 <code>interprocess=True</code> Event；超时/取消刻意滞留 <b><code>stranded_slots</code></b> 杜绝 GPU UAF；支持 <code>sgl_kernel.transfer_kv_per_layer_mla</code> 分页 KV 直传；小 CPU 流块 <code><=16 KiB</code> 聚包内联；大音频走 ZMQ 双帧 <code>copy=False</code>。" },
      { id: "t4", tag: "Tier 4 · 跨节点", title: "MooncakeRelay（无 etcd P2PHANDSHAKE RDMA）", meta: "512 MiB×2 预注册池 · TransferOpcode.Read + Notify", desc: "初始化一次性预注册连续内存池消除逐请求 MR 税；接收端发单边 RDMA Read 附完成通知，发送端每 <b>1 ms</b> 轮询 <code>get_notifies()</code> 释放 <code>CreditAllocator</code> 槽位。" },
      { id: "cbw", tag: "生命周期契约", title: "DataRef v1 + Control-before-wait 协议", meta: "put_async → ZMQ DataReady → Read/Wait → DataAck", desc: "先发 <code>DataReadyMessage(DataRef)</code> 再异步 <code>watch_pending</code> 等 <code>DataAckMessage</code>，彻底规避信用制后端（Mooncake/NIXL）发生“发送端死等完成而接收端未见元数据”的死锁。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 535, this.title);
      // Top Band: SPG + Pipeline Chain
      s += band(16, 14, 928, 178, "SPG 拓扑形式化与源码四层精简执行链（Issue #188 从 8–10 层收敛至 4 层）", "b");
      s += nodeCard("spg-math", 30, 44, 242, 134, { tone: "c", tag: "SPG FORMALISM", title: "T = (G, π, r, q, μ)", sub1: "同步粒度 × 瓶颈资源 × 状态", sub2: "MPS+IPC: 1.60× / 2.05×" });
      s += nodeCard("coord", 294, 44, 198, 134, { tone: "b", tag: "COORDINATOR", title: "SessionGraphRunner", sub1: "固定 β_a · generation", sub2: "1 GiB 整流驱逐 (503)" });
      s += nodeCard("stage", 514, 44, 198, 134, { tone: "a", tag: "PURE IO SHELL", title: "Stage + StreamQueue", sub1: "AggregatedInput Fan-in", sub2: "lane_tails 严格保序" });
      s += nodeCard("sched5", 734, 44, 196, 134, { tone: "d", tag: "SCHED + RUNNER", title: "5 Scheduler + Runner", sub1: "Omni / UMM / FeedbackAR", sub2: "Dual AR 单图 126 tok/s" });

      s += line(272, 111, 294, 111, { stroke: "var(--ev-c)", sw: 1.5, dash: "4 2", arrow: `${id}-arr-c` });
      s += line(492, 111, 514, 111, { stroke: "var(--ev-b)", sw: 1.6, arrow: `${id}-arr-b` });
      s += line(712, 111, 734, 111, { stroke: "var(--ev-a)", sw: 1.6, arrow: `${id}-arr-a` });

      // Downward arrow from Stage to CommRouter
      s += line(613, 178, 613, 208, { stroke: "var(--ev-a)", sw: 1.6, arrow: `${id}-arr-a` });

      // Bottom Band: 4-Tier Comm Plane
      s += band(16, 206, 928, 314, "CommRouter 4 层放置感知零拷贝数据面（零用户开关 · ZMQ 控制面与多级数据面正交）", "a");
      s += nodeCard("t1", 30, 238, 192, 184, { tone: "a", tag: "TIER 1 · 同进程", title: "LOCAL_OBJECT", sub1: "Python 对象引用直传", sub2: "0 序列化 · 无 ACK" });
      s += txt(126, 344, "LocalStageDispatcher", { size: 9.4, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(126, 366, "Fan-out 独立容器校验", { size: 9.4, fill: "var(--text-muted)", anchor: "middle" });
      s += pill(48, 386, 156, 20, "延迟最低 · 只读共享", { fill: "var(--bg-code)", stroke: "var(--ev-a)", color: "var(--ev-a)", size: 9, mono: false });

      s += nodeCard("t2", 236, 238, 206, 184, { tone: "b", tag: "TIER 2 · 同卡跨进程", title: "Direct CUDA IPC", sub1: "ForkingPickler 句柄", sub2: "无大小上限 · 无 ACK" });
      s += txt(339, 344, "Stream <= 64 KiB meta", { size: 9.4, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(339, 366, "二次导出异常自动降级", { size: 9.4, fill: "var(--ev-d)", anchor: "middle" });
      s += pill(254, 386, 170, 20, "自动回退 → Tier 3 Pooled", { fill: "var(--bg-code)", stroke: "var(--ev-b)", color: "var(--ev-b)", size: 9, mono: false });

      s += nodeCard("t3", 456, 238, 260, 184, { tone: "d", tag: "TIER 3 · 同节点 RELAY", title: "Pooled CudaIpc / Shm", sub1: "64 KiB 连续槽 · 512MiB×2", sub2: "stranded_slots 防 GPU UAF" });
      s += txt(586, 344, "MLA KV 直传 · <=16KiB 聚包", { size: 9.4, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(586, 366, "ShmRelay 单拷贝 / ZMQ 双帧", { size: 9.4, fill: "var(--text-muted)", anchor: "middle" });
      s += pill(474, 386, 224, 20, "目标卡导入 Event + 8 线程 Wait", { fill: "var(--bg-code)", stroke: "var(--ev-d)", color: "var(--ev-d)", size: 9, mono: false });

      s += nodeCard("t4", 730, 238, 200, 184, { tone: "c", tag: "TIER 4 · 跨节点", title: "MooncakeRelay", sub1: "无 etcd P2PHANDSHAKE", sub2: "512MiB×2 预注册 RDMA" });
      s += txt(830, 344, "单边 Read + Notify", { size: 9.4, fill: "var(--text-muted)", anchor: "middle", mono: true });
      s += txt(830, 366, "1 ms 轮询释放 Credit", { size: 9.4, fill: "var(--text-muted)", anchor: "middle" });
      s += pill(748, 386, 164, 20, "另注册 Nixl / NcclRelay", { fill: "var(--bg-code)", stroke: "var(--ev-c)", color: "var(--ev-c)", size: 9, mono: false });

      // Fallback arrows across tiers
      s += line(222, 330, 236, 330, { stroke: "var(--text-muted)", sw: 1.4, arrow: `${id}-arr-n` });
      s += line(442, 330, 456, 330, { stroke: "var(--ev-d)", sw: 1.4, dash: "3 2", arrow: `${id}-arr-d` });
      s += line(716, 330, 730, 330, { stroke: "var(--ev-c)", sw: 1.4, arrow: `${id}-arr-c` });

      // Bottom Control-before-wait Protocol Bar
      s += nodeCard("cbw", 30, 438, 900, 68, { tone: "n", title: "Control-before-wait 协议：put_async + register_pending → ZMQ DataReady(DataRef v1) → Read/Wait → DataAck", sub1: "严格防止 Mooncake/NIXL 等信用制后端发生“发送端等完成而接收端未收元数据”死锁；DataRef.header main 已演进原生二进制 bytes" });

      return s + "</svg>";
    },
  };

  // 10. sglang-fullduplex
  BLUEPRINTS["sglang-fullduplex"] = {
    title: "图 11-1 · Full-Duplex 统一三层运行时（Graph → Persistent Session → SPG）与 response_id 打断 / 3 级提交",
    badge: "全双工交互 · Ch 11",
    nodes: [
      { id: "ws", tag: "统一接口", title: "/v1/realtime WebSocket 双向通道", meta: "上行音视频 + 下行流式语音 + drop-oldest 进度回报", desc: "单一 <code>/v1/realtime</code> 协议同时承载 Native、Turn-Based 与 Cascaded；客户端持续上报 <code>response_id + played_time</code>（空缓冲静音不计入），经 <code>drop-oldest</code> 反馈边回传，永不死锁。" },
      { id: "m-nat", tag: "模式 1 · Native", title: "Native Full-Duplex（MiniCPM-o 4.5 等）", meta: "1×H200: 8 并发 · 重叠恰当率 85.6% · 附和 96%", desc: "单 Graph Node 连续推进 <code>s(t)→s(t+1)</code>，抗附和（96%）与背景人声（84%）最强，但真实打断偏慢（1.61 s）且持续监听限制并发为 8；追赶基线须对齐 1 s 自然块节拍。" },
      { id: "m-turn", tag: "模式 2 · Turn-Based", title: "Turn-Based Multimodal（Qwen3-Omni + VAD）", meta: "1×H200: 2 并发 · UTMOS 4.47 · 声线 83.6", desc: "<code>Runtime Turn Control</code> 在生成期持续接收音视频，端点信号触发 start/cancel；一体化音质与声线一致性最佳，但粗 VAD 遇旁人/背景人声即误中断（0%），单卡实时容量仅 2。" },
      { id: "m-cas", tag: "模式 3 · Cascaded", title: "Cascaded（ASR → Qwen3.8-27B → TTS + Aligner）", meta: "1×H200: ≥16 并发 · 停止 0.17 s · 依据 87.2%", desc: "可插拔 Smart Turn v3 与异步慢思考工具旁路；回复事实依据（87.2%）、停止延迟（0.17 s）、漏读率（0.4%）与单卡容量（≥16 未饱和）全面领先，唯分句合成声线一致性较低（67.9）。" },
      { id: "psess", tag: "会话中枢", title: "Persistent Session → SPG Model Execution", meta: "跨轮次 · 跨取消状态生命周期", desc: "将交互轮次、取消规则与会话上下文与底层 SPG 进程/GPU 拓扑解耦；单回复状态与全会话状态显式划分，送 TTS 前剥离 Emoji/Markdown/URL 并保留原文映射。" },
      { id: "barge", tag: "机制 1 · 穿透打断", title: "response_id 穿透在途打断 + 时间解耦", meta: "cancel(response_id) · 级联推流限速领先 ~1 s", desc: "单纯清空队列拦不住刚弹出等待发布的在途 chunk；全链路绑定 <code>response_id</code> 后，路由层丢弃被取消 ID 的在途输出，播放器仅作废对应 ID 缓冲不误杀新回复。" },
      { id: "c-t1", tag: "提交 Tier 1", title: "Qwen3-ForcedAligner-0.6B 词级强制对齐", meta: "独立 Worker · 精确截断已听文本前缀", desc: "对已完成合成的音频做词级时间戳对齐，结合客户端上报的 <code>played_time</code> 精确裁剪出用户真正听到的文本前缀写入历史。" },
      { id: "c-t2", tag: "提交 Tier 2", title: "残句 ASR 口语单位匹配", meta: "如 \"3\" ≡ \"three\" 最长确认前缀", desc: "对尚未合成完就被打断的残句，直接调用级联自带 ASR 识别已送达音频，在口语单位层面比对确认已听前缀。" },
      { id: "c-t3", tag: "提交 Tier 3", title: "粗粒度边界回退（明确区分 KV 状态）", meta: "服务端送达上限 / 最近完整句边界", desc: "无客户端报告时上限取服务端已送达进度，无对齐时退回最近完整句；明确区分「截断文本对话历史」≠「回滚原生全双工声学/KV 状态」。" },
    ],
    render(id) {
      let s = svgOpen(id, 960, 525, this.title);
      // Top Band: 3-Layer Runtime
      s += band(16, 14, 928, 198, "SGLang-Omni 全双工三层统一运行时：/v1/realtime → Graph → Persistent Session → SPG", "c");
      s += nodeCard("ws", 30, 42, 900, 46, { tone: "b", title: "统一 /v1/realtime WebSocket · 上行音视频 + 下行流式语音 + drop-oldest 播放进度反馈边" });

      s += line(180, 88, 180, 102, { stroke: "var(--ev-b)", sw: 1.4, arrow: `${id}-arr-b` });
      s += line(480, 88, 480, 102, { stroke: "var(--ev-b)", sw: 1.4, arrow: `${id}-arr-b` });
      s += line(780, 88, 780, 102, { stroke: "var(--ev-b)", sw: 1.4, arrow: `${id}-arr-b` });

      s += nodeCard("m-nat", 30, 104, 286, 56, { tone: "a", title: "Native Full-Duplex (MiniCPM-o 4.5)", sub1: "8 并发 · 重叠 85.6% · 附和 96% · 停 1.61s" });
      s += nodeCard("m-turn", 337, 104, 286, 56, { tone: "c", title: "Turn-Based (Qwen3-Omni + VAD)", sub1: "2 并发 · UTMOS 4.47 · 声线 83.6 · 停 0.25s" });
      s += nodeCard("m-cas", 644, 104, 286, 56, { tone: "d", title: "Cascaded (ASR→27B→TTS+Aligner)", sub1: "≥16 并发 · 依据 87.2% · 停 0.17s · 漏 0.4%" });

      s += nodeCard("psess", 30, 168, 900, 34, { tone: "n", title: "Persistent Session（跨轮次/跨取消状态 + 异步工具旁路）  ⟶  SPG Model Execution（多进程/GPU 拓扑）" });

      // Bottom Left: response_id Barge-in & Dual Timeline
      s += band(16, 228, 456, 282, "全链路 response_id 穿透在途打断 & 模型/播放时间解耦", "r");
      s += `<g class="arch-node" data-node-id="barge" tabindex="0" role="button" aria-label="response_id 穿透在途打断">`;
      s += box(30, 258, 428, 238, { fill: "var(--bg-panel)", stroke: "var(--danger)", sw: 1.3, rx: 8, cls: "node-box" });
      s += txt(44, 279, "双时间轴：级联服务端限速领先实时 ~1.0 s，打断即作废未播缓冲", { size: 10.6, weight: 700, fill: "var(--text)" });

      // Model Gen Time bar
      s += txt(44, 314, "Model Gen", { size: 9.6, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(116, 298, 178, 24, { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", rx: 4 });
      s += txt(205, 314, "resp#7 已听前缀", { size: 9.5, weight: 600, fill: "var(--ev-a)", anchor: "middle" });
      s += box(294, 298, 96, 24, { fill: `url(#${id}-hatch)`, stroke: "var(--danger)", rx: 4 });
      s += txt(342, 314, "在途/缓冲废除", { size: 9.2, weight: 700, fill: "var(--danger)", anchor: "middle" });
      s += box(394, 298, 52, 24, { fill: "var(--ev-b-bg)", stroke: "var(--ev-b)", rx: 4 });
      s += txt(420, 314, "resp#8", { size: 9, weight: 700, fill: "var(--ev-b)", anchor: "middle", mono: true });

      // Client Playback Time bar
      s += txt(44, 362, "Playback", { size: 9.6, weight: 700, fill: "var(--text-muted)", mono: true });
      s += box(116, 346, 178, 24, { fill: "var(--ev-a-bg)", stroke: "var(--ev-a)", rx: 4 });
      s += txt(205, 362, "真实已播放 (played_time)", { size: 9.4, weight: 600, fill: "var(--ev-a)", anchor: "middle" });
      s += box(294, 346, 96, 24, { fill: "var(--bg-code)", stroke: "var(--border)", dash: "3 2", rx: 4 });
      s += txt(342, 362, "未听静音/丢弃", { size: 9.2, fill: "var(--text-dim)", anchor: "middle" });

      // Barge-in vertical line
      s += line(294, 288, 294, 392, { stroke: "var(--danger)", sw: 2, dash: "4 2" });
      s += pill(234, 394, 120, 20, "⚡ cancel(resp#7)", { fill: "rgba(248,81,73,0.16)", stroke: "var(--danger)", color: "var(--danger)", size: 9.5 });

      // drop-oldest feedback note
      s += box(44, 424, 400, 58, { fill: "var(--bg-code)", stroke: "var(--border-soft)", rx: 6 });
      s += txt(56, 444, "• 路由层按 response_id 丢弃在途块，播放器仅清 resp#7 不误杀 resp#8", { size: 9.8, fill: "var(--text)" });
      s += txt(56, 464, "• 播放进度回传构成环路 → 边设 drop-oldest（新覆盖旧，永不死锁）", { size: 9.8, fill: "var(--ev-d)" });
      s += `</g>`;

      // Bottom Right: 3-Tier Playback-Aware Commit
      s += band(488, 228, 456, 282, "3 级播放感知历史提交（Playback-Aware History Commit）", "a");
      s += nodeCard("c-t1", 502, 258, 428, 68, { tone: "a", tag: "TIER 1 · 词级精确", title: "Qwen3-ForcedAligner-0.6B（独立 Worker）", sub1: "映射合成音频词时间戳 → 精确裁剪已听文本前缀" });
      s += line(716, 326, 716, 342, { stroke: "var(--ev-d)", sw: 1.4, dash: "3 2", arrow: `${id}-arr-d` });
      s += nodeCard("c-t2", 502, 344, 428, 68, { tone: "d", tag: "TIER 2 · 残句回退", title: "级联 ASR 口语单位匹配", sub1: "未合成完残句识别已送达音频，口语对齐 (\"3\" ≡ \"three\")" });
      s += line(716, 412, 716, 428, { stroke: "var(--text-muted)", sw: 1.4, dash: "3 2", arrow: `${id}-arr-n` });
      s += nodeCard("c-t3", 502, 430, 428, 68, { tone: "n", tag: "TIER 3 · 兜底边界", title: "服务端送达上限 / 最近完整句边界", sub1: "注：截断文本历史 ≠ 回滚原生全双工声学/KV 状态" });

      return s + "</svg>";
    },
  };

  // =========================================================================
  // Mounting & Interactive Node Inspector
  // =========================================================================
  function mountBlueprint(el, id, opts) {
    ensureStyles();
    const def = BLUEPRINTS[id];
    if (!def || !el) return false;

    const svgMarkup = def.render(id);
    const defaultNode = def.nodes[0];

    el.innerHTML = `
      <div class="omni-arch-card" data-arch-rendered="${esc(id)}">
        <div class="omni-arch-bar">
          <div class="omni-arch-head">
            <span class="omni-arch-badge">${esc(def.badge || "精绘蓝图")}</span>
            <span class="omni-arch-title">${esc(def.title)}</span>
          </div>
          <div class="omni-arch-actions">
            <span class="omni-arch-hint">点击图中模块查看细节</span>
            <button type="button" class="omni-arch-zoom" data-arch-zoom="1">⤢ 放大查看</button>
          </div>
        </div>
        <div class="omni-arch-canvas">${svgMarkup}</div>
        <div class="omni-arch-inspector" aria-live="polite">
          <div class="omni-arch-insp-top">
            <span class="omni-arch-insp-tag" data-insp-tag></span>
            <span class="omni-arch-insp-name" data-insp-name></span>
            <span class="omni-arch-insp-meta" data-insp-meta></span>
          </div>
          <div class="omni-arch-insp-desc" data-insp-desc></div>
          <div class="omni-arch-pills">
            ${def.nodes
              .map(
                (n, idx) =>
                  `<button type="button" class="omni-arch-pill${idx === 0 ? " active" : ""}" data-pill-id="${esc(n.id)}">${esc(n.tag)}</button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;

    const nodeMap = new Map(def.nodes.map((n) => [n.id, n]));
    const tagEl = el.querySelector("[data-insp-tag]");
    const nameEl = el.querySelector("[data-insp-name]");
    const metaEl = el.querySelector("[data-insp-meta]");
    const descEl = el.querySelector("[data-insp-desc]");

    function selectNode(nid) {
      const info = nodeMap.get(nid) || defaultNode;
      if (!info) return;
      tagEl.textContent = info.tag;
      nameEl.textContent = info.title;
      metaEl.textContent = info.meta || "";
      descEl.innerHTML = info.desc;
      el.querySelectorAll(".arch-node").forEach((g) => {
        g.classList.toggle("is-selected", g.dataset.nodeId === info.id);
      });
      el.querySelectorAll(".omni-arch-pill").forEach((b) => {
        b.classList.toggle("active", b.dataset.pillId === info.id);
      });
    }

    el.querySelectorAll(".arch-node").forEach((g) => {
      g.addEventListener("click", () => selectNode(g.dataset.nodeId));
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          selectNode(g.dataset.nodeId);
        }
      });
    });
    el.querySelectorAll(".omni-arch-pill").forEach((btn) => {
      btn.addEventListener("click", () => selectNode(btn.dataset.pillId));
    });

    const zoomBtn = el.querySelector("[data-arch-zoom]");
    if (zoomBtn) {
      zoomBtn.addEventListener("click", () => {
        const svgEl = el.querySelector("svg.arch-svg");
        const markup = svgEl ? svgEl.outerHTML : svgMarkup;
        if (opts && typeof opts.openLightbox === "function") {
          opts.openLightbox(markup, def.title);
        }
      });
    }

    selectNode(defaultNode.id);
    return true;
  }

  window.OMNI_ARCH_DIAGRAMS = {
    ids: Object.keys(BLUEPRINTS),
    has: (id) => Object.prototype.hasOwnProperty.call(BLUEPRINTS, id),
    meta: (id) => (BLUEPRINTS[id] ? { title: BLUEPRINTS[id].title, badge: BLUEPRINTS[id].badge } : null),
    mount: mountBlueprint,
    mountAll(root, opts) {
      if (!root) return;
      root.querySelectorAll("[data-arch-id]").forEach((host) => {
        if (host.dataset.archMounted === "1") return;
        const id = (host.dataset.archId || "").trim();
        if (this.has(id)) {
          if (mountBlueprint(host, id, opts)) host.dataset.archMounted = "1";
        } else {
          host.innerHTML = `<div class="omni-arch-inspector" style="border-left-color:var(--danger);color:var(--danger)">未找到架构蓝图: <code>${esc(id)}</code></div>`;
        }
      });
    },
  };
})();

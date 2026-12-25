/* Omni-Serving Interactive Principle Widgets
 * 100% offline, zero external deps, pure CSS-variable dark/light theming.
 * Exposes window.OMNI_WIDGETS = { has, mount, mountAll }.
 */
(function () {
  "use strict";

  const esc = (s) =>
    String(s)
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
    if (!arr.length) return 1;
    return arr.reduce((acc, v) => gcd(acc, v));
  }

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-widgets-style")) return;
    const style = document.createElement("style");
    style.id = "omni-widgets-style";
    style.textContent = `
      .ow-shell {
        display: flex;
        flex-direction: column;
      }
      .ow-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 6px 12px;
        padding: 9px 14px;
        background: var(--bg-elev, #131922);
        border-bottom: 1px solid var(--border-soft, #1d2635);
      }
      .ow-head-left {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .ow-badge {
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
      .ow-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--text, #e6edf3);
      }
      .ow-sub {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        color: var(--text-dim, #627086);
      }
      .ow-body {
        padding: 13px 14px;
        display: flex;
        flex-direction: column;
        gap: 11px;
        font-size: 12.5px;
        color: var(--text, #e6edf3);
      }
      .ow-ctrl-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
        gap: 9px 14px;
      }
      .ow-ctrl-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 14px;
      }
      .ow-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 11.8px;
        color: var(--text-muted, #8b9ab0);
      }
      .ow-field-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
      }
      .ow-field strong {
        font-family: var(--font-mono, monospace);
        color: var(--text, #e6edf3);
        font-size: 12px;
      }
      .ow-field input[type="range"] {
        width: 100%;
        accent-color: var(--accent, #58a6ff);
        cursor: pointer;
      }
      .ow-select {
        background: var(--bg, #0d1117);
        border: 1px solid var(--border, #263142);
        color: var(--text, #e6edf3);
        border-radius: 6px;
        padding: 5px 8px;
        font-size: 12px;
        font-family: var(--font-mono, monospace);
      }
      .ow-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ow-btn {
        border: 1px solid var(--border, #263142);
        background: var(--bg, #0d1117);
        color: var(--text-muted, #8b9ab0);
        border-radius: 6px;
        padding: 4px 9px;
        font-size: 11.4px;
        font-family: var(--font-mono, monospace);
        cursor: pointer;
        transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
      }
      .ow-btn:hover {
        border-color: var(--accent, #58a6ff);
        color: var(--text, #e6edf3);
      }
      .ow-btn.active {
        background: var(--accent-bg, rgba(88,166,255,0.14));
        border-color: var(--accent, #58a6ff);
        color: var(--accent, #58a6ff);
        font-weight: 700;
      }
      .ow-btn.warn.active {
        background: rgba(248, 81, 73, 0.16);
        border-color: var(--danger, #f85149);
        color: var(--danger, #f85149);
      }
      .ow-chk {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--text, #e6edf3);
        cursor: pointer;
      }
      .ow-chk input {
        accent-color: var(--accent, #58a6ff);
        cursor: pointer;
      }
      .ow-svg-wrap {
        width: 100%;
        overflow-x: auto;
      }
      .ow-svg {
        display: block;
        width: 100%;
        min-width: 520px;
        height: auto;
        background: var(--bg-code, #0b0f14);
        border: 1px solid var(--border-soft, #1d2635);
        border-radius: 8px;
      }
      .ow-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
        gap: 8px;
      }
      .ow-kpi {
        background: var(--bg, #0d1117);
        border: 1px solid var(--border-soft, #1d2635);
        border-radius: 8px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .ow-kpi span {
        font-size: 11px;
        color: var(--text-muted, #8b9ab0);
      }
      .ow-kpi strong {
        font-family: var(--font-mono, monospace);
        font-size: 14px;
        color: var(--accent, #58a6ff);
      }
      .ow-kpi small {
        font-size: 10.5px;
        color: var(--text-dim, #627086);
      }
      .ow-note {
        background: var(--bg-code, #0b0f14);
        border: 1px solid var(--border-soft, #1d2635);
        border-left: 3px solid var(--accent, #58a6ff);
        border-radius: 7px;
        padding: 8px 11px;
        font-size: 12px;
        line-height: 1.55;
        color: var(--text-muted, #8b9ab0);
      }
      .ow-note b, .ow-note code {
        color: var(--text, #e6edf3);
      }
      .ow-note code {
        font-family: var(--font-mono, monospace);
        font-size: 11.2px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--bg-panel, #161d27);
        border: 1px solid var(--border-soft, #1d2635);
      }
      .ow-note.is-danger {
        border-left-color: var(--danger, #f85149);
        background: rgba(248, 81, 73, 0.09);
      }
      .ow-note.is-ok {
        border-left-color: var(--ok, #3fb950);
      }
      .ow-split {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .ow-pane-card {
        background: var(--bg, #0d1117);
        border: 1px solid var(--border, #263142);
        border-radius: 8px;
        padding: 10px 12px;
      }
      .ow-pane-ttl {
        font-weight: 700;
        font-size: 12.2px;
        margin-bottom: 6px;
        color: var(--text, #e6edf3);
      }
      @media (max-width: 720px) {
        .ow-split { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  function shell(badge, title, subtitle) {
    return `<div class="ow-shell">
      <div class="ow-head">
        <div class="ow-head-left">
          <span class="ow-badge">${esc(badge)}</span>
          <span class="ow-title">${esc(title)}</span>
        </div>
        ${subtitle ? `<span class="ow-sub">${esc(subtitle)}</span>` : ""}
      </div>
      <div class="ow-body"></div>
    </div>`;
  }

  const REGISTRY = {};

  // =========================================================================
  // 1. rvq-asymmetry
  // =========================================================================
  REGISTRY["rvq-asymmetry"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 01", "VQ / RVQ 帧率压缩与 Slow vs Fast AR 不对称计算器", "24 kHz → 12.5 Hz (1920:1)");
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>采样率 (Sample Rate)</span><strong data-out="sr">24 kHz</strong></div>
            <div class="ow-chips" data-group="sr">
              <button type="button" class="ow-btn" data-val="16">16 kHz</button>
              <button type="button" class="ow-btn active" data-val="24">24 kHz</button>
              <button type="button" class="ow-btn" data-val="48">48 kHz</button>
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>Codec 帧率 (Frame Rate)</span><strong data-out="fps">12.5 Hz</strong></div>
            <div class="ow-chips" data-group="fps">
              <button type="button" class="ow-btn active" data-val="12.5">12.5 Hz</button>
              <button type="button" class="ow-btn" data-val="25">25 Hz</button>
              <button type="button" class="ow-btn" data-val="50">50 Hz</button>
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>RVQ 码本深度 (Depth)</span><strong data-out="rvq">10 层</strong></div>
            <div class="ow-chips" data-group="rvq">
              <button type="button" class="ow-btn" data-val="8">8 层 (vLLM Qwen3)</button>
              <button type="button" class="ow-btn active" data-val="10">10 层 (S2 Pro)</button>
              <button type="button" class="ow-btn" data-val="16">16 层 (16-RVQ)</button>
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>音频时长</span><strong data-out="dur">5.0 s</strong></div>
            <input type="range" min="2" max="30" step="1" value="5" data-input="dur"/>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { sr: 24, fps: 12.5, rvq: 10, dur: 5 };

      function draw() {
        const samples = Math.round(state.sr * 1000 * state.dur);
        const compRatio = Math.round((state.sr * 1000) / state.fps);
        const msPerFrame = 1000 / state.fps;
        const frames = Math.ceil(state.dur * state.fps);
        const totalCodes = frames * state.rvq;
        // Reference text rate ~3.5 tok/s -> frames/text ratio
        const refTextTok = Math.max(1, Math.round(state.dur * 3.5));
        const frameVsText = frames / refTextTok;
        const codeVsText = totalCodes / refTextTok;
        // Slow AR Paged KV grows O(frames), Fast AR Static KV is fixed length (rvq + 1)
        const fastStaticLen = state.rvq + 1;
        const slowToFastLenRatio = frames / fastStaticLen;

        body.querySelector('[data-out="sr"]').textContent = `${state.sr} kHz`;
        body.querySelector('[data-out="fps"]').textContent = `${state.fps} Hz (${msPerFrame.toFixed(0)} ms/帧)`;
        body.querySelector('[data-out="rvq"]').textContent = `${state.rvq} 层`;
        body.querySelector('[data-out="dur"]').textContent = `${state.dur} s`;

        // Build clean SVG showing PCM -> Codec RVQ matrix + KV asymmetry bars
        const W = 768, H = 188;
        const visCols = Math.min(20, frames);
        const colW = 14, colGap = 3;
        const gridX = 192, gridY = 34;
        const layerH = Math.max(5, Math.min(11, Math.floor(110 / state.rvq)));
        let cells = "";
        for (let c = 0; c < visCols; c++) {
          const x = gridX + c * (colW + colGap);
          for (let r = 0; r < state.rvq; r++) {
            const y = gridY + r * (layerH + 2);
            const isL0 = r === 0;
            const fill = isL0 ? "var(--ev-b)" : r <= 2 ? "var(--ev-a)" : "var(--ev-c)";
            const op = isL0 ? 0.92 : Math.max(0.28, 0.78 - r * 0.045);
            cells += `<rect x="${x}" y="${y}" width="${colW}" height="${layerH}" rx="2" fill="${fill}" opacity="${op.toFixed(2)}"/>`;
          }
        }
        // Wave polyline on left
        let wavePts = [];
        for (let i = 0; i <= 40; i++) {
          const x = 18 + i * 3.2;
          const y = 92 + Math.sin(i * 0.9) * 26 * Math.cos(i * 0.23);
          wavePts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const slowBarW = Math.min(168, Math.max(20, (frames / Math.max(frames, fastStaticLen)) * 168));
        const fastBarW = Math.min(168, Math.max(12, (fastStaticLen / Math.max(frames, fastStaticLen)) * 168));

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="RVQ 压缩与 KV 不对称视图">
            <text x="16" y="22" font-size="11" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">原始 PCM (${samples.toLocaleString()} 点)</text>
            <rect x="14" y="34" width="136" height="114" rx="7" fill="var(--bg-panel)" stroke="var(--border)"/>
            <polyline points="${wavePts.join(" ")}" fill="none" stroke="var(--ev-d)" stroke-width="1.8"/>
            <text x="82" y="166" font-size="10.2" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">${compRatio}:1 帧压缩 →</text>

            <text x="${gridX}" y="22" font-size="11" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">RVQ 帧网格（展示 ${visCols}/${frames} 帧 × ${state.rvq} 码本）</text>
            ${cells}
            <text x="${gridX}" y="168" font-size="9.6" fill="var(--ev-b)" style="font-family:var(--font-sans)">■ L0 语义主干 (Slow/Talker)</text>
            <text x="${gridX + 162}" y="168" font-size="9.6" fill="var(--ev-c)" style="font-family:var(--font-sans)">■ L1..L${state.rvq - 1} 声学残差 (Fast/MTP)</text>

            <line x1="546" y1="18" x2="546" y2="174" stroke="var(--border-soft)" stroke-dasharray="3 3"/>
            <text x="560" y="22" font-size="11" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">KV 序列长度对比</text>
            <text x="560" y="54" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">Slow AR Paged KV (O(T))</text>
            <rect x="560" y="61" width="${slowBarW.toFixed(1)}" height="18" rx="4" fill="var(--ev-b)"/>
            <text x="560" y="94" font-size="10.2" font-weight="700" fill="var(--ev-b)" style="font-family:var(--font-mono)">${frames} 帧 (随句长线性增长)</text>

            <text x="560" y="118" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">Fast AR Static KV (帧内恒定)</text>
            <rect x="560" y="125" width="${fastBarW.toFixed(1)}" height="18" rx="4" fill="var(--ev-a)"/>
            <text x="560" y="158" font-size="10.2" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-mono)">恒长 ${fastStaticLen} (每帧 .zero_())</text>
          </svg>
        `;

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>时域压缩比</span><strong>${compRatio}:1</strong><small>${msPerFrame.toFixed(0)} ms / 帧</small></div>
          <div class="ow-kpi"><span>Codec 帧数 / 总码本数</span><strong>${frames} / ${totalCodes.toLocaleString()}</strong><small>${state.dur}s × ${state.fps}Hz × ${state.rvq}</small></div>
          <div class="ow-kpi"><span>音文 Token 膨胀倍率</span><strong>${frameVsText.toFixed(1)}× / ${codeVsText.toFixed(0)}×</strong><small>帧数 / 全码本 vs ~${refTextTok} 文本 tok</small></div>
          <div class="ow-kpi"><span>Slow : Fast KV 长度比</span><strong>${slowToFastLenRatio.toFixed(1)} : 1</strong><small>Paged(${frames}) vs Static(${fastStaticLen})</small></div>
        `;

        body.querySelector("[data-note]").innerHTML =
          `<b>第一性原理洞察：</b>在 <code>24 kHz / 12.5 Hz</code> 下压缩比为 <b>1920:1</b>（5 s = 120,000 采样 → 63 帧）。实测 Qwen2.5-Omni 视频基准中音频 token 均值 <b>545.4</b> 为文本 <b>150.9</b> 的 <b>3.6×</b>，导致 Talker 占总延迟 >70%–80%；同时 Slow AR 需动态 Paged KV，而 Fast AR/MTP 仅需恒长 <code>${fastStaticLen}</code> 的 Static KV，直接决定了“4 可统一 vs 2 必须差异化”的框架边界。`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = Number(btn.dataset.val);
          grp.querySelectorAll(".ow-btn").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.querySelector('[data-input="dur"]').addEventListener("input", (e) => {
        state.dur = Number(e.target.value);
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 2. async-chunk-gantt
  // =========================================================================
  REGISTRY["async-chunk-gantt"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 04", "Qwen3-Omni 6 层递进优化时间轴与实测性能阶梯", "3×GPU · Seed-TTS EN · 60 个博客实测点");
      const body = root.querySelector(".ow-body");

      // Exact verified data from 2026-07 blog Table A (Figs 7-9 SVG)
      const STAGES = [
        {
          idx: 0,
          name: "① Baseline Batch",
          short: "Batch",
          metrics: { 1: { qps: 0.29, ttfp: 3456, rtf: 0.82 }, 16: { qps: 0.55, ttfp: 6377, rtf: 0.93 }, 32: { qps: 1.09, ttfp: 5824, rtf: 0.99 }, 64: { qps: 2.16, ttfp: 5884, rtf: 1.15 } },
          gap: "同步阶段屏障 + Python eager 发射税",
          note: "三阶段独立设置 <code>max_num_seqs=64</code>，但 Thinker 全量完结才启动 Talker、Talker 完结才启动 Code2Wav，<code>c=64</code> 下 RTF 1.15 慢于实时。",
        },
        {
          idx: 1,
          name: "② + CUDA Graph",
          short: "+Graph",
          metrics: { 1: { qps: 1.34, ttfp: 745, rtf: 0.19 }, 16: { qps: 2.74, ttfp: 1624, rtf: 0.27 }, 32: { qps: 5.72, ttfp: 1932, rtf: 0.38 }, 64: { qps: 8.60, ttfp: 2790, rtf: 0.59 } },
          gap: "三阶段差异化录图（单步吞吐 +299%）",
          note: "Thinker/Talker 外层 <code>CUDAGraphWrapper</code> + 5L Predictor <code>torch.compile(epilogue_fusion=False)</code> + Code2Wav <code>CUDAGraphDecoderWrapper</code> 形状桶，RTF 首次降至 0.59 快于实时。",
        },
        {
          idx: 2,
          name: "③ + Async Chunk",
          short: "+AsyncChunk",
          metrics: { 1: { qps: 1.67, ttfp: 129, rtf: 0.16 }, 16: { qps: 3.01, ttfp: 315, rtf: 0.29 }, 32: { qps: 5.69, ttfp: 425, rtf: 0.39 }, 64: { qps: 9.30, ttfp: 655, rtf: 0.63 } },
          gap: "同步载荷物化气泡 ~2.8 ms / step",
          note: "<code>_prewarm_async_chunk_stages</code> 预热占位，首块 4 帧（ramp <code>[1,2,4,8,16,25]</code>）/ 稳态 25+25 左上下文；<code>c=64</code> TTFP 暴降 <b>77%</b>（2790→655 ms），但同步载荷构造令 RTF 小幅反弹至 0.63。",
        },
        {
          idx: 3,
          name: "④ + Async Output",
          short: "+AsyncOut",
          metrics: { 1: { qps: 1.91, ttfp: 121, rtf: 0.14 }, 16: { qps: 3.49, ttfp: 279, rtf: 0.23 }, 32: { qps: 6.55, ttfp: 433, rtf: 0.31 }, 64: { qps: 11.3, ttfp: 631, rtf: 0.47 } },
          gap: "步间气泡 2.8 ms → 41 µs (~68×)",
          note: "<code>OmniAsyncOutput</code> + <code>NativeOutputWorker</code> 环形槽异步 D2H，消除 Talker 步间 2.8 ms 空洞，<code>c=64</code> 吞吐跃升 <b>+22%</b>、RTF 降 <b>25%</b>（0.63→0.47）。",
        },
        {
          idx: 4,
          name: "⑤ + 2× Replicas",
          short: "+2×Rep",
          metrics: { 1: { qps: 1.90, ttfp: 129, rtf: 0.13 }, 16: { qps: 3.60, ttfp: 280, rtf: 0.23 }, 32: { qps: 6.77, ttfp: 409, rtf: 0.31 }, 64: { qps: 11.7, ttfp: 632, rtf: 0.47 } },
          gap: "GPU 0: 1×Thinker · GPU 1/2: 2×Talker/Code2Wav",
          note: "相对基线 <code>c=64</code> 达 <b>5.42×</b>、<code>c=32</code> 达 <b>6.21×</b>、TTFP 累计降 <b>89.3%</b>。注意 Table 7 警示：在 3×H100 固定长 2500/900 负载 <code>C=32</code> 时瓶颈会回迁至单卡 Thinker（RTF 0.630→0.732）。",
        },
        {
          idx: 5,
          name: "⑥ + Hot-Path Cleanup",
          short: "+HotPath",
          metrics: null, // Separate verified long-context single-request benchmark!
          gap: "O(L)→O(1) 单行 embed.decode + 重写 Code Predictor",
          note: "<b>独立专项口径（长上下文单请求测试，非 Table A 并发矩阵）：</b>PR #3007/#3164/#3878 六项热路径清理使 E2EL <b>21.28 s → 7.37 s (-65.4% / 2.89×)</b>，TTFP <b>3197 → 1796 ms (-43.8%)</b>，RTF <b>0.71 → 0.28 (-60.6%)</b>。",
        },
      ];

      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-field" style="flex:1 1 380px">
            <div class="ow-field-top"><span>选择递进优化层（Layer 1 → 6）</span></div>
            <div class="ow-chips" data-group="stage">
              ${STAGES.map((st, i) => `<button type="button" class="ow-btn${i === 4 ? " active" : ""}" data-val="${i}">${esc(st.name)}</button>`).join("")}
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>并发度 (Concurrency)</span></div>
            <div class="ow-chips" data-group="conc">
              ${[1, 16, 32, 64].map((c) => `<button type="button" class="ow-btn${c === 64 ? " active" : ""}" data-val="${c}">c=${c}</button>`).join("")}
            </div>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { stage: 4, conc: 64 };

      function draw() {
        const st = STAGES[state.stage];
        const base = STAGES[0].metrics[state.conc];
        const m = st.metrics ? st.metrics[state.conc] : null;

        // Draw SVG Gantt timeline representing pipeline concurrency behavior at selected stage
        const W = 720, H = 196;
        const x0 = 112, xEnd = 696, span = xEnd - x0;
        let bars = "";
        let ttfpX = x0 + 520;

        if (state.stage === 0 || state.stage === 1) {
          // Sequential barrier pipeline
          const scale = state.stage === 0 ? 1.0 : 0.48;
          const t0w = 190 * scale, t1w = 270 * scale, t2w = 100 * scale;
          bars += `<rect x="${x0}" y="30" width="${t0w}" height="28" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.3"/>`;
          bars += `<text x="${x0 + t0w / 2}" y="48" font-size="10.2" font-weight="700" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Thinker 全量</text>`;
          bars += `<line x1="${x0 + t0w}" y1="58" x2="${x0 + t0w}" y2="74" stroke="var(--danger)" stroke-dasharray="3 2" stroke-width="1.4"/>`;
          bars += `<rect x="${x0 + t0w}" y="74" width="${t1w}" height="28" rx="5" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.3"/>`;
          bars += `<text x="${x0 + t0w + t1w / 2}" y="92" font-size="10.2" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Talker 全量 (阻塞等待)</text>`;
          bars += `<line x1="${x0 + t0w + t1w}" y1="102" x2="${x0 + t0w + t1w}" y2="118" stroke="var(--danger)" stroke-dasharray="3 2" stroke-width="1.4"/>`;
          bars += `<rect x="${x0 + t0w + t1w}" y="118" width="${t2w}" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.3"/>`;
          bars += `<text x="${x0 + t0w + t1w + t2w / 2}" y="136" font-size="10" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Code2Wav</text>`;
          ttfpX = x0 + t0w + t1w + 20;
        } else {
          // Overlapped async chunk pipeline!
          const hasAsyncOut = state.stage >= 3;
          const hasRep = state.stage >= 4;
          const hasHot = state.stage >= 5;
          const gapPx = hasAsyncOut ? 3 : 14;
          const chunkCount = hasHot ? 6 : 6;
          const cw = hasHot ? 54 : 62;
          // Thinker incremental chunks
          for (let i = 0; i < chunkCount; i++) {
            const cx = x0 + i * (cw * 0.72 + 4);
            bars += `<rect x="${cx}" y="30" width="${cw * 0.72}" height="26" rx="4" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.1"/>`;
            bars += `<text x="${cx + cw * 0.36}" y="47" font-size="9.5" font-weight="700" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">${hasHot ? "d" + i : "T" + i}</text>`;
          }
          // Talker chunks (1 lane or 2 replica lanes)
          const tStart = x0 + 36;
          for (let i = 0; i < chunkCount; i++) {
            const lane = hasRep ? i % 2 : 0;
            const cx = hasRep ? tStart + Math.floor(i / 2) * (cw + gapPx) + lane * 26 : tStart + i * (cw + gapPx);
            const cy = hasRep ? (lane === 0 ? 68 : 92) : 74;
            const ch = hasRep ? 20 : 26;
            bars += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="4" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.1"/>`;
            bars += `<text x="${cx + cw / 2}" y="${cy + ch / 2 + 3.5}" font-size="9.2" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">${i === 0 ? "4f首" : "25f"}${hasRep ? "·R" + lane : ""}</text>`;
            if (!hasAsyncOut && i < chunkCount - 1) {
              bars += `<rect x="${cx + cw}" y="${cy + 3}" width="${gapPx}" height="${ch - 6}" fill="rgba(248,81,73,0.35)"/>`;
            }
          }
          // Code2Wav chunks
          const vStart = tStart + cw + 6;
          for (let i = 0; i < chunkCount; i++) {
            const lane = hasRep ? i % 2 : 0;
            const cx = hasRep ? vStart + Math.floor(i / 2) * (cw + gapPx) + lane * 26 : vStart + i * (cw + gapPx);
            const cy = hasRep ? (lane === 0 ? 122 : 144) : 124;
            const ch = hasRep ? 19 : 26;
            bars += `<rect x="${cx}" y="${cy}" width="${cw * 0.78}" height="${ch}" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.1"/>`;
            bars += `<text x="${cx + cw * 0.39}" y="${cy + ch / 2 + 3.5}" font-size="9" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">PCM${i}</text>`;
          }
          ttfpX = vStart + cw * 0.78;
        }

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Qwen3-Omni 三阶段流水线甘特图">
            <text x="14" y="47" font-size="10.8" font-weight="700" fill="var(--ev-b)" style="font-family:var(--font-mono)">S0 Thinker</text>
            <text x="14" y="92" font-size="10.8" font-weight="700" fill="var(--ev-c)" style="font-family:var(--font-mono)">S1 Talker</text>
            <text x="14" y="140" font-size="10.8" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-mono)">S2 Code2Wav</text>
            <line x1="${x0}" y1="18" x2="${x0}" y2="170" stroke="var(--border)"/>
            <line x1="${x0}" y1="170" x2="${xEnd}" y2="170" stroke="var(--border)"/>
            ${bars}
            <line x1="${ttfpX}" y1="18" x2="${ttfpX}" y2="170" stroke="var(--ev-d)" stroke-width="1.8" stroke-dasharray="4 2"/>
            <text x="${Math.min(xEnd - 4, ttfpX + 6)}" y="24" font-size="10" font-weight="700" fill="var(--ev-d)" style="font-family:var(--font-mono)">⚡ TTFP 首包音频${m ? `: ${m.ttfp} ms` : ": 1796 ms (-43.8%)"}</text>
            <text x="${x0}" y="186" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-sans)">关键状态：${esc(st.gap)}</text>
          </svg>
        `;

        if (m) {
          const qpsGain = (m.qps / base.qps).toFixed(2);
          const ttfpDrop = ((1 - m.ttfp / base.ttfp) * 100).toFixed(1);
          const rtfDrop = ((1 - m.rtf / base.rtf) * 100).toFixed(1);
          body.querySelector("[data-kpis]").innerHTML = `
            <div class="ow-kpi"><span>Throughput (c=${state.conc})</span><strong>${m.qps} req/s</strong><small>相对 Batch: ${qpsGain}×</small></div>
            <div class="ow-kpi"><span>Mean Audio TTFP</span><strong>${m.ttfp} ms</strong><small>${state.stage === 0 ? "基线" : `下降 ${ttfpDrop}%`}</small></div>
            <div class="ow-kpi"><span>Mean Audio RTF</span><strong style="color:${m.rtf < 1 ? "var(--ok)" : "var(--danger)"}">${m.rtf.toFixed(2)}</strong><small>${m.rtf < 1 ? "快于实时 (<1.0)" : "慢于实时"} · ${state.stage === 0 ? "基线" : `降 ${rtfDrop}%`}</small></div>
            <div class="ow-kpi"><span>Talker 步间气泡</span><strong>${state.stage >= 3 ? "~41 µs" : state.stage === 2 ? "~2.8 ms" : "阶段屏障"}</strong><small>${state.stage >= 3 ? "Async Output 缩减 ~68×" : "同步等待"}</small></div>
          `;
        } else {
          body.querySelector("[data-kpis]").innerHTML = `
            <div class="ow-kpi"><span>长上下文 E2EL</span><strong>21.28 → 7.37 s</strong><small>-65.4% (2.89×)</small></div>
            <div class="ow-kpi"><span>长上下文 TTFP</span><strong>3197 → 1796 ms</strong><small>-43.8%</small></div>
            <div class="ow-kpi"><span>长上下文 RTF</span><strong style="color:var(--ok)">0.71 → 0.28</strong><small>-60.6%</small></div>
            <div class="ow-kpi"><span>Chunk0 后传输</span><strong>O(1) / step</strong><small>单行 embed.decode</small></div>
          `;
        }
        body.querySelector("[data-note]").innerHTML = st.note;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = Number(btn.dataset.val);
          grp.querySelectorAll(".ow-btn").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      draw();
    },
  };

  // =========================================================================
  // 3. step-cb-timeline
  // =========================================================================
  REGISTRY["step-cb-timeline"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 05", "Diffusion Continuous Batching：Request-Level vs Step-Level 动态插队对比", "StepScheduler 7-Step Tick");
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>请求到达错峰间隔 (steps)</span><strong data-out="stagger">6 步</strong></div>
            <input type="range" min="2" max="14" step="2" value="6" data-input="stagger"/>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>R0 长请求总去噪步数</span><strong data-out="r0steps">50 步</strong></div>
            <input type="range" min="30" max="60" step="5" value="50" data-input="r0steps"/>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>并发上限 max_num_seqs</span><strong data-out="maxb">4</strong></div>
            <div class="ow-chips" data-group="maxb">
              <button type="button" class="ow-btn" data-val="2">max_num_seqs=2</button>
              <button type="button" class="ow-btn active" data-val="4">max_num_seqs=4</button>
            </div>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { stagger: 6, r0steps: 50, maxb: 4 };

      function simulate() {
        const reqs = [
          { id: "R0", arrive: 0, steps: state.r0steps, color: "var(--ev-b)" },
          { id: "R1", arrive: state.stagger, steps: 20, color: "var(--ev-a)" },
          { id: "R2", arrive: state.stagger * 2, steps: 30, color: "var(--ev-c)" },
          { id: "R3", arrive: state.stagger * 3, steps: 20, color: "var(--ev-d)" },
        ];

        // Mode A: Request-level CB (wave-based, cannot join running wave; all in wave wait for max step in wave)
        const reqRes = [];
        let tWave = 0;
        const pendingReq = reqs.map((r) => ({ ...r }));
        while (pendingReq.length) {
          const ready = pendingReq.filter((r) => r.arrive <= tWave);
          if (!ready.length) {
            tWave = pendingReq[0].arrive;
            continue;
          }
          const batch = ready.slice(0, state.maxb);
          const waveSteps = Math.max(...batch.map((r) => r.steps));
          batch.forEach((r) => {
            reqRes.push({ ...r, start: tWave, end: tWave + waveSteps, wait: tWave - r.arrive });
            const idx = pendingReq.indexOf(r);
            if (idx >= 0) pendingReq.splice(idx, 1);
          });
          tWave += waveSteps;
        }

        // Mode B: Step-level CB (dynamic join at next tick, immediate retire upon steps done)
        const stepRes = reqs.map((r) => ({ ...r, start: -1, end: -1, rem: r.steps }));
        let t = 0;
        const active = [];
        while (stepRes.some((r) => r.rem > 0)) {
          // Admit ready requests up to maxb
          stepRes.forEach((r) => {
            if (r.start === -1 && r.arrive <= t && active.length < state.maxb) {
              r.start = t;
              active.push(r);
            }
          });
          if (!active.length) {
            t++;
            continue;
          }
          // Advance 1 denoising tick for all active
          t++;
          for (let i = active.length - 1; i >= 0; i--) {
            active[i].rem--;
            if (active[i].rem === 0) {
              active[i].end = t;
              active.splice(i, 1);
            }
          }
        }
        stepRes.forEach((r) => (r.wait = r.start - r.arrive));
        return { reqRes, stepRes, reqSpan: Math.max(...reqRes.map((r) => r.end)), stepSpan: Math.max(...stepRes.map((r) => r.end)) };
      }

      function draw() {
        body.querySelector('[data-out="stagger"]').textContent = `${state.stagger} 步`;
        body.querySelector('[data-out="r0steps"]').textContent = `${state.r0steps} 步`;
        body.querySelector('[data-out="maxb"]').textContent = String(state.maxb);

        const sim = simulate();
        const maxT = Math.max(sim.reqSpan, sim.stepSpan, 1);
        const W = 768, H = 248;
        const x0 = 68, xW = 582;
        const sx = (t) => x0 + (t / maxT) * xW;

        const renderTrack = (list, yOffset, title, tagColor) => {
          let g = `<text x="12" y="${yOffset - 6}" font-size="11" font-weight="700" fill="${tagColor}" style="font-family:var(--font-sans)">${esc(title)}</text>`;
          list.forEach((r, idx) => {
            const y = yOffset + idx * 22;
            g += `<text x="14" y="${y + 13}" font-size="10.2" font-weight="700" fill="var(--text-muted)" style="font-family:var(--font-mono)">${r.id}(${r.steps})</text>`;
            const ax = sx(r.arrive), stx = sx(r.start), enx = sx(r.end);
            if (r.wait > 0) {
              g += `<rect x="${ax.toFixed(1)}" y="${y + 3}" width="${Math.max(2, stx - ax).toFixed(1)}" height="12" rx="2" fill="rgba(248,81,73,0.22)" stroke="var(--danger)" stroke-dasharray="2 2"/>`;
            }
            g += `<rect x="${stx.toFixed(1)}" y="${y + 1}" width="${Math.max(4, enx - stx).toFixed(1)}" height="16" rx="4" fill="${r.color}" opacity="0.86"/>`;
            g += `<text x="${(enx + 6).toFixed(1)}" y="${y + 13}" font-size="9.5" fill="var(--text-muted)" style="font-family:var(--font-mono)">+${r.wait}w → T${r.end}</text>`;
          });
          return g;
        };

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Request-Level vs Step-Level CB 对比甘特图">
            ${renderTrack(sim.reqRes, 24, `A. Request-Level CB (step_execution=False) · 总跨度 ${sim.reqSpan} ticks（红色虚框=队头阻塞等待）`, "var(--danger)")}
            <line x1="12" y1="124" x2="${W - 12}" y2="124" stroke="var(--border-soft)" stroke-dasharray="4 3"/>
            ${renderTrack(sim.stepRes, 146, `B. Step-Level CB (step_execution=True) · 总跨度 ${sim.stepSpan} ticks（步边界即时插队 + 完成即刻退休）`, "var(--ev-a)")}
          </svg>
        `;

        const avgReqWait = sim.reqRes.reduce((s, r) => s + r.wait, 0) / sim.reqRes.length;
        const avgStepWait = sim.stepRes.reduce((s, r) => s + r.wait, 0) / sim.stepRes.length;
        const spanSave = ((1 - sim.stepSpan / sim.reqSpan) * 100).toFixed(1);

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>Request-Level 平均等待</span><strong style="color:var(--danger)">${avgReqWait.toFixed(1)} ticks</strong><small>总跨度 ${sim.reqSpan} ticks</small></div>
          <div class="ow-kpi"><span>Step-Level 平均等待</span><strong style="color:var(--ok)">${avgStepWait.toFixed(1)} ticks</strong><small>总跨度 ${sim.stepSpan} ticks (省 ${spanSave}%)</small></div>
          <div class="ow-kpi"><span>H100 实测吞吐增益</span><strong>1.98×</strong><small>Qwen-Image 512²/20s C=1→8 (0.412→0.816)</small></div>
          <div class="ow-kpi"><span>H100 峰值显存变化</span><strong>+5 MiB</strong><small>55,147 → 55,152 MiB (近零增长)</small></div>
        `;
        body.querySelector("[data-note]").innerHTML =
          `<b>工程边界提醒：</b>Step-Level CB 通过 4 方法合约（<code>prepare_encode / denoise_step / step_scheduler / post_decode</code>）与 <code>StepRequestState</code> 实现异构步数零泄漏混批；但当前 <code>step_execution=True</code> <b>暂不支持 Diffusion Cache 与 <code>mp</code> 异步 D2H 输出泵</b>，且原生仍受不同分辨率分组限制（需叠加 Ch 06 MixFusion 破除）。`;
      }

      body.querySelectorAll("input[type='range']").forEach((inp) => {
        inp.addEventListener("input", () => {
          state[inp.dataset.input] = Number(inp.value);
          draw();
        });
      });
      body.querySelector('[data-group="maxb"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-val]");
        if (!btn) return;
        state.maxb = Number(btn.dataset.val);
        body.querySelectorAll('[data-group="maxb"] .ow-btn').forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 4. mixfusion-gcd
  // =========================================================================
  REGISTRY["mixfusion-gcd"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 06", "MixFusion GCD 零填充切块、预算门控与 3 路 Attention 路由台", "patch=16 px · min_chunk=256 · max_chunks=128");
      const body = root.querySelector(".ow-body");

      const RES_PRESETS = [
        { id: "512", label: "512×512", w: 512, h: 512, tok: 1024, color: "var(--ev-d)" },
        { id: "768", label: "768×768", w: 768, h: 768, tok: 2304, color: "var(--ev-c)" },
        { id: "1024x768", label: "1024×768", w: 1024, h: 768, tok: 3072, color: "var(--ev-a)" },
        { id: "768x1024", label: "768×1024", w: 768, h: 1024, tok: 3072, color: "var(--ev-c)" },
        { id: "1024", label: "1024×1024", w: 1024, h: 1024, tok: 4096, color: "var(--ev-b)" },
        { id: "1328", label: "1328×1328 (6889 互质!)", w: 1328, h: 1328, tok: 6889, color: "var(--danger)", trap: true },
        { id: "1536", label: "1536×1536", w: 1536, h: 1536, tok: 9216, color: "var(--ev-b)" },
      ];

      const selected = new Set(["1024", "1024x768", "768x1024"]);
      let backend = "cuda";
      let pr11865 = true;
      const TEXT_LEN = 128;

      body.innerHTML = `
        <div class="ow-field">
          <div class="ow-field-top"><span>勾选混批图像分辨率（点击切换 2–4 张；试着勾选 1328×1328 触发门控拦截！）</span></div>
          <div class="ow-chips" data-group="res">
            ${RES_PRESETS.map((r) => `<button type="button" class="ow-btn${r.trap ? " warn" : ""}${selected.has(r.id) ? " active" : ""}" data-res="${r.id}">${esc(r.label)}</button>`).join("")}
          </div>
        </div>
        <div class="ow-ctrl-row">
          <div class="ow-field">
            <div class="ow-field-top"><span>Attention 后端</span></div>
            <div class="ow-chips" data-group="backend">
              <button type="button" class="ow-btn active" data-val="cuda">CUDA FlashAttention (Varlen)</button>
              <button type="button" class="ow-btn" data-val="ascend">Ascend 910B1 FLASH_ATTN (Mask 分桶)</button>
              <button type="button" class="ow-btn" data-val="nomask">Fixed-Length 无 Mask</button>
            </div>
          </div>
          <label class="ow-chk"><input type="checkbox" data-chk="pr" checked/><span>启用 PR #11865 同图长直连快路径</span></label>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      function draw() {
        const items = RES_PRESETS.filter((r) => selected.has(r.id));
        const toks = items.map((r) => r.tok);
        const chunkSize = gcdList(toks);
        const totalTok = toks.reduce((a, b) => a + b, 0);
        const chunkCount = Math.round(totalTok / chunkSize);
        const fits = chunkSize >= 256 && chunkCount <= 128;
        const maxTok = Math.max(...toks);
        const paddedTotal = maxTok * items.length;
        const savedPct = paddedTotal > 0 ? ((1 - totalTok / paddedTotal) * 100) : 0;

        // Compute cu_seqlens
        const cuSeqlens = [0];
        items.forEach((it) => cuSeqlens.push(cuSeqlens[cuSeqlens.length - 1] + it.tok + TEXT_LEN));

        // Check unique image lengths for Ascend bucketing / PR #11865
        const buckets = new Map();
        items.forEach((it) => {
          buckets.set(it.tok, (buckets.get(it.tok) || 0) + 1);
        });
        const allSameLen = buckets.size === 1;

        // Build visual SVG (2-line attention banner prevents right-edge clipping even with 4–5 resolutions)
        const W = 768, H = 186;
        let inner = "";
        if (!fits) {
          inner += `<rect x="18" y="22" width="${W - 36}" height="142" rx="8" fill="rgba(248,81,73,0.12)" stroke="var(--danger)" stroke-width="1.6" stroke-dasharray="5 3"/>`;
          inner += `<text x="${W / 2}" y="66" font-size="14" font-weight="700" fill="var(--danger)" text-anchor="middle" style="font-family:var(--font-sans)">✕ fits_chunk_budget 门控拒绝该混合批（Fail-Closed）</text>`;
          inner += `<text x="${W / 2}" y="96" font-size="11.2" fill="var(--text)" text-anchor="middle" style="font-family:var(--font-mono)">gcd(${toks.join(", ")}) = ${chunkSize} (< 256) · chunk_count = ${chunkCount.toLocaleString()} (> 128)</text>`;
          inner += `<text x="${W / 2}" y="124" font-size="10.8" fill="var(--text-muted)" text-anchor="middle" style="font-family:var(--font-sans)">移除互质分辨率（如 1328²=83×83=6889）后单调安全恢复大 GCD 分块</text>`;
        } else {
          const maxShow = Math.min(chunkCount, 24);
          const bx0 = 20, bw = 24, bgap = 4;
          let idx = 0;
          items.forEach((it) => {
            const cnt = Math.round(it.tok / chunkSize);
            for (let k = 0; k < cnt; k++) {
              if (idx < maxShow) {
                const x = bx0 + idx * (bw + bgap);
                inner += `<rect x="${x}" y="42" width="${bw}" height="48" rx="4" fill="${it.color}" opacity="0.82"/>`;
                inner += `<text x="${x + bw / 2}" y="70" font-size="8.8" font-weight="700" fill="#fff" text-anchor="middle" style="font-family:var(--font-mono)">${it.id.slice(0, 4)}</text>`;
              }
              idx++;
            }
          });
          if (chunkCount > maxShow) {
            inner += `<text x="${bx0 + maxShow * (bw + bgap) + 8}" y="70" font-size="10.5" fill="var(--text-muted)" style="font-family:var(--font-mono)">+${chunkCount - maxShow}</text>`;
          }
          inner += `<text x="20" y="28" font-size="11.2" font-weight="700" fill="var(--text)" style="font-family:var(--font-mono)">Packed Tensor 形状: [${chunkCount}, ${chunkSize}, D]（零填充 · 贯穿全部 Linear / MLP / Norm）</text>`;

          // 2-line Attention routing strip
          let routeTitle = "";
          let routeSub = "";
          if (backend === "cuda") {
            routeTitle = "CUDA FlashAttention · 多文档 Varlen 单次 Kernel 硬隔离";
            routeSub = `cu_seqlens = [${cuSeqlens.join(", ")}]（含 ${TEXT_LEN} text tok/req）`;
          } else if (backend === "ascend") {
            if (allSameLen && pr11865) {
              routeTitle = "Ascend 910B1 · PR #11865 同图长直连快路径（零 gather/scatter）";
              routeSub = `同图长 ${toks[0]} tok 直连执行（4×768² 实测 2050.5 → 1608.9 ms, -21.5%）`;
            } else {
              const bStr = Array.from(buckets.entries()).map(([len, c]) => `${len}桶×${c}`).join(" + ");
              routeTitle = "Ascend 910B1 · 图像长度分桶 + 文本缓存 Key Mask";
              routeSub = `分桶：${bStr} · 逐请求独立 batch 行与 2D RoPE`;
            }
          } else {
            routeTitle = "Fixed-Length 无 Mask 兜底路由";
            routeSub = `按 text + img 总长完全一致分组（共 ${buckets.size} 组独立执行）`;
          }
          inner += `<rect x="20" y="106" width="${W - 40}" height="62" rx="6" fill="var(--bg-panel)" stroke="var(--accent)"/>`;
          inner += `<text x="32" y="129" font-size="11" font-weight="700" fill="var(--accent)" style="font-family:var(--font-sans)">Attention 隔离路由 → ${esc(routeTitle)}</text>`;
          inner += `<text x="32" y="152" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-mono)">${esc(routeSub)}</text>`;
        }

        body.querySelector("[data-viz]").innerHTML = `<svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="MixFusion GCD 切块示意图">${inner}</svg>`;

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>GCD 切块行长 C</span><strong style="color:${fits ? "var(--ok)" : "var(--danger)"}">${chunkSize} tok</strong><small>门控要求 C ≥ 256</small></div>
          <div class="ow-kpi"><span>切块总数 N_chunks</span><strong style="color:${fits ? "var(--accent)" : "var(--danger)"}">${chunkCount.toLocaleString()}</strong><small>门控要求 N ≤ 128</small></div>
          <div class="ow-kpi"><span>预算门控状态</span><strong style="color:${fits ? "var(--ok)" : "var(--danger)"}">${fits ? "PASS ✓" : "REJECT ✕"}</strong><small>fits_chunk_budget</small></div>
          <div class="ow-kpi"><span>比 Pad-to-Max 省算力</span><strong>${savedPct.toFixed(1)}%</strong><small>${totalTok.toLocaleString()} vs ${paddedTotal.toLocaleString()} tok</small></div>
        `;

        const noteEl = body.querySelector("[data-note]");
        noteEl.classList.toggle("is-danger", !fits);
        noteEl.classList.toggle("is-ok", fits);
        noteEl.innerHTML = fits
          ? `<b>实测参考（Qwen-Image BF16 TP=1）：</b>H200 单步混合 4 图 <b>793.1 → 684.4 ms (-13.7%)</b>，kernel 启动 -59%，PSNR <b>30.11 dB</b>；Ascend 910B1 单步 <b>2635.0 → 2483.4 ms (-5.8%)</b>，四张 768² 走 PR #11865 直连快路径由 2050.5 降至 <b>1608.9 ms (-21.5%)</b>。`
          : `<b>为何拒绝 <code>1328×1328</code>？</b><code>1328 / 16 = 83</code>（素数），其 token 数 <code>83×83 = 6889</code> 与 1024/3072/4096 互质，导致 GCD 暴跌至 1、碎片化为 ${chunkCount.toLocaleString()} 个单 token 块。MixFusion 坚持 <b>fail-closed</b> 直接拦截，等待独立成批执行。`;
      }

      body.querySelector('[data-group="res"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-res]");
        if (!btn) return;
        const id = btn.dataset.res;
        if (selected.has(id)) {
          if (selected.size <= 2) return; // keep at least 2 resolutions
          selected.delete(id);
        } else {
          if (selected.size >= 4) {
            const first = selected.values().next().value;
            selected.delete(first);
          }
          selected.add(id);
        }
        body.querySelectorAll('[data-res]').forEach((b) => b.classList.toggle("active", selected.has(b.dataset.res)));
        draw();
      });
      body.querySelector('[data-group="backend"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-val]");
        if (!btn) return;
        backend = btn.dataset.val;
        body.querySelectorAll('[data-group="backend"] .ow-btn').forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
      body.querySelector('[data-chk="pr"]').addEventListener("change", (e) => {
        pr11865 = e.target.checked;
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 5. sp-overlap-calc
  // =========================================================================
  REGISTRY["sp-overlap-calc"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 07", "Sequence Parallel 载荷与 CUDA Copy-Engine vs Ascend HCCL 重叠分析器", "sp_size = U × R · 3 MiB / 0.2 ms 守卫");
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>目标硬件路径</span></div>
            <select class="ow-select" data-in="hw">
              <option value="cuda">CUDA H200 · 零 SM Copy-Engine Overlap</option>
              <option value="ascend910">Ascend 910B · 侧流 HCCL Overlap</option>
              <option value="ascendA5">Ascend A5 · 侧流 HCCL (AICPU 模式校验)</option>
            </select>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>ulysses_degree (U)</span><strong data-out="u">4</strong></div>
            <div class="ow-chips" data-group="u">
              ${[1, 2, 4, 8].map((v) => `<button type="button" class="ow-btn${v === 4 ? " active" : ""}" data-val="${v}">U=${v}</button>`).join("")}
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>ring_degree (R)</span><strong data-out="r">1</strong></div>
            <div class="ow-chips" data-group="r">
              ${[1, 2, 4].map((v) => `<button type="button" class="ow-btn${v === 1 ? " active" : ""}" data-val="${v}">R=${v}</button>`).join("")}
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>序列长度 S (tokens)</span><strong data-out="seq">16,384</strong></div>
            <input type="range" min="4096" max="65536" step="4096" value="16384" data-in="seq"/>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>隐藏维 D (BF16 = 2B)</span><strong data-out="dim">3072</strong></div>
            <div class="ow-chips" data-group="dim">
              ${[2048, 3072, 4096, 5120].map((v) => `<button type="button" class="ow-btn${v === 3072 ? " active" : ""}" data-val="${v}">${v}</button>`).join("")}
            </div>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>重叠头分块数 chunks</span><strong data-out="chunks">3</strong></div>
            <input type="range" min="1" max="4" step="1" value="3" data-in="chunks"/>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { hw: "cuda", u: 4, r: 1, seq: 16384, dim: 3072, chunks: 3 };

      function draw() {
        const spSize = state.u * state.r;
        const localSeq = state.seq / spSize;
        // Per-rank tensor size (BF16): localSeq * dim * 2 bytes; Ulysses sends (1/U) slice to each of U peers, split by chunks
        const perPeerTotalMiB = (localSeq * (state.dim / state.u) * 2) / (1024 * 1024);
        const perPeerChunkMiB = perPeerTotalMiB / state.chunks;
        const isAscend = state.hw !== "cuda";
        const skipEvenOverlap = isAscend && state.u > 1 && state.chunks > 1 && perPeerTotalMiB < 3.0;
        const hcclFixedMs = isAscend && state.u > 1 ? state.chunks * 0.2 : 0;

        body.querySelector('[data-out="u"]').textContent = String(state.u);
        body.querySelector('[data-out="r"]').textContent = String(state.r);
        body.querySelector('[data-out="seq"]').textContent = state.seq.toLocaleString();
        body.querySelector('[data-out="dim"]').textContent = String(state.dim);
        body.querySelector('[data-out="chunks"]').textContent = String(state.chunks);

        const W = 720, H = 164;
        let svg = "";
        if (!isAscend) {
          svg += `<text x="16" y="24" font-size="11.2" font-weight="700" fill="var(--ev-a)" style="font-family:var(--font-sans)">NVIDIA CUDA · CEOverlapUlysses（0 SM 抢占 DMA · 对称 cuStreamWriteValue32 / WaitValue32）</text>`;
          svg += `<text x="16" y="64" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>`;
          svg += `<text x="16" y="114" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-mono)">CopyEng</text>`;
          const segW = Math.floor(540 / Math.max(1, state.chunks));
          for (let i = 0; i < state.chunks; i++) {
            const x = 96 + i * (segW + 10);
            svg += `<rect x="${x}" y="96" width="${segW - 6}" height="24" rx="4" fill="var(--ev-d-bg)" stroke="var(--ev-d)"/>`;
            svg += `<text x="${x + (segW - 6) / 2}" y="112" font-size="9.5" font-weight="700" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">DMA C${i} (${perPeerChunkMiB.toFixed(2)} MiB)</text>`;
            const cx = x + 28;
            svg += `<rect x="${cx}" y="46" width="${segW - 6}" height="24" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/>`;
            svg += `<text x="${cx + (segW - 6) / 2}" y="62" font-size="9.5" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn C${i} (100% SM)</text>`;
            svg += `<line x1="${x + segW - 18}" y1="96" x2="${cx + 12}" y2="70" stroke="var(--ev-a)" stroke-width="1.3"/>`;
          }
          svg += `<text x="16" y="148" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">本卡行留计算流防饿死 · Ring 可配 VLLM_OMNI_RING_CE_TRANSPORT=1 走 NVLink 双缓冲 DMA</text>`;
        } else {
          svg += `<text x="16" y="24" font-size="11.2" font-weight="700" fill="${skipEvenOverlap ? "var(--danger)" : "var(--ev-d)"}" style="font-family:var(--font-sans)">Huawei Ascend · NPUOverlapUlysses（侧流 HCCL · 非对称同步：NPU Event 去 / Work.wait() 回）</text>`;
          svg += `<text x="16" y="64" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>`;
          svg += `<text x="16" y="114" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-mono)">SideHCCL</text>`;
          const weights = state.chunks === 3 ? [0.18, 0.64, 0.18] : Array(state.chunks).fill(1 / state.chunks);
          const labels = state.chunks === 3 ? ["2H 首", "10H 主体", "2H 尾"] : weights.map((_, i) => `C${i}`);
          let curX = 96;
          weights.forEach((w, i) => {
            const bw = Math.max(76, Math.floor(w * 530));
            const hcclTxt = bw >= 130 ? `HCCL ${labels[i]} (~0.2ms)` : `HCCL ${labels[i]}`;
            svg += `<rect x="${curX}" y="96" width="${bw}" height="24" rx="4" fill="${skipEvenOverlap ? "rgba(248,81,73,0.16)" : "var(--ev-d-bg)"}" stroke="${skipEvenOverlap ? "var(--danger)" : "var(--ev-d)"}"/>`;
            svg += `<text x="${curX + bw / 2}" y="112" font-size="9.2" font-weight="700" fill="${skipEvenOverlap ? "var(--danger)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">${hcclTxt}</text>`;
            svg += `<rect x="${curX + 20}" y="46" width="${bw}" height="24" rx="4" fill="var(--ev-c-bg)" stroke="var(--ev-c)"/>`;
            svg += `<text x="${curX + 20 + bw / 2}" y="62" font-size="9.2" font-weight="700" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn ${labels[i]}</text>`;
            svg += `<line x1="${curX + 14}" y1="70" x2="${curX + 14}" y2="96" stroke="var(--ev-b)" stroke-width="1.2"/>`;
            svg += `<line x1="${curX + 30}" y1="96" x2="${curX + 38}" y2="70" stroke="var(--danger)" stroke-width="1.4"/>`;
            curX += bw + 12;
          });
          svg += `<text x="16" y="148" font-size="10" fill="${skipEvenOverlap ? "var(--danger)" : "var(--text-muted)"}" style="font-family:var(--font-mono)">${skipEvenOverlap ? "⚠ 单 peer 单张量 < 3 MiB → 自动跳过均分重叠（规避每次 ~0.2 ms HCCL 启动税）" : "蓝线=NPU Event(去) · 红线=Work.wait()(回) · 3 块展示 [2,10,2] 异构分块加速首尾排空"}</text>`;
        }

        body.querySelector("[data-viz]").innerHTML = `<svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="SP 通信计算重叠流水图">${svg}</svg>`;

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>总并行度 sp_size</span><strong>${spSize} 卡</strong><small>U=${state.u} × R=${state.r} · 每卡 ${localSeq.toLocaleString()} tok</small></div>
          <div class="ow-kpi"><span>单 Peer 单张量载荷</span><strong style="color:${skipEvenOverlap ? "var(--danger)" : "var(--accent)"}">${perPeerTotalMiB.toFixed(2)} MiB</strong><small>Ascend 跳过阈值 &lt; 3.0 MiB</small></div>
          <div class="ow-kpi"><span>单 Chunk 载荷</span><strong>${perPeerChunkMiB.toFixed(2)} MiB</strong><small>${state.chunks} 个分块 (BF16)</small></div>
          <div class="ow-kpi"><span>同步机制 / 固定税</span><strong style="font-size:12.5px">${isAscend ? `Work.wait · ~${hcclFixedMs.toFixed(1)}ms` : "0-SM WriteVal32"}</strong><small>${state.hw === "ascendA5" ? "A5 须设 expansion_mode=2" : isAscend ? "单 HCCS 域 ~0.2ms/次" : "零 SM 算力抢占"}</small></div>
        `;

        const noteEl = body.querySelector("[data-note]");
        noteEl.classList.toggle("is-danger", skipEvenOverlap || state.hw === "ascendA5");
        noteEl.innerHTML = state.hw === "ascendA5"
          ? `<b>Ascend A5 硬件互斥红线：</b>A5 上 <code>hccl_expansion_mode=3</code>（AIV 展开）与 Ulysses 重叠互斥，启用侧流重叠必须切换为 <b><code>hccl_expansion_mode=2</code>（AICPU）</b>；且 <code>NPUUlyssesSymmetricMemory</code> 仅限 eager + strict Ulysses (R=A=1) + 满单 HCCS 域 WORLD。`
          : skipEvenOverlap
            ? `<b>触发 3 MiB 跳过守卫：</b>当前单 peer 单张量仅 <b>${perPeerTotalMiB.toFixed(2)} MiB (&lt; 3 MiB)</b>，在单 HCCS 域切分 ${state.chunks} 块将引入 ~${hcclFixedMs.toFixed(1)} ms HCCL 固定启动税得不偿失，系统自动回退非分块传输。`
            : `<b>基准锚点：</b>4×H100 Qwen-Image <code>1536²</code>/35-step <code>C=1</code> 经 <code>Ulysses2+CFG2</code> 由 23.60 s 降至 <b>8.22 s (2.87×)</b> 且省显存 ~10.6 GiB，叠加 Cache-DiT 达 <b>5.20 s (4.54×)</b>；2×H100 Wan2.2-I2V-A14B 经 <code>USP2+HSDP</code> 提速 <b>1.45×</b>。`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = Number(btn.dataset.val);
          grp.querySelectorAll(".ow-btn").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.querySelectorAll("[data-in]").forEach((el) => {
        el.addEventListener("input", () => {
          state[el.dataset.in] = el.tagName === "SELECT" ? el.value : Number(el.value);
          draw();
        });
        el.addEventListener("change", () => {
          state[el.dataset.in] = el.tagName === "SELECT" ? el.value : Number(el.value);
          draw();
        });
      });
      draw();
    },
  };

  // =========================================================================
  // 6. spg-mps-planner
  // =========================================================================
  REGISTRY["spg-mps-planner"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 08", "SPG 同卡多副本（CUDA MPS + CUDA IPC 权重共享）显存与饱和规划器", "1×H200 (141 GB) · 瓶颈迁移预警");
      const body = root.querySelector(".ow-body");

      const MODELS = {
        qwen3tts: {
          name: "Qwen3-TTS 1.7B",
          bound: "Host-dispatch-bound",
          weightsGB: 3.6,
          kvGraphGB: 4.8,
          baseBusy: 27, // Verified 27% GPU-busy at c=16 (155 kernels/step, 7.2ms GPU / 26.9ms wall)
          scaleCurve: [1.0, 1.38, 1.60, 1.66], // r=3 verified 1.60x
          verified: "实测 c=16 下仅 27% GPU-busy（155 kernels/step）；1×H200 3 副本 MPS+IPC 流式吞吐达 1.60×（单卡融合亦击败 2 卡分离 2.61×）。",
        },
        cosyvoice3: {
          name: "CosyVoice3 0.5B",
          bound: "强 Host-dispatch-bound",
          weightsGB: 1.5,
          kvGraphGB: 3.2,
          baseBusy: 22,
          scaleCurve: [1.0, 1.62, 2.05, 2.18], // r=3 verified 2.05x
          verified: "1×H200 3 副本 MPS+IPC 非流式吞吐（c=48 vs 单实例 c=16）实测达 2.05×！",
        },
        qwen3omni: {
          name: "Qwen3-Omni 30B-A3B",
          bound: "异构混合（Thinker 饱和风险）",
          weightsGB: 66.0,
          kvGraphGB: 18.0,
          baseBusy: 68,
          scaleCurve: [1.0, 1.24, 1.18, 1.05],
          verified: "警示（vLLM-Omni Table 7）：仅扩容下游 Talker/Code2Wav 至 2 副本而 Thinker 仍为单卡时，3×H100 在 C=32 下 RTF 由 0.630 反升至 0.732（瓶颈回迁至 Thinker）！",
          warnShift: true,
        },
        qwenimage: {
          name: "Qwen-Image (DiT)",
          bound: "强 Device-compute-bound",
          weightsGB: 42.0,
          kvGraphGB: 11.5,
          baseBusy: 91,
          scaleCurve: [1.0, 0.96, 0.88, 0.78],
          verified: "Device-bound 大型 DiT 单实例已吃满 90%+ SM，同卡堆叠 MPS 副本不仅无吞吐收益，反而引发显存与 SM 竞争劣化；应改用跨卡复制、Step CB 或 MixFusion。",
          warnDevice: true,
        },
      };

      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>模型预设</span></div>
            <select class="ow-select" data-in="model">
              ${Object.entries(MODELS).map(([k, v]) => `<option value="${k}">${esc(v.name)} (${esc(v.bound)})</option>`).join("")}
            </select>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>同卡副本数 r</span><strong data-out="r">3 副本</strong></div>
            <input type="range" min="1" max="4" step="1" value="3" data-in="r"/>
          </div>
          <div class="ow-field" style="justify-content:center">
            <label class="ow-chk"><input type="checkbox" data-chk="mps" checked/><span>启用 CUDA MPS（并发内核）</span></label>
            <label class="ow-chk"><input type="checkbox" data-chk="ipc" checked/><span>启用 CUDA IPC 权重共享（--weight-share on）</span></label>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { model: "qwen3tts", r: 3, mps: true, ipc: true };

      function draw() {
        const m = MODELS[state.model];
        body.querySelector('[data-out="r"]').textContent = `${state.r} 副本`;

        const weightTotal = state.ipc ? m.weightsGB : m.weightsGB * state.r;
        const savedWeightGB = m.weightsGB * (state.r - 1);
        const privateTotal = m.kvGraphGB * state.r;
        const totalVram = weightTotal + privateTotal;
        const h200Cap = 141;
        const oom = totalVram > h200Cap;

        const baseGain = m.scaleCurve[state.r - 1];
        const effGain = state.r === 1 ? 1.0 : (state.mps ? baseGain : Math.max(0.75, 1 + (baseGain - 1) * 0.42));
        const effBusy = Math.min(98, Math.round(m.baseBusy * effGain));

        // SVG stacked VRAM + Saturation chart
        const W = 720, H = 160;
        const barMaxW = 540;
        const wPx = Math.min(barMaxW, (weightTotal / h200Cap) * barMaxW);
        const pPx = Math.min(barMaxW - wPx, (privateTotal / h200Cap) * barMaxW);
        const busyPx = (effBusy / 100) * barMaxW;

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="SPG 显存与 GPU-busy 规划图">
            <text x="16" y="24" font-size="11" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">1×H200 (141 GB) 显存拆分：${state.ipc ? "共享只读权重 (1×)" : `独立权重 (${state.r}×)`} + 副本私有 KV/Graph (${state.r}×)</text>
            <rect x="16" y="34" width="${barMaxW}" height="28" rx="6" fill="var(--bg-panel)" stroke="${oom ? "var(--danger)" : "var(--border)"}"/>
            <rect x="16" y="34" width="${wPx.toFixed(1)}" height="28" rx="6" fill="var(--ev-b)" opacity="0.86"/>
            <rect x="${(16 + wPx).toFixed(1)}" y="34" width="${Math.max(0, pPx).toFixed(1)}" height="28" rx="4" fill="var(--ev-c)" opacity="0.86"/>
            <text x="${16 + barMaxW + 10}" y="52" font-size="11.5" font-weight="700" fill="${oom ? "var(--danger)" : "var(--text)"}" style="font-family:var(--font-mono)">${totalVram.toFixed(1)} / 141 GB</text>
            <text x="16" y="78" font-size="9.8" fill="var(--ev-b)" style="font-family:var(--font-mono)">■ 权重 ${weightTotal.toFixed(1)} GB${state.ipc && state.r > 1 ? ` (IPC 省 ${savedWeightGB.toFixed(1)} GB)` : ""}</text>
            <text x="276" y="78" font-size="9.8" fill="var(--ev-c)" style="font-family:var(--font-mono)">■ 私有 KV + CUDA Graph ${privateTotal.toFixed(1)} GB</text>

            <text x="16" y="106" font-size="11" font-weight="700" fill="var(--text)" style="font-family:var(--font-sans)">GPU-Busy 饱和度预估（单实例基准 ${m.baseBusy}% → 当前 ${state.r} 副本）</text>
            <rect x="16" y="116" width="${barMaxW}" height="24" rx="6" fill="var(--bg-panel)" stroke="var(--border)"/>
            <rect x="16" y="116" width="${busyPx.toFixed(1)}" height="24" rx="6" fill="${m.warnDevice && state.r > 1 ? "var(--danger)" : "var(--ev-a)"}" opacity="0.86"/>
            <text x="${16 + barMaxW + 10}" y="132" font-size="11.5" font-weight="700" fill="${m.warnDevice && state.r > 1 ? "var(--danger)" : "var(--ev-a)"}" style="font-family:var(--font-mono)">${effBusy}% busy · ${effGain.toFixed(2)}×</text>
          </svg>
        `;

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>总显存占用</span><strong style="color:${oom ? "var(--danger)" : "var(--accent)"}">${totalVram.toFixed(1)} GB</strong><small>${oom ? "超出 H200 141 GB!" : `H200 余量 ${(h200Cap - totalVram).toFixed(1)} GB`}</small></div>
          <div class="ow-kpi"><span>IPC 节省权重显存</span><strong style="color:var(--ok)">${state.ipc ? savedWeightGB.toFixed(1) : "0.0"} GB</strong><small>${state.ipc ? "Leader 导出只读别名" : "未开权重共享"}</small></div>
          <div class="ow-kpi"><span>预估吞吐倍率</span><strong style="color:${effGain >= 1.2 ? "var(--ok)" : effGain < 1 ? "var(--danger)" : "var(--accent)"}">${effGain.toFixed(2)}×</strong><small>${state.mps ? "CUDA MPS 并发" : "无 MPS 上下文切换税"}</small></div>
          <div class="ow-kpi"><span>硬件约束门禁</span><strong style="font-size:12px">tp=pp=1</strong><small>weight_share 需固定 max_total_tokens</small></div>
        `;

        const noteEl = body.querySelector("[data-note]");
        const danger = oom || (m.warnDevice && state.r > 1) || (m.warnShift && state.r > 1);
        noteEl.classList.toggle("is-danger", danger);
        noteEl.classList.toggle("is-ok", !danger && effGain >= 1.3);
        noteEl.innerHTML = `<b>${esc(m.name)}（${esc(m.bound)}）：</b>${esc(m.verified)}`;
      }

      body.querySelector('[data-in="model"]').addEventListener("change", (e) => { state.model = e.target.value; draw(); });
      body.querySelector('[data-in="r"]').addEventListener("input", (e) => { state.r = Number(e.target.value); draw(); });
      body.querySelector('[data-chk="mps"]').addEventListener("change", (e) => { state.mps = e.target.checked; draw(); });
      body.querySelector('[data-chk="ipc"]').addEventListener("change", (e) => { state.ipc = e.target.checked; draw(); });
      draw();
    },
  };

  // =========================================================================
  // 7. comm-tier-router
  // =========================================================================
  REGISTRY["comm-tier-router"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 10", "SGLang-Omni 4 层 CommRouter vs vLLM-Omni D2H2D 实时路由判别器", "Placement × Payload × Size");
      const body = root.querySelector(".ow-body");

      const SIZE_STEPS = [1, 4, 16, 64, 256, 1024, 4096, 16384, 65536]; // KiB: 1 KiB .. 64 MiB

      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>生产/消费放置关系</span></div>
            <select class="ow-select" data-in="place">
              <option value="same_proc">同进程（Same Process）</option>
              <option value="same_gpu">同卡跨进程（Same GPU, Diff Proc）</option>
              <option value="same_node_p2p" selected>同机跨卡（Same Node, P2P OK）</option>
              <option value="same_node_nop2p">同机跨卡（Same Node, 无 P2P）</option>
              <option value="cross_node">跨节点（Cross-Node RDMA）</option>
            </select>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>载荷类型 (Payload)</span></div>
            <select class="ow-select" data-in="payload">
              <option value="tensor" selected>CUDA Tensor（Hidden / Latents）</option>
              <option value="kv">Paged KV Blocks（EPD / AR→DiT）</option>
              <option value="pcm">Audio PCM / CPU Tensor</option>
            </select>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>载荷大小</span><strong data-out="size">256 KiB</strong></div>
            <input type="range" min="0" max="${SIZE_STEPS.length - 1}" step="1" value="4" data-in="sizeIdx"/>
          </div>
        </div>
        <div class="ow-ctrl-row">
          <label class="ow-chk"><input type="checkbox" data-chk="reexport"/><span>模拟「二次导出上游已导入 CUDA IPC 张量」（触发 Tier 2 → Tier 3 自动回退）</span></label>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-split" data-split></div>
      `;

      const state = { place: "same_node_p2p", payload: "tensor", sizeIdx: 4, reexport: false };

      function fmtSize(kib) {
        return kib >= 1024 ? `${(kib / 1024).toFixed(kib % 1024 === 0 ? 0 : 1)} MiB` : `${kib} KiB`;
      }

      function routeSGLang() {
        const kib = SIZE_STEPS[state.sizeIdx];
        if (state.place === "same_proc") {
          return { tier: 1, path: "LOCAL_OBJECT (LocalStageDispatcher)", ack: "无 ACK / 零序列化", detail: "直接传递 Python 对象引用；Fan-out 多目标经 <code>is_isolated_projected_payload()</code> 校验容器独立后只读共享张量叶节点。" };
        }
        if (state.place === "cross_node") {
          return { tier: 4, path: "MooncakeRelay (无 etcd P2PHANDSHAKE)", ack: "RDMA Read + Notify (1 ms 轮询)", detail: "预注册 512 MiB×2 连续池消除逐请求 MR 注册；接收端单边 <code>TransferOpcode.Read</code> + 完成通知，严格遵守 <b>Control-before-wait</b>。" };
        }
        if (state.payload === "pcm") {
          if (kib <= 16) {
            return { tier: 3, path: "Inline StreamChunkBatchMessage (<=16 KiB)", ack: "无 Relay / 无 ACK", detail: "满足 <code>BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 KiB</code>，按目标列式聚包经 ZMQ 控制面直发，压减 syscall 与 send 次数。" };
          }
          return { tier: 3, path: "ZMQ 双帧零拷贝 / ShmRelay 单拷贝", ack: "ShmRelay unlink + DataAck", detail: "大音频满足 <code>>= zmq.COPY_THRESHOLD</code> 走 <code>send_multipart((header, audio), copy=False)</code>；否则 <code>ShmRelay</code> 用 <code>torch.cat(..., out=shm.buf)</code> 单拷贝直写。" };
        }
        // CUDA Tensor or Paged KV on same node
        if (state.place === "same_gpu" && !state.reexport && state.payload === "tensor") {
          return { tier: 2, path: "Direct PyTorch CUDA IPC (TorchCudaIpcPayload v1)", ack: "无大小上限 / 无 ACK", detail: "<code>ForkingPickler</code> 编码 CUDA 存储句柄直接传递，流块要求纯 CUDA 张量且 metadata <code><= 64 KiB</code>。" };
        }
        if (state.place === "same_node_nop2p") {
          return { tier: 3, path: "ShmRelay 自动回退（P2P 不可达）", ack: "Control-before-wait + DataAck", detail: "<code>can_device_access_peer</code> 为假，自动降级至主机共享内存单拷贝路径，接收端 <code>finally</code> 立即 <code>close()+unlink()</code>。" };
        }
        const slots = Math.ceil(kib / 64);
        if (state.payload === "kv") {
          return { tier: 3, path: "Pooled CudaIpcRelay + sgl_kernel.transfer_kv_per_layer_mla", ack: "Control-before-wait + DataAck", detail: `同机 EPD/KV 布局兼容时直接走 <code>register_kv_pool</code> 分页 KV 零中转直传；辅以 64 KiB 槽（占 ${slots} 槽）与 <code>stranded_slots</code> 防 GPU UAF。` };
        }
        return {
          tier: 3,
          path: `Pooled CudaIpcRelay（64 KiB 槽 × ${slots}）${state.reexport ? " [Tier 2 降级]" : ""}`,
          ack: "Control-before-wait + DataAck (8 线程 wait pool)",
          detail: `<code>ContiguousSlotAllocator</code> 首次适配连续分配 <b>${slots} × 64 KiB</b> 槽（单一逻辑 ACK）；接收端在目标卡导入 <code>interprocess=True</code> Event；超时/取消刻意滞留 <b><code>stranded_slots</code></b> 严防 GPU UAF。`,
        };
      }

      function routeVLLM() {
        const isCross = state.place === "cross_node";
        if (state.payload === "kv") {
          return {
            path: isCross ? "Omni KV Transfer Mgr → Mooncake TE / NIXL (D2H2D)" : "Omni KV Transfer Mgr → SharedMemoryConnector (D2H2D)",
            detail: "从 AR 块表提取 Paged KV 按专用 KV Key 发布，下游直接落入 Scheduler 托管的 <b>Diffusion Paged KV</b>（HunyuanImage-3.0）或保留多模态伴随输出的 Omni PD 分离；底层仍为 D2H2D。",
          };
        }
        return {
          path: isCross ? "MooncakeTE / Mori / NIXL (XPU) / YuanrongTE (NPU) [D2H2D]" : "SharedMemoryConnector (/dev/shm 句柄) [D2H2D]",
          detail: isCross
            ? "7 种 <code>OmniConnectorBase</code> 均经 Host 内存中转（直连 D2D 仍在路线图），但覆盖 Intel XPU (NIXL) 与 Ascend NPU (Yuanrong TE)。"
            : "单机零配置默认回退 <code>SharedMemoryConnector</code>（D2H→SHM→H2D），Qwen2.5-Omni 实测 5.49 ms / 0.53 ms。",
        };
      }

      function draw() {
        const kib = SIZE_STEPS[state.sizeIdx];
        body.querySelector('[data-out="size"]').textContent = fmtSize(kib);
        const sg = routeSGLang();
        const vl = routeVLLM();

        // Highlight active tier across 4 tiers SVG
        const W = 720, H = 108;
        const tiers = [
          { t: 1, title: "Tier 1 · 同进程", sub: "LOCAL_OBJECT", x: 16 },
          { t: 2, title: "Tier 2 · 同卡跨进程", sub: "Direct CUDA IPC", x: 192 },
          { t: 3, title: "Tier 3 · 同节点 Relay", sub: "64KiB IPC / <=16K / SHM", x: 368 },
          { t: 4, title: "Tier 4 · 跨节点", sub: "Mooncake P2P RDMA", x: 544 },
        ];
        const boxes = tiers.map((tr) => {
          const active = tr.t === sg.tier;
          const stroke = active ? "var(--ev-a)" : "var(--border)";
          const fill = active ? "var(--ev-a-bg)" : "var(--bg-panel)";
          return `
            <rect x="${tr.x}" y="22" width="160" height="66" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${active ? 2.2 : 1.1}"/>
            <text x="${tr.x + 80}" y="48" font-size="11" font-weight="700" fill="${active ? "var(--ev-a)" : "var(--text-muted)"}" text-anchor="middle" style="font-family:var(--font-sans)">${tr.title}${active ? " ✓" : ""}</text>
            <text x="${tr.x + 80}" y="68" font-size="9.6" fill="${active ? "var(--text)" : "var(--text-dim)"}" text-anchor="middle" style="font-family:var(--font-mono)">${tr.sub}</text>
          `;
        }).join("");

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="SGLang-Omni 4 层通信路由高亮图">
            ${boxes}
          </svg>
        `;

        body.querySelector("[data-split]").innerHTML = `
          <div class="ow-pane-card" style="border-left:3px solid var(--ev-a)">
            <div class="ow-pane-ttl">SGLang-Omni · Tier ${sg.tier}：${esc(sg.path)}</div>
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--ev-a);margin-bottom:5px">同步/回收：${esc(sg.ack)}</div>
            <div style="font-size:12px;color:var(--text-muted);line-height:1.55">${sg.detail}</div>
          </div>
          <div class="ow-pane-card" style="border-left:3px solid var(--ev-b)">
            <div class="ow-pane-ttl">vLLM-Omni · ${esc(vl.path)}</div>
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--ev-d);margin-bottom:5px">数据路径：D2H2D（Host 内存中转 · D2D 路线图中）</div>
            <div style="font-size:12px;color:var(--text-muted);line-height:1.55">${vl.detail}</div>
          </div>
        `;
      }

      body.querySelectorAll("[data-in]").forEach((el) => {
        el.addEventListener("input", () => { state[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; draw(); });
        el.addEventListener("change", () => { state[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; draw(); });
      });
      body.querySelector('[data-chk="reexport"]').addEventListener("change", (e) => { state.reexport = e.target.checked; draw(); });
      draw();
    },
  };

  // =========================================================================
  // 8. fullduplex-bargein
  // =========================================================================
  REGISTRY["fullduplex-bargein"] = {
    mount(root) {
      root.innerHTML = shell("交互微模型 · Ch 11", "Full-Duplex 实时打断（response_id 取消 × 3 级播放感知提交）模拟器", "Model Time vs Playback Time · Full-Duplex-Bench");
      const body = root.querySelector(".ow-body");

      const WORDS = [
        { w: "好的，", t0: 0.0, t1: 0.5 },
        { w: "今天", t0: 0.5, t1: 0.9 },
        { w: "北京", t0: 0.9, t1: 1.4 },
        { w: "气温", t0: 1.4, t1: 1.9 },
        { w: "23度，", t0: 1.9, t1: 2.6 },
        { w: "午后", t0: 2.6, t1: 3.1 },
        { w: "有微风，", t0: 3.1, t1: 3.8 },
        { w: "建议", t0: 3.8, t1: 4.3 },
        { w: "穿轻薄", t0: 4.3, t1: 5.0 },
        { w: "外套出行。", t0: 5.0, t1: 6.0 },
      ];

      const ARCH_BENCH = {
        cascaded: { name: "Cascaded (Qwen3.8-27B)", stop: "0.17 s", resp: "1.32 s", conc: "≥16", ground: "87.2%", overlap: "54.2%", omission: "0.4%", utmos: "4.24" },
        turnbased: { name: "Turn-Based (Qwen3-Omni + VAD)", stop: "0.25 s", resp: "1.13 s", conc: "2", ground: "60.7%", overlap: "51.0%", omission: "6.1% (去长尾 0.8%)", utmos: "4.47" },
        native: { name: "Native Full-Duplex (MiniCPM-o 4.5)", stop: "1.61 s", resp: "2.59 s", conc: "8", ground: "66.3%", overlap: "85.6%", omission: "6.0%", utmos: "4.17" },
      };

      body.innerHTML = `
        <div class="ow-ctrl-grid">
          <div class="ow-field">
            <div class="ow-field-top"><span>用户打断时刻 t_barge</span><strong data-out="tb">2.8 s</strong></div>
            <input type="range" min="0.8" max="5.4" step="0.2" value="2.8" data-in="tb"/>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>服务端推流领先缓冲 (Headroom)</span><strong data-out="lead">1.0 s</strong></div>
            <input type="range" min="0.4" max="2.0" step="0.2" value="1.0" data-in="lead"/>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>交互架构模式</span></div>
            <select class="ow-select" data-in="arch">
              <option value="cascaded" selected>Cascaded (ASR→27B→TTS+Aligner)</option>
              <option value="turnbased">Turn-Based (Qwen3-Omni + VAD)</option>
              <option value="native">Native Full-Duplex (MiniCPM-o 4.5)</option>
            </select>
          </div>
          <div class="ow-field">
            <div class="ow-field-top"><span>对齐条件（观察 3 级提交回退）</span></div>
            <select class="ow-select" data-in="cond">
              <option value="t1" selected>正常已合成音频 → Tier 1 ForcedAligner</option>
              <option value="t2">残句未合成完 → Tier 2 ASR 口语单位匹配</option>
              <option value="t3">无客户端进度报告 → Tier 3 粗粒度回退</option>
            </select>
          </div>
        </div>
        <div class="ow-svg-wrap" data-viz></div>
        <div class="ow-kpis" data-kpis></div>
        <div class="ow-note" data-note></div>
      `;

      const state = { tb: 2.8, lead: 1.0, arch: "cascaded", cond: "t1" };

      function draw() {
        body.querySelector('[data-out="tb"]').textContent = `${state.tb.toFixed(1)} s`;
        body.querySelector('[data-out="lead"]').textContent = `${state.lead.toFixed(1)} s`;

        const playedT = state.tb;
        const generatedT = Math.min(6.0, state.tb + state.lead);
        const canceledDur = Math.max(0, generatedT - playedT);
        const bench = ARCH_BENCH[state.arch];

        // Determine committed text based on tier
        let committed = "";
        let discarded = "";
        if (state.cond === "t1") {
          WORDS.forEach((w) => {
            if (w.t1 <= playedT + 0.15) committed += w.w;
            else if (w.t0 < generatedT) discarded += w.w;
          });
        } else if (state.cond === "t2") {
          WORDS.forEach((w) => {
            if (w.t0 + 0.25 <= playedT) committed += w.w;
            else if (w.t0 < generatedT) discarded += w.w;
          });
        } else {
          // Tier 3 coarse sentence / server-delivered upper bound
          WORDS.forEach((w) => {
            if (w.t1 <= generatedT) committed += w.w;
          });
          discarded = "（无客户端报告：保守取服务端已送达进度上限）";
        }

        const W = 740, H = 198;
        const x0 = 110, xW = 602;
        const sx = (t) => x0 + (t / 6.0) * xW;
        const px = sx(playedT), gx = sx(generatedT);

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="全双工打断双时间轴图">
            <text x="14" y="42" font-size="10.5" font-weight="700" fill="var(--text-muted)" style="font-family:var(--font-mono)">Model Gen</text>
            <rect x="${x0}" y="24" width="${xW}" height="28" rx="5" fill="var(--bg-panel)" stroke="var(--border)"/>
            <rect x="${x0}" y="24" width="${Math.max(4, px - x0).toFixed(1)}" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/>
            <rect x="${px.toFixed(1)}" y="24" width="${Math.max(2, gx - px).toFixed(1)}" height="28" rx="3" fill="rgba(248,81,73,0.22)" stroke="var(--danger)"/>
            <text x="${(x0 + px) / 2}" y="42" font-size="10" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-sans)">已听前缀 (${playedT.toFixed(1)}s)</text>
            ${gx - px > 52 ? `<text x="${(px + gx) / 2}" y="42" font-size="9.5" font-weight="700" fill="var(--danger)" text-anchor="middle" style="font-family:var(--font-sans)">在途废除</text>` : ""}

            <text x="14" y="98" font-size="10.5" font-weight="700" fill="var(--text-muted)" style="font-family:var(--font-mono)">Playback</text>
            <rect x="${x0}" y="80" width="${xW}" height="28" rx="5" fill="var(--bg-panel)" stroke="var(--border)"/>
            <rect x="${x0}" y="80" width="${Math.max(4, px - x0).toFixed(1)}" height="28" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)"/>
            <text x="${Math.max(x0 + 82, (x0 + px) / 2)}" y="98" font-size="9.8" font-weight="700" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">played_time = ${playedT.toFixed(1)}s</text>

            <line x1="${px.toFixed(1)}" y1="14" x2="${px.toFixed(1)}" y2="132" stroke="var(--danger)" stroke-width="2" stroke-dasharray="4 2"/>
            <text x="${Math.min(W - 154, px + 6).toFixed(1)}" y="130" font-size="10.2" font-weight="700" fill="var(--danger)" style="font-family:var(--font-mono)">⚡ cancel(response_id)</text>

            <rect x="14" y="140" width="${W - 28}" height="48" rx="6" fill="var(--bg-panel)" stroke="var(--border-soft)"/>
            <text x="24" y="159" font-size="10.4" fill="var(--ev-a)" style="font-family:var(--font-sans)">写入历史：${esc(committed || "（空）")}</text>
            <text x="24" y="179" font-size="10.2" fill="var(--danger)" style="font-family:var(--font-sans)">在途丢弃：${esc(discarded || "无")}</text>
          </svg>
        `;

        const tierLabel = state.cond === "t1"
          ? "Tier 1 · ForcedAligner"
          : state.cond === "t2"
            ? "Tier 2 · ASR 口语匹配"
            : "Tier 3 · 粗粒度回退";

        body.querySelector("[data-kpis]").innerHTML = `
          <div class="ow-kpi"><span>作废缓冲时长</span><strong style="color:var(--danger)">${canceledDur.toFixed(1)} s</strong><small>限速领先 ~1s 控浪费</small></div>
          <div class="ow-kpi"><span>当前提交层级</span><strong style="font-size:12.5px">${tierLabel}</strong><small>空缓冲静音不计入进度</small></div>
          <div class="ow-kpi"><span>停止 / 响应延迟</span><strong>${bench.stop} / ${bench.resp}</strong><small>${bench.name}</small></div>
          <div class="ow-kpi"><span>1×H200 容量 / 依据</span><strong>${bench.conc} 会话 · ${bench.ground}</strong><small>重叠 ${bench.overlap} · UTMOS ${bench.utmos}</small></div>
        `;

        body.querySelector("[data-note]").innerHTML =
          `<b>工程不变量：</b>进度回报边必须设为 <code>drop-oldest</code>（新覆盖旧，打破环路反压死锁）；广播 <code>cancel(response_id)</code> 后路由层拦截所有在途 chunk 且播放器不误杀新回复；需牢记<b>截断文本历史 ≠ 回滚原生全双工声学/KV 状态</b>。`;
      }

      body.querySelectorAll("[data-in]").forEach((el) => {
        el.addEventListener("input", () => { state[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; draw(); });
        el.addEventListener("change", () => { state[el.dataset.in] = el.type === "range" ? Number(el.value) : el.value; draw(); });
      });
      draw();
    },
  };

  // =========================================================================
  // Exported API
  // =========================================================================
  window.OMNI_WIDGETS = {
    ids: Object.keys(REGISTRY),
    has: (id) => Object.prototype.hasOwnProperty.call(REGISTRY, id),
    mount(el, id) {
      ensureStyles();
      const def = REGISTRY[id];
      if (!def || !el) return false;
      el.innerHTML = "";
      try {
        def.mount(el);
        el.dataset.widgetMounted = "1";
        return true;
      } catch (err) {
        el.innerHTML = `<div class="ow-note is-danger">交互微模型渲染异常 (<code>${esc(id)}</code>): ${esc(String(err))}</div>`;
        return false;
      }
    },
    mountAll(root) {
      ensureStyles();
      if (!root) return;
      root.querySelectorAll("[data-widget]").forEach((el) => {
        if (el.dataset.widgetMounted === "1") return;
        const id = (el.dataset.widget || "").trim();
        if (!this.has(id)) {
          el.innerHTML = `<div class="ow-note is-danger">未知交互微模型: <code>${esc(id)}</code></div>`;
          return;
        }
        this.mount(el, id);
      });
    },
  };
})();

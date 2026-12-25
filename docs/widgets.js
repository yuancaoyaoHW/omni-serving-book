/* Omni-Serving Interactive Principle Widgets (v2.0 · Calm Light-First DeepSeek Ch-02 Aesthetic)
 * 100% offline, zero external deps, pure CSS-variable Light/Dark theming.
 * Exposes window.OMNI_WIDGETS = { ids, has, mount, mountAll }.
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
    if (!arr.length) return 1;
    return arr.reduce((acc, v) => gcd(acc, v));
  }

  // Minimalist 15px crisp stroke SVG icons (DeepSeek layer-lab grammar)
  const ICO = {
    play: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 3.5 14.5 9 5 14.5Z"/></svg>',
    pause: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M6 3.5v11M12 3.5v11"/></svg>',
    prev: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 4v10M13.5 4.5 7 9l6.5 4.5Z"/></svg>',
    next: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M13.5 4v10M4.5 4.5 11 9l-6.5 4.5Z"/></svg>',
    reset: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4.2 6.5A5.5 5.5 0 1 1 3.8 11M4 3.5v3.2h3.2"/></svg>',
  };

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-widgets-style")) return;
    const style = document.createElement("style");
    style.id = "omni-widgets-style";
    style.textContent = `
      .ow-shell {
        --ow-paper: var(--bg-panel, #ffffff);
        --ow-canvas: #f2f6fc;
        --ow-border: var(--border, #d6e0ec);
        --ow-border-soft: var(--border-soft, #e6ecf2);
        --ow-ink: var(--text, #1b2430);
        --ow-muted: var(--text-muted, #526071);
        --ow-dim: var(--text-dim, #5d6b7a);
        --ow-accent: var(--accent, #1456c8);
        --ow-accent-bg: var(--accent-bg, rgba(20, 86, 200, 0.08));
        display: flex;
        flex-direction: column;
        background: var(--ow-paper);
        color: var(--ow-ink);
        font-variant-numeric: tabular-nums;
        max-width: 100%;
        min-width: 0;
        container-type: inline-size;
      }
      [data-theme="dark"] .ow-shell {
        --ow-canvas: #0c1524;
        --ow-border: var(--border, #2a3a50);
        --ow-border-soft: var(--border-soft, #1d2a3d);
      }
      .ow-shell * { box-sizing: border-box; }
      .ow-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 6px 12px;
        padding: 10px 16px;
        background: var(--ow-paper);
        border-bottom: 1px solid var(--ow-border-soft);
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
        font-weight: 600;
        color: var(--ow-accent);
        background: var(--ow-accent-bg);
        border: 1px solid color-mix(in srgb, var(--ow-accent) 26%, transparent);
        border-radius: 999px;
        padding: 1px 8px;
        white-space: nowrap;
      }
      .ow-title {
        font-size: 13.5px;
        font-weight: 650;
        color: var(--ow-ink);
        letter-spacing: -0.01em;
      }
      .ow-sub {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        color: var(--ow-dim);
      }
      .ow-body {
        padding: 14px 16px 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        font-size: 13px;
        min-width: 0;
      }
      .ow-ctrl-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
        gap: 10px 16px;
        min-width: 0;
      }
      .ow-ctrl-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        min-width: 0;
      }
      .ow-ctrl-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 10px;
        min-width: 0;
      }
      .ow-lbl {
        font-size: 11.8px;
        font-weight: 600;
        color: var(--ow-muted);
        white-space: nowrap;
      }
      .ow-slider {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.2px;
        color: var(--ow-muted);
        min-width: 0;
      }
      .ow-slider > span { white-space: nowrap; }
      .ow-slider input[type="range"] {
        flex: 1 1 84px;
        min-width: 64px;
        accent-color: var(--ow-accent);
        cursor: pointer;
        margin: 0;
      }
      .ow-slider output {
        font-family: var(--font-mono, monospace);
        font-size: 12px;
        font-weight: 650;
        color: var(--ow-ink);
        min-width: 4.2em;
        text-align: right;
        white-space: nowrap;
      }
      .ow-slider.is-disabled { opacity: 0.45; }
      .ow-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        min-width: 0;
      }
      .ow-pill {
        border: 1px solid var(--ow-border);
        background: var(--ow-paper);
        color: var(--ow-muted);
        border-radius: 7px;
        padding: 4px 9px;
        font-size: 11.8px;
        font-family: var(--font-sans, sans-serif);
        font-weight: 500;
        line-height: 1.35;
        cursor: pointer;
        transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
        white-space: nowrap;
      }
      .ow-pill.mono { font-family: var(--font-mono, monospace); font-size: 11.4px; }
      .ow-pill:hover {
        border-color: var(--ow-accent);
        color: var(--ow-ink);
      }
      .ow-pill.active {
        background: var(--ow-accent-bg);
        border-color: var(--ow-accent);
        color: var(--ow-accent);
        font-weight: 650;
      }
      .ow-pill.is-warn.active {
        background: var(--danger-bg, rgba(207, 34, 46, 0.10));
        border-color: var(--danger, #cf222e);
        color: var(--danger, #cf222e);
      }
      .ow-transport {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: var(--ow-canvas);
        border: 1px solid var(--ow-border);
        border-radius: 8px;
        padding: 2px;
        flex-shrink: 0;
      }
      .ow-tbtn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        height: 26px;
        min-width: 26px;
        padding: 0 7px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--ow-muted);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .ow-tbtn svg {
        width: 14px;
        height: 14px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
        flex-shrink: 0;
      }
      .ow-tbtn:hover { background: var(--ow-paper); color: var(--ow-ink); }
      .ow-tbtn.is-active {
        background: var(--ow-accent);
        color: #ffffff;
      }
      /* DeepSeek Ch 02 razor-sharp proportional bars */
      .ow-bars { display: flex; flex-direction: column; gap: 7px; }
      .ow-ch02-bar {
        display: grid;
        grid-template-columns: minmax(108px, 148px) minmax(0, 1fr) minmax(82px, auto);
        align-items: center;
        gap: 10px;
        font-size: 12.2px;
      }
      .ow-ch02-bar > span {
        color: var(--ow-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ow-ch02-track {
        height: 12px;
        background: var(--ow-canvas);
        border: 1px solid var(--ow-border-soft);
        border-radius: 4px;
        overflow: hidden;
        position: relative;
      }
      .ow-ch02-fill {
        display: block;
        height: 100%;
        border-radius: 3px;
        transition: width 160ms ease-out, background-color 160ms ease-out;
      }
      .ow-ch02-bar > b {
        font-family: var(--font-mono, monospace);
        font-size: 11.8px;
        font-weight: 650;
        color: var(--ow-ink);
        text-align: right;
        white-space: nowrap;
      }
      .ow-canvas-box {
        background: var(--ow-canvas);
        border: 1px solid var(--ow-border-soft);
        border-radius: 10px;
        padding: 10px 12px;
        overflow-x: auto;
        max-width: 100%;
        min-width: 0;
      }
      .ow-svg {
        display: block;
        width: 100%;
        max-width: 100%;
        height: auto;
      }
      /* DeepSeek ced-csa2 clickable paper strip (Tier Router) */
      .ow-tier-strip {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
      }
      .ow-tier-cell {
        appearance: none;
        border: 1px solid var(--ow-border);
        border-top-width: 3px;
        border-radius: 8px;
        background: var(--ow-paper);
        color: var(--ow-ink);
        padding: 9px 10px;
        text-align: left;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        transition: background-color 140ms ease, box-shadow 140ms ease, border-color 140ms ease;
      }
      .ow-tier-cell:hover { background: var(--bg-hover, #edf2f7); }
      .ow-tier-cell.t0 { border-top-color: var(--ev-a, #1a7f37); }
      .ow-tier-cell.t1 { border-top-color: var(--ev-b, #1456c8); }
      .ow-tier-cell.t2 { border-top-color: var(--ev-d, #9a5b00); }
      .ow-tier-cell.t3 { border-top-color: var(--ev-c, #6f42c1); }
      .ow-tier-cell.selected.t0 { background: var(--ev-a-bg); box-shadow: 0 0 0 1.5px var(--ev-a); }
      .ow-tier-cell.selected.t1 { background: var(--ev-b-bg); box-shadow: 0 0 0 1.5px var(--ev-b); }
      .ow-tier-cell.selected.t2 { background: var(--ev-d-bg); box-shadow: 0 0 0 1.5px var(--ev-d); }
      .ow-tier-cell.selected.t3 { background: var(--ev-c-bg); box-shadow: 0 0 0 1.5px var(--ev-c); }
      .ow-tier-k {
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        font-weight: 700;
        color: var(--ow-dim);
        display: flex;
        justify-content: space-between;
        gap: 4px;
      }
      .ow-tier-cell.selected .ow-tier-k { color: var(--ow-ink); }
      .ow-tier-name {
        font-size: 12px;
        font-weight: 650;
        color: var(--ow-ink);
        overflow-wrap: anywhere;
      }
      .ow-tier-sub {
        font-family: var(--font-mono, monospace);
        font-size: 10.4px;
        color: var(--ow-muted);
        overflow-wrap: anywhere;
      }
      /* MixFusion soft-tinted sliced tiles */
      .ow-tile-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        align-items: center;
      }
      .ow-tile {
        border-radius: 6px;
        border: 1px solid var(--ow-border);
        padding: 5px 7px;
        min-width: 52px;
        text-align: center;
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        font-weight: 650;
        line-height: 1.25;
        transition: transform 140ms ease-out, opacity 140ms ease-out;
      }
      .ow-tile small {
        display: block;
        font-size: 9.5px;
        font-weight: 500;
        opacity: 0.78;
      }
      .ow-tile.tone-b { background: var(--ev-b-bg); border-color: color-mix(in srgb, var(--ev-b) 45%, transparent); color: var(--ev-b); }
      .ow-tile.tone-a { background: var(--ev-a-bg); border-color: color-mix(in srgb, var(--ev-a) 45%, transparent); color: var(--ev-a); }
      .ow-tile.tone-d { background: var(--ev-d-bg); border-color: color-mix(in srgb, var(--ev-d) 45%, transparent); color: var(--ev-d); }
      .ow-tile.tone-c { background: var(--ev-c-bg); border-color: color-mix(in srgb, var(--ev-c) 45%, transparent); color: var(--ev-c); }
      .ow-tile.tone-r { background: var(--danger-bg); border-color: color-mix(in srgb, var(--danger) 50%, transparent); color: var(--danger); }
      .ow-gate-banner {
        border: 1px dashed var(--danger, #cf222e);
        background: var(--danger-bg, rgba(207, 34, 46, 0.08));
        border-radius: 8px;
        padding: 10px 12px;
        color: var(--ow-ink);
        font-size: 12.2px;
        line-height: 1.55;
      }
      .ow-gate-banner strong { color: var(--danger, #cf222e); }
      .ow-route-strip {
        margin-top: 9px;
        padding-top: 8px;
        border-top: 1px solid var(--ow-border-soft);
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 4px 10px;
        font-size: 11.8px;
        color: var(--ow-muted);
      }
      .ow-route-strip b { color: var(--ow-ink); font-weight: 650; }
      .ow-route-strip code {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        color: var(--ow-accent);
        overflow-wrap: anywhere;
      }
      /* Dual-row clean comparison strip (CommRouter) */
      .ow-cmp-rows {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .ow-cmp-item {
        background: var(--ow-paper);
        border: 1px solid var(--ow-border-soft);
        border-top: 2px solid var(--ow-border);
        border-radius: 8px;
        padding: 8px 10px;
        min-width: 0;
      }
      .ow-cmp-item.is-sgl { border-top-color: var(--ev-a); }
      .ow-cmp-item.is-vllm { border-top-color: var(--ev-b); }
      .ow-cmp-head {
        font-size: 11.5px;
        font-weight: 650;
        color: var(--ow-ink);
        margin-bottom: 3px;
        overflow-wrap: anywhere;
      }
      .ow-cmp-meta {
        font-family: var(--font-mono, monospace);
        font-size: 10.8px;
        color: var(--ow-muted);
        overflow-wrap: anywhere;
      }
      /* Clean DeepSeek Ch 02 readout sentence (NO thick 3px left border!) */
      .ow-readout {
        background: var(--ow-canvas);
        border: 1px solid var(--ow-border-soft);
        border-radius: 8px;
        padding: 9px 12px;
        font-size: 12.6px;
        line-height: 1.62;
        color: var(--ow-muted);
        overflow-wrap: anywhere;
      }
      .ow-readout b, .ow-readout strong { color: var(--ow-ink); font-weight: 650; }
      .ow-readout code {
        font-family: var(--font-mono, monospace);
        font-size: 11.4px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--ow-paper);
        border: 1px solid var(--ow-border-soft);
        color: var(--ow-ink);
      }
      .ow-readout.is-warn {
        border-color: color-mix(in srgb, var(--danger, #cf222e) 42%, var(--ow-border));
        background: var(--danger-bg, rgba(207, 34, 46, 0.07));
      }
      .ow-tag {
        display: inline-block;
        font-family: var(--font-mono, monospace);
        font-size: 10.2px;
        font-weight: 700;
        padding: 0 5px;
        border-radius: 4px;
        vertical-align: baseline;
      }
      .ow-tag.b { color: var(--ev-b); background: var(--ev-b-bg); }
      .ow-tag.d { color: var(--ev-d); background: var(--ev-d-bg); }
      .ow-tag.a { color: var(--ev-a); background: var(--ev-a-bg); }
      .ow-tag.r { color: var(--danger); background: var(--danger-bg); }
      .ow-commit-box {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-top: 8px;
      }
      .ow-commit-pane {
        background: var(--ow-paper);
        border: 1px solid var(--ow-border-soft);
        border-radius: 7px;
        padding: 7px 10px;
        font-size: 12px;
        line-height: 1.5;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .ow-commit-pane small {
        display: block;
        font-family: var(--font-mono, monospace);
        font-size: 10.2px;
        font-weight: 700;
        margin-bottom: 2px;
      }
      .ow-shell .w-shard-grid {
        grid-template-columns: repeat(8, minmax(0, 1fr));
      }
      @container (max-width: 580px) {
        .ow-tier-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .ow-shell .w-shard-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        .ow-cmp-rows, .ow-commit-box { grid-template-columns: minmax(0, 1fr); }
        .ow-ch02-bar { grid-template-columns: 96px minmax(0, 1fr) auto; gap: 7px; font-size: 11.6px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .ow-ch02-fill, .ow-pill, .ow-tier-cell, .ow-tile, .ow-tbtn {
          transition: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function cardShell(badge, title, subtitle) {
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

  function renderBar(label, valueText, pct, colorVar) {
    const w = Math.max(2, Math.min(100, pct));
    return `<div class="ow-ch02-bar">
      <span>${esc(label)}</span>
      <div class="ow-ch02-track"><i class="ow-ch02-fill" style="width:${w.toFixed(1)}%;background:${colorVar}"></i></div>
      <b>${valueText}</b>
    </div>`;
  }

  const REGISTRY = {};

  // =========================================================================
  // 1. rvq-asymmetry (Ch 01) — 3 crisp sliders + mhc-traffic discrete RVQ brick meter + .ch02-bar
  // Fixes audit-facts P0-1 (Qwen3-Omni 545.4/150.9) & P0-2 (AuT 16 kHz / 1280:1 vs Output 24 kHz / 1920:1)
  // =========================================================================
  REGISTRY["rvq-asymmetry"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 01",
        "音频 Codec 压缩与 Slow / Fast AR 缓存不对称",
        "AuT 16 kHz (1280:1) vs RVQ 24 kHz (1920:1)"
      );
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">编解码方向</span>
            <div class="ow-pills" data-group="dir">
              <button type="button" class="ow-pill active" data-val="out">输出 Codec · RVQ 24 kHz (1920:1)</button>
              <button type="button" class="ow-pill" data-val="in">输入编码 · AuT 16 kHz (1280:1)</button>
            </div>
          </div>
        </div>
        <div class="ow-ctrl-grid">
          <label class="ow-slider"><span>音频时长</span><input type="range" min="2" max="30" step="1" value="5" data-in="dur"/><output data-out="dur"></output></label>
          <label class="ow-slider"><span>Codec 帧率</span><input type="range" min="12.5" max="50" step="12.5" value="12.5" data-in="fps"/><output data-out="fps"></output></label>
          <label class="ow-slider" data-rvq-wrap><span>RVQ 深度</span><input type="range" min="4" max="16" step="2" value="10" data-in="rvq"/><output data-out="rvq"></output></label>
        </div>
        <div class="ow-canvas-box" data-bricks></div>
        <div class="ow-bars" data-bars></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { dir: "out", dur: 5, fps: 12.5, rvq: 10 };
      const RVQ_PRESETS = [
        { q: 8, label: "Qwen3-Omni · 8L", tag: "1 语义 + 7 残差" },
        { q: 10, label: "Fish S2 Pro · 10L", tag: "1 语义 + 9 残差" },
        { q: 16, label: "16-RVQ 全残差", tag: "1 语义 + 15 残差" },
      ];

      function renderBrickRow(q, label, tag, isActive) {
        let bricks = "";
        for (let i = 0; i < 16; i++) {
          const cls = i === 0 ? "mh-brick mh-part-0" : i < q ? "mh-brick mh-part-2" : "mh-brick";
          bricks += `<i class="${cls}" title="${i === 0 ? "L0 语义主干" : i < q ? `L${i} 声学残差` : "未启用"}"></i>`;
        }
        return `<button type="button" data-rvq-preset="${q}" aria-pressed="${isActive}" class="${isActive ? "active" : ""}">
          <span>${esc(label)}</span>
          <span class="mh-meter" style="grid-template-columns:repeat(16,minmax(0,1fr))">${bricks}</span>
          <span style="font-family:var(--font-mono);font-size:11.2px;color:var(--ow-muted)">${esc(tag)}</span>
        </button>`;
      }

      function draw() {
        const isOut = state.dir === "out";
        const srHz = isOut ? 24000 : 16000;
        const samples = Math.round(srHz * state.dur);
        const compRatio = Math.round(srHz / state.fps);
        const msPerFrame = 1000 / state.fps;
        const frames = Math.ceil(state.dur * state.fps);
        const refTextTok = Math.max(1, Math.round(state.dur * 3.5));
        const frameVsText = frames / refTextTok;
        const fastStaticLen = state.rvq + 1;
        const totalCodes = frames * state.rvq;

        body.querySelector('[data-out="dur"]').value = `${state.dur} s`;
        body.querySelector('[data-out="fps"]').value = `${state.fps} Hz`;
        body.querySelector('[data-out="rvq"]').value = isOut ? `${state.rvq} 层` : "Mel-128";
        body.querySelector("[data-rvq-wrap]").classList.toggle("is-disabled", !isOut);

        const bricksEl = body.querySelector("[data-bricks]");
        const barsEl = body.querySelector("[data-bars]");
        const readEl = body.querySelector("[data-readout]");

        if (isOut) {
          const matchedPreset = RVQ_PRESETS.some((p) => p.q === state.rvq);
          let rowsHtml = RVQ_PRESETS.map((p) => renderBrickRow(p.q, p.label, p.tag, p.q === state.rvq)).join("");
          if (!matchedPreset) {
            rowsHtml = renderBrickRow(state.rvq, `当前自定义 (${state.rvq}-RVQ)`, `1 语义 + ${state.rvq - 1} 残差`, true) + rowsHtml;
          }
          bricksEl.innerHTML = `
            <div class="mh-legend" style="margin-bottom:8px">
              <span><i class="mh-part-0"></i>L0 语义主干（Slow AR / Talker）</span>
              <span><i class="mh-part-2"></i>L1..L${state.rvq - 1} 声学残差（Fast AR / MTP 帧内串行）</span>
              <span style="margin-left:auto;font-family:var(--font-mono);font-size:11px">每帧 1 格 = 1 层码本（点行切换）</span>
            </div>
            <div class="mh-bars" data-preset-rows>${rowsHtml}</div>
          `;

          const kvMax = Math.max(frames, fastStaticLen, 1);
          const tokMax = Math.max(frames, refTextTok, 1);
          barsEl.innerHTML =
            renderBar("Slow AR Paged KV", `${frames} 帧 (O(T))`, (frames / kvMax) * 100, "var(--ev-b)") +
            renderBar("Fast AR Static KV", `恒长 ${fastStaticLen} (零增长)`, (fastStaticLen / kvMax) * 100, "var(--ev-a)") +
            renderBar("音频帧 vs 等长文本", `${frames} vs ~${refTextTok} tok (${frameVsText.toFixed(1)}×)`, (frames / tokMax) * 100, "var(--ev-d)");

          readEl.innerHTML =
            `输出 <code>24 kHz / ${state.fps} Hz</code> 压缩比 <b>${compRatio}:1</b>（${msPerFrame.toFixed(0)} ms/帧，${state.dur} s = ${samples.toLocaleString("en-US")} 点 → <b>${frames} 帧 × ${state.rvq} 码本 = ${totalCodes.toLocaleString("en-US")}</b> 离散码）。` +
            `<b>Qwen3-Omni</b> 视频实测音频输出均值 <b>545.4</b> 为文本 <b>150.9</b> 的 <b>3.6×</b> <span class="ow-tag b">[B]</span>；` +
            `Slow AR 须维护随句长增长的 <b>Paged KV (${frames})</b>，而 Fast AR / MTP 仅需每帧复位的恒长 <b>Static KV (${fastStaticLen})</b>。`;
        } else {
          const melPerOut = Math.max(1, Math.round(100 / state.fps)); // 100 Hz Mel -> fps
          let melBricks = "";
          for (let i = 0; i < 16; i++) {
            melBricks += `<i class="${i < Math.min(16, melPerOut) ? "mh-brick mh-part-2" : "mh-brick"}"></i>`;
          }
          let autBricks = "";
          for (let i = 0; i < 16; i++) {
            autBricks += `<i class="${i === 0 ? "mh-brick mh-part-0" : "mh-brick"}"></i>`;
          }
          bricksEl.innerHTML = `
            <div class="mh-legend" style="margin-bottom:8px">
              <span><i class="mh-part-2"></i>10 ms Mel 频谱帧（16 kHz 输入）</span>
              <span><i class="mh-part-0"></i>8× Conv2D 下采样后 1 帧 AuT 连续特征</span>
            </div>
            <div class="mh-bars">
              <div class="mh-bar-item"><span>输入 Mel 帧</span><span class="mh-meter" style="grid-template-columns:repeat(16,minmax(0,1fr))">${melBricks}</span><span style="font-family:var(--font-mono);font-size:11.2px">${melPerOut} 帧 / 输出步</span></div>
              <div class="mh-bar-item active"><span>AuT 连续特征</span><span class="mh-meter" style="grid-template-columns:repeat(16,minmax(0,1fr))">${autBricks}</span><span style="font-family:var(--font-mono);font-size:11.2px">1 帧 (${compRatio}:1)</span></div>
            </div>
          `;

          const melFrames = Math.ceil((state.dur * 1000) / 10);
          barsEl.innerHTML =
            renderBar("Mel 频谱帧 (10 ms)", `${melFrames} 帧`, 100, "var(--ev-d)") +
            renderBar("AuT 8× Conv 后帧", `${frames} 帧 (${compRatio}:1)`, (frames / Math.max(melFrames, 1)) * 100, "var(--ev-b)") +
            renderBar("等长文本参考 Token", `~${refTextTok} tok`, (refTextTok / Math.max(melFrames, 1)) * 100, "var(--ev-a)");

          readEl.innerHTML =
            `输入编码器 <b>AuT (650M, 32L)</b> 将音频重采样至 <code>16 kHz</code>（${state.dur} s = <b>${samples.toLocaleString("en-US")}</b> 采样点），经 128 维 Mel（25 ms 窗 / 10 ms 步）与 8× Conv2D 压为 <b>${frames} 帧 ${state.fps} Hz</b> 连续特征，时间压缩比 <b>${compRatio}:1</b> <span class="ow-tag b">[B]</span>（区分于输出端 24 kHz EnCodec 的 1920:1）。`;
        }
      }

      body.querySelector('[data-group="dir"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-val]");
        if (!btn) return;
        state.dir = btn.dataset.val;
        body.querySelectorAll('[data-group="dir"] .ow-pill').forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
      body.querySelector("[data-bricks]").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-rvq-preset]");
        if (!btn) return;
        state.rvq = Number(btn.dataset.rvqPreset);
        const inp = body.querySelector('[data-in="rvq"]');
        if (inp) inp.value = String(state.rvq);
        draw();
      });
      body.addEventListener("input", (e) => {
        const key = e.target.dataset.in;
        if (!key) return;
        state[key] = Number(e.target.value);
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 2. async-chunk-gantt (Ch 04) — 6 layers + concurrency + Playhead + zero SVG clipping
  // Fixes audit-live-ux P1-3 (" ms" clip at 5884 ms) & audit-facts P0-1 (Qwen3-Omni)
  // =========================================================================
  REGISTRY["async-chunk-gantt"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 02",
        "Qwen3-Omni 六层递进流水线与 TTFP 阶梯",
        "3×GPU · Seed-TTS EN · 60 个实测点 [B]"
      );
      const body = root.querySelector(".ow-body");

      const STAGES = [
        {
          name: "① Batch",
          metrics: { 1: { qps: 0.29, ttfp: 3456, rtf: 0.82 }, 16: { qps: 0.55, ttfp: 6377, rtf: 0.93 }, 32: { qps: 1.09, ttfp: 5824, rtf: 0.99 }, 64: { qps: 2.16, ttfp: 5884, rtf: 1.15 } },
          status: "同步阶段屏障 + Eager 发射税",
          summary: "三阶段串行等待全量完结再交接，<code>c=64</code> 下 RTF 1.15 慢于实时。",
        },
        {
          name: "② +Graph",
          metrics: { 1: { qps: 1.34, ttfp: 745, rtf: 0.19 }, 16: { qps: 2.74, ttfp: 1624, rtf: 0.27 }, 32: { qps: 5.72, ttfp: 1932, rtf: 0.38 }, 64: { qps: 8.60, ttfp: 2790, rtf: 0.59 } },
          status: "差异化 CUDA Graph（吞吐 +299%）",
          summary: "外层 <code>CUDAGraphWrapper</code> + 5L MTP <code>torch.compile(epilogue_fusion=False)</code> + Code2Wav 形状桶，RTF 首次快于实时。",
        },
        {
          name: "③ +AsyncChunk",
          metrics: { 1: { qps: 1.67, ttfp: 129, rtf: 0.16 }, 16: { qps: 3.01, ttfp: 315, rtf: 0.29 }, 32: { qps: 5.69, ttfp: 425, rtf: 0.39 }, 64: { qps: 9.30, ttfp: 655, rtf: 0.63 } },
          status: "首块 4 帧流水线 · 步间气泡 ~2.8 ms",
          summary: "<code>_prewarm_async_chunk_stages</code> 占位 + 首块 4 帧（<code>c=64</code> TTFP 骤降 <b>77%</b>），但同步构包在 Talker 步间留下 <b>2.8 ms</b> 气泡致 RTF 反弹至 0.63。",
        },
        {
          name: "④ +AsyncOut",
          metrics: { 1: { qps: 1.91, ttfp: 121, rtf: 0.14 }, 16: { qps: 3.49, ttfp: 279, rtf: 0.23 }, 32: { qps: 6.55, ttfp: 433, rtf: 0.31 }, 64: { qps: 11.3, ttfp: 631, rtf: 0.47 } },
          status: "OmniAsyncOutput · 气泡 2.8 ms → 41 µs (~68×)",
          summary: "环形槽异步 D2H 消除步间空洞，<code>c=1</code> TTFP 达 <b>121 ms (-96.5%)</b>，<code>c=64</code> 吞吐跃升 <b>+21.5%</b>、RTF 降至 <b>0.47 (-25.4%)</b>。",
        },
        {
          name: "⑤ +2×Rep",
          metrics: { 1: { qps: 1.90, ttfp: 129, rtf: 0.13 }, 16: { qps: 3.60, ttfp: 280, rtf: 0.23 }, 32: { qps: 6.77, ttfp: 409, rtf: 0.31 }, 64: { qps: 11.7, ttfp: 632, rtf: 0.47 } },
          status: "GPU 0 Thinker · GPU 1/2 双副本 Talker/Code2Wav",
          summary: "<code>c=64</code> 相对 Batch 达 <b>5.42×</b>、TTFP 降 <b>89.3%</b>；注意 Table 7 警示：<code>3×H100 C=32</code> 长定长负载下瓶颈会回迁单卡 Thinker（RTF 0.630→0.732）。",
        },
        {
          name: "⑥ +HotPath",
          metrics: null,
          status: "长上下文单请求专项 · O(1) 单行 embed.decode",
          summary: "独立长上下文专项（非 Table A 并发矩阵）：PR #3007/#3164/#3878 令 E2EL <b>21.28→7.37 s (-65.4%)</b>、TTFP <b>3197→1796 ms (-43.8%)</b>、RTF <b>0.71→0.28</b>。",
        },
      ];

      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-pills" data-group="stage">
            ${STAGES.map((st, i) => `<button type="button" class="ow-pill${i === 4 ? " active" : ""}" data-val="${i}">${esc(st.name)}</button>`).join("")}
          </div>
          <div class="ow-ctrl-group">
            <div class="ow-pills" data-group="conc">
              ${[1, 16, 32, 64].map((c) => `<button type="button" class="ow-pill mono${c === 64 ? " active" : ""}" data-val="${c}">c=${c}</button>`).join("")}
            </div>
            <div class="ow-transport" aria-label="时间轴播放控制">
              <button type="button" class="ow-tbtn" data-step="-1" aria-label="后退">${ICO.prev}</button>
              <button type="button" class="ow-tbtn" data-play aria-label="播放时间轴">${ICO.play}</button>
              <button type="button" class="ow-tbtn" data-step="1" aria-label="前进">${ICO.next}</button>
            </div>
          </div>
        </div>
        <div class="ow-canvas-box" data-viz></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { stage: 4, conc: 64, phase: 0 };
      let timer = null;

      function stop() {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        const pb = body.querySelector("[data-play]");
        if (pb) {
          pb.innerHTML = ICO.play;
          pb.classList.remove("is-active");
          pb.setAttribute("aria-label", "播放时间轴");
        }
      }

      function draw() {
        const st = STAGES[state.stage];
        const base = STAGES[0].metrics[state.conc];
        const m = st.metrics ? st.metrics[state.conc] : null;
        const W = 760, H = 182;
        const x0 = 104, xEnd = 736, span = xEnd - x0;
        let bars = "";
        let ttfpX = x0 + 500;

        if (state.stage === 0 || state.stage === 1) {
          const sc = state.stage === 0 ? 1.0 : 0.48;
          const w0 = 196 * sc, w1 = 274 * sc, w2 = 104 * sc;
          bars += `<rect x="${x0}" y="28" width="${w0}" height="26" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.2"/>`;
          bars += `<text x="${(x0 + w0 / 2).toFixed(1)}" y="45" font-size="10.2" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Thinker 全量</text>`;
          bars += `<line x1="${(x0 + w0).toFixed(1)}" y1="54" x2="${(x0 + w0).toFixed(1)}" y2="70" stroke="var(--danger)" stroke-dasharray="3 2" stroke-width="1.2"/>`;
          bars += `<rect x="${(x0 + w0).toFixed(1)}" y="70" width="${w1}" height="26" rx="5" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.2"/>`;
          bars += `<text x="${(x0 + w0 + w1 / 2).toFixed(1)}" y="87" font-size="10.2" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">Talker 全量等待</text>`;
          bars += `<line x1="${(x0 + w0 + w1).toFixed(1)}" y1="96" x2="${(x0 + w0 + w1).toFixed(1)}" y2="112" stroke="var(--danger)" stroke-dasharray="3 2" stroke-width="1.2"/>`;
          bars += `<rect x="${(x0 + w0 + w1).toFixed(1)}" y="112" width="${w2}" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.2"/>`;
          bars += `<text x="${(x0 + w0 + w1 + w2 / 2).toFixed(1)}" y="129" font-size="10" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Code2Wav</text>`;
          ttfpX = x0 + w0 + w1 + 24;
        } else {
          const hasAsyncOut = state.stage >= 3;
          const hasRep = state.stage >= 4;
          const hasHot = state.stage >= 5;
          const gapPx = hasAsyncOut ? 3 : 14;
          const cw = hasHot ? 58 : 66;
          const nChunks = 6;
          for (let i = 0; i < nChunks; i++) {
            const cx = x0 + i * (cw * 0.72 + 5);
            bars += `<rect x="${cx.toFixed(1)}" y="28" width="${(cw * 0.72).toFixed(1)}" height="24" rx="4" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.1"/>`;
            bars += `<text x="${(cx + cw * 0.36).toFixed(1)}" y="44" font-size="9.6" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">${hasHot ? "d" + i : "T" + i}</text>`;
          }
          const tStart = x0 + 38;
          for (let i = 0; i < nChunks; i++) {
            const lane = hasRep ? i % 2 : 0;
            const cx = hasRep ? tStart + Math.floor(i / 2) * (cw + gapPx + 6) + lane * 26 : tStart + i * (cw + gapPx);
            const cy = hasRep ? (lane === 0 ? 64 : 87) : 70;
            const ch = hasRep ? 19 : 25;
            if (cx + cw < xEnd) {
              bars += `<rect x="${cx.toFixed(1)}" y="${cy}" width="${cw}" height="${ch}" rx="4" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.1"/>`;
              bars += `<text x="${(cx + cw / 2).toFixed(1)}" y="${(cy + ch / 2 + 3.2).toFixed(1)}" font-size="9.2" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">${i === 0 ? "4f首" : "25f"}${hasRep ? "·R" + lane : ""}</text>`;
              if (!hasAsyncOut && i < nChunks - 1 && cx + cw + gapPx < xEnd) {
                bars += `<rect x="${(cx + cw + 1).toFixed(1)}" y="${cy + 3}" width="${gapPx - 2}" height="${ch - 6}" rx="2" fill="var(--danger-bg)" stroke="var(--danger)" stroke-width="0.7"/>`;
              }
            }
          }
          const vStart = tStart + cw + 8;
          for (let i = 0; i < nChunks; i++) {
            const lane = hasRep ? i % 2 : 0;
            const cx = hasRep ? vStart + Math.floor(i / 2) * (cw + gapPx + 6) + lane * 26 : vStart + i * (cw + gapPx);
            const cy = hasRep ? (lane === 0 ? 116 : 138) : 118;
            const ch = hasRep ? 18 : 24;
            const vw = cw * 0.78;
            if (cx + vw < xEnd) {
              bars += `<rect x="${cx.toFixed(1)}" y="${cy}" width="${vw.toFixed(1)}" height="${ch}" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.1"/>`;
              bars += `<text x="${(cx + vw / 2).toFixed(1)}" y="${(cy + ch / 2 + 3.2).toFixed(1)}" font-size="9" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">PCM${i}</text>`;
            }
          }
          ttfpX = vStart + cw * 0.78;
        }

        // Guaranteed inside viewBox (fixes audit-live-ux P1-3 clipping " ms" at 5884 ms!)
        const ttfpLabel = m ? `TTFP ${m.ttfp} ms` : "TTFP 1796 ms (-43.8%)";
        const flipLeft = ttfpX > xEnd - 155;
        const lblX = flipLeft ? ttfpX - 7 : ttfpX + 7;
        const lblAnchor = flipLeft ? "end" : "start";

        // Smooth playhead when phase > 0
        const phX = state.phase > 0 ? x0 + (state.phase / 100) * span : null;
        const playheadSvg = phX !== null
          ? `<line x1="${phX.toFixed(1)}" y1="16" x2="${phX.toFixed(1)}" y2="160" stroke="var(--accent)" stroke-width="1.5" stroke-opacity="0.85"/>
             <circle cx="${phX.toFixed(1)}" cy="16" r="3.2" fill="var(--accent)"/>`
          : "";

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Qwen3-Omni 三阶段流水线甘特图">
            <text x="12" y="45" font-size="10.8" font-weight="650" fill="var(--ev-b)" style="font-family:var(--font-mono)">Thinker</text>
            <text x="12" y="87" font-size="10.8" font-weight="650" fill="var(--ev-d)" style="font-family:var(--font-mono)">Talker</text>
            <text x="12" y="131" font-size="10.8" font-weight="650" fill="var(--ev-a)" style="font-family:var(--font-mono)">Code2Wav</text>
            <line x1="${x0}" y1="16" x2="${x0}" y2="160" stroke="var(--border)"/>
            <line x1="${x0}" y1="160" x2="${xEnd}" y2="160" stroke="var(--border)"/>
            ${bars}
            <line x1="${ttfpX.toFixed(1)}" y1="16" x2="${ttfpX.toFixed(1)}" y2="160" stroke="var(--danger)" stroke-width="1.6" stroke-dasharray="4 3"/>
            <text x="${lblX.toFixed(1)}" y="22" font-size="10.2" font-weight="700" fill="var(--danger)" text-anchor="${lblAnchor}" style="font-family:var(--font-mono)">${esc(ttfpLabel)}</text>
            ${playheadSvg}
            <text x="${x0}" y="175" font-size="10.2" fill="var(--text-muted)" style="font-family:var(--font-sans)">${esc(st.status)}</text>
          </svg>
        `;

        const readEl = body.querySelector("[data-readout]");
        if (m) {
          const qpsGain = (m.qps / base.qps).toFixed(2);
          const ttfpDrop = ((1 - m.ttfp / base.ttfp) * 100).toFixed(1);
          readEl.innerHTML =
            `<b>Qwen3-Omni (${esc(st.name)} · c=${state.conc})</b> <span class="ow-tag b">[B]</span>：吞吐 <b>${m.qps} req/s</b>（相对 Batch <b>${qpsGain}×</b>），TTFP <b>${m.ttfp} ms</b>${state.stage > 0 ? `（降 ${ttfpDrop}%）` : ""}，RTF <b>${m.rtf.toFixed(2)}</b>。${st.summary}`;
        } else {
          readEl.innerHTML = `<b>Qwen3-Omni (${esc(st.name)})</b> <span class="ow-tag b">[B]</span>：${st.summary}`;
        }
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = Number(btn.dataset.val);
          grp.querySelectorAll(".ow-pill").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.querySelectorAll("[data-step]").forEach((btn) => {
        btn.addEventListener("click", () => {
          stop();
          const dir = Number(btn.dataset.step);
          state.phase = Math.max(0, Math.min(100, state.phase + dir * 12));
          draw();
        });
      });
      body.querySelector("[data-play]").addEventListener("click", (e) => {
        if (timer) {
          stop();
          return;
        }
        const pb = e.currentTarget;
        pb.innerHTML = ICO.pause;
        pb.classList.add("is-active");
        pb.setAttribute("aria-label", "暂停时间轴");
        if (state.phase >= 100) state.phase = 0;
        timer = setInterval(() => {
          if (!root.isConnected) {
            stop();
            return;
          }
          state.phase = state.phase >= 100 ? 0 : Math.min(100, state.phase + 4);
          draw();
        }, 120);
      });
      draw();
    },
  };

  // =========================================================================
  // 3. step-cb-timeline (Ch 05) — Strict RequestBatchSamplingParamsKey FIFO HOL vs Step-Level CB
  // Fixes audit-facts P1-3 (Request-Level identical-step & FIFO HOL blocking)
  // =========================================================================
  REGISTRY["step-cb-timeline"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 03",
        "Diffusion 连续批处理：Request-Level FIFO vs Step-Level CB",
        "RequestBatchSamplingParamsKey × StepScheduler"
      );
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-pills" data-group="view">
            <button type="button" class="ow-pill active" data-val="both">双轨对比</button>
            <button type="button" class="ow-pill" data-val="req">Request-Level Batch</button>
            <button type="button" class="ow-pill" data-val="step">Step-Level CB</button>
          </div>
          <div class="ow-ctrl-group">
            <div class="ow-pills" data-group="maxb">
              <button type="button" class="ow-pill mono" data-val="2">max_num_seqs=2</button>
              <button type="button" class="ow-pill mono active" data-val="4">max_num_seqs=4</button>
            </div>
            <div class="ow-transport" aria-label="去噪步播放控制">
              <button type="button" class="ow-tbtn" data-step="-1" aria-label="上一步">${ICO.prev}</button>
              <button type="button" class="ow-tbtn" data-play aria-label="播放去噪步">${ICO.play}</button>
              <button type="button" class="ow-tbtn" data-step="1" aria-label="下一步">${ICO.next}</button>
            </div>
          </div>
        </div>
        <div class="ow-ctrl-grid">
          <label class="ow-slider"><span>请求到达错峰</span><input type="range" min="2" max="14" step="2" value="6" data-in="stagger"/><output data-out="stagger"></output></label>
          <label class="ow-slider"><span>R0 去噪步数</span><input type="range" min="30" max="60" step="5" value="50" data-in="r0steps"/><output data-out="r0steps"></output></label>
        </div>
        <div class="ow-canvas-box" data-viz></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { view: "both", maxb: 4, stagger: 6, r0steps: 50, tick: 0 };
      let timer = null;

      function stop() {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        const pb = body.querySelector("[data-play]");
        if (pb) {
          pb.innerHTML = ICO.play;
          pb.classList.remove("is-active");
          pb.setAttribute("aria-label", "播放去噪步");
        }
      }

      function simulate() {
        const reqs = [
          { id: "R0", arrive: 0, steps: state.r0steps, bg: "var(--ev-b-bg)", stroke: "var(--ev-b)" },
          { id: "R1", arrive: state.stagger, steps: 20, bg: "var(--ev-a-bg)", stroke: "var(--ev-a)" },
          { id: "R2", arrive: state.stagger * 2, steps: 30, bg: "var(--ev-d-bg)", stroke: "var(--ev-d)" },
          { id: "R3", arrive: state.stagger * 3, steps: 20, bg: "var(--ev-c-bg)", stroke: "var(--ev-c)" },
        ];

        // Mode A: RequestScheduler STRICT FIFO + identical num_inference_steps (RequestBatchSamplingParamsKey)
        const reqRes = [];
        let tWave = 0;
        const queue = reqs.map((r) => ({ ...r }));
        while (queue.length) {
          if (queue[0].arrive > tWave) tWave = queue[0].arrive;
          const head = queue[0];
          const batch = [];
          // Scan strictly from FIFO head; stop at first incompatible num_inference_steps!
          while (
            batch.length < state.maxb &&
            queue.length > 0 &&
            queue[0].arrive <= tWave &&
            queue[0].steps === head.steps
          ) {
            batch.push(queue.shift());
          }
          const waveSteps = head.steps;
          batch.forEach((r) => {
            reqRes.push({ ...r, start: tWave, end: tWave + waveSteps, wait: tWave - r.arrive });
          });
          tWave += waveSteps;
        }

        // Mode B: StepScheduler dynamic join at next step boundary + immediate retire
        const stepRes = reqs.map((r) => ({ ...r, start: -1, end: -1, rem: r.steps }));
        let t = 0;
        const active = [];
        while (stepRes.some((r) => r.rem > 0)) {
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

        return {
          reqRes,
          stepRes,
          reqSpan: Math.max(...reqRes.map((r) => r.end)),
          stepSpan: Math.max(...stepRes.map((r) => r.end)),
        };
      }

      function draw() {
        body.querySelector('[data-out="stagger"]').value = `${state.stagger} 步`;
        body.querySelector('[data-out="r0steps"]').value = `${state.r0steps} 步`;
        const sim = simulate();
        const maxT = Math.max(
          state.view === "step" ? sim.stepSpan : sim.reqSpan,
          state.view === "req" ? sim.reqSpan : sim.stepSpan,
          1
        );
        if (state.tick > maxT) state.tick = maxT;

        const W = 760;
        const showReq = state.view !== "step";
        const showStep = state.view !== "req";
        const H = showReq && showStep ? 236 : 122;
        const x0 = 66, xW = 576; // 118px right room for labels -> zero clipping!
        const sx = (t) => x0 + (t / maxT) * xW;

        const drawTrack = (list, yTop, title, titleColor) => {
          let g = `<text x="10" y="${yTop - 7}" font-size="10.8" font-weight="650" fill="${titleColor}" style="font-family:var(--font-sans)">${esc(title)}</text>`;
          list.forEach((r, idx) => {
            const y = yTop + idx * 22;
            g += `<text x="10" y="${y + 13}" font-size="10" font-weight="650" fill="var(--text-muted)" style="font-family:var(--font-mono)">${r.id}(${r.steps})</text>`;
            const ax = sx(r.arrive), stx = sx(r.start), enx = sx(r.end);
            if (r.wait > 0) {
              g += `<rect x="${ax.toFixed(1)}" y="${y + 4}" width="${Math.max(2, stx - ax).toFixed(1)}" height="10" rx="2" fill="var(--danger-bg)" stroke="var(--danger)" stroke-width="0.9" stroke-dasharray="3 2"/>`;
            }
            const isNow = state.tick > 0 && state.tick > r.start && state.tick <= r.end;
            g += `<rect x="${stx.toFixed(1)}" y="${y + 1}" width="${Math.max(4, enx - stx).toFixed(1)}" height="16" rx="4" fill="${r.bg}" stroke="${r.stroke}" stroke-width="${isNow ? 2 : 1.15}"/>`;
            g += `<text x="${(enx + 6).toFixed(1)}" y="${y + 12.5}" font-size="9.6" fill="var(--text-muted)" style="font-family:var(--font-mono)">+${r.wait}w → T${r.end}</text>`;
          });
          return g;
        };

        let inner = "";
        if (showReq) {
          inner += drawTrack(
            sim.reqRes,
            24,
            `Request-Level Batch (同步数 Key + FIFO 队头阻塞 · 总跨度 ${sim.reqSpan} ticks)`,
            "var(--danger)"
          );
        }
        if (showReq && showStep) {
          inner += `<line x1="10" y1="118" x2="${W - 10}" y2="118" stroke="var(--border-soft)" stroke-dasharray="4 3"/>`;
        }
        if (showStep) {
          inner += drawTrack(
            sim.stepRes,
            showReq ? 140 : 24,
            `Step-Level CB (步边界动态插队 + 完结即退 · 总跨度 ${sim.stepSpan} ticks)`,
            "var(--ev-a)"
          );
        }
        if (state.tick > 0) {
          const px = sx(state.tick);
          inner += `<line x1="${px.toFixed(1)}" y1="10" x2="${px.toFixed(1)}" y2="${H - 8}" stroke="var(--accent)" stroke-width="1.5"/>
            <text x="${Math.min(W - 44, px + 4).toFixed(1)}" y="14" font-size="9.6" font-weight="700" fill="var(--accent)" style="font-family:var(--font-mono)">T${state.tick}</text>`;
        }

        body.querySelector("[data-viz]").innerHTML = `<svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Request-Level vs Step-Level CB 时间轴">${inner}</svg>`;

        const avgReqWait = sim.reqRes.reduce((s, r) => s + r.wait, 0) / sim.reqRes.length;
        const avgStepWait = sim.stepRes.reduce((s, r) => s + r.wait, 0) / sim.stepRes.length;
        const savePct = ((1 - sim.stepSpan / sim.reqSpan) * 100).toFixed(1);

        body.querySelector("[data-readout]").innerHTML =
          `<b>RequestScheduler</b> 严守 <code>RequestBatchSamplingParamsKey</code>（须同 <code>num_inference_steps</code> 且遇首个不兼容即停扫 FIFO）：<code>R1(20)</code> 独跑，<code>R2(30)</code> 在队头阻塞 <code>R3(20)</code>，平均等待 <b>${avgReqWait.toFixed(1)} ticks</b>（总跨度 <b>${sim.reqSpan}</b>）；` +
          `<b>StepScheduler</b> 在步边界动态插入并独立退休，平均等待降至 <b>${avgStepWait.toFixed(1)} ticks</b>、总跨度缩减 <b>${savePct}%</b>（H100 512² 实测 <b>1.98×</b>，显存仅增 <b>+5 MiB</b> <span class="ow-tag b">[B]</span>；当前暂不兼容 Diffusion Cache 与 <code>mp</code> 异步 D2H）。`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = key === "maxb" ? Number(btn.dataset.val) : btn.dataset.val;
          grp.querySelectorAll(".ow-pill").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.addEventListener("input", (e) => {
        const key = e.target.dataset.in;
        if (!key) return;
        state[key] = Number(e.target.value);
        draw();
      });
      body.querySelectorAll("[data-step]").forEach((btn) => {
        btn.addEventListener("click", () => {
          stop();
          const sim = simulate();
          const maxT = Math.max(sim.reqSpan, sim.stepSpan, 1);
          state.tick = Math.max(0, Math.min(maxT, state.tick + Number(btn.dataset.step) * 5));
          draw();
        });
      });
      body.querySelector("[data-play]").addEventListener("click", (e) => {
        if (timer) {
          stop();
          return;
        }
        const pb = e.currentTarget;
        pb.innerHTML = ICO.pause;
        pb.classList.add("is-active");
        pb.setAttribute("aria-label", "暂停去噪步");
        const sim = simulate();
        const maxT = Math.max(sim.reqSpan, sim.stepSpan, 1);
        if (state.tick >= maxT) state.tick = 0;
        timer = setInterval(() => {
          if (!root.isConnected) {
            stop();
            return;
          }
          const curSim = simulate();
          const cap = Math.max(curSim.reqSpan, curSim.stepSpan, 1);
          state.tick = state.tick >= cap ? 0 : state.tick + 2;
          draw();
        }, 110);
      });
      draw();
    },
  };

  // =========================================================================
  // 4. mixfusion-gcd (Ch 06) — flashmla-layout proportional physical slice strip (.w-byte-strip/.pad) + .ch02-bar
  // Fixes audit-facts P1-2 (16.7% saved = +20.0% waste avoided) & P0-5 (3-img 10 vs 4-img 11 chunks)
  // =========================================================================
  REGISTRY["mixfusion-gcd"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 04",
        "MixFusion 1D GCD 零填充切块与预算门控",
        "patch=16 · C ≥ 256 · N ≤ 128"
      );
      const body = root.querySelector(".ow-body");

      const RES = [
        { id: "512", label: "512²", tok: 1024, color: "var(--ev-d)" },
        { id: "768", label: "768²", tok: 2304, color: "var(--ev-c)" },
        { id: "1024x768", label: "1024×768", tok: 3072, color: "var(--ev-a)" },
        { id: "768x1024", label: "768×1024", tok: 3072, color: "var(--ev-c)" },
        { id: "1024", label: "1024²", tok: 4096, color: "var(--ev-b)" },
        { id: "1328", label: "1328² (6889 素数陷阱)", tok: 6889, color: "var(--danger)", trap: true },
        { id: "1536", label: "1536²", tok: 9216, color: "var(--ev-b)" },
      ];

      const selected = new Set(["1024", "1024x768", "768x1024"]);
      let backend = "cuda";
      let pr11865 = true;
      let focusResId = "1024";
      const TEXT_LEN = 128;

      body.innerHTML = `
        <div class="ow-ctrl-group">
          <span class="ow-lbl">混批分辨率 (2–5 张)</span>
          <div class="ow-pills" data-group="res">
            ${RES.map((r) => `<button type="button" class="ow-pill mono${r.trap ? " is-warn" : ""}${selected.has(r.id) ? " active" : ""}" data-res="${r.id}">${esc(r.label)}</button>`).join("")}
          </div>
        </div>
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">Attention 后端</span>
            <div class="ow-pills" data-group="backend">
              <button type="button" class="ow-pill active" data-val="cuda">CUDA Varlen</button>
              <button type="button" class="ow-pill" data-val="ascend">Ascend 910B1</button>
              <button type="button" class="ow-pill" data-val="nomask">Fixed-Length</button>
            </div>
          </div>
          <button type="button" class="ow-pill active" data-pr="1" aria-pressed="true">PR #11865 同图长快路径：开</button>
        </div>
        <div class="ow-canvas-box" data-tiles></div>
        <div class="ow-bars" data-bars></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      function draw() {
        const items = RES.filter((r) => selected.has(r.id));
        if (!items.some((it) => it.id === focusResId)) focusResId = items[0].id;
        const toks = items.map((r) => r.tok);
        const C = gcdList(toks);
        const totalTok = toks.reduce((a, b) => a + b, 0);
        const N = Math.round(totalTok / C);
        const fits = C >= 256 && N <= 128;
        const maxTok = Math.max(...toks);
        const paddedTotal = maxTok * items.length;
        const padTok = Math.max(0, paddedTotal - totalTok);
        const savedPct = paddedTotal > 0 ? (1 - totalTok / paddedTotal) * 100 : 0;
        const wastePct = totalTok > 0 ? (padTok / totalTok) * 100 : 0;

        const cu = [0];
        items.forEach((it) => cu.push(cu[cu.length - 1] + it.tok + TEXT_LEN));
        const buckets = new Map();
        items.forEach((it) => buckets.set(it.tok, (buckets.get(it.tok) || 0) + 1));
        const allSame = buckets.size === 1;

        const tilesEl = body.querySelector("[data-tiles]");
        if (!fits) {
          const padStrip = items
            .map((it) => `<div class="w-byte-seg static" style="flex:${it.tok} 1 0;border-top-color:${it.color}"><b>${esc(it.label.split(" ")[0])}</b><span>${it.tok} tok</span></div>`)
            .join("") +
            (padTok > 0 ? `<div class="w-byte-seg static pad" style="flex:${padTok} 1 0"><b>+${padTok.toLocaleString("en-US")}</b><span>补零浪费</span></div>` : "");
          tilesEl.innerHTML = `<div class="ow-gate-banner">
            <strong>REJECT · fits_chunk_budget 质数门控拦截（Fail-Closed）</strong><br/>
            <code>gcd(${toks.join(", ")}) = ${C}</code>（&lt; 256）导致切块碎片化为 <b>${N.toLocaleString("en-US")} chunks</b>（&gt; 128）。移除互质尺寸（如 <code>1328² = 83×83 = 6889</code>）即可单调安全恢复大块。
          </div>
          <div class="w-byte-row" style="margin-top:9px">
            <div class="w-byte-row-lbl"><b>Pad-to-Max</b><span>${paddedTotal.toLocaleString("en-US")} tok</span></div>
            <div class="w-byte-strip flex1">${padStrip}</div>
          </div>`;
        } else {
          let offset = 0;
          let focusInfo = "";
          const packedSegs = items.map((it, idx) => {
            const cnt = Math.round(it.tok / C);
            const isSel = it.id === focusResId;
            if (isSel) {
              focusInfo = `选中 <b>${esc(it.label)}</b>：占 <b>${cnt} × ${C}</b> 切片（1D 偏移 <code>[${offset}..${offset + it.tok - 1}]</code>，Varlen <code>cu_seqlens[${idx}..${idx + 1}] = [${cu[idx]}, ${cu[idx + 1]}]</code>）`;
            }
            offset += it.tok;
            return `<button type="button" class="w-byte-seg${isSel ? " active" : ""}" data-seg="${it.id}" style="flex:${it.tok} 1 0;border-top-color:${it.color}">
              <b>${esc(it.label)}</b>
              <span>${cnt} × ${C} tok</span>
            </button>`;
          }).join("");

          const padSegs = items.map((it) =>
            `<div class="w-byte-seg static" style="flex:${it.tok} 1 0;border-top-color:${it.color}">
              <b>${esc(it.label)}</b>
              <span>${it.tok} tok</span>
            </div>`
          ).join("") + (padTok > 0
            ? `<div class="w-byte-seg static pad" style="flex:${padTok} 1 0">
                <b>+${padTok.toLocaleString("en-US")} PAD</b>
                <span>省 ${savedPct.toFixed(1)}% / 避 +${wastePct.toFixed(1)}% 浪费</span>
              </div>`
            : "");

          let routeTitle = "", routeSub = "";
          if (backend === "cuda") {
            routeTitle = "CUDA FlashAttention Varlen 单 Kernel 硬隔离";
            routeSub = `cu_seqlens = [${cu.join(", ")}] (含 ${TEXT_LEN} text tok/req)`;
          } else if (backend === "ascend") {
            if (allSame && pr11865) {
              routeTitle = "Ascend 910B1 · PR #11865 同图长直连快路径（零 gather/scatter）";
              routeSub = `同图长 ${toks[0]} tok 直连（4×768² 实测 2050.5→1608.9 ms, -21.5%）`;
            } else {
              const bStr = Array.from(buckets.entries()).map(([l, c]) => `${l}桶×${c}`).join(" + ");
              routeTitle = "Ascend 910B1 · 图像长度分桶 + 文本 Key Mask";
              routeSub = `分桶：${bStr} · 逐请求独立 batch 行与 2D RoPE`;
            }
          } else {
            routeTitle = "Fixed-Length 无 Mask 兜底";
            routeSub = `按 text + img 总长完全一致拆为 ${buckets.size} 组独立执行`;
          }

          tilesEl.innerHTML = `
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:11.6px;color:var(--ow-muted)">
              <span><b style="color:var(--ow-ink)">PASS</b> · Packed Tensor <code style="font-family:var(--font-mono);color:var(--ev-b)">[${N}, ${C}, D]</code>（点选切片看 1D 偏移）</span>
              <span style="font-family:var(--font-mono)">C=${C} ≥ 256 · N=${N} ≤ 128</span>
            </div>
            <div class="w-byte-row">
              <div class="w-byte-row-lbl"><b style="color:var(--ev-a)">MixFusion</b><span>${totalTok.toLocaleString("en-US")} tok</span></div>
              <div class="w-byte-strip flex1" data-segs>${packedSegs}</div>
            </div>
            <div class="w-byte-row" style="margin-top:6px">
              <div class="w-byte-row-lbl"><b>Pad-to-Max</b><span>${paddedTotal.toLocaleString("en-US")} tok</span></div>
              <div class="w-byte-strip flex1">${padSegs}</div>
            </div>
            <div class="w-byte-cmp" style="margin-top:7px">${focusInfo}</div>
            <div class="ow-route-strip"><b>Attention 路由：</b><span>${esc(routeTitle)}</span><code>${esc(routeSub)}</code></div>
          `;
        }

        body.querySelector("[data-bars]").innerHTML =
          renderBar("Pad-to-Max 补零基线", `${paddedTotal.toLocaleString("en-US")} tok`, 100, "var(--text-dim)") +
          renderBar("MixFusion 实际计算", `${totalTok.toLocaleString("en-US")} tok`, (totalTok / Math.max(paddedTotal, 1)) * 100, fits ? "var(--ev-a)" : "var(--danger)");

        const readEl = body.querySelector("[data-readout]");
        readEl.classList.toggle("is-warn", !fits);
        readEl.innerHTML = fits
          ? `当前 ${items.length} 图批 <code>[${N}, ${C}, D]</code> 相对补零省去 <b>${savedPct.toFixed(1)}%</b> 算力（避免 <b>+${wastePct.toFixed(1)}%</b> 额外无效计算）。实测锚点 <span class="ow-tag b">[B]</span>：H200 混合 4 图（<code>11 chunks</code>）单步 <b>793.1→684.4 ms (-13.7%)</b>、中位等待 <b>14.33→0.63 s</b>、PSNR <b>30.11 dB</b>；Ascend 910B1 混分 <b>-5.8%</b>。`
          : `<b>门控拒绝说明：</b><code>1328 / 16 = 83</code> 为素数（<code>83² = 6889</code>），与 1024/3072/4096 互质令 GCD 跌至 1、碎片化为 <b>${N.toLocaleString("en-US")}</b> 块；MixFusion 采取 fail-closed 拒入并让该请求独立成批。`;
      }

      body.querySelector('[data-group="res"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-res]");
        if (!btn) return;
        const id = btn.dataset.res;
        if (selected.has(id)) {
          if (selected.size <= 2) return;
          selected.delete(id);
        } else {
          if (selected.size >= 5) {
            const first = selected.values().next().value;
            selected.delete(first);
          }
          selected.add(id);
        }
        body.querySelectorAll("[data-res]").forEach((b) => b.classList.toggle("active", selected.has(b.dataset.res)));
        draw();
      });
      body.querySelector("[data-tiles]").addEventListener("click", (e) => {
        const seg = e.target.closest("[data-seg]");
        if (!seg) return;
        focusResId = seg.dataset.seg;
        draw();
      });
      body.querySelector('[data-group="backend"]').addEventListener("click", (e) => {
        const btn = e.target.closest("[data-val]");
        if (!btn) return;
        backend = btn.dataset.val;
        body.querySelectorAll('[data-group="backend"] .ow-pill').forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
      body.querySelector("[data-pr]").addEventListener("click", (e) => {
        pr11865 = !pr11865;
        const btn = e.currentTarget;
        btn.classList.toggle("active", pr11865);
        btn.setAttribute("aria-pressed", String(pr11865));
        btn.textContent = `PR #11865 同图长快路径：${pr11865 ? "开" : "关"}`;
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 5. sp-overlap-calc (Ch 07) — Zero-select pills + U=1 pure Ring fix (P1-7) + ~10.4 GiB (P2-1)
  // =========================================================================
  REGISTRY["sp-overlap-calc"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 05",
        "Sequence Parallel 通信载荷与异构重叠分析",
        "sp_size = U × R · Ascend 3 MiB 守卫"
      );
      const body = root.querySelector(".ow-body");
      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">硬件路径</span>
            <div class="ow-pills" data-group="hw">
              <button type="button" class="ow-pill active" data-val="cuda">CUDA H200 · Zero-SM CE</button>
              <button type="button" class="ow-pill" data-val="ascend910">Ascend 910B · 侧流 HCCL</button>
              <button type="button" class="ow-pill" data-val="ascendA5">Ascend A5 · AICPU 校验</button>
            </div>
          </div>
        </div>
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">Ulysses (U)</span>
            <div class="ow-pills" data-group="u">
              ${[1, 2, 4, 8].map((v) => `<button type="button" class="ow-pill mono${v === 4 ? " active" : ""}" data-val="${v}">U=${v}</button>`).join("")}
            </div>
          </div>
          <div class="ow-ctrl-group">
            <span class="ow-lbl">Ring (R)</span>
            <div class="ow-pills" data-group="r">
              ${[1, 2, 4].map((v) => `<button type="button" class="ow-pill mono${v === 1 ? " active" : ""}" data-val="${v}">R=${v}</button>`).join("")}
            </div>
          </div>
          <div class="ow-ctrl-group">
            <span class="ow-lbl">头分块</span>
            <div class="ow-pills" data-group="chunks">
              <button type="button" class="ow-pill mono" data-val="1">1 块</button>
              <button type="button" class="ow-pill mono" data-val="2">2 块</button>
              <button type="button" class="ow-pill mono active" data-val="3">3 块 [2,10,2]</button>
              <button type="button" class="ow-pill mono" data-val="4">4 块</button>
            </div>
          </div>
        </div>
        <div class="ow-ctrl-grid">
          <label class="ow-slider"><span>序列长度 S</span><input type="range" min="4096" max="65536" step="4096" value="16384" data-in="seq"/><output data-out="seq"></output></label>
        </div>
        <div class="ow-bars" data-bars></div>
        <div class="ow-canvas-box" data-viz></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { hw: "cuda", u: 4, r: 1, seq: 16384, dim: 3072, chunks: 3 };

      function draw() {
        const spSize = state.u * state.r;
        const localSeq = Math.round(state.seq / spSize);
        const isAscend = state.hw !== "cuda";
        const pureRing = state.u === 1 && state.r > 1;
        const singleCard = state.u === 1 && state.r === 1;

        // Audit-facts P1-7: ZERO Ulysses A2A when U=1!
        const ulyssesPerPeerMiB = state.u > 1 ? (localSeq * (state.dim / state.u) * 2) / 1048576 : 0;
        const ulyssesChunkMiB = state.u > 1 ? ulyssesPerPeerMiB / state.chunks : 0;
        const ringKvMiB = state.r > 1 ? (2 * localSeq * state.dim * 2) / 1048576 : 0;

        const skipOverlap = isAscend && state.u > 1 && state.chunks > 1 && ulyssesPerPeerMiB < 3.0;
        const hcclTaxMs = isAscend && state.u > 1 ? state.chunks * 0.2 : 0;

        body.querySelector('[data-out="seq"]').value = `${state.seq.toLocaleString("en-US")} tok`;

        // Proportional overlap / payload bars
        const barsEl = body.querySelector("[data-bars]");
        if (singleCard) {
          barsEl.innerHTML =
            renderBar("单卡计算 (sp=1)", `${localSeq.toLocaleString("en-US")} tok · 无跨卡通信`, 100, "var(--ev-b)");
        } else if (pureRing) {
          const hiddenPct = Math.round(((state.r - 1) / state.r) * 88);
          barsEl.innerHTML =
            renderBar("Ulysses A2A 载荷", "0 MiB（纯 Ring 无 A2A）", 2, "var(--text-dim)") +
            renderBar("Ring P2P K/V 载荷", `${ringKvMiB.toFixed(1)} MiB / 轮 (BF16 K+V)`, Math.min(100, (ringKvMiB / 256) * 100), "var(--ev-b)") +
            renderBar("Ring 通信掩盖比例", `~${hiddenPct}% (${isAscend ? "HCCL P2P" : "RING_CE DMA"})`, hiddenPct, "var(--ev-a)");
        } else {
          const guardPct = Math.min(100, (ulyssesPerPeerMiB / 12) * 100);
          const overlapPct = skipOverlap ? 12 : state.chunks === 1 ? 15 : Math.min(92, Math.round((1 - 1 / (state.chunks + 0.6)) * 100));
          barsEl.innerHTML =
            renderBar("单 Peer A2A 载荷", `${ulyssesPerPeerMiB.toFixed(2)} MiB (块 ${ulyssesChunkMiB.toFixed(2)} MiB)`, guardPct, skipOverlap ? "var(--danger)" : "var(--ev-b)") +
            (state.r > 1 ? renderBar("外层 Ring K/V", `${ringKvMiB.toFixed(1)} MiB / 轮`, Math.min(100, (ringKvMiB / 256) * 100), "var(--ev-c)") : "") +
            renderBar("计算-通信重叠掩盖", skipOverlap ? "触发 <3 MiB 跳过重叠" : `~${overlapPct}% 掩盖`, overlapPct, skipOverlap ? "var(--danger)" : "var(--ev-a)");
        }

        // Calm 2-lane overlap SVG
        const W = 740, H = 128;
        let svg = "";
        if (singleCard) {
          svg += `<text x="14" y="24" font-size="10.8" font-weight="650" fill="var(--text-muted)" style="font-family:var(--font-sans)">单卡模式 (U=1, R=1)：无 Ulysses All-to-All，无 Ring K/V 轮转</text>`;
          svg += `<rect x="96" y="42" width="616" height="30" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.2"/>`;
          svg += `<text x="404" y="61" font-size="10.2" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">Full Self-Attention (${state.seq.toLocaleString("en-US")} tok)</text>`;
        } else if (pureRing) {
          svg += `<text x="14" y="22" font-size="10.6" font-weight="650" fill="var(--ev-b)" style="font-family:var(--font-sans)">Pure Ring Attention (U=1, R=${state.r}) · 零 Ulysses A2A · ${isAscend ? "HCCL Ring P2P" : "VLLM_OMNI_RING_CE_TRANSPORT=1 NVLink DMA 双缓冲"}</text>`;
          svg += `<text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Attn+LSE</text>`;
          svg += `<text x="14" y="96" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Ring P2P</text>`;
          const segW = Math.floor(590 / state.r);
          for (let i = 0; i < state.r; i++) {
            const x = 94 + i * (segW + 6);
            svg += `<rect x="${x}" y="40" width="${segW}" height="24" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.15"/>`;
            svg += `<text x="${x + segW / 2}" y="56" font-size="9.5" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Block ${i} + FP32 LSE</text>`;
            if (i < state.r - 1) {
              svg += `<rect x="${x + 12}" y="79" width="${segW}" height="22" rx="4" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.1"/>`;
              svg += `<text x="${x + 12 + segW / 2}" y="94" font-size="9.2" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">K/V ${ringKvMiB.toFixed(1)} MiB</text>`;
            }
          }
          svg += `<text x="94" y="120" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">每步一边算当前块 Attention + FP32 LSE 归并，一边异步收发下一环 K/V</text>`;
        } else if (!isAscend) {
          svg += `<text x="14" y="22" font-size="10.6" font-weight="650" fill="var(--ev-a)" style="font-family:var(--font-sans)">CUDA CEOverlapUlysses (U=${state.u}${state.r > 1 ? ` × R=${state.r}` : ""}) · 零 SM Copy-Engine DMA + cuStreamWriteValue32</text>`;
          svg += `<text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>`;
          svg += `<text x="14" y="96" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">CopyEng</text>`;
          const segW = Math.floor(560 / state.chunks);
          for (let i = 0; i < state.chunks; i++) {
            const x = 94 + i * (segW + 8);
            svg += `<rect x="${x}" y="79" width="${segW - 4}" height="22" rx="4" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.1"/>`;
            svg += `<text x="${x + (segW - 4) / 2}" y="94" font-size="9.2" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">DMA C${i} (${ulyssesChunkMiB.toFixed(2)}M)</text>`;
            svg += `<rect x="${x + 22}" y="40" width="${segW - 4}" height="24" rx="4" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.15"/>`;
            svg += `<text x="${x + 22 + (segW - 4) / 2}" y="56" font-size="9.2" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">Attn C${i} (100% SM)</text>`;
          }
          svg += `<text x="94" y="120" font-size="9.8" fill="var(--text-muted)" style="font-family:var(--font-mono)">本卡行留计算流防饿死 · 零 SM 算力抢占 · 首调 VERDICTS 位级校验</text>`;
        } else {
          svg += `<text x="14" y="22" font-size="10.6" font-weight="650" fill="${skipOverlap ? "var(--danger)" : "var(--ev-d)"}" style="font-family:var(--font-sans)">Ascend NPUOverlapUlysses · 非对称同步（NPU Event 去 / HCCL Work.wait() 回）</text>`;
          svg += `<text x="14" y="57" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">Compute</text>`;
          svg += `<text x="14" y="96" font-size="10" fill="var(--text-muted)" style="font-family:var(--font-mono)">SideHCCL</text>`;
          const weights = state.chunks === 3 ? [0.18, 0.64, 0.18] : Array(state.chunks).fill(1 / state.chunks);
          const labels = state.chunks === 3 ? ["2H 首", "10H 主体", "2H 尾"] : weights.map((_, i) => `C${i}`);
          let curX = 94;
          weights.forEach((w, i) => {
            const bw = Math.max(76, Math.floor(w * 540));
            svg += `<rect x="${curX}" y="79" width="${bw}" height="22" rx="4" fill="${skipOverlap ? "var(--danger-bg)" : "var(--ev-d-bg)"}" stroke="${skipOverlap ? "var(--danger)" : "var(--ev-d)"}" stroke-width="1.1"/>`;
            svg += `<text x="${curX + bw / 2}" y="94" font-size="9.2" font-weight="650" fill="${skipOverlap ? "var(--danger)" : "var(--ev-d)"}" text-anchor="middle" style="font-family:var(--font-mono)">HCCL ${labels[i]}</text>`;
            svg += `<rect x="${curX + 18}" y="40" width="${bw}" height="24" rx="4" fill="var(--ev-c-bg)" stroke="var(--ev-c)" stroke-width="1.15"/>`;
            svg += `<text x="${curX + 18 + bw / 2}" y="56" font-size="9.2" font-weight="650" fill="var(--ev-c)" text-anchor="middle" style="font-family:var(--font-mono)">Attn ${labels[i]}</text>`;
            curX += bw + 10;
          });
          svg += `<text x="94" y="120" font-size="9.8" fill="${skipOverlap ? "var(--danger)" : "var(--text-muted)"}" style="font-family:var(--font-mono)">${skipOverlap ? `单 peer ${ulyssesPerPeerMiB.toFixed(2)} MiB < 3.0 MiB → 自动跳过分块（规避 ~${hcclTaxMs.toFixed(1)} ms HCCL 启动税）` : "3 块对应 [2,10,2] 异构头分块加速首尾排空 · 单次 HCCL 启动税 ~0.2 ms"}</text>`;
        }
        body.querySelector("[data-viz]").innerHTML = `<svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="SP 通信计算重叠图">${svg}</svg>`;

        const readEl = body.querySelector("[data-readout]");
        const warn = skipOverlap || (state.hw === "ascendA5" && state.u > 1);
        readEl.classList.toggle("is-warn", warn);
        if (state.hw === "ascendA5" && state.u > 1) {
          readEl.innerHTML =
            `<b>Ascend A5 互斥红线</b> <span class="ow-tag b">[B]</span>：A5 上 <code>hccl_expansion_mode=3</code> (AIV) 与侧流 Ulysses 重叠互斥，须切至 <code>hccl_expansion_mode=2</code> (AICPU)；当前 <code>sp_size=${spSize}</code>、单 peer 载荷 <b>${ulyssesPerPeerMiB.toFixed(2)} MiB</b>${skipOverlap ? "（且触发 &lt;3 MiB 跳过守卫）" : ""}。`;
        } else if (pureRing) {
          readEl.innerHTML =
            `<b>Pure Ring 模式 (U=1, R=${state.r})</b>：<b>无 Ulysses All-to-All</b>，仅沿环轮转 <b>${ringKvMiB.toFixed(1)} MiB</b> BF16 K/V 块并做 FP32 LSE 归并；CUDA 可启 <code>VLLM_OMNI_RING_CE_TRANSPORT=1</code> 走 NVLink 双缓冲 DMA（参考：4×H100 1536² <code>Ulysses2+CFG2</code> 提速 <b>2.87× / +Cache-DiT 4.54×</b> 省 <b>~10.4 GiB (10,617 MiB)</b>；2×H100 Wan2.2 <code>USP2+HSDP</code> <b>1.45×</b> <span class="ow-tag b">[B]</span>）。`;
        } else if (skipOverlap) {
          readEl.innerHTML =
            `<b>触发 Ascend 3 MiB 跳过守卫</b> <span class="ow-tag b">[B]</span>：单 peer 单张量仅 <b>${ulyssesPerPeerMiB.toFixed(2)} MiB (&lt; 3.0 MiB)</b>，切分 ${state.chunks} 块引入的 ~${hcclTaxMs.toFixed(1)} ms HCCL 固定启动税将吞噬重叠收益，系统自动回退非分块传输。`;
        } else {
          readEl.innerHTML =
            `<code>sp_size=${spSize}</code>（每卡 ${localSeq.toLocaleString("en-US")} tok）下${state.u > 1 ? `单 peer A2A 载荷 <b>${ulyssesPerPeerMiB.toFixed(2)} MiB</b>（单块 <b>${ulyssesChunkMiB.toFixed(2)} MiB</b>）` : "无跨卡 SP 通信"}。基准锚点 <span class="ow-tag b">[B]</span>：4×H100 Qwen-Image 1536² <code>Ulysses2+CFG2</code> 提速 <b>2.87×</b>（省 <b>~10.4 GiB / 10,617 MiB</b>，+Cache-DiT <b>4.54×</b>）；2×H100 Wan2.2 <code>USP2+HSDP</code> 提速 <b>1.45×</b>。`;
        }
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = key === "hw" ? btn.dataset.val : Number(btn.dataset.val);
          grp.querySelectorAll(".ow-pill").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.addEventListener("input", (e) => {
        if (e.target.dataset.in === "seq") {
          state.seq = Number(e.target.value);
          draw();
        }
      });
      draw();
    },
  };

  // =========================================================================
  // 6. spg-mps-planner (Ch 08) — Clean pills + .ch02-bar VRAM & Throughput + [B] vs [D] tags
  // Fixes audit-facts P1-6 ([B] verified vs [D] modeled) & P2-5 (framework attribution)
  // =========================================================================
  REGISTRY["spg-mps-planner"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 06",
        "SPG 同卡多副本（CUDA MPS + IPC 权重共享）显存与吞吐估算",
        "1×H200 (141 GB) · 实测锚点 [B] vs 估算 [D]"
      );
      const body = root.querySelector(".ow-body");

      const MODELS = {
        qwen3tts: {
          name: "Qwen3-TTS 1.7B",
          bound: "Host-dispatch-bound",
          weightsGB: 3.6,
          kvGraphGB: 4.8,
          baseBusy: 27,
          busyVerified: true,
          scaleCurve: [1.0, 1.38, 1.60, 1.66],
          verifiedR: 3,
          note: "SGLang-Omni 实测 <code>c=16</code> 仅 <b>27% GPU-busy</b>（155 kernels/step），1×H200 3 副本 MPS+IPC 流式吞吐达 <b>1.60×</b> <span class=\"ow-tag b\">[B]</span>（另：vLLM-Omni Table 8 单卡融合亦以 <b>2.61×</b> 胜双卡分离 <span class=\"ow-tag b\">[B]</span>）。",
        },
        cosyvoice3: {
          name: "CosyVoice3 0.5B",
          bound: "强 Host-bound",
          weightsGB: 1.5,
          kvGraphGB: 3.2,
          baseBusy: 22,
          busyVerified: false,
          scaleCurve: [1.0, 1.62, 2.05, 2.18],
          verifiedR: 3,
          note: "SGLang-Omni 实测 1×H200 3 副本 MPS+IPC 非流式吞吐（<code>c=48</code> vs 单实例 <code>c=16</code>）达 <b>2.05×</b> <span class=\"ow-tag b\">[B]</span>；单实例 GPU-busy 及 r=2/4 曲线为仿真估算 <span class=\"ow-tag d\">[D]</span>。",
        },
        qwen3omni: {
          name: "Qwen3-Omni 30B",
          bound: "异构混合",
          weightsGB: 66.0,
          kvGraphGB: 18.0,
          baseBusy: 68,
          busyVerified: false,
          scaleCurve: [1.0, 1.24, 1.18, 1.05],
          verifiedR: null,
          warnShift: true,
          note: "大参数全模态同卡多副本易触显存/SM 天花板（单实例占空比及曲线为估算 <span class=\"ow-tag d\">[D]</span>）；且 vLLM-Omni Table 7 实测仅扩 Talker/Code2Wav 在 <code>3×H100 C=32</code> 反致 RTF <b>0.630→0.732</b> <span class=\"ow-tag b\">[B]</span>。",
        },
        qwenimage: {
          name: "Qwen-Image (DiT)",
          bound: "Device-bound",
          weightsGB: 42.0,
          kvGraphGB: 11.5,
          baseBusy: 91,
          busyVerified: false,
          scaleCurve: [1.0, 0.96, 0.88, 0.78],
          verifiedR: null,
          warnDevice: true,
          note: "高算力密度 DiT 单实例已接近 SM 饱和（估算 <span class=\"ow-tag d\">[D]</span>），同卡堆叠 MPS 副本会引发显存与 SM 争抢劣化，应改用跨卡复制、Step CB 或 MixFusion。",
        },
      };

      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-pills" data-group="model">
            ${Object.entries(MODELS).map(([k, v]) => `<button type="button" class="ow-pill${k === "qwen3tts" ? " active" : ""}" data-val="${k}">${esc(v.name)}</button>`).join("")}
          </div>
          <div class="ow-ctrl-group">
            <div class="ow-pills" data-group="r">
              ${[1, 2, 3, 4].map((v) => `<button type="button" class="ow-pill mono${v === 3 ? " active" : ""}" data-val="${v}">r=${v}</button>`).join("")}
            </div>
            <button type="button" class="ow-pill active" data-toggle="mps" aria-pressed="true">MPS+IPC 权重共享：开</button>
          </div>
        </div>
        <div class="ow-bars" data-bars></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { model: "qwen3tts", r: 3, share: true };

      function draw() {
        const m = MODELS[state.model];
        const capGB = 141;
        const wShared = state.share ? m.weightsGB : m.weightsGB * state.r;
        const savedGB = state.share ? m.weightsGB * (state.r - 1) : 0;
        const privGB = m.kvGraphGB * state.r;
        const totalGB = wShared + privGB;
        const oom = totalGB > capGB;

        const baseGain = m.scaleCurve[state.r - 1];
        const effGain = state.r === 1 ? 1.0 : state.share ? baseGain : Math.max(0.75, 1 + (baseGain - 1) * 0.42);
        const isAnchor = state.share && m.verifiedR === state.r;
        const gainBadge = isAnchor ? '<span class="ow-tag b">[B] 实测锚点</span>' : '<span class="ow-tag d">[D] 工程估算</span>';

        body.querySelector("[data-bars]").innerHTML =
          renderBar(
            state.share ? "共享权重显存 (1×)" : `独立权重显存 (${state.r}×)`,
            `${wShared.toFixed(1)} GB${savedGB > 0 ? ` (省 ${savedGB.toFixed(1)} GB)` : ""}`,
            (wShared / capGB) * 100,
            "var(--ev-b)"
          ) +
          renderBar(
            `私有 KV + Graph (${state.r}×)`,
            `${privGB.toFixed(1)} GB · 合计 ${totalGB.toFixed(1)}/${capGB} GB`,
            (totalGB / capGB) * 100,
            oom ? "var(--danger)" : "var(--ev-c)"
          ) +
          renderBar(
            "吞吐缩放倍率",
            `${effGain.toFixed(2)}× ${isAnchor ? "[B]" : "[D]"}`,
            (effGain / 2.3) * 100,
            effGain < 1 ? "var(--danger)" : "var(--ev-a)"
          );

        const readEl = body.querySelector("[data-readout]");
        const warn = oom || (m.warnDevice && state.r > 1) || (m.warnShift && state.r > 1);
        readEl.classList.toggle("is-warn", warn);
        readEl.innerHTML =
          `<b>${esc(m.name)}（${esc(m.bound)}，r=${state.r}）</b>：总显存 <b>${totalGB.toFixed(1)} / ${capGB} GB</b>${oom ? "（<b>超出 H200 显存上限!</b>）" : ""}，吞吐 <b>${effGain.toFixed(2)}×</b> ${gainBadge}，单实例 GPU-busy ${m.baseBusy}% ${m.busyVerified ? '<span class="ow-tag b">[B]</span>' : '<span class="ow-tag d">[D]</span>'}（启用 <code>--weight-share</code> 须满足 <code>tp=pp=1</code> 且固定 <code>max_total_tokens</code>）。${m.note}`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = key === "r" ? Number(btn.dataset.val) : btn.dataset.val;
          grp.querySelectorAll(".ow-pill").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.querySelector('[data-toggle="mps"]').addEventListener("click", (e) => {
        state.share = !state.share;
        const btn = e.currentTarget;
        btn.classList.toggle("active", state.share);
        btn.setAttribute("aria-pressed", String(state.share));
        btn.textContent = `MPS+IPC 权重共享：${state.share ? "开" : "关"}`;
        draw();
      });
      draw();
    },
  };

  // =========================================================================
  // 7. comm-tier-router (Ch 10) — DeepSeek ced-csa2 4-tier strip + kv-3fs-ec 16-slot 64 KiB stranded_slots grid
  // Fixes audit-facts P2-6 (Terminal->Coordinator ZMQ dual-frame vs Stage->Stage ShmRelay)
  // =========================================================================
  REGISTRY["comm-tier-router"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 07",
        "SGLang-Omni 4 层 CommRouter 与 64 KiB 槽位 UAF 隔离",
        "Placement × Payload × Size · stranded_slots"
      );
      const body = root.querySelector(".ow-body");

      const SIZE_STEPS = [1, 4, 16, 64, 256, 1024, 4096, 16384, 65536];
      const fmtSize = (kib) => (kib >= 1024 ? `${(kib / 1024).toFixed(kib % 1024 === 0 ? 0 : 1)} MiB` : `${kib} KiB`);

      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">放置</span>
            <div class="ow-pills" data-group="place">
              <button type="button" class="ow-pill" data-val="same_proc">同进程</button>
              <button type="button" class="ow-pill" data-val="same_gpu">同卡跨进程</button>
              <button type="button" class="ow-pill active" data-val="same_node_p2p">同机跨卡 (P2P)</button>
              <button type="button" class="ow-pill" data-val="same_node_nop2p">同机无 P2P</button>
              <button type="button" class="ow-pill" data-val="cross_node">跨机 RDMA</button>
            </div>
          </div>
          <button type="button" class="ow-pill is-warn" data-fault="1" aria-pressed="false">模拟发送取消 / ACK 超时</button>
        </div>
        <div class="ow-ctrl-row">
          <div class="ow-ctrl-group">
            <span class="ow-lbl">载荷</span>
            <div class="ow-pills" data-group="payload">
              <button type="button" class="ow-pill active" data-val="tensor">CUDA Tensor</button>
              <button type="button" class="ow-pill" data-val="kv">Paged KV</button>
              <button type="button" class="ow-pill" data-val="pcm">Audio PCM / CPU</button>
            </div>
          </div>
          <label class="ow-slider" style="flex:1 1 210px"><span>大小</span><input type="range" min="0" max="${SIZE_STEPS.length - 1}" step="1" value="4" data-in="sizeIdx"/><output data-out="size"></output></label>
        </div>
        <div class="ow-tier-strip" data-strip></div>
        <div class="ow-canvas-box" data-slots></div>
        <div class="ow-cmp-rows" data-cmp></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { place: "same_node_p2p", payload: "tensor", sizeIdx: 4, fault: false };
      const manualStranded = new Set();

      const TIERS = [
        { id: 0, cls: "t0", tag: "Tier 0", name: "LOCAL_OBJECT", sub: "同进程引用 · 零序列化", jump: { place: "same_proc", payload: "tensor", sizeIdx: 4 } },
        { id: 1, cls: "t1", tag: "Tier 1", name: "Direct / Pooled 64KiB IPC", sub: "同卡直传 / 连续槽 P2P", jump: { place: "same_node_p2p", payload: "tensor", sizeIdx: 4 } },
        { id: 2, cls: "t2", tag: "Tier 2", name: "≤16KiB Inline / SHM", sub: "列式聚包 / 单拷贝 SHM", jump: { place: "same_node_nop2p", payload: "pcm", sizeIdx: 2 } },
        { id: 3, cls: "t3", tag: "Tier 3", name: "Mooncake P2P RDMA", sub: "无 etcd · 512 MiB×2 池", jump: { place: "cross_node", payload: "tensor", sizeIdx: 6 } },
      ];

      function routeSGLang() {
        const kib = SIZE_STEPS[state.sizeIdx];
        if (state.place === "same_proc") {
          return {
            tier: 0,
            usesPool: false,
            path: "LOCAL_OBJECT (LocalStageDispatcher)",
            sync: "无 ACK · 零序列化",
            detail: "同进程直接传递 Python 对象引用；多目标 Fan-out 经 <code>is_isolated_projected_payload()</code> 校验容器独立后只读共享张量叶节点。",
          };
        }
        if (state.place === "cross_node") {
          return {
            tier: 3,
            usesPool: false,
            path: "MooncakeRelay (无 etcd P2PHANDSHAKE)",
            sync: "单边 RDMA Read + Notify (1 ms 轮询)",
            detail: "初始化一次性预注册 <code>512 MiB × 2</code> 连续内存池消除逐请求 MR 注册税，接收端单边 <code>TransferOpcode.Read</code> 严格遵守 <b>Control-before-wait</b>。",
          };
        }
        if (state.payload === "pcm") {
          if (kib <= 16) {
            return {
              tier: 2,
              usesPool: false,
              path: "Inline StreamChunkBatchMessage (≤16 KiB)",
              sync: "无 Relay · 无 ACK",
              detail: "满足 <code>BATCHED_STREAM_CHUNK_BYTES_LIMIT = 16 KiB</code>，按目标列式聚包经 ZMQ 控制面直发，显著压减 syscall 与 send 次数。",
            };
          }
          return {
            tier: 2,
            usesPool: false,
            path: "ShmRelay 单拷贝 / 终端回传 ZMQ 双帧零拷贝",
            sync: "ShmRelay unlink + DataAck",
            detail: "Stage 间大 CPU 张量走 <code>ShmRelay</code>（<code>torch.cat(..., out=shm.buf)</code> 单拷贝直写 + <code>finally</code> 立即 unlink）；终端回传 Coordinator 大音频（<code>≥ zmq.COPY_THRESHOLD</code>）走 ZMQ 双帧 <code>copy=False</code> 零拷贝。",
          };
        }
        if (state.place === "same_node_nop2p") {
          return {
            tier: 2,
            usesPool: false,
            path: "ShmRelay 自动回退（P2P 不可达）",
            sync: "Control-before-wait + DataAck",
            detail: "<code>can_device_access_peer</code> 为假时自动降级至 POSIX 共享内存单拷贝路径，接收端读毕立即 <code>close()+unlink()</code>。",
          };
        }
        if (state.place === "same_gpu" && state.payload === "tensor") {
          return {
            tier: 1,
            usesPool: false,
            path: "Direct PyTorch CUDA IPC (TorchCudaIpcPayload)",
            sync: "无大小上限 · 无 ACK",
            detail: "同卡跨进程由 <code>ForkingPickler</code> 直传 CUDA 存储句柄（流块要求纯 CUDA 张量且 metadata <code>≤ 64 KiB</code>）；若对已导入句柄二次导出则自动退至 Pooled IPC。",
          };
        }
        const slots = Math.max(1, Math.ceil(kib / 64));
        if (state.payload === "kv") {
          return {
            tier: 1,
            usesPool: true,
            path: `Pooled CudaIpcRelay + transfer_kv_per_layer_mla (${slots} 槽)`,
            sync: "Control-before-wait + DataAck",
            detail: `同机 EPD/KV 布局兼容时经 <code>register_kv_pool</code> 直写目标分页 KV 池；辅以 <code>64 KiB × ${slots}</code> 槽分配与 <code>stranded_slots</code> 防 GPU UAF。`,
          };
        }
        return {
          tier: 1,
          usesPool: true,
          path: `Pooled CudaIpcRelay（64 KiB × ${slots} 连续槽）`,
          sync: "Control-before-wait + DataAck",
          detail: `<code>ContiguousSlotAllocator</code> 首次适配分配 <b>${slots} × 64 KiB</b> 连续槽（单一逻辑 ACK），目标卡导入 <code>interprocess=True</code> Event；超时/取消将槽位滞留 <code>stranded_slots</code> 严防 GPU UAF。`,
        };
      }

      function routeVLLM() {
        const isCross = state.place === "cross_node";
        if (state.payload === "kv") {
          return {
            path: isCross ? "Omni KV Transfer Mgr → Mooncake TE / NIXL (D2H2D)" : "Omni KV Transfer Mgr → SharedMemoryConnector (D2H2D)",
            meta: "按 AR 块表抽取 Paged KV 直落目标 Diffusion Paged KV（底层仍经 Host 中转）",
          };
        }
        return {
          path: isCross ? "MooncakeTE / Mori / NIXL (XPU) / YuanrongTE (NPU)" : "SharedMemoryConnector (/dev/shm D2H2D)",
          meta: isCross
            ? "7 种 OmniConnectorBase 均走 D2H2D，原生覆盖 Intel XPU 与 Ascend NPU"
            : "单机零配置默认 D2H→SHM→H2D（Qwen2.5-Omni 实测 5.49 / 0.53 ms [B]）",
        };
      }

      function syncPills() {
        body.querySelectorAll('[data-group="place"] .ow-pill').forEach((b) => b.classList.toggle("active", b.dataset.val === state.place));
        body.querySelectorAll('[data-group="payload"] .ow-pill').forEach((b) => b.classList.toggle("active", b.dataset.val === state.payload));
        body.querySelector('[data-in="sizeIdx"]').value = String(state.sizeIdx);
        const fBtn = body.querySelector("[data-fault]");
        if (fBtn) {
          fBtn.classList.toggle("active", state.fault);
          fBtn.setAttribute("aria-pressed", String(state.fault));
        }
      }

      function draw() {
        const kib = SIZE_STEPS[state.sizeIdx];
        body.querySelector('[data-out="size"]').value = fmtSize(kib);
        const sg = routeSGLang();
        const vl = routeVLLM();

        body.querySelector("[data-strip]").innerHTML = TIERS.map((t) => {
          const active = t.id === sg.tier;
          return `<button type="button" class="ow-tier-cell ${t.cls}${active ? " selected" : ""}" data-tier="${t.id}" aria-pressed="${active}">
            <span class="ow-tier-k"><span>${t.tag}</span><span>${active ? "ACTIVE" : ""}</span></span>
            <span class="ow-tier-name">${esc(t.name)}</span>
            <span class="ow-tier-sub">${esc(t.sub)}</span>
          </button>`;
        }).join("");

        // 16-slot 64 KiB Pooled CudaIpcRelay grid (kv-3fs-ec fault-injection metaphor)
        const needSlots = Math.max(1, Math.ceil(kib / 64));
        const visNeed = Math.min(16, needSlots);
        const stranded = new Set(manualStranded);
        if (state.fault) {
          for (let i = 0; i < Math.min(4, visNeed); i++) stranded.add(i);
        }
        // First-fit contiguous run avoiding stranded slots
        let allocStart = -1;
        for (let s = 0; s <= 16 - visNeed; s++) {
          let free = true;
          for (let k = 0; k < visNeed; k++) {
            if (stranded.has(s + k)) { free = false; break; }
          }
          if (free) { allocStart = s; break; }
        }
        const activeSet = new Set();
        if (allocStart >= 0) {
          for (let k = 0; k < visNeed; k++) activeSet.add(allocStart + k);
        }

        const slotCards = Array.from({ length: 16 }, (_, i) => {
          const isStranded = stranded.has(i);
          const isActive = !isStranded && activeSet.has(i);
          const cls = isStranded ? "w-shard stranded" : isActive ? "w-shard active" : "w-shard";
          const stText = isStranded ? "搁浅 UAF" : isActive ? "连续分配" : "空闲";
          return `<button type="button" class="${cls}" data-slot="${i}" title="点击切换 S${i} 搁浅故障状态">
            <span>S${i}</span>
            <span style="font-size:9.8px;opacity:0.85">${stText}</span>
          </button>`;
        }).join("");

        const slotsNote = stranded.size > 0
          ? `<span style="color:var(--danger);font-weight:650">已搁浅 ${stranded.size} 槽（严禁提前复用防 GPU UAF）</span>` +
            (allocStart >= 0
              ? ` · 首次适配跳过搁浅区，新分配 <code>S${allocStart}..S${allocStart + visNeed - 1}</code>`
              : ` · 16 槽视窗无连续 ${visNeed} 空槽，自动触发背压等待`)
          : sg.usesPool
            ? `ContiguousSlotAllocator 首次适配 <b>${needSlots} × 64 KiB</b> 连续槽${needSlots > 16 ? "（视窗展示前 16 槽）" : ""} · 点击任意槽或上方故障键模拟 ACK 超时搁浅`
            : `当前命中 <b>${esc(sg.path)}</b>（不消耗 64 KiB IPC 槽位；下方 16 槽视图仍可点击模拟 Pooled IPC 的 <code>stranded_slots</code> 防 UAF 机制）`;

        body.querySelector("[data-slots]").innerHTML = `
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:11.6px;color:var(--ow-muted)">
            <span><b style="color:var(--ow-ink)">64 KiB Pooled CudaIpcRelay 槽位窗口（16 × 64 KiB = 1 MiB 采样）</b></span>
            <span style="font-family:var(--font-mono)">需要 ${needSlots} 槽 · 搁浅 ${stranded.size} 槽</span>
          </div>
          <div class="w-shard-grid" data-slot-grid>${slotCards}</div>
          <div style="margin-top:7px;font-size:11.6px;color:var(--ow-muted);line-height:1.5">${slotsNote}</div>
        `;

        body.querySelector("[data-cmp]").innerHTML = `
          <div class="ow-cmp-item is-sgl">
            <div class="ow-cmp-head">SGLang-Omni · ${esc(sg.path)}</div>
            <div class="ow-cmp-meta">${esc(sg.sync)}</div>
          </div>
          <div class="ow-cmp-item is-vllm">
            <div class="ow-cmp-head">vLLM-Omni · ${esc(vl.path)}</div>
            <div class="ow-cmp-meta">${esc(vl.meta)}</div>
          </div>
        `;

        const readEl = body.querySelector("[data-readout]");
        readEl.classList.toggle("is-warn", stranded.size > 0);
        const strandedIds = Array.from(stranded).sort((a, b) => a - b).map((i) => `S${i}`).join(", ");
        readEl.innerHTML = stranded.size > 0
          ? `<b>GPU UAF 隔离触发（<code>stranded_slots</code>）：</b>发送取消或 ACK 超时时，接收端异步 CUDA 流可能仍在读取 <code>${strandedIds}</code> 显存；宁可永久滞留这 <b>${stranded.size} × 64 KiB</b> 槽位也不冒险覆写，彻底杜绝跨进程静默数据损坏。`
          : `<b>命中 Tier ${sg.tier}（${fmtSize(kib)}）：</b>${sg.detail}`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = btn.dataset.val;
          syncPills();
          draw();
        });
      });
      body.querySelector("[data-fault]").addEventListener("click", () => {
        state.fault = !state.fault;
        if (!state.fault) manualStranded.clear();
        syncPills();
        draw();
      });
      body.querySelector("[data-slots]").addEventListener("click", (e) => {
        const slot = e.target.closest("[data-slot]");
        if (!slot) return;
        const idx = Number(slot.dataset.slot);
        if (manualStranded.has(idx)) manualStranded.delete(idx);
        else manualStranded.add(idx);
        draw();
      });
      body.addEventListener("input", (e) => {
        if (e.target.dataset.in === "sizeIdx") {
          state.sizeIdx = Number(e.target.value);
          draw();
        }
      });
      body.querySelector("[data-strip]").addEventListener("click", (e) => {
        const cell = e.target.closest("[data-tier]");
        if (!cell) return;
        const t = TIERS[Number(cell.dataset.tier)];
        if (t && t.jump) {
          Object.assign(state, t.jump);
          syncPills();
          draw();
        }
      });
      draw();
    },
  };

  // =========================================================================
  // 8. fullduplex-bargein (Ch 11) — engram-lookup Chinese word-capsule cutter + dual-track SVG + Play/Pause
  // =========================================================================
  REGISTRY["fullduplex-bargein"] = {
    mount(root) {
      root.innerHTML = cardShell(
        "微模型 08",
        "Full-Duplex 实时打断与 3 级播放感知历史提交",
        "Model Time vs Playback Time · Full-Duplex-Bench"
      );
      const body = root.querySelector(".ow-body");

      const TOTAL_SEC = 6.0;
      const HEADROOM = 1.0;
      // Canonical Ch 11 running sentence (engram-lookup tactile word capsules!)
      const WORDS = [
        { w: "好的，", t0: 0.0, t1: 0.5 },
        { w: "今天", t0: 0.5, t1: 0.9 },
        { w: "北京", t0: 0.9, t1: 1.4 },
        { w: "气温", t0: 1.4, t1: 1.9 },
        { w: "23度，", t0: 1.9, t1: 2.6 },
        { w: "午后", t0: 2.6, t1: 3.1 },
        { w: "有微风，", t0: 3.1, t1: 3.8 },
        { w: "适合", t0: 3.8, t1: 4.4 },
        { w: "出门", t0: 4.4, t1: 5.1 },
        { w: "散步。", t0: 5.1, t1: 6.0 },
      ];

      const MODES = {
        native: { name: "Native MiniCPM-o 4.5", stop: "1.61 s", resp: "2.59 s", conc: "8 会话", ground: "66.3%", overlap: "85.6%", back: "附和 96% / 背景 84%", utmos: "4.17" },
        cascaded: { name: "Cascaded ASR→LLM→TTS", stop: "0.17 s", resp: "1.32 s", conc: "≥16 会话", ground: "87.2%", overlap: "54.2%", back: "漏读 0.4%", utmos: "4.24" },
        turnbased: { name: "Turn-Based Qwen3-Omni", stop: "0.25 s", resp: "1.13 s", conc: "2 会话", ground: "60.7%", overlap: "51.0%", back: "UTMOS 最高", utmos: "4.47" },
      };

      body.innerHTML = `
        <div class="ow-ctrl-row">
          <div class="ow-pills" data-group="mode">
            <button type="button" class="ow-pill active" data-val="native">Native MiniCPM-o 4.5</button>
            <button type="button" class="ow-pill" data-val="cascaded">Cascaded ASR→LLM→TTS</button>
            <button type="button" class="ow-pill" data-val="turnbased">Turn-Based Qwen3-Omni</button>
          </div>
          <div class="ow-pills" data-group="tier">
            <button type="button" class="ow-pill active" data-val="t1">Tier 1 ForcedAligner</button>
            <button type="button" class="ow-pill" data-val="t2">Tier 2 ASR 匹配</button>
            <button type="button" class="ow-pill" data-val="t3">Tier 3 比例回退</button>
          </div>
        </div>
        <div class="ow-ctrl-row">
          <label class="ow-slider" style="flex:1 1 260px">
            <span>打断时刻 t_barge</span>
            <input type="range" min="0" max="100" step="2" value="46" data-in="pct"/>
            <output data-out="pct"></output>
          </label>
          <div class="ow-transport" aria-label="播放光标控制">
            <button type="button" class="ow-tbtn" data-play aria-label="播放">${ICO.play}</button>
            <button type="button" class="ow-tbtn" data-reset aria-label="重置">${ICO.reset}</button>
          </div>
        </div>
        <div data-capsules></div>
        <div class="ow-canvas-box" data-viz></div>
        <div class="ow-readout" data-readout aria-live="polite"></div>
      `;

      const state = { mode: "native", tier: "t1", pct: 46 };
      let timer = null;

      function stop() {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        const pb = body.querySelector("[data-play]");
        if (pb) {
          pb.innerHTML = ICO.play;
          pb.classList.remove("is-active");
          pb.setAttribute("aria-label", "播放");
        }
      }

      function draw() {
        const playedT = (state.pct / 100) * TOTAL_SEC;
        const generatedT = Math.min(TOTAL_SEC, playedT + HEADROOM);
        const canceledDur = Math.max(0, generatedT - playedT);
        const bench = MODES[state.mode];

        body.querySelector('[data-out="pct"]').value = `${state.pct}% (${playedT.toFixed(1)} s)`;

        // Classify every Chinese word capsule into: heard (green) | inflight (amber) | cancelled (dashed gray)
        const ratioCutIdx = Math.round((playedT / TOTAL_SEC) * WORDS.length);
        let cutInserted = false;
        let capsuleHtml = "";
        let heardCount = 0;
        let inflightCount = 0;
        let cancelCount = 0;

        WORDS.forEach((w, idx) => {
          let kind = "cancelled";
          if (state.tier === "t1") {
            if (playedT > 0 && w.t1 <= playedT + 0.15) kind = "heard";
            else if (w.t0 < generatedT) kind = "inflight";
          } else if (state.tier === "t2") {
            if (playedT > 0 && w.t0 + 0.25 <= playedT) kind = "heard";
            else if (w.t0 < generatedT) kind = "inflight";
          } else {
            if (idx < ratioCutIdx) kind = "heard";
            else if (w.t0 < generatedT) kind = "inflight";
          }
          if (kind !== "heard" && !cutInserted) {
            capsuleHtml += `<span class="eg-cut-line" data-label="cancel @ ${playedT.toFixed(1)}s" aria-hidden="true"></span>`;
            cutInserted = true;
          }
          if (kind === "heard") heardCount++;
          else if (kind === "inflight") inflightCount++;
          else cancelCount++;
          capsuleHtml += `<span class="eg-word eg-${kind}">${esc(w.w)}</span>`;
        });
        if (!cutInserted) {
          capsuleHtml += `<span class="eg-cut-line" data-label="end ${playedT.toFixed(1)}s" aria-hidden="true"></span>`;
        }

        body.querySelector("[data-capsules]").innerHTML = `
          <div class="w-legend" style="margin-bottom:6px">
            <span><i class="w-dot" style="background:var(--ev-a)"></i>已听提交历史 (${heardCount})</span>
            <span><i class="w-dot" style="background:var(--ev-d)"></i>在途已推流 · 截断丢弃 (${inflightCount})</span>
            <span><i class="w-dot" style="background:var(--text-dim)"></i>模型超前 · response_id 取消 (${cancelCount})</span>
          </div>
          <div class="eg-sentence" style="padding-top:24px">${capsuleHtml}</div>
        `;

        const W = 740, H = 136;
        const x0 = 128, xW = 588;
        const sx = (t) => x0 + (t / TOTAL_SEC) * xW;
        const px = sx(playedT);
        const gx = sx(generatedT);
        const cancelAnchor = state.pct > 72 ? "end" : "start";
        const cancelX = state.pct > 72 ? px - 7 : px + 7;

        const playedW = Math.max(0, px - x0);
        const cancelW = Math.max(0, gx - px);

        body.querySelector("[data-viz]").innerHTML = `
          <svg class="ow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="全双工打断双时间轴">
            <text x="10" y="42" font-size="10.4" font-weight="650" fill="var(--text-muted)" style="font-family:var(--font-sans)">模型生成时间</text>
            <rect x="${x0}" y="24" width="${xW}" height="26" rx="5" fill="var(--bg-panel)" stroke="var(--border)"/>
            ${playedW > 0 ? `<rect x="${x0}" y="24" width="${playedW.toFixed(1)}" height="26" rx="5" fill="var(--ev-a-bg)" stroke="var(--ev-a)" stroke-width="1.15"/>` : ""}
            ${cancelW > 0 ? `<rect x="${px.toFixed(1)}" y="24" width="${cancelW.toFixed(1)}" height="26" rx="3" fill="var(--ev-d-bg)" stroke="var(--ev-d)" stroke-width="1.1"/>` : ""}
            ${playedW > 74 ? `<text x="${(x0 + playedW / 2).toFixed(1)}" y="41" font-size="9.6" font-weight="650" fill="var(--ev-a)" text-anchor="middle" style="font-family:var(--font-mono)">已听 ${playedT.toFixed(1)}s</text>` : ""}
            ${cancelW > 56 ? `<text x="${(px + cancelW / 2).toFixed(1)}" y="41" font-size="9.4" font-weight="650" fill="var(--ev-d)" text-anchor="middle" style="font-family:var(--font-mono)">在途 ${canceledDur.toFixed(1)}s</text>` : ""}

            <text x="10" y="92" font-size="10.4" font-weight="650" fill="var(--text-muted)" style="font-family:var(--font-sans)">客户端播放时间</text>
            <rect x="${x0}" y="74" width="${xW}" height="26" rx="5" fill="var(--bg-panel)" stroke="var(--border)"/>
            ${playedW > 0 ? `<rect x="${x0}" y="74" width="${playedW.toFixed(1)}" height="26" rx="5" fill="var(--ev-b-bg)" stroke="var(--ev-b)" stroke-width="1.15"/>` : ""}
            ${playedW > 88 ? `<text x="${(x0 + playedW / 2).toFixed(1)}" y="91" font-size="9.6" font-weight="650" fill="var(--ev-b)" text-anchor="middle" style="font-family:var(--font-mono)">played = ${playedT.toFixed(1)}s</text>` : ""}

            <line x1="${px.toFixed(1)}" y1="14" x2="${px.toFixed(1)}" y2="112" stroke="var(--danger)" stroke-width="1.8" stroke-dasharray="4 2"/>
            <circle cx="${px.toFixed(1)}" cy="14" r="3.2" fill="var(--danger)"/>
            <text x="${cancelX.toFixed(1)}" y="126" font-size="10" font-weight="700" fill="var(--danger)" text-anchor="${cancelAnchor}" style="font-family:var(--font-mono)">cancel(response_id) @ ${playedT.toFixed(1)}s</text>
          </svg>
        `;

        body.querySelector("[data-readout]").innerHTML =
          `<b>${esc(bench.name)}</b> <span class="ow-tag b">[B]</span>：停止 <b>${bench.stop}</b> · 响应 <b>${bench.resp}</b> · 1×H200 容量 <b>${bench.conc}</b> · 依据 <b>${bench.ground}</b> · 重叠 <b>${bench.overlap}</b>（${esc(bench.back)}，UTMOS ${bench.utmos}）。` +
          `进度回报边严守 <code>drop-oldest</code> 破除有环反压死锁，广播 <code>cancel(response_id)</code> 拦截在途块（作废 <b>${canceledDur.toFixed(1)} s</b>），且牢记<b>截断文本历史 ≠ 回滚原生声学 KV</b>。`;
      }

      body.querySelectorAll("[data-group]").forEach((grp) => {
        const key = grp.dataset.group;
        grp.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-val]");
          if (!btn) return;
          state[key] = btn.dataset.val;
          grp.querySelectorAll(".ow-pill").forEach((b) => b.classList.toggle("active", b === btn));
          draw();
        });
      });
      body.addEventListener("input", (e) => {
        if (e.target.dataset.in === "pct") {
          stop();
          state.pct = Number(e.target.value);
          draw();
        }
      });
      body.querySelector("[data-play]").addEventListener("click", (e) => {
        if (timer) {
          stop();
          return;
        }
        const pb = e.currentTarget;
        pb.innerHTML = ICO.pause;
        pb.classList.add("is-active");
        pb.setAttribute("aria-label", "暂停");
        if (state.pct >= 100) state.pct = 0;
        timer = setInterval(() => {
          if (!root.isConnected) {
            stop();
            return;
          }
          state.pct = state.pct >= 100 ? 0 : Math.min(100, state.pct + 2);
          const inp = body.querySelector('[data-in="pct"]');
          if (inp) inp.value = String(state.pct);
          draw();
        }, 120);
      });
      body.querySelector("[data-reset]").addEventListener("click", () => {
        stop();
        state.pct = 46;
        const inp = body.querySelector('[data-in="pct"]');
        if (inp) inp.value = "46";
        draw();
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
        el.innerHTML = `<div class="ow-readout is-warn">交互微模型渲染异常 (<code>${esc(id)}</code>): ${esc(String(err))}</div>`;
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
          el.innerHTML = `<div class="ow-readout is-warn">未知交互微模型: <code>${esc(id)}</code></div>`;
          return;
        }
        this.mount(el, id);
      });
    },
  };
})();

/* Omni-Serving Interactive Reader Portal: vLLM-Omni × SGLang-Omni (100% offline, zero CORS) */
(function () {
  "use strict";

  const DATA = window.OMNI_BOOK_DATA;
  if (!DATA) {
    document.body.innerHTML =
      "<p style='padding:2rem;color:#f85149;font-family:monospace'>Missing docs/data/book_data.js. Run <code>python3 scripts/build_site.py</code> first.</p>";
    return;
  }

  const REPO_URL = "https://github.com/yuancaoyaoHW/omni-serving-book";
  const BASE_TITLE = "全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni";
  const STORAGE_THEME = "omni26_theme_v2";
  const STORAGE_READ = "omni26_read_chapters";
  const STORAGE_MINIMAP = "omni26_minimap_collapsed";
  const THEME_ICON_MOON =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 9.6A5.5 5.5 0 1 1 6.4 2.5a4.4 4.4 0 0 0 7.1 7.1Z"/></svg>';
  const THEME_ICON_SUN =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/></svg>';
  const LAB_TITLES = {
    topology: "Lab 1 · 全模态 SPG 拓扑解剖器",
    vram: "Lab 2 · SPG 显存与 MPS 副本预算器",
    pipeline: "Lab 3 · Async Chunk 流水线仿真器",
    mixfusion: "Lab 4 · MixFusion 切块与序列并行实验室",
    tracer: "Lab 5 · 双框架分路径追踪器",
    sandbox: "Lab 6 · 配置速查与反事实沙盘",
  };

  const chapters = DATA.chapters || [];
  const chapterMap = new Map(chapters.map((c) => [c.id, c]));
  const filenameToId = new Map(chapters.map((c) => [c.filename, c.id]));
  const glossaryMap = new Map();
  (DATA.glossary || []).forEach((g) => {
    if (!g || !g.term) return;
    glossaryMap.set(g.term.toLowerCase(), g);
    (g.aliases || []).forEach((a) => {
      if (a && a.length >= 2) glossaryMap.set(a.toLowerCase(), g);
    });
  });

  let readSet = new Set();
  try {
    readSet = new Set(JSON.parse(localStorage.getItem(STORAGE_READ) || "[]"));
  } catch (_) {
    readSet = new Set();
  }

  let activeView = { type: "chapter", id: chapters[0]?.id || null };
  let activeEv = new Set(["A", "B", "C", "D", "U"]);
  let dimUnmatchedEv = false;
  let minimapCollapsed = localStorage.getItem(STORAGE_MINIMAP) === "1";
  let sectionIndexCache = null;
  let disposeActiveLab = null;
  let pendingChainId = null;
  let lbState = { scale: 1, tx: 0, ty: 0, w: 0, h: 0, svgText: "" };
  let renderSeq = 0;
  let toastTimer = null;
  let scrollRafPending = false;
  let glossaryHoverTimer = null;
  let glossaryHideTimer = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function leaveCurrentView() {
    $$("#markdown-body [data-arch-mounted]").forEach(host => host._archRO?.disconnect());
    if (typeof disposeActiveLab === "function") {
      try {
        disposeActiveLab();
      } catch (_) {}
    }
    disposeActiveLab = null;
    hideGlossaryPopover();
  }

  function showToast(msg) {
    const el = $("#copy-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 1800);
  }

  function isMobileViewport() {
    return window.innerWidth <= 820;
  }

  function closeMobileSidebar() {
    $("#workspace")?.classList.remove("sidebar-open");
    $("#sidebar-backdrop")?.classList.add("hidden");
  }

  function toggleSidebar() {
    const ws = $("#workspace");
    if (!ws) return;
    if (isMobileViewport()) {
      const opening = ws.classList.toggle("sidebar-open");
      $("#sidebar-backdrop")?.classList.toggle("hidden", !opening);
    } else {
      ws.classList.toggle("sidebar-collapsed");
      setTimeout(refitAllMermaid, 250);
    }
  }

  function setChapterRead(cid, isRead) {
    if (isRead) readSet.add(cid);
    else readSet.delete(cid);
    try {
      localStorage.setItem(STORAGE_READ, JSON.stringify(Array.from(readSet)));
    } catch (_) {}
    updateProgress();
    const escapedCid = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(cid) : cid;
    const chk = document.querySelector(`.nav-ch-item[data-cid="${escapedCid}"] .read-chk`);
    if (chk) chk.checked = isRead;
    const btn = $("#btn-mark-read");
    if (btn && activeView.type === "chapter" && activeView.id === cid) {
      btn.classList.toggle("is-read", isRead);
      btn.textContent = isRead ? "已读 ✓" : "标记本章已读";
    }
  }

  function updateScrollState() {
    const pane = $("#main-pane");
    if (!pane) return;
    const maxScroll = Math.max(0, pane.scrollHeight - pane.clientHeight);
    const pct = maxScroll > 0 ? Math.min(100, Math.max(0, (pane.scrollTop / maxScroll) * 100)) : 0;
    const bar = $("#scroll-progress");
    if (bar) bar.style.width = `${pct.toFixed(1)}%`;
    const backBtn = $("#btn-back-top");
    if (backBtn) backBtn.classList.toggle("hidden", pane.scrollTop <= 400);

    if (activeView.type !== "chapter") return;
    const headings = Array.from(document.querySelectorAll("#markdown-body h2, #markdown-body h3"));
    if (!headings.length) return;
    const paneTop = pane.getBoundingClientRect().top;
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top - paneTop <= 120) {
        activeId = h.id;
      } else {
        break;
      }
    }
    $$("#toc-list .toc-link").forEach((link) => {
      link.classList.toggle("active", link.dataset.target === activeId);
    });
  }

  // ---------- Theme & Mermaid Configuration ----------
  const MERMAID_FONT =
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif';
  const MERMAID_THEME_VARS = {
    dark: {
      darkMode: true,
      fontFamily: MERMAID_FONT,
      fontSize: "14px",
      background: "#131922",
      primaryColor: "#1b2636",
      primaryBorderColor: "#3d5a80",
      primaryTextColor: "#e6edf3",
      secondaryColor: "#1a2230",
      tertiaryColor: "#161d27",
      textColor: "#c9d4e2",
      nodeTextColor: "#e6edf3",
      lineColor: "#6e819b",
      clusterBkg: "#161e2a",
      clusterBorder: "#2c3b50",
      titleColor: "#9fb3cc",
      edgeLabelBackground: "#131922",
      actorBkg: "#1b2636",
      actorBorder: "#3d5a80",
      actorTextColor: "#e6edf3",
      actorLineColor: "#3a4a60",
      signalColor: "#9fb3cc",
      signalTextColor: "#e6edf3",
      sequenceNumberColor: "#101827",
      labelBoxBkgColor: "#1b2636",
      labelBoxBorderColor: "#3d5a80",
      labelTextColor: "#e6edf3",
      loopTextColor: "#c9d4e2",
      noteBkgColor: "#2a2616",
      noteBorderColor: "#7a6a2f",
      noteTextColor: "#e6dcb8",
      activationBkgColor: "#22324a",
      activationBorderColor: "#58a6ff",
      xyChart: {
        backgroundColor: "#131922",
        titleColor: "#e6edf3",
        xAxisLabelColor: "#c9d4e2",
        yAxisLabelColor: "#c9d4e2",
        xAxisTitleColor: "#c9d4e2",
        yAxisTitleColor: "#c9d4e2",
        xAxisLineColor: "#3a4a60",
        yAxisLineColor: "#3a4a60",
        xAxisTickColor: "#3a4a60",
        yAxisTickColor: "#3a4a60",
        plotColorPalette: "#58a6ff, #a855f7, #06b6d4, #3fb950",
      },
    },
    light: {
      darkMode: false,
      fontFamily: MERMAID_FONT,
      fontSize: "14px",
      background: "#ffffff",
      primaryColor: "#f2f6fc",
      primaryBorderColor: "#9eb4cf",
      primaryTextColor: "#1b2430",
      secondaryColor: "#f6f8fa",
      tertiaryColor: "#ffffff",
      textColor: "#1b2430",
      nodeTextColor: "#1b2430",
      lineColor: "#6d7d90",
      clusterBkg: "#f6f8fa",
      clusterBorder: "#d6dee7",
      titleColor: "#526071",
      edgeLabelBackground: "#ffffff",
      actorBkg: "#f2f6fc",
      actorBorder: "#9eb4cf",
      actorTextColor: "#1b2430",
      actorLineColor: "#c4cfdd",
      signalColor: "#526071",
      sequenceNumberColor: "#ffffff",
      signalTextColor: "#1b2430",
      labelBoxBkgColor: "#f2f6fc",
      labelBoxBorderColor: "#9eb4cf",
      labelTextColor: "#1b2430",
      loopTextColor: "#526071",
      noteBkgColor: "#fff8e1",
      noteBorderColor: "#c9972c",
      noteTextColor: "#3b2e00",
      activationBkgColor: "#e4eefc",
      activationBorderColor: "#1456c8",
      xyChart: {
        backgroundColor: "#ffffff",
        plotColorPalette: "#1456c8, #007868, #6f42c1, #9a5b00",
      },
    },
  };

  function applyTheme(theme, persist = true) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", resolved);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_THEME, resolved);
      } catch (_) {}
    }
    const hljsLink = $("#hljs-theme");
    if (hljsLink) {
      hljsLink.href =
        resolved === "light"
          ? "./vendor/hljs/styles/github.min.css"
          : "./vendor/hljs/styles/github-dark.min.css";
    }
    const themeBtn = $("#btn-theme-toggle");
    if (themeBtn) {
      themeBtn.innerHTML = resolved === "light" ? THEME_ICON_MOON : THEME_ICON_SUN;
      themeBtn.title = resolved === "light" ? "切换至暗色主题" : "切换至亮色主题";
      themeBtn.setAttribute("aria-label", resolved === "light" ? "切换至暗色主题" : "切换至亮色主题");
    }
    if (window.mermaid) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "base",
        securityLevel: "loose",
        flowchart: { htmlLabels: true, curve: "basis", nodeSpacing: 36, rankSpacing: 48, padding: 12, useMaxWidth: false },
        sequence: { useMaxWidth: false, mirrorActors: false, width: 112, actorMargin: 28, boxMargin: 8, messageMargin: 32, noteMargin: 10 },
        xyChart: { useMaxWidth: false },
        themeVariables: MERMAID_THEME_VARS[resolved],
      });
    }
  }

  // ---------- Fixed-Grid Vector SVG Renderer for ASCII/Unicode Box Diagrams ----------
  function isWideEastAsian(cp) {
    return (
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2329 && cp <= 0x232a) ||
      (cp >= 0x2e80 && cp <= 0x303e) ||
      (cp >= 0x3040 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff01 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x20000 && cp <= 0x3fffd)
    );
  }

  function isCombiningMark(cp) {
    return (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x20d0 && cp <= 0x20ff);
  }

  function splitGraphemesWithWidth(line) {
    const out = [];
    for (const ch of line) {
      const cp = ch.codePointAt(0);
      if (isCombiningMark(cp) && out.length > 0) {
        out[out.length - 1].ch += ch;
        continue;
      }
      out.push({ ch, w: isWideEastAsian(cp) ? 2 : 1 });
    }
    return out;
  }

  const SINGLE_BOX_ARMS = {
    "─": "LR", "│": "UD", "┌": "RD", "┐": "LD", "└": "RU", "┘": "LU",
    "├": "RUD", "┤": "LUD", "┬": "LRD", "┴": "LRU", "┼": "LRUD",
  };
  const BLOCK_KINDS = {
    "█": "full", "▌": "half", "▏": "thin", "▓": "dark", "▒": "med", "░": "light",
  };
  const ARROW_CHARS = new Set(["▲", "▼", "◄", "►", "◀", "▶", "▸", "◂"]);

  function fmtN(v) {
    return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, "");
  }

  function renderAsciiBoxSvg(rawText) {
    const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
    while (lines.length > 1 && lines[lines.length - 1].trim() === "") lines.pop();
    const rows = lines.map((ln) => splitGraphemesWithWidth(ln.replace(/\s+$/, "")));
    let maxCols = 1;
    for (const r of rows) {
      let c = 0;
      for (const g of r) c += g.w;
      if (c > maxCols) maxCols = c;
    }

    const CELL_W = 8.4;
    const CELL_H = 19;
    const PAD_X = 14;
    const PAD_Y = 12;
    const o = 1.7;
    const svgW = Math.ceil(PAD_X * 2 + maxCols * CELL_W);
    const svgH = Math.ceil(PAD_Y * 2 + rows.length * CELL_H);

    const dSingle = [];
    const dDouble = [];
    const dDash = [];
    const dDiag = [];
    const rects = [];
    const polys = [];
    const textRows = [];
    const seg = (arr, x1, y1, x2, y2) => arr.push(`M${fmtN(x1)},${fmtN(y1)}L${fmtN(x2)},${fmtN(y2)}`);

    rows.forEach((row, r) => {
      const y0 = PAD_Y + r * CELL_H;
      const y1 = y0 + CELL_H;
      const cy = y0 + CELL_H / 2;
      const ty = y0 + CELL_H * 0.72;
      const spans = [];
      let col = 0;

      for (let i = 0; i < row.length; i++) {
        const g = row[i];
        const ch = g.ch;
        const x0 = PAD_X + col * CELL_W;
        const x1 = x0 + g.w * CELL_W;
        const cx = x0 + (g.w * CELL_W) / 2;

        if (ch === " ") { col += g.w; continue; }
        const arms = SINGLE_BOX_ARMS[ch];
        if (arms) {
          if (arms.includes("L")) seg(dSingle, x0, cy, cx, cy);
          if (arms.includes("R")) seg(dSingle, cx, cy, x1, cy);
          if (arms.includes("U")) seg(dSingle, cx, y0, cx, cy);
          if (arms.includes("D")) seg(dSingle, cx, cy, cx, y1);
          col += g.w;
          continue;
        }
        if (ch === "╱") { seg(dDiag, x0, y1, x1, y0); col += g.w; continue; }
        if (ch === "┆" || ch === "┊") { seg(dDash, cx, y0, cx, y1); col += g.w; continue; }
        if (ch === "═") { seg(dDouble, x0, cy - o, x1, cy - o); seg(dDouble, x0, cy + o, x1, cy + o); col += g.w; continue; }
        if (ch === "║") { seg(dDouble, cx - o, y0, cx - o, y1); seg(dDouble, cx + o, y0, cx + o, y1); col += g.w; continue; }
        if (ch === "╔") {
          dDouble.push(`M${fmtN(cx - o)},${fmtN(y1)}L${fmtN(cx - o)},${fmtN(cy - o)}L${fmtN(x1)},${fmtN(cy - o)}`);
          dDouble.push(`M${fmtN(cx + o)},${fmtN(y1)}L${fmtN(cx + o)},${fmtN(cy + o)}L${fmtN(x1)},${fmtN(cy + o)}`);
          col += g.w; continue;
        }
        if (ch === "╗") {
          dDouble.push(`M${fmtN(x0)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(y1)}`);
          dDouble.push(`M${fmtN(x0)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(y1)}`);
          col += g.w; continue;
        }
        if (ch === "╚") {
          dDouble.push(`M${fmtN(cx - o)},${fmtN(y0)}L${fmtN(cx - o)},${fmtN(cy + o)}L${fmtN(x1)},${fmtN(cy + o)}`);
          dDouble.push(`M${fmtN(cx + o)},${fmtN(y0)}L${fmtN(cx + o)},${fmtN(cy - o)}L${fmtN(x1)},${fmtN(cy - o)}`);
          col += g.w; continue;
        }
        if (ch === "╝") {
          dDouble.push(`M${fmtN(x0)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(y0)}`);
          dDouble.push(`M${fmtN(x0)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(y0)}`);
          col += g.w; continue;
        }
        if (ch === "╠") {
          seg(dDouble, cx - o, y0, cx - o, y1);
          dDouble.push(`M${fmtN(cx + o)},${fmtN(y0)}L${fmtN(cx + o)},${fmtN(cy - o)}L${fmtN(x1)},${fmtN(cy - o)}`);
          dDouble.push(`M${fmtN(cx + o)},${fmtN(y1)}L${fmtN(cx + o)},${fmtN(cy + o)}L${fmtN(x1)},${fmtN(cy + o)}`);
          col += g.w; continue;
        }
        if (ch === "╣") {
          seg(dDouble, cx + o, y0, cx + o, y1);
          dDouble.push(`M${fmtN(cx - o)},${fmtN(y0)}L${fmtN(cx - o)},${fmtN(cy - o)}L${fmtN(x0)},${fmtN(cy - o)}`);
          dDouble.push(`M${fmtN(cx - o)},${fmtN(y1)}L${fmtN(cx - o)},${fmtN(cy + o)}L${fmtN(x0)},${fmtN(cy + o)}`);
          col += g.w; continue;
        }
        if (ch === "╦") {
          seg(dDouble, x0, cy - o, x1, cy - o);
          dDouble.push(`M${fmtN(x0)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(y1)}`);
          dDouble.push(`M${fmtN(x1)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(y1)}`);
          col += g.w; continue;
        }
        if (ch === "╩") {
          seg(dDouble, x0, cy + o, x1, cy + o);
          dDouble.push(`M${fmtN(x0)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(y0)}`);
          dDouble.push(`M${fmtN(x1)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(y0)}`);
          col += g.w; continue;
        }
        if (ch === "╬") {
          dDouble.push(`M${fmtN(x0)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(cy - o)}L${fmtN(cx - o)},${fmtN(y0)}`);
          dDouble.push(`M${fmtN(x1)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(cy - o)}L${fmtN(cx + o)},${fmtN(y0)}`);
          dDouble.push(`M${fmtN(x0)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(cy + o)}L${fmtN(cx - o)},${fmtN(y1)}`);
          dDouble.push(`M${fmtN(x1)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(cy + o)}L${fmtN(cx + o)},${fmtN(y1)}`);
          col += g.w; continue;
        }

        const blk = BLOCK_KINDS[ch];
        if (blk) {
          let run = 1;
          if (blk !== "half" && blk !== "thin") {
            while (i + run < row.length && row[i + run].ch === ch) run++;
          }
          const rw = blk === "half" ? CELL_W * 0.52 : blk === "thin" ? 2.2 : run * CELL_W;
          rects.push(
            `<rect class="ascii-blk ascii-blk-${blk}" x="${fmtN(x0)}" y="${fmtN(y0 + 2.5)}" width="${fmtN(rw)}" height="${fmtN(CELL_H - 5)}" rx="1"/>`
          );
          col += run * g.w;
          i += run - 1;
          continue;
        }

        if (ARROW_CHARS.has(ch)) {
          let pts = "";
          if (ch === "▲") pts = `${fmtN(cx)},${fmtN(y0 + 4.5)} ${fmtN(cx - 4)},${fmtN(y1 - 4.5)} ${fmtN(cx + 4)},${fmtN(y1 - 4.5)}`;
          else if (ch === "▼") pts = `${fmtN(cx)},${fmtN(y1 - 4.5)} ${fmtN(cx - 4)},${fmtN(y0 + 4.5)} ${fmtN(cx + 4)},${fmtN(y0 + 4.5)}`;
          else if (ch === "►" || ch === "▶") pts = `${fmtN(x1 - 0.8)},${fmtN(cy)} ${fmtN(x0 + 1.2)},${fmtN(cy - 4)} ${fmtN(x0 + 1.2)},${fmtN(cy + 4)}`;
          else if (ch === "◄" || ch === "◀") pts = `${fmtN(x0 + 0.8)},${fmtN(cy)} ${fmtN(x1 - 1.2)},${fmtN(cy - 4)} ${fmtN(x1 - 1.2)},${fmtN(cy + 4)}`;
          else if (ch === "▸") pts = `${fmtN(x1 - 1.2)},${fmtN(cy)} ${fmtN(x0 + 2.2)},${fmtN(cy - 3.4)} ${fmtN(x0 + 2.2)},${fmtN(cy + 3.4)}`;
          else if (ch === "◂") pts = `${fmtN(x0 + 1.2)},${fmtN(cy)} ${fmtN(x1 - 2.2)},${fmtN(cy - 3.4)} ${fmtN(x1 - 2.2)},${fmtN(cy + 3.4)}`;
          polys.push(`<polygon class="ascii-arrow" points="${pts}"/>`);
          col += g.w;
          continue;
        }

        spans.push(`<tspan x="${fmtN(cx)}" class="${g.w === 2 ? "ascii-cjk" : "ascii-ch"}">${escapeHtml(ch)}</tspan>`);
        col += g.w;
      }

      if (spans.length) {
        textRows.push(`<text class="ascii-txt" y="${fmtN(ty)}" text-anchor="middle">${spans.join("")}</text>`);
      }
    });

    const parts = [
      `<svg class="ascii-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Architecture layout diagram">`,
      `<style>`,
      `.ascii-line,.ascii-line-double{fill:none;stroke:var(--text-muted,#8b9ab0);stroke-width:1.25;shape-rendering:crispEdges}`,
      `.ascii-diag{fill:none;stroke:var(--text-muted,#8b9ab0);stroke-width:1.25}`,
      `.ascii-line-dashed{fill:none;stroke:var(--text-dim,#627086);stroke-width:1.15;stroke-dasharray:3,2.5}`,
      `.ascii-arrow{fill:var(--accent,#58a6ff)}`,
      `.ascii-blk-full,.ascii-blk-half,.ascii-blk-thin{fill:var(--accent,#58a6ff);opacity:0.88}`,
      `.ascii-blk-dark{fill:var(--ev-a,#3fb950);opacity:0.62}`,
      `.ascii-blk-med{fill:var(--ev-b,#58a6ff);opacity:0.4}`,
      `.ascii-blk-light{fill:var(--text-dim,#627086);opacity:0.24}`,
      `.ascii-ch{font-family:var(--font-mono,"SF Mono",Menlo,Consolas,monospace);font-size:12px;fill:var(--text,#e6edf3)}`,
      `.ascii-cjk{font-family:var(--font-sans,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);font-size:12px;fill:var(--text,#e6edf3)}`,
      `</style>`,
    ];
    if (dSingle.length) parts.push(`<path class="ascii-line" d="${dSingle.join("")}"/>`);
    if (dDouble.length) parts.push(`<path class="ascii-line-double" d="${dDouble.join("")}"/>`);
    if (dDash.length) parts.push(`<path class="ascii-line-dashed" d="${dDash.join("")}"/>`);
    if (dDiag.length) parts.push(`<path class="ascii-diag" d="${dDiag.join("")}"/>`);
    if (rects.length) parts.push(rects.join(""));
    if (polys.length) parts.push(polys.join(""));
    if (textRows.length) parts.push(textRows.join(""));
    parts.push(`</svg>`);
    return { svg: parts.join(""), maxCols, lineCount: rows.length };
  }

  // ---------- Markdown + Safe Math Protection ----------
  function protectMathAndRenderMarkdown(md) {
    const mathBlocks = [];
    const codePlaceholders = [];

    // 1. Protect fenced code blocks (including arch:<id> and widget:<id>)
    let work = md.replace(/```([\w+:\-]*)[ \t]*\r?\n([\s\S]*?)```/g, (full, lang, body) => {
      const idx = codePlaceholders.length;
      codePlaceholders.push({ lang: (lang || "").trim(), body });
      return `\n\n@@CODEBLOCK_${idx}@@\n\n`;
    });

    // 2. Protect inline code
    const inlineCodes = [];
    work = work.replace(/`([^`\n]+)`/g, (full) => {
      const idx = inlineCodes.length;
      inlineCodes.push(full);
      return `@@INLINECODE_${idx}@@`;
    });

    // 3. Protect display math $$...$$
    work = work.replace(/\$\$([\s\S]*?)\$\$/g, (full, tex) => {
      const idx = mathBlocks.length;
      mathBlocks.push({ display: true, tex: tex.trim() });
      return `@@MATH_${idx}@@`;
    });

    // 4. Protect inline math $...$ (ignoring escaped \$)
    work = work.replace(/(^|[^\\])\$([^\$\n]+?)\$/g, (full, pre, tex) => {
      if (/^\s|\s$/.test(tex)) return full;
      const idx = mathBlocks.length;
      mathBlocks.push({ display: false, tex });
      return `${pre}@@MATH_${idx}@@`;
    });

    // 5. Restore inline code
    work = work.replace(/@@INLINECODE_(\d+)@@/g, (_, i) => inlineCodes[Number(i)]);

    // 6. Restore fenced code blocks
    work = work.replace(/@@CODEBLOCK_(\d+)@@/g, (_, i) => {
      const { lang, body } = codePlaceholders[Number(i)];
      return "```" + lang + "\n" + body + (body.endsWith("\n") ? "" : "\n") + "```";
    });

    const renderer = new marked.Renderer();
    let mermaidCounter = 0;
    const mermaidSources = [];

    renderer.code = function (codeArg, infostring) {
      let text = "";
      let lang = "";
      if (typeof codeArg === "object" && codeArg !== null) {
        text = codeArg.text || "";
        lang = (codeArg.lang || "").trim().toLowerCase();
      } else {
        text = String(codeArg || "");
        lang = (infostring || "").trim().toLowerCase();
      }

      // Interactive SVG architecture blueprint: ```arch:<id>
      if (lang.startsWith("arch:")) {
        const archId = lang.slice(5).trim();
        return `<div class="arch-diagram-slot" data-arch-id="${escapeHtml(archId)}"></div>`;
      }

      // Interactive principle widget: ```widget:<id>
      if (lang.startsWith("widget:")) {
        const wname = lang.slice(7).trim();
        return `<div class="widget-card" data-widget="${escapeHtml(wname)}"></div>`;
      }

      // Mermaid diagram (with optional %% arch: <id> hint)
      if (lang === "mermaid") {
        const mid = `mmd-${mermaidCounter++}`;
        const archMatch = text.match(/^\s*%%\s*arch:\s*([a-z0-9_-]+)/m);
        const archId = archMatch ? archMatch[1] : null;
        const archApi = window.OMNI_ARCH_DIAGRAMS;
        if (archId && archApi && archApi.has?.(archId)) {
          const meta = archApi.meta?.(archId) || { title: archId };
          const guideCls = meta.guided ? " chapter-guide" : "";
          mermaidSources.push({ id: mid, src: text, lazy: true });
          return `<div class="mermaid-card has-arch${guideCls}" data-mid="${mid}">
            <div class="mermaid-toolbar">
              <span class="arch-head-wrap"><span class="arch-badge">原理蓝图</span><span class="arch-card-title">${escapeHtml(meta.title)}</span><span class="mermaid-hint"></span></span>
              <div class="code-actions">
                <button class="code-btn" data-toggle-arch-mmd="${mid}">Mermaid 简图</button>
                <button class="code-btn" data-open-arch-lb="${mid}">⤢ 全屏查看</button>
              </div>
            </div>
            <div class="arch-diagram-slot" data-arch-id="${escapeHtml(archId)}"></div>
            <div class="mermaid-container hidden" id="${mid}"></div>
          </div>`;
        }
        mermaidSources.push({ id: mid, src: text });
        return `<div class="mermaid-card" data-mid="${mid}">
          <div class="mermaid-toolbar">
            <span>架构图 #${mermaidCounter}<span class="mermaid-hint"></span></span>
            <div class="code-actions">
              <button class="code-btn" data-mermaid-fold="${mid}" hidden>展开全图</button>
              <button class="code-btn" data-open-lb="${mid}">⤢ 全屏查看</button>
            </div>
          </div>
          <div class="mermaid-container" id="${mid}"></div>
          <button class="mermaid-expand" data-mermaid-fold="${mid}" hidden>展开全图 ↓</button>
        </div>`;
      }

      const isAsciiBox =
        (!lang || lang === "text" || lang === "txt" || lang === "ascii" || lang === "plaintext") &&
        (/[┌└│├┼═╔╚║╠]/.test(text) || /\+-{3,}\+/.test(text));
      const lineCount = text.split("\n").length;
      const rawEncoded = encodeURIComponent(text);

      if (isAsciiBox) {
        const { svg, maxCols, lineCount: rowsCount } = renderAsciiBoxSvg(text);
        return `<div class="code-card ascii-box">
          <div class="code-toolbar">
            <span>layout · ${rowsCount} 行 · ${maxCols} 列 · 矢量网格</span>
            <div class="code-actions">
              <button class="code-btn" data-toggle-ascii-raw="1">原文本</button>
              <button class="code-btn" data-open-ascii-lb="1">⤢ 全屏查看</button>
              <button class="code-btn" data-copy="${rawEncoded}">复制</button>
            </div>
          </div>
          <div class="ascii-svg-wrap">${svg}</div>
          <div class="code-body ascii-raw-pre hidden"><pre><code class="language-layout">${escapeHtml(text)}</code></pre></div>
        </div>`;
      }

      const isLong = lineCount > 45;
      let highlighted = escapeHtml(text);
      if (window.hljs && lang && hljs.getLanguage(lang)) {
        try {
          highlighted = hljs.highlight(text, { language: lang }).value;
        } catch (_) {}
      }
      const cls = `code-card${isLong ? " collapsed" : ""}`;
      const langBadge = lang || "text";
      return `<div class="${cls}">
        <div class="code-toolbar">
          <span>${escapeHtml(langBadge)} · ${lineCount} 行</span>
          <div class="code-actions">
            ${isLong ? `<button class="code-btn" data-toggle-fold="1">展开全部</button>` : ""}
            <button class="code-btn" data-copy="${rawEncoded}">复制</button>
          </div>
        </div>
        <div class="code-body"><pre><code class="language-${escapeHtml(langBadge)}">${highlighted}</code></pre></div>
      </div>`;
    };

    const html = marked.parse(work, { renderer, gfm: true, breaks: false });

    const finalHtml = html.replace(/@@MATH_(\d+)@@/g, (_, i) => {
      const { display, tex } = mathBlocks[Number(i)];
      if (!window.katex) return escapeHtml(display ? `$$${tex}$$` : `$${tex}$`);
      try {
        return katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: false });
      } catch (err) {
        return `<span class="katex-err katex-error" title="${escapeHtml(String(err))}" style="color:var(--danger);font-family:var(--font-mono)">[KaTeX ERR: ${escapeHtml(tex)}]</span>`;
      }
    });

    return { html: finalHtml, mermaidSources };
  }

  // ---------- GFM Alert & Evidence Badge Helpers ----------
  const GFM_ALERTS = {
    note: {
      label: "注记",
      icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.5M8 5h.01"/></svg>',
    },
    tip: {
      label: "提示",
      icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h4M6.5 14h3M5.5 10c-.9-.8-1.5-2-1.5-3.2a4 4 0 1 1 8 0c0 1.2-.6 2.4-1.5 3.2-.3.3-.5.7-.5 1.1V12H6v-.9c0-.4-.2-.8-.5-1.1Z"/></svg>',
    },
    important: {
      label: "关键不变量",
      icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 5.2v3.6M8 11h.01"/></svg>',
    },
    warning: {
      label: "警示",
      icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.4 14 13H2L8 2.4Z"/><path d="M8 6.4v3.2M8 11.4h.01"/></svg>',
    },
    caution: {
      label: "高危警告",
      icon: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5.3,2 10.7,2 14,5.3 14,10.7 10.7,14 5.3,14 2,10.7 2,5.3"/><path d="M8 5.4v3.4M8 11.2h.01"/></svg>',
    },
  };

  function transformGfmAlerts(container) {
    container.querySelectorAll("blockquote").forEach((bq) => {
      if (bq.closest(".arch-diagram-slot, .widget-card")) return;
      const firstEl = bq.firstElementChild;
      if (!firstEl || firstEl.tagName !== "P") return;
      const firstNode = firstEl.firstChild;
      if (!firstNode || firstNode.nodeType !== Node.TEXT_NODE) return;
      const m = firstNode.nodeValue.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]*\r?\n|[ \t]+|$)/i);
      if (!m) return;

      const type = m[1].toLowerCase();
      const spec = GFM_ALERTS[type] || GFM_ALERTS.note;
      firstNode.nodeValue = firstNode.nodeValue.slice(m[0].length);
      if (firstNode.nodeValue === "" && firstNode.nextSibling?.nodeName === "BR") {
        firstNode.nextSibling.remove();
      }
      if (firstEl.textContent.trim() === "" && firstEl.children.length === 0) {
        firstEl.remove();
      }

      const alertEl = document.createElement("div");
      alertEl.className = `gfm-alert gfm-alert-${type}`;
      alertEl.setAttribute("role", "note");
      alertEl.innerHTML = `<div class="gfm-alert-title">${spec.icon}<span>${spec.label}</span></div>`;
      const bodyEl = document.createElement("div");
      bodyEl.className = "gfm-alert-body";
      while (bq.firstChild) bodyEl.appendChild(bq.firstChild);
      alertEl.appendChild(bodyEl);
      bq.replaceWith(alertEl);
    });
  }

  const evidenceTypes = {
    A: "源码或配置。以具体版本、模型和平台下的实际执行分支为准。",
    B: "作者或项目方公开说明。论文、文档和博客各有适用版本。",
    C: "外部测量或对照。先检查匿名基线、硬件、工作负载与指标。",
    D: "作者推导或假设。下列资料提供输入条件，推导本身仍需验证。",
    U: "尚未核实。下列资料仅供进一步查阅，不能用作已验证的依据。",
  };

  function openSources(chapter, badge) {
    const dialog = $("#source-dialog");
    const grade = badge?.dataset.ev;
    const local = badge?.closest("tr, p, li, blockquote");
    const body = $("#source-body");
    body.replaceChildren();
    $("#source-title").textContent = chapter.label + " · 资料与适用范围";
    function line(tag, text) {
      const node = document.createElement(tag);
      node.textContent = text;
      body.appendChild(node);
      return node;
    }
    if (grade) line("p", `[${grade}] ${evidenceTypes[grade]}`);
    const seen = new Set();
    function addGroup(title, sources) {
      const unique = sources.filter(({url}) => {
        if (!url || seen.has(url)) return false;
        seen.add(url);
        return true;
      });
      if (!unique.length) return;
      line("h3", title);
      for (const {title: name, url, scope} of unique) {
        const a = line("a", name + " ↗");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        if (scope) line("small", scope);
      }
    }
    const inText = (root) => Array.from(root?.querySelectorAll("a.ext-link") || [], a =>
      ({title: a.textContent.trim() || a.hostname, url: a.href}));
    const direct = inText(local);
    if (badge && !direct.length) line("p", "本段未单独标注外链。下方为本章背景资料，不能逐句证明本段结论。");
    addGroup("本段或本行的原文链接", direct);
    const rev = DATA.sourceRevisions;
    addGroup("本章参考 · " + DATA.sourceAsOf, chapter.referenceIds.map(id => DATA.references[id]));
    line("p", `代码快照　vLLM-Omni ${rev["vLLM-Omni"].slice(0,9)} · SGLang-Omni ${rev["SGLang-Omni"].slice(0,9)}。实验沿用各原文版本。`);
    addGroup("正文中的其他外链", inText($("#markdown-body")));
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function createEvTag(letter) {
    const upper = letter.toUpperCase();
    const sp = document.createElement("button");
    sp.type = "button";
    sp.title = "查看证据类型与出处";
    sp.setAttribute("aria-haspopup", "dialog");
    sp.setAttribute("aria-label", `证据 ${upper}，查看出处`);
    sp.className = `ev-tag ev-badge ev-${upper.toLowerCase()} ev-${upper}`;
    sp.textContent = `[${upper}]`;
    sp.dataset.ev = upper;
    return sp;
  }

  // ---------- Post-process Rendered Chapter DOM ----------
  async function enhanceRenderedChapter(container, mermaidSources, chapter) {
    // Transform GitHub-style Alerts (> [!NOTE/TIP/IMPORTANT/WARNING/CAUTION])
    transformGfmAlerts(container);

    // Wrap tables for horizontal scroll
    container.querySelectorAll("table").forEach((tbl) => {
      if (tbl.parentElement?.classList.contains("table-wrap") || tbl.parentElement?.classList.contains("table-scroll")) return;
      if (tbl.closest(".arch-diagram-slot, .widget-card")) return;
      const wrap = document.createElement("div");
      wrap.className = "table-wrap table-scroll";
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });

    // Headings + TOC + copyable anchor buttons
    const tocList = $("#toc-list");
    tocList.innerHTML = "";
    const headings = Array.from(container.querySelectorAll("h2, h3, h4"));
    headings.forEach((h, idx) => {
      const id = `sec-${idx}`;
      h.id = id;
      const lvl = Number(h.tagName.slice(1));
      const cleanText = h.textContent.replace(/\s*\[[ABCDU]\]/g, "").trim();
      if (lvl <= 3) {
        const a = document.createElement("div");
        a.className = `toc-link lvl-${lvl}`;
        a.textContent = cleanText;
        a.dataset.target = id;
        a.addEventListener("click", () => h.scrollIntoView({ behavior: "smooth", block: "start" }));
        tocList.appendChild(a);

        const anchor = document.createElement("button");
        anchor.type = "button";
        anchor.className = "heading-anchor";
        anchor.title = "复制本节链接";
        anchor.textContent = "#";
        anchor.addEventListener("click", (e) => {
          e.stopPropagation();
          const newHash = `ch:${encodeURIComponent(chapter.id)}@${id}`;
          location.hash = newHash;
          const shareUrl = `${location.origin}${location.pathname}#${newHash}`;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(shareUrl).then(
              () => showToast("已复制本节链接 ✓"),
              () => showToast("已定位至本节锚点")
            );
          } else {
            showToast("已定位至本节锚点");
          }
        });
        h.appendChild(anchor);
      }
    });

    // Cross-chapter ./XX_....md link interception & external link decoration
    container.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (!href) return;
      if (href.startsWith("http://") || href.startsWith("https://")) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.classList.add("ext-link");
      } else if (href.endsWith(".md") || href.includes(".md#")) {
        const [rawFile] = href.split("#");
        const cleanFile = rawFile.replace(/^\.\//, "").replace(/^textbook\//, "");
        let decoded = cleanFile;
        try {
          decoded = decodeURIComponent(cleanFile);
        } catch (_) {}
        const targetId = filenameToId.get(decoded) || filenameToId.get(cleanFile);
        if (targetId) {
          a.addEventListener("click", (e) => {
            e.preventDefault();
            navigateToChapter(targetId);
          });
        }
      }
    });

    // Decorate single AND combined [A][B][D] inline <code> evidence badges
    container.querySelectorAll("code").forEach((codeEl) => {
      if (codeEl.closest("pre, .katex, .mermaid-card, .arch-diagram-slot, .widget-card")) return;
      const t = codeEl.textContent.trim();
      if (/^(?:\[(?:A|B|C|D|U)\]\s*)+$/.test(t)) {
        const frag = document.createDocumentFragment();
        for (const m of t.matchAll(/\[(A|B|C|D|U)\]/g)) {
          frag.appendChild(createEvTag(m[1]));
        }
        codeEl.replaceWith(frag);
      }
    });

    // Decorate bare [A]–[U] text nodes (including table cells & headings) without touching links
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || p.closest("pre, code, a, button, .katex, .mermaid-card, .arch-diagram-slot, .widget-card, .ev-tag, .ev-badge")) {
          return NodeFilter.FILTER_REJECT;
        }
        return /\[[ABCDU]\]/.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) textNodes.push(cur);
    textNodes.forEach((tn) => {
      const frag = document.createDocumentFragment();
      const parts = tn.nodeValue.split(/(\[[ABCDU]\])/g);
      parts.forEach((part) => {
        const m = part.match(/^\[([ABCDU])\]$/);
        if (m) {
          frag.appendChild(createEvTag(m[1]));
        } else if (part) {
          frag.appendChild(document.createTextNode(part));
        }
      });
      tn.parentNode.replaceChild(frag, tn);
    });

    container.querySelectorAll("p, li, tr, .gfm-alert").forEach((el) => {
      if (el.closest(".arch-diagram-slot, .widget-card")) return;
      const found = new Set();
      el.querySelectorAll(".ev-tag, .ev-badge").forEach((b) => found.add(b.dataset.ev));
      el.dataset.evs = Array.from(found).join(",");
    });
    applyEvidenceFilter();

    // Decorate matching glossary inline <code> tokens
    decorateGlossaryTerms(container);

    // Mount precision SVG architecture blueprints & interactive widgets
    const mountHelpers = {
      openLightbox,
      openChapter: (cid, secId = null) => navigateToChapter(cid, true, secId),
      showToast,
      escapeHtml,
    };
    try {
      window.OMNI_ARCH_DIAGRAMS?.mountAll?.(container, mountHelpers);
    } catch (err) {
      console.error("OMNI_ARCH_DIAGRAMS.mountAll failed:", err);
    }
    try {
      window.OMNI_WIDGETS?.mountAll?.(container, mountHelpers);
    } catch (err) {
      console.error("OMNI_WIDGETS.mountAll failed:", err);
    }

    // Wire code copy, fold, and ASCII layout actions
    container.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const txt = decodeURIComponent(btn.dataset.copy);
        navigator.clipboard?.writeText(txt).catch(() => {});
        const old = btn.textContent;
        btn.textContent = "已复制 ✓";
        setTimeout(() => (btn.textContent = old), 1200);
      });
    });
    container.querySelectorAll("[data-toggle-fold]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".code-card");
        const collapsed = card.classList.toggle("collapsed");
        btn.textContent = collapsed ? "展开全部" : "收起代码";
      });
    });
    container.querySelectorAll("[data-toggle-ascii-raw]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".ascii-box");
        const svgWrap = card?.querySelector(".ascii-svg-wrap");
        const rawPre = card?.querySelector(".ascii-raw-pre");
        if (!svgWrap || !rawPre) return;
        const showRaw = rawPre.classList.contains("hidden");
        rawPre.classList.toggle("hidden", !showRaw);
        svgWrap.classList.toggle("hidden", showRaw);
        btn.textContent = showRaw ? "矢量图" : "原文本";
      });
    });
    container.querySelectorAll("[data-open-ascii-lb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const svg = btn.closest(".ascii-box")?.querySelector(".ascii-svg");
        if (svg) openLightbox(svg.outerHTML, `${chapter.label} · 布局矢量图`);
      });
    });

    // Render Mermaid diagrams safely
    if (window.mermaid && mermaidSources.length > 0) {
      const seq = renderSeq;
      const mmdById = new Map(mermaidSources.map((it) => [it.id, it]));
      const renderOneMermaid = async (item) => {
        const el = document.getElementById(item.id);
        if (!el || el.dataset.rendered === "1") return;
        try {
          const renderId = `svg-${item.id}-${seq}-${Date.now()}`;
          const { svg } = await mermaid.render(renderId, item.src);
          if (seq !== renderSeq) return;
          el.innerHTML = svg;
          // Mermaid derives the sequence number by inverting the line colour.
          // Pin an accessible foreground, including for the standalone SVG.
          const dark = document.documentElement.dataset.theme === "dark";
          el.querySelectorAll(".sequenceNumber").forEach(n => {
            n.style.fill = dark ? "#0d1117" : "#ffffff";
          });
          // Keep lifelines from showing through message labels and export the
          // same SVG seen in the chapter when opening the lightbox.
          el.querySelectorAll("text.messageText, text.loopText, text.sectionTitle").forEach(n => {
            n.style.paintOrder = "stroke";
            n.style.stroke = dark ? "#131922" : "#ffffff";
            n.style.strokeWidth = "4px";
            n.style.strokeLinejoin = "round";
          });
          el.dataset.svg = el.querySelector("svg").outerHTML;
          el.dataset.rendered = "1";
          fitMermaid(el);
        } catch (err) {
          if (seq !== renderSeq) return;
          el.innerHTML = `<div class="mermaid-error">Mermaid 渲染失败:\n${escapeHtml(String(err))}\n\n${escapeHtml(item.src)}</div>`;
        }
      };

      for (const item of mermaidSources) {
        if (seq !== renderSeq) return;
        if (item.lazy) continue;
        await renderOneMermaid(item);
      }

      container.querySelectorAll("[data-toggle-arch-mmd]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const mid = btn.dataset.toggleArchMmd;
          const card = btn.closest(".mermaid-card");
          const archSlot = card?.querySelector(".arch-diagram-slot");
          const mmdEl = document.getElementById(mid);
          if (!archSlot || !mmdEl) return;
          const showMmd = mmdEl.classList.contains("hidden");
          mmdEl.classList.toggle("hidden", !showMmd);
          archSlot.classList.toggle("hidden", showMmd);
          btn.textContent = showMmd ? "精绘蓝图" : "Mermaid 简图";
          if (showMmd) {
            const item = mmdById.get(mid);
            if (item && mmdEl.dataset.rendered !== "1") {
              await renderOneMermaid(item);
            } else if (mmdEl.dataset.svg) {
              fitMermaid(mmdEl);
            }
          }
        });
      });

      container.querySelectorAll("[data-open-arch-lb]").forEach((trigger) => {
        trigger.addEventListener("click", () => {
          const card = trigger.closest(".mermaid-card");
          const archSlot = card?.querySelector(".arch-diagram-slot");
          const mmdEl = document.getElementById(trigger.dataset.openArchLb);
          const title = card?.querySelector(".arch-card-title")?.textContent || `${chapter.label} · 原理蓝图`;
          if (archSlot && !archSlot.classList.contains("hidden")) {
            const svg = archSlot.querySelector("svg");
            if (svg) openLightbox(svg.outerHTML, title);
          } else if (mmdEl && mmdEl.dataset.svg) {
            openLightbox(mmdEl.dataset.svg, `${title}（Mermaid 简图）`);
          }
        });
      });

      container.querySelectorAll("[data-open-lb]").forEach((trigger) => {
        trigger.addEventListener("click", () => {
          const el = document.getElementById(trigger.dataset.openLb);
          if (el && el.dataset.svg) {
            openLightbox(el.dataset.svg, `${chapter.label} · 架构图`);
          }
        });
      });

      container.querySelectorAll("[data-mermaid-fold]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const card = btn.closest(".mermaid-card");
          const collapsed = card.classList.toggle("collapsed");
          card.querySelectorAll("[data-mermaid-fold]").forEach((b) => {
            b.textContent = collapsed ? (b.classList.contains("mermaid-expand") ? "展开全图 ↓" : "展开全图") : "收起";
          });
          const exp = card.querySelector(".mermaid-expand");
          if (exp) exp.hidden = !collapsed;
          if (collapsed) card.scrollIntoView({ block: "nearest" });
        });
      });
    }
  }

  const MERMAID_MIN_SCALE = 0.85;
  const MERMAID_FOLD_HEIGHT = 1500;

  function fitMermaid(el) {
    const svg = el.querySelector("svg");
    const vb = svg?.viewBox?.baseVal;
    if (!vb || !vb.width) return;
    const style = getComputedStyle(el);
    const avail = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (avail <= 0) return;
    const scale = Math.min(1, Math.max(MERMAID_MIN_SCALE, avail / vb.width));
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.style.maxWidth = "none";
    svg.style.width = `${Math.round(vb.width * scale)}px`;
    svg.style.height = `${Math.round(vb.height * scale)}px`;
    const wide = vb.width * scale > avail + 1;
    el.classList.toggle("is-wide", wide);

    const card = el.closest(".mermaid-card");
    if (!card) return;
    const hint = card.querySelector(".mermaid-hint");
    if (hint) hint.textContent = wide ? " · 可左右滑动" : "";
    if (!card.dataset.foldInit) {
      card.dataset.foldInit = "1";
      const tall = vb.height * scale > MERMAID_FOLD_HEIGHT;
      card.classList.toggle("collapsed", tall);
      card.querySelectorAll("[data-mermaid-fold]").forEach((b) => {
        b.hidden = !tall;
      });
    }
  }

  function refitAllMermaid() {
    $$("#markdown-body .mermaid-container").forEach(fitMermaid);
  }

  function applyEvidenceFilter() {
    const body = $("#markdown-body");
    if (!body) return;
    body.classList.toggle("ev-dim-mode", dimUnmatchedEv);
    body.querySelectorAll(".ev-tag, .ev-badge").forEach((b) => {
      b.style.opacity = activeEv.has(b.dataset.ev) ? "1" : "0.2";
    });
    body.querySelectorAll("p, li, tr, .gfm-alert").forEach((el) => {
      if (el.closest(".arch-diagram-slot, .widget-card")) return;
      const evs = el.dataset.evs ? el.dataset.evs.split(",").filter(Boolean) : [];
      if (evs.length === 0) {
        el.classList.remove("ev-unmatched");
      } else {
        const match = evs.some((e) => activeEv.has(e));
        el.classList.toggle("ev-unmatched", !match);
      }
    });
  }

  // ---------- Sidebar Navigation ----------
  function renderSidebar() {
    const tree = $("#nav-tree");
    tree.innerHTML = "";
    (DATA.parts || []).forEach((part) => {
      const wrap = document.createElement("div");
      wrap.className = "nav-part";
      const header = document.createElement("div");
      header.className = "nav-part-title";
      header.innerHTML = `<span>${escapeHtml(part.title)}</span><span>▾</span>`;
      const list = document.createElement("div");
      list.className = "nav-ch-list";
      header.addEventListener("click", () => {
        list.classList.toggle("hidden");
      });
      (part.chapters || []).forEach((cid) => {
        const ch = chapterMap.get(cid);
        if (!ch) return;
        const item = document.createElement("div");
        item.className = "nav-ch-item" + (activeView.type === "chapter" && activeView.id === cid ? " active" : "");
        item.dataset.cid = cid;
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.className = "read-chk";
        chk.checked = readSet.has(cid);
        chk.title = "标记已读";
        chk.addEventListener("click", (e) => {
          e.stopPropagation();
          setChapterRead(cid, chk.checked);
        });
        const lbl = document.createElement("span");
        lbl.className = "ch-lbl";
        lbl.textContent = ch.label;
        lbl.title = ch.title;
        const ln = document.createElement("span");
        ln.className = "ch-lines";
        ln.textContent = `${ch.lines}L`;
        item.append(chk, lbl, ln);
        item.addEventListener("click", () => navigateToChapter(cid));
        list.appendChild(item);
      });
      wrap.append(header, list);
      tree.appendChild(wrap);
    });
    updateProgress();
  }

  function updateProgress() {
    const total = chapters.length || 15;
    const validRead = Array.from(readSet).filter((id) => chapterMap.has(id)).length;
    const pill = $("#reading-progress");
    if (pill) pill.textContent = `${validRead} / ${total}`;
  }

  function updateActiveNav() {
    $$(".nav-ch-item").forEach((el) => {
      el.classList.toggle("active", activeView.type === "chapter" && el.dataset.cid === activeView.id);
    });
    $$(".nav-lab-btn").forEach((el) => {
      el.classList.toggle("active", activeView.type === "lab" && el.dataset.lab === activeView.id);
    });
  }

  // ---------- Right-Rail System Positioning Radar ----------
  function renderSystemMinimap(ch) {
    const box = $("#system-minimap-box");
    const host = $("#system-minimap");
    const toggleBtn = $("#btn-minimap-toggle");
    if (!box || !host) return;
    if (toggleBtn) toggleBtn.textContent = minimapCollapsed ? "▸" : "▾";
    host.classList.toggle("hidden", minimapCollapsed);
    const meta = ch.systemMeta || {};
    const layers = DATA.systemLayers || [];
    const shortId = (cid) => {
      const c = chapterMap.get(cid);
      return c ? c.label.split(" ")[0] : cid.split("_")[0];
    };
    const up = (meta.upstream || [])
      .map((cid) => `<button type="button" class="mm-chip" data-mm-go="${escapeHtml(cid)}" title="${escapeHtml(chapterMap.get(cid)?.label || cid)}">↑ ${escapeHtml(shortId(cid))}</button>`)
      .join("");
    const down = (meta.downstream || [])
      .map((cid) => `<button type="button" class="mm-chip" data-mm-go="${escapeHtml(cid)}" title="${escapeHtml(chapterMap.get(cid)?.label || cid)}">↓ ${escapeHtml(shortId(cid))}</button>`)
      .join("");
    const chains = (meta.causalChains || [])
      .map((id) => `<button type="button" class="mm-chip chain" data-mm-chain="${escapeHtml(id)}" title="在沙盘实验室查看 ${escapeHtml(id)}">${escapeHtml(id)}</button>`)
      .join("");
    const traceSteps = meta.traceSteps || [];

    host.innerHTML = `
      <div class="mm-layers">
        ${layers
          .map(
            (l) =>
              `<div class="mm-layer${l.id === meta.layerId ? " active" : ""}" title="${escapeHtml(l.title)}"><span class="mm-layer-name"><span class="mm-dot" style="background:${escapeHtml(l.color)}"></span>${escapeHtml(l.short)}</span><span>${l.id === meta.layerId ? "●" : ""}</span></div>`
          )
          .join("")}
      </div>
      ${up || down ? `<div class="mm-sub-label">上下游穿梭</div><div class="mm-chip-row">${up}${down}</div>` : ""}
      ${chains ? `<div class="mm-sub-label">关联因果链</div><div class="mm-chip-row">${chains}</div>` : ""}
      ${traceSteps.length ? `<button type="button" class="mm-trace-btn" data-mm-trace="${escapeHtml(traceSteps[0])}">▸ 在 Lab 5 追踪 (${escapeHtml(traceSteps.slice(0, 3).join(","))}${traceSteps.length > 3 ? "…" : ""})</button>` : ""}
    `;
    host.querySelectorAll("[data-mm-go]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToChapter(btn.dataset.mmGo))
    );
    host.querySelectorAll("[data-mm-chain]").forEach((btn) =>
      btn.addEventListener("click", () => {
        pendingChainId = btn.dataset.mmChain;
        openLab("sandbox");
      })
    );
    host.querySelector("[data-mm-trace]")?.addEventListener("click", (e) => {
      openLab("tracer", true, { initialStepId: e.currentTarget.dataset.mmTrace });
    });
  }

  // ---------- Inline Glossary Hover & Click Popover ----------
  function hideGlossaryPopover() {
    clearTimeout(glossaryHoverTimer);
    clearTimeout(glossaryHideTimer);
    $("#glossary-popover")?.classList.add("hidden");
  }

  function scheduleHideGlossaryPopover() {
    clearTimeout(glossaryHideTimer);
    glossaryHideTimer = setTimeout(() => {
      $("#glossary-popover")?.classList.add("hidden");
    }, 220);
  }

  function decorateGlossaryTerms(container) {
    if (!glossaryMap.size) return;
    container.querySelectorAll("code").forEach((codeEl) => {
      if (codeEl.closest("pre, .katex, .mermaid-card, .arch-diagram-slot, .widget-card, a, h1, h2, h3, h4, .ev-badge")) {
        return;
      }
      const raw = codeEl.textContent.trim();
      if (!raw || raw.length > 56) return;
      const entry = glossaryMap.get(raw.toLowerCase());
      if (entry) {
        codeEl.classList.add("glossary-term");
        codeEl.dataset.gkey = entry.key;
        codeEl.title = `悬浮或点击查看「${entry.term}」系统定义`;
      }
    });
  }

  function showGlossaryPopover(targetEl, g) {
    const pop = $("#glossary-popover");
    if (!pop || !g) return;
    clearTimeout(glossaryHideTimer);
    const chLinks = (g.chapters || [])
      .slice(0, 5)
      .map((cid) => {
        const c = chapterMap.get(cid);
        const lbl = c ? c.label.split(" ")[0] : cid.split("_")[0];
        return `<button type="button" class="gp-link-btn" data-gp-go="${escapeHtml(cid)}">${escapeHtml(lbl)}</button>`;
      })
      .join("");
    pop.innerHTML = `
      <div class="gp-head">
        <span class="gp-term">${escapeHtml(g.term)}</span>
        <span class="gp-cat">${escapeHtml(g.category || "术语")}</span>
      </div>
      ${g.fullName ? `<div class="gp-full">${escapeHtml(g.fullName)}</div>` : ""}
      <div class="gp-def">${escapeHtml(g.definition || "")}</div>
      ${g.formula ? `<div class="gp-formula">${escapeHtml(g.formula)}</div>` : ""}
      <div class="gp-links">
        ${chLinks}
        ${g.framework ? `<span class="meta-pill" style="margin-left:auto">${escapeHtml(g.framework)}</span>` : ""}
      </div>
    `;
    pop.classList.remove("hidden");
    const rect = targetEl.getBoundingClientRect();
    const popW = Math.min(370, window.innerWidth * 0.92);
    const popH = pop.offsetHeight || 170;
    const left = Math.min(window.innerWidth - popW - 12, Math.max(12, rect.left));
    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popH - 8);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    pop.querySelectorAll("[data-gp-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        hideGlossaryPopover();
        navigateToChapter(btn.dataset.gpGo);
      });
    });
  }

  // ---------- Chapter Navigation ----------
  async function navigateToChapter(cid, pushHash = true, sectionId = null, preserveScroll = null) {
    const ch = chapterMap.get(cid);
    if (!ch) {
      renderEmptyState();
      return;
    }
    leaveCurrentView();
    activeView = { type: "chapter", id: cid };
    document.title = `${ch.label} · ${BASE_TITLE}`;
    closeMobileSidebar();
    document.body.classList.remove("lab-mode");
    $("#workspace")?.classList.remove("lab-mode", "layer-lab");

    if (pushHash) {
      const nextHash = `ch:${encodeURIComponent(cid)}${sectionId ? `@${sectionId}` : ""}`;
      if (location.hash.slice(1) !== nextHash) {
        if (history.pushState) history.pushState(null, "", `#${nextHash}`);
        else location.hash = nextHash;
      }
    }
    updateActiveNav();
    $("#lab-view").classList.add("hidden");
    const cv = $("#chapter-view");
    cv.classList.remove("hidden", "view-enter");
    void cv.offsetWidth;
    cv.classList.add("view-enter");
    $("#right-rail").style.visibility = "visible";
    renderSystemMinimap(ch);

    const isRead = readSet.has(cid);
    const ghChapterUrl = `${REPO_URL}/blob/main/textbook/${encodeURIComponent(ch.filename)}`;
    $("#chapter-meta").innerHTML = `
      <span class="meta-part">${escapeHtml(DATA.version)} · ${escapeHtml(ch.partTitle)}</span>
      <button type="button" id="btn-sources" class="mark-read-btn" aria-haspopup="dialog">论文与源码 ↗</button>
      <span class="meta-actions">
        <a class="meta-gh-link" href="${escapeHtml(ghChapterUrl)}" target="_blank" rel="noopener noreferrer">章节原文 ↗</a>
        <button type="button" id="btn-mark-read" class="mark-read-btn${isRead ? " is-read" : ""}">${isRead ? "已读 ✓" : "标记本章已读"}</button>
      </span>
    `;
    $("#btn-sources").onclick = () => openSources(ch);
    $("#markdown-body").onclick = (event) => {
      const badge = event.target.closest(".ev-tag");
      if (badge) openSources(ch, badge);
    };
    $("#btn-mark-read")?.addEventListener("click", () => {
      setChapterRead(cid, !readSet.has(cid));
    });

    renderSeq++;
    const { html, mermaidSources } = protectMathAndRenderMarkdown(ch.markdown || "");
    const body = $("#markdown-body");
    body.innerHTML = html;
    $("#main-pane").scrollTop = preserveScroll !== null ? preserveScroll : 0;

    const idx = chapters.findIndex((c) => c.id === cid);
    const prev = idx > 0 ? chapters[idx - 1] : null;
    const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;
    $("#chapter-pager").innerHTML = `
      ${prev ? `<button class="pager-btn" data-go="${escapeHtml(prev.id)}"><div class="pager-dir">← 上一章</div><div class="pager-name">${escapeHtml(prev.label)}</div></button>` : `<div style="flex:1"></div>`}
      ${next ? `<button class="pager-btn next" data-go="${escapeHtml(next.id)}"><div class="pager-dir">下一章 →</div><div class="pager-name">${escapeHtml(next.label)}</div></button>` : `<div style="flex:1"></div>`}
    `;
    $$("#chapter-pager [data-go]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToChapter(btn.dataset.go))
    );

    await enhanceRenderedChapter(body, mermaidSources, ch);

    if (preserveScroll !== null) {
      $("#main-pane").scrollTop = preserveScroll;
    } else if (sectionId) {
      const targetEl = document.getElementById(sectionId);
      const pane = $("#main-pane");
      if (targetEl && pane) {
        const scrollToTarget = () => {
          const paneTop = pane.getBoundingClientRect().top;
          const elTop = targetEl.getBoundingClientRect().top;
          const nextTop = Math.max(0, pane.scrollTop + (elTop - paneTop) - 18);
          pane.scrollTo({ top: nextTop, behavior: "auto" });
        };
        scrollToTarget();
        requestAnimationFrame(scrollToTarget);
        targetEl.classList.remove("sec-flash");
        void targetEl.offsetWidth;
        targetEl.classList.add("sec-flash");
      }
    }
    updateScrollState();
  }

  function renderEmptyState() {
    $("#workspace")?.classList.remove("lab-mode", "layer-lab");
    $("#lab-view").classList.add("hidden");
    $("#chapter-view").classList.remove("hidden");
    $("#chapter-meta").innerHTML = `<span class="meta-part">${escapeHtml(DATA.version)} · 全模态推理系统架构与源码导读</span><span class="meta-pill">等待章节构建</span>`;
    $("#markdown-body").innerHTML = `
      <h1>全模态推理系统架构与源码导读 · vLLM-Omni × SGLang-Omni</h1>
      <p>当前尚未检测到已编译的教材章节。请在完成 <code>textbook/*.md</code> 撰写后运行 <code>python3 scripts/build_site.py</code>，或点击左侧栏体验 6 大交互式全模态工程实验室。</p>
    `;
    $("#chapter-pager").innerHTML = "";
  }

  // ---------- Lab Routing (delegated to window.OMNI_LABS) ----------
  function openLab(labId, pushHash = true, extraOpts = {}) {
    leaveCurrentView();
    activeView = { type: "lab", id: labId };
    document.title = `${LAB_TITLES[labId] || labId} · ${BASE_TITLE}`;
    closeMobileSidebar();
    document.body.classList.add("lab-mode");
    const ws = $("#workspace");
    ws?.classList.add("lab-mode");
    ws?.classList.toggle("layer-lab", labId === "topology");

    if (pushHash) {
      const nextHash = `lab:${labId}`;
      if (location.hash.slice(1) !== nextHash) {
        if (history.pushState) history.pushState(null, "", `#${nextHash}`);
        else location.hash = nextHash;
      }
    }
    updateActiveNav();
    $("#chapter-view").classList.add("hidden");
    const lv = $("#lab-view");
    lv.classList.remove("hidden", "view-enter");
    lv.innerHTML = "";
    void lv.offsetWidth;
    lv.classList.add("view-enter");
    $("#right-rail").style.visibility = "hidden";
    $("#main-pane").scrollTop = 0;

    const focusedChain = extraOpts.focusedChainId || pendingChainId || null;
    pendingChainId = null;

    if (window.OMNI_LABS && typeof window.OMNI_LABS.render === "function") {
      try {
        const cleanup = window.OMNI_LABS.render(labId, lv, DATA, {
          openChapter: (cid, secId = null) => navigateToChapter(cid, true, secId),
          openLightbox,
          showToast,
          escapeHtml,
          initialStepId: extraOpts.initialStepId || null,
          focusedChainId: focusedChain,
        });
        if (typeof cleanup === "function") disposeActiveLab = cleanup;
      } catch (err) {
        console.error("OMNI_LABS.render failed:", err);
        lv.innerHTML = `<div class="lab-card"><h3 style="margin-top:0;color:var(--danger)">实验室渲染异常</h3><pre style="white-space:pre-wrap;font-size:12px">${escapeHtml(String(err))}</pre></div>`;
      }
    } else {
      lv.innerHTML = `<div class="lab-card"><h3 style="margin-top:0">${escapeHtml(LAB_TITLES[labId] || labId)}</h3><p style="color:var(--text-muted)">未检测到 <code>docs/labs.js</code>（<code>window.OMNI_LABS</code>）。请确认所有交互模块已就绪后刷新页面。</p></div>`;
    }
    updateScrollState();
  }

  // ---------- Lightbox (Zoom / Pan / Pinch / Export SVG) ----------
  const LB_MIN_SCALE = 0.1;
  const LB_MAX_SCALE = 6;

  function openLightbox(svgText, title) {
    $("#lightbox-title").textContent = title || "架构图查看器";
    const stage = $("#lightbox-stage");
    stage.innerHTML = svgText;
    const svg = stage.querySelector("svg");
    const vb = svg?.viewBox?.baseVal;
    const w = vb?.width || Number(svg?.getAttribute("width")) || 960;
    const h = vb?.height || Number(svg?.getAttribute("height")) || 560;
    lbState = { scale: 1, tx: 0, ty: 0, w, h, svgText };
    if (svg) {
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.style.maxWidth = "none";
      svg.style.maxHeight = "none";
      svg.style.width = `${lbState.w}px`;
      svg.style.height = `${lbState.h}px`;
    }
    $("#lightbox-modal").classList.remove("hidden");
    fitLightbox();
  }

  function fitLightbox() {
    const canvas = $("#lightbox-canvas");
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const pad = 24;
    const fitAll = Math.min((cw - pad * 2) / lbState.w, (ch - pad * 2) / lbState.h);
    const fitWidth = Math.min(1.5, (cw - pad * 2) / lbState.w);
    const s = fitAll >= 0.6 ? Math.min(1.5, fitAll) : fitWidth;
    lbState.scale = Math.max(LB_MIN_SCALE, s);
    lbState.tx = (cw - lbState.w * lbState.scale) / 2;
    const contentH = lbState.h * lbState.scale;
    lbState.ty = contentH <= ch - pad * 2 ? (ch - contentH) / 2 : pad;
    updateLbTransform();
  }

  function updateLbTransform() {
    $("#lightbox-stage").style.transform = `translate(${lbState.tx}px, ${lbState.ty}px) scale(${lbState.scale})`;
  }

  function zoomLightboxAt(factor, cx, cy) {
    const next = Math.max(LB_MIN_SCALE, Math.min(LB_MAX_SCALE, lbState.scale * factor));
    const k = next / lbState.scale;
    lbState.tx = cx - (cx - lbState.tx) * k;
    lbState.ty = cy - (cy - lbState.ty) * k;
    lbState.scale = next;
    updateLbTransform();
  }

  function zoomLightboxCenter(factor) {
    const canvas = $("#lightbox-canvas");
    zoomLightboxAt(factor, canvas.clientWidth / 2, canvas.clientHeight / 2);
  }

  function exportLightboxSvg() {
    const svg = $("#lightbox-stage svg");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(Math.ceil(lbState.w)));
    clone.setAttribute("height", String(Math.ceil(lbState.h)));
    clone.style.width = "";
    clone.style.height = "";
    clone.style.backgroundColor = getComputedStyle($("#lightbox-canvas")).backgroundColor;
    const theme = getComputedStyle(svg);
    const variables = new Set(Array.from(svg.outerHTML.matchAll(/var\((--[\w-]+)/g), (m) => m[1]));
    for (const name of variables) {
      const value = theme.getPropertyValue(name);
      if (value) clone.style.setProperty(name, value);
    }
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "omni-serving-diagram.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function wireLightbox() {
    const canvas = $("#lightbox-canvas");
    const close = () => $("#lightbox-modal").classList.add("hidden");
    $("#lb-close").addEventListener("click", close);
    $("#lightbox-backdrop").addEventListener("click", close);
    $("#lb-zoom-in").addEventListener("click", () => zoomLightboxCenter(1.25));
    $("#lb-zoom-out").addEventListener("click", () => zoomLightboxCenter(1 / 1.25));
    $("#lb-reset").addEventListener("click", fitLightbox);
    $("#lb-export").addEventListener("click", exportLightboxSvg);

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        zoomLightboxAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false }
    );

    const pointers = new Map();
    let pinchDist = 0;
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 1) {
        lbState.tx += cur.x - prev.x;
        lbState.ty += cur.y - prev.y;
        updateLbTransform();
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const r = canvas.getBoundingClientRect();
        if (pinchDist > 0) zoomLightboxAt(dist / pinchDist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        pinchDist = dist;
      }
    });
    const release = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
  }

  // ---------- Full-Text Section-Level Search (Chapters + Headings + Configs + Glossary) ----------
  function buildFullSectionIndex() {
    if (sectionIndexCache) return sectionIndexCache;
    const entries = [];
    chapters.forEach((ch) => {
      const lines = (ch.markdown || "").split("\n");
      let inFence = false;
      let secIdx = -1;
      let cur = {
        chId: ch.id,
        chLabel: ch.label,
        chTitle: ch.title,
        partTitle: ch.partTitle,
        secId: null,
        heading: ch.title,
        buf: [],
      };
      const flush = () => {
        const text = cur.buf.join(" ").replace(/\s+/g, " ").trim();
        entries.push({
          chId: cur.chId,
          chLabel: cur.chLabel,
          chTitle: cur.chTitle,
          partTitle: cur.partTitle,
          secId: cur.secId,
          heading: cur.heading,
          text,
          lower: `${cur.chLabel} ${cur.chTitle} ${cur.heading} ${text}`.toLowerCase(),
        });
      };
      for (const raw of lines) {
        const s = raw.trim();
        if (s.startsWith("```")) {
          inFence = !inFence;
          continue;
        }
        if (!inFence) {
          const hm = raw.match(/^(#{2,4})\s+(.+?)\s*$/);
          if (hm) {
            flush();
            secIdx++;
            const cleanHeading = hm[2].replace(/`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
            cur = {
              chId: ch.id,
              chLabel: ch.label,
              chTitle: ch.title,
              partTitle: ch.partTitle,
              secId: `sec-${secIdx}`,
              heading: cleanHeading,
              buf: [],
            };
            continue;
          }
        }
        cur.buf.push(s.replace(/[#>*]/g, " "));
      }
      flush();
    });
    sectionIndexCache = entries;
    return entries;
  }

  function highlightMatches(text, tokens) {
    let html = escapeHtml(text);
    const uniq = Array.from(new Set(tokens.filter(Boolean))).sort((a, b) => b.length - a.length);
    for (const tok of uniq) {
      const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      try {
        html = html.replace(new RegExp(`(${esc})`, "ig"), "<mark>$1</mark>");
      } catch (_) {}
    }
    return html;
  }

  function openSearch() {
    $("#search-modal").classList.remove("hidden");
    const inp = $("#search-input");
    inp.focus();
    inp.select();
    runSearch(inp.value);
  }
  function closeSearch() {
    $("#search-modal").classList.add("hidden");
  }

  function runSearch(query) {
    const q = query.trim().toLowerCase();
    const res = $("#search-results");
    const cfgItems = DATA.configItems || [];
    const glossItems = DATA.glossary || [];

    if (!q) {
      const secs = buildFullSectionIndex();
      $("#search-stats").textContent = `全量小节检索：${chapters.length} 章 · ${secs.length} 个小节 · ${cfgItems.length} 项配置/连接器 · ${glossItems.length} 条术语`;
      res.innerHTML = `
        <div class="search-hit" data-lab-go="topology"><div class="search-hit-title">Lab 1 · 全模态 SPG 拓扑解剖器</div><div class="search-hit-sub">对比 5 大代表模型在 vLLM-Omni 与 SGLang-Omni 下的 Stage 放置与通信层</div></div>
        <div class="search-hit" data-lab-go="mixfusion"><div class="search-hit-title">Lab 4 · MixFusion 切块与序列并行实验室</div><div class="search-hit-sub">实测混合分辨率 GCD 零填充切块、1328² 门控拒绝与 CUDA vs Ascend SP 重叠</div></div>
        <div class="search-hit" data-lab-go="tracer"><div class="search-hit-title">Lab 5 · 双框架分路径追踪器</div><div class="search-hit-sub">语音生成、混合分辨率、原生 KV、序列并行与全双工分路径追踪</div></div>
        <div class="search-hit" data-lab-go="sandbox"><div class="search-hit-title">Lab 6 · 配置速查与反事实沙盘</div><div class="search-hit-sub">浏览全部 ${cfgItems.length} 项真实配置/连接器与 10 组反事实定量推演实验</div></div>
      `;
      res.querySelectorAll("[data-lab-go]").forEach((el) =>
        el.addEventListener("click", () => {
          closeSearch();
          openLab(el.dataset.labGo);
        })
      );
      return;
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const hits = [];

    // 1. Config items & connectors
    cfgItems.forEach((cfg) => {
      const hay = `${cfg.name} ${cfg.framework || ""} ${cfg.category || ""} ${cfg.description || ""} ${cfg.default || ""}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        hits.push({
          kind: "config",
          score: cfg.name.toLowerCase() === q ? 32 : 24,
          title: `配置 · ${cfg.name}`,
          sub: `${cfg.framework || "Omni"} · ${cfg.category || "Config"} · 默认 ${cfg.default ?? "—"}`,
          snip: cfg.description || "",
          ch: (cfg.chapters || [])[0] || null,
          lab: "sandbox",
        });
      }
    });

    // 2. Glossary terms
    glossItems.forEach((g) => {
      const hay = `${g.term} ${(g.aliases || []).join(" ")} ${g.fullName || ""} ${g.definition || ""} ${g.category || ""}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        hits.push({
          kind: "glossary",
          score: g.term.toLowerCase() === q ? 30 : 20,
          title: `术语 · ${g.term}`,
          sub: `${g.category || "术语"}${g.fullName ? " · " + g.fullName : ""}`,
          snip: g.definition || "",
          ch: (g.chapters || [])[0] || null,
        });
      }
    });

    // 3. Causal chains
    (DATA.causalChains || []).forEach((c) => {
      const hay = `${c.id} ${c.title} ${c.topConstraint || ""} ${c.mechanism || ""} ${c.rippleFailure || ""}`.toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        hits.push({
          kind: "chain",
          score: 22,
          title: `因果链 ${c.id} · ${c.title}`,
          sub: c.topConstraint || "全栈因果传导链",
          snip: c.rippleFailure || c.mechanism || "",
          ch: (c.chapters || [])[0] || "00B_全栈因果地图与单请求解剖标本",
        });
      }
    });

    // 4. Full-text section index (100% body coverage, zero truncation)
    const secEntries = buildFullSectionIndex();
    secEntries.forEach((sec) => {
      if (!tokens.every((t) => sec.lower.includes(t))) return;
      const hLow = sec.heading.toLowerCase();
      const tLow = sec.text.toLowerCase();
      let score = 5;
      if (hLow.includes(q)) score += 12;
      else if (tokens.every((t) => hLow.includes(t))) score += 8;
      if (sec.chTitle.toLowerCase().includes(q)) score += 4;
      const firstPos = tLow.indexOf(tokens[0]);
      const snip =
        firstPos >= 0
          ? (firstPos > 45 ? "…" : "") +
            sec.text.slice(Math.max(0, firstPos - 45), firstPos + 130) +
            (firstPos + 130 < sec.text.length ? "…" : "")
          : sec.heading;
      hits.push({
        kind: "sec",
        score,
        title: `${sec.chLabel} · ${sec.heading}`,
        sub: sec.partTitle,
        snip,
        ch: sec.chId,
        secId: sec.secId,
      });
    });

    hits.sort((a, b) => b.score - a.score);
    const shown = hits.slice(0, 42);
    $("#search-stats").textContent = `全量检索：找到 ${hits.length} 条匹配（显示前 ${shown.length} 条）`;
    res.innerHTML =
      shown
        .map(
          (h, i) => `
      <div class="search-hit" data-idx="${i}">
        <div class="search-hit-title">${highlightMatches(h.title, tokens)}</div>
        <div class="search-hit-sub">${escapeHtml(h.sub)}</div>
        <div class="search-hit-snip">${highlightMatches(h.snip || "", tokens)}</div>
      </div>
    `
        )
        .join("") || `<div style="padding:18px;color:var(--text-muted)">未找到匹配结果</div>`;

    res.querySelectorAll(".search-hit").forEach((el) => {
      el.addEventListener("click", () => {
        const h = shown[Number(el.dataset.idx)];
        closeSearch();
        if (h.ch && chapterMap.has(h.ch)) navigateToChapter(h.ch, true, h.secId || null);
        else if (h.lab) openLab(h.lab);
      });
    });
  }

  // ---------- Hash Routing ----------
  function handleRouteFromHash() {
    const h = location.hash.slice(1);
    if (h.startsWith("lab:")) {
      const labId = h.slice(4);
      openLab(LAB_TITLES[labId] ? labId : "topology", false);
    } else if (h.startsWith("ch:")) {
      const raw = h.slice(3);
      const atIdx = raw.indexOf("@");
      let cid = atIdx >= 0 ? raw.slice(0, atIdx) : raw;
      try {
        cid = decodeURIComponent(cid);
      } catch (_) {}
      const secId = atIdx >= 0 ? raw.slice(atIdx + 1) : null;
      if (chapterMap.has(cid)) navigateToChapter(cid, false, secId);
      else if (chapters[0]) navigateToChapter(chapters[0].id, false);
      else renderEmptyState();
    } else if (chapters[0]) {
      navigateToChapter(chapters[0].id, false);
    } else {
      renderEmptyState();
    }
  }

  // ---------- Init ----------
  function init() {
    $("#source-dialog").addEventListener("click", (e) => {
      if (e.target === e.currentTarget) e.currentTarget.close();
    });
    const savedTheme = localStorage.getItem(STORAGE_THEME);
    applyTheme(savedTheme === "dark" ? "dark" : "light", false);
    renderSidebar();
    wireLightbox();

    $("#btn-theme-toggle").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next, true);
      if (activeView.type === "chapter" && activeView.id) {
        const savedScroll = $("#main-pane")?.scrollTop ?? 0;
        navigateToChapter(activeView.id, false, null, savedScroll);
      }
    });

    $("#btn-sidebar-toggle").addEventListener("click", toggleSidebar);
    $("#btn-minimap-toggle")?.addEventListener("click", () => {
      minimapCollapsed = !minimapCollapsed;
      try {
        localStorage.setItem(STORAGE_MINIMAP, minimapCollapsed ? "1" : "0");
      } catch (_) {}
      if (activeView.type === "chapter" && activeView.id) {
        const ch = chapterMap.get(activeView.id);
        if (ch) renderSystemMinimap(ch);
      }
    });

    // Glossary click + hover popover
    const mdBody = $("#markdown-body");
    mdBody?.addEventListener("click", (e) => {
      const termEl = e.target.closest?.(".glossary-term");
      if (!termEl) return;
      e.stopPropagation();
      const g = glossaryMap.get(termEl.dataset.gkey);
      if (g) showGlossaryPopover(termEl, g);
    });
    mdBody?.addEventListener("mouseover", (e) => {
      const termEl = e.target.closest?.(".glossary-term");
      if (!termEl) return;
      clearTimeout(glossaryHoverTimer);
      clearTimeout(glossaryHideTimer);
      glossaryHoverTimer = setTimeout(() => {
        const g = glossaryMap.get(termEl.dataset.gkey);
        if (g) showGlossaryPopover(termEl, g);
      }, 220);
    });
    mdBody?.addEventListener("mouseout", (e) => {
      const termEl = e.target.closest?.(".glossary-term");
      if (!termEl) return;
      clearTimeout(glossaryHoverTimer);
      scheduleHideGlossaryPopover();
    });
    const glossPop = $("#glossary-popover");
    glossPop?.addEventListener("mouseenter", () => clearTimeout(glossaryHideTimer));
    glossPop?.addEventListener("mouseleave", scheduleHideGlossaryPopover);

    document.addEventListener("click", (e) => {
      if (!e.target.closest?.("#glossary-popover") && !e.target.closest?.(".glossary-term")) {
        hideGlossaryPopover();
      }
    });

    $("#sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);
    $("#btn-back-top")?.addEventListener("click", () => {
      $("#main-pane")?.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("#main-pane")?.addEventListener(
      "scroll",
      () => {
        hideGlossaryPopover();
        if (scrollRafPending) return;
        scrollRafPending = true;
        requestAnimationFrame(() => {
          scrollRafPending = false;
          updateScrollState();
        });
      },
      { passive: true }
    );
    $("#brand-home").addEventListener("click", () => {
      if (chapters[0]) navigateToChapter(chapters[0].id);
    });
    $$(".nav-lab-btn").forEach((b) => b.addEventListener("click", () => openLab(b.dataset.lab)));

    // Evidence chips
    $$(".ev-chip").forEach((c) => {
      c.addEventListener("click", () => {
        const k = c.dataset.ev;
        if (activeEv.has(k)) activeEv.delete(k);
        else activeEv.add(k);
        c.classList.toggle("active", activeEv.has(k));
        applyEvidenceFilter();
      });
    });
    $("#chk-focus-evidence").addEventListener("change", (e) => {
      dimUnmatchedEv = e.target.checked;
      applyEvidenceFilter();
    });

    // Search
    $("#btn-search-open").addEventListener("click", openSearch);
    $("#btn-search-close").addEventListener("click", closeSearch);
    $("#search-backdrop").addEventListener("click", closeSearch);
    $("#search-input").addEventListener("input", (e) => runSearch(e.target.value));

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if ($("#source-dialog").open) return;
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      const inInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(document.activeElement?.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      } else if (e.key === "Escape") {
        closeSearch();
        hideGlossaryPopover();
        $("#lightbox-modal").classList.add("hidden");
        closeMobileSidebar();
      } else if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/") {
        e.preventDefault();
        openSearch();
      } else if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "[") {
        e.preventDefault();
        toggleSidebar();
      } else if (!inInput && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && activeView.type === "chapter") {
        const idx = chapters.findIndex((c) => c.id === activeView.id);
        const target = e.key === "ArrowLeft" ? chapters[idx - 1] : chapters[idx + 1];
        if (target) {
          e.preventDefault();
          navigateToChapter(target.id);
        }
      }
    });

    window.addEventListener("hashchange", handleRouteFromHash);
    let refitTimer = null;
    window.addEventListener("resize", () => {
      if (!isMobileViewport()) closeMobileSidebar();
      clearTimeout(refitTimer);
      refitTimer = setTimeout(refitAllMermaid, 150);
    });

    handleRouteFromHash();
  }

  init();
})();

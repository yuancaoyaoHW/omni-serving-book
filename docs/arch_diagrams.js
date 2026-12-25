/* Omni-Serving Interactive Architecture Storyboards (v2.0 · DeepSeek Ch 02 guideFigure Aesthetic)
 * 100% offline, zero external deps, pure CSS-variable Light-First / Dark theming.
 * Exposes window.OMNI_ARCH_DIAGRAMS = { ids, has, meta, mount, mountAll }.
 */
(function () {
  "use strict";

  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // =========================================================================
  // Scoped Editorial Light-First Styles (mirrors DeepSeek Ch 02 .chapter-guide)
  // =========================================================================
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("omni-arch-style")) return;
    const style = document.createElement("style");
    style.id = "omni-arch-style";
    style.textContent = `
      .omni-arch-card.chapter-guide {
        margin: 0;
        border: 1px solid var(--border, #d6dee7);
        border-left: 1px solid var(--border, #d6dee7);
        border-radius: 12px;
        background: var(--bg-panel, #ffffff);
        box-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
        overflow: hidden;
        container-type: inline-size;
      }
      .omni-arch-card.chapter-guide .arch-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding: 10px 14px;
        background: var(--bg-elev, #ffffff);
        border-bottom: 1px solid var(--border-soft, #e6ecf2);
      }
      .omni-arch-card.chapter-guide .arch-card-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--text, #1b2430);
        line-height: 1.4;
      }
      .omni-arch-card.chapter-guide .arch-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      .omni-arch-card.chapter-guide .arch-zoom-btn {
        border: 1px solid var(--border, #d6dee7);
        background: var(--bg, #f6f8fa);
        color: var(--text-muted, #526071);
        border-radius: 6px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.45;
        cursor: pointer;
        white-space: nowrap;
        transition: border-color 140ms ease-out, color 140ms ease-out, background 140ms ease-out;
      }
      .omni-arch-card.chapter-guide .arch-zoom-btn:hover {
        border-color: var(--accent, #1456c8);
        color: var(--accent, #1456c8);
        background: var(--bg-hover, #edf2f7);
      }
      .omni-arch-card.chapter-guide .arch-svg-host {
        padding: 12px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        background: var(--bg-panel, #ffffff);
      }
      .omni-arch-card.chapter-guide .arch-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .omni-arch-card.chapter-guide .arch-tab {
        border: 1px solid var(--border, #d6dee7);
        background: var(--bg, #f6f8fa);
        color: var(--text-muted, #526071);
        border-radius: 7px;
        padding: 6px 12px;
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.35;
        cursor: pointer;
        max-width: 100%;
        text-align: left;
        transition: border-color 140ms ease-out, background 140ms ease-out, color 140ms ease-out;
      }
      .omni-arch-card.chapter-guide .arch-tab:hover {
        color: var(--text, #1b2430);
        border-color: var(--accent, #1456c8);
      }
      .omni-arch-card.chapter-guide .arch-tab.active {
        background: var(--accent-bg, rgba(20, 86, 200, 0.08));
        color: var(--accent, #1456c8);
        border-color: var(--accent, #1456c8);
      }
      .omni-arch-card.chapter-guide .arch-canvas {
        width: 100%;
        min-width: 0;
        overflow: visible;
      }
      .omni-arch-card.chapter-guide svg.arch-svg {
        display: block;
        width: 100%;
        min-width: 0;
        max-width: 100%;
        height: auto;
      }
      .omni-arch-card.chapter-guide svg.arch-svg.guide-stacked {
        max-width: 460px;
        margin: 0 auto;
      }
      @keyframes omniGuideFadeIn {
        from { opacity: 0; transform: translateY(2px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .omni-arch-card.chapter-guide .arch-canvas.is-switching svg.arch-svg {
        animation: omniGuideFadeIn 160ms ease-out;
      }
      .omni-arch-card.chapter-guide .arch-takeaway {
        border: 0;
        border-left: 0;
        border-radius: 0;
        background: transparent;
        color: var(--text-muted, #526071);
        padding: 2px 3px 0;
        margin: 0;
        font-size: 13.5px;
        line-height: 1.65;
      }
      .omni-arch-card.chapter-guide .arch-takeaway b {
        color: var(--text, #1b2430);
        font-weight: 700;
      }
      .omni-arch-card.chapter-guide .arch-takeaway code {
        font-family: var(--font-mono, monospace);
        font-size: 12px;
        color: var(--text, #1b2430);
        background: var(--bg-code, #f2f5f9);
        padding: 1px 5px;
        border-radius: 4px;
      }
      @container (max-width: 520px) {
        .omni-arch-card.chapter-guide .arch-header { padding: 8px 10px; }
        .omni-arch-card.chapter-guide .arch-svg-host { padding: 10px 8px 12px; }
        .omni-arch-card.chapter-guide .arch-tab { padding: 5px 9px; font-size: 12px; }
        .omni-arch-card.chapter-guide .arch-takeaway { font-size: 13px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .omni-arch-card.chapter-guide .arch-canvas.is-switching svg.arch-svg {
          animation: none;
        }
        .omni-arch-card.chapter-guide .arch-tab,
        .omni-arch-card.chapter-guide .arch-zoom-btn {
          transition: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================================
  // Core SVG Primitives (strictly 3 calm semantic colors: ev-b, ev-a, ev-d)
  // =========================================================================
  function defsBlock(id) {
    const mk = (sfx, color) =>
      `<marker id="${id}-arr-${sfx}" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">` +
      `<path d="M 1 1.4 L 8.8 5 L 1 8.6 z" fill="${color}"/></marker>`;
    return `<defs>
      ${mk("n", "var(--text-muted)")}
      ${mk("a", "var(--ev-a)")}
      ${mk("b", "var(--ev-b)")}
      ${mk("d", "var(--ev-d)")}
    </defs>`;
  }

  function svgOpen(id, w, h, label, extraClass = "") {
    return `<svg class="arch-svg${extraClass ? " " + extraClass : ""}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
      ${defsBlock(id)}
      <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="var(--bg-code)" stroke="var(--border-soft)"/>`;
  }

  function box(x, y, w, h, opts = {}) {
    const {
      fill = "var(--bg-panel)",
      stroke = "var(--border)",
      sw = 1,
      rx = 6,
      dash = "",
      opacity = 1,
    } = opts;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}${opacity !== 1 ? ` opacity="${opacity}"` : ""}/>`;
  }

  function txt(x, y, text, opts = {}) {
    const {
      size = 14,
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
    const {
      stroke = "var(--border)",
      sw = 1,
      dash = "",
      arrow = "",
      opacity = 1,
    } = opts;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}${arrow ? ` marker-end="url(#${arrow})"` : ""}${opacity !== 1 ? ` opacity="${opacity}"` : ""}/>`;
  }

  function path(d, opts = {}) {
    const {
      stroke = "var(--text-muted)",
      fill = "none",
      sw = 1.7,
      dash = "",
      arrow = "",
      opacity = 1,
    } = opts;
    return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ""}${arrow ? ` marker-end="url(#${arrow})"` : ""}${opacity !== 1 ? ` opacity="${opacity}"` : ""}/>`;
  }

  // =========================================================================
  // DeepSeek Ch 02 Numbered Storyboard Engine (guideFigure)
  // Desktop: 800 px wide (left 0..410 captions, right 426..776 -> 350×88 art)
  // Stacked: 380 px wide (top captions, bottom 15..365 -> 350×88 art)
  // =========================================================================
  function guideFigure(id, stacked, label, rows) {
    const w = stacked ? 380 : 800;
    const step = stacked ? 197 : 118;
    const description = rows.map(([title, first, second]) => title + "。" + first + second).join(" ");
    let s = svgOpen(id, w, step * rows.length + 16, label + " " + description, stacked ? "guide-stacked" : "");
    const y0 = stacked ? 28 : 39;
    for (let i = 0; i < rows.length; i++) {
      const [heading, first, second, drawing] = rows[i];
      const y = 8 + step * i;
      if (i) s += line(18, y, w - 18, y, { stroke: "var(--border)", sw: 1 });
      s += `<g transform="translate(0 ${y})">`;
      s += `<circle cx="28" cy="${y0 - 6}" r="12" fill="var(--accent-bg)"/>`;
      s += txt(28, y0 - 1, String(i + 1), { size: 15, weight: 700, anchor: "middle", fill: "var(--accent)" });
      s += txt(51, y0, heading, { size: 16.5, weight: 700, fill: "var(--text)" });
      const x = stacked ? 18 : 51;
      s += txt(x, y0 + 27, first, { size: 14.5, fill: "var(--text-muted)" });
      s += txt(x, y0 + 50, second, { size: 14.5, fill: "var(--text-muted)" });
      s += `<g transform="translate(${stacked ? "15 95" : "426 15"})">${drawing}</g></g>`;
    }
    return s + "</svg>";
  }

  // Right-canvas (350 × 88) micro-diagram helpers
  const guideText = (x, y, label, color = "text", anchor = "middle", size = 13.5) =>
    txt(x, y, label, { size, weight: 600, anchor, fill: `var(--${color})` });

  const guideNote = (x, y, label, color = "text-muted", anchor = "middle", size = 13) =>
    txt(x, y, label, { size, weight: 500, anchor, fill: `var(--${color})` });

  function guideNode(x, y, w, label, color = "b", opts = {}) {
    const h = opts.h || 32;
    const size = opts.size || 13.5;
    const dash = opts.dash || "";
    const ink = color ? "ev-" + color : "text";
    return (
      box(x, y, w, h, {
        fill: color ? `var(--${ink}-bg)` : "var(--bg-panel)",
        stroke: color ? `var(--${ink})` : "var(--border)",
        rx: 6,
        sw: 1,
        dash,
      }) + guideText(x + w / 2, y + h / 2 + size * 0.36, label, ink, "middle", size)
    );
  }

  const guideArrow = (id, d, tone = "n") =>
    path(d, {
      stroke: tone === "n" ? "var(--text-muted)" : `var(--ev-${tone})`,
      sw: 1.7,
      arrow: `${id}-arr-${tone}`,
    });

  // Proportional bar row inside 350×88: left label (0..86), bar (92..242), right metric (end@350)
  function guideBarRow(y, label, frac, valueText, color = "b") {
    const barW = Math.max(8, Math.round(150 * Math.max(0, Math.min(1, frac))));
    const fill = color ? `var(--ev-${color})` : "var(--border)";
    const valInk = color ? `ev-${color}` : "text-muted";
    return (
      guideNote(0, y + 15, label, "text-muted", "start", 13) +
      box(92, y + 4, 150, 14, { fill: "var(--bg-panel)", stroke: "var(--border)", rx: 3, sw: 0.8 }) +
      box(92, y + 4, barW, 14, { fill, stroke: "none", rx: 3 }) +
      guideText(350, y + 15, valueText, valInk, "end", 13)
    );
  }

  // =========================================================================
  // 1. omni-landscape (Ch 00)
  // =========================================================================
  function renderOmniLandscape(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "why") {
      return guideFigure(id, stacked, "纯 LLM 引擎为何在全模态场景下失灵", [
        [
          "纯文本只需一套单一节拍",
          "传统 LLM 所有位置共用同一份 KV 缓存，",
          "统一自回归批调度就能把显卡跑满。",
          guideNode(0, 12, 92, "文本输入", "b") +
            arr("M 95 28 H 119") +
            guideNode(122, 12, 114, "单一 AR 循环", "") +
            arr("M 239 28 H 263") +
            guideNode(266, 12, 84, "文本输出", "a") +
            guideNote(175, 72, "步长一致 · 显存均匀 · 单一批策略"),
        ],
        [
          "全模态混跑三类异构任务",
          "大模型理解、高频声学解码、扩散去噪的",
          "步长和显存形态完全不同，没法一刀切。",
          guideNode(0, 12, 108, "理解 30B", "b") +
            guideNode(121, 12, 108, "高频声学", "d") +
            guideNode(242, 12, 108, "扩散 / 声码", "a") +
            guideNote(175, 72, "大算力长步 · 小核高频 · 跨阶段大张量"),
        ],
        [
          "强塞单循环会彼此卡死",
          "长理解拖慢短语音，全量同步制造气泡，",
          "系统必须拆成多阶段流式流水线。",
          guideNote(0, 16, "串行全量等待：互相拖慢", "ev-d", "start", 13) +
            box(0, 23, 186, 13, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
            box(190, 23, 160, 13, { fill: "var(--border)", stroke: "none", rx: 2 }) +
            guideNote(0, 60, "多阶段异步流式：边算边出声", "ev-a", "start", 13) +
            box(0, 67, 112, 13, { fill: "var(--ev-b)", stroke: "none", rx: 2 }) +
            box(116, 67, 112, 13, { fill: "var(--ev-a)", stroke: "none", rx: 2 }) +
            box(232, 67, 118, 13, { fill: "var(--ev-a)", stroke: "none", rx: 2 }),
        ],
      ]);
    }
    if (tab === "vllm") {
      return guideFigure(id, stacked, "vLLM-Omni 广度生态路线", [
        [
          "五层配置与事件驱动控制",
          "模型图与部署覆盖分离；事件驱动协调器",
          "统一路由，纯文本请求可直接绕过声学段。",
          guideNode(0, 4, 154, "模型图 + 部署覆盖", "b") +
            arr("M 157 20 H 184") +
            guideNode(187, 4, 163, "事件 Orchestrator", "d") +
            guideNode(0, 50, 154, "纯文本直出", "a") +
            guideNode(187, 50, 163, "全模态多阶段", "b") +
            arr("M 268 38 V 48"),
        ],
        [
          "四类专职引擎覆盖全工作负载",
          "同一框架内并行演进自回归、声码器、",
          "扩散步级混批和世界模型长会话引擎。",
          guideNode(0, 6, 168, "AR · MRv2 转正", "b") +
            guideNode(182, 6, 168, "Gen · 声码器", "") +
            guideNode(0, 50, 168, "Diffusion · Step CB", "a") +
            guideNode(182, 50, 168, "AR-Diffusion", "d"),
        ],
        [
          "七种连接器与跨范式 KV 直传",
          "单机共享内存、跨机 RDMA 全线覆盖，",
          "AR 分页块表可直接直落扩散 KV 池。",
          guideNode(0, 12, 96, "AR 块表", "b") +
            arr("M 99 28 H 118") +
            guideNode(121, 12, 114, "7 种连接器", "d") +
            arr("M 238 28 H 257") +
            guideNode(260, 12, 90, "DiT KV", "a") +
            guideNote(175, 72, "当前全线 D2H2D · 直连 D2D 在路线图"),
        ],
        [
          "五类硬件平台与 79 条模型线",
          "除 CUDA 外深度支持昇腾与 ROCm，",
          "并提供多卡序列并行及 VeRL 强化学习。",
          guideNode(0, 6, 168, "CUDA / ROCm", "b") +
            guideNode(182, 6, 168, "Ascend / MUSA / XPU", "d") +
            guideNode(0, 50, 350, "79 条模型线 · SP 4.54× · VeRL-Omni", "a"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "SGLang-Omni 极致单卡密度路线", [
      [
        "按物理特征推导 SPG 拓扑",
        "不把模型模块机械拆进程，而是依同步粒度",
        "和 GPU 忙碌率决定融合还是同卡多副本。",
        guideNode(0, 4, 152, "同步粒度 + 忙率", "d") +
          arr("M 155 20 H 182") +
          guideNode(185, 4, 165, "SPG 五元组拓扑", "a") +
          guideNode(0, 50, 168, "融合消跨进程税", "a") +
          guideNode(182, 50, 168, "同卡多副本扩吞吐", "b"),
      ],
      [
        "四层放置感知零拷贝自动降级",
        "按物理距离自动择路：同进程引用到跨机",
        "RDMA，节点内彻底消灭主存往返拷贝。",
        guideNode(0, 12, 76, "同进程", "a") +
          arr("M 78 28 H 89") +
          guideNode(91, 12, 76, "直连IPC", "a") +
          arr("M 169 28 H 180") +
          guideNode(182, 12, 78, "池化IPC", "b") +
          arr("M 262 28 H 273") +
          guideNode(275, 12, 75, "RDMA", "d") +
          guideNote(175, 72, "CommRouter 零开关自动匹配最优路径"),
      ],
      [
        "MPS 共享权重压榨单卡算力",
        "轻量声学模型单实例 GPU 仅忙 27%，",
        "同卡 3 副本共享只读权重把空转补满。",
        guideNote(0, 16, "单实例 GPU 忙碌 27%", "ev-d", "start", 13) +
          guideNote(350, 16, "空等 73%", "text-muted", "end", 13) +
          box(0, 24, 95, 13, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
          box(98, 24, 252, 13, { fill: "var(--border)", stroke: "none", rx: 2 }) +
          guideNode(0, 50, 350, "同卡 3 副本 MPS+IPC · 吞吐 1.60×–2.05×", "a"),
      ],
      [
        "统一全双工运行时，H200 全胜",
        "一套 /v1/realtime 承接原生、轮次与级联，",
        "H200 18 项单卡基准吞吐全部第一。",
        guideNode(0, 6, 350, "Graph  →  Persistent Session  →  SPG", "b") +
          guideNode(0, 50, 168, "H200 18/18 第一", "a") +
          guideNode(182, 50, 168, "三类实时交互统一", "d"),
      ],
    ]);
  }

  // =========================================================================
  // 2. causal-specimen (Ch 00B) — FIX P0-2 (AuT 16kHz/1280:1 vs RVQ 24kHz/1920:1)
  // =========================================================================
  function renderCausalSpecimen(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "spec-a") {
      return guideFigure(id, stacked, "标本 A：Qwen3-Omni 流式音频请求解剖", [
        [
          "输入语音按 1280:1 压缩",
          "5 秒 16 kHz 输入含 80,000 个采样点，",
          "AuT 编码为 63 帧 12.5 Hz 连续特征。",
          guideNode(0, 12, 174, "16 kHz · 80,000 点", "b") +
            arr("M 177 28 H 204") +
            guideNode(207, 12, 143, "AuT · 63 帧", "a") +
            guideNote(175, 72, "输入压缩比 1280:1 · 连续特征占 252 KiB"),
        ],
        [
          "Thinker 边理解边吐出文本",
          "30B MoE 输出流式文本并留音视频隐状态；",
          "纯文本问答可走捷径，跳过后续两阶段。",
          guideNode(0, 26, 134, "Thinker 30B", "b") +
            arr("M 137 42 H 158 V 20 H 180") +
            arr("M 158 42 V 64 H 180") +
            guideNode(183, 4, 167, "文本流直出客户端", "a") +
            guideNode(183, 48, 167, "隐状态送下游 Talker", "d"),
        ],
        [
          "Talker 异步分块生成码本",
          "首块攒 4 帧即推下游，稳态 25 帧一组，",
          "异步输出将步间气泡从 2.8 ms 压到 41 µs。",
          guideNode(0, 12, 152, "Talker + 5L MTP", "d") +
            arr("M 155 28 H 184") +
            guideNode(187, 12, 163, "首块 4 帧 → 稳态 25", "a") +
            guideNote(175, 72, "左上下文 25 帧 · 步间气泡仅 41 µs"),
        ],
        [
          "Code2Wav 按 1920:1 还原波形",
          "200M 卷积声码器把 12.5 Hz 码本还原成",
          "24 kHz PCM，3 卡首包音频低至 121 ms。",
          guideNode(0, 12, 130, "12.5 Hz RVQ", "b") +
            arr("M 133 28 H 160") +
            guideNode(163, 12, 187, "Code2Wav · 24 kHz", "a") +
            guideNote(175, 72, "输出还原比 1920:1 · c=1 TTFP 121 ms"),
        ],
      ]);
    }
    if (tab === "spec-b") {
      return guideFigure(id, stacked, "标本 B：HunyuanImage-3.0 跨范式图像生成解剖", [
        [
          "AR 阶段理解图文并写入 KV",
          "自回归模型先做多模态语义理解，状态直接",
          "留在分页 KV 块表，不降级成纯文字转述。",
          guideNode(0, 12, 130, "图文提示输入", "") +
            arr("M 133 28 H 160") +
            guideNode(163, 12, 187, "AR 分页 KV 块表", "b") +
            guideNote(175, 72, "无损保留多模态语义与视觉条件"),
        ],
        [
          "按专用 Key 跨范式直传 KV",
          "KV 管理器直接提取已完成块表，投递至",
          "Diffusion 调度器托管的分页 KV 池中。",
          guideNode(0, 12, 92, "AR 块表", "b") +
            arr("M 95 28 H 116") +
            guideNode(119, 12, 92, "KV Key", "d") +
            arr("M 214 28 H 235") +
            guideNode(238, 12, 112, "DiT 分页 KV", "a") +
            guideNote(175, 72, "免连续内存拼接转储 · 跨范式无缝交接"),
        ],
        [
          "单卡混批与多卡并行按需选路",
          "吞吐优先用步级插队或 GCD 混合分辨率，",
          "高分图低延迟则走 4 模多卡序列并行。",
          guideNode(0, 12, 174, "Step CB / MixFusion", "a") +
            guideNode(186, 12, 164, "4 模 Sequence Parallel", "b") +
            guideNote(175, 72, "注：MixFusion 当前与 SP / Paged KV 互斥"),
        ],
        [
          "两阶段异步泵隐藏大图拷贝",
          "计算完成先发信号启动下个请求，后台流",
          "异步把大于 1 MB 的图像写入共享内存。",
          guideNode(0, 26, 130, "DiT + VAE 算完", "b") +
            arr("M 133 42 H 154 V 20 H 176") +
            arr("M 154 42 V 64 H 176") +
            guideNode(179, 4, 171, "立即启动下个请求", "a") +
            guideNode(179, 48, 171, "后台流写 /dev/shm", "d"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "全书 8 条核心因果链总览 C1 到 C8", [
      [
        "C1–C2 · 声学膨胀与算力饥饿",
        "C1 音频 3.6× 膨胀催生异步分块与扩容；",
        "C2 轻量模型 27% 忙率催生 MPS 与单图。",
        guideNode(0, 12, 168, "C1 3.6× → 异步分块", "d") +
          guideNode(182, 12, 168, "C2 27%忙 → MPS单图", "a") +
          guideNote(175, 72, "对应 Ch 01 / 04 / 08 / 10"),
      ],
      [
        "C3–C4 · 逐拍耦合与跨段传张量",
        "C3 逐拍反馈必须融合或同卡优先级流；",
        "C4 异构大张量催生零拷贝与 AR→DiT KV。",
        guideNode(0, 12, 168, "C3 逐拍反馈 → 融合", "a") +
          guideNode(182, 12, 168, "C4 大张量 → 零拷贝", "b") +
          guideNote(175, 72, "对应 Ch 03 / 08 / 09 / 10"),
      ],
      [
        "C5–C6 · 扩散混批与长序列墙",
        "C5 混合分辨率用 GCD 切块消除补零浪费；",
        "C6 高分图 O(S²) 墙靠 4 模 SP 硬件重叠。",
        guideNode(0, 12, 168, "C5 混分 → GCD 切块", "d") +
          guideNode(182, 12, 168, "C6 长序列 → 4模 SP", "b") +
          guideNote(175, 72, "对应 Ch 05 / 06 / 07"),
      ],
      [
        "C7–C8 · 全双工与双框架取舍",
        "C7 全双工靠 response_id 治理时间漂移；",
        "C8 广度生态与单卡密度按场景选型。",
        guideNode(0, 12, 168, "C7 打断 → 3级提交", "a") +
          guideNode(182, 12, 168, "C8 生态 vs 单卡密度", "") +
          guideNote(175, 72, "对应 Ch 02 / 03 / 11 / 12"),
      ],
    ]);
  }

  // =========================================================================
  // 3. codec-dual-ar (Ch 01) — FIX P0-1 (Qwen3-Omni 545.4 vs 150.9!)
  // =========================================================================
  function renderCodecDualAr(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "rvq") {
      const txtW = Math.round((350 * 150.9) / 545.4);
      return guideFigure(id, stacked, "RVQ 1920:1 压缩与 Qwen3-Omni 3.6 倍音频膨胀", [
        [
          "输出音频按 1920:1 离散化",
          "24 kHz 连续波形每秒 24,000 个采样点，",
          "编解码器压缩成 12.5 Hz，每帧 80 ms。",
          guideNode(0, 12, 182, "24 kHz · 120,000 点", "b") +
            arr("M 185 28 H 214") +
            guideNode(217, 12, 133, "63 帧 / 5 秒", "a") +
            guideNote(175, 72, "输出时间压缩比 1920:1（EnCodec 规格）"),
        ],
        [
          "第 0 层管语义，残差层补音色",
          "RVQ 第 0 层承载核心语义与主韵律，",
          "后续残差层逐级补全音色、气息与细节。",
          guideNode(0, 12, 154, "Layer 0 · 语义主干", "b") +
            arr("M 157 28 H 182") +
            guideNode(185, 12, 165, "L1..D-1 · 声学残差", "d") +
            guideNote(175, 72, "层间不对称性决定大小模型分工"),
        ],
        [
          "Qwen3-Omni 音频膨胀 3.6×",
          "Qwen3-Omni 视频实测输出音频 545.4 步，",
          "是文本 150.9 的 3.6 倍，占总延迟 70% 以上。",
          guideNote(0, 15, "文本输出均值", "ev-b", "start", 13) +
            guideNote(350, 15, "150.9 tok", "ev-b", "end", 13) +
            box(0, 23, txtW, 13, { fill: "var(--ev-b)", stroke: "none", rx: 2 }) +
            box(txtW + 3, 23, 350 - txtW - 3, 13, { fill: "var(--border)", stroke: "none", rx: 2 }) +
            guideNote(0, 60, "Qwen3-Omni 音频输出均值", "ev-d", "start", 13) +
            guideNote(350, 60, "545.4 tok (3.6×)", "ev-d", "end", 13) +
            box(0, 68, 350, 13, { fill: "var(--ev-d)", stroke: "none", rx: 2 }),
        ],
      ]);
    }
    if (tab === "dualar") {
      return guideFigure(id, stacked, "Fish Audio S2 Pro Dual AR 单循环嵌套架构", [
        [
          "Slow AR 沿时间轴走一步",
          "Qwen3-4B 主干每帧只推进一步，产出语义",
          "码本与隐状态，复用标准 Paged KV 与批调度。",
          guideNode(0, 12, 188, "Qwen3-4B · Slow AR", "b") +
            arr("M 191 28 H 218") +
            guideNode(221, 12, 129, "L0 + hidden", "a") +
            guideNote(175, 72, "沿时间轴推进 · 完整复用 RadixAttention"),
        ],
        [
          "Fast AR 帧内串行补 9 层残差",
          "400M 小解码器以 2 位置为前缀，帧内固定",
          "跑 9 步，静态 KV 恒长为 11 且每帧清零。",
          guideNode(0, 12, 76, "前缀 2", "b") +
            arr("M 79 28 H 96") +
            guideNode(99, 12, 134, "Fast AR × 9 步", "d") +
            arr("M 236 28 H 253") +
            guideNode(256, 12, 94, "KV 恒 11", "") +
            guideNote(175, 72, "单循环内紧密嵌套 · 无跨进程通信"),
        ],
        [
          "MCF 融合后送 EVA-GAN 出声",
          "11 个向量逐元素相加作为下一帧输入，",
          "声码器按约 48 ms/帧合成连续语音。",
          guideNode(0, 12, 146, "11 向量逐元素相加", "a") +
            arr("M 149 28 H 176") +
            guideNode(179, 12, 171, "EVA-GAN (~48 ms/帧)", "a") +
            guideNote(175, 72, "PR #153 可整段封入单 CUDA Graph"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "Qwen3-Omni Thinker-Talker 双循环异步架构", [
      [
        "Thinker 主干完成全模态理解",
        "30B MoE 消费音视频与文本，流式吐出",
        "文本回答，同时保留音视频位中间层隐状态。",
        guideNode(0, 12, 134, "AuT + SigLIP2", "") +
          arr("M 137 28 H 164") +
          guideNode(167, 12, 183, "Thinker 30B-A3B", "b") +
          guideNote(175, 72, "支持 Paged KV + Prefix Cache 复用"),
      ],
      [
        "双路投影兼顾字音与韵律",
        "离散文本锚定字音防偏移并便于安全审核，",
        "连续隐状态保留说话人语气与副语言信息。",
        guideNode(0, 4, 162, "离散文本投影", "b") +
          guideNode(188, 4, 162, "连续隐状态投影", "d") +
          arr("M 81 38 V 47 H 146 V 53") +
          arr("M 269 38 V 47 H 204 V 53") +
          guideNode(54, 54, 242, "双路锚点送入 Talker", "a"),
      ],
      [
        "Talker 独立异步带 5L MTP",
        "3B Talker 持独立分页 KV 与批调度，",
        "5L MTP 帧内补残差，末尾接 200M 声码器。",
        guideNode(0, 12, 108, "Talker 3B", "b") +
          arr("M 111 28 H 126") +
          guideNode(129, 12, 92, "5L MTP", "d") +
          arr("M 224 28 H 239") +
          guideNode(242, 12, 108, "Code2Wav", "a") +
          guideNote(175, 72, "双循环异步解耦 · 连续输入难用词表 Radix"),
      ],
    ]);
  }

  // =========================================================================
  // 4. vllm-runtime-5layer (Ch 02)
  // =========================================================================
  function renderVllmRuntime(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "config") {
      return guideFigure(id, stacked, "vLLM-Omni 5 层单向配置解析链路", [
        [
          "L1 拆分模型图与部署覆盖",
          "废除旧 stage_args：PipelineConfig 管拓扑，",
          "DeployConfig 只管卡号、副本数和连接器。",
          guideNode(0, 12, 158, "PipelineConfig", "b") +
            guideText(175, 34, "+", "text-muted", "middle", 17) +
            guideNode(192, 12, 158, "DeployConfig", "d") +
            guideNote(175, 72, "部署覆盖严禁篡改模型拓扑依赖图"),
        ],
        [
          "L2 合并解析为强类型配置树",
          "resolve_omni_config() 统一合并分阶段与",
          "全局覆盖，按引擎类别生成强类型配置。",
          guideNode(0, 12, 204, "resolve_omni_config()", "b") +
            arr("M 207 28 H 232") +
            guideNode(235, 12, 115, "强类型树", "a") +
            guideNote(175, 72, "分阶段覆盖优先级高于全局默认项"),
        ],
        [
          "L3–L4 冻结契约并规划副本启动",
          "不可变信封核验拓扑一致后，展开为单副本",
          "启动计划，集中处理设备锁与失败回滚。",
          guideNode(0, 12, 146, "不可变拓扑信封", "") +
            arr("M 149 28 H 176") +
            guideNode(179, 12, 171, "ReplicaInitPlan", "d") +
            guideNote(175, 72, "部分副本失败时整组干净回滚"),
        ],
        [
          "L5 只在工作进程内物化引擎",
          "底层 Vllm/Diffusion 配置只在所属进程构建，",
          "确保跨进程控制面配置 100% 轻量可传。",
          guideNode(0, 12, 156, "跨进程轻量配置", "b") +
            arr("M 159 28 H 184") +
            guideNode(187, 12, 163, "本地物化底层引擎", "a") +
            guideNote(175, 72, "杜绝跨进程传递不可序列化重对象"),
        ],
      ]);
    }
    if (tab === "orch") {
      return guideFigure(id, stacked, "vLLM-Omni 事件驱动 Orchestrator (PR #8675)", [
        [
          "废除 1 ms 轮询，默认事件唤醒",
          "PR #8675 切换为事件驱动循环；控制面只管",
          "跨阶段路由和状态机，绝不碰大张量字节。",
          guideNode(0, 12, 134, "旧 1 ms 轮询", "d", { dash: "4 3" }) +
            arr("M 137 28 H 164") +
            guideNode(167, 12, 183, "事件驱动 Orchestrator", "a") +
            guideNote(175, 72, "ORCH-INV：不介入 Stage 内 token 调度"),
        ],
        [
          "按模态集合完成，纯文本直出",
          "依据请求要求的输出模态集合判定结束；",
          "纯文本请求直接返回，零下游槽位占用。",
          guideNode(0, 26, 122, "Thinker 输出", "b") +
            arr("M 125 42 H 146 V 20 H 168") +
            arr("M 146 42 V 64 H 168") +
            guideNode(171, 4, 179, "纯文本直出 (< 1 s)", "a") +
            guideNode(171, 48, 179, "跳过 Talker / 声码器", "", { dash: "4 3" }),
        ],
        [
          "占位预热与有界安全取消",
          "异步分块启动时提交占位槽消除首包卡顿；",
          "取消受 shield 保护，异常副本局部摘除。",
          guideNode(0, 12, 162, "异步分块占位预热", "b") +
            guideNode(182, 12, 168, "有界取消 + 单副本驱逐", "d") +
            guideNote(175, 72, "asyncio.shield 防取消半截泄漏状态"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "vLLM-Omni 4 类异构引擎与 V1 到 MRv2 演进", [
      [
        "MRv2 转正，移除历史 V1 Runner",
        "自回归与生成引擎将张量态常驻 GPU 端，",
        "减少每步主机同步，原生支撑全图捕获。",
        guideNode(0, 12, 140, "旧 V1 (已移除)", "", { dash: "4 3" }) +
          arr("M 143 28 H 170") +
          guideNode(173, 12, 177, "MRv2 · GPU 常驻态", "a") +
          guideNote(175, 72, "支持 FULL CUDA Graph + 异步输出"),
      ],
      [
        "四类引擎按计算范式独立分工",
        "自回归、声码生成、扩散与世界模型各配",
        "专属调度器，不再强塞同一批处理模型。",
        guideNode(0, 6, 168, "1 · AR 自回归", "b") +
          guideNode(182, 6, 168, "2 · Generation 声码", "a") +
          guideNode(0, 50, 168, "3 · Diffusion 扩散", "d") +
          guideNode(182, 50, 168, "4 · AR-Diffusion", ""),
      ],
      [
        "MRv2 演进须守住三条回归门禁",
        "主线切换期曾记录启动报错、纯文本回退",
        "与 MiniCPM 词错率异常，升级须做回归。",
        guideNode(0, 12, 166, "启动 / 纯文本核验", "d") +
          guideNode(184, 12, 166, "全双工词错率核验", "d") +
          guideNote(175, 72, "生产升级前务必按目标模型全量验收"),
      ],
    ]);
  }

  // =========================================================================
  // 5. vllm-pool-ar2dit-kv (Ch 03)
  // =========================================================================
  function renderVllmPoolKv(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "pool") {
      return guideFigure(id, stacked, "StagePool 无共享副本池的扩容与容错", [
        [
          "副本之间无共享集合通信",
          "每个副本自闭内部 TP/PP/EP 通信世界，",
          "副本间零共享 NCCL，可按瓶颈自由增减。",
          guideNode(0, 12, 108, "副本 0 (自闭)", "b") +
            guideNode(121, 12, 108, "副本 1 (自闭)", "b") +
            guideNode(242, 12, 108, "+ 副本 2", "a") +
            guideNote(175, 72, "Ray 退居单副本启动器 · 无全局锁步"),
        ],
        [
          "四级亲和优先路由",
          "依次按会话粘性、请求绑定、CFG 继承和",
          "负载均衡择优，确保长上下文不跨卡漂移。",
          guideNode(0, 12, 74, "会话", "b") +
            arr("M 76 28 H 89") +
            guideNode(91, 12, 74, "请求", "b") +
            arr("M 167 28 H 180") +
            guideNode(182, 12, 74, "继承", "") +
            arr("M 258 28 H 271") +
            guideNode(273, 12, 77, "均衡", "a") +
            guideNote(175, 72, "CFG 正负分支与语音请求稳锁同副本"),
        ],
        [
          "单副本崩溃局部摘除，不连坐",
          "单副本触发 EngineDeadError 时原地摘除，",
          "其余健康副本持续接单，不重启整条流水线。",
          guideNode(0, 4, 152, "故障副本 ✕", "d", { dash: "4 3" }) +
            arr("M 155 20 H 184") +
            guideNode(187, 4, 163, "evict_replica 摘除", "d") +
            guideNode(0, 50, 350, "其余健康副本零中断继续服务", "a"),
        ],
      ]);
    }
    if (tab === "ar2dit") {
      return guideFigure(id, stacked, "跨范式 AR 到 DiT 分页 KV 直传与 7 种连接器", [
        [
          "从 AR 块表直接提取分页 KV",
          "HunyuanImage-3.0 理解图文后直接按块表",
          "抽取 KV，同时兼容保留多模态伴随张量。",
          guideNode(0, 12, 154, "AR 分页 KV 块表", "b") +
            arr("M 157 28 H 184") +
            guideNode(187, 12, 163, "按块提取 · 免拼接", "a") +
            guideNote(175, 72, "无需先转储为整块连续大内存"),
        ],
        [
          "七种连接器统一承载四类载荷",
          "单机默认共享内存，跨机提供 Mooncake、",
          "Mori、NIXL 与昇腾 Yuanrong 多路后端。",
          guideNode(0, 12, 98, "SHM 单机", "a") +
            guideNode(110, 12, 124, "Mooncake/Mori", "b") +
            guideNode(246, 12, 104, "NIXL/昇腾", "d") +
            guideNote(175, 72, "当前全线 D2H2D · SHM 5.49 / 0.53 ms"),
        ],
        [
          "按专用 Key 直落扩散 KV 池",
          "Diffusion 端拉取后直落调度器预留分页块，",
          "直接参与去噪注意力，彻底打通两套范式。",
          guideNode(0, 12, 134, "专用 KV Key", "d") +
            arr("M 137 28 H 164") +
            guideNode(167, 12, 183, "Diffusion 分页 KV 池", "a") +
            guideNote(175, 72, "Qwen3-TTS 单卡融合吞吐横跨 1.20×–2.61×"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "Session 控制分权与 VeRL-Omni 强化学习协同", [
      [
        "引擎态与会话态严格分权",
        "底层引擎只管热 KV 块与计算，控制面持有",
        "强类型会话态和轮次栅栏隔离旧轮残包。",
        guideNode(0, 12, 174, "控制面：会话态 + 栅栏", "d") +
          guideNode(188, 12, 162, "引擎：热 KV 块", "b") +
          guideNote(175, 72, "Epoch / Turn Fence 拦截过期轮次输出"),
      ],
      [
        "同一会话抽象支撑对话与具身",
        "全双工语音用 open/signal/close 管理，",
        "世界模型与 OpenPI 用长会话持续交互。",
        guideNode(0, 12, 166, "Full-Duplex 语音", "a") +
          guideNode(184, 12, 166, "世界模型 / OpenPI", "b") +
          guideNote(175, 72, "统一生命周期接口 · 不为单业务写死"),
      ],
      [
        "VeRL-Omni 打通训练与推理卡群",
        "支持 Level-1 休眠唤醒、LoRA 热插拔与",
        "原地 logprob 切换，训推共享集群零重启。",
        guideNode(0, 12, 108, "Sleep/Wake", "d") +
          guideNode(121, 12, 110, "LoRA 热插拔", "b") +
          guideNode(244, 12, 106, "原地 logprob", "a") +
          guideNote(175, 72, "支持 Collective RPC 同步更新权重"),
      ],
    ]);
  }

  // =========================================================================
  // 6. qwen3-omni-6stack (Ch 04) — Accurate c=64 batched duty-cycle explanation!
  // =========================================================================
  function renderQwen3Omni6Stack(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "graph") {
      return guideFigure(id, stacked, "Qwen3-Omni 差异化 CUDA Graph (L2) 设计", [
        [
          "三阶段计算形态不同，各自录图",
          "Thinker 变长 MoE、Talker 嵌套小网、",
          "Code2Wav 固定卷积，必须分阶段差异化录图。",
          guideNode(0, 12, 108, "Thinker 外图", "b") +
            guideNode(121, 12, 110, "Talker+编译", "d") +
            guideNode(244, 12, 106, "声码形状桶", "a") +
            guideNote(175, 72, "L2 单步把 c=64 吞吐拉升 +299%"),
        ],
        [
          "Talker 关掉尾融合避开冲突",
          "外层录主干 CUDA Graph，内层 5L Predictor",
          "用固定形状编译并关闭 epilogue_fusion。",
          guideNode(0, 12, 152, "外层 CUDAGraph", "b") +
            arr("M 155 28 H 180") +
            guideNode(183, 12, 167, "5L compile 无融合", "d") +
            guideNote(175, 72, "配 reserved_blocks 防残差层抢占崩溃"),
        ],
        [
          "声码器预算桶与 ROCm 护栏",
          "按分块参数枚举形状桶并预建 Snake 缓存；",
          "ROCm 强制回退 eager 绕过转置卷积缺陷。",
          guideNode(0, 12, 184, "预建形状桶 + Snake", "a") +
            guideNode(198, 12, 152, "ROCm 走 eager", "d") +
            guideNote(175, 72, "c=64 RTF 1.15 → 0.59，首次快于实时"),
        ],
      ]);
    }
    if (tab === "async") {
      return guideFigure(id, stacked, "Async Chunk 与 Async Output 消除 2.8 ms 气泡", [
        [
          "L3 异步分块打破全量屏障",
          "下游提前占位预热，首块攒够 4 帧就出声，",
          "c=64 首包音频延迟单步骤降 77%。",
          guideNode(0, 12, 104, "Thinker 1步", "b") +
            arr("M 107 28 H 122") +
            guideNode(125, 12, 102, "首块 4 帧", "a") +
            arr("M 230 28 H 245") +
            guideNode(248, 12, 102, "流式出声", "a") +
            guideNote(175, 72, "TTFP 2790 → 655 ms（c=1 低至 121 ms）"),
        ],
        [
          "同步回传留下 2.8 ms 步间气泡",
          "每步同步等待 D2H 会卡住整批 64 条请求，",
          "串联在 8–11 ms 批步长间吃掉 ~25% 算力。",
          guideNode(0, 12, 92, "步 k 计算", "b") +
            guideNode(96, 12, 74, "2.8 ms", "d", { dash: "3 2" }) +
            guideNode(174, 12, 96, "步 k+1", "b") +
            guideNode(274, 12, 76, "2.8 ms", "d", { dash: "3 2" }) +
            guideNote(175, 72, "c=64 整批同步空等 · RTF 停在 0.63"),
        ],
        [
          "L4 异步输出把气泡压低 68×",
          "环形槽加独立回传线程让拷贝与计算重叠，",
          "步间间隙从 2.8 ms 压至 41 µs，RTF 0.47。",
          guideNode(0, 12, 110, "步 k 计算", "a") +
            box(113, 12, 6, 32, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
            guideNode(122, 12, 110, "步 k+1", "a") +
            box(235, 12, 6, 32, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
            guideNode(244, 12, 106, "步 k+2", "a") +
            guideNote(175, 72, "气泡 2.8 ms → 41 µs (−68×) · 吞吐 +22%"),
        ],
      ]);
    }
    const e2eW = Math.round((350 * 7.37) / 21.28);
    return guideFigure(id, stacked, "L5 选择性副本扩容、L6 热路径清理与瓶颈回迁", [
      [
        "L5 按瓶颈 1:2 局部扩容",
        "GPU 0 专跑 Thinker，GPU 1/2 扩两份 Talker",
        "与声码器，c=64 吞吐达基线 5.42×。",
        guideNode(0, 26, 134, "GPU0 Thinker", "b") +
          arr("M 137 42 H 158 V 20 H 180") +
          arr("M 158 42 V 64 H 180") +
          guideNode(183, 4, 167, "GPU1 Talker+Wav", "a") +
          guideNode(183, 48, 167, "GPU2 Talker+Wav", "a"),
      ],
      [
        "L6 热路径消掉 O(L) 隐性开销",
        "每步只传单行解码嵌入并剔除重复拼接，",
        "长上下文单请求端到端延迟缩短 65.4%。",
        guideNote(0, 15, "优化前长上下文 E2EL", "ev-b", "start", 13) +
          guideNote(350, 15, "21.28 s", "ev-b", "end", 13) +
          box(0, 23, 350, 13, { fill: "var(--ev-b)", stroke: "none", rx: 2 }) +
          guideNote(0, 60, "L6 热路径清理后", "ev-a", "start", 13) +
          guideNote(350, 60, "7.37 s (2.89×)", "ev-a", "end", 13) +
          box(0, 68, e2eW, 13, { fill: "var(--ev-a)", stroke: "none", rx: 2 }) +
          box(e2eW + 3, 68, 350 - e2eW - 3, 13, { fill: "var(--border)", stroke: "none", rx: 2 }),
      ],
      [
        "警惕长输入下的瓶颈回迁",
        "输入拉长至 2500 tok 且并发 32 时，单卡",
        "Thinker 重新饱和，RTF 反弹至 0.732。",
        guideNode(0, 12, 154, "长输入 2500 tok", "d") +
          arr("M 157 28 H 184") +
          guideNode(187, 12, 163, "单 Thinker 回迁堵死", "d") +
          guideNote(175, 72, "副本配比须随输入输出比动态调整"),
      ],
    ]);
  }

  // =========================================================================
  // 7. diffusion-cb-mixfusion (Ch 05) — FIX P1-2 (16.7% saved / +20.0% waste) & P2-2
  // =========================================================================
  function renderDiffusionMixFusion(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "req-batch") {
      return guideFigure(id, stacked, "Request-Level Batching 队头阻塞机制", [
        [
          "兼容键要求总步数完全一致",
          "RequestScheduler 把步数和分辨率写入兼容键，",
          "队列遇到不同步数的请求就立即停止扫描。",
          guideNode(0, 12, 108, "R0 · 50 步", "b") +
            guideNode(121, 12, 110, "R1 · 20 步 ✕", "d") +
            guideNode(244, 12, 106, "R2 被挡住", "", { dash: "4 3" }) +
            guideNote(175, 72, "严格 FIFO 遇异构立即停扫 · 队头阻塞"),
        ],
        [
          "中途到达的新请求只能干等",
          "即使显卡还有显存和算力余量，新请求也",
          "必须等到整批跑完 50 步才能进入下一轮。",
          guideNode(0, 12, 226, "批 0 锁定运行 1..50 步", "b") +
            guideNode(236, 12, 114, "新请求干等", "d", { dash: "4 3" }) +
            guideNote(175, 72, "无法在去噪步边界插队 · 排队尾延迟高"),
        ],
        [
          "强行补零并批浪费矩阵算力",
          "按最大尺寸或最多步数补零拼成规则张量，",
          "宝贵的矩阵算力白白消耗在无效零填充上。",
          guideNote(0, 16, "有效像素计算", "ev-b", "start", 13) +
            guideNote(350, 16, "无效补零浪费", "ev-d", "end", 13) +
            box(0, 24, 210, 14, { fill: "var(--ev-b)", stroke: "none", rx: 2 }) +
            box(214, 24, 136, 14, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
            guideNote(175, 72, "需要将调度边界从整请求下沉到单步"),
        ],
      ]);
    }
    if (tab === "step-cb") {
      return guideFigure(id, stacked, "Step-Level Continuous Batching 7 步动态插队", [
        [
          "Tick 1–3：步边界接新并融合前向",
          "每步边界接纳新请求并编码，不同总步数与",
          "当前步号的活跃请求合并做一次融合去噪。",
          guideNode(0, 12, 102, "① 准入编码", "b") +
            arr("M 105 28 H 120") +
            guideNode(123, 12, 92, "② 组批", "") +
            arr("M 218 28 H 233") +
            guideNode(236, 12, 114, "③ 融合去噪", "a") +
            guideNote(175, 72, "任意 step_index 均可同批前向"),
        ],
        [
          "Tick 4–7：按请求隔离步进退休",
          "按 request_id 切回噪声预测并独立更新状态，",
          "终态请求即刻解码退休并失效缓存防泄漏。",
          guideNode(0, 12, 74, "④ 切分", "b") +
            arr("M 76 28 H 89") +
            guideNode(91, 12, 74, "⑤ 步进", "") +
            arr("M 167 28 H 180") +
            guideNode(182, 12, 74, "⑥ 解码", "a") +
            arr("M 258 28 H 271") +
            guideNode(273, 12, 77, "⑦ 退休", "d") +
            guideNote(175, 72, "私有状态严禁挂共享 Pipeline · 零污染"),
        ],
        [
          "显存几乎零增量，吞吐翻倍",
          "1×H100 512² 20 步实测，并发 1 升到 8",
          "吞吐达 1.98×，显存仅增加 5 MiB。",
          guideNode(0, 12, 166, "吞吐提升 1.98×", "a") +
            guideNode(184, 12, 166, "显存仅 +5 MiB", "b") +
            guideNote(175, 72, "55,147 → 55,152 MiB · 唯一契约清晰隔离"),
        ],
      ]);
    }
    const compactW = Math.round((350 * 10240) / 12288);
    return guideFigure(id, stacked, "MixFusion 混合分辨率 GCD 零填充切块", [
      [
        "按最大公约数切成原生 3D 块",
        "三图 4096、3072、3072 取公约数 1024，",
        "零填充叠成 10 块，保留原生线性层契约。",
        guideNode(0, 12, 124, "A · 4×1024", "b") +
          guideNode(132, 12, 105, "B · 3×1024", "a") +
          guideNode(245, 12, 105, "C · 3×1024", "a") +
          guideNote(175, 72, "张量 [10, 1024, D] · 按真实网格算 2D RoPE"),
      ],
      [
        "相比补零省去 16.7% 计算量",
        "补零至 4096 共算 12,288（多出 +20.0% 浪费）；",
        "GCD 只算 10,240 个有效 token，省去 16.7%。",
        guideNote(0, 15, "补零 12,288", "text-muted", "start", 13) +
          guideNote(350, 15, "+20.0% 额外浪费", "ev-d", "end", 13) +
          box(0, 23, compactW, 13, { fill: "var(--ev-b)", stroke: "none", rx: 2 }) +
          box(compactW + 3, 23, 350 - compactW - 3, 13, { fill: "var(--ev-d)", stroke: "none", rx: 2 }) +
          guideNote(0, 60, "MixFusion 10,240", "ev-a", "start", 13) +
          guideNote(350, 60, "相对补零省 16.7%", "ev-a", "end", 13) +
          box(0, 68, compactW, 13, { fill: "var(--ev-a)", stroke: "none", rx: 2 }),
      ],
      [
        "互质分辨率触发预算门控拒入",
        "混入 1328²（6889 与 1024 互质）公约数塌到 1，",
        "总块数飙至 17,129，预算门控直接拒绝保稳态。",
        guideNode(0, 12, 156, "1328² = 6889 互质", "d") +
          arr("M 159 28 H 184") +
          guideNode(187, 12, 163, "块数 > 128 · 拒入", "d") +
          guideNote(175, 72, "门控边界：chunk ≥ 256 且 chunks ≤ 128"),
      ],
      [
        "三路自适应 Attention 硬隔离",
        "CUDA 走 Varlen，昇腾按图长分桶加直连快路，",
        "H200 四图 11 块降 13.7%，910B1 混分降 5.8%。",
        guideNode(0, 12, 112, "CUDA Varlen", "b") +
          guideNode(122, 12, 114, "Ascend 分桶", "d") +
          guideNode(246, 12, 104, "总长兜底", "") +
          guideNote(175, 72, "H200 中位等待 14.33 → 0.63 s · PSNR 30.11 dB"),
      ],
    ]);
  }

  // =========================================================================
  // 8. sp-cuda-vs-ascend (Ch 07) — FIX P0-4 (Ulysses=2+CFG=2 vs Wan2.2 USP2+HSDP!)
  // =========================================================================
  function renderSpCudaAscend(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "modes") {
      return guideFigure(id, stacked, "Sequence Parallel 切分模式与准确实测口径", [
        [
          "Ulysses 换头换序列，合包减通信",
          "All-to-All 把切分序列换成全序列加分头；",
          "合包 QKV 把三次通信并成一次，UAA 免补零。",
          guideNode(0, 12, 146, "[S/U, 全部头]", "b") +
            arr("M 149 28 H 186") +
            guideNode(189, 12, 161, "[全 S, H/U 头]", "a") +
            guideNote(175, 72, "PACKED_QKV 3→1 · Z-Image 30 头免 Pad"),
        ],
        [
          "Ring 轮转 KV，2D 兼容稀疏掩码",
          "Ring 沿环轮转 K/V 并做 FP32 融合 LSE；",
          "2D（U×A）全聚合 K/V 支撑稀疏全局注意力。",
          guideNode(0, 12, 166, "Ring · 轮转 K/V", "b") +
            guideNode(184, 12, 166, "2D U×A · 全聚合 KV", "d") +
            guideNote(175, 72, "总并行度 sp = U × R × A（不同开三轴）"),
        ],
        [
          "Ulysses=2 + CFG=2 提速达 4.54×",
          "4×H100 Qwen-Image 1536² 用 Ulysses=2+CFG=2",
          "降至 8.22 s（2.87×），叠 Cache-DiT 达 5.20 s。",
          guideBarRow(2, "单卡基线", 1.0, "23.60 s", "b") +
            guideBarRow(31, "U2 + CFG2", 8.22 / 23.6, "8.22 s · 2.87×", "a") +
            guideBarRow(60, "+Cache-DiT", 5.2 / 23.6, "5.20 s · 4.54×", "a"),
        ],
        [
          "Hybrid USP 实测 Wan2.2 提速 1.45×",
          "内层 Ulysses 叠外层 Ring；2×H100 Wan2.2",
          "采用 USP2 + HSDP，延迟从 26.20 降至 18.04 s。",
          guideNode(0, 12, 108, "内 Ulysses", "b") +
            arr("M 111 28 H 126") +
            guideNode(129, 12, 100, "外 Ring", "a") +
            arr("M 232 28 H 247") +
            guideNode(250, 12, 100, "提速 1.45×", "a") +
            guideNote(175, 72, "Wan2.2 USP2+HSDP：26.20 → 18.04 s"),
        ],
      ]);
    }
    if (tab === "cuda") {
      return guideFigure(id, stacked, "CUDA 零 SM Copy-Engine 通信计算重叠", [
        [
          "对称内存消除编译图断裂",
          "a2a_permute 借对称内存与 register_fake",
          "声明假算子，让 torch.compile 零断裂直出视图。",
          guideNode(0, 12, 148, "torch.compile", "b") +
            arr("M 151 28 H 178") +
            guideNode(181, 12, 169, "零拷贝对称工作区", "a") +
            guideNote(175, 72, "面向均分头块 · 避免额外中间拷贝"),
        ],
        [
          "专用 Copy Engine 搬运，零 SM 抢占",
          "每 peer 独立流走硬件 DMA 搬运，绝不抢占",
          "矩阵计算核，本卡行留在计算流防饿死。",
          guideNote(0, 26, "Compute", "text-muted", "start", 13) +
            guideNode(66, 6, 86, "Local", "b", { h: 28, size: 13 }) +
            guideNode(158, 6, 92, "Attn C0", "a", { h: 28, size: 13 }) +
            guideNode(256, 6, 94, "Attn C1", "a", { h: 28, size: 13 }) +
            guideNote(0, 72, "CopyEng", "text-muted", "start", 13) +
            guideNode(66, 52, 92, "DMA C0", "d", { h: 28, size: 13 }) +
            guideNode(164, 52, 92, "DMA C1", "d", { h: 28, size: 13 }) +
            guideNode(262, 52, 88, "Out C0", "d", { h: 28, size: 13 }) +
            arr("M 146 50 L 166 36", "a") +
            arr("M 244 50 L 264 36", "a"),
        ],
        [
          "对称流原语同步，录图期自动关",
          "读写 32 位流内存信号对称交接，首调跑",
          "比特一致校验，进入 Graph Capture 自动停重叠。",
          guideNode(0, 12, 154, "WriteValue32", "b") +
            arr("M 157 28 H 184") +
            guideNode(187, 12, 163, "WaitValue32", "a") +
            guideNote(175, 72, "首调 VERDICTS 守卫 · 录图期自动禁用"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "Ascend NPU 侧流 HCCL 非对称同步与异构分块", [
      [
        "去程发事件，回程必须 Work.wait()",
        "NPU 事件看不到异步 HCCL；侧流回计算流",
        "必须显式调 Work.wait()，否则读脏缓存出乱图。",
        guideNode(0, 4, 114, "计算流", "b") +
          arr("M 117 20 H 152", "b") +
          guideNode(155, 4, 195, "去程 NPU Event → 侧流", "d") +
          guideNode(0, 50, 114, "侧流 HCCL", "d") +
          arr("M 117 66 H 152", "d") +
          guideNode(155, 50, 195, "回程 Work.wait()! 防脏图", "d"),
      ],
      [
        "异构头分块 [2, 10, 2] 藏住通信",
        "把 56 头在 4 卡拆成小首块、大主体、小尾块：",
        "首块快速起跑，主体算力彻底盖住大块通信。",
        guideNode(0, 12, 74, "2H 首", "b") +
          guideNode(82, 12, 186, "10H 主体计算藏通信", "a") +
          guideNode(276, 12, 74, "2H 尾", "b") +
          guideNote(175, 72, "单 peer < 3 MiB 自动跳过（避 ~0.2 ms 税）"),
      ],
      [
        "Ascend A5 开重叠必选 AICPU 模式",
        "A5 芯片必须配置 hccl_expansion_mode=2，",
        "禁选模式 3 避免抢占向量核；对称内存限 eager。",
        guideNode(0, 12, 168, "mode=2 AICPU ✓", "a") +
          guideNode(182, 12, 168, "mode=3 AIV ✕", "d") +
          guideNote(175, 72, "默认 auto 无需 cann-shmem 即可启重叠"),
      ],
    ]);
  }

  // =========================================================================
  // 9. sglang-spg-4tier-comm (Ch 10)
  // =========================================================================
  function renderSglangSpgComm(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "spg") {
      return guideFigure(id, stacked, "SGLang-Omni SPG 拓扑与 MPS+IPC 权重共享", [
        [
          "从三项可测特征推导进程拓扑",
          "不把模块硬译成独立进程，而是量出同步",
          "粒度、GPU 忙率和状态大小再定融合或复制。",
          guideNode(0, 12, 156, "同步粒度 + 忙率", "d") +
            arr("M 159 28 H 184") +
            guideNode(187, 12, 163, "SPG 拓扑五元组", "b") +
            guideNote(175, 72, "Coordinator 锁副本 · 1 GiB 整流驱逐"),
        ],
        [
          "轻量语音模型 73% 时间在等 Host",
          "Qwen3-TTS 1.7B 每步发 155 个小核，",
          "c=16 下单实例 GPU 仅忙 27%（7.2/26.9 ms）。",
          guideNote(0, 15, "GPU 有效计算 27%", "ev-a", "start", 13) +
            guideNote(350, 15, "Host 发射空等 73%", "ev-d", "end", 13) +
            box(0, 23, 95, 14, { fill: "var(--ev-a)", stroke: "none", rx: 2 }) +
            box(98, 23, 252, 14, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 2, sw: 1 }) +
            guideNote(175, 72, "盲目多卡拆分反增延迟，应先同卡填满"),
        ],
        [
          "同卡 MPS + IPC 共享只读权重",
          "同卡起 3 副本由 Leader 共享只读权重，",
          "各自维持独立 KV，H200 吞吐提至 1.60×–2.05×。",
          guideNode(0, 12, 122, "Leader 权重", "b") +
            arr("M 125 28 H 152") +
            guideNode(155, 12, 195, "3× 副本独立 KV 并发", "a") +
            guideNote(175, 72, "Qwen3-TTS 1.60× · CosyVoice3 2.05×"),
        ],
      ]);
    }
    if (tab === "comm") {
      return guideFigure(id, stacked, "SGLang-Omni 4 层放置感知零拷贝与 stranded_slots", [
        [
          "Tier 1–2：同进程引用与直连 IPC",
          "同进程零序列化传对象引用；同卡跨进程传",
          "CUDA IPC 句柄，二次导出受拒时自动降级。",
          guideNode(0, 12, 166, "T1 对象引用 (0 拷贝)", "a") +
            guideNode(184, 12, 166, "T2 Direct CUDA IPC", "b") +
            guideNote(175, 72, "均无需 ACK · 节点内零主存往返"),
        ],
        [
          "Tier 3：64 KiB 槽池与防 GPU UAF",
          "跨卡用 512 MiB×2 连续槽加目标卡事件；",
          "超时刻意滞留 stranded_slots，绝不复写防崩。",
          guideNode(0, 12, 150, "64 KiB 连续槽池", "b") +
            arr("M 153 28 H 178") +
            guideNode(181, 12, 169, "stranded_slots 隔离", "d") +
            guideNote(175, 72, "支持 MLA 分页 KV 直传与 <=16 KiB 聚包"),
        ],
        [
          "Tier 4：无 etcd 跨节点 RDMA",
          "MooncakeRelay 预注册内存池消去逐包税，",
          "接收端单边读并每 1 ms 轮询通知释放信用。",
          guideNode(0, 12, 152, "预注册 512M×2 池", "b") +
            arr("M 155 28 H 180") +
            guideNode(183, 12, 167, "单边 Read + Notify", "a") +
            guideNote(175, 72, "P2PHANDSHAKE 点对点建连，无中心瓶颈"),
        ],
        [
          "Control-before-wait 根除信用死锁",
          "先经 ZMQ 推送句柄元数据再异步等确认，",
          "防止发送端死等信用释放而接收端未见句柄。",
          guideNode(0, 12, 92, "put_async", "b") +
            arr("M 95 28 H 112") +
            guideNode(115, 12, 126, "ZMQ DataReady", "a") +
            arr("M 244 28 H 261") +
            guideNode(264, 12, 86, "DataAck", "") +
            guideNote(175, 72, "CommRouter 零开关自动路由全链路"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "PR #153 Fish Audio S2 Pro Dual AR 统一单 CUDA Graph", [
      [
        "旧实现每帧 9 步图外开销巨大",
        "原先仅录 Slow AR，采样与 Fast AR 9 步",
        "留在图外逐拍同步，S2 Pro 仅 55.6 tok/s。",
        guideNode(0, 12, 102, "Slow 录图", "b") +
          arr("M 105 28 H 124") +
          guideNode(127, 12, 223, "采样 + Fast 9 步 (图外同步)", "d") +
          guideNote(175, 72, "每帧频繁 Host-Device 同步拖垮吞吐"),
      ],
      [
        "延迟录图将三段封进单 CUDA Graph",
        "靠 Deferred Capture、固定地址持久缓冲与",
        "贪心采样，把 Slow+采样+Fast 9 步合为一图。",
        guideNode(0, 12, 350, "Slow AR + Greedy + Fast AR 9 步 · 单图", "a") +
          guideNote(175, 72, "Persistent Buffers 锁址 · 全程零图外同步"),
      ],
      [
        "主干稳态吞吐从 55.6 跃至 126",
        "阶段优化先达 88 tok/s（1.58×），统一单图",
        "直冲 126 tok/s（2.27×，纯声学主干口径）。",
        guideBarRow(2, "基线", 55.6 / 126, "55.6 tok/s", "b") +
          guideBarRow(31, "阶段一", 88 / 126, "88.0 · 1.58×", "d") +
          guideBarRow(60, "统一单图", 1.0, "126 · 2.27×", "a"),
      ],
    ]);
  }

  // =========================================================================
  // 10. sglang-fullduplex (Ch 11)
  // =========================================================================
  function renderSglangFullDuplex(id, tab, stacked) {
    const arr = (d, t) => guideArrow(id, d, t);
    if (tab === "arch") {
      return guideFigure(id, stacked, "Full-Duplex 统一三层架构 Graph 到 Session 到 SPG", [
        [
          "单一 /v1/realtime 承接三类范式",
          "控制流图把原生全双工、VAD 轮次与级联",
          "统一到同一双向协议，按场景指标切换。",
          guideNode(0, 12, 108, "Native 8并发", "a") +
            guideNode(121, 12, 108, "Turn 2并发", "b") +
            guideNode(242, 12, 108, "级联 ≥16", "d") +
            guideNote(175, 72, "单卡 H200 实时容量 · 统一上下双工流"),
        ],
        [
          "Persistent Session 解耦状态与部署",
          "跨轮次上下文、打断规则与慢思考工具旁路",
          "收归持久会话层，与底层多卡 SPG 完全解耦。",
          guideNode(0, 12, 102, "Graph 图", "b") +
            arr("M 105 28 H 122") +
            guideNode(125, 12, 118, "持久 Session", "a") +
            arr("M 246 28 H 263") +
            guideNode(266, 12, 84, "SPG 拓扑", "") +
            guideNote(175, 72, "单回复状态与全会话状态显式分层"),
        ],
        [
          "三路线各有主场，取舍清晰",
          "原生抗附和 96%，Turn-Based 音质最高，",
          "级联停声 0.17 s、依据 87.2% 且并发 ≥16。",
          guideNode(0, 12, 108, "抗附和 96%", "a") +
            guideNode(121, 12, 108, "UTMOS 4.47", "b") +
            guideNode(242, 12, 108, "停声 0.17 s", "d") +
            guideNote(175, 72, "级联漏读仅 0.4% · 可插拔 Smart Turn v3"),
        ],
      ]);
    }
    if (tab === "bargein") {
      return guideFigure(id, stacked, "response_id 穿透打断与 drop-oldest 防死锁", [
        [
          "只清队列拦不住在途旧音频",
          "用户开口打断瞬间，刚被弹出待发布的旧块",
          "仍会混入新一轮回复，引发串音和错乱。",
          guideNode(0, 12, 134, "在途旧块 #1", "d") +
            arr("M 137 28 H 164", "d") +
            guideNode(167, 12, 183, "混入新回复 #2 ✕", "d") +
            guideNote(175, 72, "单纯清空队列存在固有竞态窗口"),
        ],
        [
          "response_id 穿透全链路定点作废",
          "每个数据块绑定回复编号，取消成持久规则：",
          "路由丢弃旧编号，播放器只废旧缓冲不误杀。",
          guideNode(0, 12, 102, "cancel(#1)", "d") +
            arr("M 105 28 H 120") +
            guideNode(123, 12, 102, "丢弃 #1", "") +
            arr("M 228 28 H 243") +
            guideNode(246, 12, 104, "放行 #2 ✓", "a") +
            guideNote(175, 72, "级联限速超前 ~1 s · 兼顾流畅与快停"),
        ],
        [
          "drop-oldest 反馈边破有环死锁",
          "播放进度回传形成闭环有界队列；满载时",
          "丢弃旧进度只留最新，从结构上根除死锁。",
          guideNode(0, 12, 118, "播放进度上报", "b") +
            arr("M 121 28 H 138") +
            guideNode(141, 12, 104, "drop-oldest", "a") +
            arr("M 248 28 H 265") +
            guideNode(268, 12, 82, "会话层", "b") +
            guideNote(175, 72, "空缓冲静音不计入真实 played_time"),
        ],
      ]);
    }
    return guideFigure(id, stacked, "3 级播放感知历史截断与 ForcedAligner", [
      [
        "用户听到的前缀 ≠ 生成全文",
        "模型生成远快于播放；把没播完的全文写进",
        "历史，下一轮模型会误以为自己已经说完。",
        guideNote(0, 15, "用户真实听到的前缀", "ev-a", "start", 13) +
          guideNote(350, 15, "已生成但未播 ✕", "ev-d", "end", 13) +
          box(0, 23, 148, 14, { fill: "var(--ev-a)", stroke: "none", rx: 2 }) +
          box(152, 23, 198, 14, { fill: "var(--ev-d-bg)", stroke: "var(--ev-d)", rx: 2, sw: 1, dash: "4 2" }) +
          guideNote(175, 72, "必须按 played_time 裁剪后再提交历史"),
      ],
      [
        "Tier 1：ForcedAligner 词级对齐",
        "对完整合成的音频由独立 0.6B 对齐模型标出",
        "词级时间戳，精准截断用户真实听过的前缀。",
        guideNode(0, 12, 124, "已合成音频", "b") +
          arr("M 127 28 H 152") +
          guideNode(155, 12, 195, "ForcedAligner-0.6B", "a") +
          guideNote(175, 72, "独立 Worker 词级对齐 · 杜绝多轮幻觉"),
      ],
      [
        "Tier 2：残句由 ASR 口语单位匹配",
        "半句被打断未合完时，调用级联 ASR 识别",
        "已播片段，按口语等价（3 ≡ three）确认前缀。",
        guideNode(0, 12, 118, "未完残句", "b") +
          arr("M 121 28 H 148") +
          guideNode(151, 12, 199, "ASR 口语单位匹配", "a") +
          guideNote(175, 72, "取最长确认前缀，平滑覆盖残句边界"),
      ],
      [
        "Tier 3：边界回退，区分声学 KV",
        "缺进度或对齐时退回送达上限或最近整句，",
        "并明确「截断文本史」不等于回滚原生 KV。",
        guideNode(0, 12, 166, "退回送达 / 整句边界", "d") +
          guideNode(184, 12, 166, "文本史 ≠ 声学 KV", "") +
          guideNote(175, 72, "原生全双工 KV 边界与文本历史严格区分"),
      ],
    ]);
  }

  // =========================================================================
  // Registry of All 10 Guided Storyboard Blueprints (exact IDs & tab labels)
  // =========================================================================
  const BLUEPRINTS = {
    "omni-landscape": {
      title: "图 0-1 · 全模态推理全景：为何纯 LLM 失灵与双框架路线",
      badge: "Ch 00",
      guided: true,
      tabs: [
        {
          id: "why",
          label: "① 为什么纯 LLM 引擎失灵",
          render: (id, stacked) => renderOmniLandscape(id, "why", stacked),
          takeaway: "纯 LLM 引擎按单一节拍设计，遇到全模态的<b>异构步长、跨阶段张量与混合显存</b>时会互相拖累，催生了多阶段全模态推理框架。",
        },
        {
          id: "vllm",
          label: "② vLLM-Omni 广度路线",
          render: (id, stacked) => renderOmniLandscape(id, "vllm", stacked),
          takeaway: "<b>vLLM-Omni</b> 走广度与生态路线：覆盖 <b>5 类硬件、4 类引擎、79 条模型线</b>，在大型 Diffusion 并行、多机扩展与 RL 协同上布局完整。",
        },
        {
          id: "sglang",
          label: "③ SGLang-Omni 密度路线",
          render: (id, stacked) => renderOmniLandscape(id, "sglang", stacked),
          takeaway: "<b>SGLang-Omni</b> 走极致单卡密度路线：靠 <b>SPG 拓扑、四层零拷贝与 MPS 权重共享</b>，在 H200 18 项单卡基准中吞吐全部第一。",
        },
      ],
    },
    "causal-specimen": {
      title: "图 0B-1 · 两个单请求解剖标本与 8 条核心因果链",
      badge: "Ch 00B",
      guided: true,
      tabs: [
        {
          id: "spec-a",
          label: "① 标本 A：Qwen3-Omni 音频流",
          render: (id, stacked) => renderCausalSpecimen(id, "spec-a", stacked),
          takeaway: "注意输入输出口径区分：输入 <b>AuT</b> 是 <b>16 kHz / 1280:1</b>（5 秒 80,000 采样点 → 63 帧），输出 <b>RVQ / Code2Wav</b> 才是 <b>24 kHz / 1920:1</b>。",
        },
        {
          id: "spec-b",
          label: "② 标本 B：HunyuanImage-3.0 跨范式",
          render: (id, stacked) => renderCausalSpecimen(id, "spec-b", stacked),
          takeaway: "跨范式请求用 <b>AR→DiT 分页 KV 直传</b>保留多模态语义，并用两阶段异步 D2H 泵隐藏大于 <b>1 MB</b> 图像的搬运延迟。",
        },
        {
          id: "chains",
          label: "③ 8 条因果链总览",
          render: (id, stacked) => renderCausalSpecimen(id, "chains", stacked),
          takeaway: "全书工程设计均收敛到 <b>C1–C8 八条因果链</b>：每项系统机制都直接回应一项可测量的硬件或模型物理约束。",
        },
      ],
    },
    "codec-dual-ar": {
      title: "图 01-1 · RVQ 1920:1 压缩与两类主流语音生成架构",
      badge: "Ch 01",
      guided: true,
      tabs: [
        {
          id: "rvq",
          label: "① RVQ 1920:1 与 3.6× 膨胀",
          render: (id, stacked) => renderCodecDualAr(id, "rvq", stacked),
          takeaway: "在 <b>Qwen3-Omni</b> 视频基准实测中，输出音频均值 <b>545.4</b> 步是文本 <b>150.9</b> 的 <b>3.6×</b>，导致 Talker 合成占据 <b>70%–80%</b> 以上端到端延迟。",
        },
        {
          id: "dualar",
          label: "② Fish Audio S2 Pro Dual AR",
          render: (id, stacked) => renderCodecDualAr(id, "dualar", stacked),
          takeaway: "<b>Dual AR</b> 用「4B Slow AR 管时间 + 400M Fast AR 帧内补 9 层」单循环嵌套，静态 KV 恒为 <b>11</b>，天然适合单 CUDA Graph 捕获。",
        },
        {
          id: "thinker-talker",
          label: "③ Qwen3-Omni Thinker-Talker",
          render: (id, stacked) => renderCodecDualAr(id, "thinker-talker", stacked),
          takeaway: "<b>Thinker-Talker</b> 通过双路投影兼顾字音准确与韵律情感，但双循环异步解耦必须配合异步分块与局部扩容消除级联延迟。",
        },
      ],
    },
    "vllm-runtime-5layer": {
      title: "图 02-1 · vLLM-Omni 配置解析、事件协调与引擎演进",
      badge: "Ch 02",
      guided: true,
      tabs: [
        {
          id: "config",
          label: "① 5 层配置解析链路",
          render: (id, stacked) => renderVllmRuntime(id, "config", stacked),
          takeaway: "vLLM-Omni 以单向 <b>5 层配置解析链</b>（<code>PipelineConfig + DeployConfig → resolve_omni_config()</code>）取代旧 <code>stage_args</code>，彻底隔离模型图与物理引擎物化。",
        },
        {
          id: "orch",
          label: "② 事件驱动 Orchestrator (PR #8675)",
          render: (id, stacked) => renderVllmRuntime(id, "orch", stacked),
          takeaway: "<b>PR #8675</b> 将 Orchestrator 升级为默认事件驱动：纯文本走捷径 <b>E2EL &lt; 1 s</b>，取消受 <code>asyncio.shield</code> 保护且单副本崩溃仅局部摘除。",
        },
        {
          id: "engines",
          label: "③ 4 类引擎与 V1→MRv2 演进",
          render: (id, stacked) => renderVllmRuntime(id, "engines", stacked),
          takeaway: "四类专职引擎覆盖 AR、声码、扩散与世界模型；<b>MRv2</b> 全面转正并移除 V1 Runner，上线前须对目标模型做好启动与词错率回归门禁。",
        },
      ],
    },
    "vllm-pool-ar2dit-kv": {
      title: "图 03-1 · StagePool 副本池、跨范式 KV 直传与 Session 分权",
      badge: "Ch 03",
      guided: true,
      tabs: [
        {
          id: "pool",
          label: "① StagePool 无共享副本扩缩",
          render: (id, stacked) => renderVllmPoolKv(id, "pool", stacked),
          takeaway: "<b>StagePool</b> 让各副本自闭集合通信世界：支持按瓶颈 <b>1:2</b> 弹性加减，单副本报 <code>EngineDeadError</code> 时精准摘除不拖垮健康副本。",
        },
        {
          id: "ar2dit",
          label: "② 跨范式 AR→DiT Paged KV 直传",
          render: (id, stacked) => renderVllmPoolKv(id, "ar2dit", stacked),
          takeaway: "跨范式 <b>AR→DiT Paged KV</b> 绕过连续内存拼接直落扩散分页块；Qwen3-TTS 任务中单卡融合吞吐在 <code>C=1–64</code> 横跨 <b>1.20×–2.61×</b>。",
        },
        {
          id: "session",
          label: "③ Session 分权与 VeRL-Omni",
          render: (id, stacked) => renderVllmPoolKv(id, "session", stacked),
          takeaway: "<b>Session 分权 + VeRL-Omni</b> 将热 KV 块与轮次栅栏分离，凭借 <b>Level-1 Sleep/Wake</b> 与 <b>LoRA 热插拔</b>打通全模态交互与强化学习 Rollout。",
        },
      ],
    },
    "qwen3-omni-6stack": {
      title: "图 04-1 · Qwen3-Omni 三阶段六层优化递进复盘",
      badge: "Ch 04",
      guided: true,
      tabs: [
        {
          id: "graph",
          label: "① 差异化 CUDA Graph (不冲突)",
          render: (id, stacked) => renderQwen3Omni6Stack(id, "graph", stacked),
          takeaway: "差异化 <b>CUDA Graph（L2）</b>是单步吞吐涨幅最大的一层：<code>c=64</code> 吞吐从 <b>2.16 跃至 8.60 req/s（+299%）</b>，RTF 从 <b>1.15</b> 首降至 <b>0.59</b>。",
        },
        {
          id: "async",
          label: "② Async Chunk + Async Output (2.8ms→41µs)",
          render: (id, stacked) => renderQwen3Omni6Stack(id, "async", stacked),
          takeaway: "<b>Async Chunk + Async Output</b> 将 <code>c=64</code> 首包延迟从 <b>5884 压至 631 ms（−89.3%）</b>，步间气泡缩低 <b>68×</b> 至 <b>41 µs</b>，RTF 降至 <b>0.47</b>。",
        },
        {
          id: "scale",
          label: "③ 选择性副本与瓶颈回迁 (c=64 5.4×)",
          render: (id, stacked) => renderQwen3Omni6Stack(id, "scale", stacked),
          takeaway: "6 层叠加把 <code>c=64</code> 吞吐推至 <b>11.7 req/s（5.42×）</b>、长上下文提速 <b>2.89×</b>；但 <b>2500 tok</b> 长提示下瓶颈会回迁到单卡 Thinker（RTF <b>0.732</b>）。",
        },
      ],
    },
    "diffusion-cb-mixfusion": {
      title: "图 05-1 · Diffusion 步级连续批处理与 MixFusion 零填充切块",
      badge: "Ch 05–06",
      guided: true,
      tabs: [
        {
          id: "req-batch",
          label: "① Request Batch 队头阻塞",
          render: (id, stacked) => renderDiffusionMixFusion(id, "req-batch", stacked),
          takeaway: "整请求批处理的兼容键要求<b>总步数与分辨率完全一致</b>，在异构并发流量下极易触发 FIFO 队头阻塞与无效补零浪费。",
        },
        {
          id: "step-cb",
          label: "② Step CB 7 步动态插队",
          render: (id, stacked) => renderDiffusionMixFusion(id, "step-cb", stacked),
          takeaway: "<b>StepScheduler</b> 在每个去噪步边界接新、融合前向并独立退休，1×H100 512² 并发 1→8 实现 <b>1.98×</b> 吞吐且显存仅增 <b>5 MiB</b>。",
        },
        {
          id: "mixfusion",
          label: "③ MixFusion GCD 零填充切块",
          render: (id, stacked) => renderDiffusionMixFusion(id, "mixfusion", stacked),
          takeaway: "3 图 <b>10,240 vs 12,288</b> 相对补零省去 <b>16.7%</b> 算力（避免 <b>+20.0%</b> 无效计算）；4 图 H200（<b>11 块</b>）单步降 <b>13.7%</b>，等待 <b>14.33→0.63 s</b>。",
        },
      ],
    },
    "sp-cuda-vs-ascend": {
      title: "图 07-1 · Sequence Parallel 切分与 CUDA / Ascend 底层重叠",
      badge: "Ch 07",
      guided: true,
      tabs: [
        {
          id: "modes",
          label: "① Ulysses / Ring / 2D 切分",
          render: (id, stacked) => renderSpCudaAscend(id, "modes", stacked),
          takeaway: "注意拓扑与基准口径：<b>4×H100 1536² 的 2.87× / 4.54×</b> 是 <b>Ulysses=2 + CFG=2（+Cache-DiT）</b>，而 <b>Hybrid USP（Wan2.2 USP2+HSDP）</b> 实测为 <b>1.45×</b>。",
        },
        {
          id: "cuda",
          label: "② CUDA 零 SM Copy-Engine 重叠",
          render: (id, stacked) => renderSpCudaAscend(id, "cuda", stacked),
          takeaway: "CUDA <b>CEOverlapUlysses</b> 借专用硬件 Copy Engine 与 32 位对称流信号实现<b>零 SM 抢占</b>的通信重叠，进入 Graph Capture 时自动关闭。",
        },
        {
          id: "ascend",
          label: "③ Ascend NPU 侧流 HCCL 非对称同步",
          render: (id, stacked) => renderSpCudaAscend(id, "ascend", stacked),
          takeaway: "昇腾 <b>NPUOverlapUlysses</b> 必须恪守<b>去程 NPU Event、回程 Work.wait()</b> 非对称同步，配合 <b>[2,10,2]</b> 异构分块与 <b>&lt; 3 MiB</b> 跳过门槛。",
        },
      ],
    },
    "sglang-spg-4tier-comm": {
      title: "图 10-1 · SGLang-Omni SPG 拓扑、4 层零拷贝与 Dual AR 单图",
      badge: "Ch 10",
      guided: true,
      tabs: [
        {
          id: "spg",
          label: "① SPG 三层拓扑与 MPS+IPC 权重共享",
          render: (id, stacked) => renderSglangSpgComm(id, "spg", stacked),
          takeaway: "<b>SPG + 同卡 MPS/IPC</b> 专治轻量模型 <b>27% GPU-busy</b> 发射瓶颈：只存一份权重并发 3 副本，H200 吞吐达 <b>1.60×</b>（Qwen3-TTS）/ <b>2.05×</b>（CosyVoice3）。",
        },
        {
          id: "comm",
          label: "② 4 层放置感知零拷贝与 stranded_slots",
          render: (id, stacked) => renderSglangSpgComm(id, "comm", stacked),
          takeaway: "<b>CommRouter 4 层数据面</b>零开关按距离降级，靠 <b>stranded_slots</b> 杜绝 GPU 悬垂写，靠 <b>Control-before-wait</b> 消除信用池死锁。",
        },
        {
          id: "pr153",
          label: "③ PR #153 Dual AR 统一单 CUDA Graph",
          render: (id, stacked) => renderSglangSpgComm(id, "pr153", stacked),
          takeaway: "<b>PR #153</b> 以延迟捕获与固定缓冲将 Slow + Greedy + Fast 9 步合入单张 CUDA Graph，S2 Pro 声学主干吞吐从 <b>55.6</b> 跃至 <b>126 tok/s（2.27×）</b>。",
        },
      ],
    },
    "sglang-fullduplex": {
      title: "图 11-1 · Full-Duplex 统一三层运行时、穿透打断与 3 级提交",
      badge: "Ch 11",
      guided: true,
      tabs: [
        {
          id: "arch",
          label: "① Graph→Session→SPG 统一三范式",
          render: (id, stacked) => renderSglangFullDuplex(id, "arch", stacked),
          takeaway: "<b>Graph → Persistent Session → SPG</b> 用一套 <code>/v1/realtime</code> 统一三类交互：原生抗附和 <b>96%</b>，级联停声 <b>0.17 s</b> 且 H200 容量 <b>≥16</b>。",
        },
        {
          id: "bargein",
          label: "② response_id 穿透打断与 drop-oldest",
          render: (id, stacked) => renderSglangFullDuplex(id, "bargein", stacked),
          takeaway: "全链路 <b>response_id</b> 穿透取消彻底拦截在途旧包串音，<b>drop-oldest</b> 播放进度反馈边从拓扑结构上消灭闭环死锁。",
        },
        {
          id: "commit",
          label: "③ 3 级播放感知历史截断 (ForcedAligner)",
          render: (id, stacked) => renderSglangFullDuplex(id, "commit", stacked),
          takeaway: "<b>3 级播放感知提交（ForcedAligner → ASR 口语匹配 → 边界回退）</b>确保写进对话历史的永远是用户真实听到的前缀。",
        },
      ],
    },
  };

  // =========================================================================
  // Interactive Guided Blueprint Mounter (ResizeObserver + Lightbox + Tabs)
  // =========================================================================
  function createInteractiveBlueprint(host, def, id, opts) {
    ensureStyles();

    // Clean up any previous observer if remounted
    if (host._archRO) {
      try {
        host._archRO.disconnect();
      } catch (_) {}
      host._archRO = null;
    }

    const insideMermaidCard = Boolean(host.closest && host.closest(".mermaid-card"));
    if (insideMermaidCard) {
      host.closest(".mermaid-card").classList.add("chapter-guide");
    }

    let activeTab = def.tabs[0].id;
    const tabsHtml =
      def.tabs.length > 1
        ? `<div class="arch-tabs" role="tablist">${def.tabs
            .map(
              (t, i) =>
                `<button type="button" class="arch-tab${i === 0 ? " active" : ""}" data-arch-tab="${esc(t.id)}" role="tab" aria-selected="${i === 0 ? "true" : "false"}">${esc(t.label)}</button>`
            )
            .join("")}</div>`
        : "";

    if (insideMermaidCard) {
      host.classList.add("arch-svg-host");
      host.innerHTML = `${tabsHtml}<div class="arch-canvas"></div><div class="arch-takeaway"></div>`;
    } else {
      host.innerHTML = `
        <div class="omni-arch-card chapter-guide" data-arch-rendered="${esc(id)}">
          <div class="arch-header">
            <span class="arch-card-title">${esc(def.title)}</span>
            <div class="arch-actions">
              <button type="button" class="arch-zoom-btn" data-arch-zoom="1">放大 / 导出 SVG</button>
            </div>
          </div>
          <div class="arch-svg-host">
            ${tabsHtml}
            <div class="arch-canvas"></div>
            <div class="arch-takeaway"></div>
          </div>
        </div>
      `;
    }

    const canvas = host.querySelector(".arch-canvas");
    const takeaway = host.querySelector(".arch-takeaway");
    let stacked = canvas.clientWidth > 0 ? canvas.clientWidth < 670 : false;

    const draw = (animate) => {
      const tab = def.tabs.find((t) => t.id === activeTab) || def.tabs[0];
      canvas.classList.remove("is-switching");
      canvas.innerHTML = tab.render(id, stacked);
      takeaway.innerHTML = tab.takeaway;
      if (animate) {
        void canvas.offsetWidth;
        canvas.classList.add("is-switching");
      }
      host.querySelectorAll("[data-arch-tab]").forEach((btn) => {
        const isAct = btn.dataset.archTab === activeTab;
        btn.classList.toggle("active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });
    };

    host.querySelectorAll("[data-arch-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.archTab === activeTab) return;
        activeTab = btn.dataset.archTab;
        draw(true);
      });
    });

    const zoomBtn = host.querySelector("[data-arch-zoom]");
    if (zoomBtn) {
      zoomBtn.addEventListener("click", () => {
        const tab = def.tabs.find((t) => t.id === activeTab) || def.tabs[0];
        const svgEl = canvas.querySelector("svg.arch-svg");
        const svgMarkup = svgEl ? svgEl.outerHTML : tab.render(id, false);
        const lbTitle = `${def.title} — ${tab.label}`;
        if (opts && typeof opts.openLightbox === "function") {
          opts.openLightbox(svgMarkup, lbTitle);
        }
      });
    }

    if (def.guided && typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(([entry]) => {
        const width = entry.contentRect.width;
        if (!width || (width < 670) === stacked) return;
        stacked = width < 670;
        draw(false);
      });
      ro.observe(canvas);
      host._archRO = ro;
    }

    draw(false);
    return true;
  }

  function mountBlueprint(host, id, opts) {
    const def = BLUEPRINTS[id];
    if (!def || !host) return false;
    return createInteractiveBlueprint(host, def, id, opts);
  }

  window.OMNI_ARCH_DIAGRAMS = {
    ids: Object.keys(BLUEPRINTS),
    has: (id) => Object.prototype.hasOwnProperty.call(BLUEPRINTS, id),
    meta: (id) =>
      BLUEPRINTS[id]
        ? {
            title: BLUEPRINTS[id].title,
            badge: BLUEPRINTS[id].badge,
            guided: Boolean(BLUEPRINTS[id].guided),
          }
        : null,
    mount: mountBlueprint,
    mountAll(root, opts) {
      if (!root) return;
      root.querySelectorAll("[data-arch-id]").forEach((host) => {
        if (host.dataset.archMounted === "1") return;
        const id = (host.dataset.archId || "").trim();
        if (this.has(id)) {
          if (mountBlueprint(host, id, opts)) host.dataset.archMounted = "1";
        } else {
          host.innerHTML = `<div class="arch-takeaway" style="color:var(--danger)">未找到架构蓝图：<code>${esc(id)}</code></div>`;
        }
      });
    },
  };
})();

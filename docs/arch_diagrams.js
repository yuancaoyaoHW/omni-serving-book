/* Each diagram is driven by one chapter-owned set of annotated handoffs.
 * SVG remains standalone for the reader's zoom and download actions. */
(function () {
  "use strict";
  const book = window.OMNI_BOOK_DATA;
  const figures = book.architecture;
  const kinds = {
    control: { label: "控制", tone: "vllm", dash: "6 5" },
    data: { label: "数据", tone: "sglang", dash: "" },
    state: { label: "条件与状态", tone: "warn", dash: "2 4" },
  };
  const esc = (s) =>
    String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const color = (token) => "var(--" + token + ")";
  const surface = (x, y, w, h, fill = "bg-panel", stroke = "border", r = 9) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color(fill)}" stroke="${stroke ? color(stroke) : "none"}"/>`;
  const nodeText = (x, y, s, size = 15, tone = "text", weight = 500, anchor = "middle") =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="var(--font-sans)" font-size="${size}" font-weight="${weight}" fill="${color(tone)}">${esc(s)}</text>`;
  const line = (d, tone, width = 2, dash = "") =>
    `<path d="${d}" stroke="${color(tone)}" stroke-width="${width}" stroke-dasharray="${dash || "none"}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const arrow = (d, x, y, angle, kind) => {
    const { tone, dash } = kinds[kind];
    return (
      line(d, tone, 2, dash) +
      `<path transform="translate(${x} ${y}) rotate(${angle})" d="M0 0 L-10 -4.5 L-10 4.5 Z" fill="${color(tone)}"/>`
    );
  };
  const dot = (x, y, n, tone) =>
    `<circle cx="${x}" cy="${y}" r="19" fill="transparent"/><circle class="arch-index" cx="${x}" cy="${y}" r="11.5" fill="${color(tone)}"/>` +
    nodeText(x, y + 4.7, n + 1, 13, "bg-panel", 700);
  const stepName = (scene, step) => [scene.lanes[step.src], "→", scene.lanes[step.dst], "·", step.label].join(" ");
  const region = (scene, i, art) => {
    const s = scene.steps[i];
    return `<g data-arch-step="${i}" role="button" tabindex="0" aria-label="${esc(i + 1 + " " + s.trigger + "，" + stepName(scene, s))}"><title>${esc(s.trigger + " · " + s.label)}</title>${art}</g>`;
  };
  const svg = (scene, width, height, art) =>
    `<svg class="arch-svg" data-compact="${width === 342}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${esc(scene.question)}" viewBox="0 0 ${width} ${height}">${surface(0, 0, width, height, "bg-panel", "", 0)}${art}</svg>`;

  // Topology view. The text exit can run independently of the local frame loop.
  function landscape(scene, small) {
    const w = small ? 342 : 800,
      h = small ? 378 : 280;
    const node = (x, y, width, title, sub, tone, icon) =>
      surface(x, y, width, 79, tone + "-bg", tone, 12) +
      nodeText(x + 15, y + 30, title, 17, "text", 700, "start") +
      nodeText(x + 15, y + 57, sub, 14, tone, 550, "start") +
      `<g transform="translate(${x + width - 36} ${y + 18})">${icon}</g>`;
    const stack = [0, 1, 2].map((i) => line(`M0 ${i * 6} l10 -5 10 5 -10 5 z`, "accent", 1.7)).join("");
    const codes = Array.from({ length: 16 }, (_, n) =>
      surface((n % 4) * 5, Math.floor(n / 4) * 5, 3.5, 4, n % 4 === 0 ? "warn" : "vllm", "", 1),
    ).join("");
    const wave = [4, 10, 6, 17, 25, 13, 8, 18, 11, 5, 9, 3]
      .map((n, i) => line(`M${2 * i} ${8 - n / 2} v${n}`, "sglang", 1.45))
      .join("");
    const badge = (x, y, i, s, tone) => dot(x, y, i, tone) + nodeText(x + 18, y + 5, s, 14, tone, 650, "start");
    const textExit = (x, y, width) =>
      surface(x, y, width, 50, "bg-code", "", 8) +
      nodeText(x + width / 2, y + 21, "文字出口", 15, "text", 650) +
      nodeText(x + width / 2, y + 40, "逐词显示字幕", 13, "text-muted");
    let art;
    if (small) {
      art =
        region(
          scene,
          0,
          node(9, 12, 143, "Thinker", "理解语音", "accent", stack) +
            arrow("M152 66 H208", 208, 66, 0, "data") +
            badge(174, 30, 0, "词号", "sglang") +
            textExit(210, 41, 123),
        ) +
        region(scene, 1, arrow("M79 91 V151", 79, 151, 90, "data") + badge(102, 120, 1, "语义向量与位置", "sglang")) +
        region(
          scene,
          2,
          node(9, 153, 143, "Talker", "首码 + 15 组", "vllm", codes) +
            arrow("M152 172 H174 Q182 172 182 180 V204 Q182 212 174 212 H153", 153, 212, 180, "state") +
            badge(204, 181, 2, "本地反馈", "warn") +
            nodeText(204, 211, "留给下一帧", 14, "text-muted", 500, "start"),
        ) +
        region(
          scene,
          3,
          arrow("M79 232 V289", 79, 289, 90, "data") +
            badge(102, 260, 3, "按窗发送码本帧", "sglang") +
            node(9, 291, 155, "Code2Wav", "还原波形", "sglang", wave) +
            arrow("M164 329 H216", 216, 329, 0, "data") +
            nodeText(274, 323, "语音出口", 15, "text", 650) +
            nodeText(274, 346, "分块播放", 14, "text-muted"),
        );
    } else {
      art =
        region(
          scene,
          0,
          node(20, 115, 164, "Thinker", "理解输入语音", "accent", stack) +
            arrow("M102 115 V52 Q102 42 112 42 H317", 317, 42, 0, "data") +
            badge(145, 23, 0, "文本 token", "sglang") +
            textExit(320, 17, 160) +
            nodeText(506, 48, "字幕可以先显示，不用等声码器", 15, "text-muted", 500, "start"),
        ) +
        region(
          scene,
          1,
          arrow("M184 154 H318", 318, 154, 0, "data") +
            badge(204, 131, 1, "语义与位置", "sglang") +
            nodeText(251, 177, "首块 + 增量", 14, "text-muted"),
        ) +
        region(
          scene,
          2,
          node(320, 115, 160, "Talker", "预测 1 + 15 组码", "vllm", codes) +
            arrow("M439 194 V231 Q439 241 429 241 H372 Q362 241 362 231 V195", 362, 195, -90, "state") +
            badge(464, 241, 2, "本地反馈供下一帧使用", "warn"),
        ) +
        region(
          scene,
          3,
          arrow("M480 154 H614", 614, 154, 0, "data") +
            badge(505, 131, 3, "码本帧", "sglang") +
            nodeText(548, 177, "按窗交付", 14, "text-muted") +
            node(616, 115, 164, "Code2Wav", "还原波形", "sglang", wave) +
            arrow("M698 194 V222", 698, 222, 90, "data") +
            nodeText(698, 248, "语音出口", 16, "sglang", 650),
        );
    }
    return svg(scene, w, h, art);
  }

  // The same handoff index drives both the topology and its sequence view.
  // Keep branches visible while the reader inspects an individual transfer.
  function topology(scene, small) {
    const w = small ? 342 : 800,
      mid = w / 2;
    const tile = (x, y, width, title, sub, tone = "accent") =>
      surface(x - width / 2, y, width, 56, tone + "-bg", tone, 9) +
      nodeText(x, y + 23, title, small ? 14 : 16, "text", 680) +
      nodeText(x, y + 43, sub, small ? 12.5 : 14, tone, 550);
    const note = (x, y, i, s) => {
      const tone = kinds[scene.steps[i].kind].tone;
      return dot(x, y, i, tone) + nodeText(x + 17, y + 5, s, small ? 13 : 14, tone, 650, "start");
    };
    const down = (x, y, to, kind) => arrow(`M${x} ${y} V${to}`, x, to, 90, kind);
    const step = (n, art) => region(scene, n, art);
    if (scene.id === "vllm") {
      if (small) {
        return svg(
          scene,
          w,
          464,
          step(
            0,
            tile(82, 7, 146, "Orchestrator", "出口 0 和 2", "vllm") +
              down(82, 63, 116, "control") +
              note(103, 90, 0, "提交原始请求") +
              tile(82, 118, 146, "0 · Thinker", "理解与文本输出"),
          ) +
            step(
              1,
              arrow("M155 34 H325 V269 H157", 157, 269, 180, "control") +
                arrow("M325 268 V392 H158", 158, 392, 180, "control") +
                note(178, 136, 1, "下游先登记") +
                nodeText(237, 160, "等待真实块", 13, "text-muted"),
            ) +
            step(
              2,
              down(82, 174, 239, "data") +
                note(103, 204, 2, "首块向量与后续增量") +
                tile(82, 241, 146, "1 · Talker", "预测码本"),
            ) +
            step(
              3,
              down(82, 297, 362, "data") +
                note(103, 326, 3, "4 帧首窗或尾块") +
                tile(82, 364, 146, "2 · Code2Wav", "还原波形"),
            ) +
            step(4, note(25, 442, 4, "出口齐后仍要检查各阶段终态")),
        );
      }
      return svg(
        scene,
        w,
        338,
        step(
          0,
          tile(400, 10, 264, "Orchestrator", "记录请求 R · 输出集合 {0, 2}", "vllm") +
            arrow("M268 38 H104 V140", 104, 140, 90, "control") +
            note(127, 84, 0, "入口池提交 R") +
            tile(104, 142, 176, "0 · Thinker", "理解与文字输出"),
        ) +
          step(
            1,
            down(400, 66, 140, "control") +
              arrow("M532 38 H696 V140", 696, 140, 90, "control") +
              note(443, 85, 1, "两个下游池预提交占位") +
              nodeText(547, 117, "无数据时挂起，让其他请求先执行", 13, "text-muted"),
          ) +
          step(
            2,
            arrow("M192 170 H310", 310, 170, 0, "data") +
              note(208, 148, 2, "首块向量") +
              nodeText(252, 193, "再送增量", 14, "text-muted") +
              tile(400, 142, 176, "1 · Talker", "投影与码本预测"),
          ) +
          step(
            3,
            arrow("M488 170 H606", 606, 170, 0, "data") +
              note(504, 148, 3, "码本帧") +
              nodeText(548, 193, "4 帧起窗", 14, "text-muted") +
              tile(696, 142, 176, "2 · Code2Wav", "还原波形"),
          ) +
          step(
            4,
            down(104, 198, 256, "state") +
              down(400, 198, 256, "state") +
              down(696, 198, 256, "state") +
              nodeText(152, 233, "文本结束", 14, "warn", 600) +
              nodeText(462, 233, "阶段统计", 14, "warn", 600) +
              nodeText(744, 233, "音频结束", 14, "warn", 600) +
              surface(16, 258, 768, 62, "warn-bg", "", 9) +
              note(70, 289, 4, "编排器收尾") +
              nodeText(470, 294, "先等文字和音频出口，再确认已提交阶段都已结束", 16, "text", 600),
          ),
      );
    }

    // Speech with audio input, no image. Preprocessing has three targets.
    const a = small ? 72 : 121,
      b = w - a,
      width = small ? 126 : 194;
    const first = small ? 123 : 102,
      split = first + 56,
      join = split + (small ? 80 : 66);
    const outgoing = join + 56,
      finish = outgoing + (small ? 116 : 104);
    const x1 = small ? 20 : 57,
      x2 = w - x1;
    const top =
      tile(mid, 8, small ? 194 : 228, "preprocessing", "语音输入 · 无图片", "vllm") +
      down(mid, 64, first - 2, "data") +
      nodeText(mid + 13, first - 18, "声学特征", small ? 13 : 14, "sglang", 600, "start") +
      tile(mid, first, small ? 154 : 196, "audio_encoder", "只运行活跃编码器") +
      arrow(`M${mid - (small ? 97 : 114)} 36 H${x1} V${join - 2}`, x1, join - 2, 90, "data") +
      arrow(`M${mid + (small ? 97 : 114)} 36 H${x2} V${join - 2}`, x2, join - 2, 90, "data") +
      nodeText(x1 + 9, first + 34, "提示", 14, "sglang", 600, "start") +
      nodeText(x2 - 9, first + 34, "提示", 14, "sglang", 600, "end");
    const left = small ? 59 : a + 24,
      right = w - left;
    const pre = step(
      0,
      top +
        arrow(`M${mid - 34} ${split} V${split + 15} H${left} V${join - 2}`, left, join - 2, 90, "data") +
        note(small ? 79 : 186, join - 27, 0, "完整特征") +
        tile(a, join, width, "Thinker", "理解 · GPU 0"),
    );
    const other = step(
      1,
      arrow(`M${mid + 34} ${split} V${split + 15} H${right} V${join - 2}`, right, join - 2, 90, "data") +
        note(small ? 190 : 528, join - 27, 1, "音频长度") +
        tile(b, join, width, "talker_ar", "合成 · GPU 1"),
    );
    const speech = step(
      2,
      arrow(`M${a + width / 2} ${join + 28} H${b - width / 2 - 2}`, b - width / 2 - 2, join + 28, 0, "data") +
        note(small ? 151 : 325, join + 9, 2, small ? "语义" : "首块隐藏行与位置") +
        nodeText(mid, join + 51, small ? "再送词号" : "后续发单个词号张量", small ? 13 : 14, "text-muted") +
        down(a, outgoing, finish - 2, "data") +
        nodeText(a - 10, outgoing + 39, "词号", 14, "sglang", 600, "end") +
        tile(a, finish, width, "decode", "文字出口", "sglang"),
    );
    const gate = step(
      3,
      arrow(`M${b - 31} ${outgoing + 32} V${outgoing + 2}`, b - 31, outgoing + 2, -90, "state") +
        note(small ? 107 : 386, outgoing + 24, 3, small ? "等 5 块或流尾" : "等 5 个可用文本块或流尾") +
        nodeText(
          small ? 160 : 462,
          outgoing + 52,
          small ? "才决定是否启动" : "这是文本条件，解码窗另算",
          13,
          "text-muted",
        ),
    );
    const wav = step(
      4,
      down(b, outgoing, finish - 2, "data") +
        note(small ? 203 : 559, finish - 22, 4, small ? "码本" : "另走码本流") +
        tile(b, finish, width, "code2wav", "语音出口 · GPU 0", "sglang"),
    );
    return svg(scene, w, finish + 71, pre + other + speech + gate + wav);
  }

  // One diagram per scene. Rows are dependencies, not a wall-clock trace.
  function sequence(scene, small) {
    const w = small ? 342 : 800,
      dy = small ? 78 : 64;
    const head = small ? 5 : 52,
      height = head + dy * scene.steps.length + 5;
    const lanes = scene.lanes,
      left = 261,
      right = 726;
    const col = (i) => left + (i * (right - left)) / (lanes.length - 1);
    let art = "";
    if (!small) {
      art += nodeText(24, 30, "触发条件", 14, "text-muted", 600, "start");
      lanes.forEach((name, i) => {
        const x = col(i);
        art +=
          // Leave the label band clear at a self-call or when a long
          // transfer crosses an intermediate lane at its midpoint.
          line(
            scene.steps.reduce((d, step, index) => {
              if (step.src + step.dst !== 2 * i) return d;
              const y = head + index * dy;
              return d + ` V${y + 6} M${x} ${y + 32}`;
            }, `M${x} 44`) + ` V${height - 6}`,
            "border",
            1.4,
            "4 5",
          ) +
          surface(x - 68, 6, 136, 36, "bg-code", "", 8) +
          nodeText(x, 30, name, 15, "text", 650);
      });
    }
    scene.steps.forEach((step, i) => {
      const y = head + dy * i,
        tone = kinds[step.kind].tone;
      const a = col(step.src),
        b = col(step.dst),
        sign = b > a ? 1 : -1;
      let row = `<rect class="arch-hit" x="4" y="${y}" rx="8" width="${w - 8}" height="${dy - 2}" fill="${color(tone)}" fill-opacity="0" stroke="transparent"/>`;
      if (small) {
        row +=
          dot(22, y + 21, i, tone) +
          nodeText(42, y + 26, step.trigger, 14, "text", 650, "start") +
          nodeText(w - 14, y + 26, step.label, 14, tone, 650, "end") +
          nodeText(77, y + 57, lanes[step.src], 14, "text", 550) +
          (step.src === step.dst
            ? arrow(`M145 ${y + 46} h48 v12 h-48`, 145, y + 58, 180, step.kind)
            : arrow(`M139 ${y + 52} H202`, 202, y + 52, 0, step.kind)) +
          nodeText(265, y + 57, lanes[step.dst], 14, "text", 550);
      } else {
        row += dot(30, y + 31, i, tone) + nodeText(51, y + 36, step.trigger, 15, "text", 600, "start");
        const loop = a === b;
        const mid = loop ? a : (a + b) / 2,
          edgeY = y + 43;
        const path = loop ? `M${a} ${edgeY - 8} h45 v14 h-42` : `M${a} ${edgeY} H${b - sign * 3}`;
        row +=
          arrow(path, loop ? a + 3 : b - sign * 3, loop ? edgeY + 6 : edgeY, loop || sign < 0 ? 180 : 0, step.kind) +
          `<circle cx="${a}" cy="${loop ? edgeY - 8 : edgeY}" r="4" fill="${color(tone)}"/>` +
          nodeText(mid, y + 25, step.label, 15, tone, 650);
      }
      art += region(scene, i, row);
    });
    return svg(scene, w, height, art);
  }

  function references(keys) {
    return keys
      .map((key) => {
        const ref = book.references[key],
          range = ref.url.split("#L")[1];
        const loc = range ? " · L" + range.replace("-L", "–") : "";
        return `<a href="${esc(ref.url)}" title="${esc(ref.scope)}" target="_blank" rel="noopener noreferrer">${esc(ref.title + loc)} ↗</a>`;
      })
      .join("");
  }
  function mount(host, id, opts = {}) {
    const def = figures[id];
    if (!host || !def) return false;
    host._archRO?.disconnect();
    host.innerHTML = `<section class="omni-arch-card chapter-guide" data-arch-rendered="${esc(id)}">
      <div class="arch-header"><span class="arch-card-title">${esc(def.title)}</span>
        <button type="button" class="arch-zoom-btn" data-arch-zoom="1">放大 / 导出 SVG</button></div>
      <div class="arch-tabs" role="tablist" aria-label="图解视角">${def.tabs
        .map(
          (tab) =>
            `<button type="button" role="tab" class="arch-tab" data-arch-tab="${esc(tab.id)}">${esc(tab.label)}</button>`,
        )
        .join("")}</div>
      <div class="arch-panel" role="tabpanel">
        <div class="arch-question"><span></span><button type="button" class="arch-layout" hidden></button></div>
        <div class="arch-canvas"></div>
        <div class="arch-key"></div>
        <div class="arch-reading">
          <div class="arch-controls"><strong></strong><div><button type="button" aria-label="上一步">←</button><span></span><button type="button" aria-label="下一步">→</button></div></div>
          <div class="arch-takeaway" aria-live="polite" aria-atomic="true"></div>
        </div>
      </div></section>`;
    const get = (s) => host.querySelector(s);
    const canvas = get(".arch-canvas"),
      tabs = Array.from(host.querySelectorAll(".arch-tab"));
    const [prev, next] = host.querySelectorAll(".arch-controls button");
    let scene,
      index,
      small = canvas.clientWidth < 670,
      useMap = true;
    const layout = get(".arch-layout");
    const select = (n) => {
      index = n;
      const s = scene.steps[n];
      canvas.querySelectorAll("[data-arch-step]").forEach((g, i) => {
        g.setAttribute("aria-pressed", String(i === n));
        g.querySelector(".arch-hit")?.setAttribute("fill-opacity", i === n ? "0.08" : "0");
      });
      get(".arch-controls strong").textContent =
        s.src === s.dst ? scene.lanes[s.src] + " 内部 · " + s.label : stepName(scene, s);
      get(".arch-controls span").textContent = index + 1 + " / " + scene.steps.length;
      prev.disabled = n === 0;
      next.disabled = n === scene.steps.length - 1;
      get(".arch-takeaway").innerHTML =
        `<div>${esc(s.detail)}</div><div><b>为什么这样做</b>${esc(s.reason)}</div><div class="arch-citations">${references(s.refs)}</div>`;
    };
    const draw = () => {
      layout.hidden = !["vllm", "sglang"].includes(scene.id);
      layout.textContent = useMap ? "看交接顺序" : "看模块依赖";
      const render = scene.id === "why" ? landscape : !layout.hidden && useMap ? topology : sequence;
      canvas.innerHTML = render(scene, small);
      select(index);
    };
    const show = (n) => {
      scene = def.tabs[n];
      index = 0;
      tabs.forEach((t, i) => {
        t.setAttribute("aria-selected", String(i === n));
        t.tabIndex = i === n ? 0 : -1;
        t.classList.toggle("active", i === n);
      });
      get(".arch-panel").setAttribute("aria-label", scene.label);
      get(".arch-question span").textContent = scene.question;
      get(".arch-key").innerHTML =
        Object.entries(kinds)
          .filter(([kind]) => scene.steps.some((s) => s.kind === kind))
          .map(([kind, k]) => `<span class="arch-k-${kind}">${k.label}</span>`)
          .join("") + "<span>点选图中编号查看依据</span>";
      draw();
    };
    layout.onclick = () => {
      useMap = !useMap;
      draw();
    };
    prev.onclick = () => select(index - 1);
    next.onclick = () => select(index + 1);
    canvas.onclick = (e) => {
      const item = e.target.closest("[data-arch-step]");
      if (item) select(Number(item.dataset.archStep));
    };
    canvas.onkeydown = (e) => {
      if (!e.target.matches("[data-arch-step]")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select(Number(e.target.dataset.archStep));
      }
    };
    tabs.forEach((t, i) => {
      t.onclick = () => show(i);
      t.onkeydown = (e) => {
        const n = {
          ArrowLeft: (i + tabs.length - 1) % tabs.length,
          ArrowRight: (i + 1) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        }[e.key];
        if (n !== undefined) {
          e.preventDefault();
          show(n);
          tabs[n].focus();
        }
      };
    });
    get("[data-arch-zoom]").onclick = () => {
      const clone = canvas.querySelector("svg").cloneNode(true);
      clone.querySelectorAll("[data-arch-step]").forEach((g) => {
        ["role", "aria-pressed", "data-arch-step", "tabindex"].forEach((a) => g.removeAttribute(a));
      });
      opts.openLightbox?.(clone.outerHTML, def.title + " · " + scene.label);
    };
    show(0);
    if (window.ResizeObserver) {
      host._archRO = new ResizeObserver(() => {
        const w = canvas.clientWidth;
        if (w && small !== w < 670) {
          small = w < 670;
          draw();
        }
      });
      host._archRO.observe(canvas);
    }
    return true;
  }
  window.OMNI_ARCH_DIAGRAMS = {
    ids: Object.keys(figures),
    has: (id) => Object.hasOwn(figures, id),
    mount,
    meta: (id) => (figures[id] ? { title: figures[id].title, guided: true } : null),
    mountAll(root, opts) {
      root.querySelectorAll("[data-arch-id]").forEach((host) => {
        if (!host.dataset.archMounted && mount(host, host.dataset.archId, opts)) host.dataset.archMounted = "1";
      });
    },
  };
})();

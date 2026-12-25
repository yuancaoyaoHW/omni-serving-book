# Omni-Serving-Book v2.0 全面审计与 DeepSeek Gen-2 改版结项报告

- **项目路径**：`omni-serving-book`（15 章正文 + 10 张分步故事板蓝图 + 8 个触感原理微模型 + 6 大交互工程实验室）
- **发布版本**：`v2.0`（Light-First 纸感默认主题 + DeepSeek Ch 02/04 Gen-2 UI/叙事重构 + 三视角全量审计清零）
- **验收基线**：`scripts/build_site.py` 全量重建（`851.7 KiB`，15/15 章，53 项配置，107 条术语，8 条标准因果链 `C1–C8`，14 步追踪，10 组反事实实验，14 份一手证据源）；`node --check` 全部 5 个 JS 模块退出码 `0`；Headless Chrome 跨 **Desktop `1440×900`（全新默认亮色 + 暗色）** 与 **Mobile `390×844`（全新默认亮色）** 实测全绿。

---

## 1. 验收总览指标（Zero-Defect Gate）

| 检查维度 | 实测结果 | 状态 |
| --- | --- | --- |
| 全新首次打开默认主题 | `data-theme="light"` + `github.min.css`，`--text-dim` (`#5d6b7a`) 对比度 `5.12:1`（页面底）/ `5.46:1`（卡片底），全面通过 WCAG AA | PASS |
| 运行时错误（Desktop + Mobile） | Console 错误 `0` · Page 异常 `0` · Network 失败 `0` · HTTP ≥400 `0` | PASS |
| 排版与公式渲染（全 15 章） | `.katex-error` `0` · Mermaid 渲染错误 `0` · 字面 `**` 加粗泄漏 `0` · 未转义 `<summary>` 反引号 `0` · 死链 `0` | PASS |
| GFM 提示框与渐进披露 | 全书 `10/10` 处 `[!NOTE/TIP/IMPORTANT/WARNING]` 渲染为 `.gfm-alert`（原始文本泄漏 `0`）；全书 `50` 处 `<details>`（含 `38` 处 `.ch02-note` 章节渐进披露 + `12` 处附录答案）展开后均无原始 Markdown 泄漏与横向溢出 | PASS |
| 联合证据徽章与过滤弱化 | 全书 `1,793` 个 `.ev-tag` 徽章完整渲染，未转徽章 `[A][B]` / `[A][B][D]` 内联 `<code>` 为 `0`；证据聚焦过滤（`.ev-dim-mode`）实测弱化 `34` 段、高亮 `58` 段、复位后恢复 `0` 弱化 | PASS |
| 10 张 `guideFigure` 故事板蓝图 | `10/10` 挂载、`30/30` 场景 Tab 切换、`10/10` 灯箱 SVG 放大导出、`10/10` 移动端自动垂直堆叠（`.guide-stacked`, `380 px`）全部通过，屏幕坐标系文本重叠与裁切为 `0` | PASS |
| 8 个触感原理微模型（Widgets） | `8/8` 挂载，累计 `117` 次滑块/开关/按钮交互，`0` 处 `NaN`/`Infinity`/`undefined`，`0` SVG 裁切，关键锚点（`Qwen3-Omni 545.4/150.9`、`5884 ms`、`1328²` 质数门控、`U=1` 纯 Ring、`stranded_slots` UAF 锁死、中文词胶囊打断切割）全部通过 | PASS |
| 6 大交互工程实验室（Labs） | `6/6` 校验通过：Lab 1 `#omni-flow` 等轴测 3D 硬件舞台（`784 px` 一屏收纳、`3` 条 `<animateMotion>` 脉动、双视角切换、合并多轨 `.rail`、`2` 组底部折叠抽屉）、Lab 2 `Qwen3-Omni` MPS/Offload 实时联动、Lab 5 S1–S14 播放步进、Lab 6 标准 `C1–C8` 全覆盖 | PASS |
| 响应式零横向溢出 | Desktop `1440×900`（亮/暗主题、全 15 章开合 `<details>` 含 Ch 09、全 6 Lab）溢出 `0 px`；Mobile `390×844`（顶栏 `390 px` 主题切换 `[350,382]` 与 GitHub `[313,345]` 全在屏内、全 15 章、全 6 Lab 含 Lab 4 `mixfusion`）溢出 `0 px` | PASS |

---

## 2. 三视角审计问题闭环清单

### 2.1 事实、数学与架构口径审计（Fact / Math / Spec）
- **P0-1（声学不对称归因）**：明确区分 **Qwen3-Omni** 视频基准输出音频均值 `545.4` token vs 文本 `150.9` token（`3.6×`）与单请求输入 `841.6` token；在 Ch 01、Ch 02、`codec-dual-ar` 蓝图与 `rvq-asymmetry` 微模型全部对齐。
- **P0-2（输入 AuT 与输出 Codec 压缩比边界）**：全面厘清输入端 **AuT**（`16 kHz / 1280:1 / 80,000 samples → 63 frames`）与输出端 **EnCodec / RVQ / Code2Wav**（`24 kHz / 1920:1`），在 `causal-specimen`、`rvq-asymmetry`、`S3` 追踪步骤及 Ch 00B/01/04 完整同步。
- **P0-4（Sequence Parallel 维度与型号归因）**：在 Ch 07 与 `sp-cuda-vs-ascend` 中精确区分 `4×H100 1536²`（`2.87× / 4.54×` 对应 `Ulysses=2 + CFG=2`）与 Hybrid USP（`Wan2.2 USP2+HSDP: 1.45×`）及 Ascend `910B1` 混分 `-5.8%`。
- **P0-5 / P1-2（MixFusion 切块口径与单调安全）**：统一三图混分（`10,240 vs 12,288` 相对补零省 `16.7%`、避免相对真值 `+20.0%` 填充开销，`10` 块）与 H200 四图实测（`11` 块，`-13.7%`），并在 `mixfusion-gcd` 与 Lab 4 补齐 `1328²`（`83²=6889` 素数陷阱）门控拒绝演示。
- **P0-6 / P0-7 / P1-6–P1-9（系统不变量与标准因果链 `C1–C8`）**：在 `scripts/build_site.py`、`docs/labs.js`、`docs/widgets.js` 及全书 15 章统一 `C1–C8` 因果主链编号、`VLLM_OMNI_ASYNC_OUTPUT_TIMEOUT=600.0 s`、`S7` `-96.5%`、Ch 04 `5884 ms` 基线与 `c=64` 批步占空比（`20%–26%`）、Ch 07 `U=1` 纯 Ring 边界与 Lab 3 非单调切换的 `[D]` 估算口径。

### 2.2 视觉设计、平台基础设施与交互体验审计（UI / UX / A11y）
- **默认亮色纸感主题（Light-First）**：`docs/index.html`、`docs/app.css` 与 `docs/app.js`（`omni26_theme_v2`）全面切换默认 `data-theme="light"` 与 `github.min.css`，调优 `--text-dim`（`#5d6b7a`）确保纸感底色上的 WCAG AA 可读性，保留完整暗色切换。
- **去 AI 装饰化与无障碍增强**：替换顶栏/侧栏所有 6 个 Lab 入口与控制按钮的字符图标为 `16×16` 线性 SVG，为所有纯图标按钮补齐 `aria-label`，统一 GPU 合成 `150–180 ms` 动效并遵循 `prefers-reduced-motion`。
- **联合证据徽章与 GFM 提示框解析器**：`docs/app.js` 完整支持 `[A][B]`、`[A][B][D]` 等联合证据代码段解析与分段弱化（`.ev-dim-mode`），并将全部 `[!NOTE/TIP/IMPORTANT/WARNING]` 块渲染为语义化 `.gfm-alert` 卡片。
- **移动端 `390×844` 零溢出**：重构顶栏弹性布局确保主题切换与 GitHub 入口完全在屏内，所有实验室栅格切换 `minmax(0, 1fr)`，内联代码/表格/KaTeX 均加防撑破保护，Back-to-Top 避让右栏。

### 2.3 DeepSeek Gen-2 交互组件与 Ch 02/04 叙事风格升级
- **10 张 `guideFigure` 分步故事板蓝图（`docs/arch_diagrams.js`）**：全部 10 张蓝图重构为 `guided: true` 3 场景 Tab（共 30 个场景视图）+ 编号分步图解（左侧大号步骤标题 + 2 行精炼说明，右侧三色语义微图，`<670 px` 经 `ResizeObserver` 自动切换 `380 px` 垂直堆叠），搭配无框沉静 `.arch-takeaway` 与 Lightbox SVG 导出。
- **8 个触感原理微模型（`docs/widgets.js`）**：引入 DeepSeek Gen-2 具象视觉原语——`rvq-asymmetry` 16 槽离散 RVQ 砖块条与 AuT/EnCodec 双方向切换、`mixfusion-gcd` 1D 物理切片比例条与虚线 PAD 浪费区、`comm-tier-router` 16×64 KiB 可点击槽位网格与红斜线 `stranded_slots` GPU UAF 故障注入、`fullduplex-bargein` 中文词胶囊实时打断切割器（绿已听 / 橙在途丢弃 / 灰取消 + `cancel @ t` 红线）。
- **旗舰 Lab 1 等轴测 3D 工作台（`docs/labs.js` + `docs/layer-lab.css`）**：在 `<section id="omni-flow">` 上构建径向柔光 + `16 px` 点阵舞台、纯 SVG 等轴测 3D 硬件芯片（钴蓝 Thinker / 琥珀 Talker / 碧青 Code2Wav / 紫罗兰 DiT/Coordinator）、`<animateMotion>` 数据流脉动、`数据路径` / `资源/GPU映射` 双视角切换、多轨合并 `.rail` 与底部双折叠抽屉，进入 Lab 1 自动收起右栏以全宽展示。
- **Ch 00–12 叙事逻辑与渐进披露重构（`textbook/*.md`）**：消除全书各章开头 70–100 行元信息与速查表墙，改为以「尖锐问题标题 → 一句白话黑体结论 → 具象运行故事 → 易混边界澄清 → 早期故事板蓝图」开篇，将版本元信息、系统坐标、速查表与源码符号核对无损收纳进 `38` 个 `.ch02-note` 折叠块中；最终 QA 同步清除 13 处 `<summary>` 原始反引号与 Lab 1 `β_a` 下标排版瑕疵。

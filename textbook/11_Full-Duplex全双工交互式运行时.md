# 第 11 章：Full-Duplex 全双工交互式运行时

## 1. 用户在第 2.8 秒突然打断模型，系统怎么知道“哪几个字真进了他耳朵”？

**同一段回复有三种进度：模型已生成多少，服务端已送出多少，播放器实际播了多少。** 取消时，系统要能识别属于旧回复的迟到数据。更新历史时，系统还需要将已播放音频与文本对齐。[交互运行时及工程附录](https://www.sglang.io/blog/omni-interactive-runtime) `[B]`

假设助手正在播报「好的，今天北京气温 23 度，午后有微风，出门记得带件薄外套……」。用户在 2.8 s 时说“不用说穿衣了，直接看明天下不下雨”。将同一条回复的进展映射到语音时间轴，下面是一种可能状态。`[D]`

$$t_{\text{play}} \;(\text{已播放}) \le t_{\text{emit}} \;(\text{已送出}) \le t_{\text{gen}} \;(\text{已合成})$$

- **语音已合成（$t_{\text{gen}}$）**：已经合成到「出门记得带件薄外套」甚至下一句；
- **服务端已推流（$t_{\text{emit}}$）**：音频包已经发到「午后有微风」；
- **用户耳朵真听到（$t_{\text{play}}$）**：扬声器才刚刚播完「今天北京气温 23 度」（若中途因弱网插了空缓冲静音，静音时段还**绝不能**算进 音频播放进度！）。

真实对话远不止打断（**Barge-in**）：用户边听边点头说“嗯、对”（**Backchannel / 附和**）时模型不该闭嘴；用户转头跟同事说两句（**Side-talk**）或电视传来**背景人声**时系统不能误杀；后台还在跑慢思考或异步工具时话题可能早就变了 `[B]`。

**两个最容易混淆的边界**：
- **文本历史与模型状态**。级联系统可用对齐和识别推断听到的前缀，轮次式系统按实现截断，原生模型的缓存和状态回滚则要看后端支持。送达不代表已经播放。[模型能力说明](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/full_duplex_guide.md?plain=1#L594-L596) `[B]`
- **也别把 MiniCPM-o 4.5 的 `1 s` 自然出块当成网络积压**：那是模型原生输出节拍；若播放器把刚落地的 `1 s` 误判为堆积并立刻加速追赶，用户就会听到周期性忽快忽慢的诡异变调 `[B]`。

<details class="ch02-note">
<summary>本章导读定位、系统坐标、证据分级与 60 秒全双工速查卡</summary>

- **全栈坐标与上下游**：`L3 · SGLang-Omni SPG/通信/全双工` · 上游 [08 SPG 拓扑理论与部署决策第一性原理](./08_SPG拓扑理论与部署决策第一性原理.md) · [09 SGLang-Omni 源码调用链与 Pipeline 内部机制](./09_SGLang-Omni源码调用链与Pipeline内部机制.md) · [10 四层放置感知通信平面与 Dual-AR CUDA Graph](./10_四层放置感知通信平面与Dual-AR_CUDA_Graph.md) → **本章** → 下游 [12 vLLM-Omni 与 SGLang-Omni 十维架构对决与口径审计](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md) · [附录 全模态推理系统工程实战与推演手册](./附录_全模态推理系统工程实战与推演手册.md)。
- **核心因果主链**：跨轮会话保持状态 → 旧回复的在途内容需按身份作废 → 已播放进度决定历史截断的依据 → 可靠回复与可覆盖的进度反馈分开排队。
- **反事实警示**：只清队列会漏掉已取出但尚未发布的内容。只看服务器时间会高估已播进度。反馈环两端若都阻塞写入，还可能互相等待。`[B][D]`
- **证据分级约定**：`[A]` 官方源码/配置直证 · `[B]` 官方论文/技术报告/博客/文档（`sglang.io/blog/omni-interactive-runtime`, 2026-10-20 及 Engineering Appendix） · `[C]` 第三方/社区基准对照（含公开基线 Full-Duplex-Bench、`benchmarks/duplex`、`gavinlaw/sglang-omni-fdb-native-runs`） · `[D]` 基于一手参数的工程推导/分析估算（含失效模式证明与队列死锁推演） · `[U]` 未公开/演进中/404 标注（含小样本统计噪声边界）。

| 维度 | 核心机制与实证锚定 | 证据 |
| :--- | :--- | :---: |
| **三层统一运行时** | **`Graph`**（能力节点 + 数据/控制/反馈有类型边）$\to$ **`Persistent Session`**（跨轮次跨取消持久生命周期 + 连续 unit 节拍）$\to$ **`Model Execution (SPG)`**（完全复用第 08–10 章）。 | `[B]` |
| **三条路线统一接入** | 经单一 **`/v1/realtime`** 协议承载：① Native Full-Duplex（MiniCPM-o 4.5 / Nemotron VoiceChat 11B / PersonaPlex 7B）；② Turn-Based（Qwen3-Omni + VAD/Smart Turn）；③ Cascaded（Qwen3-ASR-1.7B → Qwen3/Qwen3.8-27B → Qwen3-TTS + ForcedAligner + Smart Turn v3）。 | `[B]` |
| **工程机制 1：取消与识别** | 客户端按能力发送 `response.cancel`。服务端区分内部 turn 和外部 `response_id`，历史截断则按 `item_id` 指定。 | `[A]` |
| **工程机制 2：3 级历史提交** | 严格区分生成 / 发出 / 真实播放（空缓冲静音不计入）；级联 3 级回退：**① `Qwen3-ForcedAligner-0.6B` 词级对齐 + 播放时间 $\to$ ② 残句 ASR 口语单位匹配（`"3"`≡`"three"`）$\to$ ③ 服务端已发送上限 / 完整句边界回退**。 | `[B]` |
| **工程机制 3：破环路死锁** | 有类型边语义分离：进度反馈边强制 **`drop-oldest`（新覆盖旧、永不反压生产者）**；回复内容与关键控制边维持可靠有序语义。 | `[B]` |
| **工程机制 4：时间轴调度** | 原生模型据自然出块节拍追赶播放。级联参考实现以约 1 s 的发送提前量控制出站节奏，已合成但未发出的内容仍可排队。 | `[B]` |
| **单卡 H200 实验** | MiniCPM-o 的重叠处理恰当率为 85.6%。Qwen3-Omni 的背景人声干扰时继续说话率为 0%，UTMOS 为 4.47。27B 级联的回复依据充分率为 87.2%，停止延迟均值 0.17 s。级联容量测试在 16 路达到配置准入上限。 | `[B][C]` |

</details>

---

## 2. 一套 `/v1/realtime` 协议，怎么同时托住原生、轮次与级联三条路线？

[官方运行时设计](https://www.sglang.io/blog/omni-interactive-runtime)用 Graph 说明各能力如何连通，用 Persistent Session 管理跨轮状态。底层组件的放置交给 SPG。同一 `/v1/realtime` 入口可以接多种实现，各自可用的控制事件与实时判据有所不同。`[B]`

| 对比维度 | 1. Native Full-Duplex（原生全双工） | 2. Turn-Based Multimodal（轮次式多模态） | 3. Cascaded（级联交互系统） |
| :--- | :--- | :--- | :--- |
| **代表模型 / 组合** | MiniCPM-o 4.5（音视频）、Nemotron VoiceChat 11B、PersonaPlex 7B | Qwen3-Omni-30B-A3B-Instruct + 外部 VAD / Smart Turn | Qwen3-ASR-1.7B $\to$ Qwen3 / Qwen3.8-27B $\to$ Qwen3-TTS + Qwen3-ForcedAligner-0.6B |
| **交互控制权归属** | **模型自身端到端决定**何时倾听、插话或让出话语权 | **外部控制器**凭 VAD / 语义端点 / 应用信号决定轮次与打断 | **外部控制器**跨多个独立微服务协调轮次、打断、播放进度与对齐 |
| **执行与状态节拍** | 连续输入单元推进常驻状态 $s(t) \to s(t+1)$；单单元可只更新状态而不吐语音 | 每个完整用户轮次触发一次生成；生成期间持续 `Admit + buffer` 新入站流 | 各组件按各自速率流式推进，通过异步管道传递中间文本与音频块 |
| **代表性权衡** | 保留重叠语音和背景线索，持续监听需要算力 | 可独立调节轮次策略，需核对被截断的上下文 | 可分别升级组件，文本中间态可能丢失副语言线索，分句合成易有韵律漂移 |

**三层正交抽象把纠缠在一起的问题彻底拆开** `[B]`：
1. **Layer 1 · Graph（编排层）**。能力节点用适配器接入模型或外部服务。内容流、轮次结束、语音开始和反向进度各有交付语义。可按部署配置改变轮次检测策略，实验报告所列的轮次式和级联基线使用 VAD。
2. **Layer 2 · Persistent Session（持久会话层）**：回复自然结束或被打断**均不销毁 Session**；各组件只拥有自己理解的状态（底层管 KV/声学缓存，Dialog 管对话历史）；连续输入节拍（如 MiniCPM-o `1 s` 块）把调度锚定在物理时间轴上，显式权衡批处理吞吐与交付新鲜度截止期。
3. **Layer 3 · Model Execution（SPG 层）**。在阶段、进程与设备三层上安排计算与通信，按载荷选择实际可用的传输方式。

```arch:sglang-fullduplex
```

---

## 3. 四个绕不开的实时深坑：从串音、幻觉、死锁到语音畸变

把语音助手跑通 Demo 很容易，但要在高并发、频繁插话与弱网抖动下保持清醒守礼，必须跨过四个分布式实时深坑（Engineering Appendix 实证解法）`[B]`：

### 3.1 取消当前回复，为什么还要检查迟到数据的身份？

考虑一种可能的竞态 `[B][D]`：$t_0$ 时刻 TTS Worker 刚从输入队列 `pop` 出旧回复 $R_1$ 第 4 句正在 GPU 合成（**已不在任何队列中，处于 in-flight 在途状态**）；$t_1$ 用户插话，控制器清空全部队列并启动新回复 $R_2$；$t_2$ TTS 算完吐出 $R_1$ 第 4 句，长驱直入插播进 $R_2$ 开头！

**取消当前回复，识别迟到的旧数据。** 服务器按内部 turn 丢弃被打断的结果，客户端知道音频属于哪条 `response_id`，就能丢弃对应缓冲。外部取消事件针对当前回复，不能把内部的“取消 $R_1$”直接写成对外协议。[事件分派](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/protocol.py#L266-L273)、[turn 与回复映射](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/session_bridge.py#L526-L538) `[A]`

例如，在 `session.updated` 中确认 `supports_cancel` 后，可发送一个独立的 WebSocket 事件。服务端结束状态以 `response.done` 为准。

```json
{"type":"response.cancel","event_id":"evt_stop_1"}
```

[参考客户端](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/full_duplex_guide.md?plain=1#L594-L596)在 PersonaPlex、Nemotron VoiceChat 等不支持取消的部署上只能本地静音。服务器可能继续生成。不能把本地没声音当成后端资源已经释放。`[B]`

### 3.2 播放进度如何映射成可保留的文本前缀？

支持 `supports_truncate` 的会话可以另发截断事件。使用服务端给出的真实 `item_id` 与内容索引，`audio_end_ms` 表示这段回复已播放的音频毫秒数。示例假设实际播出 2,800 ms，播放器空缓冲的停顿不计入。[公共事件字段](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/schema.py#L320-L324)、[截断字段](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/schema.py#L356-L360) `[A]`

```json
{"type":"conversation.item.truncate","event_id":"evt_cut_1","item_id":"item_0","content_index":0,"audio_end_ms":2800.0}
```

[会话桥接层](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/serve/realtime/session_bridge.py#L383-L392)按 `item_id` 查找内部 turn。未知条目会报 `item_not_found`。取消和截断是两个动作，前者停止当前回复，后者修订指定条目的历史。`[A]`

[官方实验的工程附录](https://www.sglang.io/blog/omni-interactive-runtime)说明，轮次式 Qwen3-Omni 在未获播放反馈时可能保留生成内容。对于级联路径，[会话指南](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/docs/developer_reference/full_duplex_guide.md?plain=1#L1600-L1604)将客户端报告限制在服务端已发送位置以内。下表按可用信息归纳处理方式，具体取决于是否配置了词级对齐和残句识别。`[B]`

| 回退层级 | 触发条件 | 核心组件与对账机制 | 为何缺一不可 / 适用边界 |
| :--- | :--- | :--- | :--- |
| **Tier 1 · 词级对齐** | 已合成的音频具备有效对齐结果 | 将客户端播放位置和 ForcedAligner 的词尾时间戳比较，只保留截止点之前结束的词。 | 对齐器只能说明词在音频中的位置，无法单独证明客户端听到了哪些词。 |
| **Tier 2 · 残句识别** | 句子在合成完成前中断，缺少完整对齐且配置了残句 ASR | 识别可用片段，按口语单位匹配原句中得到支持的最长前缀。 | 数字 3 和口语 three 可在规范化后匹配。ASR 仍可能发生错识。 |
| **Tier 3 · 句界回退** | 没有细粒度对齐或识别依据 | 回退至已知完整句边界。缺少客户端反馈时，按已发送位置设置上限。 | 发送上限可能超过播放进度，无法据此确认真实听到的词。 |

### 3.3 坑三 · 反向回传进度为何会锁死整条会话？—— `drop-oldest` 非阻塞反馈边

加上“客户端播放进度 $\to$ 对齐器 $\to$ Dialog”的回传路径后，流水线变成了**带环有向图**。如果所有边都用“满则反压阻塞”的有界队列，就可能发生循环等待：下游出站反馈队列满而阻塞等 Dialog 消费旧进度，无法读取前向回复；Dialog 前向输出队列满而阻塞等下游消费回复，无法去读反向反馈——双向锁死 `[B][D]`！

```mermaid
flowchart LR
    subgraph DEADLOCK["反例: 全部采用阻塞有界队列 → 环路死锁"]
        direction LR
        D1["Dialog / LLM\n(前向输出队列已满, 阻塞等待下游消费)"] -->|"阻塞写: 回复流 (满)"| P1["TTS / Player / Aligner\n(反向进度队列已满, 阻塞等待上游消费)"]
        P1 -->|"阻塞写: played_progress (满)"| D1
    end

    subgraph SAFE["SGLang-Omni 解法: 有类型边语义分离"]
        direction LR
        D2["Dialog / LLM"] -->|"可靠有序边 (不可静默丢弃)\n回复内容与取消信号"| P2["TTS / Player / Aligner"]
        P2 -.->|"drop-oldest 非阻塞覆盖边\n新 played_progress 直接覆写旧值"| D2
    end
```

**同一轮的累计进度可以覆盖，取消信号与正文不能随意丢弃。** 例如，同一段音频的已播进度从 2.1 s 增至 3.4 s，旧值就可以被替代。采用 `drop-oldest` 的有界反馈边在队列满时移除最旧更新，打断上图中的循环等待。跨回复数据要分别识别。[工程附录的反馈策略](https://www.sglang.io/blog/omni-interactive-runtime) `[B][D]`

### 3.4 坑四 · 模型时间轴与人耳时间轴怎么调和？—— 实时音频调度与语音连续性

总原则：**等待音频播放绝不可阻塞入站媒体流或控制事件** `[B]`：
1. **原生全双工**：采用有界缓冲 + 轻微加速追赶 + 超限跳帧保新鲜度，但**追赶基线必须对齐模型自然出块**（如 MiniCPM-o `1 s` 块）防变调 `[B]`；
2. **级联路径**。客户端通常原速播放。[DeliveryPacer](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/session_delivery.py#L57-L94)持有尚未交出的内容，并以首包释放后的墙钟为基准[控制放行节奏](https://github.com/sgl-project/sglang-omni/blob/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/pipeline/session_delivery.py#L183-L215)。官方实验约 1 秒的提前量约束发出进度。已合成的音频仍可能排在队列里，取消时白算多少需要单独统计未发送缓冲和仍在运行的计算。`[A][B][D]`
3. **可朗读规范化与跨句连续性**：送 TTS 前剥离 Emoji / Markdown / URL 并保留展示原文与字符偏移映射；诊断分句声线漂移遵循“原始音频 → 句边界切分 → 播放时序”三层剥离，跨句保留声学状态时必须清晰划分“**单回复级状态**”与“**全会话级状态**”，把编码器、语音生成器、Codec、输出缓冲与 KV Cache 纳入统一清理契约 `[B]`。

拖动下方打断时刻，区分已播、在途和尚未送出的音频。模拟器使用示意词界，真实截断还取决于反馈精度、对齐结果和部署能力。

```widget:fullduplex-bargein
```

---

## 4. 单卡 H200 实测：为什么没有“全能冠军”，只有场景最优解？

[Full-Duplex-Bench 实验与表下注释](https://www.sglang.io/blog/omni-interactive-runtime)在相同 SGLang-Omni 版本、每套系统各一张 H200 的条件下比较四种部署。交互行为和听感基于单会话录音，容量另做并发扫描，每档运行 128 个会话。下表按原实验分别列出，不表示所有分数同时在该系统的最高并发下取得。`[B][C]`

| 评测维度 | 具体指标 | MiniCPM-o 4.5<br>(Native Full-Duplex) | Qwen3-Omni<br>(Turn-Based + VAD) | Cascade<br>(Qwen3.8-27B, no-think) | Cascade 消融<br>(Qwen3-4B-Instruct) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **交互行为** | 用户真实打断时响应率 $\uparrow$ | `56%` | **`96%`** | `72%` | **`96%`** |
| *(Full-Duplex-Bench)* | 附和（Backchannel）时继续说话率 $\uparrow$ | **`96%`** | `56%` | `76%` | `56%` |
| | 用户对旁人说话时继续说话率 $\uparrow$ | **`64%`** | `0%` | `24%` | `0%` |
| | 背景人声干扰时继续说话率 $\uparrow$ | **`84%`** | `0%` | `12%` | `0%` |
| | 重叠语音处理恰当率（LLM Judge）$\uparrow$ | **`85.6%`** | `51.0%` | `54.2%` | `53.1%` |
| | 模型评判的回复依据充分率（Grounded Reply）$\uparrow$ | `66.3%` | `60.7%` | **`87.2%`** | `71.9%` |
| | 停止 / 响应延迟均值（Stop / Response Latency）$\downarrow$ | `1.61 s` / `2.59 s` | `0.25 s` / `1.13 s` | **`0.17 s`** / `1.32 s` | `0.20 s` / **`1.06 s`** |
| | 停顿期抢话率（合成语音 / 自然语音）$\downarrow$ | `30%` / `40%` | **`10%` / `10%`** | `10%` / `40%` | `10%` / `60%` |
| | 2 秒内接话率 $\uparrow$ | `80%` | **`100%`** | `90%` | `90%` |
| **单卡 H200 容量** | 满足实时 SLA 的并发会话数 $\uparrow$ | `8` | `2` | **`16`**<sup>1</sup> | **`16`**<sup>1</sup> |
| **听感质量** | 漏读率（Omission Rate, ASR 校验）$\downarrow$ | `6.0%` | `6.1%`²（去长尾 `0.8%`） | **`0.4%`** | `0.6%` |
| | 自然度预测分（UTMOS）$\uparrow$ | `4.17` | **`4.47`** | `4.24` | `4.20` |
| | 声线一致性（Voice Consistency, 3 s 等长窗）$\uparrow$ | `76.2` | **`83.6`** | `67.9` | `67.3` |

> **实验口径** `[B]`
> ¹ 两个级联配置都达到 16 路准入上限。在这个负载下，27B 和 4B 的 p90 RTF 分别为 0.80 与 0.85，p90 TTFA 分别为 1.3 s 与 0.3 s。实验没有给出饱和时的最大容量。
> ² Qwen3-Omni 有 `8` 条超 5 分钟长回复在 **`327.7 s`** 时语音提前停止而文本继续生成；剔除后漏读率由 `6.1%` 骤降至 **`0.8%`**。

<details class="ch02-note">
<summary>核对 Full-Duplex-Bench 评测口径、实时 SLA 判据与统计噪声边界</summary>

- **公开复现资产**：基于 **Full-Duplex-Bench v1.5**（每类 `25` 对样本）与 **v1.0**（每子集 `10` 条样本）单会话录制评估；脚本与录音公开于 `benchmarks/duplex` 及 Hugging Face `gavinlaw/sglang-omni-fdb-native-runs` `[B][C]`。
- **统计噪声透明警示 `[B][C][U]`**：在 25 样本/类（v1.5）与 10 样本/子集（v1.0）规模下，单指标采样噪声幅值约 **`20`** 与 **`30` 个百分点**，应看大幅度结构性差距，勿过度解读几个百分点波动。
- **单卡 H200 实时容量扫频（128 会话/档）SLA 定义 `[B]`**：Native 全双工要求单个输入 unit 处理超 **`1 s`** 记 `late`，SLA 为 **`late 率 ≤ 1%`** 且 `0` 失败；Turn-Based / Cascaded 要求 **`p90 RTF < 1`** 且 `0` 失败。

</details>

### 4.1 三条选型规律与下一代演进方向

这组结果适合确定下一轮验证的优先级。正式选型还需用目标业务的输入分布、打断策略和尾延迟目标复测。`[D]`

1. **原生全双工**。MiniCPM-o 4.5 在背景人声时继续说话率为 84%，重叠处理恰当率 85.6%。面对真正的中断，响应率 56%，平均停止耗时 1.61 s。若首要任务是容忍嘈杂背景，要同时检查真正中断时的体验。
2. **轮次式**。Qwen3-Omni + VAD 在样本中的 UTMOS 为 4.47，声线一致性为 83.6，停止延迟均值 0.25 s。旁人与背景语音两类场景中继续说话率均为 0%，需核对误触发。
3. **级联**。27B 配置的回复依据充分率 87.2%，这是评判模型在该测试集上的结果，不能等同于真实客服业务准确率。平均停止延迟 0.17 s 也不能代替 p95。用 4B 另做消融时依据分为 71.9%，平均响应耗时低 0.26 s。这两次独立运行没有证明在线热切换。[对照和消融](https://www.sglang.io/blog/omni-interactive-runtime) `[B][D]`

直面当前两大短板（粗粒度外部打断难分“嗯哼”附和、分句韵律漂移），SGLang-Omni 锚定了三大下一代演进方向 `[B]`：① **围绕交互时序调度**（结合 unit 节拍、队列积压与客户端播放提前量 headroom 动态封顶超前生成）；② **主对话与后台慢思考/工具无缝协同**（裁决慢任务晚到但话题已变时的状态归属）；③ **超长会话跨模态状态窗口化**（文本历史、视觉观测、声学缓存与 KV Cache 协同滑动回收）。

---

## 5. 第三篇总结与下篇导读

从 [第 08 章](./08_SPG拓扑理论与部署决策第一性原理.md) 到本章，我们完整走完了 SGLang-Omni 的四级技术阶梯：

- **理论与部署层（第 08 章）**。从同步、瓶颈与常驻状态出发，分开评估副本数、MPS 和权重共享的可行性。
- **执行与编排层（第 09 章）**。从请求准入到首包后的异常路径，核对请求身份和资源生命周期。
- **传输与计算层（第 10 章）**。普通张量按放置选路，分页 KV 另有 TP 与 CUDA IPC 限制。S2 Pro 的 2.27× 来自统一单图加全模型编译，计主干吞吐。
- **交互层（本章）**。区分取消、截断、发送节奏和真实播放进度。

接下来，如何对齐两套框架的工作负载、设备与指标再做判断？见[第 12 章](./12_vLLM-Omni与SGLang-Omni十维架构对决与口径审计.md)。

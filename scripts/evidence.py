"""Fixed source coordinates used by the reader, diagrams and experiments."""

VLLM = "cf03eb5b94b1f95eef495e5d27ebedd81c01288d"
SGLANG = "a75eaf948027a14a34fbf9a7766bf1a8d9d06a48"
V = f"https://github.com/vllm-project/vllm-omni/blob/{VLLM}/"
S = f"https://github.com/sgl-project/sglang-omni/blob/{SGLANG}/"
Q = "https://huggingface.co/Qwen/Qwen3-Omni-30B-A3B-Instruct/blob/12a3ac6661e685620bbc6616b7217b26469a81dd/config.json"
T = "https://arxiv.org/html/2610.09307v1"
P = "https://arxiv.org/html/2602.02204v1"
M = "https://arxiv.org/html/2509.17765v1"


def source(title, url, scope):
    return dict(title=title, url=url, scope=scope)


def code(repo, title, path, lines, scope):
    return source(title, repo + path + ("?plain=1" if path.endswith(".md") else "") +
                  "#L" + lines.replace("-", "-L"), scope)


REFERENCES = {
    "paper": source("vLLM-Omni 原论文", P, "2026-02 · 图 2 的模型结构与图 7 的时间分解"),
    "ratio": source("Qwen3-Omni 时间分解", P+"#S4.SS2", "图 7 · 视频输入任务的平均输出步数"),
    "report": source("统一运行时技术报告", T, "2026-10 · 表 2 为支持清单，表 3–14 是分项实验"),
    "replicas": source("H100 副本扫频", T+"#S5.T7", "表 6 与表 7 · Fixed-Len-2500/900，2 卡与 3 卡"),
    "perf": source("Qwen-Image 性能表", T+"#S5.T9", "表 9 · H100、分辨率、并发与并行配置"),
    "sweep": source("Qwen3-Omni 优化实验", "https://vllm.ai/blog/2026-07-01-qwen3-omni-optimization", "图 5 与图 7–9 · 局部时间线和三卡 Seed-TTS EN 扫频"),
    "qconfig": source("Qwen3-Omni 检查点", Q, "30B-A3B-Instruct · 16 组码本，5 层预测器"),
    "model": source("Qwen3-Omni 技术报告", M+"#S2", "§2 · 12.5 Hz、AuT、Talker 与 Code2Wav"),
    "encodec": source("EnCodec 论文", "https://arxiv.org/pdf/2210.13438#page=3", "第 3 页 · 24 kHz 版本每秒 75 步"),
    "mixPaper": source("MixFusion 论文摘要", "https://doi.org/10.1145/3774934.3786420", "PPoPP 2026 · 含缓存和 SLO 调度的完整系统"),
    "mixBlog": source("MixFusion 工程测量", "https://vllm.ai/blog/2026-12-07-mixfusion", "四图单步、HTTP 回放、12 请求排队追踪分别统计"),
    "spg": source("SPG 拓扑与实验", "https://www.sglang.io/blog/spg-topology", "单 H200 · 匿名基线与三副本实验分开解读"),
    "duplex": source("Full-Duplex-Bench", "https://www.sglang.io/blog/omni-interactive-runtime", "单 H200 · 行为、听感和并发容量的不同口径"),
    "dualBench": source("Fish S2 Pro 消融", "https://github.com/zhaochenyang20/Awesome-ML-SYS-Tutorial/blob/f11e8dee54a11b3d382208eabe7633745c1578ff/torch/cuda-graph/readme-2.md?plain=1#L1-L11", "维护者记录 · 主干吞吐，不含声码器"),
    "orch": code(V,"Orchestrator 默认值","vllm_omni/engine/orchestrator.py","123-143","环境变量与事件驱动默认值"),
    "pool": code(V,"副本故障处理","vllm_omni/engine/orchestrator.py","2136-2170","共享权重组和独立副本的故障边界"),
    "kvMode": code(V,"扩散 KV 配置校验","vllm_omni/diffusion/data.py","1622-1647","原生分页、旧式收发与前缀缓存限制"),
    "kvRunner": code(V,"KV 导入分支","vllm_omni/diffusion/worker/diffusion_model_runner.py","299-302","原生 KV 模式禁用旧版接收管理器"),
    "native": code(V,"Hunyuan 原生配置","vllm_omni/deploy/hunyuan-image-3-mooncakeconnector.yaml","24-65","原生 MooncakeConnector 生产者和消费者"),
    "legacy": code(V,"Hunyuan 旧版配置","vllm_omni/deploy/hunyuan_image_3_moe.yaml","43-69","旧版 omni_kv_config"),
    "prior": code(V,"GLM-Image 先验 ID","vllm_omni/diffusion/models/glm_image/pipeline_glm_image.py","752-770","消费 prior_token_ids"),
    "gpuPool": code(V,"Mooncake TE 设备池","docs/design/feature/omni_connectors/mooncake_transfer_engine_connector.md","107-116","CPU pinned 与 CUDA GPUDirect 池的条件"),
    "pack": code(V,"KV 序列化","vllm_omni/distributed/omni_connectors/kv_transfer_manager.py","763-773","设备侧打包与回退"),
    "mtp": code(V,"预测器步数","vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py","432-439","由 num_code_groups 减一决定"),
    "projection": code(V,"Talker 侧投影","vllm_omni/model_executor/models/qwen3_omni/qwen3_omni.py","1888-1911","文本和多模态位置分开投影"),
    "profile": code(V,"Qwen3-Omni 默认部署","vllm_omni/deploy/qwen3_omni_moe.yaml","20-135","基础配置与 CUDA 平台覆盖项要合并读取"),
    "step": code(V,"扩散调度输出","vllm_omni/diffusion/sched/interface.py","280-305","周期调度契约及顶层字段"),
    "async": code(V,"异步图像回传","vllm_omni/diffusion/executor/multiproc_executor.py","923-938","区分计算完成和输出可读"),
    "mixGate": code(V,"MixFusion 准入","vllm_omni/diffusion/mixfusion/scheduling.py","37-51","块长取最严格下限，块数按图数加权"),
    "mixSetup": code(V,"MixFusion 能力检查","vllm_omni/diffusion/mixfusion/setup.py","54-164","分页模式拒绝，SP 与并行 CFG 阻止打包"),
    "overlap": code(V,"Ulysses 重叠判定","vllm_omni/diffusion/attention/layer.py","1437-1517","均分按单块判断，显式分块另验头数"),
    "hccl": code(V,"HCCL 通信组校验","vllm_omni/diffusion/distributed/parallel_state.py","613-631","显式 mode 3 与重叠的版本限制"),
    "vDuplex": code(V,"中断后的历史校准","docs/serving/realtime_duplex_api.md","93-110","Qwen3-Omni 可选速率或 ASR 前缀校准"),
    "vAck": code(V,"MiniCPM 取消与回滚","docs/serving/realtime_duplex_api.md","708-734","自动应答、播放 ACK 与 KV"),
    "weights": code(S,"IPC 权重共享白名单","sglang_omni/utils/ipc_weights.py","323-420","仅审计的架构会被运行时拒绝"),
    "mps": code(S,"同卡 MPS 与权重共享","docs/basic_usage/process_topology.md","125-154","内核并发和显存去重是独立能力"),
    "cycle": code(S,"Cosmos3 循环拓扑","sglang_omni/models/cosmos3/umm_config.py","40-98","控制器分派和跨进程回边"),
    "backlog": code(S,"积压驱逐","sglang_omni/pipeline/coordinator.py","1608-1665","优先结束读端空闲最久的流"),
    "speechError": code(S,"语音 SSE 错误","sglang_omni/serve/speech_streaming.py","223-253","部分音频与 discard 标记"),
    "ipc": code(S,"池化 IPC 写入","sglang_omni/relay/cuda_ipc.py","1051-1062","普通张量写入池需要设备拷贝"),
    "ipcCancel": code(S,"槽位取消与失败","sglang_omni/relay/cuda_ipc.py","1125-1133","取消会隔离槽位，但不自动标记 Relay 失败"),
    "ipcRead": code(S,"池化 IPC 读出","sglang_omni/relay/cuda_ipc.py","1239-1246","普通消息的目标端复制"),
    "kvSend": code(S,"分页 KV 发送约束","sglang_omni/comm/engine.py","460-479","仅 CUDA IPC 且 TP 相同"),
    "kvPages": code(S,"注册分页池","sglang_omni/relay/cuda_ipc.py","1344-1392","KV 页与普通消息槽分开管理"),
    "fish": code(S,"Fish S2 Pro 采样","sglang_omni/models/fishaudio_s2_pro/sglang_model.py","454-508","语义采样与残差 argmax"),
    "truncate": code(S,"播放截断事件","sglang_omni/serve/realtime/schema.py","320-360","event_id、item_id、content_index、audio_end_ms"),
    "pacer": code(S,"音频发送时间线","sglang_omni/pipeline/session_delivery.py","183-215","限制发送提前量，不限定生成量"),
}

# References for individual handoffs in the architecture reader.
_QV = "vllm_omni/model_executor/"
_QS = "sglang_omni/models/qwen3_omni/"
_VP = _QV + "stage_input_processors/qwen3_omni.py"
_ORCH = "vllm_omni/engine/orchestrator.py"
_COORD = "sglang_omni/pipeline/coordinator.py"
_RB = _QS + "request_builders.py"

REFERENCES.update({
    "vPlan": code(V, "阶段定义", _QV+"models/qwen3_omni/pipeline.py", "42-105", "出口、输入依赖与不可重算的 Talker 状态"),
    "vResolve": code(V, "配置合并", "vllm_omni/config/resolver.py", "216-252", "逻辑图和部署覆盖"),
    "vInit": code(V, "副本初始化计划", "vllm_omni/engine/stage_runtime.py", "1013-1068", "本地 LLM 在创建计划时构建引擎配置"),
    "vOutput": code(V, "选择出口", "vllm_omni/entrypoints/async_omni.py", "475-547", "终止阶段与输出集合"),
    "vStart": code(V, "提交与预热条件", _ORCH, "4750-4771", "入口先提交，下游有条件预热"),
    "vWarm": code(V, "下游占位", _ORCH, "4139-4183", "长度占位与上游定位信息"),
    "vWait": code(V, "等待块", "vllm_omni/core/sched/omni_scheduling_coordinator.py", "469-548", "挂起、收块及恢复调度"),
    "vSkip": code(V, "跳过整包转发", _ORCH, "2806-2814", "分块已建立时不重复转交"),
    "vPrefill": code(V, "合并首块", _VP, "788-858", "普通单轮的首个生成词、特殊分支和合并条件"),
    "vRows": code(V, "按位置选行", _VP, "90-109", "多模态占位与其他位置的值来源"),
    "vDecode": code(V, "增量语义", _VP, "864-931", "后续解码分支"),
    "vCodes": code(V, "码本分块", _VP, "1215-1251", "定长窗、尾包、左上下文、转置及展平"),
    "vSlot": code(V, "声码器状态槽", _QV+"models/qwen3_omni/codec_stream.py", "178-236", "连续增量和回退条件"),
    "vEnd": code(V, "出口与阶段终态", _ORCH, "2744-2785", "pending_final_output 的保留条件"),
    "vDrain": code(V, "补发结果", _ORCH, "2859-2866", "补齐终态后的输出"),
    "vRoute": code(V, "本地副本选择", "vllm_omni/engine/stage_pool.py", "1230-1274", "先检查可复用的绑定"),
    "vPin": code(V, "登记与回滚", "vllm_omni/engine/stage_pool.py", "1786-1864", "核对绑定、注册输出处理器、提交和异常路径"),
    "vReserve": code(V, "KV 就绪检查", "vllm_omni/diffusion/sched/base_scheduler.py", "237-290", "预留、复查与提交"),
    "vRelease": code(V, "KV 释放条件", "vllm_omni/diffusion/sched/base_scheduler.py", "686-705", "不支持异步延长释放"),
    "vFence": code(V, "取消轮次", "vllm_omni/engine/duplex/session/engine_session.py", "478-496", "旧轮次标识与新 epoch"),
    "vEmit": code(V, "输出校验", "vllm_omni/engine/duplex/session/emitter.py", "212-242", "输出与域终止事件的不同处理"),
    "sPlan": code(S, "语音阶段拓扑", _QS+"config.py", "270-330", "默认进程分组与同卡共置配置"),
    "sStart": code(S, "普通 speech 配置", _QS+"config.py", "448-475", "设备与起跑所需的文本块数量"),
    "sTalk": code(S, "Talker 的两条边", _QS+"config.py", "214-244", "普通投递、码本流和合并参数"),
    "sRoute": code(S, "准入与绑定", _COORD, "1085-1148", "请求容量、终点集合、进程副本"),
    "sSubmit": code(S, "提交入口", _COORD, "1174-1188", "包含代次的 SubmitMessage"),
    "sJoin": code(S, "按输入选分支", _RB, "211-279", "活跃编码器、终点与等待集合"),
    "sProject": code(S, "分目标投影", _RB, "405-446", "完整特征和位置元数据的分工"),
    "sStream": code(S, "语义流", _RB, "1168-1235", "首块隐藏行、位置与后续单个 token"),
    "sReady": code(S, "起跑条件", _QS+"talker_scheduler.py", "83-128", "可用文本块、上游结束与极短回复"),
    "sRows": code(S, "帧合并", _QS+"talker_model_runner.py", "177-233", "逐行发出与后续合并"),
    "sFeedback": code(S, "下一帧输入", _QS+"talker_model_runner.py", "661-710", "本地反馈等待文本，流尾允许填充"),
    "sEnvelope": code(S, "声码器普通包", _RB, "319-325", "空数据或 NO_SPEECH 标记"),
    "sWindow": code(S, "解码窗配置", _QS+"components/code2wav_scheduler.py", "1535-1545", "未覆盖参数的窗口长度"),
    "sYield": code(S, "流式返回", _COORD, "996-1033", "中间流和完成消息"),
    "sDone": code(S, "收齐出口", _COORD, "1496-1556", "成功路径的终态聚合"),
})

# Topic-level reading lists are explicitly labelled as such, never as claim-level proof.
CHAPTER_SOURCES = {
    "00":"vPlan vPrefill vCodes sPlan sJoin sStream sReady model paper report spg", "00B":"model qconfig sweep native kvMode mixGate spg",
    "01":"model qconfig mtp ratio encodec fish", "02":"vPlan vInit vWarm vWait vEnd paper report orch pool profile",
    "03":"report replicas legacy native kvMode kvRunner prior pack gpuPool",
    "04":"sweep qconfig profile mtp projection replicas", "05":"step async perf mixBlog",
    "06":"mixPaper mixBlog mixGate mixSetup", "07":"perf overlap hccl",
    "08":"spg mps weights cycle", "09":"sRoute sJoin sProject sStream sReady sDone spg cycle backlog speechError",
    "10":"spg ipc ipcRead kvSend kvPages fish dualBench", "11":"duplex truncate pacer vDuplex vAck",
    "12":"report spg weights gpuPool kvMode ipc kvSend vDuplex vAck duplex",
    "附录":"qconfig encodec replicas weights mps mixGate overlap kvMode kvSend duplex truncate",
}

REFERENCES.update({
    "sChat": code(S, "Chat 默认模态", "sglang_omni/serve/openai_api.py", "1470-1475", "未指定时选择文本"),
    "sReplicas": code(S, "进程绑定", "sglang_omni/pipeline/replicas.py", "325-356", "按复制进程选择和投影"),
    "sGeneration": code(S, "代次校验", "sglang_omni/pipeline/stage/runtime.py", "3550-3584", "迟到信息与当前请求"),
    "sMerge": code(S, "输入汇合", "sglang_omni/pipeline/stage/input.py", "72-117", "动态确定等待集合"),
    "sTail": code(S, "排空声码器", "sglang_omni/scheduling/streaming_vocoder.py", "386-416", "尾部音频和结束结果"),
    "vRequest": code(V, "整批兼容键", "vllm_omni/diffusion/sched/request_scheduler.py", "100-165", "静态请求波次与兼容性"),
    "vStep": code(V, "逐步准入", "vllm_omni/diffusion/sched/step_scheduler.py", "123-206", "预算、阶段和进度更新"),
    "vQueue": code(V, "队首检查", "vllm_omni/diffusion/sched/base_scheduler.py", "214-236", "不兼容时停止"),
    "vCE": code(V, "CUDA 块交换", "vllm_omni/diffusion/attention/parallel/ulysses_ce_overlap.py", "165-254", "本卡行、远端信号和输入输出流"),
    "vNPU": code(V, "NPU 块交换", "vllm_omni/diffusion/attention/parallel/ulysses_overlap_npu.py", "130-181", "HCCL 异步提交、等待与事件"),
})

REFERENCES.update({
    "sLocal": code(S, "本地码本事件", _QS+"talker_model_runner.py", "235-256", "同进程 codes_ready_event"),
    "sChoose": code(S, "流传输分支", "sglang_omni/pipeline/stage/runtime.py", "3180-3225", "本地、小包和直接 IPC"),
    "sAck": code(S, "确认与本地完成", "sglang_omni/comm/engine.py", "1231-1245", "ACK 和本地完成"),
    "sFishHead": code(S, "Fish 帧内解码", "sglang_omni/models/fishaudio_s2_pro/sglang_model.py", "386-425", "主干到帧内解码"),
    "sFishOut": code(S, "Fish 反馈", "sglang_omni/models/fishaudio_s2_pro/model_runner.py", "50-78", "每帧输出与反馈"),
    "sBridge": code(S, "会话入口", "sglang_omni/serve/realtime/session_bridge.py", "279-346", "会话和音频单元"),
    "sInbox": code(S, "有界队列", "sglang_omni/pipeline/session_graph.py", "935-968", "节点入队与过滤"),
    "sControl": code(S, "会话控制", "sglang_omni/serve/realtime/session_bridge.py", "368-392", "取消与截断"),
    "sInterrupt": code(S, "级联中断", "sglang_omni/models/streaming_cascade/dialog.py", "1035-1071", "级联回复中断"),
    "sFence": code(S, "轮次清理", "sglang_omni/pipeline/session_graph.py", "508-545", "按轮清除"),
    "sCut": code(S, "历史截断", "sglang_omni/models/streaming_cascade/dialog.py", "1135-1171", "级联历史截断"),
    "sPrefix": code(S, "已播前缀", "sglang_omni/models/streaming_cascade/dialog.py", "79-91", "时间与文本边界"),
})

REFERENCES.update({
    "vSPShape": code(V, "并行布局", "vllm_omni/diffusion/attention/parallel/ulysses_allgather.py", "29-53", "Ulysses 与 AllGather-KV 布局变换"),
    "vMinChunk": code(V, "单块阈值", "vllm_omni/diffusion/attention/layer.py", "490-496", "等分路径每块 3 MiB"),
    "vBatchKey": code(V, "静态批参数", "vllm_omni/diffusion/sched/interface.py", "109-142", "组批兼容键与总步数"),
    "vNPUWait": code(V, "侧流等待", "vllm_omni/diffusion/attention/parallel/ulysses_overlap_npu.py", "17-27", "区分 Event 和 Work.wait"),
    "vRequestDone": code(V, "整批结果回传", "vllm_omni/diffusion/sched/request_scheduler.py", "231-263", "终态与实际结果分离"),
    "vCompatible": code(V, "批次兼容判定", "vllm_omni/diffusion/sched/base_scheduler.py", "789-817", "采样参数键比较"),
    "fishLoop": code(S, "Fish 帧内与跨帧", "sglang_omni/models/fishaudio_s2_pro/sglang_model.py", "369-409", "码本与语义嵌入合成、慢主干与帧内解码"),
    "vWav": code(V, "码本还原波形", _QV+"models/qwen3_omni/qwen3_omni_code2wav.py", "449-501", "组号偏移、嵌入求均值与时序解码"),
    "sWindowReady": code(S, "声码器首窗条件", _QS+"components/code2wav_scheduler.py", "488-554", "首帧接收与首窗判定"),
})

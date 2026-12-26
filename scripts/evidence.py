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

# One set per tab. Keep the source with the explanation when a diagram changes.
FIGURE_SOURCES = {
    "why":"paper model", "vllm":"report gpuPool", "sglang":"spg weights",
    "spec-a":"model qconfig profile", "spec-b":"native kvMode async", "chains":"report spg duplex",
    "rvq":"ratio model encodec", "dualar":"dualBench fish", "thinker-talker":"qconfig mtp projection",
    "config":"report profile", "orch":"orch pool", "engines":"report",
    "pool":"pool replicas", "ar2dit":"legacy native kvMode prior", "session":"report vDuplex",
    "graph":"sweep qconfig", "async":"sweep", "scale":"sweep replicas",
    "req-batch":"step async", "step-cb":"step perf", "mixfusion":"mixGate mixSetup mixBlog",
    "modes":"perf report", "cuda":"perf overlap", "ascend":"overlap hccl",
    "spg":"spg weights mps", "comm":"ipc ipcRead kvSend kvPages", "pr153":"dualBench fish",
    "arch":"duplex vDuplex", "bargein":"truncate pacer", "commit":"duplex truncate vAck",
}

# Topic-level reading lists are explicitly labelled as such, never as claim-level proof.
CHAPTER_SOURCES = {
    "00":"paper report spg duplex weights gpuPool", "00B":"model qconfig sweep native kvMode mixGate spg",
    "01":"model qconfig mtp ratio encodec fish", "02":"paper report orch pool profile",
    "03":"report replicas legacy native kvMode kvRunner prior pack gpuPool",
    "04":"sweep qconfig profile mtp projection replicas", "05":"step async perf mixBlog",
    "06":"mixPaper mixBlog mixGate mixSetup", "07":"perf overlap hccl",
    "08":"spg mps weights cycle", "09":"spg cycle backlog speechError",
    "10":"spg ipc ipcRead kvSend kvPages fish dualBench", "11":"duplex truncate pacer vDuplex vAck",
    "12":"report spg weights gpuPool kvMode ipc kvSend vDuplex vAck duplex",
    "附录":"qconfig encodec replicas weights mps mixGate overlap kvMode kvSend duplex truncate",
}

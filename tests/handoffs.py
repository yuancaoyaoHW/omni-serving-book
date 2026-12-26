"""回归第 03、09 章和全双工图的交接示例。Python 3.9+ 标准库。

python3 tests/handoffs.py --download ./inputs
python3 tests/handoffs.py ./inputs

只在全部上游文件通过 SHA256 检查后提取函数。以轻量对象模拟请求和码本行，
仅验证路由、窗口和字段顺序，不涉及模型计算、真实传输或播放。
"""
import argparse
from collections.abc import Mapping
from dataclasses import dataclass, replace
import hashlib
import json
from pathlib import Path
import subprocess
from textwrap import dedent
from types import SimpleNamespace as NS


REVISIONS = {
    "vllm-omni": ("vllm-project", "cf03eb5b94b1f95eef495e5d27ebedd81c01288d"),
    "sglang-omni": ("sgl-project", "a75eaf948027a14a34fbf9a7766bf1a8d9d06a48"),
}
S = "sglang-omni/sglang_omni/"
Q = S + "models/qwen3_omni/"
V = "vllm-omni/vllm_omni/"
P = V + "model_executor/stage_input_processors/"
SHA256 = {
    Q + "request_builders.py": "c297f6901a57f1914ad5786004840376e443e89afee523cc0533bbf9f04631ac",
    Q + "talker_scheduler.py": "90a8fb27762c22d860ca2c1f1ca3b93f39dfbb4f3d70c027b201b87882e260fc",
    Q + "config.py": "7ae61e3cd94281ffeecaa615e8b68b0edfcf30893903f987bbcf2cea61e0cd77",
    S + "pipeline/stage/input.py": "65a643e710a7b043fa8f7d8786fd17cb09525d842dffab7f3a8e013109bf21d4",
    S + "models/streaming_cascade/dialog.py": "ab110234c8b01d14de4787dc297041af9a0544823e8f7c11c7d7141a4f5eca5a",
    P + "qwen3_omni.py": "4c953f469a96ef0d087d7fd184957ec12f057705912c430133ce0a3b7b25c2ae",
    P + "chunk_size_utils.py": "14a04e8841b7171cbad836f72182e0b2afe7b302d8de00ef542150f0c0620951",
    V + "deploy/qwen3_omni_moe.yaml": "c9c32be392a86fd7cab3ca0f16df8ae298b4d3a8c443fda851f1ae3443ae4f95",
}


def verified_sources(root, download):
    sources = {}
    for name, digest in SHA256.items():
        path = root / name
        missing = not path.exists()
        if missing and download:
            repo, subpath = name.split("/", 1)
            owner, rev = REVISIONS[repo]
            url = f"https://raw.githubusercontent.com/{owner}/{repo}/{rev}/{subpath}"
            raw = subprocess.check_output(["curl", "-fsSL", "--max-time", "90", "--retry", "2", url])
        else:
            raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"SHA256 mismatch: {path}")
        if missing:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        sources[name] = raw.decode().splitlines()
    return sources


def extract(scope, lines, *ranges):
    # File hashes bind these line ranges to the reviewed definitions. No module imports.
    for first, last in ranges:
        code = dedent("\n".join(lines[first - 1:last]))
        exec("from __future__ import annotations\n" + code, scope)


@dataclass
class StagePayload:
    request: object
    data: dict
    prefetched_chunks: tuple = ()
    prefetched_stream_done: bool = False


def check_sglang(src):
    scope = dict(StagePayload=StagePayload, InputHandler=object, replace=replace,
                 Qwen3OmniPipelineState=NS(from_dict=lambda data: NS(**data)), NO_SPEECH="no_speech")
    extract(scope, src[Q + "request_builders.py"], (59, 65), (142, 175), (204, 238),
            (252, 279), (560, 613))
    extract(scope, src[S + "pipeline/stage/input.py"], (44, 162))
    extract(scope, src[Q + "talker_scheduler.py"], (32, 32), (83, 128))
    extract(scope, src[S + "models/streaming_cascade/dialog.py"], (79, 91))
    ops = NS(**scope)
    audio = {"audio_encoder": {"input_features": object()}}
    both = ["text", "audio"]
    # Last case bypasses HTTP: missing internal metadata has different semantics.
    routes = [
        (audio, both, ["audio_encoder", "thinker", "talker_ar"], ["decode", "code2wav"]),
        (audio, ["text"], ["audio_encoder", "thinker"], ["decode"]),
        ({}, both, ["thinker", "talker_ar"], ["decode", "code2wav"]),
        ({}, None, ["thinker", "talker_ar"], ["decode", "code2wav"]),
    ]
    join = ops.AggregatedInput({"preprocessing", "image_encoder", "audio_encoder"},
                               set, ops.resolve_mm_aggregate_wait_sources)
    for index, (inputs, modalities, targets, terminals) in enumerate(routes):
        rid = str(index)
        metadata = {} if modalities is None else {"output_modalities": modalities}
        payload = StagePayload(NS(metadata=metadata), {"encoder_inputs": inputs})
        assert ops.resolve_preprocessing_next_stages_speech(rid, payload) == targets, index
        assert ops.resolve_terminal_stages(payload.request) == terminals, index
        assert ops.resolve_thinker_stream_done_targets(rid, payload) == (
            ["talker_ar", "decode"] if "talker_ar" in targets else ["decode"])
        # An encoder may arrive before preprocessing identifies the active inputs.
        if inputs:
            assert join.receive(rid, "audio_encoder", payload) is None
        assert join.receive(rid, "preprocessing", payload) == {"preprocessing", *inputs}
        assert not join.pending and not join.expected_sources

    conf = src[Q + "config.py"]
    assert conf[36].strip() == "TALKER_START_MIN_CHUNKS = 1"
    assert conf[328].strip() == "partial_start_min_chunks=TALKER_START_MIN_CHUNKS,"
    assert conf[472].strip() == "partial_start_min_chunks=5,"
    scheduler = NS(enable_partial_start=True, im_end_token_id=100)
    scheduler.count_usable_prefetched_chunks = lambda chunks: ops.count_usable_prefetched_chunks(scheduler, chunks)
    # threshold, token IDs, stream_done, ready to build, no speech
    starts = [
        (5, [1, 2, 3, 4], False, False, False),
        (5, [1, 2, 3, 4], True, True, False),
        (5, [1, 2, 3, 4, 100], False, False, False),
        (5, [1, 2, 3, 4, 5], False, True, False),
        (1, [1], False, True, False),
        (5, [100], True, True, True),
    ]
    for limit, tokens, done, ready, silent in starts:
        scheduler.partial_start_min_chunks = limit
        chunks = tuple(NS(metadata={"token_id": t}) for t in tokens)
        payload = StagePayload(None, {}, chunks, done)
        assert ops.is_request_build_ready(scheduler, payload, pending_stream_done=done) is ready, tokens
        early = ops.complete_without_generation(scheduler, payload, session_unit=None)
        assert (early.data if early else None) == ({"no_speech": True} if silent else None), tokens

    assert ops.heard_prefix([(4, 2400), (9, 2950)], 2800, "abcdefghij") == (4, True)
    return dict(route_and_join_cases=len(routes), talker_start_cases=len(starts), heard_prefix_end=4)


class FrameRows(list):
    """Only the two axes and flattening used by the owned_frame path."""
    def transpose(self, a, b):
        assert (a, b) == (0, 1)
        return FrameRows(zip(*self))

    def reshape(self, size):
        assert size == -1
        return [x for row in self for x in row]


def cat(tensors, dim):
    assert dim == 0
    return FrameRows(row for tensor in tensors for row in tensor)


def check_vllm(src):
    torch = NS(Tensor=FrameRows, cat=cat, tensor=lambda value, dtype=None: value, bool=bool)
    scope = dict(Mapping=Mapping, torch=torch, OmniPayloadStruct=NS, CodesStruct=NS, MetaStruct=NS)
    extract(scope, src[P + "chunk_size_utils.py"], (42, 76))
    extract(scope, src[P + "qwen3_omni.py"], (1099, 1251))
    ops = NS(**scope)
    # Read only the scalar settings from the checked default and CUDA override blocks.
    yaml = src[V + "deploy/qwen3_omni_moe.yaml"]
    config = {}
    for number in (26, 27, 28, 122, 123, 130):
        key, value = yaml[number - 1].strip().split(": ", 1)
        config[key] = json.loads(value)
    assert config == dict(initial_codec_chunk_frames=4, codec_chunk_frames=25,
                          codec_left_context_frames=25, codec_chunk_ramp=None,
                          talker_first_audio=False, codec_state_slots=64)
    assert ops._fixed_chunk_window(4, 0, 4, 25) == (4, 4)
    assert ops._fixed_chunk_window(29, 1, 4, 25) == (25, 25)
    assert ops._fixed_chunk_window(34, 2, 4, 25) == (30, 25)
    assert ops._fixed_chunk_window(25, 0, 0, 25) == (25, 25)

    req = NS(external_req_id="R")
    manager = NS(connector=NS(config={"extra": config}), code_prompt_token_ids={"R": []},
                 put_req_chunk={"R": 0}, ramp_chunk_count={"R": 0})
    # Unique (frame, codebook) cells catch both wrong history slices and wrong flattening.
    emitted = []
    expected = {4: (1, 0), 29: (1, 4), 34: (5, 25)}
    for frame in range(1, 35):
        row = FrameRows([[frame * 16 + i for i in range(16)]])
        payload = {"codes": {"audio": row}, "meta": {"owned_frame": True}}
        packet = ops.talker2code2wav_async_chunk(manager, payload, req, is_finished=frame == 34)
        if frame not in expected:
            assert packet is None, frame
            continue
        first, left = expected[frame]
        assert packet is not None, frame
        assert packet.codes.audio == [f * 16 + i for i in range(16) for f in range(first, frame + 1)]
        assert packet.meta.left_context_size == left
        assert packet.meta.chunk_seq == len(emitted)
        assert packet.meta.is_segment_start is (frame == 4)
        assert packet.meta.finished is (frame == 34)
        assert packet.meta.first_audio is False
        total = len(packet.codes.audio) // 16
        emitted.append(dict(at=frame, left=left, total=total, new=total - left))
        # Mirror transport counter increments after each emitted packet, one segment.
        manager.put_req_chunk["R"] += 1
        manager.ramp_chunk_count["R"] += 1
        if frame == 29:
            # Probe an alternative end exactly on a full window. No duplicate packet.
            assert ops.talker2code2wav_async_chunk(manager, {}, req, is_finished=True) is None
    assert [p["new"] for p in emitted] == [4, 25, 5]
    assert sum(p["total"] for p in emitted) == 63
    return dict(fixed_window_cases=4, valid_frames=34, packets=emitted, exact_boundary_duplicate=False)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable regression assertions.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, help="Root containing sglang-omni/ and vllm-omni/")
    parser.add_argument("--download", action="store_true", help="Fetch missing pinned source files only")
    args = parser.parse_args()
    checked = verified_sources(args.path, args.download)
    print(json.dumps(dict(verified_files=len(checked), sglang=check_sglang(checked),
                          vllm=check_vllm(checked)), indent=2))

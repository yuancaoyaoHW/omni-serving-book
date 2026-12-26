"""复核 3 个 Python 判断函数与第 04 章 60 个图表数字。Python 3.9+ 标准库，无设备依赖。下载输入时调用 curl。
python3 tests/upstream.py --download ./inputs
python3 tests/upstream.py ./inputs
缺失输入仅在 --download 下下载。输入哈希变化时停止。此脚本不启动推理服务。
"""
import os,re,math,hashlib,json,argparse,subprocess,textwrap
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace as NS
from collections.abc import Sequence
from xml.etree import ElementTree as ET

SOURCES={
  "vllm-omni/vllm_omni/diffusion/mixfusion/scheduling.py": [
    "https://raw.githubusercontent.com/vllm-project/vllm-omni/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/mixfusion/scheduling.py",
    "ac9db77237c4dda0a7bd9ed4c9d3926f2cf9ff8bb62a0b4f043b8068489a02f2"
  ],
  "vllm-omni/vllm_omni/diffusion/attention/layer.py": [
    "https://raw.githubusercontent.com/vllm-project/vllm-omni/cf03eb5b94b1f95eef495e5d27ebedd81c01288d/vllm_omni/diffusion/attention/layer.py",
    "feb8e3c2cfc6009d6c288ea20e1caff3b37d32d807dfd40c7457dab7557a15b6"
  ],
  "sglang-omni/sglang_omni/utils/ipc_weights.py": [
    "https://raw.githubusercontent.com/sgl-project/sglang-omni/a75eaf948027a14a34fbf9a7766bf1a8d9d06a48/sglang_omni/utils/ipc_weights.py",
    "287a7830472da75e1cb2c55b61897200ebf015bf03b6644f04371fb5b506b7e3"
  ],
  "reqps.svg": [
    "https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-reqps.svg",
    "8200f8c4806c53aa12866362e3280782cf8f0ecb2602db34b055125dbbfdb788"
  ],
  "ttfp.svg": [
    "https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-ttfp.svg",
    "647c64d0cead3bf213011a3b7b1af56c8777fc07c2b5a242b5e919992e90d20e"
  ],
  "rtf.svg": [
    "https://vllm.ai/blog-assets/figures/2026-07-01-qwen3-omni-optimization/qwen3-omni-bench-rtf.svg",
    "c4b6b192190b80b059a2aee7328bde20d11de1c7633d215db2c433d8d98187d8"
  ]
}
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('path',type=Path)
p.add_argument('--download',action='store_true')
a=p.parse_args()
def get(n):
    u,h=SOURCES[n]
    f=a.path/n
    if not f.exists() and a.download:
        f.parent.mkdir(exist_ok=True,parents=True)
        data=subprocess.check_output(['curl','-fsSL','--max-time','90','--retry','2',u])
        if hashlib.sha256(data).hexdigest()!=h: raise ValueError('source changed: '+u)
        f.write_bytes(data)
    data=f.read_bytes()
    if hashlib.sha256(data).hexdigest()!=h: raise ValueError('input hash mismatch: '+str(f))
    return data.decode('utf8')
def run_ranges(s,*pairs):
    # Only execute the pinned pure functions and their data classes, never an entire module.
    for start,end in pairs:
        part=textwrap.dedent('\n'.join(s.splitlines()[start-1:end]))
        exec('from __future__ import annotations\n'+part,globals())
run_ranges(get('sglang-omni/sglang_omni/utils/ipc_weights.py'),(75,76),(304,420))
cases={}
for arch in ['Qwen3TTSTalker','Qwen3OmniTalker','S2ProSGLangTextModel','FunCosyVoice3SGLangModel','MossTTSLocalSGLangModel']:
    try:
        validate_weight_share_architecture([arch])
        cases[arch]='accepted'
    except WeightShareError:
        cases[arch]='WeightShareError'
assert list(cases.values())==['WeightShareError']*4+['accepted']
run_ranges(get('vllm-omni/vllm_omni/diffusion/mixfusion/scheduling.py'),(25,51))
def probe(tokens,limits):
    result=fits_chunk_budget([MixFusionRequestInfo(1,t,l,128) for t,l in zip(tokens,limits)])
    return result
cases['mix_4096_3072_3072']=probe([4096,3072,3072],[256]*3)
cases['mix_plus_6889']=probe([4096,3072,3072,6889],[256]*4)
cases['mix_4096_1536_threshold_1024_256']=probe([4096,1536],[1024,256])
assert list(cases.values())[-3:]==[True,False,False]
src=get('vllm-omni/vllm_omni/diffusion/attention/layer.py')
assert '_NPU_OVERLAP_MIN_CHUNK_BYTES = 3 << 20' in src
_NPU_OVERLAP_MIN_CHUNK_BYTES = 3 << 20
def get_ulysses_mode(default): return 'strict'
def _stream_capture_active(device_type): return False
run_ranges(src,(1437,1517))
def npu(seq,heads=24,chunks=None):
    # U=4, R=1, BF16, one partition, no custom attention, no graph capture.
    q=NS(shape=(1,seq//4,heads,128),dtype='bf16',device=NS(type='npu'),element_size=lambda:2,
         dim=lambda:4,stride=lambda i:{-1:1,-2:128}[i])
    strategy=NS(ce_overlap_chunks=len(chunks) if chunks else 2,ce_overlap_chunk_sizes=chunks,
                name='ulysses',_scatter_idx=2,_gather_idx=1,_sp_group=NS(ring_world_size=1,ulysses_world_size=4))
    layer=NS(use_ring=False,_has_custom_attention=False)
    return _ulysses_ce_overlap_chunks(layer,strategy,q,q,q,None,False)
cases['npu_s8192_h24_equal2']=npu(8192)
cases['npu_s16384_h24_equal2']=npu(16384)
cases['npu_s8192_h56_explicit_2_10_2']=npu(8192,56,[2,10,2])
assert list(cases.values())[-3:]==[0,2,3]
js=(Path(__file__).resolve().parents[1]/'docs/data/book_data.js').read_text(encoding='utf8')
book=json.loads(js.split(' = ',1)[1].strip().rstrip(';'))
ch=next(c for c in book['chapters'] if c['id'].startswith('04_'))
md=ch['markdown']
lines=[s for s in md.splitlines() if s.startswith('|') and re.search(r'c = (?:1|16|32|64)`\*\* \(\d+\)',s)]
assert len(lines)==12, len(lines)
matrix=[]
for group,metric in enumerate(['reqps','rtf','ttfp']):
    svg=ET.fromstring(get(metric+'.svg'))
    labels=[e.text for e in svg.iter() if e.tag.endswith('text')]
    nums=labels[labels.index('Batch')-40:labels.index('Batch')]
    assert nums[::2]==nums[1::2] and len(nums)==40
    expected=[float(n.split()[0]) for n in nums[::2]]
    for i,c in enumerate([1,16,32,64]):
        vals=[float(x.strip(' *`')) for x in lines[group*4+i].split('|')[3:8]]
        for col,value in enumerate(vals):
            matrix.append(dict(metric=metric,concurrency=c,stage=['Batch','Graph','Chunk','Output','Replicas'][col],
                               book=value,source=expected[i*5+col]))
for point in matrix:
    index = ['Batch','Graph','Chunk','Output','Replicas'].index(point['stage'])
    name = 'qps' if point['metric']=='reqps' else point['metric']
    assert book['qwenSweep'][index][str(point['concurrency'])][name] == point['source'], point
assert len(matrix)==60 and all(r['book']==r['source'] for r in matrix)
print(json.dumps(dict(checks=cases,matched=len(matrix),matrix=matrix),indent=2))

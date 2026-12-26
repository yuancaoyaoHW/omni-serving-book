"""Cross-check built Markdown with local source files and optional pinned upstream trees."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--snapshot", type=Path, help="Directory holding vllm-omni/ and sglang-omni/ at sourceRevisions")
parser.add_argument("--arxiv", type=Path, help="Cached versioned arXiv HTML files, named <id>v1.html")
parser.add_argument("--configs", type=Path, help="Lab 6 URLs saved by LINK_REPORT in interactions.cjs")
args = parser.parse_args()
book = json.loads((ROOT/"docs/data/book_data.js").read_text().split(" = ",1)[1].strip().rstrip(";"))
revs = {k.lower():v for k,v in book["sourceRevisions"].items()}
assert set(revs)=={"vllm-omni","sglang-omni"}
links = []
internal = 0
checks = {}
errors = []
pinned = re.compile(r"https://github.com/[^/]+/(sglang-omni|vllm-omni)/blob/([0-9a-f]{40})/")
assert len(book["chapters"])==15
for ch in book["chapters"]:
    doc = ROOT / "textbook" / ch["filename"]
    md = doc.read_text()
    assert ch["markdown"] == md and md.count('```') % 2 == 0, doc
    assert md.count("<details") == md.count("</details>"), doc
    urls = re.findall(r"\]\(([^)]+)\)",md)
    checks[ch["id"].split("_")[0]] = sum(bool(pinned.match(x)) for x in urls)
    if not checks[ch["id"].split("_")[0]]:
        errors.append("Missing fixed framework reference: "+ch["filename"])
    for u in urls:
        if u.startswith("https://"):
            links.append(u)
        elif u.startswith("./"):
            internal += 1
            name = unquote(urlsplit(u).path)
            if not (doc.parent/name).is_file():
                errors.append("Broken local link: "+u)
    if ch["id"].startswith("附录"):
        assert md.count("### Q")==12
        ev = re.search(r'\{"type":"conversation.item.truncate"[^}]+}', md)
        assert ev and set(json.loads(ev[0])) == {"type","event_id","item_id","content_index","audio_end_ms"}
assert len(book["architecture"]) == book["stats"]["totalArchBlueprints"] == 11
tabs = [t for fig in book["architecture"].values() for t in fig["tabs"]]
assert len(tabs) == len(book["figureSources"]) == 33
for tab in tabs:
    assert set(book["figureSources"][tab["id"]]) == {k for step in tab["steps"] for k in step["refs"]}
assert all(book["references"][i]["url"].startswith("https://") for refs in book["figureSources"].values() for i in refs)
config_urls = json.loads(args.configs.read_text()) if args.configs else []
scope = set(links + config_urls + [row["url"] for row in book["references"].values()])
fixed, papers = set(), set()
for u in scope:
    url = urlsplit(u)
    if url.netloc=="github.com" and any(f"/{repo}/blob/" in u for repo in revs):
        m = pinned.match(u)
        if not m or m[2] != revs[m[1]]:
            errors.append("Unexpected version: "+u)
            continue
        fixed.add(u)
        if args.snapshot:
            f = args.snapshot / m[1] / unquote(url.path.split(m[2]+"/",1)[1])
            if not f.is_file():
                errors.append("Missing file: "+u)
            elif url.fragment:
                rng = re.fullmatch(r"L(\d+)(?:-L(\d+))?",url.fragment)
                if not rng or not 1<=int(rng[1])<=int(rng[2] or rng[1])<=len(f.read_text().splitlines()):
                    errors.append("Bad line range: "+u)
    if url.netloc=="arxiv.org" and url.path.startswith("/html/") and url.fragment:
        papers.add(u)
        if args.arxiv:
            path=args.arxiv/(url.path.split("/")[-1]+".html")
            if not path.is_file() or 'id="'+url.fragment+'"' not in path.read_text():
                errors.append("Missing arXiv anchor: "+u)
print(json.dumps(dict(internal=internal,external=len(links),uniqueExternal=len(set(links)),
    chapterFrameworkLinks=checks,frameworkLinks=sum(checks.values()),distinctFrameworkURLs=len(fixed),
    distinctArxivAnchors=len(papers),configUrls=len(config_urls),errors=sorted(errors)),ensure_ascii=False,indent=2))
if errors:
    raise SystemExit(1)

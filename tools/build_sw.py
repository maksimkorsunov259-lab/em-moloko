"""Update the cache key from the files listed by this service worker."""
import hashlib
import json
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
worker = root / "sw.js"
content = worker.read_bytes()
files = json.loads(re.search(rb'(?:ASSETS|FILES)=(\[.*?\]);', content)[1])
if not files or len(set(files)) != len(files):
    raise ValueError("Empty or duplicate offline file list")
digest = hashlib.sha256()
for name in files:
    digest.update((root / name).read_bytes())
key = digest.hexdigest()[:12].encode()
pattern = rb'(const CACHE=PREFIX\+\x27)[0-9a-f]{12}'
updated, count = re.subn(pattern, lambda match: match[1] + key, content)
if count != 1:
    raise ValueError("Expected one service worker cache key")
worker.write_bytes(updated)
print("SW build", key.decode(), len(files), "resources")

"""python3 scripts/e2e-timings.py RUN_ID.zip ... > scripts/e2e-timings.json"""
import json
import re
import statistics
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

samples = defaultdict(list)
runs = {}
for path in sys.argv[1:]:
    with zipfile.ZipFile(path) as logs:
        shards = [name for name in logs.namelist() if re.fullmatch(r"\d+_E2E \(\d+_12\).txt", name)]
        if len(shards) != 12:
            raise ValueError(f"{path}: expected 12 shards")
        passed = {}
        for shard in shards:
            matches = re.findall(
                r"✓ +\d+ (\[chromium\] › )e2e/(.+?\.spec\.ts):\d+:\d+( › .+?) (?:\(retry #\d+\) )?\(([\d.]+)(ms|s|m)\)\s*$",
                logs.read(shard).decode(), re.M,
            )
            if not matches:
                raise ValueError(shard)
            for project, file, title, value, unit in matches:
                passed[project + file + title] = float(value) * {"ms": 1, "s": 1000, "m": 60000}[unit]
        runs[Path(path).stem] = len(passed)
        for key, ms in passed.items():
            samples[key].append(ms)

json.dump({"runs": runs, "ms": {k: round(statistics.median(v)) for k, v in sorted(samples.items())}},
          sys.stdout, ensure_ascii=False, indent=2)
print()

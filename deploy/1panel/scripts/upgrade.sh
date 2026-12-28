#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for dir in data backups updates; do
  expected=10001:10001:700
  if [[ $dir == updates ]]; then expected=0:0:755; fi
  if [[ -L $dir || ! -d $dir || $(stat -c '%u:%g:%a' "$dir") != "$expected" ]]; then
    echo "Check $dir ownership and permissions (uid:gid:mode $expected)" >&2
    exit 1
  fi
done
if [[ ! -f configs/config.yaml || -L configs || -L configs/config.yaml ]]; then
  echo "Missing regular configs/config.yaml" >&2
  exit 1
fi
if [[ ${1:-} == --fresh ]]; then
  shopt -s dotglob nullglob
  entries=(data/* backups/* updates/*)
  if (( ${#entries[@]} )); then
    echo "Expected empty V3 mounts." >&2
    exit 1
  fi
  exit 0
fi
if [[ ! -f updates/current.json || -L updates/current.json ]]; then
  echo "Upgrade requires a running inkyla V3 instance." >&2
  exit 1
fi
python3 -I - <<'PYTHON'
import json
import re
from pathlib import Path

build = json.loads(Path("updates/current.json").read_bytes())["build"]
if (not re.fullmatch(r"v3\.\d+\.\d+(-rc\.[1-9]\d*)?", build["version"])
        or build.get("edition") not in ("free", "pro")):
    raise SystemExit("Cross-generation upgrades are disabled. Install V3 separately.")
PYTHON

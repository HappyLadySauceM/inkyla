#!/usr/bin/env python3
"""Stage verified inkyla templates for manual import in 1Panel v2."""

import argparse
import fcntl
import gzip
import hashlib
import io
import json
import os
import re
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = "HappyLadySauceM/inkyla"
APP = "inkyla-v3"
IMAGE = "ghcr.io/happyladysaucem/inkyla"
LIMIT = 2 * 1024 * 1024


def download(url):
    for attempt in range(3):
        try:
            return fetch(url)
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(2**attempt)


def fetch(url):
    with urllib.request.urlopen(url, timeout=20) as response:
        data = response.read(LIMIT + 1)
        if not response.url.startswith("https://") or len(data) > LIMIT:
            raise ValueError("Unexpected release response")
        return data


def unpack(blob, digest, version, root):
    if "sha256:" + hashlib.sha256(blob).hexdigest() != digest:
        raise ValueError("Missing or invalid GitHub asset digest")
    required = {"data.yml", "logo.png", "README.md", "LICENSE-lucide"}
    required.update(
        version + "/" + name
        for name in (
            "data.yml",
            "docker-compose.yml",
            "configs/config.yaml",
            "scripts/init.sh",
            "scripts/upgrade.sh",
        )
    )
    remaining = LIMIT
    with gzip.GzipFile(fileobj=io.BytesIO(blob)) as stream:
        raw = stream.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("Template too large")
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
        for entry in archive:
            if entry.isdir():
                continue
            name = entry.name.removeprefix(APP + "/")
            # Never replace the scheduled script from a downloaded template.
            # 同步时跳过安装包附带的脚本，避免自动替换计划任务执行的代码。
            if entry.name == APP + "/sync.py" and entry.isfile():
                continue
            remaining -= entry.size
            if (
                not entry.isfile()
                or entry.name != APP + "/" + name
                or name not in required
                or remaining < 0
            ):
                raise ValueError("Unexpected template entry")
            required.remove(name)
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.extractfile(entry).read())
            path.chmod(0o755 if name.endswith(".sh") else 0o644)
    if required:
        raise ValueError("Incomplete template")


def validate_template(root, version, app):
    if app.exists() and any(
        re.fullmatch(r"\d+\.\d+\.\d+", p.name) and not p.name.startswith(version.split(".")[0] + ".")
        for p in app.iterdir()
    ):
        raise ValueError("Refusing mixed template generations")
    for meta in (root / "data.yml", app / "data.yml"):
        if meta.is_symlink():
            raise ValueError("Refusing linked metadata")
        if not meta.exists():
            continue
        lines = meta.read_text().splitlines()
        for key, value in (("key", APP), ("crossVersionUpdate", "false")):
            values = [line.strip() for line in lines if line.strip().startswith(key + ":")]
            if values != [f"{key}: {value}"]:
                raise ValueError("Unexpected template identity")
    compose = (root / version / "docker-compose.yml").read_text()
    image = f"image: {IMAGE}:v{version}"
    images = [line.strip() for line in compose.splitlines() if line.strip().startswith("image:")]
    if images != [image]:
        raise ValueError("Unexpected image tag")


def sync(panel, release):
    tag = release["tag_name"]
    if (
        release["draft"]
        or release["prerelease"]
        or not re.fullmatch(r"v(?:[3-9]|[1-9][0-9]{1,6})\.\d+\.\d+", tag)
    ):
        raise ValueError("Only stable templates from v3 onward are supported")
    version = tag[1:]
    name = f"knowledge-core-{tag}-1panel.tar.gz"
    asset = next((a for a in release["assets"] if a["name"] == name), None)
    if not asset:
        raise ValueError(f"Asset missing: {name}")
    local = panel / "resource/apps/local"
    app = local / APP
    target = app / version
    if local.is_symlink() or app.is_symlink() or target.is_symlink():
        raise ValueError("Refusing linked template directory")
    if app.exists() and any(
        tuple(map(int, p.name.split("."))) > tuple(map(int, version.split(".")))
        for p in app.iterdir()
        if re.fullmatch(r"\d+\.\d+\.\d+", p.name)
    ):
        raise ValueError("Refusing to downgrade templates")
    blob = download(f"https://github.com/{REPO}/releases/download/{tag}/{name}")
    with tempfile.TemporaryDirectory(dir=local.parent) as tmp:
        root = Path(tmp) / APP
        unpack(blob, asset.get("digest"), version, root)
        validate_template(root, version, app)
        if not app.exists():
            root.rename(app)
        else:
            if target.exists():
                for src in (root / version).rglob("*"):
                    dst = target / src.relative_to(root / version)
                    if dst.is_symlink() or (
                        src.is_file() and src.read_bytes() != dst.read_bytes()
                    ):
                        raise ValueError(
                            "Existing template modified, refusing overwrite"
                        )
            else:
                (root / version).rename(target)
            for src in root.iterdir():
                if not src.is_file():
                    continue
                dst = app / src.name
                if dst.is_symlink():
                    raise ValueError("Refusing linked metadata")
                if not dst.exists() or dst.read_bytes() != src.read_bytes():
                    src.replace(dst)
    print(f"{APP} {tag} verified. Sync local apps in 1Panel.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--panel", type=Path, default=Path("/opt/1panel"))
    panel = parser.parse_args().panel
    fd = os.open(panel / "resource/apps/local", os.O_DIRECTORY)
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    sync(
        panel,
        json.loads(download(f"https://api.github.com/repos/{REPO}/releases/latest")),
    )

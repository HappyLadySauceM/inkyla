import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import sync


SOURCE = Path(__file__).resolve().parent


class TemplateSyncTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.panel = Path(temp.name)
        self.local = self.panel / "resource/apps/local"
        self.legacy = self.local / "knowledge-core"
        self.legacy.mkdir(parents=True)
        (self.legacy / "data.yml").write_text("legacy")
        self.current = self.local / "inkyla-v3"

    def install(self, tag="v3.0.0", *, repo="inkyla", root="inkyla-v3",
                meta=None, extra_image="", prerelease=False, draft=False, digest=None):
        version = tag[1:]
        data = io.BytesIO()
        files = {
            "data.yml": meta or (SOURCE / "data.yml").read_text(),
            "logo.png": "logo",
            "README.md": "readme",
            "LICENSE-lucide": "license",
            "sync.py": "not executed",
            f"{version}/docker-compose.yml": f"image: ghcr.io/happyladysaucem/{repo}:{tag}\n{extra_image}",
            f"{version}/scripts/init.sh": "init",
            f"{version}/scripts/upgrade.sh": "upgrade",
            f"{version}/data.yml": "fields",
            f"{version}/configs/config.yaml": "settings",
        }
        with tarfile.open(fileobj=data, mode="w:gz") as archive:
            for name, content in files.items():
                item = tarfile.TarInfo(root + "/" + name)
                item.size = len(content.encode())
                archive.addfile(item, io.BytesIO(content.encode()))
        blob = data.getvalue()
        name = f"knowledge-core-{tag}-1panel.tar.gz"
        release = {
            "tag_name": tag, "draft": draft, "prerelease": prerelease,
            "assets": [{"name": name, "digest": digest or "sha256:" + hashlib.sha256(blob).hexdigest()}],
        }
        with patch.object(sync, "download", return_value=blob) as download:
            sync.sync(self.panel, release)
            download.assert_called_once_with(
                f"https://github.com/HappyLadySauceM/inkyla/releases/download/{tag}/{name}"
            )

    def test_download_retries_timeout(self):
        with (
            patch.object(sync, "fetch", side_effect=[TimeoutError(), b"ok"]),
            patch.object(sync.time, "sleep"),
        ):
            self.assertEqual(sync.download("https://example.org"), b"ok")

    def test_refuse_overwriting_local_edits(self):
        self.install()
        compose = self.current / "3.0.0/docker-compose.yml"
        compose.write_text("local")
        with self.assertRaisesRegex(ValueError, "Existing template modified"):
            self.install()
        self.assertEqual(compose.read_text(), "local")

    def test_isolated_idempotent_sync_and_same_major_update(self):
        self.install()
        (self.current / "sync.py").write_text("installed")
        self.install()
        self.install("v3.1.0")
        self.assertEqual((self.legacy / "data.yml").read_text(), "legacy")
        self.assertEqual(list(self.legacy.iterdir()), [self.legacy / "data.yml"])
        self.assertEqual((self.current / "sync.py").read_text(), "installed")
        self.assertTrue((self.current / "3.0.0/docker-compose.yml").is_file())
        self.assertIn("ghcr.io/happyladysaucem/inkyla:v3.1.0", (self.current / "3.1.0/docker-compose.yml").read_text())
        with self.assertRaisesRegex(ValueError, "downgrade"):
            self.install()

    def test_reject_wrong_generation_or_unverified_assets(self):
        for params in (
            {"tag": "v2.7.0"}, {"tag": "v04.0.0"}, {"tag": "v3.0.0-rc.1"},
            {"prerelease": True}, {"draft": True}, {"digest": "wrong"},
            {"root": "../escape"}, {"repo": "inkyla-v3"}, {"repo": "knowledge-core"}, {"root": "knowledge-core"}, {"extra_image": "image: old"},
            {"meta": "  key: knowledge-core\n  crossVersionUpdate: false"},
            {"meta": "  key: inkyla-v3\n  crossVersionUpdate: true"},
        ):
            with self.subTest(params=params), self.assertRaises(ValueError):
                self.install(**params)
            self.assertFalse(self.current.exists())

    def test_refuse_link_or_foreign_installation(self):
        self.current.symlink_to(self.legacy)
        with self.assertRaisesRegex(ValueError, "linked"):
            self.install()
        self.current.unlink()
        (self.current / "2.7.0").mkdir(parents=True)
        with self.assertRaisesRegex(ValueError, "mixed"):
            self.install()
        self.assertFalse((self.current / "3.0.0").exists())
        (self.current / "2.7.0").rmdir()
        meta = self.current / "data.yml"
        meta.write_text("  key: knowledge-core")
        with self.assertRaisesRegex(ValueError, "identity"):
            self.install()
        self.assertEqual(meta.read_text(), "  key: knowledge-core")


class PanelScriptsTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for directory in ("scripts", "configs"):
            shutil.copytree(SOURCE / directory, self.root / directory)
        upgrade = self.root / "scripts/upgrade.sh"
        upgrade.write_text(upgrade.read_text().replace("@TARGET_MAJOR@", "v3"))
        (self.root / ".env").write_text("KC_SITE_URL=https://example.org\nPANEL_APP_PORT_HTTP=3100\n")
        # Simulate Linux ownership checks without requiring root or touching real mounts.
        # 模拟 Linux 属主校验，测试无需 root，也不操作实际挂载。
        tools = self.root / "bin"
        tools.mkdir()
        (tools / "stat").write_text(
            '#!/bin/sh\ncase "$3" in updates) echo 0:0:755;; *) echo 10001:10001:700;; esac\n'
        )
        (tools / "install").write_text('#!/bin/sh\nmkdir "$8"\n')
        for path in tools.iterdir():
            path.chmod(0o755)
        self.env = dict(os.environ, PATH=str(tools) + os.pathsep + os.environ["PATH"])

    def script(self, name, expected):
        run = subprocess.run(["bash", f"scripts/{name}.sh"], cwd=self.root, env=self.env,
                             text=True, capture_output=True, timeout=10)
        self.assertEqual(run.returncode == 0, expected, run.stderr)

    def test_init_checks_all_mounts_before_creating_any(self):
        for directory in ("data", "updates", "backups"):
            with self.subTest(directory=directory):
                mount = self.root / directory
                mount.mkdir()
                old = mount / ".legacy"
                old.write_text("preserved")
                self.script("init", False)
                self.assertEqual(old.read_text(), "preserved")
                self.assertEqual([d for d in ("data", "updates", "backups") if (self.root / d).exists()],
                                 [directory])
                old.unlink()
                mount.rmdir()
        (self.root / "updates").symlink_to(self.root / "configs")
        self.script("init", False)
        self.assertFalse((self.root / "data").exists())

    def test_v4_rejects_existing_v3(self):
        script = self.root / "scripts/upgrade.sh"
        script.write_text((SOURCE / "scripts/upgrade.sh").read_text().replace("@TARGET_MAJOR@", "v4"))
        self.script("init", True)
        for version, accepted in [("v3.2.0", False), ("v4.0.0", True), ("v5.0.0", False)]:
            (self.root / "updates/current.json").write_text(json.dumps({"build": {"version": version, "edition": "free"}}))
            self.script("upgrade", accepted)

    def test_new_instance_and_upgrade_guard(self):
        self.script("init", True)
        self.script("upgrade", False)
        state = self.root / "updates/current.json"
        for version, edition, valid in (
            ("v2.7.0", "pro", False), ("v4.0.0", "free", False), ("v3.0.0", "", False),
            ("v3.0.0-rc.1", "pro", True), ("v3.0.0", "free", True),
        ):
            with self.subTest(version=version, edition=edition):
                original = json.dumps({"build": {"version": version, "edition": edition}})
                state.write_text(original)
                self.script("upgrade", valid)
                self.script("init", False)
                self.assertEqual(state.read_text(), original)
        state.unlink()
        state.symlink_to(self.root / ".env")
        self.script("upgrade", False)

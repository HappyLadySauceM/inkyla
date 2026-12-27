import hashlib
import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import sync


class SyncV2Test(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        # Keep the historical V2 fixtures outside the V3 installer.
        # 旧版验证策略仅供 V2 回归使用，不进入 V3 安装脚本。
        legacy = patch.multiple(sync, APP="knowledge-core", MAJOR=2, REPO="HappyLadySauceM/inkyla",
                                validate_template=self.legacy_template)
        legacy.start()
        self.addCleanup(legacy.stop)
        self.panel = Path(tmp.name)
        self.app = self.panel / "resource/apps/local/knowledge-core"
        (self.app / "1.1.0").mkdir(parents=True)
        state = (
            self.panel / "apps/local/knowledge-core/knowledge-core/updates/current.json"
        )
        state.parent.mkdir(parents=True)
        state.write_text(json.dumps({"build": {"version": "v2.3.0"}}))
        self.state = state
        self.release = {"tag_name": "v2.3.0", "draft": False, "prerelease": False}

    def legacy_template(self, root, version, app):
        repo = "knowledge-core" if tuple(map(int, version.split("."))) <= (2, 6, 0) else "inkyla"
        image = f"image: ghcr.io/happyladysaucem/{repo}:v{version}"
        if image not in (root / version / "docker-compose.yml").read_text().splitlines():
            raise ValueError("Unexpected image tag")
        meta = root / "data.yml"
        data = meta.read_text()
        if "  crossVersionUpdate: false" in data and (app / "1.1.0").exists():
            if version != "2.3.0" or json.loads(self.state.read_text())["build"]["version"] != "v2.3.0":
                raise ValueError("Upgrade the running application first")
            meta.write_text(data.replace("crossVersionUpdate: false", "crossVersionUpdate: true"))

    def install(self, extra=None, digest=None, repo="knowledge-core"):
        version = self.release["tag_name"][1:]
        data = io.BytesIO()
        with tarfile.open(fileobj=data, mode="w:gz") as archive:
            files = {
                "data.yml": "  crossVersionUpdate: " + ("false" if version == "2.3.0" else "true"),
                f"{version}/docker-compose.yml": f"image: ghcr.io/happyladysaucem/{repo}:v{version}",
            }
            for name in [
                "logo.png",
                "README.md",
                "LICENSE-lucide",
                f"{version}/scripts/init.sh",
                f"{version}/scripts/upgrade.sh",
                f"{version}/data.yml",
                f"{version}/configs/config.yaml",
            ]:
                files[name] = "test"
            if extra:
                files[extra] = "invalid"
            for name, content in files.items():
                item = tarfile.TarInfo("knowledge-core/" + name)
                item.size = len(content)
                archive.addfile(item, io.BytesIO(content.encode()))
        blob = data.getvalue()
        self.release["assets"] = [
            {
                "name": f"knowledge-core-v{version}-1panel.tar.gz",
                "digest": digest or "sha256:" + hashlib.sha256(blob).hexdigest(),
            }
        ]
        with patch.object(sync, "download", return_value=blob):
            sync.sync(self.panel, self.release)

    def test_new_templates_require_inkyla_image(self):
        self.release["tag_name"] = "v2.6.1"
        with self.assertRaisesRegex(ValueError, "Unexpected image tag"):
            self.install()
        self.install(repo="inkyla")
        self.assertTrue((self.app / "2.6.1/docker-compose.yml").is_file())

    def test_download_retries_timeout(self):
        with (
            patch.object(sync, "fetch", side_effect=[TimeoutError(), b"ok"]),
            patch.object(sync.time, "sleep"),
        ):
            self.assertEqual(sync.download("https://example.org"), b"ok")

    def test_repeat_and_conflict(self):
        self.install()
        self.install()
        self.assertTrue((self.app / "1.1.0").is_dir())
        self.assertIn("true", (self.app / "data.yml").read_text())
        file = self.app / "2.3.0/docker-compose.yml"
        file.write_text("local")
        with self.assertRaises(ValueError):
            self.install()
        self.assertEqual(file.read_text(), "local")

    def test_bundled_script_cannot_replace_scheduled_copy(self):
        script = self.app / "sync.py"
        script.write_text("installed")
        self.install(extra="sync.py")
        self.assertEqual(script.read_text(), "installed")

    def test_reject_before_publish(self):
        for args in [{"digest": "wrong"}, {"extra": "../escape"}]:
            with self.assertRaises(ValueError):
                self.install(**args)
        self.state.write_text('{"build":{"version":"v1.1.0"}}')
        with self.assertRaises(ValueError):
            self.install()
        self.release["prerelease"] = True
        with self.assertRaises(ValueError):
            self.install()
        self.assertFalse((self.app / "2.3.0").exists())

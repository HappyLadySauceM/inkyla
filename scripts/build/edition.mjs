import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Check the actual inputs as well as the export descriptor. Never label a mixed tree Free.
// 同时核对实际源码与导出信息，避免把混合目录误标为免费版。
export function buildEdition(root = ".", commit) {
  const path = resolve(root, "local-build.json");
  const info = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { mode: "free" };
  assert.ok(["free", "combined"].includes(info.mode), "Invalid build mode");
  const pro = info.mode === "combined";
  if (existsSync(path) && commit) assert.equal(info.core, commit, "Different core revision");
  for (const marker of ["internal/agent/infrastructure/chat.go", "internal/licensing", "web/src/extensions/site"]) {
    assert.equal(existsSync(resolve(root, marker)), pro, "Inconsistent edition inputs");
  }
  return pro ? "pro" : "free";
}

export function delivery(seed, migrations, free) {
  const { version, commit, edition, arch = "amd64" } = seed;
  assert.ok(["amd64", "arm64"].includes(arch));
  assert.match(version, /^v(?:[3-9]|[1-9]\d{1,6})(?:\.(?:0|[1-9]\d{0,6})){2}(-rc\.[1-9]\d*)?$/);
  assert.ok(["free", "pro"].includes(edition));
  if (free !== undefined) {
    assert.equal(edition, "pro");
    assert.ok(!version.includes("-rc."));
    assert.equal(free.edition, "free");
    assert.equal(free.from_edition, "free");
    assert.equal(free.version, version);
    assert.equal(free.commit, commit);
    assert.equal(free.platform, "linux/" + arch);
    assert.deepEqual(free.migrations, migrations);
  }
  return {
    edition,
    platform: "linux/" + arch,
    from_edition: free === undefined ? edition : "free",
    min_launcher: 3,
    min_version: version.split(".")[0] + ".0.0",
    rollback_compatible: free !== undefined,
    archive: (edition === "free" ? "knowledge-core-" : "inkyla-pro-") + version + "-linux-" + arch + ".tar.gz",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(buildEdition());
}

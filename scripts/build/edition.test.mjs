import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildEdition, delivery } from "./edition.mjs";

test("mixed inputs and stale core pins cannot be labelled Free or Pro", (t) => {
  const root = mkdtempSync(join(tmpdir(), "edition-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(buildEdition(root), "free");
  mkdirSync(join(root, "internal/licensing"), { recursive: true });
  assert.throws(() => buildEdition(root));
  writeFileSync(join(root, "local-build.json"), JSON.stringify({ mode: "combined", core: "a" }));
  assert.throws(() => buildEdition(root));
  mkdirSync(join(root, "web/src/extensions/site"), { recursive: true });
  mkdirSync(join(root, "internal/agent/infrastructure"), { recursive: true });
  writeFileSync(join(root, "internal/agent/infrastructure/chat.go"), "");
  assert.equal(buildEdition(root, "a"), "pro");
  assert.throws(() => buildEdition(root, "b"));
});

test("a swap must match both databases and the same stable Free build", () => {
  const migrations = { sqlite: ["one"], postgres: ["two"] };
  const build = { version: "v3.0.0", commit: "a", edition: "pro" };
  const free = { ...build, edition: "free", from_edition: "free", migrations };
  assert.equal(delivery(free, migrations).archive, "knowledge-core-v3.0.0-linux-amd64.tar.gz");
  assert.equal(delivery(build, migrations).from_edition, "pro");
  const swap = delivery(build, migrations, free);
  assert.equal(swap.from_edition, "free");
  assert.equal(swap.archive, "inkyla-pro-v3.0.0-linux-amd64.tar.gz");
  assert.ok(swap.rollback_compatible);
  for (const diff of [{ version: "v3.0.1" }, { commit: "b" }, { edition: "pro" }, { from_edition: "pro" },
    { migrations: { ...migrations, postgres: [] } }, { migrations: { ...migrations, sqlite: [] } }]) {
    assert.throws(() => delivery(build, migrations, { ...free, ...diff }));
  }
  assert.throws(() => delivery(free, migrations, free));
  assert.throws(() => delivery({ ...build, version: "v2.7.0" }, migrations));
});

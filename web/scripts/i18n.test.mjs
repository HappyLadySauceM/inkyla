import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("incremental review rejects stale, incomplete and malformed batches", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "i18n-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (code) => join(dir, "messages", code, "ui.json");
  const save = (path, data) => writeFileSync(path, JSON.stringify(data));
  const packet = join(dir, "updates.json");
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  function run(mode, pass = true, out = packet) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./i18n.mjs", import.meta.url)), mode, dir, out],
      { encoding: "utf8" },
    );
    assert.equal(result.status === 0, pass, result.stderr);
  }
  for (const code of [
    "zh-CN",
    "zh-TW",
    "en",
    "ja",
    "ko",
    "fr",
    "de",
    "es",
    "pt",
    "ru",
  ]) {
    mkdirSync(join(dir, "messages", code), { recursive: true });
    save(file(code), { title: "{name}", remove: "old", keep: "fixed" });
  }
  run("export");
  save(
    packet,
    read(packet).map((row) => ({ ...row, reviewed: true })),
  );
  run("import");
  run("check");
  save(file("zh-CN"), { title: "新 {name}", keep: "fixed", add: "新增" });
  run("check", false);
  const delta = join(dir, "delta.json");
  run("export", true, delta);
  const changes = read(delta);
  assert.equal(changes.length, 27);
  assert(!changes.some((row) => row.key === "keep"));
  save(packet, changes);
  run("import", false);
  const approved = changes.map((row) => ({
    ...row,
    translation: row.key === "add" ? "new" : row.translation,
    reviewed: true,
  }));
  approved[0].translation = "broken";
  save(packet, approved);
  run("import", false);
  assert.equal(read(file("en")).remove, "old");
  approved[0].translation = "{name}";
  save(packet, approved);
  save(file("en"), { title: "manual {name}", remove: "old", keep: "fixed" });
  run("import", false);
  assert.equal(read(file("en")).title, "manual {name}");
  const en = approved.find((row) => row.code === "en" && row.key === "title");
  en.before = en.translation = "manual {name}";
  save(packet, approved);
  run("import");
  run("check");
  assert.deepEqual(read(file("en")), {
    title: "manual {name}",
    keep: "fixed",
    add: "new",
  });
  writeFileSync(
    file("en"),
    '{"title":"{name}","title":"{name}","keep":"fixed","add":"new"}',
  );
  run("check", false);
});

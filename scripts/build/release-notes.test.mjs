import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { stableNotes, validateNotes } from "./release-notes.mjs";

test("current release follows the publishing contract", async () => {
  await stableNotes((await readFile("pkg/version/VERSION", "utf8")).trim());
});

test("reject incomplete, duplicated or non-public release notes", async () => {
  const text = await stableNotes("v2.6.0");
  for (const invalid of [
    text.replace("⚠️ ", ""),
    text.replace("### 🙏 贡献者", ""),
    text.replace("### ✨ 新增功能", "### ✨ 新增功能\n\n### ✨ 新增功能"),
    text.replace(/\[#78\]\([^)]+\)/, ""),
    text.replace("github.com", "example.org"),
    text.replace("/blob/v2.6.0/", "/blob/main/"),
    text + "\n完整变更",
  ]) assert.throws(() => validateNotes(invalid, "v2.6.0"));
});

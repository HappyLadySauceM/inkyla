import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { stableNotes, validateNotes } from "./release-notes.mjs";

test("current release follows the publishing contract", async () => {
  await stableNotes((await readFile("pkg/version/VERSION", "utf8")).trim());
});

test("reject incomplete, duplicated or non-public release notes", async () => {
  const version = "v3.0.0";
  const text = await stableNotes(version);
  const withPR = text.replace(/^- .+$/gm, "- 修复显示问题。[#78](https://github.com/HappyLadySauceM/inkyla/pull/78)");
  validateNotes(withPR, version);
  for (const invalid of [
    text.split("#### 🌐 ru")[0],
    text.replace("en · English", "ja · 日本語"),
    text.replace("Installation guide](", "Installation guide] ("),
    text.replace("⚠️ ", ""),
    text.replace("### 🙏 贡献者", ""),
    text.replace("### ✨ 新增功能", "### ✨ 新增功能\n\n### ✨ 新增功能"),
    withPR.replace(/\[#78\]\([^)]+\)/, ""),
    text.replace("github.com", "example.org"),
    text.replace("/blob/v3.0.0/", "/blob/main/"),
    text.replace("inkyla/", "inkyla-v3/"),
    text + "\n完整变更",
  ]) assert.throws(() => validateNotes(invalid, version));
});

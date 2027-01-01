import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { stableNotes, validateNotes } from "./release-notes.mjs";

test("current release follows the publishing contract", async () => {
  const version = (await readFile("pkg/version/VERSION", "utf8")).trim();
  await stableNotes(version);
  const compose = await readFile("docker-compose.production.yaml", "utf8");
  assert.equal(compose.match(/inkyla:\$\{KC_TAG:-([^}]+)\}/)?.[1], version);
});

test("reject incomplete, duplicated or non-public release notes", async () => {
  const version = "v3.0.0";
  const text = await stableNotes(version);
  const withPR = text.replace(/^- .+$/gm, "- 修复显示问题。[#78](https://github.com/HappyLadySauceM/inkyla/pull/78)");
  validateNotes(withPR, version);
  for (const invalid of [
    text.split("#### 🌐 en")[0],
    text + "\n#### 🌐 ja · 日本語\n追加",
    text + "\n#### 🌐 en · English\nDuplicate",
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

test("each language has a linked quick start with valid local references", async () => {
  const names = JSON.parse(await readFile("web/src/lib/i18n/locales.json", "utf8"));
  const guide = await readFile("docs/guide.md", "utf8");
  for (const [code, name] of Object.entries(names)) {
    assert.ok(guide.includes("[" + name + "](i18n/" + code + ".md)"));
    const doc = await readFile("docs/i18n/" + code + ".md", "utf8");
    assert.ok(doc.includes("/" + code + "/rss.xml") && doc.includes("/motion-sdk/kit.zip"));
    for (const [, link] of doc.matchAll(/\]\(([^)]+)\)/g))
      await readFile("docs/i18n/" + link);
  }
});

test("V4 notes use tagged guides and reject unsupported versions", async () => {
  const text = await stableNotes("v4.0.0");
  for (const version of ["v2.0.0", "v4.0.0-rc.1", "v05.0.0"]) {
    assert.throws(() => validateNotes(text.replaceAll("v4.0.0", version), version));
  }
});

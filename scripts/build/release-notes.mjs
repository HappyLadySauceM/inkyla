import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";

const repo = "https://github.com/HappyLadySauceM/inkyla";
const groups = [
  "✨ 新增功能",
  "🛠️ 问题修复",
  "⚡ 体验与性能优化",
  "🔧 工程与文档改进",
];

export function validateNotes(text, version) {
  assert.match(version, /^v3\.\d+\.\d+$/);
  assert.ok(!/完整变更|## Download|容器镜像|<|!\[/.test(text), "Unexpected generated content or markup");
  const guide = repo + "/blob/" + version + "/";
  for (const link of text.match(/https?:[^)\s]+/g) ?? []) {
    assert.ok(link.startsWith(guide) ||
      (link.startsWith(repo + "/pull/") && /^\d+$/.test(link.slice(repo.length + 6))),
      "Use links to public PRs or tagged guides");
  }
  const names = JSON.parse(readFileSync(new URL("../../web/src/lib/i18n/locales.json", import.meta.url), "utf8"));
  const [original, ...localized] = text.split(/^#### 🌐 /m);
  const languages = Object.entries(names).filter(([code]) => code !== "zh-CN");
  assert.equal(localized.length, languages.length, "Missing or extra release translation");
  const links = source => [...source.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]).sort();
  for (const [i, block] of localized.entries()) {
    const [code, name] = languages[i];
    const [header, ...body] = block.split("\n");
    assert.equal(header, code + " · " + name);
    assert.ok(body.join("").trim() && !/^#{1,4} /m.test(body.join("\n")), "Invalid translation");
    assert.deepEqual(links(block), links(original), "Release links differ for " + code);
  }
  const sections = original.split(/^## /m);
  assert.equal(sections.length, 3);
  assert.equal(sections[0], "");
  const [, upgrade, highlights] = sections;
  assert.match(upgrade, /^⚠️ 升级前必读\n/);
  for (const part of ["备份", "迁移", "回退", "首次安装", guide]) {
    assert.ok(upgrade.includes(part), "Missing upgrade guidance: " + part);
  }
  const blocks = highlights.split(/^### /m);
  assert.match(blocks.shift(), /^更新亮点\n\s*[^#\s-]/);
  assert.match(blocks.pop() ?? "", /^🙏 贡献者\n[\s\S]*@[\w-]+/);
  assert.ok(blocks.length, "Missing release groups");
  let last = -1;
  for (const block of blocks) {
    const [title, ...lines] = block.trim().split("\n");
    const index = groups.indexOf(title);
    assert.ok(index > last, "Unknown, duplicated or unordered group: " + title);
    last = index;
    const items = lines.filter((line) => line.trim());
    assert.ok(items.length, "Empty group");
    for (const item of items) {
      const pr = item.match(/\[#(\d+)\]/)?.[1];
      assert.ok(item.startsWith("- ") && (
        (pr && item.includes(`[#${pr}](${repo}/pull/${pr})`)) ||
        (item.includes("官方编译版") && item.includes("](" + guide))
      ), "Each item needs a public PR or an official feature guide");
    }
  }
}

export async function stableNotes(version) {
  const text = (await readFile("docs/releases/" + version + ".md", "utf8")).trim();
  validateNotes(text, version);
  return text;
}

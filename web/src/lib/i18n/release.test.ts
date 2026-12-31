import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { locales, localeNames } from "./locale";
import { releaseNotes } from "./release";
import { version } from "./catalogs";

const notes = readFileSync("../docs/releases/v3.0.0.md", "utf8");
it("双语说明仅为英文界面选择英文，其他语言回退到中文原文", () => {
  const [original, english] = notes.split("#### 🌐 en · English");
  for (const code of locales) {
    const result = releaseNotes(notes, code, "Changes");
    expect(result.fallback).toBe(code !== "zh-CN" && code !== "en");
    expect(result.text).toBe((code === "en" ? english : original).trim());
  }
});
it("兼容历史十语清单，保留完整变更链接", async () => {
  const legacy = locales
    .map(
      (code) =>
        (code === "zh-CN"
          ? ""
          : "#### 🌐 " + code + " · " + localeNames[code] + "\n") +
        code +
        " [Guide](docs/guide.md)",
    )
    .join("\n");
  const results = new Set<string>();
  for (const code of locales) {
    const result = releaseNotes(
      legacy + "\n\n[完整变更 · v3.0.0 → v3.0.1](https://example.com)",
      code,
      (await version.get(code))("changes"),
    );
    expect(result.fallback).toBe(false);
    expect(result.text).not.toContain("#### 🌐");
    expect(result.text).toContain("docs/guide.md");
    expect(result.text).toContain((await version.get(code))("changes"));
    expect(result.text).toContain("](https://example.com)");
    results.add(result.text.split("\n")[0]);
  }
  expect(results.size).toBe(locales.length);
});
it("旧清单、缺失或重复语言段安全回退到原文", async () => {
  for (const s of [
    notes.split("#### 🌐")[0],
    notes.replace(localeNames.en, "日本語"),
    notes + "\n#### 🌐 ja · 日本語\nextra",
  ]) {
    const result = releaseNotes(s, "en", (await version.get("en"))("changes"));
    expect(result.fallback).toBe(true);
    expect(result.text).toBe(
      releaseNotes(notes, "zh-CN", (await version.get("zh-CN"))("changes"))
        .text,
    );
  }
});

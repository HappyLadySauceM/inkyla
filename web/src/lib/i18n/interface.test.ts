import { expect, test } from "vitest";
import { createTranslator } from "next-intl";
import { locales } from "./locale";
import { admin, reader, common } from "./catalogs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

test("dynamic values stay literal and plural forms follow the locale", async () => {
  const text = await admin.get("en");
  expect(text("confirmVersion", { from: "$&{}", to: "保存草稿" })).toBe(
    "Update from $&{} to 保存草稿",
  );
  expect((await admin.get("zh-CN"))("confirmVersion", { from: 1, to: 2 })).toBe(
    "将从 1 更新至 2",
  );
  expect(text.label("constructor")).toBe("constructor");
  expect(text("characterCount", { count: 1 })).toBe("1 character");
  expect((await admin.get("ru"))("characterCount", { count: 22 })).toBe(
    "22 символа",
  );
  expect(text("mcpCallCount", { count: 1 })).toBe("1 MCP call");
  expect(text("mcpCallCount", { count: 2 })).toBe("2 MCP calls");
  expect((await admin.get("ru"))("mcpCallCount", { count: 5 })).toBe(
    "5 вызовов MCP",
  );
  expect(text("placeFriendsOnItsOwnLineToEmbed")).toContain("{{friends}}");
  expect((await common.get("en"))("lineCount", { count: 1 })).toBe("1 line");
  for (const [locale, singular, plural] of [
    ["de", "Zeile", "Zeilen"],
    ["es", "línea", "líneas"],
    ["fr", "ligne", "lignes"],
    ["pt", "linha", "linhas"],
  ] as const) {
    const t = await common.get(locale);
    expect(t("lineCount", { count: 1 })).toBe("1 " + singular);
    expect(t("lineCount", { count: 2 })).toBe("2 " + plural);
  }
  expect((await reader.get("en"))("commentText")).toBe("Comment text");
  for (const [locale, singular, plural] of [
    ["de", "Zeile", "Zeilen"],
    ["es", "línea", "líneas"],
    ["fr", "ligne", "lignes"],
    ["pt", "linha", "linhas"],
  ] as const) {
    const t = await common.get(locale);
    expect(t("lineCount", { count: 1 })).toBe("1 " + singular);
    expect(t("lineCount", { count: 2 })).toBe("2 " + plural);
  }
  expect((await reader.get("en"))("priorityLabel")).toBe("· Priority");
});

const files = [
  "src/lib/i18n/messages",
  ...readdirSync("src/extensions")
    .map((name) => join("src/extensions", name, "messages"))
    .filter((path) => existsSync(path)),
];

test.each(locales)(
  "ICU, placeholders and technical identifiers in %s",
  (locale) => {
    const normalize = (value: string) =>
      value.toLowerCase().replace(/(\d)[,.\s](?=\d{3}\b)/gu, "$1");
    for (const root of files) {
      const modules = readdirSync(join(root, "zh-CN")).sort();
      expect(readdirSync(join(root, locale)).sort()).toEqual(modules);
      for (const resource of modules) {
        const read = (code: string): Record<string, string> =>
          JSON.parse(readFileSync(join(root, code, resource), "utf8"));
        const reference = read("zh-CN"),
          messages = read(locale);
        expect(Object.keys(messages).sort()).toEqual(
          Object.keys(reference).sort(),
        );
        const translate = createTranslator({
          locale,
          messages,
          onError(error) {
            throw error;
          },
        });
        const args = (v: string) =>
          [...v.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
        for (const [key, source] of Object.entries(reference)) {
          const value = messages[key],
            message = resource + " / " + key + " / " + locale;
          expect(value.trim(), message).toBeTruthy();
          expect(args(value), message).toEqual(args(source));
          expect(value, message).not.toMatch(/[�⁇]|<unk>/);
          if (!["zh-CN", "zh-TW", "ja"].includes(locale))
            expect(value, message).not.toMatch(/\p{Script=Han}/u);
          for (const number of value.includes(", plural,")
            ? [0, 1, 2, 5, 11, 21, 101]
            : [1]) {
            translate(
              key,
              Object.fromEntries(args(source).map((name) => [name, number])),
            );
          }
          if (
            ![
              "admin.json",
              "editor.json",
              "monitor.json",
              "settings.json",
              "media.json",
              "reader.json",
              "common.json",
            ].includes(resource)
          )
            continue;
          const tokens = normalize(source).match(
            /\d+|mib|utf-8|markdown|webassembly|asset:|\{\{friends\}\}|google analytics|codex|\b(?:pro|mcp|rss|json|zip|api|seo|geo|pdf|html)\b/g,
          );
          for (const token of tokens ?? [])
            expect(normalize(value), message).toContain(token);
        }
      }
    }
  },
  30000,
);

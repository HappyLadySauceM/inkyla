import { expect, test } from "vitest";
import { locales } from "./locale";
import { interfaceText } from "./interface";
import common from "./common.json";
import controls from "./controls.json";
import reader from "./reader-controls.json";

test("all interface translations preserve argument counts", () => {
  for (const catalog of [controls, reader, common]) {
    for (const [source, phrases] of Object.entries(catalog)) {
      for (const locale of locales) {
        if (locale === "zh-CN") continue;
        const phrase = phrases[locale];
        expect(phrase?.trim(), source + " / " + locale).toBeTruthy();
        expect(phrase.split("{}").length).toBe(source.split("{}").length);
      }
    }
  }
});

test("dynamic values remain literal and are never translated", () => {
  const text = interfaceText(controls);
  expect(text("en")("将从 {} 更新至 {}", "$&{}", "保存草稿")).toBe(
    "Update from $&{} to 保存草稿",
  );
  expect(text("zh-CN")("将从 {} 更新至 {}", 1, 2)).toBe("将从 1 更新至 2");
  expect(text("en")("constructor")).toBe("constructor");
  expect(interfaceText(reader)("en")("评论正文")).toBe("Comment text");
});

test("translated controls keep units, limits and technical identifiers", () => {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/(\d)[,.\s](?=\d{3}\b)/gu, "$1");
  for (const catalog of [controls, reader, common]) {
    for (const [source, phrases] of Object.entries(catalog)) {
      const tokens = normalize(source).match(
        /\d+|mib|utf-8|markdown|webassembly|asset:|\{\{friends\}\}|google analytics|codex|\b(?:pro|mcp|rss|json|zip|api|seo|geo|pdf|html)\b/g,
      );
      for (const [locale, value] of Object.entries(phrases)) {
        const message = source + " / " + locale;
        expect(value, message).not.toMatch(/[�⁇]|<unk>/);
        for (const token of tokens ?? []) {
          expect(normalize(value), message).toContain(token);
        }
      }
    }
  }
});

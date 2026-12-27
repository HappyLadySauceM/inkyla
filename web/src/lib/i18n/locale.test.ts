import { expect, it } from "vitest";
import { isLocale, locales, resolveLocale } from "./locale";

const all = { enabled: locales, fallback: "zh-CN" } as const;

it("只接受十个规范语言标识", () => {
  expect(locales).toEqual([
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
  ]);
  for (const value of [
    "constructor",
    "__proto__",
    "../en",
    "en-US",
    "zh",
    "ar",
    null,
  ])
    expect(isLocale(value)).toBe(false);
  for (const explicit of locales)
    expect(
      resolveLocale({
        ...all,
        explicit,
        account: "ja",
        visitor: "ko",
        acceptLanguage: "es",
      }),
    ).toBe(explicit);
});

it.each([
  ["zh-HK", "zh-TW"],
  ["zh-Hant", "zh-TW"],
  ["zh-SG", "zh-CN"],
  ["zh-Hans-HK", "zh-CN"],
  ["PT-br", "pt"],
  ["fr;q=0.5, de-AT;q=0.9, en;q=0", "de"],
  ["ru;q=0.7, ja;q=0.7", "ru"],
  ["*, aa--, es;q=2, fr;q=0, ko-KR", "ko"],
])("浏览器语言 %s 匹配 %s", (acceptLanguage, code) => {
  expect(resolveLocale({ ...all, acceptLanguage })).toBe(code);
});

it("忽略停用的偏好，使用账号、浏览器或站点默认值", () => {
  const site = {
    enabled: ["en", "ja", "fr"],
    fallback: "en",
    acceptLanguage: "de-DE, ja-JP;q=0.8",
  } as const;
  expect(resolveLocale({ ...site, account: "fr", visitor: "ja" })).toBe("fr");
  expect(resolveLocale({ ...site, account: "ru", visitor: "fr" })).toBe("fr");
  expect(resolveLocale({ ...site, visitor: "es" })).toBe("ja");
  expect(resolveLocale({ ...site, acceptLanguage: "de-DE" })).toBe("en");
  expect(() => resolveLocale({ ...site, fallback: "ru" })).toThrow(RangeError);
});

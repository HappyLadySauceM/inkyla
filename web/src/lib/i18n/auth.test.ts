import { it, expect } from "vitest";
import { authMessages, type AuthKey } from "./auth";
import { locales } from "./locale";

it.each(locales)("%s 身份页面的消息键和具名参数与中文一致", (code) => {
  const reference = authMessages["zh-CN"];
  const messages = authMessages[code];
  const args = (s: string) => s.match(/\{[^}]+\}/g)?.sort() ?? [];
  expect(Object.keys(messages).sort()).toEqual(Object.keys(reference).sort());
  for (const key of Object.keys(reference) as AuthKey[]) {
    expect(messages[key].trim(), key).not.toBe("");
    expect(args(messages[key]), key).toEqual(args(reference[key]));
    if (!code.startsWith("zh") && code !== "ja")
      expect(messages[key], key).not.toMatch(/\p{Script=Han}/u);
  }
});

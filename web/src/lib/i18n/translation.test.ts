import { it, expect } from "vitest";
import { locales } from "./locale";
import blog from "./blog.json";
import translations from "./translation.json";
import version from "./version.json";

it("阅读页、译文编辑器和发行说明覆盖所有语言及修订号占位符", () => {
  for (const dictionary of [translations, version, blog]) {
    expect(Object.keys(dictionary)).toEqual(locales);
    for (const locale of locales) {
      const messages: Record<string, string> = dictionary[locale];
      expect(Object.keys(messages)).toEqual(Object.keys(dictionary["zh-CN"]));
      for (const [key, source] of Object.entries(dictionary["zh-CN"])) {
        expect(messages[key].trim()).not.toBe("");
        expect(messages[key].match(/\{\w+\}/g)).toEqual(
          source.match(/\{\w+\}/g),
        );
      }
    }
  }
});

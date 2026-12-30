import { it, expect } from "vitest";
import { locales } from "./locale";
import { blog, translation, version, navigation } from "./catalogs";
it.each(locales)(
  "%s 阅读页、导航、译文编辑器和发行说明的键与参数一致",
  async (locale) => {
    for (const catalog of [blog, translation, version, navigation]) {
      const reference: Record<string, string> = (await catalog.get("zh-CN"))
        .labels;
      const messages: Record<string, string> = (await catalog.get(locale))
        .labels;
      expect(Object.keys(messages)).toEqual(Object.keys(reference));
      for (const [key, source] of Object.entries(reference)) {
        expect(messages[key].trim()).not.toBe("");
        expect(messages[key].match(/\{\w+\}/g)?.sort()).toEqual(
          source.match(/\{\w+\}/g)?.sort(),
        );
      }
    }
  },
);

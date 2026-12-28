import { expect, it } from "vitest";
import { localPath, splitLanguage } from "./reading";
import { locales } from "./locale";

it("语言前缀只用于博客阅读和订阅", () => {
  for (const language of locales) {
    for (const path of [
      "/",
      "/posts/test",
      "/tags/demo",
      "/pages/about",
      "/rss.xml",
      "/search",
      "/archives",
    ]) {
      expect(splitLanguage(localPath(language, path))).toEqual({
        path,
        locale: language,
      });
    }
    for (const path of [
      "/api/v1/auth/csrf",
      "/login",
      "/admin",
      "/preview/post",
      "/en/posts/hello",
      "#title",
      "//example.com",
      "https://example.com",
    ]) {
      expect(localPath(language, path)).toBe(path);
    }
  }
});

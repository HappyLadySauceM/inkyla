import { isLocale, type Locale } from "./locale";

export type Languages = {
  primary: Locale;
  enabled: Locale[];
  missing: "prefer" | "include" | "separate";
  version: number;
};

export const readingCookie = "inkyla-reading-language";
export const languageHeader = "x-inkyla-reading-language";
export const readingPath =
  /^\/(?:$|(?:posts|pages|tags|categories)(?:\/[^/]+)?$|(?:archives|links|search|rss\.xml)$)/;
export function splitLanguage(path: string) {
  const first = path.split("/")[1];
  return isLocale(first)
    ? { locale: first, path: path.slice(first.length + 1) || "/" }
    : { locale: undefined, path };
}
export function localPath(locale: Locale | undefined, path: string) {
  if (!locale || !readingPath.test(path.split(/[?#]/)[0])) return path;
  return "/" + locale + path.replace(/^\/(?=$|[?#])/, "");
}

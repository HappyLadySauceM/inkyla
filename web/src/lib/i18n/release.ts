import { locales, localeNames, type Locale } from "./locale";
import messages from "./version.json";

// The server verifies the entire manifest before exposing notes. Never fetch a separate translation.
// 服务端验签完整清单后才会提供说明。这里不另行下载译文。
export function releaseNotes(notes: string, locale: Locale) {
  const suffix = notes.match(/\n\n\[完整变更 · [^\n]+$/)?.[0] ?? "";
  const [original, ...parts] = notes
    .slice(0, notes.length - suffix.length)
    .split(/^#### 🌐 /m);
  const codes = locales.filter((code) => code !== "zh-CN");
  const index = codes.indexOf(locale as (typeof codes)[number]);
  const complete =
    parts.length === codes.length &&
    codes.every(
      (code, i) =>
        parts[i].startsWith(code + " · " + localeNames[code] + "\n") &&
        parts[i].slice(parts[i].indexOf("\n")).trim(),
    );
  const fallback = locale !== "zh-CN" && !complete;
  const chosen =
    complete && index >= 0
      ? parts[index].slice(parts[index].indexOf("\n"))
      : original;
  return {
    fallback,
    text: chosen.trim() + suffix.replace("完整变更", messages[locale].changes),
  };
}

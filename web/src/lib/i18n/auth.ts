import zhCN from "./auth/zh-CN.json";
import zhTW from "./auth/zh-TW.json";
import en from "./auth/en.json";
import ja from "./auth/ja.json";
import ko from "./auth/ko.json";
import fr from "./auth/fr.json";
import de from "./auth/de.json";
import es from "./auth/es.json";
import pt from "./auth/pt.json";
import ru from "./auth/ru.json";
import type { Locale } from "./locale";

export type AuthMessages = typeof zhCN;
export type AuthKey = keyof AuthMessages;
export const authMessages = {
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  en,
  ja,
  ko,
  fr,
  de,
  es,
  pt,
  ru,
} satisfies Record<Locale, AuthMessages>;
export const authCookie = "inkyla-auth-language";

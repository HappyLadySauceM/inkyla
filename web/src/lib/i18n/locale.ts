import names from "./locales.json";

export type Locale = keyof typeof names;
export const locales = Object.keys(names) as Locale[];
export const localeNames = names;
export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && Object.hasOwn(names, value);

function browserLocale(tag: string): Locale | undefined {
  try {
    const parsed = new Intl.Locale(tag);
    if (parsed.language === "zh") {
      const script = parsed.maximize().script;
      if (script === "Hant") return "zh-TW";
      if (script === "Hans") return "zh-CN";
    } else if (isLocale(parsed.language)) return parsed.language;
  } catch {
    // Ignore invalid ranges without losing the rest of the header.
    // 忽略无效语言范围，继续匹配其余候选项。
  }
}

type Preference = {
  enabled: readonly Locale[];
  fallback: Locale;
  explicit?: string;
  account?: string;
  visitor?: string;
  acceptLanguage?: string | null;
};

export function resolveLocale(input: Preference): Locale {
  const { enabled, fallback, explicit, account, visitor, acceptLanguage } =
    input;
  if (!enabled.includes(fallback))
    throw new RangeError("Disabled default locale");
  for (const choice of [explicit, account, visitor])
    if (isLocale(choice) && enabled.includes(choice)) return choice;
  let selected = fallback,
    best = 0;
  for (const range of acceptLanguage?.split(",") ?? []) {
    const match =
      /^([a-z0-9-]+)(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(
        range.trim(),
      );
    if (!match) continue;
    const weight = Number(match[2] ?? 1);
    if (weight <= best) continue;
    const code = browserLocale(match[1]);
    if (code && enabled.includes(code)) {
      selected = code;
      best = weight;
    }
  }
  return selected;
}

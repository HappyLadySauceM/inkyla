import { locales, type Locale } from "./locale";

type Catalog = Record<string, Record<Exclude<Locale, "zh-CN">, string>>;

// Keep the locale and formatter stable across renders. Only static interface
// strings belong in the catalog. Substitute user data after lookup.
// 固定语言与格式化函数的引用。仅查找界面文案，用户数据在查找完成后填入。
export function interfaceText(catalog: Catalog) {
  const byLocale = new Map(
    locales.map((locale) => {
      const text = (source: string, ...values: unknown[]) => {
        const pattern =
          locale === "zh-CN" || !Object.hasOwn(catalog, source)
            ? source
            : catalog[source][locale];
        let index = 0;
        return pattern.replace(/\{\}/g, () =>
          index < values.length ? String(values[index++]) : "{}",
        );
      };
      return [locale, Object.assign(text, { locale })] as const;
    }),
  );
  return (locale: Locale) => byLocale.get(locale)!;
}

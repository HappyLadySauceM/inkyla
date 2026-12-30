import {
  createTranslator,
  createFormatter,
  type TranslationValues,
} from "next-intl";
import { use } from "react";
import type { Locale } from "./locale";

type Messages = Record<string, string>;

// Cache only immutable, bundled messages. The active locale always belongs to the caller.
// 只缓存打包时固定的文案，当前语言始终由调用方决定。
export function catalog<M extends Messages, L extends Locale = Locale>(
  load: (locale: L) => Promise<M>,
  labels: Readonly<Record<string, keyof M & string>> = {},
) {
  function prepare(locale: L, messages: M) {
    const translate = createTranslator({
      locale,
      messages: messages as Messages,
    });
    const format = createFormatter({ locale });
    const t = (key: keyof M & string, values?: TranslationValues) =>
      translate(String(key), values);
    function label(value: string) {
      return Object.hasOwn(labels, value) ? t(labels[value]) : value;
    }
    return Object.assign(t, { locale, format, label, labels: messages });
  }
  type Translator = ReturnType<typeof prepare>;
  const pending = new Map<L, Promise<Translator>>();

  function get(locale: L) {
    let request = pending.get(locale);
    if (!request) {
      request = load(locale).then(
        (messages) => {
          return prepare(locale, messages);
        },
        (error) => {
          pending.delete(locale);
          throw error;
        },
      );
      pending.set(locale, request);
    }
    return request;
  }
  const seeded = new WeakMap<M, Translator>();
  function useText(locale: L, seed?: M) {
    if (seed) {
      const existing = seeded.get(seed);
      if (existing) return existing;
      const translator = prepare(locale, seed);
      seeded.set(seed, translator);
      return translator;
    }
    // React replays suspended renders by call order. Always consume the same promise.
    // React 按调用顺序重放挂起的渲染，命中缓存时也必须读取同一 Promise。
    return use(get(locale));
  }
  return { get, useText };
}

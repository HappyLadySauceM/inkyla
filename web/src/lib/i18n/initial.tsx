"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  startTransition,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { splitLanguage } from "./reading";
import { AdminLanguage } from "./admin";
import type { Locale } from "./locale";
import { auth } from "./catalogs";

type Initial = {
  locale: Locale;
  common: typeof import("./messages/zh-CN/common.json");
  reader?: typeof import("./messages/zh-CN/reader.json");
  auth?: typeof import("./messages/zh-CN/auth.json");
  navigation?: typeof import("./messages/zh-CN/navigation.json");
};
const Seed = createContext<Initial | undefined>(undefined);
const SetLanguage = createContext<((code?: Locale) => void) | undefined>(
  undefined,
);

export function InitialLanguage({
  initial,
  children,
}: {
  initial: Initial;
  children: ReactNode;
}) {
  const [active, setActive] = useState<Locale>();
  const reading = splitLanguage(usePathname() ?? "/").locale;
  const language = reading ?? active ?? initial.locale;
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <Seed.Provider value={initial}>
      <SetLanguage.Provider value={setActive}>
        <AdminLanguage.Provider value={language}>
          {children}
        </AdminLanguage.Provider>
      </SetLanguage.Provider>
    </Seed.Provider>
  );
}

// Keep global confirmations and notifications in the page language without persisting another preference.
// 全局确认框和通知跟随当前页面，不额外写入语言偏好。
export function usePageLanguage(locale: Locale) {
  const update = useContext(SetLanguage);
  useEffect(() => {
    startTransition(() => update?.(locale));
    return () => {
      startTransition(() => update?.());
    };
  }, [locale, update]);
}

export function useInitial(locale: Locale) {
  const initial = useContext(Seed);
  return initial?.locale === locale ? initial : undefined;
}
export function useAuthText(locale: Locale) {
  return auth.useText(locale, useInitial(locale)?.auth);
}

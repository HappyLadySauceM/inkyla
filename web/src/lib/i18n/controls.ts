"use client";
import { useAdminLocale } from "./admin";
import type { Locale } from "./locale";
import { interfaceText } from "./interface";
import catalog from "./controls.json";

const text = interfaceText(catalog);
export function useInterfaceText(explicit?: Locale) {
  const locale = useAdminLocale();
  return text(explicit ?? locale);
}

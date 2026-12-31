"use client";
import { useAdminLocale } from "./admin";
import type { Locale } from "./locale";
import { admin as catalog, editor, monitor, settings, media } from "./catalogs";
export function useAdminText(explicit?: Locale) {
  const locale = useAdminLocale();
  return catalog.useText(explicit ?? locale);
}
export function useEditorText() {
  return editor.useText(useAdminLocale());
}
export function useMonitorText() {
  return monitor.useText(useAdminLocale());
}
export function useSettingsText() {
  return settings.useText(useAdminLocale());
}
export function useMediaText() {
  return media.useText(useAdminLocale());
}

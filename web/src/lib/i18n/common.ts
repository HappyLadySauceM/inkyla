"use client";
import { useInitial } from "./initial";
import { useAdminLocale } from "./admin";
import { usePathname } from "next/navigation";
import { splitLanguage } from "./reading";
import { common as catalog } from "./catalogs";
export function useCommonText() {
  const admin = useAdminLocale();
  const locale = splitLanguage(usePathname() ?? "/").locale ?? admin;
  return catalog.useText(locale, useInitial(locale)?.common);
}

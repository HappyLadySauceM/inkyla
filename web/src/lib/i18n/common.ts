"use client";
import { useAdminLocale } from "./admin";
import { usePathname } from "next/navigation";
import { splitLanguage } from "./reading";
import { common as catalog } from "./catalogs";
export function useCommonText() {
  const admin = useAdminLocale();
  return catalog.useText(splitLanguage(usePathname() ?? "/").locale ?? admin);
}

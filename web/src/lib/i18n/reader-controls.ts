"use client";
import { useAdminLocale } from "./admin";
import { usePathname } from "next/navigation";
import { splitLanguage } from "./reading";
import { reader as catalog } from "./catalogs";
export function useReaderText() {
  const admin = useAdminLocale();
  return catalog.useText(splitLanguage(usePathname() ?? "/").locale ?? admin);
}

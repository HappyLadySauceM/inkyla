"use client";
import { useAdminLocale } from "./admin";
import { usePathname } from "next/navigation";
import { splitLanguage } from "./reading";
import { interfaceText } from "./interface";
import catalog from "./reader-controls.json";

const text = interfaceText(catalog);
export function useInterfaceText() {
  const admin = useAdminLocale();
  return text(splitLanguage(usePathname() ?? "/").locale ?? admin);
}

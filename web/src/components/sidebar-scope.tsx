"use client";
import { usePathname } from "next/navigation";
import { splitLanguage } from "@/lib/i18n/reading";
export function SidebarScope({
  exclude,
  children,
}: {
  exclude: string[];
  children: React.ReactNode;
}) {
  const page = splitLanguage(usePathname()).path.split("/")[1] || "home";
  return exclude.includes(page) ? null : children;
}

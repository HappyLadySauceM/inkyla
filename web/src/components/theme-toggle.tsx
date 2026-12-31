"use client";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useInitial } from "@/lib/i18n/initial";
import { common } from "@/lib/i18n/catalogs";
import { useAdminLocale } from "@/lib/i18n/admin";
import type { Locale } from "@/lib/i18n/locale";
export function ThemeToggle({ locale }: { locale?: Locale }) {
  const admin = useAdminLocale();
  const code = locale ?? admin;
  const t = common.useText(code, useInitial(code)?.common);
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("toggle")}>
          <Sun className="size-4 dark:hidden" />
          <Moon className="hidden size-4 dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="theme-options"
        aria-label={t("theme")}
      >
        {(
          [
            ["light", t("light"), Sun],
            ["dark", t("dark"), Moon],
            ["system", t("system"), Monitor],
          ] as const
        ).map(([value, label, Icon]) => (
          <DropdownMenuItem
            key={value}
            aria-current={theme === value ? "true" : undefined}
            onSelect={() => setTheme(value)}
          >
            <Icon className="size-4" />
            {label}
            <Check
              aria-hidden
              className={theme === value ? "ml-auto" : "ml-auto invisible"}
            />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

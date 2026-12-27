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

const defaults = {
  toggle: "切换主题",
  theme: "主题",
  light: "浅色",
  dark: "深色",
  system: "跟随系统",
};
export function ThemeToggle({
  labels = defaults,
}: {
  labels?: typeof defaults;
}) {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={labels.toggle}>
          <Sun className="size-4 dark:hidden" />
          <Moon className="hidden size-4 dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="theme-options"
        aria-label={labels.theme}
      >
        {(
          [
            ["light", labels.light, Sun],
            ["dark", labels.dark, Moon],
            ["system", labels.system, Monitor],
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

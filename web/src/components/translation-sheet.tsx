"use client";

import { translation as messagesCatalog } from "@/lib/i18n/catalogs";
import { useAdminLocale } from "@/lib/i18n/admin";
import { ChevronRight } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { type ReactNode } from "react";
export function TranslationSheet({
  title,
  description,
  children,
  footer,
  close,
  dirty,
  busy,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  close: () => void;
  dirty?: boolean;
  busy?: boolean;
  wide?: boolean;
}) {
  const t = messagesCatalog.useText(useAdminLocale());
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !busy && (!dirty || window.confirm(t("discardChanges"))))
          close();
      }}
    >
      <SheetContent
        className={"translation-sheet " + (wide ? "translation-wide" : "")}
        onSubmit={(e) => e.stopPropagation()}
      >
        <header className="border-b p-5 pr-14">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription
            className={
              description ? "mt-1 text-sm text-muted-foreground" : "sr-only"
            }
          >
            {description || title}
          </SheetDescription>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
          <div className="grid min-w-0 gap-5">{children}</div>
        </div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t p-4">
            {footer}
          </footer>
        )}
      </SheetContent>
    </Sheet>
  );
}
export function TranslationRow({
  title,
  value,
  open,
  icon,
}: {
  title: string;
  value?: string;
  open: () => void;
  icon?: ReactNode;
}) {
  return (
    <button type="button" className="language-row" onClick={open}>
      {icon}
      <span className="font-medium">{title}</span>
      <span className="ml-auto text-right text-sm text-muted-foreground">
        {value}
      </span>
      <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
    </button>
  );
}

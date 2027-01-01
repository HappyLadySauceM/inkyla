"use client";
import { useCommonText } from "@/lib/i18n/common";

import * as React from "react";
import { cn } from "@/lib/utils";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-slate-950/25 dark:bg-black/45 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className,
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  onOpenAutoFocus,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  const ui = useCommonText();
  const sheetId = React.useId();
  return (
    <React.Suspense fallback={null}>
      <SheetPortal>
        <SheetOverlay />
        <SheetPrimitive.Content
          data-slot="sheet-content"
          data-sheet={sheetId}
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (
              event.defaultPrevented ||
              !(event.target instanceof HTMLElement)
            )
              return;
            event.preventDefault();
            event.target.focus({ preventScroll: true });
          }}
          onEscapeKeyDown={(event) => {
            if (event.defaultPrevented) return;
            // A nested dialog or sheet can receive focus before Radix transfers its Escape listener.
            // 嵌套弹窗或抽屉可能已获焦点，但 Radix 还没移交 Escape 监听器。此时只关闭最上层。
            const top = document.querySelector<HTMLElement>(
              ':is([data-slot="sheet-content"], [data-slot="dialog-content"])[data-state="open"]:not([aria-hidden="true"])',
            );
            if (top && top.dataset.sheet !== sheetId) {
              event.preventDefault();
              top
                .querySelector<HTMLButtonElement>(
                  top.dataset.slot === "dialog-content"
                    ? '[data-slot="dialog-close"]'
                    : '[data-slot="sheet-dismiss"]',
                )
                ?.click();
              return;
            }
            onEscapeKeyDown?.(event);
          }}
          className={cn(
            "fixed z-50 flex flex-col gap-4 bg-card shadow-sm transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:duration-250",
            side === "right" &&
              "inset-y-0 right-0 h-full adaptive-sheet border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
            side === "left" &&
              "inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
            side === "top" &&
              "inset-x-0 top-0 h-auto border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
            side === "bottom" &&
              "inset-x-0 bottom-0 h-auto border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
            className,
          )}
          {...props}
        >
          {children}
          {showCloseButton && (
            <SheetPrimitive.Close
              data-slot="sheet-dismiss"
              className="absolute top-2 right-2 z-20 flex size-11 items-center justify-center rounded-md opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary"
            >
              <XIcon className="size-4" />
              <span className="sr-only">{ui("close")}</span>
            </SheetPrimitive.Close>
          )}
        </SheetPrimitive.Content>
      </SheetPortal>
    </React.Suspense>
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-semibold text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetDescription,
};

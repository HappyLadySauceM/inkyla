"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { useDeskMotion } from "@/components/desk-motion";
import { DeskText } from "@/components/desk-heading";
import { useRef, useEffect, useCallback, type ReactNode } from "react";
import { useGuard } from "@/components/providers";
import { ask } from "@/components/desk-data";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

export function ConfigSheet({
  open,
  close,
  title,
  description,
  submit,
  busy,
  compact,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  description: string;
  submit: string;
  busy: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  const ui = useAdminText();

  const body = useRef<HTMLDivElement>(null);
  const initial = useRef<string | null>(null);
  const guard = useGuard();
  useEffect(() => {
    if (!open) initial.current = null;
    else return () => guard.setDirty(false, "config-sheet");
  }, [open, guard]);
  const motion = useDeskMotion();
  const values = useCallback(() => {
    const form = body.current?.querySelector("form");
    return form ? JSON.stringify(Array.from(new FormData(form))) : "";
  }, []);
  const bindBody = useCallback(
    (node: HTMLDivElement | null) => {
      body.current = node;
      // A lazy dictionary in the reference list can suspend and reattach this ref.
      // 引用列表按需加载词典时可能重新挂载引用，不能把输入中的表单当成初值。
      if (node) initial.current ??= values();
    },
    [values],
  );
  function checkChanges() {
    guard.setDirty(initial.current !== values(), "config-sheet");
  }
  async function dismiss() {
    if (busy) return;
    if (
      initial.current !== values() &&
      !(await ask(ui("discardUnsavedChanges2")))
    )
      return;
    close();
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) void dismiss();
      }}
    >
      <SheetContent
        {...motion}
        className={
          compact
            ? "preferences config-sheet compact"
            : "preferences config-sheet"
        }
      >
        <header>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </header>
        <div
          ref={bindBody}
          className="sheet-scroll"
          onChange={checkChanges}
          onClickCapture={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("a[href]")
            )
              checkChanges();
          }}
        >
          {children}
        </div>
        <footer>
          <button disabled={busy} onClick={dismiss}>
            {ui("cancel")}
          </button>
          <button disabled={busy} className="solid" form="config-form">
            <DeskText>{submit}</DeskText>
          </button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}

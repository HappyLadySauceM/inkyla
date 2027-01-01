"use client";

import { useCommonText } from "@/lib/i18n/common";
import type { ReactNode, RefObject } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./dialog";

export function Modal({
  title,
  description,
  open,
  onClose,
  children,
  returnFocus,
  wide = false,
}: {
  title: string;
  description?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  returnFocus?: RefObject<HTMLElement | null>;
  wide?: boolean;
}) {
  const t = useCommonText();
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          const trigger = returnFocus?.current;
          if (!trigger?.isConnected) return;
          trigger.focus({ preventScroll: true });
          if (document.activeElement === trigger) event.preventDefault();
        }}
        className={`max-h-[85dvh] overflow-y-auto ${wide ? "sm:max-w-5xl" : "sm:max-w-xl"}`}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description ?? t("confirmChange")}
          </DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

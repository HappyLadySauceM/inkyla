"use client";

import { Button } from "@/components/ui/button";
import { DeskText } from "@/components/desk-heading";
import { useMediaText } from "@/lib/i18n/controls";
import { gridPageSize } from "./use-files";

export function MediaPager({
  offset,
  size = gridPageSize,
  hasNext,
  go,
  animated = false,
}: {
  offset: number;
  size?: number;
  hasNext: boolean;
  go: (offset: number) => void;
  animated?: boolean;
}) {
  const ui = useMediaText();
  const label = (text: string) =>
    animated ? <DeskText>{text}</DeskText> : text;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={!offset}
        onClick={() => go(offset - size)}
      >
        {label(ui("previousPage"))}
      </Button>
      <span aria-live="polite" aria-atomic="true">
        {ui("page")} {offset / size + 1} {ui("pages2")}
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={!hasNext}
        onClick={() => go(offset + size)}
      >
        {label(ui("nextPage"))}
      </Button>
    </>
  );
}

"use client";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { message } from "@/lib/api/client";
import { tip } from "./ui/tips";
import { DeskText } from "./desk-heading";
import { X } from "lucide-react";
import { Modal } from "./ui/modal";
export function LoadingRows({ label }: { label: string }) {
  return (
    <span
      role="status"
      className="block space-y-3 py-4 motion-safe:animate-pulse"
    >
      <span className="sr-only">{label}</span>
      {[75, 95, 60].map((width) => (
        <span
          key={width}
          className="block h-8 rounded-lg bg-muted"
          style={{ width: width + "%" }}
        />
      ))}
    </span>
  );
}
export function useAction(refreshAll = true) {
  const ui = useReaderText();

  const [busy, wait] = useState(false);
  const client = useQueryClient();
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    wait(true);
    try {
      await fn();
      if (refreshAll) await client.invalidateQueries();
      tip(ui("saved"));
    } catch (e) {
      tip(message(e, ui), "error");
    } finally {
      wait(false);
    }
  }
  return { busy, run };
}
type Question = { text: string; resolve: (result: boolean) => void };
export function ask(text: string) {
  return new Promise<boolean>((resolve) =>
    window.dispatchEvent(
      new CustomEvent("desk-confirm", { detail: { text, resolve } }),
    ),
  );
}

export function ConfirmHost() {
  const ui = useReaderText();

  const [item, set] = useState<Question>();
  useEffect(() => {
    const open = (e: Event) => set((e as CustomEvent<Question>).detail);
    window.addEventListener("desk-confirm", open);
    return () => window.removeEventListener("desk-confirm", open);
  }, []);
  function finish(v: boolean) {
    item?.resolve(v);
    set(undefined);
  }
  return (
    <Modal
      open={!!item}
      title={ui("confirmAction")}
      description={item?.text}
      onClose={() => finish(false)}
    >
      <div className="flex justify-end gap-4">
        <button onClick={() => finish(false)}>{ui("cancel")}</button>
        <button className="solid" onClick={() => finish(true)}>
          {ui("confirm")}
        </button>
      </div>
    </Modal>
  );
}
export function useListPage<T>(items: T[], filter = "", size = 10) {
  const [position, setPosition] = useState({ filter, page: 0 });
  const page =
    position.filter === filter
      ? Math.min(position.page, Math.max(0, Math.ceil(items.length / size) - 1))
      : 0;
  if (position.filter !== filter || position.page !== page)
    setPosition({ filter, page });
  return {
    visible: items.slice(page * size, (page + 1) * size),
    pager:
      items.length > size ? (
        <Pager
          page={page}
          total={items.length}
          size={size}
          go={(next) => setPosition({ filter, page: next })}
        />
      ) : null,
  };
}

export function ListFeedback({
  error,
  loading,
  empty,
}: {
  error?: string;
  loading?: string;
  empty: string;
}) {
  if (error) return <span aria-live="assertive">{error}</span>;
  if (loading) return <LoadingRows label={loading} />;
  return <span aria-live="polite">{empty}</span>;
}

export function Pager({
  size = 10,
  page,
  total,
  go,
}: {
  size?: number;
  page: number;
  total: number | undefined;
  go: (n: number) => void;
}) {
  const ui = useReaderText();

  if (total === undefined) return null;
  return (
    <div className="bar">
      <small className="grow">
        <DeskText>
          {ui("total")} {total} {ui("records")}
        </DeskText>
      </small>
      <button type="button" disabled={!page} onClick={() => go(page - 1)}>
        <DeskText>{ui("previousPage")}</DeskText>
      </button>
      <span aria-live="polite" aria-atomic="true">
        {page + 1} / {Math.max(1, Math.ceil(total / size))}
      </span>
      <button
        type="button"
        disabled={(page + 1) * size >= total}
        onClick={() => go(page + 1)}
      >
        <DeskText>{ui("nextPage")}</DeskText>
      </button>
    </div>
  );
}

export function BatchBar({
  label,
  clear,
  busy,
  children,
}: {
  label: string;
  clear: () => void;
  busy: boolean;
  children: React.ReactNode;
}) {
  const ui = useReaderText();

  return (
    <div className="batch-bar" role="group" aria-label={ui("bulkActions")}>
      <span aria-live="polite">{label}</span>
      <div>{children}</div>
      <button
        type="button"
        disabled={busy}
        onClick={clear}
        aria-label={ui("clearSelection")}
      >
        <X />
      </button>
    </div>
  );
}

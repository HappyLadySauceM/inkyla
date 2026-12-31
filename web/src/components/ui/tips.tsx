"use client";
import { useCommonText } from "@/lib/i18n/common";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

type Tip = { text: string; kind: "success" | "error"; signal?: AbortSignal };
type Entry = Tip & { id: number };

export function tip(
  text: string,
  kind: Tip["kind"] = "success",
  signal?: AbortSignal,
) {
  if (text)
    window.dispatchEvent(
      new CustomEvent<Tip>("desk-tip", { detail: { text, kind, signal } }),
    );
}

function Item({ item, remove }: { item: Entry; remove: (id: number) => void }) {
  const ui = useCommonText();
  const [paused, pause] = useState(false);
  const failed = item.kind === "error";
  const Icon = failed ? CircleAlert : CircleCheck;
  useEffect(() => {
    const close = () => remove(item.id);
    if (item.signal?.aborted) close();
    else item.signal?.addEventListener("abort", close);
    return () => item.signal?.removeEventListener("abort", close);
  }, [item, remove]);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => remove(item.id), failed ? 9000 : 3600);
    return () => clearTimeout(timer);
  }, [failed, item.id, paused, remove]);
  return (
    <div
      className="desk-tip"
      data-kind={item.kind}
      onMouseEnter={() => pause(true)}
      onMouseLeave={(e) => pause(e.currentTarget.matches(":focus-within"))}
      onFocus={() => pause(true)}
      onBlur={(e) => pause(e.currentTarget.matches(":hover"))}
    >
      <Icon size={19} aria-hidden />
      <span role={failed ? "alert" : "status"}>{item.text}</span>
      <button
        type="button"
        aria-label={ui("dismissNotification")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => remove(item.id)}
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function Tips() {
  const [items, set] = useState<Entry[]>([]);
  const remove = useCallback(
    (id: number) => set((list) => list.filter((t) => t.id !== id)),
    [],
  );
  const next = useRef(0);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function receive(event: Event) {
      const item = {
        ...(event as CustomEvent<Tip>).detail,
        id: ++next.current,
      };
      set((list) => [
        ...list.filter((t) => t.text !== item.text).slice(-2),
        item,
      ]);
    }
    // Intercept before document-level outside-click handlers close an open dialog.
    // 在事件到达文档前拦截，避免关闭提示时把弹窗也关掉。
    const node = host.current!;
    const contain = (event: PointerEvent) => event.stopPropagation();
    node.addEventListener("pointerdown", contain);
    window.addEventListener("desk-tip", receive);
    return () => {
      node.removeEventListener("pointerdown", contain);
      window.removeEventListener("desk-tip", receive);
    };
  }, []);
  return (
    <div
      ref={host}
      className="desk-tips"
      aria-live="polite"
      aria-relevant="additions"
    >
      {items.map((item) => (
        <Item key={item.id} item={item} remove={remove} />
      ))}
    </div>
  );
}

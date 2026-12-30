"use client";
import { useSyncExternalStore } from "react";

// Interactive controls need their handlers before the first input, including during dictionary loading.
// 等待事件处理器接管控件，避免加载文案期间丢失首次输入。
const subscribe = () => () => {};
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

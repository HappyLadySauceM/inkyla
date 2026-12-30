"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useFeatureState } from "@/lib/features";
import { enter } from "@site/desk-entrance";
import { parseOptions } from "@site/desk-options";
import type { MotionConfig } from "@/motion/settings";
import { tip } from "./ui/tips";

const key = "knowledge-core:desk-motion";
const change = "desk-motion-change";
function enabled() {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}
function subscribe(update: () => void) {
  window.addEventListener(change, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(change, update);
    window.removeEventListener("storage", update);
  };
}

function usePreference() {
  return useSyncExternalStore(subscribe, enabled, () => false);
}

const optionsKey = "knowledge-core:desk-motion-options";

function save(
  ui: ReturnType<typeof useAdminText>,
  name: string,
  value: string,
) {
  try {
    localStorage.setItem(name, value);
    window.dispatchEvent(new Event(change));
  } catch {
    tip(ui("unableToSaveMotionPreferencesCheckBrowserStorage"), "error");
  }
}

function readOptions() {
  try {
    return localStorage.getItem(optionsKey);
  } catch {
    return null;
  }
}

function useOptions() {
  const raw = useSyncExternalStore(subscribe, readOptions, () => null);
  const advanced = useFeatureState("motion.advanced");
  // Start one entrance after resolving the license, without replaying the free fallback first.
  // 首次确认授权后再播放，避免先执行免费动效又重播一次。
  const options = useMemo(
    () => parseOptions(raw, advanced ?? false),
    [raw, advanced],
  );
  return { options, ready: advanced !== undefined };
}

export function useDeskPreferences() {
  const ui = useAdminText();
  return {
    checked: usePreference(),
    options: useOptions().options,
    setEnabled: (on: boolean) => save(ui, key, on ? "on" : "off"),
    setOptions: (next: MotionConfig) =>
      save(ui, optionsKey, JSON.stringify(next)),
  };
}

export function useDeskMotion() {
  const { options, ready } = useOptions();
  const on = usePreference() && ready;
  const ref = useCallback(
    (root: HTMLElement | null) => {
      if (!on || !root || !root.animate || !window.IntersectionObserver) return;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let dispose: (() => void) | undefined;
      const sync = () => {
        dispose?.();
        dispose = reduced.matches ? undefined : enter(root, options);
      };
      sync();
      reduced.addEventListener("change", sync);
      return () => {
        reduced.removeEventListener("change", sync);
        dispose?.();
      };
    },
    [on, options],
  );
  return {
    ref,
    "data-desk-library": options.library,
    "data-desk-motion": on ? "on" : "off",
  };
}

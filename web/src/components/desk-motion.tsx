"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useFeatureState } from "@/lib/features";
import { enter } from "@site/desk-entrance";
import { parseOptions } from "@site/desk-options";
import type { MotionConfig } from "@/motion/settings";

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
  const checked = usePreference();
  const { options } = useOptions();
  const [draft, set] = useState<{ checked?: boolean; options?: MotionConfig }>(
    {},
  );
  const dirty = draft.checked !== undefined || !!draft.options;
  function commit() {
    if (!dirty) return;
    try {
      const old = localStorage.getItem(key);
      if (draft.checked !== undefined)
        localStorage.setItem(key, draft.checked ? "on" : "off");
      try {
        if (draft.options)
          localStorage.setItem(optionsKey, JSON.stringify(draft.options));
      } catch (error) {
        if (draft.checked !== undefined) {
          if (old === null) localStorage.removeItem(key);
          else localStorage.setItem(key, old);
        }
        throw error;
      }
      window.dispatchEvent(new Event(change));
      set({});
    } catch {
      throw new Error(ui("unableToSaveMotionPreferencesCheckBrowserStorage"));
    }
  }
  return {
    checked: draft.checked ?? checked,
    options: draft.options ?? options,
    dirty,
    commit,
    reset: () => set({}),
    setEnabled: (on: boolean) =>
      set((prev) => ({ ...prev, checked: on === checked ? undefined : on })),
    setOptions: (next: MotionConfig) =>
      set((prev) => ({
        ...prev,
        options:
          JSON.stringify(next) === JSON.stringify(options) ? undefined : next,
      })),
  };
}

export function useDeskMotion(preview?: MotionConfig) {
  const saved = useOptions();
  const options = preview ?? saved.options;
  const enabled = usePreference();
  const on = (!!preview || enabled) && saved.ready;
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

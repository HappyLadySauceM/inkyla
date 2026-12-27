import type { MotionPackage } from "@site/motion-registry";

export type MotionConfig = {
  library: string;
  duration?: number;
  stagger?: number;
  packages?: MotionPackage[];
};

export const previewKey = "kc-motion-preview";

// Local preview drafts must not inherit the playback rights of published content.
// 本地预览草稿不能复用已发布内容的播放权限。
const drafts = new WeakSet<MotionConfig>();
export function isPreview(value: MotionConfig) {
  return drafts.has(value);
}

export function previewSettings(): MotionConfig | undefined {
  if (!new URLSearchParams(location.search).has(previewKey)) return;
  try {
    const draft = JSON.parse(sessionStorage.getItem(previewKey) ?? "null");
    if (
      draft &&
      typeof draft.library === "string" &&
      Array.isArray(draft.packages)
    ) {
      drafts.add(draft);
      return draft;
    }
  } catch {
    return;
  }
}

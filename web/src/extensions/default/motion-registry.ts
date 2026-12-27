import type { MotionFactory } from "@/motion/basic";
import { freeMotion } from "@/motion/builtins";
import { isPreview, type MotionConfig } from "@/motion/settings";

// Keep names and IDs for previously saved choices without interpreting their contents.
// 兼容已保存配置的名称和标识，不解释动效包内容。
export type MotionPackage = { id: string; name: string };
export const assemblyLabel = "字符聚合 · Character Assembly";
const choices = [
  { id: "minimal", name: "轻量渐入 · Minimal" },
  { id: "inkyla:soft-zoom", name: "柔焦缩放 · Soft Zoom" },
  { id: "inkyla:ink-wipe", name: "斜向揭幕 · Ink Wipe" },
  { id: "inkyla:page-turn", name: "立体翻页 · Page Turn" },
];
export const motionChoices: (
  scope: "home" | "desk",
  advanced?: boolean,
) => typeof choices = () => choices;

export async function verifiedMotion(
  fallback: string,
  settings?: MotionConfig,
): Promise<MotionFactory> {
  const id = settings?.library || fallback;
  if (
    settings &&
    isPreview(settings) &&
    (!freeMotion(id) ||
      settings.duration != null ||
      settings.stagger != null ||
      settings.packages?.length)
  )
    throw new Error("当前站点未开启自定义动效预览。");
  switch (id) {
    case "inkyla:soft-zoom":
      return (await import("@/motion/soft-zoom")).default;
    case "inkyla:ink-wipe":
      return (await import("@/motion/ink-wipe")).default;
    case "inkyla:page-turn":
      return (await import("@/motion/page-turn")).default;
    default:
      return (await import("@/motion/minimal")).default;
  }
}

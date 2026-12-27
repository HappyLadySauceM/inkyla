import { freeMotion } from "@/motion/builtins";
import type { MotionConfig } from "@/motion/settings";

export const parseOptions: (
  raw: string | null,
  advanced: boolean,
) => MotionConfig = (raw) => {
  if (raw && raw.length <= 65536) {
    try {
      const library = JSON.parse(raw)?.library;
      if (freeMotion(library)) return { library };
    } catch {
      // Keep recoverable browser preferences intact.
      // 保留浏览器内的原设置，避免覆盖可恢复的用户偏好。
    }
  }
  return { library: "minimal" };
};

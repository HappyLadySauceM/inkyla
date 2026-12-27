import type { MotionConfig } from "@/motion/settings";

export function AdvancedGuide() {
  return null;
}

export function AdvancedSettings(props: {
  desk: boolean;
  value: MotionConfig;
  change: (motion: MotionConfig) => void;
  preview: () => void;
}) {
  void props;
  return null;
}

// Only the custom editor validates a draft package before saving it.
// 只有自定义编辑器需要在保存前试运行草稿动效包。
export function checkSelection(settings?: MotionConfig) {
  void settings;
}

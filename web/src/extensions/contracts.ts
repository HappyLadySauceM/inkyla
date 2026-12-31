import type { ComponentType } from "react";
// Only build-time modules can provide the menu entry and its drawer content.
// 仅在构建时选定的模块可以提供菜单项和对应的抽屉内容。
export type AdminExtensionV1 = {
  distribution?: string;
  updates: {
    title: string;
    description: string;
    Panel: ComponentType<{ initialLicense?: boolean }>;
  };
};

export type FeatureHooks = {
  useFeature: (feature: string) => boolean;
  useFeatureState: (feature: string) => boolean | undefined;
};

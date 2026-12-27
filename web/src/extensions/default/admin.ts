import type { ComponentType } from "react";
import { VersionSettings } from "@/components/version-settings";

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

export const admin: AdminExtensionV1 = {
  updates: {
    title: "更新与授权",
    description: "查看版本、站点许可证和高级功能",
    Panel: VersionSettings,
  },
};

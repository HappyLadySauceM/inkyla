import type { AdminExtensionV1 } from "../contracts";
export type { AdminExtensionV1 } from "../contracts";
import { VersionSettings } from "@/components/version-settings";

export const admin: AdminExtensionV1 = {
  updates: {
    title: "更新与授权",
    description: "查看版本、站点许可证和高级功能",
    Panel: VersionSettings,
  },
};

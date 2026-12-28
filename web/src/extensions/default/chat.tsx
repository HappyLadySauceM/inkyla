import type { ComponentType } from "react";

export const Chat: ComponentType<{
  slug?: string;
  locale?: import("@/lib/i18n/locale").Locale;
}> = () => null;

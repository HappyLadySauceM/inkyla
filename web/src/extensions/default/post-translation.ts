import type { Locale } from "@/lib/i18n/locale";

export type TranslatePosts = (
  targets: { id: string; locale: Locale }[],
  batch: boolean,
  language: Locale,
) => Promise<string>;

export const translatePosts: TranslatePosts | undefined = undefined;

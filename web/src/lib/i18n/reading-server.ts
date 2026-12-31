import "server-only";
import { headers } from "next/headers";
import { languageHeader } from "./reading";
import { isLocale } from "./locale";

export async function readingLocale() {
  const code = (await headers()).get(languageHeader);
  return isLocale(code) ? code : undefined;
}

import { blog, navigation } from "./catalogs";
import type { Locale } from "./locale";
export async function defaultNavigation(locale: Locale = "zh-CN") {
  const [b, n] = await Promise.all([blog.get(locale), navigation.get(locale)]);
  return [b("home"), n("category"), n("tag"), n("archive")];
}

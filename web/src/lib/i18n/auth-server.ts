import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { auth } from "./catalogs";
import { authCookie, type AuthKey } from "./auth";
import { locales, resolveLocale } from "./locale";

export const authLocale = cache(async () =>
  resolveLocale({
    enabled: locales,
    fallback: "zh-CN",
    visitor: (await cookies()).get(authCookie)?.value,
    acceptLanguage: (await headers()).get("accept-language"),
  }),
);

export async function authMetadata(key: AuthKey) {
  const title = (await auth.get(await authLocale()))(key);
  return { title, description: title, robots: { index: false, follow: false } };
}

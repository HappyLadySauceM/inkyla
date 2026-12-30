"use client";

import { useInitial } from "@/lib/i18n/initial";
import { api } from "@/lib/api/client";
import { navigation as navigationCatalog } from "@/lib/i18n/catalogs";
import { tip } from "./ui/tips";
import { Languages } from "lucide-react";
import { localeNames, isLocale, type Locale } from "@/lib/i18n/locale";
import { localPath, readingCookie, splitLanguage } from "@/lib/i18n/reading";

export function ReadingLanguage({
  locale,
  enabled,
  label,
  signedIn,
}: {
  locale: Locale;
  enabled: Locale[];
  label: string;
  signedIn: boolean;
}) {
  const t = navigationCatalog.useText(locale, useInitial(locale)?.navigation);
  return (
    <label
      className="relative grid size-9 shrink-0 place-items-center rounded-full focus-within:ring-2"
      title={localeNames[locale]}
    >
      <Languages size={18} aria-hidden />
      <select
        aria-label={label}
        value={locale}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        onChange={async (event) => {
          const code = event.currentTarget.value;
          if (!isLocale(code) || !enabled.includes(code)) return;
          if (signedIn) {
            try {
              await api("/users/me/languages", {
                method: "PUT",
                body: { scope: "reading", locale: code },
              });
            } catch {
              tip(t("preferenceError"), "error");
              return;
            }
          }
          document.cookie =
            readingCookie +
            "=" +
            code +
            "; Path=/; SameSite=Lax; Max-Age=31536000" +
            (location.protocol === "https:" ? "; Secure" : "");
          const target = new URL(location.href);
          target.pathname = localPath(
            code,
            splitLanguage(target.pathname).path,
          );
          location.assign(target);
        }}
      >
        {enabled.map((code) => (
          <option key={code} lang={code} value={code}>
            {localeNames[code]}
          </option>
        ))}
      </select>
    </label>
  );
}

"use client";
import { useHydrated } from "@/lib/use-hydrated";
import { auth, common } from "@/lib/i18n/catalogs";
import { startTransition, useEffect, useState } from "react";
import { Languages } from "lucide-react";
import { APIError } from "@/lib/api/client";
import { useAuthText, usePageLanguage } from "@/lib/i18n/initial";
import { authCookie, type AuthKey } from "@/lib/i18n/auth";
import { type Locale, isLocale, locales, localeNames } from "@/lib/i18n/locale";

export function authError(error: unknown): AuthKey {
  if (error instanceof APIError) {
    if (error.status === 429) return "rate";
    if (error.status === 401) return "session";
    if (error.status === 403 && error.message === "invalid request token")
      return "csrf";
  }
  return "failure";
}

export function useAuthLanguage(initial: Locale, title: AuthKey) {
  const interactive = useHydrated();
  const [locale, select] = useState(initial);
  usePageLanguage(locale);
  const t = useAuthText(locale);
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = locale;
    document.title = t(title) + " · inkyla";
    return () => {
      root.lang = previous;
    };
  }, [locale, t, title]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const menu = (
    <label className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm hover:bg-muted focus-within:ring-2">
      <Languages className="size-4" aria-hidden />
      <select
        aria-label={t("language")}
        value={locale}
        className="max-w-28 cursor-pointer bg-transparent outline-none"
        disabled={!interactive || busy}
        onChange={async (event) => {
          const value = event.currentTarget.value;
          if (!isLocale(value)) return;
          setBusy(true);
          setFailed(false);
          try {
            await Promise.all([auth.get(value), common.get(value)]);
          } catch {
            setFailed(true);
            return;
          } finally {
            setBusy(false);
          }
          document.cookie =
            authCookie +
            "=" +
            value +
            "; Path=/; Max-Age=31536000; SameSite=Lax" +
            (location.protocol === "https:" ? "; Secure" : "");
          startTransition(() => select(value));
        }}
      >
        {locales.map((code) => (
          <option key={code} lang={code} value={code}>
            {localeNames[code]}
          </option>
        ))}
      </select>
      {failed && <span role="alert">{t("failure")}</span>}
    </label>
  );
  return { t, locale, menu };
}

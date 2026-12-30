"use client";
import type { Locale } from "@/lib/i18n/locale";
import type { AuthKey } from "@/lib/i18n/auth";
import { useAuthLanguage } from "@/components/real/auth-language";
import { useState } from "react";
import { api, clearCredentials } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import Link from "next/link";
export default function Verify({ initial }: { initial: Locale }) {
  const { menu, t, locale } = useAuthLanguage(initial, "verify");
  const [note, set] = useState<AuthKey | "">(""),
    [done, finish] = useState(false),
    [busy, wait] = useState(false);
  return (
    <main lang={locale} className="mx-auto max-w-md px-5 py-24">
      <div className="mb-4 flex justify-end">{menu}</div>
      <form
        className="space-y-5 rounded-2xl border bg-card p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api("/auth/email/confirm", {
              method: "POST",
              body: {
                token: new URLSearchParams(location.search).get("token"),
                password: new FormData(e.currentTarget).get("password"),
              },
            });
            clearCredentials();
            history.replaceState(null, "", "/verify-email");
            finish(true);
            set("verified");
          } catch {
            set("verifyFailed");
          } finally {
            wait(false);
          }
        }}
      >
        <h1 className="text-xl font-semibold">{t("verify")}</h1>
        {!done && (
          <>
            <label className="block">
              {t("regPassword")}
              <input
                type="password"
                name="password"
                className="mt-2 w-full rounded-lg border bg-background p-3"
                autoComplete="current-password"
              />
            </label>
            <p className="text-sm text-muted-foreground">{t("verifyHelp")}</p>
            <Button className="whitespace-normal" disabled={busy}>
              {t("verifyAction")}
            </Button>
          </>
        )}
        <p role="status">{note && t(note)}</p>
        <Link className="text-primary" href="/login">
          {t("goLogin")}
        </Link>
      </form>
    </main>
  );
}

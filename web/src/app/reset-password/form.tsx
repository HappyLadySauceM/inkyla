"use client";
import type { Locale } from "@/lib/i18n/locale";
import type { AuthKey } from "@/lib/i18n/auth";
import { useAuthLanguage, authError } from "@/components/real/auth-language";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { api, APIError, clearCredentials } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/brand";
export default function ResetPassword({ initial }: { initial: Locale }) {
  const { menu, t, locale } = useAuthLanguage(initial, "reset");
  const [done, setDone] = useState(false),
    [error, set] = useState<AuthKey | "">(""),
    [busy, wait] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const token =
      new URLSearchParams(location.hash.slice(1)).get("token") ||
      new URLSearchParams(location.search).get("token");
    if (!token) {
      set("incomplete");
      return;
    }
    if (data.get("password") !== data.get("confirm")) {
      set("mismatch");
      return;
    }
    wait(true);
    try {
      await api("/auth/password/reset", {
        method: "POST",
        body: { token, new_password: data.get("password") },
      });
      clearCredentials();
      history.replaceState(null, "", "/reset-password");
      setDone(true);
    } catch (e) {
      set(e instanceof APIError && e.status === 401 ? "expired" : authError(e));
    } finally {
      wait(false);
    }
  }
  return (
    <main lang={locale} className="mx-auto max-w-md space-y-6 px-5 py-16">
      <div className="flex items-center justify-between">
        <Brand />
        {menu}
      </div>
      <section className="space-y-5 rounded-2xl border bg-card p-6">
        <h1 className="text-xl font-semibold">{t("reset")}</h1>
        {done ? (
          <Link href="/login" className="text-primary">
            {t("updated")}
          </Link>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            {["password", "confirm"].map((name, i) => (
              <label key={name} className="block">
                {i ? t("confirmNew") : t("newPassword") + " (8–128)"}
                <input
                  className="mt-2 block w-full rounded-lg border bg-background p-3"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  name={name}
                />
              </label>
            ))}
            {error && <p role="alert">{t(error)}</p>}
            <Button className="whitespace-normal" disabled={busy}>
              {t("save")}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}

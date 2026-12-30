"use client";
import { useAuthLanguage, authError } from "./auth-language";
import type { AuthKey } from "@/lib/i18n/auth";
import type { Locale } from "@/lib/i18n/locale";
import { LoginWays, type Options } from "../access";
import { useData } from "../desk-data";
import {
  useState,
  useEffect,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  afterLogin,
  authPath,
  destination as safeDestination,
} from "@/lib/auth-navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, APIError, clearCredentials } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import { SafeLink } from "../providers";
import { Button } from "../ui/button";
import { Brand } from "../brand";
import { ThemeToggle } from "../theme-toggle";
import type { Site, User } from "@/lib/api/types";

// Controlled credentials must not accept input before React attaches its handlers.
// 受控凭据字段在 React 接管后再接受输入，避免水合时丢失已输入内容。
const subscribe = () => () => {};
function useReady() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
export function Login({
  destination = "/admin",
  initial,
  register = false,
}: {
  destination?: string;
  initial: Locale;
  register?: boolean;
}) {
  const ready = useReady();
  const { t, menu, locale } = useAuthLanguage(
    initial,
    register ? "register" : "login",
  );
  const site = useQuery({
    queryKey: ["site"],
    queryFn: ({ signal }) => api<Site>("/blog/site", { signal }),
  });
  const [username, setUsername] = useState(""),
    [confirm, setConfirm] = useState("");
  const registrationOpen =
    site.isSuccess && site.data?.registration_closed === false;
  const options = useData<Options>("/auth/options");
  const [notice, inform] = useState<AuthKey | "">(""),
    [retry, count] = useState(0);
  useEffect(() => {
    const status = new URLSearchParams(location.search).get("oauth");
    if (status)
      queueMicrotask(() =>
        inform(
          status === "link"
            ? "linkAccount"
            : status === "closed"
              ? "closedConflict"
              : "oauthFailed",
        ),
      );
  }, []);
  useEffect(() => {
    if (retry <= 0) return;
    const timer = setTimeout(() => count(retry - 1), 1000);
    return () => clearTimeout(timer);
  }, [retry]);
  const target = safeDestination(destination);
  const [visible, reveal] = useState(false);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState<AuthKey | "">(""),
    [pending, setPending] = useState(false);
  const client = useQueryClient();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || (register && !registrationOpen)) return;
    if (register && password !== confirm) {
      setError("mismatch");
      return;
    }
    setPending(true);
    setError("");
    try {
      clearCredentials();
      if (register) {
        const registration = await api<{ status: string }>("/auth/register", {
          method: "POST",
          body: {
            username: username.trim(),
            email: email.trim(),
            password,
            locale,
          },
        });
        if (registration?.status === "pending") {
          inform("pendingEmail");
          return;
        }
      }
      const result = await api<{ user: User; csrf_token: string }>(
        "/auth/login",
        // The trimmed identifier matches the backend normalization for username and email lookups.
        // 裁剪后的标识与后端用户名和邮箱查找的归一化保持一致。
        { method: "POST", body: { identifier: email.trim(), password } },
      );
      await client.cancelQueries();
      client.clear();
      client.setQueryData(["session"], result.user);
      setPassword("");

      window.location.replace(
        result.user.must_change_password
          ? authPath("/force-password-change", target)
          : afterLogin(target, result.user.is_owner),
      );
    } catch (e) {
      if (
        register &&
        e instanceof APIError &&
        e.status === 403 &&
        e.message === "registration closed"
      ) {
        await site.refetch();
        setError("closed");
        return;
      }
      if (e instanceof APIError && e.retryAfter) count(e.retryAfter);
      setError(
        register && e instanceof APIError && e.status === 409
          ? "duplicate"
          : register && e instanceof APIError && e.status === 400
            ? "invalid"
            : e instanceof APIError && e.status === 401
              ? "wrong"
              : authError(e),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <main
      lang={locale}
      className="auth-shell panel-content bg-[radial-gradient(ellipse_at_top,var(--muted),transparent_70%)] flex min-h-dvh flex-col items-center justify-center px-5 py-10 sm:py-16"
    >
      <div className="mb-8 flex w-full max-w-md items-center justify-between">
        <SafeLink href="/">
          <Brand />
        </SafeLink>
        <div className="flex items-center gap-1">
          {menu}
          <ThemeToggle locale={locale} />
        </div>
      </div>
      <section className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-lg shadow-black/5 sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight">
          {register ? t("create") : t("login")}
        </h1>
        {register && !registrationOpen ? (
          <p role="status" className="mt-3 text-sm">
            {site.isPending
              ? t("checking")
              : site.isSuccess && site.data?.registration_closed === true
                ? t("closed")
                : t("unavailable")}
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="mb-8 mt-3 text-sm leading-7 text-muted-foreground">
              {register ? t("registerIntro") : t("intro")}
            </p>
            {register && (
              <label className="block">
                {t("username")}
                <input
                  disabled={!ready}
                  className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3"
                  required
                  autoComplete="username"
                  minLength={3}
                  maxLength={64}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
                <small className="text-muted-foreground">
                  {t("usernameRule")}
                </small>
              </label>
            )}
            <label className="block">
              {register ? t("email") : t("identifier")}
              <input
                disabled={!ready}
                className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                type={register ? "email" : "text"}
                required
                maxLength={254}
                autoComplete={register ? "email" : "username"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="block">
              {t("password")}
              <input
                disabled={!ready}
                className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                type={visible ? "text" : "password"}
                required
                autoComplete={register ? "new-password" : "current-password"}
                minLength={register ? 8 : undefined}
                maxLength={register ? 128 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {register && (
              <label className="block">
                {t("confirm")}
                <input
                  disabled={!ready}
                  className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3"
                  required
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
                <small className="text-muted-foreground">
                  {t("passwordRule")}
                </small>
              </label>
            )}
            <button
              type="button"
              className="text-xs text-muted-foreground"
              aria-pressed={visible}
              onClick={() => reveal(!visible)}
            >
              {visible ? t("hide") : t("show")}
            </button>
            {error && (
              <p role="alert" className="text-destructive">
                {t(error)}
              </p>
            )}
            <Button
              className="min-h-11 w-full whitespace-normal"
              disabled={!ready || pending || retry > 0}
            >
              {retry > 0
                ? t("retry", { seconds: t.format.number(retry) })
                : pending
                  ? t("wait")
                  : register
                    ? options.data?.verify
                      ? t("sendVerify")
                      : t("registerLogin")
                    : t("login")}
            </Button>
          </form>
        )}
        {notice && (
          <p role="status" className="mt-3 text-sm">
            {t(notice)}
          </p>
        )}
        {(!register || registrationOpen) && (
          <LoginWays
            locale={locale}
            t={t}
            options={options.data}
            register={register}
          />
        )}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          {register || registrationOpen ? (
            <SafeLink
              href={authPath(register ? "/login" : "/register", target)}
              className="text-primary"
            >
              {register ? t("existing") : t("register")}
            </SafeLink>
          ) : null}
          <SafeLink href="/" className="text-sm text-primary action-link">
            {t("home")}
          </SafeLink>
        </div>
      </section>
    </main>
  );
}
export function ForcePasswordChange({
  initial,
  destination,
}: {
  initial: Locale;
  destination?: string;
}) {
  const ready = useReady();
  const { t, menu, locale } = useAuthLanguage(initial, "change");
  const [current, setCurrent] = useState(""),
    [next, setNext] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState<AuthKey | "">(""),
    [pending, setPending] = useState(false);
  const session = useSession(),
    client = useQueryClient();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (next !== confirm) {
      setError("mismatch");
      return;
    }
    setPending(true);
    setError("");
    try {
      await api("/users/me/password", {
        method: "POST",
        body: { current_password: current, new_password: next },
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      await client.invalidateQueries({ queryKey: ["session"] });
      window.location.replace(safeDestination(destination));
    } catch (e) {
      setError(authError(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <main
      lang={locale}
      className="auth-shell panel-content mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5 py-12"
    >
      <div className="mb-8 flex items-center justify-between">
        <SafeLink href="/">
          <Brand />
        </SafeLink>
        <div className="flex items-center gap-1">
          {menu}
          <ThemeToggle locale={locale} />
        </div>
      </div>
      <section className="space-y-6 rounded-lg border bg-card p-6 sm:p-8">
        <div>
          <h1 className="text-2xl font-semibold">{t("change")}</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            {t("changeIntro")}
          </p>
        </div>
        {session.isPending ? (
          <p role="status">{t("loading")}</p>
        ) : session.error ? (
          <p role="alert">{t(authError(session.error))}</p>
        ) : !session.data ? (
          <SafeLink href="/login?next=%2Fforce-password-change">
            {t("signInFirst")}
          </SafeLink>
        ) : !session.data.must_change_password ? (
          <p role="status">
            {t("unchanged")}
            <SafeLink href="/admin">{t("admin")}</SafeLink>
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              {t("current")}
              <input
                disabled={!ready}
                className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                type="password"
                required
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
            <label className="block">
              {t("newPassword")}
              <input
                disabled={!ready}
                className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
              />
            </label>
            <label className="block">
              {t("confirmNew")}
              <input
                disabled={!ready}
                className="mt-2 min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                type="password"
                required
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {t(error)}
              </p>
            )}
            <Button
              className="min-h-11 w-full whitespace-normal"
              disabled={!ready || pending}
            >
              {pending ? t("saving") : t("save")}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}

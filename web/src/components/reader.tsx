"use client";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { tip } from "@/components/ui/tips";
import { Avatar, type Reader } from "./profile-card";
import { useData } from "@/lib/api/desk";
import { ask } from "./desk-data";
import { ProfileEditor, Devices } from "./profile-editor";
import { useState, useEffect, type ReactElement } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, LayoutDashboard } from "lucide-react";
import { api, APIError, message, needsRecheck } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import { authPath } from "@/lib/auth-navigation";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "./ui/sheet";
import { useGuard, SafeLink } from "./providers";

function useLogout() {
  const ui = useReaderText();
  const guard = useGuard();
  async function logout() {
    if (!guard.canLeave() && !(await guard.confirmLeave())) return;
    try {
      await api("/auth/logout", { method: "POST" });
      window.location.replace("/");
    } catch (e) {
      tip(message(e, ui), "error");
    }
  }
  return logout;
}

export function AccountDrawer({
  showAdmin,
  children,
}: {
  showAdmin?: boolean;
  children?: ReactElement;
}) {
  const ui = useReaderText();

  const router = useRouter();
  const [open, setOpen] = useState(!children);
  const [dirty, change] = useState(false);
  const logout = useLogout();
  return (
    <Sheet
      open={open}
      onOpenChange={async (next) => {
        if (!next && dirty && !(await ask(ui("discardUnsavedChanges")))) return;
        change(false);
        setOpen(next);
        if (!next && !children) router.replace("/");
      }}
    >
      {children && <SheetTrigger asChild>{children}</SheetTrigger>}
      <SheetContent className="account-drawer panel-content">
        <header className="flex flex-wrap items-center gap-2 bg-card">
          <SheetTitle className="mr-auto">{ui("myAccount")}</SheetTitle>
          <SheetDescription className="sr-only">
            {ui("manageYourProfileSecurityAndDevices")}
          </SheetDescription>
          {showAdmin && (
            <Button asChild variant="ghost" size="sm">
              <SafeLink href="/admin">
                <LayoutDashboard />
                {ui("dashboard")}
              </SafeLink>
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut />
            {ui("signOut")}
          </Button>
        </header>
        <div className="sheet-scroll">
          <AccountCenter dirty={dirty} change={change} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

import {
  authorize,
  providers,
  ProviderName,
  Records,
  Recheck,
  type Provider,
  type Options,
} from "./access";
import {
  ContactRound,
  Link2,
  ShieldCheck,
  PanelsTopLeft,
  MonitorSmartphone,
  History,
} from "lucide-react";

const tabs = [
  ["基本资料", ContactRound],
  ["社交资料", Link2],
  ["账号安全", ShieldCheck],
  ["第三方账号", PanelsTopLeft],
  ["登录设备", MonitorSmartphone],
  ["安全记录", History],
] as const;
const field =
  "mt-2 block w-full rounded-lg border bg-background px-3 py-2.5 text-sm";
const panel = "space-y-4 rounded-2xl border bg-card p-5 sm:p-6";
export function ReaderAccount() {
  const { data: user } = useSession();
  return (
    <main className="auth-shell min-h-dvh p-6">
      <Link href="/">
        <Brand />
      </Link>
      <AccountDrawer showAdmin={user?.is_owner} />
    </main>
  );
}
function AccountCenter({
  dirty,
  change,
}: {
  dirty: boolean;
  change: (value: boolean) => void;
}) {
  const ui = useReaderText();

  const guard = useGuard();
  const session = useSession(),
    user = session.data;
  const profile = useData<Reader>("/users/me/profile", !!user);
  const ids = useData<{
    password: boolean;
    verified: boolean;
    bound: Partial<Record<Provider, boolean>>;
  }>("/users/me/identities", !!user);
  const options = useData<Options>("/auth/options");
  const [tab, select] = useState(0),
    [busy, wait] = useState(false),
    [challenge, requireCheck] = useState(false);
  useEffect(() => {
    guard.setDirty(dirty, "account");
    return () => guard.setDirty(false, "account");
  }, [guard, dirty]);
  if (!user)
    return session.isPending ? (
      <p>{ui("loadingAccount")}</p>
    ) : (
      <Link href="/login?next=%2Faccount">{ui("signInAgain")}</Link>
    );
  async function act(fn: () => Promise<unknown>, ok: string | (() => void)) {
    if (busy) return;
    wait(true);
    try {
      await fn();
      change(false);
      if (typeof ok === "function") return ok();
      await Promise.all([session.refetch(), ids.refetch()]);
      tip(ok);
      requireCheck(false);
    } catch (e) {
      if (needsRecheck(e)) return requireCheck(true);
      tip(
        e instanceof APIError && e.status === 401
          ? ui("incorrectPasswordOrExpiredSession")
          : message(e, ui),
        "error",
      );
    } finally {
      wait(false);
    }
  }
  const emailAddress =
    user.email === "knowledgecore@knowledge-core.local" ? "" : user.email;
  const data = ids.data,
    hasPassword = data?.password;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 sm:gap-4 sm:p-5">
        <Avatar src={profile.data?.avatar} name={user.display_name} size={56} />
        <div className="min-w-0 flex-1 basis-32">
          <h2 className="break-all text-lg font-semibold">
            {user.display_name}
          </h2>
          <p className="break-all text-sm text-muted-foreground">
            @{user.username}
          </p>
        </div>
        <button
          className="rounded-full bg-muted px-3 py-1.5 text-xs"
          onClick={() => switchTab(2)}
        >
          {data?.verified
            ? ui("emailVerified")
            : emailAddress
              ? ui("emailUnverified")
              : ui("noEmailLinked")}
        </button>
      </header>
      <div className="grid min-w-0 gap-5 md:grid-cols-[11rem_minmax(0,1fr)]">
        <nav
          aria-label={ui("accountSections")}
          className="flex gap-1 overflow-x-auto self-start rounded-xl border bg-card p-1.5 md:sticky md:top-6 md:flex-col"
        >
          {tabs.map(([label, Icon], i) => (
            <button
              key={label}
              aria-pressed={tab === i}
              onClick={() => switchTab(i)}
              className={
                "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-sm " +
                (i === tab
                  ? "bg-primary/10 font-semibold text-primary"
                  : "text-muted-foreground hover:bg-muted")
              }
            >
              <Icon size={16} />
              {ui.label(label)}
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {challenge && (
            <Recheck
              password={hasPassword}
              onClose={() => requireCheck(false)}
              onVerified={() => {
                requireCheck(false);
                tip(ui("identityVerifiedContinue"));
              }}
            />
          )}
          {tab < 2 && (
            <ProfileEditor
              name={user.display_name}
              mark={change}
              social={tab === 1}
            />
          )}
          {tab === 0 && (
            <form
              className={panel}
              onChange={() => change(true)}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void act(
                  async () => {
                    await api("/users/me/username", {
                      method: "POST",
                      body: {
                        username: f.get("username"),
                        expected_version: user.security_version,
                      },
                    });
                  },
                  () => {
                    guard.setDirty(false, "account");
                    window.location.replace(authPath("/login", "/account"));
                  },
                );
              }}
            >
              <label className="block">
                {ui("username")}
                <input
                  className={field}
                  name="username"
                  required
                  minLength={3}
                  maxLength={64}
                  defaultValue={user.username}
                />
              </label>
              <p className="text-sm text-muted-foreground">
                {ui("yourUsernameIsUsedForSignInAnd")}
              </p>
              <Button variant="outline" disabled={busy}>
                {ui("saveUsername")}
              </Button>
            </form>
          )}
          {(tab === 2 || tab === 3) && !data && (
            <p>
              {ids.error ? message(ids.error, ui) : ui("loadingSignInMethods")}
            </p>
          )}
          {tab === 2 && data && (
            <>
              <form
                className={panel}
                onSubmit={(e) => {
                  e.preventDefault();
                  const email = new FormData(e.currentTarget).get("email");
                  void act(
                    () =>
                      api("/users/me/email/verify", {
                        method: "POST",
                        body: { email },
                      }),
                    ui("openTheVerificationLinkInThisBrowser"),
                  );
                }}
              >
                <h2 className="font-semibold">{ui("signInEmail")}</h2>
                <label className="block">
                  {ui("emailAddress")}
                  <input
                    className={field}
                    required
                    name="email"
                    type="email"
                    defaultValue={emailAddress}
                    readOnly={!!emailAddress || !options.data?.mail}
                    placeholder={ui("notLinked")}
                  />
                </label>
                {data.verified ? (
                  <p>{ui("emailVerified")}</p>
                ) : options.data?.mail ? (
                  <Button disabled={busy}>{ui("sendVerificationEmail")}</Button>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {ui("emailIsDisabledContactTheSiteOwnerIf")}
                  </p>
                )}
              </form>
              <form
                className={panel}
                onChange={() => change(true)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form),
                    password = f.get("new_password");
                  if (password !== f.get("confirm")) {
                    tip(ui("passwordsDoNotMatch"), "error");
                    return;
                  }
                  void act(async () => {
                    await api(
                      hasPassword
                        ? "/users/me/password"
                        : "/users/me/password/set",
                      {
                        method: "POST",
                        body: hasPassword
                          ? {
                              current_password: f.get("current_password"),
                              new_password: password,
                            }
                          : { password },
                      },
                    );
                    form.reset();
                  }, ui("passwordUpdated"));
                }}
              >
                <h2 className="font-semibold">
                  {hasPassword ? ui("changePassword") : ui("setPassword")}
                </h2>
                {hasPassword && (
                  <label className="block">
                    {ui("currentPassword")}
                    <input
                      required
                      className={field}
                      type="password"
                      name="current_password"
                      autoComplete="current-password"
                    />
                  </label>
                )}
                <label className="block">
                  {ui("newPassword8128Characters")}
                  <input
                    className={field}
                    required
                    type="password"
                    name="new_password"
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
                <label className="block">
                  {ui("confirmNewPassword")}
                  <input
                    className={field}
                    required
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                  />
                </label>
                <Button disabled={busy}>
                  {hasPassword ? ui("updatePassword") : ui("savePassword")}
                </Button>
              </form>
            </>
          )}
          {tab === 3 && data && (
            <section className={panel}>
              <h2 className="font-semibold">{ui("linkedAccounts")}</h2>
              <p className="text-sm text-muted-foreground">
                {ui("keepAtLeastOneSignInMethodSet")}
              </p>
              {(Object.keys(providers) as Provider[]).map((k) => {
                const bound = data.bound[k],
                  enabled = options.data?.providers.includes(k);
                return (
                  <div
                    key={k}
                    className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"
                  >
                    <ProviderName id={k} />
                    <small>
                      {bound ? ui("linked") : ui("notLinked2")}
                      {!enabled && " " + ui("disabledOnThisSite")}
                    </small>
                    <Button
                      variant="outline"
                      disabled={busy || (!bound && !enabled)}
                      onClick={async () => {
                        if (bound && !(await ask(ui("unlinkThisProvider"))))
                          return;
                        void act(
                          () =>
                            bound
                              ? api("/users/me/identities/" + k, {
                                  method: "DELETE",
                                })
                              : authorize(k, "bind"),
                          ui("linkStatusUpdated"),
                        );
                      }}
                    >
                      {bound ? ui("unlink") : ui("link")}
                    </Button>
                  </div>
                );
              })}
            </section>
          )}
          {tab === 4 && <Devices />}
          {tab === 5 && <Records />}
        </div>
      </div>
    </div>
  );
  async function switchTab(i: number) {
    if (i === tab) return;
    if (dirty && !(i < 2 && tab < 2)) {
      if (!(await ask(ui("discardUnsavedChanges")))) return;
      change(false);
    }
    select(i);
    requireCheck(false);
  }
}

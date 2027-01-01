"use client";
import { useSettingsText } from "@/lib/i18n/controls";

import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, APIError, message, needsRecheck } from "@/lib/api/client";
import { useData } from "@/lib/api/desk";
import { ask } from "./desk-data";
import { ProviderName, Recheck, Records, type Provider } from "./access";
import { DeskHeading, DeskText } from "./desk-heading";
import { tip } from "./ui/tips";
import { Button } from "./ui/button";
import {
  ShieldCheck,
  ShieldBan,
  Mail,
  Copy,
  KeyRound,
  Network,
  History,
  ChevronRight,
} from "lucide-react";

type MailConfig = {
  Ready: boolean;
  Version: number;
  Enabled: boolean;
  HasPassword: boolean;
  Host: string;
  Port: number;
  Username: string;
  Password: string;
  Name: string;
  From: string;
  ImplicitTLS: boolean;
  Alerts: boolean;
  Verify: boolean;
  Recovery: boolean;
};
type Channel = {
  Enabled: boolean;
  HasSecret: boolean;
  ClientID: string;
  Secret: string;
  Callback: string;
};
type LoginConfig = {
  Version: number;
  Ready: boolean;
  Channels: Record<Provider, Channel>;
};
const panel = "space-y-4 rounded-2xl border bg-card p-5";
const input =
  "mt-1.5 block w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const grid = "grid gap-4 sm:grid-cols-2";
const cancelled = Symbol("cancelled");
function useSave() {
  const ui = useSettingsText();

  const [busy, wait] = useState(false);
  const [action, check] = useState("");
  const pending = useRef<((verified: boolean) => void) | null>(null);
  const client = useQueryClient();
  const mounted = useRef(true);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.(false);
    };
  }, []);
  function finish(ok: boolean) {
    pending.current?.(ok);
    pending.current = null;
    check("");
    if (!ok)
      requestAnimationFrame(() =>
        trigger.current?.focus({ preventScroll: true }),
      );
  }
  // Only resume an explicitly rejected request after the owner confirms this action.
  // 仅在明确被身份校验拦截且站主确认后，继续该次请求。
  async function submit<T>(
    label: string,
    path: string,
    options: Parameters<typeof api>[1],
  ) {
    try {
      return await api<T>(path, options);
    } catch (e) {
      if (!needsRecheck(e)) throw e;
      if (!mounted.current) throw cancelled;
      const ok = await new Promise<boolean>((resolve) => {
        pending.current = resolve;
        check(label);
      });
      if (!ok) throw cancelled;
      return api<T>(path, options);
    }
  }
  async function run(fn: () => Promise<string>) {
    if (busy) return;
    trigger.current = document.activeElement as HTMLElement;
    wait(true);
    try {
      const status = await fn();
      if (status) {
        tip(status);
        await client.invalidateQueries();
      }
    } catch (e) {
      if (e !== cancelled)
        tip(
          e instanceof APIError && e.message === "SMTP test failed"
            ? ui("sendingFailedCheckSmtpHostEncryptionCredentialsAnd")
            : message(e, ui),
          "error",
        );
    } finally {
      wait(false);
    }
  }
  return {
    run,
    busy,
    submit,
    feedback: action && (
      <Recheck
        action={action}
        onClose={() => finish(false)}
        onVerified={() => finish(true)}
      />
    ),
  };
}
export function AccessSettings({
  mail,
  mark,
}: {
  mail: boolean;
  mark: (v: boolean) => void;
}) {
  const ui = useSettingsText();

  const path = "/admin/settings/" + (mail ? "mail" : "auth");
  const config = useData<MailConfig | LoginConfig>(path);
  const [draft, update] = useState<MailConfig | LoginConfig>(),
    [to, recipient] = useState("");
  const { busy, run, submit, feedback } = useSave();
  const v = draft ?? config.data;
  if (!v)
    return (
      <p aria-live={config.error ? "assertive" : "polite"}>
        {config.error ? message(config.error, ui) : ui("loading3")}
      </p>
    );
  function change(next: MailConfig | LoginConfig) {
    update(next);
    mark(true);
  }
  const save = () =>
    run(async () => {
      if (
        "Host" in v &&
        !v.Enabled &&
        (v.Recovery || v.Verify || v.Alerts) &&
        !(await ask(
          ui("disableEmailRegistrationVerificationPasswordRecoveryAndAlerts"),
        ))
      )
        return "";
      const result = await submit<{ affected: number }>(
        ui("saveConfiguration"),
        path,
        {
          method: "PUT",
          body: v,
        },
      );
      if (result.affected) {
        if (
          !(await ask(
            ui("disablingThisMethodLeaves") +
              " " +
              result.affected +
              (" " + ui("accountsWithoutASignInMethodTheOwner")),
          ))
        )
          return "";
        await submit(ui("forceDisableSignInMethod"), path, {
          method: "PUT",
          body: { ...v, Force: true },
        });
      }
      update(undefined);
      mark(false);
      return ui("settingsSaved");
    });
  return (
    <div className="min-w-0">
      <fieldset
        disabled={busy || !v.Ready}
        className={mail ? "access-panels mail-panels" : "access-panels"}
      >
        {!v.Ready && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            {ui("credentialEncryptionUnavailableCheckKeyFilePermissionsAnd")}
          </p>
        )}
        {"Host" in v ? (
          <>
            <section className={panel}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Mail size={18} />
                {ui("smtpEmailService")}
              </h2>
              <label>
                <input
                  type="checkbox"
                  checked={v.Enabled}
                  onChange={(e) => change({ ...v, Enabled: e.target.checked })}
                />{" "}
                <DeskText>{ui("enableEmail")}</DeskText>
              </label>
              <div className={grid}>
                {(
                  [
                    ["Host", ui("smtpHost")],
                    ["Port", ui("port")],
                    ["Username", ui("smtpUsername")],
                    ["Password", ui("passwordOrAppPassword")],
                    ["Name", ui("senderName")],
                    ["From", ui("senderEmail")],
                  ] as const
                ).map(([k, title]) => (
                  <label key={k}>
                    <DeskText>{title}</DeskText>
                    <input
                      className={input}
                      type={
                        k === "Port"
                          ? "number"
                          : k === "Password"
                            ? "password"
                            : k === "From"
                              ? "email"
                              : "text"
                      }
                      value={v[k] || ""}
                      autoComplete={k === "Password" ? "new-password" : "off"}
                      placeholder={
                        k === "Password" && v.HasPassword
                          ? ui("configuredLeaveBlankToKeep")
                          : ""
                      }
                      onChange={(e) =>
                        change({
                          ...v,
                          [k]:
                            k === "Port"
                              ? Number(e.target.value)
                              : e.target.value,
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  <DeskText>{ui("encryption")}</DeskText>
                  <select
                    className={input}
                    value={v.ImplicitTLS ? "tls" : "starttls"}
                    onChange={(e) =>
                      change({ ...v, ImplicitTLS: e.target.value === "tls" })
                    }
                  >
                    <option value="starttls">STARTTLS</option>
                    <option value="tls">SSL/TLS</option>
                  </select>
                </label>
              </div>
              <p className="text-sm text-muted-foreground">
                {ui("enterCredentialsAgainWhenChangingHostPortOr")}
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1">
                  <DeskText>{ui("testRecipient")}</DeskText>
                  <input
                    className={input}
                    value={to}
                    onChange={(e) => recipient(e.target.value)}
                    type="email"
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={busy || !to}
                  onClick={() =>
                    run(async () => {
                      await submit(ui("sendTestEmail"), path + "/test", {
                        method: "POST",
                        body: { Settings: v, To: to },
                      });
                      return ui("testEmailSubmittedToSmtpServer");
                    })
                  }
                >
                  <DeskText>{ui("sendTestEmail")}</DeskText>
                </Button>
              </div>
            </section>
            <section className={panel}>
              <h2 className="font-semibold">
                <DeskText>{ui("emailFunctions")}</DeskText>
              </h2>
              {(
                [
                  [
                    "Verify",
                    ui("requireEmailVerificationForLocalRegistration"),
                  ],
                  ["Recovery", ui("allowPasswordRecoveryViaVerifiedEmail")],
                  ["Alerts", ui("highRiskSignInAndCredentialChangeAlerts")],
                ] as const
              ).map(([k, label]) => (
                <label className="block" key={k}>
                  <input
                    disabled={!v.Enabled}
                    type="checkbox"
                    checked={v.Enabled && v[k]}
                    onChange={(e) => change({ ...v, [k]: e.target.checked })}
                  />{" "}
                  <DeskText>{label}</DeskText>
                </label>
              ))}
            </section>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {ui("localPasswordSignInIsAlwaysAvailableRegistration")}
            </p>
            {(Object.keys(v.Channels) as Provider[]).map((id) => {
              const item = v.Channels[id];
              function patch(values: Partial<Channel>) {
                if (v && "Channels" in v)
                  change({
                    ...v,
                    Channels: { ...v.Channels, [id]: { ...item, ...values } },
                  });
              }
              return (
                <section className={panel} key={id}>
                  <div className="flex items-center justify-between">
                    <ProviderName id={id} />
                    <label>
                      <input
                        type="checkbox"
                        checked={item.Enabled}
                        onChange={(e) => patch({ Enabled: e.target.checked })}
                      />{" "}
                      <DeskText>{ui("enable")}</DeskText>
                    </label>
                  </div>
                  <div className={grid}>
                    <label>
                      <DeskText>
                        {id === "wechat" || id === "qq"
                          ? "App ID"
                          : "Client ID"}
                      </DeskText>
                      <input
                        className={input}
                        value={item.ClientID}
                        onChange={(e) => patch({ ClientID: e.target.value })}
                      />
                    </label>
                    <label>
                      <DeskText>
                        {id === "wechat"
                          ? "App Secret"
                          : id === "qq"
                            ? "App Key"
                            : "Client Secret"}
                      </DeskText>
                      <input
                        type="password"
                        autoComplete="new-password"
                        className={input}
                        placeholder={
                          item.HasSecret
                            ? ui("configuredLeaveBlankToKeep")
                            : ui("notConfigured")
                        }
                        value={item.Secret}
                        onChange={(e) => patch({ Secret: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="min-w-0 flex-1">
                      <DeskText>{ui("callbackUrl")}</DeskText>
                      <input
                        className={input}
                        value={item.Callback}
                        readOnly
                        onFocus={(e) => e.currentTarget.select()}
                      />
                    </label>
                    <Button
                      variant="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(item.Callback);
                          tip(ui("callbackUrlCopied"));
                        } catch {
                          tip(
                            ui(
                              "clipboardUnavailableSelectAndCopyTheUrlManually",
                            ),
                            "error",
                          );
                        }
                      }}
                    >
                      <Copy size={15} />
                      <DeskText>{ui("copy2")}</DeskText>
                    </Button>
                  </div>
                </section>
              );
            })}
          </>
        )}
        <Button disabled={busy || !draft || !v.Ready} onClick={save}>
          <DeskText>{ui("saveConfiguration")}</DeskText>
        </Button>
      </fieldset>
      {feedback}
    </div>
  );
}
type Policy = {
  Version: number;
  Pair: number;
  PairMinutes: number;
  LockMinutes: number;
  Source: number;
  Accounts: number;
  SourceMinutes: number;
  SourceLock: number;
  Days: number;
};

export function SecurityAdmin() {
  const ui = useSettingsText();

  const [tab, set] = useState(0);
  const summary = useData<{
    ip: string;
    memory: boolean;
    proxy: boolean;
    counts: Record<string, number>;
  }>("/admin/security/overview");
  const policy = useData<Policy>("/admin/security/policy");
  const { run, busy, submit, feedback } = useSave();
  const p = policy.data,
    s = summary.data;
  return (
    <div className="config-page security-page">
      <DeskHeading
        title={
          <>
            <ShieldCheck />
            {ui("security")}
          </>
        }
        description={ui("reviewSignInRisksManageRestrictedAccountsAnd")}
      />
      <nav className="flex flex-wrap gap-2">
        {[
          ui("securityOverview"),
          ui("blockedAccountsAndIps"),
          ui("securityEvents"),
        ].map((t, i) => (
          <Button
            key={t}
            aria-pressed={tab === i}
            variant="ghost"
            onClick={() => set(i)}
          >
            <DeskText>{t}</DeskText>
          </Button>
        ))}
      </nav>
      {feedback}
      {tab === 0 ? (
        summary.error || policy.error ? (
          <p role="alert">{message(summary.error || policy.error, ui)}</p>
        ) : !s || !p ? (
          <p>{ui("loading2")}</p>
        ) : (
          <>
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  <DeskText>{ui("last24Hours")}</DeskText>
                </h2>
                <Button variant="link" size="sm" onClick={() => set(2)}>
                  <DeskText>{ui("viewSecurityEvents")}</DeskText>
                  <ChevronRight />
                </Button>
              </div>
              <div className="security-totals grid grid-cols-3 gap-2 sm:gap-4">
                {[
                  ["login", ui("signedIn")],
                  ["failed", ui("verificationFailed")],
                  ["limited", ui("rateLimit")],
                ].map(([k, label]) => (
                  <div key={k} className="rounded-xl bg-muted p-3 sm:p-4">
                    <p
                      data-desk-ink
                      className="text-xs text-muted-foreground sm:text-sm"
                    >
                      {label}
                    </p>
                    <strong data-desk-ink className="text-2xl tabular-nums">
                      {s.counts[k] ?? 0}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <DeskText>
                    {ui("currentRestrictionsAccounts")} {s.counts.locks ?? 0}{" "}
                    {ui("ipAddresses")} {s.counts.ips ?? 0} {ui("items")}
                  </DeskText>
                </span>
                <Button variant="outline" size="sm" onClick={() => set(1)}>
                  <DeskText>{ui("manageRestrictions")}</DeskText>
                </Button>
              </div>
            </section>
            <section className={panel}>
              <h2 className="font-semibold">
                <DeskText>{ui("automaticProtection")}</DeskText>
              </h2>
              <div className="protection-grid text-sm">
                {[
                  {
                    icon: KeyRound,
                    title: ui("signInProtection"),
                    text: ui("withinMinutesFailuresForTheSameAccountAnd", {
                      minutes: p.PairMinutes,
                      attempts: p.Pair,
                      duration: p.LockMinutes,
                    }),
                  },
                  {
                    icon: Network,
                    title: ui("ipRateLimiting"),
                    text: ui("signInRegistrationEmailAndCommentsHaveSeparate", {
                      minutes: p.SourceMinutes,
                      accounts: p.Accounts,
                      attempts: p.Source,
                      duration: p.SourceLock,
                    }),
                  },
                  {
                    icon: History,
                    title: ui("securityEvents"),
                    text: ui(
                      "keepSignInsVerificationFailuresAndRestrictionsFor",
                      { days: p.Days },
                    ),
                  },
                ].map(({ icon: Icon, title, text }) => (
                  <div
                    className="flex gap-3 py-4 first:pt-0 last:pb-0"
                    key={title}
                  >
                    <span className="h-fit rounded-lg bg-primary/10 p-2 text-primary">
                      <Icon size={18} />
                    </span>
                    <div>
                      <h3 className="font-medium">
                        <DeskText>{title}</DeskText>
                      </h3>
                      <p className="mt-1 leading-6 text-muted-foreground">
                        {text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <details className="border-t pt-4 text-sm">
                <summary className="w-fit cursor-pointer font-medium text-primary">
                  <DeskText>{ui("changeAttemptLimitsAndRetention")}</DeskText>
                </summary>
                <form
                  key={p.Version}
                  className="mt-4 space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    const Pair = Number(fields.get("Pair")),
                      Days = Number(fields.get("Days"));
                    void run(async () => {
                      await submit(ui("savePolicy"), "/admin/security/policy", {
                        method: "PUT",
                        body: { ...p, Pair, Days },
                      });
                      return ui("securityPolicyUpdated");
                    });
                  }}
                >
                  <div className={grid}>
                    <label>
                      <DeskText>{ui("failedSignInsPerAccountAndIp")}</DeskText>
                      <input
                        className={input}
                        name="Pair"
                        type="number"
                        required
                        min={1}
                        max={1440}
                        disabled={busy}
                        defaultValue={p.Pair}
                      />
                    </label>
                    <label>
                      <DeskText>{ui("retentionInDays7180")}</DeskText>
                      <input
                        className={input}
                        name="Days"
                        type="number"
                        required
                        min={7}
                        max={180}
                        disabled={busy}
                        defaultValue={p.Days}
                      />
                    </label>
                  </div>
                  <Button disabled={busy}>
                    <DeskText>{ui("savePolicy")}</DeskText>
                  </Button>
                </form>
              </details>
            </section>
            <section className={panel + " text-sm"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {ui("sourceIp2")} {s.ip}
                </h2>
                <span className="text-muted-foreground">
                  {s.memory
                    ? ui("inMemoryResetOnRestart")
                    : ui("sharedRedisCounters")}
                </span>
              </div>
              {!s.proxy && (
                <p className="text-muted-foreground">
                  {ui("noTrustedProxyConfiguredVerifySourceIpsBehind")}
                </p>
              )}
            </section>
          </>
        )
      ) : tab === 1 ? (
        <>
          <form
            className="restriction-form grid min-w-0 gap-4 rounded-2xl border bg-card p-5"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget,
                d = new FormData(f);
              void run(async () => {
                await submit(
                  ui("temporarilyBlockIp"),
                  "/admin/security/restrictions",
                  {
                    method: "POST",
                    body: {
                      ip: d.get("ip"),
                      reason: d.get("reason"),
                      minutes: Number(d.get("minutes")),
                    },
                  },
                );
                f.reset();
                return ui("temporarilyBlocked");
              });
            }}
          >
            <h2>
              <DeskText>{ui("temporarilyBlockIp")}</DeskText>
            </h2>
            <div className={grid}>
              <label>
                <DeskText>{ui("sourceIp")}</DeskText>
                <input className={input} name="ip" required />
              </label>
              <label>
                <DeskText>{ui("blockDuration")}</DeskText>
                <select className={input} name="minutes">
                  {[
                    [15, ui("value15Minutes")],
                    [60, ui("value1Hour")],
                    [1440, ui("value24Hours")],
                    [10080, ui("value7Days")],
                  ].map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              <DeskText>{ui("reason")}</DeskText>
              <input className={input} required name="reason" maxLength={80} />
            </label>
            <div className="restriction-actions">
              <Button type="submit" disabled={busy}>
                <ShieldBan aria-hidden />
                <DeskText>{ui("confirmBlock")}</DeskText>
              </Button>
            </div>
          </form>
          <Records
            admin
            active
            release={(path, method) =>
              run(async () => {
                await submit(ui("removeRestriction"), path, { method });
                return ui("restrictionRemoved");
              })
            }
          />
        </>
      ) : (
        <Records admin />
      )}
    </div>
  );
}

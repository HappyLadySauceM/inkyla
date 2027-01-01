"use client";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { authError } from "@/features/auth/auth-language";
import type { Locale } from "@/lib/i18n/locale";
import type { AuthKey, AuthText } from "@/lib/i18n/auth";
import { DeskText } from "@/components/desk-heading";
import { FaGithub, FaGoogle, FaQq, FaWeixin } from "react-icons/fa6";
import { useRef, useState, useEffect } from "react";
import { api, APIError, message } from "@/lib/api/client";
import { useData } from "@/lib/api/desk";
import { ShieldCheck } from "lucide-react";
import { tip } from "./ui/tips";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";

export const providers = {
  github: ["GitHub", FaGithub, "currentColor"],
  google: ["Google", FaGoogle, "#4285f4"],
  qq: ["QQ", FaQq, "#1296db"],
  wechat: ["微信", FaWeixin, "#07b95d"],
} as const;
export type Provider = keyof typeof providers;
export type Options = {
  providers: Provider[];
  mail: boolean;
  verify: boolean;
  recovery: boolean;
};
export function ProviderName({
  id,
  wechat,
}: {
  id: Provider;
  wechat?: string;
}) {
  const ui = useReaderText();
  const [name, Icon, color] = providers[id];
  return (
    <span className="inline-flex items-center gap-2">
      <Icon size={18} color={color} />
      {id === "wechat" && wechat ? wechat : ui.label(name)}
    </span>
  );
}
export async function authorize(
  id: Provider,
  action: "login" | "bind" | "reauthenticate",
) {
  const { url } = await api<{ url: string }>(
    action === "login"
      ? "/auth/oauth/" + id + "/start"
      : "/users/me/identities/" + id + "/" + action,
    { method: "POST" },
  );
  window.location.assign(url);
}
export function LoginWays({
  locale,
  t,
  options,
  register,
}: {
  locale: Locale;
  t: AuthText;
  options?: Options;
  register: boolean;
}) {
  const [note, set] = useState<AuthKey | "">(""),
    [forgot, open] = useState(false),
    [busy, wait] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      {options?.recovery && !register && (
        <button className="mt-4 text-primary" onClick={() => open(!forgot)}>
          {t("forgot")}
        </button>
      )}
      {forgot && (
        <form
          className="space-y-3 rounded-xl bg-muted p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            try {
              await api("/auth/password/forgot", {
                method: "POST",
                body: {
                  locale,
                  email: new FormData(e.currentTarget).get("email"),
                },
              });
              set("resetSent");
            } catch (e) {
              set(authError(e));
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            {t("verifiedEmail")}
            <input
              name="email"
              type="email"
              required
              className="mt-2 block w-full rounded-lg border bg-background p-2"
            />
          </label>
          <Button className="whitespace-normal" disabled={busy}>
            {t("sendReset")}
          </Button>
        </form>
      )}
      {!!options?.providers.length && (
        <>
          <p className="mt-5 border-t pt-4 text-center text-muted-foreground">
            {t("other")}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {options.providers.map((id) => (
              <Button
                key={id}
                variant="outline"
                onClick={() =>
                  authorize(id, "login").catch((e) => set(authError(e)))
                }
              >
                <ProviderName wechat={t("wechat")} id={id} />
              </Button>
            ))}
          </div>
        </>
      )}
      {note && <p role="status">{t(note)}</p>}
    </div>
  );
}
export type SecurityEvent = {
  ID: string;
  UserID: string;
  Kind: string;
  Level: "normal" | "low" | "medium" | "high";
  Device: string;
  IP: string;
  Created: number;
  UntilAt: number;
  Detail: string;
  Actor: string;
};
export const kinds: Record<string, string> = {
  login: "登录成功",
  failed: "密码验证失败",
  password: "密码已修改",
  reauth: "密码验证成功",
  external_reauth: "第三方身份验证",
  bind: "绑定账号",
  unbind: "解绑账号",
  pair: "登录来源受限",
  source: "来源 IP 受限",
  account: "密码登录受限",
  manual: "手动封禁",
  unlock: "解除限制",
  limited: "请求限流",
  invalid_callback: "异常授权回调",
  configuration: "更新配置",
};
export function Records({
  admin = false,
  active = false,
  release,
}: {
  admin?: boolean;
  active?: boolean;
  release?: (path: string, method: string) => void;
}) {
  const ui = useReaderText();

  const [q, set] = useState(""),
    [kind, filter] = useState(""),
    [offset, page] = useState(0);
  const size = 10;
  const path = admin
    ? "/admin/security/" + (active ? "restrictions" : "events")
    : "/users/me/security-events";
  const data = useData<SecurityEvent[]>(
    path +
      "?" +
      new URLSearchParams({
        ...(admin ? { q, kind } : {}),
        offset: String(offset),
        limit: String(size + 1),
      }),
  );
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <h2 className="font-semibold">
        <DeskText>
          {active ? ui("currentRestrictions") : ui("securityLog")}
        </DeskText>
      </h2>
      {admin && (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label={ui("searchSecurityEvents")}
            placeholder={ui("usernameUserIdOrIp")}
            value={q}
            onChange={(e) => {
              set(e.target.value);
              page(0);
            }}
            className="rounded-lg border bg-background p-2"
          />
          <select
            aria-label={ui("eventType")}
            value={kind}
            onChange={(e) => {
              filter(e.target.value);
              page(0);
            }}
            className="rounded-lg border bg-background p-2"
          >
            <option value="">{ui("allTypes")}</option>
            {Object.entries(kinds).map(([k, label]) => (
              <option key={k} value={k}>
                {ui.label(label)}
              </option>
            ))}
          </select>
        </div>
      )}
      {data.error ? (
        message(data.error, ui)
      ) : data.isPending ? (
        ui("loading")
      ) : !data.data?.length ? (
        <p className="py-4 text-center text-muted-foreground">
          {ui("noRecords")}
        </p>
      ) : (
        <ul className="divide-y border-y">
          {data.data.slice(0, size).map((r) => (
            <li
              key={r.ID}
              data-desk-item
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="min-w-0 flex-1 break-all grid gap-1 md:grid-cols-[minmax(9rem,1fr)_minmax(11rem,2fr)] md:items-center">
                <div>
                  <b className={r.Level === "high" ? "text-destructive" : ""}>
                    <DeskText>{ui.label(kinds[r.Kind]) ?? r.Kind}</DeskText>
                  </b>{" "}
                  <DeskText>
                    ·{" "}
                    {ui.format.dateTime(new Date(r.Created * 1000), {
                      dateStyle: "medium",
                      timeStyle: "medium",
                    })}
                  </DeskText>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    <DeskText>
                      {r.Device} {r.IP} {admin && r.Detail}
                    </DeskText>
                  </p>
                  {admin && (
                    <small>
                      <DeskText>
                        {r.UserID && ui("user") + " " + r.UserID}{" "}
                        {r.Actor && ui("operator") + " " + r.Actor} ·{" "}
                        {
                          {
                            normal: ui("normal"),
                            low: ui("lowRisk"),
                            medium: ui("mediumRisk"),
                            high: ui("highRisk"),
                          }[r.Level]
                        }
                      </DeskText>
                    </small>
                  )}
                  {!!r.UntilAt && (
                    <p>
                      {ui("unblockTime")}{" "}
                      {ui.format.dateTime(new Date(r.UntilAt * 1000), {
                        dateStyle: "medium",
                        timeStyle: "medium",
                      })}
                    </p>
                  )}
                </div>
              </div>
              {active && (
                <Button
                  variant="outline"
                  onClick={() =>
                    release?.("/admin/security/restrictions/" + r.ID, "DELETE")
                  }
                >
                  <DeskText>{ui("removeRestriction")}</DeskText>
                </Button>
              )}
              {active && r.UserID.length === 36 && (
                <Button
                  variant="outline"
                  onClick={() =>
                    release?.(
                      "/admin/security/users/" + r.UserID + "/unlock",
                      "POST",
                    )
                  }
                >
                  <DeskText>{ui("unlockAccount")}</DeskText>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {(offset > 0 || (data.data?.length ?? 0) > size) && (
        <div className="flex items-center justify-end gap-3">
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => page(offset - size)}
          >
            {ui("previousPage")}
          </Button>
          <span>{offset / size + 1}</span>
          <Button
            variant="outline"
            disabled={(data.data?.length ?? 0) <= size || offset >= 100000}
            onClick={() => page(offset + size)}
          >
            {ui("nextPage")}
          </Button>
        </div>
      )}
    </section>
  );
}
export function Recheck({
  password = true,
  action,
  onClose,
  onVerified,
}: {
  password?: boolean;
  action?: string;
  onClose: () => void;
  onVerified: () => void;
}) {
  const ui = useReaderText();

  const [busy, wait] = useState(false);
  const [invalid, mark] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const warning = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      warning.current?.abort();
    },
    [],
  );
  const ids = useData<{ bound: Partial<Record<Provider, boolean>> }>(
    "/users/me/identities",
    !password,
  );
  const bound = (Object.keys(ids.data?.bound ?? {}) as Provider[]).filter(
    (k) => ids.data?.bound[k],
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          pending.current?.abort();
          onClose();
        }
      }}
    >
      <DialogContent
        className="sm:max-w-sm rounded-2xl gap-5"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement as HTMLElement;
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const node = opener.current;
          requestAnimationFrame(() => node?.focus({ preventScroll: true }));
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="text-primary" />
            {ui("verifyIdentity")}
          </DialogTitle>
          <DialogDescription>
            {password
              ? action
                ? ui("enterYourPasswordToContinueWith") + action + "。"
                : ui("enterYourCurrentPasswordToContinue")
              : ui("verifyAgainWithYourLinkedProvider")}
          </DialogDescription>
        </DialogHeader>
        {password ? (
          <form
            className="space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending.current) return;
              const input = e.currentTarget.elements.namedItem(
                "password",
              ) as HTMLInputElement;
              const request = new AbortController();
              warning.current?.abort();
              pending.current = request;
              wait(true);
              mark(false);
              try {
                await api("/auth/reauthenticate", {
                  method: "POST",
                  body: { password: input.value },
                  signal: request.signal,
                });
                if (!request.signal.aborted) {
                  input.value = "";
                  onVerified();
                }
              } catch (error) {
                if (request.signal.aborted) return;
                const wrong = error instanceof APIError && error.status === 401;
                mark(wrong);
                warning.current = request;
                tip(
                  wrong ? ui("incorrectPasswordTryAgain") : message(error, ui),
                  "error",
                  request.signal,
                );
                input.value = "";
                input.focus();
              } finally {
                pending.current = null;
                wait(false);
              }
            }}
          >
            <label className="block text-sm font-medium">
              {ui("currentPassword")}
              <input
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2.5 aria-invalid:border-destructive"
                type="password"
                name="password"
                autoComplete="current-password"
                required
                readOnly={busy}
                aria-invalid={invalid}
                onChange={() => mark(false)}
              />
            </label>
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  pending.current?.abort();
                  onClose();
                }}
              >
                {ui("cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy
                  ? ui("validating")
                  : action
                    ? ui("verifyAnd") + action
                    : ui("verifyIdentity")}
              </Button>
            </div>
          </form>
        ) : ids.isPending ? (
          <p>{ui("loadingLinkedAccounts")}</p>
        ) : !bound.length ? (
          <p>
            {ids.error
              ? message(ids.error, ui)
              : ui("noVerificationMethodAvailable")}
          </p>
        ) : (
          bound.map((k) => (
            <Button
              key={k}
              variant="outline"
              onClick={() =>
                authorize(k, "reauthenticate").catch((e) =>
                  tip(message(e, ui), "error"),
                )
              }
            >
              <ProviderName id={k} />
            </Button>
          ))
        )}
      </DialogContent>
    </Dialog>
  );
}

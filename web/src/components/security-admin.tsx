"use client";
import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, APIError, message, needsRecheck } from "@/lib/api/client";
import { useData, ask } from "./desk-data";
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
            ? "发送失败，请检查 SMTP 地址、加密方式、授权码和收件地址。"
            : message(e),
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
  const path = "/admin/settings/" + (mail ? "mail" : "auth");
  const config = useData<MailConfig | LoginConfig>(path);
  const [draft, update] = useState<MailConfig | LoginConfig>(),
    [to, recipient] = useState("");
  const { busy, run, submit, feedback } = useSave();
  const v = draft ?? config.data;
  if (!v) return <p>{config.error ? message(config.error) : "正在读取…"}</p>;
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
          "关闭邮件服务会同时关闭注册验证、找回密码和邮件告警。确认关闭？",
        ))
      )
        return "";
      const result = await submit<{ affected: number }>("保存配置", path, {
        method: "PUT",
        body: v,
      });
      if (result.affected) {
        if (
          !(await ask(
            "关闭后将有 " +
              result.affected +
              " 个账号失去唯一登录方式，需要联系站主恢复。确认强制关闭？",
          ))
        )
          return "";
        await submit("强制关闭登录方式", path, {
          method: "PUT",
          body: { ...v, Force: true },
        });
      }
      update(undefined);
      mark(false);
      return "配置已保存。";
    });
  return (
    <div className="min-w-0">
      <div className={mail ? "access-panels mail-panels" : "access-panels"}>
        {!v.Ready && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            凭据加密暂不可用。请检查服务器密钥文件的持久化和权限，升级或迁移后请确认已恢复原密钥。
          </p>
        )}
        {"Host" in v ? (
          <>
            <section className={panel}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Mail size={18} />
                SMTP 邮件服务
              </h2>
              <label>
                <input
                  type="checkbox"
                  checked={v.Enabled}
                  onChange={(e) => change({ ...v, Enabled: e.target.checked })}
                />{" "}
                <DeskText>启用邮件服务</DeskText>
              </label>
              <div className={grid}>
                {(
                  [
                    ["Host", "SMTP 服务器"],
                    ["Port", "端口"],
                    ["Username", "SMTP 用户名"],
                    ["Password", "密码或授权码"],
                    ["Name", "发件人名称"],
                    ["From", "发件邮箱"],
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
                          ? "已配置，留空保留"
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
                  <DeskText>加密方式</DeskText>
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
                更换服务器、端口或用户名时请重新填写授权码。
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1">
                  <DeskText>测试收件邮箱</DeskText>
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
                      await submit("发送测试邮件", path + "/test", {
                        method: "POST",
                        body: { Settings: v, To: to },
                      });
                      return "测试邮件已提交至 SMTP 服务器。";
                    })
                  }
                >
                  <DeskText>发送测试邮件</DeskText>
                </Button>
              </div>
            </section>
            <section className={panel}>
              <h2 className="font-semibold">
                <DeskText>邮件用途</DeskText>
              </h2>
              {(
                [
                  ["Verify", "本地注册需要验证邮箱"],
                  ["Recovery", "允许通过已验证邮箱找回密码"],
                  ["Alerts", "高风险登录和凭据变更提醒"],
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
              本地密码登录始终可用。注册权限沿用基本信息中的开关。第三方用户首次授权可直接注册，无需邮箱。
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
                      <DeskText>启用</DeskText>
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
                          item.HasSecret ? "已配置，留空保留" : "未配置"
                        }
                        value={item.Secret}
                        onChange={(e) => patch({ Secret: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="min-w-0 flex-1">
                      <DeskText>授权回调地址</DeskText>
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
                          tip("已复制回调地址。");
                        } catch {
                          tip(
                            "无法写入剪贴板，请选中回调地址手动复制。",
                            "error",
                          );
                        }
                      }}
                    >
                      <Copy size={15} />
                      <DeskText>复制</DeskText>
                    </Button>
                  </div>
                </section>
              );
            })}
          </>
        )}
        {feedback}
        <Button disabled={busy || !draft || !v.Ready} onClick={save}>
          <DeskText>保存配置</DeskText>
        </Button>
      </div>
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
            安全管理
          </>
        }
        description="查看登录风险、管理受限账号与 IP，调整自动防护策略"
      />
      <nav className="flex flex-wrap gap-2">
        {["安全概览", "封禁管理", "安全事件"].map((t, i) => (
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
          <p role="alert">{message(summary.error || policy.error)}</p>
        ) : !s || !p ? (
          <p>正在加载…</p>
        ) : (
          <>
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  <DeskText>最近 24 小时</DeskText>
                </h2>
                <Button variant="link" size="sm" onClick={() => set(2)}>
                  <DeskText>查看安全事件</DeskText>
                  <ChevronRight />
                </Button>
              </div>
              <div className="security-totals grid grid-cols-3 gap-2 sm:gap-4">
                {[
                  ["login", "登录成功"],
                  ["failed", "验证失败"],
                  ["limited", "请求限流"],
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
                    当前限制 · 账号 {s.counts.locks ?? 0} 项，IP{" "}
                    {s.counts.ips ?? 0} 项
                  </DeskText>
                </span>
                <Button variant="outline" size="sm" onClick={() => set(1)}>
                  <DeskText>管理限制</DeskText>
                </Button>
              </div>
            </section>
            <section className={panel}>
              <h2 className="font-semibold">
                <DeskText>自动防护</DeskText>
              </h2>
              <div className="protection-grid text-sm">
                {[
                  {
                    icon: KeyRound,
                    title: "登录保护",
                    text: `同一账号在同一 IP 下，${p.PairMinutes} 分钟内登录失败 ${p.Pair} 次，将暂时限制密码登录 ${p.LockMinutes} 分钟。多次触发或更换 IP 后持续失败，系统会进一步限制登录。`,
                  },
                  {
                    icon: Network,
                    title: "IP 限流",
                    text: `登录、注册、邮件和评论等请求按来源 IP 分别限流。同一 IP 在 ${p.SourceMinutes} 分钟内对至少 ${p.Accounts} 个账号累计登录失败 ${p.Source} 次，将限制该来源 ${p.SourceLock} 分钟。`,
                  },
                  {
                    icon: History,
                    title: "安全事件",
                    text: `记录登录、验证失败和限制操作，保留 ${p.Days} 天。`,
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
                  <DeskText>调整登录次数和记录保留时间</DeskText>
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
                      await submit("保存策略", "/admin/security/policy", {
                        method: "PUT",
                        body: { ...p, Pair, Days },
                      });
                      return "安全策略已更新。";
                    });
                  }}
                >
                  <div className={grid}>
                    <label>
                      <DeskText>登录失败次数（同一账号与 IP）</DeskText>
                      <input
                        className={input}
                        name="Pair"
                        type="number"
                        required
                        min={1}
                        max={1440}
                        defaultValue={p.Pair}
                      />
                    </label>
                    <label>
                      <DeskText>记录保留天数（7–180）</DeskText>
                      <input
                        className={input}
                        name="Days"
                        type="number"
                        required
                        min={7}
                        max={180}
                        defaultValue={p.Days}
                      />
                    </label>
                  </div>
                  <Button disabled={busy}>
                    <DeskText>保存策略</DeskText>
                  </Button>
                </form>
              </details>
            </section>
            <section className={panel + " text-sm"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">来源 IP · {s.ip}</h2>
                <span className="text-muted-foreground">
                  {s.memory ? "内存计数 · 重启后清空" : "Redis 共享计数"}
                </span>
              </div>
              {!s.proxy && (
                <p className="text-muted-foreground">
                  未配置可信代理。若使用反向代理，请核对来源
                  IP，避免访客共用限额。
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
                await submit("临时封禁 IP", "/admin/security/restrictions", {
                  method: "POST",
                  body: {
                    ip: d.get("ip"),
                    reason: d.get("reason"),
                    minutes: Number(d.get("minutes")),
                  },
                });
                f.reset();
                return "已临时封禁。";
              });
            }}
          >
            <h2>
              <DeskText>临时封禁 IP</DeskText>
            </h2>
            <div className={grid}>
              <label>
                <DeskText>来源 IP</DeskText>
                <input className={input} name="ip" required />
              </label>
              <label>
                <DeskText>封禁时长</DeskText>
                <select className={input} name="minutes">
                  {[
                    [15, "15 分钟"],
                    [60, "1 小时"],
                    [1440, "24 小时"],
                    [10080, "7 天"],
                  ].map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              <DeskText>原因</DeskText>
              <input className={input} required name="reason" maxLength={80} />
            </label>
            <div className="restriction-actions">
              <Button type="submit" disabled={busy}>
                <ShieldBan aria-hidden />
                <DeskText>确认封禁</DeskText>
              </Button>
            </div>
          </form>
          <Records
            admin
            active
            release={(path, method) =>
              run(async () => {
                await submit("解除限制", path, { method });
                return "已解除限制。";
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

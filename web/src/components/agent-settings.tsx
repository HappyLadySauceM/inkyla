"use client";
import { useSettingsText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { mcpConnection } from "@/lib/mcp-config";
import { ChatSettings } from "@site/chat-settings";
import { SettingSwitch } from "./ui/setting-switch";
import { useState, useRef, useEffect } from "react";
import { Sparkles, Copy, PlugZap, KeyRound, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import { useListPage, useData, useAction, ask } from "./desk-data";

type Mark = { mark: (dirty: boolean) => void };
export type Config = {
  Version: number;
  URL: string;
  SummaryInput: number;
  SummaryOutput: number;
  SummaryEffort: string;
  ChatInput: number;
  ChatOutput: number;
  ChatEffort: string;
  SummaryModel: string;
  ChatModel: string;
  Prompt: string;
  Minute: number;
  Daily: number;
  Total: number;
  Output: number;
  Chat: boolean;
  Summary: boolean;
  Ready: boolean;
  HasKey: boolean;
};
export function AgentSettings({ page, mark }: Mark & { page: "ai" | "mcp" }) {
  const ui = useSettingsText();

  const data = useData<Config>("/admin/ai/settings", page === "ai");
  if (page === "mcp") return <Access mark={mark} />;
  return data.data ? (
    <Models config={data.data} mark={mark} />
  ) : (
    <p role="status">{data.error ? message(data.error, ui) : ui("loading2")}</p>
  );
}
type Target = "summary" | "chat";
function Models({ config, mark }: Mark & { config: Config }) {
  const ui = useSettingsText();

  const [draft, set] = useState<Config>(),
    [key, secret] = useState(""),
    [clear, remove] = useState(false),
    [testing, test] = useState<Target>(),
    [result, report] = useState<
      Partial<Record<Target, { text: string; failed: boolean }>>
    >({});
  const { busy, run } = useAction();
  const client = useQueryClient();
  const v = draft ?? config;
  const update = (change: Partial<Config>) => {
    report({});
    set({ ...v, ...change });
    mark(true);
  };
  function input() {
    const payload = {
      ...v,
      Key: key,
      Clear: clear,
      Ready: undefined,
      HasKey: undefined,
    };
    return payload;
  }
  const changedURL = v.URL !== config.URL && v.HasKey && !clear;
  const missingKey = changedURL && !key;
  async function probe(target: Target) {
    const summary = target === "summary";

    const error = missingKey
      ? ui("enterYourKeyAgainWhenChangingTheEndpoint")
      : !key && !v.HasKey
        ? ui("providerApiKey")
        : !(summary ? v.SummaryModel : v.ChatModel).trim()
          ? ui("enterModelId")
          : "";
    const show = (text: string, failed = false) =>
      report((previous) => ({ ...previous, [target]: { text, failed } }));
    if (error) {
      show(error, true);
      return;
    }
    test(target);
    try {
      const payload = input();
      // Probe only the selected draft profile. An unfinished sibling form must not block the test.
      // 只测试当前功能的草稿配置，另一栏未填完也可测试。
      const profile = summary
        ? {
            Chat: config.Chat,
            ChatModel: config.ChatModel,
            ChatInput: config.ChatInput,
            ChatOutput: config.ChatOutput,
            ChatEffort: config.ChatEffort,
            Minute: config.Minute,
            Daily: config.Daily,
            Total: config.Total,
          }
        : {
            Summary: config.Summary,
            SummaryModel: config.SummaryModel,
            SummaryInput: config.SummaryInput,
            SummaryOutput: config.SummaryOutput,
            SummaryEffort: config.SummaryEffort,
            Prompt: config.Prompt,
          };
      const ms = await api<number>("/admin/ai/test", {
        method: "POST",
        body: { ...payload, ...profile, Target: target },
      });
      show(ui("connected") + " " + ms + " ms");
    } catch (e) {
      show(message(e, ui), true);
    } finally {
      test(undefined);
      void client.invalidateQueries({ queryKey: ["/admin/ai/usage"] });
    }
  }
  const locked = busy || !!testing;
  function controls(target: Target) {
    const summary = target === "summary";
    const inputKey = summary ? "SummaryInput" : "ChatInput";
    const outputKey = summary ? "SummaryOutput" : "ChatOutput";
    const effortKey = summary ? "SummaryEffort" : "ChatEffort";
    const effort = v[effortKey] || "";
    const thinking = effort !== "" && effort !== "none";
    const status = result[target];
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <DeskText>{ui("thinkingMode")}</DeskText>
            <select
              value={thinking ? "on" : effort}
              onChange={(e) =>
                update({
                  [effortKey]:
                    e.target.value === "on" ? "medium" : e.target.value,
                })
              }
            >
              <option value="">{ui("modelDefault")}</option>
              <option value="none">{ui("disableThinking")}</option>
              <option value="on">{ui("enableThinking")}</option>
            </select>
          </label>
          <label>
            <DeskText>{ui("reasoningEffort")}</DeskText>
            <select
              value={thinking ? effort : ""}
              disabled={!thinking}
              onChange={(e) => update({ [effortKey]: e.target.value })}
            >
              {!thinking && <option value="">—</option>}
              {["low", "medium", "high", "max"].map((level, i) => (
                <option key={level} value={level}>
                  {ui.label(["低", "中", "高", "最大"][i])} · {level}
                </option>
              ))}
            </select>
          </label>
          <label>
            <DeskText>{ui("inputTokenLimitEstimated")}</DeskText>
            <input
              type="number"
              min={1024}
              max={262144}
              placeholder={ui("default")}
              value={v[inputKey] || ""}
              onChange={(e) => update({ [inputKey]: Number(e.target.value) })}
            />
          </label>
          <label>
            <DeskText>{ui("maxOutputTokens")}</DeskText>
            <input
              type="number"
              min={64}
              max={32768}
              placeholder={String(
                summary ? Math.min(v.Output, 1024) : v.Output,
              )}
              value={v[outputKey] || ""}
              onChange={(e) => update({ [outputKey]: Number(e.target.value) })}
            />
          </label>
        </div>
        <div className="agent-row">
          <button
            type="button"
            disabled={clear || !v.Ready || v.Version !== config.Version}
            onClick={() => void probe(target)}
          >
            <DeskText>
              {testing === target
                ? ui("testing")
                : summary
                  ? ui("testSummary")
                  : ui("testQA")}
            </DeskText>
          </button>
          {status && (
            <span
              role={status.failed ? "alert" : "status"}
              className={
                status.failed ? "text-destructive" : "text-muted-foreground"
              }
            >
              {status.text}
            </span>
          )}
        </div>
      </>
    );
  }
  return (
    <>
      <div className="min-w-0">
        <form
          id="models"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api("/admin/ai/settings", { method: "PUT", body: input() });
              set(undefined);
              secret("");
              remove(false);
              mark(false);
            });
          }}
        >
          <fieldset disabled={locked} className="agent-fields">
            <section className="panel">
              <h2>
                <PlugZap />
                <DeskText>{ui("modelProvider")}</DeskText>
              </h2>
              {!v.Ready && (
                <p role="alert">
                  {ui(
                    "keyEncryptionUnavailableCheckDataDirectoryPermissionsAnd",
                  )}
                </p>
              )}
              <label>
                <DeskText>{ui("openaiCompatibleEndpoint")}</DeskText>
                <input
                  type="url"
                  required
                  value={v.URL}
                  onChange={(e) => update({ URL: e.target.value })}
                />
              </label>
              <small
                className={
                  /^http:/i.test(v.URL) ? "text-destructive" : undefined
                }
              >
                {ui("httpSendsKeysAndContentInPlainText")}
              </small>
              <label>
                <DeskText>API Key</DeskText>
                <input
                  type="password"
                  autoComplete="new-password"
                  disabled={clear}
                  placeholder={
                    v.HasKey && !changedURL
                      ? ui("encryptedLeaveBlankToKeepTheCurrentKey")
                      : ui("providerApiKey")
                  }
                  value={key}
                  onChange={(e) => {
                    secret(e.target.value);
                    update({});
                  }}
                />
              </label>
              {v.HasKey && (
                <label>
                  <input
                    type="checkbox"
                    checked={clear}
                    onChange={(e) => {
                      remove(e.target.checked);
                      secret("");
                      update(
                        e.target.checked ? { Summary: false, Chat: false } : {},
                      );
                    }}
                  />
                  <DeskText>{ui("clearKeyAndDisableAi")}</DeskText>
                </label>
              )}
              {missingKey && (
                <small role="alert" className="text-destructive">
                  {ui("enterYourKeyAgainWhenChangingTheEndpoint")}
                </small>
              )}
              <small>{ui("exampleBaseUrl")} https://api.openai.com/v1</small>
            </section>
            <section className="panel">
              <h2>
                <Sparkles />
                <DeskText>{ui("postSummaries")}</DeskText>
                <span className="ml-auto">
                  <SettingSwitch
                    aria-label={ui("enablePostSummaries")}
                    checked={v.Summary}
                    disabled={clear || !v.Ready}
                    onCheckedChange={(Summary) => update({ Summary })}
                  />
                </span>
              </h2>
              <label>
                <DeskText>{ui("summaryModel")}</DeskText>
                <input
                  placeholder={ui("enterModelId")}
                  value={v.SummaryModel}
                  required={v.Summary}
                  onChange={(e) => update({ SummaryModel: e.target.value })}
                />
              </label>
              <label>
                <DeskText>{ui("summaryPrompt")}</DeskText>
                <textarea
                  rows={3}
                  placeholder={ui("generateAShortSummaryInThePostS")}
                  value={v.Prompt}
                  onChange={(e) => update({ Prompt: e.target.value })}
                />
              </label>
              {controls("summary")}
            </section>
            <ChatSettings value={v} clear={clear} update={update}>
              {controls("chat")}
            </ChatSettings>
          </fieldset>
        </form>
      </div>
      <footer>
        {v.Version !== config.Version
          ? ui("settingsChangedReopenToContinue")
          : null}
        <button
          className="solid"
          form="models"
          disabled={
            locked || missingKey || v.Version !== config.Version || !draft
          }
        >
          <DeskText>{ui("saveAiSettings")}</DeskText>
        </button>
      </footer>
    </>
  );
}
const noExpiry = 253402300799;
const defaultExpiry = () => Math.floor(Date.now() / 1000) + 30 * 86400;
type Grant = {
  Name: string;
  ID: string;
  Scopes: string;
  Expires: number;
  LastUsed: number;
};
type Info = { enabled: boolean; tokens: Grant[]; scopes: string[] };
const labels: Record<string, string> = {
  read: "读取数据",
  write: "草稿与分类标签",
  publish: "发布",
  withdraw: "撤回",
  delete: "永久删除",
  media: "上传与重命名",
  visibility: "媒体可见性与替换",
  comments: "评论审核",
  site: "站点设置",
  pages: "页面编辑",
  page_publish: "页面发布",
  summary: "生成摘要",
};
const when = (n: number, ui: ReturnType<typeof useSettingsText>) =>
  n
    ? ui.format.dateTime(new Date(n * 1000), {
        dateStyle: "medium",
        timeStyle: "medium",
      })
    : ui("neverUsed");
function Access({ mark }: Mark) {
  const ui = useSettingsText();

  const info = useData<Info>("/admin/mcp/tokens");
  const { run, busy } = useAction();
  const [form, edit] = useState<Grant>(),
    [token, show] = useState("");
  const previousExpiry = useRef<number | undefined>(undefined);
  const data = info.data;
  const { visible, pager } = useListPage(data?.tokens ?? []);
  if (!data)
    return (
      <p role="status">
        {info.error ? message(info.error, ui) : ui("loading2")}
      </p>
    );
  const { url, config } = mcpConnection(window.location.origin);
  function copy(text: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => tip(ui("copied")))
      .catch(() => tip(ui("copyManually"), "error"));
  }
  function change(g?: Grant) {
    if (!g) previousExpiry.current = undefined;
    edit(g);
    mark(!!g);
    show("");
  }
  function save(g: Grant, rotate = false) {
    void run(async () => {
      const value = await api<string>(
        "/admin/mcp/tokens" + (g.ID ? "/" + g.ID : ""),
        {
          method: g.ID ? "PUT" : "POST",
          body: {
            Name: g.Name,
            Scopes: g.Scopes.split(",").filter(Boolean),
            Expires: g.Expires,
            Rotate: rotate,
          },
        },
      );
      change();
      show(value);
    });
  }
  return (
    <div className="min-w-0">
      <fieldset disabled={busy} className="agent-fields mcp-fields">
        <section className="panel">
          <h2>
            <PlugZap />
            <DeskText>{ui("remoteMcpServer")}</DeskText>
            <label className="ml-auto">
              <SettingSwitch
                checked={data.enabled}
                aria-label={ui("remoteMcpServer")}
                onCheckedChange={(Enabled) => {
                  void run(() =>
                    api("/admin/mcp", { method: "PUT", body: { Enabled } }),
                  );
                }}
              />
              <DeskText>{data.enabled ? ui("enabled") : ui("closed")}</DeskText>
            </label>
          </h2>
          <div className="agent-row">
            <code title={url}>{url}</code>
            <button
              title={ui("copyAddress")}
              aria-label={ui("copyAddress")}
              onClick={() => copy(url)}
            >
              <Copy size={15} />
            </button>
          </div>
          <details>
            <summary>{ui("codexSetup")}</summary>
            <pre>{config}</pre>
            <button onClick={() => copy(config)}>
              <DeskText>{ui("copyConfiguration")}</DeskText>
            </button>
            <p>{ui("saveTheTokenInTheClientEnvironmentAnd")}</p>
          </details>
        </section>
        {token && (
          <section className="panel">
            <h2>
              <KeyRound />
              {ui("saveTheTokenNow")}
            </h2>
            <p>{ui("shownOnlyOnceYouCannotViewItAfter")}</p>
            <code>{token}</code>
            <div className="agent-row">
              <button className="solid" onClick={() => copy(token)}>
                {ui("copyToken")}
              </button>
              <button onClick={() => show("")}>{ui("savedHideToken")}</button>
            </div>
          </section>
        )}
        {form ? (
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              save(form);
            }}
          >
            <h2>
              <ShieldCheck />
              {form.ID ? ui("editPermissions") : ui("newToken")}
            </h2>
            <label>
              <DeskText>{ui("tokenName")}</DeskText>
              <input
                required
                maxLength={40}
                placeholder={ui("forExampleCodexWorkstation")}
                value={form.Name}
                onChange={(e) => change({ ...form, Name: e.target.value })}
              />
            </label>
            <div className="expiry-row">
              <label>
                <SettingSwitch
                  checked={form.Expires === noExpiry}
                  onCheckedChange={(on) => {
                    if (on) previousExpiry.current = form.Expires;
                    change({
                      ...form,
                      Expires: on
                        ? noExpiry
                        : (previousExpiry.current ?? defaultExpiry()),
                    });
                  }}
                />
                <DeskText>{ui("noExpiration")}</DeskText>
              </label>
              {form.Expires === noExpiry ? (
                <small>{ui("neverExpiresRevokeOrRegenerateAtAnyTime")}</small>
              ) : (
                <label>
                  <DeskText>{ui("expiresUtc")}</DeskText>
                  <input
                    type="datetime-local"
                    required
                    value={new Date(form.Expires * 1000)
                      .toISOString()
                      .slice(0, 16)}
                    onChange={(e) => {
                      if (e.target.value)
                        change({
                          ...form,
                          Expires: Date.parse(e.target.value + "Z") / 1000,
                        });
                    }}
                  />
                </label>
              )}
            </div>
            <div className="agent-row">
              {[
                [ui("readOnly"), "read"],
                [ui("contentEditing"), "read,write,media,summary"],
                [ui("contentManagement"), data.scopes.join(",")],
              ].map(([name, Scopes]) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={Scopes === form.Scopes}
                  onClick={() => change({ ...form, Scopes })}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="agent-grid mcp-scopes">
              {data.scopes.map((k) => {
                const list = form.Scopes.split(",").filter(Boolean);
                return (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={list.includes(k)}
                      onChange={(e) =>
                        change({
                          ...form,
                          Scopes: (e.target.checked
                            ? [...list, k]
                            : list.filter((s) => s !== k)
                          ).join(","),
                        })
                      }
                    />
                    <DeskText>{ui.label(labels[k])}</DeskText>
                  </label>
                );
              })}
            </div>
            <div className="agent-row">
              <button type="button" onClick={() => change()}>
                {ui("cancel")}
              </button>
              <button className="solid" disabled={!form.Scopes}>
                {form.ID ? ui("savePermissions") : ui("generateToken")}
              </button>
            </div>
          </form>
        ) : (
          <section className="panel">
            <h2>
              <KeyRound />
              <DeskText>{ui("accessTokens")}</DeskText>
              <button
                disabled={!!token}
                className="solid ml-auto"
                onClick={() =>
                  change({
                    Name: "",
                    ID: "",
                    Scopes: "read",
                    Expires: defaultExpiry(),
                    LastUsed: 0,
                  })
                }
              >
                <DeskText>{ui("newToken")}</DeskText>
              </button>
            </h2>
            {!data.tokens.length && (
              <p>{ui("noTokensUseASeparateTokenForEach")}</p>
            )}
            {visible.map((g) => (
              <div className="agent-item" key={g.ID}>
                <strong>
                  <DeskText>{g.Name}</DeskText>
                </strong>{" "}
                <small>
                  {ui("keyId")} {g.ID}
                </small>
                <p>
                  <DeskText>
                    {g.Scopes.split(",")
                      .map((k) => ui.label(labels[k]))
                      .join(" · ")}
                  </DeskText>
                </p>
                <small>
                  <DeskText>
                    {g.Expires === noExpiry
                      ? ui("noExpiration")
                      : ui("expires") + " " + when(g.Expires, ui)}{" "}
                    {ui("lastUsed")} {when(g.LastUsed, ui)}
                  </DeskText>
                </small>
                <div className="agent-row">
                  <button disabled={!!token} onClick={() => change(g)}>
                    <DeskText>{ui("edit2")}</DeskText>
                  </button>
                  <button
                    disabled={!!token}
                    onClick={async () => {
                      if (
                        await ask(
                          ui(
                            "regeneratingImmediatelyInvalidatesTheOldTokenContinue",
                          ),
                        )
                      )
                        save(g, true);
                    }}
                  >
                    <DeskText>{ui("regenerate")}</DeskText>
                  </button>
                  <button
                    className="text-destructive"
                    onClick={async () => {
                      if (await ask(ui("revokeThisAccessToken")))
                        void run(() =>
                          api("/admin/mcp/tokens/" + g.ID, {
                            method: "DELETE",
                          }),
                        );
                    }}
                  >
                    <DeskText>{ui("revoke")}</DeskText>
                  </button>
                </div>
              </div>
            ))}
            {pager}
          </section>
        )}
      </fieldset>
    </div>
  );
}
export function Summary({
  locale,
  title,
  body,
  current,
  apply,
}: {
  title: string;
  body: string;
  locale?: string;
  current: string;
  apply: (s: string) => void;
}) {
  const ui = useSettingsText();

  const { data } = useData<Config>("/admin/ai/settings");
  const [preview, set] = useState<{
      text: string;
      body: string;
      title: string;
      current: string;
    }>(),
    [busy, wait] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  if (!data?.Summary || !data.Ready || !data.HasKey) return null;
  async function generate() {
    const abort = new AbortController();
    controller.current = abort;
    wait(true);
    try {
      const text = await api<string>("/admin/ai/summary", {
        method: "POST",
        body: { Title: title, Body: body, Locale: locale },
        signal: abort.signal,
      });
      if (!abort.signal.aborted) set({ text, body, title, current });
    } catch (e) {
      if (!abort.signal.aborted) tip(message(e, ui), "error");
    } finally {
      wait(false);
    }
  }
  const stale =
    preview &&
    (preview.body !== body ||
      preview.title !== title ||
      preview.current !== current);
  return (
    <div className="summary-ai">
      <small>{ui("theModelReceivesTheTitleAndTheFirst")}</small>
      {preview && <p>{preview.text}</p>}
      {stale && <small>{ui("thePostHasChangedGenerateANewSummary")}</small>}
      <div className="agent-row">
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={generate}
        >
          <Sparkles size={15} />
          {busy
            ? ui("generating")
            : preview
              ? ui("regenerate")
              : ui("aiSummary")}
        </button>
        {(busy || preview) && (
          <button
            type="button"
            onClick={() => {
              controller.current?.abort();
              set(undefined);
            }}
          >
            {ui("cancel")}
          </button>
        )}
        {preview && (
          <button
            type="button"
            className="solid"
            disabled={busy || stale}
            onClick={() => {
              apply(preview.text);
              set(undefined);
            }}
          >
            {ui("applySummary")}
          </button>
        )}
      </div>
    </div>
  );
}

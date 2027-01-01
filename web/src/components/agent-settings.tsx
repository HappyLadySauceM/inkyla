"use client";
import { useAdminText, useSettingsText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { mcpConnection } from "@/lib/mcp-config";
import { ModelLibrary, ModelSelect, type Profile } from "./model-library";
import { ChatSettings } from "@site/chat-settings";
import { SettingSwitch } from "./ui/setting-switch";
import { useState, useRef, useEffect } from "react";
import { Sparkles, Copy, PlugZap, KeyRound, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import { useData } from "@/lib/api/desk";
import { useListPage, useAction, ask } from "./desk-data";

type Mark = { mark: (dirty: boolean) => void };
export type Config = {
  Models: Profile[];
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

  const [clear, remove] = useState(false);
  const [draft, set] = useState<Config>(),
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
      Models: undefined,
      Clear: clear,
      Ready: undefined,
      HasKey: undefined,
    };
    return payload;
  }
  async function probe(target: Target) {
    const summary = target === "summary";

    const error = !(summary ? v.SummaryModel : v.ChatModel)
      ? ui("selectModel")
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
    const status = result[target];
    return (
      <>
        {" "}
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
            if (
              locked ||
              !draft ||
              v.Version !== config.Version ||
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute("form") !==
                "models"
            )
              return;
            void run(async () => {
              await api("/admin/ai/settings", { method: "PUT", body: input() });
              set(undefined);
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
              <ModelLibrary
                config={v}
                locked={clear || v.Version !== config.Version}
                onSaved={(fresh) => {
                  report({});
                  if (draft)
                    set({
                      ...draft,
                      Version: fresh.Version,
                      Models: fresh.Models,
                    });
                }}
              />
              {v.HasKey && (
                <label>
                  <input
                    type="checkbox"
                    checked={clear}
                    onChange={(e) => {
                      remove(e.target.checked);
                      update(
                        e.target.checked ? { Summary: false, Chat: false } : {},
                      );
                    }}
                  />
                  {ui("clearKeyAndDisableAi")} · {v.URL}
                </label>
              )}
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
                <ModelSelect
                  config={v}
                  value={v.SummaryModel}
                  required={v.Summary}
                  onChange={(SummaryModel) => update({ SummaryModel })}
                />{" "}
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
          disabled={locked || v.Version !== config.Version || !draft}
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
  Version: number;
  Name: string;
  ID: string;
  Scopes: string;
  Expires: number;
  LastUsed: number;
};
type Info = {
  version: number;
  enabled: boolean;
  tokens: Grant[];
  scopes: string[];
};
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

  const admin = useAdminText();
  const [service, setService] = useState<{
    enabled: boolean;
    version: number;
  }>();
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
  const enabled = service?.enabled ?? data.enabled;
  function stage(next?: boolean) {
    setService(
      next === undefined
        ? undefined
        : { enabled: next, version: service?.version ?? info.data!.version },
    );
    mark(!!form || next !== undefined);
  }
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
    mark(!!g || service !== undefined);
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
            Version: g.Version,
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
                checked={enabled}
                aria-label={ui("remoteMcpServer")}
                onCheckedChange={(next) =>
                  stage(next === data.enabled ? undefined : next)
                }
              />
              <DeskText>{enabled ? ui("enabled") : ui("closed")}</DeskText>
            </label>
          </h2>
          {service !== undefined && (
            <div className="agent-row justify-end">
              <button type="button" onClick={() => stage()}>
                {admin("discardChanges")}
              </button>
              <button
                className="solid"
                type="button"
                onClick={() =>
                  void run(async () => {
                    await api("/admin/mcp", {
                      method: "PUT",
                      body: {
                        Enabled: service.enabled,
                        Version: service.version,
                      },
                    });
                    stage();
                  })
                }
              >
                {admin("saveSettings")}
              </button>
            </div>
          )}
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
                    Version: 0,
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
                          api(
                            "/admin/mcp/tokens/" +
                              g.ID +
                              "?version=" +
                              g.Version,
                            {
                              method: "DELETE",
                            },
                          ),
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
  if (
    !data?.Summary ||
    !data.Ready ||
    (!data.HasKey && !data.Models?.some((m) => m.ID === data.SummaryModel))
  )
    return null;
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

"use client";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { mcpConnection } from "@/lib/mcp-config";
import { ChatSettings } from "@site/chat-settings";
import { SettingSwitch } from "./ui/setting-switch";
import { useState, useRef, useEffect } from "react";
import { Sparkles, Copy, PlugZap, KeyRound, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import { useData, useAction, ask } from "./desk-data";

type Mark = { mark: (dirty: boolean) => void };
export type Config = {
  Version: number;
  URL: string;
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
  const data = useData<Config>("/admin/ai/settings", page === "ai");
  if (page === "mcp") return <Access mark={mark} />;
  return data.data ? (
    <Models config={data.data} mark={mark} />
  ) : (
    <p role="status">{data.error ? message(data.error) : "正在加载…"}</p>
  );
}
function Models({ config, mark }: Mark & { config: Config }) {
  const [draft, set] = useState<Config>(),
    [key, secret] = useState(""),
    [clear, remove] = useState(false),
    [testing, test] = useState(false);
  const { busy, run } = useAction();
  const client = useQueryClient();
  const v = draft ?? config;
  const update = (change: Partial<Config>) => {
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
  async function probe() {
    test(true);
    try {
      const ms = await api<number>("/admin/ai/test", {
        method: "POST",
        body: input(),
      });
      tip("连接成功 · " + ms + " ms");
      void client.invalidateQueries({ queryKey: ["/admin/ai/usage"] });
    } catch (e) {
      tip(message(e), "error");
    } finally {
      test(false);
    }
  }
  const locked = busy || testing;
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
                <DeskText>模型服务</DeskText>
              </h2>
              {!v.Ready && (
                <p role="alert">
                  模型密钥加密不可用，请检查数据目录权限或
                  KNOWLEDGE_CORE_AI_ENCRYPTION_KEY 格式，修复后重启 API。
                </p>
              )}
              <label>
                <DeskText>OpenAI 兼容接口</DeskText>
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
                HTTP 会明文传输密钥和请求内容。请仅连接可信服务，建议使用
                HTTPS。
              </small>
              <label>
                <DeskText>API Key</DeskText>
                <input
                  type="password"
                  autoComplete="new-password"
                  disabled={clear}
                  placeholder={
                    v.HasKey ? "已加密保存，留空保持不变" : "输入服务商密钥"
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
                  <DeskText>清除密钥并关闭 AI 功能</DeskText>
                </label>
              )}
              {v.URL !== config.URL && v.HasKey && (
                <small>更换接口地址时需要重新输入密钥。</small>
              )}
              <div className="agent-row">
                <button
                  type="button"
                  disabled={clear || !v.Ready}
                  onClick={probe}
                >
                  <DeskText>{testing ? "测试中…" : "测试连接"}</DeskText>
                </button>
              </div>
            </section>
            <section className="panel">
              <h2>
                <Sparkles />
                <DeskText>文章摘要</DeskText>
                <span className="ml-auto">
                  <SettingSwitch
                    aria-label="开启文章摘要"
                    checked={v.Summary}
                    disabled={clear || !v.Ready}
                    onCheckedChange={(Summary) => update({ Summary })}
                  />
                </span>
              </h2>
              <label>
                <DeskText>摘要模型</DeskText>
                <input
                  placeholder="填写模型 ID"
                  value={v.SummaryModel}
                  required={v.Summary}
                  onChange={(e) => update({ SummaryModel: e.target.value })}
                />
              </label>
              <label>
                <DeskText>摘要提示词</DeskText>
                <textarea
                  rows={3}
                  placeholder="默认生成 100～200 字中文摘要"
                  value={v.Prompt}
                  onChange={(e) => update({ Prompt: e.target.value })}
                />
              </label>
            </section>
            <ChatSettings value={v} clear={clear} update={update} />
          </fieldset>
        </form>
      </div>
      <footer>
        {v.Version !== config.Version ? "设置已变更，请重新打开" : null}
        <button
          className="solid"
          form="models"
          disabled={locked || v.Version !== config.Version || !draft}
        >
          <DeskText>保存 AI 设置</DeskText>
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
const when = (n: number) =>
  n ? new Date(n * 1000).toLocaleString() : "从未使用";
function Access({ mark }: Mark) {
  const info = useData<Info>("/admin/mcp/tokens");
  const { run, busy } = useAction();
  const [form, edit] = useState<Grant>(),
    [token, show] = useState("");
  const previousExpiry = useRef<number | undefined>(undefined);
  const data = info.data;
  if (!data)
    return (
      <p role="status">{info.error ? message(info.error) : "正在加载…"}</p>
    );
  const { url, config } = mcpConnection(window.location.origin);
  function copy(text: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => tip("已复制"))
      .catch(() => tip("请手动复制", "error"));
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
            <DeskText>远程 MCP 服务</DeskText>
            <label className="ml-auto">
              <SettingSwitch
                checked={data.enabled}
                aria-label="远程 MCP 服务"
                onCheckedChange={(Enabled) => {
                  void run(() =>
                    api("/admin/mcp", { method: "PUT", body: { Enabled } }),
                  );
                }}
              />
              <DeskText>{data.enabled ? "已开启" : "已关闭"}</DeskText>
            </label>
          </h2>
          <div className="agent-row">
            <code title={url}>{url}</code>
            <button
              title="复制地址"
              aria-label="复制地址"
              onClick={() => copy(url)}
            >
              <Copy size={15} />
            </button>
          </div>
          <details>
            <summary>Codex 接入配置</summary>
            <pre>{config}</pre>
            <button onClick={() => copy(config)}>
              <DeskText>复制配置</DeskText>
            </button>
            <p>将令牌写入客户端环境变量，重启客户端后生效。</p>
          </details>
        </section>
        {token && (
          <section className="panel">
            <h2>
              <KeyRound />
              请立即保存令牌
            </h2>
            <p>原文仅显示一次，关闭后无法再次查看。</p>
            <code>{token}</code>
            <div className="agent-row">
              <button className="solid" onClick={() => copy(token)}>
                复制令牌
              </button>
              <button onClick={() => show("")}>已保存，隐藏</button>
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
              {form.ID ? "编辑授权" : "新建令牌"}
            </h2>
            <label>
              <DeskText>令牌名称</DeskText>
              <input
                required
                maxLength={40}
                placeholder="例如 Codex 工作站"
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
                <DeskText>无期限</DeskText>
              </label>
              {form.Expires === noExpiry ? (
                <small>不会自动到期，可随时撤销或重新生成。</small>
              ) : (
                <label>
                  <DeskText>到期时间（UTC）</DeskText>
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
                ["只读", "read"],
                ["内容编辑", "read,write,media,summary"],
                ["内容管理", data.scopes.join(",")],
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
                    <DeskText>{labels[k]}</DeskText>
                  </label>
                );
              })}
            </div>
            <div className="agent-row">
              <button type="button" onClick={() => change()}>
                取消
              </button>
              <button className="solid" disabled={!form.Scopes}>
                {form.ID ? "保存授权" : "生成令牌"}
              </button>
            </div>
          </form>
        ) : (
          <section className="panel">
            <h2>
              <KeyRound />
              <DeskText>访问令牌</DeskText>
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
                <DeskText>新建令牌</DeskText>
              </button>
            </h2>
            {!data.tokens.length && <p>暂无令牌。建议为每个客户端单独授权。</p>}
            {data.tokens.map((g) => (
              <div className="agent-item" key={g.ID}>
                <strong>
                  <DeskText>{g.Name}</DeskText>
                </strong>{" "}
                <small>密钥 ID · {g.ID}</small>
                <p>
                  <DeskText>
                    {g.Scopes.split(",")
                      .map((k) => labels[k])
                      .join(" · ")}
                  </DeskText>
                </p>
                <small>
                  <DeskText>
                    {g.Expires === noExpiry
                      ? "无期限"
                      : "到期 " + when(g.Expires)}{" "}
                    · 最近使用 {when(g.LastUsed)}
                  </DeskText>
                </small>
                <div className="agent-row">
                  <button disabled={!!token} onClick={() => change(g)}>
                    <DeskText>编辑</DeskText>
                  </button>
                  <button
                    disabled={!!token}
                    onClick={async () => {
                      if (await ask("重新生成后原令牌立即失效，确定继续？"))
                        save(g, true);
                    }}
                  >
                    <DeskText>重新生成</DeskText>
                  </button>
                  <button
                    className="text-destructive"
                    onClick={async () => {
                      if (await ask("确定撤销这个访问令牌？"))
                        void run(() =>
                          api("/admin/mcp/tokens/" + g.ID, {
                            method: "DELETE",
                          }),
                        );
                    }}
                  >
                    <DeskText>撤销</DeskText>
                  </button>
                </div>
              </div>
            ))}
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
      if (!abort.signal.aborted) tip(message(e), "error");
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
      <small>生成时将标题和正文前 32000 字发送给模型服务。</small>
      {preview && <p>{preview.text}</p>}
      {stale && <small>文章内容已变化，请重新生成。</small>}
      <div className="agent-row">
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={generate}
        >
          <Sparkles size={15} />
          {busy ? "生成中…" : preview ? "重新生成" : "AI 生成摘要"}
        </button>
        {(busy || preview) && (
          <button
            type="button"
            onClick={() => {
              controller.current?.abort();
              set(undefined);
            }}
          >
            取消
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
            应用摘要
          </button>
        )}
      </div>
    </div>
  );
}

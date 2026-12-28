"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Article, PageData } from "@/lib/api/types";
import { localeNames, locales, type Locale } from "@/lib/i18n/locale";
import { localPath, type Languages } from "@/lib/i18n/reading";
import { TranslationControls, TranslationSuggestion } from "@site/translation";
import { FeatureHint } from "./feature-hint";
import { LoadingRows, useAction, useData } from "./desk-data";
import { Markdown } from "./page-renderers";
import { Button } from "./ui/button";

type Text = {
  title: string;
  summary: string;
  body: string;
  seo_title: string;
  seo_description: string;
};
type Translation = Text & {
  revision: number;
  published_revision: number;
  version: number;
  source_revision: number;
  first_published_at?: string;
};
const kinds = {
  article: "文章",
  page: "页面",
  site: "站点资料",
  navigation: "导航",
  categories: "分类",
  tags: "标签",
};
type Label = {
  kind: Exclude<keyof typeof kinds, "article" | "page">;
  id: string;
  title: string;
  revision: number;
  source_locale: Locale;
};
function displayField(id: string) {
  const labels: Record<string, string> = {
    title: "标题",
    description: "说明",
    nickname: "昵称",
    bio: "简介",
    slogan: "标语",
    subtitle: "副标题",
    announcement: "公告",
    copyright: "版权",
    seo_title: "SEO 标题",
    seo_description: "SEO 描述",
    markdown: "Markdown",
    alt: "图片说明",
    button: "按钮",
    link: "链接",
  };
  return id.startsWith("sidebar-")
    ? "侧栏 · " + labels[id.split("-")[1]]
    : (labels[id] ?? id);
}
type Original = ((Article | PageData) & { kind: "article" | "page" }) | Label;
const isLabel = (v: Original): v is Label =>
  v.kind !== "article" && v.kind !== "page";
type Mark = (dirty: boolean) => void;
const settingsPath = "/admin/languages";

export function LanguageSettings({ mark }: { mark: Mark }) {
  const client = useQueryClient();
  const { busy, run } = useAction(false);
  const saved = useData<Languages>(settingsPath);
  const [draft, setDraft] = useState<Languages>();
  const [editing, setEditing] = useState(false);
  const settings = draft ?? saved.data;
  if (saved.error) return <p role="alert">暂时无法读取站点语言。</p>;
  if (!settings) return <LoadingRows label="读取站点语言" />;
  function change(update: Partial<Languages>) {
    setDraft({ ...settings!, ...update });
    mark(true);
  }
  const { primary, enabled, missing } = settings;
  return (
    <div className="grid gap-5">
      <section className="panel grid gap-4 p-5">
        <div>
          <h3 className="font-semibold">阅读语言</h3>
          <p className="text-sm text-muted-foreground">
            首次访问时匹配浏览器语言。关闭语言后保留译文和历史记录。
          </p>
        </div>
        <fieldset disabled={editing || busy} className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {locales.map((code) => (
              <label className="flex items-center gap-2" key={code}>
                <input
                  type="checkbox"
                  checked={enabled.includes(code)}
                  disabled={code === primary}
                  onChange={(e) =>
                    change({
                      enabled: e.target.checked
                        ? [...enabled, code]
                        : enabled.filter((c) => c !== code),
                    })
                  }
                />
                <span lang={code}>{localeNames[code]}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            <label>
              默认语言{" "}
              <select
                value={primary}
                onChange={(e) => change({ primary: e.target.value as Locale })}
              >
                {enabled.map((c) => (
                  <option key={c} value={c}>
                    {localeNames[c]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              缺少译文时{" "}
              <select
                value={missing}
                onChange={(e) =>
                  change({ missing: e.target.value as Languages["missing"] })
                }
              >
                <option value="prefer">列表优先译文，详情显示原文</option>
                <option value="include">列表和详情都补入原文</option>
                <option value="separate">只显示当前语言</option>
              </select>
            </label>
          </div>
          <div className="flex gap-3">
            <Button
              disabled={!draft}
              onClick={() =>
                run(async () => {
                  const updated = await api<Languages>(settingsPath, {
                    method: "PUT",
                    body: settings,
                  });
                  client.setQueryData([settingsPath], updated);
                  setDraft(undefined);
                  mark(false);
                })
              }
            >
              保存语言设置
            </Button>
            {draft && (
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(undefined);
                  mark(false);
                }}
              >
                取消修改
              </Button>
            )}
          </div>
        </fieldset>
        {enabled.length < 2 && <FeatureHint feature="ai.translate" />}
      </section>
      {!draft && enabled.length > 1 && (
        <Translations
          key={settings.version}
          enabled={enabled}
          dirty={editing}
          mark={(dirty) => {
            setEditing(dirty);
            mark(dirty);
          }}
        />
      )}
    </div>
  );
}

function Translations({
  enabled,
  dirty,
  mark,
}: {
  enabled: Locale[];
  dirty: boolean;
  mark: Mark;
}) {
  const [offset, setOffset] = useState(0);
  const articles = useData<Article[]>(
    "/blog/articles?directory=1&offset=" + offset,
  );
  const pages = useData<PageData[]>("/blog/pages");
  const [id, setID] = useState("");
  const [selected, setLocale] = useState<Locale>();
  const labels = useData<Label[]>("/admin/translation-labels");
  const items: Original[] = [
    ...(articles.data ?? []).map((a) => ({ ...a, kind: "article" as const })),
    ...(pages.data ?? [])
      .filter((p) => ["markdown", "html"].includes(p.format))
      .map((p) => ({ ...p, kind: "page" as const })),
    ...(labels.data ?? []),
  ];
  const source = items.find((v) => v.kind + v.id === id);
  const targets = enabled.filter((c) => c !== source?.source_locale);
  const locale = selected && targets.includes(selected) ? selected : targets[0];
  return (
    <section className="panel grid min-w-0 gap-4 p-5">
      <h3 className="font-semibold">手动翻译</h3>
      <p className="text-sm text-muted-foreground">
        选择已发布的文章、页面、站点资料、导航或已公开使用的分类标签。每种语言独立保存草稿，撤回原文时所有译文一起撤回。
      </p>
      {articles.error || pages.error || labels.error ? (
        <p role="alert">读取公开目录失败。</p>
      ) : null}
      <fieldset className="flex min-w-0 flex-wrap gap-3" disabled={dirty}>
        <label className="min-w-0">
          原文{" "}
          <select
            className="max-w-full"
            value={id}
            onChange={(e) => setID(e.target.value)}
          >
            <option value="">选择已发布内容</option>
            {items.map((v) => (
              <option key={v.kind + v.id} value={v.kind + v.id}>
                {kinds[v.kind]}
                {v.kind === "site" ? " · " + displayField(v.id) : ""} ·{" "}
                {v.title}
              </option>
            ))}
          </select>
        </label>
        {source && (
          <label>
            译文语言{" "}
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
            >
              {targets.map((c) => (
                <option key={c} value={c}>
                  {localeNames[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        {offset > 0 && (
          <button
            onClick={() => {
              setID("");
              setOffset(offset - 1000);
            }}
          >
            上一页
          </button>
        )}
        {articles.data?.length === 1000 && (
          <button
            onClick={() => {
              setID("");
              setOffset(offset + 1000);
            }}
          >
            下一页
          </button>
        )}
      </fieldset>
      <TranslationControls
        items={items}
        selected={source}
        locale={locale}
        enabled={enabled}
        dirty={dirty}
      />
      {source && locale && (
        <TranslationEditor
          key={source.kind + source.id + locale}
          source={source}
          locale={locale}
          mark={mark}
        />
      )}
    </section>
  );
}

function TranslationEditor({
  source,
  locale,
  mark,
}: {
  source: Original;
  locale: Locale;
  mark: Mark;
}) {
  const path =
    "/admin/translations/" + source.kind + "/" + source.id + "/" + locale;
  const client = useQueryClient();
  const saved = useData<Translation>(path);
  const [draft, setDraft] = useState<Translation>();
  const [history, setHistory] = useState(0);
  const { busy, run } = useAction(false);
  const label = isLabel(source);
  const slug = label ? "" : encodeURIComponent(source.slug);
  const url = (source.kind === "article" ? "/posts/" : "/pages/") + slug;
  const endpoint =
    "/blog/" + (source.kind === "article" ? "articles" : "pages") + "/" + slug;
  const original = useQuery({
    queryKey: [endpoint],
    queryFn: ({ signal }) => api<Article | PageData>(endpoint, { signal }),
    enabled: !label,
  });
  const v = draft ?? saved.data;
  const raw = label ? source : original.data;
  if (saved.error || (!label && original.error))
    return <p role="alert">读取失败，请刷新并确认原文仍在公开。</p>;
  if (!v || !raw) return <LoadingRows label="正在读取译文" />;
  const revision = raw.revision;
  const changed = v.source_revision !== revision;
  const write = (action: string) =>
    run(async () => {
      const body = {
        action,
        expected_version: v.version,
        expected_revision: v.revision,
        source_revision: revision,
        title: v.title,
        summary: v.summary,
        body: v.body,
        seo_title: v.seo_title,
        seo_description: v.seo_description,
      };
      const result = await api<Translation>(path, { method: "PUT", body });
      client.setQueryData([path], result);
      setDraft(undefined);
      mark(false);
    });
  const fields = {
    title: "译文标题",
    summary: "摘要",
    body: "译文正文",
    seo_title: "SEO 标题",
    seo_description: "SEO 描述",
  };
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <span>
          {source.source_locale && localeNames[source.source_locale]} · 原文第{" "}
          {revision} 版
        </span>
        <span>{v.revision ? "译文第 " + v.revision + " 版" : "待翻译"}</span>
        <span>
          {v.published_revision
            ? "第 " + v.published_revision + " 版已发布"
            : v.first_published_at
              ? "已撤回"
              : "未发布"}
        </span>
        {!label && v.published_revision > 0 && (
          <a
            target="_blank"
            rel="noreferrer"
            href={localPath(locale, slug === "_links" ? "/links" : url)}
          >
            查看公开译文 ↗
          </a>
        )}
      </div>
      {changed && (
        <p role="status">
          原文已有更新。请核对差异后保存新版，当前公开译文保持不变。
        </p>
      )}
      {changed && !draft && (
        <TranslationSuggestion
          kind={source.kind}
          id={source.id}
          locale={locale}
          version={v.version}
          revision={revision}
          apply={(value) => {
            setDraft({ ...v, ...value });
            mark(true);
          }}
        />
      )}
      {draft && saved.data?.version !== draft.version && (
        <p role="alert">
          其他窗口已更新译文。当前输入已保留，请复制后重新加载。
        </p>
      )}
      <details>
        <summary>对照原文</summary>
        <h4>{raw.title}</h4>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap">
          {"source" in raw ? raw.source : "body" in raw ? raw.body : null}
        </pre>
      </details>
      {(Object.keys(fields) as (keyof Text)[])
        .filter((key) =>
          label
            ? key === "title"
            : source.kind === "article" || key !== "summary",
        )
        .map((key) => (
          <label key={key} className="grid min-w-0 gap-1 text-sm">
            {label ? "译文内容" : fields[key]}
            <textarea
              lang={locale}
              className="w-full rounded-md border p-2"
              rows={key === "body" ? 10 : label ? 3 : 1}
              value={v[key] ?? ""}
              onChange={(e) => {
                setDraft({ ...v, [key]: e.target.value });
                mark(true);
              }}
            />
          </label>
        ))}
      <details>
        <summary>预览译文</summary>
        <h4>{v.title}</h4>
        {"format" in raw && raw.format === "html" ? (
          <iframe title="HTML 预览" sandbox="" srcDoc={v.body} />
        ) : (
          <Markdown source={v.body} publicOnly />
        )}
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={(!draft && !changed) || !v.title.trim()}
          onClick={() => write("save")}
        >
          保存译文草稿
        </Button>
        {draft && (
          <Button
            variant="outline"
            onClick={() => {
              setDraft(undefined);
              mark(false);
            }}
          >
            放弃修改
          </Button>
        )}
        <Button
          disabled={!!draft || changed || v.published_revision === v.revision}
          onClick={() => write("publish")}
        >
          发布译文
        </Button>
        {v.published_revision > 0 && (
          <Button
            disabled={!!draft}
            variant="outline"
            onClick={() => write("unpublish")}
          >
            撤回译文
          </Button>
        )}
      </div>
      {v.revision > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <label>
            历史修订{" "}
            <input
              type="number"
              min={1}
              max={v.revision - 1}
              value={history || ""}
              onChange={(e) => setHistory(Number(e.target.value))}
            />
          </label>
          <Button
            variant="outline"
            disabled={!!draft || history < 1 || history >= v.revision}
            onClick={async () => {
              try {
                const old = await api<Translation>(
                  path + "?revision=" + history,
                );
                setDraft({
                  ...v,
                  title: old.title,
                  summary: old.summary,
                  body: old.body,
                  seo_title: old.seo_title,
                  seo_description: old.seo_description,
                });
                mark(true);
              } catch {
                await saved.refetch();
              }
            }}
          >
            载入历史版本
          </Button>
        </div>
      )}
    </fieldset>
  );
}

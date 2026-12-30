"use client";

import { translation as messagesCatalog } from "@/lib/i18n/catalogs";
import { useAdminLocale } from "@/lib/i18n/admin";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Article, PageData } from "@/lib/api/types";
import { localeNames, locales, type Locale } from "@/lib/i18n/locale";
import { localPath, type Languages } from "@/lib/i18n/reading";
import { TranslationControls, TranslationSuggestion } from "@site/translation";
import { FeatureHint } from "./feature-hint";
import { LoadingRows, useAction, useData } from "./desk-data";
import { SafeLink } from "./providers";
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
type Kind = "article" | "page" | "site" | "navigation" | "categories" | "tags";
type Label = {
  kind: Exclude<Kind, "article" | "page">;
  id: string;
  title: string;
  revision: number;
  source_locale: Locale;
};
function displayField(
  id: string,
  t: ReturnType<typeof messagesCatalog.useText>,
) {
  const labels: Record<string, string> = {
    title: t("title"),
    description: t("description"),
    nickname: t("nickname"),
    bio: t("bio"),
    slogan: t("slogan"),
    subtitle: t("subtitle"),
    announcement: t("announcement"),
    copyright: t("copyright"),
    seo_title: t("seo_title"),
    seo_description: t("seo_description"),
    markdown: "Markdown",
    alt: t("alt"),
    button: t("button"),
    link: t("link"),
  };
  return id.startsWith("sidebar-")
    ? t("sidebar") + " · " + (labels[id.split("-")[1]] ?? id)
    : (labels[id] ?? id);
}
type Original = ((Article | PageData) & { kind: "article" | "page" }) | Label;
const isLabel = (v: Original): v is Label =>
  v.kind !== "article" && v.kind !== "page";
type Mark = (dirty: boolean) => void;
const settingsPath = "/admin/languages";

export function LanguageSettings({ mark }: { mark: Mark }) {
  const t = messagesCatalog.useText(useAdminLocale());
  const client = useQueryClient();
  const { busy, run } = useAction(false);
  const saved = useData<Languages>(settingsPath);
  const [draft, setDraft] = useState<Languages>();
  const [editing, setEditing] = useState(false);
  const settings = draft ?? saved.data;
  if (saved.error) return <p role="alert">{t("error")}</p>;
  if (!settings) return <LoadingRows label={t("loading")} />;
  function change(update: Partial<Languages>) {
    setDraft({ ...settings!, ...update });
    mark(true);
  }
  const { primary, enabled, missing } = settings;
  return (
    <div className="grid gap-5">
      <section className="panel grid gap-4 p-5">
        <div>
          <h3 className="font-semibold">{t("reading")}</h3>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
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
              {t("primary")}{" "}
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
              {t("missing")}{" "}
              <select
                value={missing}
                onChange={(e) =>
                  change({ missing: e.target.value as Languages["missing"] })
                }
              >
                <option value="prefer">{t("prefer")}</option>
                <option value="include">{t("include")}</option>
                <option value="separate">{t("separate")}</option>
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
              {t("save")}
            </Button>
            {draft && (
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(undefined);
                  mark(false);
                }}
              >
                {t("cancel")}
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
  const t = messagesCatalog.useText(useAdminLocale());
  const pages = useData<PageData[]>("/blog/pages");
  const [id, setID] = useState("");
  const [selected, setLocale] = useState<Locale>();
  const labels = useData<Label[]>("/admin/translation-labels");
  const items: Original[] = [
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
      <h3 className="font-semibold">{t("manual")}</h3>
      <p className="text-sm text-muted-foreground">{t("guide")}</p>
      {pages.error || labels.error ? (
        <p role="alert">{t("listError")}</p>
      ) : null}
      <fieldset className="flex min-w-0 flex-wrap gap-3" disabled={dirty}>
        <label className="min-w-0">
          {t("source")}{" "}
          <select
            className="max-w-full"
            value={id}
            onChange={(e) => setID(e.target.value)}
          >
            <option value="">{t("select")}</option>
            {items.map((v) => (
              <option key={v.kind + v.id} value={v.kind + v.id}>
                {t(v.kind)}
                {v.kind === "site" ? " · " + displayField(v.id, t) : ""} ·{" "}
                {v.title}
              </option>
            ))}
          </select>
        </label>
        {source && (
          <label>
            {t("target")}{" "}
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

export function ManualArticleTranslation({
  article,
  dirty,
  mark,
}: {
  article: Article;
  dirty: boolean;
  mark: Mark;
}) {
  const t = messagesCatalog.useText(useAdminLocale());
  const settings = useData<Languages>(settingsPath);
  const [opened, setOpened] = useState(false);
  const [selected, setLocale] = useState<Locale>();
  const targets =
    settings.data?.enabled.filter((code) => code !== article.source_locale) ??
    [];
  const locale = selected && targets.includes(selected) ? selected : targets[0];
  if (settings.error) return <p role="alert">{t("error")}</p>;
  if (!locale) return null;
  return (
    <details
      className="min-w-0"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="cursor-pointer">{t("manual")}</summary>
      <div className="grid gap-3 pt-3">
        <label>
          {t("target")}{" "}
          <select
            disabled={dirty}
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
        {opened && (
          <TranslationEditor
            key={locale}
            source={{
              ...article,
              kind: "article",
              revision: article.published_revision,
            }}
            locale={locale}
            mark={mark}
          />
        )}
      </div>
    </details>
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
  const t = messagesCatalog.useText(useAdminLocale());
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
    return <p role="alert">{t("readError")}</p>;
  if (!v || !raw) return <LoadingRows label={t("read")} />;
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
    title: t("translatedTitle"),
    summary: t("summary"),
    body: t("body"),
    seo_title: t("seo_title"),
    seo_description: t("seo_description"),
  };
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <span>
          {source.source_locale && localeNames[source.source_locale]} ·{" "}
          {t("originalVersion", { n: revision })}
        </span>
        <span>
          {v.revision
            ? t("translatedVersion", { n: v.revision })
            : t("waiting")}
        </span>
        <span>
          {v.published_revision
            ? t("live", { n: v.published_revision })
            : v.first_published_at
              ? t("withdrawn")
              : t("unpublished")}
        </span>
        {!label && v.published_revision > 0 && (
          <SafeLink
            href={localPath(locale, slug === "_links" ? "/links" : url)}
          >
            {t("view")} ↗
          </SafeLink>
        )}
      </div>
      {changed && <p role="status">{t("changed")}</p>}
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
        <p role="alert">{t("stale")}</p>
      )}
      <details>
        <summary>{t("compare")}</summary>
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
            {label ? t("text") : fields[key]}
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
        <summary>{t("preview")}</summary>
        <h4>{v.title}</h4>
        {"format" in raw && raw.format === "html" ? (
          <iframe title={t("html")} sandbox="" srcDoc={v.body} />
        ) : (
          <Markdown source={v.body} publicOnly />
        )}
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={(!draft && !changed) || !v.title.trim()}
          onClick={() => write("save")}
        >
          {t("draft")}
        </Button>
        {draft && (
          <Button
            variant="outline"
            onClick={() => {
              setDraft(undefined);
              mark(false);
            }}
          >
            {t("discard")}
          </Button>
        )}
        <Button
          disabled={!!draft || changed || v.published_revision === v.revision}
          onClick={() => write("publish")}
        >
          {t("publish")}
        </Button>
        {v.published_revision > 0 && (
          <Button
            disabled={!!draft}
            variant="outline"
            onClick={() => write("unpublish")}
          >
            {t("unpublish")}
          </Button>
        )}
      </div>
      {v.revision > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <label>
            {t("history")}{" "}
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
            {t("load")}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

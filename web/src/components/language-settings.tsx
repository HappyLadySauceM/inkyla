"use client";

import { translation as messagesCatalog } from "@/lib/i18n/catalogs";
import { useAdminLocale } from "@/lib/i18n/admin";
import { useAdminText } from "@/lib/i18n/controls";
import {
  FileText,
  Inbox,
  Minus,
  Globe,
  Languages as LanguageIcon,
} from "lucide-react";
import { TranslationSheet, TranslationRow } from "./translation-sheet";
import { useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Article, PageData } from "@/lib/api/types";
import { localeNames, locales, type Locale } from "@/lib/i18n/locale";
import { localPath, type Languages } from "@/lib/i18n/reading";
import { TranslationControls, TranslationSuggestion } from "@site/translation";
import { PostTranslation } from "./post-translation";
import { FeatureHint } from "./feature-hint";
import { useData } from "@/lib/api/desk";
import { LoadingRows, useAction } from "./desk-data";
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
  const [policyDirty, setPolicyDirty] = useState(false);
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
        <TranslationRow
          title={t("manage")}
          value={enabled.map((l) => localeNames[l]).join(" · ")}
          icon={<LanguageIcon size={18} />}
          open={() => setEditing(true)}
        />
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-muted-foreground">
          <span>
            {t("primary")} · {localeNames[primary]}
          </span>
          <span>
            {t("missing")} · {t(missing)}
          </span>
        </div>
        {editing && (
          <TranslationSheet
            title={t("reading")}
            description={t("intro")}
            close={() => {
              setDraft(undefined);
              mark(policyDirty);
              setEditing(false);
            }}
            dirty={!!draft}
            busy={busy}
            footer={
              <div className="flex gap-3">
                <Button
                  type="button"
                  disabled={!draft || busy}
                  onClick={() =>
                    run(async () => {
                      const updated = await api<Languages>(settingsPath, {
                        method: "PUT",
                        body: settings,
                      });
                      client.setQueryData([settingsPath], updated);
                      setDraft(undefined);
                      mark(policyDirty);
                      setEditing(false);
                    })
                  }
                >
                  {t("save")}
                </Button>
                {draft && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setDraft(undefined);
                      mark(policyDirty);
                      setEditing(false);
                    }}
                  >
                    {t("cancel")}
                  </Button>
                )}
              </div>
            }
          >
            {" "}
            <fieldset disabled={busy} className="grid gap-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                    onChange={(e) =>
                      change({ primary: e.target.value as Locale })
                    }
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
                      change({
                        missing: e.target.value as Languages["missing"],
                      })
                    }
                  >
                    <option value="prefer">{t("prefer")}</option>
                    <option value="include">{t("include")}</option>
                    <option value="separate">{t("separate")}</option>
                  </select>
                </label>
              </div>
            </fieldset>
          </TranslationSheet>
        )}
      </section>
      {saved.data && (saved.data.enabled.length > 1 || policyDirty) ? (
        <PolicyPanel
          mark={(dirty) => {
            setPolicyDirty(dirty);
            mark(dirty || !!draft);
          }}
          enabled={saved.data.enabled}
          primary={saved.data.primary}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("noLanguages")}</p>
          <FeatureHint feature="ai.translate" />
        </>
      )}
    </div>
  );
}

function PolicyPanel({
  mark,
  enabled,
  primary,
}: Pick<Languages, "enabled" | "primary"> & { mark: Mark }) {
  const pages = useData<PageData[]>("/blog/pages");
  const labels = useData<Label[]>("/admin/translation-labels");
  return (
    <TranslationControls
      enabled={enabled}
      primary={primary}
      mark={mark}
      dirty={false}
      items={[
        ...(pages.data ?? []).map((v) => ({ ...v, kind: "page" as const })),
        ...(labels.data ?? []),
      ]}
    />
  );
}

type Filter = {
  kind?: Kind | "sidebar" | "footer";
  id?: string;
  article?: Article;
  compact?: boolean;
};
export function ContentTranslation(props: Filter) {
  const t = messagesCatalog.useText(useAdminLocale());
  const [open, set] = useState(false);
  const [dirty, mark] = useState(false);
  const settings = useData<Languages>(settingsPath);
  if (!settings.data || settings.data.enabled.length < 2)
    return props.article ? (
      <PostTranslation posts={[props.article]} disabled={settings.isPending} />
    ) : null;
  const title = props.article
    ? t("article") + " · " + t("translate")
    : props.kind
      ? t("translate") +
        " · " +
        t(props.kind === "footer" ? "navigation" : props.kind)
      : t("content");
  return (
    <>
      {props.kind || props.article ? (
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm text-primary"
          title={title}
          aria-label={title}
          onClick={() => set(true)}
        >
          <Globe size={16} />
          {!props.compact && title}
        </button>
      ) : (
        <TranslationRow
          title={title}
          icon={<Globe size={18} />}
          open={() => set(true)}
        />
      )}
      {open && (
        <TranslationSheet
          reader={!!props.article}
          title={title}
          description={
            props.article?.title ?? (!props.kind ? t("guide") : undefined)
          }
          dirty={dirty}
          close={() => {
            mark(false);
            set(false);
          }}
        >
          <Translations
            {...props}
            enabled={settings.data.enabled}
            dirty={dirty}
            mark={mark}
          />
        </TranslationSheet>
      )}
    </>
  );
}
function Translations({
  enabled,
  dirty,
  mark,
  kind,
  id: fixed,
  article,
}: Filter & { enabled: Locale[]; dirty: boolean; mark: Mark }) {
  const t = messagesCatalog.useText(useAdminLocale());
  const pages = useData<PageData[]>("/blog/pages", !article);
  const [id, setID] = useState("");
  const [selected, setLocale] = useState<Locale>();
  const labels = useData<Label[]>("/admin/translation-labels", !article);
  const sources: Original[] = article
    ? [{ ...article, kind: "article", revision: article.published_revision! }]
    : [
        ...(pages.data ?? [])
          .filter((p) => ["markdown", "html"].includes(p.format))
          .map((p) => ({ ...p, kind: "page" as const })),
        ...(labels.data ?? []),
      ];
  const items = sources.filter(
    (v) =>
      !kind ||
      ((kind === "sidebar"
        ? v.kind === "site" && v.id.startsWith("sidebar-")
        : kind === "footer"
          ? v.kind === "navigation" || v.id === "copyright"
          : kind === v.kind &&
            !(kind === "site" && v.id.startsWith("sidebar-"))) &&
        (!fixed || fixed === v.id)),
  );
  const source =
    article || fixed ? items[0] : items.find((v) => v.kind + v.id === id);
  const targets = enabled.filter((c) => c !== source?.source_locale);
  const locale = selected && targets.includes(selected) ? selected : targets[0];
  const [watch, refresh] = useState(0);
  const versions = useQueries({
    queries: article
      ? targets.map((code) => {
          const path = "/admin/translations/article/" + article.id + "/" + code;
          return {
            queryKey: [path],
            queryFn: ({ signal }: { signal: AbortSignal }) =>
              api<Translation>(path, { signal }),
            staleTime: 0,
            refetchInterval: () => (watch > Date.now() ? 3000 : false),
          };
        })
      : [],
  });
  const missing = targets.filter((_, i) => versions[i]?.data?.revision === 0);
  return (
    <section className="grid min-w-0 gap-4">
      {!article && source && <strong>{source.title}</strong>}
      {!article && !pages.isPending && !labels.isPending && !items.length && (
        <p>{t("unpublished")}</p>
      )}
      {pages.error || labels.error ? (
        <p role="alert">{t("listError")}</p>
      ) : null}
      <div className={article ? "translation-toolbar" : undefined}>
        <fieldset
          className={
            article ? "translation-tabs" : "flex min-w-0 flex-wrap gap-3"
          }
          disabled={dirty}
        >
          {!article && !fixed && (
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
                    {v.kind === "site"
                      ? " · " + displayField(v.id, t)
                      : ""} · {v.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {article &&
            targets.map((c, i) => {
              const { data: v, error } = versions[i];
              const status = error
                ? t("readError")
                : !v
                  ? t("read")
                  : !v.revision
                    ? t("waiting")
                    : v.source_revision !== article.published_revision
                      ? t("originalVersion", { n: v.source_revision })
                      : v.published_revision
                        ? t("live", { n: v.published_revision })
                        : t("unpublished");
              return (
                <button
                  type="button"
                  aria-pressed={locale === c}
                  key={c}
                  onClick={() => setLocale(c)}
                >
                  <span>{localeNames[c]}</span>
                  <span className="text-xs text-muted-foreground">
                    {status}
                  </span>
                </button>
              );
            })}
          {!article && source && (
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
        {article ? (
          <div className="flex flex-wrap gap-3">
            <PostTranslation
              posts={[article]}
              detail
              disabled={dirty || versions.some((v) => v.isPending || v.isError)}
              done={() => refresh(Date.now() + 120000)}
              only={
                missing.length && missing.length < targets.length
                  ? missing
                  : undefined
              }
            />
          </div>
        ) : (
          <TranslationControls
            context
            items={items}
            selected={source}
            locale={locale}
            enabled={enabled}
            dirty={dirty}
          />
        )}
      </div>
      {article && locale ? (
        <ArticleReader
          article={article}
          locale={locale}
          value={versions[targets.indexOf(locale)]?.data}
          failed={!!versions[targets.indexOf(locale)]?.error}
        />
      ) : (
        source &&
        locale && (
          <TranslationEditor
            key={source.kind + source.id + locale}
            source={source}
            locale={locale}
            mark={mark}
          />
        )
      )}
    </section>
  );
}

function ArticleReader({
  article,
  locale,
  value: v,
  failed,
}: {
  article: Article;
  locale: Locale;
  value?: Translation;
  failed: boolean;
}) {
  const ui = useAdminText();
  const t = messagesCatalog.useText(ui.locale);
  const info = [
    [t("source"), article.source_locale && localeNames[article.source_locale]],
    [t("categories"), article.category],
    [t("tags"), article.tags?.join(" · ")],
    [t("summary"), v?.summary],
    [t("seo_title"), v?.seo_title],
    [t("seo_description"), v?.seo_description],
  ];
  return (
    <div className="translation-spread">
      <div className="translation-paper" aria-live="polite">
        {failed ? (
          <p role="alert">{t("readError")}</p>
        ) : !v ? (
          <LoadingRows label={t("read")} />
        ) : !v.revision ? (
          <div className="translation-blank">
            <Inbox aria-hidden size={46} strokeWidth={1.25} />
            <span>{t("waiting")}</span>
          </div>
        ) : (
          <article lang={locale}>
            <h2>{v.title}</h2>
            <Markdown source={v.body} publicOnly />
          </article>
        )}
      </div>
      <aside>
        <h3 className="flex items-center gap-2 font-semibold">
          <FileText size={16} />
          {ui("postProperties")}
        </h3>
        <dl>
          {info.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                {value || (
                  <Minus
                    size={16}
                    aria-label={ui("empty")}
                    className="text-muted-foreground"
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
        {!!v?.published_revision && (
          <SafeLink
            href={localPath(
              locale,
              "/posts/" + encodeURIComponent(article.slug),
            )}
          >
            {t("view")} ↗
          </SafeLink>
        )}
      </aside>
    </div>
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
      <div className="grid min-w-0 gap-3">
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
      </div>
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
          type="button"
          disabled={(!draft && !changed) || !v.title.trim()}
          onClick={() => write("save")}
        >
          {t("draft")}
        </Button>
        {draft && (
          <Button
            type="button"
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
          type="button"
          disabled={!!draft || changed || v.published_revision === v.revision}
          onClick={() => write("publish")}
        >
          {t("publish")}
        </Button>
        {v.published_revision > 0 && (
          <Button
            type="button"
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
            type="button"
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

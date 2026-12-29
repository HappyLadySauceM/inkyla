"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { FeatureHint } from "@/components/feature-hint";
import { SettingSwitch } from "./ui/setting-switch";

import { useQueryClient } from "@tanstack/react-query";
import { memo, useMemo, useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FileCode2,
  Menu,
  PanelBottom,
  PanelRight,
  Sparkles,
  Share2,
  Plus,
  Copy,
  Monitor,
  Smartphone,
  History,
  ArrowLeft,
  ArrowUpRight,
} from "lucide-react";
import { builtins, linksPageID, layoutTabs, type LayoutTab } from "@/lib/pages";
import { defaultHero, heroSlug } from "@/lib/home-hero";
import { PageIcon } from "./site-navigation";
import { FriendPage } from "./friends";
import { usePageEditor, usePagePreview } from "@site/page-editor";
import type { Site, Friend } from "@/lib/api/types";
import { api, message } from "@/lib/api/client";
import type { ManagedPage, PageInput, PageSummary } from "@/lib/api/types";
import { SafeLink as Link, useGuard } from "./providers";
import {
  prefetchSection,
  loadPageForEdit,
  useData,
  useAction,
  ask,
  LoadingRows,
  useListPage,
} from "./desk-data";
import { Button } from "./ui/button";
import { PageContent } from "./page-content";
import dynamic from "next/dynamic";

const MarkdownEditor = dynamic(() => import("./markdown-editor"), {
  loading: function Loading() {
    const ui = useInterfaceText();
    return <p role="status">{ui("正在加载编辑器…")}</p>;
  },
});

const PagePreview = memo(function PagePreview({ page }: { page: PageInput }) {
  const ui = useInterfaceText();
  const { display, notice } = usePagePreview(page);
  const show =
    display?.format === "markdown" && display.source.includes("{{friends}}");
  const site = useData<Site>("/blog/site", show);
  const friends = useData<Friend[]>("/blog/links", show);
  if (!display) return <p className="p-4">{notice}</p>;
  return (
    <PageContent
      previewTitle={ui("页面预览")}
      page={display}
      preview
      hero={page.slug === heroSlug}
      friendBlock={
        show && site.data && friends.data ? (
          <div inert>
            <FriendPage
              embedded
              site={site.data}
              friends={friends.data}
              origin={window.location.origin}
            />
          </div>
        ) : undefined
      }
    />
  );
});
const path = "/admin/pages";
const tabIcons = {
  sidebar: PanelRight,
  motion: Sparkles,
  navigation: Menu,
  footer: PanelBottom,
  social: Share2,
};
const blank: PageInput = {
  title: "",
  slug: "",
  layout: "site",
  format: "markdown",
  source: "",
};
function fields(v: PageInput): PageInput {
  return {
    title: v.title,
    slug: v.slug,
    layout: v.layout,
    format: v.format,
    source: v.source,
    no_index: !!v.no_index,
    seo_title: v.seo_title ?? "",
    seo_description: v.seo_description ?? "",
  };
}

export function PageAdmin({
  id,
  layout,
}: {
  id?: string;
  layout: (tab: LayoutTab) => void;
}) {
  const ui = useInterfaceText();

  const query = useSearchParams();
  const copy = id === "new" ? query.get("copy") : null;
  const preview = query.get("preview");
  const newHero = id === "new" && !copy && query.get("template") === heroSlug;
  const site = useData<Site>("/admin/site", newHero);
  const source = copy || (id === "new" ? undefined : id);
  const data = useData<ManagedPage>(
    path +
      "/" +
      source +
      (preview ? "?revision=" + encodeURIComponent(preview) : ""),
    !!source,
  );
  if (newHero && !site.data)
    return site.error ? message(site.error, ui) : ui("正在加载站点…");
  if (!id) return <Directory layout={layout} />;
  if (source && !data.data)
    return data.error ? message(data.error, ui) : ui("正在加载页面…");
  if (preview && data.data)
    return (
      <section className="panel">
        <div className="row">
          <h1>
            {ui("页面预览 · 修订")} {data.data.revision}
          </h1>
          <a href={path + "/" + id}>{ui("返回编辑")}</a>
        </div>
        <PagePreview page={data.data} />
      </section>
    );
  return (
    <Editor
      key={id + copy + newHero}
      template={
        newHero && site.data
          ? defaultHero(
              site.data.title,
              site.data.subtitle,
              site.data.home_background_asset_id,
            )
          : blank
      }
      initial={id === "new" ? undefined : data.data}
      copy={copy ? data.data : undefined}
    />
  );
}

function Directory({ layout }: { layout: (tab: LayoutTab) => void }) {
  const ui = useInterfaceText();

  const query = useData<ManagedPage[]>(path);
  const client = useQueryClient();
  const [q, set] = useState("");
  const matches = (s: string) =>
    s.toLowerCase().includes(q.trim().toLowerCase());
  const system = builtins.filter(
    ([name, url]) =>
      !["/rss.xml", "/sitemap.xml"].includes(url) && matches(ui(name) + url),
  );
  const hero = query.data?.find((p) => p.slug === heroSlug);
  const example = query.data?.find((p) => p.id === linksPageID);
  const pages = query.data
    ?.filter((p) => p.id !== linksPageID)
    .filter((p) => matches(p.title + " " + p.slug));
  const { visible, pager } = useListPage(pages ?? [], q);
  return (
    <>
      <div className="row">
        <div>
          <h1>{ui("页面管理")}</h1>
          <small>{ui("管理站内页面、首页动效、导航、侧栏与页脚。")}</small>
        </div>
        <Link className="solid" href={path + "/new"}>
          <Plus size={16} />
          <DeskText>{ui("新建页面")}</DeskText>
        </Link>
      </div>
      <div className="bar">
        {(Object.keys(layoutTabs) as LayoutTab[]).map((t) => {
          const Icon = tabIcons[t];
          return (
            <Button key={t} variant="outline" onClick={() => layout(t)}>
              <Icon size={16} />
              <DeskText>{ui(layoutTabs[t])}</DeskText>
            </Button>
          );
        })}
      </div>
      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <FeatureHint feature="design.hero" />
        <FeatureHint feature="pages.advanced" />
      </div>
      <div className="bar">
        <input
          placeholder={ui("搜索页面标题或别名")}
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <small>
          {(pages?.length ?? 0) + system.length} {ui("个页面")}
        </small>
      </div>
      {system.length > 0 && (
        <section className="mb-7 grid gap-3">
          <h2>
            <DeskText>{ui("内置页面")}</DeskText>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {system.map(([title, url]) => (
              <div
                key={url}
                data-desk-item
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
                    <PageIcon url={url} size={18} />
                  </span>
                  <div>
                    <strong>
                      <DeskText>{ui(title)}</DeskText>
                    </strong>
                    <small className="ml-2">
                      <DeskText>{url}</DeskText>
                    </small>
                    {url === "/links" && (
                      <small className="block text-primary">
                        <DeskText>
                          {ui("页面示例 ·")}{" "}
                          {example
                            ? example.revision === example.published_revision
                              ? ui("已发布")
                              : ui("有草稿")
                            : ui("默认版本")}
                        </DeskText>
                      </small>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-sm text-primary">
                  {url === "/" && query.data && (
                    <Link
                      onNavigate={() => {
                        if (hero) loadPageForEdit(client, hero.id);
                      }}
                      href={
                        path + "/" + (hero?.id ?? "new?template=" + heroSlug)
                      }
                    >
                      <DeskText>{ui("编辑首页大屏")}</DeskText>
                    </Link>
                  )}
                  {url === "/links" && (
                    <>
                      <Link
                        onNavigate={() => loadPageForEdit(client, linksPageID)}
                        href={path + "/new?copy=" + linksPageID}
                      >
                        <DeskText>{ui("复制")}</DeskText>
                      </Link>
                      <Link
                        onNavigate={() => loadPageForEdit(client, linksPageID)}
                        href={path + "/" + linksPageID}
                      >
                        <DeskText>{ui("编辑示例")}</DeskText>
                      </Link>
                    </>
                  )}
                  <Link href={url}>
                    <DeskText>{ui("访问")}</DeskText> ↗
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <h2>
        <DeskText>{ui("自定义页面")}</DeskText>
      </h2>
      {query.error ? (
        message(query.error, ui)
      ) : !pages ? (
        <LoadingRows label={ui("正在加载页面…")} />
      ) : !pages.length ? (
        <div className="panel empty">
          {q
            ? ui("暂无匹配的自定义页面")
            : ui("暂无自定义页面，可新建页面或复制友链示例。")}
        </div>
      ) : (
        <div className="panel divide-y">
          {visible.map((p) => (
            <div className="flex flex-wrap items-center gap-4 py-4" key={p.id}>
              <span className="rounded-xl bg-primary/10 p-3 text-primary">
                <FileCode2 size={20} />
              </span>
              <Link
                onNavigate={() => loadPageForEdit(client, p.id)}
                href={path + "/" + p.id}
                className="grid min-w-0 flex-1 basis-44 gap-1 wrap-anywhere"
              >
                <strong>
                  <DeskText>{p.title}</DeskText>
                </strong>
                <small>
                  <DeskText>
                    /pages/{p.slug} · {p.format.toUpperCase()} {ui("· 修订")}{" "}
                    {p.revision}
                  </DeskText>
                </small>
              </Link>
              <span
                className={
                  "stage " +
                  (p.published_revision === p.revision
                    ? "online"
                    : p.published_revision
                      ? "updated"
                      : "")
                }
              >
                <DeskText>
                  {!p.published_revision
                    ? ui("草稿")
                    : p.published_revision === p.revision
                      ? ui("已发布")
                      : ui("有更新")}
                </DeskText>
              </span>
              <div className="flex flex-wrap items-center gap-4 text-sm text-primary">
                {p.published_revision === p.revision && (
                  <Link href={"/pages/" + p.slug}>
                    <DeskText>{ui("访问")}</DeskText>{" "}
                    <ArrowUpRight className="inline" size={14} />
                  </Link>
                )}
                {p.format !== "hero-link" && (
                  <Link
                    onNavigate={() => loadPageForEdit(client, p.id)}
                    href={path + "/new?copy=" + p.id}
                  >
                    <Copy size={14} className="inline" />{" "}
                    <DeskText>{ui("复制")}</DeskText>
                  </Link>
                )}
                <Link
                  onNavigate={() => loadPageForEdit(client, p.id)}
                  href={path + "/" + p.id}
                >
                  <DeskText>{ui("编辑")}</DeskText>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
      {pager}
    </>
  );
}

function Editor({
  template,
  initial,
  copy,
}: {
  template: PageInput;
  initial?: ManagedPage;
  copy?: PageInput;
}) {
  const ui = useInterfaceText();

  const router = useRouter(),
    guard = useGuard();
  const [saved, save] = useState(initial);
  const builtin = saved?.id === linksPageID;
  const [v, set] = useState<PageInput>(() =>
    initial
      ? fields(initial)
      : copy
        ? { ...fields(copy), title: copy.title + (" " + ui("副本")), slug: "" }
        : template,
  );
  const [mobile, phone] = useState(false),
    [history, toggle] = useState(false);
  const [preview, show] = useState(v);
  const editor = usePageEditor(v);
  const { locked, canLink, canHost, canStandalone } = editor;
  const sources = useRef<Record<string, string>>({});
  const { run, busy } = useAction(false);
  const client = useQueryClient();
  const bytes = useMemo(() => new Blob([v.source]).size, [v.source]);
  function syncPage(row: ManagedPage, action: string) {
    const detail = path + "/" + row.id;
    const removed = action === "delete";
    const key = [detail];
    void client.cancelQueries({ queryKey: key });
    if (removed) client.removeQueries({ queryKey: key });
    else client.setQueryData(key, row);
    void client.cancelQueries({ queryKey: [path] });
    client.setQueryData<ManagedPage[]>([path], (old) => {
      if (!old) return old;
      const rest = old.filter((item) => item.id !== row.id);
      return removed ? rest : [{ ...row, source: "" }, ...rest];
    });
    const published = action === "publish" || action === "unpublish" || removed;
    void client.invalidateQueries({
      predicate: ({ queryKey }) => {
        const url = String(queryKey[0]);
        return (
          url === path ||
          url.startsWith(detail + "/") ||
          (published &&
            (url === "/blog/pages" || url.startsWith("/blog/pages/")))
        );
      },
    });
  }
  const form = useRef<HTMLFormElement>(null);
  const current = fields(v);
  const original = fields(saved ?? blank);
  const dirty = (Object.keys(current) as (keyof PageInput)[]).some(
    (key) => current[key] !== original[key],
  );
  const base = path + "/" + saved?.id;
  const revisions = useData<PageSummary[]>(
    base + "/revisions",
    history && !!saved,
  );
  useEffect(() => {
    const t = setTimeout(() => show(v), 350);
    return () => clearTimeout(t);
  }, [v]);
  useEffect(() => {
    guard.setDirty(dirty);
    return () => guard.setDirty(false);
  }, [guard, dirty]);
  function change(p: Partial<PageInput>) {
    set({ ...v, ...p });
  }
  function submit() {
    if (!form.current?.reportValidity() || busy || !dirty || locked) return;
    run(async () => {
      const row = await api<ManagedPage>(saved ? base : path, {
        method: saved ? "PUT" : "POST",
        body: { ...fields(v), version: saved?.version },
      });
      syncPage(row, "save");
      guard.setDirty(false);
      if (!saved) {
        router.replace(path + "/" + row.id);
      }
      save(row);
      set(fields(row));
    });
  }
  async function action(
    name: "publish" | "unpublish" | "delete" | "restore" | "reset",
    revision?: number,
  ) {
    if (!saved || dirty || busy) return;
    if (
      name !== "publish" &&
      !(await ask(
        {
          reset: ui("将默认友链示例恢复为新草稿？发布后才会替换线上内容。"),
          unpublish:
            saved.slug === heroSlug
              ? ui("撤回后首页和分类页将恢复默认大屏。")
              : builtin
                ? ui("撤回后 /links 将展示默认示例。")
                : ui("撤回后，导航和页脚中的关联入口将隐藏。"),
          delete: ui("永久删除页面及所有修订？请先解除站点绑定。"),
          restore:
            ui("将修订") +
            " " +
            revision +
            (" " + ui("恢复为新草稿？线上页面保持不变。")),
        }[name],
      ))
    )
      return;
    if (name === "publish" && !editor.publishReady) return;
    const publish =
      name === "publish" ? await editor.preparePublish?.() : undefined;
    if (publish === false) return;
    run(async () => {
      const row = await api<ManagedPage>(
        name === "delete" ? base : base + "/" + name,
        {
          method: name === "delete" ? "DELETE" : "POST",
          body: {
            ...publish?.fields,
            version: saved.version,
            revision,
          },
        },
      );
      publish?.onSuccess?.();
      syncPage(row, name);
      if (name === "delete") {
        router.replace(path);
        return;
      }
      save(row);
      set(fields(row));
    });
  }
  return (
    <>
      <div className="row flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={path}
            onNavigate={() => prefetchSection(client, "pages")}
            aria-label={ui("返回页面管理")}
          >
            <ArrowLeft size={20} />
          </Link>
          <h1>{saved ? ui("编辑页面") : ui("新建页面")}</h1>
          <small>
            {dirty
              ? ui("未保存")
              : saved
                ? ui("修订") + " " + saved.revision
                : ui("草稿")}
          </small>
        </div>
        <div className="flex flex-wrap gap-2">
          {builtin && (
            <Button
              variant="outline"
              disabled={busy || dirty}
              onClick={() => action("reset")}
            >
              <DeskText>{ui("恢复默认示例")}</DeskText>
            </Button>
          )}
          {!!saved?.revision && (
            <Button variant="outline" onClick={() => toggle(!history)}>
              <History />
              <DeskText>{ui("历史版本")}</DeskText>
            </Button>
          )}
          <Button
            variant="outline"
            disabled={busy || locked || !dirty || !v.source.trim()}
            onClick={submit}
          >
            <DeskText>{ui("保存草稿")}</DeskText>
          </Button>
          <Button
            disabled={
              locked ||
              !saved?.revision ||
              dirty ||
              busy ||
              !editor.publishReady ||
              saved.published_revision === saved.revision
            }
            onClick={() => action("publish", saved?.revision)}
          >
            <DeskText>
              {saved?.published_revision === saved?.revision && saved?.revision
                ? ui("已发布")
                : ui("发布页面")}
            </DeskText>
          </Button>
        </div>
      </div>
      {history && (
        <div className="panel grid gap-2">
          {revisions.error
            ? message(revisions.error, ui)
            : revisions.data?.map((r) => (
                <div
                  data-desk-item
                  key={r.revision}
                  className="row flex-wrap gap-2"
                >
                  <a
                    href={base + "?preview=" + r.revision}
                    target="_blank"
                    rel="noopener"
                  >
                    <DeskText>
                      {ui("修订")} {r.revision} · {r.title}
                    </DeskText>{" "}
                    ↗
                  </a>
                  <small>
                    {new Date(r.created_at).toLocaleString(ui.locale)}{" "}
                    {r.revision === saved?.published_revision
                      ? ui("· 已发布")
                      : ""}
                  </small>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || dirty || r.revision === saved?.revision}
                    onClick={() => action("restore", r.revision)}
                  >
                    {ui("恢复为草稿")}
                  </Button>
                </div>
              ))}
        </div>
      )}
      <form
        ref={form}
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset className="fields page-properties" disabled={busy}>
          <label>
            <DeskText>{ui("页面标题")}</DeskText>
            <input
              required
              maxLength={200}
              value={v.title}
              onChange={(e) => change({ title: e.target.value })}
            />
          </label>
          <label>
            <DeskText>{ui("访问别名")}</DeskText>
            <input
              required
              pattern="[a-z0-9][a-z0-9\-]{0,99}"
              placeholder={ui("例如 portfolio")}
              readOnly={
                builtin ||
                saved?.slug === heroSlug ||
                template.slug === heroSlug
              }
              value={builtin ? "/links" : v.slug}
              onChange={(e) => change({ slug: e.target.value })}
            />
          </label>
          <label>
            <DeskText>{ui("内容格式")}</DeskText>
            <select
              value={v.format}
              onChange={(e) => {
                const format = e.target.value as PageInput["format"];
                const slot = (kind: PageInput["format"]) =>
                  kind === "html" || kind === "markdown" ? "code" : kind;
                sources.current[slot(v.format)] = v.source;
                change({ format, source: sources.current[slot(format)] ?? "" });
              }}
            >
              <option value="markdown">Markdown</option>
              <option value="html">HTML</option>
              <option value="bundle" disabled={!canHost}>
                {ui("H5 / WASM 项目（ZIP）")}
                {!canHost && " · Pro"}
              </option>
              {v.slug === heroSlug && (
                <option value="hero-link" disabled={!canLink}>
                  {ui("引用已发布页面")}
                  {!canLink && " · Pro"}
                </option>
              )}
            </select>
          </label>
          <label>
            <DeskText>{ui("页面布局")}</DeskText>
            <select
              value={v.layout}
              onChange={(e) =>
                change({ layout: e.target.value as PageInput["layout"] })
              }
            >
              <option value="site">{ui("站点布局")}</option>
              <option value="standalone" disabled={!canStandalone}>
                {ui("独立布局")}
                {!canStandalone && " · Pro"}
              </option>
            </select>
          </label>
        </fieldset>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {v.slug === heroSlug && <FeatureHint feature="design.hero" compact />}
          <FeatureHint feature="pages.advanced" compact />
        </div>
        {locked && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {ui(
              "原有内容会保留，已发布的页面可继续访问或撤回。解锁后可保存并发布新版本。",
            )}
          </p>
        )}
        {v.slug === heroSlug && (
          <p className="mt-4 text-sm text-muted-foreground">
            {ui(
              "发布后替换首页和分类页的首屏，撤回后恢复默认样式。导航和下滑箭头会覆盖画面，请将交互控件放在中间区域。页面布局仅影响独立访问。",
            )}
          </p>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            {ui("搜索优化 ·")} {builtin ? "/links" : "/pages/" + v.slug}
          </summary>
          <div className="fields page-properties">
            <label>
              <SettingSwitch
                checked={!v.no_index}
                disabled={busy}
                onCheckedChange={(on) => change({ no_index: !on })}
              />
              <DeskText>{ui("允许搜索引擎收录")}</DeskText>
            </label>
            <label>
              <DeskText>{ui("SEO 标题")}</DeskText>
              <input
                maxLength={200}
                value={v.seo_title ?? ""}
                disabled={busy}
                onChange={(e) => change({ seo_title: e.target.value })}
              />
            </label>
            <label>
              <DeskText>{ui("SEO 描述")}</DeskText>
              <input
                maxLength={2000}
                value={v.seo_description ?? ""}
                disabled={busy}
                onChange={(e) => change({ seo_description: e.target.value })}
              />
            </label>
          </div>
        </details>
      </form>
      <div className="page-workspace grid min-w-0 gap-4 xl:grid-cols-2">
        <section data-desk-item className="panel min-w-0">
          {v.format !== "html" && v.format !== "markdown" ? (
            editor.renderEditor(change, busy)
          ) : (
            <>
              <div className="row">
                <h2>
                  <DeskText>{ui("页面源码")}</DeskText>
                </h2>
                <small>
                  {bytes.toLocaleString(ui.locale)} {ui("/ 524,288 字节")}
                </small>
              </div>
              <p className="my-3 text-sm text-muted-foreground">
                {v.format === "html"
                  ? ui(
                      "支持内联样式、脚本和 WebAssembly。页面在沙箱中运行，可通过 asset:附件ID 引用公开媒体。",
                    )
                  : ui("单独一行写入 {{friends}} 可嵌入实时友链和申请表单。")}
              </p>
              <div
                inert={busy}
                className="flex h-(--source-height) overflow-hidden rounded-xl border"
              >
                <MarkdownEditor
                  key={v.format}
                  language={v.format}
                  editorRef={null}
                  value={v.source}
                  onSave={submit}
                  onChange={(source) => change({ source })}
                />
              </div>
            </>
          )}
        </section>
        <section data-desk-item className="panel min-w-0">
          <div className="row">
            <h2>
              <DeskText>{ui("实时预览")}</DeskText>
            </h2>
            <div className="flex gap-1">
              {[false, true].map((m) => (
                <Button
                  key={String(m)}
                  aria-label={m ? ui("手机预览") : ui("桌面预览")}
                  aria-pressed={mobile === m}
                  variant={mobile === m ? "secondary" : "ghost"}
                  size="icon"
                  onClick={() => phone(m)}
                >
                  {m ? <Smartphone /> : <Monitor />}
                </Button>
              ))}
            </div>
          </div>
          <div
            className="journal mx-auto mt-3 max-h-[65dvh] overflow-auto rounded-xl border"
            style={{
              minHeight: 0,
              maxWidth: mobile ? 375 : "100%",
              padding: 0,
            }}
          >
            <PagePreview page={preview} />
          </div>
        </section>
      </div>
      {saved && (
        <div className="row flex-wrap gap-2">
          <small>
            {builtin
              ? ui("固定路径 /links，撤回后展示默认示例。")
              : ui("已发布页面可在页面管理中绑定。删除前请撤回并解除绑定。")}
          </small>
          {saved.published_revision ? (
            <Button
              disabled={busy || dirty}
              variant="outline"
              onClick={() => action("unpublish")}
            >
              <DeskText>{ui("撤回页面")}</DeskText>
            </Button>
          ) : builtin ? null : (
            <Button
              disabled={busy || dirty}
              variant="destructive"
              onClick={() => action("delete")}
            >
              <DeskText>{ui("删除页面")}</DeskText>
            </Button>
          )}
        </div>
      )}
    </>
  );
}

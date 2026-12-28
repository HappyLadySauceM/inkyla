"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

import translationMessages from "@/lib/i18n/translation.json";
import { useAdminLocale, AdminLanguage } from "@/lib/i18n/admin";
import { tip } from "@/components/ui/tips";
import { CoreMark } from "./brand";
import { SettingSwitch } from "./ui/setting-switch";
import { Avatar } from "./profile-card";
import { AccountDrawer } from "./reader";
import { usePublicProfile } from "./profile-hover";
import { ReaderAdmin } from "./reader-admin";
import { Users, Link2 } from "lucide-react";
import { FriendAdmin } from "./friends";
import { SocialEditor, FooterEditor, BottomEditor } from "./footer-editor";
import type { Friend } from "@/lib/api/types";
import { useState, useEffect, useRef } from "react";
import {
  RefreshCw,
  Sparkles,
  LayoutGrid,
  ChartNoAxesCombined,
  FileText,
  Folder,
  Tags,
  MessageSquare,
  Images,
  Settings as SettingsIcon,
  ArrowUpRight,
  LogOut,
} from "lucide-react";
import { Button } from "./ui/button";
import { SecurityAdmin, AccessSettings } from "./security-admin";
import { ShieldCheck } from "lucide-react";
import { api, message } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import type { Article, Site } from "@/lib/api/types";
import { SafeLink as Link, useGuard } from "./providers";
import { ThemeToggle } from "./theme-toggle";
import { checkSelection } from "@site/motion";
import {
  DeskMotionSetting,
  MotionGuide,
  MotionSettings,
} from "./motion-settings";
import { SidebarEditor, SidebarPreview } from "./sidebar-editor";
import { ImageField } from "./image-field";
import { Files } from "./real/files";
import {
  DiscoveryFields,
  DiscoveryPreview,
  SearchPreview,
} from "./discovery-settings";
import { SiteFooter } from "./site-footer";
import { SiteNavigation } from "./site-navigation";
import { PageAdmin } from "./page-admin";
import {
  publishedSite,
  layoutTabs,
  type LayoutTab,
  sitePayload,
} from "@/lib/pages";
import type { PageSummary } from "@/lib/api/types";
import { NavigationEditor } from "./footer-editor";
import dynamic from "next/dynamic";
import { admin } from "@site/admin";
import { OpenLicense } from "./feature-hint";
import { LanguageSettings } from "./language-settings";
import { AgentSettings } from "./agent-settings";
import { isLocale, locales, localeNames, type Locale } from "@/lib/i18n/locale";
import { authMessages } from "@/lib/i18n/auth";
import navigation from "@/lib/i18n/navigation.json";
import { Languages } from "lucide-react";
const Writer = dynamic(() => import("./writer").then((m) => m.Writer), {
  loading: function Loading() {
    const ui = useInterfaceText();
    return <p role="status">{ui("正在加载编辑器…")}</p>;
  },
});
function menu(locale: Locale) {
  const labels = navigation[locale];
  return [
    ["", labels.dashboard, LayoutGrid],
    ["calls", labels.calls, ChartNoAxesCombined],
    ["posts", labels.posts, FileText],
    ["pages", labels.pages, Layers],
    ["categories", labels.categories, Folder],
    ["tags", labels.tags, Tags],
    ["comments", labels.comments, MessageSquare],
    ["media", labels.media, Images],
    ["links", labels.links, Link2],
    ["users", labels.users, Users],
    ["settings", labels.settings, SettingsIcon],
    ["security", labels.security, ShieldCheck],
    ["ai", labels.ai, Sparkles],
    [
      "updates",
      locale === "zh-CN" ? admin.updates.title : labels.updates,
      RefreshCw,
    ],
  ] as const;
}
import { CallDetails } from "./call-details";
import { DeskHeading, DeskTitle, DeskText } from "./desk-heading";
import { useDeskMotion } from "./desk-motion";
import { Overview } from "./overview";
import { Articles, Terms, Comments } from "./management";
import { useQueryClient } from "@tanstack/react-query";
import { ask, useAction, useData, prefetchSection } from "./desk-data";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { Modal } from "./ui/modal";
import { Search, PanelLeft, Layers, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { MediaImage } from "@/components/media-image";
import { file } from "./blog-home";
import { brandForeground } from "@/lib/brand";
type Preferences = LayoutTab | "updates";
type OpenPreferences = (page: Preferences) => void;
function Commands({
  show,
  nav,
}: {
  show: OpenPreferences;
  nav: ReturnType<typeof menu>;
}) {
  const ui = useInterfaceText();

  const [open, set] = useState(false),
    [q, search] = useState("");
  const client = useQueryClient();
  const results = useData<{ rows: Article[] }>(
    "/admin/articles?page=1&compact=1&limit=5&q=" + encodeURIComponent(q),
    open,
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !document.querySelector('[role="dialog"]') &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        set(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button
        aria-label={ui("搜索文章或页面")}
        className="command"
        onClick={() => set(true)}
      >
        <Search size={16} />
        <span>{ui("搜索文章或页面")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <Modal
        open={open}
        title={ui("快速访问")}
        description={ui("按标题搜索文章，或跳转到管理页面。")}
        onClose={() => set(false)}
      >
        <input
          placeholder={ui("搜索…")}
          className="headline"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <div className="commands">
          {nav
            .filter(([, name]) => name.toLowerCase().includes(q.toLowerCase()))
            .map(([path, name, Icon]) => (
              <Link
                onClick={(event) => {
                  set(false);
                  if (path === "updates") {
                    event.preventDefault();
                    show(path);
                  }
                }}
                key={path}
                onNavigate={() => prefetchSection(client, path)}
                href={"/admin/" + path}
              >
                <Icon size={16} />
                {name}
              </Link>
            ))}
          {results.data?.rows.map((a) => (
            <Link
              key={a.id}
              onClick={() => set(false)}
              href={"/admin/posts/" + a.id}
            >
              <FileText size={16} />
              {a.title}
            </Link>
          ))}
        </div>
      </Modal>
    </>
  );
}
export function Admin({
  section,
  id,
  initialLocale,
}: {
  section: string;
  id?: string;
  initialLocale: Locale;
}) {
  const [locale, setLocale] = useState(initialLocale);
  const ui = useInterfaceText(locale);

  const [syncing, sync] = useState(false);
  const labels = navigation[locale];
  const sections: Record<string, string> = {
    "": labels.workspace,
    posts: labels.content,
    settings: labels.system,
  };
  const nav = menu(locale);
  const [folded, fold] = useState(
      Boolean(id) && section !== "ai" && section !== "calls",
    ),
    [open, set] = useState(false),
    session = useSession(),
    guard = useGuard();
  const motion = useDeskMotion();
  const direct = section === "updates";
  const [drawer, display] = useState<Preferences | null>(
    direct ? section : null,
  );
  const client = useQueryClient();
  const router = useRouter();
  const opener = useRef<HTMLElement | null>(null);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const licenseTrigger = useRef<HTMLElement | null>(null);
  function openLicense() {
    licenseTrigger.current = document.activeElement as HTMLElement;
    setLicenseOpen(true);
  }
  function show(page: Preferences) {
    opener.current = document.activeElement as HTMLElement;
    set(false);
    display(page);
  }
  function close() {
    display(null);
    if (direct) router.replace("/admin");
  }
  const key = direct ? "" : section;
  const title =
    section === "calls" && id === "mcp"
      ? ui("MCP 调用记录")
      : section === "pages" && id
        ? ui("编辑页面")
        : section === "posts" && id
          ? id === "new"
            ? ui("写文章")
            : ui("编辑文章")
          : nav.find((n) => n[0] === key)?.[1];
  useEffect(() => {
    const expire = () =>
      location.replace("/login?next=" + encodeURIComponent(location.pathname));
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);
  async function logout() {
    if (!guard.canLeave() && !(await guard.confirmLeave())) return;
    try {
      await api("/auth/logout", { method: "POST" });
      location.replace("/login");
    } catch (e) {
      tip(message(e, ui), "error");
    }
  }
  const username = session.data?.username || ui("站主");
  const publicUser = usePublicProfile(session.data?.username).data;
  const portrait = (
    <Avatar
      size={32}
      name={publicUser?.display_name || username}
      src={publicUser?.avatar}
    />
  );
  const sidebar = (
    <div className="sidebar">
      <Link href="/admin" className="desk-brand">
        <CoreMark size={36} />
        <span>
          {labels.blogAdmin}
          <small>inkyla</small>
        </span>
      </Link>
      <nav>
        {nav.map(([path, name, Icon]) => (
          <div key={path}>
            {sections[path] && <p>{sections[path]}</p>}
            <Link
              title={name}
              onNavigate={() => prefetchSection(client, path)}
              aria-current={path === key ? "page" : undefined}
              href={"/admin" + (path ? "/" + path : "")}
              onClick={(event) => {
                set(false);
                if (path === "updates") {
                  event.preventDefault();
                  show(path);
                }
              }}
            >
              <Icon size={17} />
              <span>{name}</span>
            </Link>
          </div>
        ))}
      </nav>
    </div>
  );
  return (
    <div
      {...motion}
      lang={locale}
      className={"desk " + (folded ? "folded" : "")}
    >
      <aside>{sidebar}</aside>
      <Sheet open={open} onOpenChange={set}>
        <SheetContent side="left" className="w-64">
          <SheetTitle className="sr-only">{ui("后台导航")}</SheetTitle>
          <SheetDescription className="sr-only">
            {ui("管理页面")}
          </SheetDescription>
          {sidebar}
        </SheetContent>
      </Sheet>
      <AdminLanguage.Provider value={locale}>
        <OpenLicense.Provider value={openLicense}>
          <div className="desk-body">
            <header>
              <button
                aria-label={labels.sidebar}
                onClick={() =>
                  matchMedia("(max-width:760px)").matches
                    ? set(true)
                    : fold(!folded)
                }
              >
                <PanelLeft size={18} />
              </button>
              <DeskTitle title={title ?? labels.blogAdmin} />
              <span className="grow" />
              <Commands show={show} nav={nav} />
              <Link href="/" target="_blank" title={labels.viewBlog}>
                <ArrowUpRight size={18} />
              </Link>
              <label className="relative grid size-9 shrink-0 place-items-center rounded-full focus-within:ring-2">
                <Languages size={18} aria-hidden />
                <select
                  data-admin-language
                  aria-label={authMessages[locale].language}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  value={locale}
                  disabled={syncing}
                  onChange={async (event) => {
                    const code = event.currentTarget.value;
                    if (!isLocale(code)) return;
                    sync(true);
                    try {
                      await api("/users/me/languages", {
                        method: "PUT",
                        body: { scope: "admin", locale: code },
                      });
                      setLocale(code);
                      router.refresh();
                    } catch {
                      tip(labels.preferenceError, "error");
                    } finally {
                      sync(false);
                    }
                  }}
                >
                  {locales.map((code) => (
                    <option lang={code} value={code} key={code}>
                      {localeNames[code]}
                    </option>
                  ))}
                </select>
              </label>
              <ThemeToggle />
              <AccountDrawer>
                <button
                  type="button"
                  aria-label={ui("个人中心 ·") + " " + username}
                  className="account-portrait"
                >
                  {portrait}
                </button>
              </AccountDrawer>
              <button title={ui("退出登录")} onClick={logout}>
                <LogOut size={17} />
              </button>
            </header>
            <main
              className="panel-content"
              data-distribution={admin.distribution}
              data-writer={section === "posts" && id ? "" : undefined}
            >
              {section === "settings" || section === "ai" ? (
                <PreferencesPage
                  page={
                    section === "settings"
                      ? "settings"
                      : id === "mcp"
                        ? "mcp"
                        : "ai"
                  }
                />
              ) : section === "security" ? (
                <SecurityAdmin />
              ) : section === "calls" ? (
                <CallDetails mcpOnly={id === "mcp"} />
              ) : section === "pages" ? (
                <PageAdmin id={id} layout={show} />
              ) : section === "users" ? (
                <ReaderAdmin />
              ) : section === "links" ? (
                <FriendAdmin />
              ) : section === "media" ? (
                <Files />
              ) : section === "posts" ? (
                id ? (
                  <Writer id={id} />
                ) : (
                  <Articles />
                )
              ) : section === "comments" ? (
                <Comments />
              ) : section === "tags" || section === "categories" ? (
                <Terms kind={section} />
              ) : (
                <Overview />
              )}
            </main>
            {drawer && (
              <PreferencesDrawer
                page={drawer}
                close={close}
                restore={() => {
                  const target = opener.current;
                  if (target?.isConnected && target !== document.body)
                    target.focus();
                  else
                    document
                      .querySelector<HTMLButtonElement>(
                        ".desk-body > header button",
                      )
                      ?.focus();
                }}
              />
            )}
            {licenseOpen && (
              <PreferencesDrawer
                page="license"
                close={() => setLicenseOpen(false)}
                restore={() => licenseTrigger.current?.focus()}
              />
            )}
          </div>
        </OpenLicense.Provider>
      </AdminLanguage.Provider>
    </div>
  );
}
type MarkChanged = (changed: boolean) => void;
function PreferencesPage({ page }: { page: "settings" | "ai" | "mcp" }) {
  const ui = useInterfaceText();

  const guard = useGuard();
  useEffect(() => () => guard.setDirty(false), [guard]);
  const site = page === "settings";
  return (
    <div className="preferences settings-page config-page">
      <DeskHeading
        title={
          site ? (
            <>
              <SettingsIcon />
              {ui("站点设置")}
            </>
          ) : (
            <>
              <Sparkles />
              {ui("AI 与 MCP")}
            </>
          )
        }
        description={
          site
            ? ui("管理站点信息、外观、搜索展示与用户接入")
            : ui("配置模型服务、站内 AI 功能与远程工具权限")
        }
      >
        {!site && (
          <Link
            className="solid"
            href={page === "mcp" ? "/admin/calls/mcp" : "/admin/calls"}
          >
            <DeskText>
              {page === "mcp" ? ui("查看 MCP 调用记录") : ui("查看调用详情")}
            </DeskText>
            <ArrowUpRight size={16} />
          </Link>
        )}
      </DeskHeading>
      {site ? (
        <SettingsPage mark={(dirty) => guard.setDirty(dirty)} />
      ) : (
        <>
          <nav aria-label={ui("AI 与 MCP")} className="flex flex-wrap gap-2">
            {(["ai", "mcp"] as const).map((tab) => (
              <Button key={tab} asChild variant="ghost">
                <Link
                  href={tab === "ai" ? "/admin/ai" : "/admin/ai/mcp"}
                  aria-current={page === tab ? "page" : undefined}
                >
                  <DeskText>
                    {tab === "ai" ? ui("AI 设置") : ui("MCP 接入")}
                  </DeskText>
                </Link>
              </Button>
            ))}
          </nav>
          <AgentSettings page={page} mark={(dirty) => guard.setDirty(dirty)} />
        </>
      )}
    </div>
  );
}
function PreferencesDrawer({
  page,
  close,
  restore,
}: {
  page: Preferences | "license";
  close: () => void;
  restore: () => void;
}) {
  const ui = useInterfaceText();

  const version = page === "updates" || page === "license";
  const [dirty, mark] = useState(false);
  const motion = useDeskMotion();
  const guard = useGuard();
  useEffect(() => {
    if (version) return;
    guard.setDirty(dirty, "preferences");
    return () => guard.setDirty(false, "preferences");
  }, [dirty, guard, version]);
  async function dismiss() {
    if (dirty && !(await ask(ui("有未保存的设置，确定放弃修改吗？")))) return;
    close();
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) void dismiss();
      }}
    >
      <SheetContent
        {...motion}
        className={
          version ? "preferences agent-settings" : "preferences site-settings"
        }
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restore();
        }}
      >
        <header>
          <SheetTitle>
            {version ? admin.updates.title : ui("全站布局")}
          </SheetTitle>
          <SheetDescription>
            {version
              ? admin.updates.description
              : ui("调整首页动效、栏目、页面链接与展示顺序")}
          </SheetDescription>
        </header>
        {version ? (
          <admin.updates.Panel initialLicense={page === "license"} />
        ) : (
          <SettingsPage layout={page} mark={mark} dismiss={dismiss} />
        )}
      </SheetContent>
    </Sheet>
  );
}
const defaultBrand = "#425aef";
type SettingsControls = {
  layout?: LayoutTab;
  mark: MarkChanged;
  dismiss?: () => void;
};
function SettingsPage(props: SettingsControls) {
  const ui = useInterfaceText();

  const site = useData<Site>("/admin/site");
  if (!site.data) return site.error ? message(site.error, ui) : ui("加载中…");
  return <Settings {...props} site={site.data} />;
}
function Settings({
  site,
  mark,
  dismiss,
  layout,
}: SettingsControls & { site: Site }) {
  const ui = useInterfaceText();

  const pages = useData<PageSummary[]>("/blog/pages", !!layout);
  const language = useAdminLocale();
  const [tab, set] = useState(
    layout
      ? { navigation: 6, sidebar: 11, motion: 12, footer: 4, social: 5 }[layout]
      : 0,
  );
  const [draft, update] = useState<{ base: Site; value: Site } | null>(null);
  const [accessDirty, setAccessDirty] = useState(false);
  const layoutArea = useRef<HTMLDivElement>(null);
  const v = draft?.value ?? site;
  const { busy, run } = useAction();
  function change(values: Partial<Site>) {
    const base = draft?.base ?? site;
    const value = { ...v, ...values };
    const dirty = (Object.keys(value) as (keyof Site)[]).some(
      (key) => value[key] !== base[key],
    );
    update(dirty ? { base, value } : null);
    mark(dirty);
  }
  const groups = [
    [
      ["title", ui("站点名称")],
      ["description", ui("首页简介")],
      ["announcement", ui("公告")],
      ["slogan", ui("首页标语")],
      ["subtitle", ui("副标题")],
      ["founded_on", ui("建站日期")],
    ],
    [
      ["nickname", ui("昵称")],
      ["bio", ui("简介")],
      ["github", "GitHub"],
      ["website", ui("个人网站")],
    ],
    [],
    [
      ["seo_title", ui("SEO 标题")],
      ["seo_description", ui("SEO 描述")],
    ],
    [
      ["icp_number", ui("ICP 备案号")],
      ["police_number", ui("公安备案号")],
      ["copyright", ui("版权声明")],
    ],
    [],
    [],
    [],
    [],
  ] as const;
  return (
    <>
      <nav
        aria-label={layout ? ui("全站布局") : ui("站点设置")}
        className={layout ? "bar" : "flex flex-wrap gap-2"}
      >
        {(layout ? [6, 11, 12, 4, 5] : [0, 1, 2, 13, 3, 7, 8, 9, 10]).map(
          (i) => {
            const label = [
              ui("基本信息"),
              ui("站主资料"),
              ui("外观"),
              ui("SEO 优化"),
              layoutTabs.footer,
              layoutTabs.social,
              layoutTabs.navigation,
              ui("GEO 优化"),
              ui("访问统计"),
              ui("邮件服务"),
              ui("登录与注册"),
              layoutTabs.sidebar,
              layoutTabs.motion,
              translationMessages[language].languages,
            ][i];
            return (
              <Button
                variant="ghost"
                key={label}
                aria-pressed={tab === i}
                onClick={async () => {
                  if (tab === i) return;
                  if (accessDirty && !(await ask(ui("放弃未保存的配置？"))))
                    return;
                  if (layout) {
                    layoutArea.current?.scrollTo(0, 0);
                    layoutArea.current
                      ?.querySelectorAll(".site-preview, .fields")
                      .forEach((panel) => panel.scrollTo(0, 0));
                  }
                  setAccessDirty(false);
                  mark(!!draft);
                  set(i);
                }}
              >
                <DeskText>{ui(label)}</DeskText>
              </Button>
            );
          },
        )}
      </nav>
      {tab === 13 && (
        <LanguageSettings
          mark={(v) => {
            setAccessDirty(v);
            mark(!!draft || v);
          }}
        />
      )}
      {(tab === 9 || tab === 10) && (
        <AccessSettings
          key={tab}
          mail={tab === 9}
          mark={(v) => {
            setAccessDirty(v);
            mark(!!draft || v);
          }}
        />
      )}
      <div
        ref={layoutArea}
        data-desk-tab={tab}
        style={
          tab === 9 || tab === 10 || tab === 13
            ? { display: "none" }
            : undefined
        }
        className={
          layout
            ? "sheet-scroll settings-layout"
            : "settings-layout site-settings"
        }
      >
        <form
          id="site-settings"
          className={
            layout
              ? "fields"
              : "fields self-start rounded-2xl border bg-card p-5"
          }
          onInvalidCapture={(e) => {
            const node = e.target as HTMLInputElement;
            const page = groups.findIndex((group) =>
              group.some(([field]) => field === node.name),
            );
            if (node.closest("[data-settings-tab]"))
              set(
                Number(
                  node.closest<HTMLElement>("[data-settings-tab]")?.dataset
                    .settingsTab,
                ),
              );
            else if (node.closest(".footer-editor,.bottom-editor")) set(4);
            else if (node.closest(".social-editor")) set(5);
            else if (node.closest(".navigation-editor")) set(6);
            else if (page >= 0) set(page);
            requestAnimationFrame(() => node.focus());
          }}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              if (layout && (v.home_animations ?? true)) {
                try {
                  checkSelection(v.home_motion);
                } catch (error) {
                  set(12);
                  throw error;
                }
              }
              await api("/admin/site", { method: "PUT", body: sitePayload(v) });
              update(null);
              mark(false);
            });
          }}
        >
          {groups.map(
            (fields, i) =>
              !!layout === (i >= 4 && i <= 6) && (
                <fieldset
                  key={i}
                  className={
                    i === 0 || i === 3
                      ? "w-full site-columns space-y-4 @min-[860px]:space-y-0"
                      : "w-full space-y-4"
                  }
                  disabled={busy}
                  hidden={tab !== i}
                >
                  {fields.map(([k, n]) => (
                    <label key={k}>
                      <DeskText>{n}</DeskText>
                      <input
                        type={
                          k === "founded_on"
                            ? "date"
                            : k === "website" || k === "github"
                              ? "url"
                              : "text"
                        }
                        max={
                          k === "founded_on"
                            ? new Date().toISOString().slice(0, 10)
                            : undefined
                        }
                        maxLength={
                          k === "copyright"
                            ? 240
                            : k === "icp_number" || k === "police_number"
                              ? 80
                              : undefined
                        }
                        placeholder={
                          k === "website" || k === "github"
                            ? "https://…"
                            : undefined
                        }
                        required={k === "title"}
                        pattern={
                          k === "website" || k === "github"
                            ? "https://.+"
                            : undefined
                        }
                        name={k}
                        value={v[k] ?? ""}
                        onChange={(e) => change({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  {i === 0 && (
                    <>
                      <small>
                        {ui(
                          "建站日期留空时按最早公开文章计算，首日计 1 天（UTC）。",
                        )}
                      </small>
                      <label>
                        <SettingSwitch
                          name="closed"
                          checked={v.closed}
                          onCheckedChange={(on) => change({ closed: on })}
                        />{" "}
                        <DeskText>{ui("关闭全站评论")}</DeskText>
                      </label>
                      <label>
                        <SettingSwitch
                          checked={!v.registration_closed}
                          onCheckedChange={(on) =>
                            change({ registration_closed: !on })
                          }
                        />{" "}
                        <DeskText>{ui("允许用户注册")}</DeskText>
                      </label>
                      <Link className="action-link" href="/admin/categories">
                        <DeskText>{ui("配置首页推荐分类 ↗")}</DeskText>
                      </Link>
                    </>
                  )}
                  {i === 1 && (
                    <ImageField
                      set={(avatar) => change({ avatar })}
                      name="avatar"
                      title={ui("站主头像")}
                      value={v.avatar}
                    />
                  )}
                  {i === 2 && (
                    <>
                      <div>
                        <label htmlFor="site-brand">
                          <DeskText>{ui("主题色")}</DeskText>
                        </label>
                        <div className="brand-control">
                          <input
                            id="site-brand"
                            name="brand_color"
                            type="color"
                            value={v.brand_color}
                            onChange={(e) =>
                              change({ brand_color: e.target.value })
                            }
                          />
                          <code>{v.brand_color.toUpperCase()}</code>
                          <button
                            type="button"
                            className="action-link"
                            disabled={
                              v.brand_color.toLowerCase() === defaultBrand
                            }
                            onClick={() =>
                              change({ brand_color: defaultBrand })
                            }
                          >
                            <RotateCcw size={14} />
                            <DeskText>{ui("重置为默认色")}</DeskText>
                          </button>
                        </div>
                      </div>
                      <label>
                        <DeskText>{ui("显示模式")}</DeskText>
                        <select
                          name="theme"
                          value={v.theme}
                          onChange={(e) =>
                            change({ theme: e.target.value as Site["theme"] })
                          }
                        >
                          <option value="system">{ui("跟随系统")}</option>
                          <option value="light">{ui("浅色")}</option>
                          <option value="dark">{ui("深色")}</option>
                        </select>
                      </label>
                      <DeskMotionSetting />
                      <ImageField
                        set={(logo_asset_id) => change({ logo_asset_id })}
                        name="logo_asset_id"
                        value={v.logo_asset_id}
                        title="Logo"
                      />
                      <ImageField
                        set={(icon) => change({ icon })}
                        name="icon"
                        value={v.icon}
                        title={ui("站点图标")}
                      />
                      <ImageField
                        set={(home_background_asset_id) =>
                          change({ home_background_asset_id })
                        }
                        name="home_background_asset_id"
                        value={v.home_background_asset_id ?? ""}
                        title={ui("首页背景图")}
                      />
                      <small>
                        {ui(
                          "移除图片可恢复默认山谷图。已发布的自定义首页大屏优先显示。",
                        )}
                      </small>
                    </>
                  )}
                  {[3, 7, 8].includes(i) && (
                    <DiscoveryFields
                      tab={i}
                      value={v.discovery ?? {}}
                      change={(discovery) => change({ discovery })}
                    />
                  )}
                  {i === 3 && (
                    <div>
                      <ImageField
                        set={(share_image_asset_id) =>
                          change({ share_image_asset_id })
                        }
                        name="share_image_asset_id"
                        value={v.share_image_asset_id}
                        title={ui("分享图片")}
                      />
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {ui(
                          "分享网站链接时，支持链接预览的平台会读取这张默认配图。文章优先使用自己的封面，没有封面时使用这张图。",
                        )}
                      </p>
                    </div>
                  )}
                  {i === 4 && (
                    <>
                      <small>
                        {ui(
                          "填写完整备案号后，页脚会显示对应的查询链接。备案号留空可隐藏，版权声明留空时自动显示年份和站点名称。",
                        )}
                      </small>
                      <FooterEditor
                        pages={pages.data ?? []}
                        links={v.footer_links ?? []}
                        onChange={(footer_links) => change({ footer_links })}
                      />
                      <BottomEditor
                        site={v}
                        pages={pages.data ?? []}
                        change={change}
                      />
                    </>
                  )}
                  {i === 5 && (
                    <SocialEditor
                      site={v}
                      onChange={(social_links) => change({ social_links })}
                    />
                  )}
                  {i === 6 && (
                    <NavigationEditor
                      site={v}
                      pages={pages.data ?? []}
                      change={change}
                    />
                  )}
                </fieldset>
              ),
          )}
          {layout && (
            <fieldset
              className="w-full space-y-4"
              data-settings-tab="12"
              disabled={busy}
              hidden={tab !== 12}
            >
              <label>
                <SettingSwitch
                  name="home_animations"
                  checked={v.home_animations ?? true}
                  onCheckedChange={(on) => change({ home_animations: on })}
                />
                <DeskText>{ui("首页动效")}</DeskText>
              </label>
              {(v.home_animations ?? true) ? (
                <MotionSettings
                  value={v.home_motion}
                  change={(home_motion) => change({ home_motion })}
                />
              ) : (
                <small>
                  {ui("关闭后仍可上下翻页，重新开启时沿用原来的动效设置。")}
                </small>
              )}
            </fieldset>
          )}
          {layout && tab === 11 && (
            <fieldset disabled={busy}>
              <SidebarEditor
                site={v}
                change={(sidebar) => change({ sidebar })}
              />
            </fieldset>
          )}
        </form>
        <SitePreview
          site={publishedSite(v, pages.data ?? [])}
          pages={pages.data ?? []}
          tab={tab}
        />
      </div>
      <footer
        style={
          tab === 9 || tab === 10 || tab === 13
            ? { display: "none" }
            : undefined
        }
      >
        {draft && site.version !== v.version ? (
          <p role="alert">
            {ui("站点设置已在其他页面更新。请保留修改内容后重新打开设置。")}
          </p>
        ) : null}
        {dismiss ? (
          <button disabled={busy} onClick={dismiss}>
            {ui("取消")}
          </button>
        ) : (
          <Button
            variant="outline"
            disabled={busy || !draft}
            onClick={async () => {
              if (await ask(ui("确定放弃未保存的站点设置吗？"))) {
                update(null);
                mark(false);
              }
            }}
          >
            <DeskText>{ui("放弃修改")}</DeskText>
          </Button>
        )}
        <button
          className="solid"
          form="site-settings"
          disabled={busy || v.version !== site.version}
        >
          <DeskText>{busy ? ui("保存中…") : ui("保存设置")}</DeskText>
        </button>
      </footer>
    </>
  );
}
function SitePreview({
  site,
  tab,
  pages,
}: {
  site: Site;
  tab: number;
  pages: PageSummary[];
}) {
  const ui = useInterfaceText();

  const title = site.seo_title || site.title;
  const brand = {
    background: site.brand_color,
    color: brandForeground(site.brand_color),
  };
  const terms = useData<import("@/lib/api/types").Term[]>(
    "/blog/terms",
    tab === 4 || tab === 5,
  );
  const articles = useData<Article[]>(
    "/blog/articles?limit=3",
    tab === 4 || tab === 5,
  );
  const friends = useData<Friend[]>("/blog/links", tab === 4 || tab === 5);
  if (tab === 4 || tab === 5)
    return (
      <section className="panel self-start site-preview">
        <h2>
          <DeskText>{ui("页脚预览")}</DeskText>
        </h2>
        <SiteFooter
          site={site}
          friends={friends.data}
          pages={pages}
          terms={terms.data}
          articles={articles.data}
          preview
        />
      </section>
    );
  if (tab === 12) return <MotionGuide />;
  if (tab === 11) return <SidebarPreview site={site} />;
  if (tab === 6)
    return (
      <section className="panel self-start site-preview">
        <h2>
          <DeskText>{ui("顶部导航预览")}</DeskText>
        </h2>
        <SiteNavigation links={site.navigation ?? []} current="" preview />
      </section>
    );
  if (tab === 7 || tab === 8) return <DiscoveryPreview tab={tab} site={site} />;
  if (tab === 3)
    return (
      <section className="panel self-start site-preview">
        <SearchPreview
          title={title}
          description={site.seo_description || site.description}
          hidden={site.discovery?.no_index}
        />
        <h2>
          <DeskText>{ui("分享卡片预览")}</DeskText>
        </h2>
        <div className="share-card">
          {site.share_image_asset_id && (
            <MediaImage
              width={600}
              height={315}
              src={file(site.share_image_asset_id)}
              alt={ui("分享图片预览")}
            />
          )}
          <div className="grid gap-1 p-4">
            <strong>{title}</strong>
            <p className="text-muted-foreground line-clamp-3">
              {site.seo_description || site.description}
            </p>
          </div>
        </div>
        <small>{ui("以首页为例，实际排版和裁切由分享平台决定。")}</small>
      </section>
    );
  return (
    <section className="panel self-start site-preview">
      <h2>
        <DeskText>{tab === 2 ? ui("外观预览") : ui("展示预览")}</DeskText>
      </h2>
      {tab === 2 && (
        <div className="browser-preview">
          <div className="preview-tab">
            {site.icon ? (
              <MediaImage
                src={file(site.icon)}
                width={16}
                height={16}
                alt={ui("浏览器标签页图标")}
              />
            ) : (
              <CoreMark size={16} style={brand} />
            )}
            <span className="truncate">{title}</span>
            <X size={13} className="ml-auto" />
          </div>
          <div className="wordmark">
            {site.logo_asset_id ? (
              <MediaImage
                width={34}
                height={34}
                src={file(site.logo_asset_id)}
                alt={ui("页头 Logo")}
              />
            ) : (
              <CoreMark style={brand} />
            )}
            {site.title}
          </div>
        </div>
      )}
      <div className="rounded-xl p-5" style={brand}>
        <h2>{site.slogan || site.title}</h2>
        <p>{site.subtitle || site.description}</p>
      </div>
      {tab === 2 ? (
        <small>{ui("上方依次预览浏览器标签页、博客页头和主题色。")}</small>
      ) : (
        <div>
          <b>{site.nickname || site.title}</b>
          <p>{site.bio}</p>
          <small>{site.announcement}</small>
        </div>
      )}
    </section>
  );
}

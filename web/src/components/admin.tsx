"use client";
import { ContentTranslation } from "./language-settings";
import { useHydrated } from "@/lib/use-hydrated";
import { useAdminText } from "@/lib/i18n/controls";

import { translation as translationMessagesCatalog } from "@/lib/i18n/catalogs";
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
import { startTransition, useState, useEffect, useRef } from "react";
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
import { Files } from "@/features/media/files";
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
import { useAuthText, usePageLanguage } from "@/lib/i18n/initial";
import {
  admin as adminCatalog,
  common,
  auth,
  navigation as navigationCatalog,
} from "@/lib/i18n/catalogs";
import { Languages } from "lucide-react";
const Writer = dynamic(() => import("./writer").then((m) => m.Writer), {
  loading: function Loading() {
    const ui = useAdminText();
    return <p role="status">{ui("loadingEditor")}</p>;
  },
});
function menu(
  locale: Locale,
  labels: typeof import("@/lib/i18n/messages/zh-CN/navigation.json"),
) {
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
import { useDeskMotion, useDeskPreferences } from "./desk-motion";
import { Overview } from "./overview";
import { Articles, Terms, Comments } from "./management";
import { useQueryClient } from "@tanstack/react-query";
import { ask, useAction, useData, prefetchSection } from "./desk-data";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { Modal } from "./ui/modal";
import { Search, PanelLeft, Layers, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { MediaImage } from "@/components/media-image";
import { file } from "@/lib/media/url";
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
  const ui = useAdminText();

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
        aria-label={ui("searchPostsOrPages")}
        className="command"
        onClick={() => set(true)}
      >
        <Search size={16} />
        <span>{ui("searchPostsOrPages")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <Modal
        open={open}
        title={ui("quickAccess")}
        description={ui("findPostsByTitleOrOpenADashboard")}
        onClose={() => set(false)}
      >
        <input
          placeholder={ui("search2")}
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
  const interactive = useHydrated();
  const [locale, setLocale] = useState(initialLocale);
  usePageLanguage(locale);
  useEffect(() => {
    const root = document.documentElement,
      previous = root.lang;
    root.lang = locale;
    return () => {
      root.lang = previous;
    };
  }, [locale]);
  const ui = useAdminText(locale);

  const [syncing, sync] = useState(false);
  const labels = navigationCatalog.useText(locale).labels;
  const sections: Record<string, string> = {
    "": labels.workspace,
    posts: labels.content,
    settings: labels.system,
  };
  const nav = menu(locale, labels);
  const authLabel = useAuthText(locale)("language");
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
      ? ui("mcpActivity")
      : section === "pages" && id
        ? ui("editPage")
        : section === "posts" && id
          ? id === "new"
            ? ui("writePost")
            : ui("editPost2")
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
  const username = session.data?.username || ui("siteOwner");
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
          <SheetTitle className="sr-only">
            {ui("dashboardNavigation")}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {ui("managePages")}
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
              <Link href="/" title={labels.viewBlog}>
                <ArrowUpRight size={18} />
              </Link>
              <label className="relative grid size-9 shrink-0 place-items-center rounded-full focus-within:ring-2">
                <Languages size={18} aria-hidden />
                <select
                  data-admin-language
                  aria-label={authLabel}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  value={locale}
                  disabled={!interactive || syncing}
                  onChange={async (event) => {
                    const code = event.currentTarget.value;
                    if (!isLocale(code)) return;
                    sync(true);
                    try {
                      await Promise.all([
                        adminCatalog.get(code),
                        common.get(code),
                        auth.get(code),
                        navigationCatalog.get(code),
                      ]);
                      await api("/users/me/languages", {
                        method: "PUT",
                        body: { scope: "admin", locale: code },
                      });
                      startTransition(() => {
                        setLocale(code);
                        router.refresh();
                      });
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
                  aria-label={ui("account") + " " + username}
                  className="account-portrait"
                >
                  {portrait}
                </button>
              </AccountDrawer>
              <button title={ui("signOut")} onClick={logout}>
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
  const ui = useAdminText();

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
              {ui("siteSettings")}
            </>
          ) : (
            <>
              <Sparkles />
              {ui("aiAndMcp")}
            </>
          )
        }
        description={
          site
            ? ui("manageSiteDetailsAppearanceSearchAndAccess")
            : ui("configureModelsAiFeaturesAndToolPermissions")
        }
      >
        {!site && (
          <Link
            className="solid"
            href={page === "mcp" ? "/admin/calls/mcp" : "/admin/calls"}
          >
            <DeskText>
              {page === "mcp"
                ? ui("viewMcpActivity")
                : ui("viewRequestDetails")}
            </DeskText>
            <ArrowUpRight size={16} />
          </Link>
        )}
      </DeskHeading>
      {site ? (
        <SettingsPage mark={(dirty) => guard.setDirty(dirty)} />
      ) : (
        <>
          <nav aria-label={ui("aiAndMcp")} className="flex flex-wrap gap-2">
            {(["ai", "mcp"] as const).map((tab) => (
              <Button key={tab} asChild variant="ghost">
                <Link
                  href={tab === "ai" ? "/admin/ai" : "/admin/ai/mcp"}
                  aria-current={page === tab ? "page" : undefined}
                >
                  <DeskText>
                    {tab === "ai" ? ui("aiSettings") : ui("mcpAccess")}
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
  const ui = useAdminText();

  const locale = useAdminLocale();
  const labels = navigationCatalog.useText(locale);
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
    if (dirty && !(await ask(ui("discardUnsavedSettings")))) return;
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
            {version ? labels("updates") : ui("siteLayout")}
          </SheetTitle>
          <SheetDescription>
            {version
              ? locale === "zh-CN"
                ? admin.updates.description
                : ui("versionAndLicenseDescription")
              : ui("customizeAnimationsSectionsLinksAndDisplayOrder")}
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
  const ui = useAdminText();

  const site = useData<Site>("/admin/site");
  if (!site.data) return site.error ? message(site.error, ui) : ui("loading");
  return <Settings {...props} site={site.data} />;
}
function Settings({
  site,
  mark,
  dismiss,
  layout,
}: SettingsControls & { site: Site }) {
  const ui = useAdminText();

  const pages = useData<PageSummary[]>("/blog/pages", !!layout);
  const language = useAdminLocale();
  const languageLabel =
    translationMessagesCatalog.useText(language)("languages");
  const [tab, set] = useState(
    layout
      ? { navigation: 6, sidebar: 11, motion: 12, footer: 4, social: 5 }[layout]
      : 0,
  );
  const [draft, update] = useState<{ base: Site; value: Site } | null>(null);
  const preferences = useDeskPreferences();
  const changed = !!draft || preferences.dirty;
  const [accessDirty, setAccessDirty] = useState(false);
  const layoutArea = useRef<HTMLDivElement>(null);
  const v = draft?.value ?? site;
  const { busy, run } = useAction();
  useEffect(() => mark(changed || accessDirty), [changed, accessDirty, mark]);
  function change(values: Partial<Site>) {
    const base = draft?.base ?? site;
    const value = { ...v, ...values };
    const dirty = (Object.keys(value) as (keyof Site)[]).some(
      (key) => value[key] !== base[key],
    );
    update(dirty ? { base, value } : null);
    mark(dirty || preferences.dirty);
  }
  const groups = [
    [
      ["title", ui("siteName")],
      ["description", ui("homepageIntroduction")],
      ["announcement", ui("announcement")],
      ["slogan", ui("homepageTagline")],
      ["subtitle", ui("subtitle")],
      ["founded_on", ui("launchDate")],
    ],
    [
      ["nickname", ui("nickname")],
      ["bio", ui("bio2")],
      ["github", "GitHub"],
      ["website", ui("personalWebsite")],
    ],
    [],
    [
      ["seo_title", ui("seoTitle")],
      ["seo_description", ui("seoDescription")],
    ],
    [
      ["icp_number", ui("icpRegistrationNumber")],
      ["police_number", ui("publicSecurityRegistrationNumber")],
      ["copyright", ui("copyright")],
    ],
    [],
    [],
    [],
    [],
  ] as const;
  return (
    <>
      <nav
        data-settings-tabs={layout ? undefined : ""}
        aria-label={layout ? ui("siteLayout") : ui("siteSettings")}
        className={layout ? "bar" : "flex flex-wrap gap-2"}
      >
        {(layout ? [6, 11, 12, 4, 5] : [0, 1, 2, 13, 3, 7, 8, 9, 10]).map(
          (i) => {
            const label = [
              ui("basicSettings"),
              ui("ownerProfile2"),
              ui("appearance"),
              ui("seoSettings"),
              layoutTabs.footer,
              layoutTabs.social,
              layoutTabs.navigation,
              ui("geoSettings"),
              ui("trafficAnalytics"),
              ui("emailService"),
              ui("signInAndRegistration"),
              layoutTabs.sidebar,
              layoutTabs.motion,
              languageLabel,
            ][i];
            return (
              <Button
                variant="ghost"
                key={label}
                aria-pressed={tab === i}
                onClick={async () => {
                  if (tab === i) return;
                  if (
                    accessDirty &&
                    !(await ask(ui("discardUnsavedConfiguration")))
                  )
                    return;
                  if (layout) {
                    layoutArea.current?.scrollTo(0, 0);
                    layoutArea.current
                      ?.querySelectorAll(".site-preview, .fields")
                      .forEach((panel) => panel.scrollTo(0, 0));
                  }
                  setAccessDirty(false);
                  mark(changed);
                  set(i);
                }}
              >
                <DeskText>{ui.label(label)}</DeskText>
              </Button>
            );
          },
        )}
      </nav>
      {tab === 13 && (
        <LanguageSettings
          mark={(v) => {
            setAccessDirty(v);
            mark(changed || v);
          }}
        />
      )}
      {(tab === 9 || tab === 10) && (
        <AccessSettings
          key={tab}
          mail={tab === 9}
          mark={(v) => {
            setAccessDirty(v);
            mark(changed || v);
          }}
        />
      )}
      {[0, 1, 4, 6, 7, 11].includes(tab) && (
        <div className="flex justify-end">
          <ContentTranslation
            key={tab}
            kind={
              tab === 11
                ? "sidebar"
                : tab === 4
                  ? "footer"
                  : tab === 6
                    ? "navigation"
                    : "site"
            }
          />
        </div>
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
            if (
              !changed ||
              busy ||
              v.version !== site.version ||
              (e.nativeEvent as SubmitEvent).submitter?.id !==
                "save-site-settings"
            )
              return;
            run(async () => {
              if (layout && (v.home_animations ?? true)) {
                try {
                  checkSelection(v.home_motion);
                } catch (error) {
                  set(12);
                  throw error;
                }
              }
              if (draft) {
                await api("/admin/site", {
                  method: "PUT",
                  body: sitePayload(v),
                });
                update(null);
              }
              preferences.commit();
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
                        {ui("leaveBlankToCountFromTheEarliestPublic")}
                      </small>
                      <label>
                        <SettingSwitch
                          name="closed"
                          checked={v.closed}
                          onCheckedChange={(on) => change({ closed: on })}
                        />{" "}
                        <DeskText>{ui("disableAllComments")}</DeskText>
                      </label>
                      <label>
                        <SettingSwitch
                          checked={!v.registration_closed}
                          onCheckedChange={(on) =>
                            change({ registration_closed: !on })
                          }
                        />{" "}
                        <DeskText>{ui("allowRegistration")}</DeskText>
                      </label>
                      <Link className="action-link" href="/admin/categories">
                        <DeskText>{ui("chooseFeaturedCategories")}</DeskText>
                      </Link>
                    </>
                  )}
                  {i === 1 && (
                    <ImageField
                      set={(avatar) => change({ avatar })}
                      name="avatar"
                      title={ui("ownerAvatar")}
                      value={v.avatar}
                    />
                  )}
                  {i === 2 && (
                    <>
                      <div>
                        <label htmlFor="site-brand">
                          <DeskText>{ui("themeColor")}</DeskText>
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
                            <DeskText>{ui("resetColor")}</DeskText>
                          </button>
                        </div>
                      </div>
                      <label>
                        <DeskText>{ui("appearance2")}</DeskText>
                        <select
                          name="theme"
                          value={v.theme}
                          onChange={(e) =>
                            change({ theme: e.target.value as Site["theme"] })
                          }
                        >
                          <option value="system">{ui("systemDefault")}</option>
                          <option value="light">{ui("light")}</option>
                          <option value="dark">{ui("dark")}</option>
                        </select>
                      </label>
                      <DeskMotionSetting preferences={preferences} />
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
                        title={ui("siteIcon")}
                      />
                      <ImageField
                        set={(home_background_asset_id) =>
                          change({ home_background_asset_id })
                        }
                        name="home_background_asset_id"
                        value={v.home_background_asset_id ?? ""}
                        title={ui("homepageBackground")}
                      />
                      <small>
                        {ui("removeTheImageToRestoreTheValleyPublished")}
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
                        title={ui("shareImage")}
                      />
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {ui("defaultImageForLinkPreviewsPostCoversTake")}
                      </p>
                    </div>
                  )}
                  {i === 4 && (
                    <>
                      <small>
                        {ui(
                          "completeRegistrationNumbersCreateFooterLinksLeaveBlank",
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
                <DeskText>{ui("homepageEffects")}</DeskText>
              </label>
              {(v.home_animations ?? true) ? (
                <MotionSettings
                  value={v.home_motion}
                  change={(home_motion) => change({ home_motion })}
                />
              ) : (
                <small>
                  {ui("pageNavigationStillWorksWithoutAnimationsYourSettings")}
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
            {ui("settingsChangedElsewhereCopyYourChangesBeforeReopening")}
          </p>
        ) : null}
        {dismiss ? (
          <button disabled={busy} onClick={dismiss}>
            {ui("cancel")}
          </button>
        ) : (
          <Button
            variant="outline"
            disabled={busy || !changed}
            onClick={async () => {
              if (await ask(ui("discardUnsavedSiteSettings"))) {
                update(null);
                preferences.reset();
                mark(false);
              }
            }}
          >
            <DeskText>{ui("discardChanges")}</DeskText>
          </Button>
        )}
        <button
          className="solid"
          form="site-settings"
          id="save-site-settings"
          type="submit"
          disabled={busy || !changed || v.version !== site.version}
        >
          <DeskText>{busy ? ui("saving") : ui("saveSettings")}</DeskText>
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
  const ui = useAdminText();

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
          <DeskText>{ui("footerPreview")}</DeskText>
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
          <DeskText>{ui("navigationPreview")}</DeskText>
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
          <DeskText>{ui("shareCardPreview")}</DeskText>
        </h2>
        <div className="share-card">
          {site.share_image_asset_id && (
            <MediaImage
              width={600}
              height={315}
              src={file(site.share_image_asset_id)}
              alt={ui("shareImagePreview")}
            />
          )}
          <div className="grid gap-1 p-4">
            <strong>{title}</strong>
            <p className="text-muted-foreground line-clamp-3">
              {site.seo_description || site.description}
            </p>
          </div>
        </div>
        <small>{ui("homepageExampleLayoutAndCroppingDependOnThe")}</small>
      </section>
    );
  return (
    <section className="panel self-start site-preview">
      <h2>
        <DeskText>
          {tab === 2 ? ui("appearancePreview") : ui("displayPreview")}
        </DeskText>
      </h2>
      {tab === 2 && (
        <div className="browser-preview">
          <div className="preview-tab">
            {site.icon ? (
              <MediaImage
                src={file(site.icon)}
                width={16}
                height={16}
                alt={ui("browserTabIcon")}
              />
            ) : (
              <CoreMark size={16} />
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
                alt={ui("headerLogo")}
              />
            ) : (
              <CoreMark />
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
        <small>{ui("browserTabHeaderAndThemeColorPreviews")}</small>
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

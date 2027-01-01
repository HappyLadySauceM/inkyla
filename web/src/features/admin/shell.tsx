"use client";
import { useHydrated } from "@/lib/use-hydrated";
import { useAdminText } from "@/lib/i18n/controls";

import { AdminLanguage } from "@/lib/i18n/admin";
import { tip } from "@/components/ui/tips";
import { CoreMark } from "@/components/brand";
import { Avatar } from "@/components/profile-card";
import { AccountDrawer } from "@/components/reader";
import { usePublicProfile } from "@/components/profile-hover";
import { Users, Link2 } from "lucide-react";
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
import { ShieldCheck } from "lucide-react";
import { api, message } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import type { Article } from "@/lib/api/types";
import { SafeLink as Link, useGuard } from "@/components/providers";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageAdmin } from "@/components/page-admin";
import type { AdminExtensionV1 } from "@/extensions/contracts";
import { admin as extension } from "@site/admin";
import { OpenLicense } from "@/components/feature-hint";
import { isLocale, locales, localeNames, type Locale } from "@/lib/i18n/locale";
import { useAuthText, usePageLanguage } from "@/lib/i18n/initial";
import {
  admin as adminCatalog,
  common,
  auth,
  navigation as navigationCatalog,
} from "@/lib/i18n/catalogs";
import { Languages } from "lucide-react";
import { DeskTitle } from "@/components/desk-heading";
import { useDeskMotion } from "@/components/desk-motion";

import { useQueryClient } from "@tanstack/react-query";
import { useData, prefetchSection } from "@/lib/api/desk";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Modal } from "@/components/ui/modal";
import { Search, PanelLeft, Layers } from "lucide-react";
import { useRouter } from "next/navigation";
import { PreferencesDrawer, type Preferences } from "./preferences";
import type { ReactNode } from "react";
const admin: AdminExtensionV1 = extension;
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
  children,
}: {
  section: string;
  id?: string;
  initialLocale: Locale;
  children?: ReactNode;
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
      <Link
        href="/admin"
        className="desk-brand"
        aria-label={labels.blogAdmin + " inkyla"}
      >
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
              {section === "pages" ? (
                <PageAdmin id={id} layout={show} />
              ) : (
                children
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

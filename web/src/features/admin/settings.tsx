"use client";
import { ContentTranslation } from "@/components/language-settings";
import { useAdminText } from "@/lib/i18n/controls";

import { translation as translationMessagesCatalog } from "@/lib/i18n/catalogs";
import { useAdminLocale } from "@/lib/i18n/admin";
import { CoreMark } from "@/components/brand";
import { SettingSwitch } from "@/components/ui/setting-switch";
import {
  SocialEditor,
  FooterEditor,
  BottomEditor,
} from "@/components/footer-editor";
import type { Friend } from "@/lib/api/types";
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { AccessSettings } from "@/components/security-admin";
import { api, message } from "@/lib/api/client";
import type { Article, Site } from "@/lib/api/types";
import { SafeLink as Link } from "@/components/providers";
import { checkSelection } from "@site/motion";
import {
  DeskMotionSetting,
  MotionGuide,
  MotionSettings,
} from "@/components/motion-settings";
import { SidebarEditor, SidebarPreview } from "@/components/sidebar-editor";
import { ImageField } from "@/components/image-field";
import {
  DiscoveryFields,
  DiscoveryPreview,
  SearchPreview,
} from "@/components/discovery-settings";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavigation } from "@/components/site-navigation";
import {
  publishedSite,
  layoutTabs,
  type LayoutTab,
  sitePayload,
} from "@/lib/pages";
import type { PageSummary } from "@/lib/api/types";
import { NavigationEditor } from "@/components/footer-editor";
import { LanguageSettings } from "@/components/language-settings";
import { DeskText } from "@/components/desk-heading";
import { useDeskPreferences } from "@/components/desk-motion";

import { useData } from "@/lib/api/desk";
import { ask, useAction } from "@/components/desk-data";
import { RotateCcw, X } from "lucide-react";
import { MediaImage } from "@/components/media-image";
import { file } from "@/lib/media/url";
import { brandForeground } from "@/lib/brand";
type MarkChanged = (changed: boolean) => void;
const defaultBrand = "#425aef";
type SettingsControls = {
  layout?: LayoutTab;
  mark: MarkChanged;
  dismiss?: () => void;
};
export function SettingsPage(props: SettingsControls) {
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

"use client";
import { useSettingsText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { SettingSwitch } from "./ui/setting-switch";
import type { Site, Discovery } from "@/lib/api/types";
import type { Note } from "@/lib/notebook";
import { graph, searchTitle } from "@/lib/discovery";
import { useData } from "@/lib/api/desk";

import { ChartNoAxesCombined, Globe, Search } from "lucide-react";

export function DiscoveryFields({
  tab,
  value: d,
  change,
}: {
  tab: number;
  value: Discovery;
  change: (v: Discovery) => void;
}) {
  const ui = useSettingsText();

  function toggle(
    key:
      "no_index" | "geo_enabled" | "block_ai" | "llms_enabled" | "ga_enabled",
    label: string,
    hint: string,
  ) {
    const inverse = key === "no_index";
    return (
      <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
        <div>
          <b className="text-sm">
            <DeskText>{label}</DeskText>
          </b>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>
        </div>
        <SettingSwitch
          aria-label={label}
          checked={!!d[key] !== inverse}
          onCheckedChange={(on) => change({ ...d, [key]: on !== inverse })}
        />
      </div>
    );
  }
  function field(
    key: keyof Discovery,
    label: string,
    placeholder: string,
    pattern?: string,
  ) {
    return (
      <label>
        <DeskText>{label}</DeskText>
        <input
          placeholder={placeholder}
          pattern={pattern}
          maxLength={pattern ? 256 : 200}
          required={key === "measurement_id" && d.ga_enabled}
          value={String(d[key] ?? "")}
          onChange={(e) => change({ ...d, [key]: e.target.value })}
        />
      </label>
    );
  }
  const code = "[A-Za-z0-9_.=\\-]{1,256}";
  return (
    <div
      data-settings-tab={tab}
      className={tab === 7 ? "geo-fields" : "space-y-4"}
    >
      {tab === 3 ? (
        <>
          {toggle(
            "no_index",
            ui("allowSearchIndexing"),
            ui("disablingAddsNoindexToTheSiteAndClears"),
          )}
          {field("title_template", ui("pageTitleTemplate"), "{title} · {site}")}
          <p className="text-xs text-muted-foreground">
            {ui("use")} {"{title}"} {ui("forTheContentTitleAnd")}
            {"{site}"} {ui("forTheSiteNameLeaveBlankForThe")}
          </p>
          <details className="rounded-xl border p-4">
            <summary>
              <DeskText>{ui("siteVerification")}</DeskText>
            </summary>
            <div className="mt-4 space-y-4">
              {field(
                "google_verification",
                "Google Search Console",
                ui("verificationCodeOnly"),
                code,
              )}
              {field(
                "bing_verification",
                ui("bingWebmasterTools"),
                ui("verificationCodeOnly"),
                code,
              )}
              {field(
                "baidu_verification",
                ui("baiduSearchResourcePlatform"),
                ui("verificationCodeOnly"),
                code,
              )}
            </div>
          </details>
        </>
      ) : tab === 7 ? (
        <>
          {toggle(
            "geo_enabled",
            ui("structuredData"),
            ui("generateJsonLdForTheSiteAuthorAnd"),
          )}
          {field("entity", ui("siteIdentity"), ui("defaultsToTheSiteName"))}
          {field("author", ui("authorName"), ui("defaultsToTheOwnerNickname"))}
          {field(
            "expertise",
            ui("expertise"),
            ui("forExampleWebDevelopmentOrSoftwareArchitecture"),
          )}
          <label>
            <DeskText>{ui("authorBio")}</DeskText>
            <textarea
              className="w-full"
              maxLength={2000}
              rows={3}
              placeholder={ui("defaultsToTheOwnerBio")}
              value={d.introduction || ""}
              onChange={(e) => change({ ...d, introduction: e.target.value })}
            />
          </label>
          <label>
            <DeskText>{ui("identityLinks")}</DeskText>
            <textarea
              className="w-full"
              rows={3}
              placeholder={ui("onePublicHttpsAddressPerLine")}
              value={d.same_as?.join("\n") || ""}
              onChange={(e) =>
                change({ ...d, same_as: e.target.value.split("\n") })
              }
            />
          </label>
          {toggle(
            "block_ai",
            ui("restrictAiCrawlers"),
            ui("claudeCrawlersAreAlwaysBlockedThisOptionAlso"),
          )}
          {toggle(
            "llms_enabled",
            ui("generateLlmsTxt"),
            ui("listIndexablePublicPagesDisabledIfIndexingIs"),
          )}
        </>
      ) : (
        <>
          {toggle(
            "ga_enabled",
            "Google Analytics 4",
            ui("trackPublicPageViewsDirectlyCheckPrivacyNotice"),
          )}
          {field(
            "measurement_id",
            ui("measurementId"),
            "G-XXXXXXXXXX",
            "G-[A-Z0-9]{4,24}",
          )}
          <p className="text-sm leading-6 text-muted-foreground">
            {ui("copyOnlyTheIdFromGoogleAnalyticsWeb")}
          </p>
        </>
      )}
    </div>
  );
}

export function SearchPreview({
  title,
  description,
  hidden,
  path = "/",
}: {
  title: string;
  description: string;
  hidden?: boolean;
  path?: string;
}) {
  const ui = useSettingsText();

  return (
    <div className="mb-5 space-y-2 border-b pb-5 [overflow-wrap:anywhere]">
      <h2 className="flex items-center gap-2">
        <Search size={16} />
        {ui("searchPreview")}
      </h2>
      <small>{hidden ? ui("indexingDisabled") : path}</small>
      <div className="line-clamp-2 text-lg text-blue-600 dark:text-blue-300">
        {title}
      </div>
      <p className="line-clamp-3 text-sm text-muted-foreground">
        {description || ui("noDescription")}
      </p>
    </div>
  );
}
export function DiscoveryPreview({ site, tab }: { site: Site; tab: number }) {
  const ui = useSettingsText();

  const d = site.discovery;
  const root = typeof window === "undefined" ? "" : window.location.origin;
  const valid = /^G-[A-Z0-9]{4,24}$/.test(d?.measurement_id || "");
  return (
    <section className="panel site-preview min-w-0 self-start space-y-4">
      {tab === 8 ? (
        <>
          <h2 className="flex items-center gap-2">
            <ChartNoAxesCombined size={18} />
            {ui("analyticsSettings")}
          </h2>
          <b className="text-primary">
            {!d?.ga_enabled
              ? ui("closed")
              : valid
                ? ui("validMeasurementId")
                : ui("checkTheMeasurementId")}
          </b>
          <p>{ui("tracksPublicContentOnlyExcludesSearchProfilesAccounts")}</p>
          <a
            className="text-primary"
            href="https://analytics.google.com/"
            target="_blank"
            rel="noreferrer"
          >
            {ui("openGoogleAnalytics")}
          </a>
        </>
      ) : (
        <>
          <h2 className="flex items-center gap-2">
            <Globe size={18} />
            {ui("homepageStructuredDataPreview")}
          </h2>
          {!d?.geo_enabled || d.no_index ? (
            <p>{ui("structuredDataIsDisabled")}</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-xl bg-muted p-4 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
              {JSON.stringify(
                graph(site, root, root + "/", site.title, site.description),
                null,
                2,
              )}
            </pre>
          )}
          <div className="flex flex-wrap gap-4 text-primary">
            {[
              "robots.txt",
              "sitemap.xml",
              ...(d?.llms_enabled && !d.block_ai && !d.no_index
                ? ["llms.txt"]
                : []),
            ].map((path) => (
              <a key={path} href={"/" + path} target="_blank" rel="noreferrer">
                {path} ↗
              </a>
            ))}
          </div>
          <small>{ui("linksShowSavedSettings")}</small>
        </>
      )}
    </section>
  );
}

export function ArticleSearch({
  value: v,
  change,
}: {
  value: Note;
  change: (p: Partial<Note>) => void;
}) {
  const ui = useSettingsText();

  const site = useData<Site>("/admin/site").data;
  const title = v.seo_title || v.title || ui("postTitle");
  return (
    <details className="rounded-xl border p-4">
      <summary>{ui("seoSettings2")}</summary>
      <div className="mt-4 space-y-4">
        <label>
          <DeskText>{ui("seoTitle")}</DeskText>
          <input
            maxLength={200}
            placeholder={v.title || ui("usePostTitle")}
            value={v.seo_title}
            onChange={(e) => change({ seo_title: e.target.value })}
          />
        </label>
        <label>
          <DeskText>{ui("seoDescription")}</DeskText>
          <textarea
            className="w-full"
            maxLength={2000}
            placeholder={ui("preferPostSummary")}
            rows={3}
            value={v.seo_description}
            onChange={(e) => change({ seo_description: e.target.value })}
          />
        </label>
        <label>
          <SettingSwitch
            checked={!v.no_index}
            onCheckedChange={(on) => change({ no_index: !on })}
          />
          <DeskText>{ui("allowSearchIndexing")}</DeskText>
        </label>
        <SearchPreview
          path={"/posts/" + (v.slug || "…")}
          title={site ? searchTitle(site, title) : title}
          description={
            v.seo_description ||
            v.summary ||
            site?.seo_description ||
            site?.description ||
            ""
          }
          hidden={v.no_index || site?.discovery?.no_index}
        />
      </div>
    </details>
  );
}

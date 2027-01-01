import { useSettingsText } from "@/lib/i18n/controls";
import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, RotateCcw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { SidebarItem, Site, Article, Term } from "@/lib/api/types";
import { cards, locations, icons, newCard, defaults } from "@/lib/sidebar";
import { controls } from "./footer-editor";
import { ImageField } from "./image-field";
import { SettingSwitch } from "./ui/setting-switch";
import { Button } from "./ui/button";
import { Rail } from "./blog-home";
import { useData } from "@/lib/api/desk";
import { ask } from "./desk-data";

function options(
  ui: ReturnType<typeof useSettingsText>,
  values: Record<string, string>,
) {
  return Object.entries(values).map(([k, v]) => (
    <option key={k} value={k}>
      {ui.label(v)}
    </option>
  ));
}
export function SidebarEditor({
  site,
  change,
}: {
  site: Site;
  change: (items: SidebarItem[]) => void;
}) {
  const ui = useSettingsText();

  const rows = site.sidebar ?? defaults;
  const [open, setOpen] = useState("");
  const terms = useData<Term[]>("/blog/terms");
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b>
          {ui("sidebarWidgets")} {rows.length}/24
        </b>
        <Button
          type="button"
          variant="ghost"
          onClick={async () => {
            if (await ask(ui("restoreTheFiveDefaultWidgetsSaveSettingsTo"))) {
              setOpen("");
              change(defaults);
            }
          }}
        >
          <RotateCcw />
          <DeskText>{ui("restoreDefaults")}</DeskText>
        </Button>
      </div>
      <small>{ui("dragOrUseTheArrowsToReorderDisable")}</small>
      {rows.map((w, i) => {
        const { buttons, drop } = controls(ui, rows, i, change, "sidebar");
        const expanded = w.id === open;
        return (
          <div
            key={w.id}
            {...drop}
            data-desk-item
            className="min-w-0 rounded-xl border bg-card p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="flex min-w-24 flex-1 items-center gap-1 text-left text-sm font-medium"
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? "" : w.id)}
              >
                <ChevronDown
                  size={16}
                  className={expanded ? "rotate-180" : ""}
                />
                <span className="truncate">
                  <DeskText>{w.title || ui.label(cards[w.type])}</DeskText>
                </span>
              </button>
              <SettingSwitch
                aria-label={ui("show") + ui.label(cards[w.type])}
                checked={!w.disabled}
                onCheckedChange={(v) =>
                  change(
                    rows.map((x) => (x === w ? { ...w, disabled: !v } : x)),
                  )
                }
              />
              {buttons}
            </div>
            {expanded && (
              <Fields
                w={w}
                terms={terms.data ?? []}
                patch={(values) =>
                  change(rows.map((x) => (x === w ? { ...w, ...values } : x)))
                }
              />
            )}
          </div>
        );
      })}
      <label>
        <DeskText>{ui("addWidget")}</DeskText>
        <select
          value=""
          disabled={rows.length >= 24}
          onChange={(e) => {
            const item = newCard(
              e.target.value as SidebarItem["type"],
              crypto.randomUUID(),
            );
            change([...rows, item]);
            setOpen(item.id);
          }}
        >
          <option disabled value="">
            {ui("chooseWidgetType")}
          </option>
          {options(ui, cards)}
        </select>
      </label>
    </div>
  );
}
function Fields({
  w,
  terms,
  patch,
}: {
  w: SidebarItem;
  terms: Term[];
  patch: (p: Partial<SidebarItem>) => void;
}) {
  const ui = useSettingsText();

  const field = (
    key: keyof SidebarItem,
    label: string,
    maxLength = 60,
    placeholder = "",
  ) => (
    <label>
      <DeskText>{label}</DeskText>
      <input
        maxLength={maxLength}
        value={String(w[key] ?? "")}
        placeholder={placeholder}
        onChange={(e) => patch({ [key]: e.target.value })}
      />
    </label>
  );
  const select = (
    key: keyof SidebarItem,
    label: string,
    values: Record<string, string>,
  ) => (
    <label>
      <DeskText>{label}</DeskText>
      <select
        value={String(w[key] ?? "")}
        onChange={(e) => patch({ [key]: e.target.value })}
      >
        {options(ui, values)}
      </select>
    </label>
  );
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => (
    <div className="flex items-center gap-2 text-sm">
      <SettingSwitch aria-label={label} checked={on} onCheckedChange={set} />
      <DeskText>{label}</DeskText>
    </div>
  );
  const switches = (
    values: Record<string, string>,
    key: "hide" | "exclude" = "hide",
  ) => (
    <div className="flex flex-wrap gap-x-4">
      {Object.entries(values).map(([k, label]) => {
        const list = w[key] ?? [];
        return (
          <div key={k}>
            {toggle(ui.label(label), !list.includes(k), (v) =>
              patch({ [key]: v ? list.filter((x) => x !== k) : [...list, k] }),
            )}
          </div>
        );
      })}
    </div>
  );
  const image = (title: string, key: "avatar" | "image" = "image") => (
    <ImageField
      title={title}
      name="sidebar"
      value={w[key] ?? ""}
      set={(v) => patch({ [key]: v })}
    />
  );
  const links = w.links ?? [];
  return (
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 border-t pt-3">
      {w.title && w.title !== cards[w.type] && <b>{ui.label(cards[w.type])}</b>}
      {field("title", ui("widgetTitle"), 60, ui("leaveBlankToHideTitle"))}
      {select("icon", ui("titleIcon"), { "": ui("default"), ...icons })}
      {w.type === "profile" && (
        <>
          {toggle(ui("useOwnerProfile"), !w.custom, (v) =>
            patch({ custom: !v }),
          )}
          {w.custom && (
            <>
              {image(ui("profileAvatar"), "avatar")}
              {field("nickname", ui("nickname"), 240)}
              {field("bio", ui("bio2"), 240)}
              {field("github", "GitHub", 500, "https://…")}
              {field("website", ui("personalWebsite"), 500, "https://…")}
            </>
          )}
          {select("background", ui("backgroundStyle"), {
            "": ui("default"),
            solid: ui("solid"),
            gradient: ui("gradient"),
            image: ui("image"),
          })}
          {w.background === "image" && image(ui("backgroundImage"))}
          {(w.background === "solid" || w.background === "gradient") && (
            <label>
              <DeskText>{ui("backgroundColor")}</DeskText>
              <input
                type="color"
                value={w.color || "#548cff"}
                onChange={(e) => patch({ color: e.target.value })}
              />
            </label>
          )}
          {w.background === "gradient" && (
            <label>
              <DeskText>{ui("endColor")}</DeskText>
              <input
                type="color"
                value={w.end_color || "#4158e8"}
                onChange={(e) => patch({ end_color: e.target.value })}
              />
            </label>
          )}
          {switches({
            avatar: ui("avatar"),
            name: ui("nickname"),
            bio: ui("bio2"),
            archives: ui("postCount"),
            categories: ui("categoryCount"),
            tags: ui("tagCount"),
            github: "GitHub",
            website: ui("personalWebsite"),
            button: ui("bottomButton"),
          })}
          {!w.hide?.includes("button") && (
            <>
              {field("button", ui("buttonText"), 60, ui("subscribeViaRss"))}
              {field("url", ui("buttonUrl"), 1000, "/rss.xml")}
            </>
          )}
        </>
      )}
      {["recent", "archives", "tags"].includes(w.type) && (
        <label>
          <DeskText>{ui("numberToShow0ForAll")}</DeskText>
          <input
            type="number"
            min={0}
            max={100}
            value={w.limit || ""}
            placeholder={ui("all")}
            onChange={(e) => patch({ limit: Number(e.target.value) })}
          />
        </label>
      )}
      {w.type === "tags" && (
        <>
          {select("sort", ui("sort"), {
            "": ui("defaultOrder"),
            count: ui("mostPostsFirst"),
            name: ui("name"),
          })}
          {switches({ color: ui("coloredTags") })}
          <label>
            <DeskText>{ui("tagsBlankForAll")}</DeskText>
            <select
              multiple
              value={w.tags ?? []}
              onChange={(e) =>
                patch({
                  tags: Array.from(e.target.selectedOptions, (o) => o.value),
                })
              }
            >
              {terms
                .filter((t) => t.kind === "tags")
                .map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={() => patch({ tags: [] })}
          >
            <DeskText>{ui("clearFilters")}</DeskText>
          </Button>
        </>
      )}
      {w.type === "recent" && (
        <>
          <label>
            <DeskText>{ui("category")}</DeskText>
            <select
              value={w.category ?? ""}
              onChange={(e) => patch({ category: e.target.value })}
            >
              <option value="">{ui("allCategories")}</option>
              {terms
                .filter((t) => t.kind === "categories")
                .map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          {switches({ cover: ui("showCovers") })}
          {toggle(ui("showDates"), !!w.show_date, (show_date) =>
            patch({ show_date }),
          )}
        </>
      )}
      {w.type === "archives" && (
        <>
          {toggle(ui("groupByYear"), !!w.yearly, (yearly) => patch({ yearly }))}
          {switches({ count: ui("showPostCount") })}
        </>
      )}
      {w.type === "stats" &&
        switches({
          posts: ui("totalPosts"),
          days: ui("daysOnline"),
          words: ui("wordCount"),
        })}
      {w.type === "markdown" && (
        <label>
          <DeskText>{ui("markdownContent")}</DeskText>
          <textarea
            rows={8}
            maxLength={10000}
            value={w.markdown ?? ""}
            placeholder={ui("supportsMarkdownHtmlIsNotExecuted")}
            onChange={(e) => patch({ markdown: e.target.value })}
          />
        </label>
      )}
      {w.type === "image" && (
        <>
          {image(ui("cardImage"))}
          {field("alt", ui("imageDescription"), 240)}
          {field(
            "url",
            ui("destination3"),
            1000,
            ui("optionalSitePathOrHttpsUrl"),
          )}
        </>
      )}
      {w.type === "links" && (
        <>
          {links.map((l, i) => {
            const { buttons, drop } = controls(
              ui,
              links,
              i,
              (links) => patch({ links }),
              "sidebar-links",
            );
            return (
              <div
                key={i}
                {...drop}
                className="grid gap-2 rounded-lg border p-3"
              >
                {buttons}
                {(["label", "url"] as const).map((k) => (
                  <label key={k}>
                    <DeskText>
                      {k === "label"
                        ? ui("linkName")
                        : ui("sitePathOrHttpsUrl")}
                    </DeskText>
                    <input
                      required
                      maxLength={k === "label" ? 60 : 1000}
                      value={l[k]}
                      onChange={(e) =>
                        patch({
                          links: links.map((a, j) =>
                            j === i ? { ...a, [k]: e.target.value } : a,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            disabled={links.length >= 24}
            onClick={() => patch({ links: [...links, { label: "", url: "" }] })}
          >
            <DeskText>{ui("addLink2")}</DeskText>
          </Button>
        </>
      )}
      <b className="border-t pt-3">
        <DeskText>{ui("displayLocation")}</DeskText>
      </b>
      {switches(locations, "exclude")}
      <label>
        <DeskText>{ui("devices")}</DeskText>
        <select
          value={w.mobile_only ? "mobile" : w.desktop_only ? "desktop" : ""}
          onChange={(e) =>
            patch({
              mobile_only: e.target.value === "mobile",
              desktop_only: e.target.value === "desktop",
            })
          }
        >
          {options(ui, {
            "": ui("allDevices"),
            desktop: ui("desktopOnly"),
            mobile: ui("mobileOnly"),
          })}
        </select>
      </label>
    </div>
  );
}
export function SidebarPreview({ site }: { site: Site }) {
  const ui = useSettingsText();

  const [page, setPage] = useState("home");
  const [mobile, setMobile] = useState(false);
  const terms = useData<Term[]>("/blog/terms");
  const posts = useQuery({
    queryKey: ["/blog/articles?directory=1"],
    queryFn: async ({ signal }) => {
      const all: Article[] = [];
      for (;;) {
        const batch = await api<Article[]>(
          "/blog/articles?directory=1&offset=" + all.length,
          { signal },
        );
        all.push(...batch);
        if (batch.length < 1000) return all;
      }
    },
  });
  return (
    <section className="site-preview panel self-start sidebar-panel">
      <h2>
        <DeskText>{ui("sidebarPreview")}</DeskText>
      </h2>
      <div className="flex gap-2">
        <select
          aria-label={ui("previewPage")}
          value={page}
          onChange={(e) => setPage(e.target.value)}
        >
          {options(ui, locations)}
        </select>
        <select
          aria-label={ui("previewDevice")}
          value={mobile ? "mobile" : "desktop"}
          onChange={(e) => setMobile(e.target.value === "mobile")}
        >
          {options(ui, { desktop: ui("desktop"), mobile: ui("mobile") })}
        </select>
      </div>
      {terms.error || posts.error ? (
        <p>{ui("unableToLoadPreview")}</p>
      ) : !terms.data || !posts.data ? (
        <p>{ui("loading")}</p>
      ) : (
        <div
          className="journal sidebar-preview"
          style={{ width: mobile ? 350 : 296 }}
        >
          <div inert data-empty={ui("emptyWidgetPreview")}>
            <Rail
              site={site}
              names={terms.data}
              all={posts.data}
              preview={{ page, mobile }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

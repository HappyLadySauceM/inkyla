import { useSettingsText } from "@/lib/i18n/controls";
import { DeskText } from "@/components/desk-heading";
import { SettingSwitch } from "./ui/setting-switch";
import { useState } from "react";
import {
  builtins,
  defaultNav,
  navigationGroups,
  linksPageID,
} from "@/lib/pages";
import type { PageSummary, SiteLink } from "@/lib/api/types";
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from "lucide-react";
import type { Site, Social } from "@/lib/api/types";
import { platforms, socialLinks } from "./social";
import { Button } from "./ui/button";

function move<T>(rows: T[], from: number, to: number) {
  const copy = rows.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}
export function controls<T>(
  ui: ReturnType<typeof useSettingsText>,
  rows: T[],
  i: number,
  set: (rows: T[]) => void,
  kind: string,
) {
  const mime = "application/x-" + kind;
  return {
    drop: {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes(mime)) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(mime)) return;
        e.preventDefault();
        e.stopPropagation();
        const from = Number(e.dataTransfer.getData(mime));
        if (
          Number.isInteger(from) &&
          from >= 0 &&
          from < rows.length &&
          from !== i
        )
          set(move(rows, from, i));
      },
    },
    buttons: (
      <div className="flex items-center gap-1">
        <span
          draggable
          title={ui("dragToReorder")}
          className="cursor-grab p-1"
          onDragStart={(e) => e.dataTransfer.setData(mime, String(i))}
        >
          <GripVertical size={16} />
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui("moveUp")}
          disabled={!i}
          onClick={() => set(move(rows, i, i - 1))}
        >
          <ArrowUp />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui("moveDown")}
          disabled={i === rows.length - 1}
          onClick={() => set(move(rows, i, i + 1))}
        >
          <ArrowDown />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui("remove")}
          className="text-destructive"
          onClick={() => set(rows.filter((_, j) => i !== j))}
        >
          <Trash2 />
        </Button>
      </div>
    ),
  };
}
export function SocialEditor({
  site,
  onChange,
}: {
  site: Site;
  onChange: (value: Social[]) => void;
}) {
  const ui = useSettingsText();

  const rows = socialLinks(site);
  return (
    <div className="social-editor grid w-full gap-3">
      <div className="flex items-center justify-between">
        <strong>{ui("socialMedia")}</strong>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={rows.length >= 24}
          onClick={() =>
            onChange([
              ...rows,
              { platform: "custom", url: "", label: "", enabled: true },
            ])
          }
        >
          <DeskText>{ui("addSocialProfile")}</DeskText>
        </Button>
      </div>
      <small>{ui("dragOrUseTheArrowsToReorderIcons")}</small>
      {rows.map((item, i) => {
        const { drop, buttons } = controls(ui, rows, i, onChange, "social");
        const update = (value: Partial<Social>) =>
          onChange(rows.map((v, j) => (j === i ? { ...v, ...value } : v)));
        const [name, Icon] = platforms[item.platform];
        return (
          <div
            key={i}
            {...drop}
            data-desk-item
            className="grid gap-2 rounded-xl border bg-muted/30 p-3"
          >
            <div className="flex flex-wrap items-center justify-between">
              <label style={{ width: "auto", margin: 0 }}>
                <SettingSwitch
                  checked={item.enabled}
                  onCheckedChange={(on) => update({ enabled: on })}
                />{" "}
                <DeskText>{ui("show")}</DeskText>
              </label>
              {buttons}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label>
                <Icon className="mr-1 inline" />
                <DeskText>{ui("platform")}</DeskText>
                <select
                  value={item.platform}
                  onChange={(e) => {
                    const platform = e.target.value as Social["platform"];
                    update({
                      platform,
                      label:
                        !item.label || item.label === name
                          ? platforms[platform][0]
                          : item.label,
                      url:
                        platform === "rss"
                          ? "/rss.xml"
                          : item.url === "/rss.xml" ||
                              item.platform === "email" ||
                              platform === "email"
                            ? ""
                            : item.url,
                    });
                  }}
                >
                  {Object.entries(platforms).map(([key, [label]]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <DeskText>{ui("displayName")}</DeskText>
                <input
                  required
                  maxLength={60}
                  value={item.label}
                  onChange={(e) => update({ label: e.target.value })}
                />
              </label>
            </div>
            <label>
              <DeskText>
                {item.platform === "email"
                  ? ui("emailAddress")
                  : ui("destination")}
              </DeskText>
              <input
                required
                maxLength={item.platform === "email" ? 254 : 1000}
                type={item.platform === "email" ? "email" : "text"}
                pattern={
                  item.platform === "email"
                    ? undefined
                    : "(?:https://.+|/(?!/).*)"
                }
                placeholder={
                  item.platform === "email"
                    ? "hello@example.com"
                    : ui("httpsLinkOrPathStartingWith")
                }
                value={item.url}
                onChange={(e) => update({ url: e.target.value })}
              />
            </label>
          </div>
        );
      })}
    </div>
  );
}

type Links = Site["footer_links"];
export function FooterEditor({
  pages,
  links,
  onChange,
}: {
  pages: PageSummary[];
  links: Links;
  onChange: (links: Links) => void;
}) {
  const ui = useSettingsText();

  const groups = Array.from(new Set(links.map((v) => v.group)), (key) =>
    links.filter((v) => v.group === key),
  );
  const save = (next: Links[]) => onChange(next.flat());
  const add = (group: string) =>
    onChange([...links, { group, label: "", url: "" }]);
  const full = links.length >= 41;
  return (
    <div className="footer-editor grid w-full gap-3 border-t pt-5">
      <div className="flex items-center justify-between">
        <strong>{ui("footerLinks")}</strong>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={full}
          onClick={() => add(links.at(-1)?.group ?? "")}
        >
          <DeskText>{ui("addLink2")}</DeskText>
        </Button>
      </div>
      <small>{ui("matchingGroupsShareAColumnDragOrUse")}</small>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={full}
          onClick={() => {
            let n = groups.length + 1;
            while (links.some((v) => v.group === ui("group") + " " + n)) n++;
            add(ui("group") + " " + n);
          }}
        >
          <DeskText>{ui("newGroup")}</DeskText>
        </Button>
      </div>
      {groups.map((rows, i) => {
        const { buttons, drop } = controls(ui, groups, i, save, "groups");
        const replace = (list: Links) =>
          save(groups.map((g, k) => (k === i ? list : g)));
        return (
          <div
            key={i}
            {...drop}
            data-desk-item
            className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3"
          >
            <div className="flex flex-wrap items-center justify-between">
              <strong>
                {ui("page")} {i + 1} {ui("column")}
              </strong>
              {buttons}
            </div>
            <label>
              <DeskText>{ui("group")}</DeskText>
              <input
                maxLength={30}
                placeholder={ui("groupNameOptional")}
                value={rows[0].group}
                onChange={(e) =>
                  replace(rows.map((v) => ({ ...v, group: e.target.value })))
                }
              />
            </label>
            {rows.map((v, j) => {
              const order = controls(ui, rows, j, replace, "links-" + i);
              return (
                <div key={j} {...order.drop} className="border-t pt-2">
                  <div className="flex flex-wrap items-center justify-between">
                    <small>
                      {ui("link2")} {j + 1}
                    </small>
                    {order.buttons}
                  </div>
                  <LinkFields
                    pages={pages}
                    link={v}
                    change={(next) =>
                      replace(rows.map((link, k) => (j === k ? next : link)))
                    }
                  />
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={full}
              onClick={() => add(rows[0].group)}
            >
              <DeskText>{ui("addToGroup")}</DeskText>
            </Button>
          </div>
        );
      })}
    </div>
  );
}

const iconNames = {
  home: "首页",
  file: "文章",
  folder: "分类",
  tags: "标签",
  archive: "归档",
  info: "信息",
  link: "链接",
  search: "搜索",
  user: "人物",
  star: "星标",
  book: "书籍",
  rss: "订阅",
};
function LinkFields({
  link,
  pages,
  change,
  nav = false,
  bottom = false,
}: {
  link: SiteLink;
  pages: PageSummary[];
  change: (v: SiteLink) => void;
  nav?: boolean;
  bottom?: boolean;
}) {
  const ui = useSettingsText();

  const [query, search] = useState("");
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const options = pages.filter(
    (p) =>
      p.id !== linksPageID &&
      (p.id === link.page_id || matches(p.title + " " + p.slug)),
  );
  const [custom, manual] = useState(false);
  const builtin = custom
    ? undefined
    : builtins.find(([, url]) => url === link.url);
  const id = link.page_id || builtin?.[1] || "";
  return (
    <>
      {pages.length > 8 && (
        <input
          type="search"
          aria-label={ui("filterPages")}
          placeholder={ui("searchTitleOrPath")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <label>
        <DeskText>{ui("targetPage")}</DeskText>
        <select
          value={id}
          onChange={(e) => {
            const key = e.target.value;
            search("");
            manual(!key);
            const target = builtins.find(([, url]) => url === key);
            const page = options.find((p) => p.id === key);
            const old = builtin?.[0] || options.find((p) => p.id === id)?.title;
            change({
              ...link,
              url: target?.[1] || "",
              page_id: page?.id,
              label:
                link.label && link.label !== old
                  ? link.label
                  : target?.[0] || page?.title || "",
              preview: key ? link.preview : false,
            });
          }}
        >
          <option value="">{ui("customUrl")}</option>
          <optgroup label={ui("builtInPage")}>
            {builtins
              .filter(
                ([n, url]) => url === id || matches(ui.label(n) + " " + url),
              )
              .map(([n, url]) => (
                <option key={url} value={url}>
                  {ui.label(n)} · {url}
                </option>
              ))}
          </optgroup>
          <optgroup label={ui("customPage")}>
            {link.page_id && !options.some((p) => p.id === id) && (
              <option value={id}>{ui("withdrawnOrUnavailable")}</option>
            )}
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · /pages/{p.slug}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {!id && (
        <label>
          <DeskText>{ui("linkUrl")}</DeskText>
          <input
            required
            maxLength={1000}
            pattern="(?:https://.+|/(?!/).*)"
            placeholder={ui("sitePathOrHttpsUrl")}
            value={link.url}
            onChange={(e) => {
              manual(true);
              change({ ...link, url: e.target.value });
            }}
          />
        </label>
      )}
      {nav ? (
        <label>
          <DeskText>{ui("icon")}</DeskText>
          <select
            value={link.icon || ""}
            onChange={(e) => change({ ...link, icon: e.target.value })}
          >
            <option value="">{ui("automatic")}</option>
            {Object.entries(iconNames).map(([k, n]) => (
              <option key={k} value={k}>
                {ui.label(n)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        !bottom &&
        id && (
          <label>
            <DeskText>{ui("displayStyle")}</DeskText>
            <select
              value={link.preview ? "preview" : "link"}
              onChange={(e) =>
                change({ ...link, preview: e.target.value === "preview" })
              }
            >
              <option value="link">{ui("standardLink")}</option>
              <option value="preview">{ui("contentPreview")}</option>
            </select>
          </label>
        )
      )}
      <label>
        <DeskText>{ui("linkName")}</DeskText>
        <input
          required
          maxLength={60}
          value={link.label}
          onChange={(e) => change({ ...link, label: e.target.value })}
        />
      </label>
      <label>
        <SettingSwitch
          checked={!link.hidden}
          onCheckedChange={(on) => change({ ...link, hidden: !on })}
        />{" "}
        <DeskText>{ui("showLink")}</DeskText>
      </label>
    </>
  );
}
export function NavigationEditor({
  site,
  pages,
  change,
}: {
  site: Site;
  pages: PageSummary[];
  change: (v: Partial<Site>) => void;
}) {
  const ui = useSettingsText();

  const groups = navigationGroups(site.navigation ?? defaultNav);
  const save = (items: Links[]) => change({ navigation: items.flat() });
  const full = groups.flat().length >= 24;
  function add(menu: boolean) {
    let n = groups.length + 1;
    while (groups.some((g) => g[0].group === ui("section") + " " + n)) n++;
    save([
      ...groups,
      [{ group: menu ? ui("section") + " " + n : "", label: "", url: "" }],
    ]);
  }
  return (
    <div className="navigation-editor grid w-full gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={full}
          onClick={() => add(false)}
        >
          <DeskText>{ui("addNavigationLink")}</DeskText>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={full}
          onClick={() => add(true)}
        >
          <DeskText>{ui("addDropdown")}</DeskText>
        </Button>
      </div>
      <small>{ui("dragSectionsAndSubmenusToReorderSectionsWith")}</small>
      {groups.map((rows, i) => {
        const menu = !!rows[0].group;
        const order = controls(ui, groups, i, save, "nav-groups");
        const replace = (list: Links) =>
          save(groups.map((g, k) => (i === k ? list : g)));
        return (
          <div
            key={i}
            {...order.drop}
            data-desk-item
            className="grid gap-3 rounded-xl border bg-muted/30 p-3"
          >
            <div className="flex items-center justify-between">
              <strong>
                {menu ? ui("dropdown") : ui("navigationLink")} {i + 1}
              </strong>
              {order.buttons}
            </div>
            {menu && (
              <>
                <label>
                  <DeskText>{ui("sectionName")}</DeskText>
                  <input
                    required
                    maxLength={30}
                    pattern=".*\S.*"
                    value={rows[0].group === " " ? "" : rows[0].group}
                    onChange={(e) =>
                      replace(
                        rows.map((l) => ({
                          ...l,
                          group: e.target.value || " ",
                        })),
                      )
                    }
                  />
                </label>
                <label>
                  <SettingSwitch
                    checked={rows.some((l) => !l.hidden)}
                    onCheckedChange={(on) =>
                      replace(rows.map((l) => ({ ...l, hidden: !on })))
                    }
                  />{" "}
                  <DeskText>{ui("showSection")}</DeskText>
                </label>
              </>
            )}
            {rows.map((link, j) => {
              const sub = controls(ui, rows, j, replace, "nav-" + i);
              return (
                <div key={j} {...sub.drop} className="grid gap-2">
                  {menu && (
                    <div className="flex items-center justify-between border-t pt-2">
                      {ui("submenu")} {j + 1}
                      {sub.buttons}
                    </div>
                  )}
                  <LinkFields
                    nav
                    pages={pages}
                    link={link}
                    change={(next) =>
                      replace(rows.map((l, k) => (k === j ? next : l)))
                    }
                  />
                </div>
              );
            })}
            {menu && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={full}
                onClick={() =>
                  replace([
                    ...rows,
                    { group: rows[0].group, label: "", url: "" },
                  ])
                }
              >
                <DeskText>{ui("addSubmenu")}</DeskText>
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function BottomEditor({
  site,
  pages,
  change,
}: {
  site: Site;
  pages: PageSummary[];
  change: (v: Partial<Site>) => void;
}) {
  const ui = useSettingsText();

  const rows = site.bottom_links ?? [];
  const save = (bottom_links: Links) => change({ bottom_links });
  return (
    <div className="bottom-editor grid gap-3 border-t pt-4">
      <div className="flex items-center justify-between">
        <strong>{ui("copyrightLinks")}</strong>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={rows.length >= 24}
          onClick={() => save([...rows, { group: "", label: "", url: "" }])}
        >
          {ui("addBottomLink")}
        </Button>
      </div>
      {rows.map((link, i) => {
        const order = controls(ui, rows, i, save, "bottom");
        return (
          <div
            key={i}
            {...order.drop}
            data-desk-item
            className="grid gap-2 rounded-xl border p-3"
          >
            <div className="flex items-center justify-between">
              {ui("link2")} {i + 1}
              {order.buttons}
            </div>
            <LinkFields
              bottom
              pages={pages}
              link={link}
              change={(next) => save(rows.map((l, k) => (i === k ? next : l)))}
            />
          </div>
        );
      })}
    </div>
  );
}

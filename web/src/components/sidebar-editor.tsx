import { useInterfaceText } from "@/lib/i18n/controls";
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
import { ask, useData } from "./desk-data";

function options(
  ui: ReturnType<typeof useInterfaceText>,
  values: Record<string, string>,
) {
  return Object.entries(values).map(([k, v]) => (
    <option key={k} value={k}>
      {ui(v)}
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
  const ui = useInterfaceText();

  const rows = site.sidebar ?? defaults;
  const [open, setOpen] = useState("");
  const terms = useData<Term[]>("/blog/terms");
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b>
          {ui("侧栏组件 ·")} {rows.length}/24
        </b>
        <Button
          type="button"
          variant="ghost"
          onClick={async () => {
            if (await ask(ui("恢复默认的五个组件？保存设置后生效。"))) {
              setOpen("");
              change(defaults);
            }
          }}
        >
          <RotateCcw />
          <DeskText>{ui("恢复默认")}</DeskText>
        </Button>
      </div>
      <small>
        {ui("拖动手柄或使用箭头排序。关闭开关可保留配置并隐藏组件。")}
      </small>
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
                  <DeskText>{w.title || ui(cards[w.type])}</DeskText>
                </span>
              </button>
              <SettingSwitch
                aria-label={ui("显示") + ui(cards[w.type])}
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
        <DeskText>{ui("添加组件")}</DeskText>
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
            {ui("选择组件类型…")}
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
  const ui = useInterfaceText();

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
            {toggle(ui(label), !list.includes(k), (v) =>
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
      {w.title && w.title !== cards[w.type] && <b>{ui(cards[w.type])}</b>}
      {field("title", ui("组件标题"), 60, ui("留空隐藏标题"))}
      {select("icon", ui("标题图标"), { "": ui("默认"), ...icons })}
      {w.type === "profile" && (
        <>
          {toggle(ui("使用站主资料"), !w.custom, (v) => patch({ custom: !v }))}
          {w.custom && (
            <>
              {image(ui("名片头像"), "avatar")}
              {field("nickname", ui("昵称"), 240)}
              {field("bio", ui("简介"), 240)}
              {field("github", "GitHub", 500, "https://…")}
              {field("website", ui("个人网站"), 500, "https://…")}
            </>
          )}
          {select("background", ui("背景样式"), {
            "": ui("默认"),
            solid: ui("纯色"),
            gradient: ui("渐变色"),
            image: ui("图片"),
          })}
          {w.background === "image" && image(ui("背景图"))}
          {(w.background === "solid" || w.background === "gradient") && (
            <label>
              <DeskText>{ui("背景色")}</DeskText>
              <input
                type="color"
                value={w.color || "#548cff"}
                onChange={(e) => patch({ color: e.target.value })}
              />
            </label>
          )}
          {w.background === "gradient" && (
            <label>
              <DeskText>{ui("结束色")}</DeskText>
              <input
                type="color"
                value={w.end_color || "#4158e8"}
                onChange={(e) => patch({ end_color: e.target.value })}
              />
            </label>
          )}
          {switches({
            avatar: ui("头像"),
            name: ui("昵称"),
            bio: ui("简介"),
            archives: ui("文章数"),
            categories: ui("分类数"),
            tags: ui("标签数"),
            github: "GitHub",
            website: ui("个人网站"),
            button: ui("底部按钮"),
          })}
          {!w.hide?.includes("button") && (
            <>
              {field("button", ui("按钮文字"), 60, ui("订阅 RSS"))}
              {field("url", ui("按钮地址"), 1000, "/rss.xml")}
            </>
          )}
        </>
      )}
      {["recent", "archives", "tags"].includes(w.type) && (
        <label>
          <DeskText>{ui("展示数量（0 表示全部）")}</DeskText>
          <input
            type="number"
            min={0}
            max={100}
            value={w.limit || ""}
            placeholder={ui("全部")}
            onChange={(e) => patch({ limit: Number(e.target.value) })}
          />
        </label>
      )}
      {w.type === "tags" && (
        <>
          {select("sort", ui("排序"), {
            "": ui("默认顺序"),
            count: ui("文章数从多到少"),
            name: ui("名称"),
          })}
          {switches({ color: ui("彩色标签") })}
          <label>
            <DeskText>{ui("指定标签（留空显示全部）")}</DeskText>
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
            <DeskText>{ui("清除筛选")}</DeskText>
          </Button>
        </>
      )}
      {w.type === "recent" && (
        <>
          <label>
            <DeskText>{ui("指定分类")}</DeskText>
            <select
              value={w.category ?? ""}
              onChange={(e) => patch({ category: e.target.value })}
            >
              <option value="">{ui("全部分类")}</option>
              {terms
                .filter((t) => t.kind === "categories")
                .map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          {switches({ cover: ui("展示封面") })}
          {toggle(ui("展示日期"), !!w.show_date, (show_date) =>
            patch({ show_date }),
          )}
        </>
      )}
      {w.type === "archives" && (
        <>
          {toggle(ui("按年归档"), !!w.yearly, (yearly) => patch({ yearly }))}
          {switches({ count: ui("展示篇数") })}
        </>
      )}
      {w.type === "stats" &&
        switches({
          posts: ui("文章总数"),
          days: ui("建站天数"),
          words: ui("全站字数"),
        })}
      {w.type === "markdown" && (
        <label>
          <DeskText>{ui("Markdown 内容")}</DeskText>
          <textarea
            rows={8}
            maxLength={10000}
            value={w.markdown ?? ""}
            placeholder={ui("支持 Markdown 排版，不执行 HTML。")}
            onChange={(e) => patch({ markdown: e.target.value })}
          />
        </label>
      )}
      {w.type === "image" && (
        <>
          {image(ui("卡片图片"))}
          {field("alt", ui("图片说明"), 240)}
          {field(
            "url",
            ui("跳转地址"),
            1000,
            ui("可选，站内路径或 HTTPS 地址"),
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
                        ? ui("链接名称")
                        : ui("站内路径或 HTTPS 地址")}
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
            <DeskText>{ui("添加链接")}</DeskText>
          </Button>
        </>
      )}
      <b className="border-t pt-3">
        <DeskText>{ui("展示位置")}</DeskText>
      </b>
      {switches(locations, "exclude")}
      <label>
        <DeskText>{ui("展示设备")}</DeskText>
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
            "": ui("全部设备"),
            desktop: ui("仅桌面端"),
            mobile: ui("仅移动端"),
          })}
        </select>
      </label>
    </div>
  );
}
export function SidebarPreview({ site }: { site: Site }) {
  const ui = useInterfaceText();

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
        <DeskText>{ui("侧栏预览")}</DeskText>
      </h2>
      <div className="flex gap-2">
        <select
          aria-label={ui("预览页面")}
          value={page}
          onChange={(e) => setPage(e.target.value)}
        >
          {options(ui, locations)}
        </select>
        <select
          aria-label={ui("预览设备")}
          value={mobile ? "mobile" : "desktop"}
          onChange={(e) => setMobile(e.target.value === "mobile")}
        >
          {options(ui, { desktop: ui("桌面端"), mobile: ui("移动端") })}
        </select>
      </div>
      {terms.error || posts.error ? (
        <p>{ui("预览数据加载失败")}</p>
      ) : !terms.data || !posts.data ? (
        <p>{ui("加载中…")}</p>
      ) : (
        <div
          className="journal sidebar-preview"
          style={{ width: mobile ? 350 : 296 }}
        >
          <div inert>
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

"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { SettingSwitch } from "./ui/setting-switch";
import type { Site, Discovery } from "@/lib/api/types";
import type { Note } from "@/lib/notebook";
import { graph, searchTitle } from "@/lib/discovery";
import { useData } from "./desk-data";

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
  const ui = useInterfaceText();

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
            ui("允许搜索引擎收录"),
            ui("关闭后全站标记为 noindex，站点地图清空。"),
          )}
          {field("title_template", ui("子页标题模板"), "{title} · {site}")}
          <p className="text-xs text-muted-foreground">
            {ui("使用")} {"{title}"} {ui("表示内容标题，")}
            {"{site}"} {ui("表示站点名称。留空使用默认模板。")}
          </p>
          <details className="rounded-xl border p-4">
            <summary>
              <DeskText>{ui("站长验证")}</DeskText>
            </summary>
            <div className="mt-4 space-y-4">
              {field(
                "google_verification",
                "Google Search Console",
                ui("仅填写验证代码"),
                code,
              )}
              {field(
                "bing_verification",
                ui("Bing 网站管理员"),
                ui("仅填写验证代码"),
                code,
              )}
              {field(
                "baidu_verification",
                ui("百度搜索资源平台"),
                ui("仅填写验证代码"),
                code,
              )}
            </div>
          </details>
        </>
      ) : tab === 7 ? (
        <>
          {toggle(
            "geo_enabled",
            ui("结构化数据"),
            ui("在允许收录的公开页面生成 JSON-LD，描述站点、作者和文章。"),
          )}
          {field("entity", ui("站点主体"), ui("默认使用站点名称"))}
          {field("author", ui("作者名称"), ui("默认使用站主昵称"))}
          {field("expertise", ui("专业领域"), ui("例如 前端开发、软件架构"))}
          <label>
            <DeskText>{ui("作者介绍")}</DeskText>
            <textarea
              className="w-full"
              maxLength={2000}
              rows={3}
              placeholder={ui("默认使用站主简介")}
              value={d.introduction || ""}
              onChange={(e) => change({ ...d, introduction: e.target.value })}
            />
          </label>
          <label>
            <DeskText>{ui("身份关联链接")}</DeskText>
            <textarea
              className="w-full"
              rows={3}
              placeholder={ui("每行一个公开 HTTPS 网址")}
              value={d.same_as?.join("\n") || ""}
              onChange={(e) =>
                change({ ...d, same_as: e.target.value.split("\n") })
              }
            />
          </label>
          {toggle(
            "block_ai",
            ui("限制 AI 爬虫"),
            ui(
              "站点始终拦截 Claude 爬虫。开启后还会通过 robots.txt 请求 GPTBot、CCBot、Google-Extended 和 OAI-SearchBot 停止抓取。",
            ),
          )}
          {toggle(
            "llms_enabled",
            ui("生成 llms.txt"),
            ui(
              "列出允许收录的公开页面。关闭全站收录或限制 AI 爬虫时暂停提供。",
            ),
          )}
        </>
      ) : (
        <>
          {toggle(
            "ga_enabled",
            "Google Analytics 4",
            ui(
              "开启后直接统计公开页面浏览。请根据访客所在地区确认隐私告知和同意要求。",
            ),
          )}
          {field(
            "measurement_id",
            ui("衡量 ID"),
            "G-XXXXXXXXXX",
            "G-[A-Z0-9]{4,24}",
          )}
          <p className="text-sm leading-6 text-muted-foreground">
            {ui(
              "在 Google Analytics 管理 → 数据流 → 网站中复制衡量 ID。仅填写 ID，无需粘贴脚本。请关闭该数据流的增强型衡量，避免自动采集额外事件。",
            )}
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
  const ui = useInterfaceText();

  return (
    <div className="mb-5 space-y-2 border-b pb-5 [overflow-wrap:anywhere]">
      <h2 className="flex items-center gap-2">
        <Search size={16} />
        {ui("搜索结果预览")}
      </h2>
      <small>{hidden ? ui("已禁止收录") : path}</small>
      <div className="line-clamp-2 text-lg text-blue-600 dark:text-blue-300">
        {title}
      </div>
      <p className="line-clamp-3 text-sm text-muted-foreground">
        {description || ui("暂无描述")}
      </p>
    </div>
  );
}
export function DiscoveryPreview({ site, tab }: { site: Site; tab: number }) {
  const ui = useInterfaceText();

  const d = site.discovery;
  const root = typeof window === "undefined" ? "" : window.location.origin;
  const valid = /^G-[A-Z0-9]{4,24}$/.test(d?.measurement_id || "");
  return (
    <section className="panel site-preview min-w-0 self-start space-y-4">
      {tab === 8 ? (
        <>
          <h2 className="flex items-center gap-2">
            <ChartNoAxesCombined size={18} />
            {ui("统计配置")}
          </h2>
          <b className="text-primary">
            {!d?.ga_enabled
              ? ui("已关闭")
              : valid
                ? ui("衡量 ID 格式正确")
                : ui("请检查衡量 ID")}
          </b>
          <p>{ui("仅统计公开内容页，排除搜索、个人主页、账号及后台页面。")}</p>
          <a
            className="text-primary"
            href="https://analytics.google.com/"
            target="_blank"
            rel="noreferrer"
          >
            {ui("打开 Google Analytics ↗")}
          </a>
        </>
      ) : (
        <>
          <h2 className="flex items-center gap-2">
            <Globe size={18} />
            {ui("首页结构化数据预览")}
          </h2>
          {!d?.geo_enabled || d.no_index ? (
            <p>{ui("当前设置不输出结构化数据。")}</p>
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
          <small>{ui("链接展示已保存的配置。")}</small>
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
  const ui = useInterfaceText();

  const site = useData<Site>("/admin/site").data;
  const title = v.seo_title || v.title || ui("文章标题");
  return (
    <details className="rounded-xl border p-4">
      <summary>{ui("SEO 设置")}</summary>
      <div className="mt-4 space-y-4">
        <label>
          <DeskText>{ui("SEO 标题")}</DeskText>
          <input
            maxLength={200}
            placeholder={v.title || ui("使用文章标题")}
            value={v.seo_title}
            onChange={(e) => change({ seo_title: e.target.value })}
          />
        </label>
        <label>
          <DeskText>{ui("SEO 描述")}</DeskText>
          <textarea
            className="w-full"
            maxLength={2000}
            placeholder={ui("优先使用文章摘要")}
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
          <DeskText>{ui("允许搜索引擎收录")}</DeskText>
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

"use client";
import "@/styles/admin/calls.css";
import { useMonitorText } from "@/lib/i18n/controls";

import { useState } from "react";
import Link from "next/link";
import { DeskHeading, DeskText } from "./desk-heading";
import { CallWindow, recent, Volume, type Bucket } from "./call-window";
import { RefreshCcw, Search, ArrowLeft, Logs } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Charts, impacts, type Report } from "./call-charts";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { CallDiff, type Change } from "./call-diff";
import {
  KeyRound,
  Crosshair,
  GitCompareArrows,
  ArrowRight,
  CheckCircle2,
  CircleX,
} from "lucide-react";
import { useData } from "@/lib/api/desk";
import { api, message } from "@/lib/api/client";

type Entry = {
  DurationMS: number | null;
  TokenID: string;
  ID: string;
  Name: string;
  Operation: string;
  Target: string;
  TargetName: string;
  Failure: string;
  Created: number;
  Success: boolean;
};
const kindNames: Record<string, string> = {
  chat: "站内问答",
  summary: "文章摘要",
  test: "连接测试",
};
const operations: Record<string, string> = {
  dashboard: "查看控制台",
  articles: "搜索文章",
  article: "读取文章",
  revisions: "查看文章版本",
  delete_revisions: "删除历史版本",
  save_draft: "保存文章草稿",
  publish: "发布文章",
  unpublish: "撤回文章",
  delete_article: "删除文章",
  terms: "查询分类和标签",
  create_term: "创建分类或标签",
  update_term: "更新分类或标签",
  delete_term: "删除分类或标签",
  comments: "查询评论",
  moderate: "审核评论",
  delete_comment: "删除评论",
  friend_links: "查询友链",
  create_friend_link: "添加友链",
  update_friend_link: "更新友链",
  delete_friend_link: "删除友链",
  site: "读取站点设置",
  save_site: "保存站点设置",
  update_site: "更新站点设置",
  summarize: "生成文章摘要",
  files: "搜索媒体",
  file: "查看附件",
  references: "查询附件引用",
  download: "下载附件",
  upload: "上传附件",
  upload_bytes: "写入附件数据",
  cancel_upload: "取消上传",
  rename_file: "重命名附件",
  file_visibility: "修改附件可见性",
  delete_file: "删除附件",
  list_builtin_pages: "查询内置页面",
  list_pages: "查看页面列表",
  get_page: "读取页面",
  page_revisions: "查看页面版本",
  preview_page: "预览页面",
  create_page: "创建页面",
  update_page: "编辑页面",
  reset_page: "重置页面",
  restore_page: "恢复页面版本",
  publish_page: "发布页面",
  unpublish_page: "撤回页面",
  delete_page: "删除页面",
};
function operation(name: string): string {
  if (name.startsWith("batch_")) return "批量" + operation(name.slice(6));
  return Object.hasOwn(operations, name) ? operations[name] : "调用工具";
}

type Filters = Record<string, string>;
const dayMS = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const filterNames: Filters = {
  source: "来源",
  status: "结果",
  token: "密钥",
  operation: "操作",
  impact: "影响",
  group: "类型",
  q: "搜索",
};
const statusNames: Filters = { ok: "成功", failed: "失败" };
const label = (key: string) =>
  Object.hasOwn(kindNames, key)
    ? kindNames[key]
    : operation(key) === "调用工具"
      ? key
      : operation(key);

export function CallDetails({ mcpOnly }: { mcpOnly: boolean }) {
  const ui = useMonitorText();

  const [today] = useState(() => iso(Date.now()));
  const endTime = Date.parse(today),
    oldest = iso(endTime - 364 * dayMS);
  const [period, setPeriod] = useState(mcpOnly ? "86400" : "30");
  const [range, setRange] = useState(() =>
    mcpOnly
      ? recent(86400)
      : {
          start: iso(endTime - 29 * dayMS),
          end: today,
        },
  );
  const [filters, setFilters] = useState<Filters>({});
  const [pages, go] = useState<string[]>([""]);
  const [event, inspect] = useState<Entry>();
  const [search, setSearch] = useState("");
  const { start, end } = range;
  const dates = mcpOnly
    ? []
    : Array.from(
        { length: 1 + (Date.parse(end) - Date.parse(start)) / dayMS },
        (_, i) => iso(Date.parse(start) + i * dayMS),
      );
  const url =
    "/admin/calls?" +
    new URLSearchParams({
      ...filters,
      ...(mcpOnly ? { source: "MCP" } : {}),
      start,
      end,
      cursor: pages.at(-1)!,
    });
  const result = useQuery({
    queryKey: [url],
    queryFn: ({ signal }) =>
      api<Report & { Rows: Entry[]; Next: string; Volume?: Bucket[] }>(url, {
        signal,
      }),
    placeholderData: keepPreviousData,
  });
  const keys = useData<{
    tokens: { ID: string; Name: string; LastUsed: number }[];
  }>("/admin/mcp/tokens");
  const data = result.data;
  const options = new Map(keys.data?.tokens.map((k) => [k.ID, k.Name]));
  for (const [id, k] of Object.entries(data?.Keys ?? {}))
    if (!options.has(id)) options.set(id, k.Name);
  function apply(next: Filters) {
    go([""]);
    setFilters(
      Object.fromEntries(Object.entries(next).filter(([, v]) => v !== "")),
    );
  }
  function pick(change: Filters) {
    const next = { ...filters, ...change };
    if (change.operation)
      next.source = kindNames[change.operation] ? "AI" : "MCP";
    if (change.token || change.group || change.impact) next.source = "MCP";
    if (mcpOnly) delete next.source;
    if (next.source && next.source !== filters.source) {
      if (next.source === "AI")
        for (const key of ["group", "token", "impact"]) delete next[key];
      if (!change.operation) delete next.operation;
    }
    apply(next);
  }
  function reset() {
    apply({});
    setSearch("");
  }
  function changeRange(start: string, end: string) {
    setRange({ start, end });
    go([""]);
  }
  function chip(key: string, value: string) {
    switch (key) {
      case "status":
        return ui.label(statusNames[value]);
      case "token":
        return (options.get(value) ?? ui("key")) + " · " + value.slice(-6);
      case "operation":
        return ui.label(label(value));
      case "impact":
        return ui.label(impacts[value]);
      default:
        return value;
    }
  }
  const count = data?.Current.MCP ?? 0;
  return (
    <div className="call-details" id="monitor-start">
      <DeskHeading
        title={mcpOnly ? ui("mcpActivity") : ui("callMonitoringAndAudit")}
        description={
          mcpOnly
            ? ui("utcLast365DaysFilterByKeyAction")
            : ui("aiAndMcpUtcLast365DaysCompared")
        }
      >
        <Link
          className="solid"
          href={mcpOnly ? "/admin/calls" : "/admin/calls/mcp"}
        >
          {mcpOnly ? (
            <>
              <ArrowLeft size={16} />
              <DeskText>{ui("backToCallDetails")}</DeskText>
            </>
          ) : (
            <>
              <Logs size={16} />
              <DeskText>{ui("viewMcpActivity")}</DeskText>
            </>
          )}
        </Link>
      </DeskHeading>
      <div className="monitor-filters">
        <div className="monitor-actions">
          {mcpOnly ? (
            <CallWindow
              range={range}
              oldest={oldest}
              today={today}
              period={period}
              change={(value, r) => {
                setPeriod(value);
                changeRange(r.start, r.end);
              }}
            />
          ) : (
            <>
              {period === "custom" && (
                <>
                  <input
                    aria-label={ui("startDate")}
                    type="date"
                    min={oldest}
                    max={range.end}
                    value={range.start}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid)
                        changeRange(e.target.value, range.end);
                    }}
                  />
                  <input
                    aria-label={ui("endDate")}
                    type="date"
                    min={range.start}
                    max={today}
                    value={range.end}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid)
                        changeRange(range.start, e.target.value);
                    }}
                  />
                </>
              )}
              <select
                aria-label={ui("statisticsPeriod")}
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  if (e.target.value !== "custom")
                    changeRange(
                      iso(endTime - (+e.target.value - 1) * dayMS),
                      today,
                    );
                }}
              >
                {[7, 30, 90, 365].map((n) => (
                  <option key={n} value={n}>
                    {ui("last")} {n} {ui("days")}
                  </option>
                ))}
                <option value="custom">{ui("customDates")}</option>
              </select>
            </>
          )}
          <button
            aria-label={ui("refreshCallDetails")}
            disabled={result.isFetching}
            onClick={() => {
              go([""]);
              if (mcpOnly && period !== "custom") {
                const latest = recent(+period);
                if (latest.end !== end) setRange(latest);
                else void result.refetch();
              } else void result.refetch();
              void keys.refetch();
            }}
          >
            <RefreshCcw size={16} />
          </button>
        </div>
        <form
          className="monitor-search"
          onSubmit={(e) => {
            e.preventDefault();
            pick({ q: search.trim() });
          }}
        >
          <input
            type="search"
            value={search}
            maxLength={120}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) pick({ q: "" });
            }}
            aria-label={ui("searchCalls")}
            placeholder={
              mcpOnly
                ? ui("searchByTargetKeyOrTool")
                : ui("searchByTargetKeyModelOrTool")
            }
          />
          <button aria-label={ui("submitSearch")}>
            <Search size={16} />
          </button>
        </form>
        {!mcpOnly && (
          <select
            aria-label={ui("callSource")}
            value={filters.source || ""}
            onChange={(e) => {
              const source = e.target.value;
              apply({
                source,
                q: filters.q || "",
                status: filters.status || "",
              });
            }}
          >
            <option value="">{ui("allSources")}</option>
            <option>AI</option>
            <option>MCP</option>
          </select>
        )}
        <select
          aria-label={ui("filterByKey")}
          value={filters.token || ""}
          onChange={(e) => pick({ token: e.target.value })}
        >
          <option value="">{ui("allKeys")}</option>
          {[...options].map(([id, name]) => (
            <option key={id} value={id}>
              {name} · {id.slice(-6)}
            </option>
          ))}
        </select>
        <select
          aria-label={ui("filterMcpType")}
          value={filters.group || filters.impact || ""}
          onChange={(e) => {
            const v = e.target.value;
            const impact = Object.hasOwn(impacts, v);
            pick({ impact: impact ? v : "", group: impact ? "" : v });
          }}
        >
          <option value="">{ui("allTypes2")}</option>
          <optgroup label={ui("mcpCallType")}>
            {[
              ui("query"),
              ui("create"),
              ui("edit"),
              ui("publish"),
              ui("withdraw"),
              ui("delete"),
              ui("upload"),
              ui("summary"),
              ui("other"),
            ].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </optgroup>
          <optgroup label={ui("mcpContentChanges")}>
            {Object.entries(impacts).map(([k, v]) => (
              <option key={k} value={k}>
                {ui.label(v)}
              </option>
            ))}
          </optgroup>
        </select>
        <select
          aria-label={ui("filterActions")}
          value={filters.operation || ""}
          onChange={(e) => pick({ operation: e.target.value })}
        >
          <option value="">{ui("allActions")}</option>
          {[
            ...new Set([
              ...(mcpOnly ? [] : Object.keys(kindNames)),
              ...Object.keys(operations),
              ...Object.keys(data?.Tools ?? {}),
              ...(filters.operation ? [filters.operation] : []),
            ]),
          ].map((k) => (
            <option key={k} value={k}>
              {ui.label(label(k))}
            </option>
          ))}
        </select>
        <select
          aria-label={ui("callResult")}
          value={filters.status || ""}
          onChange={(e) => pick({ status: e.target.value })}
        >
          <option value="">{ui("allResults")}</option>
          <option value="ok">{ui("success")}</option>
          <option value="failed">{ui("failure")}</option>
        </select>
        {mcpOnly && (
          <a href="#call-records">
            {ui("viewRecords")} {ui.format.number(count)} ↓
          </a>
        )}
        <div className="monitor-chips">
          {Object.keys(filters).length ? (
            <>
              {Object.entries(filters).map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => {
                    if (k === "q") setSearch("");
                    apply({ ...filters, [k]: "" });
                  }}
                >
                  {ui.label(filterNames[k])} · {chip(k, v)} ×
                </button>
              ))}
              <button onClick={reset}>{ui("clearFilters")}</button>
            </>
          ) : (
            <small>
              {ui("showingAllRecordsCombineFiltersToNarrowResults")}
            </small>
          )}
        </div>
      </div>
      {result.error ? (
        <p role="alert">{message(result.error, ui)}</p>
      ) : !data ? (
        <p className="empty">{ui("loadingCallStatistics")}</p>
      ) : (
        <div aria-busy={result.isPlaceholderData}>
          {data.Legacy > 0 && (
            <small>
              {ui("includes")} {data.Legacy}{" "}
              {ui("olderAiCallsStoredAsDailyTotalsAnd")}
            </small>
          )}
          {!mcpOnly ? (
            <Charts
              tokens={
                Object.keys(filters).every(
                  (k) => k === "source" && filters.source === "MCP",
                )
                  ? keys.data?.tokens
                  : undefined
              }
              data={data}
              dates={dates}
              label={label}
            />
          ) : (
            <>
              <Volume
                buckets={data.Volume ?? []}
                total={count}
                failed={data.Current.Failures}
                range={range}
              />
              <section className="panel" id="call-records">
                <div className="row">
                  <h2>
                    <DeskText>
                      {ui("callRecords")} {ui.format.number(count)}
                    </DeskText>
                  </h2>
                  <a href="#monitor-start">{ui("backToCharts")}</a>
                </div>
                <small>{ui("newestFirstClickAKeyToFilterOr")}</small>
                {data.Rows.length ? (
                  <div className="activity-list" key={url}>
                    <table aria-label={ui("mcpActivity")}>
                      <thead>
                        <tr>
                          {[
                            ui("timeUtc"),
                            ui("key"),
                            ui("actionTool"),
                            ui("targetNameId"),
                            ui("duration"),
                            ui("result"),
                          ].map((t) => (
                            <th key={t}>{t}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.Rows.map((r) => (
                          <tr
                            key={r.ID}
                            className="call-row"
                            onClick={() => inspect(r)}
                          >
                            <td>
                              <DeskText>
                                {new Date(r.Created * 1000)
                                  .toISOString()
                                  .slice(0, 19)
                                  .replace("T", " ")}
                              </DeskText>
                            </td>
                            <td>
                              <button
                                className="key-filter"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  pick({ token: r.TokenID });
                                }}
                              >
                                <DeskText>{r.Name}</DeskText>
                                <small>{r.TokenID}</small>
                              </button>
                            </td>
                            <td>
                              <button
                                className="show-call"
                                aria-label={
                                  ui("viewDetails") +
                                  " " +
                                  ui.label(operation(r.Operation))
                                }
                              >
                                <DeskText>
                                  {ui.label(operation(r.Operation))}
                                </DeskText>{" "}
                                ↗
                              </button>
                              <small>
                                <DeskText>{r.Operation}</DeskText>
                              </small>
                            </td>
                            <td>
                              <DeskText>
                                {r.TargetName || r.Target || "—"}
                              </DeskText>
                              {r.TargetName && r.Target && (
                                <small className="target-id">{r.Target}</small>
                              )}
                            </td>
                            <td>
                              <DeskText>
                                {r.DurationMS === null
                                  ? "—"
                                  : r.DurationMS + " ms"}
                              </DeskText>
                            </td>
                            <td>
                              <span className={r.Success ? "ok" : "failed"}>
                                <DeskText>
                                  {r.Success ? ui("success") : ui("failure")}
                                </DeskText>
                              </span>
                              {!r.Success && (
                                <small className="failure-text">
                                  {r.Failure}
                                </small>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty">{ui("noMatchingCalls")}</p>
                )}
                {(pages.length > 1 || data.Next) && (
                  <footer>
                    <button
                      disabled={pages.length === 1 || result.isFetching}
                      onClick={() => go(pages.slice(0, -1))}
                    >
                      <DeskText>{ui("previousPage")}</DeskText>
                    </button>
                    {ui("page")} {pages.length} {ui("pages2")}
                    <button
                      disabled={!data.Next || result.isFetching}
                      onClick={() => go([...pages, data.Next])}
                    >
                      <DeskText>{ui("nextPage")}</DeskText>
                    </button>
                  </footer>
                )}
              </section>
            </>
          )}
        </div>
      )}
      {event && <CallDialog entry={event} close={() => inspect(undefined)} />}
    </div>
  );
}
function CallDialog({ entry, close }: { entry: Entry; close: () => void }) {
  const ui = useMonitorText();

  const [full, setFull] = useState(false);
  const changes = useData<Change[] | null>(
    "/admin/mcp/calls/" + encodeURIComponent(entry.ID) + "/changes",
  );
  const readOnly = [
    "site",
    "dashboard",
    "articles",
    "article",
    "revisions",
    "terms",
    "comments",
    "friend_links",
    "files",
    "file",
    "references",
    "download",
    "list_builtin_pages",
    "list_pages",
    "get_page",
    "page_revisions",
    "preview_page",
    "summarize",
  ].includes(entry.Operation);
  const texts =
    changes.data?.filter((c) => c.Field === "正文" || c.Field === "页面源码") ??
    [];
  const metadata = changes.data?.filter((c) => !texts.includes(c)) ?? [];
  const Status = entry.Success ? CheckCircle2 : CircleX;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className={"call-dialog sm:max-w-5xl" + (full ? " diff-full" : "")}
        showCloseButton={!full}
        onEscapeKeyDown={(e) => {
          if (full) {
            e.preventDefault();
            setFull(false);
          }
        }}
      >
        <div className="call-heading">
          <div className="call-icon">
            <GitCompareArrows size={21} />
          </div>
          <div>
            <DialogTitle>
              {ui.label(operation(entry.Operation))}
              <span className={entry.Success ? "" : "error"}>
                <Status size={13} />
                {entry.Success ? ui("success") : ui("failure")}
              </span>
            </DialogTitle>
            <DialogDescription>
              {entry.Operation} ·{" "}
              {new Date(entry.Created * 1000)
                .toISOString()
                .slice(0, 19)
                .replace("T", " ")}{" "}
              UTC
            </DialogDescription>
          </div>
        </div>
        <div className="call-body">
          <dl>
            <div>
              <dt>
                <Crosshair size={14} />
                {ui("target")}
              </dt>
              <dd>
                {entry.TargetName || entry.Target || "—"}
                {entry.TargetName && <small>{entry.Target}</small>}
              </dd>
            </div>
            <div>
              <dt>
                <KeyRound size={14} />
                {ui("keyUsed")}
              </dt>
              <dd>
                {entry.Name}
                <small>{entry.TokenID}</small>
              </dd>
            </div>
          </dl>
          {!entry.Success && (
            <p className="call-error">
              {ui("failureReason")}{" "}
              {entry.Failure || ui("noFailureReasonWasSaved")}
            </p>
          )}
          {changes.error ? (
            <p role="alert">{message(changes.error, ui)}</p>
          ) : changes.isPending ? (
            <p>{ui("loadingDetails")}</p>
          ) : changes.data?.length ? (
            <>
              <h3>
                {entry.Operation.startsWith("batch_")
                  ? ui("individualResults")
                  : ui("changeDetails")}{" "}
                <span>{changes.data.length}</span>
              </h3>
              {texts.map((c) => (
                <CallDiff
                  key={c.Field}
                  change={c}
                  full={full}
                  setFull={setFull}
                  title={entry.TargetName || entry.Target}
                />
              ))}
              {metadata.length > 0 && (
                <div className="call-fields">
                  {metadata.map((c, i) => (
                    <div key={i} className="call-field">
                      <strong>{c.Field}</strong>
                      <div>
                        {c.Before && (
                          <>
                            <del aria-label={ui("before")}>{c.Before}</del>
                            <ArrowRight size={14} />
                          </>
                        )}
                        <ins aria-label={ui("after")}>
                          {c.After || ui("cleared")}
                        </ins>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            entry.Success && (
              <p>
                {readOnly
                  ? ui("noSiteContentChanged")
                  : changes.data === null
                    ? ui("noDetailsWereSavedForThisRecord")
                    : ui("noFieldChangesRecorded")}
              </p>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

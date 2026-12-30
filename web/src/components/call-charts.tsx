"use client";
import { useMonitorText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { chartInk } from "./chart-ink";
import { useState, useId } from "react";
import {
  Sparkles,
  Cable,
  Coins,
  KeyRound,
  Timer,
  CheckCircle2,
  Activity,
  ChartPie,
  GitCompareArrows,
  Clock3,
  Flame,
} from "lucide-react";

type Totals = {
  AI: number;
  MCP: number;
  Tokens: number;
  Reported: number;
  Active: number;
  Failures: number;
  Measured: number;
  TimeMS: number;
};
type Daily = Totals & { Input: number; Output: number; Split: number };
type Counts = Record<string, number>;
export type Report = {
  Current: Totals;
  Previous: Totals;
  Comparable: boolean;
  Days: Record<string, Daily>;
  Hours: number[];
  Keys: Record<
    string,
    { Name: string; Calls: number; Failures: number; Last: number }
  >;
  Groups: Counts;
  Tools: Counts;
  Kinds: Counts;
  Failures: Counts;
  Latency: Counts;
  Impact: Counts;
  Articles: Record<string, { Name: string; Edits: number }>;
  Added: number;
  Removed: number;
  Compared: number;
  Legacy: number;
  Unclassified: number;
  P95: number;
  P99: number;
};
export const impacts: Record<string, string> = {
  create: "新增文章",
  edit: "修改文章",
  publish: "发布文章",
  unpublish: "撤回文章",
  delete_article: "删除文章",
  page: "编辑页面",
  upload: "上传附件",
  lines: "正文与源码变更",
  sensitive: "敏感操作",
};
const empty: Daily = {
  AI: 0,
  MCP: 0,
  Tokens: 0,
  Reported: 0,
  Active: 0,
  Failures: 0,
  Measured: 0,
  TimeMS: 0,
  Input: 0,
  Output: 0,
  Split: 0,
};
const rate = (v: Totals) =>
  v.AI + v.MCP ? 100 * (1 - v.Failures / (v.AI + v.MCP)) : null;
const latency = (v: Totals) => (v.Measured ? v.TimeMS / v.Measured : null);

function path(values: number[], max: number, w = 600, h = 180) {
  return values
    .map(
      (n, i) =>
        `${i ? "L" : "M"}${values.length === 1 ? w / 2 : (i * w) / (values.length - 1)},${h - (n * h) / max}`,
    )
    .join(" ");
}
function Summary({
  keyTotal,
  data,
  days,
}: {
  data: Report;
  keyTotal?: number;
  days: Daily[];
}) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const cards: {
    title: string;
    icon: typeof Activity;
    get: (d: Totals) => number | null;
    unit?: string;
  }[] = [
    {
      title: ui("aiCalls"),
      icon: Sparkles,
      get: (d) => d.AI,
    },
    {
      title: ui("tokenUsage"),
      icon: Coins,
      get: (d) => (d.AI && !d.Reported ? null : d.Tokens),
    },
    {
      title: ui("mcpCalls"),
      icon: Cable,
      get: (d) => d.MCP,
    },
    {
      title: ui("activeKeys"),
      icon: KeyRound,
      get: (d) => d.Active,
    },
    {
      title: ui("successRate"),
      icon: CheckCircle2,
      get: rate,
      unit: "%",
    },
    {
      title: ui("averageResponseTime"),
      icon: Timer,
      get: latency,
      unit: " ms",
    },
  ];
  return (
    <div className="monitor-summary">
      {cards.map(({ title, icon: Icon, get, unit }) => {
        const current = get(data.Current),
          previous = get(data.Previous),
          values = days.map((d) => get(d) ?? 0);
        const delta =
          previous && current !== null ? (current / previous - 1) * 100 : 0;
        return (
          <div className="panel" key={title}>
            <span data-desk-ink>
              <Icon size={16} />
              {title}
            </span>
            <strong data-desk-ink>
              {current === null ? (
                "—"
              ) : (
                <>
                  {num(current)}
                  {unit}
                  {Icon === KeyRound && keyTotal !== undefined && (
                    <small> / {keyTotal}</small>
                  )}
                </>
              )}
            </strong>
            <small data-desk-ink>
              {!data.Comparable || previous === null || current === null
                ? ui("noComparisonAvailable")
                : previous === 0
                  ? current
                    ? ui("previousPeriod0")
                    : ui("unchanged2")
                  : Math.abs(delta) < 0.05
                    ? ui("unchanged2")
                    : ui("change", {
                        direction: delta > 0 ? "↑" : "↓",
                        percent: num(Math.abs(delta)),
                      })}
            </small>
            <svg
              viewBox="0 -2 100 33"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d={path(values, Math.max(1, ...values), 100, 28)} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

type Series = { dates: string[]; days: Daily[] };
function Trend({ dates, days }: Series) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const [hover, set] = useState<number>();
  const id = useId(),
    i = Math.min(hover ?? days.length - 1, days.length - 1);
  const max = Math.max(1, ...days.map((d) => Math.max(d.AI, d.MCP)));
  const x = days.length === 1 ? 300 : (600 * i) / (days.length - 1);
  function point(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        days.length - 1,
        Math.round(((e.clientX - rect.left) / rect.width) * (days.length - 1)),
      ),
    );
  }
  return (
    <section className="panel trend-panel">
      <div className="row">
        <h2>
          <Activity size={17} />
          <DeskText>{ui("callTrends")}</DeskText>
        </h2>
        <div className="monitor-legend">
          {(["AI", "MCP"] as const).map((source) => (
            <span key={source}>
              <i
                style={{
                  background: source === "AI" ? chartInk(1) : chartInk(0),
                }}
              />
              {source} {num(days[i][source])}
            </span>
          ))}
        </div>
      </div>
      <small>
        {dates[i]} {ui("total")} {num(days[i].AI + days[i].MCP)}{" "}
        {ui("callsFailures")} {num(days[i].Failures)} {ui("calls")}
      </small>
      <div className="trend-box">
        <div className="trend-axis">
          {[max, Math.round(max / 2), 0].map((n, j) => (
            <small key={j}>{j === 1 && max === 1 ? "" : num(n)}</small>
          ))}
        </div>
        <svg
          viewBox="0 0 600 180"
          preserveAspectRatio="none"
          tabIndex={0}
          role="slider"
          aria-label={ui("dailyAiAndMcpCallsNavigateWithArrow")}
          aria-valuemin={1}
          aria-valuemax={days.length}
          aria-valuenow={i + 1}
          aria-valuetext={
            dates[i] + " AI " + days[i].AI + " MCP " + days[i].MCP
          }
          onPointerMove={(e) => set(point(e))}
          onPointerLeave={() => set(undefined)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              set(
                Math.min(
                  days.length - 1,
                  Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)),
                ),
              );
            }
          }}
        >
          {[0, 90, 180].map((y) => (
            <path
              key={y}
              d={`M0 ${y} H600`}
              stroke="var(--border)"
              strokeDasharray="4 5"
            />
          ))}
          {(["AI", "MCP"] as const).map((key, index) => {
            const line = path(
                days.map((d) => d[key]),
                max,
              ),
              color = chartInk(1 - index);
            return (
              <g key={key}>
                <defs>
                  <linearGradient id={id + key} x2="0" y2="1">
                    <stop stopColor={color} stopOpacity=".24" />
                    <stop offset="1" stopColor={color} stopOpacity=".01" />
                  </linearGradient>
                </defs>
                {days.length > 1 && (
                  <path
                    d={line + " L600 180 H0 Z"}
                    fill={`url(#${id + key})`}
                  />
                )}
                <path
                  className="monitor-line"
                  d={line}
                  pathLength={1}
                  stroke={color}
                  fill="none"
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={x}
                  cy={180 - (days[i][key] * 180) / max}
                  r="4"
                  fill={color}
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              </g>
            );
          })}
          <path
            d={`M${x} 0 V180`}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 5"
          />
        </svg>
      </div>
      <div className="monitor-ticks">
        {dates
          .filter(
            (_, j) =>
              j === dates.length - 1 ||
              (j % Math.ceil(dates.length / 5) === 0 &&
                j < dates.length - 1 - Math.floor(dates.length / 10)),
          )
          .map((d) => (
            <small key={d}>{d.slice(5)}</small>
          ))}
      </div>
    </section>
  );
}
const sorted = (groups: Counts) =>
  Object.entries(groups).sort((a, b) => b[1] - a[1]);
function Pie({ groups }: { groups: Counts }) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const [focus, set] = useState("");
  const rows = sorted(groups),
    total = rows.reduce((a, [, n]) => a + n, 0);
  const active = groups[focus] ? focus : "";
  return (
    <section className="panel monitor-donut" aria-label={ui("mcpCallsByType")}>
      <h2>
        <ChartPie size={17} />
        <DeskText>{ui("mcpCallsByType")}</DeskText>
      </h2>
      {!total ? (
        <NoData />
      ) : (
        <div className="monitor-pie">
          <div>
            <svg
              viewBox="0 0 120 120"
              role="img"
              aria-label={ui("mcpCallCount", { count: total })}
            >
              {rows.map(([k, n], i) => {
                const start =
                  (rows.slice(0, i).reduce((sum, [, v]) => sum + v, 0) * 100) /
                  total;
                return (
                  <circle
                    key={k}
                    cx="60"
                    cy="60"
                    r="49"
                    pathLength="100"
                    fill="none"
                    stroke={chartInk(i)}
                    strokeWidth={active === k ? 19 : 15}
                    opacity={active && active !== k ? 0.45 : 1}
                    strokeDasharray={`${(100 * n) / total} 100`}
                    strokeDashoffset={-start}
                    transform="rotate(-90 60 60)"
                    onPointerEnter={() => set(k)}
                    onPointerLeave={() => set("")}
                  />
                );
              })}
            </svg>
            <span>
              <strong>{num(groups[active] || total)}</strong>
              <small>{active || ui("totalCalls")}</small>
            </span>
          </div>
          <ul>
            {rows.map(([k, n], i) => (
              <li key={k}>
                <div
                  onPointerEnter={() => set(k)}
                  onPointerLeave={() => set("")}
                >
                  <i style={{ background: chartInk(i) }} />
                  <DeskText>{k}</DeskText>
                  <b>
                    <DeskText>{num(n)}</DeskText>
                  </b>
                  <small>
                    <DeskText>{num((100 * n) / total)}%</DeskText>
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
function NoData() {
  const ui = useMonitorText();

  return <p className="monitor-empty">{ui("noData")}</p>;
}
function Bars({
  items,
}: {
  items: { key: string; name: string; n: number; detail?: string }[];
}) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const max = Math.max(1, ...items.map((v) => v.n));
  return !items.length ? (
    <NoData />
  ) : (
    <div className="monitor-bars">
      {items.map(({ name, n, key, detail }) => (
        <div key={key} title={name + " · " + key}>
          <span>
            <DeskText>{name}</DeskText>
          </span>
          <b>
            <DeskText>
              {num(n)} {ui("calls")}
            </DeskText>
          </b>
          <i>
            <em style={{ width: (n * 100) / max + "%" }} />
          </i>
          {detail && (
            <small>
              <DeskText>{detail}</DeskText>
            </small>
          )}
        </div>
      ))}
    </div>
  );
}
function Columns({ dates, days }: Series) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const max = Math.max(1, ...days.map((d) => d.Tokens)),
    split = days.reduce((a, d) => a + d.Split, 0);
  const input = days.reduce((a, d) => a + d.Input, 0),
    output = days.reduce((a, d) => a + d.Output, 0);
  return (
    <section className="panel monitor-tokens">
      <h2>
        <Coins size={17} />
        <DeskText>{ui("aiTokenUsage")}</DeskText>
      </h2>
      <div className="monitor-legend">
        <span>
          <i style={{ background: chartInk(1) }} />
          {ui("input2")} {split ? num(input) : "—"}
        </span>
        <span>
          <i style={{ background: chartInk(0) }} />
          {ui("output2")} {split ? num(output) : "—"}
        </span>
        <span>
          <i style={{ background: chartInk(8) }} />
          {ui("unclassified")}{" "}
          {num(days.reduce((s, d) => s + d.Tokens, 0) - input - output)}
        </span>
      </div>
      {days.some((d) => d.AI > d.Reported) && (
        <small>{ui("onlyTokensReportedByTheProviderAreCounted")}</small>
      )}
      <div className="monitor-columns">
        {days.map((d, i) => (
          <div
            key={dates[i]}
            title={
              dates[i] +
              " · " +
              d.Tokens +
              " Token" +
              (d.Split
                ? " " +
                  ui("input") +
                  " " +
                  d.Input +
                  (" " + ui("output") + " ") +
                  d.Output
                : "")
            }
            role="img"
            aria-label={
              dates[i] + (" " + ui("usage") + " ") + d.Tokens + " Token"
            }
          >
            {[
              d.Input,
              d.Output,
              Math.max(0, d.Tokens - d.Input - d.Output),
            ].map((n, j) => (
              <i
                key={j}
                style={{
                  height: (n * 100) / max + "%",
                  background: chartInk([1, 0, 8][j]),
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="monitor-ticks">
        <small>{dates[0]}</small>
        <small>{dates.at(-1)}</small>
      </div>
    </section>
  );
}
function Calendar({ dates, days }: Series) {
  const ui = useMonitorText();

  const short = dates.length <= 35;
  const max = Math.max(1, ...days.map((d) => d.AI + d.MCP)),
    offset = (new Date(dates[0]).getUTCDay() + 6) % 7;
  return (
    <section className="panel monitor-calendar">
      <div className="row">
        <h2>
          <Flame size={17} />
          <DeskText>{ui("callActivity")}</DeskText>
        </h2>
        <small>
          {dates[0]} — {dates.at(-1)}
        </small>
      </div>
      <div className="heat-wrap">
        <div
          className="heat-grid"
          style={{
            gridTemplateColumns: short
              ? "repeat(7,minmax(0,1fr))"
              : `repeat(${Math.ceil((dates.length + offset) / 7)},minmax(10px,1fr))`,
          }}
        >
          {short &&
            Array.from({ length: 7 }, (_, day) => (
              <small key={day}>
                {ui.format.dateTime(Date.UTC(2024, 0, 1 + day), {
                  weekday: "short",
                  timeZone: "UTC",
                })}
              </small>
            ))}
          {dates.map((date, i) => {
            const n = days[i].AI + days[i].MCP;
            const label = date + " · " + n + (" " + ui("calls"));
            return (
              <div
                key={date}
                title={label}
                role="img"
                aria-label={label}
                style={{
                  gridRow: short
                    ? 2 + Math.floor((i + offset) / 7)
                    : 1 + ((i + offset) % 7),
                  gridColumn: short
                    ? 1 + ((i + offset) % 7)
                    : 1 + Math.floor((i + offset) / 7),
                  color:
                    n && n / max > 0.3
                      ? "var(--primary-foreground)"
                      : "var(--muted-foreground)",
                  background: n
                    ? `color-mix(in srgb,var(--primary) ${20 + 80 * Math.sqrt(n / max)}%,var(--muted))`
                    : "var(--muted)",
                }}
              >
                {short && date.slice(8)}
              </div>
            );
          })}
        </div>
      </div>
      <small>
        {!short && ui("oneWeekPerColumnMondayToSunday") + " "}
        {ui("darkerColorsIndicateMoreCalls")}
      </small>
    </section>
  );
}
export function Charts({
  data,
  dates,
  label,
  tokens,
}: {
  tokens?: { ID: string; Name: string; LastUsed: number }[];
  data: Report;
  dates: string[];
  label: (k: string) => string;
}) {
  const ui = useMonitorText();
  const num = (value: number) =>
    ui.format.number(value, { maximumFractionDigits: 1 });

  const days = dates.map((d) => data.Days[d] ?? empty),
    series = { days, dates };
  const keys = Object.entries(data.Keys).sort(
    (a, b) => b[1].Calls - a[1].Calls,
  );
  const idle = tokens?.filter((t) => !data.Keys[t.ID]);
  const articles = Object.entries(data.Articles)
    .sort((a, b) => b[1].Edits - a[1].Edits)
    .slice(0, 5);
  const peak = Math.max(1, ...data.Hours);
  return (
    <>
      <Summary
        keyTotal={idle ? keys.length + idle.length : undefined}
        data={data}
        days={days}
      />
      <div className="monitor-pair main-trend">
        <Trend {...series} />
        <Pie groups={data.Groups} />
      </div>
      <div className="monitor-pair">
        <section className="panel">
          <h2>
            <KeyRound size={17} />
            <DeskText>{ui("mcpKeysByUsage")}</DeskText>
          </h2>
          {idle && (
            <small>
              {ui("activeThisPeriod")} {keys.length}{" "}
              {ui("includingHistoricalKeysInactive")} {idle.length} {ui("keys")}
            </small>
          )}
          <Bars
            items={[
              ...keys.map(([key, v]) => ({
                key,
                name: v.Name + " · " + key.slice(-6),
                n: v.Calls,
                detail: ui("successRateLastCall", {
                  rate: num((1 - v.Failures / v.Calls) * 100),
                  last: new Date(v.Last * 1000)
                    .toISOString()
                    .slice(0, 16)
                    .replace("T", " "),
                }),
              })),
              ...(idle ?? []).map((t) => ({
                key: t.ID,
                name: t.Name + " · " + t.ID.slice(-6),
                n: 0,
                detail: t.LastUsed
                  ? ui("lastUsed2") +
                    " " +
                    new Date(t.LastUsed * 1000)
                      .toISOString()
                      .slice(0, 16)
                      .replace("T", " ")
                  : ui("neverUsed"),
              })),
            ]}
          />
        </section>
        <Columns {...series} />
      </div>
      <div className="monitor-pair">
        <Calendar {...series} />
        <section className="panel">
          <h2>
            <Clock3 size={17} />
            <DeskText>{ui("hourlyDistributionUtc")}</DeskText>
          </h2>
          <div className="monitor-columns">
            {data.Hours.map((n, i) => (
              <div
                key={i}
                title={i + (" " + ui("h2") + " ") + n + (" " + ui("calls"))}
                role="img"
                aria-label={i + (" " + ui("h") + " ") + n + (" " + ui("calls"))}
              >
                <i style={{ height: (n * 100) / peak + "%" }} />
              </div>
            ))}
          </div>
          <div className="monitor-ticks">
            {["00", "06", "12", "18", "23"].map((h) => (
              <small key={h}>{h}:00</small>
            ))}
          </div>
        </section>
      </div>
      <section className="panel impact-panel">
        <div className="row">
          <h2>
            <GitCompareArrows size={17} />
            <DeskText>{ui("mcpContentChanges")}</DeskText>
          </h2>
          <small>
            {ui("sensitiveOperations2")} {data.Impact.sensitive || 0}{" "}
            {ui("calls")}
          </small>
        </div>
        <div className="impact-counts">
          {Object.entries(impacts)
            .filter(([k]) => k !== "sensitive" && k !== "lines")
            .map(([k, v]) => (
              <div key={k}>
                <small>
                  <DeskText>{ui.label(v)}</DeskText>
                </small>
                <strong>
                  <DeskText>{data.Impact[k] ?? 0}</DeskText>
                </strong>
              </div>
            ))}
          <div>
            <small>
              <DeskText>{ui("bodyAndSourceLines")}</DeskText>
            </small>
            <strong>
              {data.Compared ? (
                <>
                  <ins>+{num(data.Added)}</ins> <del>−{num(data.Removed)}</del>
                </>
              ) : (
                "—"
              )}
            </strong>
          </div>
        </div>
        <small>
          {ui("successfulOperations")} {data.Compared} {ui("completeDiffs")}
          {data.Unclassified > 0 &&
            " " +
              ui("operationStagesUnavailableForOlderRecords", {
                count: data.Unclassified,
              })}
        </small>
      </section>
      <div className="monitor-trio">
        <section className="panel">
          <h2>
            <DeskText>{ui("mostEditedArticlesTop5")}</DeskText>
          </h2>
          <Bars
            items={articles.map(([key, v]) => ({
              key,
              name: v.Name || key,
              n: v.Edits,
            }))}
          />
        </section>
        {(
          [
            [ui("popularMcpTools"), data.Tools],
            [ui("aiUsageByFeature"), data.Kinds],
          ] as const
        ).map(([title, counts]) => (
          <section className="panel" key={title}>
            <h2>
              <DeskText>{title}</DeskText>
            </h2>
            <Bars
              items={sorted(counts).map(([key, n]) => ({
                key,
                n,
                name: ui.label(label(key)),
              }))}
            />
          </section>
        ))}
      </div>
      <div className="monitor-pair">
        <section className="panel monitor-failures">
          <div className="row">
            <h2>
              <DeskText>{ui("failureReasons")}</DeskText>
            </h2>
            <small>
              {ui("allFailures")} {data.Current.Failures}
            </small>
          </div>
          <Bars
            items={sorted(data.Failures).map(([key, n]) => ({
              key,
              name: key,
              n,
            }))}
          />
        </section>
        <section className="panel">
          <div className="row">
            <h2>
              <DeskText>{ui("responseTimes")}</DeskText>
            </h2>
            <small>
              {data.Current.Measured
                ? ui("p95MsP99MsSamples", {
                    p95: data.P95,
                    p99: data.P99,
                    count: data.Current.Measured,
                  })
                : ui("noSamples")}
            </small>
          </div>
          <Bars
            items={["<100 ms", "100–499 ms", "500–999 ms", "1–3 s", "≥3 s"]
              .filter((k) => data.Latency[k])
              .map((key) => ({
                key,
                name: key,
                n: data.Latency[key],
              }))}
          />
        </section>
      </div>
    </>
  );
}

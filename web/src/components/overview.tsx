"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

import { CommentAvatar } from "./profile-hover";
import { chartInk } from "./chart-ink";
import { Landscape, DeskText } from "./desk-heading";
import { useState } from "react";
import {
  FileText,
  NotebookPen,
  MessageSquare,
  Images,
  ArrowUpRight,
  Plus,
  ChartColumn,
  ChartPie,
  History,
  MessageCircle,
  CheckCheck,
  CalendarDays,
  FolderOpen,
} from "lucide-react";
import { SafeLink as Link } from "./providers";
import type { Article, Comment } from "@/lib/api/types";
import { useData, useStats, useTerms, LoadingRows } from "./desk-data";
import { message } from "@/lib/api/client";
export function NewPost() {
  const ui = useInterfaceText();

  return (
    <Link className="solid" href="/admin/posts/new">
      <Plus size={16} />
      <DeskText>{ui("写文章")}</DeskText>
    </Link>
  );
}
export function StateBadge({ a }: { a: Article }) {
  const ui = useInterfaceText();

  return (
    <span
      className={
        "stage " +
        (a.published_revision
          ? a.revision === a.published_revision
            ? "online"
            : "updated"
          : "")
      }
    >
      <DeskText>
        {!a.published_revision
          ? ui("草稿")
          : a.revision === a.published_revision
            ? ui("已发布")
            : ui("有更新")}
      </DeskText>
    </span>
  );
}
function Trend({ trend }: { trend: Record<string, number> }) {
  const ui = useInterfaceText();

  const [days, period] = useState(30);
  const [index, hover] = useState<number>();
  const [today] = useState(() => Date.now());
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(today - (days - 1 - i) * 86400000).toISOString().slice(0, 10),
  );
  const intervals = days === 7 ? 3 : 4;
  const ticks = new Set(
    Array.from({ length: intervals + 1 }, (_, i) =>
      Math.round((i * (days - 1)) / intervals),
    ),
  );
  const counts = dates.map((d) => trend[d] ?? 0);
  const peak = Math.max(...counts);
  const max = Math.max(2, Math.ceil(peak / 2) * 2);
  const current = index ?? days - 1;
  return (
    <section className="panel publishing">
      <div className="row">
        <h2>
          <ChartColumn />
          <DeskText>{ui("发布趋势")}</DeskText>
        </h2>
        <select
          aria-label={ui("统计周期")}
          value={days}
          onChange={(e) => {
            period(Number(e.target.value));
            hover(undefined);
          }}
        >
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              {ui("近")} {n} {ui("天")}
            </option>
          ))}
        </select>
      </div>
      <div className="publish-summary">
        <span>
          <strong>
            <DeskText>{counts.reduce((a, b) => a + b, 0)}</DeskText>
          </strong>{" "}
          {ui("篇发布")}
        </span>
        <span>
          <DeskText>
            {ui("活跃")} {counts.filter(Boolean).length} {ui("天")}
          </DeskText>
        </span>
        <span>
          <DeskText>
            {ui("单日最高")} {peak} {ui("篇")}
          </DeskText>
        </span>
      </div>
      <div
        className="publish-plot"
        role="slider"
        tabIndex={0}
        aria-label={ui("每日发布数量")}
        aria-valuemin={1}
        aria-valuemax={days}
        aria-valuenow={current + 1}
        aria-valuetext={
          dates[current] +
          (" " + ui("发布") + " ") +
          counts[current] +
          (" " + ui("篇"))
        }
        onPointerLeave={() => hover(undefined)}
        onBlur={() => hover(undefined)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            hover(
              Math.max(
                0,
                Math.min(days - 1, current + (e.key === "ArrowLeft" ? -1 : 1)),
              ),
            );
          }
        }}
      >
        <div className="publish-scale">
          {[max, max / 2, 0].map((v) => (
            <small key={v}>{v}</small>
          ))}
        </div>
        <div className="publish-bars">
          {dates.map((d, i) => (
            <div
              key={d}
              onPointerEnter={() => hover(i)}
              onPointerDown={() => hover(i)}
              data-active={i === current}
            >
              {counts[i] > 0 && (
                <i style={{ height: (counts[i] * 100) / max + "%" }} />
              )}
              {ticks.has(i) && <small>{d.slice(5)}</small>}
            </div>
          ))}
          {index !== undefined ? (
            <span
              className="publish-tip"
              style={{
                left: `clamp(64px, ${((current + 0.5) * 100) / days}%, 100% - 64px)`,
              }}
            >
              {dates[current].slice(5)} {ui("· 发布")} {counts[current]}{" "}
              {ui("篇")}
            </span>
          ) : (
            !peak && (
              <span className="publish-none">
                {ui("这段时间还没有发布文章")}
              </span>
            )
          )}
        </div>
      </div>
    </section>
  );
}
export function Overview() {
  const ui = useInterfaceText();

  const stats = useStats(),
    terms = useTerms(),
    posts = useData<{ rows: Article[] }>(
      "/admin/articles?page=1&compact=1&limit=5",
    ),
    comments = useData<{ rows: Comment[] }>(
      "/admin/comments?page=1&status=pending&limit=4",
    );
  const d = stats.data;
  const categories = new Map(
    terms.data
      ?.filter((t) => t.kind === "categories")
      .map((t) => [t.slug, t.name]),
  );

  const groups = Object.entries(d?.categories || {}).sort(
    (a, b) => b[1] - a[1],
  );
  const total = groups.reduce((s, v) => s + v[1], 0);
  const stops = groups
    .map(([, n], i) => {
      const from =
          (groups.slice(0, i).reduce((s, v) => s + v[1], 0) * 100) / total,
        start = from + (n * 100) / total;
      return chartInk(i) + " " + from + "% " + start + "%";
    })
    .join(",");
  return (
    <>
      <section className="desk-welcome">
        <Landscape />
        <div>
          <small>
            <CalendarDays size={14} />
            {d ? (
              new Date(stats.dataUpdatedAt).toLocaleDateString("zh-CN", {
                year: "numeric",
                month: "long",
                day: "numeric",
                weekday: "long",
              })
            ) : (
              <span className="date-placeholder" aria-hidden />
            )}
          </small>
          <h1>{ui("内容概览")}</h1>
        </div>
        <NewPost />
        {d && d.pending_links > 0 && (
          <Link href="/admin/links" className="pending-links">
            {d.pending_links} {ui("条友链待审核 ↗")}
          </Link>
        )}
      </section>
      {!d ? (
        stats.error ? (
          <p role="alert">{message(stats.error, ui)}</p>
        ) : (
          <div className="stats" role="status" aria-label={ui("正在读取统计…")}>
            {[0, 1, 2, 3].map((i) => (
              <div className="panel" aria-hidden key={i}>
                <span className="stat-placeholder">
                  {ui("统计")}
                  <strong>—</strong>
                </span>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="stats">
          {(
            [
              [ui("已发布"), d.published, FileText, "posts?status=published"],
              [ui("草稿箱"), d.drafts, NotebookPen, "posts?status=draft"],
              [ui("待审评论"), d.pending, MessageSquare, "comments"],
              [ui("媒体文件"), d.media, Images, "media"],
            ] as const
          ).map(([label, n, Icon, path]) => (
            <Link className="panel" href={"/admin/" + path} key={label}>
              <Icon className="stat-icon" />
              <div>
                <span data-desk-ink>{label}</span>
                <strong data-desk-ink>{n.toLocaleString()}</strong>
              </div>
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </div>
      )}
      <div className="overview">
        {stats.isPending && (
          <>
            <div className="panel publishing" aria-hidden />
            <div className="panel category-breakdown" aria-hidden />
          </>
        )}
        {d && (
          <>
            <Trend trend={d.trend || {}} />
            <section className="panel category-breakdown">
              <div className="row">
                <h2>
                  <ChartPie />
                  <DeskText>{ui("分类分布")}</DeskText>
                </h2>
                <Link href="/admin/categories">
                  <DeskText>{ui("管理分类")}</DeskText>{" "}
                  <ArrowUpRight size={15} />
                </Link>
              </div>
              <small>{ui("含草稿及未分类文章")}</small>
              <div className="distribution">
                <div
                  className="ring"
                  style={{
                    background: stops
                      ? "conic-gradient(" + stops + ")"
                      : "var(--muted)",
                  }}
                >
                  <b>
                    {total}
                    <small>{ui("文章总数")}</small>
                  </b>
                </div>
                <div className="grow">
                  {!groups.length && <small>{ui("还没有文章")}</small>}
                  {groups.map(([k, n], i) => (
                    <div className="row" key={k}>
                      <i style={{ background: chartInk(i) }} />
                      <span className="grow">
                        <DeskText>
                          {categories.get(k) || k || ui("未分类")}
                        </DeskText>
                      </span>
                      <b>
                        <DeskText>{n}</DeskText>
                      </b>
                      <small>
                        <DeskText>
                          {total ? +((n * 100) / total).toFixed(1) : 0}%
                        </DeskText>
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
        <section className="panel">
          <div className="row">
            <h2>
              <History />
              <DeskText>{ui("最近编辑")}</DeskText>
            </h2>
            <Link href="/admin/posts">
              <DeskText>{ui("查看全部")}</DeskText> <ArrowUpRight size={15} />
            </Link>
          </div>
          {posts.data?.rows.map((a) => (
            <Link className="line" key={a.id} href={"/admin/posts/" + a.id}>
              <div className="recent-info">
                <span>
                  <DeskText>{a.title}</DeskText>
                </span>
                <small>
                  <DeskText>
                    {categories.get(a.category) || a.category || ui("未分类")} ·{" "}
                    {a.word_count.toLocaleString()} {ui("字")}
                  </DeskText>
                </small>
              </div>
              <StateBadge a={a} />
              <ArrowUpRight size={16} />
            </Link>
          ))}
          {posts.isPending && <LoadingRows label={ui("正在读取文章…")} />}
          {posts.error
            ? message(posts.error, ui)
            : posts.data &&
              !posts.data.rows.length && (
                <div className="overview-empty">
                  <FolderOpen />
                  <span>{ui("还没有文章")}</span>
                  <Link href="/admin/posts/new">{ui("创建第一篇文章 ↗")}</Link>
                </div>
              )}
        </section>
        <section className="panel">
          <div className="row">
            <h2>
              <MessageCircle />
              <DeskText>{ui("待审评论")}</DeskText>
            </h2>
            <Link href="/admin/comments">
              <DeskText>{ui("去审核")}</DeskText> <ArrowUpRight size={15} />
            </Link>
          </div>
          {comments.data?.rows.map((v) => (
            <div key={v.id} className="line">
              <CommentAvatar comment={v} />
              <div className="min-w-0 flex-1">
                <DeskText>{v.nickname}</DeskText>
                <small className="truncate">
                  <DeskText>{v.body}</DeskText>
                </small>
              </div>
            </div>
          ))}
          {comments.isPending && <LoadingRows label={ui("正在读取评论…")} />}
          {comments.error
            ? message(comments.error, ui)
            : comments.data &&
              !comments.data.rows.length && (
                <div className="overview-empty">
                  <CheckCheck />
                  <span>{ui("没有待审核的评论")}</span>
                  <Link href="/admin/comments">{ui("查看全部评论 ↗")}</Link>
                </div>
              )}
        </section>
      </div>
    </>
  );
}

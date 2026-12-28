"use client";
import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { VaultButton } from "./note-import";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { SafeLink as Link, useGuard } from "./providers";
import { api, message } from "@/lib/api/client";
import { CommentAvatar, Website } from "./profile-hover";
import type { Article, Term, Comment } from "@/lib/api/types";
import { ReferenceCard } from "./reference-card";
import { Badge } from "./ui/badge";
import { NewPost, StateBadge } from "./overview";
import {
  ask,
  Pager,
  BatchBar,
  LoadingRows,
  articleListPath,
  useData,
  useAction,
  useTerms,
  useStats,
} from "./desk-data";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { colorFor } from "@/lib/headings";
import { Hash, Folder, ArrowUpRight } from "lucide-react";
import { imageBytes, ListThumbnail } from "@/components/media-image";

export function Articles() {
  const params = useSearchParams();
  const [filters, filter] = useState({
      q: "",
      status: params.get("status") || "",
      category: params.get("category") || "",
      tag: params.get("tag") || "",
      sort: "",
    }),
    [page, go] = useState(0),
    [checked, select] = useState<string[]>([]);
  const { run, busy } = useAction(),
    terms = useTerms();
  const data = useData<{ rows: Article[]; total: number }>(
    articleListPath(filters, page),
  );
  const rows = data.data?.rows || [],
    selected = rows.filter((a) => checked.includes(a.id));
  const names = new Map(
    terms.data?.map((t) => [t.kind + "/" + t.slug, t.name]),
  );
  function metadata(a: Article) {
    return [
      names.get("categories/" + a.category) || "未分类",
      "/" + a.slug,
      ...(a.tags ?? [])
        .slice(0, 3)
        .map((slug) => "#" + (names.get("tags/" + slug) || slug)),
      a.published_at?.slice(0, 10),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function update(key: string, v: string) {
    filter({ ...filters, [key]: v });
    select([]);
    go(0);
  }
  async function batch(action: string, posts: Article[]) {
    const label =
      action === "publish"
        ? "发布"
        : action === "delete"
          ? "永久删除（含版本和评论）"
          : "撤回";
    if (!(await ask(label + " " + posts.length + " 篇文章？"))) return;
    await run(async () => {
      const result = await api<{ id: string; success: boolean }[]>(
        "/admin/articles/batch",
        {
          method: "POST",
          body: {
            action,
            items: posts.map(({ id, version, revision }) => ({
              id,
              version,
              revision,
            })),
          },
        },
      );
      const failed = result.filter((x) => !x.success).map((x) => x.id);
      select(failed);
      if (posts.length - failed.length === rows.length && page) go(page - 1);
      if (failed.length) {
        await data.refetch();
        throw Error(
          "成功 " +
            (posts.length - failed.length) +
            " 篇，处理失败：" +
            posts
              .filter((a) => failed.includes(a.id))
              .map((a) => a.title)
              .join("、"),
        );
      }
    });
  }
  return (
    <>
      <div className="row">
        <h1>全部文章</h1>
        <div className="flex gap-3 flex-wrap items-center">
          <VaultButton />
          <NewPost />
        </div>
      </div>
      <div className="bar article-filters">
        <input
          placeholder="搜索文章…"
          aria-label="搜索文章"
          value={filters.q}
          onChange={(e) => update("q", e.target.value)}
        />
        <select
          aria-label="发布状态"
          value={filters.status}
          onChange={(e) => update("status", e.target.value)}
        >
          <option value="">全部状态</option>
          <option value="published">已发布</option>
          <option value="draft">草稿</option>
          <option value="changed">有更新</option>
        </select>
        {(["categories", "tags"] as const).map((k) => (
          <select
            key={k}
            aria-label={k === "categories" ? "分类" : "标签"}
            value={k === "categories" ? filters.category : filters.tag}
            onChange={(e) =>
              update(k === "categories" ? "category" : "tag", e.target.value)
            }
          >
            <option value="">
              {k === "categories" ? "全部分类" : "全部标签"}
            </option>
            {terms.data
              ?.filter((t) => t.kind === k)
              .map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name}
                </option>
              ))}
          </select>
        ))}
        <select
          aria-label="排序"
          onChange={(e) => update("sort", e.target.value)}
        >
          <option value="">最近编辑</option>
          <option value="oldest">最早编辑</option>
          <option value="published">发布时间</option>
          <option value="title">文章标题</option>
        </select>
      </div>
      {!!selected.length && (
        <BatchBar
          label={`已选 ${selected.length} 篇`}
          clear={() => select([])}
          busy={busy}
        >
          {["发布", "撤回", "删除"].map((v, i) => (
            <button
              key={v}
              className={i === 2 ? "danger" : undefined}
              disabled={busy}
              onClick={() =>
                batch(["publish", "unpublish", "delete"][i], selected)
              }
            >
              批量{v}
            </button>
          ))}
        </BatchBar>
      )}
      <div className="panel records">
        <table aria-label="文章列表">
          <thead>
            <tr className="line">
              <th>
                <input
                  aria-label="全选本页"
                  type="checkbox"
                  checked={!!rows.length && rows.length === selected.length}
                  onChange={(e) =>
                    select(e.target.checked ? rows.map((a) => a.id) : [])
                  }
                />
              </th>
              <th>文章标题 / 分类</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="line">
                <td>
                  <input
                    aria-label={"选择 " + a.title}
                    type="checkbox"
                    checked={checked.includes(a.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...checked, a.id]
                          : checked.filter((k) => k !== a.id),
                      )
                    }
                  />
                </td>
                <td className="min-w-0 w-full">
                  <Link
                    className="article-summary"
                    href={"/admin/posts/" + a.id}
                  >
                    {a.cover && (
                      <ListThumbnail
                        className="list-cover"
                        width={62}
                        height={42}
                        src={imageBytes({
                          id: a.cover,
                          generation: a.cover_generation,
                          visibility: a.cover_public ? "public" : "private",
                        })}
                        alt=""
                      />
                    )}
                    <b>
                      <DeskText>{a.title}</DeskText>
                    </b>
                    <small>
                      <DeskText>{metadata(a)}</DeskText>
                    </small>
                  </Link>
                </td>
                <td>
                  <StateBadge a={a} />
                </td>
                <td>
                  <div className="flex gap-2 items-center">
                    <Link href={"/admin/posts/" + a.id}>
                      <DeskText>编辑</DeskText>
                    </Link>
                    <button
                      disabled={busy}
                      onClick={() =>
                        batch(a.published_revision ? "unpublish" : "publish", [
                          a,
                        ])
                      }
                    >
                      <DeskText>
                        {a.published_revision ? "撤回" : "发布"}
                      </DeskText>
                    </button>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() => batch("delete", [a])}
                    >
                      <DeskText>删除</DeskText>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty">
            {data.error ? (
              message(data.error)
            ) : data.isPending ? (
              <LoadingRows label="加载中…" />
            ) : (
              "暂无匹配文章"
            )}
          </div>
        )}
      </div>
      <Pager
        total={data.isPending ? undefined : (data.data?.total ?? 0)}
        page={page}
        go={(n) => {
          select([]);
          go(n);
        }}
      />
    </>
  );
}
function ConfigSheet({
  open,
  close,
  title,
  description,
  submit,
  busy,
  compact,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  description: string;
  submit: string;
  busy: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const initial = useRef("");
  const guard = useGuard();
  useEffect(() => {
    if (open) return () => guard.setDirty(false, "config-sheet");
  }, [open, guard]);
  const motion = useDeskMotion();
  function values() {
    const form = body.current?.querySelector("form");
    return form ? JSON.stringify(Array.from(new FormData(form))) : "";
  }
  async function dismiss() {
    if (busy) return;
    if (
      initial.current !== values() &&
      !(await ask("有未保存的修改，确定放弃吗？"))
    )
      return;
    close();
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) void dismiss();
      }}
    >
      <SheetContent
        {...motion}
        className={
          compact
            ? "preferences config-sheet compact"
            : "preferences config-sheet"
        }
        onOpenAutoFocus={() => {
          initial.current = values();
        }}
      >
        <header>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </header>
        <div
          ref={body}
          className="sheet-scroll"
          onChange={() =>
            guard.setDirty(initial.current !== values(), "config-sheet")
          }
        >
          {children}
        </div>
        <footer>
          <button disabled={busy} onClick={dismiss}>
            取消
          </button>
          <button disabled={busy} className="solid" form="config-form">
            <DeskText>{submit}</DeskText>
          </button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
export function Comments() {
  const [page, go] = useState(0),
    [status, set] = useState("pending"),
    [reply, edit] = useState<Comment>(),
    [selected, select] = useState<string[]>([]);
  const data = useData<{ rows: Comment[]; total: number }>(
    "/admin/comments?page=1&limit=10&status=" + status + "&offset=" + page * 10,
  );
  const { run, busy } = useAction();
  async function save(v: Comment, state: string, text = v.reply) {
    if (state === "delete" && !(await ask("永久删除这条评论？"))) return;
    await run(async () => {
      await api(
        "/admin/comments/" + v.id,
        state === "delete"
          ? { method: "DELETE" }
          : { method: "PATCH", body: { status: state, reply: text } },
      );
      edit(undefined);
      if (
        page &&
        data.data?.rows.length === 1 &&
        (state === "delete" || (status && status !== state))
      )
        go(page - 1);
    });
  }
  return (
    <>
      <div className="row">
        <h1>评论管理</h1>
        <select
          aria-label="评论状态"
          value={status}
          onChange={(e) => {
            set(e.target.value);
            select([]);
            go(0);
          }}
        >
          <option value="pending">待审核</option>
          <option value="approved">已通过</option>
          <option value="rejected">已拒绝</option>
          <option value="">全部评论</option>
        </select>
      </div>
      {data.data?.rows.length ? (
        <div className="bar">
          <label className="review-select inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              aria-label="全选评论"
              checked={data.data.rows.every((c) => selected.includes(c.id))}
              onChange={(e) =>
                select(e.target.checked ? data.data.rows.map((v) => v.id) : [])
              }
            />{" "}
            <DeskText>全选本页</DeskText>
          </label>
          {selected.length > 0 && (
            <BatchBar
              label={`已选 ${selected.length} 条`}
              clear={() => select([])}
              busy={busy}
            >
              {["approved", "rejected"].map((state, i) => (
                <button
                  key={state}
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await ask(
                        "确定批量" +
                          (i ? "拒绝" : "通过") +
                          selected.length +
                          " 条评论？",
                      )
                    )
                      run(async () => {
                        const rows = data.data.rows.filter((c) =>
                          selected.includes(c.id),
                        );
                        const results = await Promise.allSettled(
                          rows.map((v) =>
                            api("/admin/comments/" + v.id, {
                              method: "PATCH",
                              body: { status: state, reply: v.reply },
                            }),
                          ),
                        );
                        const failed = rows.filter(
                          (_, i) => results[i].status === "rejected",
                        );
                        select(failed.map((v) => v.id));
                        if (
                          page &&
                          rows.length === data.data.rows.length &&
                          !failed.length
                        )
                          go(page - 1);
                        if (failed.length) {
                          await data.refetch();
                          throw Error(failed.length + " 条评论操作失败");
                        }
                      });
                  }}
                >
                  批量{i ? "拒绝" : "通过"}
                </button>
              ))}
            </BatchBar>
          )}
        </div>
      ) : null}
      {data.data?.rows.map((v) => (
        <article className="panel review-card" key={v.id}>
          <header className="review-author">
            <CommentAvatar comment={v} />
            <div className="review-byline">
              <div className="flex flex-wrap items-center gap-2">
                <b>
                  <DeskText>{v.nickname}</DeskText>
                </b>
                <Website url={v.website} label={v.website_name} />
              </div>
              <small>
                <DeskText>
                  {
                    {
                      pending: "待审核",
                      approved: "已通过",
                      rejected: "已拒绝",
                    }[v.status]
                  }
                  {" · "}
                </DeskText>{" "}
                <time dateTime={v.created_at}>
                  <DeskText>{v.created_at.slice(0, 10)}</DeskText>
                </time>
              </small>
            </div>
            <input
              type="checkbox"
              aria-label={"选择 " + v.nickname}
              checked={selected.includes(v.id)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, v.id]
                    : selected.filter((id) => id !== v.id),
                )
              }
            />
          </header>
          <p className="whitespace-pre-wrap">
            <DeskText>{v.body}</DeskText>
          </p>
          <ReferenceCard
            articleId={v.article_id}
            title={v.title || "查看原文"}
          />
          {v.reply && (
            <blockquote>
              <DeskText>站主回复 · {v.reply}</DeskText>
            </blockquote>
          )}
          <div className="bar">
            {v.status !== "approved" && (
              <button
                className="solid"
                disabled={busy}
                onClick={() => save(v, "approved")}
              >
                <DeskText>通过</DeskText>
              </button>
            )}
            <button onClick={() => edit(v)}>
              <DeskText>公开回复</DeskText>
            </button>
            {v.status !== "rejected" && (
              <button disabled={busy} onClick={() => save(v, "rejected")}>
                <DeskText>拒绝</DeskText>
              </button>
            )}
            <button
              className="danger"
              disabled={busy}
              onClick={() => save(v, "delete")}
            >
              <DeskText>删除</DeskText>
            </button>
          </div>
        </article>
      ))}
      {!data.data?.rows.length && (
        <p className="panel empty">
          {data.error ? (
            message(data.error)
          ) : data.isPending ? (
            <LoadingRows label="加载中…" />
          ) : (
            "暂无评论"
          )}
        </p>
      )}
      <Pager
        page={page}
        total={data.isPending ? undefined : (data.data?.total ?? 0)}
        go={(n) => {
          select([]);
          go(n);
        }}
      />
      <ConfigSheet
        open={!!reply}
        close={() => edit(undefined)}
        title="公开回复"
        description={`${reply?.title ? reply.title + " · " : ""}回复后，评论与回复将一起公开。`}
        busy={busy}
        submit="确认回复"
      >
        {reply && (
          <form
            id="config-form"
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              save(
                reply,
                "approved",
                String(new FormData(e.currentTarget).get("reply")),
              );
            }}
          >
            <p>
              <DeskText>
                {reply.nickname} · {reply.body}
              </DeskText>
            </p>
            <textarea
              aria-label="回复内容"
              name="reply"
              required
              maxLength={2000}
              defaultValue={reply.reply}
            />
          </form>
        )}
      </ConfigSheet>
    </>
  );
}
export function Terms({ kind }: { kind: Term["kind"] }) {
  const data = useTerms(),
    stats = useStats(),
    { run, busy } = useAction();
  const [item, edit] = useState<Term>(),
    [open, toggle] = useState(false),
    [query, search] = useState(""),
    [sort, order] = useState("count"),
    [color, paint] = useState("");
  const linked = useData<{ rows: Article[]; total: number }>(
    "/admin/articles?page=1&compact=1&limit=100&" +
      (kind === "tags" ? "tag" : "category") +
      "=" +
      item?.slug,
    !!item && open,
  );
  function configure(t?: Term) {
    edit(t);
    paint(colorFor(t?.slug || kind, t?.color));
    toggle(true);
  }
  const title = kind === "categories" ? "分类" : "标签",
    path = "/admin/terms/" + kind + "/";
  const fields = (t?: Term) => (
    <form
      id="config-form"
      className="fields"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget,
          d = Object.fromEntries(new FormData(form));
        run(async () => {
          await api(path + (t?.slug || d.slug), {
            method: t ? "PATCH" : "POST",
            body: {
              name: d.name,
              color: d.color || "",
              icon: d.icon || "",
              priority: Number(d.priority || 0),
            },
          });
          form.reset();
          edit(undefined);
          toggle(false);
        });
      }}
    >
      <input
        name="name"
        placeholder={title + "名称"}
        defaultValue={t?.name}
        required
        maxLength={40}
      />
      {!t && (
        <input
          placeholder="链接别名，如 design"
          required
          name="slug"
          pattern="[a-z0-9][a-z0-9\-]{0,39}"
        />
      )}
      <label>
        <DeskText>卡片颜色</DeskText>
        <input
          aria-label="卡片颜色"
          type="color"
          name="color"
          value={color}
          onChange={(e) => paint(e.target.value)}
        />
      </label>
      {t && (
        <small>
          <DeskText>
            固定链接 /{kind}/{t.slug}
          </DeskText>
        </small>
      )}
      {kind === "categories" && (
        <>
          <select aria-label="分类图标" name="icon" defaultValue={t?.icon}>
            {["", "Code", "Server", "Coffee", "Terminal", "Layers"].map(
              (v, i) => (
                <option key={v} value={v}>
                  {["文件夹", "代码", "服务器", "咖啡", "终端", "图层"][i]}
                </option>
              ),
            )}
          </select>
          <select
            aria-label="首页推荐"
            name="priority"
            defaultValue={t?.priority}
          >
            {["不推荐", "首页第一位", "首页第二位", "首页第三位"].map(
              (v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ),
            )}
          </select>
        </>
      )}
    </form>
  );
  const count = (t: Term) => stats.data?.[kind]?.[t.slug] || 0;
  const rows = data.data
    ?.filter(
      (t) =>
        t.kind === kind &&
        (t.name + " " + t.slug).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "count"
        ? count(b) - count(a)
        : a.name.localeCompare(b.name, "zh"),
    );
  return (
    <>
      <div className="row">
        <h1>{title}管理</h1>
        <button className="solid" onClick={() => configure()}>
          <DeskText>新建{title}</DeskText>
        </button>
      </div>
      <div className="bar">
        <input
          placeholder={"搜索" + title + "或别名"}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="排序"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="count">文章数量</option>
          <option value="name">名称排序</option>
        </select>
        <small>
          {rows?.length || 0} 个{title}
        </small>
      </div>
      <div className="term-cards">
        {rows?.map((t) => (
          <button
            className="term-tile"
            key={t.slug}
            onClick={() => configure(t)}
            style={{ color: colorFor(t.slug, t.color) }}
          >
            <span>
              {kind === "tags" ? <Hash /> : <Folder />}
              <ArrowUpRight size={16} />
            </span>
            <strong>
              <DeskText>{t.name}</DeskText>
            </strong>
            <span>
              <DeskText>/{t.slug}</DeskText>
              <b>
                <DeskText>
                  {stats.data
                    ? count(t) + " 篇"
                    : stats.error
                      ? "统计不可用"
                      : "统计中…"}{" "}
                  {!!t.priority && " · 推荐 " + t.priority}
                </DeskText>
              </b>
            </span>
          </button>
        ))}
      </div>
      {!rows?.length && (
        <div className="empty">
          {data.error ? (
            message(data.error)
          ) : data.isLoading ? (
            <LoadingRows label="加载中…" />
          ) : (
            "暂无匹配" + title
          )}
        </div>
      )}
      <ConfigSheet
        open={open}
        close={() => toggle(false)}
        compact={kind === "tags"}
        title={(item ? "编辑" : "新建") + title}
        description="修改名称与配色，已有引用将保留。"
        busy={busy}
        submit={item ? "保存修改" : "确认创建"}
      >
        {fields(item)}
        {item && (
          <>
            <section className="references">
              <h3>
                <span>
                  <DeskText>关联文章</DeskText>
                </span>
                <small>{linked.data?.total ?? count(item)} 篇</small>
              </h3>
              {linked.error ? (
                <p role="alert">
                  {message(linked.error)}{" "}
                  <button
                    className="action-link"
                    onClick={() => void linked.refetch()}
                  >
                    重试
                  </button>
                </p>
              ) : linked.isPending ? (
                <p role="status">正在读取…</p>
              ) : linked.data.rows.length ? (
                <>
                  <ul>
                    {linked.data.rows.map((a) => (
                      <li data-desk-item key={a.id}>
                        <ReferenceCard articleId={a.id} title={a.title}>
                          <StateBadge a={a} />
                          <Badge variant="outline">
                            <DeskText>修订 {a.revision}</DeskText>
                          </Badge>
                        </ReferenceCard>
                      </li>
                    ))}
                  </ul>
                  {linked.data.total > linked.data.rows.length && (
                    <Link
                      className="action-link mt-3 inline-block"
                      href={
                        "/admin/posts?" +
                        new URLSearchParams({
                          [kind === "tags" ? "tag" : "category"]: item.slug,
                        })
                      }
                    >
                      <DeskText>查看全部关联文章 ↗</DeskText>
                    </Link>
                  )}
                </>
              ) : (
                <p>暂无关联文章</p>
              )}
            </section>
            <button
              className="text-destructive mt-auto"
              disabled={busy}
              onClick={async () => {
                if (await ask("删除「" + item.name + "」？"))
                  run(async () => {
                    await api(path + item.slug, { method: "DELETE" });
                    toggle(false);
                  });
              }}
            >
              <DeskText>删除{title}</DeskText>
            </button>
          </>
        )}
      </ConfigSheet>
    </>
  );
}

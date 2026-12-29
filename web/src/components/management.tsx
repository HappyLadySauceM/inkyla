"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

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
  useListPage,
} from "./desk-data";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { colorFor } from "@/lib/headings";
import dynamic from "next/dynamic";
import { PostTranslation } from "./post-translation";
import {
  Hash,
  Folder,
  ArrowUpRight,
  List,
  CloudUpload,
  CloudDownload,
  Trash2,
} from "lucide-react";
import { imageBytes, ListThumbnail } from "@/components/media-image";

const ArticleProperties = dynamic(() =>
  import("./writer").then((m) => m.ArticleProperties),
);

export function Articles() {
  const [editing, edit] = useState<Article>();
  const ui = useInterfaceText();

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
      names.get("categories/" + a.category) || ui("未分类"),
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
        ? ui("发布")
        : action === "delete"
          ? ui("永久删除（含版本和评论）")
          : ui("取消发布");
    if (!(await ask(label + " " + posts.length + (" " + ui("篇文章？")))))
      return;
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
          ui("成功") +
            " " +
            (posts.length - failed.length) +
            (" " + ui("篇，处理失败：")) +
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
        <h1>{ui("全部文章")}</h1>
        <div className="flex gap-3 flex-wrap items-center">
          <VaultButton />
          <NewPost />
        </div>
      </div>
      <div className="bar article-filters">
        <input
          placeholder={ui("搜索文章…")}
          aria-label={ui("搜索文章")}
          value={filters.q}
          onChange={(e) => update("q", e.target.value)}
        />
        <select
          aria-label={ui("发布状态")}
          value={filters.status}
          onChange={(e) => update("status", e.target.value)}
        >
          <option value="">{ui("全部状态")}</option>
          <option value="published">{ui("已发布")}</option>
          <option value="draft">{ui("草稿")}</option>
          <option value="changed">{ui("有更新")}</option>
        </select>
        {(["categories", "tags"] as const).map((k) => (
          <select
            key={k}
            aria-label={k === "categories" ? ui("分类") : ui("标签")}
            value={k === "categories" ? filters.category : filters.tag}
            onChange={(e) =>
              update(k === "categories" ? "category" : "tag", e.target.value)
            }
          >
            <option value="">
              {k === "categories" ? ui("全部分类") : ui("全部标签")}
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
          aria-label={ui("排序")}
          onChange={(e) => update("sort", e.target.value)}
        >
          <option value="">{ui("最近编辑")}</option>
          <option value="oldest">{ui("最早编辑")}</option>
          <option value="published">{ui("发布时间")}</option>
          <option value="title">{ui("文章标题")}</option>
        </select>
      </div>
      {!!selected.length && (
        <BatchBar
          label={ui("已选 {} 篇", selected.length)}
          clear={() => select([])}
          busy={busy}
        >
          <PostTranslation
            posts={selected}
            batch
            disabled={busy}
            done={() => select([])}
          />
          {(
            [
              ["publish", ui("批量发布"), CloudUpload],
              ["unpublish", ui("批量取消发布"), CloudDownload],
              ["delete", ui("批量删除"), Trash2],
            ] as const
          ).map(([action, label, Icon]) => (
            <button
              key={action}
              title={label}
              aria-label={label}
              className={action === "delete" ? "danger" : undefined}
              disabled={busy}
              onClick={() => batch(action, selected)}
            >
              <Icon size={16} />
            </button>
          ))}
        </BatchBar>
      )}
      <div className="panel records">
        <table aria-label={ui("文章列表")}>
          <thead>
            <tr className="line">
              <th>
                <input
                  aria-label={ui("全选本页")}
                  type="checkbox"
                  checked={!!rows.length && rows.length === selected.length}
                  onChange={(e) =>
                    select(e.target.checked ? rows.map((a) => a.id) : [])
                  }
                />
              </th>
              <th>{ui("文章标题 / 分类")}</th>
              <th>{ui("状态")}</th>
              <th>{ui("操作")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="line">
                <td>
                  <input
                    aria-label={ui("选择") + " " + a.title}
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
                  <div className="post-actions flex gap-1 items-center">
                    <button
                      title={ui("文章属性")}
                      aria-label={ui("文章属性")}
                      disabled={busy}
                      onClick={() => edit(a)}
                    >
                      <List size={16} />
                    </button>
                    <PostTranslation posts={[a]} disabled={busy} />
                    <button
                      title={a.published_revision ? ui("取消发布") : ui("发布")}
                      aria-label={
                        a.published_revision ? ui("取消发布") : ui("发布")
                      }
                      disabled={busy}
                      onClick={() =>
                        batch(a.published_revision ? "unpublish" : "publish", [
                          a,
                        ])
                      }
                    >
                      {a.published_revision ? (
                        <CloudDownload size={16} />
                      ) : (
                        <CloudUpload size={16} />
                      )}
                    </button>
                    <button
                      title={ui("删除")}
                      aria-label={ui("删除")}
                      className="danger"
                      disabled={busy}
                      onClick={() => batch("delete", [a])}
                    >
                      <Trash2 size={16} />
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
              message(data.error, ui)
            ) : data.isPending ? (
              <LoadingRows label={ui("加载中…")} />
            ) : (
              ui("暂无匹配文章")
            )}
          </div>
        )}
      </div>
      {editing && (
        <ArticleProperties
          key={editing.id}
          article={editing}
          close={() => edit(undefined)}
        />
      )}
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
  const ui = useInterfaceText();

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
      !(await ask(ui("有未保存的修改，确定放弃吗？")))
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
            {ui("取消")}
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
  const ui = useInterfaceText();

  const [page, go] = useState(0),
    [status, set] = useState("pending"),
    [reply, edit] = useState<Comment>(),
    [selected, select] = useState<string[]>([]);
  const data = useData<{ rows: Comment[]; total: number }>(
    "/admin/comments?page=1&limit=10&status=" + status + "&offset=" + page * 10,
  );
  const { run, busy } = useAction();
  async function save(v: Comment, state: string, text = v.reply) {
    if (state === "delete" && !(await ask(ui("永久删除这条评论？")))) return;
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
        <h1>{ui("评论管理")}</h1>
        <select
          aria-label={ui("评论状态")}
          value={status}
          onChange={(e) => {
            set(e.target.value);
            select([]);
            go(0);
          }}
        >
          <option value="pending">{ui("待审核")}</option>
          <option value="approved">{ui("已通过")}</option>
          <option value="rejected">{ui("已拒绝")}</option>
          <option value="">{ui("全部评论")}</option>
        </select>
      </div>
      {data.data?.rows.length ? (
        <div className="bar">
          <label className="review-select inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              aria-label={ui("全选评论")}
              checked={data.data.rows.every((c) => selected.includes(c.id))}
              onChange={(e) =>
                select(e.target.checked ? data.data.rows.map((v) => v.id) : [])
              }
            />{" "}
            <DeskText>{ui("全选本页")}</DeskText>
          </label>
          {selected.length > 0 && (
            <BatchBar
              label={ui("已选 {} 条", selected.length)}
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
                        ui("确定批量") +
                          (i ? ui("拒绝") : ui("通过")) +
                          selected.length +
                          (" " + ui("条评论？")),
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
                          throw Error(
                            failed.length + (" " + ui("条评论操作失败")),
                          );
                        }
                      });
                  }}
                >
                  {ui("批量")}
                  {i ? ui("拒绝") : ui("通过")}
                </button>
              ))}
            </BatchBar>
          )}
        </div>
      ) : null}
      <section className="management-list divide-y rounded-xl border bg-card empty:hidden">
        {data.data?.rows.map((v) => (
          <article className="review-card" key={v.id}>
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
                        pending: ui("待审核"),
                        approved: ui("已通过"),
                        rejected: ui("已拒绝"),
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
                aria-label={ui("选择") + " " + v.nickname}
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
              title={v.title || ui("查看原文")}
            />
            {v.reply && (
              <blockquote>
                <DeskText>
                  {ui("站主回复 ·")} {v.reply}
                </DeskText>
              </blockquote>
            )}
            <div className="bar">
              {v.status !== "approved" && (
                <button
                  className="solid"
                  disabled={busy}
                  onClick={() => save(v, "approved")}
                >
                  <DeskText>{ui("通过")}</DeskText>
                </button>
              )}
              <button onClick={() => edit(v)}>
                <DeskText>{ui("公开回复")}</DeskText>
              </button>
              {v.status !== "rejected" && (
                <button disabled={busy} onClick={() => save(v, "rejected")}>
                  <DeskText>{ui("拒绝")}</DeskText>
                </button>
              )}
              <button
                className="danger"
                disabled={busy}
                onClick={() => save(v, "delete")}
              >
                <DeskText>{ui("删除")}</DeskText>
              </button>
            </div>
          </article>
        ))}
      </section>
      {!data.data?.rows.length && (
        <p className="panel empty">
          {data.error ? (
            message(data.error, ui)
          ) : data.isPending ? (
            <LoadingRows label={ui("加载中…")} />
          ) : (
            ui("暂无评论")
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
        title={ui("公开回复")}
        description={ui(
          "{}回复后，评论与回复将一起公开。",
          reply?.title ? reply.title + " · " : "",
        )}
        busy={busy}
        submit={ui("确认回复")}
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
              aria-label={ui("回复内容")}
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
  const ui = useInterfaceText();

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
  const title = kind === "categories" ? ui("分类") : ui("标签"),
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
        placeholder={title + ui("名称")}
        defaultValue={t?.name}
        required
        maxLength={40}
      />
      {!t && (
        <input
          placeholder={ui("链接别名，如 design")}
          required
          name="slug"
          pattern="[a-z0-9][a-z0-9\-]{0,39}"
        />
      )}
      <label>
        <DeskText>{ui("卡片颜色")}</DeskText>
        <input
          aria-label={ui("卡片颜色")}
          type="color"
          name="color"
          value={color}
          onChange={(e) => paint(e.target.value)}
        />
      </label>
      {t && (
        <small>
          <DeskText>
            {ui("固定链接 /")}
            {kind}/{t.slug}
          </DeskText>
        </small>
      )}
      {kind === "categories" && (
        <>
          <select
            aria-label={ui("分类图标")}
            name="icon"
            defaultValue={t?.icon}
          >
            {["", "Code", "Server", "Coffee", "Terminal", "Layers"].map(
              (v, i) => (
                <option key={v} value={v}>
                  {
                    [
                      ui("文件夹"),
                      ui("代码"),
                      ui("服务器"),
                      ui("咖啡"),
                      ui("终端"),
                      ui("图层"),
                    ][i]
                  }
                </option>
              ),
            )}
          </select>
          <select
            aria-label={ui("首页推荐")}
            name="priority"
            defaultValue={t?.priority}
          >
            {[
              ui("不推荐"),
              ui("首页第一位"),
              ui("首页第二位"),
              ui("首页第三位"),
            ].map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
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
  const { visible, pager } = useListPage(
    rows ?? [],
    JSON.stringify([kind, query, sort]),
    12,
  );
  return (
    <>
      <div className="row">
        <h1>
          {title}
          {ui("管理")}
        </h1>
        <button className="solid" onClick={() => configure()}>
          <DeskText>
            {ui("新建")}
            {title}
          </DeskText>
        </button>
      </div>
      <div className="bar">
        <input
          placeholder={ui("搜索") + title + ui("或别名")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={ui("排序")}
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="count">{ui("文章数量")}</option>
          <option value="name">{ui("名称排序")}</option>
        </select>
        <small>
          {rows?.length || 0} {ui("个")}
          {title}
        </small>
      </div>
      <div className="term-cards">
        {visible.map((t) => (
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
                    ? count(t) + (" " + ui("篇"))
                    : stats.error
                      ? ui("统计不可用")
                      : ui("统计中…")}{" "}
                  {!!t.priority && " " + ui("· 推荐") + " " + t.priority}
                </DeskText>
              </b>
            </span>
          </button>
        ))}
      </div>
      {pager}
      {!rows?.length && (
        <div className="empty">
          {data.error ? (
            message(data.error, ui)
          ) : data.isLoading ? (
            <LoadingRows label={ui("加载中…")} />
          ) : (
            ui("暂无匹配") + title
          )}
        </div>
      )}
      <ConfigSheet
        open={open}
        close={() => toggle(false)}
        compact={kind === "tags"}
        title={(item ? ui("编辑") : ui("新建")) + title}
        description={ui("修改名称与配色，已有引用将保留。")}
        busy={busy}
        submit={item ? ui("保存修改") : ui("确认创建")}
      >
        {fields(item)}
        {item && (
          <>
            <section className="references">
              <h3>
                <span>
                  <DeskText>{ui("关联文章")}</DeskText>
                </span>
                <small>
                  {linked.data?.total ?? count(item)} {ui("篇")}
                </small>
              </h3>
              {linked.error ? (
                <p role="alert">
                  {message(linked.error, ui)}{" "}
                  <button
                    className="action-link"
                    onClick={() => void linked.refetch()}
                  >
                    {ui("重试")}
                  </button>
                </p>
              ) : linked.isPending ? (
                <p role="status">{ui("正在读取…")}</p>
              ) : linked.data.rows.length ? (
                <>
                  <ul>
                    {linked.data.rows.map((a) => (
                      <li data-desk-item key={a.id}>
                        <ReferenceCard articleId={a.id} title={a.title}>
                          <StateBadge a={a} />
                          <Badge variant="outline">
                            <DeskText>
                              {ui("修订")} {a.revision}
                            </DeskText>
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
                      <DeskText>{ui("查看全部关联文章 ↗")}</DeskText>
                    </Link>
                  )}
                </>
              ) : (
                <p>{ui("暂无关联文章")}</p>
              )}
            </section>
            <button
              className="text-destructive mt-auto"
              disabled={busy}
              onClick={async () => {
                if (await ask(ui("删除「") + item.name + "」？"))
                  run(async () => {
                    await api(path + item.slug, { method: "DELETE" });
                    toggle(false);
                  });
              }}
            >
              <DeskText>
                {ui("删除")}
                {title}
              </DeskText>
            </button>
          </>
        )}
      </ConfigSheet>
    </>
  );
}

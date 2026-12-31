"use client";
import { ContentTranslation } from "./language-settings";
import { useAdminText } from "@/lib/i18n/controls";

import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { VaultButton } from "./note-import";
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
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
  const ui = useAdminText();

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
      names.get("categories/" + a.category) || ui("uncategorized"),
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
        ? ui("publish")
        : action === "delete"
          ? ui("permanentlyDeleteAllRevisionsAndCommentsFor")
          : ui("unpublish");
    if (!(await ask(label + " " + posts.length + (" " + ui("posts3"))))) return;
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
          ui("success") +
            " " +
            (posts.length - failed.length) +
            (" " + ui("postsFailedItems")) +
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
        <h1>{ui("allPosts")}</h1>
        <div className="flex gap-3 flex-wrap items-center">
          <VaultButton />
          <NewPost />
        </div>
      </div>
      <div className="bar article-filters">
        <input
          placeholder={ui("searchPosts")}
          aria-label={ui("searchArticles")}
          value={filters.q}
          onChange={(e) => update("q", e.target.value)}
        />
        <select
          aria-label={ui("publicationStatus")}
          value={filters.status}
          onChange={(e) => update("status", e.target.value)}
        >
          <option value="">{ui("allStatuses")}</option>
          <option value="published">{ui("published3")}</option>
          <option value="draft">{ui("draft")}</option>
          <option value="changed">{ui("updated")}</option>
        </select>
        {(["categories", "tags"] as const).map((k) => (
          <select
            key={k}
            aria-label={k === "categories" ? ui("categories") : ui("tags")}
            value={k === "categories" ? filters.category : filters.tag}
            onChange={(e) =>
              update(k === "categories" ? "category" : "tag", e.target.value)
            }
          >
            <option value="">
              {k === "categories" ? ui("allCategories") : ui("allTags")}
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
          aria-label={ui("sort")}
          onChange={(e) => update("sort", e.target.value)}
        >
          <option value="">{ui("recentlyEdited")}</option>
          <option value="oldest">{ui("oldestEdit")}</option>
          <option value="published">{ui("publicationDate")}</option>
          <option value="title">{ui("postTitle")}</option>
        </select>
      </div>
      {!!selected.length && (
        <BatchBar
          label={ui("selectedPosts", { count: selected.length })}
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
              ["publish", ui("publishSelected"), CloudUpload],
              ["unpublish", ui("unpublishSelected"), CloudDownload],
              ["delete", ui("bulkDelete"), Trash2],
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
        <table aria-label={ui("postList")}>
          <thead>
            <tr className="line">
              <th>
                <input
                  aria-label={ui("selectThisPage")}
                  type="checkbox"
                  checked={!!rows.length && rows.length === selected.length}
                  onChange={(e) =>
                    select(e.target.checked ? rows.map((a) => a.id) : [])
                  }
                />
              </th>
              <th>{ui("postTitleCategory")}</th>
              <th>{ui("status")}</th>
              <th>{ui("action")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="line">
                <td>
                  <input
                    aria-label={ui("choose") + " " + a.title}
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
                      title={ui("postProperties")}
                      aria-label={ui("postProperties")}
                      disabled={busy}
                      onClick={() => edit(a)}
                    >
                      <List size={16} />
                    </button>
                    {a.published_revision && a.source_locale ? (
                      <ContentTranslation compact article={a} />
                    ) : (
                      <PostTranslation posts={[a]} disabled={busy} />
                    )}
                    <button
                      title={
                        a.published_revision ? ui("unpublish") : ui("publish")
                      }
                      aria-label={
                        a.published_revision ? ui("unpublish") : ui("publish")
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
                      title={ui("delete")}
                      aria-label={ui("delete")}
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
              <LoadingRows label={ui("loading")} />
            ) : (
              ui("noMatchingPosts")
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
  const ui = useAdminText();

  const body = useRef<HTMLDivElement>(null);
  const initial = useRef<string | null>(null);
  const guard = useGuard();
  useEffect(() => {
    if (!open) initial.current = null;
    else return () => guard.setDirty(false, "config-sheet");
  }, [open, guard]);
  const motion = useDeskMotion();
  const values = useCallback(() => {
    const form = body.current?.querySelector("form");
    return form ? JSON.stringify(Array.from(new FormData(form))) : "";
  }, []);
  const bindBody = useCallback(
    (node: HTMLDivElement | null) => {
      body.current = node;
      // A lazy dictionary in the reference list can suspend and reattach this ref.
      // 引用列表按需加载词典时可能重新挂载引用，不能把输入中的表单当成初值。
      if (node) initial.current ??= values();
    },
    [values],
  );
  function checkChanges() {
    guard.setDirty(initial.current !== values(), "config-sheet");
  }
  async function dismiss() {
    if (busy) return;
    if (
      initial.current !== values() &&
      !(await ask(ui("discardUnsavedChanges2")))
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
      >
        <header>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </header>
        <div
          ref={bindBody}
          className="sheet-scroll"
          onChange={checkChanges}
          onClickCapture={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("a[href]")
            )
              checkChanges();
          }}
        >
          {children}
        </div>
        <footer>
          <button disabled={busy} onClick={dismiss}>
            {ui("cancel")}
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
  const ui = useAdminText();

  const [page, go] = useState(0),
    [status, set] = useState("pending"),
    [reply, edit] = useState<Comment>(),
    [selected, select] = useState<string[]>([]);
  const data = useData<{ rows: Comment[]; total: number }>(
    "/admin/comments?page=1&limit=10&status=" + status + "&offset=" + page * 10,
  );
  const { run, busy } = useAction();
  async function save(v: Comment, state: string, text = v.reply) {
    if (state === "delete" && !(await ask(ui("permanentlyDeleteThisComment"))))
      return;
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
        <h1>{ui("commentModeration")}</h1>
        <select
          aria-label={ui("commentStatus")}
          value={status}
          onChange={(e) => {
            set(e.target.value);
            select([]);
            go(0);
          }}
        >
          <option value="pending">{ui("pendingReview")}</option>
          <option value="approved">{ui("approved")}</option>
          <option value="rejected">{ui("rejected")}</option>
          <option value="">{ui("allComments")}</option>
        </select>
      </div>
      {data.data?.rows.length ? (
        <div className="bar">
          <label className="review-select inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              aria-label={ui("selectAllComments")}
              checked={data.data.rows.every((c) => selected.includes(c.id))}
              onChange={(e) =>
                select(e.target.checked ? data.data.rows.map((v) => v.id) : [])
              }
            />{" "}
            <DeskText>{ui("selectThisPage")}</DeskText>
          </label>
          {selected.length > 0 && (
            <BatchBar
              label={ui("selected2", { count: selected.length })}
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
                        ui("confirmBulkAction") +
                          (i ? ui("reject") : ui("approve")) +
                          selected.length +
                          (" " + ui("comments")),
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
                            failed.length + (" " + ui("commentsFailed")),
                          );
                        }
                      });
                  }}
                >
                  {ui("batch")}
                  {i ? ui("reject") : ui("approve")}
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
                        pending: ui("pendingReview"),
                        approved: ui("approved"),
                        rejected: ui("rejected"),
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
                aria-label={ui("choose") + " " + v.nickname}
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
              title={v.title || ui("viewOriginal2")}
            />
            {v.reply && (
              <blockquote>
                <DeskText>
                  {ui("ownerReply")} {v.reply}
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
                  <DeskText>{ui("approve")}</DeskText>
                </button>
              )}
              <button onClick={() => edit(v)}>
                <DeskText>{ui("publicReply")}</DeskText>
              </button>
              {v.status !== "rejected" && (
                <button disabled={busy} onClick={() => save(v, "rejected")}>
                  <DeskText>{ui("reject")}</DeskText>
                </button>
              )}
              <button
                className="danger"
                disabled={busy}
                onClick={() => save(v, "delete")}
              >
                <DeskText>{ui("delete")}</DeskText>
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
            <LoadingRows label={ui("loading")} />
          ) : (
            ui("noComments")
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
        title={ui("publicReply")}
        description={ui("theCommentAndYourReplyWillBothBe", {
          notice: reply?.title ? reply.title + " · " : "",
        })}
        busy={busy}
        submit={ui("confirmReply")}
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
              aria-label={ui("replyText")}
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
  const ui = useAdminText();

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
  const title = kind === "categories" ? ui("categories") : ui("tags"),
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
        placeholder={title + ui("name")}
        defaultValue={t?.name}
        required
        maxLength={40}
      />
      {!t && (
        <input
          placeholder={ui("slugForExampleDesign")}
          required
          name="slug"
          pattern="[a-z0-9][a-z0-9\-]{0,39}"
        />
      )}
      <label>
        <DeskText>{ui("cardColor")}</DeskText>
        <input
          aria-label={ui("cardColor")}
          type="color"
          name="color"
          value={color}
          onChange={(e) => paint(e.target.value)}
        />
      </label>
      {t && (
        <small>
          <DeskText>
            {ui("permalink")}
            {kind}/{t.slug}
          </DeskText>
        </small>
      )}
      {kind === "categories" && (
        <>
          <select
            aria-label={ui("categoryIcon")}
            name="icon"
            defaultValue={t?.icon}
          >
            {["", "Code", "Server", "Coffee", "Terminal", "Layers"].map(
              (v, i) => (
                <option key={v} value={v}>
                  {
                    [
                      ui("folder"),
                      ui("code"),
                      ui("server"),
                      ui("coffee"),
                      ui("terminal"),
                      ui("layers"),
                    ][i]
                  }
                </option>
              ),
            )}
          </select>
          <select
            aria-label={ui("featuredOnHomepage")}
            name="priority"
            defaultValue={t?.priority}
          >
            {[
              ui("notFeatured"),
              ui("firstOnHomepage"),
              ui("secondOnHomepage"),
              ui("thirdOnHomepage"),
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
          {ui("management")}
        </h1>
        <button className="solid" onClick={() => configure()}>
          <DeskText>
            {ui("create3")}
            {title}
          </DeskText>
        </button>
      </div>
      <div className="bar">
        <input
          placeholder={ui("search") + title + ui("orSlug")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={ui("sort")}
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="count">{ui("postCount2")}</option>
          <option value="name">{ui("sortByName")}</option>
        </select>
        <small>
          {rows?.length || 0} {ui("keys")}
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
                    ? count(t) + (" " + ui("posts2"))
                    : stats.error
                      ? ui("statisticsUnavailable")
                      : ui("counting")}{" "}
                  {!!t.priority && " " + ui("featured") + " " + t.priority}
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
            <LoadingRows label={ui("loading")} />
          ) : (
            ui("noMatches") + title
          )}
        </div>
      )}
      <ConfigSheet
        open={open}
        close={() => toggle(false)}
        compact={kind === "tags"}
        title={(item ? ui("edit2") : ui("create3")) + title}
        description={ui("changeTheNameAndColorWithoutAffectingExisting")}
        busy={busy}
        submit={item ? ui("saveChanges") : ui("confirmCreation")}
      >
        {fields(item)}
        {item && <ContentTranslation kind={kind} id={item.slug} />}
        {item && (
          <>
            <section className="references">
              <h3>
                <span>
                  <DeskText>{ui("linkedPosts")}</DeskText>
                </span>
                <small>
                  {linked.data?.total ?? count(item)} {ui("posts2")}
                </small>
              </h3>
              {linked.error ? (
                <p role="alert">
                  {message(linked.error, ui)}{" "}
                  <button
                    className="action-link"
                    onClick={() => void linked.refetch()}
                  >
                    {ui("retry")}
                  </button>
                </p>
              ) : linked.isPending ? (
                <p role="status">{ui("loading3")}</p>
              ) : linked.data.rows.length ? (
                <>
                  <ul>
                    {linked.data.rows.map((a) => (
                      <li data-desk-item key={a.id}>
                        <ReferenceCard articleId={a.id} title={a.title}>
                          <StateBadge a={a} />
                          <Badge variant="outline">
                            <DeskText>
                              {ui("revision2")} {a.revision}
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
                      <DeskText>{ui("viewAllLinkedPosts")}</DeskText>
                    </Link>
                  )}
                </>
              ) : (
                <p>{ui("noLinkedPosts")}</p>
              )}
            </section>
            <button
              className="text-destructive mt-auto"
              disabled={busy}
              onClick={async () => {
                if (await ask(ui("delete2") + item.name + "」？"))
                  run(async () => {
                    await api(path + item.slug, { method: "DELETE" });
                    toggle(false);
                  });
              }}
            >
              <DeskText>
                {ui("delete")}
                {title}
              </DeskText>
            </button>
          </>
        )}
      </ConfigSheet>
    </>
  );
}

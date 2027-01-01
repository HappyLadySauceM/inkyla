"use client";
import { ContentTranslation } from "@/components/language-settings";
import { useAdminText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { VaultButton } from "@/components/note-import";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { SafeLink as Link } from "@/components/providers";
import { api, message } from "@/lib/api/client";
import type { Article } from "@/lib/api/types";
import { NewPost, StateBadge } from "@/components/overview";
import { articleListPath, useData, useTerms } from "@/lib/api/desk";
import { ask, Pager, BatchBar, ListFeedback, useAction } from "@/components/desk-data";
import dynamic from "next/dynamic";
import { PostTranslation } from "@/components/post-translation";
import { List, CloudUpload, CloudDownload, Trash2 } from "lucide-react";
import { imageBytes, ListThumbnail } from "@/components/media-image";

const ArticleProperties = dynamic(() =>
  import("@/features/writer/properties").then((m) => m.ArticleProperties),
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
            <ListFeedback
              error={data.error ? message(data.error, ui) : undefined}
              loading={data.isPending ? ui("loading") : undefined}
              empty={ui("noMatchingPosts")}
            />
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

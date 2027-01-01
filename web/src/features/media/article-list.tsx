"use client";
import { useMediaText } from "@/lib/i18n/controls";

import { useData } from "@/lib/api/desk";
import { LoadingRows } from "@/components/desk-data";
import { useState } from "react";
import { message } from "@/lib/api/client";
import type { Article } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, FileText } from "lucide-react";
export type MediaArticle = Pick<Article, "id" | "title" | "slug"> & {
  media_count: NonNullable<Article["media_count"]>;
};

export function ArticleList({ open }: { open: (post: MediaArticle) => void }) {
  const ui = useMediaText();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const posts = useData<{ rows: MediaArticle[]; total: number }>(
    "/admin/articles?page=1&compact=1&media_counts=1&limit=12&offset=" +
      offset +
      "&q=" +
      encodeURIComponent(search),
  );
  return (
    <div className="space-y-4">
      <input
        className="min-h-11 w-full max-w-sm rounded-lg border bg-card px-3 text-sm"
        aria-label={ui("searchArticles")}
        placeholder={ui("searchPosts")}
        value={search}
        onChange={(e) => {
          setOffset(0);
          setSearch(e.target.value);
        }}
      />
      {posts.error ? (
        <p role="alert">{message(posts.error, ui)}</p>
      ) : posts.isPending ? (
        <LoadingRows label={ui("loading3")} />
      ) : !posts.data.rows.length ? (
        <p>{ui("noMatchingPosts")}</p>
      ) : (
        <ul className="management-list divide-y rounded-xl border bg-card">
          {posts.data.rows.map((post) => (
            <li key={post.id}>
              <button
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/60 disabled:opacity-60"
                disabled={!post.media_count}
                onClick={() => open(post)}
              >
                <FileText
                  size={18}
                  className="shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">
                    {post.title || ui("untitled")}
                  </strong>
                  <small className="block truncate text-muted-foreground">
                    /{post.slug}
                  </small>
                </span>
                <span className="text-sm tabular-nums">
                  {post.media_count} {ui("attachments")}
                </span>
                <ArrowUpRight size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(offset > 0 || (posts.data?.total ?? 0) > 12) && (
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            disabled={offset === 0}
            onClick={() => setOffset(offset - 12)}
          >
            {ui("previousPage")}
          </Button>
          <span>
            {ui("page")} {offset / 12 + 1} {ui("pages2")}
          </span>
          <Button
            variant="outline"
            disabled={offset + 12 >= (posts.data?.total ?? 0)}
            onClick={() => setOffset(offset + 12)}
          >
            {ui("nextPage")}
          </Button>
        </div>
      )}
    </div>
  );
}

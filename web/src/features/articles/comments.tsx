"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { api, message } from "@/lib/api/client";
import { CommentAvatar, Website } from "@/components/profile-hover";
import type { Comment } from "@/lib/api/types";
import { ReferenceCard } from "@/components/reference-card";
import { useData } from "@/lib/api/desk";
import { ask, Pager, BatchBar, ListFeedback, useAction } from "@/components/desk-data";

import { ConfigSheet } from "./config-sheet";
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
          <ListFeedback
            error={data.error ? message(data.error, ui) : undefined}
            loading={data.isPending ? ui("loading") : undefined}
            empty={ui("noComments")}
          />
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

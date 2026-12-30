"use client";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { useSession } from "@/lib/api/queries";
import Link from "next/link";
import {
  CommentAvatar,
  ProfileHover,
  Website,
  usePublicProfile,
} from "./profile-hover";
import { BadgeCheck, MessageSquare, Send } from "lucide-react";
import { Avatar, type PublicProfile } from "./profile-card";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import type { Comment } from "@/lib/api/types";
export function Discussion({
  signedIn,
  owner,
  slug,
  closed,
}: {
  signedIn: boolean;
  owner: PublicProfile;
  slug: string;
  closed: boolean;
}) {
  const ui = useReaderText();

  const session = useSession(signedIn);
  const user = signedIn ? session.data : undefined;
  const profile = usePublicProfile(user?.username).data;
  const url = "/blog/articles/" + encodeURIComponent(slug) + "/comments";
  const [length, count] = useState(0);
  const [hint, setHint] = useState(""),
    [pending, setPending] = useState(false);
  const list = useInfiniteQuery({
    queryKey: ["comments", slug],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Comment[]>(url + "?offset=" + pageParam),
    getNextPageParam: (last, all) =>
      last.length === 50 ? all.length * 50 : undefined,
  });
  return (
    <section className="discussion">
      <h2 className="flex items-center gap-2">
        <MessageSquare size={21} />
        {ui("comments")}
      </h2>
      {closed ? (
        <p>{ui("commentsAreClosed")}</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            setPending(true);
            try {
              await api(url, {
                method: "POST",
                body: Object.fromEntries(new FormData(f)),
              });
              f.reset();
              count(0);
              setHint(ui("submittedYourCommentWillAppearAfterApproval"));
            } catch (err) {
              setHint(message(err, ui));
            } finally {
              setPending(false);
            }
          }}
        >
          <div className="comment-identity">
            {user ? (
              <>
                <ProfileHover username={user.username}>
                  <Link
                    className="comment-avatar"
                    href={"/u/" + user.username}
                    aria-label={ui("myPublicProfile")}
                  >
                    <Avatar
                      name={user.display_name}
                      src={profile?.avatar}
                      size={32}
                    />
                  </Link>
                </ProfileHover>
                <b>{user.display_name}</b>
                <Website url={profile?.website} label={profile?.website_name} />
              </>
            ) : (
              <input
                placeholder={ui("yourNickname")}
                aria-label={ui("nickname")}
                name="nickname"
                maxLength={32}
                required
              />
            )}
            <small>{ui("visibleAfterApproval")}</small>
          </div>
          <textarea
            onChange={(e) => count(e.target.value.length)}
            placeholder={ui("shareYourThoughts")}
            aria-label={ui("commentText")}
            name="body"
            required
            maxLength={2000}
          />
          <div className="row">
            <small>{length} / 2000</small>
            <button
              className="solid inline-flex! items-center gap-2 whitespace-nowrap"
              disabled={pending}
            >
              <Send size={15} />
              {pending ? ui("submitting") : ui("postComment")}
            </button>
          </div>
          <span role="status">{hint}</span>
        </form>
      )}
      {list.isLoading && <p>{ui("loadingComments")}</p>}
      {list.data && !list.data.pages.flat().length && !closed && (
        <p className="text-sm text-muted-foreground">
          {ui("noCommentsYetShareYourThoughts")}
        </p>
      )}
      {list.error && <p>{ui("unableToLoadComments")}</p>}
      {list.data?.pages.flat().map((v) => (
        <article key={v.id}>
          <CommentAvatar comment={v} />
          <div>
            <div className="comment-meta">
              <b>
                {v.username ? (
                  <Link href={"/u/" + v.username}>{v.nickname}</Link>
                ) : (
                  v.nickname
                )}
              </b>
              <Website url={v.website} label={v.website_name} />
              <time dateTime={v.created_at}>{v.created_at.slice(0, 10)}</time>
            </div>
            <p>{v.body}</p>
            {v.reply && (
              <div className="owner-reply">
                <ProfileHover profile={owner}>
                  <Link
                    className="comment-avatar"
                    href="/"
                    aria-label={ui("siteOwnerSProfile")}
                  >
                    <Avatar
                      size={28}
                      name={owner.display_name}
                      src={owner.avatar}
                    />
                  </Link>
                </ProfileHover>
                <div>
                  <div className="comment-meta">
                    <b>{owner.display_name}</b>
                    <span className="owner-badge">
                      <BadgeCheck size={13} />
                      {ui("siteOwner")}
                    </span>
                    <Website url={owner.website} label={owner.website_name} />
                  </div>
                  <p>{v.reply}</p>
                </div>
              </div>
            )}
          </div>
        </article>
      ))}
      {list.hasNextPage && (
        <button onClick={() => list.fetchNextPage()}>
          {ui("moreComments")}
        </button>
      )}
    </section>
  );
}

"use client";
import { useHydrated } from "@/lib/use-hydrated";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { MediaImage } from "@/components/media-image";
import { ArrowUpRight, Copy, Plus, Link2 } from "lucide-react";
import { api, APIError, message } from "@/lib/api/client";
import type { Site, Friend } from "@/lib/api/types";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";
import { file } from "@/lib/media/url";
import { SafeLink } from "./providers";
import { useData } from "@/lib/api/desk";
import { useListPage, ask, useAction, LoadingRows } from "./desk-data";

function FriendFields({
  item,
  admin = false,
}: {
  item?: Friend;
  admin?: boolean;
}) {
  const ui = useReaderText();

  return (
    <>
      <label>
        {admin ? <DeskText>{ui("siteName")}</DeskText> : ui("siteName")}
        <input name="name" maxLength={60} defaultValue={item?.name} required />
      </label>
      <label>
        {admin ? <DeskText>{ui("siteUrl")}</DeskText> : ui("siteUrl")}
        <input
          name="url"
          type="url"
          pattern="https://.+"
          placeholder="https://"
          maxLength={1000}
          defaultValue={item?.url}
          required
        />
      </label>
      <label>
        {admin ? (
          <DeskText>{ui("avatarUrlOptional")}</DeskText>
        ) : (
          ui("avatarUrlOptional")
        )}
        <input
          name="avatar"
          type="url"
          pattern="https://.+"
          placeholder="https://"
          maxLength={1000}
          defaultValue={item?.avatar}
        />
      </label>
      <label>
        {admin ? (
          <DeskText>{ui("siteDescriptionOptional")}</DeskText>
        ) : (
          ui("siteDescriptionOptional")
        )}
        <textarea
          className="w-full"
          name="description"
          maxLength={240}
          defaultValue={item?.description}
        />
      </label>
      {admin && (
        <div className="grid grid-cols-2 gap-3">
          <label>
            <DeskText>{ui("group")}</DeskText>
            <input
              name="category"
              placeholder={ui("ungrouped")}
              maxLength={30}
              defaultValue={item?.category}
            />
          </label>
          <label>
            <DeskText>{ui("priorityHigherFirst")}</DeskText>
            <input
              type="number"
              min={0}
              max={9999}
              name="priority"
              required
              defaultValue={item?.priority ?? 0}
            />
          </label>
        </div>
      )}
    </>
  );
}

function Portrait({ item }: { item: Friend }) {
  const [failed, set] = useState("");
  return item.avatar && failed !== item.avatar ? (
    <MediaImage
      src={item.avatar}
      width={48}
      height={48}
      referrerPolicy="no-referrer"
      alt=""
      className="size-12 shrink-0 rounded-full object-cover"
      onError={() => set(item.avatar!)}
    />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/10 text-lg font-bold text-primary">
      {item.name.slice(0, 1)}
    </span>
  );
}

export function FriendPage({
  site,
  friends,
  origin,
  embedded = false,
}: {
  site: Site;
  friends: Friend[];
  origin: string;
  embedded?: boolean;
}) {
  const ui = useReaderText();

  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [error, set] = useState(""),
    [notice, notify] = useState("");
  const ready = useHydrated();
  const groups = new Map<string, Friend[]>();
  for (const friend of friends) {
    const key = friend.category || ui("friends");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(friend);
  }
  const icon = site.avatar || site.logo_asset_id;
  const identity = [
    ui("siteName") + " " + site.title,
    ui("siteUrl") + " " + origin,
    icon && ui("avatarUrl") + " " + new URL(file(icon), origin).href,
    site.description && ui("siteDescription") + " " + site.description,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <section className="friend-page">
      <div className="flex flex-wrap items-center justify-between gap-5">
        {!embedded && (
          <div>
            <h1 className="text-3xl font-bold">{ui("blogroll")}</h1>
            <p className="mt-2 text-muted-foreground">
              {ui("exploreTheseSitesOrShareYourOwn")}
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(identity);
                notify(ui("siteDetailsCopied"));
              } catch {
                notify(identity);
              }
            }}
          >
            <Copy />
            {ui("copySiteDetails")}
          </Button>
          <Button
            disabled={!ready}
            onClick={() => {
              show(true);
              set("");
              notify("");
            }}
          >
            <Plus />
            {ui("requestALink")}
          </Button>
        </div>
      </div>
      {notice && (
        <p
          role="status"
          className="mt-4 whitespace-pre-wrap break-all text-primary"
        >
          {notice}
        </p>
      )}
      {!friends.length && (
        <p className="my-16 text-center text-muted-foreground">
          {ui("noPublicLinksYetBeTheFirstTo")}
        </p>
      )}
      {Array.from(groups, ([name, items]) => (
        <section key={name} className="mt-10">
          <h2 className="mb-4 text-xl font-bold">{name}</h2>
          <div className="friend-grid">
            {items.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer ugc"
              >
                <Portrait item={item} />
                <div className="min-w-0 flex-1">
                  <strong>{item.name}</strong>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {item.description || item.url}
                  </p>
                </div>
                <ArrowUpRight size={17} />
              </a>
            ))}
          </div>
        </section>
      ))}
      <Modal
        title={ui("requestALink")}
        description={ui("enterAnHttpsAddressTheseDetailsBecomePublic")}
        open={open}
        onClose={() => {
          if (!busy) show(false);
        }}
      >
        <form
          className="fields"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            set("");
            try {
              await api("/blog/links/applications", {
                method: "POST",
                body: Object.fromEntries(new FormData(e.currentTarget)),
              });
              show(false);
              notify(ui("requestSubmittedForReview"));
            } catch (err) {
              set(
                err instanceof APIError && err.status === 409
                  ? ui("thisAddressWasAlreadySubmitted")
                  : message(err, ui),
              );
            } finally {
              wait(false);
            }
          }}
        >
          <FriendFields />
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>{ui("submitRequest")}</Button>
        </form>
      </Modal>
    </section>
  );
}

const states = {
  pending: "pendingReview",
  approved: "public2",
  rejected: "rejected",
  paused: "paused",
} as const;
export function FriendAdmin() {
  const ui = useReaderText();

  const motion = useDeskMotion();
  const query = useData<Friend[]>("/admin/links");
  const { busy, run } = useAction();
  const [editing, edit] = useState<Friend | null>(),
    [q, search] = useState(""),
    [status, filter] = useState(""),
    [category, group] = useState("");
  const rows = query.data ?? [];
  const list = rows.filter(
    (v) =>
      (!status || status === v.status) &&
      (!category || category === (v.category || ui("ungrouped"))) &&
      (v.name + " " + v.url).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const { visible, pager } = useListPage(
    list,
    JSON.stringify([q, status, category]),
  );
  return (
    <>
      <div className="row">
        <h1>{ui("manageLinks")}</h1>
        <Button onClick={() => edit(null)}>
          <Plus />
          <DeskText>{ui("addLink")}</DeskText>
        </Button>
      </div>
      <div className="bar">
        <input
          placeholder={ui("searchSiteNameOrUrl")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={ui("reviewStatus")}
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">{ui("allStatuses")}</option>
          {Object.entries(states).map(([key, label]) => (
            <option key={key} value={key}>
              {ui(label)} · {rows.filter((v) => v.status === key).length}
            </option>
          ))}
        </select>
        <select
          aria-label={ui("linkGroup")}
          value={category}
          onChange={(e) => group(e.target.value)}
        >
          <option value="">{ui("allGroups")}</option>
          {Array.from(
            new Set(rows.map((v) => v.category || ui("ungrouped"))),
            (name) => (
              <option key={name}>{name}</option>
            ),
          )}
        </select>
        <SafeLink href="/links">
          <DeskText>{ui("viewBlogroll")}</DeskText>
        </SafeLink>
      </div>
      {query.error ? (
        <span aria-live="assertive">{message(query.error, ui)}</span>
      ) : query.isLoading ? (
        <LoadingRows label={ui("loadingLinks")} />
      ) : !list.length ? (
        <p aria-live="polite" className="empty">{ui("noMatchingLinks")}</p>
      ) : (
        <ul className="management-list divide-y rounded-xl border bg-card">
          {visible.map((item) => {
            const path = "/admin/links/" + item.id;
            const change = (status: Friend["status"]) =>
              run(() =>
                api(path, {
                  method: "PATCH",
                  body: { version: item.version, status },
                }),
              );
            return (
              <li
                className="flex flex-wrap items-center gap-3 px-4 py-2.5"
                key={item.id}
              >
                <Link2 size={20} className="text-primary" />
                <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
                  <a
                    className="font-semibold"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer ugc"
                  >
                    <DeskText>{item.name}</DeskText> ↗
                  </a>
                  <span className="ml-2 text-sm text-muted-foreground">
                    <DeskText>{item.url}</DeskText>
                  </span>
                  {item.description && (
                    <p className="truncate text-sm" title={item.description}>
                      <DeskText>{item.description}</DeskText>
                    </p>
                  )}
                  <small>
                    <DeskText>
                      {ui(states[item.status])} ·{" "}
                      {item.category || ui("ungrouped")} {ui("priorityLabel")}{" "}
                      {item.priority} · {item.created_at.slice(0, 10)}
                    </DeskText>
                  </small>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.status === "approved" ? (
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => change("paused")}
                    >
                      <DeskText>{ui("pause")}</DeskText>
                    </Button>
                  ) : (
                    <Button disabled={busy} onClick={() => change("approved")}>
                      <DeskText>
                        {item.status === "paused"
                          ? ui("restore")
                          : ui("approve")}
                      </DeskText>
                    </Button>
                  )}
                  {item.status === "pending" && (
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => change("rejected")}
                    >
                      <DeskText>{ui("reject")}</DeskText>
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => edit(item)}
                  >
                    <DeskText>{ui("edit2")}</DeskText>
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-destructive"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await ask(
                          ui("permanentlyDeleteLink") + item.name + "」？",
                        )
                      )
                        run(() =>
                          api(path, {
                            method: "DELETE",
                            body: { version: item.version },
                          }),
                        );
                    }}
                  >
                    <DeskText>{ui("delete")}</DeskText>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pager}
      <Modal
        open={editing !== undefined}
        title={editing ? ui("editLink") : ui("addLink")}
        description={
          editing
            ? ui("savingDetailsKeepsTheReviewStatusUnchanged")
            : ui("linksAddedByTheOwnerAreImmediatelyPublic")
        }
        onClose={() => {
          if (!busy) edit(undefined);
        }}
      >
        <form
          {...motion}
          className="fields"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api("/admin/links" + (editing ? "/" + editing.id : ""), {
                method: editing ? "PATCH" : "POST",
                body: {
                  ...data,
                  priority: Number(data.priority),
                  version: editing?.version,
                },
              });
              edit(undefined);
            });
          }}
        >
          <FriendFields admin item={editing ?? undefined} />
          <Button disabled={busy}>
            <DeskText>
              {editing ? ui("saveChanges") : ui("addAndPublish")}
            </DeskText>
          </Button>
        </form>
      </Modal>
    </>
  );
}

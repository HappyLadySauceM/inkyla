"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { useState } from "react";
import {
  Users,
  UserCheck,
  UserX,
  ChevronRight,
  Copy,
  KeyRound,
  LogOut,
} from "lucide-react";
import { api, message } from "@/lib/api/client";
import { useQueryClient } from "@tanstack/react-query";
import { useData, readerListPath } from "@/lib/api/desk";
import { LoadingRows } from "./desk-data";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { Avatar, visibility, type Reader } from "./profile-card";

type Results = {
  rows: Reader[];
  total: number;
  registered: number;
  disabled: number;
};
const field = "rounded-lg border bg-background px-3 py-2 text-sm";
const date = (s: string | null, ui: ReturnType<typeof useAdminText>) =>
  s
    ? ui.format.dateTime(new Date(s), {
        dateStyle: "medium",
        timeStyle: "medium",
      })
    : ui("noRecords");
type Action = keyof typeof promptText;
const promptText = {
  edit: "updateTheAccountAndRemoveSelectedDetailsChanging",
  disable: "disablingThisUserImmediatelySignsThemOutAnd",
  enable: "restoreSignInAndProfileVisibility",
  "logout-all": "signThisUserOutOfAllDevices",
  "reset-password": "previousResetLinksWillExpireShareTheNew",
} as const;
export function ReaderAdmin() {
  const ui = useAdminText();

  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [sort, order] = useState("newest"),
    [offset, page] = useState(0),
    [id, select] = useState("");
  const client = useQueryClient();
  const list = useData<Results>(readerListPath(q, status, sort, offset));
  const data = list.data;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{ui("users")}</h1>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {[Users, UserCheck, UserX].map((Icon, i) => (
          <div
            data-desk-item
            key={i}
            className="rounded-xl border bg-card p-3 sm:p-5"
          >
            <div className="flex items-center justify-between gap-1 text-sm text-muted-foreground">
              <DeskText>
                {
                  [
                    ui("registeredUsers"),
                    ui("activeAccounts"),
                    ui("disabledAccounts"),
                  ][i]
                }
              </DeskText>
              <Icon
                size={18}
                className={
                  ["text-blue-500", "text-teal-500", "text-amber-500"][i]
                }
              />
            </div>
            <strong
              data-desk-item={data ? "" : undefined}
              key={data ? "ready" : "pending"}
              className="mt-3 block text-2xl"
            >
              {data ? (
                <span data-desk-ink>
                  {
                    [
                      data.registered,
                      data.registered - data.disabled,
                      data.disabled,
                    ][i]
                  }
                </span>
              ) : (
                "—"
              )}
            </strong>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <input
          className={field + " min-w-0 grow"}
          aria-label={ui("searchUsers")}
          placeholder={ui("searchUsernameNicknameOrEmail")}
          value={q}
          onChange={(e) => {
            search(e.target.value);
            page(0);
          }}
        />
        <select
          className={field}
          aria-label={ui("accountStatus")}
          value={status}
          onChange={(e) => {
            filter(e.target.value);
            page(0);
          }}
        >
          <option value="">{ui("allStatuses")}</option>
          <option value="active">{ui("normal")}</option>
          <option value="disabled">{ui("disabled")}</option>
        </select>
        <select
          className={field}
          aria-label={ui("sortByRegistrationDate")}
          value={sort}
          onChange={(e) => {
            order(e.target.value);
            page(0);
          }}
        >
          <option value="newest">{ui("newestFirst")}</option>
          <option value="oldest">{ui("oldestFirst")}</option>
        </select>
      </div>
      <section className="divide-y overflow-hidden rounded-xl border bg-card">
        {data?.rows.map((r) => (
          <button
            key={r.id}
            data-desk-item
            className="grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-3 p-4 text-left hover:bg-muted/60 lg:grid-cols-[auto_1fr_1fr_1fr_auto_auto]"
            onClick={() => select(r.id)}
          >
            <Avatar name={r.display_name} src={r.avatar} />
            <span className="min-w-0">
              <b className="block truncate">
                <DeskText>
                  {r.display_name} · @{r.username}
                </DeskText>
              </b>
              <small className="block truncate text-muted-foreground">
                <DeskText>{r.email}</DeskText>
              </small>
            </span>
            <span className="hidden lg:block">
              <small className="block text-muted-foreground">
                {ui("registered")}
              </small>
              <DeskText>{date(r.created_at, ui)}</DeskText>
            </span>
            <span className="hidden lg:block">
              <small className="block text-muted-foreground">
                {ui("lastSignIn2")}
              </small>
              <DeskText>{date(r.last_login, ui)}</DeskText>
            </span>
            <span
              className={
                "rounded-full px-2.5 py-1 text-xs " +
                (r.status === "active"
                  ? "bg-teal-500/10 text-primary"
                  : "bg-amber-500/10 text-[var(--amber)]")
              }
            >
              <DeskText>
                {r.status === "active" ? ui("normal") : ui("disabled")}
              </DeskText>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {list.isPending ? (
          <LoadingRows label={ui("loadingUsers")} />
        ) : (
          !data?.rows.length && (
            <p
              aria-live={list.error ? "assertive" : "polite"}
              className="p-10 text-center text-muted-foreground"
            >
              {list.error ? message(list.error, ui) : ui("noMatchingUsers")}
            </p>
          )
        )}
      </section>
      {!list.isPending && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span aria-live="polite" aria-atomic="true">
            {ui("total2")} {data?.total ?? 0} {ui("usersPage")}{" "}
            {offset / 20 + 1} {ui("pages2")}
          </span>
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => page(offset - 20)}
          >
            {ui("previousPage")}
          </Button>
          <Button
            variant="outline"
            disabled={offset + 20 >= (data?.total ?? 0)}
            onClick={() => page(offset + 20)}
          >
            {ui("nextPage")}
          </Button>
        </div>
      )}
      {id && (
        <Detail
          id={id}
          close={() => select("")}
          refresh={() =>
            void client.invalidateQueries({
              predicate: ({ queryKey }) =>
                String(queryKey[0]).startsWith("/admin/users?"),
            })
          }
        />
      )}
    </div>
  );
}

function Detail({
  id,
  close,
  refresh,
}: {
  id: string;
  close: () => void;
  refresh: () => void;
}) {
  const ui = useAdminText();

  const motion = useDeskMotion();
  const path = "/admin/users/" + id;
  const query = useData<Reader>(path);
  const r = query.data;
  const [busy, wait] = useState(false),
    [link, show] = useState("");
  const [pending, confirm] = useState<{
    action: Action;
    data?: FormData;
    version: number;
  }>();
  function apply(action: Action, data?: FormData) {
    if (r && !busy) confirm({ action, data, version: r.version });
  }
  async function execute() {
    if (!pending || !r || busy) return;
    const { action, data, version } = pending;
    confirm(undefined);
    if (r.version !== version) {
      tip(ui("profileUpdatedReviewAndRetry"), "error");
      return;
    }
    wait(true);
    show("");
    try {
      const res = await api<{ link: string }>(
        path + (action === "edit" ? "" : "/" + action),
        {
          method: action === "edit" ? "PATCH" : "POST",
          body: data
            ? {
                username: data.get("username"),
                email: data.get("email"),
                display_name: data.get("display_name"),
                version: r.version,
                remove_avatar: data.has("avatar"),
                remove_bio: data.has("bio"),
                remove_website: data.has("website"),
                remove_links: data.getAll("remove").map(Number),
              }
            : undefined,
        },
      );
      if (res.link) show(new URL(res.link, location.origin).href);
      else tip(ui("success2"));
      await query.refetch();
      refresh();
    } catch (e) {
      tip(message(e, ui), "error");
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <SheetContent
        {...motion}
        style={{ width: "min(100vw, 640px)" }}
        className="overflow-y-auto p-6"
      >
        <SheetTitle>{ui("userDetails")}</SheetTitle>
        <SheetDescription>
          {ui("onlyPublicAndMemberVisibleDetailsAreShown")}
        </SheetDescription>
        {query.error && <p>{message(query.error, ui)}</p>}
        {r && (
          <>
            <div className="flex items-center gap-4">
              <Avatar name={r.display_name} src={r.avatar} size={56} />
              <div>
                <b>
                  {r.display_name} ·{" "}
                  {r.status === "active" ? ui("normal") : ui("disabled")}
                </b>
                <p className="text-xs text-muted-foreground">
                  {ui("registeredOn")} {date(r.created_at, ui)}{" "}
                  {ui("lastSignIn")} {date(r.last_login, ui)}
                </p>
              </div>
            </div>
            <form
              key={r.version}
              className="space-y-4 rounded-xl border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void apply("edit", new FormData(e.currentTarget));
              }}
            >
              {(["username", "email", "display_name"] as const).map(
                (name, i) => (
                  <label className="grid gap-2 text-sm" key={name}>
                    <DeskText>
                      {[ui("username"), ui("signInEmail"), ui("nickname")][i]}
                    </DeskText>
                    <input
                      className={field}
                      required={i !== 1 || !!r.email}
                      type={i === 1 ? "email" : "text"}
                      name={name}
                      maxLength={[64, 254, 32][i]}
                      defaultValue={r[name]}
                    />
                  </label>
                ),
              )}
              <h3 className="border-t pt-4 font-semibold">
                <DeskText>{ui("profileReview")}</DeskText>
              </h3>
              <p className="text-xs text-muted-foreground">
                {ui("selectDetailsToRemoveWhenSaving")}
              </p>
              {r.avatar && (
                <label className="block">
                  <input type="checkbox" name="avatar" /> {ui("removeAvatar")}
                </label>
              )}
              {r.info.bio && (
                <label className="block break-all">
                  <input type="checkbox" name="bio" /> {ui("bio3")}{" "}
                  {ui.label(visibility[r.info.bio_visibility])} · {r.info.bio}
                </label>
              )}
              {r.info.website && (
                <label className="block break-all">
                  <input type="checkbox" name="website" /> {ui("website2")}{" "}
                  {ui.label(visibility[r.info.website_visibility])} ·{" "}
                  {r.info.website_name} {r.info.website}
                </label>
              )}
              {r.info.links.map((l, i) => (
                <label key={i} className="block break-all">
                  <input type="checkbox" name="remove" value={i} /> {l.label} ·{" "}
                  {ui.label(visibility[l.visibility])} · {l.url}
                </label>
              ))}
              <Button disabled={busy}>
                <DeskText>{ui("saveChanges")}</DeskText>
              </Button>
            </form>
            <div className="space-y-3 rounded-xl border p-4">
              <h3 className="font-semibold">
                <DeskText>{ui("accountSecurity")}</DeskText>
              </h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    apply(r.status === "active" ? "disable" : "enable")
                  }
                >
                  {r.status === "active" ? <UserX /> : <UserCheck />}
                  <DeskText>
                    {r.status === "active"
                      ? ui("disabledAccounts")
                      : ui("enableAccount")}
                  </DeskText>
                </Button>
                {r.status === "active" && (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => apply("logout-all")}
                    >
                      <LogOut />
                      <DeskText>{ui("signOutAllDevices")}</DeskText>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => apply("reset-password")}
                    >
                      <KeyRound />
                      <DeskText>{ui("resetPassword")}</DeskText>
                    </Button>
                  </>
                )}
              </div>
              {link && (
                <div className="space-y-2">
                  <p>{ui("shownOnceValidFor30MinutesAndOne")}</p>
                  <input
                    aria-label={ui("singleUseResetLink")}
                    className={field + " w-full"}
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        tip(ui("copied"));
                      } catch {
                        tip(ui("copyTheLinkManually"), "error");
                      }
                    }}
                  >
                    <Copy />
                    {ui("copyLink")}
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
        {pending && (
          <Modal
            open
            title={ui("confirmAction") + r?.username}
            description={ui(promptText[pending.action])}
            onClose={() => confirm(undefined)}
          >
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => confirm(undefined)}>
                {ui("cancel")}
              </Button>
              <Button onClick={execute}>{ui("confirm")}</Button>
            </div>
          </Modal>
        )}
      </SheetContent>
    </Sheet>
  );
}

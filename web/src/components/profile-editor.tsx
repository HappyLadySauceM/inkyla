"use client";
import { useReaderText } from "@/lib/i18n/reader-controls";

import { tip } from "@/components/ui/tips";
import { useState } from "react";
import { SafeLink as Link } from "./providers";
import { ArrowDown, ArrowUp, Trash2, Plus } from "lucide-react";
import { api, message } from "@/lib/api/client";
import { useQueryClient } from "@tanstack/react-query";
import { useData } from "@/lib/api/desk";
import {
  Avatar,
  ProfileCard,
  visibility,
  type Visibility,
  type Reader,
  type Contact,
} from "./profile-card";
import { platforms } from "./social";
import { UploadWindow } from "@/features/media/upload-window";
import { Button } from "./ui/button";

const field =
  "min-w-0 w-full rounded-lg border bg-background px-3 py-2 text-sm";
function Privacy({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Visibility;
  onChange: (v: Visibility) => void;
}) {
  const ui = useReaderText();

  return (
    <select
      aria-label={label + ui("visibility")}
      className="rounded-lg border bg-background p-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value as Visibility)}
    >
      {Object.entries(visibility).map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );
}
async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 160, 160);
    ctx.drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      160,
      160,
    );
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    bitmap.close();
  }
}
export function ProfileEditor({
  name,
  social,
  mark,
}: {
  name: string;
  social: boolean;
  mark: (v: boolean) => void;
}) {
  const ui = useReaderText();

  const [nickname, rename] = useState(name);
  const client = useQueryClient();
  const query = useData<Reader>("/users/me/profile");
  const [draft, set] = useState<Pick<Reader, "info" | "version">>(),
    [upload, open] = useState(false),
    [busy, wait] = useState(false),
    [member, preview] = useState(false);
  const r = query.data,
    info = draft?.info ?? r?.info;
  if (!r || !info)
    return (
      <p>{query.error ? message(query.error, ui) : ui("loadingProfile")}</p>
    );
  const patch = (changes: Partial<typeof info>) => {
    mark(true);
    set({
      version: draft?.version ?? r.version,
      info: { ...info, ...changes },
    });
  };
  const change = (i: number, v: Partial<Contact>) =>
    patch({ links: info.links.map((l, n) => (n === i ? { ...l, ...v } : l)) });
  const move = (i: number, d: number) => {
    const links = [...info.links];
    links.splice(i + d, 0, ...links.splice(i, 1));
    patch({ links });
  };
  const visible = (v: Visibility) =>
    v === "public" || (member && v === "members");
  const refreshProfile = async () => {
    await Promise.all([
      query.refetch(),
      client.invalidateQueries({ queryKey: ["public-profile", r.username] }),
      client.invalidateQueries({ queryKey: ["comments"] }),
      client.invalidateQueries({ queryKey: ["session"] }),
    ]);
  };
  async function avatar(image: string) {
    await api("/users/me/avatar", {
      method: "POST",
      body: { version: draft?.version ?? r!.version, image },
    });
    await refreshProfile();
    set((old) => (old ? { ...old, version: old.version + 1 } : old));
    tip(ui("avatarUpdated"));
  }
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {social ? ui("socialProfiles") : ui("profile")}
        </h2>
        <Link href={"/u/" + r.username} className="text-sm text-primary">
          {ui("viewMyProfile")}
        </Link>
      </div>
      <div hidden={social}>
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={name} src={r.avatar} size={60} />
          <Button variant="outline" onClick={() => open(true)}>
            {ui("changeAvatar")}
          </Button>
          {r.avatar && (
            <Button
              variant="ghost"
              onClick={() =>
                avatar("").catch((e) => tip(message(e, ui), "error"))
              }
            >
              {ui("removeAvatar")}
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {ui("avatarNicknameAndUsernameArePublicOtherDetails")}
        </p>
      </div>
      {upload && (
        <UploadWindow
          single
          kind="image"
          onBusy={wait}
          onClose={() => open(false)}
          onSaved={() => {}}
          uploadSingle={async (f) => avatar(await thumbnail(f))}
        />
      )}
      <form
        className="space-y-5"
        onChange={() => mark(true)}
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api("/users/me/profile", {
              method: "PUT",
              body: {
                info,
                display_name: nickname,
                version: draft?.version ?? r.version,
              },
            });
            await refreshProfile();
            set(undefined);
            mark(false);
            tip(ui("profileSaved"));
          } catch (e) {
            tip(message(e, ui), "error");
          } finally {
            wait(false);
          }
        }}
      >
        <div hidden={social} className="space-y-4">
          <label className="block">
            {ui("commentNickname")}
            <input
              value={nickname}
              onChange={(e) => {
                rename(e.target.value);
                patch({});
              }}
              required
              maxLength={32}
              className={field}
            />
          </label>
          <div className="flex items-center justify-between">
            <label htmlFor="bio">{ui("bio")}</label>
            <Privacy
              label={ui("bio2")}
              value={info.bio_visibility}
              onChange={(bio_visibility) => patch({ bio_visibility })}
            />
          </div>
          <textarea
            id="bio"
            className={field}
            rows={3}
            maxLength={500}
            value={info.bio}
            onChange={(e) => patch({ bio: e.target.value })}
          />
          <div className="flex items-center justify-between">
            <b>{ui("personalWebsite")}</b>
            <Privacy
              label={ui("website")}
              value={info.website_visibility}
              onChange={(website_visibility) => patch({ website_visibility })}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              aria-label={ui("websiteName")}
              className={field}
              placeholder={ui("websiteName")}
              maxLength={60}
              value={info.website_name}
              onChange={(e) => patch({ website_name: e.target.value })}
            />
            <input
              aria-label={ui("websiteUrl")}
              type="url"
              pattern="https://.+"
              placeholder="https://"
              className={field}
              maxLength={2048}
              value={info.website}
              onChange={(e) => patch({ website: e.target.value })}
            />
          </div>
        </div>
        <div hidden={!social} className="space-y-4">
          <div className="flex items-center justify-between">
            <b>{ui("socialMedia")}</b>
            <Button
              type="button"
              variant="outline"
              disabled={info.links.length >= 20}
              onClick={() =>
                patch({
                  links: [
                    ...info.links,
                    {
                      platform: "github",
                      label: "GitHub",
                      url: "",
                      visibility: "private",
                    },
                  ],
                })
              }
            >
              <Plus />
              {ui("addLink2")}
            </Button>
          </div>
          {info.links.map((l, i) => (
            <div
              key={i}
              className="grid gap-3 rounded-xl border bg-muted/20 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={ui("platform")}
                  className="rounded-lg border bg-background p-2 text-sm"
                  value={l.platform}
                  onChange={(e) => {
                    const platform = e.target.value as Contact["platform"];
                    change(i, { platform, label: platforms[platform][0] });
                  }}
                >
                  {Object.entries(platforms).map(([k, [label]]) => (
                    <option value={k} key={k}>
                      {ui.label(label)}
                    </option>
                  ))}
                </select>
                <Privacy
                  label={ui("link2") + (i + 1)}
                  value={l.visibility}
                  onChange={(visibility) => change(i, { visibility })}
                />
                <div className="ml-auto flex">
                  {[ArrowUp, ArrowDown, Trash2].map((Icon, n) => (
                    <Button
                      key={n}
                      size="icon"
                      type="button"
                      variant="ghost"
                      aria-label={
                        [ui("moveUp"), ui("moveDown"), ui("remove")][n]
                      }
                      disabled={
                        n === 0
                          ? i === 0
                          : n === 1 && i === info.links.length - 1
                      }
                      onClick={() =>
                        n === 2
                          ? patch({
                              links: info.links.filter(
                                (_, index) => index !== i,
                              ),
                            })
                          : move(i, n === 0 ? -1 : 1)
                      }
                    >
                      <Icon />
                    </Button>
                  ))}
                </div>
              </div>
              <input
                className={field}
                required
                maxLength={60}
                aria-label={ui("linkName")}
                value={l.label}
                onChange={(e) => change(i, { label: e.target.value })}
              />
              <input
                className={field}
                required
                maxLength={2048}
                aria-label={ui("linkUrl")}
                type={l.platform === "email" ? "email" : "url"}
                pattern={l.platform === "email" ? undefined : "https://.+"}
                placeholder={
                  l.platform === "email" ? ui("contactEmail") : "https://"
                }
                value={l.url}
                onChange={(e) => change(i, { url: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy}>{ui("saveProfile")}</Button>
        </div>
      </form>
      <div className="flex items-center justify-between border-t pt-4">
        <b>{ui("profilePreview")}</b>
        <select
          aria-label={ui("previewAs")}
          className="rounded-lg border bg-background p-2 text-sm"
          value={member ? "member" : "guest"}
          onChange={(e) => preview(e.target.value === "member")}
        >
          <option value="guest">{ui("guest")}</option>
          <option value="member">{ui("member")}</option>
        </select>
      </div>
      <ProfileCard
        preview
        profile={{
          ...r,
          display_name: nickname,
          bio: visible(info.bio_visibility) ? info.bio : "",
          website: visible(info.website_visibility) ? info.website : "",
          website_name: info.website_name,
          links: info.links.filter((l) => visible(l.visibility)),
        }}
      />
    </section>
  );
}

export function Devices() {
  const ui = useReaderText();

  const query = useData<
    {
      id: string;
      current: boolean;
      last_seen_at: number;
      auth_time: number;
      device: string;
      ip: string;
    }[]
  >("/users/me/sessions");
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-6">
      <h2 className="font-semibold">{ui("signedInDevices")}</h2>
      {query.data?.map((s) => (
        <div
          key={s.id}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"
        >
          <span>
            {s.current ? ui("currentDevice") : ui("otherDevices")} · {s.device}{" "}
            {s.ip}
            <br />
            {ui("signedInOn")}{" "}
            {new Date(s.auth_time * 1000).toLocaleString(ui.locale, {
              dateStyle: "medium",
              timeStyle: "long",
            })}
            <br />
            {ui("lastActive")}{" "}
            {new Date(s.last_seen_at * 1000).toLocaleString(ui.locale, {
              dateStyle: "medium",
              timeStyle: "long",
            })}
          </span>
          {!s.current && (
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await api("/users/me/sessions/" + s.id, { method: "DELETE" });
                  await query.refetch();
                } catch (e) {
                  tip(message(e, ui), "error");
                }
              }}
            >
              {ui("signOutDevice")}
            </Button>
          )}
        </div>
      ))}
      {query.data?.some((s) => !s.current) && (
        <Button
          variant="outline"
          onClick={async () => {
            try {
              for (const s of query.data ?? [])
                if (!s.current)
                  await api("/users/me/sessions/" + s.id, { method: "DELETE" });
            } catch (e) {
              tip(message(e, ui), "error");
            } finally {
              await query.refetch();
            }
          }}
        >
          {ui("signOutOtherDevices")}
        </Button>
      )}
      {query.error && <p role="alert">{message(query.error, ui)}</p>}
    </section>
  );
}

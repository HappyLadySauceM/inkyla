"use client";
import { useInterfaceText } from "@/lib/i18n/reader-controls";

import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { MediaImage } from "@/components/media-image";
import { ArrowUpRight, Copy, Plus, Link2 } from "lucide-react";
import { api, APIError, message } from "@/lib/api/client";
import type { Site, Friend } from "@/lib/api/types";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";
import { file } from "./blog-home";
import { SafeLink } from "./providers";
import { useListPage, ask, useAction, useData, LoadingRows } from "./desk-data";

function FriendFields({
  item,
  admin = false,
}: {
  item?: Friend;
  admin?: boolean;
}) {
  const ui = useInterfaceText();

  return (
    <>
      <label>
        {admin ? <DeskText>{ui("站点名称")}</DeskText> : ui("站点名称")}
        <input name="name" maxLength={60} defaultValue={item?.name} required />
      </label>
      <label>
        {admin ? <DeskText>{ui("站点地址")}</DeskText> : ui("站点地址")}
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
          <DeskText>{ui("头像地址（选填）")}</DeskText>
        ) : (
          ui("头像地址（选填）")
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
          <DeskText>{ui("站点简介（选填）")}</DeskText>
        ) : (
          ui("站点简介（选填）")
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
            <DeskText>{ui("分组")}</DeskText>
            <input
              name="category"
              placeholder={ui("未分组")}
              maxLength={30}
              defaultValue={item?.category}
            />
          </label>
          <label>
            <DeskText>{ui("优先级（高值优先）")}</DeskText>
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
  const ui = useInterfaceText();

  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [error, set] = useState(""),
    [notice, notify] = useState("");
  const groups = new Map<string, Friend[]>();
  for (const friend of friends) {
    const key = friend.category || ui("朋友们");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(friend);
  }
  const icon = site.avatar || site.logo_asset_id;
  const identity = [
    ui("站点名称") + " " + site.title,
    ui("站点地址") + " " + origin,
    icon && ui("头像地址") + " " + new URL(file(icon), origin).href,
    site.description && ui("站点简介") + " " + site.description,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <section className="friend-page">
      <div className="flex flex-wrap items-center justify-between gap-5">
        {!embedded && (
          <div>
            <h1 className="text-3xl font-bold">{ui("友链")}</h1>
            <p className="mt-2 text-muted-foreground">
              {ui("欢迎来串门，也欢迎把你的网站介绍给我。")}
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(identity);
                notify(ui("本站信息已复制"));
              } catch {
                notify(identity);
              }
            }}
          >
            <Copy />
            {ui("复制本站信息")}
          </Button>
          <Button
            onClick={() => {
              show(true);
              set("");
              notify("");
            }}
          >
            <Plus />
            {ui("申请友链")}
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
          {ui("还没有公开的友链，欢迎提交第一份申请。")}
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
        title={ui("申请友链")}
        description={ui("请填写 HTTPS 地址。审核通过后，以下资料将公开展示。")}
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
              notify(ui("申请已提交，等待站主审核。"));
            } catch (err) {
              set(
                err instanceof APIError && err.status === 409
                  ? ui("此地址已提交，请勿重复申请。")
                  : message(err, ui),
              );
            } finally {
              wait(false);
            }
          }}
        >
          <FriendFields />
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>{ui("提交申请")}</Button>
        </form>
      </Modal>
    </section>
  );
}

const states = {
  pending: "待审核",
  approved: "已公开",
  rejected: "已拒绝",
  paused: "已暂停",
};
export function FriendAdmin() {
  const ui = useInterfaceText();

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
      (!category || category === (v.category || ui("未分组"))) &&
      (v.name + " " + v.url).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const { visible, pager } = useListPage(
    list,
    JSON.stringify([q, status, category]),
  );
  return (
    <>
      <div className="row">
        <h1>{ui("友链管理")}</h1>
        <Button onClick={() => edit(null)}>
          <Plus />
          <DeskText>{ui("新增友链")}</DeskText>
        </Button>
      </div>
      <div className="bar">
        <input
          placeholder={ui("搜索站点名称或地址")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={ui("审核状态")}
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">{ui("全部状态")}</option>
          {Object.entries(states).map(([key, label]) => (
            <option key={key} value={key}>
              {ui(label)} · {rows.filter((v) => v.status === key).length}
            </option>
          ))}
        </select>
        <select
          aria-label={ui("友链分组")}
          value={category}
          onChange={(e) => group(e.target.value)}
        >
          <option value="">{ui("全部分组")}</option>
          {Array.from(
            new Set(rows.map((v) => v.category || ui("未分组"))),
            (name) => (
              <option key={name}>{name}</option>
            ),
          )}
        </select>
        <SafeLink href="/links">
          <DeskText>{ui("查看友链页 ↗")}</DeskText>
        </SafeLink>
      </div>
      {query.error ? (
        message(query.error, ui)
      ) : query.isLoading ? (
        <LoadingRows label={ui("正在读取友链…")} />
      ) : !list.length ? (
        <p className="empty">{ui("暂无符合条件的友链")}</p>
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
                      {item.category || ui("未分组")} {ui("· 优先级")}{" "}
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
                      <DeskText>{ui("暂停")}</DeskText>
                    </Button>
                  ) : (
                    <Button disabled={busy} onClick={() => change("approved")}>
                      <DeskText>
                        {item.status === "paused" ? ui("恢复") : ui("通过")}
                      </DeskText>
                    </Button>
                  )}
                  {item.status === "pending" && (
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => change("rejected")}
                    >
                      <DeskText>{ui("拒绝")}</DeskText>
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => edit(item)}
                  >
                    <DeskText>{ui("编辑")}</DeskText>
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-destructive"
                    disabled={busy}
                    onClick={async () => {
                      if (await ask(ui("永久删除友链「") + item.name + "」？"))
                        run(() =>
                          api(path, {
                            method: "DELETE",
                            body: { version: item.version },
                          }),
                        );
                    }}
                  >
                    <DeskText>{ui("删除")}</DeskText>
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
        title={editing ? ui("编辑友链") : ui("新增友链")}
        description={
          editing
            ? ui("保存资料不会改变审核状态。")
            : ui("站主添加的友链会直接公开。")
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
            <DeskText>{editing ? ui("保存修改") : ui("添加并公开")}</DeskText>
          </Button>
        </form>
      </Modal>
    </>
  );
}

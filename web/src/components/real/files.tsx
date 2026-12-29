"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

import { useDeskMotion } from "@/components/desk-motion";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { UploadWindow } from "./upload-window";
import { ReferenceCard } from "../reference-card";
import {
  useData,
  BatchBar,
  invalidateMedia,
  ask,
  LoadingRows,
} from "../desk-data";
import {
  imageBytes,
  MediaImage,
  ListThumbnail,
} from "@/components/media-image";
import { useState, useRef, useEffect, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, assetBytes, message, uploadBytes } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import type { Article, Asset, AssetReference, Upload } from "@/lib/api/types";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Badge } from "../ui/badge";
import {
  List,
  LayoutGrid,
  ZoomIn,
  ArrowUpRight,
  Globe,
  Download,
  Copy,
  Link2,
  Pencil,
  UploadCloud,
  Trash2,
  Lock,
  Eye,
  Files as FilesIcon,
  FileText,
  Image as ImageIcon,
  Package,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "../ui/sheet";
import { Modal } from "../ui/modal";
import { useGuard } from "../providers";
import { FilePreview, fileBytes } from "./file-preview";
const MiB = 1024 * 1024;
const gridPageSize = 12;
const libraryBatchSize = 60;
const listPageSize = 10;
const kinds = {
  image: "图片",
  document: "文档",
  archive: "压缩包",
  other: "其他",
};
function useFiles(
  userID: string | undefined,
  q: string,
  kind: string,
  visibility: string,
  offset: number,
  limit = gridPageSize + 1,
  articleID?: string,
) {
  const params = new URLSearchParams({
    ...(articleID ? { article_id: articleID } : {}),
    q,
    kind,
    visibility,
    offset: String(offset),
    limit: String(limit),
  }).toString();
  return useQuery({
    queryKey: ["files", userID, params],
    enabled: !!userID,
    staleTime: articleID ? 0 : 15_000,
    queryFn: ({ signal }) => api<Asset[]>("/admin/files?" + params, { signal }),
  });
}
export function AssetPicker({
  onPick,
  onClose,
  publicImage = false,
  title,
}: {
  onPick: (asset: Asset) => void;
  onClose: () => void;
  publicImage?: boolean;
  title?: string;
}) {
  const ui = useInterfaceText();

  const motion = useDeskMotion();
  const [previewAsset, previewFile] = useState<Asset>();
  const user = useSession(),
    [offset, setOffset] = useState(0),
    [search, setSearch] = useState("");
  const query = useFiles(
    user.data?.id,
    search,
    publicImage ? "image" : "",
    publicImage ? "public" : "",
    offset,
  );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent {...motion} className="writer-sheet media-picker">
        <SheetTitle>
          {title ?? (publicImage ? ui("选择封面图片") : ui("选择附件"))}
        </SheetTitle>
        <SheetDescription>
          {publicImage
            ? ui("仅显示公开图片")
            : ui("点击文件插入正文，点击放大图标查看原图")}
        </SheetDescription>
        <input
          className="rounded-lg border p-3 text-sm"
          placeholder={ui("搜索文件")}
          aria-label={ui("搜索文件")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
        <div className="sheet-scroll" key={offset + search}>
          {query.error ? (
            <p role="alert">{message(query.error, ui)}</p>
          ) : query.isPending ? (
            <LoadingRows label={ui("正在读取…")} />
          ) : !query.data.length ? (
            <p>{ui("没有匹配的文件")}</p>
          ) : (
            <div className="picker-grid">
              {query.data.slice(0, gridPageSize).map((a) => (
                <div data-desk-item key={a.id}>
                  <button onClick={() => onPick(a)} title={a.name}>
                    {a.kind === "image" ? (
                      <MediaImage
                        alt=""
                        width={240}
                        height={150}
                        src={imageBytes(a)}
                      />
                    ) : (
                      <FileText />
                    )}
                    <strong>
                      <DeskText>{a.name}</DeskText>
                    </strong>
                    <small>
                      <DeskText>
                        {a.visibility === "public" ? ui("公开") : ui("私有")} ·{" "}
                        {kinds[a.kind as keyof typeof kinds] || ui("文件")}
                      </DeskText>
                    </small>
                  </button>
                  {a.kind === "image" && (
                    <button
                      aria-label={ui("预览图片") + " " + a.name}
                      className="magnify"
                      onClick={() => previewFile(a)}
                    >
                      <ZoomIn size={17} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="sheet-actions">
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => setOffset(offset - gridPageSize)}
          >
            <DeskText>{ui("上一页")}</DeskText>
          </Button>
          {ui("第")} {1 + offset / gridPageSize} {ui("页")}
          <Button
            variant="outline"
            disabled={(query.data?.length ?? 0) <= gridPageSize}
            onClick={() => setOffset(offset + gridPageSize)}
          >
            <DeskText>{ui("下一页")}</DeskText>
          </Button>
        </div>
        {previewAsset && (
          <FilePreview
            key={previewAsset.id}
            asset={previewAsset}
            onClose={() => previewFile(undefined)}
            images={query.data?.filter((a) => a.kind === "image")}
            navigate={previewFile}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
type MediaArticle = Pick<Article, "id" | "title" | "slug"> & {
  media_count: number;
};

function ArticleList({ open }: { open: (post: MediaArticle) => void }) {
  const ui = useInterfaceText();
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
        aria-label={ui("搜索文章")}
        placeholder={ui("搜索文章…")}
        value={search}
        onChange={(e) => {
          setOffset(0);
          setSearch(e.target.value);
        }}
      />
      {posts.error ? (
        <p role="alert">{message(posts.error, ui)}</p>
      ) : posts.isPending ? (
        <LoadingRows label={ui("正在读取…")} />
      ) : !posts.data.rows.length ? (
        <p>{ui("暂无匹配文章")}</p>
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
                    {post.title || ui("无标题")}
                  </strong>
                  <small className="block truncate text-muted-foreground">
                    /{post.slug}
                  </small>
                </span>
                <span className="text-sm tabular-nums">
                  {post.media_count} {ui("个附件")}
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
            {ui("上一页")}
          </Button>
          <span>
            {ui("第")} {offset / 12 + 1} {ui("页")}
          </span>
          <Button
            variant="outline"
            disabled={offset + 12 >= (posts.data?.total ?? 0)}
            onClick={() => setOffset(offset + 12)}
          >
            {ui("下一页")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function Files() {
  const ui = useInterfaceText();

  const motion = useDeskMotion();
  const [byArticle, setByArticle] = useState(false);
  const [post, openPost] = useState<MediaArticle>();
  const [postOffset, setPostOffset] = useState(0);
  const [grid, view] = useState(true),
    [detail, inspect] = useState("");
  const user = useSession(),
    client = useQueryClient(),
    guard = useGuard(),
    [offset, setOffset] = useState(0),
    [q, setQ] = useState(""),
    [kind, setKind] = useState(""),
    [visibility, setVisibility] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [preview, setPreview] = useState<Asset>(),
    [edit, setEdit] = useState<{ asset: Asset; text: string }>(),
    [rename, setRename] = useState<Asset>(),
    [queue, setQueue] = useState<File[]>(),
    [replacement, replace] = useState<Asset>(),
    [busy, setBusy] = useState(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  useEffect(() => {
    guard.setDirty(busy);
    return () => guard.setDirty(false);
  }, [busy, guard]);
  // Both page sizes divide the shared batch. One extra row signals the next batch.
  // 两种页长都能整除缓存批次，多取一条用于判断是否还有下一批。
  const batchOffset = offset - (offset % libraryBatchSize);
  const query = useFiles(
    byArticle ? undefined : user.data?.id,
    q,
    kind,
    visibility,
    batchOffset,
    libraryBatchSize + 1,
  );
  const linked = useFiles(
    post ? user.data?.id : undefined,
    "",
    "",
    "",
    postOffset,
    gridPageSize + 1,
    post?.id,
  );
  const linkedPage = linked.data?.slice(0, gridPageSize) ?? [];
  const files = query.data ?? [];
  const pageSize = grid ? gridPageSize : listPageSize;
  const lastIndex = Math.max(0, files.length - 1);
  const start =
    Math.floor(Math.min(offset - batchOffset, lastIndex) / pageSize) * pageSize;
  const page = files.slice(start, start + pageSize);
  function toggleView() {
    if (selected.length) {
      const nextSize = grid ? listPageSize : gridPageSize;
      const first = files.findIndex((a) => selected.includes(a.id));
      const from = Math.floor(Math.max(first, 0) / nextSize) * nextSize;
      setOffset(batchOffset + from);
      const visible = files.slice(from, from + nextSize);
      const kept = selected.filter((id) => visible.some((a) => a.id === id));
      if (kept.length !== selected.length) tip(ui("仅保留当前列表页的选择"));
      setSelected(kept);
    }
    view(!grid);
  }
  async function refresh() {
    setSelected([]);
    await invalidateMedia(client);
  }
  async function action(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      await refresh();
    } catch (e) {
      tip(message(e, ui), "error");
    } finally {
      setBusy(false);
    }
  }
  async function batch(operation: "public" | "private" | "delete") {
    if (!selected.length) return;
    if (
      operation === "delete" &&
      !(await ask(ui("确认删除选中文件？已有引用的文件会逐项拒绝。")))
    )
      return;
    await action(async () => {
      const results = await api<{ id: string; error?: string }[]>(
        "/admin/files/batch",
        {
          method: "POST",
          body: {
            action: operation,
            items: query.data
              ?.filter((a) => selected.includes(a.id))
              .map((a) => ({ id: a.id, expected_generation: a.generation })),
          },
        },
      );
      const failed = results.filter((r) => r.error);
      if (failed.length < results.length)
        tip(results.length - failed.length + (" " + ui("个文件处理成功")));
      if (failed.length)
        tip(
          failed
            .map(
              (r) =>
                (query.data?.find((a) => a.id === r.id)?.name ?? r.id) +
                "：" +
                r.error,
            )
            .join("\n"),
          "error",
        );
    });
  }
  async function editText(asset: Asset) {
    await action(async () => {
      if (asset.size > MiB || !/\.(txt|md)$/i.test(asset.name))
        throw new Error(ui("仅支持不超过 1 MiB 的 UTF-8 txt/md 文件。"));
      const body = await assetBytes(
        fileBytes(asset.id),
        MiB,
        new AbortController().signal,
      );
      setEdit({
        asset,
        text: new TextDecoder("utf-8", { fatal: true }).decode(
          await body.arrayBuffer(),
        ),
      });
    });
  }
  function renderDetail(a: Asset) {
    return (
      <Sheet
        open={detail === a.id}
        onOpenChange={(v) => inspect(v ? a.id : "")}
      >
        <SheetContent {...motion} className="media-detail">
          <header>
            <SheetTitle
              className="flex items-center gap-3 break-all"
              title={ui("双击重命名")}
              onDoubleClick={() => setRename(a)}
            >
              {a.kind === "image" ? (
                <ImageIcon className="shrink-0 text-primary" />
              ) : (
                <FileText className="shrink-0 text-primary" />
              )}
              {a.name}
            </SheetTitle>
            <SheetDescription>
              {a.mime} · {(a.size / MiB).toFixed(2)} MiB ·{" "}
              <span className="stage">
                {a.visibility === "public" ? ui("公开") : ui("私有")}
              </span>
            </SheetDescription>
          </header>
          <div className="sheet-scroll media-body">
            {a.kind === "image" && (
              <button title={ui("放大预览")} onClick={() => setPreview(a)}>
                <MediaImage
                  alt={a.name}
                  src={imageBytes(a)}
                  width={460}
                  height={320}
                  className="w-full rounded-xl max-h-80 object-contain bg-muted"
                />
              </button>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setPreview(a)}>
                <Eye size={16} />
                <DeskText>{ui("预览")}</DeskText>
              </Button>
              <a
                href={fileBytes(a.id)}
                download={a.name}
                className="inline-flex gap-2 min-h-10 items-center rounded-lg border px-4 py-2 text-sm hover:bg-accent"
              >
                <Download size={16} />
                <DeskText>{ui("下载")}</DeskText>
              </a>
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(
                      `${a.kind === "image" ? "!" : ""}[${a.name.replaceAll("[", "").replaceAll("]", "")}](asset:${a.id})`,
                    )
                    .then(
                      () => tip(ui("已复制稳定 ID 引用")),
                      () => tip(ui("复制失败，请检查剪贴板权限。"), "error"),
                    )
                }
              >
                <Copy size={16} />
                {ui("复制引用")}
              </Button>
            </div>
            <div className="grid gap-2">
              <b>
                {ui("文件链接")}
                {a.visibility !== "public" && " " + ui("· 仅站主可访问")}
              </b>
              <div className="file-address">
                <input
                  readOnly
                  aria-label={ui("文件链接")}
                  value={fileLink(a)}
                  onFocus={(e) => e.target.select()}
                />
                <a
                  href={fileLink(a)}
                  aria-label={ui("打开文件链接")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ArrowUpRight size={16} />
                </a>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    navigator.clipboard.writeText(fileLink(a)).then(
                      () => tip(ui("链接已复制")),
                      () => tip(ui("无法写入剪贴板"), "error"),
                    )
                  }
                >
                  <Link2 />
                  <DeskText>{ui("复制链接")}</DeskText>
                </Button>
              </div>
            </div>
            <References asset={a} />
          </div>
          <footer>
            <h3 className="font-semibold">
              <DeskText>{ui("管理附件")}</DeskText>
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setRename(a)}
              >
                <Pencil size={16} />
                <DeskText>{ui("重命名")}</DeskText>
              </Button>
              {/\.(txt|md)$/i.test(a.name) && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void editText(a)}
                >
                  <DeskText>{ui("编辑文本")}</DeskText>
                </Button>
              )}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  replace(a);
                  setQueue([]);
                }}
              >
                <UploadCloud size={16} />
                <DeskText>{ui("重传")}</DeskText>
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await api("/admin/files/" + a.id, {
                      method: "PATCH",
                      body: {
                        visibility:
                          a.visibility === "public" ? "private" : "public",
                        expected_generation: a.generation,
                      },
                    });
                    tip(ui("可见性保存成功"));
                  })
                }
              >
                {a.visibility === "public" ? <Lock /> : <Globe />}
                {a.visibility === "public" ? ui("转为私有") : ui("设为公开")}
              </Button>
              <Button
                variant="outline"
                className="text-destructive"
                disabled={busy}
                onClick={async () => {
                  if (await ask(ui("确认删除") + " " + a.name + "？"))
                    void action(() =>
                      api("/admin/files/" + a.id, {
                        method: "DELETE",
                        body: {
                          expected_generation: a.generation,
                        },
                      }),
                    );
                }}
              >
                <Trash2 size={16} />
                <DeskText>{ui("删除")}</DeskText>
              </Button>
            </div>
          </footer>
        </SheetContent>
      </Sheet>
    );
  }
  if (!user.data) return null;
  return (
    <section
      className="media-library space-y-5"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (
          !byArticle &&
          !queue &&
          !busy &&
          !detail &&
          !edit &&
          !preview &&
          !rename &&
          e.dataTransfer.files.length
        ) {
          setQueue(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <div className="row">
        <h1 className="flex items-center gap-3">
          <FilesIcon className="size-6 text-primary" aria-hidden="true" />
          {ui("媒体库")}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={byArticle ? "secondary" : "outline"}
            aria-pressed={byArticle}
            onClick={() => {
              setSelected([]);
              setByArticle(!byArticle);
            }}
          >
            <FileText />
            {byArticle ? ui("所有附件") : ui("按文章")}
          </Button>
          {!byArticle && (
            <Button variant="outline" onClick={toggleView}>
              {grid ? <List /> : <LayoutGrid />}
              <DeskText>{grid ? ui("列表视图") : ui("网格视图")}</DeskText>
            </Button>
          )}
        </div>
      </div>
      {byArticle ? (
        <>
          <ArticleList
            open={(p) => {
              setPostOffset(0);
              openPost(p);
            }}
          />
          <Sheet
            open={!!post}
            onOpenChange={(v) => {
              if (!v) {
                inspect("");
                openPost(undefined);
              }
            }}
          >
            <SheetContent {...motion} className="preferences article-media">
              <header>
                <SheetTitle className="break-words">
                  {post?.title || ui("无标题")}
                </SheetTitle>
                <SheetDescription>
                  {post?.media_count} {ui("个附件")}
                </SheetDescription>
              </header>
              <div className="sheet-scroll">
                {linked.error ? (
                  <p role="alert">{message(linked.error, ui)}</p>
                ) : linked.isPending ? (
                  <LoadingRows label={ui("正在读取文件…")} />
                ) : !linkedPage.length ? (
                  <p>{ui("暂无文件")}</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {linkedPage.map((a) => (
                      <li data-desk-item key={a.id} className="min-w-0">
                        <button
                          className="w-full rounded-xl border p-2 text-left hover:bg-muted"
                          onClick={() => inspect(a.id)}
                        >
                          <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-muted">
                            {a.kind === "image" ? (
                              <ListThumbnail
                                src={imageBytes(a)}
                                alt=""
                                width={280}
                                height={210}
                              />
                            ) : (
                              <FileText size={28} />
                            )}
                          </span>
                          <strong
                            className="mt-2 block truncate text-sm"
                            title={a.name}
                          >
                            {a.name}
                          </strong>
                          <small className="text-muted-foreground">
                            {(a.size / MiB).toFixed(2)} MiB
                          </small>
                        </button>
                        {renderDetail(a)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {(postOffset > 0 ||
                (linked.data?.length ?? 0) > gridPageSize) && (
                <footer className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    disabled={!postOffset}
                    onClick={() => setPostOffset(postOffset - gridPageSize)}
                  >
                    {ui("上一页")}
                  </Button>
                  <span>
                    {ui("第")} {postOffset / gridPageSize + 1} {ui("页")}
                  </span>
                  <Button
                    variant="outline"
                    disabled={(linked.data?.length ?? 0) <= gridPageSize}
                    onClick={() => setPostOffset(postOffset + gridPageSize)}
                  >
                    {ui("下一页")}
                  </Button>
                </footer>
              )}
            </SheetContent>
          </Sheet>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {ui(
              "拖入文件后确认上传。单个文件最多 20 MiB，每批最多 30 个、共 100 MiB。重传后所有引用同步更新，不保留旧版。",
            )}
          </p>
          <Card className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)]">
            <aside
              aria-label={ui("附件分类")}
              className="hidden border-r bg-muted/20 p-4 lg:block"
            >
              <p className="mb-4 px-3 text-xs font-medium text-muted-foreground">
                {ui("文件类别")}
              </p>
              <div className="space-y-2">
                {[["", ui("所有附件")], ...Object.entries(kinds)].map(
                  ([value, name]) => (
                    <Button
                      key={value}
                      variant={kind === value ? "secondary" : "ghost"}
                      aria-pressed={kind === value}
                      className="w-full justify-start"
                      onClick={() => {
                        setKind(value);
                        setOffset(0);
                        setSelected([]);
                      }}
                    >
                      <DeskText>{ui(name)}</DeskText>
                    </Button>
                  ),
                )}
              </div>
            </aside>
            <div className="min-w-0">
              <CardContent className="space-y-5">
                <div className="media-filters">
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setQueue([]);
                    }}
                  >
                    <UploadCloud />
                    <DeskText>{ui("上传文件")}</DeskText>
                  </Button>
                  <input
                    aria-label={ui("搜索文件")}
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    placeholder={ui("搜索文件名")}
                  />
                  <select
                    aria-label={ui("文件类别")}
                    className="min-h-11 rounded-md border border-input bg-background px-3 text-sm media-kind"
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                  >
                    <option value="">{ui("全部类别")}</option>
                    {Object.entries(kinds).map(([v, n]) => (
                      <option key={v} value={v}>
                        {ui(n)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={ui("文件可见性")}
                    className="min-h-11 rounded-lg border border-input bg-background px-3 text-sm"
                    value={visibility}
                    onChange={(e) => {
                      setVisibility(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                  >
                    <option value="">{ui("全部可见性")}</option>
                    <option value="public">{ui("公开")}</option>
                    <option value="private">{ui("私有")}</option>
                  </select>
                </div>
                {selected.length > 0 && (
                  <BatchBar
                    label={ui("已选择 {} / 30 项", selected.length)}
                    clear={() => setSelected([])}
                    busy={busy}
                  >
                    <button
                      disabled={busy}
                      onClick={() => void batch("public")}
                    >
                      <Globe />
                      {ui("批量公开")}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void batch("private")}
                    >
                      <Lock />
                      {ui("批量转私有")}
                    </button>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() => void batch("delete")}
                    >
                      <Trash2 />
                      {ui("批量删除")}
                    </button>
                  </BatchBar>
                )}
                {query.error ? (
                  <p role="alert">{message(query.error, ui)}</p>
                ) : query.isPending ? (
                  <LoadingRows label={ui("正在读取文件…")} />
                ) : !query.data?.length ? (
                  <p>{ui("暂无文件")}</p>
                ) : (
                  <ul
                    key={grid ? "grid" : "list"}
                    className={
                      grid
                        ? "media-grid"
                        : "media-list divide-y rounded-xl border"
                    }
                  >
                    {page.map((a) => (
                      <li
                        key={a.id}
                        onClick={(e) => {
                          if (
                            e.target instanceof Element &&
                            e.currentTarget.contains(e.target) &&
                            !e.target.closest("button,input,a,label")
                          )
                            inspect(a.id);
                        }}
                        className={
                          grid
                            ? "min-w-0 space-y-4 py-5 first:pt-4 last:pb-4"
                            : "min-w-0"
                        }
                      >
                        {grid && a.kind === "image" && (
                          <button
                            className="thumbnail"
                            onClick={() => inspect(a.id)}
                          >
                            <ListThumbnail
                              src={imageBytes(a)}
                              alt={a.name}
                              width={380}
                              height={190}
                            />
                          </button>
                        )}
                        <div className="media-meta flex flex-wrap items-center gap-3">
                          <input
                            type="checkbox"
                            aria-label={ui("选择") + " " + a.name}
                            disabled={
                              busy ||
                              (selected.length >= 30 &&
                                !selected.includes(a.id))
                            }
                            checked={selected.includes(a.id)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, a.id]
                                  : selected.filter((id) => id !== a.id),
                              )
                            }
                          />
                          {!grid && a.kind === "image" ? (
                            <button
                              className="media-list-preview"
                              aria-label={ui("查看图片") + " " + a.name}
                              onClick={() => inspect(a.id)}
                            >
                              <MediaImage
                                src={imageBytes(a)}
                                alt={a.name}
                                width={62}
                                height={42}
                              />
                            </button>
                          ) : a.kind === "image" ? (
                            <ImageIcon
                              className="size-5 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                          ) : a.kind === "archive" ? (
                            <Package
                              className="size-5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileText
                              className="size-5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <button
                            className="min-w-0 break-all text-left font-semibold action-link"
                            title={ui("单击查看详情，双击重命名")}
                            onClick={(e) => {
                              clearTimeout(clickTimer.current);
                              if (!e.detail) inspect(a.id);
                              else if (e.detail === 1)
                                clickTimer.current = setTimeout(
                                  () => inspect(a.id),
                                  320,
                                );
                            }}
                            onDoubleClick={() => {
                              clearTimeout(clickTimer.current);
                              setRename(a);
                            }}
                          >
                            <DeskText>{a.name}</DeskText>
                          </button>
                          <span className="text-xs leading-6 text-muted-foreground">
                            <DeskText>
                              {ui(kinds[a.kind])} · {(a.size / MiB).toFixed(2)}{" "}
                              MiB
                            </DeskText>{" "}
                            ·{" "}
                            <Badge variant="outline">
                              <DeskText>
                                {a.visibility === "public"
                                  ? ui("公开")
                                  : ui("私有")}
                              </DeskText>
                            </Badge>{" "}
                          </span>
                        </div>
                        {renderDetail(a)}
                      </li>
                    ))}
                  </ul>
                )}
                {!query.isPending && (
                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      disabled={!batchOffset && !start}
                      onClick={() => {
                        setOffset(batchOffset + start - pageSize);
                        setSelected([]);
                      }}
                    >
                      <DeskText>{ui("上一页")}</DeskText>
                    </Button>
                    <span>
                      {ui("第")} {(batchOffset + start) / pageSize + 1}{" "}
                      {ui("页")}
                    </span>
                    <Button
                      variant="outline"
                      disabled={start + pageSize >= files.length}
                      onClick={() => {
                        setOffset(batchOffset + start + pageSize);
                        setSelected([]);
                      }}
                    >
                      <DeskText>{ui("下一页")}</DeskText>
                    </Button>
                  </div>
                )}
              </CardContent>
            </div>
          </Card>
        </>
      )}
      {queue && (
        <UploadWindow
          initial={queue}
          replacement={replacement}
          onBusy={setBusy}
          onClose={() => {
            setQueue(undefined);
            replace(undefined);
          }}
          onSaved={(assets) => {
            setSelected([]);
            tip(assets.length + (" " + ui("个文件保存成功")));
          }}
        />
      )}
      {preview && (
        <FilePreview
          key={preview.id + ":" + preview.generation}
          asset={preview}
          images={(post ? linkedPage : page).filter((a) => a.kind === "image")}
          navigate={setPreview}
          onClose={() => setPreview(undefined)}
        />
      )}
      {edit && (
        <TextEditor
          initial={edit}
          onClose={() => setEdit(undefined)}
          onSaved={() => {
            tip(ui("文本保存成功"));
            setEdit(undefined);
            void refresh();
          }}
        />
      )}
      {rename && (
        <Modal
          open
          title={ui("重命名附件")}
          description={ui("修改文件名不会改变文件链接和已有引用。")}
          onClose={() => setRename(undefined)}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("name");
              void action(async () => {
                await api("/admin/files/" + rename.id, {
                  method: "PATCH",
                  body: { name, expected_generation: rename.generation },
                });
                tip(ui("名称保存成功"));
                setRename(undefined);
              });
            }}
          >
            <label>
              {ui("文件名")}
              <input
                name="name"
                className="w-full border p-2"
                required
                defaultValue={rename.name}
              />
            </label>
            <Button disabled={busy}>{ui("保存名称")}</Button>
          </form>
        </Modal>
      )}
    </section>
  );
}
function fileLink(a: Asset) {
  return (
    location.origin +
    (a.visibility === "public"
      ? "/api/v1/files/" + a.id + "/bytes"
      : fileBytes(a.id))
  );
}
function References({ asset }: { asset: Asset }) {
  const ui = useInterfaceText();

  const query = useQuery({
    queryKey: ["file-references", asset.id],
    queryFn: ({ signal }) =>
      api<AssetReference[]>("/admin/files/" + asset.id + "/references", {
        signal,
      }),
  });
  return (
    <>
      <section className="references">
        <h3>
          <span>{ui("引用位置")}</span>
          {query.data && (
            <small>
              {query.data.length} {ui("处")}
            </small>
          )}
        </h3>
        {query.error ? (
          <p role="alert">
            {message(query.error, ui)}{" "}
            <button
              className="action-link"
              onClick={() => void query.refetch()}
            >
              {ui("重试")}
            </button>
          </p>
        ) : query.isPending ? (
          <p role="status">{ui("正在读取…")}</p>
        ) : query.data?.length ? (
          <ul>
            {query.data.map((r) => (
              <li key={r.kind + r.id + r.slot}>
                <ReferenceCard
                  title={r.title}
                  articleId={r.kind === "article" ? r.id : undefined}
                >
                  {r.kind === "page" ? (
                    <Badge variant="secondary">
                      {r.public
                        ? ui("公开页面")
                        : ui("页面修订") + " " + r.slot.split(":")[1]}
                    </Badge>
                  ) : r.slot === "appearance" ? (
                    <Badge variant="secondary">{ui("站点外观")}</Badge>
                  ) : (
                    <Badge variant="outline">
                      {r.slot.endsWith(":cover") ? ui("封面") : ui("正文")}
                    </Badge>
                  )}
                  {r.kind !== "article" && r.public && (
                    <Badge variant="outline" className="text-primary">
                      {ui("公开")}
                    </Badge>
                  )}
                </ReferenceCard>
              </li>
            ))}
          </ul>
        ) : (
          <p>{ui("暂无可读引用")}</p>
        )}
      </section>
    </>
  );
}
function TextEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: { asset: Asset; text: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const ui = useInterfaceText();

  const [text, setText] = useState(initial.text),
    [name, setName] = useState(initial.asset.name),
    [busy, setBusy] = useState(false),
    guard = useGuard();
  const dirty = text !== initial.text || name !== initial.asset.name;
  useEffect(() => {
    guard.setDirty(dirty || busy);
    return () => guard.setDirty(false);
  }, [dirty, busy, guard]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (new TextEncoder().encode(text).byteLength > MiB) {
      tip(ui("文本不能超过 1 MiB。"), "error");
      return;
    }
    if (
      initial.asset.visibility === "public" &&
      !(await ask(ui("保存将替换全部公开引用的内容，是否确认？")))
    )
      return;
    setBusy(true);
    let upload: Upload | undefined;
    try {
      const file = new Blob([text], { type: "text/plain;charset=utf-8" });
      upload = await api<Upload>("/admin/uploads", {
        method: "POST",
        body: {
          name,
          size: file.size,
          asset_id: initial.asset.id,
          expected_generation: initial.asset.generation,
          confirm_public_replacement: initial.asset.visibility === "public",
          text_edit: true,
        },
      });
      await uploadBytes(
        "/admin/uploads/" + upload.id + "/bytes",
        file,
        new AbortController().signal,
        () => {},
      );
      upload = undefined;
      guard.setDirty(false);
      onSaved();
    } catch (e) {
      tip(
        message(e, ui) +
          (" " + ui("本地内容仍保留，可复制后重新打开服务器文件核对。")),
        "error",
      );
    } finally {
      if (upload)
        await api("/admin/uploads/" + upload.id, { method: "DELETE" }).catch(
          () => {},
        );
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      wide
      title={ui("编辑文本")}
      description={ui(
        "仅 UTF-8 txt/md；保存采用写入代次校验，不会覆盖并发修改。",
      )}
      onClose={async () => {
        if (!busy && (!dirty || (await ask(ui("放弃未保存文本？"))))) onClose();
      }}
    >
      <form className="space-y-3" onSubmit={submit}>
        <label className="block">
          {ui("文件名")}
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border p-2"
          />
        </label>
        <label className="block">
          {ui("文本内容")}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-72 w-full border p-2 font-mono"
          />
        </label>
        <Button disabled={busy}>{ui("保存文本")}</Button>
      </form>
    </Modal>
  );
}

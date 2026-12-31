"use client";
import { useMediaText } from "@/lib/i18n/controls";

import { useDeskMotion } from "@/components/desk-motion";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { UploadWindow } from "./upload-window";
import { ReferenceCard } from "@/components/reference-card";
import {
  useData,
  BatchBar,
  invalidateMedia,
  ask,
  LoadingRows,
} from "@/components/desk-data";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Modal } from "@/components/ui/modal";
import { useGuard } from "@/components/providers";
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
  const ui = useMediaText();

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
          {title ??
            (publicImage ? ui("selectCoverImage") : ui("selectAttachment"))}
        </SheetTitle>
        <SheetDescription>
          {publicImage
            ? ui("publicImagesOnly")
            : ui("clickToInsertAFileUseTheZoom")}
        </SheetDescription>
        <input
          className="rounded-lg border p-3 text-sm"
          placeholder={ui("searchFiles")}
          aria-label={ui("searchFiles")}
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
            <LoadingRows label={ui("loading3")} />
          ) : !query.data.length ? (
            <p>{ui("noMatchingFiles")}</p>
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
                        {a.visibility === "public"
                          ? ui("public")
                          : ui("private")}{" "}
                        · {kinds[a.kind as keyof typeof kinds] || ui("file")}
                      </DeskText>
                    </small>
                  </button>
                  {a.kind === "image" && (
                    <button
                      aria-label={ui("imagePreview") + " " + a.name}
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
            <DeskText>{ui("previousPage")}</DeskText>
          </Button>
          {ui("page")} {1 + offset / gridPageSize} {ui("pages2")}
          <Button
            variant="outline"
            disabled={(query.data?.length ?? 0) <= gridPageSize}
            onClick={() => setOffset(offset + gridPageSize)}
          >
            <DeskText>{ui("nextPage")}</DeskText>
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

export function Files() {
  const ui = useMediaText();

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
      if (kept.length !== selected.length)
        tip(ui("keepSelectionOnThisPageOnly"));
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
      !(await ask(ui("deleteSelectedFilesReferencedFilesWillBeSkipped")))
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
        tip(
          results.length -
            failed.length +
            (" " + ui("filesProcessedSuccessfully")),
        );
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
        throw new Error(ui("onlyUtf8TxtMdFilesUpTo"));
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
              title={ui("doubleClickToRename")}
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
                {a.visibility === "public" ? ui("public") : ui("private")}
              </span>
            </SheetDescription>
          </header>
          <div className="sheet-scroll media-body">
            {a.kind === "image" && (
              <button
                title={ui("enlargePreview")}
                onClick={() => setPreview(a)}
              >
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
                <DeskText>{ui("preview")}</DeskText>
              </Button>
              <a
                href={fileBytes(a.id)}
                download={a.name}
                className="inline-flex gap-2 min-h-10 items-center rounded-lg border px-4 py-2 text-sm hover:bg-accent"
              >
                <Download size={16} />
                <DeskText>{ui("download")}</DeskText>
              </a>
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(
                      `${a.kind === "image" ? "!" : ""}[${a.name.replaceAll("[", "").replaceAll("]", "")}](asset:${a.id})`,
                    )
                    .then(
                      () => tip(ui("stableIdReferenceCopied")),
                      () =>
                        tip(ui("copyFailedCheckClipboardPermissions"), "error"),
                    )
                }
              >
                <Copy size={16} />
                {ui("copyReference")}
              </Button>
            </div>
            <div className="grid gap-2">
              <b>
                {ui("fileLink")}
                {a.visibility !== "public" && " " + ui("ownerOnly")}
              </b>
              <div className="file-address">
                <input
                  readOnly
                  aria-label={ui("fileLink")}
                  value={fileLink(a)}
                  onFocus={(e) => e.target.select()}
                />
                <a
                  href={fileLink(a)}
                  aria-label={ui("openFileLink")}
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
                      () => tip(ui("linkCopied")),
                      () => tip(ui("cannotWriteToClipboard"), "error"),
                    )
                  }
                >
                  <Link2 />
                  <DeskText>{ui("copyLink")}</DeskText>
                </Button>
              </div>
            </div>
            <References asset={a} />
          </div>
          <footer>
            <h3 className="font-semibold">
              <DeskText>{ui("manageAttachment")}</DeskText>
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setRename(a)}
              >
                <Pencil size={16} />
                <DeskText>{ui("rename")}</DeskText>
              </Button>
              {/\.(txt|md)$/i.test(a.name) && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void editText(a)}
                >
                  <DeskText>{ui("editText")}</DeskText>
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
                <DeskText>{ui("replaceFile")}</DeskText>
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
                    tip(ui("visibilitySaved"));
                  })
                }
              >
                {a.visibility === "public" ? <Lock /> : <Globe />}
                {a.visibility === "public"
                  ? ui("makePrivate2")
                  : ui("makePublic2")}
              </Button>
              <Button
                variant="outline"
                className="text-destructive"
                disabled={busy}
                onClick={async () => {
                  if (await ask(ui("confirmDeletion") + " " + a.name + "？"))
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
                <DeskText>{ui("delete")}</DeskText>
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
          {ui("mediaLibrary")}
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
            {byArticle ? ui("allAttachments") : ui("byArticle")}
          </Button>
          {!byArticle && (
            <Button variant="outline" onClick={toggleView}>
              {grid ? <List /> : <LayoutGrid />}
              <DeskText>{grid ? ui("listView") : ui("gridView")}</DeskText>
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
                  {post?.title || ui("untitled")}
                </SheetTitle>
                <SheetDescription>
                  {post?.media_count} {ui("attachments")}
                </SheetDescription>
              </header>
              <div className="sheet-scroll">
                {linked.error ? (
                  <p role="alert">{message(linked.error, ui)}</p>
                ) : linked.isPending ? (
                  <LoadingRows label={ui("readingFile")} />
                ) : !linkedPage.length ? (
                  <p>{ui("noFiles")}</p>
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
                    {ui("previousPage")}
                  </Button>
                  <span>
                    {ui("page")} {postOffset / gridPageSize + 1} {ui("pages2")}
                  </span>
                  <Button
                    variant="outline"
                    disabled={(linked.data?.length ?? 0) <= gridPageSize}
                    onClick={() => setPostOffset(postOffset + gridPageSize)}
                  >
                    {ui("nextPage")}
                  </Button>
                </footer>
              )}
            </SheetContent>
          </Sheet>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {ui("dropFilesAndConfirmUploadUpTo30")}
          </p>
          <Card className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)]">
            <aside
              data-attachment-categories
              aria-label={ui("attachmentCategories")}
              className="hidden border-r bg-muted/20 p-4 lg:block"
            >
              <p className="mb-4 px-3 text-xs font-medium text-muted-foreground">
                {ui("fileType")}
              </p>
              <div className="space-y-2">
                {[["", ui("allAttachments")], ...Object.entries(kinds)].map(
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
                      <DeskText>{ui.label(name)}</DeskText>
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
                    <DeskText>{ui("uploadFiles")}</DeskText>
                  </Button>
                  <input
                    aria-label={ui("searchFiles")}
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    placeholder={ui("searchFilenames")}
                  />
                  <select
                    aria-label={ui("fileType")}
                    className="min-h-11 rounded-md border border-input bg-background px-3 text-sm media-kind"
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                  >
                    <option value="">{ui("allTypes")}</option>
                    {Object.entries(kinds).map(([v, n]) => (
                      <option key={v} value={v}>
                        {ui.label(n)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={ui("fileVisibility")}
                    className="min-h-11 rounded-lg border border-input bg-background px-3 text-sm"
                    value={visibility}
                    onChange={(e) => {
                      setVisibility(e.target.value);
                      setOffset(0);
                      setSelected([]);
                    }}
                  >
                    <option value="">{ui("allVisibilityLevels")}</option>
                    <option value="public">{ui("public")}</option>
                    <option value="private">{ui("private")}</option>
                  </select>
                </div>
                {selected.length > 0 && (
                  <BatchBar
                    label={ui("selected30", { count: selected.length })}
                    clear={() => setSelected([])}
                    busy={busy}
                  >
                    <button
                      disabled={busy}
                      onClick={() => void batch("public")}
                    >
                      <Globe />
                      {ui("makePublic")}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void batch("private")}
                    >
                      <Lock />
                      {ui("makePrivate")}
                    </button>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() => void batch("delete")}
                    >
                      <Trash2 />
                      {ui("bulkDelete")}
                    </button>
                  </BatchBar>
                )}
                {query.error ? (
                  <p role="alert">{message(query.error, ui)}</p>
                ) : query.isPending ? (
                  <LoadingRows label={ui("readingFile")} />
                ) : !query.data?.length ? (
                  <p>{ui("noFiles")}</p>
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
                            aria-label={ui("choose") + " " + a.name}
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
                              aria-label={ui("viewImage") + " " + a.name}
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
                            title={ui("clickForDetailsDoubleClickToRename")}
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
                              {ui.label(kinds[a.kind])} ·{" "}
                              {(a.size / MiB).toFixed(2)} MiB
                            </DeskText>{" "}
                            ·{" "}
                            <Badge variant="outline">
                              <DeskText>
                                {a.visibility === "public"
                                  ? ui("public")
                                  : ui("private")}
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
                      <DeskText>{ui("previousPage")}</DeskText>
                    </Button>
                    <span>
                      {ui("page")} {(batchOffset + start) / pageSize + 1}{" "}
                      {ui("pages2")}
                    </span>
                    <Button
                      variant="outline"
                      disabled={start + pageSize >= files.length}
                      onClick={() => {
                        setOffset(batchOffset + start + pageSize);
                        setSelected([]);
                      }}
                    >
                      <DeskText>{ui("nextPage")}</DeskText>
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
            tip(assets.length + (" " + ui("filesSaved")));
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
            tip(ui("textSaved"));
            setEdit(undefined);
            void refresh();
          }}
        />
      )}
      {rename && (
        <Modal
          open
          title={ui("renameAttachment")}
          description={ui("renamingPreservesLinksAndReferences")}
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
                tip(ui("nameSaved"));
                setRename(undefined);
              });
            }}
          >
            <label>
              {ui("filename")}
              <input
                name="name"
                className="w-full border p-2"
                required
                defaultValue={rename.name}
              />
            </label>
            <Button disabled={busy}>{ui("saveName")}</Button>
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
  const ui = useMediaText();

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
          <span>{ui("references")}</span>
          {query.data && (
            <small>
              {query.data.length} {ui("locations")}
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
              {ui("retry")}
            </button>
          </p>
        ) : query.isPending ? (
          <p role="status">{ui("loading3")}</p>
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
                        ? ui("publicPage")
                        : ui("pageRevision") + " " + r.slot.split(":")[1]}
                    </Badge>
                  ) : r.slot === "appearance" ? (
                    <Badge variant="secondary">{ui("siteAppearance")}</Badge>
                  ) : (
                    <Badge variant="outline">
                      {r.slot.endsWith(":cover") ? ui("cover") : ui("body")}
                    </Badge>
                  )}
                  {r.kind !== "article" && r.public && (
                    <Badge variant="outline" className="text-primary">
                      {ui("public")}
                    </Badge>
                  )}
                </ReferenceCard>
              </li>
            ))}
          </ul>
        ) : (
          <p>{ui("noVisibleReferences")}</p>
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
  const ui = useMediaText();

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
      tip(ui("textCannotExceed1Mib"), "error");
      return;
    }
    if (
      initial.asset.visibility === "public" &&
      !(await ask(ui("savingReplacesAllPublicReferencesContinue")))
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
          (" " + ui("localChangesArePreservedCopyThemBeforeReopening")),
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
      title={ui("editText")}
      description={ui("utf8TxtMdOnlyVersionChecksPrevent")}
      onClose={async () => {
        if (!busy && (!dirty || (await ask(ui("discardUnsavedText")))))
          onClose();
      }}
    >
      <form className="space-y-3" onSubmit={submit}>
        <label className="block">
          {ui("filename")}
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border p-2"
          />
        </label>
        <label className="block">
          {ui("textContent")}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-72 w-full border p-2 font-mono"
          />
        </label>
        <Button disabled={busy}>{ui("saveText")}</Button>
      </form>
    </Modal>
  );
}

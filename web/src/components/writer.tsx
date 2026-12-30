"use client";
import { useEditorText } from "@/lib/i18n/controls";

import { PostTranslation } from "./post-translation";
import { ManualArticleTranslation } from "./language-settings";
import { useDeskMotion } from "./desk-motion";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { SettingSwitch } from "./ui/setting-switch";
import dynamic from "next/dynamic";
import type { BlockHandle } from "./block-editor";
import { useRouter } from "next/navigation";
import { ArticleSearch } from "./discovery-settings";
import { ask, useTerms } from "./desk-data";
import {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "./ui/sheet";
import { Popover } from "radix-ui";
import { MediaImage } from "@/components/media-image";
import { UploadWindow } from "./real/upload-window";
import { Suspense, useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import type { Article } from "@/lib/api/types";
import { Summary } from "./agent-settings";
import type { EditorHandle } from "./markdown-editor";
import { Markdown } from "./markdown";
import { AssetPicker } from "./real/files";
import { useGuard } from "./providers";

import { allArticles, originOf } from "@/lib/vault";
import { inspectNote } from "@/lib/headings";
import { VaultDialog } from "./note-import";
import { NoteTools } from "./note-tools";
import { NoteImport, createTerm } from "./note-import";
import { SafeLink as Link } from "./providers";
import { Modal } from "./ui/modal";
import {
  blank,
  userProperties,
  draft,
  type Note,
  exportNote,
  publishAssets,
} from "@/lib/notebook";
import { colorFor } from "@/lib/headings";
import {
  ArrowLeft,
  Blocks,
  BookOpen,
  FileCode2,
  PanelRight,
  ListTree,
  History,
  Link2,
  Ellipsis,
  Maximize,
  Folder,
  Tags,
  AlignLeft,
  Heading2,
  Bold,
  Italic,
  List,
  Quote,
  Code,
  ImagePlus,
  Pencil,
  Upload,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
const MarkdownEditor = dynamic(() => import("./markdown-editor"), {
  loading: function Loading() {
    const ui = useEditorText();
    return <p role="status">{ui("loadingSourceEditor")}</p>;
  },
});
const BlockEditor = dynamic(() => import("./block-editor"), {
  ssr: false,
  loading: function Loading() {
    const ui = useEditorText();
    return (
      <p className="text-sm text-muted-foreground py-5">
        {ui("preparingBlockEditor")}
      </p>
    );
  },
});
const root = "/admin/articles";
export function Writer({ id }: { id: string }) {
  const ui = useEditorText();

  const post = useQuery({
    queryKey: ["article", id],
    enabled: id !== "new",
    queryFn: () => api<Article>(root + "/" + id),
  });
  if (id !== "new" && !post.data)
    return post.error ? message(post.error, ui) : ui("loading");
  return <Editor key={id} initial={post.data} />;
}
function Editor({ initial }: { initial?: Article }) {
  const ui = useEditorText();

  const [vaultOpen, vault] = useState(false);
  useEffect(() => {
    function dismiss(e: Event) {
      document
        .querySelectorAll<HTMLDetailsElement>(".note-menu[open]")
        .forEach((m) => {
          if (
            !m.contains(e.target as Node) ||
            (e instanceof KeyboardEvent && e.key === "Escape")
          )
            m.open = false;
        });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  const router = useRouter();
  const client = useQueryClient();
  const [pendingFiles, openUpload] = useState<{
    files: File[];
    cover: boolean;
  }>();
  const blocks = useRef<BlockHandle>(null);
  const [generation, reset] = useState(0);
  const [uploads, uploading] = useState(0);
  const [mode, view] = useState("blocks"),
    [focus, expand] = useState(false);
  const [post, setPost] = useState(initial),
    [value, set] = useState(() => (initial ? draft(initial) : blank)),
    [base, saved] = useState(value),
    [hint, notify] = useState(""),
    [working, wait] = useState(false),
    [picker, pick] = useState(""),
    ref = useRef<EditorHandle>(null),
    guard = useGuard(),
    lock = useRef(false);
  const terms = useTerms();
  const busy = working || uploads > 0;
  const dirty =
    base !== value &&
    (base.body !== value.body ||
      JSON.stringify(base) !== JSON.stringify(value));
  useEffect(() => {
    guard.setDirty(dirty || busy);
    return () => guard.setDirty(false);
  }, [dirty, busy, guard]);
  function change(p: Partial<typeof blank>) {
    set((old) =>
      Object.entries(p).every(([key, v]) => old[key as keyof typeof old] === v)
        ? old
        : { ...old, ...p },
    );
    notify("");
  }
  const save = useCallback(
    async (publish = false, autosave = false) => {
      if (lock.current || uploads) return;
      if (!value.title.trim()) {
        tip(ui("enterAPostTitle"), "error");
        return;
      }
      lock.current = true;
      wait(true);
      try {
        let a = post;
        if (dirty || !a || (a.autosave && !autosave && !publish)) {
          const slug = value.slug || "post-" + Date.now();
          a = await api<Article>(root + (post ? "/" + post.id : ""), {
            method: post ? "PATCH" : "POST",
            body: {
              ...value,
              autosave,
              slug,
              expected_revision: post?.revision || 0,
            },
          });
          try {
            sessionStorage.removeItem("note-recovery-" + (post?.id || "new"));
          } catch {
            console.warn("Browser draft storage unavailable");
          }
          const snapshot = { ...value, slug };
          if (!post)
            window.history.replaceState(null, "", "/admin/posts/" + a.id);
          a.source_locale ??= post?.source_locale;
          client.setQueryData(["article", a.id], a);
          setPost(a);
          saved(snapshot);
          set((old) => (old === value ? snapshot : old));
        }
        if (publish) {
          if (!(await publishAssets(value, ask, ui.label))) {
            notify("已保存");
            return;
          }
          await api(root + "/" + a.id + "/publish", {
            method: "POST",
            body: { expected_revision: a.revision },
          });
          setPost({ ...a, autosave: false, published_revision: a.revision });
        }
        notify(publish ? "已发布" : "已保存");
        if (!autosave)
          tip(publish ? ui("publishedSuccessfully") : ui("draftSaved"));
        void client.invalidateQueries({ queryKey: ["history", a.id] });
      } catch (e) {
        notify("保存失败");
        tip(message(e, ui), "error");
      } finally {
        void client.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === "/admin/dashboard" ||
            String(queryKey[0]).startsWith("/admin/articles?") ||
            queryKey[0] === "files",
        });
        lock.current = false;
        wait(false);
      }
    },
    [post, value, dirty, client, uploads, ui],
  );
  useEffect(() => {
    if (
      !dirty ||
      busy ||
      !value.title.trim() ||
      (hint && hint !== "已保存" && hint !== "已发布")
    )
      return;
    const t = setTimeout(() => void save(false, true), 15_000);
    return () => clearTimeout(t);
  }, [dirty, busy, save, value.title, hint]);
  function addFiles(files: FileList, cover = false) {
    if (!busy && files.length) openUpload({ files: Array.from(files), cover });
  }
  const [tab, choose] = useState("大纲"),
    [side, rail] = useState(true),
    [mobile, sheet] = useState(false),
    [wide, width] = useState(false),
    [size, resize] = useState(282);
  const [cursor, point] = useState({ line: 1, col: 1, selected: false }),
    [adding, importing] = useState(false);
  const posts = useQuery({
    queryKey: ["note-links"],
    queryFn: allArticles,
  });
  const entries = posts.data || [];
  const cache = "note-recovery-" + (post?.id || "new");
  const [recover, recovery] = useState<Note>();
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(
        "note-recovery-" + (initial?.id || "new"),
      );
      if (raw) {
        const v = JSON.parse(raw);
        if (v.revision === (initial?.revision || 0))
          requestAnimationFrame(() => recovery(v.value));
      }
    } catch {
      console.warn("Browser draft storage unavailable");
    }
  }, [initial?.id, initial?.revision]);
  useEffect(() => {
    try {
      if (dirty)
        sessionStorage.setItem(
          cache,
          JSON.stringify({ revision: post?.revision || 0, value }),
        );
      else if (!recover && post?.id !== initial?.id)
        sessionStorage.removeItem(cache);
    } catch {
      console.warn("Browser draft storage unavailable");
    }
  }, [dirty, value, cache, post, initial, recover]);
  const download = async (n: Note, bundle: boolean) => {
    try {
      await exportNote(n, terms.data || [], bundle);
    } catch (e) {
      tip(message(e, ui), "error");
    }
  };
  function jump(offset: number) {
    if (mode === "blocks") {
      sheet(false);
      requestAnimationFrame(() => blocks.current?.jump(offset));
      return;
    }
    if (mode === "preview") {
      const target = inspectNote(value.body).outline.find(
        (h) => h.from === offset,
      );
      if (target) {
        document.getElementById(target.id)?.scrollIntoView({ block: "center" });
        sheet(false);
        return;
      }
      view("edit");
    }
    sheet(false);
    requestAnimationFrame(() => ref.current?.jump(offset));
  }
  const tools = (
    <>
      <div className="tools-tabs">
        {(
          [
            ["大纲", ListTree],
            ["历史版本", History],
            ["资源链接", Link2],
          ] as const
        ).map(([title, Icon]) => (
          <button
            key={title}
            title={ui.label(title)}
            aria-pressed={tab === title}
            onClick={() => choose(title)}
          >
            <Icon size={17} />
            {ui.label(title)}
          </button>
        ))}
      </div>
      <NoteTools
        revision={post?.revision}
        publishedRevision={post?.published_revision}
        tab={tab}
        id={post?.id}
        note={value}
        line={cursor.line}
        posts={entries}
        jump={jump}
        replace={(r, url) => {
          reset((n) => n + 1);
          change({
            body: value.body.slice(0, r.from) + url + value.body.slice(r.to),
          });
          sheet(false);
        }}
        restore={(n) => {
          reset((n) => n + 1);
          change(n);
          sheet(false);
        }}
        download={download}
      />
    </>
  );
  const toolbar = (
    <>
      {(
        [
          [ui("title"), Heading2, "## ", ""],
          [ui("bold"), Bold, "**", "**"],
          [ui("italic"), Italic, "*", "*"],
          [ui("link2"), Link2, "[", "](https://)"],
          [ui("list"), List, "- ", ""],
          [ui("quote"), Quote, "> ", ""],
          [ui("code"), Code, "```\n", "\n```"],
        ] as const
      ).map(([label, Icon, before, after]) => (
        <button
          key={label}
          title={label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => ref.current?.insert(before, after)}
        >
          <Icon size={16} />
        </button>
      ))}
      <button title={ui("insertMedia")} onClick={() => pick("file")}>
        <ImagePlus size={17} />
      </button>
    </>
  );
  return (
    <div
      className={
        "writer notebook " +
        (focus ? "focus-mode " : "") +
        (wide ? "expanded" : "")
      }
    >
      <header className="note-top">
        <Link href="/admin/posts" title={ui("allPosts")}>
          <ArrowLeft size={17} />
        </Link>
        <span className="note-name">{value.title || ui("newPost")}</span>
        <small role="status" aria-label={ui("saveStatus")}>
          {busy
            ? ui("processing")
            : dirty && !hint
              ? ui("unsaved")
              : post?.autosave && (!hint || hint === "已保存")
                ? ui("savedAutomatically")
                : ui.label(hint || "已保存")}
        </small>
        {hint && hint !== "已保存" && hint !== "已发布" && (
          <button onClick={() => save()}>{ui("retry")}</button>
        )}
        <button
          onClick={() => expand(!focus)}
          title={focus ? ui("exitFocusMode") : ui("focusMode")}
        >
          <Maximize size={16} />
        </button>
        <details className="note-menu">
          <summary title={ui("importAndExport")}>
            <Ellipsis size={18} />
          </summary>
          <div
            onClick={(e) =>
              e.currentTarget.closest("details")?.removeAttribute("open")
            }
          >
            <button
              disabled={dirty || busy}
              title={dirty ? ui("saveTheCurrentDraftFirst") : undefined}
              onClick={() => importing(true)}
            >
              {ui("importObsidianNote")}
            </button>
            <button onClick={() => download(value, false)}>
              {ui("exportMarkdown")}
            </button>
            <button onClick={() => download(value, true)}>
              {ui("exportZipWithAttachments")}
            </button>
            <button
              disabled={dirty || busy || posts.isPending}
              onClick={() => vault(true)}
            >
              {ui("obsidianVault")}
            </button>
            <button onClick={() => width(!wide)}>
              {wide ? ui("standardWidth") : ui("wideEditor")}
            </button>
          </div>
        </details>
        <button disabled={busy} onClick={() => save()}>
          <DeskText>{ui("saveDraft")}</DeskText>
        </button>
        <button className="solid" disabled={busy} onClick={() => save(true)}>
          <DeskText>{ui("publishArticle")}</DeskText>
        </button>
        <button
          title={ui("toggleRightSidebar")}
          onClick={() =>
            matchMedia("(max-width:1000px)").matches ? sheet(true) : rail(!side)
          }
        >
          <PanelRight size={17} />
        </button>
      </header>
      <div className="note-work">
        <div className="paper-scroll">
          <div className="paper">
            {recover && (
              <div className="bar">
                {ui("unsavedLocalDraftFound")}
                <button
                  onClick={() => {
                    reset((n) => n + 1);
                    change(recover);
                    recovery(undefined);
                  }}
                >
                  {ui("restore")}
                </button>
                <button
                  onClick={() => {
                    sessionStorage.removeItem(cache);
                    recovery(undefined);
                  }}
                >
                  {ui("ignore")}
                </button>
              </div>
            )}
            {post && originOf(post)?.path && (
              <p className="text-sm text-muted-foreground break-all">
                {originOf(post)?.path}
              </p>
            )}
            <div
              className={"drop-cover" + (value.cover ? " has-cover" : "")}
              tabIndex={0}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files, true);
              }}
              onPaste={(e) => {
                if (e.clipboardData.files.length) e.preventDefault();
                addFiles(e.clipboardData.files, true);
              }}
            >
              {value.cover ? (
                <a
                  href={"/api/v1/admin/files/" + value.cover + "/bytes"}
                  target="_blank"
                  rel="noopener"
                  aria-label={ui("viewCover")}
                  className="block cursor-zoom-in"
                >
                  <MediaImage
                    className="cover-preview"
                    loading="eager"
                    src={"/api/v1/admin/files/" + value.cover + "/bytes"}
                    width={1050}
                    height={270}
                    alt={ui("postCover")}
                    style={{ objectPosition: value.cover_position || "center" }}
                  />
                </a>
              ) : (
                <small className="cover-tip">
                  {ui("dropOrPasteAnImageHere")}
                </small>
              )}
              <Popover.Root>
                <Popover.Trigger className="cover-trigger" disabled={busy}>
                  {value.cover ? <Pencil size={15} /> : <ImagePlus size={16} />}
                  <DeskText>
                    {value.cover ? ui("editCover") : ui("addCover")}
                  </DeskText>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    className="cover-panel"
                    align={value.cover ? "end" : "start"}
                    sideOffset={7}
                    collisionPadding={12}
                    aria-label={ui("coverSettings")}
                  >
                    <Popover.Close onClick={() => pick("cover")}>
                      <ImagePlus size={16} />
                      {ui("chooseFromMediaLibrary")}
                    </Popover.Close>
                    <Popover.Close
                      onClick={() => openUpload({ files: [], cover: true })}
                    >
                      <Upload size={16} />
                      {ui("uploadImage")}
                    </Popover.Close>
                    {value.cover && (
                      <>
                        <div role="group" aria-label={ui("coverCropPosition")}>
                          <span>{ui("cropPosition")}</span>
                          <div>
                            {[
                              ["top", ui("top")],
                              ["", ui("center")],
                              ["bottom", ui("bottom")],
                            ].map(([pos, name]) => (
                              <button
                                key={pos}
                                aria-pressed={
                                  (value.cover_position || "") === pos
                                }
                                onClick={() => change({ cover_position: pos })}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        </div>
                        <Popover.Close
                          className="text-destructive"
                          onClick={() =>
                            change({ cover: "", cover_position: "" })
                          }
                        >
                          <Trash2 size={16} />
                          {ui("removeCover")}
                        </Popover.Close>
                      </>
                    )}
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            </div>
            <textarea
              rows={1}
              className="note-title"
              aria-label={ui("postTitle")}
              placeholder={ui("postTitle")}
              maxLength={200}
              value={value.title}
              onChange={(e) =>
                change({ title: e.target.value.replace(/[\r\n]+/g, " ") })
              }
            />
            <PropertySheet initial={post} value={value} change={change} />
            <div className="note-format">
              <div
                className="mode-switch"
                role="group"
                aria-label={ui("editingMode")}
              >
                {(
                  [
                    ["blocks", ui("blockEditor"), Blocks],
                    ["edit", ui("markdownSource"), FileCode2],
                    ["preview", ui("readingMode"), BookOpen],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    disabled={uploads > 0}
                    key={key}
                    aria-label={label}
                    aria-pressed={mode === key}
                    onClick={() => view(key)}
                  >
                    <Icon size={15} />
                    <DeskText>
                      {key === "edit"
                        ? ui("source2")
                        : key === "preview"
                          ? ui("read")
                          : ui("blockEditor")}
                    </DeskText>
                  </button>
                ))}
              </div>
              {mode === "blocks" && (
                <button
                  className="insert-asset"
                  onClick={() => pick("file")}
                  title={ui("insertMedia")}
                >
                  <ImagePlus size={16} />
                  <DeskText>{ui("media")}</DeskText>
                </button>
              )}
              {mode === "edit" && (
                <div className="source-toolbar">{toolbar}</div>
              )}
            </div>
            {mode === "blocks" && (
              <BlockEditor
                key={generation}
                initial={value.body}
                editorRef={blocks}
                onFiles={addFiles}
                onUpload={(delta) => uploading((n) => n + delta)}
                onChange={(body) => change({ body })}
                onSave={() => save()}
              />
            )}
            {mode !== "blocks" && (
              <div
                className={"note-columns " + mode}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (e.dataTransfer.files.length) {
                    e.preventDefault();
                    addFiles(e.dataTransfer.files);
                  }
                }}
                onPasteCapture={(e) => {
                  if (e.clipboardData.files.length) {
                    e.preventDefault();
                    addFiles(e.clipboardData.files);
                  }
                }}
              >
                <div hidden={mode === "preview"}>
                  {cursor.selected && (
                    <div className="selection-bar">{toolbar}</div>
                  )}
                  <MarkdownEditor
                    value={value.body}
                    editorRef={ref}
                    onChange={(body) => change({ body })}
                    onSave={() => save()}
                    onCursor={(line, col, selected) =>
                      point({ line, col, selected })
                    }
                  />
                </div>
                {mode === "preview" && (
                  <Markdown
                    source={value.body || ui("noContentYet")}
                    posts={entries}
                  />
                )}
              </div>
            )}
          </div>
        </div>
        {side && !focus && (
          <aside className="note-tools" style={{ width: size }}>
            <button
              className="resize-tools"
              aria-label={ui("resizeSidebar")}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  resize(
                    Math.max(240, Math.min(480, window.innerWidth - e.clientX)),
                  );
              }}
              onKeyDown={(e) => {
                if (e.key.startsWith("Arrow"))
                  resize(
                    Math.max(
                      240,
                      Math.min(480, size + (e.key === "ArrowLeft" ? 15 : -15)),
                    ),
                  );
              }}
            />
            {tools}
          </aside>
        )}
      </div>
      <footer className="note-status">
        Markdown {value.body.length} {ui("charactersAbout")}{" "}
        {Math.max(1, Math.ceil(value.body.length / 450))} {ui("minutes")}{" "}
        <span>
          {mode === "edit" ? (
            <>
              {ui("page")} {cursor.line} {ui("lineColumn")} {cursor.col}{" "}
              {ui("column")}
            </>
          ) : mode === "blocks" ? (
            ui("typeToInsertContentOrSelectTextTo")
          ) : (
            ui("readingMode")
          )}
        </span>
      </footer>
      {mobile && (
        <Sheet open onOpenChange={sheet}>
          <SheetContent className="p-4 pt-14 overflow-y-auto">
            <SheetTitle className="sr-only">{ui("postTools")}</SheetTitle>
            <SheetDescription className="sr-only">
              {ui("viewOutlineRevisionsAndResources")}
            </SheetDescription>
            {tools}
          </SheetContent>
        </Sheet>
      )}
      {vaultOpen && <VaultDialog close={() => vault(false)} />}
      {adding && (
        <NoteImport
          posts={entries}
          terms={terms.data || []}
          close={() => importing(false)}
          apply={async (n) => {
            const a = await api<Article>(root, {
              method: "POST",
              body: { ...n, expected_revision: 0 },
            });
            client.setQueryData(["article", a.id], a);
            void client.invalidateQueries({ queryKey: ["/blog/terms"] });
            void client.invalidateQueries({ queryKey: ["note-links"] });
            importing(false);
            router.push("/admin/posts/" + a.id);
          }}
        />
      )}

      {pendingFiles && (
        <UploadWindow
          initial={pendingFiles.files}
          single={pendingFiles.cover}
          kind={pendingFiles.cover ? "image" : "file"}
          onBusy={(b) => uploading(b ? 1 : 0)}
          onClose={() => openUpload(undefined)}
          onSaved={(assets, files) => {
            if (pendingFiles.cover) change({ cover: assets[0].id });
            else if (mode === "blocks")
              blocks.current?.insertMany(assets, files);
            else
              ref.current?.insert(
                assets
                  .map(
                    (a) =>
                      (a.kind === "image" ? "!" : "") +
                      "[" +
                      a.name.replace(/[[\]]/g, "") +
                      "](asset:" +
                      a.id +
                      ")",
                  )
                  .join("\n\n"),
              );
          }}
        />
      )}
      {picker && (
        <AssetPicker
          publicImage={picker === "cover"}
          onClose={() => pick("")}
          onPick={(a) => {
            if (picker === "cover") change({ cover: a.id });
            else if (mode === "blocks") blocks.current?.insert(a);
            else
              ref.current?.insert(
                (a.kind === "image" ? "!" : "") +
                  "[" +
                  a.name +
                  "](asset:" +
                  a.id +
                  ")",
              );
            pick("");
          }}
        />
      )}
    </div>
  );
}

export function ArticleProperties({
  article,
  close,
}: {
  article: Article;
  close: () => void;
}) {
  const ui = useEditorText();
  const client = useQueryClient();
  const guard = useGuard();
  const [changes, set] = useState<Partial<Note>>({});
  const [busy, wait] = useState(false);
  const post = useQuery({
    queryKey: ["article", article.id],
    queryFn: () => api<Article>(root + "/" + article.id),
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    guard.setDirty(dirty || busy, "post-properties");
    return () => guard.setDirty(false, "post-properties");
  }, [guard, dirty, busy]);
  const initial = post.data;
  if (!initial || post.isError || (!dirty && post.isFetching))
    return (
      <Sheet open onOpenChange={close}>
        <SheetContent className="p-6">
          <SheetTitle>{ui("postProperties")}</SheetTitle>
          <SheetDescription>
            {post.error ? message(post.error, ui) : ui("loading")}
          </SheetDescription>
        </SheetContent>
      </Sheet>
    );
  const value = { ...draft(initial), ...changes };
  async function save() {
    if (!initial || busy) return;
    wait(true);
    try {
      const saved = await api<Article>(root + "/" + article.id, {
        method: "PATCH",
        body: {
          ...value,
          autosave: false,
          expected_revision: initial.revision,
        },
      });
      saved.source_locale ??= initial.source_locale;
      client.setQueryData(["article", article.id], saved);
      void client.invalidateQueries({
        predicate: ({ queryKey }) =>
          String(queryKey[0]).startsWith("/admin/articles?") ||
          queryKey[0] === "/admin/dashboard" ||
          (queryKey[0] === "history" && queryKey[1] === article.id),
      });
      tip(ui("draftSaved"));
      close();
    } catch (error) {
      tip(message(error, ui), "error");
    } finally {
      wait(false);
    }
  }
  return (
    <PropertySheet
      initial={initial}
      value={value}
      change={(update) => set((old) => ({ ...old, ...update }))}
      dirty={dirty}
      close={close}
      save={save}
      busy={busy}
    />
  );
}

function PropertySheet({
  initial,
  value,
  change,
  close,
  dirty,
  busy,
  save,
}: {
  initial?: Article;
  value: Note;
  change: (update: Partial<Note>) => void;
  close?: () => void;
  dirty?: boolean;
  busy?: boolean;
  save?: () => void;
}) {
  const ui = useEditorText();
  const motion = useDeskMotion();
  const terms = useTerms();
  const [open, setOpen] = useState(false);
  const [manualDirty, setManualDirty] = useState(false);
  const source = useQuery({
    queryKey: ["article", initial?.id],
    queryFn: () => api<Article>(root + "/" + initial?.id),
    enabled: open && !!initial?.published_revision && !initial.source_locale,
  });
  const article = initial?.source_locale ? initial : (source.data ?? initial);
  const guard = useGuard();
  useEffect(() => {
    guard.setDirty(manualDirty, "manual-translation");
    return () => guard.setDirty(false, "manual-translation");
  }, [guard, manualDirty]);
  const [filter, search] = useState(""),
    [meta, editMeta] = useState(false),
    [custom, properties] = useState("");
  const toggleTag = (tag: string) =>
    change({
      tags: value.tags.includes(tag)
        ? value.tags.filter((t) => t !== tag)
        : [...value.tags, tag],
    });
  return (
    <>
      <Sheet
        open={close ? true : open}
        onOpenChange={async (next) => {
          if (
            !next &&
            (busy ||
              ((manualDirty || (close && dirty)) &&
                !(await ask(ui("discardUnsavedChanges")))))
          )
            return;
          if (!next) setManualDirty(false);
          if (close) close();
          else setOpen(next);
        }}
      >
        {!close && (
          <SheetTrigger className="property-switch">
            <SlidersHorizontal size={15} />
            <DeskText>{ui("postProperties")}</DeskText>
          </SheetTrigger>
        )}
        <SheetContent {...motion} className="preferences article-settings">
          <header>
            <SheetTitle>{ui("postProperties")}</SheetTitle>
            <SheetDescription>
              {ui("changesAreSavedToThisDraftAndBecome")}
            </SheetDescription>
          </header>
          <div className="sheet-scroll">
            <div className="property-lines">
              {close && <b>{value.title}</b>}
              {article && (
                <Suspense fallback={null}>
                  <div className="grid gap-2 min-w-0">
                    <PostTranslation
                      posts={[article]}
                      detail
                      disabled={busy || manualDirty}
                    />
                    {Boolean(article.published_revision) &&
                      article.source_locale && (
                        <ManualArticleTranslation
                          article={article}
                          dirty={manualDirty}
                          mark={setManualDirty}
                        />
                      )}
                  </div>
                </Suspense>
              )}
              <label>
                <span>
                  <Folder size={15} />
                  <DeskText>{ui("categories")}</DeskText>
                </span>
                <select
                  aria-label={ui("categories")}
                  value={value.category}
                  onChange={(e) => change({ category: e.target.value })}
                >
                  <option value="">{ui("uncategorized")}</option>
                  {terms.data
                    ?.filter((t) => t.kind === "categories")
                    .map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
              <div className="tag-property">
                <span>
                  <Tags size={15} />
                  <DeskText>{ui("tags")}</DeskText>
                </span>
                <div>
                  {value.tags.map((key) => {
                    const t = terms.data?.find(
                      (t) => t.kind === "tags" && t.slug === key,
                    );
                    return (
                      <button
                        key={key}
                        className="note-tag"
                        style={{ color: colorFor(key, t?.color) }}
                        onClick={() => toggleTag(key)}
                      >
                        {t?.name || key} ×
                      </button>
                    );
                  })}
                  <details className="note-menu">
                    <summary>{ui("addTag")}</summary>
                    <div>
                      <input
                        placeholder={ui("findOrCreateATag")}
                        maxLength={40}
                        value={filter}
                        onChange={(e) => search(e.target.value)}
                      />
                      {terms.data
                        ?.filter(
                          (t) =>
                            t.kind === "tags" &&
                            t.name.toLowerCase().includes(filter.toLowerCase()),
                        )
                        .map((t) => (
                          <button
                            key={t.slug}
                            aria-pressed={value.tags.includes(t.slug)}
                            onClick={() => toggleTag(t.slug)}
                          >
                            {value.tags.includes(t.slug) ? "✓ " : ""}
                            {t.name}
                          </button>
                        ))}
                      {filter.trim() &&
                        !terms.data?.some(
                          (t) => t.kind === "tags" && t.name === filter.trim(),
                        ) && (
                          <button
                            onClick={async () => {
                              try {
                                const key = await createTerm(
                                  "tags",
                                  filter.trim(),
                                );
                                await terms.refetch();
                                toggleTag(key);
                                search("");
                              } catch (e) {
                                tip(message(e, ui), "error");
                              }
                            }}
                          >
                            {ui("create2")}
                            {filter}」
                          </button>
                        )}
                    </div>
                  </details>
                </div>
              </div>
              <label>
                <span>
                  <AlignLeft size={15} />
                  <DeskText>{ui("summary")}</DeskText>
                </span>
                <textarea
                  placeholder={ui("writeAShortIntroduction")}
                  rows={2}
                  maxLength={500}
                  value={value.summary}
                  onChange={(e) => change({ summary: e.target.value })}
                />
                <small>{value.summary.length}/500</small>
              </label>
              <Suspense fallback={null}>
                <Summary
                  locale={initial?.source_locale}
                  title={value.title}
                  body={value.body}
                  current={value.summary}
                  apply={(summary) => change({ summary })}
                />
                <ArticleSearch value={value} change={change} />
              </Suspense>
              <div className="extras">
                <label>
                  <DeskText>{ui("permalink2")}</DeskText>
                  <input
                    value={value.slug}
                    placeholder={ui("generate")}
                    onChange={(e) => change({ slug: e.target.value })}
                  />
                </label>
                <label>
                  <DeskText>{ui("featuredPosition")}</DeskText>
                  <select
                    value={value.featured}
                    onChange={(e) => change({ featured: +e.target.value })}
                  >
                    {[
                      ui("notFeatured2"),
                      ui("first"),
                      ui("second"),
                      ui("third"),
                    ].map((t, i) => (
                      <option key={i} value={i}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <DeskText>{ui("disableComments")}</DeskText>
                  <SettingSwitch
                    checked={value.closed}
                    onCheckedChange={(on) => change({ closed: on })}
                  />
                </label>
                <button
                  onClick={() => {
                    properties(
                      JSON.stringify(userProperties(value.properties), null, 2),
                    );
                    editMeta(true);
                  }}
                >
                  <DeskText>{ui("editCustomProperties")}</DeskText>
                </button>
              </div>
            </div>
          </div>
          <footer>
            {close ? (
              <button
                className="solid"
                disabled={busy || manualDirty}
                onClick={dirty ? save : close}
              >
                {dirty ? ui("saveDraft") : ui("done")}
              </button>
            ) : (
              <SheetClose className="solid">{ui("done")}</SheetClose>
            )}
          </footer>
        </SheetContent>
      </Sheet>
      <Modal
        title={ui("customProperties")}
        open={meta}
        description={ui("jsonObjectSavedInRevisionsAndExportedYaml")}
        onClose={() => editMeta(false)}
      >
        <textarea
          className="border rounded-lg p-3 font-mono"
          rows={10}
          value={custom}
          onChange={(e) => properties(e.target.value)}
        />
        <button
          className="solid"
          onClick={() => {
            try {
              const obj = JSON.parse(custom);
              if (!obj || Array.isArray(obj) || typeof obj !== "object")
                throw Error();
              change({
                properties: JSON.stringify({
                  ...obj,
                  __kcVault: JSON.parse(value.properties || "{}").__kcVault,
                }),
              });
              editMeta(false);
            } catch {
              tip(ui("enterAValidJsonObject"), "error");
            }
          }}
        >
          <DeskText>{ui("applyProperties")}</DeskText>
        </button>
      </Modal>
    </>
  );
}

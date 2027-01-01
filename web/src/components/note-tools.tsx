"use client";
import { useEditorText } from "@/lib/i18n/controls";

import { tip } from "@/components/ui/tips";
import { useState, useEffect, useMemo } from "react";
import { diffLines } from "diff";
import {
  ChevronRight,
  ChevronDown,
  Search,
  Link2,
  FileImage,
} from "lucide-react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import { inspectNote, resourceLink, type Reference } from "@/lib/headings";
import { draft, internal, userProperties, type Note } from "@/lib/notebook";
import type { Article, Asset } from "@/lib/api/types";
import { useData } from "@/lib/api/desk";
import { ask } from "./desk-data";
import { Markdown } from "./markdown";
import { ReferenceCard } from "./reference-card";
import { StateBadge } from "./overview";
import { SafeLink } from "./providers";
import { useDeskMotion } from "./desk-motion";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "./ui/sheet";
import { AssetPicker } from "@/features/media/asset-picker";
import { fileBytes } from "@/features/media/file-preview";
import { imageBytes, MediaImage } from "@/components/media-image";
import { defaultUrlTransform } from "react-markdown";
function Resource({
  r,
  posts,
  jump,
  replace,
}: {
  r: Reference;
  posts: Article[];
  jump: (offset: number) => void;
  replace: (r: Reference, v: string) => void;
}) {
  const ui = useEditorText();

  const motion = useDeskMotion();
  const [editing, edit] = useState(false),
    [picking, choose] = useState(false),
    [label, rename] = useState(r.label),
    [url, set] = useState(r.url);
  const asset = r.url.startsWith("asset:"),
    file = useData<Asset>(
      "/admin/files/" + encodeURIComponent(r.url.slice(6)),
      asset,
    );
  const dest = internal(r, posts) || r.url;
  const target = posts.find((p) => "/posts/" + p.slug === dest.split("#")[0]);
  const missing =
    file.error ||
    (!asset &&
      !/^(https?:|mailto:|#)/.test(dest) &&
      !posts.some((p) => "/posts/" + p.slug === dest.split("#")[0]));
  return (
    <div className="resource">
      <button onClick={() => edit(true)}>
        {asset ? <FileImage size={15} /> : <Link2 size={15} />}
        {file.data?.name || r.label || r.url}
      </button>
      <small>
        {missing ? ui("unresolved") + " " : ""}
        {asset
          ? file.data?.visibility === "private"
            ? ui("privateAttachment")
            : ui("mediaAttachment")
          : dest}
      </small>
      <Sheet open={editing} onOpenChange={edit}>
        <SheetContent {...motion} className="writer-sheet resource-sheet">
          <SheetTitle>
            {asset ? ui("mediaAttachment") : ui("editLink2")}
          </SheetTitle>
          <SheetDescription>
            {file.data?.name || r.label || r.url}
          </SheetDescription>
          <div className="sheet-scroll">
            {file.data?.kind === "image" && (
              <MediaImage
                width={620}
                height={360}
                src={imageBytes(file.data)}
                alt={file.data.name}
                className="rounded-xl object-contain max-h-[36vh]"
              />
            )}
            <div className="sheet-actions">
              <button
                onClick={() => {
                  edit(false);
                  jump(r.from);
                }}
              >
                {ui("locateSource")}
              </button>
              <button
                disabled={asset && !file.data}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      asset && file.data
                        ? resourceLink(
                            {
                              ...r,
                              label: r.label || file.data.name,
                              image: file.data.kind === "image",
                            },
                            r.url,
                          )
                        : dest,
                    );
                    tip(ui("copied"));
                  } catch {
                    tip(ui("copyFailed"), "error");
                  }
                }}
              >
                {ui("copy2")}
              </button>
              {target && (
                <SafeLink href={"/admin/posts/" + target.id}>
                  {ui("openNote")}
                </SafeLink>
              )}
              {asset && file.data && (
                <a href={fileBytes(file.data.id)} download={file.data.name}>
                  {ui("downloadAttachment")}
                </a>
              )}
              {!target && /^https?:/.test(dest) && (
                <a href={dest} target="_blank" rel="noreferrer">
                  {ui("openLink")}
                </a>
              )}
            </div>
            {editing && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = url.trim();
                  if (
                    !value ||
                    (!/^asset:[\w-]+$/.test(value) &&
                      !defaultUrlTransform(value))
                  ) {
                    tip(ui("enterAValidLink"), "error");
                    return;
                  }
                  replace(r, resourceLink({ ...r, label }, value));
                  edit(false);
                }}
              >
                <label>
                  {ui("displayText")}
                  <input
                    value={label}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <label>
                  {ui("destination2")}
                  <input
                    aria-label={ui("destination2")}
                    required
                    value={url}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
                <div className="sheet-actions">
                  <button type="button" onClick={() => choose(true)}>
                    {ui("replaceFromMediaLibrary")}
                  </button>
                  <button className="primary-action">
                    {ui("applyChanges")}
                  </button>
                </div>
              </form>
            )}
          </div>
          {picking && (
            <AssetPicker
              onClose={() => choose(false)}
              onPick={(a) => {
                set("asset:" + a.id);
                rename(a.name);
                choose(false);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
export function NoteTools({
  tab,
  revision,
  publishedRevision,
  note,
  id,
  posts,
  line,
  jump,
  replace,
  restore,
  download,
}: {
  tab: string;
  revision?: number;
  publishedRevision?: number;
  note: Note;
  id?: string;
  posts: Article[];
  line: number;
  jump: (offset: number) => void;
  replace: (r: Reference, v: string) => void;
  restore: (n: Note) => void;
  download: (n: Note, bundle: boolean) => void;
}) {
  const ui = useEditorText();

  const motion = useDeskMotion();
  const [q, search] = useState(""),
    [folded, fold] = useState<number[]>([]),
    [version, pick] = useState<Article>(),
    [diff, compare] = useState(true),
    [baseline, against] = useState("previous"),
    [current, track] = useState(0);
  const { outline, refs } = useMemo(() => inspectNote(note.body), [note.body]);
  useEffect(() => {
    const host = document.querySelector(".paper-scroll");
    const update = () => {
      const y = (host?.getBoundingClientRect().top || 0) + 80;
      const hs = [
        ...document.querySelectorAll<HTMLElement>(
          ".paper-scroll :is(.reading,.bn-editor) :is(h1,h2,h3,h4,h5,h6)",
        ),
      ];
      const h = hs.filter((el) => el.getBoundingClientRect().top <= y).at(-1);
      if (!h) track(0);
      else
        track(
          outline.find(
            (o) =>
              o.id === h.id ||
              o.text === h.textContent?.replace(/^#+\s*/, "").trim(),
          )?.line || 0,
        );
    };
    host?.addEventListener("scroll", update);
    return () => host?.removeEventListener("scroll", update);
  }, [outline]);
  const versions = useInfiniteQuery({
    queryKey: ["history", id],
    enabled: tab === "历史版本" && !!id,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<Article[]>(
        "/admin/articles/" + id + "/revisions?limit=25&offset=" + pageParam,
      ),
    getNextPageParam: (last, pages) =>
      last.length === 25 ? pages.length * 25 : undefined,
  });
  const [checked, select] = useState<number[]>([]);
  const deletion = useMutation({
    onError: (error) => tip(message(error, ui), "error"),
    mutationFn: (numbers: number[]) =>
      api(
        "/admin/articles/" +
          id +
          "/revisions" +
          (numbers.length === 1 ? "/" + numbers[0] : ""),
        {
          method: "DELETE",
          body: numbers.length === 1 ? undefined : { revisions: numbers },
        },
      ),
    onSuccess: (_, numbers) => {
      pick((item) =>
        item && numbers.includes(item.revision) ? undefined : item,
      );
      select((items) => items.filter((n) => !numbers.includes(n)));
    },
    onSettled: () => versions.refetch(),
  });
  const focus = outline.filter((h) => h.line <= (current || line)).at(-1);
  const history = versions.data?.pages.flat() || [];
  const canDelete = (n: number) => n !== revision && n !== publishedRevision;
  const eligible = history.map((v) => v.revision).filter(canDelete);
  const selected = eligible.filter((n) => checked.includes(n));
  const previous = history.find(
    (v) => version && v.revision < version.revision,
  );
  const other = history.find((v) => String(v.revision) === baseline);
  const before = baseline === "current" ? version : other || previous;
  if (tab === "历史版本")
    return (
      <>
        {!id && ui("saveToViewHistory")}
        {versions.error && message(versions.error, ui)}
        {!!eligible.length && (
          <div className="history-actions">
            <label>
              <input
                type="checkbox"
                checked={selected.length === Math.min(eligible.length, 500)}
                disabled={deletion.isPending}
                onChange={(e) =>
                  select(e.target.checked ? eligible.slice(0, 500) : [])
                }
              />
              {eligible.length > 500
                ? ui("selectFirst500")
                : ui("selectAllLoaded")}
            </label>
            <button
              disabled={!selected.length || deletion.isPending}
              onClick={async () => {
                if (
                  await ask(
                    ui("permanentlyDeleteTheSelected") +
                      " " +
                      selected.length +
                      (" " + ui("revisionsThisCannotBeUndone")),
                  )
                )
                  deletion.mutate(selected);
              }}
            >
              {ui("bulkDelete")}
              {selected.length ? " (" + selected.length + ")" : ""}
            </button>
          </div>
        )}
        {history.map((v) => (
          <div className="history-row" key={v.revision}>
            <input
              type="checkbox"
              aria-label={ui("selectRevision") + " " + v.revision}
              checked={selected.includes(v.revision)}
              disabled={
                !canDelete(v.revision) ||
                deletion.isPending ||
                (selected.length >= 500 && !selected.includes(v.revision))
              }
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, v.revision]
                    : selected.filter((n) => n !== v.revision),
                )
              }
            />

            <button
              className="version"
              disabled={deletion.isPending}
              onClick={() => {
                deletion.reset();
                pick(v);
                if (history.at(-1) === v && versions.hasNextPage)
                  void versions.fetchNextPage();
                compare(true);
                against("previous");
              }}
            >
              <b>
                {v.autosave
                  ? ui("autosave")
                  : ui("revision2") + " " + v.revision}
              </b>
              {v.revision === revision ? " " + ui("current") : ""}
              {v.revision === publishedRevision
                ? " " + ui("published2")
                : ""} · {ui("characterCount", { count: v.body.length })}
              <small>{v.title}</small>
            </button>
          </div>
        ))}
        {versions.hasNextPage && (
          <button onClick={() => versions.fetchNextPage()}>
            {ui("olderVersion")}
          </button>
        )}
        <Sheet
          open={!!version}
          onOpenChange={(open) => {
            if (!open) pick(undefined);
          }}
        >
          <SheetContent {...motion} className="writer-sheet version-sheet">
            <SheetTitle>
              {version?.autosave
                ? ui("autosave")
                : ui("revision2") + " " + version?.revision}
            </SheetTitle>
            <SheetDescription>
              {ui("restoringADraftLeavesThePublishedVersionUnchanged")}
            </SheetDescription>
            {version && (
              <>
                <div className="sheet-actions">
                  <button aria-pressed={diff} onClick={() => compare(true)}>
                    {ui("changes2")}
                  </button>
                  <button aria-pressed={!diff} onClick={() => compare(false)}>
                    {ui("fullView")}
                  </button>
                  {diff && (
                    <>
                      {versions.hasNextPage && (
                        <button
                          disabled={versions.isFetchingNextPage}
                          onClick={() => versions.fetchNextPage()}
                        >
                          {ui("loadOlderRevisions")}
                        </button>
                      )}
                      <select
                        aria-label={ui("compareVersions")}
                        value={baseline}
                        onChange={(e) => against(e.target.value)}
                      >
                        <option value="previous">
                          {previous
                            ? ui("previousSelected")
                            : ui("initialSelected")}
                        </option>
                        <option value="current">{ui("selectedEditing")}</option>
                        {history
                          .filter((v) => v.revision !== version.revision)
                          .map((v) => (
                            <option key={v.revision} value={v.revision}>
                              {ui("revision2")} {v.revision} {ui("selected")}
                            </option>
                          ))}
                      </select>
                    </>
                  )}
                </div>
                <div key={String(diff) + baseline} className="sheet-scroll">
                  {diff ? (
                    <Changes
                      before={before && draft(before)}
                      after={baseline === "current" ? note : draft(version)}
                    />
                  ) : (
                    <>
                      {version.cover && (
                        <MediaImage
                          alt={ui("postCover")}
                          width={900}
                          height={270}
                          src={fileBytes(version.cover)}
                          className="rounded-xl max-h-64 object-contain"
                        />
                      )}
                      <h2 className="text-2xl font-bold my-5">
                        {version.title}
                      </h2>
                      <p className="text-muted-foreground">
                        {[version.category, ...(version.tags || [])]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p className="my-3">{version.summary}</p>
                      <Markdown source={version.body} posts={posts} />
                    </>
                  )}
                </div>
                <div className="sheet-actions">
                  {canDelete(version.revision) && (
                    <button
                      className="text-destructive"
                      disabled={deletion.isPending}
                      onClick={async () => {
                        if (
                          await ask(
                            ui("deleteRevision2") +
                              " " +
                              version.revision +
                              ui("thisCannotBeUndone"),
                          )
                        )
                          deletion.mutate([version.revision]);
                      }}
                    >
                      {ui("deleteRevision")}
                    </button>
                  )}
                  <button onClick={() => download(draft(version), false)}>
                    {ui("exportMd")}
                  </button>
                  <button onClick={() => download(draft(version), true)}>
                    {ui("exportZip")}
                  </button>
                  <button
                    className="primary-action"
                    onClick={async () => {
                      if (await ask(ui("restoreThisVersionAsANewDraft"))) {
                        restore(draft(version));
                        pick(undefined);
                      }
                    }}
                  >
                    {ui("restoreAsDraft")}
                  </button>
                </div>
              </>
            )}
          </SheetContent>
        </Sheet>
      </>
    );
  const backlinks =
    tab === "资源链接" && note.slug
      ? posts.filter(
          (p) =>
            p.id !== id &&
            inspectNote(p.body).refs.some(
              (r) =>
                (internal(r, posts) || r.url).split("#")[0] ===
                "/posts/" + note.slug,
            ),
        )
      : [];
  if (tab === "资源链接")
    return (
      <>
        <section className="references note-references">
          <h3>
            <span>{ui("linksToThisNote")}</span>
            <small>
              {backlinks.length} {ui("posts2")}
            </small>
          </h3>
          {backlinks.length ? (
            <ul>
              {backlinks.map((p) => (
                <li key={p.id}>
                  <ReferenceCard articleId={p.id} title={p.title}>
                    <StateBadge a={p} />
                  </ReferenceCard>
                </li>
              ))}
            </ul>
          ) : (
            <p>{ui("noBacklinks")}</p>
          )}
        </section>
        <h3 className="ref-label">
          {ui("linksAndAttachments")} {refs.length}
        </h3>
        {!refs.length && ui("noLinksYet")}
        {refs.map((r) => (
          <Resource
            r={r}
            key={r.from + r.url}
            posts={posts}
            jump={jump}
            replace={replace}
          />
        ))}
      </>
    );
  return (
    <>
      <label className="tool-search">
        <Search size={15} />
        <input
          aria-label={ui("findHeading")}
          placeholder={ui("findHeading")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {!outline.length && <small>{ui("addHeadingsToGenerateAnOutline")}</small>}
      {outline.map((h, i) => {
        if (
          !h.text.toLowerCase().includes(q.toLowerCase()) ||
          (!q &&
            folded.some(
              (j) =>
                j < i &&
                outline[j] &&
                outline
                  .slice(j + 1, i + 1)
                  .every((k) => k.level > outline[j].level),
            ))
        )
          return null;
        const children = outline[i + 1]?.level > h.level;
        return (
          <div
            key={h.id}
            className="outline-item"
            style={{ paddingLeft: (h.level - 1) * 12 }}
          >
            {children && (
              <button
                title={ui("expandOrCollapse")}
                onClick={() =>
                  fold(
                    folded.includes(i)
                      ? folded.filter((v) => v !== i)
                      : [...folded, i],
                  )
                }
              >
                {folded.includes(i) ? (
                  <ChevronRight size={14} />
                ) : (
                  <ChevronDown size={14} />
                )}
              </button>
            )}
            <button
              aria-current={h === focus ? "location" : undefined}
              onClick={() => {
                track(h.line);
                jump(h.from);
              }}
            >
              {h.text}
            </button>
          </div>
        );
      })}
    </>
  );
}

function Changes({ before, after }: { before?: Note; after: Note }) {
  const ui = useEditorText();

  const chunks = diffLines(before?.body || "", after.body, { timeout: 500 });
  let old = 0,
    next = 0;
  const fields: Record<Exclude<keyof Note, "body">, string> = {
    title: ui("title"),
    category: ui("categories"),
    tags: ui("tags"),
    cover: ui("cover"),
    cover_position: ui("cropPosition"),
    summary: ui("summary"),
    seo_title: ui("seoTitle"),
    seo_description: ui("seoDescription"),
    no_index: ui("excludeFromIndexing"),
    slug: ui("permalink2"),
    featured: ui("featured2"),
    closed: ui("disableComments"),
    properties: ui("properties"),
  };
  return (
    <div className="changes">
      {Object.entries(fields).map(([key, label]) => {
        const field = key as keyof Note;
        const display = (n?: Note) =>
          field === "properties"
            ? JSON.stringify(userProperties(n?.properties || ""))
            : String(n?.[field] ?? "");
        const a = display(before),
          b = display(after);
        return a !== b ? (
          <p key={key}>
            <b>{label}</b> <del>{a}</del> → <ins>{b || ui("empty")}</ins>
          </p>
        ) : null;
      })}
      {!chunks ? (
        ui("contentTooLongSwitchToFullView")
      ) : (
        <>
          <strong>
            {ui("body")}{" "}
            <ins>
              +{chunks.reduce((n, c) => n + (c.added ? c.count : 0), 0)}
            </ins>{" "}
            <del>
              −{chunks.reduce((n, c) => n + (c.removed ? c.count : 0), 0)}
            </del>
          </strong>
          {chunks.every((c) => !c.added && !c.removed) ? (
            <p>{ui("bodyUnchanged")}</p>
          ) : (
            chunks.map((c, i) =>
              c.value
                .replace(/\n$/, "")
                .split("\n")
                .map((line, j) => (
                  <div
                    key={i + "-" + j}
                    className={c.added ? "added" : c.removed ? "removed" : ""}
                  >
                    <span>{c.added ? "" : ++old}</span>
                    <span>{c.removed ? "" : ++next}</span>
                    <span>{c.added ? "+" : c.removed ? "−" : ""}</span>
                    <code>{line}</code>
                  </div>
                )),
            )
          )}
        </>
      )}
    </div>
  );
}

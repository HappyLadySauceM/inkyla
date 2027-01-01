"use client";
import { useEditorText } from "@/lib/i18n/controls";

import { PostTranslation } from "@/components/post-translation";
import { ManualArticleTranslation } from "@/components/language-settings";
import { useDeskMotion } from "@/components/desk-motion";
import { DeskText } from "@/components/desk-heading";
import { tip } from "@/components/ui/tips";
import { SettingSwitch } from "@/components/ui/setting-switch";
import { ArticleSearch } from "@/components/discovery-settings";
import { useTerms } from "@/lib/api/desk";
import { ask } from "@/components/desk-data";
import {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Suspense, useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import type { Article } from "@/lib/api/types";
import { Summary } from "@/components/agent-settings";
import { useGuard } from "@/components/providers";

import { createTerm } from "@/components/note-import";
import { Modal } from "@/components/ui/modal";
import { userProperties, draft, type Note } from "@/lib/notebook";
import { colorFor } from "@/lib/headings";
import { Folder, Tags, AlignLeft, SlidersHorizontal } from "lucide-react";
const root = "/admin/articles";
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

export function PropertySheet({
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
  const customTrigger = useRef<HTMLButtonElement>(null);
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
                        aria-label={ui("findOrCreateATag")}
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
                  ref={customTrigger}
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
        returnFocus={customTrigger}
        description={ui("jsonObjectSavedInRevisionsAndExportedYaml")}
        onClose={() => editMeta(false)}
      >
        <textarea
          className="border rounded-lg p-3 font-mono"
          aria-label={ui("customProperties")}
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

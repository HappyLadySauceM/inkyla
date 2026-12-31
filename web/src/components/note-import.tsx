"use client";
import { useEditorText } from "@/lib/i18n/controls";

import { tip } from "@/components/ui/tips";
import { useState } from "react";
import { Modal } from "./ui/modal";
import { api, message } from "@/lib/api/client";
import {
  readBundle,
  uploadNoteAsset,
  internal,
  type Note,
} from "@/lib/notebook";
import { replaceRefs, resourceLink } from "@/lib/headings";
import type { Article, Term } from "@/lib/api/types";
export async function createTerm(kind: Term["kind"], name: string) {
  const slug = "n-" + crypto.randomUUID().slice(0, 12);
  await api("/admin/terms/" + kind + "/" + slug, {
    method: "POST",
    body: { name },
  });
  return slug;
}
function siteAsset(url: string) {
  const prefix = location.origin + "/api/v1/files/";
  if (!url.startsWith(prefix)) return "";
  return /^([\w-]+)\/bytes$/.exec(url.slice(prefix.length))?.[1] || "";
}
export function NoteImport({
  posts,
  terms,
  close,
  apply,
}: {
  posts: Article[];
  terms: Term[];
  close: () => void;
  apply: (n: Note) => Promise<void>;
}) {
  const ui = useEditorText();

  const [data, set] = useState<Awaited<ReturnType<typeof readBundle>>>(),
    [busy, wait] = useState(false),
    [mapping, map] = useState<Record<string, string>>({}),
    [omit, skip] = useState<string[]>([]);
  const paths = [...new Set(data?.local.values())];
  const fields: [Term["kind"], string][] = data
    ? [
        ...(data.note.category
          ? [
              ["categories" as const, data.note.category] as [
                "categories",
                string,
              ],
            ]
          : []),
        ...data.labels.map((t) => ["tags", t] as ["tags", string]),
      ]
    : [];
  const resolve = (kind: string, name: string) =>
    mapping[kind + name] ??
    terms.find((t) => t.kind === kind && (t.name === name || t.slug === name))
      ?.slug ??
    "+";
  async function run(fn: () => Promise<void>) {
    wait(true);
    try {
      await fn();
    } catch (e) {
      tip(message(e, ui), "error");
    } finally {
      wait(false);
    }
  }
  async function confirm() {
    if (!data) return;
    const ids = new Map<string, string>(),
      assigned = new Map<string, string>();
    for (const [kind, name] of fields) {
      const v = resolve(kind, name);
      assigned.set(kind + name, v === "+" ? await createTerm(kind, name) : v);
    }
    for (const path of paths) {
      if (omit.includes(path)) continue;
      const a = await uploadNoteAsset(
        new File(
          [new Uint8Array(data.files.get(path)!)],
          path.split("/").pop()!,
        ),
      );
      ids.set(path, a.id);
    }
    const body = replaceRefs(data.note.body, data.refs, (r) => {
      const id = ids.get(data.local.get(r.url) || "");
      if (siteAsset(r.url)) return resourceLink(r, "asset:" + siteAsset(r.url));
      if (id)
        return resourceLink(
          { ...r, image: r.image && /\.(png|gif|webp|jpe?g)$/i.test(r.url) },
          "asset:" + id,
        );
      const dest = internal(r, posts);
      if (dest && !r.wiki) return resourceLink(r, dest);
    });
    const slug =
      /^[a-z0-9][a-z0-9-]{0,99}$/.test(data.note.slug) &&
      !posts.some((p) => p.slug === data.note.slug)
        ? data.note.slug
        : "post-" + crypto.randomUUID();
    await apply({
      ...data.note,
      slug,
      body,
      cover:
        ids.get(data.local.get(data.note.cover) || "") ||
        siteAsset(data.note.cover),
      category: assigned.get("categories" + data.note.category) || "",
      tags: [
        ...new Set(
          data.labels
            .map((t) => assigned.get("tags" + t) || "")
            .filter(Boolean),
        ),
      ],
    });
  }
  return (
    <Modal
      title={ui("importObsidianNote")}
      open
      onClose={() => {
        if (!busy) close();
      }}
      description={ui("chooseOneMarkdownFileOrAZipContaining")}
    >
      <input
        type="file"
        accept=".md,.zip"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f)
            run(async () => {
              set(undefined);
              map({});
              skip([]);
              set(await readBundle(f));
            });
        }}
      />
      {data && (
        <>
          <h3 className="font-bold">
            {data.note.title} ·{" "}
            {ui("characterCount", { count: data.note.body.length })}
          </h3>
          <p className="max-h-32 overflow-auto text-sm whitespace-pre-wrap">
            {data.note.body.slice(0, 500)}
          </p>
          {posts.some(
            (a) => a.title === data.note.title || a.slug === data.note.slug,
          ) && <p>{ui("aMatchingTitleOrUrlExistsASeparate")}</p>}
          {fields.map(([kind, name]) => (
            <label key={kind + name} className="row">
              {kind === "tags" ? ui("tags") : ui("categories")} · {name}
              <select
                value={resolve(kind, name)}
                onChange={(e) =>
                  map({ ...mapping, [kind + name]: e.target.value })
                }
              >
                <option value="+">{ui("create3")}</option>
                <option value="">{ui("ignore")}</option>
                {terms
                  .filter((t) => t.kind === kind)
                  .map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {paths.map((path) => (
            <label key={path}>
              <input
                type="checkbox"
                checked={!omit.includes(path)}
                onChange={(e) =>
                  skip(
                    e.target.checked
                      ? omit.filter((p) => p !== path)
                      : [...omit, path],
                  )
                }
              />{" "}
              {path}
            </label>
          ))}
          {data.note.cover &&
            !siteAsset(data.note.cover) &&
            !data.local.has(data.note.cover) && (
              <p>{ui("localCoverNotFoundChooseAnotherAfterImporting")}</p>
            )}
          {data.refs
            .filter(
              (r) =>
                !data.local.has(r.url) &&
                !internal(r, posts) &&
                !/^(https?:|#|\/posts\/)/.test(r.url),
            )
            .map((r) => (
              <p key={r.from}>
                {ui("unresolvedOriginalTextPreserved")} {r.url}
              </p>
            ))}
          <button
            className="solid"
            disabled={busy}
            onClick={() => run(confirm)}
          >
            {ui("importAsDraft")}
          </button>
        </>
      )}
      {busy && <p>{ui("processing")}</p>}
    </Modal>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { readVault, importVault, exportVault, allArticles } from "@/lib/vault";
export function VaultButton() {
  const ui = useEditorText();

  const [open, set] = useState(false);
  return (
    <>
      <button onClick={() => set(true)}>{ui("obsidianVault")}</button>
      {open && <VaultDialog close={() => set(false)} />}
    </>
  );
}
export function VaultDialog({ close }: { close: () => void }) {
  const ui = useEditorText();

  const [plan, set] = useState<Awaited<ReturnType<typeof readVault>>>(),
    [status, progress] = useState(""),
    [busy, wait] = useState(false);
  const client = useQueryClient();
  async function run(fn: () => Promise<void>) {
    wait(true);
    progress(ui("loading3"));
    try {
      await fn();
    } catch (e) {
      tip(
        message(e, ui) + ui("completedChangesAreKeptCheckBeforeRetrying"),
        "error",
      );
      set(undefined);
    } finally {
      progress("");
      wait(false);
    }
  }
  return (
    <Modal
      open
      title={ui("obsidianVault")}
      description={ui("importAZipWithFoldersLinkedNotesAnd")}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <p className="text-xs text-muted-foreground">
        {ui("upTo4096Entries100MibTotalAnd")}
      </p>
      <input
        type="file"
        accept=".zip"
        aria-label={ui("selectVaultZip")}
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            void run(async () => {
              set(undefined);
              set(await readVault(f, await allArticles()));
              progress("");
            });
        }}
      />
      {plan && (
        <>
          <b>
            {plan.notes.size} {ui("notes2")} {plan.files.size - plan.notes.size}{" "}
            {ui("attachments")}
          </b>
          <div className="max-h-48 overflow-auto text-sm break-all">
            {Array.from(plan.notes.keys(), (p) => (
              <p key={p}>{p}</p>
            ))}
            {plan.missing.length > 0 && (
              <details>
                <summary>
                  {ui("unresolvedReferencesStayUnchanged")}{" "}
                  {plan.missing.length}
                </summary>
                {plan.missing.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </details>
            )}
          </div>
          <button
            className="solid"
            disabled={busy}
            onClick={() =>
              run(async () => {
                try {
                  const count = await importVault(
                    plan,
                    await api<Term[]>("/blog/terms"),
                    createTerm,
                    progress,
                    ui.label,
                  );
                  set(undefined);
                  tip(ui("imported") + " " + count + (" " + ui("drafts")));
                } finally {
                  await client.invalidateQueries();
                }
              })
            }
          >
            {ui("importDrafts")}
          </button>
        </>
      )}
      {status && <p role="status">{status}</p>}
      <div className="border-t pt-4 grid gap-2">
        <small>{ui("theExportIncludesTheLatestDraftsPrivateProperties")}</small>
        <button
          className="solid"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const posts = await allArticles();
              if (!posts.length) throw Error(ui("noPosts"));
              await exportVault(
                posts,
                await api<Term[]>("/blog/terms"),
                progress,
                ui.label,
              );
              tip(ui("packaged") + " " + posts.length + (" " + ui("notes")));
            })
          }
        >
          {ui("exportEntireVault")}
        </button>
      </div>
    </Modal>
  );
}

"use client";
import { useMediaText } from "@/lib/i18n/controls";

import { tip } from "@/components/ui/tips";
import { ReferenceCard } from "@/components/reference-card";
import { ask } from "@/components/desk-data";
import { useState, useEffect, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, message, uploadBytes } from "@/lib/api/client";
import type { Asset, AssetReference, Upload } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { useGuard } from "@/components/providers";
import { fileBytes } from "./file-preview";
import { MiB } from "./use-files";
export function fileLink(a: Asset) {
  return (
    location.origin +
    (a.visibility === "public"
      ? "/api/v1/files/" + a.id + "/bytes"
      : fileBytes(a.id))
  );
}
export function References({ asset }: { asset: Asset }) {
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
export function TextEditor({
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

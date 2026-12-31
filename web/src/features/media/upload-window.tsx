"use client";
import { useMediaText } from "@/lib/i18n/controls";

import { tip } from "@/components/ui/tips";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, UploadCloud, X } from "lucide-react";
import { api, uploadBytes, message } from "@/lib/api/client";
import type { Asset, Upload } from "@/lib/api/types";
import { invalidateMedia } from "@/lib/api/desk";
import { ask } from "@/components/desk-data";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

const MiB = 1024 * 1024;
const labels = { image: "图片", audio: "音频", video: "视频", file: "文件" };
export type UploadKind = keyof typeof labels;

export function UploadWindow({
  uploadSingle,
  initial = [],
  replacement,
  kind = "file",
  single = false,
  onBusy,
  onClose,
  onSaved,
  children,
}: {
  uploadSingle?: (file: File) => Promise<void>;
  initial?: File[];
  replacement?: Asset;
  kind?: UploadKind;
  single?: boolean;
  onBusy: (value: boolean) => void;
  onClose: () => void;
  onSaved: (assets: Asset[], files: File[]) => void;
  children?: ReactNode;
}) {
  const ui = useMediaText();

  const client = useQueryClient();
  const one = single || !!replacement;
  function validate(files: File[]) {
    if (one && files.length > 1)
      return ui("removeTheSelectedFileBeforeChoosingAnother");
    if (
      files.length > 30 ||
      files.some((f) => f.size > 20 * MiB) ||
      files.reduce((sum, f) => sum + f.size, 0) > 100 * MiB
    )
      return ui("cannotAddFilesLimit30Files20Mib");
    if (
      kind !== "file" &&
      files.some((f) =>
        kind === "image"
          ? !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
              f.type,
            )
          : !f.type.startsWith(kind + "/"),
      )
    )
      return ui("chooseASupported") + ui.label(labels[kind]) + ui("file2");
    return "";
  }
  const [error] = useState(() => validate(initial));
  useEffect(() => {
    if (error) tip(error, "error");
  }, [error]);
  const [queue, setQueue] = useState<File[]>(() => (error ? [] : initial));
  const [current, setCurrent] = useState(0);
  const [dragging, drag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  async function transfer(file: Blob, name: string, asset?: Asset) {
    const controller = new AbortController();
    active.current = controller;

    setProgress(0);
    let upload: Upload | undefined;
    try {
      upload = await api<Upload>("/admin/uploads", {
        method: "POST",
        body: {
          name,
          size: file.size,
          asset_id: asset?.id,
          expected_generation: asset?.generation,
          confirm_public_replacement: asset?.visibility === "public",
        },
        signal: controller.signal,
      });
      const result = await uploadBytes<Asset>(
        "/admin/uploads/" + upload.id + "/bytes",
        file,
        controller.signal,
        setProgress,
      );
      upload = undefined;
      return result;
    } finally {
      if (upload)
        await api("/admin/uploads/" + upload.id, { method: "DELETE" }).catch(
          () => {},
        );
      active.current = undefined;
    }
  }
  function addFiles(files: FileList) {
    drag(false);
    if (busy || !files.length) return;
    const next = [...queue, ...Array.from(files)];
    const problem = validate(next);
    if (problem) tip(problem, "error");
    if (!problem) setQueue(next);
  }
  async function upload() {
    if (!queue?.length || busy) return;
    if (
      replacement?.visibility === "public" &&
      !(await ask(ui("replacingAPublicFileImmediatelyChangesAllPublic")))
    )
      return;
    setCurrent(0);
    setBusy(true);
    onBusy(true);
    try {
      const remaining: File[] = [];
      const failures: string[] = [];
      const saved: Asset[] = [];
      const uploaded: File[] = [];
      for (const [index, file] of queue.entries()) {
        setCurrent(index);
        try {
          if (uploadSingle) {
            await uploadSingle(file);
            continue;
          }
          saved.push(
            await transfer(file, replacement?.name ?? file.name, replacement),
          );
          uploaded.push(file);
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") {
            remaining.push(...queue.slice(index));
            failures.push(ui("uploadStoppedResumeToUploadRemainingFiles"));
            break;
          }
          remaining.push(file);
          failures.push(file.name + "：" + message(e, ui));
        }
      }
      if (saved.length) {
        void invalidateMedia(client);
        onSaved(saved, uploaded);
      }
      if (remaining.length) {
        setQueue(remaining);
        if (failures.length) tip(failures.join("\n"), "error");
      } else onClose();
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <Modal
      open
      title={
        replacement ? ui("replaceFile2") : ui("upload") + ui.label(labels[kind])
      }
      description={
        replacement
          ? ui("replace2") +
            " " +
            replacement.name +
            ui("updatingAllReferences")
          : one
            ? ui("chooseOneFileUpTo20Mib")
            : ui("upTo30Files20MibEachAnd")
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="grid min-w-0 gap-4"
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          addFiles(e.dataTransfer.files);
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            addFiles(e.clipboardData.files);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) drag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            drag(false);
        }}
      >
        {!busy && (
          <div
            tabIndex={0}
            role="group"
            aria-label={ui("fileDropArea")}
            data-dragging={dragging}
            className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-primary/35 bg-primary/5 px-4 py-8 text-center transition-colors data-[dragging=true]:border-primary data-[dragging=true]:bg-primary/15"
          >
            <UploadCloud className="mb-1 size-9 text-primary" />
            <strong>
              {replacement ? ui("dropOneReplacementFile") : ui("dropFilesHere")}
            </strong>
            <span className="text-sm text-muted-foreground">
              {ui("youCanAlsoPasteCopiedFilesHere")}
            </span>
            <label className="hidden cursor-pointer rounded-lg border bg-card px-4 py-2 text-sm [@media(pointer:coarse)]:block">
              {ui("chooseFromDevice")}
              <input
                className="sr-only"
                type="file"
                multiple={!one}
                accept={kind === "file" ? undefined : kind + "/*"}
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
        {!!queue.length && (
          <div className="max-h-[32dvh] divide-y overflow-y-auto">
            {queue.map((file, i) => (
              <div key={i} className="flex items-center gap-3 py-2 text-sm">
                <FileText className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate" title={file.name}>
                  {file.name}
                </span>
                <small>{(file.size / MiB).toFixed(2)} MiB</small>
                {!busy && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={ui("remove") + " " + file.name}
                    onClick={() => {
                      setQueue(queue.filter((_, j) => j !== i));
                    }}
                  >
                    <X />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        {busy && uploadSingle ? (
          <p role="status">{ui("savingAvatar")}</p>
        ) : busy ? (
          <div className="space-y-2">
            <p role="status" className="truncate text-sm">
              {ui("uploading")} {current + 1}/{queue.length} · {progress}% ·{" "}
              {queue[current]?.name}
            </p>
            <progress
              className="h-2 w-full accent-primary"
              value={progress}
              max={100}
              aria-label={ui("uploadProgressInBytes")}
            />
            <Button variant="outline" onClick={() => active.current?.abort()}>
              {ui("stopUpload")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <small className="mr-auto">
              {queue.length} {ui("files")}{" "}
              {(queue.reduce((n, f) => n + f.size, 0) / MiB).toFixed(2)} MiB
            </small>
            <Button variant="outline" onClick={onClose}>
              {ui("cancel")}
            </Button>
            <Button disabled={!queue.length} onClick={() => void upload()}>
              {ui("startUpload")}
            </Button>
          </div>
        )}
        {!busy && !queue.length && children}
      </div>
    </Modal>
  );
}

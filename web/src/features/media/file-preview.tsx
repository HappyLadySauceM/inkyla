"use client";
import { useMediaText } from "@/lib/i18n/controls";

import dynamic from "next/dynamic";
import { imageBytes, MediaImage } from "@/components/media-image";
import { useRef, useEffect, useState } from "react";
import DOMPurify from "dompurify";
import {
  parseOffice,
  previewLease,
  type OfficePreview,
} from "@/lib/preview-runtime";
import type { Asset } from "@/lib/api/types";
import { assetBytes } from "@/lib/api/client";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/markdown";
const PdfReader = dynamic(() => import("./pdf-reader"), {
  ssr: false,
  loading: function Loading() {
    const ui = useMediaText();
    return <p role="status">{ui("loadingPdf")}</p>;
  },
});
export const fileBytes = (id: string) =>
  "/api/v1/admin/files/" + encodeURIComponent(id) + "/bytes";
export function FilePreview({
  asset,
  images = [],
  navigate,
  onClose,
}: {
  asset: Asset;
  images?: Asset[];
  navigate?: (a: Asset) => void;
  onClose: () => void;
}) {
  const ui = useMediaText();

  const [content, setContent] = useState<{
      file: Blob;
      text?: string;
      office?: OfficePreview;
      signal: AbortSignal;
    }>(),
    [error, setError] = useState(""),
    [sheet, setSheet] = useState(0),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number } | null>(null),
    index = images.findIndex((a) => a.id === asset.id);
  const [full, expand] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sync = () => expand(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const source =
    asset.kind === "image" ? imageBytes(asset) : fileBytes(asset.id);
  const extension = asset.name.split(".").at(-1)?.toLowerCase() ?? "";
  useEffect(() => {
    if (asset.kind === "image") return;
    const lease = previewLease();
    async function load() {
      if (asset.size > 20 * 1024 * 1024)
        throw new Error(ui("fileExceedsThe20MibPreviewLimitDownload"));
      const file = await assetBytes(source, 20 * 1024 * 1024, lease.signal);
      const value: {
        file: Blob;
        text?: string;
        office?: OfficePreview;
        signal: AbortSignal;
      } = { file, signal: lease.signal };
      if (["txt", "md"].includes(extension)) {
        if (file.size > 1024 * 1024)
          throw new Error(ui("textExceedsThe1MibPreviewLimit"));
        value.text = new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        );
      } else if (["docx", "xlsx"].includes(extension)) {
        value.office = await parseOffice(
          file,
          extension as "docx" | "xlsx",
          lease.signal,
        );
        if (value.office.html)
          value.office.html = DOMPurify.sanitize(value.office.html, {
            ALLOWED_TAGS: [
              "p",
              "h1",
              "h2",
              "h3",
              "h4",
              "h5",
              "h6",
              "ul",
              "ol",
              "li",
              "table",
              "thead",
              "tbody",
              "tr",
              "td",
              "th",
              "strong",
              "em",
              "br",
              "span",
            ],
            ALLOWED_ATTR: [],
          });
      }
      if (!lease.signal.aborted) setContent(value);
    }
    void load().catch((e) => {
      if (!lease.signal.aborted) setError(ui.label(e.message));
    });
    return () => {
      lease.abort();
    };
  }, [
    asset.id,
    asset.generation,
    asset.size,
    asset.kind,
    extension,
    source,
    ui,
  ]);
  const chosen = content?.office?.sheets?.[sheet];
  return (
    <Modal
      open
      wide
      title={asset.name}
      onClose={onClose}
      description={ui("readOnlyPreviewAttachmentIdsAlwaysPointTo")}
    >
      <div className="space-y-4">
        {error ? (
          <p role="alert">{error}</p>
        ) : asset.kind === "image" ? (
          <div
            ref={frame}
            className={
              full ? "fixed inset-0 z-50 flex flex-col bg-background p-4" : ""
            }
          >
            <div className="flex flex-wrap gap-2 mb-2">
              {index >= 0 && images.length > 1 && (
                <>
                  <Button
                    onClick={() =>
                      navigate?.(
                        images[(index + images.length - 1) % images.length],
                      )
                    }
                  >
                    {ui("previousImage")}
                  </Button>
                  <Button
                    onClick={() =>
                      navigate?.(images[(index + 1) % images.length])
                    }
                  >
                    {ui("nextImage")}
                  </Button>
                </>
              )}
              <Button
                onClick={() => {
                  if (document.fullscreenElement)
                    void document.exitFullscreen();
                  else if (frame.current?.requestFullscreen)
                    void frame.current
                      .requestFullscreen()
                      .catch(() => expand(!full));
                  else expand(!full);
                }}
              >
                {full ? ui("exitFullScreen") : ui("fullScreen")}
              </Button>
              <Button
                disabled={zoom <= 0.5}
                onClick={() => setZoom(zoom - 0.25)}
              >
                {ui("zoomOut")}
              </Button>
              <Button disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)}>
                {ui("zoomIn")}
              </Button>
              <Button onClick={() => setZoom(1)}>{ui("fitToWindow")}</Button>
            </div>
            <div
              className={
                (full ? "flex-1" : "max-h-[60dvh]") +
                " overflow-auto cursor-grab touch-none active:cursor-grabbing"
              }
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = {
                  x: e.clientX + e.currentTarget.scrollLeft,
                  y: e.clientY + e.currentTarget.scrollTop,
                };
              }}
              onPointerMove={(e) => {
                if (drag.current)
                  e.currentTarget.scrollTo(
                    drag.current.x - e.clientX,
                    drag.current.y - e.clientY,
                  );
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            >
              <MediaImage
                draggable={false}
                className="mx-auto"
                src={source}
                original={zoom > 1}
                onError={() =>
                  setError(ui("unableToLoadImageDownloadItToView"))
                }
                alt={asset.name}
                width={1200}
                height={800}
                style={{
                  width: zoom * 100 + "%",
                  maxWidth: "none",
                  height: "auto",
                }}
              />
            </div>
          </div>
        ) : !content ? (
          <p role="status">{ui("readingFile")}</p>
        ) : extension === "pdf" ? (
          <PdfReader file={content.file} signal={content.signal} />
        ) : content.text !== undefined ? (
          extension === "md" ? (
            <Markdown source={content.text} />
          ) : (
            <pre className="max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words">
              {content.text}
            </pre>
          )
        ) : content.office?.html !== undefined ? (
          <div
            className="reading max-h-[60dvh] overflow-auto"
            dangerouslySetInnerHTML={{ __html: content.office.html }}
          />
        ) : chosen ? (
          <>
            <label>
              {ui("worksheet")}
              <select
                value={sheet}
                onChange={(e) => {
                  setSheet(Number(e.target.value));
                  setPage(1);
                }}
              >
                {content.office?.sheets?.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="max-h-[55dvh] overflow-auto">
              <table>
                <tbody>
                  {chosen.rows
                    .slice((page - 1) * 100, page * 100)
                    .map((row, i) => (
                      <tr key={i}>
                        {row.map((v, j) => (
                          <td
                            className="max-w-64 break-words border p-2"
                            key={j}
                          >
                            {v}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
              {ui("previousPage")}
            </Button>
            <span>
              {ui("page")} {page} {ui("pages2")}
            </span>
            <Button
              disabled={page * 100 >= chosen.rows.length}
              onClick={() => setPage(page + 1)}
            >
              {ui("nextPage")}
            </Button>
          </>
        ) : (
          <p>{ui("downloadToViewThisFormatWillNotBe")}</p>
        )}
        <a
          href={fileBytes(asset.id)}
          download={asset.name}
          className="action-link"
        >
          {ui("downloadFile")}
        </a>
      </div>
    </Modal>
  );
}

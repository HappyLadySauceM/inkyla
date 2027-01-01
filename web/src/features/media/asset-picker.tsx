"use client";
import { useMediaText } from "@/lib/i18n/controls";

import { useDeskMotion } from "@/components/desk-motion";
import { DeskText } from "@/components/desk-heading";
import { LoadingRows } from "@/components/desk-data";
import { imageBytes, MediaImage } from "@/components/media-image";
import { useState } from "react";
import { message } from "@/lib/api/client";
import { useSession } from "@/lib/api/queries";
import type { Asset } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { ZoomIn, FileText } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { FilePreview } from "./file-preview";
import { kinds, gridPageSize, useFiles } from "./use-files";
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

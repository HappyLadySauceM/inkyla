import { useReaderText } from "@/lib/i18n/reader-controls";
import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { CoreMark } from "./brand";
import { ImageIcon } from "lucide-react";
import { AssetPicker } from "@/features/media/asset-picker";
import { MediaImage } from "./media-image";
import { file } from "@/lib/media/url";
export function ImageField({
  set,
  name,
  value: id,
  title,
}: {
  set: (value: string) => void;
  name:
    | "sidebar"
    | "avatar"
    | "logo_asset_id"
    | "icon"
    | "share_image_asset_id"
    | "home_background_asset_id";
  value: string;
  title: string;
}) {
  const ui = useReaderText();

  const [open, toggle] = useState(false);
  return (
    <div className="asset-field">
      <input type="hidden" name={name} value={id} />
      <div className="asset-swatch">
        {id ? (
          <MediaImage alt={title} src={file(id)} width={48} height={48} />
        ) : name === "home_background_asset_id" ? (
          <MediaImage
            alt={ui("defaultValleyImage")}
            src="/hero-valley.webp"
            width={48}
            height={48}
          />
        ) : name === "logo_asset_id" || name === "icon" ? (
          <CoreMark />
        ) : (
          <ImageIcon />
        )}
      </div>
      <div className="min-w-0">
        <b>
          <DeskText>{title}</DeskText>
        </b>
        {id ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
            <a
              className="action-link"
              href={file(id)}
              target="_blank"
              rel="noreferrer"
            >
              <DeskText>{ui("viewOriginal")}</DeskText>
            </a>
            <button
              type="button"
              className="text-destructive"
              aria-label={ui("remove") + title}
              onClick={() => set("")}
            >
              <DeskText>{ui("remove")}</DeskText>
            </button>
          </div>
        ) : (
          <small className="block">
            {name === "logo_asset_id" || name === "icon"
              ? ui("defaultIcon")
              : name === "home_background_asset_id"
                ? ui("defaultValleyImage")
                : ui("notSet")}
          </small>
        )}
      </div>
      <button
        type="button"
        className="asset-select"
        aria-label={(id ? ui("replace") : ui("choose")) + title}
        onClick={() => toggle(true)}
      >
        <DeskText>
          {id ? ui("replace") : ui("choose")}
          {ui("image")}
        </DeskText>
      </button>
      {open && (
        <AssetPicker
          publicImage
          title={ui("choose") + title}
          onClose={() => toggle(false)}
          onPick={(a) => {
            set(a.id);
            toggle(false);
          }}
        />
      )}
    </div>
  );
}

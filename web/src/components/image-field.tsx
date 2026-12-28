import { useInterfaceText } from "@/lib/i18n/reader-controls";
import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { CoreMark } from "./brand";
import { ImageIcon } from "lucide-react";
import { AssetPicker } from "./real/files";
import { MediaImage } from "./media-image";
import { file } from "./blog-home";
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
  const ui = useInterfaceText();

  const [open, toggle] = useState(false);
  return (
    <div className="asset-field">
      <input type="hidden" name={name} value={id} />
      <div className="asset-swatch">
        {id ? (
          <MediaImage alt={title} src={file(id)} width={48} height={48} />
        ) : name === "home_background_asset_id" ? (
          <MediaImage
            alt={ui("默认山谷图")}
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
              <DeskText>{ui("查看原图")}</DeskText>
            </a>
            <button
              type="button"
              className="text-destructive"
              aria-label={ui("移除") + title}
              onClick={() => set("")}
            >
              <DeskText>{ui("移除")}</DeskText>
            </button>
          </div>
        ) : (
          <small className="block">
            {name === "logo_asset_id" || name === "icon"
              ? ui("默认图标")
              : name === "home_background_asset_id"
                ? ui("默认山谷图")
                : ui("未设置")}
          </small>
        )}
      </div>
      <button
        type="button"
        className="asset-select"
        aria-label={(id ? ui("更换") : ui("选择")) + title}
        onClick={() => toggle(true)}
      >
        <DeskText>
          {id ? ui("更换") : ui("选择")}
          {ui("图片")}
        </DeskText>
      </button>
      {open && (
        <AssetPicker
          publicImage
          title={ui("选择") + title}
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

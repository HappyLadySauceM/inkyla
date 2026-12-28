"use client";
import { useLayoutEffect, useRef } from "react";
import Image, { type ImageProps } from "next/image";

export function imageBytes(asset: {
  id: string;
  visibility: string;
  generation?: number;
}) {
  const scope = asset.visibility === "public" ? "" : "admin/";
  return (
    "/api/v1/" +
    scope +
    "files/" +
    encodeURIComponent(asset.id) +
    "/bytes" +
    (asset.generation ? "?v=" + asset.generation : "")
  );
}

type Props = Omit<ImageProps, "src" | "unoptimized"> & {
  src: string;
  original?: boolean;
  edge?: 160 | 640 | 1600;
};

export function MediaImage({ src, edge, original, ...props }: Props) {
  const width = Number(props.width);
  const size = edge ?? (width <= 96 ? 160 : width <= 640 ? 640 : 1600);
  const local =
    /^\/api\/v1\/(?:admin\/)?files\/[\w-]+\/bytes(?:\?v=\d+)?$/.test(src);
  const url =
    local && !original
      ? src + (src.includes("?") ? "&" : "?") + "thumb=" + size
      : src;
  return (
    <Image
      key={url}
      decoding="async"
      loading="lazy"
      {...props}
      alt={props.alt}
      unoptimized
      src={url}
      data-display=""
      data-original={local ? src : undefined}
      onLoad={(event) => {
        event.currentTarget.dataset.ready = "";
        props.onLoad?.(event);
      }}
    />
  );
}

// Keep only detached, decoded public thumbnails. A remount can otherwise
// trigger another transfer even while the response is fresh in the browser.
const idle = new Map<string, { image: HTMLImageElement; expires: number }>();

type ThumbnailProps = {
  src: string;
  width: number;
  height: number;
  alt: string;
  className?: string;
};

export function ListThumbnail(props: ThumbnailProps) {
  const { src, width } = props;
  if (!/^\/api\/v1\/files\/[\w-]+\/bytes\?v=[1-9]\d*$/.test(src))
    return <MediaImage {...props} />;
  const url = src + "&thumb=" + (width <= 96 ? 160 : 640);
  return <PublicThumbnail {...props} url={url} />;
}

function PublicThumbnail({
  src,
  url,
  width,
  height,
  alt,
  className,
}: ThumbnailProps & { url: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const now = performance.now();
    const entry = idle.get(url);
    idle.delete(url);
    const reused = entry && entry.expires > now ? entry : undefined;
    const image = reused?.image ?? new window.Image();
    const expires = reused?.expires ?? now + 60_000;
    image.className = className ?? "";
    image.alt = alt;
    image.width = width;
    image.height = height;
    if (!reused) {
      image.decoding = "async";
      image.loading = "lazy";
      image.dataset.display = "";
      image.dataset.original = src;
      image.onload = () => {
        image.dataset.ready = "";
      };
      image.src = url;
    }
    host.current!.append(image);
    return () => {
      image.remove();
      image.onload = null;
      if (
        !image.naturalWidth ||
        image.dataset.ready === undefined ||
        expires <= performance.now()
      )
        return;
      idle.set(url, { image, expires });
      if (idle.size > 24) idle.delete(idle.keys().next().value!);
    };
  }, [src, url, width, height, alt, className]);
  return <span ref={host} style={{ display: "contents" }} />;
}

import type { ReactNode } from "react";
import type { PageInput } from "@/lib/api/types";
import { heroSlug } from "@/lib/home-hero";

export type PageEditorOptions = {
  canLink: boolean;
  canHost: boolean;
  canStandalone: boolean;
  locked: boolean;
  publishReady: boolean;
  preparePublish?: () => Promise<
    | false
    | {
        fields?: Record<string, number>;
        onSuccess?: () => void;
      }
  >;
  renderEditor: (
    change: (fields: Partial<PageInput>) => void,
    pending: boolean,
  ) => ReactNode;
};

export type PagePreviewData = { display?: PageInput; notice?: string };

function nativeFormat(page: PageInput) {
  return page.format === "markdown" || page.format === "html";
}

export function usePagePreview(page: PageInput): PagePreviewData {
  return nativeFormat(page)
    ? { display: page }
    : { notice: "已保留原页面数据，请使用官方发行版预览。" };
}

export function usePageEditor(page: PageInput): PageEditorOptions {
  const canStandalone = page.slug === heroSlug;
  const locked =
    !nativeFormat(page) || (!canStandalone && page.layout !== "site");
  return {
    canLink: false,
    canHost: false,
    canStandalone,
    locked,
    publishReady: !locked,
    renderEditor: () => <small>已保留原页面数据 · {page.format}</small>,
  };
}

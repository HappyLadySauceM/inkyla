"use client";
import { useCommonText } from "@/lib/i18n/common";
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
  const ui = useCommonText();
  return nativeFormat(page)
    ? { display: page }
    : { notice: ui("pageDataPreservedPreviewWithTheOfficialRelease") };
}

export function usePageEditor(page: PageInput): PageEditorOptions {
  const ui = useCommonText();
  const canStandalone = page.slug === heroSlug;
  const locked =
    !nativeFormat(page) || (!canStandalone && page.layout !== "site");
  return {
    canLink: false,
    canHost: false,
    canStandalone,
    locked,
    publishReady: !locked,
    renderEditor: () => (
      <small>
        {ui("originalPageDataPreserved")} · {page.format}
      </small>
    ),
  };
}

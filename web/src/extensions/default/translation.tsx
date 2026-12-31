import type { ComponentType } from "react";
import type { Locale } from "@/lib/i18n/locale";
import { FeatureHint } from "@/components/feature-hint";

export type TranslationItem = {
  kind: "article" | "page" | "navigation" | "site" | "categories" | "tags";
  id: string;
  title: string;
  source_locale?: Locale;
};
export type TranslationOptions = {
  context?: boolean;
  primary?: Locale;
  items: TranslationItem[];
  selected?: TranslationItem;
  locale?: Locale;
  enabled: Locale[];
  dirty: boolean;
  mark?: (dirty: boolean) => void;
};
export type Visit = { kind: string; id: string; locale: Locale };
export const TranslationControls: ComponentType<TranslationOptions> = ({
  context,
}) => (context ? null : <FeatureHint feature="ai.translate" />);
export const TranslationVisit: ComponentType<Visit> = () => null;

export type SuggestionProps = Visit & {
  version: number;
  revision: number;
  apply: (value: {
    title: string;
    summary: string;
    body: string;
    seo_title: string;
    seo_description: string;
  }) => void;
};
export const TranslationSuggestion: ComponentType<SuggestionProps> = () => null;

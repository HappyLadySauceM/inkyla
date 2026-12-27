import type { PageData, PageInput, PageSummary } from "@/lib/api/types";
import { heroSlug } from "@/lib/home-hero";

export type HeroResolver = (
  page: PageData | null,
  directory: PageSummary[],
  read: (slug: string) => Promise<PageData | null>,
) => Promise<PageData | null>;

export const resolveHero: HeroResolver = async (page) =>
  page?.format === "html" || page?.format === "markdown" ? page : null;

export function standalonePage(page: PageInput) {
  return page.slug === heroSlug && page.layout === "standalone";
}

import "server-only";
import { catalog, languages, pages } from "../api/public";
import type { Site } from "../api/types";
import { indexEntries } from "../discovery";
import { localPath } from "./reading";

export async function localizedIndex(site: Site) {
  if (site.discovery?.no_index) return [];
  const { enabled } = await languages();
  const result: { path: string; title: string }[] = [];
  for (const locale of enabled) {
    const [list, articles] = await Promise.all([
      pages(locale),
      catalog("", false, locale),
    ]);
    const exact = indexEntries(
      site,
      list.filter((p) => p.resolved_locale === locale),
      articles.filter((a) => a.resolved_locale === locale),
    );
    for (const { path, title } of exact)
      result.push({ path: localPath(locale, path), title });
  }
  return result;
}

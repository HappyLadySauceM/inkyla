import { origin, publicSite } from "@/lib/api/public";
import { localizedIndex } from "@/lib/i18n/index-entries";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const site = await publicSite();
  return (await localizedIndex(site)).map(({ path }) => ({
    url: origin() + path,
  }));
}

import { articleCards, origin, publicSite } from "@/lib/api/public";
import { readingLocale } from "@/lib/i18n/reading-server";
import { localPath } from "@/lib/i18n/reading";
const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export async function GET(request: Request) {
  const locale = await readingLocale();
  const size = 20;
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 50000)
    return new Response(null, { status: 400 });
  const [site, recent] = await Promise.all([
    publicSite(locale),
    articleCards((page - 1) * size, size + 1, "", "", locale, true),
  ]);
  const home = origin() + localPath(locale, "/");
  const next = origin() + localPath(locale, "/rss.xml") + "?page=" + (page + 1);
  const more = recent.length > size;
  const items = recent.slice(0, size).map((a) => {
    const link =
      origin() + localPath(locale, "/posts/" + encodeURIComponent(a.slug));
    const guid = locale
      ? '<guid isPermaLink="false">' + xml(a.id + ":" + locale) + "</guid>"
      : "";
    return (
      "<item><title>" +
      xml(a.title) +
      "</title><link>" +
      xml(link) +
      "</link>" +
      guid +
      "<description>" +
      xml(a.summary || a.body) +
      "</description><pubDate>" +
      new Date(a.published_at!).toUTCString() +
      "</pubDate></item>"
    );
  });
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>' +
      xml(site.title) +
      "</title><description>" +
      xml(site.description) +
      "</description><link>" +
      xml(home) +
      "</link>" +
      (locale ? "<language>" + locale + "</language>" : "") +
      (more ? '<atom:link rel="next" href="' + xml(next) + '" />' : "") +
      items.join("") +
      "</channel></rss>",
    {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        ...(more ? { Link: "<" + next + '>; rel="next"' } : {}),
      },
    },
  );
}

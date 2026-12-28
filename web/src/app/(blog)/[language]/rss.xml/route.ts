import { GET as feed } from "../../../rss.xml/route";
import { isLocale } from "@/lib/i18n/locale";
import { readingLocale } from "@/lib/i18n/reading-server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ language: string }> },
) {
  const { language } = await params;
  if (!isLocale(language) || language !== (await readingLocale()))
    return new Response(null, { status: 404 });
  return feed(request);
}

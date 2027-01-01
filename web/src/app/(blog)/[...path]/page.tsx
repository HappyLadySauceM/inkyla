import { defaultNavigation } from "@/lib/i18n/reading-server";
import { TranslationVisit } from "@site/translation";
import { resolveHero, standalonePage } from "@site/page-layout";
import { heroSlug } from "@/lib/home-hero";
import { graph, searchTitle } from "@/lib/discovery";
import { PageAnalytics } from "@/components/page-analytics";
import { readingLocale } from "@/lib/i18n/reading-server";
import { localPath } from "@/lib/i18n/reading";
import type { Locale } from "@/lib/i18n/locale";
import { cookies } from "next/headers";
import HomeLayout from "../(home)/layout";
import { BlogShell } from "@/components/blog-shell";
import { PageContent } from "@/components/page-content";
import { publishedSite } from "@/lib/pages";
import { pages, publicPage } from "@/lib/api/public";
import { FriendPage } from "@/components/friends";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Search,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { colorFor, headings } from "@/lib/headings";
import { Markdown } from "@/components/page-renderers";
import { Discussion } from "@/components/discussion";
import {
  publicSite,
  friendLinks,
  publicArticle,
  terms,
  catalog,
  articleCards,
  origin,
  PublicAPIError,
} from "@/lib/api/public";
import type { Article } from "@/lib/api/types";
import type { Metadata } from "next";
export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ q?: string; page?: string }>;
};
import { blog as blogCatalog } from "@/lib/i18n/catalogs";
import { navigation as navigationCatalog } from "@/lib/i18n/catalogs";
async function publicLabels(locale?: Locale): Promise<Record<string, string>> {
  const n = (await navigationCatalog.get(locale ?? "zh-CN")).labels;
  return {
    ...n,
    ...(await blogCatalog.get(locale ?? "zh-CN")).labels,
    categories: n.category,
    tags: n.tag,
    archives: n.archive,
    links: n.blogroll,
  };
}
import { file } from "@/lib/media/url";
import { Mosaic, Cover, date, href } from "@/components/blog-home";
import { Opening, ReadingTools } from "@/components/reading-tools";
import { Megaphone, CalendarDays, Clock3 } from "lucide-react";
async function post(slug: string) {
  try {
    return await publicArticle(slug, await readingLocale());
  } catch (e) {
    if (e instanceof PublicAPIError && e.status === 404) notFound();
    throw e;
  }
}
async function loadPage(part: string, slug: string | undefined) {
  if (part === "links") {
    if (!(await pages(await readingLocale())).some((p) => p.slug === "_links"))
      return null;
    return publicPage("_links", await readingLocale());
  }
  if (part === "pages" && slug === "_links") notFound();
  if (part !== "pages") return null;
  if (!slug) notFound();
  try {
    const locale = await readingLocale();
    const page = await publicPage(slug, locale);
    if (slug !== heroSlug) return page;
    const display = await resolveHero(page, await pages(locale), (key) =>
      publicPage(key, locale),
    );
    if (!display) notFound();
    return { ...page, format: display.format, source: display.source };
  } catch (e) {
    if (e instanceof PublicAPIError && e.status === 404) notFound();
    throw e;
  }
}
const pageSize = 8;

async function Pagination({
  locale,
  page,
  total,
  href,
}: {
  locale?: Locale;
  page: number;
  total: number;
  href: (n: number) => string;
}) {
  const t = await blogCatalog.get(locale ?? "zh-CN");
  if (total < 2) return null;
  const first = Math.max(1, Math.min(page - 2, total - 4));
  return (
    <nav className="pagination" aria-label={t("pagination")}>
      {page > 1 && (
        <>
          <Link
            prefetch={false}
            className="previous"
            href={href(page - 1)}
            aria-label={t("prev")}
            rel="prev"
          >
            <ChevronLeft />
          </Link>
          <Link
            prefetch={false}
            className="jump"
            href={href(1)}
            aria-label={t("first")}
          >
            <ChevronsLeft />
          </Link>
        </>
      )}
      {Array.from({ length: Math.min(5, total) }, (_, i) => {
        const n = first + i;
        return (
          <Link
            prefetch={false}
            key={n}
            href={href(n)}
            aria-current={n === page ? "page" : undefined}
          >
            {n}
          </Link>
        );
      })}
      {page < total && (
        <>
          <Link
            prefetch={false}
            className="jump"
            href={href(total)}
            aria-label={t("last")}
          >
            <ChevronsRight />
          </Link>
          <Link
            prefetch={false}
            className="next"
            href={href(page + 1)}
            aria-label={t("next")}
            rel="next"
          >
            <ChevronRight />
          </Link>
        </>
      )}
    </nav>
  );
}

function canonical(path: string[], page: string | undefined, locale?: Locale) {
  const base = "/" + path.map(encodeURIComponent).join("/");
  return (
    origin() +
    localPath(locale, base) +
    (page &&
    /^[0-9]{1,6}$/.test(page) &&
    Number(page) > 1 &&
    (!path.length || ["tags", "categories", "archives"].includes(path[0]))
      ? "?page=" + Number(page)
      : "")
  );
}
export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const locale = await readingLocale();
  const labels = await publicLabels(locale);
  const parts = (await params).path ?? [],
    path = locale && locale === parts[0] ? parts.slice(1) : parts,
    [part, slug] = path;
  const [site, a, page] = await Promise.all([
    publicSite(locale),
    part === "posts" && slug ? post(slug) : null,
    loadPage(part, slug),
  ]);
  const d = site.discovery;
  const title =
    page?.seo_title ||
    page?.title ||
    a?.seo_title ||
    a?.title ||
    labels[part] ||
    site.seo_title ||
    site.title;
  const full = part ? searchTitle(site, title) : title;
  const description =
    page?.seo_description ||
    a?.seo_description ||
    a?.summary ||
    site.seo_description ||
    site.description;
  const image = a?.cover || site.share_image_asset_id;
  const images = image ? [origin() + file(image) + "?thumb=1600"] : [];
  const item = page || a;
  const number = (await searchParams).page;
  const url = canonical(path, number, item?.resolved_locale ?? locale);
  return {
    metadataBase: new URL(origin()),
    title: { absolute: full },
    description,
    robots: {
      index: !(
        (item?.resolved_locale !== undefined &&
          item.resolved_locale !== locale) ||
        part === "search" ||
        d?.no_index ||
        page?.no_index ||
        a?.no_index
      ),
      follow: true,
    },
    openGraph: {
      title: full,
      description,
      images,
      url,
      siteName: site.title,
      ...(a
        ? ({
            type: "article",
            publishedTime: a.published_at || undefined,
            tags: a.tags || [],
          } as const)
        : ({ type: "website" } as const)),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: full,
      description,
      images,
    },
    icons: {
      icon: site.icon ? file(site.icon) + "?thumb=160" : "/inkyla.svg",
    },
    alternates: {
      canonical: part === "search" ? undefined : url,
      languages:
        item?.available_locales &&
        Object.fromEntries(
          item.available_locales.map((code) => [
            code,
            canonical(path, number, code),
          ]),
        ),
      types: { "application/rss+xml": localPath(locale, "/rss.xml") },
    },
    verification: part
      ? undefined
      : {
          google: d?.google_verification || undefined,
          other: {
            ...(d?.bing_verification
              ? { "msvalidate.01": d.bing_verification }
              : {}),
            ...(d?.baidu_verification
              ? { "baidu-site-verification": d.baidu_verification }
              : {}),
          },
        },
  };
}
export default async function Blog({ params, searchParams }: Props) {
  const locale = await readingLocale();
  const labels = await publicLabels(locale);
  const parts = (await params).path ?? [],
    path = locale && locale === parts[0] ? parts.slice(1) : parts,
    [part, slug] = path,
    query = await searchParams,
    q = part === "search" ? String(query.q || "").slice(0, 60) : "";
  if (
    path.length > 2 ||
    (part &&
      !["tags", "categories", "archives", "links", "search"].includes(part) &&
      part !== "posts" &&
      part !== "pages") ||
    ((part === "pages" || part === "posts") && !slug) ||
    (slug && ["archives", "search", "links"].includes(part))
  )
    notFound();
  const requestedPage = Math.max(1, parseInt(query.page || "1") || 1);
  const cardsNeeded =
    !part || (!!slug && (part === "categories" || part === "tags"));
  const cardsFor = (n: number) =>
    articleCards(
      (n - 1) * pageSize,
      pageSize,
      part === "categories" ? slug : "",
      part === "tags" ? slug : "",
      locale,
    );
  const [config, all, names, directory, a, firstCards, custom] =
    await Promise.all([
      publicSite(locale),
      catalog(q, part !== "search", locale),
      terms(locale),
      pages(locale),
      part === "posts" ? post(slug) : null,
      cardsNeeded && requestedPage === 1 ? cardsFor(1) : null,
      loadPage(part, slug),
    ]);
  const site = publishedSite(
    config,
    directory,
    await defaultNavigation(locale),
  );

  const shared = !part || ["categories", "tags", "archives"].includes(part);
  const friends =
    (part === "links" && !custom) ||
    (custom?.format === "markdown" && custom.source.includes("{{friends}}")) ||
    (!shared &&
      site.footer_links.some((link) => link.preview && link.url === "/links"))
      ? await friendLinks()
      : [];
  const content = custom ? (
    <PageContent
      page={custom}
      posts={all.map(({ title, slug }) => ({ title, slug }))}
      friendBlock={
        <FriendPage embedded site={site} friends={friends} origin={origin()} />
      }
    />
  ) : null;

  const signedIn = !shared && (await cookies()).has("__Host-kc_session");
  const name = (kind: string, key: string) =>
    names.find((v) => v.kind === kind && v.slug === key)?.name || key;
  const rows =
    slug && part !== "posts" && part !== "pages"
      ? all.filter((a) =>
          part === "tags" ? a.tags?.includes(slug) : a.category === slug,
        )
      : all;
  if (slug && part !== "posts" && part !== "pages" && !rows.length) notFound();
  const total = Math.ceil(rows.length / pageSize),
    page = Math.max(1, Math.min(total, parseInt(query.page || "1") || 1)),
    categories = names.filter(
      (t) => t.kind === "categories" && all.some((a) => a.category === t.slug),
    );
  const visibleRows = cardsNeeded
    ? (firstCards ?? (await cardsFor(page)))
    : rows.slice((page - 1) * pageSize, page * pageSize);
  const postLink = (a: Article) => (
    <Link prefetch={false} key={a.id} href={href(a)} className="issue">
      <Opening />
      <Cover a={a} />
      <div>
        <small>
          <b
            style={{
              color:
                names.find(
                  (t) => t.kind === "categories" && t.slug === a.category,
                )?.color || undefined,
            }}
          >
            {name("categories", a.category) || labels.note}
          </b>{" "}
          {a.tags?.slice(0, 2).map((t) => (
            <span key={t}># {name("tags", t)}</span>
          ))}
        </small>
        <h2>{a.title}</h2>
        <p>
          {a.summary ||
            a.body.replace(/!\[[^\]]*\]\([^)]*\)|[#*_>]/g, "").slice(0, 100)}
        </p>
        <small>
          <CalendarDays size={14} />
          {date(a)}
          <Clock3 size={14} />
          {a.minutes || 1} {labels.minutes}
        </small>
      </div>
    </Link>
  );
  const index = all.findIndex((v) => v.id === a?.id);
  const d = site.discovery;
  const url = canonical(
    path,
    query.page,
    custom?.resolved_locale ?? a?.resolved_locale ?? locale,
  );
  const image = a?.cover || site.share_image_asset_id;
  const detail = custom || a;
  const metadata = part !== "search" && (
    <>
      {locale &&
        detail &&
        detail.requested_locale === locale &&
        detail.resolved_locale === detail.source_locale &&
        detail.source_locale &&
        detail.source_locale !== locale && (
          <TranslationVisit
            kind={custom ? "page" : "article"}
            id={detail.id}
            locale={locale}
          />
        )}
      {d?.ga_enabled && d.measurement_id && (
        <PageAnalytics id={d.measurement_id} />
      )}
      {d?.geo_enabled && !d.no_index && !custom?.no_index && !a?.no_index && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              graph(
                site,
                origin(),
                url,
                custom?.title || a?.title || labels[part] || site.title,
                custom?.seo_description ||
                  a?.seo_description ||
                  site.seo_description ||
                  site.description,
                a,
                image ? origin() + file(image) + "?thumb=1600" : undefined,
              ),
            ).replaceAll("<", "\\u003c"),
          }}
        />
      )}
    </>
  );
  if (custom && standalonePage(custom))
    return (
      <>
        {metadata}
        {content}
      </>
    );
  const counts = new Map<string, number>();
  for (const v of all)
    for (const k of part === "tags" ? v.tags || [] : [v.category])
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
  const pager = (n: number) =>
    "?" +
    new URLSearchParams({ page: String(n), ...(q ? { q } : {}) }) +
    "#articles";
  const listing = (shared || part === "search") && (
    <>
      {!part && (
        <>
          {site.announcement && (
            <div className="announcement">
              <Megaphone size={18} />
              {site.announcement}
            </div>
          )}
          <Mosaic locale={locale} site={site} all={all} names={names} />
        </>
      )}
      <div>
        {!part || (part === "categories" && slug) ? (
          <div className="category-tabs">
            <Link
              prefetch={false}
              aria-current={!part ? "page" : undefined}
              href={localPath(locale, "/")}
              scroll={false}
            >
              {labels.latest}
            </Link>
            {categories.map((t) => (
              <Link
                prefetch={false}
                key={t.slug}
                href={localPath(
                  locale,
                  "/categories/" + encodeURIComponent(t.slug),
                )}
                scroll={false}
                aria-current={t.slug === slug ? "page" : undefined}
              >
                {t.name}
              </Link>
            ))}
          </div>
        ) : (
          <h1 className="section-title">
            {slug ? name(part, slug) : labels[part] || labels.latest}
            <small>{new Intl.NumberFormat(locale).format(rows.length)}</small>
          </h1>
        )}
        {part === "search" && (
          <form className="lookup">
            <input
              placeholder={labels.searchPosts + "…"}
              aria-label={labels.searchPosts}
              name="q"
              defaultValue={q}
              maxLength={60}
            />
            <button aria-label={labels.search}>
              <Search />
            </button>
          </form>
        )}
        {part === "archives" ? (
          <div className="timeline">
            {rows.map((v, i) => (
              <div key={v.id}>
                {date(rows[i - 1] || v).slice(0, 7) !== date(v).slice(0, 7) ||
                !i ? (
                  <h2 className="my-6" id={date(v).slice(0, 7)}>
                    {date(v).slice(0, 7)}
                  </h2>
                ) : null}
                <Link prefetch={false} className="archive" href={href(v)}>
                  {date(v)} {v.title}
                  <ArrowUpRight size={17} />
                </Link>
              </div>
            ))}
            {!rows.length && labels.noPosts}
          </div>
        ) : !slug && ["categories", "tags"].includes(part) ? (
          <div className="chips directory">
            {Array.from(counts, ([k, n]) => (
              <Link
                prefetch={false}
                key={k}
                style={{
                  color: colorFor(
                    k,
                    names.find((t) => t.kind === part && t.slug === k)?.color,
                  ),
                }}
                href={localPath(
                  locale,
                  "/" + part + "/" + encodeURIComponent(k),
                )}
              >
                {name(part, k)} · {n}
              </Link>
            ))}
            {!counts.size && labels.empty}
          </div>
        ) : (
          <>
            <section className="issues" id="articles">
              {visibleRows.map(postLink)}
            </section>
            {!rows.length && (
              <div className="empty">
                {q ? (
                  labels.none
                ) : (
                  <div className="journal-start">
                    <span aria-hidden="true">✳</span>
                    <h2>{labels.unpublished}</h2>
                    <p>{labels.explanation}</p>
                  </div>
                )}
              </div>
            )}
            <Pagination
              locale={locale}
              page={page}
              total={total}
              href={pager}
            />
          </>
        )}
      </div>
    </>
  );
  if (shared) {
    const feed = (
      <>
        {metadata}
        {listing}
      </>
    );
    return locale ? <HomeLayout>{feed}</HomeLayout> : feed;
  }
  return (
    <BlogShell
      site={site}
      signedIn={signedIn}
      slug={a?.slug}
      all={
        q &&
        site.footer_links.some(
          (l) => l.preview && (l.url === "/" || l.url === "/archives"),
        )
          ? await catalog("", false, locale)
          : all
      }
      names={names}
      directory={directory}
      friends={friends}
    >
      {metadata}
      {part === "links" && !custom ? (
        <FriendPage site={site} friends={friends} origin={origin()} />
      ) : custom ? (
        content
      ) : a ? (
        <div className="story">
          <article>
            <small>
              {site.nickname || site.title} · {date(a)} ·{" "}
              {Math.max(1, Math.ceil(a.body.length / 450))} {labels.minutes}{" "}
              {a.category && (
                <Link
                  prefetch={false}
                  href={localPath(
                    locale,
                    "/categories/" + encodeURIComponent(a.category),
                  )}
                >
                  {name("categories", a.category)}
                </Link>
              )}
            </small>
            <h1>{a.title}</h1>
            <p className="intro">{a.summary}</p>
            {a.cover && <Cover a={a} hero />}
            <Markdown
              source={a.body}
              publicOnly
              posts={all.map(({ slug, title }) => ({ slug, title }))}
            />
            <div className="chips">
              {a.tags?.map((t) => (
                <Link
                  prefetch={false}
                  key={t}
                  style={{
                    color: colorFor(
                      t,
                      names.find((n) => n.kind === "tags" && n.slug === t)
                        ?.color,
                    ),
                  }}
                  href={localPath(locale, "/tags/" + encodeURIComponent(t))}
                >
                  # {name("tags", t)}
                </Link>
              ))}
            </div>
            <nav className="neighbors">
              {all[index + 1] && (
                <Link prefetch={false} href={href(all[index + 1])}>
                  <Cover a={all[index + 1]} />
                  {labels.older} · {all[index + 1].title}
                </Link>
              )}
              {index > 0 && (
                <Link prefetch={false} href={href(all[index - 1])}>
                  <Cover a={all[index - 1]} />
                  {labels.newer} · {all[index - 1].title}
                </Link>
              )}
            </nav>
            {a.category &&
              all.some((v) => v.id !== a.id && v.category === a.category) && (
                <section className="also">
                  <h3>{labels.related}</h3>
                  <div>
                    {all
                      .filter((v) => v.id !== a.id && v.category === a.category)
                      .slice(0, 2)
                      .map((v) => (
                        <Link
                          prefetch={false}
                          key={v.id}
                          className="recent"
                          href={href(v)}
                        >
                          <Cover a={v} />
                          {v.title}
                        </Link>
                      ))}
                  </div>
                </section>
              )}
            <Discussion
              owner={{
                display_name: site.nickname || site.title,
                username: "",
                avatar: site.avatar ? file(site.avatar) : "",
                bio: site.bio,
                website: site.website,
                website_name: site.title,
                links: [],
              }}
              signedIn={signedIn}
              slug={a.slug}
              closed={site.closed || a.closed}
            />
          </article>
          <ReadingTools links={headings(a.body)} />
        </div>
      ) : (
        <div className="feed">{listing}</div>
      )}
    </BlogShell>
  );
}

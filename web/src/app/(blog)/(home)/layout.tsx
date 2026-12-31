import { defaultNavigation } from "@/lib/i18n/reading-server";
import { resolveHero } from "@site/page-layout";
import { deploymentMotion } from "@site/motion-deployment";
import { cookies } from "next/headers";
import { BlogShell } from "@/components/blog-shell";
import { Rail } from "@/components/blog-home";
import { HomeHero } from "@/components/home-hero";
import { FriendPage } from "@/components/friends";
import { PageContent } from "@/components/page-content";
import { defaultHero, heroSlug } from "@/lib/home-hero";
import { publishedSite } from "@/lib/pages";
import {
  catalog,
  terms,
  friendLinks,
  origin,
  pages,
  publicPage,
  publicSite,
  PublicAPIError,
} from "@/lib/api/public";

import { readingLocale } from "@/lib/i18n/reading-server";
export default async function HomeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await readingLocale();
  const [config, directory, all, names, jar, library] = await Promise.all([
    publicSite(locale),
    pages(locale),
    catalog("", true, locale),
    terms(locale),
    cookies(),
    deploymentMotion(process.env.KNOWLEDGE_CORE_HOME_MOTION),
  ]);
  const site = publishedSite(
    config,
    directory,
    await defaultNavigation(locale),
  );
  async function publishedHero(slug: string) {
    try {
      return await publicPage(slug, locale);
    } catch (error) {
      if (error instanceof PublicAPIError && error.status === 404) return null;
      throw error;
    }
  }
  const hero = directory.some((p) => p.slug === heroSlug)
    ? await publishedHero(heroSlug)
    : null;
  const display = await resolveHero(hero, directory, publishedHero);
  const page =
    display ??
    defaultHero(site.title, site.subtitle, site.home_background_asset_id);
  const markdown = page.format === "markdown";
  return (
    <HomeHero
      library={library}
      settings={site.home_motion}
      animations={site.home_animations ?? true}
      intro={
        <PageContent
          page={page}
          hero
          posts={
            markdown
              ? all.map(({ title, slug }) => ({ title, slug }))
              : undefined
          }
          friendBlock={
            markdown &&
            page.source.includes("{{friends}}") && (
              <FriendPage
                embedded
                site={site}
                friends={await friendLinks()}
                origin={origin()}
              />
            )
          }
        />
      }
    >
      <BlogShell
        shared
        site={site}
        all={all}
        names={names}
        directory={directory}
        signedIn={jar.has("__Host-kc_session")}
        friends={
          site.footer_links.some(
            (link) => link.preview && link.url === "/links",
          )
            ? await friendLinks()
            : []
        }
      >
        <div className="feed">
          <div>{children}</div>
          <Rail locale={locale} site={site} all={all} names={names} />
        </div>
      </BlogShell>
    </HomeHero>
  );
}

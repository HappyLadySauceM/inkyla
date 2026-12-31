import { MediaImage } from "@/components/media-image";
import { CoreMark } from "./brand";
import type { Article, Site, Term, PageSummary, Friend } from "@/lib/api/types";
import { HomeHeader } from "./home-hero";
import { NavigationLink, SiteNavigation } from "./site-navigation";
import { ReaderMenu } from "./reader-menu";
import { ThemeToggle } from "./theme-toggle";
import { SiteFooter } from "./site-footer";
import { Chat } from "@site/chat";
import { QuickSearch } from "./reading-tools";
import { file } from "@/lib/media/url";

import { ReadingLanguage } from "./reading-language";
import { readingLocale } from "@/lib/i18n/reading-server";
import { languages } from "@/lib/api/public";
import { auth } from "@/lib/i18n/catalogs";
export async function BlogShell({
  site,
  all,
  names,
  directory,
  friends,
  signedIn,
  slug,
  shared = false,
  children,
}: {
  site: Site;
  all: Article[];
  names: Term[];
  directory: PageSummary[];
  friends: Friend[];
  signedIn: boolean;
  slug?: string;
  shared?: boolean;
  children: React.ReactNode;
}) {
  const [locale, settings] = await Promise.all([readingLocale(), languages()]);
  const Header = shared ? HomeHeader : "header";
  return (
    <div className={shared ? "journal with-hero" : "journal"}>
      <Header>
        <NavigationLink className="wordmark" href="/">
          {!site.logo_asset_id && <CoreMark />}
          {site.logo_asset_id && (
            <MediaImage
              width={34}
              height={34}
              src={file(site.logo_asset_id)}
              alt=""
            />
          )}
          {site.title}
        </NavigationLink>
        <SiteNavigation links={site.navigation ?? []} />
        <div className="reader-actions flex items-center gap-1">
          <div className="grid shrink-0 place-items-center">
            <ReaderMenu signedIn={signedIn} />
          </div>
          <Chat key={locale} locale={locale} slug={slug} />
          <QuickSearch />
          {locale && settings.enabled.length > 1 && (
            <ReadingLanguage
              signedIn={signedIn}
              locale={locale}
              enabled={settings.enabled}
              label={(await auth.get(locale))("language")}
            />
          )}
          <ThemeToggle locale={locale} />
        </div>
      </Header>
      <main id="feed">{children}</main>
      <footer>
        <SiteFooter
          articles={all.slice(0, 3).map(({ slug, title }) => ({ slug, title }))}
          terms={names}
          pages={directory}
          friends={friends.map(({ id, name, url }) => ({ id, name, url }))}
          site={site}
        />
      </footer>
    </div>
  );
}

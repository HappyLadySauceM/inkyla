import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
import "@/styles/blog/journal.css";
import "@/styles/blog/reading.css";
import "@/styles/blog/home.css";
import "@/styles/admin/shell.css";
import "@/styles/admin/overview.css";
import "@/styles/admin/settings.css";
import "@/styles/admin/panels.css";
import "@/styles/admin/controls.css";
import "@/styles/editor/notebook.css";
import "@/styles/forms.css";
import "@/styles/editor/source.css";

export const metadata: Metadata = {
  title: {
    default: "inkyla",
    template: "%s · inkyla",
  },
  description: "个人博客。",
  icons: { icon: "/inkyla.svg" },
  robots: { index: false, follow: false },
};
import { InitialLanguage } from "@/lib/i18n/initial";
import { common, reader, auth, navigation } from "@/lib/i18n/catalogs";
import { authLocale } from "@/lib/i18n/auth-server";
import { readingLocale } from "@/lib/i18n/reading-server";
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const blog = await readingLocale();
  const locale = blog ?? (await authLocale());
  const [shared, reading, access, nav] = await Promise.all([
    common.get(locale),
    blog ? reader.get(locale) : undefined,
    blog ? undefined : auth.get(locale),
    blog ? navigation.get(locale) : undefined,
  ]);
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <InitialLanguage
          initial={{
            locale,
            common: shared.labels,
            reader: reading?.labels,
            auth: access?.labels,
            navigation: nav?.labels,
          }}
        >
          <Providers>{children}</Providers>
        </InitialLanguage>
      </body>
    </html>
  );
}

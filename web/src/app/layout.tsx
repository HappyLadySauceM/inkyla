import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
import "./journal.css";
import "./desk.css";
import "./notebook.css";

export const metadata: Metadata = {
  title: {
    default: "inkyla",
    template: "%s · inkyla",
  },
  description: "个人博客。",
  icons: { icon: "/inkyla.svg" },
  robots: { index: false, follow: false },
};
import { readingLocale } from "@/lib/i18n/reading-server";
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang={(await readingLocale()) ?? "zh-CN"} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

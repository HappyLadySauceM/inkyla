"use client";
import { useCommonText } from "@/lib/i18n/common";
import Link from "next/link";
export default function NotFound() {
  const ui = useCommonText();
  return (
    <main className="mx-auto max-w-xl px-6 py-16 my-24 text-center bg-card border rounded-2xl shadow-sm">
      <p className="text-6xl font-bold text-primary">404</p>
      <h1 className="my-4 text-2xl font-semibold">{ui("articleNotFound")}</h1>
      <p className="mb-8 text-muted-foreground">
        {ui("theLinkMayBeIncorrectOrTheArticle")}
      </p>
      <Link href="/" className="text-primary underline underline-offset-4">
        {ui("backToBlog")}
      </Link>
    </main>
  );
}

"use client";
import { useCommonText } from "@/lib/i18n/common";
import Link from "next/link";
export default function BlogError({ reset }: { reset: () => void }) {
  const ui = useCommonText();
  return (
    <main className="mx-auto max-w-lg rounded-2xl border bg-card my-24 p-10 text-center">
      <h1 className="text-xl font-bold">{ui("cannotLoadTheArticle")}</h1>
      <p className="my-5 text-muted-foreground">
        {ui("checkYourConnectionAndTryAgainLater")}
      </p>
      <button className="solid mr-4" onClick={reset}>
        {ui("reload")}
      </button>
      <Link href="/">{ui("backHome")}</Link>
    </main>
  );
}

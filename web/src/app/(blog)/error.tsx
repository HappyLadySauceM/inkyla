"use client";
import { useCommonText } from "@/lib/i18n/common";
import Link from "next/link";
export default function BlogError({ reset }: { reset: () => void }) {
  const ui = useCommonText();
  return (
    <main className="mx-auto max-w-lg rounded-2xl border bg-card my-24 p-10 text-center">
      <h1 className="text-xl font-bold">{ui("暂时无法加载文章")}</h1>
      <p className="my-5 text-muted-foreground">
        {ui("请检查网络连接，稍后重试。")}
      </p>
      <button className="solid mr-4" onClick={reset}>
        {ui("重新加载")}
      </button>
      <Link href="/">{ui("返回首页")}</Link>
    </main>
  );
}

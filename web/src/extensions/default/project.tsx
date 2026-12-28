"use client";
import { useCommonText } from "@/lib/i18n/common";
export function ProjectFrame({
  title,
}: {
  source: string;
  title: string;
  height: string;
  heroInput: string;
  preview: boolean;
}) {
  const ui = useCommonText();
  return (
    <p role="status">
      {title} · {ui("此构建未包含项目播放器，请使用官方发行版。")}
    </p>
  );
}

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
      {title} · {ui("thisBuildLacksTheProjectPlayerUseThe")}
    </p>
  );
}

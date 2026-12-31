"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Asset } from "@/lib/api/types";
export const MiB = 1024 * 1024;
export const gridPageSize = 12;
export const kinds = {
  image: "图片",
  document: "文档",
  archive: "压缩包",
  other: "其他",
};
export function useFiles(
  userID: string | undefined,
  q: string,
  kind: string,
  visibility: string,
  offset: number,
  limit = gridPageSize + 1,
  articleID?: string,
) {
  const params = new URLSearchParams({
    ...(articleID ? { article_id: articleID } : {}),
    q,
    kind,
    visibility,
    offset: String(offset),
    limit: String(limit),
  }).toString();
  return useQuery({
    queryKey: ["files", userID, params],
    enabled: !!userID,
    staleTime: articleID ? 0 : 15_000,
    queryFn: ({ signal }) => api<Asset[]>("/admin/files?" + params, { signal }),
  });
}

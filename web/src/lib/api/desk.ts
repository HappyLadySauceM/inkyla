"use client";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { Term } from "./types";
export function readerListPath(
  q = "",
  status = "",
  sort = "newest",
  offset = 0,
) {
  return (
    "/admin/users?" +
    new URLSearchParams({ q, status, sort, offset: String(offset) })
  );
}
const coverList = "/admin/articles?page=1&compact=1&covers=1&";
export function invalidateMedia(client: QueryClient) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] === "files" ||
      queryKey[0] === "/admin/dashboard" ||
      String(queryKey[0]).startsWith(coverList),
  });
}
export function articleListPath(filters: Record<string, string>, page: number) {
  return (
    coverList +
    "limit=10&offset=" +
    page * 10 +
    "&" +
    new URLSearchParams(filters)
  );
}
const taxonomy = ["/blog/terms", "/admin/dashboard"];
const initialQueries: Record<string, string[]> = {
  links: ["/admin/links"],
  pages: ["/admin/pages"],
  users: [readerListPath()],
  tags: taxonomy,
  categories: taxonomy,
  posts: [
    "/blog/terms",
    articleListPath({ q: "", status: "", category: "", tag: "", sort: "" }, 0),
  ],
  comments: ["/admin/comments?page=1&limit=10&status=pending&offset=0"],
  "": [
    "/admin/dashboard",
    "/blog/terms",
    "/admin/articles?page=1&compact=1&limit=5",
    "/admin/comments?page=1&status=pending&limit=4",
  ],
};
const lists = new Set(Object.values(initialQueries).flat());
function deskQuery<T>(path: string) {
  return {
    queryKey: [path],
    staleTime: lists.has(path)
      ? 15_000
      : /^\/admin\/pages\/[^/?]+$/.test(path)
        ? 2000
        : 0,
    queryFn: ({ signal }: { signal: AbortSignal }) => api<T>(path, { signal }),
  };
}
export function loadPageForEdit(client: QueryClient, id: string) {
  const query = deskQuery("/admin/pages/" + id);
  // An editor takes its initial state once. Discard expired drafts before navigation.
  // 编辑器仅在挂载时读取初值，导航前移除过期草稿。
  const state = client.getQueryState(query.queryKey);
  if (
    state?.fetchStatus === "idle" &&
    (state.isInvalidated || Date.now() - state.dataUpdatedAt >= query.staleTime)
  )
    client.removeQueries({
      queryKey: query.queryKey,
      exact: true,
      type: "inactive",
    });
  void client.prefetchQuery(query);
}
export function prefetchSection(client: QueryClient, section: string) {
  for (const path of initialQueries[section] ?? [])
    void client.prefetchQuery(deskQuery(path));
}
export function useData<T>(path: string, enabled = true) {
  return useQuery({ ...deskQuery<T>(path), enabled });
}

export function useTerms() {
  return useData<Term[]>("/blog/terms");
}
export function useStats() {
  return useData<{
    published: number;
    drafts: number;
    pending: number;
    pending_links: number;
    media: number;
    trend: Record<string, number>;
    categories: Record<string, number>;
    tags: Record<string, number>;
  }>("/admin/dashboard");
}

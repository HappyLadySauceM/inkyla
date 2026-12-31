import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import {
  articleListPath,
  invalidateMedia,
  loadPageForEdit,
  prefetchSection,
} from "./desk";

it("invalidates files, covers and counts while preserving the active draft", async () => {
  const client = new QueryClient();
  const draft = ["article", "draft"];
  const affected = [
    ["files", "owner"],
    [articleListPath({}, 0)],
    ["/admin/dashboard"],
  ];
  for (const key of [...affected, draft]) client.setQueryData(key, {});
  await invalidateMedia(client);
  for (const key of affected)
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(draft)?.isInvalidated).toBe(false);
  client.clear();
});

it("prefetches the same post list and discards stale page data before editing", () => {
  const client = new QueryClient();
  const fetch = vi.spyOn(client, "prefetchQuery").mockResolvedValue(undefined);
  prefetchSection(client, "posts");
  expect(fetch).toHaveBeenCalledWith(
    expect.objectContaining({
      queryKey: [
        articleListPath(
          { q: "", status: "", category: "", tag: "", sort: "" },
          0,
        ),
      ],
      staleTime: 15000,
    }),
  );
  const key = ["/admin/pages/about"];
  client.setQueryData(key, {}, { updatedAt: Date.now() - 5000 });
  loadPageForEdit(client, "about");
  expect(client.getQueryData(key)).toBeUndefined();
  expect(fetch).toHaveBeenLastCalledWith(
    expect.objectContaining({ queryKey: key }),
  );
  client.clear();
});

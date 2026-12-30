import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { defaultHero } from "@/lib/home-hero";
import { usePageEditor } from "./page-editor";
import { standalonePage } from "./page-layout";

it("普通页面和首页大屏均可编辑，独立布局仅用于首页大屏", async () => {
  const hero = defaultHero("首页");
  const { result, rerender } = await act(async () =>
    renderHook(usePageEditor, {
      initialProps: hero,
    }),
  );
  await waitFor(() => expect(result.current).not.toBeNull());
  expect(result.current).toMatchObject({
    canLink: false,
    canHost: false,
    canStandalone: true,
    publishReady: true,
    locked: false,
  });
  expect(standalonePage(hero)).toBe(true);
  const page = { ...hero, slug: "portfolio" };
  rerender(page);
  expect(standalonePage(page)).toBe(false);
  expect(result.current).toMatchObject({ locked: true, publishReady: false });
  for (const format of ["html", "markdown"] as const) {
    rerender({ ...page, layout: "site", format });
    expect(result.current).toMatchObject({
      locked: false,
      publishReady: true,
      canStandalone: false,
    });
  }
  for (const format of ["bundle", "hero-link"] as const) {
    rerender({ ...hero, format });
    expect(result.current).toMatchObject({ locked: true, publishReady: false });
  }
});

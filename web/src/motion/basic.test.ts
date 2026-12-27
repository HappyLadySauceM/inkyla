import { afterEach, expect, it } from "vitest";
import {
  motionChoices,
  verifiedMotion,
} from "@/extensions/default/motion-registry";
import { parseOptions } from "@/extensions/default/desk-options";
import { previewKey, previewSettings } from "./settings";
import { basicDesk } from "./basic-desk";
import minimal from "./minimal";

afterEach(() => {
  sessionStorage.removeItem(previewKey);
  history.replaceState(null, "", "/");
});

it("exposes exactly four native effects even with a stale feature flag", async () => {
  const choices = motionChoices("home", true);
  expect(choices.map(({ id }) => id)).toEqual([
    "minimal",
    "inkyla:soft-zoom",
    "inkyla:ink-wipe",
    "inkyla:page-turn",
  ]);
  expect(motionChoices("desk")).toEqual(choices);
  const factories = new Set();
  for (const { id } of choices) {
    const create = await verifiedMotion(id);
    factories.add(create);
    const hero = document.createElement("section");
    const header = document.createElement("header");
    const effect = create({
      stage: document.createElement("div"),
      hero,
      header,
    });
    for (const direction of [true, false]) {
      effect.transition(direction, [])(0.5, 200);
      expect(header.style.opacity).toBe("0");
      effect.release();
      expect(hero.style.cssText).toBe("");
      expect(header.style.cssText).toBe("");
    }
    expect(
      parseOptions(JSON.stringify({ library: id, duration: 800 }), true),
    ).toEqual({ library: id });
    expect(basicDesk(id)).toBeTypeOf("function");
  }
  expect(factories.size).toBe(4);
});

it("falls back for saved advanced effects and rejects injected previews", async () => {
  const library = "character-assembly";
  expect(parseOptions(JSON.stringify({ library }), true)).toEqual({
    library: "minimal",
  });
  expect(await verifiedMotion(library)).toBe(minimal);
  expect(
    await verifiedMotion("minimal", { library: "legacy", duration: 800 }),
  ).toBe(minimal);
  history.replaceState(null, "", "/?" + previewKey + "=1");
  for (const value of [
    { library },
    { library: "minimal", stagger: 0 },
    { library: "minimal", duration: 700 },
    { library: "minimal", packages: [{ id: "legacy" }] },
  ]) {
    sessionStorage.setItem(
      previewKey,
      JSON.stringify({ packages: [], ...value }),
    );
    await expect(
      verifiedMotion("minimal", previewSettings()),
    ).rejects.toThrow();
  }
});

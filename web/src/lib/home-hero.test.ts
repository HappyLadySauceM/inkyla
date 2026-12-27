import { expect, it } from "vitest";
import { defaultHero } from "./home-hero";

it("uses the valley for existing sites and after clearing the background", () => {
  expect(defaultHero("Site").source).toContain('src="/hero-valley.webp"');
  expect(defaultHero("Site", "", "").source).toBe(defaultHero("Site").source);
});

it("changes only the default hero image for a selected public asset", () => {
  const id = "3ef9ef8b-7faa-45f9-909d-542df335374c";
  const original = defaultHero("A & B", "<hello>");
  const selected = defaultHero("A & B", "<hello>", id);
  expect(selected.source).toBe(
    original.source.replace("/hero-valley.webp", `/api/v1/files/${id}/bytes`),
  );
});

it("rejects arbitrary URLs and HTML in the image field", () => {
  for (const value of ["https://example.com/p.png", 'x" onload="alert(1)']) {
    expect(defaultHero("Site", "", value)).toEqual(defaultHero("Site"));
  }
});

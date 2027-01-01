import { expect, it } from "vitest";
import { file } from "./url";

it("keeps the media id in a single path segment", () => {
  expect(file("a/b ?#%")).toBe("/api/v1/files/a%2Fb%20%3F%23%25/bytes");
});

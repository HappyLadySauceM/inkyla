import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ListThumbnail } from "./media-image";

test("list reuse respects public generation, size and freshness", () => {
  const show = (version: number, width = 62, scope = "") => {
    const view = render(
      <ListThumbnail
        width={width}
        height={42}
        src={`/api/v1/${scope}files/test-file/bytes?v=${version}`}
        alt="thumbnail"
      />,
    );
    const img = view.container.querySelector("img")!;
    Object.defineProperty(img, "naturalWidth", { value: 160 });
    img.dataset.ready = "";
    view.unmount();
    return img;
  };
  const clock = vi.spyOn(performance, "now");
  try {
    clock.mockReturnValue(10);
    const first = show(1);
    expect(show(1)).toBe(first);
    expect(show(1, 380)).not.toBe(first);
    expect(show(2)).not.toBe(first);
    expect(show(1, 62, "admin/")).not.toBe(show(1, 62, "admin/"));
    clock.mockReturnValue(59_999);
    expect(show(1)).toBe(first);
    clock.mockReturnValue(60_011);
    expect(show(1)).not.toBe(first);
  } finally {
    clock.mockRestore();
  }
});

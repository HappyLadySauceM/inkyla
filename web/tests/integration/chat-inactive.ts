import { expect, type Page } from "@playwright/test";

export const chatFlow = {
  async configure(p: Page) {
    await expect(p.getByLabel("对话模型")).toHaveCount(0);
    await expect(p.getByRole("switch", { name: "开启公开问答" })).toHaveCount(
      0,
    );
  },
  async visit(p: Page) {
    const config = await p.request.get("/api/v1/blog/ai/config");
    expect((await config.json()).data.enabled).toBe(false);
    await expect(p.getByLabel("AI 问答", { exact: true })).toHaveCount(0);
  },
  async checkUsage(p: Page) {
    await expect(p.locator(".monitor-trio")).not.toContainText("站内问答");
  },
};

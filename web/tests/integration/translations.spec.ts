import { expect, test } from "@playwright/test";

test("公开译文、语言前缀、独立订阅和同步撤回", async ({ page }) => {
  await page.goto("/admin/settings");
  await page.getByLabel("用户名或邮箱").fill("owner@example.com");
  await page
    .getByLabel("密码", { exact: true })
    .fill("Test-owner-password-2026!");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/admin\/settings/);
  const api = page.request;
  const csrf = (await (await api.get("/api/v1/auth/csrf")).json()).data.token;
  const write = async (path: string, data: object, method = "PUT") => {
    const result = await api.fetch("/api/v1/admin/" + path, {
      method,
      data,
      headers: { Origin: new URL(page.url()).origin, "X-CSRF-Token": csrf },
    });
    const value = await result.json();
    expect(result.ok(), value.message).toBeTruthy();
    return value.data;
  };
  const a = await write(
    "articles",
    { slug: "polyglot", title: "多语言测试", body: "原文段落", tags: [] },
    "POST",
  );
  const base = "articles/" + a.id;
  await write(base + "/publish", { expected_revision: 1 }, "POST");
  const settings = (await (await api.get("/api/v1/admin/languages")).json())
    .data;
  await page.goto("/admin/posts");
  const row = page.getByRole("row").filter({ hasText: "多语言测试" });
  await expect(row.getByRole("button", { name: "AI 翻译" })).toBeEnabled();
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "多语言", exact: true }).click();
  await page.getByRole("button", { name: /管理语言/ }).click();
  const english = page.getByRole("checkbox", { name: "English" });
  if (!(await english.isChecked())) await english.click();
  await expect(english).toBeChecked();
  await page.getByRole("button", { name: "保存语言设置" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "站点内容翻译" })).toHaveCount(
    0,
  );
  await page.goto("/admin/posts");
  await expect(row.getByRole("link")).toHaveAttribute(
    "href",
    "/admin/posts/" + a.id,
  );
  await row.getByRole("button", { name: "文章 · 翻译" }).click();
  await expect(page.locator(".translation-blank svg")).toBeVisible();
  await expect(page.getByRole("dialog").locator("textarea")).toHaveCount(0);
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "文章属性" }),
  ).toBeVisible();
  await expect(page.getByText("对照原文")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await row.getByRole("checkbox").check();
  await expect(
    page.getByRole("button", { name: "批量翻译" }).locator("svg").first(),
  ).toBeVisible();
  await row.getByRole("button", { name: "文章属性" }).click();
  await expect(page).toHaveURL(/admin\/posts$/);
  const panel = page.getByRole("dialog", { name: "文章属性" });
  await panel.getByPlaceholder("为读者写一段简短介绍…").fill("仅修改属性");
  await panel.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(panel).toHaveCount(0);
  const saved = (await (await api.get("/api/v1/admin/" + base)).json()).data;
  expect(saved).toMatchObject({
    body: "原文段落",
    summary: "仅修改属性",
    published_revision: 1,
  });
  await row.getByRole("button", { name: "文章属性" }).click();
  await page.getByText("手动翻译", { exact: true }).click();
  await page.getByLabel("译文标题").fill("Local test");
  await page.getByLabel("译文正文").fill("English text");
  await page.getByRole("button", { name: "保存译文草稿" }).click();
  await expect(
    page.getByRole("button", { name: "发布译文", exact: true }),
  ).toBeEnabled();
  const updated = (await (await api.get("/api/v1/admin/languages")).json())
    .data;
  expect(await (await api.get("/en/rss.xml")).text()).not.toContain(
    "Local test",
  );
  await page.getByRole("button", { name: "发布译文", exact: true }).click();
  await expect(page.getByText("第 1 版已发布")).toBeVisible();
  await page.goto("/admin/posts");
  await row.getByRole("button", { name: "文章 · 翻译" }).click();
  await expect(page.locator(".translation-paper article")).toContainText(
    "English text",
  );
  await expect(page.getByRole("dialog").locator("textarea")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await write("languages", { ...updated, primary: "en" });
  const legacy = await api.get("/posts/polyglot?from=rss", { maxRedirects: 0 });
  expect(legacy.status()).toBe(308);
  expect(legacy.headers().location).toContain("/zh-CN/posts/polyglot?from=rss");
  const detected = await api.get("/", {
    maxRedirects: 0,
    headers: { "Accept-Language": "en-US" },
  });
  expect(detected.headers().location).toMatch(/\/en$/);
  expect((await api.get("/ja/posts/polyglot")).status()).toBe(404);
  await page.goto("/en");
  await page.locator(".home-stage[data-ready] .hero-down").click();
  await expect(page.locator(".journal.with-hero")).toBeVisible();
  await expect(
    page.locator('a[href="/en/posts/polyglot"]').first(),
  ).toBeVisible();
  await page.goto("/en/posts/polyglot?from=link#feed");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("English text").first()).toBeVisible();
  await expect(page.locator(".discussion h2")).toHaveText("Comments");
  await expect(page.getByLabel("Comment text")).toBeAttached();
  await expect(page.locator(".read-actions")).toContainText("Copy link");
  await expect(page.locator(".footer-base")).toContainText("Powered by inkyla");
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
    "href",
    /\/en\/posts\/polyglot$/,
  );
  await expect(page.locator('link[hreflang="zh-CN"]')).toHaveAttribute(
    "href",
    /\/zh-CN\/posts\/polyglot$/,
  );
  const beforeSwitch = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole("combobox", { name: "Language" }).selectOption("zh-CN");
  await expect(page).toHaveURL(/zh-CN\/posts\/polyglot\?from=link#feed/);
  await expect(page.getByText("原文段落").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(beforeSwitch);
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
    "href",
    /\/zh-CN\/posts\/polyglot$/,
  );
  const prefs = async () =>
    (await (await api.get("/api/v1/users/me/languages")).json()).data;
  expect((await prefs()).reading).toBe("zh-CN");
  await page.goto("/admin/settings");
  await page.locator(".desk-body > header select").selectOption("en");
  await expect(
    page.getByRole("link", { name: "Site settings" }).first(),
  ).toBeVisible();
  expect(await prefs()).toEqual({ reading: "zh-CN", admin: "en" });
  await page.setViewportSize({ width: 375, height: 812 });
  const tabs = page.locator("[data-settings-tabs] [data-desk-ink]");
  await expect(tabs).toHaveCount(9);
  expect(
    await tabs.evaluateAll((nodes) =>
      nodes
        .filter((node) => node.scrollWidth > node.clientWidth + 1)
        .map((node) => node.textContent),
    ),
  ).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await expect(page.locator(".desk-body > header select")).toHaveValue("en");
  await expect(
    page.getByText("Site name", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/admin/posts/new");
  await expect(page.getByLabel("Post title", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save draft", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Publish post", exact: true }),
  ).toBeVisible();
  const language = page.locator(".desk-body > header select");
  const draft = "Text • 未发布";
  await page.locator(".bn-editor p").first().click();
  await page.keyboard.insertText(draft);
  const editor = page.locator(".bn-editor");
  const original = await editor.elementHandle();
  await page.keyboard.press("ArrowLeft");
  const selection = () =>
    editor.evaluate((node) => {
      const range = node.ownerDocument.getSelection();
      return [range?.anchorOffset, range?.focusOffset, range?.toString()];
    });
  await language.focus();
  await language.selectOption("zh-CN");
  await expect(language).toHaveValue("zh-CN");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(editor).toBeFocused();
  expect(await selection()).toEqual([draft.length - 1, draft.length - 1, ""]);
  await page.keyboard.press("Shift+ArrowLeft");
  const selected = [draft.length - 1, draft.length - 2, "发"];
  expect(await selection()).toEqual(selected);
  for (const [code, save] of [
    ["zh-TW", "儲存草稿"],
    ["ja", "下書きを保存"],
    ["ko", "초안 저장"],
    ["fr", "Enregistrer le brouillon"],
    ["de", "Entwurf speichern"],
    ["es", "Guardar borrador"],
    ["pt", "Salvar rascunho"],
    ["ru", "Сохранить черновик"],
    ["zh-CN", "保存草稿"],
  ] as const) {
    await language.focus();
    await language.selectOption(code);
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(
      page.getByRole("button", { name: save, exact: true }),
    ).toBeVisible();
    await expect(editor).toContainText(draft);
    expect(
      await editor.evaluate((node, first) => node === first, original),
    ).toBe(true);
    await expect(editor).toBeFocused();
    expect(await selection()).toEqual(selected);
  }
  await page.keyboard.insertText("X");
  await expect(editor).toHaveText("Text • 未X布");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText(draft);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText("");
  const placeholder = () =>
    editor
      .locator(".bn-block-content")
      .first()
      .evaluate((node) => getComputedStyle(node, "::after").content);
  await expect.poll(placeholder).toContain("命令");
  await language.focus();
  await language.selectOption("ja");
  await expect.poll(placeholder).toContain("コマンド");
  await expect(editor).toBeFocused();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(editor).toHaveText(draft);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(page.locator(".bn-suggestion-menu")).toContainText("見出し１");
  await page.keyboard.press("Escape");
  await language.focus();
  await language.selectOption("zh-CN");
  await expect(page.locator(".desk-body > header select")).toHaveValue("zh-CN");
  await page.context().clearCookies({ name: "inkyla-reading-language" });
  expect(
    (
      await api.get("/", {
        maxRedirects: 0,
        headers: { "Accept-Language": "en" },
      })
    ).headers().location,
  ).toMatch(/\/zh-CN$/);
  const feed = await (await api.get("/en/rss.xml")).text();
  expect(feed).toContain(a.id + ":en");
  expect(feed).toContain("/en/posts/polyglot");
  expect(await (await api.get("/zh-CN/rss.xml")).text()).not.toContain(
    "Local test",
  );
  expect(await (await api.get("/sitemap.xml")).text()).toContain(
    "/en/posts/polyglot",
  );
  const current = (await (await api.get("/api/v1/admin/" + base)).json()).data;
  await write(
    base + "/unpublish",
    { expected_version: current.version },
    "POST",
  );
  expect((await api.get("/posts/polyglot", { maxRedirects: 0 })).status()).toBe(
    404,
  );
  expect(await (await api.get("/en/rss.xml")).text()).not.toContain(
    a.id + ":en",
  );
  await write("languages", { ...settings, version: updated.version + 1 });
});

import { agentFlow } from "./ai-flow";
import { test, expect, type Page, type Locator } from "@playwright/test";
const particlesEnabled = process.env.INKYLA_E2E_PRO === "1";
const defaultMotion = particlesEnabled ? "character-assembly" : "minimal";

async function expectHomeTurn(stage: Locator) {
  if (particlesEnabled) {
    await expect(stage.locator(".home-fragments")).toBeVisible();
  } else {
    await expect(stage).toHaveAttribute("data-turning", "");
    await expect(stage.locator("canvas")).toHaveCount(0);
  }
}

// A Pro entrance attaches a particle canvas. Minimal starts a Web Animation when the queue releases the item.
// Pro 入场会挂载粒子画布，轻量动效则在出队时启动渐入动画。
async function trackDeskEntrances(page: Page, selector: string) {
  await page.addInitScript(
    ({ selector, particles }) => {
      new MutationObserver((changes) => {
        for (const { target, addedNodes, attributeName, oldValue } of changes) {
          if (!(target instanceof HTMLElement && target.matches(selector)))
            continue;
          const canvas = Array.from(addedNodes).some(
            (node) => node instanceof HTMLCanvasElement,
          );
          if (!particles && canvas) target.dataset.unexpectedCanvas = "true";
          if (particles) {
            if (!canvas) continue;
          } else {
            if (attributeName !== "data-desk-waiting" || oldValue === null)
              continue;
            const fading = target.getAnimations().some(({ effect }) => {
              if (!(effect instanceof KeyframeEffect)) return false;
              const frames = effect.getKeyframes();
              return (
                frames[0]?.opacity === "0" && frames.at(-1)?.opacity === "1"
              );
            });
            if (!fading) continue;
          }
          target.dataset.plays = String(Number(target.dataset.plays || 0) + 1);
          target.dataset.start = String(performance.now());
          const row = target.closest("tr") ?? target;
          if (!row.dataset.delay)
            row.dataset.delay = String(
              row.getAnimations()[0]?.effect?.getTiming().delay,
            );
          const ink =
            target.querySelector(":scope > strong") ??
            target.querySelector(":scope > [data-desk-ink]");
          if (ink) target.dataset.clip = getComputedStyle(ink).clipPath;
        }
      }).observe(document, {
        childList: true,
        subtree: true,
        attributeFilter: ["data-desk-waiting"],
        attributeOldValue: true,
      });
    },
    { selector, particles: particlesEnabled },
  );
}

async function login(p: Page, identifier = "owner@example.com") {
  await p.goto("/admin/posts/new");
  await expect(p).toHaveURL(/login\?next=/);
  await expect(p.getByText("控制台")).toHaveCount(0);
  await p.getByLabel("用户名或邮箱").fill(identifier);
  await p.getByLabel("密码", { exact: true }).fill("Test-owner-password-2026!");
  await p.getByRole("button", { name: "登录", exact: true }).click();
  await expect(p).toHaveURL(/admin\/posts\/new/);
  // In a fresh profile, the desk switches on only after hydration and the license query.
  // 新浏览器先显示静态页面，等后台接管输入并确认授权后再填写草稿。
  await expect(p.locator(".desk")).toHaveAttribute("data-desk-motion", "on");
}

async function checkSelection(p: Page, tick: Locator) {
  await expect(tick).toBeVisible();
  await tick.scrollIntoViewIfNeeded();
  const position = () =>
    tick.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const root = document.documentElement;
      return [
        r.x + scrollX,
        r.y + scrollY,
        r.width,
        root.clientWidth,
        root.scrollHeight,
      ];
    });
  const before = await position();
  await tick.check();
  const bar = p.getByRole("group", { name: "批量操作" });
  await expect(bar).toBeInViewport();
  await expect(bar).toHaveCSS("position", "fixed");
  expect(await position()).toEqual(before);
  await bar.getByLabel("取消选择").click();
  await expect(bar).toHaveCount(0);
  await expect(tick).not.toBeChecked();
  expect(await position()).toEqual(before);
}

test("首页脚本加载前后 Hero 与正文位置保持稳定", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  const stage = page.locator(".home-stage");
  const content = page.locator(".with-hero");
  const hero = page.locator(".home-hero");
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(hero).toBeVisible();
    await expect(content).toBeAttached();
    await expect(stage).not.toHaveAttribute("data-ready", "");
    await expect(hero).toHaveCSS("position", "fixed");
    expect(await content.evaluate((el) => el.getBoundingClientRect().top)).toBe(
      0,
    );
  } finally {
    scripts.resolve();
  }
  await expect(stage).toHaveAttribute("data-ready", "");
  await expect(hero).toBeVisible();
  expect(await content.evaluate((el) => el.getBoundingClientRect().top)).toBe(
    0,
  );
});

test("首页整屏翻页与文章滚动互不占位", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 680 });
  await page.goto("/");
  const hero = page.locator(".home-hero");
  const feed = page.locator("#feed");
  const stage = page.locator(".home-stage[data-ready]");
  await expect(stage).toBeVisible();
  await expect(stage).toHaveAttribute("data-motion", defaultMotion);
  await expect(hero).toBeVisible();
  await expect(feed).toHaveJSProperty("inert", true);
  await page.mouse.move(520, 360);
  await page.mouse.wheel(0, 96);
  await expectHomeTurn(stage);
  const [welcome, featured] = await stage
    .locator(".mosaic > *")
    .evaluateAll((items) =>
      items.map(
        (item) => item.getAnimations()[0]?.effect?.getTiming().delay ?? 0,
      ),
    );
  if (particlesEnabled) expect(featured - welcome).toBeGreaterThanOrEqual(90);
  else expect(featured).toBeGreaterThan(welcome);
  await page.keyboard.press("Shift");
  await expect(hero).toBeHidden();
  await expect(feed).toHaveJSProperty("inert", false);
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "auto");
  await expect(stage.locator("header")).toHaveCSS("opacity", "1");
  await expect(stage.locator("canvas, [data-forming]")).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await feed.evaluate((el) => el.getBoundingClientRect().top)).toBe(
    await stage
      .locator("header")
      .evaluate((el) => el.getBoundingClientRect().height),
  );

  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.mouse.wheel(0, -900);
  await page.waitForFunction(() => scrollY === 0);
  await page.mouse.wheel(0, -40);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await expect(stage).not.toHaveAttribute("data-turning", "");
  await expect(hero).toBeHidden();
  await page.keyboard.press("PageUp");
  await expect(hero).toBeVisible();
  await expect(stage).not.toHaveAttribute("data-turning", "");
  await expect(feed).toHaveJSProperty("inert", true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("PageDown");
  await expect(hero).toBeHidden();
  await expect(stage.locator("canvas")).toHaveCount(0);
  await page.reload();
  await expect(stage).toBeVisible();
  await expect(hero).toBeVisible();
  await page.locator(".wordmark").click();
  await expect(hero).toBeHidden();
});

test("首页侧栏统计进入视口时依次展示标签和数值", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 320 });
  await page.goto("/");
  const stage = page.locator(".home-stage[data-ready]");
  await stage.locator(".hero-down").click();
  await expect(stage.locator(".home-hero")).toBeHidden();
  const stats = stage.locator('section[aria-label="站点统计"]');
  const fields = stats.locator("dt, dd");
  const rows = stats.locator(".site-counts > div");
  const original = await fields.allTextContents();
  await stats.evaluate((el) =>
    scrollBy(0, el.getBoundingClientRect().top - innerHeight + 11),
  );
  if (particlesEnabled)
    await expect(stats.locator(":scope > canvas")).toBeVisible();
  else {
    await expect(stats).toHaveAttribute("data-forming", "");
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(stats).not.toHaveAttribute("data-forming", "");
  }
  await expect(stats.locator(":scope > canvas")).toHaveCount(0);
  await expect(stats.locator(".site-counts > [data-queued]")).toHaveCount(3);

  for (let index = 0; index < 3; index++) {
    const row = rows.nth(index);
    await row.evaluate((el) =>
      scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 4),
    );
    if (particlesEnabled) {
      await expect(row.locator("canvas")).toBeVisible();
      await expect(row.locator("dt")).toHaveCSS("clip-path", /inset/);
      await expect(row.locator("dd")).toHaveCSS("clip-path", /inset/);
    } else {
      await expect(row).toHaveAttribute("data-forming", "");
      await expect(row.locator("canvas")).toHaveCount(0);
    }
    await expect(stats.locator(".site-counts > [data-queued]")).toHaveCount(
      2 - index,
    );
  }
  await expect(stats.locator("canvas, [data-forming]")).toHaveCount(0);
  await expect(fields).toHaveText(original);
  await expect(fields.last()).toHaveCSS("clip-path", "none");

  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForFunction(() => scrollY === 0);
  await page.keyboard.press("PageUp");
  await expect(stage).not.toHaveAttribute("data-docked", "");
  await expect(stage).not.toHaveAttribute("data-turning", "");
  await stage.locator(".hero-down").click();
  await expect(stage.locator(".home-hero")).toBeHidden();
  await expect(stats).toHaveAttribute("data-queued", "");
  await expect(stats.locator(".site-counts > [data-queued]")).toHaveCount(3);
  await stats.scrollIntoViewIfNeeded();
  if (particlesEnabled)
    await expect(stats.locator(".site-counts canvas")).toHaveCount(3);
  else {
    await expect(stats.locator(".site-counts [data-queued]")).toHaveCount(0);
    await expect(stats.locator("canvas")).toHaveCount(0);
  }
  await expect(stats.locator("canvas, [data-forming]")).toHaveCount(0);
  await expect(fields).toHaveText(original);
});

test("首页侧栏统计随 Hero 下滑依次展示卡片与三行数值", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.goto("/");
  const stage = page.locator(".home-stage[data-ready]");
  const stats = stage.locator('section[aria-label="站点统计"]');
  await expect(stage).toBeVisible();
  await page.mouse.move(420, 240);
  await page.mouse.wheel(0, 96);
  await expectHomeTurn(stage);
  await expect(stats).toBeInViewport({ ratio: 1 });
  if (particlesEnabled) {
    await expect(stats.locator(":scope > canvas")).toHaveCount(1);
    await expect(stats.locator(".site-counts canvas")).toHaveCount(3);
  } else await expect(stats.locator("canvas")).toHaveCount(0);
  const delays = await stats.evaluate((panel) =>
    [panel, ...panel.querySelectorAll(".site-counts > div")].map(
      (item) => item.getAnimations()[0]?.effect?.getTiming().delay ?? 0,
    ),
  );
  for (let i = 1; i < delays.length; i++)
    expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  await expect(stage.locator(".home-hero")).toBeHidden();
  if (particlesEnabled) {
    await expect(stats.locator("dt").first()).toHaveCSS("clip-path", /inset/);
    await expect(stats.locator("dd").last()).toHaveCSS("clip-path", /inset/);
  }
  await expect(
    stats.locator("canvas, [data-queued], [data-forming]"),
  ).toHaveCount(0);
  await expect(stats.locator("dd").last()).toHaveCSS("clip-path", "none");
});

test("正文中段连续滚动和反向滚动均由浏览器处理", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 400 });
  await page.goto("/");
  await page.mouse.move(420, 240);
  await expect(page.locator(".home-stage[data-ready]")).toBeVisible();
  await page.mouse.wheel(0, 96);
  await expect(page.locator(".home-hero")).toBeHidden();
  const position = () => page.evaluate(() => scrollY);
  for (const x of [420, 1040, 8]) {
    await page.mouse.move(x, 240);
    const start = await position();
    await page.mouse.wheel(0, 90);
    await expect.poll(position).toBeGreaterThan(start);
    const middle = await position();
    await page.mouse.wheel(0, -60);
    await expect.poll(position).toBeLessThan(middle);
    expect(await position()).toBeGreaterThan(0);
    await expect(page.locator(".home-hero")).toBeHidden();
  }
});

test("内容页到顶后需要两次独立上滚，离开顶部后重新计数", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  await page.locator(".home-stage[data-ready] .hero-down").click();
  const hero = page.locator(".home-hero");
  const up = () =>
    page.locator("#feed").dispatchEvent("wheel", { deltaY: -90 });
  // Send both events in one frame so driver latency cannot turn momentum into another tick.
  // 在同一帧发出两次事件，避免驱动延迟将惯性滚动变成独立刻度。
  await page.locator("#feed").evaluate((feed) => {
    const events = [
      new WheelEvent("wheel", { bubbles: true, deltaY: -90 }),
      new WheelEvent("wheel", { bubbles: true, deltaY: -90 }),
    ];
    for (const event of events) feed.dispatchEvent(event);
  });
  await expect(hero).toBeHidden();
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => scrollY > 0);
  await page.mouse.wheel(0, -600);
  await page.waitForFunction(() => scrollY === 0);
  await page.clock.fastForward(250);
  await up();
  await expect(hero).toBeHidden();
  await page.clock.fastForward(80);
  await up();
  await expect(hero).toBeVisible();
  await page.locator(".hero-down").click();
  const tick = () =>
    page.locator("#feed").dispatchEvent("wheel", { deltaMode: 1, deltaY: -3 });
  await tick();
  await expect(hero).toBeHidden();
  await tick();
  await expect(hero).toBeVisible();
});

test("站主发布、读者留言、审核与撤回", async ({ page: p, browser }) => {
  p.on("pageerror", (e) => console.log(e.message));
  p.on("response", async (r) => {
    if (r.status() >= 400)
      console.log(
        r.status(),
        r.url(),
        (await r.text().catch(() => "")).slice(0, 160),
      );
  });
  await login(p);
  await p.getByPlaceholder("文章标题").fill("测试文章");
  await p.getByRole("button", { name: "文章属性" }).click();
  await p.getByLabel("永久链接").fill("demo");
  await p.getByText("SEO 设置", { exact: true }).click();
  await p.getByLabel("SEO 标题").fill("测试文章搜索标题");
  const indexing = p.getByRole("switch", { name: "允许搜索引擎收录" });
  await expect(indexing).toBeChecked();
  await expect(indexing.locator(":scope > span")).toHaveCSS("width", "44px");
  await expect(indexing.locator("span > span")).toHaveCSS("width", "20px");
  await indexing.click();
  await expect(indexing).not.toBeChecked();
  await p.getByLabel("精选顺序").selectOption("1");
  await p.getByRole("button", { name: "完成", exact: true }).click();
  await p.getByRole("button", { name: "Markdown 源码" }).click();
  await p.locator(".cm-content").fill("## 内容\n\n第一版");
  await p.getByRole("button", { name: "发布文章" }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已发布",
  );
  await p.getByRole("button", { name: "Markdown 源码" }).click();
  await p.locator(".cm-content").fill("私有草稿");
  await p.getByRole("button", { name: "保存草稿" }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已保存",
  );
  const guest = await browser.newPage({
    locale: "zh-CN",
    ignoreHTTPSErrors: true,
    baseURL: new URL(p.url()).origin,
    viewport: { width: 390, height: 844 },
  });
  await guest.goto("/");
  await guest
    .locator(".home-stage[data-ready]")
    .getByRole("link", { name: "向下浏览文章" })
    .click();
  await expect(guest.locator(".features h2")).toHaveText("测试文章");
  await guest.locator(".features a").first().click();
  await expect(guest.locator(".reading").getByText("第一版")).toBeVisible();
  await expect(guest.getByText("私有草稿")).toHaveCount(0);
  const toc = guest.getByRole("button", { name: "目录", exact: true });
  await toc.click();
  const contents = guest.getByRole("dialog", { name: "文章目录" });
  await expect(contents.getByRole("link", { name: "内容" })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await guest.keyboard.press("Escape");
  await expect(contents).toHaveCount(0);
  await expect(guest).toHaveTitle(/测试文章搜索标题/);
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  expect(await (await guest.request.get("/sitemap.xml")).text()).not.toContain(
    "/posts/demo",
  );
  const credit = guest.locator(".footer-base a");
  await expect(credit).toHaveAccessibleName("由 inkyla 驱动");
  await expect(credit).toHaveAttribute("href", "https://inkyla.page/");
  await expect(credit).toHaveAttribute("target", "_blank");
  await expect(guest.locator(".footer-base")).toHaveCSS("text-align", "center");
  await guest.getByLabel("昵称").fill("访客");
  await guest.getByLabel("评论正文").fill("这是一条留言");
  await guest.getByText("提交评论").click();
  await expect(guest.getByText(/已提交/)).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("这是一条留言")).toHaveCount(0);
  await p.goto("/admin/comments");
  await expect(p.getByText("这是一条留言")).toBeVisible();
  const author = p.locator(".review-author").first();
  await expect(author.locator(".avatar-initial")).toHaveText("访");
  expect(
    await author.evaluate((el) => {
      const [avatar, byline, tick] = Array.from(el.children, (node) =>
        node.getBoundingClientRect(),
      );
      const center = (rect: DOMRect) => rect.y + rect.height / 2;
      return [
        avatar.width,
        avatar.height,
        center(avatar) - center(byline),
        center(avatar) - center(tick),
      ];
    }),
  ).toEqual([36, 36, 0, 0]);
  await checkSelection(p, p.getByLabel("选择 访客"));
  await p.getByRole("button", { name: "公开回复" }).click();
  await p.getByLabel("回复内容").fill("谢谢");
  await p.getByText("确认回复").click();
  await expect(p.getByText("已保存")).toBeVisible();
  await guest.reload();
  await expect(guest.locator(".owner-reply").getByText("谢谢")).toBeVisible();
  await guest.locator(".owner-reply .comment-avatar").hover();
  await expect(guest.locator(".public-profile-card strong")).toBeVisible();
  const article = guest.url();
  await guest.goto("/register");
  await guest.locator("input[autocomplete=username]").fill("riverbank");
  await guest.getByLabel("邮箱").fill("riverbank@example.org");
  await guest
    .locator("input[type=password]")
    .first()
    .fill("Riverbank-demo#2026!");
  await guest.getByLabel("确认密码").fill("Riverbank-demo#2026!");
  await guest.getByRole("button", { name: "注册并登录" }).click();
  await expect(guest.getByRole("button", { name: /个人中心/ })).toBeVisible();
  await guest.goto("/account");
  await guest.getByLabel("个人简介").fill("仅自己可见的简介");
  await guest.getByLabel("网站地址").fill("https://example.net");
  await guest.getByLabel("网站可见范围").selectOption("public");
  await guest.getByRole("button", { name: "社交资料" }).click();
  await guest.getByRole("button", { name: "添加链接" }).click();
  await guest.getByLabel("链接地址").fill("https://github.com/example");
  await guest.getByLabel("链接1可见范围").selectOption("members");
  await guest.getByRole("button", { name: "保存个人资料" }).click();
  await expect(guest.getByText("个人资料已保存")).toBeVisible();
  await guest.goto(article);
  await expect(
    guest.locator(".comment-identity a.comment-avatar"),
  ).toHaveAttribute("href", "/u/riverbank");
  await guest.getByLabel("评论正文").fill("注册读者留言");
  await guest.getByText("提交评论").click();
  await expect(guest.getByText(/已提交/)).toBeVisible();
  await p.reload();
  const review = p.locator(".review-card").filter({ hasText: "注册读者留言" });
  await expect(review.locator(".author-site")).toHaveAttribute(
    "href",
    "https://example.net",
  );
  const profileLink = review.locator(".comment-avatar");
  expect(await profileLink.locator(".avatar-initial").boundingBox()).toEqual(
    await profileLink.boundingBox(),
  );
  await review.getByRole("button", { name: "通过", exact: true }).click();
  await expect(review).toHaveCount(0);
  await guest.reload();
  const comment = guest
    .locator(".discussion article")
    .filter({ hasText: "注册读者留言" });
  await expect(comment.locator(".author-site")).toHaveText("example.net");
  await comment.locator(".comment-avatar").hover();
  await expect(guest.locator(".public-profile-card")).toContainText(
    "@riverbank",
  );
  await expect(
    guest.locator(".public-profile-card .author-site"),
  ).toHaveAttribute("href", "https://example.net");
  const card = guest.locator(".public-profile-card");
  await expect(card).not.toContainText("仅自己可见的简介");
  await expect(card.locator('a[href*="github.com"]')).toHaveCount(0);
  await p.goto("/admin/posts");
  await p.getByRole("button", { name: "取消发布", exact: true }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p.getByText("已保存")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("这里没有这篇文章")).toBeVisible();
  await guest.close();
  await test.step("MCP 发布与 AI 摘要、站内问答", () => agentFlow(p));
});
test("分类、标签、设置与响应式导航", async ({ page: p }) => {
  await login(p);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (
          target instanceof HTMLElement &&
          target.closest('[data-slot="sheet-content"]')
        )
          target.dataset.motionTracked = "true";
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-desk-waiting"],
    });
  });
  for (const [path, n] of [
    ["categories", "分类"],
    ["tags", "标签"],
  ]) {
    await p.goto("/admin/" + path);
    await p.getByText("新建" + n).click();
    await expect(p.getByPlaceholder(n + "名称")).toHaveAttribute(
      "data-motion-tracked",
      "true",
    );
    await p.getByPlaceholder(n + "名称").fill("随笔");
    await p.keyboard.press("Escape");
    await p
      .getByRole("dialog", { name: "请确认操作" })
      .getByRole("button", { name: "取消", exact: true })
      .click();
    await expect(p.getByPlaceholder(n + "名称")).toHaveValue("随笔");
    await p.getByPlaceholder(/链接别名/).fill("notes");
    await p.getByText("确认创建").click();
    await expect(
      p.locator(".term-tile").filter({ hasText: "随笔" }),
    ).toBeVisible();
  }
  await p.goto("/admin/posts/new");
  await p.getByPlaceholder("文章标题").fill("引用跳转测试");
  await p.getByRole("button", { name: "文章属性" }).click();
  await expect(
    p.locator(".article-settings .property-lines > label").first(),
  ).toHaveAttribute("data-motion-tracked", "true");
  await p.getByLabel("分类", { exact: true }).selectOption("notes");
  await p.getByRole("button", { name: "完成", exact: true }).click();
  await p.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已保存",
  );
  await p.goto("/admin/posts?category=notes");
  await expect(p.getByLabel("分类", { exact: true })).toHaveValue("notes");
  const references = Promise.withResolvers<void>();
  await p.route(
    "**/admin/articles?*category=notes*",
    async (route) => {
      await references.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await p.goto("/admin/categories");
  await p.locator(".term-tile").filter({ hasText: "随笔" }).click();
  const category = p.getByPlaceholder("分类名称");
  await expect(p.locator(".config-sheet")).toBeFocused();
  await category.fill("待保存分类");
  references.resolve();
  const reference = p.getByRole("link", { name: /引用跳转测试/ });
  await reference.click();
  await p
    .getByRole("dialog", { name: "请确认操作" })
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await expect(p.getByRole("dialog", { name: "请确认操作" })).toHaveCount(0);
  await expect(p.locator('[data-slot="dialog-content"]')).toHaveCount(0);
  await expect(category).toHaveValue("待保存分类");
  await category.fill("随笔");
  await expect(category).toHaveValue("随笔");
  await reference.click();
  await expect(p.getByPlaceholder("文章标题")).toHaveValue("引用跳转测试");
  await p.goto("/admin/settings");
  await expect(p.getByLabel("站点名称")).toHaveValue("inkyla");
  await p.getByLabel("站点名称").fill("编辑部");
  await p.getByRole("button", { name: "SEO 优化" }).click();
  await p.getByLabel("子页标题模板").fill("{title} · {site}");
  await p.getByRole("button", { name: "GEO 优化" }).click();
  await p.getByRole("switch", { name: "结构化数据" }).click();
  await p.getByLabel("作者名称").fill("站主示例");
  await expect(p.locator(".site-preview pre")).toContainText("站主示例");
  await p.getByRole("button", { name: "访问统计" }).click();
  const analytics = p.getByRole("switch", { name: "Google Analytics 4" });
  await expect(analytics).not.toBeChecked();
  const track = analytics.locator(":scope > span");
  await expect(track).toHaveCSS("height", "24px");
  await expect(track).toHaveCSS("width", "44px");
  await analytics.click();
  await expect(analytics).toBeChecked();
  await expect(track).toHaveCSS("height", "24px");
  await analytics.press("Space");
  await expect(analytics).not.toBeChecked();
  await p.getByLabel("衡量 ID").fill("G-TEST123456");
  await p.getByRole("button", { name: "外观", exact: true }).click();
  const color = p.getByLabel("主题色", { exact: true });
  await color.fill("#bb6622");
  await p.getByRole("button", { name: "重置为默认色" }).click();
  await expect(color).toHaveValue("#425aef");
  await p.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(p.getByText("已保存")).toBeVisible();
  await p.goto("/");
  await expect(p.locator(".wordmark")).toHaveText("编辑部");
  await p.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/",
    "/categories",
    "/tags",
    "/search",
    "/archives",
    "/admin",
    "/admin/media",
    "/admin/settings",
    "/admin/ai",
    "/admin/ai/mcp",
    "/account",
    "/admin/posts/new",
  ]) {
    await p.goto(path);
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      path,
    ).toBeTruthy();
  }
  for (const url of ["/rss.xml", "/sitemap.xml"])
    expect((await p.request.get(url)).ok()).toBeTruthy();
  await test.step("站点设置刷新时保留本地修改并阻止覆盖新版本", async () => {
    await p.goto("/admin/settings");
    const title = p.getByLabel("站点名称");
    await title.fill("尚未保存的标题");
    const other = await p.context().newPage();
    await other.goto("/admin/settings");
    await other.getByLabel("站点名称").fill("另一个窗口的标题");
    await other.getByRole("button", { name: "保存设置", exact: true }).click();
    await expect(other.getByText("已保存")).toBeVisible();
    await other.close();
    await p.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(p.getByText(/站点设置已在其他页面更新/)).toBeVisible();
    await expect(title).toHaveValue("尚未保存的标题");
    await expect(p.getByRole("button", { name: "保存设置" })).toBeDisabled();
  });
});

test("中止上传只释放一次预留并保留待传文件", async ({ page: p }) => {
  await login(p);
  await p.goto("/admin/media");
  await p.getByRole("button", { name: "上传文件" }).click();
  await p
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles({
      name: "cancel.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("cancel"),
    });
  const releases: string[] = [];
  p.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      request.url().includes("/api/v1/admin/uploads/")
    )
      releases.push(request.url());
  });
  await p.route(
    "**/api/v1/admin/uploads/*/bytes",
    async (route) => {
      await p.getByRole("button", { name: "中止上传" }).click();
      await route.abort();
    },
    { times: 1 },
  );
  const transfer = p.waitForRequest("**/api/v1/admin/uploads/*/bytes");
  await p.getByRole("button", { name: "开始上传" }).click();
  await expect(p.getByText("上传已中止，可继续上传剩余文件。")).toBeVisible();
  await p.getByRole("button", { name: "开始上传" }).click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await expect(p.getByText("cancel.txt", { exact: true })).toBeVisible();
  expect(releases).toEqual([(await transfer).url().replace(/\/bytes$/, "")]);
});

test("已移除的工作区和文档入口不再跳转", async ({ request }) => {
  for (const path of ["/workspace", "/workspace/documents/new", "/docs/cover"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  }
});

async function mockDocumentList(p: Page) {
  const files = Array.from({ length: 13 }, (_, i) => ({
    id: String(i + 1),
    name: "文档-" + (i + 1) + ".pdf",
    kind: "document",
    visibility: "private",
    size: 512,
  }));
  await p.route("**/api/v1/admin/files?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset"));
    return route.fulfill({
      json: { data: files.slice(offset, offset + Number(params.get("limit"))) },
    });
  });
}

test("短屏勾选后分页仍可直接点击，手机端可触达底部操作", async ({
  page: p,
}) => {
  await login(p);
  await mockDocumentList(p);
  await p.setViewportSize({ width: 1280, height: 650 });
  await p.goto("/admin/media");
  await p.getByRole("button", { name: "列表视图" }).click();
  const rows = p.locator(".media-list > li");
  const next = p.getByRole("button", { name: "下一页" });
  const hit = () =>
    next.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(
          rect.x + rect.width / 2,
          rect.y + rect.height / 2,
        ),
      );
    });
  await rows.first().getByRole("checkbox").check();
  const batch = p.getByRole("group", { name: "批量操作" });
  await expect(batch).toBeVisible();
  await expect.poll(hit).toBe(true);
  await p.setViewportSize({ width: 1280, height: 600 });
  await expect.poll(hit).toBe(true);
  for (const size of [
    { width: 1023, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await p.setViewportSize(size);
    await next.scrollIntoViewIfNeeded();
    await expect.poll(hit).toBe(true);
    await expect(batch).toBeInViewport();
  }
  await next.click();
  await expect(rows).toHaveCount(3);
  await expect(batch).toHaveCount(0);
});

test("编辑页折叠导航保留名称，属性弹窗逐层归还焦点", async ({ page: p }) => {
  await login(p);
  await expect(p.locator(".sidebar:visible .desk-brand")).toHaveAccessibleName(
    /博客管理/,
  );
  const properties = p.getByRole("button", { name: "文章属性" });
  await expect(p.getByRole("textbox", { name: "查找标题" })).toBeVisible();
  const custom = p.getByRole("button", { name: "编辑自定义属性" });
  await properties.press("Enter");
  await custom.press("Enter");
  await expect(p.getByRole("textbox", { name: "自定义属性" })).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(custom).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(properties).toBeFocused();
});

test("窄屏设置预览随表单滚动", async ({ page: p }) => {
  await login(p);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/admin/settings");
  await p.getByRole("button", { name: "SEO 优化" }).click();
  const preview = p.locator(".site-preview");
  await expect(preview).toContainText("分享卡片预览");
  expect(
    await preview.evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(1);
  await p.getByLabel("SEO 描述").fill("很长的预览文字".repeat(12));
  await expect(preview).toContainText("很长的预览文字");
  await expect(p.getByRole("button", { name: "保存设置" })).toBeEnabled();
});

test("选区替换独立撤销，连续输入仍可整体撤销", async ({ page: p }) => {
  await login(p);
  const editor = p.locator(".bn-editor");
  await expect(editor).toHaveAccessibleName("块编辑");
  await editor.locator("p").first().click();
  await p.keyboard.type("abc");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.insertText("X");
  await expect(editor).toHaveText("abX");
  await p.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText("abc");
  await p.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText("");
});

test("媒体列表每页十项，短屏下勾选和切换视图时仍能看到分页", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1280, height: 720 });
  await login(p);
  await mockDocumentList(p);
  await p.goto("/admin/media");
  await expect(p.locator(".media-grid > li")).toHaveCount(12);
  const list = p.getByRole("button", { name: "列表视图" });
  await list.click();
  const rows = p.locator(".media-list > li");
  await expect(rows).toHaveCount(10);
  await expect(rows.locator("img")).toHaveCount(0);
  await checkSelection(p, rows.last().getByRole("checkbox"));
  expect(
    await p.evaluate(() => document.documentElement.scrollHeight - innerHeight),
  ).toBe(0);
  const next = p.getByRole("button", { name: "下一页" });
  await next.click();
  await expect(rows).toHaveCount(3);
  await expect(next).toBeDisabled();
  const last = p.getByLabel("选择 文档-13.pdf");
  await last.check();
  await p.getByRole("button", { name: "网格视图" }).click();
  await expect(p.locator(".media-grid > li")).toHaveCount(1);
  await expect(last).toBeChecked();
  await list.click();
  await expect(last).toBeChecked();
  await p.getByRole("button", { name: "上一页" }).click();
  await expect(rows).toHaveCount(10);
  await expect(p.getByRole("group", { name: "批量操作" })).toHaveCount(0);
});

test("媒体私有保护、封面、搜索与删除", async ({ page: p }) => {
  expect((await p.request.get("/api/v1/admin/articles")).status()).toBe(401);
  expect((await p.request.get("/api/v1/auth/register")).status()).toBe(405);
  for (const path of [
    "admin/file-folders",
    "organizations",
    "agent",
    "execution",
    "knowledge",
  ])
    expect((await p.request.get("/api/v1/" + path)).status()).toBe(404);
  await login(p);
  await p.goto("/admin/media");
  const resp = p.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().includes("/uploads/"),
  );
  await expect(p.getByText("新建文本")).toHaveCount(0);
  await p.getByRole("button", { name: "上传文件" }).click();
  const drop = p.getByRole("group", { name: "文件拖放区" });
  await drop.evaluate((el) => {
    const files = new DataTransfer();
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    files.items.add(new File([png], "cover.png", { type: "image/png" }));
    files.items.add(
      new File(
        [new Uint8Array([208, 207, 17, 224, 161, 177, 26, 225])],
        "接收函.DOC",
      ),
    );
    el.dispatchEvent(
      new DragEvent("drop", { bubbles: true, dataTransfer: files }),
    );
  });
  await drop.evaluate((el) => {
    const files = new DataTransfer();
    files.items.add(new File(["test"], "移除.txt"));
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, clipboardData: files }),
    );
  });
  await p.getByRole("button", { name: "移除 移除.txt" }).click();
  await p.getByRole("button", { name: "开始上传" }).click();
  const tip = p.getByText("2 个文件保存成功");
  await expect(p.locator(".desk-tips")).toHaveCSS("position", "fixed");
  await expect(tip).toBeVisible();
  await p.getByRole("button", { name: "文档", exact: true }).click();
  await expect(p.getByText("接收函.DOC", { exact: true })).toBeVisible();
  await p.getByRole("button", { name: "其他", exact: true }).click();
  await expect(p.getByText("接收函.DOC", { exact: true })).toHaveCount(0);
  await p.getByRole("button", { name: "所有附件", exact: true }).click();
  await expect(tip).toBeHidden();
  const file = p.getByLabel("选择 cover.png");
  await expect(p.getByLabel("文件类别", { exact: true })).toBeHidden();
  const tile = p.locator(".media-grid > li").filter({ has: file });
  await expect(tile).toHaveCSS("opacity", "1");
  await checkSelection(p, file);
  const replaying = await tile.evaluate((el) =>
    el.getAnimations().some((a) => !(a instanceof CSSTransition)),
  );
  expect(replaying).toBe(false);
  await p.getByRole("button", { name: "列表视图" }).click();
  const thumb = p.getByRole("button", { name: "查看图片 cover.png" });
  await expect(thumb.locator("img")).toHaveAttribute(
    "src",
    /admin\/files\/.*thumb=160/,
  );
  await expect(thumb.locator("img")).toHaveAttribute("data-ready", "");
  const checkThumb = async () => {
    const box = await thumb.locator("img").boundingBox();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.width).toBeLessThanOrEqual(62);
    expect(box?.height).toBeGreaterThan(0);
    expect(box?.height).toBeLessThanOrEqual(42);
  };
  await checkThumb();
  await thumb.click();
  await expect(p.getByText("引用位置", { exact: true })).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await checkSelection(p, file);
  await p.setViewportSize({ width: 390, height: 844 });
  await expect(p.getByLabel("文件类别", { exact: true })).toBeVisible();
  await checkThumb();
  await checkSelection(p, file);
  await p.getByRole("button", { name: "网格视图" }).click();
  await checkSelection(p, file);
  await p.setViewportSize({ width: 1440, height: 1000 });
  const asset = (await (await resp).json()).data;
  const url = "/api/v1/files/" + asset.id + "/bytes";
  expect((await p.request.get(url)).status()).toBe(404);
  await p.getByText("cover.png", { exact: true }).dblclick();
  await p.getByLabel("文件名", { exact: true }).fill("cover-new.png");
  await p.getByText("保存名称", { exact: true }).click();
  await p.getByText("cover-new.png", { exact: true }).click();
  await expect(p.getByText("引用位置", { exact: true })).toBeVisible();
  await expect(p.getByText("重传", { exact: true })).toBeVisible();
  await p.getByText("设为公开", { exact: true }).click();
  await expect(p.getByText("复制链接", { exact: true })).toBeVisible();
  const image = await p.request.get(url);
  expect(image.ok()).toBeTruthy();
  expect(image.headers()["cache-control"]).toContain("private, max-age=60");
  const unchanged = await p.request.get(url, {
    headers: { "If-None-Match": image.headers().etag },
  });
  expect(unchanged.status()).toBe(304);
  const managed = await p.request.get(
    "/api/v1/admin/files/" + asset.id + "/bytes",
  );
  expect(managed.headers()["cache-control"]).toContain("no-store");
  await p.goto("/admin/posts/new");
  await p.getByPlaceholder("文章标题").fill("封面测试");
  await p.getByRole("button", { name: "文章属性" }).click();
  await p.getByLabel("永久链接").fill("cover");
  await p.getByRole("button", { name: "完成", exact: true }).click();
  await p.getByRole("button", { name: "Markdown 源码" }).click();
  await p.locator(".cm-content").fill("图文");
  await p.getByText("添加封面").click();
  await p.getByText("从媒体库选择").click();
  await p.getByRole("button", { name: "预览图片 cover-new.png" }).click();
  const preview = p.getByRole("dialog", { name: "cover-new.png" });
  await preview.getByRole("button", { name: "放大", exact: true }).click();
  await expect(
    preview.getByRole("img", { name: "cover-new.png" }),
  ).toHaveJSProperty("naturalWidth", 1);
  await p.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await p.getByRole("button", { name: /^cover-new.png/ }).click();
  await p.getByText("编辑封面").click();
  await p
    .getByRole("group", { name: "封面裁切位置" })
    .getByText("顶部")
    .click();
  await expect(p.locator(".cover-preview")).toHaveCSS(
    "object-position",
    "50% 0%",
  );
  await p.keyboard.press("Escape");
  await p.getByText("发布文章", { exact: true }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已发布",
  );
  await p.goto("/admin/media");
  await p.getByText("cover-new.png", { exact: true }).click();
  await expect(p.getByRole("link", { name: /封面测试/ })).toHaveCount(1);
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "按文章" }).click();
  await p.getByLabel("搜索文章", { exact: true }).fill("封面测试");
  await p.getByRole("button", { name: /封面测试.*1 个附件/ }).click();
  const linked = p.locator(".article-media");
  await linked.getByRole("button", { name: /cover-new.png/ }).click();
  await expect(p.locator(".media-detail")).toBeVisible();
  const reference = p.getByRole("link", { name: /封面测试/ });
  await expect(reference).toContainText("封面");
  await expect(reference).toHaveAttribute("href", /\/admin\/posts\//);
  await p.keyboard.press("Escape");
  await expect(p.locator(".media-detail")).toBeHidden();
  await expect(linked).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(linked).toBeHidden();
  await p.goto("/admin/settings");
  await p.getByRole("button", { name: "外观", exact: true }).click();
  for (const [name, alt] of [
    ["Logo", "页头 Logo"],
    ["站点图标", "浏览器标签页图标"],
    ["分享图片", "分享图片预览"],
  ]) {
    if (name === "分享图片")
      await p.getByRole("button", { name: "SEO 优化" }).click();
    await p.getByRole("button", { name: "选择" + name }).click();
    await p.getByRole("button", { name: /^cover-new.png/ }).click();
    await expect(p.getByAltText(alt, { exact: true })).toHaveAttribute(
      "src",
      url + "?thumb=" + (name === "分享图片" ? 640 : 160),
    );
    await p.getByRole("button", { name: "移除" + name }).click();
    await expect(p.getByAltText(alt, { exact: true })).toHaveCount(0);
  }
  await p.keyboard.press("Escape");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.goto("/zh-CN/posts/cover");
  await expect(p).toHaveURL(/posts\/cover/);
  await expect(p.locator(".story .hero-photo img")).toBeVisible();
  await expect(p.locator(".story .hero-photo img")).toHaveCSS(
    "object-position",
    "50% 0%",
  );
  await p.goto("/search?q=封面");
  await expect(p.locator(".issue h2")).toHaveText("封面测试");
  await p.goto("/admin/posts");
  await p
    .locator(".line")
    .filter({ hasText: "封面测试" })
    .getByRole("button", { name: "删除", exact: true })
    .click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p.getByText("已保存")).toBeVisible();
  expect((await p.request.get("/posts/cover")).status()).toBe(404);
  expect((await p.request.get("/api/v1/blog/articles/cover")).status()).toBe(
    404,
  );
});
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import { readFile } from "node:fs/promises";
test("Obsidian 笔记附件往返及发布", async ({ page: p }) => {
  await login(p);
  async function upload(buffer: Buffer, name = "note.zip") {
    const previous = p.url();
    await p.getByTitle("导入和导出").click();
    await p.getByText("导入 Obsidian 笔记").click();
    const dialog = p.getByRole("dialog");
    await dialog.locator("input[type=file]").setInputFiles({
      name,
      mimeType: name.endsWith(".zip") ? "application/zip" : "text/markdown",
      buffer,
    });
    await dialog.getByText("导入为新草稿").click();
    await expect(p).not.toHaveURL(previous);
    await expect(p.getByPlaceholder("文章标题")).toHaveValue("笔记往返");
    await expect(p.locator(".cover-preview")).toBeVisible();
    await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
      "已保存",
    );
  }
  await upload(
    Buffer.from(
      zipSync({
        "笔记.md": strToU8(
          "---\ntitle: 笔记往返\nslug: notebook-demo\naliases: [测试别名]\ntags: [笔记]\ncover: assets/pic.png\n---\n## 大纲标题\n![[assets/pic.png|400]]\n\n==重要==",
        ),
        "assets/pic.png": Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      }),
    ),
  );
  await p.getByTitle("资源链接").click();
  await p.getByTitle("历史版本").click();
  await p.getByTitle("导入和导出").click();
  const download = p.waitForEvent("download");
  await p.getByText("导出 ZIP（含附件）").click();
  const bytes = await readFile(await (await download).path());
  const files = unzipSync(bytes);
  expect(strFromU8(files["笔记往返.md"])).toContain("测试别名");
  expect(Object.keys(files)).toHaveLength(2);
  await p.getByText("发布文章", { exact: true }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已发布",
  );
  const a = (
    await (await p.request.get("/api/v1/blog/articles/notebook-demo")).json()
  ).data;
  expect(a.properties).toBeFalsy();
  expect(a.revision).toBe(1);
  await p.getByTitle("导入和导出").click();
  const single = p.waitForEvent("download");
  await p.getByText("导出 Markdown", { exact: true }).click();
  const md = await readFile(await (await single).path());
  expect(md.toString()).toContain("/api/v1/files/");
  await upload(md, "online.md");
  await upload(bytes);
  await p.goto("/admin/media");
  await p.locator(".thumbnail").first().click();
  for (const name of ["预览", "放大", "下一张", "上一张"]) {
    await p.getByRole("button", { name, exact: true }).click();
  }
  await p.goto("/posts/notebook-demo");
  await expect(p.locator("mark")).toHaveText("重要");
  await expect
    .poll(() =>
      p
        .locator(".reading img")
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0);
  await test.step("封面和说明在入场结束后完整显示", async () => {
    await p.setViewportSize({ width: 1200, height: 320 });
    await p.goto("/#feed");
    const card = p.locator('.issue[href="/zh-CN/posts/notebook-demo"]');
    await expect(card).toHaveAttribute("data-queued", "");
    await expect(card).toHaveCSS("opacity", "0");
    const layout = () =>
      card.evaluate((el) => [
        el.getBoundingClientRect().height,
        document.documentElement.scrollHeight,
      ]);
    const before = await layout();
    await card.scrollIntoViewIfNeeded();
    const particles = card.locator(".cover > .issue-fragments");
    if (!particlesEnabled) {
      await expect(card).not.toHaveAttribute("data-queued", "");
      await expect(card.locator("canvas, .issue-fragments")).toHaveCount(0);
      await expect(card).toHaveCSS("opacity", "1");
      await expect(card.locator(".cover-layer")).toHaveCSS("opacity", "1");
      await expect(card.locator(".cover + div > p")).toHaveCSS("opacity", "1");
      await expect(card.locator("h2")).toHaveText("笔记往返");
      expect(await layout()).toEqual(before);
      return;
    }
    await expect(particles).toBeVisible();
    await expect(card.locator(".cover")).toHaveCSS("background-image", "none");
    await expect(card.locator(".cover")).toHaveCSS(
      "background-color",
      /^rgba\(0, 0, 0, 0\./,
    );
    expect(
      await particles.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const cover = el.parentElement!.getBoundingClientRect();
        return (
          box.x === cover.x &&
          box.y === cover.y &&
          box.width === cover.width &&
          box.height === cover.height
        );
      }),
    ).toBe(true);
    expect(await layout()).toEqual(before);
    const cover = card.locator(".cover-layer");
    const description = card.locator(".cover + div > p");
    const title = card.locator("h2");
    await expect(cover).toHaveCSS("opacity", "0");
    await expect(description).toHaveCSS("opacity", "0");
    await expect(title).toHaveCSS("opacity", "1");
    await expect(title).toHaveCSS("clip-path", /inset/);
    await expect(
      card.locator(":scope > canvas[aria-hidden=true]"),
    ).toBeVisible();
    await p.waitForFunction(
      (el) => {
        const opacity = (selector: string) =>
          Number(getComputedStyle(el.querySelector(selector)!).opacity);
        if (!el.querySelector(".issue-fragments")) return false;
        const image = opacity(".cover-layer");
        return (
          image > 0 &&
          image < 1 &&
          Math.abs(image - opacity(".cover + div > p")) < 0.01 &&
          opacity(".issue-fragments") < 1 &&
          opacity("h2") === 1 &&
          getComputedStyle(el.querySelector("h2")!).clipPath !== "none"
        );
      },
      await card.elementHandle(),
      { timeout: 3000 },
    );
    await expect(card.locator("canvas")).toHaveCount(0);
    await expect(particles).toHaveCount(0);
    expect(await layout()).toEqual(before);
    await expect(cover).toHaveCSS("opacity", "1");
    await expect(description).toHaveCSS("opacity", "1");
    await expect(title).toHaveCSS("clip-path", "none");
    await expect(title).toHaveText("笔记往返");
  });
});

test("站主改名、注销和重新登录", async ({ page: p }) => {
  await login(p, "inkyla");
  await expect(p.getByRole("link", { name: "个人设置" })).toHaveCount(0);
  const portrait = p
    .locator("header")
    .getByRole("button", { name: /个人中心 ·/ });
  await portrait.hover();
  await expect(p.locator(".public-profile-card")).toHaveCount(0);
  await portrait.click();
  const drawer = p.getByRole("dialog", { name: "个人中心" });
  await expect(drawer.getByLabel("评论昵称")).toBeVisible();
  await expect(p).toHaveURL(/\/admin\/posts\/new$/);
  expect(await drawer.evaluate((el) => el.clientWidth)).toBeGreaterThan(950);
  await expect(p.locator(".public-profile-card")).toHaveCount(0);
  await drawer.getByLabel("个人简介").fill("未保存的介绍");
  await p.keyboard.press("Escape");
  const confirm = p.getByRole("dialog", { name: "请确认操作" });
  await confirm.getByRole("button", { name: "取消" }).click();
  await expect(confirm).toBeHidden();
  await expect(drawer.getByLabel("个人简介")).toHaveValue("未保存的介绍");
  await p.keyboard.press("Escape");
  await confirm.getByRole("button", { name: "确认", exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(portrait).toBeFocused();
  await expect(p.getByRole("button", { name: /个人中心 ·/ })).toHaveCount(1);
  await expect(
    p.locator(".sidebar").getByRole("button", { name: /个人中心/ }),
  ).toHaveCount(0);
  await portrait.click();
  await expect(drawer).toBeVisible();
  await p.getByLabel("用户名", { exact: true }).fill("blogowner");
  await p.getByText("保存用户名").click();
  await expect(p).toHaveURL(/login/);
  await p.getByLabel("用户名或邮箱").fill("blogowner");
  await p.getByLabel("密码", { exact: true }).fill("Test-owner-password-2026!");
  await p.getByRole("button", { name: "登录", exact: true }).click();
  await expect(p).toHaveURL(/\/account$/);
  await expect(p.getByRole("heading", { name: "个人中心" })).toBeVisible();
  await p.getByRole("button", { name: "退出登录" }).click();
  await expect(p).toHaveURL("/zh-CN");
  await p.goto("/admin");
  await expect(p).toHaveURL(/login/);
});
test("default owner 首次强制改密后回到媒体库", async ({ page: p }) => {
  test.skip(process.env.KNOWLEDGE_CORE_WEB_TEST_AUTO_INIT !== "1");
  await p.goto("/admin/media");
  await p.getByLabel("用户名或邮箱").fill("inkyla");
  await p.getByLabel("密码", { exact: true }).fill("inkyla");
  await p.getByRole("button", { name: "登录", exact: true }).click();
  await expect(p).toHaveURL(/force-password-change/);
  await p.getByLabel("当前密码").fill("inkyla");
  await p
    .getByLabel("新密码", { exact: true })
    .fill("NewPasswordForTestingOnly!");
  await p.getByLabel("确认新密码").fill("NewPasswordForTestingOnly!");
  await p.getByText("保存新密码").click();
  await expect(p).toHaveURL(/admin\/media/);
});
test("站主资料、搜索、批量发布和移动导航", async ({ page: p }) => {
  await login(p);
  await p.getByPlaceholder("文章标题").fill("批量发布样本");
  await p.getByRole("button", { name: "文章属性" }).click();
  await p.getByLabel("永久链接").fill("batch");
  await p.getByRole("button", { name: "完成", exact: true }).click();
  await p.getByRole("button", { name: "Markdown 源码" }).click();
  await p.locator(".cm-content").fill("一篇可筛选的草稿".repeat(20));
  await p.getByRole("button", { name: "阅读模式" }).click();
  await expect(p.locator(".reading")).toContainText("一篇可筛选的草稿");
  await p.getByText("保存草稿", { exact: true }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已保存",
  );
  await p.goto("/admin/posts");
  await p.getByLabel("发布状态").selectOption("draft");
  await p.getByLabel("搜索文章", { exact: true }).fill("批量发布样本");
  await checkSelection(p, p.getByLabel("选择 批量发布样本"));
  await p.getByLabel("选择 批量发布样本").check();
  await p.getByRole("button", { name: "批量发布", exact: true }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p.getByText("已保存")).toBeVisible();
  await p.goto("/admin/pages");
  await p.getByText("编辑示例", { exact: true }).click();
  await expect(p.getByLabel("访问别名")).toHaveValue("/links");
  await expect(p.locator(".friend-page")).toBeVisible();
  await p.getByLabel("页面标题").fill("友邻社区");
  await p.getByRole("button", { name: "保存草稿", exact: true }).click();
  await p.getByRole("button", { name: "发布页面", exact: true }).click();
  await expect(
    p.getByRole("button", { name: "已发布", exact: true }),
  ).toBeVisible();
  await p.getByRole("button", { name: "恢复默认示例" }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p.getByLabel("页面标题")).toHaveValue("友链");
  await p.getByRole("button", { name: "发布页面", exact: true }).click();
  await expect(
    p.getByRole("button", { name: "已发布", exact: true }),
  ).toBeVisible();
  await p.goto("/admin/pages/new");
  await p.getByLabel("页面标题").fill("关于林间");
  await p.getByLabel("访问别名").fill("profile");
  await p.locator(".cm-content").fill("这里记录 **春日与山林**。");
  await p.getByRole("button", { name: "保存草稿", exact: true }).click();
  await expect(p).toHaveURL(/admin\/pages\/[a-f0-9-]{36}$/);
  const pageId = new URL(p.url()).pathname.split("/").at(-1)!;
  await p.getByRole("button", { name: "发布页面", exact: true }).click();
  await expect(
    p.getByRole("button", { name: "已发布", exact: true }),
  ).toBeVisible();
  await p.goto("/admin");
  await p.getByLabel("统计周期", { exact: true }).selectOption("7");
  await expect(p.getByRole("slider", { name: "每日发布数量" })).toHaveAttribute(
    "aria-valuemax",
    "7",
  );
  await expect(p.getByLabel("AI 统计周期")).toHaveCount(0);
  await p.getByRole("link", { name: "站点设置" }).click();
  await expect(p).toHaveURL(/\/admin\/settings$/);
  await expect(p.getByRole("heading", { name: "站点设置" })).toBeVisible();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.getByLabel("首页标语").fill("未保存");
  await p.getByRole("link", { name: "控制台" }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(p).toHaveURL(/\/admin$/);
  await expect(p.locator('[role="dialog"]')).toHaveCount(0);
  await expect(p.getByLabel("统计周期", { exact: true })).toBeVisible();
  await p.keyboard.press("Control+k");
  await p.getByPlaceholder("搜索…").fill("站点设置");
  await p.getByRole("dialog").getByText("站点设置").click();
  await p.getByLabel("首页标语").fill("春日手记");
  await p
    .getByLabel("建站日期", { exact: true })
    .fill(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  await expect(p.getByText("备案与页脚")).toHaveCount(0);
  await p.getByText("站主资料", { exact: true }).click();
  await p.getByLabel("昵称", { exact: true }).fill("林间");
  await p.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(p.getByText("已保存")).toBeVisible();
  await p.keyboard.press("Escape");
  await p.goto("/admin/pages");
  await expect(p.getByRole("button", { name: "设为关于页" })).toHaveCount(0);
  await p.getByRole("button", { name: "页脚管理" }).click();
  await expect(p.getByText("动态友链")).toHaveCount(0);
  await expect(p.locator(".site-end .friend-rotation")).toHaveCount(0);
  await expect(p.locator('.site-end a[aria-label="RSS"]')).toHaveCount(0);
  await p.getByLabel("ICP 备案号").fill("示例ICP备00000001号");
  await p.getByLabel("公安备案号").fill("示例公网安备 1234567890 号");
  await p.getByLabel("版权声明", { exact: true }).fill("© 林间笔记");
  await p.getByRole("button", { name: "添加链接" }).click();
  await p.getByLabel("分组", { exact: true }).fill("导航");
  await p.locator(".footer-editor").getByLabel("链接名称").fill("往期文章");
  await p.locator(".footer-editor").getByLabel("链接地址").fill("/archives");
  await p.getByRole("button", { name: "在本组添加" }).click();
  await p
    .locator(".footer-editor")
    .getByLabel("目标页面")
    .last()
    .selectOption("/links");
  await expect(p.locator(".friend-rotation")).toHaveCount(0);
  await p.getByLabel("展示方式").last().selectOption("preview");
  await p.getByRole("button", { name: "添加底部链接" }).click();
  await p
    .locator(".bottom-editor")
    .getByLabel("目标页面")
    .last()
    .selectOption(pageId);
  await p
    .locator(".bottom-editor")
    .getByLabel("链接名称")
    .last()
    .fill("关于本站");
  await expect(p.locator(".friend-rotation")).toBeVisible();
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "顶部导航", exact: true })
    .click();
  await p.getByText("新增下拉菜单").click();
  await p.getByLabel("栏目名称").fill("文库");
  await p
    .locator(".navigation-editor")
    .getByLabel("目标页面")
    .last()
    .selectOption("/archives");
  await p.getByText("添加子菜单").click();
  await p
    .locator(".navigation-editor")
    .getByLabel("目标页面")
    .last()
    .selectOption("/tags");
  await p.getByText("新增导航").click();
  await p
    .locator(".navigation-editor")
    .getByLabel("目标页面")
    .last()
    .selectOption(pageId);
  await p
    .locator(".navigation-editor")
    .getByLabel("链接名称")
    .last()
    .fill("介绍");

  await p
    .getByRole("dialog")
    .getByRole("button", { name: "社交媒体", exact: true })
    .click();
  await p.getByRole("button", { name: "添加社交媒体" }).click();
  await p.locator(".social-editor select").last().selectOption("rss");
  await p.getByRole("button", { name: "添加社交媒体" }).click();
  await p.locator(".social-editor select").last().selectOption("email");
  await p.getByLabel("邮箱地址").fill("hello@example.org");
  await p.locator(".social-editor").getByLabel("上移").last().click();
  await p.getByRole("button", { name: "保存设置", exact: true }).click();
  await expect(p.locator(".desk-tips").getByText("已保存")).toBeVisible();
  await p.goto("/");
  await expect(p.locator(".slogan h1")).toHaveText("春日手记");
  await p.getByRole("button", { name: "文库" }).hover();
  await expect(p.locator("header .menu-pop a")).toHaveCount(2);
  await expect(p.locator("header nav").getByText("介绍")).toHaveAttribute(
    "href",
    "/zh-CN/pages/profile",
  );
  await expect(p.locator(".profile h2")).toHaveText("林间");
  await expect(p.locator('footer a[href="/zh-CN/rss.xml"]')).toBeVisible();
  await expect(
    p.locator('footer .footer-base a[href="/zh-CN/pages/profile"]'),
  ).toHaveText("关于本站");
  await expect(
    p.locator('footer a[href="/admin"], footer a[href="/sitemap.xml"]'),
  ).toHaveCount(0);
  await expect(p.locator("footer")).toContainText("© 林间笔记");
  await expect(p.getByText("示例ICP备00000001号")).toHaveAttribute(
    "href",
    "https://beian.miit.gov.cn/",
  );
  await expect(p.getByText(/示例公网安备/)).toHaveAttribute(
    "href",
    /code=1234567890/,
  );
  await expect(p.getByText("往期文章")).toHaveAttribute("href", "/archives");
  await expect(p.locator(".site-counts")).toContainText("2 天");
  const posts = (
    await (await p.request.get("/api/v1/blog/articles?limit=100")).json()
  ).data;
  const words = posts.reduce(
    (n: number, a: { body: string }) => n + Array.from(a.body).length,
    0,
  );
  await expect(p.locator(".site-counts dd").first()).toHaveText(
    String(posts.length),
  );
  await expect(p.locator(".site-counts dd").last()).toHaveAttribute(
    "title",
    words.toLocaleString("zh-CN") + " 字",
  );
  await expect(
    p.locator(".issue h2").filter({ hasText: "批量发布样本" }),
  ).toBeVisible();
  // End desktop hover before checking the mobile toggle. WebKit keeps the pointer in the menu on resize.
  // 切到移动视口前结束桌面悬停，WebKit 缩放窗口时可能仍保留下拉菜单。
  await p.mouse.move(4, 220);
  await expect(p.locator("header .menu-pop")).toHaveCount(0);
  await p.setViewportSize({ width: 320, height: 780 });
  await p.getByRole("button", { name: "文库" }).click();
  await expect(p.locator("header .menu-pop a")).toHaveCount(2);
  await p.locator("header nav").getByText("介绍", { exact: true }).click();
  await expect(p.locator(".custom-page h1")).toHaveText("关于林间");
  await expect(p.locator(".custom-page strong")).toContainText("春日与山林");
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expect(p.locator("footer .social").first()).toHaveAttribute(
    "href",
    "mailto:hello@example.org",
  );
  const visitor = await p
    .context()
    .browser()!
    .newPage({
      baseURL: new URL(p.url()).origin,
      ignoreHTTPSErrors: true,
      viewport: { width: 320, height: 780 },
    });
  try {
    await visitor.goto("/links");
    await visitor.getByRole("button", { name: "申请友链" }).click();
    await visitor.getByLabel("站点名称").fill("测试友邻");
    await visitor.getByLabel("站点地址").fill("https://example.org");
    await visitor.getByRole("button", { name: "提交申请" }).click();
    await expect(visitor.getByText("申请已提交，等待站主审核。")).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByText("测试友邻")).toHaveCount(0);
  } finally {
    await visitor.close();
  }
  await p.goto("/admin/links");
  await p.getByRole("button", { name: "通过", exact: true }).click();
  await expect(p.getByText(/已公开 · 未分组/)).toBeVisible();
  await p.goto("/links");
  await expect(p.locator(".friend-grid a")).toHaveAttribute(
    "href",
    "https://example.org",
  );
  await expect(p.locator(".rotation-list")).toContainText("测试友邻");
  await p.goto("/admin/links");
  await p.getByRole("button", { name: "暂停", exact: true }).click();
  await expect(p.getByText(/已暂停 · 未分组/)).toBeVisible();
  await p.goto("/links");
  await expect(p.getByText("测试友邻")).toHaveCount(0);
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto("/admin/links");
  for (let i = 1; i <= 4; i++) {
    await p.getByRole("button", { name: "新增友链" }).click();
    await p.getByLabel("站点名称").fill("邻居" + i);
    await p.getByLabel("站点地址").fill("https://site" + i + ".example.org");
    await p.getByRole("button", { name: "添加并公开" }).click();
    await expect(p.getByText("邻居" + i + " ↗")).toBeVisible();
  }
  await p.goto("/links");
  const batch = p.locator(".rotation-list a");
  await expect(batch).toHaveCount(3);
  const first = await batch.allTextContents();
  await p.getByRole("button", { name: "换一批友链" }).click();
  expect(new Set([...first, ...(await batch.allTextContents())]).size).toBe(4);
  await p.setViewportSize({ width: 320, height: 780 });
  await p.goto("/admin");
  await p.getByLabel("切换侧栏").click();
  await p.getByRole("dialog").getByText("全部文章").click();
  await expect(p).toHaveURL(/admin\/posts/);
});

test("整库导入还原路径、共享图片和双向链接", async ({
  page: p,
  browserName,
}) => {
  await login(p);
  await p.goto("/admin/posts");
  await p.getByText("Obsidian 笔记库", { exact: true }).click();
  const files = {
    "笔记/首页.md": strToU8(
      "首页 [[课程/复习#重点|下一篇]]\n\n![[附件/湖.png|320]]",
    ),
    "课程/复习.md": strToU8(
      "## 重点\n[返回](../笔记/首页.md)\n\n![图](../附件/湖.png)",
    ),
    "附件/湖.png": Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  };
  await p.getByLabel("选择笔记库 ZIP").setInputFiles({
    name: "library.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(files)),
  });
  await p.getByText("批量导入草稿").click();
  await expect(p.getByText("已导入 2 篇草稿")).toBeVisible();
  const download = p.waitForEvent("download", { timeout: 12000 });
  await p.getByText("导出整个笔记库").click();
  const zip = unzipSync(await readFile(await (await download).path()));
  for (const [name, content] of Object.entries(files)) {
    if (name.endsWith("md"))
      expect(strFromU8(zip[name])).toContain(strFromU8(content));
    else expect(Buffer.from(zip[name])).toEqual(content);
  }
  const list = (
    await (await p.request.get("/api/v1/admin/articles?limit=100")).json()
  ).data;
  const post = list.find((v: { title: string }) => v.title === "首页");
  expect(post.body).toContain("/posts/");
  await p.goto("/admin/posts/" + post.id);
  const x = (await p.locator(".note-title").boundingBox())!.x;
  await p.getByRole("button", { name: "文章属性" }).click();
  await expect(p.getByRole("dialog", { name: "文章属性" })).toBeVisible();
  expect((await p.locator(".note-title").boundingBox())!.x).toEqual(x);
  await p.keyboard.press("Escape");
  await p.getByTitle("资源链接").click();
  await expect(
    p.getByRole("heading", { name: /链接到当前笔记.*1 篇/ }),
  ).toBeVisible();
  await expect(p.locator(".note-references a")).toHaveCount(1);
  await p.locator(".resource > button").first().click();
  await expect(p.getByText("打开笔记")).toBeVisible();
  await p.keyboard.press("Escape");

  await expect(p.locator(".bn-editor img").first()).toHaveJSProperty(
    "naturalWidth",
    1,
  );
  await p
    .locator(".bn-editor p")
    .first()
    .click({ position: { x: 1, y: 10 } });
  await p.keyboard.insertText("新增中文 ");
  await p.getByRole("button", { name: "保存草稿" }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已保存",
  );
  await p.goto("/admin/posts");
  await p.getByText("Obsidian 笔记库", { exact: true }).click();
  const edited = p.waitForEvent("download");
  await p.getByText("导出整个笔记库").click();
  const archive = unzipSync(await readFile(await (await edited).path()));
  expect(strFromU8(archive["笔记/首页.md"])).toContain(
    "新增中文 " + strFromU8(files["笔记/首页.md"]),
  );
  expect(Buffer.from(archive["附件/湖.png"])).toEqual(files["附件/湖.png"]);
  // WebKit uses the copy button's user gesture and rejects clipboard-write.
  // WebKit 通过点击复制按钮取得授权，不支持预授予 clipboard-write。
  if (browserName === "chromium")
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await p.goto("/admin/posts/" + post.id);
  await p.getByTitle("资源链接").click();
  await p.locator(".resource > button").last().click();
  const downloaded = p.waitForEvent("download");
  await p.getByText("下载附件").click();
  expect(await readFile(await (await downloaded).path())).toEqual(
    files["附件/湖.png"],
  );
  await p.getByRole("dialog").getByText("复制", { exact: true }).click();
  await expect(p.getByText("已复制", { exact: true })).toBeVisible();
  await p.keyboard.press("Escape");
  await p.locator(".bn-editor p").first().click();
  await p.keyboard.press("ControlOrMeta+v");
  await expect(p.locator(".bn-editor img")).toHaveCount(2);
  await p.getByRole("button", { name: "阅读模式" }).click();
  await expect(p.locator(".reading img")).toHaveCount(2);
});

test("BlockNote 快捷菜单、源码、阅读和草稿重载", async ({ page: p }) => {
  await login(p);
  await test.step("媒体块共用上传窗口，快捷栏与占位按钮对齐", () =>
    mediaBlocks(p));
  await p.goto("/admin/posts/new");
  await p.locator(".bn-editor").click();
  await p.keyboard.type("/");
  await p.getByText("二级标题", { exact: true }).click();
  await p.keyboard.insertText("块标题");
  await p.keyboard.press("Enter");
  await p.keyboard.insertText("[[首页|文章]] ==重点==");
  for (let i = 0; i < 3; i++) await p.keyboard.press("Enter");
  await p.keyboard.insertText("  空  格  ");
  const distance = () =>
    p
      .locator(".bn-editor p, .reading > p")
      .evaluateAll(
        (ps) =>
          ps.at(-1)!.getBoundingClientRect().top -
          ps[0].getBoundingClientRect().top,
      );
  const before = await distance();
  await p.getByRole("button", { name: "Markdown 源码" }).click();
  await expect(p.locator(".cm-content")).toContainText("## 块标题");
  await expect(p.locator(".cm-content")).toContainText(
    "[[首页|文章]] ==重点==",
  );
  await p.getByRole("button", { name: "阅读模式" }).click();
  await expect(p.getByRole("heading", { name: "块标题" })).toBeVisible();
  expect(await distance()).toBeCloseTo(before, 0);
  expect(await p.locator(".reading > p").last().textContent()).toBe(
    "  空  格  ",
  );
  await p.getByRole("button", { name: "块编辑" }).click();
  await p.getByPlaceholder("文章标题").fill("块编辑文章");
  await p.getByRole("button", { name: "保存草稿" }).click();
  await expect(p.getByRole("status", { name: "保存状态" })).toHaveText(
    "已保存",
  );
  await expect(p).not.toHaveURL(/posts\/new/);
  await p.reload();
  await expect(p.locator(".bn-editor")).toContainText("[[首页|文章]] ==重点==");
  await expect(p.locator(".bn-editor p")).toHaveCount(4);
  expect(await p.locator(".bn-editor p").last().textContent()).toBe(
    "  空  格  ",
  );
});
test("自动草稿仅保留最新一份，手动版本可对比，块色跨模式保留", async ({
  page: p,
}) => {
  await login(p);
  const mode = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await mode("Markdown 源码");
  await p.locator(".cm-content").fill("初稿");
  await p.getByPlaceholder("文章标题").fill("自动保存校验");
  await mode("保存草稿");
  const status = p.getByRole("status", { name: "保存状态" });
  await expect(status).toHaveText("已保存");
  const id = p.url().split("/").pop();
  const revisions = async () =>
    (
      await (
        await p.request.get("/api/v1/admin/articles/" + id + "/revisions")
      ).json()
    ).data;
  await p.clock.install();
  for (const text of ["中间稿", "最终稿"]) {
    await p.locator(".cm-content").fill("<!--kc-color:red:orange-->\n" + text);
    await p.clock.fastForward(4000);
    await expect(status).toHaveText("未保存");
    await p.clock.fastForward(12000);
    await expect(status).toHaveText("已自动保存");
    const rows = await revisions();
    expect(rows).toHaveLength(2);
    expect(rows[0].autosave).toBe(true);
    expect(rows[0].body).toContain(text);
    expect(rows[1].body).toBe("初稿");
  }
  await mode("保存草稿");
  await expect(status).toHaveText("已保存");
  expect(await revisions()).toHaveLength(2);
  await p.reload();
  await expect(p.locator(".bn-editor")).toContainText("最终稿");
  const block = p.locator(".bn-editor [data-background-color=orange]").first();
  await expect(block).toBeVisible();
  const color = await block.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await p.locator(".bn-editor p").first().hover();
  await p.locator(".bn-side-menu button").last().click();
  await p.getByText("颜色", { exact: true }).hover();
  await p.getByText("蓝色").first().click();
  await mode("阅读模式");
  await expect(p.locator(".reading p")).toHaveAttribute("data-ink", "blue");
  await expect(p.locator(".reading p")).toHaveCSS("background-color", color);
  await p.getByTitle("历史版本").click();
  await p.locator(".version").first().click();
  await expect(p.locator(".changes .added").last()).toContainText("最终稿");
  await expect(p.locator(".changes .removed")).toContainText("初稿");
  await mode("完整查看");
  await expect(p.getByRole("dialog").locator(".reading")).toContainText(
    "最终稿",
  );

  await expect(p.getByRole("button", { name: "删除版本" })).toHaveCount(0);
  await p.keyboard.press("Escape");
  await p.locator(".version").last().click();
  await mode("删除版本");
  await mode("取消");
  expect(await revisions()).toHaveLength(2);
  await mode("删除版本");
  await mode("确认");
  await expect(p.locator(".version")).toHaveCount(1);
  const remaining = await revisions();
  expect(remaining).toHaveLength(1);
  expect(remaining[0].body).toContain("最终稿");
  await mode("Markdown 源码");
  for (const body of ["修订甲", "修订乙"]) {
    await p.locator(".cm-content").fill(body);
    await mode("保存草稿");
    await expect(status).toHaveText("已保存");
  }
  await expect(p.locator(".version")).toHaveCount(3);
  await expect(p.locator(".history-row input").first()).toBeDisabled();
  const rows = await revisions();
  const csrf = (await (await p.request.get("/api/v1/auth/csrf")).json()).data
    .token;
  for (const [invalid, status] of [
    [rows[0].revision, 409],
    [1, 404],
  ]) {
    const response = await p.request.delete(
      "/api/v1/admin/articles/" + id + "/revisions",
      {
        headers: { "X-CSRF-Token": csrf, Origin: new URL(p.url()).origin },
        data: { revisions: [rows[1].revision, invalid] },
      },
    );
    expect(response.status()).toBe(status);
    expect(await revisions()).toHaveLength(3);
  }
  await p.getByLabel("全选已加载").check();
  await mode("批量删除 (2)");
  await mode("取消");
  expect(await revisions()).toHaveLength(3);
  await mode("批量删除 (2)");
  await mode("确认");
  await expect(p.locator(".version")).toHaveCount(1);
  expect((await revisions()).map((v: { body: string }) => v.body)).toEqual([
    "修订乙",
  ]);
});

test("代码块语言与深浅主题在编辑和阅读中保持一致", async ({
  page: p,
  browserName,
}) => {
  await login(p);
  const mode = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await mode("Markdown 源码");
  await p.locator(".cm-content").fill("```js\nconst answer = 42;\n```");
  await mode("块编辑");
  const block = p.locator('.bn-editor [data-content-type="codeBlock"]');
  if (browserName === "chromium")
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  else
    // Record only writes that succeeded through the real user gesture.
    // WebKit 不支持预授予写入权限，只记录点击后成功写入的内容。
    await p.evaluate(() => {
      const write = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async (text) => {
        await write(text);
        document.body.dataset.copied = text;
      };
    });
  const copiedText = () =>
    browserName === "chromium"
      ? p.evaluate(() => navigator.clipboard.readText())
      : p.evaluate(() => document.body.dataset.copied);
  const language = block.getByRole("button", { name: "代码语言" });
  await expect(language).toHaveText("JavaScript");
  await block.getByRole("button", { name: "复制代码" }).click();
  await expect.poll(copiedText).toBe("const answer = 42;");
  await expect(block.locator(".hljs-keyword")).toHaveText("const");
  await block.locator(".hljs-keyword").click();
  await p.keyboard.press(
    process.platform === "darwin" ? "Meta+ArrowRight" : "End",
  );
  await p.keyboard.insertText(" // 最新");
  await expect(block.locator("code")).toHaveText("const answer = 42; // 最新");
  await block.getByRole("button", { name: "复制代码" }).click();
  await expect.poll(copiedText).toBe("const answer = 42; // 最新");
  await language.click();
  const search = p.getByRole("textbox", { name: "搜索语言" });
  await search.fill("ts");
  await p.getByRole("button", { name: "TypeScript", exact: true }).click();
  await expect(language).toHaveText("TypeScript");
  const theme = async (name: string) => {
    await mode("切换主题");
    await p.getByRole("menuitem", { name }).click();
  };
  await theme("浅色");
  await expect(block).toHaveCSS("background-color", "rgb(251, 251, 253)");
  await theme("深色");
  await expect(block).toHaveCSS("background-color", "rgb(28, 29, 34)");
  await mode("Markdown 源码");
  await expect(p.locator(".cm-content")).toContainText("```typescript");
  await mode("阅读模式");
  const snippet = p.locator(".reading .snippet");
  await expect(snippet.locator(".hljs-keyword")).toHaveText("const");
  await expect(snippet).toHaveCSS("background-color", "rgb(28, 29, 34)");
  await theme("浅色");
  await expect(snippet).toHaveCSS("background-color", "rgb(251, 251, 253)");
});

async function mediaBlocks(p: Page) {
  await p.getByText("添加封面").click();
  await p.getByText("上传本地图片").click();
  await expect(p.getByRole("group", { name: "文件拖放区" })).toBeVisible();
  await p.keyboard.press("Escape");
  for (const kind of ["图片", "音频", "视频", "文件"]) {
    await p.goto("/admin/posts/new");
    await p.locator(".bn-editor").click();
    await p.keyboard.type("/");
    await p
      .locator(".bn-suggestion-menu")
      .getByText(kind, { exact: true })
      .click();
    const dialog = p.getByRole("dialog", { name: "上传" + kind });
    await expect(
      dialog.getByRole("group", { name: "文件拖放区" }),
    ).toBeVisible();
    await p.keyboard.press("Escape");
    const target = p.locator(".bn-add-file-button").first();
    await target.hover();
    await expect
      .poll(() =>
        target.evaluate((el) => {
          const menu = document
            .querySelector(".bn-side-menu")
            ?.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return menu
            ? Math.abs(menu.top + menu.height / 2 - box.top - box.height / 2)
            : Infinity;
        }),
      )
      .toBeLessThan(2);
    if (kind === "文件") {
      await target.click();
      await dialog.getByRole("group", { name: "文件拖放区" }).evaluate((el) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File(["sample"], "example.7z"));
        dataTransfer.items.add(new File(["example"], "example.markdown"));
        el.dispatchEvent(
          new DragEvent("drop", { bubbles: true, dataTransfer }),
        );
      });
      await dialog.getByRole("button", { name: "开始上传" }).click();
      await expect(dialog).toHaveCount(0);
      await p.getByRole("button", { name: "Markdown 源码" }).click();
      await expect(p.locator(".cm-content")).toContainText(
        "[example.7z](asset:",
      );
      await expect(p.locator(".cm-content")).toContainText(
        "[example.markdown](asset:",
      );
      await p.goto("/admin/media");
      await p.getByRole("button", { name: "压缩包", exact: true }).click();
      await expect(p.getByText("example.7z", { exact: true })).toBeVisible();
      await p.getByRole("button", { name: "文档", exact: true }).click();
      await expect(
        p.getByText("example.markdown", { exact: true }),
      ).toBeVisible();
    }
  }
}

test("Claude 爬虫只能读取抓取规则，其他搜索引擎可访问公开内容", async ({
  request,
}) => {
  const get = (path: string, agent: string) =>
    request.get(path, { headers: { "User-Agent": agent }, maxRedirects: 0 });
  const rules = await get("/robots.txt", "ClaudeBot");
  expect(rules.status()).toBe(200);
  const groups = (await rules.text()).split(/\n\n/);
  for (const bot of ["ClaudeBot", "Claude-SearchBot", "Claude-User"]) {
    expect(groups.find((g) => g.includes("User-Agent: " + bot))).toMatch(
      /^Disallow: \/$/m,
    );
    const response = await get(
      "/posts/demo",
      `Mozilla/5.0 (compatible; ${bot}/1.0)`,
    );
    expect(response.status()).toBe(403);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  expect((await get("/rss.xml", "claudebot")).status()).toBe(403);
  expect((await get("/api/v1/blog/site", "Claude-User")).status()).toBe(403);
  for (const agent of [
    "Googlebot",
    "bingbot",
    "Baiduspider",
    "Mozilla/5.0",
    "NotClaudeBot",
  ]) {
    const entry = await get("/", agent);
    expect(entry.status()).toBe(307);
    const location = new URL(entry.headers().location);
    expect(location.pathname).toBe("/zh-CN");
    expect((await get(location.pathname, agent)).status()).toBe(200);
  }
  expect((await get("/admin/posts", "Mozilla/5.0")).status()).toBe(307);
});

test("切换管理页复用短期列表缓存", async ({ page }) => {
  await login(page);
  await page.goto("/admin/links");
  const nav = page.locator(".sidebar:visible nav");
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/admin/users") requests.push(path);
  });
  const users = nav.getByRole("link", { name: "用户管理" });
  await users.hover();
  await users.focus();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect(requests).toHaveLength(0);
  for (const name of ["用户管理", "页面管理", "用户管理"]) {
    await nav.getByRole("link", { name }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    if (name === "用户管理")
      await expect(page.getByText("正在读取用户…")).toHaveCount(0);
  }
  expect(requests).toHaveLength(1);
});

test("文章与媒体库切页复用缩略图，私有副本重新鉴权", async ({
  page,
  request,
  browserName,
}) => {
  await login(page);
  const token = (await (await page.request.get("/api/v1/auth/csrf")).json())
    .data.token;
  const headers = { "X-CSRF-Token": token, Origin: new URL(page.url()).origin };
  const raw = await readFile("public/hero-valley.webp");
  const admin = "/api/v1/admin/";
  const upload = await page.request.post(admin + "uploads", {
    headers,
    data: { name: "valley.webp", size: raw.length },
  });
  const id = (await upload.json()).data.id;
  const saved = await page.request.put(admin + "uploads/" + id + "/bytes", {
    headers: { ...headers, "Content-Type": "application/octet-stream" },
    data: raw,
  });
  const asset = (await saved.json()).data;
  const file = admin + "files/" + asset.id;
  const thumb = file + "/bytes?thumb=160";
  const privateImage = await page.request.get(thumb);
  expect(privateImage.headers()["cache-control"]).toContain("no-cache");
  const conditional = {
    headers: { "If-None-Match": privateImage.headers().etag },
  };
  expect((await page.request.get(thumb, conditional)).status()).toBe(304);
  expect((await request.get(thumb, conditional)).status()).toBe(401);
  const nav = page.locator(".sidebar:visible nav");
  const go = async (name: string) => {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  };
  await page.goto("/admin/media");
  const tile = page.locator('.thumbnail img[alt="valley.webp"]');
  await expect(tile).toHaveJSProperty("naturalWidth", 640);
  const privateURL = await tile.evaluate((img: HTMLImageElement) => img.src);
  expect(privateURL).toContain(file + "/bytes?");
  await go("友链管理");
  await go("媒体库");
  await expect(tile).toHaveJSProperty("naturalWidth", 640);
  const networkBodies = async (src: string): Promise<number[]> => {
    const url = new URL(src);
    const result = await request.get("/__test/thumbnail-transfers", {
      params: { path: url.pathname + url.search },
    });
    expect(result.ok()).toBe(true);
    return result.json();
  };
  if (browserName === "chromium") {
    const transfers = await page.evaluate(
      (url) =>
        (performance.getEntriesByName(url) as PerformanceResourceTiming[]).map(
          (entry) => entry.transferSize,
        ),
      privateURL,
    );
    // A 304 counts as 300 bytes of headers in Chromium Resource Timing.
    // Chromium 对 304 只计入 300 字节的响应头。
    expect(transfers.filter((bytes) => bytes > 300)).toHaveLength(1);
  }
  const privateBodies = await networkBodies(privateURL);
  expect(privateBodies).toHaveLength(1);
  expect(privateBodies[0]).toBeGreaterThan(0);
  expect(
    (
      await page.request.patch(file, {
        headers,
        data: { visibility: "public", expected_generation: asset.generation },
      })
    ).ok(),
  ).toBeTruthy();
  const title = "缩略图复用";
  const post = await page.request.post(admin + "articles", {
    headers,
    data: {
      title,
      slug: "cache-test",
      body: "图片",
      cover: asset.id,
      tags: [],
    },
  });
  expect(post.ok(), await post.text()).toBeTruthy();
  const summary = await page.request.get(
    admin +
      "articles?page=1&compact=1&covers=1&q=" +
      encodeURIComponent("图片"),
  );
  const row = (await summary.json()).data.rows.find(
    (a: { title: string }) => a.title === title,
  );
  expect(row.word_count).toBe(2);
  expect(row.body || "").toBe("");
  expect(row.cover_public).toBe(true);
  expect(row.cover_generation).toBeGreaterThan(asset.generation);
  const preloads: string[] = [];
  page.on("request", (r) => {
    if (r.headers()["next-router-prefetch"]) preloads.push(r.url());
  });
  await page.goto("/admin/posts");
  const start = await page.evaluate(() => performance.timeOrigin);
  for (const [name, locator, width] of [
    [
      "全部文章",
      page.locator("tr").filter({ hasText: title }).locator("img.list-cover"),
      160,
    ],
    ["媒体库", tile, 640],
  ] as const) {
    if (width === 640) await go(name);
    const read = async () => {
      await expect(locator).toHaveJSProperty("naturalWidth", width);
      if (browserName !== "chromium") {
        const src = await locator.evaluate(async (el: HTMLImageElement) => {
          await el.decode();
          return el.src;
        });
        return (await networkBodies(src)).map((bytes) => ({
          bytes,
          transfer: bytes,
        }));
      }
      return locator.evaluate(async (el: HTMLImageElement) => {
        await el.decode();
        return (
          performance.getEntriesByName(el.src) as PerformanceResourceTiming[]
        ).map((r) => ({ bytes: r.encodedBodySize, transfer: r.transferSize }));
      });
    };
    const first = await read();
    expect(first[0].transfer).toBeGreaterThan(0);
    expect(first[0].bytes).toBeGreaterThan(0);
    await expect(locator).toHaveAttribute("loading", "lazy");
    await expect(locator).toHaveAttribute("data-ready", "");
    expect(first[0].bytes).toBeLessThan(raw.length);
    await go("友链管理");
    await go(name);
    const second = await read();
    expect(second.length).toBeGreaterThan(0);
    expect(second.filter((r) => r.transfer > 0)).toEqual([first[0]]);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
  }
  expect(preloads).toEqual([]);
});

test("点击页面后并行取数，保存后只刷新关联数据", async ({ page }) => {
  await login(page);
  await page.goto("/admin/pages/new");
  await page.getByLabel("页面标题").fill("导航样本");
  await page.getByLabel("访问别名").fill("nav-sample");
  await page.locator(".cm-content").fill("导航正文");
  const save = page.getByRole("button", { name: "保存草稿", exact: true });
  await save.click();
  await expect(page).toHaveURL(/admin\/pages\/[a-f0-9-]{36}$/);
  const path = new URL(page.url()).pathname;
  await page.goto("/admin/pages");
  const edit = page.getByRole("link", { name: /导航样本/ });
  await edit.waitFor();
  const reads: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url()).pathname;
    if (req.method() === "GET" && url.startsWith("/api/v1/")) reads.push(url);
  });
  await edit.hover();
  await edit.focus();
  expect(reads).not.toContain("/api/v1" + path);
  let release!: () => void;
  const allowRoute = new Promise<void>((r) => {
    release = r;
  });
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      await allowRoute;
      await route.continue();
    },
  );
  const detail = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/v1" + path,
    { timeout: 5000 },
  );
  try {
    await edit.click();
    expect((await detail).ok()).toBeTruthy();
  } finally {
    release();
  }
  await expect(page.getByLabel("页面标题")).toHaveValue("导航样本");
  expect(reads.filter((u) => u === "/api/v1" + path)).toHaveLength(1);
  reads.length = 0;
  await page.getByLabel("页面标题").fill("导航更新");
  await save.click();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  expect(reads).not.toContain("/api/v1/users/me");
  expect(reads).not.toContain("/api/v1/blog/site");
  await page.getByRole("link", { name: "返回页面管理" }).click();
  await expect(page.getByRole("link", { name: /导航更新/ })).toBeVisible();
});

test("更新与授权保持同宽，权益随动效入场且锁可直接打开授权", async ({
  page,
}) => {
  const pro = process.env.INKYLA_E2E_PRO === "1";
  await login(page);
  await trackDeskEntrances(
    page,
    ".feature-list .desk-text, .feature-list .feature-row",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/admin/pages");
  await page.locator('aside a[title="更新与授权"]').click();
  const sheet = page.getByRole("dialog", { name: "更新与授权" });
  const updates = sheet.getByRole("button", { name: "系统更新", exact: true });
  const license = sheet.getByRole("button", {
    name: "许可证与权益",
    exact: true,
  });
  await expect(updates).toHaveAttribute("aria-pressed", "true");
  const positions = () =>
    sheet.evaluate((el) =>
      [el, ...el.querySelectorAll(".version-tabs button")].map((node) => [
        node.clientWidth,
        node.getBoundingClientRect().x,
      ]),
    );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 });
    await sheet.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))),
    );
    const start = await positions();
    await license.click();
    await expect(
      sheet.locator(".feature-list [data-plays]").first(),
    ).toBeAttached();
    if (!pro)
      await expect(
        sheet.locator(
          ".feature-list canvas, .feature-list [data-unexpected-canvas]",
        ),
      ).toHaveCount(0);
    await expect(sheet.locator(".feature-list .feature-row")).toHaveCount(5);
    await expect(
      sheet.locator('.feature-list [data-feature="ai.translate"]'),
    ).toContainText("AI 翻译");
    await expect(
      sheet.locator('.feature-list [data-unlocked="' + pro + '"]'),
    ).toHaveCount(5);
    await expect.poll(positions).toEqual(start);
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await updates.click();
    await expect.poll(positions).toEqual(start);
  }
  if (pro) {
    await license.click();
    await sheet.locator('button[data-feature="pages.advanced"]').click();
    const guide = page.getByRole("dialog", {
      name: "高级页面与项目托管使用说明",
    });
    await expect(guide).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guide).toHaveCount(0);
    await expect(license).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  if (!pro) {
    await page.locator('button[data-feature="pages.advanced"]').click();
    await expect(license).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.getByRole("button", { name: "首页动效", exact: true }).click();
    const toggle = page.getByRole("switch", { name: "首页动效" });
    const before = await toggle.isChecked();
    await toggle.click();
    await page.locator('button[data-feature="motion.advanced"]').click();
    await expect(license).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(toggle).toBeChecked({ checked: !before });
    await toggle.click();
  }
  await page.goto("/admin/ai");
  await expect(
    page.locator('[data-feature="ai.chat"] .feature-badge'),
  ).toHaveAttribute("data-unlocked", String(pro));
});

test("基础首页大屏可编辑发布，已解锁功能说明提供本站 MCP 配置和指令", async ({
  page,
  browserName,
}) => {
  await login(page);
  await page.goto("/admin/pages");
  const pro = process.env.INKYLA_E2E_PRO === "1";
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const guide = async (id: string, title: string) => {
    const trigger = page.locator('button[data-feature="' + id + '"]');
    await expect(trigger.locator(".feature-badge")).toHaveAttribute(
      "data-unlocked",
      "true",
    );
    await trigger.click();
    const panel = page.getByRole("dialog", { name: title + "使用说明" });
    await expect(panel).toBeVisible();
    await expect(panel.getByText("在后台操作")).toBeVisible();
    return panel;
  };
  if (pro) {
    await page.setViewportSize({ width: 390, height: 844 });
    const panel = await guide("pages.advanced", "高级页面与项目托管");
    await expect(
      panel.getByRole("link", { name: "打开 MCP 接入" }),
    ).toHaveAttribute("href", "/admin/ai/mcp");
    await expect(panel.locator("pre").first()).toContainText(
      new URL(page.url()).origin + "/api/v1/mcp",
    );
    await expect(panel.locator("pre").last()).toContainText("bundle");
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    if (browserName === "chromium")
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
    await panel.getByRole("button", { name: "复制独立页面指令" }).click();
    await expect(panel.getByText("已复制")).toBeVisible();
    if (browserName === "chromium")
      expect(
        await page.evaluate(() => navigator.clipboard.readText()),
      ).toContain("layout 为 standalone");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 960 });
  }
  await page.getByRole("link", { name: "编辑首页大屏" }).click();
  await expect(page.getByLabel("访问别名")).toHaveValue("home-hero");
  await expect(page.getByLabel("内容格式")).toHaveValue("html");
  await expect(page.locator('option[value="hero-link"]')).toHaveJSProperty(
    "disabled",
    !pro,
  );
  await page.getByLabel("页面标题").fill("大屏编辑测试");
  if (pro) {
    const help = await guide("design.hero", "高级首页设计");
    await expect(help.locator("pre").last()).toContainText("hero-link");
    await page.keyboard.press("Escape");
    await expect(help).toHaveCount(0);
    await expect(page.getByLabel("页面标题")).toHaveValue("大屏编辑测试");
  }
  await click("保存草稿");
  await expect(page).toHaveURL(/admin\/pages\/[a-f0-9-]{36}$/);
  await click("发布页面");
  await expect(
    page.getByRole("button", { name: "已发布", exact: true }),
  ).toBeVisible();
  const published = await page.request.get("/api/v1/blog/pages/home-hero");
  expect(published.ok()).toBeTruthy();
  expect((await published.json()).data.title).toBe("大屏编辑测试");
  await click("撤回页面");
  await click("确认");
  await click("删除页面");
  await click("确认");
  await expect(page).toHaveURL(/\/admin\/pages$/);
});

test("页面管理按权益开放首页、独立布局和项目，普通 HTML 始终可用", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/pages");
  const pro = process.env.INKYLA_E2E_PRO === "1";
  const template = page.locator('a[href$="/new?template=home-hero"]');
  await expect(template).toBeVisible();
  if (!pro) {
    await expect(
      page.getByRole("button", { name: /高级首页设计，Pro 未解锁/ }),
    ).toBeVisible();
  }
  await page.goto("/admin/pages/new");
  const format = page.getByLabel("内容格式");
  const layout = page.getByLabel("页面布局");
  const project = format.locator('option[value="bundle"]');
  const standalone = layout.locator('option[value="standalone"]');
  if (pro) {
    await expect(project).toHaveJSProperty("disabled", false);
    await expect(standalone).toHaveJSProperty("disabled", false);
    await format.selectOption("bundle");
    await expect(page.getByLabel("上传项目 ZIP")).toBeEnabled();
  } else {
    await expect(project).toHaveJSProperty("disabled", true);
    await expect(standalone).toHaveJSProperty("disabled", true);
  }
  await format.selectOption("html");
  await expect(layout).toHaveValue("site");
  await expect(format).toHaveValue("html");
});

test("页面管理预览固定且侧栏展开不改变表单宽度", async ({ page }) => {
  await login(page);
  await page.goto("/admin/pages");
  await page.getByRole("button", { name: "顶部导航", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const area = dialog.locator(".settings-layout");
  const preview = area.locator(".site-preview");
  const form = area.locator("form");
  const tabs = dialog.getByRole("navigation", { name: "全站布局" });
  await expect(preview).toBeVisible();
  await dialog.evaluate(async (el) =>
    Promise.all(el.getAnimations().map((a) => a.finished.then(() => true))),
  );
  for (const width of [1340, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await tabs.getByRole("button", { name: "顶部导航" }).click();
    if (width === 1340) {
      await dialog.getByRole("button", { name: "新增下拉菜单" }).click();
      await form
        .locator(".navigation-editor")
        .getByLabel("链接地址")
        .last()
        .fill("/example");
      await form
        .locator(".navigation-editor")
        .getByLabel("链接名称")
        .last()
        .fill("测试菜单项");
      const trigger = preview.getByRole("button", { name: /栏目/ }).last();
      const left = await trigger.evaluate(
        (el) => el.getBoundingClientRect().left,
      );
      await trigger.hover();
      await expect(preview.getByText("测试菜单项")).toBeInViewport();
      expect(
        await trigger.evaluate((el) => el.getBoundingClientRect().left),
      ).toBe(left);
      await tabs.hover();
    }
    const y = await preview.evaluate((el) => el.getBoundingClientRect().top);
    const scroll = width === 390 ? form : area;
    const offset = await scroll.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    expect(offset).toBeGreaterThan(100);
    expect(
      Math.abs(
        (await preview.evaluate((el) => el.getBoundingClientRect().top)) - y,
      ),
    ).toBeLessThan(2);
    await tabs.getByRole("button", { name: "侧栏管理" }).click();
    await expect(scroll).toHaveJSProperty("scrollTop", 0);
    const fields = form.locator("fieldset:visible").first();
    const before = await fields.evaluate((el) => el.clientWidth);
    await dialog.getByLabel("添加组件").selectOption("tags");
    await expect(fields).toHaveJSProperty("clientWidth", before);
    expect(
      await fields.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await tabs.getByRole("button", { name: "社交媒体" }).click();
    for (let i = 0; i < 3; i++)
      await dialog.getByRole("button", { name: "添加社交媒体" }).click();
    await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(
      preview.getByRole("heading", { name: "页脚预览" }),
    ).toBeInViewport();
  }
});

test("侧栏管理按页面和设备展示已保存的卡片", async ({ page: p }) => {
  await login(p);
  await p.goto("/admin/pages");
  await p.getByRole("button", { name: "侧栏管理" }).click();
  const dialog = p.getByRole("dialog");
  await dialog.getByLabel("添加组件").selectOption("markdown");
  await dialog.getByLabel("组件标题").fill("自定义推荐");
  await dialog.getByLabel("Markdown 内容").fill("**侧栏测试**");
  await expect(dialog.locator(".rail-markdown strong")).toHaveText("侧栏测试");
  await dialog.getByRole("switch", { name: "分类", exact: true }).click();
  await dialog.getByLabel("展示设备").selectOption("desktop");
  await dialog.getByLabel("预览设备").selectOption("mobile");
  await expect(dialog.locator(".rail-markdown")).toHaveCount(0);
  await dialog.getByLabel("预览设备").selectOption("desktop");
  await dialog
    .getByRole("button", { name: "上移", exact: true })
    .last()
    .click();
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await expect(p.locator(".desk-tips").getByText("已保存")).toBeVisible();
  await p.goto("/");
  await expect(p.locator(".rail-markdown strong")).toHaveText("侧栏测试");
  await p.setViewportSize({ width: 1440, height: 1800 });
  const custom = p.locator(".rail-item > section:has(.rail-markdown)");
  await p.locator(".home-stage[data-ready] .hero-down").click();
  if (particlesEnabled) {
    await expect(custom.locator(":scope > canvas")).toHaveCount(1);
    await expect(custom.locator("h3")).toHaveCSS("clip-path", /inset/);
  } else {
    await expect(p.locator(".home-stage")).toHaveAttribute("data-docked", "");
    await expect(custom).toHaveCSS("opacity", "1");
  }
  await expect(custom.locator("canvas")).toHaveCount(0);
  await expect(custom.locator("h3")).toHaveCSS("clip-path", "none");
  await expect(
    p.locator(".rail-item").last().locator(".site-counts"),
  ).toHaveCount(1);
  await p.setViewportSize({ width: 390, height: 850 });
  await expect(p.locator(".rail-markdown")).toBeHidden();
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.goto("/categories");
  await expect(p.locator(".rail-markdown")).toHaveCount(0);

  await p.goto("/admin/pages");
  await p.getByRole("button", { name: "侧栏管理" }).click();
  const remove = dialog.getByRole("button", { name: "移除", exact: true });
  await expect(remove).toHaveCount(6);
  for (let i = 0; i < 6; i++) await remove.first().click();
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await expect(p.locator(".desk-tips").getByText("已保存")).toBeVisible();
  await p.goto("/");
  await expect(p.locator(".feed")).toBeAttached();
  await expect(p.locator(".rail")).toHaveCount(0);
  await p.goto("/admin/pages");
  await p.getByRole("button", { name: "侧栏管理" }).click();
  await dialog.getByRole("button", { name: "恢复默认" }).click();
  await p.getByRole("button", { name: "确认", exact: true }).click();
  await expect(remove).toHaveCount(5);
  await dialog.getByRole("button", { name: "保存设置" }).click();
  await expect(p.locator(".desk-tips").getByText("已保存")).toBeVisible();
  await p.goto("/");
  await expect(p.locator(".rail .profile")).toHaveCount(1);
});

test("站主关闭首页动效后直接翻页并可重新开启", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "外观", exact: true }).click();
  await expect(page.getByRole("switch", { name: "首页动效" })).toHaveCount(0);
  const stage = page.locator(".home-stage[data-ready]");
  for (const enabled of [false, true]) {
    await page.goto("/admin/pages");
    await page.getByRole("button", { name: "首页动效", exact: true }).click();
    const toggle = page.getByRole("switch", { name: "首页动效" });
    await expect(toggle).toBeChecked({ checked: !enabled });
    await toggle.click();
    const sdkLink = page.getByRole("link", { name: "动效 SDK 文档" });
    if (process.env.INKYLA_E2E_PRO === "1") await expect(sdkLink).toBeVisible();
    else await expect(sdkLink).toHaveCount(0);
    await page.getByRole("button", { name: "保存设置" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^已保存$/ }),
    ).toBeVisible();
    await page.goto("/");
    await expect(stage.locator(".home-hero")).toBeVisible();
    if (enabled)
      await expect(stage).toHaveAttribute("data-motion", defaultMotion);
    const instant = await stage.evaluate((root) => {
      root.querySelector<HTMLElement>(".hero-down")!.click();
      return (
        root.hasAttribute("data-docked") && !root.hasAttribute("data-turning")
      );
    });
    expect(instant).toBe(!enabled);
    if (enabled) {
      await expectHomeTurn(stage);
      if (particlesEnabled)
        await expect(
          stage.locator(".rail-item > section > canvas").first(),
        ).toBeAttached();
      else await expect(stage.locator(".home-hero")).toBeHidden();
    } else {
      await expect(stage.locator("#feed")).toHaveJSProperty("inert", false);
      await expect(
        stage.locator("canvas, [data-queued], [data-forming]"),
      ).toHaveCount(0);
      await page.keyboard.press("PageUp");
      await expect(stage.locator(".home-hero")).toBeVisible();
      await expect(stage.locator("canvas")).toHaveCount(0);
    }
  }
});

async function motionExample(page: Page) {
  const response = await page.request.get("/motion-example.json");
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toContain("no-store");
  return {
    name: "motion-example.json",
    mimeType: "application/json",
    buffer: await response.body(),
  };
}

test("四款内置动效可独立切换，未授权时不能取用 SDK", async ({
  page,
  request,
}) => {
  const downloads = [
    "/motion-sdk.md",
    "/motion-example.json",
    "/motion-sdk/kit.zip",
  ];
  for (const url of downloads) {
    const response = await request.get(url);
    expect([403, 404]).toContain(response.status());
  }
  await login(page);
  const ids = [
    "minimal",
    "inkyla:ink-wipe",
    "inkyla:page-turn",
    "inkyla:soft-zoom",
  ];
  const free = !particlesEnabled;
  const available = free ? ids : [...ids, "character-assembly"];
  const checkChoices = async (select: Locator, home = false) => {
    const locked = select.locator('option[value="character-assembly"]');
    await expect(locked).toHaveJSProperty("disabled", free);
    if (free)
      await expect(locked).toHaveText("字符聚合 · Character Assembly · 🔒 Pro");
    await expect(select.locator('option[value=""]')).toHaveCount(home ? 1 : 0);
    if (home)
      await expect(select.locator('option[value=""]')).toHaveText(
        "跟随部署配置",
      );
    const enabled = await select
      .locator("option:enabled")
      .evaluateAll((opts) =>
        opts.map((o) => (o as HTMLOptionElement).value).filter(Boolean),
      );
    expect(enabled.sort()).toEqual([...available].sort());
  };
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "外观", exact: true }).click();
  await page.getByRole("button", { name: "动效设置", exact: true }).click();
  const desk = page.getByRole("combobox", { name: "后台动画库" });
  await expect(desk).toHaveValue(defaultMotion);
  await checkChoices(desk);
  if (free) {
    await expect(page.getByLabel("选择后台动效包")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "使用浮屿" })).toHaveCount(0);
    await expect(page.getByLabel("后台入场速度")).toHaveCount(0);
  }
  for (const id of available) {
    await desk.selectOption(id);
    await expect(page.getByLabel("后台动效预览")).toHaveAttribute(
      "data-desk-library",
      id,
    );
  }
  await desk.selectOption(available.find((id) => id !== defaultMotion)!);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByRole("button", { name: "放弃修改" })).toBeDisabled();
  const manage = async () => {
    await page.goto("/admin/pages");
    await page.getByRole("button", { name: "首页动效", exact: true }).click();
  };
  await manage();
  const select = page.getByRole("combobox", { name: "动画库" });
  await checkChoices(select, true);
  if (free) {
    await expect(page.getByLabel("选择动效包")).toHaveCount(0);
    await expect(page.getByLabel("翻页时长")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "动效 SDK 文档" })).toHaveCount(
      0,
    );
    for (const url of downloads) {
      const response = await page.request.get(url);
      expect([403, 404]).toContain(response.status());
    }
    const doc = await page.request.get("/motion-sdk");
    expect(await doc.text()).not.toContain("验证 JSON 动效包");
    expect(await doc.text()).not.toContain("TypeScript 接入");
  }
  const original = await select.inputValue();
  const save = async (id: string) => {
    if ((await select.inputValue()) === id) return;
    await select.selectOption(id);
    await page.getByRole("button", { name: "保存设置" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^已保存$/ }),
    ).toBeVisible();
  };
  for (const id of available) {
    await save(id);
    await page.goto("/");
    const stage = page.locator(".home-stage");
    await expect(stage).toHaveAttribute("data-motion", id);
    await stage.locator(".hero-down").click();
    if (free) await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(stage).toHaveAttribute("data-docked", "");
    await expect(stage).not.toHaveAttribute("data-turning", "");
    await expect(stage.locator("#feed")).toHaveJSProperty("inert", false);
    await manage();
  }
  await save(original);
});

test("首页动效包可预览、保存、切换和移除", async ({ page }) => {
  test.skip(process.env.INKYLA_E2E_PRO !== "1", "需要站点自定义动效授权");
  await login(page);
  async function settings() {
    await page.goto("/admin/pages");
    await page.getByRole("button", { name: "首页动效", exact: true }).click();
  }
  async function save() {
    await page.getByRole("button", { name: "保存设置" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^已保存$/ }),
    ).toBeVisible();
  }
  await settings();
  const file = page.getByLabel("选择动效包");
  const library = page.getByRole("combobox", { name: "动画库" });
  const duration = page.getByLabel("翻页时长");
  await page.getByRole("button", { name: "使用浮屿" }).click();
  await expect(library).toHaveValue("inkyla-floating-isle");
  await page.getByRole("button", { name: "移除当前包" }).click();
  await expect(library).toHaveValue("character-assembly");
  await file.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":1,"script":"invalid"}'),
  });
  await expect(page.getByText(/仅支持模板中的字段/)).toBeVisible();
  await file.setInputFiles(await motionExample(page));
  await expect(library).toHaveValue("breeze");
  await duration.fill("1100");
  const tabs = page.getByRole("navigation", { name: "全站布局" });
  await tabs.getByRole("button", { name: "侧栏管理" }).click();
  await tabs.getByRole("button", { name: "首页动效" }).click();
  await expect(library).toHaveValue("breeze");
  await expect(duration).toHaveValue("1100");
  const docsTab = page.waitForEvent("popup");
  await page.getByRole("link", { name: "动效 SDK 文档" }).click();
  const docs = await docsTab;
  await expect(
    docs.getByRole("heading", { name: "首页动效 SDK" }),
  ).toBeVisible();
  await expect(
    docs.getByRole("link", { name: "下载轻风示例" }),
  ).toHaveAttribute("href", "/motion-example.json");
  await expect(
    docs.getByRole("heading", { name: "TypeScript 接入" }),
  ).toBeVisible();
  const probe = docs.getByLabel("验证 JSON 动效包");
  await probe.setInputFiles(await motionExample(page));
  await expect(docs.getByText(/验证通过 · 轻风/)).toBeVisible();
  const broken = {
    name: "error.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...(await (await page.request.get("/motion-example.json")).json()),
        card: [{ x: 0, y: 0, scale: 100, rotate: 0, opacity: 10 }],
      }),
    ),
  };
  await probe.setInputFiles(broken);
  await expect(docs.getByText(/验证失败 .*card\[0\].opacity/)).toBeVisible();
  await file.setInputFiles(broken);
  await expect(page.getByText(/未通过验证.*card\[0\].opacity/)).toBeVisible();
  await expect(library).toHaveValue("breeze");
  const kit = await page.request.get("/motion-sdk/kit.zip");
  expect(kit.headers()["content-type"]).toContain("application/zip");
  expect((await kit.body()).includes("check.mjs")).toBe(true);
  await docs.close();
  await page.getByLabel("首屏错峰间隔").fill("125");
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "预览动效" }).click();
  const preview = await popup;
  const stage = preview.locator(".home-stage");
  await expect(stage).toHaveAttribute("data-motion", "breeze");
  const effects = await stage.evaluate((root) => {
    root.querySelector<HTMLElement>(".hero-down")!.click();
    const cards = Array.from(root.querySelectorAll(".mosaic > *"), (item) =>
      Number(item.getAnimations()[0]?.effect?.getTiming().delay),
    );
    return {
      hero: root.querySelector(".home-hero")!.getAnimations().length,
      cards,
    };
  });
  expect(effects.hero).toBe(1);
  expect(effects.cards[1] - effects.cards[0]).toBe(125);
  await expect(stage).not.toHaveAttribute("data-turning", "");
  await expect(stage).toHaveAttribute("data-docked", "");
  await expect(stage.locator("canvas")).toHaveCount(0);
  await preview.evaluate(() =>
    sessionStorage.setItem(
      "kc-motion-preview",
      JSON.stringify({ library: "broken", packages: [{ id: "broken" }] }),
    ),
  );
  await preview.reload();
  await expect(stage).toHaveAttribute("data-motion-error", /版本/);
  await expect(stage).not.toHaveAttribute("data-motion", "broken");
  await stage.locator(".hero-down").click();
  await expect(stage).toHaveAttribute("data-docked", "");
  await expect(stage.locator("#feed")).toHaveJSProperty("inert", false);
  await preview.close();
  const published = async () =>
    await (await page.request.get("/api/v1/blog/site")).text();
  expect(await published()).not.toContain("breeze");
  await save();
  expect(await published()).toContain("breeze");
  await page.goto("/");
  await expect(page.locator(".home-stage")).toHaveAttribute(
    "data-motion",
    "breeze",
  );
  await settings();
  await expect(library).toHaveValue("breeze");
  await expect(duration).toHaveValue("1100");
  await library.selectOption("minimal");
  await page.getByRole("button", { name: "重置参数" }).click();
  await save();
  expect(await published()).not.toContain("breeze");
  await page.goto("/");
  await expect(page.locator(".home-stage")).toHaveAttribute(
    "data-motion",
    "minimal",
  );
  await settings();
  await library.selectOption("breeze");
  await page.getByRole("button", { name: "移除当前包" }).click();
  await expect(library).toHaveValue("character-assembly");
  await save();
  await settings();
  await expect(library.locator("option[value=breeze]")).toHaveCount(0);
});

test("后台独立选择动效和参数，预览与导入不修改首页配置", async ({ page }) => {
  test.skip(process.env.INKYLA_E2E_PRO !== "1", "需要站点自定义动效授权");
  await login(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const desk = page.locator(".desk");
  const library = page.getByRole("combobox", { name: "后台动画库" });
  const speed = page.getByRole("combobox", { name: "后台入场速度" });
  const stagger = page.getByRole("combobox", { name: "后台错峰间隔" });
  const preview = page.getByLabel("后台动效预览");
  const settings = async () => {
    await page.goto("/admin/settings");
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.getByRole("button", { name: "动效设置", exact: true }).click();
  };
  await settings();
  const sheet = page.getByRole("dialog", { name: "后台动效设置" });
  await expect(sheet).toHaveAttribute("data-slot", "sheet-content");
  await expect
    .poll(() =>
      sheet.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return (
          box.left > 0 &&
          Math.abs(box.right - innerWidth) < 1 &&
          box.height === innerHeight
        );
      }),
    )
    .toBe(true);
  const replay = sheet.getByRole("button", { name: "重播后台动效" });
  const reset = sheet.getByRole("button", { name: "重置参数" });
  await expect(replay).toHaveText("重播");
  await expect(reset).toBeDisabled();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() =>
        sheet.evaluate((el) => {
          const drawer = el.getBoundingClientRect();
          const preview = el
            .querySelector(".motion-preview")!
            .getBoundingClientRect();
          const button = el
            .querySelector(".motion-preview button")!
            .getBoundingClientRect();
          return (
            drawer.right - button.right >= 16 &&
            button.top - preview.top >= 12 &&
            el.scrollWidth <= el.clientWidth
          );
        }),
      )
      .toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(library).toHaveValue("character-assembly");
  await sheet.getByRole("button", { name: "使用浮屿" }).click();
  await expect(preview).toHaveAttribute(
    "data-desk-library",
    "inkyla-floating-isle",
  );
  await sheet.getByRole("button", { name: "移除当前包" }).click();
  await expect(stagger).toHaveValue("62");
  await expect(speed).toHaveValue("320");
  await library.selectOption("minimal");
  await speed.selectOption("400");
  await expect(reset).toBeEnabled();
  await speed.selectOption("320");
  await expect(reset).toBeDisabled();
  await speed.selectOption("400");
  await stagger.selectOption("0");
  await expect(preview).toHaveAttribute("data-desk-library", "minimal");
  await expect(desk).toHaveAttribute("data-desk-library", "character-assembly");
  await replay.click();
  await expect
    .poll(() =>
      preview.evaluate((el) =>
        Array.from(el.children, (item) => {
          const timing = item.getAnimations()[0]?.effect?.getTiming();
          return [timing?.duration, timing?.delay];
        }),
      ),
    )
    .toEqual([
      [275, 0],
      [275, 0],
      [275, 0],
    ]);
  await expect(preview.locator("canvas")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("button", { name: "动效设置", exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("button", { name: "放弃修改" })).toBeEnabled();
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(desk).toHaveAttribute("data-desk-library", "minimal");
  await page.goto("/");
  await expect(page.locator(".home-stage")).toHaveAttribute(
    "data-motion",
    "character-assembly",
  );
  await settings();
  await expect(library).toHaveValue("minimal");
  await expect(speed).toHaveValue("400");
  await expect(stagger).toHaveValue("0");
  await page
    .getByLabel("选择后台动效包")
    .setInputFiles(await motionExample(page));
  await expect(library).toHaveValue("breeze");
  await expect(preview).toHaveAttribute("data-desk-library", "breeze");
  await replay.click();
  await expect
    .poll(() =>
      preview.evaluate(
        (el) =>
          (
            el.firstElementChild?.getAnimations()[0]?.effect as
              KeyframeEffect | undefined
          )?.getKeyframes()[0]?.transform,
      ),
    )
    .toContain("56px");
  await page.keyboard.press("Escape");
  const toggle = page.getByRole("switch", { name: "后台入场动效" });
  await toggle.click();
  await expect(desk).toHaveAttribute("data-desk-motion", "on");
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(desk).toHaveAttribute("data-desk-motion", "off");
  await page.goto("/admin/pages");
  await page.getByRole("button", { name: "首页动效", exact: true }).click();
  await expect(page.getByRole("switch", { name: "首页动效" })).toBeChecked();
  await expect(
    page
      .getByRole("combobox", { name: "动画库" })
      .locator("option[value=breeze]"),
  ).toHaveCount(0);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "外观", exact: true }).click();
  await toggle.click();
  await page.getByRole("button", { name: "动效设置", exact: true }).click();
  await expect(library).toHaveValue("breeze");
  await page.getByRole("button", { name: "移除当前包" }).click();
  await expect(library).toHaveValue("character-assembly");
  await reset.click();
  await expect(speed).toHaveValue("320");
  await expect(stagger).toHaveValue("62");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(replay).toBeHidden();
  await expect(preview.locator("canvas, [data-desk-waiting]")).toHaveCount(0);
});

test("后台标题仅在进入时播放动效，切换配置不重播并尊重减少动态效果", async ({
  page: p,
}) => {
  await login(p);
  await trackDeskEntrances(p, ".desk-title");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.goto("/admin/settings");
  const title = p.locator(".desk-title");
  await expect(p.locator(".desk")).toHaveAttribute(
    "data-desk-library",
    defaultMotion,
  );
  await expect(title).toHaveAttribute("data-plays", "1");
  await expect(title.locator("canvas")).toHaveCount(0);
  await expect(title).not.toHaveAttribute("data-unexpected-canvas", "true");
  await expect(title.locator("span")).toHaveCSS("clip-path", "none");
  const tabs = p
    .getByRole("navigation", { name: "站点设置" })
    .getByRole("button");
  await expect(tabs).toHaveCount(9);
  const positions = () =>
    tabs.evaluateAll((items) =>
      items.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x + scrollX, y + scrollY, width, height];
      }),
    );
  const before = await positions();
  for (const tab of await tabs.all()) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true");
    expect(await positions()).toEqual(before);
  }
  await expect(title).toHaveAttribute("data-plays", "1");
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto("/admin/media");
  await expect(title).toHaveText("媒体库");
  await expect(title).not.toHaveAttribute("data-plays", /.+/);
  await expect(title.locator("span")).toHaveCSS("clip-path", "none");
});

test("后台导航按钮按下和换色时保持原位，主题菜单不跟随缩放", async ({
  page: p,
}) => {
  await login(p);
  await p.goto("/admin/settings");
  const header = p.locator(".desk-body > header");
  const trigger = header.getByRole("button", { name: "切换主题" });
  const menu = p.getByRole("menu", { name: "主题" });
  await expect(p.getByRole("button", { name: "基本信息" })).toBeVisible();
  const layout = () =>
    header.evaluate((el) => {
      const items = el.querySelectorAll(
        ":scope > button, :scope > a, :scope > button > svg, :scope > a > svg",
      );
      return Array.from(items, (node) => node.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => [r.x, r.y, r.width, r.height]);
    });
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: 860 });
    await p.mouse.move(0, 0);
    const before = await layout();
    for (const label of ["深色", "浅色", "跟随系统"]) {
      await trigger.hover();
      await p.mouse.down();
      await expect(menu).toBeVisible();
      const first = await menu.boundingBox();
      await header.evaluate((el) =>
        Promise.all(
          el
            .getAnimations({ subtree: true })
            .map((a) => a.finished.catch(() => {})),
        ),
      );
      expect(await layout()).toEqual(before);
      await p.mouse.up();
      await expect(menu.getByRole("menuitem", { name: label })).toBeVisible();
      expect(await menu.boundingBox()).toEqual(first);
      await menu.getByRole("menuitem", { name: label }).click();
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      expect(await layout()).toEqual(before);
    }
    await trigger.press("Enter");
    await expect(menu.locator('[aria-current="true"]')).toHaveText("跟随系统");
    await p.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("后台统计按位置逐项入场，滚回不重播，外观开关跨页面保留", async ({
  page: p,
}) => {
  await login(p);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await trackDeskEntrances(p, ".stats > .panel > div");
  const stats = p.locator(".stats > .panel > div");
  const canvases = p.locator(".desk canvas");
  const played = p.locator('.stats [data-plays="1"]');
  const dashboard = Promise.withResolvers<void>();
  await p.route(
    "**/api/v1/admin/dashboard",
    async (route) => {
      await dashboard.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await p.goto("/admin");
  const recent = p.getByRole("heading", { name: "最近编辑" });
  await expect(p.locator(".stat-placeholder")).toHaveCount(4);
  const start = await recent.boundingBox();
  dashboard.resolve();
  await expect(played).toHaveCount(4);
  await expect(p.locator(".stats [data-unexpected-canvas]")).toHaveCount(0);
  expect(await recent.boundingBox()).toEqual(start);
  const timings = await stats.evaluateAll((cards) =>
    cards.map((c) => Number(c.getAttribute("data-delay"))),
  );
  for (let i = 1; i < 4; i++)
    expect(timings[i]).toBeGreaterThan(timings[i - 1]);
  await expect(stats.first()).toHaveAttribute(
    "data-clip",
    particlesEnabled ? /inset/ : "none",
  );
  await expect(canvases).toHaveCount(0);
  await expect(stats.first().locator("strong")).toHaveCSS("clip-path", "none");
  await p.setViewportSize({ width: 390, height: 290 });
  await p.reload();
  await expect(stats).toHaveCount(4);
  await expect(stats.last()).toHaveAttribute("data-desk-waiting", "");
  await expect(stats.last()).not.toHaveAttribute("data-plays", /.+/);
  await stats.last().scrollIntoViewIfNeeded();
  await expect(stats.last()).toHaveAttribute("data-plays", "1");
  await p.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvases).toHaveCount(0);
  await expect(stats.last().locator("strong")).toHaveCSS("clip-path", "none");
  await expect(p.locator("[data-desk-waiting]")).toHaveCount(0);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto("/admin/settings");
  const appearance = p.getByRole("button", { name: "外观", exact: true });
  const motion = p.getByRole("switch", { name: "后台入场动效" });
  await appearance.click();
  await expect(motion).toBeChecked();
  await motion.click();
  await expect(motion).not.toBeChecked();
  await expect(p.locator(".desk")).toHaveAttribute("data-desk-motion", "on");
  await p.getByRole("button", { name: "放弃修改" }).click();
  await p
    .getByRole("dialog", { name: "请确认操作" })
    .getByRole("button", { name: "确认", exact: true })
    .click();
  await expect(motion).toBeChecked();
  await motion.click();
  await p.getByRole("button", { name: "保存设置" }).click();
  await expect(p.locator(".desk")).toHaveAttribute("data-desk-motion", "off");
  await p.locator(".sidebar").getByRole("link", { name: "控制台" }).click();
  await expect(stats).toHaveCount(4);
  await expect(p.locator(".desk")).toHaveAttribute("data-desk-motion", "off");
  await expect(p.locator(".stats [data-plays]")).toHaveCount(0);
  await expect(canvases).toHaveCount(0);
  await p.goto("/admin/settings");
  await appearance.click();
  await expect(motion).not.toBeChecked();
  await motion.click();
  await p.getByRole("button", { name: "保存设置" }).click();
  await expect(p.locator(".desk")).toHaveAttribute("data-desk-motion", "on");
  await p.goto("/admin");
  await expect(played).toHaveCount(4);
  await expect(canvases).toHaveCount(0);
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await p.evaluate(() => scrollTo(0, 0));
  await p.getByLabel("统计周期").selectOption("7");
  await expect(played).toHaveCount(4);
  await expect(canvases).toHaveCount(0);
});

test("列表数据返回前不显示临时分页位置", async ({ page: p }) => {
  await login(p);
  for (const [section, endpoint] of [
    ["posts", "articles?page=1&compact=1&covers=1&limit=10"],
    ["comments", "comments?page=1&limit=10"],
    ["users", "users?"],
    ["media", "files?"],
  ]) {
    const gate = Promise.withResolvers<void>();
    await p.route(
      "**/api/v1/admin/" + endpoint + "*",
      async (route) => {
        await gate.promise;
        await route.continue();
      },
      { times: 1 },
    );
    const pager = p.getByRole("button", { name: "下一页" });
    try {
      await p.goto("/admin/" + section);
      await expect(
        p
          .locator("main [role=status]")
          .filter({ hasText: /加载中|正在读取用户|正在读取文件/ }),
      ).toBeAttached();
      await expect(pager).toHaveCount(0);
    } finally {
      gate.resolve();
    }
    await expect(pager).toBeVisible();
  }
});

test("列表与配置文字按可见顺序入场，切回配置时重播且输入不重播", async ({
  page: p,
}) => {
  await login(p);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await trackDeskEntrances(p, ".desk-text");
  await p.setViewportSize({ width: 1440, height: 900 });
  const articles = Array.from({ length: 12 }, (_, i) => ({
    id: String(i + 1),
    title: "山与湖 " + i,
    slug: "lake-" + i,
    tags: ["摄影", "徒步"],
    revision: 1,
    published_revision: 1,
    published_at: "2026-12-26",
  }));
  await p.route("**/api/v1/admin/articles?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset"));
    const limit = Number(params.get("limit"));
    return route.fulfill({
      json: {
        data: {
          rows: articles.slice(offset, offset + limit),
          total: articles.length,
        },
      },
    });
  });
  await p.goto("/admin/posts");
  const rows = p.locator(".records tbody tr");
  await expect(rows).toHaveCount(10);
  await expect(rows.last().locator('[data-plays="1"]')).toHaveCount(3);
  const delays = await rows.evaluateAll((list) =>
    list.map((row) => Number(row.getAttribute("data-delay"))),
  );
  for (let i = 1; i < delays.length; i++)
    expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  await expect(rows.first().locator('small [data-plays="1"]')).toContainText(
    "/lake-0 · #摄影 · #徒步 · 2026-12-26",
  );
  for (const name of ["文章属性", "取消发布", "删除"]) {
    await expect(
      rows.first().getByRole("button", { name, exact: true }),
    ).toBeVisible();
  }
  await expect(rows.first().locator('.stage [data-plays="1"]')).toHaveText(
    "已发布",
  );
  await expect(rows.locator("canvas, [data-unexpected-canvas]")).toHaveCount(0);
  expect(await p.evaluate(() => document.documentElement.scrollHeight)).toBe(
    900,
  );
  await checkSelection(p, rows.last().getByRole("checkbox"));
  const next = p.getByRole("button", { name: "下一页" });
  await next.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last().locator('[data-plays="1"]')).toHaveCount(3);
  await p.getByRole("button", { name: "上一页" }).click();
  await expect(rows).toHaveCount(10);
  await expect(rows.last().locator('[data-plays="1"]')).toHaveCount(3);
  await p.unroute("**/api/v1/admin/articles?*");
  await p.goto("/admin/pages");
  const names = p.locator("main section strong .desk-text:visible");
  await expect(names.first()).toHaveAttribute("data-plays", "1");
  await expect(names.nth(2)).toHaveAttribute("data-plays", "1");
  expect(Number(await names.nth(2).getAttribute("data-start"))).toBeGreaterThan(
    Number(await names.first().getAttribute("data-start")),
  );
  await expect(names.first()).toHaveAttribute(
    "data-clip",
    particlesEnabled ? /inset/ : "none",
  );
  await p.goto("/admin/settings");
  const basics = p.locator(".site-columns:not([hidden]) label .desk-text");
  await expect(basics.last()).toHaveAttribute("data-plays", "1");
  await expect(basics.locator("canvas")).toHaveCount(0);
  const title = p.getByLabel("站点名称", { exact: true });
  const initial = await title.inputValue();
  await title.fill(initial + "修改");
  await expect(basics.first()).toHaveAttribute("data-plays", "1");
  await p.getByRole("button", { name: "外观", exact: true }).click();
  const theme = p.locator('label[for="site-brand"] .desk-text');
  await expect(theme).toHaveAttribute("data-plays", "1");
  await p.getByRole("button", { name: "基本信息", exact: true }).click();
  await expect(basics.first()).toHaveAttribute("data-plays", "2");
  await expect(title).toHaveValue(initial + "修改");
  await title.fill(initial);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await expect(p.locator(".desk-text canvas")).toHaveCount(0);
  await expect(basics.first().locator("[data-desk-ink]")).toHaveCSS(
    "clip-path",
    "none",
  );
  await p.getByRole("button", { name: "邮件服务", exact: true }).click();
  await expect(p.locator(".mail-panels .desk-text").first()).toBeVisible();
  await expect(p.locator(".mail-panels [data-plays]")).toHaveCount(0);
});

test("侧栏当前页在悬停时保留反色，发布趋势的日期刻度不随提示移动", async ({
  page: p,
}) => {
  await login(p);
  await p.goto("/admin");
  const active = p.locator('.sidebar nav a[aria-current="page"]');
  const colors = () =>
    active.evaluate(async (el) => {
      await Promise.all(
        el.getAnimations().map((a) => a.finished.catch(() => {})),
      );
      const { color, backgroundColor } = getComputedStyle(el);
      return [color, backgroundColor];
    });
  for (const colorScheme of ["light", "dark"] as const) {
    await p.emulateMedia({ colorScheme });
    await p.mouse.move(0, 0);
    await expect(p.locator("html")).toHaveClass(new RegExp(colorScheme));
    const before = await colors();
    await active.hover();
    expect(await colors()).toEqual(before);
  }
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: 900 });
    const bars = p.locator(".publish-bars > div");
    const label = bars.last().locator("small");
    const plot = p.getByRole("slider", { name: "每日发布数量" });
    await p.mouse.move(0, 0);
    await expect(label).toBeVisible();
    const before = await label.boundingBox();
    await bars.nth(10).hover();
    await expect(plot.locator(".publish-tip")).toBeVisible();
    expect(await label.boundingBox()).toEqual(before);
    await p.mouse.move(0, 0);
    await expect(plot.locator(".publish-tip")).toHaveCount(0);
    expect(await label.boundingBox()).toEqual(before);
  }
});

test("Free 站点激活后换包失败，保留绑定并可直接重试", async ({ page }) => {
  test.skip(process.env.INKYLA_E2E_PRO === "1", "仅 Free 版提供换版入口");
  await page.emulateMedia({ colorScheme: "dark" });
  await login(page);
  const job = {
    id: "a".repeat(32),
    from: "v3.0.0",
    version: "v3.0.0",
    phase: "preparing",
    started: new Date().toISOString(),
  };
  const posts: unknown[] = [];
  let phase = "preparing";
  await page.route("**/api/v1/admin/updates", async (route) => {
    const tracking = route.request().headers()["x-inkyla-job"] === job.id;
    if (tracking && phase === "draining") {
      await route.fulfill({
        json: { code: 200, data: { managed: false, jobs: [] } },
      });
      return;
    }
    if (tracking && phase === "offline") {
      await route.fulfill({ status: 503 });
      return;
    }
    if (tracking && phase !== "preparing" && phase !== "success") {
      await route.fulfill({
        status: 503,
        headers: { "X-Inkyla-Update-Phase": phase },
      });
      return;
    }
    await route.fulfill({
      headers:
        tracking && phase === "preparing"
          ? {
              "X-Inkyla-Update-Phase": phase,
              "X-Inkyla-Download": "250/1000",
            }
          : {},
      json: {
        code: 0,
        data: {
          managed: true,
          combined: true,
          current: {
            version: job.from,
            edition: phase === "success" ? "pro" : "free",
            commit: "unknown",
            build_date: "unknown",
          },
          state: "unchecked",
          jobs:
            phase === "success"
              ? [{ ...job, phase, finished: new Date().toISOString() }]
              : posts.length > 1
                ? [job]
                : [],
        },
      },
    });
  });
  await page.route("**/api/v1/admin/updates/pro", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      await route.fulfill({
        json: {
          code: 0,
          data: {
            configured: true,
            supported: true,
            managed: true,
            busy: false,
            version: job.from,
            bound: posts.length > 0,
          },
        },
      });
      return;
    }
    expect(request.headers()["x-csrf-token"]).toBeTruthy();
    posts.push(request.postDataJSON());
    if (posts.length === 1) {
      await route.fulfill({
        status: 503,
        json: { code: 503, message: "暂时无法下载" },
      });
      return;
    }
    await route.fulfill({ status: 202, json: { code: 0, data: job } });
  });
  await page.goto("/admin/pages");
  await page.locator('aside a[title="更新与授权"]').click();
  await page.getByRole("button", { name: "许可证与权益", exact: true }).click();
  const input = page.getByLabel("输入购买后获得的站点激活码");
  await expect(input).toHaveAttribute("type", "password");
  const code = "KC-" + "A".repeat(26);
  await input.fill(code);
  for (const name of ["激活并升级 Pro", "确认升级"]) {
    const button = page.getByRole("button", { name, exact: true });
    if (name === "确认升级") {
      await button.waitFor();
      await expect(
        page.getByRole("dialog", { name: "确认升级到 Pro" }),
      ).toHaveCSS("opacity", "1");
    }
    // Radix enables pointer events after transferring focus from the drawer.
    // 抽屉向确认框移交焦点后才恢复点击，此时再校验遮挡与对比度。
    await expect(button).toHaveCSS("pointer-events", "auto");
    const readable = await button.evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      );
      const luminance = (rgb: string) =>
        (rgb.match(/\d+/g) ?? []).slice(0, 3).reduce((sum, value, i) => {
          const c = Number(value) / 255;
          return (
            sum +
            [0.2126, 0.7152, 0.0722][i] *
              (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
      const fg = luminance(style.color);
      const bg = luminance(style.backgroundColor);
      return (
        el.contains(hit) &&
        (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5
      );
    });
    expect(readable).toBe(true);
    if (name === "激活并升级 Pro") await button.click();
  }
  await page.getByRole("button", { name: "取消", exact: true }).click();
  expect(posts).toHaveLength(0);
  await page.getByRole("button", { name: "激活并升级 Pro" }).click();
  await page.getByRole("button", { name: "确认升级", exact: true }).click();
  await expect(page.getByText("暂时无法下载")).toBeVisible();
  await expect(
    page.getByText("当前站点已保存授权绑定。", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "更换失效授权" }).click();
  await expect(page.getByLabel("输入新激活码", { exact: false })).toHaveValue(
    "",
  );
  await page.getByRole("button", { name: "使用现有绑定" }).click();
  await page.getByRole("button", { name: "继续升级 Pro" }).click();
  await page.getByRole("button", { name: "确认升级", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "系统正在更新，请稍候" }),
  ).toBeVisible();
  expect(posts).toEqual([{ activation_code: code }, {}]);
  expect(
    await page.evaluate(() => sessionStorage.getItem("kc-update-job")),
  ).toBe(job.id);
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toContain(code);
  const timeline = page.getByRole("list", { name: "更新进度" });
  const active = timeline.locator('[aria-current="step"]');
  await expect(timeline.getByText("25%")).toBeVisible();
  phase = "draining";
  await expect(
    page.getByRole("heading", { name: "正在重新连接系统" }),
  ).toBeVisible();
  await expect(timeline.getByText("25%")).toBeVisible();
  phase = "backup";
  await expect(active).toHaveText("离线备份");
  phase = "offline";
  await expect(
    page.getByRole("heading", { name: "正在重新连接系统" }),
  ).toBeVisible();
  await expect(active).toHaveText("离线备份");
  phase = "verifying";
  await expect(active).toHaveText("重启并验证服务");
  phase = "success";
  await expect(
    page.getByRole("heading", { name: "已升级到 Pro" }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("kc-update-job")))
    .toBeNull();
  expect(posts).toHaveLength(2);
});

test("安全事件分页、筛选和同窗口查看博客", async ({ page: p }) => {
  await login(p);
  await p.route("**/api/v1/admin/security/events?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset"));
    const limit = Number(params.get("limit"));
    expect(limit).toBe(11);
    const rows = Array.from({ length: 11 }, (_, i) => ({
      ID: String(i),
      Kind: "login",
      Device: "设备-" + (100 + i),
      Created: 1700000000 - i,
      Level: "normal",
    })).filter((item) => item.Device.includes(params.get("q") || ""));
    await route.fulfill({
      json: { code: 0, data: rows.slice(offset, offset + limit) },
    });
  });
  await p.goto("/admin/security");
  await p.getByRole("button", { name: "查看安全事件" }).click();
  await expect(p.getByText(/^设备-/)).toHaveCount(10);
  await p.getByRole("button", { name: "下一页" }).click();
  await expect(p.getByText("设备-110")).toBeVisible();
  await expect(p.getByText(/^设备-/)).toHaveCount(1);
  await expect(p.getByRole("button", { name: "下一页" })).toBeDisabled();
  await p.getByLabel("搜索安全事件").fill("101");
  await expect(p.getByText("设备-101")).toBeVisible();
  await expect(p.getByRole("button", { name: "上一页" })).toHaveCount(0);
  await p.getByTitle("查看博客").click();
  await expect(p).toHaveURL(/\/(zh-CN\/?)?$/);
});

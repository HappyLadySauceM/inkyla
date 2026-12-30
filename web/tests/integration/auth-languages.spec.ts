import { test, expect } from "@playwright/test";
const authCookie = "inkyla-auth-language";
const labels = {
  "zh-CN": ["登录", "语言"],
  "zh-TW": ["登入", "語言"],
  en: ["Sign in", "Language"],
  ja: ["ログイン", "言語"],
  ko: ["로그인", "언어"],
  fr: ["Se connecter", "Langue"],
  de: ["Anmelden", "Sprache"],
  es: ["Iniciar sesión", "Idioma"],
  pt: ["Entrar", "Idioma"],
  ru: ["Войти", "Язык"],
};
test.use({ locale: "en-US", viewport: { width: 320, height: 780 } });

test("切换登录语言保留输入和回跳目标，只有手动选择写入偏好", async ({
  page,
  context,
}) => {
  await page.goto("/login?next=%2Fadmin%2Fposts%3Fpage%3D2");
  await expect(page.getByRole("heading")).toHaveText("Sign in");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(
    (await context.cookies()).find((c) => c.name === authCookie),
  ).toBeUndefined();
  const url = page.url();
  const email = page.locator("input[autocomplete=username]");
  const password = page.locator('input[autocomplete="current-password"]');
  await email.fill("locale-test@example.test");
  await password.fill("unsubmitted");
  const menu = page.getByRole("combobox");
  for (const [code, [login, language]] of Object.entries(labels)) {
    await menu.selectOption(code);
    await expect(page.getByRole("heading")).toHaveText(login);
    await expect(menu).toHaveAccessibleName(language);
    await expect(page).toHaveTitle(login + " · inkyla");
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(email).toHaveValue("locale-test@example.test");
    await expect(password).toHaveValue("unsubmitted");
    await expect(page).toHaveURL(url);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await page.reload();
  await expect(menu).toHaveValue("ru");
  await page.getByRole("link", { name: "Регистрация" }).click();
  await expect(page.getByRole("heading")).toHaveText("Создать аккаунт");
  for (const code of Object.keys(labels)) {
    await menu.selectOption(code);
    await expect(page.locator("main")).toHaveAttribute("lang", code);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  expect(new URL(page.url()).searchParams.get("next")).toBe(
    "/admin/posts?page=2",
  );
});

test("语言切换不消耗邮件令牌，错误提示随选择即时变化", async ({ page }) => {
  await page.goto("/reset-password");
  await page.locator("input[name=password]").fill("test-only-123");
  await page.locator("input[name=confirm]").fill("test-only-123");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Incomplete reset link. Contact the site owner.",
  );
  await page.getByRole("combobox").selectOption("ja");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "リンクが不完全です。管理者にご連絡ください。",
  );
  await page.goto("/verify-email?token=example");
  await expect(page.getByRole("heading")).toHaveText("メールアドレスの確認");
  await page.getByRole("combobox").selectOption("pt");
  await expect(page).toHaveURL(/verify-email\?token=example$/);
  await expect(page.getByRole("heading")).toHaveText("Verificar e-mail");
});

test("注册验证和找回密码使用提交时选择的语言", async ({ page }) => {
  await page.route("**/api/v1/auth/options", (route) =>
    route.fulfill({
      json: {
        data: { mail: true, verify: true, recovery: true, providers: [] },
      },
    }),
  );
  const languages: string[] = [];
  for (const path of ["register", "password/forgot"]) {
    await page.route("**/api/v1/auth/" + path, (route) => {
      languages.push(route.request().postDataJSON().locale);
      return route.fulfill({
        json: {
          data: { status: path === "register" ? "pending" : "accepted" },
        },
      });
    });
  }
  await page.goto("/register");
  await page.getByRole("combobox").selectOption("de");
  await page.locator("input[autocomplete=username]").fill("testreader");
  await page.locator("input[type=email]").fill("test@example.test");
  for (const field of await page.locator("input[type=password]").all())
    await field.fill("Only-for-isolated-tests-2026");
  await page
    .getByRole("button", { name: "Bestätigungs-E-Mail senden" })
    .click();
  await expect(page.getByText(/Öffne den Link/)).toBeVisible();
  await page.goto("/login");
  await page.getByRole("combobox").selectOption("es");
  await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
  await page.locator("input[type=email]").fill("test@example.test");
  await page
    .getByRole("button", { name: "Enviar enlace de recuperación" })
    .click();
  await expect(page.getByText(/Si el correo está verificado/)).toBeVisible();
  expect(languages).toEqual(["de", "es"]);
});

test("登录首屏只携带当前语言的公共和认证文案", async ({ page }) => {
  const response = await page.goto("/login");
  const source = await response!.text();
  expect(source).toContain("usernameRule");
  expect(source).toMatch(/<select\b[^>]*\bdisabled/);
  await expect(page.getByRole("combobox")).toBeEnabled();
  expect(source).not.toContain("disabledOnThisSite");
  expect(source).not.toContain("preferenceError");
  await expect(page.getByRole("heading")).toHaveText("Sign in");
  const bytes = await page.evaluate(() =>
    [
      ...performance.getEntriesByType("navigation"),
      ...performance.getEntriesByType("resource"),
    ]
      .filter(
        (entry) =>
          entry.entryType === "navigation" ||
          new URL(entry.name).pathname.endsWith(".js"),
      )
      .reduce(
        (total, entry) =>
          total + (entry as PerformanceResourceTiming).encodedBodySize,
        0,
      ),
  );
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(280 * 1024);
});

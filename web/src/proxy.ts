import { authCookie } from "@/lib/i18n/auth";
import { locales } from "@/lib/i18n/locale";
import { preferences } from "@/lib/i18n/preferences";
import { NextRequest, NextResponse } from "next/server";
import { backendOrigin } from "@/lib/api/upstream";
import { afterLogin, authPath, destination } from "@/lib/auth-navigation";
import { claudeCrawlers } from "@/lib/discovery";

import { isLocale, resolveLocale } from "@/lib/i18n/locale";
import {
  languageHeader,
  localPath,
  readingCookie,
  readingPath,
  splitLanguage,
  type Languages,
} from "@/lib/i18n/reading";
export const config = {
  matcher: [
    "/",
    "/:section(posts|pages|tags|categories|archives|links|search)/:path*",
    "/:locale(zh-CN|zh-TW|en|ja|ko|fr|de|es|pt|ru)/:path*",
    "/register",
    "/account",
    "/admin/:path*",
    "/login",
    "/force-password-change",
    // Keep ordinary uploads out of the proxy's request body buffer.
    // 普通上传不经过代理层的请求体缓冲。
    {
      source: "/:path*",
      has: [
        {
          type: "header",
          key: "user-agent",
          value: ".*[Cc][Ll][Aa][Uu][Dd][Ee].*",
        },
      ],
    },
  ],
};

const claudeAgent = new RegExp(
  `(?:^|[^\\w-])(?:${claudeCrawlers.join("|")})(?![\\w-])`,
  "i",
);

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  if (pathname === "/robots.txt") return NextResponse.next();
  if (claudeAgent.test(request.headers.get("user-agent") ?? ""))
    return new NextResponse("Forbidden", { status: 403, headers });
  const blog = await routeBlog(request);
  if (blog) return blog;
  const login = pathname === "/login" || pathname === "/register";
  const change = pathname === "/force-password-change";
  if (
    !login &&
    !change &&
    pathname !== "/account" &&
    pathname !== "/admin" &&
    !pathname.startsWith("/admin/")
  )
    return NextResponse.next();

  async function sessionError(status: 403 | 503) {
    const locale = resolveLocale({
      enabled: locales,
      fallback: "zh-CN",
      visitor: request.cookies.get(authCookie)?.value,
      acceptLanguage: request.headers.get("accept-language"),
    });
    const { default: messages } = await import(
      `./lib/i18n/messages/${locale}/auth.json`
    );
    return new NextResponse(
      status === 403 ? messages.accessDenied : messages.sessionUnavailable,
      {
        status,
        headers: {
          ...headers,
          "Content-Language": locale,
          "Content-Type": "text/plain; charset=utf-8",
        },
      },
    );
  }
  const redirect = (location: string) =>
    NextResponse.redirect(new URL(location, request.url), { headers });
  const target = destination(
    login || change ? searchParams.get("next") : pathname + search,
  );
  const anonymous = () =>
    login ? NextResponse.next() : redirect(authPath("/login", target));
  const session = request.cookies.get("__Host-kc_session");
  if (!session?.value) return anonymous();
  try {
    const response = await fetch(backendOrigin() + "/api/v1/users/me", {
      headers: {
        Cookie: session.name + "=" + encodeURIComponent(session.value),
      },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401) return anonymous();
    if (response.status === 403) return sessionError(403);
    if (response.ok) {
      const { data } = await response.json();
      if (data?.id && typeof data.must_change_password === "boolean") {
        if (data.must_change_password)
          return change
            ? NextResponse.next()
            : redirect(authPath("/force-password-change", target));
        if (login || change) return redirect(afterLogin(target, data.is_owner));
        if (pathname.startsWith("/admin") && !data.is_owner)
          return redirect("/account");
        return NextResponse.next();
      }
    }
  } catch {
    // Do not treat an unavailable identity service as an expired session.
    // 身份服务不可用时保留当前会话。
  }
  return sessionError(503);
}

async function routeBlog(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { locale, path } = splitLanguage(pathname);
  if (!readingPath.test(path) || pathname === "/rss.xml") return;
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const unavailable = () => new NextResponse(null, { status: 503, headers });
  const absent = () => new NextResponse(null, { status: 404, headers });
  const target = new URL(process.env.KNOWLEDGE_CORE_WEB_ORIGIN || request.url);
  target.search = request.nextUrl.search;
  try {
    const read = (suffix: string) =>
      fetch(backendOrigin() + "/api/v1/blog/" + suffix, {
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
    const response = await read("languages");
    if (!response.ok) return unavailable();
    const { data }: { data: Languages } = await response.json();
    if (locale) {
      if (!data.enabled.includes(locale)) return absent();
      const incoming = new Headers(request.headers);
      incoming.set(languageHeader, locale);
      const result = NextResponse.next({ request: { headers: incoming } });
      result.headers.set("Content-Language", locale);
      return result;
    }
    const legacy = /^\/(posts|pages)\/([^/]+)$/.exec(path);
    if (legacy) {
      const original = await read(
        (legacy[1] === "posts" ? "articles/" : "pages/") + legacy[2],
      );
      if (original.status === 404) return absent();
      if (!original.ok) return unavailable();
      const code = (await original.json()).data.source_locale;
      if (!isLocale(code) || !data.enabled.includes(code)) return absent();
      target.pathname = localPath(code, path);
      return NextResponse.redirect(target, 308);
    }
    const selected = resolveLocale({
      enabled: data.enabled,
      fallback: data.primary,
      account: (
        await preferences(request.cookies.get("__Host-kc_session")?.value)
      ).reading,
      visitor: request.cookies.get(readingCookie)?.value,
      acceptLanguage: request.headers.get("accept-language"),
    });
    target.pathname = localPath(selected, path);
    return NextResponse.redirect(target, {
      status: 307,
      headers: { ...headers, Vary: "Cookie, Accept-Language" },
    });
  } catch {
    return unavailable();
  }
}

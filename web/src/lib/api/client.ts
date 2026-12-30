"use client";

type Envelope<T> = {
  code: number;
  message: string;
  data: T;
  request_id?: string;
};
export class APIError extends Error {
  constructor(
    public status: number,
    message: string,
    public requestID?: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
let csrf: string | undefined;
let bootstrap: Promise<string> | undefined;
export function clearCredentials() {
  csrf = undefined;
  bootstrap = undefined;
}

export async function decode<T>(response: Response): Promise<T> {
  let result: Envelope<T>;
  try {
    result = await response.json();
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError"
    )
      throw error;
    throw new APIError(response.status, "服务器未返回可识别的响应");
  }
  if (
    response.status === 401 &&
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/admin") &&
    !response.url.endsWith("/auth/reauthenticate") &&
    !response.url.endsWith("/users/me/password")
  ) {
    window.dispatchEvent(new Event("session-expired"));
  }
  if (!response.ok)
    throw new APIError(
      response.status,
      result.message || "请求失败",
      result.request_id,
      Number(response.headers.get("Retry-After")),
    );
  return result.data;
}
export async function token(): Promise<string> {
  if (csrf) return csrf;
  bootstrap ??= fetch("/api/v1/auth/csrf", {
    credentials: "same-origin",
    cache: "no-store",
  })
    .then(decode<{ token: string }>)
    .then((value) => {
      csrf = value.token;
      return value.token;
    })
    .finally(() => {
      bootstrap = undefined;
    });
  return bootstrap;
}
// Only reads may be repeated by callers. Never replay a business mutation on CSRF, network or revision failure.
// 只有读取可由调用者重新请求；CSRF、网络或版本失败均不自动重放业务写入。
export async function api<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    anonymous?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw new Error("Invalid API path");
  const method = options.method ?? "GET";
  const headers = new Headers({ Accept: "application/json" });
  if (method !== "GET" && method !== "HEAD")
    headers.set("X-CSRF-Token", await token());
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  const result = await decode<T>(
    await fetch("/api/v1" + path, {
      method,
      headers,
      credentials: options.anonymous ? "omit" : "same-origin",
      cache: "no-store",
      signal: options.signal,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
  if (
    result &&
    typeof result === "object" &&
    "csrf_token" in result &&
    typeof result.csrf_token === "string"
  )
    csrf = result.csrf_token;
  return result;
}
export function message(
  error: unknown,
  ui?: {
    (
      key:
        "request" | "versionConflictCheckReferencesVersionsAndAvailableQuota",
      values: Record<string, string>,
    ): string;
    label: (value: string) => string;
  },
): string {
  const text = ui?.label ?? ((value: string) => value);
  if (error instanceof APIError && error.message === "invalid article request")
    return text("请检查必填项、链接格式、媒体权限和内容长度。");
  if (
    error instanceof APIError &&
    error.message === "article conflicts with the current revision"
  )
    return text("操作冲突。请检查是否存在重名、引用或较新的版本。");
  if (
    error instanceof APIError &&
    error.message === "invalid attachment request"
  )
    return text("附件参数无效，请检查文件名和大小。");
  if (
    error instanceof APIError &&
    error.message === "attachment generation changed"
  )
    return text("附件已更新，请刷新后重新操作。");
  if (
    error instanceof APIError &&
    error.message ===
      "attachment is referenced or public replacement requires confirmation"
  )
    return text("附件被引用或尚未确认覆盖，请检查引用位置和公开状态。");
  if (error instanceof APIError && error.status === 401)
    return text("登录已过期，请重新登录。");
  if (
    error instanceof APIError &&
    error.message === "recent authentication is required"
  )
    return text("请先验证身份，再执行此操作。");
  if (error instanceof APIError && error.status === 403) {
    if (error.message === "invalid request token")
      return text(
        "请求验证失败。请使用 HTTPS 地址访问，允许本站使用 Cookie 后刷新重试。",
      );
    if (error.message === "request origin is not allowed")
      return text("当前访问地址与站点配置不符，请使用站点配置的地址访问。");
    return text("当前账号无权执行此操作，请核对权限。");
  }
  if (error instanceof APIError && error.status === 429)
    return text("请求过于频繁，请稍后重试。");
  if (error instanceof TypeError && error.message === "Failed to fetch")
    return text("网络连接失败，请检查网络后重试。");
  if (error instanceof APIError) {
    const detail =
      error.status === 409
        ? ui
          ? ui("versionConflictCheckReferencesVersionsAndAvailableQuota", {
              detail: text(error.message),
            })
          : `版本冲突：${error.message}。请核对版本、引用及可用额度。`
        : text(error.message);
    return (
      detail +
      (error.requestID
        ? ui
          ? ui("request", { id: error.requestID })
          : `（请求 ${error.requestID}）`
        : "")
    );
  }
  if (error instanceof Error) {
    for (const prefix of [
      "不安全的文件路径",
      "暂不支持导出该附件类型",
      "不支持的附件",
    ]) {
      if (error.message.startsWith(prefix + " "))
        return text(prefix) + error.message.slice(prefix.length);
    }
    for (const suffix of ["文件过大", "转换后的正文或属性过大"]) {
      if (error.message.endsWith(" " + suffix))
        return error.message.slice(0, -suffix.length) + text(suffix);
    }
    return text(error.message);
  }
  return text("请求失败，请检查网络后重试");
}
// Transfer raw bytes once, with observable progress and no replay after an ambiguous failure.
// 原始字节仅传输一次，提供进度，不在结果不明的失败后重放。
export async function uploadBytes<T>(
  path: string,
  body: Blob,
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw new Error("Invalid API path");
  const csrfToken = await token();
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => signal.removeEventListener("abort", abort);
    xhr.open("PUT", "/api/v1" + path);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-CSRF-Token", csrfToken);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      cleanup();
      void decode<T>(
        new Response(xhr.responseText, { status: xhr.status }),
      ).then(resolve, reject);
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error("传输失败；请读取服务器状态后决定是否重新上传。"));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("已取消传输", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(body);
  });
}
// Bound reads before constructing a Blob; advertised lengths are not trusted.
// 构建 Blob 前限制读取字节数，不信任声明的长度。
export async function assetBytes(
  url: string,
  maximum: number,
  signal: AbortSignal,
): Promise<Blob> {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: url.startsWith("/api/v1/files/") ? "default" : "no-store",
    signal,
  });
  if (!response.ok) {
    await decode<never>(response);
    throw new Error("文件不可访问");
  }
  if (!response.body) throw new Error("文件响应缺少正文");
  const reader = response.body.getReader(),
    parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const value = await reader.read();
      if (value.done) break;
      size += value.value.byteLength;
      if (size > maximum) throw new Error("文件超过读取限额，请下载查看。");
      parts.push(new Uint8Array(value.value));
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  return new Blob(parts, {
    type: response.headers.get("content-type") ?? "application/octet-stream",
  });
}

export function needsRecheck(error: unknown) {
  return (
    error instanceof APIError &&
    error.status === 403 &&
    error.message === "recent authentication is required"
  );
}

import "server-only";
import { backendOrigin } from "../api/upstream";
import type { Locale } from "./locale";

export async function preferences(
  session?: string,
): Promise<{ reading?: Locale; admin?: Locale }> {
  if (!session) return {};
  try {
    const response = await fetch(
      backendOrigin() + "/api/v1/users/me/languages",
      {
        headers: { Cookie: "__Host-kc_session=" + encodeURIComponent(session) },
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      },
    );
    if (response.ok) return (await response.json()).data ?? {};
  } catch {
    // Continue to the browser preference when the account service is unavailable.
    // 账户服务不可用时继续匹配浏览器偏好。
  }
  return {};
}

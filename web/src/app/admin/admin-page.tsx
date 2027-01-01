import { cookies, headers } from "next/headers";
import { preferences } from "@/lib/i18n/preferences";
import { locales, resolveLocale } from "@/lib/i18n/locale";
import { Admin } from "@/features/admin/shell";
import type { ReactNode } from "react";
export async function AdminPage({
  section,
  id,
  children,
}: {
  section: string;
  id?: string;
  children?: ReactNode;
}) {
  const account = await preferences(
    (await cookies()).get("__Host-kc_session")?.value,
  );
  const locale = resolveLocale({
    enabled: locales,
    fallback: "zh-CN",
    account: account.admin,
    acceptLanguage: (await headers()).get("accept-language"),
  });
  return (
    <Admin
      initialLocale={locale}
      key={section + "/" + (id ?? "")}
      section={section}
      id={id}
    >
      {children}
    </Admin>
  );
}

import { authLocale, authMetadata } from "@/lib/i18n/auth-server";
import { ForcePasswordChange } from "@/components/real/auth";

export async function generateMetadata() {
  return authMetadata("change");
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <ForcePasswordChange
      initial={await authLocale()}
      destination={(await searchParams).next}
    />
  );
}

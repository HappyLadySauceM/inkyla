import { authLocale, authMetadata } from "@/lib/i18n/auth-server";
import { Login } from "@/components/real/auth";

export async function generateMetadata() {
  return authMetadata("register");
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  return (
    <Login initial={await authLocale()} register destination={params.next} />
  );
}

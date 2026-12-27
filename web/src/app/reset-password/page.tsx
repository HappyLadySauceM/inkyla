import { authLocale, authMetadata } from "@/lib/i18n/auth-server";
import ResetPassword from "./form";

export async function generateMetadata() {
  return authMetadata("reset");
}
export default async function Page() {
  return <ResetPassword initial={await authLocale()} />;
}

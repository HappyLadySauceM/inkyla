import { authLocale, authMetadata } from "@/lib/i18n/auth-server";
import Verify from "./form";

export async function generateMetadata() {
  return authMetadata("verify");
}
export default async function Page() {
  return <Verify initial={await authLocale()} />;
}

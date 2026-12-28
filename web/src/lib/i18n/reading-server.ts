import "server-only";
import { headers } from "next/headers";
import { languageHeader } from "./reading";
import { isLocale } from "./locale";

export async function readingLocale() {
  const code = (await headers()).get(languageHeader);
  return isLocale(code) ? code : undefined;
}

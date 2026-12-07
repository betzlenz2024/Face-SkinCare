import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, normalizeLanguage } from "@/lib/language";

export async function getLanguage() {
  const cookieStore = await cookies();
  return normalizeLanguage(cookieStore.get(LANGUAGE_COOKIE)?.value);
}

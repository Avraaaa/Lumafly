import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

const SUPPORTED = ["en", "bn"] as const;
export type Locale = (typeof SUPPORTED)[number];

export function getSupportedLocale(raw: string | undefined): Locale {
  return SUPPORTED.includes(raw as Locale) ? (raw as Locale) : "en";
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const locale = getSupportedLocale(cookieStore.get("NEXT_LOCALE")?.value);
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});

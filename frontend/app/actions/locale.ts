"use server";

import { cookies } from "next/headers";
import { getSupportedLocale } from "@/i18n/request";

export async function setLocaleAction(raw: string): Promise<void> {
  const locale = getSupportedLocale(raw);
  (await cookies()).set("NEXT_LOCALE", locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

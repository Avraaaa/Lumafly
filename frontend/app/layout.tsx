import type { Metadata } from "next";
import { getLocale, getMessages } from "next-intl/server";
import { NextIntlClientProvider } from "next-intl";
import { CartProvider } from "@/components/shop/CartProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    template: "%s | CloudCamp",
    default: "CloudCamp — SME Intelligence Platform",
  },
  description:
    "AI-powered market intelligence and business dashboard for Bangladeshi SMEs.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <CartProvider>{children}</CartProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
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

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <CartProvider>{children}</CartProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { CartPageClient } from "@/components/shop/CartPageClient";

export const metadata: Metadata = {
  title: "Cart",
  description: "Review your CloudCamp cart.",
};

export default function CartPage() {
  return <CartPageClient />;
}


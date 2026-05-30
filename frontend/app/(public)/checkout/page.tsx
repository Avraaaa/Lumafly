import type { Metadata } from "next";
import { CheckoutPageClient } from "@/components/shop/CheckoutPageClient";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Complete your CloudCamp order.",
};

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export default function CheckoutPage() {
  return <CheckoutPageClient shopId={SHOP_ID} />;
}


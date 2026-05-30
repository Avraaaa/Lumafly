import { Suspense } from "react";
import type { Metadata } from "next";
import { ConfirmationPageClient } from "@/components/shop/ConfirmationPageClient";

export const metadata: Metadata = {
  title: "Order Confirmation",
  description: "Your MultiMart order confirmation.",
};

export default function OrderConfirmationPage() {
  return (
    <Suspense
      fallback={
        <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center sm:px-6 lg:px-8">
          <div className="rounded-md border border-border bg-muted/30 p-8 text-sm text-muted-foreground">
            Loading order confirmation...
          </div>
        </section>
      }
    >
      <ConfirmationPageClient />
    </Suspense>
  );
}

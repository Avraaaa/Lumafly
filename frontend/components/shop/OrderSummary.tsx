"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { CartSummary } from "@/lib/types";

const priceFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

export function formatCartPrice(value: number) {
  return priceFormatter.format(value);
}

export function OrderSummary({
  summary,
  checkoutHref,
  actionLabel = "Checkout",
  disabled = false,
}: {
  summary: CartSummary;
  checkoutHref?: string;
  actionLabel?: string;
  disabled?: boolean;
}) {
  const content = (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm">
      <div>
        <h2 className="mb-1 text-lg font-semibold">Order summary</h2>
        <p className="text-sm text-muted-foreground">
          Server checkout verifies price and stock before the order is created.
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Items</span>
          <span>{summary.total_quantity}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Subtotal</span>
          <span>{formatCartPrice(summary.subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Shipping</span>
          <span className="font-medium text-emerald-600">Free</span>
        </div>
        <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
          <span>Total</span>
          <span>{formatCartPrice(summary.total)}</span>
        </div>
      </div>

      {checkoutHref ? (
        <Link
          href={disabled ? "#" : checkoutHref}
          aria-disabled={disabled}
          className={buttonVariants({
            className: disabled ? "pointer-events-none w-full opacity-50" : "w-full",
          })}
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );

  return content;
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck, ShoppingBag, Trash2, Truck } from "lucide-react";
import type { MouseEvent } from "react";
import { useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import { formatCartPrice } from "@/components/shop/OrderSummary";
import { getCampaignAttribution } from "@/lib/campaign-attribution";

export function CartPageClient() {
  const router = useRouter();
  const { hydrated, items, summary, updateQuantity, removeItem } = useCart();
  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);

  function applyPromo() {
    if (promoCode.trim()) setPromoApplied(true);
  }

  function goToCheckout(event: MouseEvent<HTMLAnchorElement>) {
    const campaignId = getCampaignAttribution().campaignId;
    if (!campaignId) return;
    event.preventDefault();
    router.push(`/checkout?cc_campaign=${encodeURIComponent(campaignId)}`);
  }

  if (!hydrated) {
    return (
      <div className="mx-auto flex max-w-container items-center justify-center px-6 py-24">
        <p className="text-sm text-content-muted">Loading your bag...</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto flex max-w-container flex-col items-center gap-6 px-6 py-24 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-surface-container">
          <ShoppingBag className="h-8 w-8 text-content-muted" strokeWidth={1.5} />
        </div>
        <div>
          <h1 className="font-heading mb-2 text-2xl font-bold text-content">
            Your bag is empty
          </h1>
          <p className="text-sm text-content-muted">
            Looks like you haven&apos;t added anything yet.
          </p>
        </div>
        <Link
          href="/shop"
          className="rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover hover:shadow-overlay active:scale-[0.98]"
        >
          Start Shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-container px-6 py-10">
      <div className="mb-8">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-content">
          Shopping Bag
        </h1>
        <p className="mt-1 text-sm text-content-muted">
          You have{" "}
          <span className="font-semibold text-content">
            {summary.total_quantity}{" "}
            {summary.total_quantity === 1 ? "item" : "items"}
          </span>{" "}
          in your cart.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {items.map((item) => (
            <div
              key={item.product_id}
              className="flex gap-5 rounded-xl bg-white p-5 shadow-raised"
            >
              <div className="flex h-24 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-low text-xs text-content-muted">
                {item.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image_url}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  item.name.slice(0, 2)
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-widest text-accent">
                  {item.sku ? `SKU ${item.sku}` : "CloudCamp"}
                </p>
                <h2 className="font-heading text-sm font-semibold leading-snug text-content">
                  {item.name}
                </h2>
                {typeof item.stock_qty === "number" && (
                  <p className="mt-1 text-xs text-content-muted">
                    {item.stock_qty} available
                  </p>
                )}

                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center overflow-hidden rounded-lg border border-border">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.product_id, item.quantity - 1)}
                      className="flex h-8 w-8 items-center justify-center text-content-secondary transition-colors hover:bg-surface-low"
                    >
                      -
                    </button>
                    <span className="w-8 text-center text-sm font-semibold text-content">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.product_id, item.quantity + 1)}
                      className="flex h-8 w-8 items-center justify-center text-content-secondary transition-colors hover:bg-surface-low"
                    >
                      +
                    </button>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-sm font-semibold text-content">
                      {formatCartPrice(item.unit_price * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.product_id)}
                      className="text-content-muted transition-colors hover:text-red-500"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}

          <Link
            href="/shop"
            className="mt-2 flex items-center gap-2 text-sm font-semibold text-content-secondary transition-colors hover:text-primary"
          >
            <ArrowLeft size={16} /> Continue Shopping
          </Link>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow-raised">
            <h2 className="font-heading text-lg font-bold text-content">
              Order Summary
            </h2>

            <div className="flex flex-col gap-3 text-sm">
              <div className="flex justify-between">
                <span className="text-content-secondary">Subtotal</span>
                <span className="font-semibold text-content">
                  {formatCartPrice(summary.subtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-secondary">Shipping</span>
                <span className="font-semibold text-green-600">FREE</span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-secondary">Estimated Tax</span>
                <span className="font-semibold text-content">
                  {formatCartPrice(0)}
                </span>
              </div>
              <div className="h-px bg-border" />
              <div className="flex items-baseline justify-between">
                <span className="font-bold text-content">Total</span>
                <div className="text-right">
                  <p className="text-[10px] text-content-muted">BDT</p>
                  <p className="font-heading text-2xl font-bold text-content">
                    {formatCartPrice(summary.total)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-content">
                Promo Code
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(event) => setPromoCode(event.target.value)}
                  placeholder="Enter code"
                  disabled={promoApplied}
                  className="min-w-0 flex-1 rounded-lg border border-transparent bg-surface-low px-3 py-2 text-sm transition-all focus:border-primary focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={applyPromo}
                  disabled={promoApplied || !promoCode}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
                >
                  {promoApplied ? "Applied" : "Apply"}
                </button>
              </div>
            </div>

            <Link
              href="/checkout"
              onClick={goToCheckout}
              className="mt-2 w-full rounded-lg bg-accent px-5 py-3 text-center text-sm font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover hover:shadow-overlay active:scale-[0.98]"
            >
              Proceed to Checkout -&gt;
            </Link>

            <div className="flex flex-col gap-3 border-t border-border pt-2">
              <div className="flex items-start gap-3 text-xs text-content-muted">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" />
                Server checkout verifies stock and totals before creating the order.
              </div>
              <div className="flex items-start gap-3 text-xs text-content-muted">
                <Truck size={16} className="mt-0.5 shrink-0 text-accent" />
                Delivery is confirmed by the seller after order placement.
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useCart } from "@/components/shop/CartProvider";
import { OrderSummary, formatCartPrice } from "@/components/shop/OrderSummary";
import { QuantityControl } from "@/components/shop/QuantityControl";

export function CartPageClient() {
  const { hydrated, items, summary, updateQuantity, removeItem, clearCart } = useCart();

  if (!hydrated) {
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="rounded-md border border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Loading cart...
        </div>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center sm:px-6 lg:px-8">
        <div className="rounded-md border border-border bg-card p-8">
          <h1 className="text-2xl font-semibold">Your cart is empty</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Browse the catalog and add products before checking out.
          </p>
          <Link href="/" className={buttonVariants({ className: "mt-6" })}>
            Browse catalog
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Shopping cart</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Review your items</h1>
        </div>
        <Button type="button" variant="outline" onClick={clearCart}>
          Clear cart
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.product_id}
              className="grid gap-4 rounded-md border border-border bg-card p-4 sm:grid-cols-[96px_1fr_auto]"
            >
              <div className="aspect-square overflow-hidden rounded-md bg-muted">
                {item.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image_url}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No image
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <div>
                  <h2 className="font-semibold">{item.name}</h2>
                  {item.sku ? (
                    <p className="text-xs text-muted-foreground">SKU: {item.sku}</p>
                  ) : null}
                </div>
                <p className="text-sm font-medium">{formatCartPrice(item.unit_price)}</p>
                {typeof item.stock_qty === "number" ? (
                  <p className="text-xs text-muted-foreground">
                    {item.stock_qty} available
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                <QuantityControl
                  quantity={item.quantity}
                  max={item.stock_qty}
                  onChange={(quantity) => updateQuantity(item.product_id, quantity)}
                />
                <div className="flex items-center gap-3">
                  <p className="text-sm font-semibold">
                    {formatCartPrice(item.unit_price * item.quantity)}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeItem(item.product_id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <OrderSummary summary={summary} checkoutHref="/checkout" />
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatCartPrice } from "@/components/shop/OrderSummary";
import { CONFIRMATION_STORAGE_KEY } from "@/components/shop/CheckoutPageClient";
import type { MoneyValue, OrderItem, OrderStatus } from "@/lib/types";

type ConfirmationSnapshot = {
  order_number: string;
  total: MoneyValue;
  currency: string;
  status: OrderStatus;
  items: OrderItem[];
  created_at: string;
};

function moneyToNumber(value: MoneyValue) {
  return typeof value === "number" ? value : Number.parseFloat(value);
}

export function ConfirmationPageClient() {
  const searchParams = useSearchParams();
  const expectedOrder = searchParams.get("order");
  const [snapshot, setSnapshot] = useState<ConfirmationSnapshot | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = window.sessionStorage.getItem(CONFIRMATION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ConfirmationSnapshot;
          if (!expectedOrder || parsed.order_number === expectedOrder) {
            setSnapshot(parsed);
          }
        }
      } catch {
        setSnapshot(null);
      } finally {
        setLoaded(true);
      }
    });
  }, [expectedOrder]);

  if (!loaded) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center sm:px-6 lg:px-8">
        <div className="rounded-md border border-border bg-muted/30 p-8 text-sm text-muted-foreground">
          Loading order confirmation...
        </div>
      </section>
    );
  }

  if (!snapshot) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center sm:px-6 lg:px-8">
        <div className="rounded-md border border-border bg-card p-8">
          <h1 className="text-2xl font-semibold">Order confirmation unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Confirmation details are only shown immediately after checkout on this device.
          </p>
          <Link href="/" className={buttonVariants({ className: "mt-6" })}>
            Back to catalog
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-md border border-border bg-card p-8">
        <div className="flex flex-col items-center text-center">
          <CheckCircle2 className="h-12 w-12 text-emerald-600" />
          <p className="mt-4 text-sm font-medium uppercase text-muted-foreground">
            Order created
          </p>
          <h1 className="mt-1 text-3xl font-semibold">{snapshot.order_number}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This order was created with simulated payment and is currently {snapshot.status}.
          </p>
        </div>

        <div className="mt-8 space-y-3 border-t border-border pt-6">
          {snapshot.items.map((item) => (
            <div key={item.id} className="flex justify-between gap-4 text-sm">
              <span>
                {item.product_name} <span className="text-muted-foreground">x {item.quantity}</span>
              </span>
              <span>{formatCartPrice(moneyToNumber(item.total))}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-border pt-3 text-lg font-semibold">
            <span>Total</span>
            <span>{formatCartPrice(moneyToNumber(snapshot.total))}</span>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/" className={buttonVariants()}>
            Continue shopping
          </Link>
          <Link href="/cart" className={buttonVariants({ variant: "outline" })}>
            View cart
          </Link>
        </div>
      </div>
    </section>
  );
}

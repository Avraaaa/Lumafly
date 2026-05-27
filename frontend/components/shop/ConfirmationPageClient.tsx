"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle, Loader2 } from "lucide-react";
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

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Today";
  return new Intl.DateTimeFormat("en-BD", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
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
      <div className="mx-auto flex max-w-container flex-col items-center px-6 py-20 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-content-muted" />
        <p className="mt-3 text-sm text-content-muted">
          Loading order confirmation...
        </p>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="mx-auto flex max-w-container flex-col items-center px-6 py-20 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
          <AlertCircle className="h-8 w-8 text-red-600" />
        </div>
        <h1 className="font-heading mb-3 text-4xl font-bold text-content">
          Confirmation Unavailable
        </h1>
        <p className="mb-8 max-w-md text-base text-content-secondary">
          Confirmation details are only shown immediately after checkout on this
          device.
        </p>
        <Link
          href="/shop"
          className="rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover"
        >
          Continue Shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-container flex-col items-center px-6 py-20 text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-accent shadow-overlay">
        <CheckCircle size={32} className="text-white" strokeWidth={2} />
      </div>

      <h1 className="font-heading mb-3 text-4xl font-bold text-content">
        Thank You
      </h1>
      <p className="mb-8 max-w-md text-base text-content-secondary">
        Your order has been received and is currently being processed. This
        checkout used the simulated development payment flow.
      </p>

      <div className="mb-10 grid w-full max-w-md grid-cols-2 gap-4">
        <div className="rounded-xl bg-white p-5 shadow-raised">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-content-muted">
            Order Number
          </p>
          <p className="font-heading text-lg font-bold text-content">
            {snapshot.order_number}
          </p>
        </div>
        <div className="rounded-xl bg-white p-5 shadow-raised">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-content-muted">
            Order Date
          </p>
          <p className="font-heading text-lg font-bold text-content">
            {formatDate(snapshot.created_at)}
          </p>
        </div>
      </div>

      <div className="mb-10 w-full max-w-xl rounded-xl bg-white p-6 text-left shadow-raised">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-content">
          Items
        </p>
        <div className="divide-y divide-border">
          {snapshot.items.map((item) => (
            <div key={item.id} className="flex justify-between gap-4 py-3 text-sm">
              <span>
                {item.product_name}{" "}
                <span className="text-content-muted">x {item.quantity}</span>
              </span>
              <span className="font-semibold">
                {formatCartPrice(moneyToNumber(item.total))}
              </span>
            </div>
          ))}
          <div className="flex justify-between pt-4 text-xl font-bold">
            <span>Total</span>
            <span>{formatCartPrice(moneyToNumber(snapshot.total))}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <Link
          href="/shop"
          className="rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover"
        >
          Continue Shopping
        </Link>
        <Link
          href="/cart"
          className="rounded-lg border border-primary bg-transparent px-8 py-4 text-[15px] font-semibold text-primary transition-colors hover:bg-surface-low"
        >
          View Cart
        </Link>
      </div>
    </div>
  );
}

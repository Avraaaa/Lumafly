"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { checkout } from "@/lib/api/orders";
import { ApiError } from "@/lib/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCart } from "@/components/shop/CartProvider";
import { OrderSummary, formatCartPrice } from "@/components/shop/OrderSummary";
import type { CheckoutPayload, CheckoutResponse } from "@/lib/types";

const CONFIRMATION_STORAGE_KEY = "cloudcamp-last-order-v1";

type ContactForm = {
  name: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  area: string;
  postalCode: string;
  notes: string;
};

const initialForm: ContactForm = {
  name: "",
  email: "",
  phone: "",
  addressLine1: "",
  city: "",
  area: "",
  postalCode: "",
  notes: "",
};

function getCheckoutError(error: unknown) {
  if (error instanceof ApiError) {
    const data = error.data;
    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail?: unknown }).detail;
      if (typeof detail === "string") return detail;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "Checkout failed. Please try again.";
}

function saveConfirmation(order: CheckoutResponse) {
  const snapshot = {
    order_number: order.order_number,
    total: order.total,
    currency: order.currency,
    status: order.status,
    items: order.items,
    created_at: order.created_at,
  };
  window.sessionStorage.setItem(CONFIRMATION_STORAGE_KEY, JSON.stringify(snapshot));
}

export function CheckoutPageClient({ shopId }: { shopId?: string }) {
  const router = useRouter();
  const { hydrated, items, summary, clearCart } = useCart();
  const [form, setForm] = useState<ContactForm>(initialForm);
  const [shippingMethod, setShippingMethod] = useState("standard");
  const [paymentAcknowledged, setPaymentAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    if (!shopId) errors.push("Store checkout is not configured.");
    if (!form.name.trim()) errors.push("Contact name is required.");
    if (!form.email.trim() || !form.email.includes("@")) errors.push("A valid email is required.");
    if (!form.phone.trim()) errors.push("Phone number is required.");
    if (!form.addressLine1.trim()) errors.push("Shipping address is required.");
    if (!form.city.trim()) errors.push("City is required.");
    if (!form.area.trim()) errors.push("Area is required.");
    if (!shippingMethod) errors.push("Choose a shipping method.");
    if (!paymentAcknowledged) errors.push("Confirm the simulated payment step.");
    if (items.length === 0) errors.push("Your cart is empty.");
    return errors;
  }, [form, items.length, paymentAcknowledged, shippingMethod, shopId]);

  function updateField(field: keyof ContactForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (validationErrors.length > 0 || !shopId) {
      setError(validationErrors[0] ?? "Please complete checkout details.");
      return;
    }

    const payload: CheckoutPayload = {
      shop_id: shopId,
      customer: {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
      },
      shipping_address: {
        line1: form.addressLine1.trim(),
        city: form.city.trim(),
        area: form.area.trim(),
        postal_code: form.postalCode.trim() || null,
        shipping_method: shippingMethod,
      },
      items: items.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      notes: form.notes.trim() || null,
      payment_method: "simulated_dev",
    };

    setSubmitting(true);
    try {
      const order = await checkout(payload);
      saveConfirmation(order);
      clearCart();
      router.push(`/orders/confirmation?order=${encodeURIComponent(order.order_number)}`);
    } catch (checkoutError: unknown) {
      setError(getCheckoutError(checkoutError));
    } finally {
      setSubmitting(false);
    }
  }

  if (!hydrated) {
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="rounded-md border border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Loading checkout...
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
            Add products to your cart before checkout.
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
      <div className="mb-6 border-b border-border pb-5">
        <p className="text-sm font-medium text-muted-foreground">Checkout</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          Complete your order
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                1
              </span>
              <div>
                <h2 className="font-semibold">Contact and shipping</h2>
                <p className="text-sm text-muted-foreground">
                  We will use these details for this order only.
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Full name</Label>
                <Input id="name" value={form.name} onChange={(e) => updateField("name", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => updateField("email", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => updateField("phone", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="city">City</Label>
                <Input id="city" value={form.city} onChange={(e) => updateField("city", e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="address">Address</Label>
                <Input id="address" value={form.addressLine1} onChange={(e) => updateField("addressLine1", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="area">Area</Label>
                <Input id="area" value={form.area} onChange={(e) => updateField("area", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="postal">Postal code</Label>
                <Input id="postal" value={form.postalCode} onChange={(e) => updateField("postalCode", e.target.value)} />
              </div>
            </div>
          </section>

          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                2
              </span>
              <h2 className="font-semibold">Shipping method</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["standard", "Standard delivery", "2-4 business days", "BDT 0"],
                ["pickup", "Store pickup", "Arrange pickup with the seller", "BDT 0"],
              ].map(([value, title, description, price]) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded-md border p-3 text-sm transition-colors ${
                    shippingMethod === value
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="shipping"
                    value={value}
                    checked={shippingMethod === value}
                    onChange={(event) => setShippingMethod(event.target.value)}
                    className="sr-only"
                  />
                  <span className="font-medium">{title}</span>
                  <span className="mt-1 block text-muted-foreground">{description}</span>
                  <span className="mt-2 block font-semibold">{price}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                3
              </span>
              <div>
                <h2 className="font-semibold">Simulated payment</h2>
                <p className="text-sm text-muted-foreground">
                  Development placeholder only. No real payment will be charged.
                </p>
              </div>
            </div>
            <label className="flex items-start gap-3 rounded-md border border-dashed border-border bg-muted/20 p-3 text-sm">
              <input
                type="checkbox"
                checked={paymentAcknowledged}
                onChange={(event) => setPaymentAcknowledged(event.target.checked)}
                className="mt-1"
              />
              <span>
                I understand this is a simulated development payment and the order
                will be created as unpaid.
              </span>
            </label>
          </section>

          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                4
              </span>
              <h2 className="font-semibold">Review</h2>
            </div>
            <div className="space-y-3">
              {items.map((item) => (
                <div key={item.product_id} className="flex justify-between gap-4 text-sm">
                  <span>
                    {item.name} <span className="text-muted-foreground">x {item.quantity}</span>
                  </span>
                  <span>{formatCartPrice(item.unit_price * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-2">
              <Label htmlFor="notes">Order notes</Label>
              <textarea
                id="notes"
                value={form.notes}
                onChange={(event) => updateField("notes", event.target.value)}
                className="min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                placeholder="Delivery instructions or other notes"
              />
            </div>
          </section>

          {error ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4" />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <OrderSummary summary={summary} />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating order
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Place simulated order
              </>
            )}
          </Button>
          {validationErrors.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Next required: {validationErrors[0]}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}

export { CONFIRMATION_STORAGE_KEY };


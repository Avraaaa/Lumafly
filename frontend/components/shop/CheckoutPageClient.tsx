"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, ShieldCheck, ShoppingBag } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { checkout } from "@/lib/api/orders";
import { cn } from "@/lib/utils";
import {
  getCampaignAttribution,
  initCampaignAttribution,
} from "@/lib/campaign-attribution";
import { useCart } from "@/components/shop/CartProvider";
import { formatCartPrice } from "@/components/shop/OrderSummary";
import { trackStorefrontEvent } from "@/lib/campaign-attribution";
import type { CheckoutPayload, CheckoutResponse } from "@/lib/types";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID ?? "";
const CHECKOUT_STARTED_KEY = "multimart-checkout-started-v1";

export const CONFIRMATION_STORAGE_KEY = "multimart-last-order-v1";

const STEPS = ["CONTACT", "SHIPPING", "PAYMENT", "REVIEW"] as const;
type Step = (typeof STEPS)[number];

const SHIPPING_METHODS = [
  {
    id: "standard",
    label: "Standard Delivery",
    description: "2-4 business days",
    price: 0,
  },
  {
    id: "pickup",
    label: "Store Pickup",
    description: "Arrange pickup with the seller",
    price: 0,
  },
] as const;

type ShippingMethod = (typeof SHIPPING_METHODS)[number];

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

function Field({
  label,
  name,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  name: keyof ContactForm;
  value: string;
  onChange: (field: keyof ContactForm, value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={name}
        className="text-xs font-medium tracking-wide text-content-secondary"
      >
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-transparent bg-surface-low px-4 py-3 text-sm text-content transition-all duration-200 placeholder:text-content-muted focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/10"
      />
    </div>
  );
}

export function CheckoutPageClient({
  shopId,
  campaignId,
}: {
  shopId?: string;
  campaignId?: string | null;
}) {
  const router = useRouter();
  const { hydrated, items, summary, clearCart } = useCart();
  const [step, setStep] = useState<Step>("CONTACT");
  const [form, setForm] = useState<ContactForm>(initialForm);
  const [shippingMethod, setShippingMethod] =
    useState<ShippingMethod>(SHIPPING_METHODS[0]);
  const [paymentAcknowledged, setPaymentAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (shopId && campaignId) {
      initCampaignAttribution(shopId, "/checkout", `cc_campaign=${campaignId}`);
    }
  }, [campaignId, shopId]);

  // Track checkout_started once per session (deduplicated via sessionStorage)
  useEffect(() => {
    if (!hydrated || items.length === 0 || !SHOP_ID) return;
    const alreadyTracked = window.sessionStorage.getItem(CHECKOUT_STARTED_KEY);
    if (alreadyTracked) return;
    window.sessionStorage.setItem(CHECKOUT_STARTED_KEY, "1");
    trackStorefrontEvent(SHOP_ID, "checkout_started", {
      item_count: items.length,
      subtotal: summary.subtotal,
    });
  }, [hydrated, items.length, summary.subtotal]);

  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    if (!shopId) errors.push("Store checkout is not configured.");
    if (!form.name.trim()) errors.push("Contact name is required.");
    if (!form.email.trim() || !form.email.includes("@")) {
      errors.push("A valid email is required.");
    }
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

  function canContinueContact() {
    return (
      form.name.trim() &&
      form.email.includes("@") &&
      form.phone.trim() &&
      form.addressLine1.trim() &&
      form.city.trim() &&
      form.area.trim()
    );
  }

  async function handlePlaceOrder() {
    setError(null);
    if (validationErrors.length > 0 || !shopId) {
      setError(validationErrors[0] ?? "Please complete checkout details.");
      return;
    }

    const attribution = getCampaignAttribution();
    const attributedCampaignId = campaignId || attribution.campaignId || undefined;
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
        shipping_method: shippingMethod.id,
      },
      items: items.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      notes: form.notes.trim() || null,
      payment_method: "simulated_dev",
      session_id: attribution.sessionId || undefined,
      campaign_id: attributedCampaignId,
    };

    setSubmitting(true);
    try {
      const order = await checkout(payload);
      saveConfirmation(order);
      clearCart();
      // Clear checkout_started dedup key so a future checkout session is tracked
      window.sessionStorage.removeItem(CHECKOUT_STARTED_KEY);
      // Track order_completed — backend deduplicates on (session_id, order_id)
      if (SHOP_ID) {
        trackStorefrontEvent(SHOP_ID, "order_completed", {
          order_id: order.order_number,
          total: order.total,
          item_count: order.items?.length ?? items.length,
          line_items: items.map((item) => ({
            product_id: item.product_id,
            sku: item.sku ?? undefined,
            quantity: item.quantity,
            price: item.unit_price,
          })),
          campaign_id: attributedCampaignId ?? undefined,
          utm_source: payload.session_id ? "storefront" : undefined,
        });
      }
      router.push(`/orders/confirmation?order=${encodeURIComponent(order.order_number)}`);
    } catch (checkoutError: unknown) {
      setError(getCheckoutError(checkoutError));
    } finally {
      setSubmitting(false);
    }
  }

  if (!hydrated) {
    return (
      <div className="mx-auto flex max-w-container items-center justify-center px-6 py-24">
        <p className="text-sm text-content-muted">Loading checkout...</p>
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
            Your cart is empty
          </h1>
          <p className="text-sm text-content-muted">
            Add products to your cart before checkout.
          </p>
        </div>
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
    <div className="mx-auto max-w-container px-6 py-10">
      <div className="mb-12 flex items-center justify-center gap-4">
        {STEPS.map((item, index) => (
          <div key={item} className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-colors",
                  step === item || STEPS.indexOf(step) > index
                    ? "bg-primary text-white"
                    : "bg-surface-container text-content-muted",
                )}
              >
                {STEPS.indexOf(step) > index ? "OK" : index + 1}
              </div>
              <span
                className={cn(
                  "hidden text-xs font-semibold uppercase tracking-widest sm:inline",
                  step === item ? "text-primary" : "text-content-muted",
                )}
              >
                {item}
              </span>
            </div>
            {index < STEPS.length - 1 && (
              <div
                className={cn(
                  "h-px w-10 sm:w-16",
                  STEPS.indexOf(step) > index ? "bg-primary" : "bg-border",
                )}
              />
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {step === "CONTACT" && (
            <div className="flex flex-col gap-8">
              <div>
                <h1 className="font-heading mb-6 text-2xl font-bold text-content">
                  Contact & Shipping Address
                </h1>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field
                    label="Full Name"
                    name="name"
                    value={form.name}
                    onChange={updateField}
                    placeholder="Customer name"
                  />
                  <Field
                    label="Email Address"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={updateField}
                    placeholder="name@example.com"
                  />
                  <Field
                    label="Phone"
                    name="phone"
                    value={form.phone}
                    onChange={updateField}
                    placeholder="+880..."
                  />
                  <Field
                    label="City"
                    name="city"
                    value={form.city}
                    onChange={updateField}
                    placeholder="Dhaka"
                  />
                  <div className="md:col-span-2">
                    <Field
                      label="Street Address"
                      name="addressLine1"
                      value={form.addressLine1}
                      onChange={updateField}
                      placeholder="House, road, apartment"
                    />
                  </div>
                  <Field
                    label="Area"
                    name="area"
                    value={form.area}
                    onChange={updateField}
                    placeholder="Banani"
                  />
                  <Field
                    label="Postal Code"
                    name="postalCode"
                    value={form.postalCode}
                    onChange={updateField}
                    placeholder="1213"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep("SHIPPING")}
                disabled={!canContinueContact()}
                className="rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover disabled:opacity-50"
              >
                Continue to Shipping
              </button>
            </div>
          )}

          {step === "SHIPPING" && (
            <div className="flex flex-col gap-6">
              <h1 className="font-heading text-2xl font-bold text-content">
                Shipping Method
              </h1>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {SHIPPING_METHODS.map((method) => (
                  <label
                    key={method.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-4 rounded-xl border-2 p-4 transition-all",
                      shippingMethod.id === method.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-border-strong",
                    )}
                  >
                    <input
                      type="radio"
                      name="shipping"
                      checked={shippingMethod.id === method.id}
                      onChange={() => setShippingMethod(method)}
                      className="accent-primary"
                    />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-content">
                        {method.label}
                      </p>
                      <p className="text-xs text-content-muted">
                        {method.description}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-content">
                      {method.price === 0 ? "Free" : formatCartPrice(method.price)}
                    </span>
                  </label>
                ))}
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep("CONTACT")}
                  className="rounded-lg border border-primary bg-transparent px-8 py-4 text-[15px] font-semibold text-primary transition-colors hover:bg-surface-low"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep("PAYMENT")}
                  className="flex-1 rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover"
                >
                  Continue to Payment
                </button>
              </div>
            </div>
          )}

          {step === "PAYMENT" && (
            <div className="flex flex-col gap-6">
              <h1 className="font-heading text-2xl font-bold text-content">
                Simulated Payment
              </h1>
              <div className="grid grid-cols-2 gap-3">
                <button className="flex items-center justify-center gap-2 rounded-xl border-2 border-primary p-3 text-sm font-semibold text-primary">
                  <CreditCard size={18} /> Dev Payment
                </button>
                <button
                  type="button"
                  disabled
                  className="cursor-not-allowed rounded-xl border-2 border-border p-3 text-sm font-semibold text-content-muted opacity-60"
                >
                  Real Gateway Disabled
                </button>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-dashed border-border bg-white p-5 text-sm text-content-secondary shadow-raised">
                <input
                  type="checkbox"
                  checked={paymentAcknowledged}
                  onChange={(event) => setPaymentAcknowledged(event.target.checked)}
                  className="mt-1 accent-primary"
                />
                <span>
                  I understand this is a simulated development payment. No real
                  payment will be charged and the backend remains the source of
                  truth for price and stock.
                </span>
              </label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep("SHIPPING")}
                  className="rounded-lg border border-primary bg-transparent px-8 py-4 text-[15px] font-semibold text-primary transition-colors hover:bg-surface-low"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep("REVIEW")}
                  disabled={!paymentAcknowledged}
                  className="flex-1 rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover disabled:opacity-50"
                >
                  Review Order
                </button>
              </div>
            </div>
          )}

          {step === "REVIEW" && (
            <div className="flex flex-col gap-6">
              <h1 className="font-heading text-2xl font-bold text-content">
                Review Order
              </h1>
              <div className="rounded-xl bg-white p-5 shadow-raised">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-widest text-content">
                    Delivery Address
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep("CONTACT")}
                    className="text-xs font-semibold text-accent hover:text-accent-hover"
                  >
                    Edit
                  </button>
                </div>
                <p className="text-sm text-content">{form.name}</p>
                <p className="text-sm text-content-secondary">
                  {form.addressLine1}, {form.area}, {form.city}
                  {form.postalCode ? `, ${form.postalCode}` : ""}
                </p>
                <p className="mt-1 text-sm text-content-muted">
                  {form.email} - {form.phone}
                </p>
              </div>

              <div className="rounded-xl bg-white p-5 shadow-raised">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-widest text-content">
                    Shipping
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep("SHIPPING")}
                    className="text-xs font-semibold text-accent hover:text-accent-hover"
                  >
                    Edit
                  </button>
                </div>
                <p className="text-sm text-content">
                  {shippingMethod.label} - {shippingMethod.description}
                </p>
              </div>

              <div className="rounded-xl bg-white p-5 shadow-raised">
                <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-content">
                  Items ({summary.total_quantity})
                </p>
                <div className="flex flex-col gap-3">
                  {items.map((item) => (
                    <div
                      key={item.product_id}
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-low text-[10px] text-content-muted">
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
                        <div>
                          <p className="line-clamp-1 text-sm font-medium text-content">
                            {item.name}
                          </p>
                          <p className="text-xs text-content-muted">
                            Qty: {item.quantity}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-content">
                        {formatCartPrice(item.unit_price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <textarea
                  value={form.notes}
                  onChange={(event) => updateField("notes", event.target.value)}
                  placeholder="Delivery instructions or other notes"
                  className="mt-4 min-h-20 w-full rounded-lg border border-transparent bg-surface-low px-4 py-3 text-sm outline-none transition-all focus:border-primary focus:bg-white"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep("PAYMENT")}
                  className="rounded-lg border border-primary bg-transparent px-8 py-4 text-[15px] font-semibold text-primary transition-colors hover:bg-surface-low"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handlePlaceOrder}
                  disabled={submitting}
                  className="flex-1 rounded-lg bg-accent px-8 py-4 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover disabled:opacity-50"
                >
                  {submitting ? "Placing Order..." : "Place Simulated Order"}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside>
          <div className="sticky top-24 rounded-xl bg-white p-6 shadow-raised">
            <h2 className="font-heading mb-5 text-lg font-bold text-content">
              Order Summary
            </h2>
            <div className="mb-5 flex flex-col gap-3">
              {items.map((item) => (
                <div key={item.product_id} className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-low text-[10px] text-content-muted">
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
                    <p className="line-clamp-1 text-xs font-medium text-content">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-content-muted">
                      Qty: {item.quantity}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-content">
                    {formatCartPrice(item.unit_price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mb-4 h-px bg-border" />
            <div className="mb-5 flex flex-col gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-content-secondary">Subtotal</span>
                <span className="font-semibold">
                  {formatCartPrice(summary.subtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-secondary">Shipping</span>
                <span className="font-semibold text-green-600">FREE</span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-secondary">Tax</span>
                <span className="font-semibold">{formatCartPrice(0)}</span>
              </div>
              <div className="my-1 h-px bg-border" />
              <div className="flex items-baseline justify-between">
                <span className="font-bold text-content">Total</span>
                <span className="font-heading text-xl font-bold text-content">
                  {formatCartPrice(summary.total)}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2 border-t border-border pt-4 text-xs text-content-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" />
              Secure simulated checkout with server-side order validation.
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

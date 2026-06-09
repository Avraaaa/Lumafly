"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  nextSort,
  sortItems,
  SortableTableHead,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
import {
  formatDateLocale,
  formatMoneyLocale,
  formatUnknown,
  JsonSummary,
  OrderStatusBadge,
  PaymentStatusBadge,
  SegmentBadge,
} from "@/components/admin/store-format";
import { translateOrderStatus, translatePaymentStatus, translateCustomerSegment } from "@/lib/i18n-labels";
import { getOrder, updateOrderStatus, updatePaymentStatus } from "@/lib/api/orders";
import type { Order, OrderItem, OrderStatus, PaymentStatus } from "@/lib/types";
import { toast } from "sonner";

const orderStatuses: OrderStatus[] = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

const paymentStatuses: PaymentStatus[] = ["unpaid", "paid", "partial", "refunded"];

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

function getRouteId(id: string | string[] | undefined) {
  return Array.isArray(id) ? id[0] : id;
}

type LineItemSortKey = "product" | "quantity" | "unit" | "discount" | "total";

function getLineItemSortValue(item: OrderItem, key: LineItemSortKey): SortValue {
  const values: Record<LineItemSortKey, SortValue> = {
    product: item.product_name,
    quantity: item.quantity,
    unit: Number(item.unit_price),
    discount: Number(item.discount_amount),
    total: Number(item.total),
  };
  return values[key];
}

export default function AdminOrderDetailPage() {
  const t = useTranslations("adminOrders");
  const tLabels = useTranslations("labels");
  const locale = useLocale();

  const params = useParams();
  const orderId = getRouteId(params.id);
  const [order, setOrder] = useState<Order | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | "">("");
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState<PaymentStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lineItemSort, setLineItemSort] = useState<SortState<LineItemSortKey>>({
    key: "product",
    direction: "asc",
  });

  const sortedLineItems = useMemo(
    () => sortItems(order?.items ?? [], lineItemSort, getLineItemSortValue),
    [order?.items, lineItemSort],
  );

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    const id = orderId;

    async function run() {
      setLoading(true);
      setError(null);
      try {
        const data = await getOrder(id);
        if (active) {
          setOrder(data);
          setSelectedStatus(data.status);
          setSelectedPaymentStatus(data.payment_status);
        }
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : t("loadOrderFailed"));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    run();
    return () => {
      active = false;
    };
  }, [orderId]);

  async function handleStatusUpdate() {
    if (!order || !orderId || !selectedStatus) return;
    setUpdating(true);
    try {
      const updated = await updateOrderStatus(orderId, selectedStatus);
      setOrder(updated);
      setSelectedStatus(updated.status);
      setSelectedPaymentStatus(updated.payment_status);
      toast.success(t("orderStatusUpdated"));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("orderStatusFailed"));
    } finally {
      setUpdating(false);
    }
  }

  async function handlePaymentStatusUpdate() {
    if (!order || !orderId || !selectedPaymentStatus) return;
    setUpdatingPayment(true);
    try {
      const updated = await updatePaymentStatus(orderId, selectedPaymentStatus);
      setOrder(updated);
      setSelectedStatus(updated.status);
      setSelectedPaymentStatus(updated.payment_status);
      toast.success(t("paymentStatusUpdated"));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("paymentStatusFailed"));
    } finally {
      setUpdatingPayment(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">{t("loadingOrder")}</span>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t("backToOrders")}
        </Link>
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error || t("orderNotFound")}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t("backToOrders")}
          </Link>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">
              {order.order_number}
            </h1>
            <div className="flex flex-wrap gap-2">
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.payment_status} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedStatus || order.status}
            onChange={(event) => setSelectedStatus(event.target.value as OrderStatus)}
            className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {orderStatuses.map((s) => (
              <option key={s} value={s}>
                {translateOrderStatus(tLabels, s)}
              </option>
            ))}
          </select>
          <Button
            onClick={handleStatusUpdate}
            disabled={updating || selectedStatus === order.status}
            size="sm"
          >
            {updating ? t("updating") : t("updateStatus")}
          </Button>
          <div className="h-4 w-px bg-border mx-1" />
          <select
            value={selectedPaymentStatus || order.payment_status}
            onChange={(event) => setSelectedPaymentStatus(event.target.value as PaymentStatus)}
            className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {paymentStatuses.map((s) => (
              <option key={s} value={s}>
                {translatePaymentStatus(tLabels, s)}
              </option>
            ))}
          </select>
          <Button
            onClick={handlePaymentStatusUpdate}
            disabled={updatingPayment || selectedPaymentStatus === order.payment_status}
            size="sm"
            variant="outline"
          >
            {updatingPayment ? t("updating") : t("updatePayment")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("lineItems")}</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    label={t("colProduct")}
                    sortKey="product"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colQty")}
                    sortKey="quantity"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colUnit")}
                    sortKey="unit"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colDiscount")}
                    sortKey="discount"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colTotal")}
                    sortKey="total"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                    align="right"
                    className="text-right"
                  />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedLineItems.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      {item.product_name}
                    </TableCell>
                    <TableCell>{item.quantity}</TableCell>
                    <TableCell>{formatMoneyLocale(item.unit_price, locale)}</TableCell>
                    <TableCell>{formatMoneyLocale(item.discount_amount, locale)}</TableCell>
                    <TableCell className="text-right">
                      {formatMoneyLocale(item.total, locale)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("shippingAddress")}</h2>
            <JsonSummary value={order.shipping_address} emptyLabel={t("noAddressSaved")} />
          </section>

          {order.notes && (
            <section className="rounded-xl border border-border p-5 shadow-sm">
              <h2 className="mb-2 text-base font-semibold">{t("orderNotes")}</h2>
              <p className="whitespace-pre-wrap text-sm">{order.notes}</p>
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("customerSection")}</h2>
            {order.customer ? (
              <dl className="space-y-3">
                <Field label={t("colName")} value={formatUnknown(order.customer.name)} />
                <Field label={t("colEmail")} value={formatUnknown(order.customer.email)} />
                <Field label={t("colPhone")} value={formatUnknown(order.customer.phone)} />
                <Field label={t("colSegment")} value={<SegmentBadge segment={order.customer.segment} label={translateCustomerSegment(tLabels, order.customer.segment)} />} />
                <Field
                  label={t("colLifetimeValue")}
                  value={formatMoneyLocale(order.customer.lifetime_value, locale)}
                />
                <Field label={t("colTotalOrders")} value={order.customer.total_orders} />
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("guestCheckout")}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("totalsSection")}</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("subtotal")}</dt>
                <dd>{formatMoneyLocale(order.subtotal, locale)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("discount")}</dt>
                <dd>{formatMoneyLocale(order.discount_amount, locale)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("tax")}</dt>
                <dd>{formatMoneyLocale(order.tax_amount, locale)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("shipping")}</dt>
                <dd>{formatMoneyLocale(order.shipping_amount, locale)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold">
                <dt>{t("total")}</dt>
                <dd>{formatMoneyLocale(order.total, locale)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("orderMetadata")}</h2>
            <dl className="space-y-3">
              <Field label={t("paymentMethod")} value={formatUnknown(order.payment_method)} />
              <Field label={t("createdAt")} value={formatDateLocale(order.created_at, locale)} />
              <Field label={t("updatedAt")} value={formatDateLocale(order.updated_at, locale)} />
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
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
  formatDate,
  formatMoney,
  formatUnknown,
  JsonSummary,
  OrderStatusBadge,
  PaymentStatusBadge,
  SegmentBadge,
} from "@/components/admin/store-format";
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
          setError(err instanceof Error ? err.message : "Failed to load order");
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
      toast.success("Order status updated");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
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
      toast.success("Payment status updated");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update payment status");
    } finally {
      setUpdatingPayment(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Loading order...</span>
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
          <ArrowLeft className="h-3.5 w-3.5" /> Orders
        </Link>
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error || "Order not found."}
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
            <ArrowLeft className="h-3.5 w-3.5" /> Orders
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
                {s.replace("_", " ")}
              </option>
            ))}
          </select>
          <Button
            onClick={handleStatusUpdate}
            disabled={updating || selectedStatus === order.status}
            size="sm"
          >
            {updating ? "Updating..." : "Update status"}
          </Button>
          <div className="h-4 w-px bg-border mx-1" />
          <select
            value={selectedPaymentStatus || order.payment_status}
            onChange={(event) => setSelectedPaymentStatus(event.target.value as PaymentStatus)}
            className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {paymentStatuses.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
          <Button
            onClick={handlePaymentStatusUpdate}
            disabled={updatingPayment || selectedPaymentStatus === order.payment_status}
            size="sm"
            variant="outline"
          >
            {updatingPayment ? "Updating..." : "Update payment"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Line Items</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    label="Product"
                    sortKey="product"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Qty"
                    sortKey="quantity"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Unit"
                    sortKey="unit"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Discount"
                    sortKey="discount"
                    sort={lineItemSort}
                    onSort={(key) => setLineItemSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Total"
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
                    <TableCell>{formatMoney(item.unit_price)}</TableCell>
                    <TableCell>{formatMoney(item.discount_amount)}</TableCell>
                    <TableCell className="text-right">
                      {formatMoney(item.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Shipping Address</h2>
            <JsonSummary value={order.shipping_address} />
          </section>

          {order.notes && (
            <section className="rounded-xl border border-border p-5 shadow-sm">
              <h2 className="mb-2 text-base font-semibold">Notes</h2>
              <p className="whitespace-pre-wrap text-sm">{order.notes}</p>
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Customer</h2>
            {order.customer ? (
              <dl className="space-y-3">
                <Field label="Name" value={formatUnknown(order.customer.name)} />
                <Field label="Email" value={formatUnknown(order.customer.email)} />
                <Field label="Phone" value={formatUnknown(order.customer.phone)} />
                <Field label="Segment" value={<SegmentBadge segment={order.customer.segment} />} />
                <Field
                  label="Lifetime Value"
                  value={formatMoney(order.customer.lifetime_value)}
                />
                <Field label="Total Orders" value={order.customer.total_orders} />
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">
                Guest checkout with no saved customer profile.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Totals</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatMoney(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Discount</dt>
                <dd>{formatMoney(order.discount_amount)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Tax</dt>
                <dd>{formatMoney(order.tax_amount)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd>{formatMoney(order.shipping_amount)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatMoney(order.total)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Order Metadata</h2>
            <dl className="space-y-3">
              <Field label="Payment Method" value={formatUnknown(order.payment_method)} />
              <Field label="Created" value={formatDate(order.created_at)} />
              <Field label="Updated" value={formatDate(order.updated_at)} />
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

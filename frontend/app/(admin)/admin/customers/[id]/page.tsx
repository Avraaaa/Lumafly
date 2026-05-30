"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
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
import { getCustomer, getCustomerOrders } from "@/lib/api/customers";
import type { Customer, Order } from "@/lib/types";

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

type CustomerOrderSortKey = "order" | "status" | "payment" | "total" | "created";

function getCustomerOrderSortValue(order: Order, key: CustomerOrderSortKey): SortValue {
  const values: Record<CustomerOrderSortKey, SortValue> = {
    order: order.order_number,
    status: order.status,
    payment: order.payment_status,
    total: Number(order.total),
    created: new Date(order.created_at),
  };
  return values[key];
}

export default function AdminCustomerDetailPage() {
  const params = useParams();
  const customerId = getRouteId(params.id);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderSort, setOrderSort] = useState<SortState<CustomerOrderSortKey>>({
    key: "created",
    direction: "desc",
  });

  const sortedOrders = useMemo(
    () => sortItems(orders, orderSort, getCustomerOrderSortValue),
    [orders, orderSort],
  );

  useEffect(() => {
    if (!customerId) return;
    let active = true;
    const id = customerId;

    async function run() {
      setLoading(true);
      setError(null);
      try {
        const [customerData, orderData] = await Promise.all([
          getCustomer(id),
          getCustomerOrders(id, { limit: 50 }),
        ]);
        if (active) {
          setCustomer(customerData);
          setOrders(orderData.orders);
        }
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load customer",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    run();
    return () => {
      active = false;
    };
  }, [customerId]);

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">Loading...</div>;
  }

  if (error || !customer) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Customers
        </Link>
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error || "Customer not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Customers
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
              {(customer.name || customer.email || "?").charAt(0).toUpperCase()}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {customer.name || customer.email || "Unnamed customer"}
              </h1>
              <p className="text-sm text-muted-foreground">
                {customer.email || customer.phone || customer.id}
              </p>
            </div>
          </div>
          <SegmentBadge segment={customer.segment} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.3fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Profile</h2>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <Field label="Name" value={formatUnknown(customer.name)} />
              <Field label="Email" value={formatUnknown(customer.email)} />
              <Field label="Phone" value={formatUnknown(customer.phone)} />
              <Field label="Segment" value={<SegmentBadge segment={customer.segment} />} />
              <Field label="Auth User" value={formatUnknown(customer.auth_user_id)} />
              <Field label="Created" value={formatDate(customer.created_at)} />
            </dl>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Purchase Metrics</h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Total Orders", value: customer.total_orders },
                { label: "Lifetime Value", value: formatMoney(customer.lifetime_value) },
                { label: "First Purchase", value: formatDate(customer.first_purchase_at) },
                { label: "Last Purchase", value: formatDate(customer.last_purchase_at) },
              ].map(({ label, value }) => (
                <div key={label} className="rounded-lg bg-muted/40 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {label}
                  </p>
                  <p className="mt-1 text-sm font-semibold">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">Saved Address</h2>
            <JsonSummary value={customer.address_json} />
          </section>
        </div>

        <section className="rounded-xl border border-border p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold">Purchase History</h2>
          <div className="rounded-xl border shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    label="Order"
                    sortKey="order"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Status"
                    sortKey="status"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Payment"
                    sortKey="payment"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Total"
                    sortKey="total"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label="Created"
                    sortKey="created"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                      No orders found for this customer.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedOrders.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="text-primary hover:underline"
                        >
                          {order.order_number}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                      <TableCell>
                        <PaymentStatusBadge status={order.payment_status} />
                      </TableCell>
                      <TableCell>{formatMoney(order.total)}</TableCell>
                      <TableCell>{formatDate(order.created_at)}</TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className={buttonVariants({
                            variant: "ghost",
                            size: "icon",
                          })}
                          aria-label={`View ${order.order_number}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </section>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { useTranslations } from "next-intl";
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
import {
  translateCustomerSegment,
  translateOrderStatus,
  translatePaymentStatus,
} from "@/lib/i18n-labels";
import { getCustomer, getCustomerOrders } from "@/lib/api/customers";
import type { Customer, Order } from "@/lib/types";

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
  const t = useTranslations("adminCustomers");
  const tLabels = useTranslations("labels");
  const tCommon = useTranslations("common");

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
    return <div className="py-12 text-center text-muted-foreground">{tCommon("loading")}</div>;
  }

  if (error || !customer) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t("title")}
        </Link>
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error || "Customer not found."}
        </div>
      </div>
    );
  }

  const profileFields = [
    { label: "Name", value: formatUnknown(customer.name) },
    { label: "Email", value: formatUnknown(customer.email) },
    { label: "Phone", value: formatUnknown(customer.phone) },
    { label: "Auth User", value: formatUnknown(customer.auth_user_id) },
    { label: "Created", value: formatDate(customer.created_at) },
  ];

  const metricFields = [
    { label: t("colTotalOrders"), value: customer.total_orders },
    { label: t("colLifetimeValue"), value: formatMoney(customer.lifetime_value) },
    { label: "First Purchase", value: formatDate(customer.first_purchase_at) },
    { label: t("colLastPurchase"), value: formatDate(customer.last_purchase_at) },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t("title")}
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
          <SegmentBadge
            segment={customer.segment}
            label={translateCustomerSegment(tLabels, customer.segment)}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.3fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("tabProfile")}</h2>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {profileFields.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="mt-0.5 text-sm">{value}</dd>
                </div>
              ))}
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("colSegment")}
                </dt>
                <dd className="mt-0.5 text-sm">
                  <SegmentBadge
                    segment={customer.segment}
                    label={translateCustomerSegment(tLabels, customer.segment)}
                  />
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-border p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold">{t("tabMetrics")}</h2>
            <div className="grid grid-cols-2 gap-3">
              {metricFields.map(({ label, value }) => (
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
            <h2 className="mb-3 text-base font-semibold">{t("tabAddress")}</h2>
            <JsonSummary value={customer.address_json} />
          </section>
        </div>

        <section className="rounded-xl border border-border p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold">{t("tabHistory")}</h2>
          <div className="rounded-xl border shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    label={t("colOrder")}
                    sortKey="order"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colStatus")}
                    sortKey="status"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colPayment")}
                    sortKey="payment"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colTotal")}
                    sortKey="total"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <SortableTableHead
                    label={t("colCreated")}
                    sortKey="created"
                    sort={orderSort}
                    onSort={(key) => setOrderSort((current) => nextSort(current, key))}
                  />
                  <TableHead className="text-right">{t("colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                      {t("noCustomers")}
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
                        <OrderStatusBadge
                          status={order.status}
                          label={translateOrderStatus(tLabels, order.status)}
                        />
                      </TableCell>
                      <TableCell>
                        <PaymentStatusBadge
                          status={order.payment_status}
                          label={translatePaymentStatus(tLabels, order.payment_status)}
                        />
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

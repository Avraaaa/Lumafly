"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { Input } from "@/components/ui/input";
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
  formatDateLocale,
  formatMoneyLocale,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/admin/store-format";
import { translateOrderStatus, translatePaymentStatus } from "@/lib/i18n-labels";
import { listOrders } from "@/lib/api/orders";
import type { Order, OrderStatus } from "@/lib/types";

const orderStatuses: Array<OrderStatus | ""> = [
  "",
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

type OrderSortKey = "order" | "customer" | "status" | "payment" | "total" | "created";

function getOrderSortValue(order: Order, key: OrderSortKey): SortValue {
  const values: Record<OrderSortKey, SortValue> = {
    order: order.order_number,
    customer: order.customer?.name || order.customer?.email || "Guest",
    status: order.status,
    payment: order.payment_status,
    total: Number(order.total),
    created: new Date(order.created_at),
  };
  return values[key];
}

export default function AdminOrdersPage() {
  const t = useTranslations("adminOrders");
  const tLabels = useTranslations("labels");
  const locale = useLocale();

  const [orders, setOrders] = useState<Order[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState<OrderSortKey>>({
    key: "created",
    direction: "desc",
  });

  const sortedOrders = useMemo(
    () => sortItems(orders, sort, getOrderSortValue),
    [orders, sort],
  );

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError(null);
      try {
        const data = await listOrders({
          search: search.trim() || undefined,
          status: status || undefined,
          limit: 50,
        });
        if (active) setOrders(data.items);
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : t("loadFailed"));
          setOrders([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    run();
    return () => {
      active = false;
    };
  }, [search, status]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("subtitle")}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 py-2 sm:flex-row sm:items-center">
        <Input
          placeholder={t("searchPlaceholder")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="max-w-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {orderStatuses.map((s) => (
            <button
              key={s || "all"}
              type="button"
              onClick={() => setStatus(s)}
              className={
                status === s
                  ? "px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground"
                  : "px-3 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
              }
            >
              {s ? translateOrderStatus(tLabels, s) : t("filterAll")}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-xl border shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colOrder")}
                sortKey="order"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colCustomer")}
                sortKey="customer"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colStatus")}
                sortKey="status"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colPayment")}
                sortKey="payment"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colTotal")}
                sortKey="total"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colCreated")}
                sortKey="created"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {t("loading")}
                </TableCell>
              </TableRow>
            ) : orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {t("noOrders")}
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
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {(order.customer?.name || order.customer?.email || t("guest").charAt(0))
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium">
                          {order.customer?.name || order.customer?.email || t("guest")}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {order.customer?.phone || order.customer?.email || "-"}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.status} label={translateOrderStatus(tLabels, order.status)} />
                  </TableCell>
                  <TableCell>
                    <PaymentStatusBadge status={order.payment_status} label={translatePaymentStatus(tLabels, order.payment_status)} />
                  </TableCell>
                  <TableCell>{formatMoneyLocale(order.total, locale)}</TableCell>
                  <TableCell>{formatDateLocale(order.created_at, locale)}</TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className={buttonVariants({ variant: "ghost", size: "icon" })}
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
    </div>
  );
}

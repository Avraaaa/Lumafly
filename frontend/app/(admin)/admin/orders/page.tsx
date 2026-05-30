"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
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
  formatDate,
  formatMoney,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/admin/store-format";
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

function titleize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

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
          setError(err instanceof Error ? err.message : "Failed to load orders");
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
          <h1 className="text-2xl font-bold tracking-tight">Orders</h1>
          <p className="text-sm text-muted-foreground">
            Review customer orders and manage fulfillment status.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 py-2 sm:flex-row sm:items-center">
        <Input
          placeholder="Search order number, customer, or phone..."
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
              {s ? titleize(s) : "All"}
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
                label="Order"
                sortKey="order"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Customer"
                sortKey="customer"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Status"
                sortKey="status"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Payment"
                sortKey="payment"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Total"
                sortKey="total"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Created"
                sortKey="created"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  Loading orders...
                </TableCell>
              </TableRow>
            ) : orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No orders found.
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
                        {(order.customer?.name || order.customer?.email || "G")
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium">
                          {order.customer?.name || order.customer?.email || "Guest"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {order.customer?.phone || order.customer?.email || "-"}
                        </div>
                      </div>
                    </div>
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

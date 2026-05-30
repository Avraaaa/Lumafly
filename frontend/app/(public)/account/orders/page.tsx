"use client";

import { useEffect, useState } from "react";
import { getMyOrders } from "@/lib/api/client";
import type { OrderListResponse } from "@/lib/types";

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  confirmed: "bg-blue-100 text-blue-800",
  shipped: "bg-indigo-100 text-indigo-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-800",
  returned: "bg-gray-100 text-gray-700",
};

export default function MyOrdersPage() {
  const [data, setData] = useState<OrderListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMyOrders({ limit: 50 })
      .then(setData)
      .catch(() => setError("Could not load your orders."));
  }, []);

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  if (!data) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  if (data.items.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-muted-foreground">No orders yet.</p>
        <a href="/shop" className="mt-3 inline-block text-sm underline underline-offset-2 hover:text-primary">
          Start shopping
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">My Orders</h1>

      <div className="space-y-3">
        {data.items.map((order) => (
          <div key={order.id} className="rounded-lg border border-border p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-sm">{order.order_number}</span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                  STATUS_STYLES[order.status] ?? "bg-gray-100 text-gray-700"
                }`}
              >
                {order.status}
              </span>
            </div>

            <div className="text-xs text-muted-foreground">
              {new Date(order.created_at).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              {" · "}
              {order.items.length} item{order.items.length !== 1 ? "s" : ""}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Payment: {order.payment_status}
              </span>
              <span className="text-sm font-semibold">
                {order.currency} {Number(order.total).toLocaleString()}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

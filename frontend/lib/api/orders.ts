import { fetchPublic, fetchWithAuth } from "@/lib/api/client";
import type {
  AdminOrderListResponse,
  CheckoutPayload,
  CheckoutResponse,
  Order,
  OrderStatus,
  PaymentStatus,
} from "@/lib/types";

type ListOrdersParams = {
  status?: OrderStatus;
  search?: string;
  limit?: number;
  offset?: number;
};

function appendOptionalParam(
  params: URLSearchParams,
  key: string,
  value: string | number | undefined,
) {
  if (value !== undefined && value !== "") {
    params.set(key, String(value));
  }
}

export async function checkout(payload: CheckoutPayload): Promise<CheckoutResponse> {
  return fetchPublic<CheckoutResponse>("/orders/checkout", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listOrders(
  params: ListOrdersParams = {},
): Promise<AdminOrderListResponse> {
  const searchParams = new URLSearchParams();
  appendOptionalParam(searchParams, "status", params.status);
  appendOptionalParam(searchParams, "search", params.search);
  appendOptionalParam(searchParams, "limit", params.limit);
  appendOptionalParam(searchParams, "offset", params.offset);

  const query = searchParams.toString();
  return fetchWithAuth<AdminOrderListResponse>(`/orders/${query ? `?${query}` : ""}`);
}

export async function getOrder(orderId: string): Promise<Order> {
  return fetchWithAuth<Order>(`/orders/${orderId}`);
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
): Promise<Order> {
  return fetchWithAuth<Order>(`/orders/${orderId}/status`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
}

export async function updatePaymentStatus(
  orderId: string,
  paymentStatus: PaymentStatus,
): Promise<Order> {
  return fetchWithAuth<Order>(`/orders/${orderId}/payment-status`, {
    method: "PUT",
    body: JSON.stringify({ payment_status: paymentStatus }),
  });
}

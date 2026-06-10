import { fetchWithAuth } from "@/lib/api/client";
import type {
  AdminCustomerListResponse,
  Customer,
  CustomerSegment,
  CustomerSegmentSummary,
  Order,
} from "@/lib/types";

type ListCustomersParams = {
  search?: string;
  segment?: CustomerSegment;
  limit?: number;
  offset?: number;
};

type CustomerOrdersParams = {
  limit?: number;
  offset?: number;
};

type CustomerOrdersResponse = {
  customer: Customer;
  orders: Order[];
  total: number;
  limit: number;
  offset: number;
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

export async function listCustomers(
  params: ListCustomersParams = {},
): Promise<AdminCustomerListResponse> {
  const searchParams = new URLSearchParams();
  appendOptionalParam(searchParams, "search", params.search);
  appendOptionalParam(searchParams, "segment", params.segment);
  appendOptionalParam(searchParams, "limit", params.limit);
  appendOptionalParam(searchParams, "offset", params.offset);

  const query = searchParams.toString();
  return fetchWithAuth<AdminCustomerListResponse>(
    `/customers/${query ? `?${query}` : ""}`,
  );
}

export async function getCustomerSegments(): Promise<{
  items: CustomerSegmentSummary[];
}> {
  return fetchWithAuth<{ items: CustomerSegmentSummary[] }>("/customers/segments");
}

export async function getCustomer(customerId: string): Promise<Customer> {
  return fetchWithAuth<Customer>(`/customers/${customerId}`);
}

export async function getCustomerOrders(
  customerId: string,
  params: CustomerOrdersParams = {},
): Promise<CustomerOrdersResponse> {
  const searchParams = new URLSearchParams();
  appendOptionalParam(searchParams, "limit", params.limit);
  appendOptionalParam(searchParams, "offset", params.offset);

  const query = searchParams.toString();
  return fetchWithAuth<CustomerOrdersResponse>(
    `/customers/${customerId}/orders${query ? `?${query}` : ""}`,
  );
}

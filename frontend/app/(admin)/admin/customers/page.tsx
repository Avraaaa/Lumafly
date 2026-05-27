"use client";

import { useEffect, useState } from "react";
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
  formatDate,
  formatMoney,
  SegmentBadge,
} from "@/components/admin/store-format";
import { getCustomerSegments, listCustomers } from "@/lib/api/customers";
import type { Customer, CustomerSegment, CustomerSegmentSummary } from "@/lib/types";

const customerSegments: Array<CustomerSegment | ""> = [
  "",
  "new",
  "repeat",
  "high_value",
  "at_risk",
  "churned",
];

function segmentLabel(segment: CustomerSegment | "") {
  return segment ? segment.replace("_", " ") : "All segments";
}

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [segments, setSegments] = useState<CustomerSegmentSummary[]>([]);
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState<CustomerSegment | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError(null);
      try {
        const [segmentData, customerData] = await Promise.all([
          getCustomerSegments(),
          listCustomers({
            search: search.trim() || undefined,
            segment: segment || undefined,
            limit: 50,
          }),
        ]);
        if (active) {
          setSegments(segmentData.items);
          setCustomers(customerData.items);
        }
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load customers",
          );
          setCustomers([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    run();
    return () => {
      active = false;
    };
  }, [search, segment]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
        <p className="text-sm text-muted-foreground">
          Review customer profiles, segments, and purchasing behavior.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {customerSegments
          .filter((item): item is CustomerSegment => item !== "")
          .map((item) => {
            const summary = segments.find((entry) => entry.segment === item);
            return (
              <div key={item} className="rounded-lg border p-4">
                <div className="mb-3">
                  <SegmentBadge segment={item} />
                </div>
                <div className="text-2xl font-semibold">
                  {summary?.customer_count ?? 0}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {summary?.total_orders ?? 0} orders ·{" "}
                  {formatMoney(summary?.lifetime_value ?? 0)} LTV
                </div>
              </div>
            );
          })}
      </div>

      <div className="flex flex-col gap-3 py-2 sm:flex-row sm:items-center">
        <Input
          placeholder="Search customers..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="max-w-sm"
        />
        <select
          value={segment}
          onChange={(event) =>
            setSegment(event.target.value as CustomerSegment | "")
          }
          className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {customerSegments.map((item) => (
            <option key={item || "all"} value={item}>
              {segmentLabel(item)}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Segment</TableHead>
              <TableHead>Total Orders</TableHead>
              <TableHead>Lifetime Value</TableHead>
              <TableHead>Last Purchase</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center">
                  Loading customers...
                </TableCell>
              </TableRow>
            ) : customers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center">
                  No customers found.
                </TableCell>
              </TableRow>
            ) : (
              customers.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>
                    <div className="font-medium">
                      {customer.name || customer.email || "Unnamed customer"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {customer.email || customer.phone || "-"}
                    </div>
                  </TableCell>
                  <TableCell>
                    <SegmentBadge segment={customer.segment} />
                  </TableCell>
                  <TableCell>{customer.total_orders}</TableCell>
                  <TableCell>{formatMoney(customer.lifetime_value)}</TableCell>
                  <TableCell>{formatDate(customer.last_purchase_at)}</TableCell>
                  <TableCell>{formatDate(customer.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className={buttonVariants({ variant: "ghost", size: "icon" })}
                      aria-label={`View ${customer.name || customer.email || "customer"}`}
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

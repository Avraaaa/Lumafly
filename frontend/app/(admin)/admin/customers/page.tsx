"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { AdminPageHeader, AdminTableShell, AdminTabs } from "@/components/admin/admin-ui";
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
  SegmentBadge,
} from "@/components/admin/store-format";
import { translateCustomerSegment } from "@/lib/i18n-labels";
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

const segmentLeftBorder: Record<CustomerSegment, string> = {
  new: "border-l-4 border-l-blue-500",
  repeat: "border-l-4 border-l-green-500",
  high_value: "border-l-4 border-l-purple-500",
  at_risk: "border-l-4 border-l-amber-500",
  churned: "border-l-4 border-l-slate-400",
};

type CustomerSortKey =
  | "customer"
  | "segment"
  | "totalOrders"
  | "lifetimeValue"
  | "lastPurchase"
  | "created";

function getCustomerSortValue(customer: Customer, key: CustomerSortKey): SortValue {
  const values: Record<CustomerSortKey, SortValue> = {
    customer: customer.name || customer.email || "",
    segment: customer.segment,
    totalOrders: customer.total_orders,
    lifetimeValue: Number(customer.lifetime_value),
    lastPurchase: customer.last_purchase_at ? new Date(customer.last_purchase_at) : null,
    created: new Date(customer.created_at),
  };
  return values[key];
}

export default function AdminCustomersPage() {
  const t = useTranslations("adminCustomers");
  const tLabels = useTranslations("labels");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [segments, setSegments] = useState<CustomerSegmentSummary[]>([]);
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState<CustomerSegment | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState<CustomerSortKey>>({
    key: "created",
    direction: "desc",
  });

  const sortedCustomers = useMemo(
    () => sortItems(customers, sort, getCustomerSortValue),
    [customers, sort],
  );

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

  function getSegmentFilterLabel(seg: CustomerSegment | "") {
    if (!seg) return t("filterAll");
    return translateCustomerSegment(tLabels, seg);
  }

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        eyebrow="Customers"
        title={t("title")}
        description={t("subtitle")}
      />

      <AdminTabs
        active={pathname.startsWith("/admin/conversations") ? "conversations" : "customers"}
        onChange={(val) => router.push(val === "conversations" ? "/admin/conversations" : "/admin/customers")}
        items={[
          { value: "customers", label: tAdmin("nav.customers") },
          { value: "conversations", label: tAdmin("nav.conversations") },
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {customerSegments
          .filter((item): item is CustomerSegment => item !== "")
          .map((item) => {
            const summary = segments.find((entry) => entry.segment === item);
            return (
              <div
                key={item}
                className={`rounded-xl border border-border p-5 shadow-sm overflow-hidden ${segmentLeftBorder[item]}`}
              >
                <div className="mb-3">
                  <SegmentBadge
                    segment={item}
                    label={translateCustomerSegment(tLabels, item)}
                  />
                </div>
                <div className="text-2xl font-bold">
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
          placeholder={t("searchPlaceholder")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="max-w-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {customerSegments.map((item) => (
            <button
              key={item || "all"}
              type="button"
              onClick={() => setSegment(item)}
              className={
                segment === item
                  ? "px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground"
                  : "px-3 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
              }
            >
              {getSegmentFilterLabel(item)}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <AdminTableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colCustomer")}
                sortKey="customer"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colSegment")}
                sortKey="segment"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colTotalOrders")}
                sortKey="totalOrders"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colLifetimeValue")}
                sortKey="lifetimeValue"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colLastPurchase")}
                sortKey="lastPurchase"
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
            ) : customers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {t("noCustomers")}
                </TableCell>
              </TableRow>
            ) : (
              sortedCustomers.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {(customer.name || customer.email || "?")
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium">
                          {customer.name || customer.email || "Unnamed customer"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {customer.email || customer.phone || "-"}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <SegmentBadge
                      segment={customer.segment}
                      label={translateCustomerSegment(tLabels, customer.segment)}
                    />
                  </TableCell>
                  <TableCell>{customer.total_orders}</TableCell>
                  <TableCell className="font-medium text-foreground">
                    {formatMoney(customer.lifetime_value)}
                  </TableCell>
                  <TableCell>{formatDate(customer.last_purchase_at)}</TableCell>
                  <TableCell>{formatDate(customer.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className={buttonVariants({ variant: "ghost", size: "icon" })}
                      aria-label={t("viewCustomer")}
                    >
                      <Eye className="h-4 w-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableShell>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { getCustomerMe } from "@/lib/api/client";
import { AccountSignOutButton } from "@/components/shop/AccountSignOutButton";
import type { CustomerMe } from "@/lib/types";

const SEGMENT_LABELS: Record<string, string> = {
  new: "New Customer",
  repeat: "Repeat Customer",
  high_value: "High Value",
  at_risk: "At Risk",
  churned: "Inactive",
};

export default function AccountPage() {
  const [customer, setCustomer] = useState<CustomerMe | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCustomerMe()
      .then(setCustomer)
      .catch(() => setError("Could not load your profile."));
  }, []);

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  if (!customer) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="space-y-6 max-w-lg">
      <div className="flex items-start justify-between">
        <h1 className="text-xl font-semibold">My Profile</h1>
        <AccountSignOutButton />
      </div>

      <div className="rounded-lg border border-border divide-y divide-border">
        <Row label="Name" value={customer.name ?? "—"} />
        <Row label="Email" value={customer.email ?? "—"} />
        <Row label="Phone" value={customer.phone ?? "—"} />
        <Row label="Status" value={SEGMENT_LABELS[customer.segment] ?? customer.segment} />
        <Row label="Total orders" value={String(customer.total_orders)} />
        <Row
          label="Lifetime value"
          value={`BDT ${Number(customer.lifetime_value).toLocaleString()}`}
        />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

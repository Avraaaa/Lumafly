import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Dashboard</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Welcome back, {user?.email}
        </p>
      </div>

      {/* Stat cards — values will be wired up when the analytics API is built (Week 6) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Products", value: "—" },
          { label: "Active Alerts", value: "—" },
          { label: "Pending Approvals", value: "—" },
          { label: "This Month Revenue", value: "—" },
        ].map(({ label, value }) => (
          <div
            key={label}
            className="rounded-lg border border-border bg-card p-5 flex flex-col gap-1"
          >
            <span className="text-xs text-muted-foreground uppercase tracking-wide">
              {label}
            </span>
            <span className="text-2xl font-bold text-card-foreground">
              {value}
            </span>
          </div>
        ))}
      </div>

      <p className="text-sm text-muted-foreground">
        Analytics data will appear here once the analytics API is connected
        (Week 6).
      </p>
    </div>
  );
}

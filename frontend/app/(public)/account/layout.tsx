import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/account");
  }

  const appMeta = (user.app_metadata ?? {}) as { role?: string };
  const adminRoles = ["owner", "staff", "viewer", "admin"];

  // Admins get sent to their dashboard
  if (adminRoles.includes(appMeta.role ?? "")) {
    redirect("/admin/dashboard");
  }

  // Only allow explicitly-registered customers; anyone without role="customer"
  // (e.g. old accounts without metadata) is not a customer
  if (appMeta.role !== "customer") {
    redirect("/login?next=/account");
  }

  return (
    <div className="max-w-container mx-auto px-6 py-8">
      <nav className="flex gap-6 border-b border-border pb-4 mb-6 text-sm font-medium">
        <Link
          href="/account"
          className="text-content-secondary hover:text-primary transition-colors"
        >
          My Profile
        </Link>
        <Link
          href="/account/orders"
          className="text-content-secondary hover:text-primary transition-colors"
        >
          My Orders
        </Link>
      </nav>
      {children}
    </div>
  );
}

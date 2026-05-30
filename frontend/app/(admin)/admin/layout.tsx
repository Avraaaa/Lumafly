import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "@/components/admin/NotificationBell";

/**
 * Admin layout — server component that enforces authentication.
 * If there is no valid Supabase session the user is redirected to /login
 * before any admin page renders. The middleware does the same check, so
 * this is defence-in-depth for direct RSC renders.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const appMeta = (user.app_metadata ?? {}) as { role?: string };
  if (appMeta.role === "customer") {
    redirect("/");
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 border-r border-border flex flex-col bg-sidebar text-sidebar-foreground">
        <div className="h-16 flex items-center px-5 border-b border-sidebar-border">
          <span className="font-bold text-sidebar-primary-foreground text-sm tracking-wide">
            CloudCamp Admin
          </span>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 text-sm overflow-y-auto">
          <NavLink href="/admin/dashboard">Dashboard</NavLink>
          <NavLink href="/admin/products">Products</NavLink>
          <NavLink href="/admin/categories">Categories</NavLink>
          <NavLink href="/admin/orders">Orders</NavLink>
          <NavLink href="/admin/customers">Customers</NavLink>
          <NavLink href="/admin/inventory">Inventory</NavLink>
          <NavLink href="/admin/pricing">Pricing</NavLink>
          <NavLink href="/admin/marketing">Marketing</NavLink>
          <NavLink href="/admin/finance">Finance</NavLink>
          <NavLink href="/admin/assistant">AI Assistant</NavLink>
          <NavLink href="/admin/conversations">Conversations</NavLink>
          <NavLink href="/admin/approvals">Approvals</NavLink>
        </nav>
        <div className="border-t border-sidebar-border px-4 py-3 text-xs text-sidebar-foreground/60 truncate">
          {user.email}
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-auto">
        <header className="h-16 shrink-0 border-b border-border flex items-center justify-between px-6 bg-background">
          <h1 className="text-sm font-medium text-muted-foreground">
            CloudCamp &rsaquo; Admin
          </h1>
          <NotificationBell />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}

function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-md px-3 py-2 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
    >
      {children}
    </Link>
  );
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { AdminChathead } from "@/components/admin/AdminChathead";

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
    <div className="admin-theme flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-border flex flex-col bg-sidebar text-sidebar-foreground">
        <div className="h-16 flex items-center px-6 border-b border-sidebar-border">
          <span className="font-bold text-sidebar-primary-foreground text-base tracking-wide">
            CloudCamp Admin
          </span>
        </div>
        <nav className="flex-1 px-4 py-6 space-y-1.5 text-base overflow-y-auto">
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
        <header className="h-16 shrink-0 border-b border-border flex items-center justify-between px-8 bg-background shadow-sm z-10">
          <h1 className="text-base font-medium text-muted-foreground">
            CloudCamp &rsaquo; Admin
          </h1>
          <NotificationBell />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>

      <AdminChathead />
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
      className="flex items-center gap-3 rounded-md px-4 py-2.5 text-primary-foreground/85 hover:bg-accent hover:text-accent-foreground transition-all duration-200"
    >
      {children}
    </Link>
  );
}

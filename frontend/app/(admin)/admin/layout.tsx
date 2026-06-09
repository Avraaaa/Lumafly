import { redirect } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { AdminChathead } from "@/components/admin/AdminChathead";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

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

  const t = await getTranslations("admin");

  return (
    <div className="admin-theme flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-border flex flex-col bg-sidebar text-sidebar-foreground">
        <div className="h-16 flex items-center px-6 border-b border-sidebar-border">
          <span className="font-bold text-sidebar-primary-foreground text-base tracking-wide">
            {t("brand")}
          </span>
        </div>
        <nav className="flex-1 px-4 py-6 space-y-1.5 text-base overflow-y-auto">
          <NavLink href="/admin/dashboard">{t("nav.dashboard")}</NavLink>
          <NavLink href="/admin/products">{t("nav.products")}</NavLink>
          <NavLink href="/admin/categories">{t("nav.categories")}</NavLink>
          <NavLink href="/admin/orders">{t("nav.orders")}</NavLink>
          <NavLink href="/admin/customers">{t("nav.customers")}</NavLink>
          <NavLink href="/admin/inventory">{t("nav.inventory")}</NavLink>
          <NavLink href="/admin/pricing">{t("nav.pricing")}</NavLink>
          <NavLink href="/admin/marketing">{t("nav.marketing")}</NavLink>
          <NavLink href="/admin/finance">{t("nav.finance")}</NavLink>
          <NavLink href="/admin/assistant">{t("nav.assistant")}</NavLink>
          <NavLink href="/admin/conversations">{t("nav.conversations")}</NavLink>
          <NavLink href="/admin/approvals">{t("nav.approvals")}</NavLink>
          <NavLink href="/admin/notifications">{t("nav.notifications")}</NavLink>
          <NavLink href="/admin/analytics">{t("nav.analytics")}</NavLink>
          <NavLink href="/admin/scraping">{t("nav.scraping")}</NavLink>
        </nav>
        <div className="border-t border-sidebar-border px-4 py-3 text-xs text-sidebar-foreground/60 truncate">
          {user.email}
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-auto">
        <header className="h-16 shrink-0 border-b border-border flex items-center justify-between px-8 bg-background shadow-sm z-10">
          <h1 className="text-base font-medium text-muted-foreground">
            {t("header")}
          </h1>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <NotificationBell />
          </div>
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

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Sparkles, UserCircle, X } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { AdminChathead } from "@/components/admin/AdminChathead";
import { adminNavItems, isAdminNavItemActive } from "@/components/admin/admin-navigation";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

const ADMIN_MAIN_MENU_COLORS: Record<string, string> = {
  overview: "#1a237e",
  sales: "#e67300",
  catalog: "#4c56af",
  customers: "#1a237e",
  growth: "#e67300",
  finance: "#263238",
  analytics: "#4c56af",
};

export function AdminShell({
  children,
  userEmail,
}: {
  children: React.ReactNode;
  userEmail?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("admin");
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
  }

  return (
    <div className="admin-theme flex min-h-screen bg-background text-foreground">
      <AdminSidebar pathname={pathname} userEmail={userEmail} className="hidden lg:flex" />

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label={t("shell.closeMenu")}
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[min(86vw,280px)]">
            <AdminSidebar
              pathname={pathname}
              userEmail={userEmail}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[280px]">
        <header className="relative z-30 border-b border-border bg-card/95 backdrop-blur lg:sticky lg:top-0">
          <div className="flex h-20 items-center gap-4 px-4 sm:px-8">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-muted-foreground lg:hidden"
              onClick={() => setMobileOpen((current) => !current)}
              aria-label={t("shell.openMenu")}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="ml-auto" />
            <LanguageSwitcher />
            <NotificationBell />
            <div className="hidden h-10 items-center gap-3 border-l border-border pl-4 md:flex">
              <UserCircle className="h-7 w-7 text-muted-foreground" />
              <span className="max-w-44 truncate text-xs font-medium text-muted-foreground">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-red-500 transition-colors hover:bg-red-50 hover:text-red-600"
                title={t("shell.logout")}
                aria-label={t("shell.logout")}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 lg:px-10">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>

      <AdminChathead />
    </div>
  );
}

function AdminSidebar({
  pathname,
  userEmail,
  onNavigate,
  className,
}: {
  pathname: string;
  userEmail?: string | null;
  onNavigate?: () => void;
  className?: string;
}) {
  const t = useTranslations("admin");

  return (
    <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col border-r border-border bg-white text-foreground lg:z-40", className)}>
      <div className="px-7 pb-8 pt-8">
        <Link href="/admin/dashboard" onClick={onNavigate} className="block">
          <div className="font-heading text-3xl font-semibold leading-none text-[#191c1e]">
            Lumafly
          </div>
          <div className="mt-2 text-sm font-semibold tracking-[0.12em] text-[#767683]">
            Retail Intelligence
          </div>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-4 pb-6">
        {adminNavItems.map((item) => {
          const active = isAdminNavItemActive(item, pathname);
          const Icon = item.icon;
          const itemColor = ADMIN_MAIN_MENU_COLORS[item.labelKey] ?? "#AAB4C0";
          return (
            <div key={item.labelKey}>
              <Link
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "group relative flex min-h-12 items-center gap-4 rounded-lg px-4 py-3 text-sm font-semibold tracking-[0.02em] text-[#767683] transition-colors",
                  active && "bg-[#1a237e] text-white shadow-sm",
                  !active && "hover:bg-[#f2f4f6] hover:text-[#191c1e]",
                )}
              >
                <span className="shrink-0" style={{ color: active ? "#FFFFFF" : itemColor }}>
                  <Icon className="h-5 w-5" />
                </span>
                <span>{t(`nav.${item.labelKey}` as Parameters<typeof t>[0])}</span>
              </Link>

            </div>
          );
        })}
      </nav>

      <div className="border-t border-border px-4 py-5">
        <Link
          href="/admin/assistant"
          onClick={onNavigate}
          className="mb-4 flex h-12 items-center justify-center gap-2 rounded-lg bg-[#1a237e] text-sm font-semibold text-white transition-colors hover:bg-[#283593]"
        >
          <Sparkles className="h-4 w-4" />
          {t("nav.askAI")}
        </Link>
        <div className="truncate text-xs text-[#767683]">{userEmail}</div>
      </div>
    </aside>
  );
}

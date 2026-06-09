"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, Sparkles, UserCircle, X } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { AdminChathead } from "@/components/admin/AdminChathead";
import { adminNavItems, isAdminNavItemActive } from "@/components/admin/admin-navigation";
import { cn } from "@/lib/utils";

export function AdminShell({
  children,
  userEmail,
}: {
  children: React.ReactNode;
  userEmail?: string | null;
}) {
  const pathname = usePathname();
  const t = useTranslations("admin");
  const [mobileOpen, setMobileOpen] = useState(false);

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

            <div className="relative hidden min-w-0 flex-1 sm:block">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label={t("shell.search")}
                placeholder={t("shell.searchPlaceholder")}
                className="h-12 w-full max-w-xl rounded-none border border-border bg-background pl-12 pr-4 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
              />
            </div>

            <div className="ml-auto" />
            <LanguageSwitcher />
            <NotificationBell />
            <div className="hidden h-10 items-center gap-3 border-l border-border pl-4 md:flex">
              <UserCircle className="h-7 w-7 text-muted-foreground" />
              <span className="max-w-44 truncate text-xs font-medium text-muted-foreground">
                {userEmail}
              </span>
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
    <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col bg-sidebar text-sidebar-foreground lg:z-40", className)}>
      <div className="px-7 pb-10 pt-8">
        <Link href="/admin/dashboard" onClick={onNavigate} className="block">
          <div className="font-heading text-3xl font-semibold leading-none text-white">
            CloudCamp
          </div>
          <div className="mt-2 text-sm font-semibold tracking-[0.12em] text-white/70">
            Retail Intelligence
          </div>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-4 pb-6">
        {adminNavItems.map((item) => {
          const active = isAdminNavItemActive(item, pathname);
          const Icon = item.icon;
          return (
            <div key={item.labelKey}>
              <Link
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "group relative flex min-h-12 items-center gap-4 rounded-[4px] px-4 py-3 text-sm font-semibold tracking-[0.04em] text-white/70 transition-colors",
                  active && "bg-white/12 text-white",
                  !active && "hover:bg-white/8 hover:text-white",
                )}
              >
                {active && <span className="absolute inset-y-0 left-0 w-1 bg-accent" />}
                <Icon className="h-5 w-5 shrink-0" />
                <span>{t(`nav.${item.labelKey}` as Parameters<typeof t>[0])}</span>
              </Link>

              {active && item.children && item.children.length > 0 && (
                <div className="ml-9 mt-1 space-y-0.5 border-l border-white/15 pl-3">
                  {item.children.map((child) => {
                    const ChildIcon = child.icon;
                    const childActive =
                      pathname === child.href || pathname.startsWith(`${child.href}/`);
                    return (
                      <Link
                        key={`${item.labelKey}-${child.href}`}
                        href={child.href}
                        onClick={onNavigate}
                        className={cn(
                          "flex items-center gap-2 rounded-[4px] px-3 py-2 text-xs font-medium text-white/55 transition-colors",
                          childActive && "bg-white/10 text-white",
                          !childActive && "hover:bg-white/8 hover:text-white",
                        )}
                      >
                        <ChildIcon className="h-3.5 w-3.5" />
                        <span>{t(`nav.${child.labelKey}` as Parameters<typeof t>[0])}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/15 px-4 py-5">
        <Link
          href="/admin/assistant"
          onClick={onNavigate}
          className="mb-4 flex h-12 items-center justify-center gap-2 rounded-[4px] bg-accent text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          <Sparkles className="h-4 w-4" />
          {t("nav.askAI")}
        </Link>
        <div className="truncate text-xs text-white/55">{userEmail}</div>
      </div>
    </aside>
  );
}

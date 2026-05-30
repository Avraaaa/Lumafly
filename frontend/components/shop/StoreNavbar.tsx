"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, Search, ShoppingCart, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/shop/CartProvider";
import { createClient } from "@/lib/supabase/client";
import { trackStorefrontEvent } from "@/lib/campaign-attribution";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export function StoreNavbar() {
  const router = useRouter();
  const t = useTranslations("navbar");
  const { hydrated, summary } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCustomer, setIsCustomer] = useState(false);
  const cartCount = hydrated ? summary.total_quantity : 0;

  const navLinks = [
    { label: t("links.shop"), href: "/shop" },
    { label: t("links.categories"), href: "/#categories" },
    { label: t("links.newArrivals"), href: "/#new-arrivals" },
  ];

  useEffect(() => {
    function checkCustomer(user: { app_metadata?: Record<string, unknown> } | null) {
      const role = (user?.app_metadata?.role ?? "") as string;
      setIsCustomer(role === "customer");
    }

    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => checkCustomer(user));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      checkCustomer(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  function submitSearch() {
    const query = searchQuery.trim();
    if (!query) {
      setSearchOpen((current) => !current);
      return;
    }
    if (SHOP_ID) {
      trackStorefrontEvent(SHOP_ID, "search", { query, path: "/shop" });
    }
    router.push(`/shop?q=${encodeURIComponent(query)}`);
    setSearchOpen(false);
    setSearchQuery("");
    setMobileOpen(false);
  }

  return (
    <header className="sticky top-0 z-50 bg-white shadow-raised">
      <div className="mx-auto max-w-container px-6">
        <div className="flex h-16 items-center justify-between">
          <Link
            href="/"
            className="font-heading text-base font-bold uppercase tracking-widest text-primary transition-opacity hover:opacity-75"
          >
            {t("brand")}
          </Link>

          <nav className="hidden items-center gap-8 md:flex">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="group relative pb-0.5 text-sm font-medium text-content-secondary transition-colors hover:text-primary"
              >
                {link.label}
                <span className="absolute -bottom-0.5 left-0 h-0.5 w-0 bg-primary transition-all duration-200 group-hover:w-full" />
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <LanguageSwitcher />

            <form
              onSubmit={(event) => {
                event.preventDefault();
                submitSearch();
              }}
              className={cn(
                "flex items-center overflow-hidden transition-all duration-300",
                searchOpen ? "w-52" : "w-9",
              )}
            >
              {searchOpen && (
                <input
                  autoFocus
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={t("searchPlaceholder")}
                  className="flex-1 rounded-l-lg bg-surface-low px-3 py-1.5 text-sm text-content outline-none placeholder:text-content-muted"
                />
              )}
              <button
                type="button"
                onClick={submitSearch}
                aria-label={t("openSearch")}
                className={cn(
                  "rounded-lg p-2 text-content-secondary transition-colors hover:bg-surface-low hover:text-primary",
                  searchOpen && "rounded-l-none bg-surface-low",
                )}
              >
                <Search size={20} />
              </button>
            </form>

            <Link
              href="/cart"
              aria-label={t("cart")}
              className="relative rounded-lg p-2 text-content-secondary transition-colors hover:bg-surface-low hover:text-primary"
            >
              <ShoppingCart size={20} />
              {cartCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-white">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              )}
            </Link>

            {isCustomer ? (
              <Link
                href="/account"
                aria-label={t("myAccount")}
                className="rounded-lg p-2 text-content-secondary transition-colors hover:bg-surface-low hover:text-primary"
              >
                <User size={20} />
              </Link>
            ) : (
              <div className="flex items-center gap-1">
                <Link
                  href="/login"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-content-secondary transition-colors hover:bg-surface-low hover:text-primary"
                >
                  {t("signIn")}
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium bg-primary text-white transition-opacity hover:opacity-90"
                >
                  {t("register")}
                </Link>
                <Link
                  href="/admin/login"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-content-secondary transition-colors hover:bg-surface-low hover:text-primary"
                >
                  Admin
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            className="rounded-lg p-2 text-content-secondary transition-colors hover:bg-surface-low md:hidden"
            onClick={() => setMobileOpen((current) => !current)}
            aria-label={t("toggleMenu")}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="flex flex-col gap-4 border-t border-border bg-white px-6 py-4 md:hidden">
          <div className="flex items-center justify-between">
            <LanguageSwitcher />
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitSearch();
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              className="min-w-0 flex-1 rounded-lg bg-surface-low px-3 py-2 text-sm outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white"
            >
              {t("searchButton")}
            </button>
          </form>
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="py-1 text-sm font-medium text-content-secondary transition-colors hover:text-primary"
            >
              {link.label}
            </Link>
          ))}
          <div className="flex items-center gap-6 border-t border-border pt-3">
            <Link
              href="/cart"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 text-sm text-content-secondary transition-colors hover:text-primary"
            >
              <ShoppingCart size={18} /> {t("cart")} {cartCount > 0 ? `(${cartCount})` : ""}
            </Link>
            {isCustomer ? (
              <Link
                href="/account"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 text-sm text-content-secondary transition-colors hover:text-primary"
              >
                <User size={18} /> {t("myAccount")}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 text-sm text-content-secondary transition-colors hover:text-primary"
                >
                  <User size={18} /> {t("signIn")}
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 text-sm font-medium text-primary transition-colors hover:opacity-80"
                >
                  {t("register")}
                </Link>
                <Link
                  href="/admin/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 text-sm text-content-secondary transition-colors hover:text-primary"
                >
                  Admin
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

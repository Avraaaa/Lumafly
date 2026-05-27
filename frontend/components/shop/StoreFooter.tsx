import Link from "next/link";

const LINKS = {
  Shop: [
    { label: "New Arrivals", href: "/shop?sort=newest" },
    { label: "Best Sellers", href: "/shop?sort=best" },
    { label: "All Products", href: "/shop" },
  ],
  "Customer Care": [
    { label: "Cart", href: "/cart" },
    { label: "Checkout", href: "/checkout" },
    { label: "Support", href: "/login" },
  ],
  Policy: [
    { label: "Privacy Policy", href: "/" },
    { label: "Terms of Service", href: "/" },
    { label: "Returns", href: "/" },
  ],
};

export function StoreFooter() {
  return (
    <footer className="mt-24 border-t border-border bg-white">
      <div className="mx-auto max-w-container px-6 py-16">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          <div className="flex flex-col gap-4">
            <span className="font-heading text-sm font-bold uppercase tracking-widest text-primary">
              CloudCamp
            </span>
            <p className="max-w-[220px] text-sm leading-relaxed text-content-muted">
              Premium storefront experiences for growing Bangladeshi SMEs.
              Curated products, intelligent selling, and dependable checkout.
            </p>
          </div>

          {Object.entries(LINKS).map(([title, links]) => (
            <div key={title} className="flex flex-col gap-4">
              <h4 className="text-xs font-semibold uppercase tracking-widest text-content">
                {title}
              </h4>
              <ul className="flex flex-col gap-3">
                {links.map((link) => (
                  <li key={`${title}-${link.label}`}>
                    <Link
                      href={link.href}
                      className="text-sm text-content-muted transition-colors duration-200 hover:text-primary"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 md:flex-row">
          <span className="font-heading text-sm font-bold uppercase tracking-widest text-primary">
            CloudCamp
          </span>
          <p className="text-xs text-content-muted">
            (c) 2026 CloudCamp. Built for Bangladeshi SMEs.
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/shop"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              Shop
            </Link>
            <Link
              href="/cart"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              Cart
            </Link>
            <Link
              href="/checkout"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              Checkout
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

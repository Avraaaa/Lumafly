import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function StoreFooter() {
  const t = await getTranslations("footer");

  const links = {
    [t("sections.shop")]: [
      { label: t("links.newArrivals"), href: "/shop?sort=newest" },
      { label: t("links.bestSellers"), href: "/shop?sort=best" },
      { label: t("links.allProducts"), href: "/shop" },
    ],
    [t("sections.customerCare")]: [
      { label: t("links.cart"), href: "/cart" },
      { label: t("links.checkout"), href: "/checkout" },
      { label: t("links.support"), href: "/login" },
    ],
    [t("sections.policy")]: [
      { label: t("links.privacyPolicy"), href: "/" },
      { label: t("links.termsOfService"), href: "/" },
      { label: t("links.returns"), href: "/" },
    ],
  };

  return (
    <footer className="mt-24 border-t border-border bg-white">
      <div className="mx-auto max-w-container px-6 py-16">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          <div className="flex flex-col gap-4">
            <span className="font-heading text-sm font-bold uppercase tracking-widest text-primary">
              CloudCamp
            </span>
            <p className="max-w-[220px] text-sm leading-relaxed text-content-muted">
              {t("tagline")}
            </p>
          </div>

          {Object.entries(links).map(([title, sectionLinks]) => (
            <div key={title} className="flex flex-col gap-4">
              <h4 className="text-xs font-semibold uppercase tracking-widest text-content">
                {title}
              </h4>
              <ul className="flex flex-col gap-3">
                {sectionLinks.map((link) => (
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
          <p className="text-xs text-content-muted">{t("copyright")}</p>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/shop"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              {t("links.shop")}
            </Link>
            <Link
              href="/cart"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              {t("links.cart")}
            </Link>
            <Link
              href="/checkout"
              className="text-xs text-content-muted transition-colors duration-200 hover:text-primary"
            >
              {t("links.checkout")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

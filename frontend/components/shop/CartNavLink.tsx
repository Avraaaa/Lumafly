"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/components/shop/CartProvider";

export function CartNavLink() {
  const { hydrated, summary } = useCart();
  const count = hydrated ? summary.total_quantity : 0;

  return (
    <Link
      href="/cart"
      className="relative inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
    >
      <ShoppingBag className="h-4 w-4" />
      <span>Cart</span>
      {count > 0 ? (
        <span className="absolute -right-3 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}


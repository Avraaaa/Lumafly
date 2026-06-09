"use client";

import { ShoppingCart } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/shop/CartProvider";
import type { CartItem } from "@/lib/types";
import { useTranslations } from "next-intl";

type AddToCartButtonProps = {
  item: CartItem;
  disabled?: boolean;
  className?: string;
  size?: "default" | "sm" | "lg";
  compact?: boolean;
  ariaLabel?: string;
  children?: ReactNode;
};

export function AddToCartButton({
  item,
  disabled,
  className,
  size = "default",
  compact = false,
  ariaLabel,
  children,
}: AddToCartButtonProps) {
  const { addItem } = useCart();
  const t = useTranslations("product");
  const outOfStock = disabled || item.stock_qty === 0;

  return (
    <Button
      type="button"
      size={size}
      className={cn(
        compact &&
          "h-9 w-9 rounded-lg bg-accent p-0 text-white shadow-raised hover:bg-accent-hover hover:shadow-overlay",
        className,
      )}
      disabled={outOfStock}
      onClick={() => addItem(item)}
      aria-label={ariaLabel}
    >
      {children || (
        <>
          <ShoppingCart className="h-4 w-4" />
          {outOfStock ? t("outOfStock") : t("addToCart")}
        </>
      )}
    </Button>
  );
}

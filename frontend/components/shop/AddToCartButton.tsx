"use client";

import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/shop/CartProvider";
import type { CartItem } from "@/lib/types";

type AddToCartButtonProps = {
  item: CartItem;
  disabled?: boolean;
  className?: string;
  size?: "default" | "sm" | "lg";
};

export function AddToCartButton({
  item,
  disabled,
  className,
  size = "default",
}: AddToCartButtonProps) {
  const { addItem } = useCart();
  const outOfStock = disabled || item.stock_qty === 0;

  return (
    <Button
      type="button"
      size={size}
      className={className}
      disabled={outOfStock}
      onClick={() => addItem(item)}
    >
      <ShoppingCart className="h-4 w-4" />
      {outOfStock ? "Out of stock" : "Add to cart"}
    </Button>
  );
}


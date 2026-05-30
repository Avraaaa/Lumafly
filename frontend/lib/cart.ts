import type { CartItem, CartSummary } from "@/lib/types";

export function computeCartSummary(items: CartItem[]): CartSummary {
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.unit_price * item.quantity,
    0,
  );

  return {
    items,
    item_count: items.length,
    total_quantity: totalQuantity,
    subtotal,
    total: subtotal,
  };
}

export function addCartItem(items: CartItem[], item: CartItem): CartItem[] {
  const quantityToAdd = Math.max(1, item.quantity);
  const existing = items.find((cartItem) => cartItem.product_id === item.product_id);

  if (!existing) {
    return [...items, { ...item, quantity: quantityToAdd }];
  }

  return items.map((cartItem) =>
    cartItem.product_id === item.product_id
      ? { ...cartItem, quantity: cartItem.quantity + quantityToAdd }
      : cartItem,
  );
}

export function updateCartItemQuantity(
  items: CartItem[],
  productId: string,
  quantity: number,
): CartItem[] {
  if (quantity <= 0) {
    return removeCartItem(items, productId);
  }

  return items.map((item) =>
    item.product_id === productId ? { ...item, quantity } : item,
  );
}

export function removeCartItem(items: CartItem[], productId: string): CartItem[] {
  return items.filter((item) => item.product_id !== productId);
}

export function clearCart(): CartItem[] {
  return [];
}

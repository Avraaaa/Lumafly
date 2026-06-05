"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  addCartItem,
  clearCart as clearCartItems,
  computeCartSummary,
  removeCartItem,
  updateCartItemQuantity,
} from "@/lib/cart";
import { trackStorefrontEvent } from "@/lib/campaign-attribution";
import type { CartItem, CartSummary } from "@/lib/types";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID ?? "";

const CART_STORAGE_KEY = "multimart-cart-v1";

type CartContextValue = {
  items: CartItem[];
  summary: CartSummary;
  hydrated: boolean;
  addItem: (item: CartItem) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function readStoredCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((item): item is CartItem => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<CartItem>;
      return (
        typeof candidate.product_id === "string" &&
        typeof candidate.name === "string" &&
        typeof candidate.unit_price === "number" &&
        typeof candidate.quantity === "number" &&
        candidate.quantity > 0
      );
    });
  } catch {
    return [];
  }
}

function clampToKnownStock(item: CartItem): CartItem {
  if (typeof item.stock_qty !== "number") {
    return { ...item, quantity: Math.max(1, item.quantity) };
  }
  return {
    ...item,
    quantity: Math.max(1, Math.min(item.quantity, item.stock_qty)),
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setItems(readStoredCart());
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  }, [hydrated, items]);

  const addItem = useCallback((item: CartItem) => {
    setItems((current) =>
      addCartItem(current, clampToKnownStock(item)).map((cartItem) =>
        cartItem.product_id === item.product_id ? clampToKnownStock(cartItem) : cartItem,
      ),
    );
    if (SHOP_ID) {
      trackStorefrontEvent(SHOP_ID, "add_to_cart", {
        product_id: item.product_id,
        sku: item.sku ?? undefined,
        quantity: item.quantity,
        price: item.unit_price,
      });
    }
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    setItems((current) => {
      const item = current.find((cartItem) => cartItem.product_id === productId);
      const cappedQuantity =
        item && typeof item.stock_qty === "number"
          ? Math.min(quantity, item.stock_qty)
          : quantity;
      return updateCartItemQuantity(current, productId, cappedQuantity);
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems((current) => {
      const item = current.find((cartItem) => cartItem.product_id === productId);
      if (SHOP_ID && item) {
        trackStorefrontEvent(SHOP_ID, "remove_from_cart", {
          product_id: productId,
          sku: item.sku ?? undefined,
        });
      }
      return removeCartItem(current, productId);
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems(clearCartItems());
  }, []);

  const summary = useMemo(() => computeCartSummary(items), [items]);

  const value = useMemo(
    () => ({
      items,
      summary,
      hydrated,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [addItem, clearCart, hydrated, items, removeItem, summary, updateQuantity],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within CartProvider");
  }
  return context;
}

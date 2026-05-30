"use client";

import { useEffect } from "react";
import { trackStorefrontEvent } from "@/lib/campaign-attribution";

interface TrackProductViewProps {
  shopId: string;
  productId: string;
}

export function TrackProductView({ shopId, productId }: TrackProductViewProps) {
  useEffect(() => {
    if (!shopId) {
      if (process.env.NODE_ENV === "development") {
        console.warn("[Analytics] Missing NEXT_PUBLIC_SHOP_ID. Product view tracking disabled.");
      }
      return;
    }
    trackStorefrontEvent(shopId, "product_view", {}, productId);
  }, [shopId, productId]);

  return null;
}

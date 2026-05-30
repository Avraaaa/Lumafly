"use client";

import { useEffect } from "react";
import { trackStorefrontEvent } from "@/lib/campaign-attribution";

interface TrackProductViewProps {
  shopId: string;
  productId: string;
}

export function TrackProductView({ shopId, productId }: TrackProductViewProps) {
  useEffect(() => {
    trackStorefrontEvent(shopId, "product_view", {}, productId);
  }, [shopId, productId]);

  return null;
}

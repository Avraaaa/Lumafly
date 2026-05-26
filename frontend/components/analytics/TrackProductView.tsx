"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/api/client";

interface TrackProductViewProps {
  shopId: string;
  productId: string;
}

export function TrackProductView({ shopId, productId }: TrackProductViewProps) {
  useEffect(() => {
    trackEvent({ shop_id: shopId, event_type: "product_view", product_id: productId });
  }, [shopId, productId]);

  return null;
}

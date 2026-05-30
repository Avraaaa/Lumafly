"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  initCampaignAttribution,
  trackStorefrontEvent,
} from "@/lib/campaign-attribution";

export function TrackStorefrontPage({ shopId }: { shopId: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const queryString = searchParams.toString();
    initCampaignAttribution(shopId, pathname, queryString);
    trackStorefrontEvent(shopId, "page_view", {
      path: pathname,
      query: queryString || null,
    });
  }, [pathname, searchParams, shopId]);

  return null;
}

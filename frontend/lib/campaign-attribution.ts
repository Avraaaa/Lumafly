"use client";

import { trackEvent } from "@/lib/api/client";

const SESSION_KEY = "multimart-session-id-v1";
const ATTRIBUTION_KEY = "multimart-campaign-attribution-v1";
const CLICK_KEY_PREFIX = "multimart-campaign-clicked-v1:";

type CampaignAttribution = {
  sessionId: string;
  campaignId: string | null;
};

function isBrowser() {
  return typeof window !== "undefined";
}

function isUuid(value: string | null) {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}

export function getStorefrontSessionId() {
  if (!isBrowser()) return "";
  const existing = window.localStorage.getItem(SESSION_KEY);
  if (existing) return existing;
  const next = crypto.randomUUID();
  window.localStorage.setItem(SESSION_KEY, next);
  return next;
}

export function getCampaignAttribution(): CampaignAttribution {
  const sessionId = getStorefrontSessionId();
  if (!isBrowser()) return { sessionId, campaignId: null };
  const raw = window.sessionStorage.getItem(ATTRIBUTION_KEY);
  if (!raw) return { sessionId, campaignId: null };
  try {
    const parsed = JSON.parse(raw) as { campaignId?: unknown };
    const campaignId = typeof parsed.campaignId === "string" ? parsed.campaignId : null;
    return { sessionId, campaignId: isUuid(campaignId) ? campaignId : null };
  } catch {
    return { sessionId, campaignId: null };
  }
}

export function initCampaignAttribution(shopId: string, path: string, queryString: string) {
  if (!isBrowser()) return;
  const params = new URLSearchParams(queryString);
  const campaignId = params.get("cc_campaign") || params.get("campaign_id");
  if (!isUuid(campaignId)) return;

  const sessionId = getStorefrontSessionId();
  window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify({ campaignId }));
  const clickKey = `${CLICK_KEY_PREFIX}${campaignId}`;
  if (!window.sessionStorage.getItem(clickKey)) {
    window.sessionStorage.setItem(clickKey, "1");
    trackEvent({
      shop_id: shopId,
      event_type: "campaign_click",
      session_id: sessionId,
      metadata: {
        campaign_id: campaignId,
        path,
        source: params.get("utm_source") || null,
      },
    });
  }
  trackEvent({
    shop_id: shopId,
    event_type: "campaign_view",
    session_id: sessionId,
    metadata: {
      campaign_id: campaignId,
      path,
    },
  });
}

export function trackStorefrontEvent(
  shopId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
  productId?: string,
) {
  const { sessionId, campaignId } = getCampaignAttribution();
  trackEvent({
    shop_id: shopId,
    event_type: eventType,
    product_id: productId,
    session_id: sessionId || undefined,
    metadata: {
      ...metadata,
      ...(campaignId ? { campaign_id: campaignId } : {}),
    },
  });
}

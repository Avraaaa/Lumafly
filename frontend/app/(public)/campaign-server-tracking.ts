const CAMPAIGN_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getApiBaseUrl() {
  const raw =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.replace(/\/api\/?$/, "").replace(/\/$/, "");
}

export function getCampaignId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && CAMPAIGN_ID_PATTERN.test(raw) ? raw : null;
}

export function campaignHref(path: string, campaignId?: string | null) {
  if (!campaignId) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}cc_campaign=${encodeURIComponent(campaignId)}`;
}

export async function trackServerEvent({
  eventType,
  productId,
  metadata,
}: {
  eventType: string;
  productId?: string;
  metadata?: Record<string, unknown>;
}) {
  const shopId = process.env.NEXT_PUBLIC_SHOP_ID;
  if (!shopId) return;
  try {
    await fetch(`${getApiBaseUrl()}/api/analytics/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        shop_id: shopId,
        event_type: eventType,
        ...(productId ? { product_id: productId } : {}),
        metadata: { source: "storefront_server", ...metadata },
      }),
    });
  } catch {
    // Analytics must never block the storefront render.
  }
}

export async function trackCampaignServerEvent({
  campaignId,
  eventType,
  path,
  productId,
  metadata,
}: {
  campaignId: string | null;
  eventType: "campaign_click" | "campaign_view" | "page_view" | "product_view";
  path: string;
  productId?: string;
  metadata?: Record<string, unknown>;
}) {
  const shopId = process.env.NEXT_PUBLIC_SHOP_ID;
  if (!shopId || !campaignId) return;

  try {
    await fetch(`${getApiBaseUrl()}/api/analytics/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        shop_id: shopId,
        event_type: eventType,
        product_id: productId,
        session_id: `campaign:${campaignId}`,
        metadata: {
          campaign_id: campaignId,
          path,
          source: "storefront_server",
          ...metadata,
        },
      }),
    });
  } catch {
    // Analytics should never block the storefront render.
  }
}

import { fetchWithAuth } from "@/lib/api/client";
import type {
  Campaign,
  CampaignCopyResponse,
  CampaignLink,
  CampaignListResponse,
  MarketingSummary,
} from "@/lib/types";

export async function getMarketingSummary() {
  return fetchWithAuth<MarketingSummary>("/marketing/summary");
}

export async function listCampaigns(params?: {
  status?: string;
  limit?: number;
  offset?: number;
}) {
  const q = new URLSearchParams();
  if (params?.status) q.set("status", params.status);
  if (params?.limit !== undefined) q.set("limit", params.limit.toString());
  if (params?.offset !== undefined) q.set("offset", params.offset.toString());
  const qs = q.toString();
  return fetchWithAuth<CampaignListResponse>(`/marketing/campaigns${qs ? `?${qs}` : ""}`);
}

export async function getCampaign(id: string) {
  return fetchWithAuth<Campaign>(`/marketing/campaigns/${id}`);
}

export async function createCampaign(data: {
  name: string;
  type: string;
  config?: Record<string, unknown>;
  starts_at?: string | null;
  ends_at?: string | null;
  budget?: number | null;
}) {
  return fetchWithAuth<Campaign>("/marketing/campaigns", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCampaign(
  id: string,
  data: Partial<{
    name: string;
    type: string;
    config: Record<string, unknown>;
    starts_at: string | null;
    ends_at: string | null;
    budget: number | null;
    results: Record<string, unknown>;
  }>,
) {
  return fetchWithAuth<Campaign>(`/marketing/campaigns/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function updateCampaignStatus(id: string, newStatus: string) {
  return fetchWithAuth<Campaign>(`/marketing/campaigns/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: newStatus }),
  });
}

export async function deleteCampaign(id: string) {
  return fetchWithAuth<null>(`/marketing/campaigns/${id}`, { method: "DELETE" });
}

export async function generateSuggestions() {
  return fetchWithAuth<{ created: number; message: string }>("/marketing/suggest", {
    method: "POST",
  });
}

export async function generateCampaignCopy(
  id: string,
  opts?: { product_focus?: string; target_audience?: string },
) {
  return fetchWithAuth<CampaignCopyResponse>(`/marketing/campaigns/${id}/copy`, {
    method: "POST",
    body: JSON.stringify(opts ?? {}),
  });
}

export async function clearSuggestions() {
  return fetchWithAuth<null>("/marketing/suggest", {
    method: "DELETE",
  });
}

export async function getCampaignLink(campaignId: string, baseUrl?: string) {
  const q = baseUrl ? `?base_url=${encodeURIComponent(baseUrl)}` : "";
  return fetchWithAuth<CampaignLink>(`/marketing/campaigns/${campaignId}/link${q}`);
}

import { fetchWithAuth } from "@/lib/api/client";

export interface MatchCandidate {
  product_id: string;
  product_name: string;
  sku: string | null;
  embedding_score: number;
  brand_match: boolean;
  category_match: boolean;
  price_ok: boolean;
  confidence: number;
  tier: "high_confidence" | "needs_review";
}

export interface CompetitorMatch {
  id: string;
  external_url: string;
  external_name: string | null;
  external_seller: string | null;
  brand: string | null;
  category: string | null;
  price: string | null;
  stock_status: string | null;
  image_url: string | null;
  platform_id: number | null;
  product_id: string | null;
  product_name: string | null;
  match_confidence: string | null;
  match_reason: Record<string, unknown> | null;
  matched_by: "auto" | "verified" | "rejected" | "manual" | null;
  is_verified: boolean;
  created_at: string;
}

export interface MatchTierCounts {
  high_confidence: number;
  needs_review: number;
  unmatched: number;
  rejected: number;
}

export interface MatchListResponse {
  items: CompetitorMatch[];
  tier_counts: MatchTierCounts;
}

export interface RunMatchingResponse {
  embedded: number;
  matched: number;
  needs_review: number;
  no_match: number;
}

export type MatchTier = "all" | "high_confidence" | "needs_review" | "unmatched" | "rejected";

export async function runBatchMatching(): Promise<RunMatchingResponse> {
  return fetchWithAuth<RunMatchingResponse>("/matching/run", { method: "POST" });
}

export async function matchOneCompetitor(
  competitorId: string,
): Promise<MatchCandidate | null> {
  return fetchWithAuth<MatchCandidate | null>(`/matching/competitors/${competitorId}/match`, {
    method: "POST",
  });
}

export async function listCompetitorMatches(params?: {
  tier?: MatchTier;
  limit?: number;
  offset?: number;
}): Promise<MatchListResponse> {
  const q = new URLSearchParams();
  if (params?.tier) q.set("tier", params.tier);
  if (params?.limit !== undefined) q.set("limit", String(params.limit));
  if (params?.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return fetchWithAuth<MatchListResponse>(`/matching/competitors${qs ? `?${qs}` : ""}`);
}

export async function verifyMatch(competitorId: string): Promise<CompetitorMatch> {
  return fetchWithAuth<CompetitorMatch>(`/matching/competitors/${competitorId}/verify`, {
    method: "PUT",
  });
}

export async function rejectMatch(competitorId: string): Promise<CompetitorMatch> {
  return fetchWithAuth<CompetitorMatch>(`/matching/competitors/${competitorId}/reject`, {
    method: "PUT",
  });
}

export async function manuallyLink(
  competitorId: string,
  productId: string,
): Promise<CompetitorMatch> {
  return fetchWithAuth<CompetitorMatch>(`/matching/competitors/${competitorId}/link`, {
    method: "PUT",
    body: JSON.stringify({ product_id: productId }),
  });
}

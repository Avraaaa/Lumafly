import { fetchWithAuth } from "@/lib/api/client";

export interface ScrapeJob {
  id: string;
  platform_id: number | null;
  shop_id: string | null;
  status: "pending" | "running" | "completed" | "failed" | "blocked";
  query: string | null;
  category: string | null;
  products_scraped: number;
  errors: Record<string, unknown> | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ScrapeJobListResponse {
  items: ScrapeJob[];
  total: number;
}

export interface CompetitorProduct {
  id: string;
  platform_id: number | null;
  product_id: string | null;
  external_url: string;
  external_name: string | null;
  external_seller: string | null;
  brand: string | null;
  category: string | null;
  price: string | null;
  original_price: string | null;
  discount_percentage: string | null;
  stock_status: string | null;
  rating: string | null;
  review_count: number;
  sold_count: number | null;
  image_url: string | null;
  scraped_at: string | null;
  match_confidence: string | null;
  is_verified: boolean;
  created_at: string;
}

export interface PlatformStatus {
  platform: string;
  cooldown_until: string | null;
  is_blocked: boolean;
}

export async function triggerScrapeJob(body: {
  platform: string;
  query?: string;
  category?: string;
  max_pages?: number;
}): Promise<ScrapeJob> {
  return fetchWithAuth<ScrapeJob>("/scraping/jobs", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function triggerProductScrape(
  productId: string,
  platform: string,
): Promise<ScrapeJob> {
  return fetchWithAuth<ScrapeJob>(`/scraping/jobs/product/${productId}`, {
    method: "POST",
    body: JSON.stringify({ platform }),
  });
}

export async function listScrapeJobs(params?: {
  limit?: number;
  offset?: number;
}): Promise<ScrapeJobListResponse> {
  const q = new URLSearchParams();
  if (params?.limit !== undefined) q.set("limit", String(params.limit));
  if (params?.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return fetchWithAuth<ScrapeJobListResponse>(`/scraping/jobs${qs ? `?${qs}` : ""}`);
}

export async function getScrapeJob(jobId: string): Promise<ScrapeJob> {
  return fetchWithAuth<ScrapeJob>(`/scraping/jobs/${jobId}`);
}

export interface CompetitorListResponse {
  items: CompetitorProduct[];
  total: number;
}

export async function listCompetitorProducts(params?: {
  limit?: number;
  offset?: number;
  platform?: string;
}): Promise<CompetitorListResponse> {
  const q = new URLSearchParams();
  if (params?.limit !== undefined) q.set("limit", String(params.limit));
  if (params?.offset !== undefined) q.set("offset", String(params.offset));
  if (params?.platform) q.set("platform", params.platform);
  const qs = q.toString();
  return fetchWithAuth<CompetitorListResponse>(`/scraping/competitors${qs ? `?${qs}` : ""}`);
}

export async function getScraperStatus(): Promise<PlatformStatus[]> {
  return fetchWithAuth<PlatformStatus[]>("/scraping/status");
}

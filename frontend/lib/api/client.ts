import { createClient } from "@/lib/supabase/client";
import type { Category, CustomerMe, OrderListResponse, Product, ProductImage, ProductListResponse, WhoAmIResponse } from "@/lib/types";

const configuredApiBase =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000/api";
const normalizedApiBase = configuredApiBase.replace(/\/$/, "");
const API_BASE_URL = normalizedApiBase.endsWith("/api")
  ? normalizedApiBase
  : `${normalizedApiBase}/api`;

type BusinessQuestionResponse = {
  answer: string;
  sources?: string[];
  model_used?: string;
};

type ChatStartResponse = {
  conversation_id: string;
  session_id: string;
};

type ChatMessageResponse = {
  ai_message: {
    content: string;
  };
};

type ConversationSummary = {
  id: string;
  session_id: string;
  status: string;
  derived_status: string;
  category: string | null;
  keywords: string[];
  message_count: number;
  last_message_at: string | null;
  created_at: string;
};

type ConversationDetail = ConversationSummary & {
  messages: Array<{
    id: string;
    role: "customer" | "ai" | "admin";
    content: string;
    created_at: string;
  }>;
};

type ConversationIntelligence = {
  period: string;
  volume: { total: number; active: number; resolved: number; escalated: number };
  category_breakdown: Record<string, number>;
  top_keywords: Array<{ keyword: string; count: number }>;
};

export type DashboardActionItem = {
  id: string;
  module: string;
  action_type: string;
  summary: string;        // English fallback
  priority: string;
  created_at: string;
  // Structured details for locale-aware rendering — may be null for old rows
  details: Record<string, unknown> | null;
};

export type DashboardConversationSummary = {
  category: string;
  count: number;
};

export type DashboardSummary = {
  total_products: number;
  escalated_conversations: number;
  pending_approvals: number;
  product_views_7d: number;
  product_views_30d: number;
  searches_7d: number;
  orders_today: number;
  orders_month: number;
  revenue_month: number | null;
  total_customers: number;
  active_campaigns: number;
  pricing_signals: number;
  inventory_alerts: number | null;
  action_items: DashboardActionItem[] | null;
  conversations_summary: DashboardConversationSummary[] | null;
};

type ApprovalItem = {
  id: string;
  module: string;
  action_type: string;
  summary: string;
  details: Record<string, unknown>;
  priority: string;
  status: string;
  decided_at: string | null;
  decision_notes: string | null;
  created_at: string;
};

type NotificationItem = {
  id: string;
  title: string | null;
  body: string | null;
  is_read: boolean;
  created_at: string;
};

export type NotificationEventType =
  | "low_stock"
  | "out_of_stock"
  | "expiry_alert"
  | "campaign_underperforming"
  | "pricing_suggestion_ready"
  | "inventory_suggestion_ready"
  | "approval_pending"
  | "order_paid"
  | "customer_escalation"
  | "daily_business_summary";

export type NotificationChannel = "websocket" | "browser_push" | "email" | "whatsapp_manual";

export type NotificationContact = {
  id: string;
  contact_type: "email" | "phone";
  contact_value: string;
  label: string | null;
  opt_out: boolean;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
};

export type NotificationPreference = {
  id: string;
  event_type: NotificationEventType;
  channel: NotificationChannel;
  enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  locale: string;
  created_at: string;
  updated_at: string;
};

export type NotificationDelivery = {
  id: string;
  event_id: string;
  user_id: string;
  contact_id: string | null;
  channel: NotificationChannel;
  contact_value: string | null;
  provider: string;
  status: "sent" | "skipped" | "failed" | "manual_action_required";
  failure_reason: string | null;
  manual_url: string | null;
  sent_at: string | null;
  created_at: string;
};

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, data: unknown) {
    super((data as { detail?: string })?.detail || "An error occurred");
    this.status = status;
    this.data = data;
  }
}

export async function fetchWithAuth<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");

  if (session?.access_token) {
    headers.set("Authorization", `Bearer ${session.access_token}`);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch {
      errorData = { detail: response.statusText };
    }
    throw new ApiError(response.status, errorData);
  }

  if (response.status === 204) {
    return null as T;
  }

  return (await response.json()) as T;
}

// Categories
export async function listCategories(params?: { search?: string; parent_id?: string; limit?: number; offset?: number }) {
  const searchParams = new URLSearchParams();
  if (params?.search) searchParams.set("search", params.search);
  if (params?.parent_id) searchParams.set("parent_id", params.parent_id);
  if (params?.limit !== undefined) searchParams.set("limit", params.limit.toString());
  if (params?.offset !== undefined) searchParams.set("offset", params.offset.toString());
  
  const query = searchParams.toString();
  return fetchWithAuth<Category[]>(`/products/categories${query ? `?${query}` : ""}`);
}

export async function createCategory(data: Record<string, unknown>) {
  return fetchWithAuth<Category>("/products/categories", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCategory(id: string, data: Record<string, unknown>) {
  return fetchWithAuth<Category>(`/products/categories/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteCategory(id: string) {
  return fetchWithAuth<null>(`/products/categories/${id}`, {
    method: "DELETE",
  });
}

// Products
export async function listProducts(params?: { search?: string; category_id?: string; is_active?: boolean; limit?: number; offset?: number }) {
  const searchParams = new URLSearchParams();
  if (params?.search) searchParams.set("search", params.search);
  if (params?.category_id) searchParams.set("category_id", params.category_id);
  if (params?.is_active !== undefined) searchParams.set("is_active", params.is_active.toString());
  if (params?.limit !== undefined) searchParams.set("limit", params.limit.toString());
  if (params?.offset !== undefined) searchParams.set("offset", params.offset.toString());
  
  const query = searchParams.toString();
  return fetchWithAuth<ProductListResponse>(`/products/${query ? `?${query}` : ""}`);
}

export async function getProduct(id: string) {
  return fetchWithAuth<Product>(`/products/${id}`);
}

export async function createProduct(data: Record<string, unknown>) {
  return fetchWithAuth<Product>("/products/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateProduct(id: string, data: Record<string, unknown>) {
  return fetchWithAuth<Product>(`/products/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function archiveProduct(id: string) {
  return fetchWithAuth<null>(`/products/${id}`, {
    method: "DELETE",
  });
}

// Product Images
export async function uploadImageToStorage(file: File, productId: string, shopId: string) {
  const supabase = createClient();
  const fileExt = file.name.split('.').pop() || 'png';
  const uuid = crypto.randomUUID();
  const filePath = `${shopId}/${productId}/${uuid}.${fileExt}`;
  
  const { data, error } = await supabase.storage
    .from("product-images")
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    throw new Error(error.message);
  }
  return data.path;
}

export async function deleteImageFromStorage(path: string) {
  const supabase = createClient();
  const { error } = await supabase.storage.from("product-images").remove([path]);
  if (error) {
    throw new Error(error.message);
  }
}

export function getImageUrl(path: string) {
  const supabase = createClient();
  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

export async function listProductImages(productId: string) {
  return fetchWithAuth<ProductImage[]>(`/products/${productId}/images`);
}

export async function addProductImage(productId: string, data: { storage_path: string; alt_text?: string; is_primary?: boolean }) {
  return fetchWithAuth<ProductImage>(`/products/${productId}/images`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateProductImage(productId: string, imageId: string, data: { alt_text?: string; sort_order?: number; is_primary?: boolean }) {
  return fetchWithAuth<ProductImage>(`/products/${productId}/images/${imageId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteProductImage(productId: string, imageId: string) {
  return fetchWithAuth<null>(`/products/${productId}/images/${imageId}`, {
    method: "DELETE",
  });
}

// AI — business assistant (requires auth)
export async function askBusinessQuestion(
  question: string,
  shopId?: string,
  history?: Array<{ role: string; content: string }>,
) {
  return fetchWithAuth<BusinessQuestionResponse>("/ai/ask", {
    method: "POST",
    body: JSON.stringify({ question, shop_id: shopId ?? null, history: history ?? [] }),
  });
}

export async function triggerEmbedding() {
  return fetchWithAuth<{ status: string; shop_id: string }>("/ai/embed-products", { method: "POST" });
}

export async function triggerKnowledgeEmbedding() {
  return fetchWithAuth<{ status: string; shop_id: string }>("/ai/embed-knowledge", { method: "POST" });
}

// Chat — customer chatbot (no auth required)
export async function fetchPublic<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers });
  if (!response.ok) {
    let errorData;
    try { errorData = await response.json(); } catch { errorData = { detail: response.statusText }; }
    throw new ApiError(response.status, errorData);
  }
  if (response.status === 204) return null as T;
  return (await response.json()) as T;
}

export async function startChatSession(shopId: string, sessionId?: string) {
  return fetchPublic<ChatStartResponse>("/chat/start", {
    method: "POST",
    body: JSON.stringify({ shop_id: shopId, session_id: sessionId ?? null }),
  });
}

export interface ChatMessageContext {
  current_url?: string;
  page_type?: string;
  product_id?: string;
  context_sku?: string;
  category_id?: string;
  referrer?: string;
  device_type?: string;
}

export async function sendChatMessage(
  conversationId: string,
  content: string,
  language: string = "en",
  context?: ChatMessageContext,
) {
  return fetchPublic<ChatMessageResponse>(`/chat/${conversationId}/message`, {
    method: "POST",
    body: JSON.stringify({ content, language, context: context ?? undefined }),
  });
}

export async function getChatHistory(conversationId: string) {
  return fetchPublic<{ messages: Array<Record<string, unknown>> }>(`/chat/${conversationId}/history`);
}

export async function escalateConversation(conversationId: string, sessionId: string) {
  return fetchPublic<Record<string, unknown>>(`/chat/${conversationId}/escalate?session_id=${encodeURIComponent(sessionId)}`, { method: "POST" });
}

// Chat — admin viewer (requires auth)
export async function listAdminConversations() {
  return fetchWithAuth<{ items: ConversationSummary[] }>("/chat/admin/conversations");
}

export async function getAdminConversation(conversationId: string) {
  return fetchWithAuth<ConversationDetail>(`/chat/admin/conversations/${conversationId}`);
}

export async function adminReply(conversationId: string, content: string) {
  return fetchWithAuth<Record<string, unknown>>(`/chat/admin/${conversationId}/reply`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export async function resolveConversation(conversationId: string) {
  return fetchWithAuth<Record<string, unknown>>(`/chat/admin/${conversationId}/resolve`, { method: "POST" });
}

export async function getConversationIntelligence() {
  return fetchWithAuth<ConversationIntelligence>("/chat/admin/intelligence");
}

// Analytics
export async function trackEvent(payload: {
  shop_id: string;
  event_type: string;
  product_id?: string;
  session_id?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await fetchPublic("/analytics/event", { method: "POST", body: JSON.stringify(payload) });
  } catch {
    // silently swallow — analytics must never break the user experience
  }
}

export async function getDashboardSummary() {
  return fetchWithAuth<DashboardSummary>("/analytics/dashboard");
}

export type ProductPerformance = {
  product_id: string;
  views_30d: number;
};

export async function getProductPerformance(limit = 50) {
  return fetchWithAuth<{ items: ProductPerformance[] }>(`/analytics/products?limit=${limit}`);
}

// Approvals
export async function listApprovals(statusFilter?: string) {
  const q = statusFilter ? `?status=${statusFilter}` : "";
  return fetchWithAuth<{ items: ApprovalItem[] }>(`/approvals/${q}`);
}

export async function createApproval(data: {
  module: string;
  action_type: string;
  summary: string;
  details: Record<string, unknown>;
  priority?: string;
}) {
  return fetchWithAuth<Record<string, unknown>>("/approvals/", { method: "POST", body: JSON.stringify(data) });
}

export async function approveItem(approvalId: string, notes?: string) {
  return fetchWithAuth<Record<string, unknown>>(`/approvals/${approvalId}/approve`, {
    method: "POST",
    body: JSON.stringify({ notes: notes ?? null }),
  });
}

export async function rejectItem(approvalId: string, notes?: string) {
  return fetchWithAuth<Record<string, unknown>>(`/approvals/${approvalId}/reject`, {
    method: "POST",
    body: JSON.stringify({ notes: notes ?? null }),
  });
}

// Notifications
export async function listNotifications(unreadOnly = false) {
  return fetchWithAuth<{ items: NotificationItem[]; unread_count: number }>(`/notifications/?unread_only=${unreadOnly}`);
}

export async function markNotificationRead(notificationId: string) {
  return fetchWithAuth<Record<string, unknown>>(`/notifications/${notificationId}/read`, { method: "PUT" });
}

export async function markAllRead() {
  return fetchWithAuth<Record<string, unknown>>("/notifications/read-all", { method: "PUT" });
}

export function getWsUrl(token: string) {
  const base = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api")
    .replace(/^http/, "ws");
  return `${base}/notifications/ws?token=${encodeURIComponent(token)}`;
}

export async function getVapidPublicKey() {
  return fetchWithAuth<{ public_key: string | null }>("/notifications/vapid-public-key");
}

export async function listNotificationContacts() {
  return fetchWithAuth<{ items: NotificationContact[] }>("/notifications/contacts");
}

export async function createNotificationContact(data: {
  contact_type: "email" | "phone";
  contact_value: string;
  label?: string | null;
  opt_out?: boolean;
}) {
  return fetchWithAuth<NotificationContact>("/notifications/contacts", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateNotificationContact(contactId: string, data: {
  contact_type: "email" | "phone";
  contact_value: string;
  label?: string | null;
  opt_out?: boolean;
}) {
  return fetchWithAuth<NotificationContact>(`/notifications/contacts/${contactId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteNotificationContact(contactId: string) {
  return fetchWithAuth<void>(`/notifications/contacts/${contactId}`, {
    method: "DELETE",
  });
}

export async function listNotificationPreferences() {
  return fetchWithAuth<{ items: NotificationPreference[] }>("/notifications/preferences");
}

export async function getEmailStatus() {
  return fetchWithAuth<{ configured: boolean; from_email: string | null }>("/notifications/email-status");
}

export async function upsertNotificationPreference(data: {
  event_type: NotificationEventType;
  channel: NotificationChannel;
  enabled: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  locale?: string;
}) {
  return fetchWithAuth<NotificationPreference>("/notifications/preferences", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function listNotificationDeliveries() {
  return fetchWithAuth<{ items: NotificationDelivery[] }>("/notifications/deliveries");
}

export async function subscribeBrowserPush(subscription: PushSubscription) {
  return fetchWithAuth<null>("/notifications/push/subscribe", {
    method: "POST",
    body: JSON.stringify(subscription.toJSON()),
  });
}

export async function unsubscribeBrowserPush(endpoint: string) {
  return fetchWithAuth<null>("/notifications/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint }),
  });
}

export async function sendTestNotification(channels?: NotificationChannel[]) {
  return fetchWithAuth<Record<string, unknown>>("/notifications/test", {
    method: "POST",
    body: JSON.stringify({ event_type: "low_stock", channels: channels ?? null }),
  });
}

export async function sendDailyBusinessSummary() {
  return fetchWithAuth<Record<string, unknown>>("/notifications/daily-summary", { method: "POST" });
}

// Inventory
export interface InventoryStatus {
  total_active: number;
  out_of_stock: number;
  low_stock: number;
  expired: number;
  critical_expiry: number;
  expiring_soon: number;
  watch: number;
  total_units: number;
}

export interface LowStockProduct {
  id: string;
  name: string;
  sku: string | null;
  stock_qty: number;
  sales_count: number;
  price: string;
  cost_price: string | null;
  category: string | null;
  is_out_of_stock: boolean;
  expiry_date: string | null;
  expiry_status: "not_applicable" | "safe" | "watch" | "expiring_soon" | "critical_expiry" | "expired";
}

export interface ExpiringProduct {
  id: string;
  name: string;
  sku: string | null;
  stock_qty: number;
  expiry_date: string;
  days_until_expiry: number;
  expiry_status: "not_applicable" | "safe" | "watch" | "expiring_soon" | "critical_expiry" | "expired";
  price: string;
  sales_count: number;
  category: string | null;
}

export interface InventorySuggestion {
  id: string;
  action_type: string;
  summary: string;
  details: Record<string, unknown>;
  priority: string;
  created_at: string;
}

export async function getInventoryStatus() {
  return fetchWithAuth<InventoryStatus>("/inventory/status");
}

export async function getLowStockProducts(threshold?: number) {
  const q = threshold !== undefined ? `?threshold=${threshold}` : "";
  return fetchWithAuth<{ items: LowStockProduct[]; threshold: number }>(`/inventory/low-stock${q}`);
}

export async function getExpiringProducts(daysAhead?: number) {
  const q = daysAhead !== undefined ? `?days_ahead=${daysAhead}` : "";
  return fetchWithAuth<{ items: ExpiringProduct[]; days_ahead: number }>(`/inventory/expiring${q}`);
}

export async function getInventorySuggestions() {
  return fetchWithAuth<{ items: InventorySuggestion[] }>("/inventory/suggestions");
}

export async function generateInventorySuggestions() {
  return fetchWithAuth<{ created: number; message: string }>("/inventory/generate-suggestions", { method: "POST" });
}

export async function clearInventorySuggestions() {
  return fetchWithAuth<null>("/inventory/suggestions", { method: "DELETE" });
}

export async function adjustStock(productId: string, adjustment: number, reason: string) {
  return fetchWithAuth<{ product_id: string; old_qty: number; new_qty: number }>("/inventory/adjust", {
    method: "POST",
    body: JSON.stringify({ product_id: productId, adjustment, reason }),
  });
}

// Pricing
export type PricingTier =
  | "safe"
  | "overpriced"
  | "critical_overpriced"
  | "underpriced"
  | "critical_underpriced"
  | "low_confidence"
  | "weak_match";
export type PricingAction = "hold_price" | "reduce_price" | "increase_price" | "review_matches";

export interface PricingAnalysisSummary {
  total_products: number;
  tracked_products: number;
  safe: number;
  overpriced: number;
  critical_overpriced: number;
  underpriced: number;
  critical_underpriced: number;
  low_confidence: number;
  avg_market_gap_pct: string | number | null;
  reduce_price_count: number;
  increase_price_count: number;
}

export interface PricingAnalysisItem {
  product_id: string;
  sku: string | null;
  product_name: string;
  category: string | null;
  our_price: string | number;
  cost_price: string | number | null;
  stock_qty: number;
  sales_count: number;
  competitor_count: number;
  valid_competitor_count: number;
  market_min_price: string | number | null;
  market_avg_price: string | number | null;
  market_median_price: string | number | null;
  market_max_price: string | number | null;
  cheapest_competitor: string | null;
  our_vs_market_avg_pct: string | number | null;
  variance_score: string | number | null;
  variance_tier: PricingTier;
  suggested_action: PricingAction;
}

export interface CompetitorPriceItem {
  product_id: string;
  sku: string | null;
  product_name: string;
  category: string | null;
  our_price: string | number;
  platform: string;
  competitor_name: string | null;
  seller_name: string | null;
  competitor_price: string | number;
  competitor_original_price: string | number | null;
  price_gap: string | number;
  price_gap_pct: string | number | null;
  match_confidence: string | number | null;
  in_stock: boolean;
  scraped_at: string;
  source_url: string;
}

export interface PricingSuggestionDetails {
  product_id: string;
  product_name: string;
  sku: string | null;
  current_price: string;
  recommended_price: string | null;
  market_avg_price: string | null;
  market_median_price: string | null;
  market_min_price: string | null;
  market_max_price: string | null;
  variance_score: string;
  variance_tier: string;
  valid_competitor_count: number;
  competitor_count: number;
  should_recommend: boolean;
  diagnosis: string;
  proposed_action: string | null;
  objective: string | null;
  tradeoffs: string[];
  confidence: "high" | "medium" | "low";
  expected_revenue_delta: string | null;
  expected_revenue_delta_pct: string | null;
  expected_gross_profit_delta: string | null;
  expected_gross_profit_delta_pct: string | null;
  expected_units_delta: number | null;
  inventory_verdict: string | null;
  inventory_risk: "expiry_risk" | "overstock" | "low_stock" | null;
  warnings: string[];
  reasoning: string;
}

export interface PricingSuggestion {
  id: string;
  action_type: string;
  summary: string;
  details: PricingSuggestionDetails;
  priority: string;
  created_at: string;
}

export type DemandSource =
  | "actual_30_day_sales"
  | "product_sales_count_estimate"
  | "category_average"
  | "demo_default";

export interface PricingSimulation {
  product_id: string;
  product_name: string;
  current_price: string | number;
  proposed_price: string | number;
  cost_price: string | number | null;
  baseline_units: number;
  simulation_window: string;
  demand_source: DemandSource;
  demand_source_label: string;
  estimated_units: number;
  demand_multiplier: string | number;
  demand_change_pct: string | number;
  current_revenue: string | number;
  projected_revenue: string | number;
  revenue_delta: string | number;
  revenue_delta_pct: string | number;
  current_margin: string | number;
  projected_margin: string | number;
  margin_delta: string | number;
  margin_delta_pct: string | number;
  projected_margin_pct: string | number;
  warnings: string[];
  inventory: PricingInventoryVerdict;
}

export type PricingVerdictCategory =
  | "good_for_profit"
  | "good_for_clearance"
  | "profit_positive_volume_risky"
  | "revenue_positive_margin_risky"
  | "unsafe_low_margin"
  | "bad_for_overstock"
  | "bad_for_overstock_expiry"
  | "neutral_tradeoff";

export interface PricingInventoryVerdict {
  verdict: PricingVerdictCategory;
  verdict_explanation: string;
  stock_qty: number;
  expiry_date: string | null;
  shelf_life_days: number | null;
  days_until_expiry: number | null;
  expiry_risk: boolean;
  is_low_stock: boolean;
  is_high_stock: boolean;
  unit_delta: number;
  unit_change_pct: string | number;
  unsold_increase: number;
  days_to_clear_current: number | null;
  days_to_clear_projected: number | null;
}

export async function loadPricingDemoData() {
  return fetchWithAuth<{
    platforms: number;
    competitor_products: number;
    price_snapshots: number;
    variance_scores: number;
  }>("/pricing/load-demo-data", { method: "POST" });
}

export async function importScrapedJson() {
  return fetchWithAuth<{ status: string; message: string }>(
    "/scraping/import-json",
    { method: "POST" },
  );
}

export async function getPricingAnalysis() {
  return fetchWithAuth<{
    summary: PricingAnalysisSummary;
    items: PricingAnalysisItem[];
  }>("/pricing/analysis");
}

export async function getCompetitorPrices() {
  return fetchWithAuth<{ items: CompetitorPriceItem[] }>("/pricing/competitors");
}

export async function getPricingSuggestions() {
  return fetchWithAuth<{ items: PricingSuggestion[] }>("/pricing/suggestions");
}

export async function generatePricingSuggestions() {
  return fetchWithAuth<{ created: number; message: string }>("/pricing/generate-suggestions", {
    method: "POST",
  });
}

export async function clearPricingSuggestions() {
  return fetchWithAuth<null>("/pricing/suggestions", { method: "DELETE" });
}

export async function simulatePriceChange(productId: string, proposedPrice: number) {
  return fetchWithAuth<PricingSimulation>("/pricing/simulate", {
    method: "POST",
    body: JSON.stringify({ product_id: productId, proposed_price: proposedPrice }),
  });
}

// Customer account
export async function whoAmI(): Promise<WhoAmIResponse> {
  return fetchWithAuth<WhoAmIResponse>("/auth/whoami");
}

export async function getCustomerMe(): Promise<CustomerMe> {
  return fetchWithAuth<CustomerMe>("/auth/customer/me");
}

export async function getMyOrders(params?: { limit?: number; offset?: number }): Promise<OrderListResponse> {
  const q = new URLSearchParams();
  if (params?.limit !== undefined) q.set("limit", String(params.limit));
  if (params?.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return fetchWithAuth<OrderListResponse>(`/orders/my-orders${qs ? `?${qs}` : ""}`);
}

export async function importProducts(file: File) {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const formData = new FormData();
  formData.append("file", file);

  const headers: Record<string, string> = {};
  if (session?.access_token) {
    headers["Authorization"] = `Bearer ${session.access_token}`;
  }

  const response = await fetch(`${API_BASE_URL}/products/import`, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch {
      errorData = { detail: response.statusText };
    }
    throw new ApiError(response.status, errorData);
  }

  return response.json();
}

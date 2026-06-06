export interface Category {
  id: string;
  name: string;
  name_bn?: string | null;
  slug: string;
  parent_id: string | null;
  description?: string | null;
  sort_order?: number;
}

export interface ProductImage {
  id: string;
  storage_path: string;
  alt_text?: string | null;
  is_primary: boolean;
  sort_order?: number;
}

export interface Product {
  id: string;
  name: string;
  name_bn?: string | null;
  slug?: string;
  sku?: string | null;
  description?: string | null;
  description_bn?: string | null;
  brand?: string | null;
  color?: string | null;
  materials?: string | null;
  category_id?: string | null;
  category?: string | null;
  price: number;
  previous_price?: number | null;
  cost_price?: number | null;
  discount_percentage?: number | null;
  stock_qty: number;
  sales_count: number;
  recent_sales_7d: number;
  recent_sales_30d: number;
  review_count: number;
  rating?: number | null;
  weight?: number | null;
  unit?: string | null;
  is_active: boolean;
  shop_id?: string;
  images?: ProductImage[];
  tags?: string[];
  shelf_life_days?: number | null;
  expiry_date?: string | null;
  archived_at?: string | null;
  last_price_changed_at?: string | null;
  last_stock_updated_at?: string | null;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
}

export type MoneyValue = number | string;

export interface CustomerMe {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  address_json: Record<string, unknown> | null;
  segment: string;
  lifetime_value: MoneyValue;
  total_orders: number;
}

export interface WhoAmIResponse {
  type: "admin" | "customer";
  id: string;
  email: string;
  role?: string;
}

export interface OrderItemSummary {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: MoneyValue;
  total: MoneyValue;
}

export interface OrderSummary {
  id: string;
  order_number: string;
  status: string;
  total: MoneyValue;
  currency: string;
  payment_status: string;
  created_at: string;
  items: OrderItemSummary[];
}

export interface OrderListResponse {
  items: OrderSummary[];
  total: number;
  limit: number;
  offset: number;
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned";

export type PaymentStatus = "unpaid" | "paid" | "refunded" | "partial";

export type CustomerSegment =
  | "new"
  | "repeat"
  | "high_value"
  | "at_risk"
  | "churned";

export interface CartItem {
  product_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  image_url?: string | null;
  sku?: string | null;
  stock_qty?: number | null;
}

export interface CartSummary {
  items: CartItem[];
  item_count: number;
  total_quantity: number;
  subtotal: number;
  total: number;
}

export interface CheckoutPayload {
  shop_id: string;
  customer?: {
    email?: string | null;
    name?: string | null;
    phone?: string | null;
  } | null;
  items: Array<{
    product_id: string;
    quantity: number;
  }>;
  shipping_address?: Record<string, unknown> | null;
  notes?: string | null;
  payment_method?: string | null;
  session_id?: string;
  campaign_id?: string;
}

export interface OrderItem {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: MoneyValue;
  cost_price: MoneyValue | null;
  discount_amount: MoneyValue;
  total: MoneyValue;
}

export interface OrderCustomerSummary {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  segment: CustomerSegment;
  lifetime_value: MoneyValue;
  total_orders: number;
}

export interface Order {
  id: string;
  shop_id: string;
  customer_id: string | null;
  customer: OrderCustomerSummary | null;
  order_number: string;
  status: OrderStatus;
  subtotal: MoneyValue;
  discount_amount: MoneyValue;
  tax_amount: MoneyValue;
  shipping_amount: MoneyValue;
  total: MoneyValue;
  currency: string;
  payment_method: string | null;
  payment_status: PaymentStatus;
  shipping_address: Record<string, unknown> | null;
  notes: string | null;
  items: OrderItem[];
  created_at: string;
  updated_at: string | null;
}

export type CheckoutResponse = Order;

export interface AdminOrderListResponse {
  items: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface CampaignLift {
  scope: "specific_products" | "shop_wide";
  baseline_days: number;
  campaign_days_elapsed: number;
  views_before: number;
  views_after: number;
  views_pct_change: number | null;
  orders_before: number;
  orders_after: number;
  orders_pct_change: number | null;
  units_before: number;
  units_after: number;
  revenue_before: number;
  revenue_after: number;
  revenue_pct_change: number | null;
  estimated_incremental_revenue: number;
  note: string;
}

export interface CampaignLiftData {
  lift_30d: CampaignLift | null;
  lift_7d: CampaignLift | null;
}

export interface CampaignFinancials {
  gross_profit: number | null;
  campaign_cost: number | null;
  roas: number | null;
  roi: number | null;
  has_cost_data: boolean;
}

export interface CampaignLink {
  campaign_id: string;
  full_url: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  cc_campaign: string;
}

export interface Campaign {
  id: string;
  shop_id: string;
  name: string;
  type: string;
  status: string;
  config: Record<string, unknown>;
  starts_at: string | null;
  ends_at: string | null;
  budget: string | null;
  results: Record<string, unknown>;
  performance: CampaignPerformance;
  lift: CampaignLiftData | null;
  financials?: CampaignFinancials | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type PerformanceTier = "no_data" | "critical" | "weak" | "healthy";

export interface CampaignPerformance {
  views: number;
  clicks: number;
  add_to_carts: number;
  checkouts: number;
  conversions: number;
  revenue: number;
  ctr: number;
  conversion_rate: number;
  performance_tier?: PerformanceTier;
  corrective_action?: string;
}

export interface CampaignListResponse {
  items: Campaign[];
  total: number;
  limit: number;
  offset: number;
}

export interface MarketingSummary {
  total: number;
  by_status: Record<string, number>;
  active_budget: number;
  performance: CampaignPerformance;
}

export interface CampaignCopyVariant {
  headline: string;
  body: string;
  cta: string;
}

export interface CampaignCopyResponse {
  variants: CampaignCopyVariant[];
}

export interface FinanceSummary {
  revenue: number;
  estimated_cost: number;
  gross_profit: number;
  gross_margin_pct: number;
  total_expenses: number;
  net_profit: number;
  vat_estimate: number;
  order_count: number;
  period_days: number;
}

export interface ProductProfitability {
  product_id: string;
  product_name: string;
  sku: string | null;
  units_sold: number;
  revenue: number;
  estimated_cost: number;
  gross_profit: number;
  gross_margin_pct: number;
  has_cost_data: boolean;
}

export interface MonthlyReportRow {
  month: string;
  revenue: number;
  estimated_cost: number;
  gross_profit: number;
  expenses: number;
  net_profit: number;
  vat_estimate: number;
  order_count: number;
}

export interface TaxEstimate {
  period: string;
  revenue: number;
  vat_rate: number;
  estimated_vat: number;
  disclaimer: string;
}

export interface Expense {
  id: string;
  description: string | null;
  amount: string;
  category: string | null;
  recorded_date: string;
  created_at: string;
}

export interface ExpenseListResponse {
  items: Expense[];
  total: number;
  limit: number;
  offset: number;
}

export interface Customer {
  id: string;
  shop_id: string;
  auth_user_id: string | null;
  email: string | null;
  name: string | null;
  phone: string | null;
  address_json: Record<string, unknown> | null;
  segment: CustomerSegment;
  lifetime_value: MoneyValue;
  total_orders: number;
  first_purchase_at: string | null;
  last_purchase_at: string | null;
  created_at: string;
}

export interface CustomerSegmentSummary {
  segment: CustomerSegment;
  customer_count: number;
  lifetime_value: MoneyValue;
  total_orders: number;
}

export interface AdminCustomerListResponse {
  items: Customer[];
  total: number;
  limit: number;
  offset: number;
}

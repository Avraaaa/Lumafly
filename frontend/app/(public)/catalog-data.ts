export type CatalogImage = {
  id: string;
  storage_path: string;
  alt_text: string | null;
  sort_order: number;
  is_primary: boolean;
};

export type CatalogCategory = {
  id: string;
  name: string;
  name_bn: string | null;
  slug: string;
  parent_id: string | null;
  active_product_count: number;
};

export type CatalogProduct = {
  id: string;
  category_id: string | null;
  category_name: string | null;
  category_name_bn: string | null;
  category_slug: string | null;
  category_parent_id: string | null;
  name: string;
  name_bn: string | null;
  description: string | null;
  description_bn: string | null;
  brand: string | null;
  color: string | null;
  materials: string | null;
  sku: string | null;
  category: string | null;
  price: number;
  previous_price: number | null;
  discount_percentage: number | null;
  stock_qty: number;
  sold_count: number;
  review_count: number;
  rating: number | null;
  expiry_date: string | null;
  unit: string | null;
  tags: string[] | null;
  images: CatalogImage[];
};

export type CatalogResponse = {
  items: CatalogProduct[];
  total: number;
  limit: number;
  offset: number;
};

export type CatalogCategoryResponse = {
  items: CatalogCategory[];
};

export type CatalogQuery = {
  search?: string;
  categoryId?: string;
  limit?: number;
  offset?: number;
};

function getApiBaseUrl() {
  const raw =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.replace(/\/api\/?$/, "").replace(/\/$/, "");
}

function appendShopId(params: URLSearchParams) {
  const shopId = process.env.NEXT_PUBLIC_SHOP_ID;
  if (shopId) {
    params.set("shop_id", shopId);
  }
}

async function fetchCatalog<T>(path: string, params?: URLSearchParams) {
  const query = params?.toString();
  let response: Response;
  try {
    response = await fetch(
      `${getApiBaseUrl()}${path}${query ? `?${query}` : ""}`,
      { cache: "no-store" },
    );
  } catch (error) {
    console.error("Catalog fetch failed", error);
    return null;
  }

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as T;
}

export async function getCatalogProducts(query: CatalogQuery = {}) {
  const params = new URLSearchParams();
  params.set("limit", String(query.limit ?? 24));
  params.set("offset", String(query.offset ?? 0));
  appendShopId(params);

  if (query.search) {
    params.set("search", query.search);
  }
  if (query.categoryId) {
    params.set("category_id", query.categoryId);
  }

  return fetchCatalog<CatalogResponse>("/api/catalog/products", params);
}

export async function getCatalogProduct(id: string) {
  const params = new URLSearchParams();
  appendShopId(params);
  return fetchCatalog<CatalogProduct>(`/api/catalog/products/${id}`, params);
}

export async function getCatalogCategories() {
  const params = new URLSearchParams();
  appendShopId(params);
  return fetchCatalog<CatalogCategoryResponse>("/api/catalog/categories", params);
}

export function getPublicImageUrl(path: string) {
  if (/^https?:\/\//.test(path)) {
    return path;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!supabaseUrl) {
    return null;
  }

  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl}/storage/v1/object/public/product-images/${encodedPath}`;
}

export function formatPrice(value: number, locale?: string) {
  // Bangla locale uses ৳ symbol and Bengali numerals (১,২৩৪৳).
  // English locale falls back to "BDT 1,234".
  const intlLocale = locale === "bn" ? "bn-BD" : "en-BD";
  return new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value);
}

export function firstQueryValue(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export function findCategoryBreadcrumbs(
  categories: CatalogCategory[],
  categoryId: string | null | undefined,
) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const trail: CatalogCategory[] = [];
  let current = categoryId ? byId.get(categoryId) : undefined;

  while (current) {
    trail.unshift(current);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }

  return trail;
}

export function catalogHref(options: {
  search?: string;
  categoryId?: string;
  page?: number;
}) {
  const params = new URLSearchParams();
  if (options.search) {
    params.set("q", options.search);
  }
  if (options.categoryId) {
    params.set("category", options.categoryId);
  }
  if (options.page && options.page > 1) {
    params.set("page", String(options.page));
  }

  const query = params.toString();
  return query ? `/shop?${query}` : "/shop";
}

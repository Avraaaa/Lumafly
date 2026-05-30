import type { Metadata } from "next";
import Link from "next/link";
import {
  catalogHref,
  findCategoryBreadcrumbs,
  firstQueryValue,
  formatPrice,
  getCatalogCategories,
  getCatalogProducts,
  getPublicImageUrl,
} from "./catalog-data";
import { AddToCartButton } from "@/components/shop/AddToCartButton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Catalog",
  description: "Browse the public CloudCamp product catalog.",
};

const PAGE_SIZE = 24;

type CatalogPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function parsePage(value: string | string[] | undefined) {
  const rawValue = firstQueryValue(value);
  const parsed = rawValue ? Number.parseInt(rawValue, 10) : 1;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function HomePage({ searchParams }: CatalogPageProps) {
  const params = await searchParams;
  const search = firstQueryValue(params.q)?.trim() || "";
  const categoryId = firstQueryValue(params.category) || "";
  const page = parsePage(params.page);
  const offset = (page - 1) * PAGE_SIZE;

  const [catalog, categoryResponse] = await Promise.all([
    getCatalogProducts({
      search,
      categoryId: categoryId || undefined,
      limit: PAGE_SIZE,
      offset,
    }),
    getCatalogCategories(),
  ]);
  const products = catalog?.items ?? [];
  const categories = categoryResponse?.items ?? [];
  const selectedCategory = categories.find((category) => category.id === categoryId);
  const breadcrumbs = findCategoryBreadcrumbs(categories, categoryId);
  const totalPages = catalog ? Math.max(1, Math.ceil(catalog.total / PAGE_SIZE)) : 1;
  const hasPreviousPage = page > 1;
  const hasNextPage = catalog ? page < totalPages : false;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 border-b border-border pb-5">
        <nav className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            Catalog
          </Link>
          {breadcrumbs.map((category) => (
            <span key={category.id} className="flex items-center gap-2">
              <span>/</span>
              <Link
                href={catalogHref({ search, categoryId: category.id })}
                className="hover:text-foreground"
              >
                {category.name}
              </Link>
            </span>
          ))}
        </nav>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              Public storefront
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
              {selectedCategory ? selectedCategory.name : "Product Catalog"}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">
            {catalog ? `${catalog.total} active products` : "Catalog unavailable"}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="space-y-5">
          <form action="/" className="space-y-2">
            <label htmlFor="q" className="text-sm font-medium">
              Search products
            </label>
            <div className="flex gap-2 lg:flex-col">
              <input
                id="q"
                name="q"
                type="search"
                defaultValue={search}
                placeholder="Name, SKU, category..."
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              {categoryId ? (
                <input type="hidden" name="category" value={categoryId} />
              ) : null}
              <button
                type="submit"
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
              >
                Search
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <h2 className="text-sm font-medium">Categories</h2>
            <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              <Link
                href={catalogHref({ search })}
                className={
                  !categoryId
                    ? "whitespace-nowrap rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
                    : "whitespace-nowrap rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
                }
              >
                All products
              </Link>
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={catalogHref({ search, categoryId: category.id })}
                  className={
                    category.id === categoryId
                      ? "whitespace-nowrap rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
                      : "whitespace-nowrap rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
                  }
                  style={{ marginLeft: category.parent_id ? "0.75rem" : undefined }}
                >
                  {category.name}
                  {category.active_product_count > 0 ? ` (${category.active_product_count})` : ""}
                </Link>
              ))}
            </div>
          </div>
        </aside>

        <div className="space-y-5">
          {search || selectedCategory ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {search ? <span>Search: {search}</span> : null}
              {selectedCategory ? <span>Category: {selectedCategory.name}</span> : null}
              <Link href="/" className="font-medium text-foreground hover:underline">
                Clear filters
              </Link>
            </div>
          ) : null}

          {!catalog ? (
            <div className="rounded-md border border-border bg-muted/30 p-8 text-center">
              <h2 className="text-lg font-semibold">Catalog could not be loaded</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Start the backend API and configure the storefront shop to render
                products here.
              </p>
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-md border border-border bg-muted/30 p-8 text-center">
              <h2 className="text-lg font-semibold">No products found</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Active products that match the current filters will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => {
                const image = product.images[0];
                const imageUrl = image ? getPublicImageUrl(image.storage_path) : null;
                const inStock = product.stock_qty > 0;

                return (
                  <article
                    key={product.id}
                    className="overflow-hidden rounded-md border border-border bg-card"
                  >
                    <Link href={`/products/${product.id}`} className="block">
                      <div className="aspect-[4/3] bg-muted">
                        {imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imageUrl}
                            alt={image.alt_text || product.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                            No image
                          </div>
                        )}
                      </div>
                    </Link>

                    <div className="space-y-3 p-4">
                      <div className="space-y-1">
                        {product.category_name ? (
                          <p className="text-xs font-medium uppercase text-muted-foreground">
                            {product.category_name}
                          </p>
                        ) : null}
                        <h2 className="line-clamp-2 min-h-12 text-base font-semibold leading-6">
                          <Link href={`/products/${product.id}`} className="hover:underline">
                            {product.name}
                          </Link>
                        </h2>
                      </div>

                      {product.description ? (
                        <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">
                          {product.description}
                        </p>
                      ) : (
                        <p className="min-h-10 text-sm text-muted-foreground">
                          Details coming soon.
                        </p>
                      )}

                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-lg font-semibold">
                            {formatPrice(product.price)}
                          </p>
                          {product.previous_price ? (
                            <p className="text-sm text-muted-foreground line-through">
                              {formatPrice(product.previous_price)}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className={
                            inStock
                              ? "rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"
                              : "rounded-full bg-secondary px-2 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border"
                          }
                        >
                          {inStock ? "In stock" : "Out of stock"}
                        </span>
                      </div>

                      <AddToCartButton
                        item={{
                          product_id: product.id,
                          name: product.name,
                          unit_price: product.price,
                          quantity: 1,
                          image_url: imageUrl,
                          sku: product.sku,
                          stock_qty: product.stock_qty,
                        }}
                        disabled={!inStock}
                        className="w-full"
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {catalog && totalPages > 1 ? (
            <nav className="flex items-center justify-between border-t border-border pt-5 text-sm">
              {hasPreviousPage ? (
                <Link
                  href={catalogHref({ search, categoryId, page: page - 1 })}
                  className="rounded-md border border-border px-3 py-2 hover:bg-muted"
                >
                  Previous
                </Link>
              ) : (
                <span className="rounded-md border border-border px-3 py-2 text-muted-foreground">
                  Previous
                </span>
              )}
              <span className="text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              {hasNextPage ? (
                <Link
                  href={catalogHref({ search, categoryId, page: page + 1 })}
                  className="rounded-md border border-border px-3 py-2 hover:bg-muted"
                >
                  Next
                </Link>
              ) : (
                <span className="rounded-md border border-border px-3 py-2 text-muted-foreground">
                  Next
                </span>
              )}
            </nav>
          ) : null}
        </div>
      </div>
    </section>
  );
}

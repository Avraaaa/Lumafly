import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  catalogHref,
  findCategoryBreadcrumbs,
  formatPrice,
  getCatalogCategories,
  getCatalogProduct,
  getPublicImageUrl,
} from "../../catalog-data";
import { TrackProductView } from "@/components/analytics/TrackProductView";
import { AddToCartButton } from "@/components/shop/AddToCartButton";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export const dynamic = "force-dynamic";

type ProductDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getCatalogProduct(id);

  if (!product) {
    return {
      title: "Product not found",
    };
  }

  return {
    title: product.name,
    description: product.description || `View ${product.name} in the catalog.`,
  };
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { id } = await params;
  const [product, categoryResponse] = await Promise.all([
    getCatalogProduct(id),
    getCatalogCategories(),
  ]);

  if (!product) {
    notFound();
  }

  const categories = categoryResponse?.items ?? [];
  const breadcrumbs = findCategoryBreadcrumbs(categories, product.category_id);
  const primaryImage = product.images[0];
  const primaryImageUrl = primaryImage
    ? getPublicImageUrl(primaryImage.storage_path)
    : null;
  const inStock = product.stock_qty > 0;

  return (
    <article className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {SHOP_ID && <TrackProductView shopId={SHOP_ID} productId={product.id} />}
      <nav className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Catalog
        </Link>
        {breadcrumbs.map((category) => (
          <span key={category.id} className="flex items-center gap-2">
            <span>/</span>
            <Link
              href={catalogHref({ categoryId: category.id })}
              className="hover:text-foreground"
            >
              {category.name}
            </Link>
          </span>
        ))}
        <span>/</span>
        <span className="text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <div className="aspect-[4/3] overflow-hidden rounded-md bg-muted">
            {primaryImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={primaryImageUrl}
                alt={primaryImage?.alt_text || product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                No image
              </div>
            )}
          </div>

          {product.images.length > 1 ? (
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
              {product.images.map((image) => {
                const imageUrl = getPublicImageUrl(image.storage_path);
                return (
                  <div
                    key={image.id}
                    className="aspect-square overflow-hidden rounded-md bg-muted"
                  >
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl}
                        alt={image.alt_text || product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            {product.category_name ? (
              <Link
                href={catalogHref({ categoryId: product.category_id || undefined })}
                className="text-sm font-medium uppercase text-muted-foreground hover:text-foreground"
              >
                {product.category_name}
              </Link>
            ) : null}
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">
              {product.name}
            </h1>
            {product.sku ? (
              <p className="text-sm text-muted-foreground">SKU: {product.sku}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <p className="text-3xl font-semibold">{formatPrice(product.price)}</p>
            {product.previous_price ? (
              <p className="text-lg text-muted-foreground line-through">
                {formatPrice(product.previous_price)}
              </p>
            ) : null}
          </div>

          <div>
            <span
              className={
                inStock
                  ? "inline-flex rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 ring-1 ring-emerald-600/20"
                  : "inline-flex rounded-full bg-secondary px-3 py-1 text-sm font-medium text-muted-foreground ring-1 ring-border"
              }
            >
              {inStock ? `${product.stock_qty} in stock` : "Out of stock"}
            </span>
          </div>

          <AddToCartButton
            item={{
              product_id: product.id,
              name: product.name,
              unit_price: product.price,
              quantity: 1,
              image_url: primaryImageUrl,
              sku: product.sku,
              stock_qty: product.stock_qty,
            }}
            disabled={!inStock}
            size="lg"
            className="w-full sm:w-auto"
          />

          <div className="border-t border-border pt-6">
            <h2 className="text-sm font-medium uppercase text-muted-foreground">
              Description
            </h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-foreground">
              {product.description || "Details coming soon."}
            </p>
          </div>

          {product.tags && product.tags.length > 0 ? (
            <div className="flex flex-wrap gap-2 border-t border-border pt-6">
              {product.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

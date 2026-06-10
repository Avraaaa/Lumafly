import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StoreProductCard } from "@/components/shop/StoreProductCard";
import { StoreProductDetail } from "@/components/shop/StoreProductDetail";
import { TrackProductView } from "@/components/analytics/TrackProductView";
import {
  catalogHref,
  findCategoryBreadcrumbs,
  getCatalogCategories,
  getCatalogProduct,
  getCatalogProducts,
} from "../../catalog-data";
import {
  campaignHref,
  getCampaignId,
  trackCampaignServerEvent,
  trackServerEvent,
} from "../../campaign-server-tracking";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export const dynamic = "force-dynamic";

type ProductDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getCatalogProduct(id);

  if (!product) {
    return { title: "Product not found" };
  }

  return {
    title: product.name,
    description: product.description || `View ${product.name} in the store.`,
  };
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: ProductDetailPageProps) {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  const campaignId =
    getCampaignId(query.cc_campaign) || getCampaignId(query.campaign_id);
  const [product, categoryResponse] = await Promise.all([
    getCatalogProduct(id),
    getCatalogCategories(),
  ]);

  if (!product) notFound();

  await Promise.all([
    trackServerEvent({ eventType: "product_view", productId: product.id }),
    trackCampaignServerEvent({
      campaignId,
      eventType: "product_view",
      path: `/products/${product.id}`,
      productId: product.id,
    }),
  ]);

  const categories = categoryResponse?.items ?? [];
  const breadcrumbs = findCategoryBreadcrumbs(categories, product.category_id);
  const relatedCatalog = product.category_id
    ? await getCatalogProducts({
        categoryId: product.category_id,
        limit: 5,
      })
    : null;
  const related =
    relatedCatalog?.items.filter((item) => item.id !== product.id).slice(0, 4) ??
    [];

  return (
    <article className="mx-auto max-w-container px-6 py-10">
      {SHOP_ID && <TrackProductView shopId={SHOP_ID} productId={product.id} />}

      <nav className="mb-8 flex items-center gap-2 text-xs text-content-muted">
        <Link href="/" className="transition-colors hover:text-primary">
          Home
        </Link>
        <span>/</span>
        <Link
          href={campaignHref("/shop", campaignId)}
          className="transition-colors hover:text-primary"
        >
          Shop
        </Link>
        {breadcrumbs.map((category) => (
          <span key={category.id} className="flex items-center gap-2">
            <span>/</span>
            <Link
              href={campaignHref(catalogHref({ categoryId: category.id }), campaignId)}
              className="capitalize transition-colors hover:text-primary"
            >
              {category.name}
            </Link>
          </span>
        ))}
        <span>/</span>
        <span className="max-w-[200px] truncate font-medium text-content">
          {product.name}
        </span>
      </nav>

      <StoreProductDetail product={product} campaignId={campaignId} />

      {related.length > 0 && (
        <section className="mt-20">
          <div className="mb-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Curated For You
            </p>
            <h2 className="font-heading mt-1 text-2xl font-bold text-content">
              You Might Also Like
            </h2>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-5 md:grid-cols-4">
            {related.map((item) => (
              <StoreProductCard
                key={item.id}
                product={item}
                campaignId={campaignId}
              />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

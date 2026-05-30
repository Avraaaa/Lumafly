import type { Metadata } from "next";
import { StoreHome } from "@/components/shop/StoreHomeSections";
import { getCatalogCategories, getCatalogProducts } from "./catalog-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MultiMart Store",
  description: "Premium MultiMart public storefront.",
};

export default async function HomePage() {
  const [catalog, categoryResponse] = await Promise.all([
    getCatalogProducts({ limit: 5, offset: 0 }),
    getCatalogCategories(),
  ]);

  return (
    <StoreHome
      products={catalog?.items ?? []}
      categories={categoryResponse?.items ?? []}
    />
  );
}

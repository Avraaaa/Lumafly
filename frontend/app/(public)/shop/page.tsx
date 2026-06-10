import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { StoreShop } from "@/components/shop/StoreShop";
import {
  firstQueryValue,
  getCatalogCategories,
  getCatalogProducts,
} from "../catalog-data";
import {
  getCampaignId,
  trackCampaignServerEvent,
  trackServerEvent,
} from "../campaign-server-tracking";
import { localizedText } from "@/lib/locale-utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shop",
  description: "Shop MultiMart products.",
};

const PAGE_SIZE = 24;

type ShopPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function parsePage(value: string | string[] | undefined) {
  const rawValue = firstQueryValue(value);
  const parsed = rawValue ? Number.parseInt(rawValue, 10) : 1;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const params = await searchParams;
  const search = firstQueryValue(params.q)?.trim() || "";
  const categoryId = firstQueryValue(params.category) || "";
  const campaignId =
    getCampaignId(params.cc_campaign) || getCampaignId(params.campaign_id);
  const page = parsePage(params.page);
  const offset = (page - 1) * PAGE_SIZE;

  const [locale, t] = await Promise.all([
    getLocale(),
    getTranslations("shop"),
  ]);

  if (search) {
    void trackServerEvent({ eventType: "search", metadata: { query: search } });
  }

  if (campaignId) {
    await Promise.all([
      trackCampaignServerEvent({
        campaignId,
        eventType: "campaign_click",
        path: "/shop",
      }),
      trackCampaignServerEvent({
        campaignId,
        eventType: "campaign_view",
        path: "/shop",
      }),
    ]);
  }

  const [catalog, categoryResponse] = await Promise.all([
    getCatalogProducts({
      search,
      categoryId: categoryId || undefined,
      limit: PAGE_SIZE,
      offset,
    }),
    getCatalogCategories(),
  ]);

  const categories = categoryResponse?.items ?? [];
  const selectedCategory = categories.find((category) => category.id === categoryId);
  let heading = t("allProducts");
  if (search) {
    heading = t("searchResultsFor", { query: search });
  } else if (selectedCategory) {
    heading =
      localizedText(selectedCategory.name, selectedCategory.name_bn, locale) ??
      selectedCategory.name;
  }

  return (
    <StoreShop
      products={catalog?.items ?? []}
      categories={categories}
      total={catalog?.total ?? 0}
      page={page}
      heading={heading}
      campaignId={campaignId}
    />
  );
}

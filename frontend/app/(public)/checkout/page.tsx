import type { Metadata } from "next";
import { CheckoutPageClient } from "@/components/shop/CheckoutPageClient";
import { getCampaignId } from "../campaign-server-tracking";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Complete your MultiMart order.",
};

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

type CheckoutPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const params = await searchParams;
  const campaignId =
    getCampaignId(params.cc_campaign) || getCampaignId(params.campaign_id);

  return <CheckoutPageClient shopId={SHOP_ID} campaignId={campaignId} />;
}

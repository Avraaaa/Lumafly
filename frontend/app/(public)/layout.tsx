import { Suspense } from "react";
import { getLocale } from "next-intl/server";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { TrackStorefrontPage } from "@/components/analytics/TrackStorefrontPage";
import { StoreFooter } from "@/components/shop/StoreFooter";
import { StoreNavbar } from "@/components/shop/StoreNavbar";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();

  return (
    <div className="storefront flex min-h-full flex-col bg-surface text-content">
      {SHOP_ID && (
        <Suspense fallback={null}>
          <TrackStorefrontPage shopId={SHOP_ID} />
        </Suspense>
      )}
      <StoreNavbar />
      <main className="flex-1">{children}</main>

      {SHOP_ID && (
        <Suspense fallback={null}>
          <ChatWidget shopId={SHOP_ID} locale={locale} />
        </Suspense>
      )}

      <StoreFooter />
    </div>
  );
}

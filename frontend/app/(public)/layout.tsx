import { ChatWidget } from "@/components/chat/ChatWidget";
import { CartProvider } from "@/components/shop/CartProvider";
import { StoreFooter } from "@/components/shop/StoreFooter";
import { StoreNavbar } from "@/components/shop/StoreNavbar";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CartProvider>
      <div className="storefront flex min-h-full flex-col bg-surface text-content">
        <StoreNavbar />
        <main className="flex-1">{children}</main>

        {SHOP_ID && <ChatWidget shopId={SHOP_ID} />}

        <StoreFooter />
      </div>
    </CartProvider>
  );
}

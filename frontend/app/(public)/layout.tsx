import Link from "next/link";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { CartNavLink } from "@/components/shop/CartNavLink";
import { CartProvider } from "@/components/shop/CartProvider";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CartProvider>
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link href="/" className="flex items-center gap-2 font-semibold text-foreground">
              <span className="text-xl font-bold tracking-tight text-primary">CloudCamp</span>
              <span className="hidden text-sm text-muted-foreground sm:inline">
                Market Intelligence
              </span>
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <Link
                href="/"
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                Catalog
              </Link>
              <CartNavLink />
              <Link
                href="/register"
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                Register
              </Link>
              <Link
                href="/login"
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                Sign in
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        {SHOP_ID && <ChatWidget shopId={SHOP_ID} />}

        <footer className="mt-auto border-t border-border">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
            <span>(c) 2026 CloudCamp. Built for Bangladeshi SMEs.</span>
            <span>Powered by Supabase + Gemini AI</span>
          </div>
        </footer>
      </div>
    </CartProvider>
  );
}

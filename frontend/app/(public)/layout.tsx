import Link from "next/link";
import { ChatWidget } from "@/components/chat/ChatWidget";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-full">
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold text-foreground">
            <span className="text-primary text-xl font-bold tracking-tight">CloudCamp</span>
            <span className="text-muted-foreground text-sm hidden sm:inline">Market Intelligence</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link
              href="/"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Catalog
            </Link>
            <Link
              href="/register"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Register
            </Link>
            <Link
              href="/login"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {SHOP_ID && <ChatWidget shopId={SHOP_ID} />}

      <footer className="border-t border-border mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row justify-between items-center gap-2 text-sm text-muted-foreground">
          <span>© 2026 CloudCamp. Built for Bangladeshi SMEs.</span>
          <span>Powered by Supabase + Gemini AI</span>
        </div>
      </footer>
    </div>
  );
}

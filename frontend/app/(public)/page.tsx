import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "CloudCamp — SME Intelligence Platform",
  description:
    "AI-powered market intelligence, competitor price tracking, and inventory management for Bangladeshi SMEs.",
};

const features = [
  {
    icon: "📊",
    title: "Competitor Price Tracking",
    description:
      "Automated scraping of Daraz, Pickaboo, and Chaldal keeps you ahead of market shifts every 6 hours.",
  },
  {
    icon: "🤖",
    title: "AI-Powered Suggestions",
    description:
      "Gemini-powered RAG engine generates pricing, inventory, and marketing suggestions tailored to your shop.",
  },
  {
    icon: "📦",
    title: "Inventory Intelligence",
    description:
      "Low-stock, overstock, and expiry alerts with AI reorder recommendations surfaced through an approval queue.",
  },
  {
    icon: "📈",
    title: "Business Analytics",
    description:
      "Real-time dashboard tracking product views, conversion, revenue, and P&L — built for SME scale.",
  },
];

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground mb-4">
          AI Market Intelligence for{" "}
          <span className="text-primary">Bangladeshi SMEs</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
          Track competitors, get AI pricing advice, and manage your inventory —
          all from one dashboard built for the local market.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/login"
            className={cn(buttonVariants({ size: "lg" }))}
          >
            Get Started
          </Link>
          <Link
            href="#features"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            Learn More
          </Link>
        </div>
      </section>

      {/* Features */}
      <section
        id="features"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <h2 className="text-2xl font-semibold text-center mb-10">
          Everything your shop needs
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {features.map((f) => (
            <div
              key={f.title}
              className="rounded-lg border border-border bg-card p-6 flex flex-col gap-3"
            >
              <span className="text-3xl">{f.icon}</span>
              <h3 className="font-semibold text-card-foreground">{f.title}</h3>
              <p className="text-sm text-muted-foreground">{f.description}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

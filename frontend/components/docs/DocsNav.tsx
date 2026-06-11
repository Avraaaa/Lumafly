"use client";

import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "problem", label: "Problem" },
  { id: "solution", label: "Solution" },
  { id: "why-now", label: "Why Now" },
  { id: "market", label: "Market" },
  { id: "product", label: "Product" },
  { id: "traction", label: "Traction" },
  { id: "team", label: "Team" },
  { id: "tech", label: "Tech" },
  { id: "roadmap", label: "Roadmap" },
];

export function DocsNav() {
  const [active, setActive] = useState("problem");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(entry.target.id);
          }
        }
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );

    SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <nav className="sticky top-0 z-40 border-b border-[#E5DDD0] bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-5xl px-6">
        <div className="flex items-center gap-1 overflow-x-auto py-0 scrollbar-none">
          {SECTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollTo(id)}
              className={cn(
                "shrink-0 border-b-2 px-4 py-4 text-sm font-semibold transition-colors",
                active === id
                  ? "border-[#172033] text-[#172033]"
                  : "border-transparent text-[#9A9080] hover:text-[#524A3E]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}

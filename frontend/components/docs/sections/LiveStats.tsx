"use client";

import { useEffect, useState } from "react";

type Stats = {
  products: number | null;
  customers: number | null;
  orders: number | null;
};

export function LiveStats() {
  const [stats, setStats] = useState<Stats>({ products: null, customers: null, orders: null });

  useEffect(() => {
    const base = process.env.NEXT_PUBLIC_API_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000/api";
    const apiBase = base.endsWith("/api") ? base : `${base}/api`;

    async function fetchStat(path: string) {
      try {
        const res = await fetch(`${apiBase}${path}`, { cache: "no-store" });
        if (!res.ok) return null;
        const data = await res.json();
        return data?.total ?? data?.count ?? null;
      } catch {
        return null;
      }
    }

    Promise.all([
      fetchStat("/products?limit=1"),
      fetchStat("/customers?limit=1"),
      fetchStat("/orders?limit=1"),
    ]).then(([products, customers, orders]) => {
      setStats({ products, customers, orders });
    });
  }, []);

  const items = [
    { label: "Products catalogued", value: stats.products },
    { label: "Customer accounts", value: stats.customers },
    { label: "Orders processed", value: stats.orders },
  ];

  return (
    <div className="my-8 rounded-xl border border-[#EDE7DE] bg-[#FAF7F2] p-6">
      <p className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-[#9A9080]">Live Platform Data</p>
      <div className="grid grid-cols-3 gap-4">
        {items.map(({ label, value }) => (
          <div key={label} className="text-center">
            <div className="text-2xl font-bold text-[#172033]">
              {value !== null ? value.toLocaleString() : "—"}
            </div>
            <div className="mt-1 text-xs text-[#9A9080]">{label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

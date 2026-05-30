"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Archive } from "lucide-react";
import { getProduct, archiveProduct, getImageUrl, listCategories } from "@/lib/api/client";
import { Category, Product } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "sonner";

function getRouteId(id: string | string[] | undefined): string | undefined {
  return Array.isArray(id) ? id[0] : id;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export default function ProductDetailPage() {
  const params = useParams();
  const productId = getRouteId(params.id);
  const router = useRouter();
  const [product, setProduct] = useState<Product | null>(null);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (!productId) return;
    Promise.all([
      getProduct(productId),
      listCategories({ limit: 100 }),
    ])
      .then(([prod, cats]) => {
        setProduct(prod);
        if (prod.category_id) {
          const match = (cats as Category[]).find((c) => c.id === prod.category_id);
          setCategoryName(match?.name ?? null);
        }
      })
      .catch(() => toast.error("Failed to load product"))
      .finally(() => setLoading(false));
  }, [productId]);


  async function handleArchive() {
    if (!product) return;
    if (!confirm(`Archive "${product.name}"? It will no longer be visible to customers.`)) return;
    setArchiving(true);
    try {
      await archiveProduct(product.id);
      toast.success("Product archived");
      router.push("/admin/products");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to archive product");
      setArchiving(false);
    }
  }

  if (loading) return <div className="py-12 text-center text-muted-foreground">Loading...</div>;
  if (!product) return <div className="py-12 text-center text-muted-foreground">Product not found.</div>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Products
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{product.name}</h1>
          <div>
            {product.is_active ? (
              <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-green-50 text-green-700 ring-green-600/20">Active</span>
            ) : (
              <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-600 ring-gray-500/10">Archived</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link href={`/admin/products/${product.id}/edit`} className={buttonVariants({ variant: "outline" })}>
            <Pencil className="mr-2 h-4 w-4" /> Edit
          </Link>
          {product.is_active && (
            <Button variant="outline" onClick={handleArchive} disabled={archiving}>
              <Archive className="mr-2 h-4 w-4 text-orange-500" />
              {archiving ? "Archiving..." : "Archive"}
            </Button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 rounded-lg border p-4 sm:grid-cols-3">
        <Field label="SKU" value={product.sku} />
        <Field label="Category" value={categoryName ?? product.category} />
        <Field label="Price" value={`৳ ${product.price}`} />
        <Field label="Previous Price" value={product.previous_price ? `৳ ${product.previous_price}` : null} />
        <Field label="Cost Price" value={product.cost_price ? `৳ ${product.cost_price}` : null} />
        <Field label="Stock Qty" value={product.stock_qty} />
        <Field label="Weight" value={product.weight ? `${product.weight} ${product.unit || ""}`.trim() : null} />
        <Field label="Shelf Life" value={product.shelf_life_days ? `${product.shelf_life_days} days` : null} />
        <Field label="Expiry Date" value={product.expiry_date} />
        {product.tags && product.tags.length > 0 && (
          <div className="col-span-full">
            <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Tags</dt>
            <dd className="mt-1 flex flex-wrap gap-1">
              {product.tags.map((tag: string) => (
                <span key={tag} className="inline-flex items-center rounded-full px-2 py-0.5 text-xs bg-muted">{tag}</span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      {(product.description || product.description_bn) && (
        <div className="space-y-3 rounded-lg border p-4">
          {product.description && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Description</p>
              <p className="text-sm whitespace-pre-wrap">{product.description}</p>
            </div>
          )}
          {product.description_bn && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Description (Bengali)</p>
              <p className="text-sm whitespace-pre-wrap">{product.description_bn}</p>
            </div>
          )}
        </div>
      )}

      {product.images && product.images.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold">Images</h2>
          <div className="grid grid-cols-4 gap-3">
            {product.images.map((img) => (
              <div key={img.id} className="relative border rounded-md overflow-hidden aspect-square bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={getImageUrl(img.storage_path)}
                  alt={img.alt_text || product.name}
                  className="object-cover w-full h-full"
                />
                {img.is_primary && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-[10px] text-white">Primary</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

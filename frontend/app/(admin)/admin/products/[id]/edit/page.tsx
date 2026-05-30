"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProductForm } from "@/components/admin/products/ProductForm";
import { getProduct } from "@/lib/api/client";
import { Product } from "@/lib/types";
import { toast } from "sonner";

function getRouteId(id: string | string[] | undefined): string | undefined {
  return Array.isArray(id) ? id[0] : id;
}

export default function EditProductPage() {
  const params = useParams();
  const productId = getRouteId(params.id);
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (productId) {
      getProduct(productId)
        .then(setProduct)
        .catch(() => toast.error("Failed to load product"))
        .finally(() => setLoading(false));
    }
  }, [productId]);

  if (loading) return <div>Loading...</div>;
  if (!product) return <div>Product not found.</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Edit Product</h1>
        <p className="text-muted-foreground">Make changes to {product.name}.</p>
      </div>
      <ProductForm initialData={product} />
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Plus, Archive, Pencil } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listProducts, archiveProduct } from "@/lib/api/client";
import { Product } from "@/lib/types";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ImportDialog } from "@/components/admin/products/ImportDialog";

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const data = await listProducts({ search });
        setProducts(data.items);
      } catch {
        toast.error("Failed to load products");
      } finally {
        setLoading(false);
      }
    }
    run();
  }, [search, revision]);

  async function handleArchive(id: string) {
    if (!confirm("Are you sure you want to archive this product? It will no longer be visible to customers.")) return;

    try {
      await archiveProduct(id);
      toast.success("Product archived");
      setRevision((v) => v + 1);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to archive product");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Products</h1>
        <div className="flex items-center gap-2">
          <ImportDialog onSuccess={() => setRevision((v) => v + 1)} />
          <Link href="/admin/products/new" className={buttonVariants()}>
            <Plus className="mr-2 h-4 w-4" /> Add Product
          </Link>
        </div>
      </div>

      <div className="flex items-center py-4">
        <Input
          placeholder="Filter products..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">Loading...</TableCell>
              </TableRow>
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">No products found.</TableCell>
              </TableRow>
            ) : (
              products.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="font-medium">
                    <Link href={`/admin/products/${product.id}`} className="hover:underline">
                      {product.name}
                    </Link>
                  </TableCell>
                  <TableCell>{product.sku || "-"}</TableCell>
                  <TableCell>৳ {product.price}</TableCell>
                  <TableCell>{product.stock_qty}</TableCell>
                  <TableCell>
                    {product.is_active ? (
                      <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-green-50 text-green-700 ring-green-600/20">Active</span>
                    ) : (
                      <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-600 ring-gray-500/10">Archived</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link href={`/admin/products/${product.id}/edit`} className={buttonVariants({ variant: "ghost", size: "icon" })}>
                      <Pencil className="h-4 w-4" />
                    </Link>
                    <Button variant="ghost" size="icon" onClick={() => handleArchive(product.id)} disabled={!product.is_active}>
                      <Archive className="h-4 w-4 text-orange-500" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

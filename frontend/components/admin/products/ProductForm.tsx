"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { listCategories, createProduct, updateProduct, uploadImageToStorage, addProductImage, listProductImages, deleteProductImage, deleteImageFromStorage, getImageUrl } from "@/lib/api/client";
import { Category, Product, ProductImage } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

const productSchema = z.object({
  name: z.string().min(1, "Name is required").max(500),
  sku: z.string().max(100).optional().or(z.literal("")),
  description: z.string().optional().or(z.literal("")),
  description_bn: z.string().optional().or(z.literal("")),
  category_id: z.string().uuid("Invalid category").optional().or(z.literal("")),
  price: z.coerce.number().min(0, "Price must be >= 0"),
  previous_price: z.coerce.number().min(0).optional().or(z.literal("")),
  cost_price: z.coerce.number().min(0).optional().or(z.literal("")),
  stock_qty: z.coerce.number().int().min(0, "Stock must be >= 0").default(0),
  weight: z.coerce.number().min(0).optional().or(z.literal("")),
  unit: z.string().max(20).optional().or(z.literal("")),
  shelf_life_days: z.coerce.number().int().min(0).optional().or(z.literal("")),
  expiry_date: z.string().optional().or(z.literal("")),
  is_active: z.boolean().default(true),
});

type ProductFormValues = z.input<typeof productSchema>;

export function ProductForm({ initialData }: { initialData?: Product }) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [images, setImages] = useState<ProductImage[]>(initialData?.images || []);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: initialData?.name || "",
      sku: initialData?.sku || "",
      description: initialData?.description || "",
      description_bn: initialData?.description_bn || "",
      category_id: initialData?.category_id || "",
      price: initialData?.price || 0,
      previous_price: initialData?.previous_price || "",
      cost_price: initialData?.cost_price || "",
      stock_qty: initialData?.stock_qty || 0,
      weight: initialData?.weight || "",
      unit: initialData?.unit || "",
      shelf_life_days: initialData?.shelf_life_days ?? "",
      expiry_date: initialData?.expiry_date || "",
      is_active: initialData?.is_active ?? true,
    },
  });

  const categoryIdValue = useWatch({ control: form.control, name: "category_id" });

  useEffect(() => {
    listCategories().then(setCategories).catch(console.error);
    if (initialData?.id) {
      listProductImages(initialData.id).then(setImages).catch(console.error);
    }
  }, [initialData?.id]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files || e.target.files.length === 0) return;
    if (!initialData) return; // Can only upload if product exists

    const file = e.target.files[0];
    if (!file.type.startsWith("image/")) {
      toast.error("File must be an image");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be < 5MB");
      return;
    }

    setIsUploading(true);
    let storagePath: string | null = null;
    try {
      storagePath = await uploadImageToStorage(file, initialData.id, initialData.shop_id ?? "");
      const newImg = await addProductImage(initialData.id, { storage_path: storagePath });
      setImages(prev => [...prev, newImg]);
      toast.success("Image uploaded");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
      // cleanup orphaned file if metadata failed
      if (storagePath) {
        deleteImageFromStorage(storagePath).catch(console.error);
      }
    } finally {
      setIsUploading(false);
      e.target.value = ""; // reset input
    }
  }

  async function handleDeleteImage(imgId: string, storagePath: string) {
    if (!confirm("Are you sure you want to delete this image?")) return;
    if (!initialData) return;

    try {
      await deleteProductImage(initialData.id, imgId);
      await deleteImageFromStorage(storagePath).catch(console.error); // Best effort cleanup
      setImages(prev => prev.filter(img => img.id !== imgId));
      toast.success("Image deleted");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    }
  }

  async function onSubmit(data: ProductFormValues) {
    setIsLoading(true);
    try {
      const payload = {
        ...data,
        sku: data.sku || undefined,
        category_id: data.category_id || undefined,
        previous_price: data.previous_price === "" ? undefined : data.previous_price,
        cost_price: data.cost_price === "" ? undefined : data.cost_price,
        weight: data.weight === "" ? undefined : data.weight,
        shelf_life_days: data.shelf_life_days === "" ? undefined : data.shelf_life_days,
        expiry_date: data.expiry_date || undefined,
      };

      if (initialData) {
        await updateProduct(initialData.id, payload);
        toast.success("Product updated successfully");
        router.push("/admin/products");
        router.refresh();
      } else {
        const created = await createProduct(payload);
        toast.success("Product created — add images below");
        router.push(`/admin/products/${created.id}/edit`);
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "An error occurred");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 max-w-2xl">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2 col-span-2">
          <Label htmlFor="name">Name *</Label>
          <Input id="name" {...form.register("name")} />
          {form.formState.errors.name && <p className="text-sm text-red-500">{form.formState.errors.name.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="sku">SKU</Label>
          <Input id="sku" {...form.register("sku")} />
          {form.formState.errors.sku && <p className="text-sm text-red-500">{form.formState.errors.sku.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="category_id">Category</Label>
          <Select
            value={categoryIdValue}
            onValueChange={(val) => form.setValue("category_id", val === "none" ? "" : (val || ""))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select a category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="price">Price *</Label>
          <Input id="price" type="number" step="0.01" {...form.register("price")} />
          {form.formState.errors.price && <p className="text-sm text-red-500">{form.formState.errors.price.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="stock_qty">Stock Quantity</Label>
          <Input id="stock_qty" type="number" {...form.register("stock_qty")} />
          {form.formState.errors.stock_qty && <p className="text-sm text-red-500">{form.formState.errors.stock_qty.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="previous_price">Previous Price</Label>
          <Input id="previous_price" type="number" step="0.01" {...form.register("previous_price")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="cost_price">Cost Price</Label>
          <Input id="cost_price" type="number" step="0.01" {...form.register("cost_price")} />
        </div>

        <div className="space-y-2 col-span-2">
          <Label htmlFor="description">Description</Label>
          <Input id="description" {...form.register("description")} />
        </div>

        <div className="space-y-2 col-span-2">
          <Label htmlFor="description_bn">Description (Bengali)</Label>
          <Input id="description_bn" {...form.register("description_bn")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="shelf_life_days">Shelf Life (days)</Label>
          <Input id="shelf_life_days" type="number" {...form.register("shelf_life_days")} />
          {form.formState.errors.shelf_life_days && (
            <p className="text-sm text-red-500">{form.formState.errors.shelf_life_days.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="expiry_date">Expiry Date</Label>
          <Input id="expiry_date" type="date" {...form.register("expiry_date")} />
        </div>
      </div>

      {initialData && (
        <div className="space-y-4 pt-6 border-t">
          <h3 className="text-lg font-medium">Product Images</h3>
          
          <div className="grid grid-cols-4 gap-4">
            {images.map(img => (
              <div key={img.id} className="relative group border rounded-md overflow-hidden aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={getImageUrl(img.storage_path)} alt={img.alt_text || "Product image"} className="object-cover w-full h-full" />
                <button 
                  type="button" 
                  onClick={() => handleDeleteImage(img.id, img.storage_path)}
                  className="absolute top-2 right-2 bg-red-500 text-white px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity text-xs shadow"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4">
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              disabled={isUploading}
              className="max-w-xs text-sm cursor-pointer file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {isUploading && <span className="text-sm text-gray-500">Uploading...</span>}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-4">
        <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={isLoading}>{isLoading ? "Saving..." : "Save Product"}</Button>
      </div>
    </form>
  );
}

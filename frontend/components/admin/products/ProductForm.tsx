"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { listCategories, createProduct, updateProduct, uploadImageToStorage, addProductImage, listProductImages, deleteProductImage, deleteImageFromStorage, getImageUrl } from "@/lib/api/client";
import { Category, Product, ProductImage } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

const productSchema = z.object({
  name: z.string().min(1).max(500),
  sku: z.string().max(100).optional().or(z.literal("")),
  description: z.string().optional().or(z.literal("")),
  description_bn: z.string().optional().or(z.literal("")),
  category_id: z.string().uuid().optional().or(z.literal("")),
  price: z.coerce.number().min(0),
  previous_price: z.coerce.number().min(0).optional().or(z.literal("")),
  cost_price: z.coerce.number().min(0).optional().or(z.literal("")),
  stock_qty: z.coerce.number().int().min(0).default(0),
  weight: z.coerce.number().min(0).optional().or(z.literal("")),
  unit: z.string().max(20).optional().or(z.literal("")),
  shelf_life_days: z.coerce.number().int().min(0).optional().or(z.literal("")),
  expiry_date: z.string().optional().or(z.literal("")),
  is_active: z.boolean().default(true),
});

type ProductFormValues = z.input<typeof productSchema>;

export function ProductForm({ initialData }: { initialData?: Product }) {
  const router = useRouter();
  const t = useTranslations("adminProducts");
  const tCommon = useTranslations("common");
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
      toast.error(t("validationFileMustBeImage"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("validationFileSizeLimit"));
      return;
    }

    setIsUploading(true);
    let storagePath: string | null = null;
    try {
      storagePath = await uploadImageToStorage(file, initialData.id, initialData.shop_id ?? "");
      const newImg = await addProductImage(initialData.id, { storage_path: storagePath });
      setImages(prev => [...prev, newImg]);
      toast.success(t("imageUploaded"));
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t("imageUploadFailed"));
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
    if (!confirm(t("deleteImageConfirm"))) return;
    if (!initialData) return;

    try {
      await deleteProductImage(initialData.id, imgId);
      await deleteImageFromStorage(storagePath).catch(console.error);
      setImages(prev => prev.filter(img => img.id !== imgId));
      toast.success(t("imageDeleted"));
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t("imageDeleteFailed"));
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
        toast.success(t("productUpdated"));
        router.push("/admin/products");
        router.refresh();
      } else {
        const created = await createProduct(payload);
        toast.success(t("productCreated"));
        router.push(`/admin/products/${created.id}/edit`);
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : tCommon("noResults"));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 max-w-2xl">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2 col-span-2">
          <Label htmlFor="name">{t("fieldName")}</Label>
          <Input id="name" {...form.register("name")} />
          {form.formState.errors.name && <p className="text-sm text-red-500">{t("validationNameRequired")}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="sku">{t("fieldSku")}</Label>
          <Input id="sku" {...form.register("sku")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="category_id">{t("fieldCategory")}</Label>
          <Select
            value={categoryIdValue}
            onValueChange={(val) => form.setValue("category_id", val === "none" ? "" : (val || ""))}
          >
            <SelectTrigger>
              <SelectValue placeholder={t("selectCategory")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("noCategory")}</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="price">{t("fieldPrice")}</Label>
          <Input id="price" type="number" step="0.01" {...form.register("price")} />
          {form.formState.errors.price && <p className="text-sm text-red-500">{t("validationPriceMin")}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="stock_qty">{t("fieldStock")}</Label>
          <Input id="stock_qty" type="number" {...form.register("stock_qty")} />
          {form.formState.errors.stock_qty && <p className="text-sm text-red-500">{t("validationStockMin")}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="previous_price">{t("fieldPreviousPrice")}</Label>
          <Input id="previous_price" type="number" step="0.01" {...form.register("previous_price")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="cost_price">{t("fieldCostPrice")}</Label>
          <Input id="cost_price" type="number" step="0.01" {...form.register("cost_price")} />
        </div>

        <div className="space-y-2 col-span-2">
          <Label htmlFor="description">{t("fieldDescription")}</Label>
          <Input id="description" {...form.register("description")} />
        </div>

        <div className="space-y-2 col-span-2">
          <Label htmlFor="description_bn">{t("fieldDescriptionBn")}</Label>
          <Input id="description_bn" {...form.register("description_bn")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="shelf_life_days">{t("fieldShelfLife")}</Label>
          <Input id="shelf_life_days" type="number" {...form.register("shelf_life_days")} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="expiry_date">{t("fieldExpiryDate")}</Label>
          <Input id="expiry_date" type="date" {...form.register("expiry_date")} />
        </div>
      </div>

      {initialData && (
        <div className="space-y-4 pt-6 border-t">
          <h3 className="text-lg font-medium">{t("fieldImages")}</h3>
          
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
                  {tCommon("delete")}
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
            {isUploading && <span className="text-sm text-gray-500">{t("uploading")}</span>}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-4">
        <Button type="button" variant="outline" onClick={() => router.back()}>{tCommon("cancel")}</Button>
        <Button type="submit" disabled={isLoading}>{isLoading ? t("saving") : t("saveProduct")}</Button>
      </div>
    </form>
  );
}

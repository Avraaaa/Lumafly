"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { createCategory, updateCategory, listCategories } from "@/lib/api/client";
import { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

const categorySchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  name_bn: z.string().max(100).optional().or(z.literal("")),
  slug: z.string().min(1, "Slug is required").max(100).regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers, and hyphens only"),
  parent_id: z.string().uuid().optional().or(z.literal("")),
  sort_order: z.coerce.number().int().default(0),
});

type CategoryFormValues = z.input<typeof categorySchema>;

interface CategoryFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: Category | null;
  onSuccess: () => void;
}

export function CategoryForm({ open, onOpenChange, initialData, onSuccess }: CategoryFormProps) {
  const t = useTranslations("categories");
  const tCommon = useTranslations("common");
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: "",
      name_bn: "",
      slug: "",
      parent_id: "",
      sort_order: 0,
    },
  });

  useEffect(() => {
    if (open) {
      listCategories().then(setCategories).catch(console.error);
      if (initialData) {
        form.reset({
          name: initialData.name,
          name_bn: initialData.name_bn || "",
          slug: initialData.slug,
          parent_id: initialData.parent_id || "",
          sort_order: initialData.sort_order || 0,
        });
      } else {
        form.reset({ name: "", name_bn: "", slug: "", parent_id: "", sort_order: 0 });
      }
    }
  }, [open, initialData, form]);

  // Auto-generate slug from name
  const nameValue = useWatch({ control: form.control, name: "name" });
  const parentIdValue = useWatch({ control: form.control, name: "parent_id" });
  useEffect(() => {
    if (!initialData && nameValue) {
      form.setValue("slug", nameValue.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, ""));
    }
  }, [nameValue, initialData, form]);

  async function onSubmit(data: CategoryFormValues) {
    setIsLoading(true);
    try {
      // transform empty strings to undefined
      const payload = {
        ...data,
        name_bn: data.name_bn || undefined,
        parent_id: data.parent_id || undefined,
      };

      if (initialData) {
        await updateCategory(initialData.id, payload);
        toast.success("Category updated successfully");
      } else {
        await createCategory(payload);
        toast.success("Category created successfully");
      }
      onSuccess();
      onOpenChange(false);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "An error occurred");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{initialData ? "Edit Category" : "Create Category"}</DialogTitle>
          <DialogDescription>
            {initialData ? "Make changes to your category here." : "Add a new category to your store."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...form.register("name")} placeholder="Electronics" />
            {form.formState.errors.name && <p className="text-sm text-red-500">{form.formState.errors.name.message}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="slug">Slug</Label>
            <Input id="slug" {...form.register("slug")} placeholder="electronics" />
            {form.formState.errors.slug && <p className="text-sm text-red-500">{form.formState.errors.slug.message}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="parent_id">Parent Category</Label>
            <Select
              value={parentIdValue}
              onValueChange={(val) => form.setValue("parent_id", val === "none" ? "" : (val || ""))}
            >
              <SelectTrigger>
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {categories.filter(c => c.id !== initialData?.id).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="name_bn">{t("nameBn")}</Label>
            <Input id="name_bn" {...form.register("name_bn")} placeholder={t("nameBnPlaceholder")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sort_order">Sort Order</Label>
            <Input id="sort_order" type="number" {...form.register("sort_order")} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? tCommon("saving") : tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

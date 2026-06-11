"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Plus, Trash2, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  nextSort,
  sortItems,
  SortableTableHead,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
import { CategoryForm } from "@/components/admin/categories/CategoryForm";
import { listCategories, deleteCategory } from "@/lib/api/client";
import { Category } from "@/lib/types";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { AdminPageHeader, AdminTableShell, AdminTabs } from "@/components/admin/admin-ui";

type CategorySortKey = "name" | "slug" | "sortOrder";

function getCategorySortValue(category: Category, key: CategorySortKey): SortValue {
  const values: Record<CategorySortKey, SortValue> = {
    name: category.name,
    slug: category.slug,
    sortOrder: category.sort_order ?? 0,
  };
  return values[key];
}

export default function CategoriesPage() {
  const t = useTranslations("adminCategories");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();
  const tCommon = useTranslations("common");

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [revision, setRevision] = useState(0);
  const [sort, setSort] = useState<SortState<CategorySortKey>>({
    key: "sortOrder",
    direction: "asc",
  });

  const sortedCategories = useMemo(
    () => sortItems(categories, sort, getCategorySortValue),
    [categories, sort],
  );

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const data = await listCategories({ search });
        setCategories(data);
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    }
    run();
  }, [search, revision, t]);

  function handleCreate() {
    setSelectedCategory(null);
    setFormOpen(true);
  }

  function handleEdit(category: Category) {
    setSelectedCategory(category);
    setFormOpen(true);
  }

  async function handleDelete(id: string) {
    if (!confirm(t("deleteConfirm"))) return;

    try {
      await deleteCategory(id);
      toast.success(t("deleteSuccess"));
      setRevision((v) => v + 1);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t("deleteFailed"));
    }
  }

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        title="Catalog"
        heroColor="#263238"
        description={t("title")}
      />

      <AdminTabs
        active={
          pathname.startsWith("/admin/categories") ? "categories" :
          pathname.startsWith("/admin/inventory") ? "inventory" : "products"
        }
        onChange={(val) => router.push(`/admin/${val}`)}
        items={[
          { value: "products",   label: tAdmin("nav.products") },
          { value: "categories", label: tAdmin("nav.categories") },
          { value: "inventory",  label: tAdmin("nav.inventory") },
        ]}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{t("title")}</h2>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            placeholder={t("filterPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          <Button onClick={handleCreate}>
            <Plus className="mr-2 h-4 w-4" /> {t("addCategory")}
          </Button>
        </div>
      </div>

      <AdminTableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colName")}
                sortKey="name"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colSlug")}
                sortKey="slug"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colSortOrder")}
                sortKey="sortOrder"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">{tCommon("loading")}</TableCell>
              </TableRow>
            ) : categories.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">{t("noCategories")}</TableCell>
              </TableRow>
            ) : (
              sortedCategories.map((category) => (
                <TableRow key={category.id}>
                  <TableCell className="font-medium text-[#191c1e]">{category.name}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20">
                      {category.slug}
                    </span>
                  </TableCell>
                  <TableCell>{category.sort_order}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(category)}>
                      <Pencil className="h-4 w-4 text-[#e67300]" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(category.id)}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableShell>

      <CategoryForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={selectedCategory}
        onSuccess={() => setRevision((v) => v + 1)}
      />
    </div>
  );
}

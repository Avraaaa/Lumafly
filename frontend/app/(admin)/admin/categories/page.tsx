"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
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
        toast.error("Failed to load categories");
      } finally {
        setLoading(false);
      }
    }
    run();
  }, [search, revision]);

  function handleCreate() {
    setSelectedCategory(null);
    setFormOpen(true);
  }

  function handleEdit(category: Category) {
    setSelectedCategory(category);
    setFormOpen(true);
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this category? If it has products assigned, this will fail.")) return;

    try {
      await deleteCategory(id);
      toast.success("Category deleted");
      setRevision((v) => v + 1);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to delete category");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Categories</h1>
        <Button onClick={handleCreate}>
          <Plus className="mr-2 h-4 w-4" /> Add Category
        </Button>
      </div>

      <div className="flex items-center py-4">
        <Input
          placeholder="Filter categories..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label="Name"
                sortKey="name"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Slug"
                sortKey="slug"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Sort Order"
                sortKey="sortOrder"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">Loading...</TableCell>
              </TableRow>
            ) : categories.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">No categories found.</TableCell>
              </TableRow>
            ) : (
              sortedCategories.map((category) => (
                <TableRow key={category.id}>
                  <TableCell className="font-medium">{category.name}</TableCell>
                  <TableCell>{category.slug}</TableCell>
                  <TableCell>{category.sort_order}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(category)}>
                      <Pencil className="h-4 w-4" />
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
      </div>

      <CategoryForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={selectedCategory}
        onSuccess={() => setRevision((v) => v + 1)}
      />
    </div>
  );
}

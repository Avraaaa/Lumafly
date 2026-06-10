"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDirection = "asc" | "desc";
export type SortState<Key extends string> = {
  key: Key;
  direction: SortDirection;
};
export type SortValue = string | number | boolean | Date | null | undefined;

export function nextSort<Key extends string>(
  current: SortState<Key>,
  key: Key,
): SortState<Key> {
  return {
    key,
    direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
  };
}

function compareValues(a: Exclude<SortValue, null | undefined>, b: Exclude<SortValue, null | undefined>) {
  const left = a instanceof Date ? a.getTime() : a;
  const right = b instanceof Date ? b.getTime() : b;

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }

  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function sortItems<T, Key extends string>(
  items: T[],
  sort: SortState<Key>,
  getValue: (item: T, key: Key) => SortValue,
): T[] {
  const multiplier = sort.direction === "asc" ? 1 : -1;

  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const a = getValue(left.item, sort.key);
      const b = getValue(right.item, sort.key);
      const aEmpty = a === null || a === undefined || a === "";
      const bEmpty = b === null || b === undefined || b === "";

      if (aEmpty && bEmpty) return left.index - right.index;
      if (aEmpty) return 1;
      if (bEmpty) return -1;

      const comparison = compareValues(a, b) * multiplier;
      return comparison === 0 ? left.index - right.index : comparison;
    })
    .map(({ item }) => item);
}

export function SortButton<Key extends string>({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  sortKey: Key;
  sort: SortState<Key>;
  onSort: (key: Key) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  const labelColor = "#172033";
  const iconColor = "#A8683A";

  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        active ? "font-semibold" : "font-medium",
        align === "right" ? "ml-auto justify-end" : "justify-start",
        className,
      )}
      aria-label={`Sort by ${label}`}
    >
      <span style={{ color: labelColor }}>{label}</span>
      <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: iconColor }} />
    </button>
  );
}

export function SortableTableHead<Key extends string>({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  sortKey: Key;
  sort: SortState<Key>;
  onSort: (key: Key) => void;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <TableHead
      className={className}
      aria-sort={
        sort.key === sortKey
          ? sort.direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <SortButton
        label={label}
        sortKey={sortKey}
        sort={sort}
        onSort={onSort}
        align={align}
      />
    </TableHead>
  );
}

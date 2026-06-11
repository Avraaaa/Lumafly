import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  ChartNoAxesCombined,
  ClipboardCheck,
  Coins,
  LayoutGrid,
  Megaphone,
  MessageSquareText,
  Package,
  ReceiptText,
  ShoppingBag,
  Sparkles,
  Tags,
  Users,
} from "lucide-react";
import type { ComponentType } from "react";

export type AdminNavItem = {
  labelKey: string;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  match: string[];
  children?: Array<{
    labelKey: string;
    label: string;
    href: string;
    icon: ComponentType<{ className?: string }>;
  }>;
};

export const adminNavItems: AdminNavItem[] = [
  {
    labelKey: "overview",
    label: "Overview",
    href: "/admin/dashboard",
    icon: LayoutGrid,
    match: ["/admin", "/admin/dashboard", "/admin/approvals"],
    children: [
      { labelKey: "dashboard", label: "KPI Summary", href: "/admin/dashboard", icon: BarChart3 },
      { labelKey: "approvals", label: "Approval Queue", href: "/admin/approvals", icon: ClipboardCheck },
    ],
  },
  {
    labelKey: "sales",
    label: "Sales",
    href: "/admin/orders",
    icon: ShoppingBag,
    match: ["/admin/orders"],
    children: [
      { labelKey: "orders", label: "Orders", href: "/admin/orders", icon: ReceiptText },
    ],
  },
  {
    labelKey: "catalog",
    label: "Catalog",
    href: "/admin/products",
    icon: Boxes,
    match: ["/admin/products", "/admin/categories", "/admin/inventory"],
    children: [
      { labelKey: "products", label: "Products", href: "/admin/products", icon: Package },
      { labelKey: "categories", label: "Categories", href: "/admin/categories", icon: Tags },
      { labelKey: "inventory", label: "Inventory", href: "/admin/inventory", icon: Boxes },
    ],
  },
  {
    labelKey: "customers",
    label: "Customers",
    href: "/admin/customers",
    icon: Users,
    match: ["/admin/customers", "/admin/conversations"],
    children: [
      { labelKey: "customers", label: "Customer List", href: "/admin/customers", icon: Users },
      { labelKey: "conversations", label: "Conversations", href: "/admin/conversations", icon: MessageSquareText },
    ],
  },
  {
    labelKey: "growth",
    label: "Growth",
    href: "/admin/marketing",
    icon: ChartNoAxesCombined,
    match: ["/admin/marketing", "/admin/pricing", "/admin/scraping"],
    children: [
      { labelKey: "marketing", label: "Campaigns", href: "/admin/marketing", icon: Megaphone },
      { labelKey: "pricing", label: "Pricing Intelligence", href: "/admin/pricing", icon: ChartNoAxesCombined },
    ],
  },
  {
    labelKey: "finance",
    label: "Finance",
    href: "/admin/finance",
    icon: Coins,
    match: ["/admin/finance"],
  },
  {
    labelKey: "analytics",
    label: "Analytics",
    href: "/admin/analytics",
    icon: BarChart3,
    match: ["/admin/analytics"],
  },
  {
    labelKey: "settings",
    label: "Notification",
    href: "/admin/notifications",
    icon: Bell,
    match: ["/admin/notifications"],
    children: [
      { labelKey: "notifications", label: "Notifications", href: "/admin/notifications", icon: Bell },
    ],
  },
  {
    labelKey: "docs",
    label: "Docs",
    href: "/admin/docs",
    icon: BookOpen,
    match: ["/admin/docs"],
  },
  {
    labelKey: "askAI",
    label: "Ask AI",
    href: "/admin/assistant",
    icon: Sparkles,
    match: ["/admin/assistant"],
  },
];

export function isAdminNavItemActive(item: AdminNavItem, pathname: string) {
  return item.match.some((match) => {
    if (match === "/admin") return pathname === "/admin";
    return pathname === match || pathname.startsWith(`${match}/`);
  });
}

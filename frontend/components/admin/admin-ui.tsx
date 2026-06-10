import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "admin-page-header flex flex-col gap-5 border-b border-border pb-7 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
            {eyebrow}
          </p>
        )}
        <h1 className="admin-page-title text-4xl font-semibold leading-tight text-foreground">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-3xl text-base leading-7 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}

export function AdminTabs({
  items,
  active,
  onChange,
  className,
}: {
  items: Array<{ value: string; label: ReactNode; disabled?: boolean }>;
  active: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("admin-tabs flex flex-wrap gap-8 border-b border-border", className)}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          disabled={item.disabled}
          onClick={() => onChange(item.value)}
          className={cn(
            "pb-3 text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground transition-colors",
            active === item.value && "border-b-2 border-accent text-primary",
            !item.disabled && active !== item.value && "hover:text-foreground",
            item.disabled && "cursor-not-allowed opacity-50",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function AdminKpiCard({
  label,
  value,
  sub,
  icon,
  tone = "default",
  size = "default",
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "accent" | "good" | "warn" | "danger";
  size?: "default" | "sm";
  className?: string;
}) {
  const toneClass = {
    default: "border-l-border",
    accent: "border-l-accent",
    good: "border-l-[#3d6930]",
    warn: "border-l-[#fc820c]",
    danger: "border-l-destructive",
  }[tone];

  const valueSize = size === "sm" ? "text-xl" : "text-3xl";

  return (
    <div className={cn("admin-kpi-card border-l-4", toneClass, className)}>
      <div className="flex items-start justify-between gap-4">
        <span className="admin-label">{label}</span>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <div className={cn("mt-5 font-semibold tabular-nums text-foreground", valueSize)}>{value}</div>
      {sub && <div className="mt-3 text-sm leading-6 text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function AdminDataPanel({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("admin-panel", className)}>
      {(title || description || actions) && (
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {title && <h2 className="admin-section-title">{title}</h2>}
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function AdminTableShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("admin-table-shell", className)}>{children}</div>;
}

export function AdminStatusBadge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "good" | "warn" | "danger";
  className?: string;
}) {
  const toneClass = {
    neutral: "bg-surface-container text-content-secondary",
    accent: "bg-orange-50 text-[#954a00] ring-orange-200",
    good: "bg-green-50 text-[#3d6930] ring-green-200",
    warn: "bg-orange-50 text-[#954a00] ring-orange-200",
    danger: "bg-red-50 text-destructive ring-red-200",
  }[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] ring-1 ring-inset",
        toneClass,
        className,
      )}
    >
      {children}
    </span>
  );
}

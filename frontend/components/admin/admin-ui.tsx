import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
  heroColor,
  heroDarkColor: _heroDarkColor,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  heroColor?: string;
  heroDarkColor?: string;
}) {
  return (
    <div
      className={cn(
        "admin-page-header overflow-hidden rounded-lg border border-[#eceef0] bg-white",
        className,
      )}
    >
      <div
        className="flex flex-col gap-4 px-6 py-5 sm:px-7 sm:py-6 lg:flex-row lg:items-center lg:justify-between"
        style={heroColor ? { borderLeft: `4px solid ${heroColor}` } : undefined}
      >
        <div className="min-w-0">
          {eyebrow && heroColor ? (
            <span
              className="mb-3 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-white"
              style={{ background: heroColor }}
            >
              {eyebrow}
            </span>
          ) : eyebrow ? (
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-accent">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="admin-page-title text-3xl font-semibold leading-tight text-foreground sm:text-4xl">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {actions}
          </div>
        )}
      </div>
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
    <div className={cn("admin-tabs rounded-xl border border-border bg-white p-1.5 shadow-sm", className)}>
      <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          disabled={item.disabled}
          onClick={() => onChange(item.value)}
          className={cn(
            "rounded-lg px-4 py-2.5 text-sm font-semibold text-muted-foreground transition-colors",
            active === item.value && "bg-[#1a237e] text-white shadow-sm",
            !item.disabled && active !== item.value && "hover:bg-[#f2f4f6] hover:text-foreground",
            item.disabled && "cursor-not-allowed opacity-50",
          )}
        >
          {item.label}
        </button>
      ))}
      </div>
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
    good: "border-l-[#3F7A5B]",
    warn: "border-l-[#e67300]",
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
  return (
    <div
      className={cn("rounded-[4px] overflow-hidden border border-[#eceef0] bg-white", className)}
    >
      {children}
    </div>
  );
}

// ─── Rich KPI Card System ──────────────────────────────────────────────────────

export const ADMIN_KPI_PALETTE = {
  hero: {
    bg: "#e8eaf6",
    border: "#c5cae9",
    rail: "#1a237e",
    label: "#454652",
    value: "#191c1e",
    subtitle: "#454652",
    footerBorder: "#c5cae9",
    footerLabel: "#454652",
    footerValue: "#191c1e",
    footerAccent: "#1a237e",
    badgeBg: "#e0e0ff",
    badgeText: "#343d96",
    badgeRing: "#bdc2ff",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#1a237e",
  },
  confidence: {
    bg: "#e3e4f7",
    border: "#bfc2e8",
    rail: "#4c56af",
    label: "#4c56af",
    value: "#191c1e",
    subtitle: "#4c56af",
    footerBorder: "#bfc2e8",
    footerLabel: "#4c56af",
    footerValue: "#191c1e",
    footerAccent: "#4c56af",
    badgeBg: "#dde0f7",
    badgeText: "#4c56af",
    badgeRing: "#bfc2e8",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#4c56af",
  },
  revenue: {
    bg: "#e8f5e9",
    border: "#a5d6a7",
    rail: "#2e7d32",
    label: "#2e7d32",
    value: "#191c1e",
    subtitle: "#2e7d32",
    footerBorder: "#a5d6a7",
    footerLabel: "#2e7d32",
    footerValue: "#191c1e",
    footerAccent: "#2e7d32",
    badgeBg: "#c8e6c9",
    badgeText: "#1b5e20",
    badgeRing: "#a5d6a7",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#2e7d32",
  },
  review: {
    bg: "#fff3e0",
    border: "#ffcc80",
    rail: "#e67300",
    label: "#723600",
    value: "#191c1e",
    subtitle: "#723600",
    footerBorder: "#ffcc80",
    footerLabel: "#723600",
    footerValue: "#191c1e",
    footerAccent: "#e67300",
    badgeBg: "#ffdcc6",
    badgeText: "#723600",
    badgeRing: "#ffcc80",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#e67300",
  },
  approved: {
    bg: "#e0e0ff",
    border: "#bdc2ff",
    rail: "#1a237e",
    label: "#343d96",
    value: "#191c1e",
    subtitle: "#343d96",
    footerBorder: "#bdc2ff",
    footerLabel: "#343d96",
    footerValue: "#191c1e",
    footerAccent: "#1a237e",
    badgeBg: "#c5cae9",
    badgeText: "#1a237e",
    badgeRing: "#bdc2ff",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#1a237e",
  },
  critical: {
    bg: "#ffdad6",
    border: "#ffb4ab",
    rail: "#ba1a1a",
    label: "#93000a",
    value: "#191c1e",
    subtitle: "#93000a",
    footerBorder: "#ffb4ab",
    footerLabel: "#93000a",
    footerValue: "#191c1e",
    footerAccent: "#ba1a1a",
    badgeBg: "#ffdad6",
    badgeText: "#93000a",
    badgeRing: "#ffb4ab",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#ba1a1a",
  },
  neutral: {
    bg: "#eceef0",
    border: "#c6c5d4",
    rail: "#454652",
    label: "#454652",
    value: "#191c1e",
    subtitle: "#454652",
    footerBorder: "#c6c5d4",
    footerLabel: "#454652",
    footerValue: "#191c1e",
    footerAccent: "#454652",
    badgeBg: "#eceef0",
    badgeText: "#454652",
    badgeRing: "#c6c5d4",
    deltaUp: "#2e7d32",
    deltaDown: "#93000a",
    loader: "#454652",
  },
};

export type AdminKpiVariant = keyof typeof ADMIN_KPI_PALETTE;

export function AdminKpiCardRich({
  label, value, subtitle, badge, delta, deltaTone, footer, loading,
  variant = "approved", href, compact,
}: {
  label: string;
  value: ReactNode;
  subtitle?: string;
  badge?: string;
  delta?: string;
  deltaTone?: "up" | "down" | "neutral";
  footer?: ReactNode;
  loading?: boolean;
  variant?: AdminKpiVariant;
  href?: string;
  compact?: boolean;
}) {
  const p = ADMIN_KPI_PALETTE[variant];
  const deltaColor =
    deltaTone === "up" ? p.deltaUp :
    deltaTone === "down" ? p.deltaDown : p.subtitle;

  const inner = (
    <div
      className="relative flex h-full flex-col gap-0 rounded-xl bg-white p-5 shadow-sm transition-colors hover:border-[#c6c5d4]"
      style={{
        border: `1px solid #eceef0`,
        borderLeft: `4px solid ${p.rail ?? p.border}`,
      }}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <span
          className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-[0.1em]"
          style={{ color: "#767683" }}
        >
          {label}
        </span>
        {badge && (
          <span
            className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
            style={{ background: p.bg, color: p.rail ?? p.badgeText, boxShadow: `inset 0 0 0 1px ${p.badgeRing}` }}
          >
            {badge}
          </span>
        )}
      </div>
      {loading ? (
        <Loader2 className="mt-4 h-5 w-5 animate-spin" style={{ color: p.loader }} />
      ) : (
        <>
          <div className="mt-3 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <span
              className={`min-w-0 max-w-full break-words font-semibold tabular-nums leading-none ${compact ? "text-[clamp(0.7rem,0.9vw,0.875rem)]" : "text-[clamp(1.125rem,2vw,1.75rem)]"}`}
              style={{ color: "#191c1e" }}
            >
              {value}
            </span>
            {delta && (
              <span className="shrink-0 text-xs font-medium tabular-nums" style={{ color: deltaColor }}>
                {delta}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-1.5 min-w-0 text-xs leading-snug" style={{ color: "#767683" }}>{subtitle}</p>
          )}
          {footer && (
            <div className="mt-4 rounded-lg p-3" style={{ background: p.bg, border: `1px solid ${p.footerBorder}` }}>
              {footer}
            </div>
          )}
        </>
      )}
      {href && (
        <ArrowRight
          className="absolute bottom-3.5 right-3.5 h-3.5 w-3.5 opacity-30 group-hover:opacity-60 transition-opacity"
          style={{ color: p.rail ?? p.border }}
        />
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full group">
        {inner}
      </Link>
    );
  }
  return inner;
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
    neutral: "bg-[#eceef0] text-[#454652] ring-[#454652]/20",
    accent: "bg-[#e0e0ff] text-[#343d96] ring-[#343d96]/20",
    good: "bg-[#e8f5e9] text-[#1b5e20] ring-[#1b5e20]/20",
    warn: "bg-[#ffdcc6] text-[#723600] ring-[#723600]/20",
    danger: "bg-[#ffdad6] text-[#93000a] ring-[#93000a]/20",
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

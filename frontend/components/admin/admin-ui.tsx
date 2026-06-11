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
  heroDarkColor,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  heroColor?: string;
  heroDarkColor?: string;
}) {
  if (heroColor) {
    const gradientEnd = heroDarkColor ?? `color-mix(in srgb, ${heroColor} 72%, #000)`;
    return (
      <div
        className={cn(
          "admin-page-header -mt-8 mb-7 w-screen -ml-4 sm:-ml-8 lg:-ml-[320px] flex flex-col gap-5 px-4 pb-8 pt-10 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:pl-[320px] lg:pr-10",
          className,
        )}
        style={{
          background: `linear-gradient(135deg, ${heroColor} 0%, ${gradientEnd} 100%)`,
        }}
      >
        <div className="min-w-0">
          <h1
            className="admin-page-title text-4xl font-semibold leading-tight text-white"
            style={{ textShadow: "0 1px 4px rgba(0,0,0,0.25)" }}
          >
            {title}
          </h1>
          {description && (
            <p
              className="mt-2 max-w-3xl text-base leading-7 text-white/80"
              style={{ textShadow: "0 1px 3px rgba(0,0,0,0.18)" }}
            >
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-3 [&_button]:border-white/30 [&_button]:bg-white/20 [&_button]:text-white hover:[&_button]:bg-white/30">
            {actions}
          </div>
        )}
      </div>
    );
  }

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
  return (
    <div
      className={cn("rounded-[4px] overflow-hidden border border-[#D8DEE6] bg-white", className)}
    >
      {children}
    </div>
  );
}

// ─── Rich KPI Card System ──────────────────────────────────────────────────────

export const ADMIN_KPI_PALETTE = {
  hero: {
    bg: "#172033",
    border: "#243352",
    rail: null as string | null,
    label: "rgba(247,243,234,0.5)",
    value: "#F7F3EA",
    subtitle: "rgba(247,243,234,0.4)",
    footerBorder: "rgba(247,243,234,0.1)",
    footerLabel: "rgba(247,243,234,0.42)",
    footerValue: "rgba(247,243,234,0.82)",
    footerAccent: "#D97B6E",
    badgeBg: "rgba(196,122,44,0.22)",
    badgeText: "#E8A770",
    badgeRing: "rgba(196,122,44,0.35)",
    deltaUp: "#6EBD96",
    deltaDown: "#D97B6E",
    loader: "rgba(247,243,234,0.45)",
  },
  confidence: {
    bg: "#ECE8F3",
    border: "#C0B4D8",
    rail: "#7C6FAB",
    label: "#5A5070",
    value: "#1E1A2E",
    subtitle: "#7A6E90",
    footerBorder: "#C0B4D8",
    footerLabel: "#7A6E90",
    footerValue: "#1E1A2E",
    footerAccent: "#7C6FAB",
    badgeBg: "#DDD7EE",
    badgeText: "#4A3882",
    badgeRing: "#C0B4D8",
    deltaUp: "#3F7A5B",
    deltaDown: "#A0443E",
    loader: "#7C6FAB",
  },
  revenue: {
    bg: "#E6EEE7",
    border: "#AFC8B4",
    rail: "#3F7A5B",
    label: "#3A5040",
    value: "#1A3028",
    subtitle: "#5E7862",
    footerBorder: "#AFC8B4",
    footerLabel: "#5E7862",
    footerValue: "#1A3028",
    footerAccent: "#3F7A5B",
    badgeBg: "#CDE0D2",
    badgeText: "#1E5038",
    badgeRing: "#AFC8B4",
    deltaUp: "#3F7A5B",
    deltaDown: "#A0443E",
    loader: "#3F7A5B",
  },
  review: {
    bg: "#EFE4D2",
    border: "#CCAA7E",
    rail: "#B86A2B",
    label: "#5C3A18",
    value: "#3A2010",
    subtitle: "#7E5830",
    footerBorder: "#CCAA7E",
    footerLabel: "#7E5830",
    footerValue: "#3A2010",
    footerAccent: "#B86A2B",
    badgeBg: "#E0C8A0",
    badgeText: "#7A3A10",
    badgeRing: "#CCAA7E",
    deltaUp: "#3F7A5B",
    deltaDown: "#A0443E",
    loader: "#B86A2B",
  },
  approved: {
    bg: "#E8EEF6",
    border: "#A8C0D8",
    rail: "#2A5A7A",
    label: "#2A3E52",
    value: "#1A2A3A",
    subtitle: "#4A6278",
    footerBorder: "#A8C0D8",
    footerLabel: "#4A6278",
    footerValue: "#1A2A3A",
    footerAccent: "#2A5A7A",
    badgeBg: "#CCD8EE",
    badgeText: "#1A3860",
    badgeRing: "#A8C0D8",
    deltaUp: "#3F7A5B",
    deltaDown: "#A0443E",
    loader: "#2A5A7A",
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
      className="relative flex flex-col gap-0 rounded-[3px] p-5 h-full"
      style={{
        background: p.bg,
        border: `1px solid ${p.border}`,
        borderLeft: p.rail ? `3px solid ${p.rail}` : `1px solid ${p.border}`,
      }}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <span
          className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-[0.1em]"
          style={{ color: p.label }}
        >
          {label}
        </span>
        {badge && (
          <span
            className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
            style={{ background: p.badgeBg, color: p.badgeText, boxShadow: `inset 0 0 0 1px ${p.badgeRing}` }}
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
              style={{ color: p.value }}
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
            <p className="mt-1.5 min-w-0 text-xs leading-snug" style={{ color: p.subtitle }}>{subtitle}</p>
          )}
          {footer && (
            <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${p.footerBorder}` }}>
              {footer}
            </div>
          )}
        </>
      )}
      {href && (
        <ArrowRight
          className="absolute bottom-3.5 right-3.5 h-3.5 w-3.5 opacity-30 group-hover:opacity-60 transition-opacity"
          style={{ color: p.value }}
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

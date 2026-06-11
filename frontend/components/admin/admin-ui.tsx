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
          "admin-page-header rounded-xl border border-border bg-white p-2 shadow-sm",
          className,
        )}
      >
        <div
          className="flex flex-col gap-5 rounded-lg p-6 sm:p-7 lg:flex-row lg:items-end lg:justify-between"
          style={{
            background: `linear-gradient(135deg, ${heroColor} 0%, ${gradientEnd} 100%)`,
          }}
        >
          <div className="min-w-0">
            {eyebrow && (
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-white/65">
                {eyebrow}
              </p>
            )}
            <h1 className="admin-page-title text-4xl font-semibold leading-tight text-white">
              {title}
            </h1>
            {description && (
              <p className="mt-2 max-w-3xl text-base leading-7 text-white/80">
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
            active === item.value && "bg-[#2A5A7A] text-white shadow-sm",
            !item.disabled && active !== item.value && "hover:bg-[#F5F7F2] hover:text-foreground",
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
    warn: "border-l-[#A46F2A]",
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
      className={cn("rounded-[4px] overflow-hidden border border-[#D8DED5] bg-white", className)}
    >
      {children}
    </div>
  );
}

// ─── Rich KPI Card System ──────────────────────────────────────────────────────

export const ADMIN_KPI_PALETTE = {
  hero: {
    bg: "#1E3A48",
    border: "#243352",
    rail: null as string | null,
    label: "rgba(247,243,234,0.5)",
    value: "#F7F3EA",
    subtitle: "rgba(247,243,234,0.4)",
    footerBorder: "rgba(247,243,234,0.1)",
    footerLabel: "rgba(247,243,234,0.42)",
    footerValue: "rgba(247,243,234,0.82)",
    footerAccent: "#D5A24B",
    badgeBg: "rgba(213,162,75,0.22)",
    badgeText: "#F2E7D2",
    badgeRing: "rgba(213,162,75,0.35)",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "rgba(247,243,234,0.45)",
  },
  confidence: {
    bg: "#E8E3EF",
    border: "#CFC6DA",
    rail: "#5A5070",
    label: "#5A5070",
    value: "#172033",
    subtitle: "#5A5070",
    footerBorder: "#CFC6DA",
    footerLabel: "#5A5070",
    footerValue: "#172033",
    footerAccent: "#5A5070",
    badgeBg: "#DAD3E4",
    badgeText: "#5A5070",
    badgeRing: "#CFC6DA",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#5A5070",
  },
  revenue: {
    bg: "#E6EEE7",
    border: "#C6D7C9",
    rail: "#3F7A5B",
    label: "#3F7A5B",
    value: "#172033",
    subtitle: "#3F7A5B",
    footerBorder: "#C6D7C9",
    footerLabel: "#3F7A5B",
    footerValue: "#172033",
    footerAccent: "#3F7A5B",
    badgeBg: "#D7E6DA",
    badgeText: "#3F7A5B",
    badgeRing: "#C6D7C9",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#3F7A5B",
  },
  review: {
    bg: "#F2E7D2",
    border: "#DEC99E",
    rail: "#A46F2A",
    label: "#8A5A1F",
    value: "#172033",
    subtitle: "#8A5A1F",
    footerBorder: "#DEC99E",
    footerLabel: "#8A5A1F",
    footerValue: "#172033",
    footerAccent: "#A46F2A",
    badgeBg: "#E9D8B7",
    badgeText: "#8A5A1F",
    badgeRing: "#DEC99E",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#A46F2A",
  },
  approved: {
    bg: "#E3EDF3",
    border: "#B8CBD8",
    rail: "#2A5A7A",
    label: "#2A5A7A",
    value: "#172033",
    subtitle: "#2A5A7A",
    footerBorder: "#B8CBD8",
    footerLabel: "#2A5A7A",
    footerValue: "#172033",
    footerAccent: "#2A5A7A",
    badgeBg: "#D1E1EA",
    badgeText: "#2A5A7A",
    badgeRing: "#B8CBD8",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#2A5A7A",
  },
  critical: {
    bg: "#F1DDE2",
    border: "#D9B8C1",
    rail: "#9F3F58",
    label: "#8A2F45",
    value: "#172033",
    subtitle: "#8A2F45",
    footerBorder: "#D9B8C1",
    footerLabel: "#8A2F45",
    footerValue: "#172033",
    footerAccent: "#9F3F58",
    badgeBg: "#E7CAD2",
    badgeText: "#8A2F45",
    badgeRing: "#D9B8C1",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#9F3F58",
  },
  neutral: {
    bg: "#ECEEF0",
    border: "#D8DED5",
    rail: "#5F6670",
    label: "#5F6670",
    value: "#172033",
    subtitle: "#5F6670",
    footerBorder: "#D8DED5",
    footerLabel: "#5F6670",
    footerValue: "#172033",
    footerAccent: "#5F6670",
    badgeBg: "#DDE1E5",
    badgeText: "#5F6670",
    badgeRing: "#D8DED5",
    deltaUp: "#2F6B4F",
    deltaDown: "#8A2F45",
    loader: "#5F6670",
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
      className="relative flex h-full flex-col gap-0 rounded-xl bg-white p-5 shadow-sm transition-colors hover:border-[#C8D0C5]"
      style={{
        border: `1px solid #D8DED5`,
        borderLeft: `4px solid ${p.rail ?? p.border}`,
      }}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <span
          className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-[0.1em]"
          style={{ color: "#68727A" }}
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
              style={{ color: "#172033" }}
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
            <p className="mt-1.5 min-w-0 text-xs leading-snug" style={{ color: "#68727A" }}>{subtitle}</p>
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
    neutral: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
    accent: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
    good: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
    warn: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
    danger: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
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

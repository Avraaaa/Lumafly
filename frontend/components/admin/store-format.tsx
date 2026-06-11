import type {
  CustomerSegment,
  MoneyValue,
  OrderStatus,
  PaymentStatus,
} from "@/lib/types";

function makeMoneyFormatter(locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  });
}

function makeDateFormatter(locale: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

// Default formatters (English-BD). Locale-aware callers should use
// formatMoneyLocale / formatDateLocale instead.
const moneyFormatter = makeMoneyFormatter("en-BD");
const dateFormatter = makeDateFormatter("en-BD");

const orderStatusClasses: Record<OrderStatus, string> = {
  pending: "bg-[#ffdcc6] text-[#723600] ring-[#723600]/20",
  confirmed: "bg-[#e0e0ff] text-[#343d96] ring-[#343d96]/20",
  shipped: "bg-[#e3e4f7] text-[#4c56af] ring-[#4c56af]/20",
  delivered: "bg-[#e8f5e9] text-[#1b5e20] ring-[#1b5e20]/20",
  cancelled: "bg-[#ffdad6] text-[#93000a] ring-[#93000a]/20",
  returned: "bg-[#eceef0] text-[#454652] ring-[#454652]/20",
};

const paymentStatusClasses: Record<PaymentStatus, string> = {
  unpaid: "bg-[#ffdcc6] text-[#723600] ring-[#723600]/20",
  paid: "bg-[#e8f5e9] text-[#1b5e20] ring-[#1b5e20]/20",
  refunded: "bg-[#e3e4f7] text-[#4c56af] ring-[#4c56af]/20",
  partial: "bg-[#e0e0ff] text-[#343d96] ring-[#343d96]/20",
};

const segmentClasses: Record<CustomerSegment, string> = {
  new: "bg-[#e0e0ff] text-[#343d96] ring-[#343d96]/20",
  repeat: "bg-[#e8f5e9] text-[#1b5e20] ring-[#1b5e20]/20",
  high_value: "bg-[#e3e4f7] text-[#4c56af] ring-[#4c56af]/20",
  at_risk: "bg-[#ffdcc6] text-[#723600] ring-[#723600]/20",
  churned: "bg-[#eceef0] text-[#454652] ring-[#454652]/20",
};

function titleize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatMoney(value: MoneyValue | null | undefined) {
  const amount =
    typeof value === "string" ? Number.parseFloat(value) : Number(value ?? 0);
  return moneyFormatter.format(Number.isFinite(amount) ? amount : 0);
}

/**
 * Locale-aware money formatter.
 * Bangla locale renders as "১,২৩৪৳"; English locale renders as "BDT 1,234".
 */
export function formatMoneyLocale(
  value: MoneyValue | null | undefined,
  locale: string,
) {
  const amount =
    typeof value === "string" ? Number.parseFloat(value) : Number(value ?? 0);
  const safe = Number.isFinite(amount) ? amount : 0;
  // For Bangla locale use bn-BD which natively uses ৳ and Bengali numerals.
  const intlLocale = locale === "bn" ? "bn-BD" : "en-BD";
  return makeMoneyFormatter(intlLocale).format(safe);
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : dateFormatter.format(date);
}

/**
 * Locale-aware date formatter.
 */
export function formatDateLocale(value: string | null | undefined, locale: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const intlLocale = locale === "bn" ? "bn-BD" : "en-BD";
  return makeDateFormatter(intlLocale).format(date);
}

export function formatUnknown(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  return JSON.stringify(value);
}

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      {label}
    </span>
  );
}

export function OrderStatusBadge({ status, label }: { status: OrderStatus; label?: string }) {
  return <Badge label={label ?? titleize(status)} className={orderStatusClasses[status]} />;
}

export function PaymentStatusBadge({ status, label }: { status: PaymentStatus; label?: string }) {
  return (
    <Badge label={label ?? titleize(status)} className={paymentStatusClasses[status]} />
  );
}

export function SegmentBadge({ segment, label }: { segment: CustomerSegment; label?: string }) {
  return <Badge label={label ?? titleize(segment)} className={segmentClasses[segment]} />;
}

export function JsonSummary({
  value,
  emptyLabel = "No address saved.",
}: {
  value: Record<string, unknown> | null;
  emptyLabel?: string;
}) {
  if (!value || Object.keys(value).length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {Object.entries(value).map(([key, entry]) => (
        <div key={key}>
          <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {titleize(key)}
          </dt>
          <dd className="mt-0.5 text-sm">{formatUnknown(entry)}</dd>
        </div>
      ))}
    </dl>
  );
}

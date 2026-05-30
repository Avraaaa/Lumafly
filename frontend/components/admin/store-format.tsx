import type {
  CustomerSegment,
  MoneyValue,
  OrderStatus,
  PaymentStatus,
} from "@/lib/types";

const moneyFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("en-BD", {
  dateStyle: "medium",
  timeStyle: "short",
});

const orderStatusClasses: Record<OrderStatus, string> = {
  pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  confirmed: "bg-blue-50 text-blue-700 ring-blue-600/20",
  shipped: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
  delivered: "bg-green-50 text-green-700 ring-green-600/20",
  cancelled: "bg-red-50 text-red-700 ring-red-600/20",
  returned: "bg-slate-50 text-slate-700 ring-slate-600/20",
};

const paymentStatusClasses: Record<PaymentStatus, string> = {
  unpaid: "bg-amber-50 text-amber-700 ring-amber-600/20",
  paid: "bg-green-50 text-green-700 ring-green-600/20",
  refunded: "bg-purple-50 text-purple-700 ring-purple-600/20",
  partial: "bg-blue-50 text-blue-700 ring-blue-600/20",
};

const segmentClasses: Record<CustomerSegment, string> = {
  new: "bg-blue-50 text-blue-700 ring-blue-600/20",
  repeat: "bg-green-50 text-green-700 ring-green-600/20",
  high_value: "bg-purple-50 text-purple-700 ring-purple-600/20",
  at_risk: "bg-amber-50 text-amber-700 ring-amber-600/20",
  churned: "bg-slate-50 text-slate-700 ring-slate-600/20",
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

export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : dateFormatter.format(date);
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
}: {
  value: Record<string, unknown> | null;
}) {
  if (!value || Object.keys(value).length === 0) {
    return <p className="text-sm text-muted-foreground">No address saved.</p>;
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

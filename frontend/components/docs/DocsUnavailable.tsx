import Link from "next/link";
import { Lock, Clock, CalendarX } from "lucide-react";

type Reason = "disabled" | "before_window" | "after_window" | "error";

const CONFIG: Record<Reason, { icon: typeof Lock; title: string; body: string }> = {
  disabled: {
    icon: Lock,
    title: "Documentation Not Available",
    body: "This documentation portal is currently offline. Please check back later or contact the team directly.",
  },
  before_window: {
    icon: Clock,
    title: "Coming Soon",
    body: "The CloudCamp documentation portal is not yet open. It will be available from June 10, 2026.",
  },
  after_window: {
    icon: CalendarX,
    title: "Evaluation Window Closed",
    body: "The public documentation window has ended. Please contact the team directly for access.",
  },
  error: {
    icon: Lock,
    title: "Temporarily Unavailable",
    body: "Unable to load documentation settings. Please try again in a moment.",
  },
};

export function DocsUnavailable({ reason }: { reason: Reason }) {
  const { icon: Icon, title, body } = CONFIG[reason];

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F9F6F1] px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-sm border border-[#E5DDD0] mb-6">
        <Icon className="h-7 w-7 text-[#9A9080]" />
      </div>

      <h1 className="text-2xl font-semibold text-[#172033] mb-3">{title}</h1>
      <p className="max-w-sm text-base leading-7 text-[#7A7060] mb-8">{body}</p>

      <div className="flex flex-wrap gap-3 justify-center">
        <a
          href="mailto:kabitaoffice2022@gmail.com"
          className="inline-flex items-center gap-2 rounded-lg border border-[#D0C8BC] bg-white px-5 py-2.5 text-sm font-medium text-[#524A3E] transition-colors hover:bg-[#F0EBE3]"
        >
          Contact Team
        </a>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg bg-[#172033] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#243352]"
        >
          Go to Store
        </Link>
      </div>

      <p className="mt-12 text-xs text-[#B0A898]">
        CloudCamp Market Intelligence · Buildathon 2026
      </p>
    </div>
  );
}

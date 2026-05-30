/**
 * actionLocalize.ts
 *
 * Renders localized display text for approval_queue action items.
 *
 * Strategy:
 *   1. Use structured `details` JSON fields to build locale-aware templates.
 *   2. Fall back to the stored English `summary` string if details are absent.
 *   3. Never throw — always return something renderable.
 *
 * No AI calls, no extra API round-trips. Pure deterministic templates.
 */

export type ActionLocale = "en" | "bn";

// ─────────────────────────────────────────────────────────────────────────────
// Label maps
// ─────────────────────────────────────────────────────────────────────────────

export const ACTION_TYPE_LABELS: Record<string, Record<ActionLocale, string>> = {
  campaign_suggestion:  { en: "campaign suggestion",    bn: "ক্যাম্পেইন প্রস্তাব" },
  hold_price:           { en: "hold price",              bn: "দাম অপরিবর্তিত রাখুন" },
  increase_price:       { en: "increase price",          bn: "দাম বাড়ান" },
  reduce_price:         { en: "reduce price",            bn: "দাম কমান" },
  monitor_price:        { en: "monitor price",           bn: "দাম পর্যবেক্ষণ করুন" },
  review_match:         { en: "review match",            bn: "মিল যাচাই করুন" },
  reorder:              { en: "reorder stock",           bn: "স্টক পুনরায় অর্ডার করুন" },
  discount_expiring:    { en: "discount expiring items", bn: "মেয়াদোত্তীর্ণ পণ্যে ছাড় দিন" },
};

export const PRIORITY_LABELS: Record<string, Record<ActionLocale, string>> = {
  critical: { en: "critical", bn: "জরুরি" },
  high:     { en: "high",     bn: "উচ্চ" },
  normal:   { en: "normal",   bn: "স্বাভাবিক" },
  low:      { en: "low",      bn: "কম" },
};

export const DIAGNOSIS_LABELS: Record<string, Record<ActionLocale, string>> = {
  overpriced:           { en: "overpriced",           bn: "বাজারের চেয়ে বেশি" },
  underpriced:          { en: "underpriced",          bn: "বাজারের চেয়ে কম" },
  critical_overpriced:  { en: "critically overpriced", bn: "অতিরিক্ত বেশি দাম" },
  critical_underpriced: { en: "critically underpriced", bn: "অতিরিক্ত কম দাম" },
};

export const MODULE_LABELS: Record<string, Record<ActionLocale, string>> = {
  pricing:      { en: "Pricing",      bn: "মূল্য" },
  marketing:    { en: "Marketing",    bn: "বিপণন" },
  inventory:    { en: "Inventory",    bn: "ইনভেন্টরি" },
  finance:      { en: "Finance",      bn: "অর্থ" },
  conversations: { en: "Conversations", bn: "কথোপকথন" },
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function num(v: unknown, decimals = 1): string {
  const n = parseFloat(str(v));
  if (isNaN(n)) return "";
  return n.toFixed(decimals);
}

function currency(v: unknown): string {
  const n = parseFloat(str(v));
  if (isNaN(n)) return "";
  return `৳${Math.round(n).toLocaleString()}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-module renderers
// ─────────────────────────────────────────────────────────────────────────────

function renderPricingAction(
  actionType: string,
  details: Record<string, unknown>,
  locale: ActionLocale,
): string {
  const product = str(details.product_name) || "product";
  const gap = num(details.variance_score);
  const tier = str(details.variance_tier);
  const recPrice = currency(details.recommended_price);
  const revDelta = currency(details.expected_revenue_delta);
  const profDelta = currency(details.expected_profit_delta);

  // Normalize tier to diagnosis label key
  const diagKey = tier.replace(/-/g, "_").toLowerCase() as keyof typeof DIAGNOSIS_LABELS;
  const diagLabel = DIAGNOSIS_LABELS[diagKey]?.[locale] ?? tier;

  if (locale === "bn") {
    switch (actionType) {
      case "hold_price":
        return gap
          ? `${product} পর্যবেক্ষণ করুন — ${diagLabel} (+${gap}% বাজারের তুলনায়)।`
          : `${product} পর্যবেক্ষণ করুন — ${diagLabel}।`;
      case "increase_price":
        return recPrice
          ? `${product}-এর দাম ${recPrice} করুন${profDelta ? ` — সম্ভাব্য লাভ ${profDelta}` : ""}.`
          : `${product}-এর দাম বাড়ানোর পরামর্শ দেওয়া হচ্ছে।`;
      case "reduce_price":
        return recPrice
          ? `${product}-এর দাম ${recPrice} করুন${revDelta ? ` — সম্ভাব্য আয় ${revDelta}` : ""}.`
          : `${product}-এর দাম কমানোর পরামর্শ দেওয়া হচ্ছে।`;
      case "monitor_price":
        return `${product} পর্যবেক্ষণ করুন — বাজারের সাথে মিলিয়ে দেখুন।`;
      default:
        return `${product} — ${actionType.replace(/_/g, " ")}`;
    }
  } else {
    switch (actionType) {
      case "hold_price":
        return gap
          ? `Monitor ${product} — ${diagLabel} (+${gap}% vs market).`
          : `Monitor ${product} — ${diagLabel}.`;
      case "increase_price":
        return recPrice
          ? `Raise ${product} to ${recPrice}${profDelta ? ` — projected profit +${profDelta}` : ""}.`
          : `Consider raising price for ${product}.`;
      case "reduce_price":
        return recPrice
          ? `Lower ${product} to ${recPrice}${revDelta ? ` — projected revenue ${revDelta}` : ""}.`
          : `Consider reducing price for ${product}.`;
      case "monitor_price":
        return `Monitor ${product} — check against market regularly.`;
      default:
        return `${product} — ${actionType.replace(/_/g, " ")}`;
    }
  }
}

function renderMarketingAction(
  details: Record<string, unknown>,
  locale: ActionLocale,
): string {
  const name = str(details.name || details.campaign_name);
  const type = str(details.type);
  const audience = str(details.target_audience);
  const outcome = str(details.expected_outcome);
  const platform = str(details.platform);

  if (locale === "bn") {
    // Map campaign types to Bangla
    const typeMap: Record<string, string> = {
      flash_sale: "ফ্ল্যাশ সেল",
      discount:   "ছাড় অফার",
      bundle:     "বান্ডেল অফার",
      promotion:  "প্রচারণা",
      loyalty:    "আনুগত্য অফার",
    };
    const bnType = typeMap[type.toLowerCase()] ?? type;

    // Try to produce a natural Bangla description from structured fields
    if (audience && outcome) {
      return `${bnType ? bnType + ": " : ""}${name}${platform ? ` (${platform})` : ""}`;
    }
    return name || `নতুন ${bnType || "ক্যাম্পেইন"} প্রস্তাব`;
  } else {
    if (name) return name;
    return outcome || `Campaign suggestion (${type || "general"})`;
  }
}

function renderInventoryAction(
  actionType: string,
  details: Record<string, unknown>,
  locale: ActionLocale,
): string {
  const product = str(details.product_name);
  const qty = str(details.recommended_qty);
  const disc = str(details.discount_pct);
  const days = str(details.days_until_expiry);
  const stock = str(details.current_stock);

  if (locale === "bn") {
    switch (actionType) {
      case "reorder":
        return qty
          ? `${product}: ${qty} ইউনিট পুনরায় অর্ডার করুন${stock ? ` (বর্তমান: ${stock})` : ""}.`
          : `${product}: স্টক পুনরায় অর্ডার করুন।`;
      case "discount_expiring":
        return disc
          ? `${product}: ${days ? `${days} দিনে মেয়াদ শেষ` : "মেয়াদোত্তীর্ণ"} — ${disc}% ছাড় দিন।`
          : `${product}: মেয়াদ শেষ হওয়ার আগে ছাড় দিন।`;
      default:
        return `${product}: ${actionType.replace(/_/g, " ")}`;
    }
  } else {
    switch (actionType) {
      case "reorder":
        return qty
          ? `Reorder ${qty} units of ${product}${stock ? ` (${stock} remaining)` : ""}.`
          : `Restock ${product}.`;
      case "discount_expiring":
        return disc
          ? `${product}: expires in ${days || "soon"} days — apply ${disc}% discount.`
          : `${product}: discount before expiry.`;
      default:
        return `${product}: ${actionType.replace(/_/g, " ")}`;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main export
// ─────────────────────────────────────────────────────────────────────────────

export function localizeActionSummary(
  module: string,
  actionType: string,
  summary: string,
  details: Record<string, unknown> | null,
  locale: ActionLocale,
): string {
  // No details → fall back to stored summary (always English but safe)
  if (!details || Object.keys(details).length === 0) {
    return summary;
  }

  try {
    const mod = module.toLowerCase();
    if (mod === "pricing") {
      return renderPricingAction(actionType, details, locale);
    }
    if (mod === "marketing") {
      return renderMarketingAction(details, locale);
    }
    if (mod === "inventory") {
      return renderInventoryAction(actionType, details, locale);
    }
    // Unknown module — return summary as-is
    return summary;
  } catch {
    // Never crash the dashboard
    return summary;
  }
}

export function localizeActionType(actionType: string, locale: ActionLocale): string {
  return ACTION_TYPE_LABELS[actionType]?.[locale] ?? actionType.replace(/_/g, " ");
}

export function localizePriority(priority: string, locale: ActionLocale): string {
  return PRIORITY_LABELS[priority]?.[locale] ?? priority;
}

export function localizeModule(module: string, locale: ActionLocale): string {
  return MODULE_LABELS[module.toLowerCase()]?.[locale] ?? module;
}

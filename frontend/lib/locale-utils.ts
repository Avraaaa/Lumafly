export type SupportedLocale = "en" | "bn";

type LocalizedNameLike = {
  name?: string | null;
  name_bn?: string | null;
};

type LocalizedDescriptionLike = {
  description?: string | null;
  description_bn?: string | null;
};

type LocalizedCategoryLike = {
  category?: string | null;
  category_name?: string | null;
  category_name_bn?: string | null;
  name?: string | null;
  name_bn?: string | null;
};

function cleanText(value: string | null | undefined): string | undefined {
  const next = value?.trim();
  return next || undefined;
}

export function getIntlLocale(locale: string): string {
  return locale === "bn" ? "bn-BD" : "en-BD";
}

/**
 * Returns the localized version of a bilingual text field.
 * Falls back to English when the active locale field is absent.
 */
export function localizedText(
  en: string | null | undefined,
  bn: string | null | undefined,
  locale: string,
): string | undefined {
  const english = cleanText(en);
  const bangla = cleanText(bn);
  return locale === "bn" ? bangla ?? english : english ?? bangla;
}

export function localizedProductName<T extends LocalizedNameLike>(
  product: T,
  locale: string,
): string {
  return localizedText(product.name, product.name_bn, locale) ?? "";
}

export function localizedProductDescription<T extends LocalizedDescriptionLike>(
  product: T,
  locale: string,
): string | undefined {
  return localizedText(product.description, product.description_bn, locale);
}

export function localizedCategoryName<T extends LocalizedCategoryLike>(
  category: T | null | undefined,
  locale: string,
): string | undefined {
  if (!category) return undefined;
  const english = category.category_name ?? category.name ?? category.category;
  const bangla = category.category_name_bn ?? category.name_bn;
  return localizedText(english, bangla, locale);
}

export function formatCurrency(value: number | string | null | undefined, locale: string): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat(getIntlLocale(locale), {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatNumber(value: number | string | null | undefined, locale: string): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat(getIntlLocale(locale), {
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDate(
  value: string | Date | null | undefined,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(getIntlLocale(locale), options).format(date);
}

export function formatDateTime(value: string | Date | null | undefined, locale: string): string {
  return formatDate(value, locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

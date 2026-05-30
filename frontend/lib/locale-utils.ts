/**
 * Returns the localized version of a bilingual text field.
 * Falls back to the English value when the Bangla value is absent.
 */
export function localizedText(
  en: string | null | undefined,
  bn: string | null | undefined,
  locale: string,
): string | undefined {
  return (locale === "bn" && bn) ? bn : (en ?? undefined);
}

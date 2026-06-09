/**
 * i18n-labels.ts
 *
 * Translates raw backend enum/status values using a next-intl `t` function
 * from the "labels" namespace. Falls back to a humanized version of the raw
 * value so the UI never crashes or shows an empty string.
 *
 * Usage:
 *   const tLabels = useTranslations("labels");
 *   translatePriority(tLabels, "critical") // → "Critical" | "জরুরি"
 */

type TranslationFn = (key: string, values?: Record<string, string | number>) => string;

function humanize(val: string): string {
  return val.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function safeTranslate(t: TranslationFn, key: string, val: string): string {
  try {
    const result = t(key as Parameters<typeof t>[0]);
    return result ?? humanize(val);
  } catch {
    return humanize(val);
  }
}

export function translatePriority(t: TranslationFn, val: string): string {
  return safeTranslate(t, `priority.${val}`, val);
}

export function translateModule(t: TranslationFn, val: string): string {
  return safeTranslate(t, `module.${val.toLowerCase()}`, val);
}

export function translateActionType(t: TranslationFn, val: string): string {
  return safeTranslate(t, `actionType.${val}`, val);
}

export function translateProductStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `productStatus.${val}`, val);
}

export function translateApprovalStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `approvalStatus.${val}`, val);
}

export function translateInventoryStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `inventoryStatus.${val}`, val);
}

export function translatePricingTier(t: TranslationFn, val: string): string {
  return safeTranslate(t, `pricingTier.${val}`, val);
}

export function translateCustomerSegment(t: TranslationFn, val: string): string {
  return safeTranslate(t, `customerSegment.${val}`, val);
}

export function translateConversationStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `conversationStatus.${val}`, val);
}

export function translateOrderStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `orderStatus.${val}`, val);
}

export function translatePaymentStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `paymentStatus.${val}`, val);
}

export function translateCampaignStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `campaignStatus.${val}`, val);
}

export function translateCampaignType(t: TranslationFn, val: string): string {
  return safeTranslate(t, `campaignType.${val}`, val);
}

export function translateNotificationEvent(t: TranslationFn, val: string): string {
  return safeTranslate(t, `notificationEvent.${val}`, val);
}

export function translateNotificationChannel(t: TranslationFn, val: string): string {
  return safeTranslate(t, `notificationChannel.${val}`, val);
}

export function translateDeliveryStatus(t: TranslationFn, val: string): string {
  return safeTranslate(t, `deliveryStatus.${val}`, val);
}

export function translateRoleLabel(t: TranslationFn, val: string): string {
  return safeTranslate(t, `role.${val}`, val);
}

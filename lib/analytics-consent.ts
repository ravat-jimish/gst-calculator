export function analyticsConsentExpiry(decidedAt: Date) {
  const expiresAt = new Date(decidedAt);
  const day = expiresAt.getUTCDate();
  expiresAt.setUTCDate(1);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + 6);
  const lastDay = new Date(
    Date.UTC(expiresAt.getUTCFullYear(), expiresAt.getUTCMonth() + 1, 0),
  ).getUTCDate();
  expiresAt.setUTCDate(Math.min(day, lastDay));
  return expiresAt;
}

export function hasActiveAnalyticsConsent(
  consent: { enabled: boolean; expiresAt: Date } | null | undefined,
  now = new Date(),
) {
  return !!consent && consent.enabled && consent.expiresAt > now;
}

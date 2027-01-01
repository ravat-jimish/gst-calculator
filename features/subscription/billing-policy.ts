export const BILLING_GRACE_DAYS = 10;

export type BillingStatus =
  "free" | "one_time" | "active" | "grace" | "past_due" | "legacy";

function indiaDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function billingStatus(
  billingInterval: string | null,
  renewalAt: Date | null,
  now = new Date(),
): BillingStatus {
  if (!billingInterval || billingInterval === "FREE") return "free";
  if (billingInterval === "ONE_TIME") return "one_time";
  if (!renewalAt) return "legacy";
  const paidThrough = renewalAt.toISOString().slice(0, 10);
  const today = indiaDate(now);
  if (today <= paidThrough) return "active";
  return today <= addDays(paidThrough, BILLING_GRACE_DAYS)
    ? "grace"
    : "past_due";
}

export function billingGraceEndsAt(renewalAt: Date | null) {
  return renewalAt
    ? addDays(renewalAt.toISOString().slice(0, 10), BILLING_GRACE_DAYS)
    : null;
}

export function isPastDue(status: BillingStatus) {
  return status === "past_due";
}

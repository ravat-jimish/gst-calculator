import type {
  LimitValues,
  PlanView,
} from "@/features/admin/billing/configuration";

export function upgradeRestriction(
  plan: PlanView,
  currentId: string | undefined,
  allowRenewal = false,
) {
  if (currentId === plan.id && !allowRenewal) return "Current plan";
  if (
    plan.billingInterval === "FREE"
      ? plan.pricePaise !== 0
      : !plan.pricePaise || plan.pricePaise < 0
  )
    return "Pricing unavailable";
  if (!currentId) return null;
  return null;
}

export function isPlanDowngrade(
  plan: PlanView,
  currentId: string | undefined,
  permissions: string[] | null,
  limits: LimitValues,
) {
  if (!currentId || currentId === plan.id) return false;
  const included = new Set(plan.permissions);
  if (permissions === null || permissions.some((key) => !included.has(key)))
    return true;
  return Object.entries(limits).some(([key, current]) => {
    const next = plan.limits[key] ?? null;
    return current === null ? next !== null : next !== null && next < current;
  });
}

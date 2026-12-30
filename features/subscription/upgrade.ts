import type {
  LimitValues,
  PlanView,
} from "@/features/admin/billing/configuration";

export function upgradeRestriction(
  plan: PlanView,
  currentId: string | undefined,
  permissions: string[] | null,
  limits: LimitValues,
) {
  if (currentId === plan.id) return "Current plan";
  if (
    plan.billingInterval === "FREE"
      ? plan.pricePaise !== 0
      : !plan.pricePaise || plan.pricePaise < 0
  )
    return "Pricing unavailable";
  if (!currentId) return null;
  if (plan.billingInterval === "FREE")
    return "Free plans are available for initial setup only.";
  const included = new Set(plan.permissions);
  if (permissions?.some((key) => !included.has(key)))
    return "This plan would remove existing permissions.";
  for (const [key, value] of Object.entries(plan.limits)) {
    if (value !== null && (limits[key] == null || value < limits[key]))
      return "This plan would reduce an existing limit.";
  }
  return null;
}

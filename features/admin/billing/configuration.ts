export type LimitValues = Record<string, number | null>;
export type PermissionOverrides = Record<string, boolean>;
export type PlanConfiguration = { permissions: string[]; limits: LimitValues };
export type PlanMetadata = {
  name: string;
  description: string;
  billingInterval: string;
  pricePaise: number | null;
  active: boolean;
};
export type PlanView = PlanConfiguration &
  PlanMetadata & { id: string; revision: number; customerVisible: boolean };
export type FeatureOption = {
  key: string;
  label: string;
  section: string;
  description: string;
  permissions: {
    key: string;
    label: string;
    description: string;
    planned: boolean;
  }[];
};
export type LimitOption = {
  key: string;
  label: string;
  description: string;
  unit: string;
  scope: string;
  period: string;
};
export const billingIntervals = {
  FREE: "Free",
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
  ONE_TIME: "One-time",
} as const;

export function parseConfiguration(
  form: FormData,
  permissionKeys: string[],
  limitKeys: string[],
): PlanConfiguration | string {
  const allowed = new Set(permissionKeys);
  const selected = form.getAll("permissions");
  if (selected.some((key) => typeof key !== "string" || !allowed.has(key)))
    return "Select valid business permissions.";
  const limits: LimitValues = {};
  for (const key of limitKeys) {
    const input = form.get(`limit:${key}`);
    if (typeof input !== "string")
      return "A usage limit is missing. Refresh and try again.";
    if (input.trim() === "") {
      limits[key] = null;
      continue;
    }
    if (!/^\d+$/.test(input.trim()) || Number(input) > 1_000_000_000)
      return "Limits must be whole numbers from 0 to 1,000,000,000, or blank for unlimited.";
    limits[key] = Number(input);
  }
  return { permissions: [...new Set(selected as string[])].sort(), limits };
}

export function parseMetadata(form: FormData): PlanMetadata | string {
  const name = String(form.get("name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const billingInterval = String(form.get("billingInterval") ?? "");
  const active = form.get("active") === "on";
  const price = String(form.get("price") ?? "").trim();
  if (
    !name ||
    name.length > 80 ||
    description.length > 500 ||
    !Object.hasOwn(billingIntervals, billingInterval)
  )
    return "Enter a valid plan name, description and billing interval.";
  if (
    price &&
    (!/^\d{1,7}(\.\d{1,2})?$/.test(price) || Number(price) > 10_000_000)
  )
    return "Enter a valid INR amount with up to two decimal places.";
  const pricePaise =
    billingInterval === "FREE"
      ? 0
      : price
        ? Math.round(Number(price) * 100)
        : null;
  if (
    active &&
    billingInterval !== "FREE" &&
    (pricePaise === null || pricePaise <= 0)
  )
    return "Set a positive price before activating a paid plan.";
  return { name, description, billingInterval, pricePaise, active };
}

export function buildOverrides(
  base: PlanConfiguration,
  desired: PlanConfiguration,
) {
  const current = new Set(base.permissions),
    selected = new Set(desired.permissions);
  const permissionOverrides: PermissionOverrides = {};
  for (const permission of new Set([...current, ...selected])) {
    if (current.has(permission) !== selected.has(permission))
      permissionOverrides[permission] = selected.has(permission);
  }
  const limitOverrides: LimitValues = {};
  for (const [key, value] of Object.entries(desired.limits)) {
    if ((base.limits[key] ?? null) !== value) limitOverrides[key] = value;
  }
  return { permissionOverrides, limitOverrides };
}

export function applyOverrides(
  base: PlanConfiguration,
  permissions: PermissionOverrides,
  limits: LimitValues,
): PlanConfiguration {
  const selected = new Set(base.permissions);
  for (const [key, value] of Object.entries(permissions))
    value ? selected.add(key) : selected.delete(key);
  return {
    permissions: [...selected].sort(),
    limits: { ...base.limits, ...limits },
  };
}

export function readLimitValues(value: unknown): LimitValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, limit]) =>
        limit === null || (Number.isSafeInteger(limit) && Number(limit) >= 0),
    ),
  ) as LimitValues;
}
export function readPermissionOverrides(value: unknown): PermissionOverrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, enabled]) => typeof enabled === "boolean"),
  ) as PermissionOverrides;
}

export function readAssignmentOverrides(
  permissionOverrides: unknown,
  limitOverrides: unknown,
  preserve: boolean,
) {
  return preserve
    ? {
        permissionOverrides: readPermissionOverrides(permissionOverrides),
        limitOverrides: readLimitValues(limitOverrides),
      }
    : { permissionOverrides: {}, limitOverrides: {} };
}

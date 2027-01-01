// Stable capability identifiers are shared by UI and server-side authorization.
// Labels and role grants are maintained in the database.
export const permissionKeys = [
  "overview:read",
  "users:read",
  "users:manage",
  "businesses:read",
  "businesses:manage",
  "administrators:manage",
  "roles:manage",
  "audit:read",
  "business_catalogue:read",
  "business_catalogue:manage",
  "plans:read",
  "plans:manage",
  "businesses:entitlements",
  "legal:read",
  "legal:edit",
  "legal:review",
  "legal:publish",
] as const;
export type AdminPermission = (typeof permissionKeys)[number];
export type RoleAccess = {
  key: string;
  label: string;
  permissions: AdminPermission[];
};
export type RoleOption = { key: string; label: string };

export function isAdminPermission(value: unknown): value is AdminPermission {
  return (
    typeof value === "string" &&
    (permissionKeys as readonly string[]).includes(value)
  );
}
export function isProtectedPermission(permission: AdminPermission) {
  return (
    permission === "administrators:manage" ||
    permission === "roles:manage" ||
    permission === "legal:publish"
  );
}

export function effectivePermissions(
  role: string,
  grants: readonly string[],
): AdminPermission[] {
  if (role === "admin") return [...permissionKeys];
  const allowed = new Set<AdminPermission>(
    grants
      .filter(isAdminPermission)
      .filter((permission) => !isProtectedPermission(permission)),
  );
  if (!allowed.has("users:read")) allowed.delete("users:manage");
  if (!allowed.has("legal:read")) {
    allowed.delete("legal:edit");
    allowed.delete("legal:review");
  }
  if (!allowed.has("businesses:read")) allowed.delete("businesses:manage");
  if (!allowed.has("business_catalogue:read"))
    allowed.delete("business_catalogue:manage");
  if (!allowed.has("plans:read")) {
    allowed.delete("plans:manage");
    allowed.delete("businesses:entitlements");
  }
  if (!allowed.has("businesses:read"))
    allowed.delete("businesses:entitlements");
  return permissionKeys.filter((permission) => allowed.has(permission));
}

export function hasAdminPermission(
  access: RoleAccess | null,
  permission: AdminPermission,
): boolean {
  return Boolean(access?.permissions.includes(permission));
}

export function invalidGrantCombination(
  grants: AdminPermission[],
): string | null {
  if (grants.includes("users:manage") && !grants.includes("users:read"))
    return "User management requires permission to view users.";
  if (
    (grants.includes("legal:edit") || grants.includes("legal:review")) &&
    !grants.includes("legal:read")
  )
    return "Editing or reviewing legal drafts requires permission to view them.";
  if (
    grants.includes("businesses:manage") &&
    !grants.includes("businesses:read")
  )
    return "Business management requires permission to view businesses.";
  if (
    grants.includes("business_catalogue:manage") &&
    !grants.includes("business_catalogue:read")
  )
    return "Catalogue management requires permission to view the catalogue.";
  if (grants.includes("plans:manage") && !grants.includes("plans:read"))
    return "Plan management requires permission to view plans.";
  if (
    grants.includes("businesses:entitlements") &&
    (!grants.includes("businesses:read") || !grants.includes("plans:read"))
  )
    return "Business entitlements require permission to view businesses and plans.";
  return null;
}

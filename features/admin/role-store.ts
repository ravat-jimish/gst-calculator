import { db } from "../../lib/db";
import type { Prisma } from "../../generated/prisma/client";
import { effectivePermissions, type RoleAccess } from "./permissions";

export async function readRoleAccess(
  role: string,
  client: Pick<Prisma.TransactionClient, "adminRoleDefinition"> = db,
): Promise<RoleAccess | null> {
  // Super Admin retains recovery access even if a role grant is removed.
  if (role === "admin")
    return {
      key: role,
      label: "Super Admin",
      permissions: effectivePermissions(role, []),
    };
  const record = await client.adminRoleDefinition.findUnique({
    where: { key: role },
    select: {
      key: true,
      label: true,
      grants: { select: { featureKey: true } },
    },
  });
  if (!record) return null;
  return {
    key: record.key,
    label: record.label,
    permissions: effectivePermissions(
      record.key,
      record.grants.map((grant) => grant.featureKey),
    ),
  };
}

export async function listRoleOptions() {
  return db.adminRoleDefinition.findMany({
    select: { key: true, label: true },
    orderBy: { label: "asc" },
  });
}

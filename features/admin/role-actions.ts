"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "../../lib/db";
import { requireAdmin } from "./access";
import {
  invalidGrantCombination,
  isAdminPermission,
  isProtectedPermission,
  type AdminPermission,
} from "./permissions";
import type { ManagementResult } from "./actions";

function result(message: string, success = false): ManagementResult {
  return { message, success };
}

export async function saveRole(
  key: string | null,
  _previous: ManagementResult,
  form: FormData,
): Promise<ManagementResult> {
  const actor = await requireAdmin("roles:manage");
  if (key === "admin") return result("Super Admin access is protected.");
  const label = String(form.get("label") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const selected = form.getAll("permissions");
  if (!label || label.length > 60 || description.length > 250)
    return result(
      "Enter a role name and a description of up to 250 characters.",
    );
  if (
    !selected.every(isAdminPermission) ||
    selected.some(isProtectedPermission)
  )
    return result("Select valid assignable permissions.");
  const permissions = [...new Set(selected as AdminPermission[])];
  const invalid = invalidGrantCombination(permissions);
  if (invalid) return result(invalid);
  const revision = form.get("revision");
  try {
    const error = await db.$transaction(
      async (tx) => {
        const currentActor = await tx.adminUser.findUnique({
          where: { id: actor.id },
          select: { role: true, banned: true },
        });
        if (currentActor?.role !== "admin" || currentActor.banned)
          return "You do not have permission to change roles.";
        const duplicate = await tx.adminRoleDefinition.findFirst({
          where: {
            label: { equals: label, mode: "insensitive" },
            ...(key ? { key: { not: key } } : {}),
          },
          select: { key: true },
        });
        if (duplicate) return "A role with this name already exists.";
        const roleKey = key ?? `role_${randomUUID()}`;
        const previous = key
          ? await tx.adminRoleDefinition.findUnique({
              where: { key },
              include: { grants: true },
            })
          : null;
        if (key && (!previous || previous.updatedAt.toISOString() !== revision))
          return "This role has changed. Refresh it before saving.";
        if (previous) {
          await tx.adminRoleDefinition.update({
            where: { key: roleKey },
            data: { label, description },
          });
          await tx.adminRoleGrant.deleteMany({ where: { roleKey } });
        } else
          await tx.adminRoleDefinition.create({
            data: { key: roleKey, label, description },
          });
        if (permissions.length)
          await tx.adminRoleGrant.createMany({
            data: permissions.map((featureKey) => ({ roleKey, featureKey })),
          });
        const old = previous?.grants.map((grant) => grant.featureKey) ?? [];
        const added = permissions.filter(
          (permission) => !old.includes(permission),
        );
        const removed = old.filter(
          (permission) => !permissions.includes(permission as AdminPermission),
        );
        const detail = `${label}${added.length ? ` · Granted: ${added.join(", ")}` : ""}${removed.length ? ` · Revoked: ${removed.join(", ")}` : ""}`;
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetId: roleKey,
            targetType: "role",
            action: previous ? "ROLE_UPDATED" : "ROLE_CREATED",
            detail,
          },
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (error) return result(error);
  } catch {
    return result("Could not save the role. Refresh and try again.");
  }
  revalidatePath("/admin", "layout");
  return result(
    key
      ? "Role updated. Permissions apply to subsequent requests."
      : "Role created. You can assign it to an administrator.",
    true,
  );
}

export async function saveFeature(
  key: string,
  _previous: ManagementResult,
  form: FormData,
): Promise<ManagementResult> {
  const actor = await requireAdmin("roles:manage");
  if (!isAdminPermission(key)) return result("Permission unavailable.");
  const label = String(form.get("label") ?? "").trim();
  const section = String(form.get("section") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (
    !label ||
    label.length > 100 ||
    !section ||
    section.length > 50 ||
    description.length > 250
  )
    return result(
      "Enter a label, group and a description of up to 250 characters.",
    );
  try {
    await db.$transaction(
      async (tx) => {
        const currentActor = await tx.adminUser.findUnique({
          where: { id: actor.id },
          select: { role: true, banned: true },
        });
        if (currentActor?.role !== "admin" || currentActor.banned)
          throw new Error("Permission changed.");
        await tx.adminFeature.update({
          where: { key },
          data: { label, section, description },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetId: key,
            targetType: "feature",
            action: "FEATURE_UPDATED",
            detail: label,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return result("Could not save this permission. Refresh and try again.");
  }
  revalidatePath("/admin", "layout");
  return result("Permission details saved.", true);
}

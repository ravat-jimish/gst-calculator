import { db } from "../../lib/db";
import { hasAdminPermission } from "./permissions";
import { readRoleAccess } from "./role-store";
import type { Prisma } from "../../generated/prisma/client";

export type ManagedTarget = "user" | "business" | "administrator";

function audit(
  tx: Prisma.TransactionClient,
  actorId: string,
  targetType: ManagedTarget,
  targetId: string,
  action: string,
  detail: string,
) {
  return tx.adminAuditLog.create({
    data: { actorId, targetType, targetId, action, detail },
  });
}

export async function changeCustomerStatus(
  actorId: string,
  id: string,
  suspend: boolean,
  reason: string,
) {
  return db.$transaction(
    async (tx) => {
      const actor = await tx.adminUser.findUnique({
        where: { id: actorId },
        select: { role: true, banned: true },
      });
      if (
        !actor ||
        actor.banned ||
        !hasAdminPermission(
          await readRoleAccess(actor.role, tx),
          "users:manage",
        )
      )
        return "You do not have permission to manage users.";
      const user = await tx.user.findUnique({
        where: { id },
        select: { suspendedAt: true },
      });
      if (!user) return "User unavailable.";
      if (Boolean(user.suspendedAt) === suspend)
        return suspend
          ? "User is already suspended."
          : "User is already active.";
      await tx.user.update({
        where: { id },
        data: {
          suspendedAt: suspend ? new Date() : null,
          suspensionReason: suspend ? reason : null,
        },
      });
      if (suspend) await tx.session.deleteMany({ where: { userId: id } });
      await audit(
        tx,
        actorId,
        "user",
        id,
        suspend ? "USER_SUSPENDED" : "USER_REACTIVATED",
        reason,
      );
      return null;
    },
    { isolationLevel: "Serializable" },
  );
}

export async function changeBusinessStatus(
  actorId: string,
  id: string,
  suspend: boolean,
  reason: string,
) {
  return db.$transaction(
    async (tx) => {
      const actor = await tx.adminUser.findUnique({
        where: { id: actorId },
        select: { role: true, banned: true },
      });
      if (
        !actor ||
        actor.banned ||
        !hasAdminPermission(
          await readRoleAccess(actor.role, tx),
          "businesses:manage",
        )
      )
        return "You do not have permission to manage businesses.";
      const business = await tx.business.findUnique({
        where: { id },
        select: { suspendedAt: true },
      });
      if (!business) return "Business unavailable.";
      if (Boolean(business.suspendedAt) === suspend)
        return suspend
          ? "Business is already suspended."
          : "Business is already active.";
      await tx.business.update({
        where: { id },
        data: {
          suspendedAt: suspend ? new Date() : null,
          suspensionReason: suspend ? reason : null,
        },
      });
      await audit(
        tx,
        actorId,
        "business",
        id,
        suspend ? "BUSINESS_SUSPENDED" : "BUSINESS_REACTIVATED",
        reason,
      );
      return null;
    },
    { isolationLevel: "Serializable" },
  );
}

export async function changeAdministrator(
  actorId: string,
  id: string,
  operation: "role" | "suspend" | "reactivate",
  reason: string,
  nextRole?: string,
) {
  if (actorId === id) return "Ask another Super Admin to manage your account.";
  return db.$transaction(
    async (tx) => {
      const actor = await tx.adminUser.findUnique({
        where: { id: actorId },
        select: { role: true, banned: true },
      });
      if (!actor || actor.role !== "admin" || actor.banned)
        return "You do not have permission to manage administrators.";
      const target = await tx.adminUser.findUnique({
        where: { id },
        select: { role: true, banned: true },
      });
      if (!target) return "Administrator unavailable.";
      if (
        operation === "role" &&
        (!nextRole ||
          !(await readRoleAccess(nextRole, tx)) ||
          nextRole === target.role)
      )
        return "Choose a different valid role.";
      if (operation !== "role" && target.banned === (operation === "suspend"))
        return "Administrator status is already current.";
      if (
        target.role === "admin" &&
        !target.banned &&
        (operation === "suspend" ||
          (operation === "role" && nextRole !== "admin"))
      ) {
        if (
          (await tx.adminUser.count({
            where: { role: "admin", banned: false },
          })) <= 1
        )
          return "At least one active Super Admin is required.";
      }
      const data =
        operation === "role"
          ? { role: nextRole! }
          : {
              banned: operation === "suspend",
              banReason: operation === "suspend" ? reason : null,
              banExpires: null,
            };
      await tx.adminUser.update({ where: { id }, data });
      await tx.adminSession.deleteMany({ where: { userId: id } });
      await audit(
        tx,
        actorId,
        "administrator",
        id,
        operation === "role"
          ? "ADMIN_ROLE_CHANGED"
          : operation === "suspend"
            ? "ADMIN_SUSPENDED"
            : "ADMIN_REACTIVATED",
        operation === "role"
          ? `${target.role} → ${nextRole}${reason ? ": " + reason : ""}`
          : reason,
      );
      return null;
    },
    { isolationLevel: "Serializable" },
  );
}

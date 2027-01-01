import type { Prisma } from "@/generated/prisma/client";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { adminAuthConfigured, getAdminAuth } from "./auth";
import { hasAdminPermission, type AdminPermission } from "./permissions";
import { readRoleAccess } from "./role-store";
import { db } from "../../lib/db";

export const getAdminSession = cache(async () => {
  if (!adminAuthConfigured()) return null;
  const session = await getAdminAuth().api.getSession({
    headers: await headers(),
  });
  if (!session) return null;
  const user = await db.adminUser.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      banned: true,
      emailVerified: true,
      twoFactorEnabled: true,
    },
  });
  if (!user || user.banned || !user.emailVerified) return null;
  const access = await readRoleAccess(user.role);
  if (!access) return null;
  return {
    user: { ...user, access },
    verified: user.twoFactorEnabled && session.session.mfaVerified === true,
  };
});

export async function requireAdmin(permission?: AdminPermission) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (!session.verified)
    redirect(
      session.user.twoFactorEnabled ? "/admin/login" : "/admin/security",
    );
  if (permission && !hasAdminPermission(session.user.access, permission))
    redirect("/admin/access-denied");
  return session.user;
}

export async function requireCurrentPermission(
  tx: Prisma.TransactionClient,
  actorId: string,
  permission: AdminPermission,
) {
  const actor = await tx.adminUser.findUnique({
    where: { id: actorId },
    select: { role: true, banned: true },
  });
  if (
    !actor ||
    actor.banned ||
    !hasAdminPermission(await readRoleAccess(actor.role, tx), permission)
  )
    throw new Error("Permission changed. Refresh and try again.");
}

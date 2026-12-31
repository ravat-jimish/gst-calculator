"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "./access";
import { getAdminAuth } from "./auth";
import { db } from "../../lib/db";
import { type AdminPermission } from "./permissions";
import { readRoleAccess } from "./role-store";
import {
  changeCustomerStatus,
  changeBusinessStatus,
  changeAdministrator,
  type ManagedTarget,
} from "./management";

export async function createAdministrator(_previous: string, form: FormData) {
  const actor = await requireAdmin("administrators:manage");
  const name = String(form.get("name") || "").trim();
  const email = String(form.get("email") || "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") || "");
  const role = form.get("role");
  if (typeof role !== "string" || !(await readRoleAccess(role)))
    return "Select a valid role.";
  if (
    !name ||
    name.length > 100 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    password.length < 12 ||
    password.length > 128
  )
    return "Enter a name, email and a password of 12–128 characters.";
  if (await db.adminUser.findUnique({ where: { email }, select: { id: true } }))
    return "An administrator with this email already exists.";
  try {
    const context = await getAdminAuth().$context;
    const hashedPassword = await context.password.hash(password);
    await db.$transaction(
      async (tx) => {
        const currentActor = await tx.adminUser.findUnique({
          where: { id: actor.id },
          select: { role: true, banned: true },
        });
        if (
          currentActor?.role !== "admin" ||
          currentActor.banned ||
          !(await readRoleAccess(role, tx))
        )
          throw new Error("Permission or role changed.");
        // Credential records use the same Better Auth password hash and provider format.
        const id = randomUUID();
        await tx.adminUser.create({
          data: {
            id,
            name,
            email,
            role,
            emailVerified: true,
            accounts: {
              create: {
                id: randomUUID(),
                accountId: id,
                providerId: "credential",
                password: hashedPassword,
              },
            },
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            action: "ADMIN_CREATED",
            targetType: "administrator",
            targetId: id,
            detail: `Role: ${role}`,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Unable to create the administrator. Check the details and try again.";
  }
  revalidatePath("/admin/administrators");
  return "Administrator created. They must set up an authenticator on first sign-in.";
}

export type ManagementResult = { message: string; success: boolean };
const permissions: Record<ManagedTarget, AdminPermission> = {
  user: "users:manage",
  business: "businesses:manage",
  administrator: "administrators:manage",
};

export async function manageAccount(
  target: ManagedTarget,
  id: string,
  _previous: ManagementResult,
  form: FormData,
): Promise<ManagementResult> {
  if (!Object.hasOwn(permissions, target))
    return { message: "Invalid record.", success: false };
  const actor = await requireAdmin(permissions[target]);
  const operation = form.get("operation");
  const reason = String(form.get("reason") ?? "").trim();
  const role = form.get("role");
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 200 ||
    reason.length > 300 ||
    (operation !== "role" &&
      operation !== "suspend" &&
      operation !== "reactivate") ||
    (operation === "role" &&
      (target !== "administrator" || typeof role !== "string")) ||
    (operation === "suspend" && !reason)
  )
    return {
      message: "Check the action and enter a reason (up to 300 characters).",
      success: false,
    };
  try {
    const error =
      target === "user"
        ? await changeCustomerStatus(
            actor.id,
            id,
            operation === "suspend",
            reason,
          )
        : target === "business"
          ? await changeBusinessStatus(
              actor.id,
              id,
              operation === "suspend",
              reason,
            )
          : await changeAdministrator(
              actor.id,
              id,
              operation,
              reason,
              typeof role === "string" ? role : undefined,
            );
    if (error) return { message: error, success: false };
    revalidatePath("/admin", "layout");
    return {
      message:
        operation === "role"
          ? "Role updated. The administrator must sign in again."
          : operation === "suspend"
            ? "Access suspended."
            : "Access restored.",
      success: true,
    };
  } catch {
    return {
      message: "The action could not be saved. Refresh and try again.",
      success: false,
    };
  }
}

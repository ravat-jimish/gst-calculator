import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { readRoleAccess } from "../role-store";
import { hasAdminPermission, type AdminPermission } from "../permissions";
import {
  applyOverrides,
  readLimitValues,
  readPermissionOverrides,
  type LimitValues,
  type PlanView,
  type PermissionOverrides,
} from "./configuration";

export const planInclude = {
  permissions: { select: { permissionKey: true } },
  limits: { select: { limitKey: true, value: true } },
} as const;
type PlanRecord = Prisma.SubscriptionPlanGetPayload<{
  include: typeof planInclude;
}>;

export function toPlanView(plan: PlanRecord): PlanView {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    billingInterval: plan.billingInterval,
    pricePaise: plan.pricePaise,
    active: plan.active,
    customerVisible: plan.customerVisible,
    revision: plan.revision,
    permissions: plan.permissions.map((row) => row.permissionKey).sort(),
    limits: Object.fromEntries(
      plan.limits.map((row) => [row.limitKey, row.value]),
    ),
  };
}

export async function catalogue(
  client: Pick<
    Prisma.TransactionClient,
    "businessFeature" | "businessLimitDefinition"
  > = db,
) {
  const [features, limits] = await Promise.all([
    client.businessFeature.findMany({
      orderBy: [{ section: "asc" }, { label: "asc" }],
      select: {
        key: true,
        label: true,
        section: true,
        description: true,
        permissions: {
          orderBy: { label: "asc" },
          select: { key: true, label: true, description: true, planned: true },
        },
      },
    }),
    client.businessLimitDefinition.findMany({
      orderBy: [{ scope: "asc" }, { label: "asc" }],
      select: {
        key: true,
        label: true,
        description: true,
        unit: true,
        scope: true,
        period: true,
      },
    }),
  ]);
  return { features, limits };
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

export function snapshot(
  plan: PlanView,
  permissionOverrides: PermissionOverrides = {},
  limitOverrides: LimitValues = {},
) {
  const effective = applyOverrides(plan, permissionOverrides, limitOverrides);
  return {
    planRevision: plan.revision,
    planSnapshot: {
      name: plan.name,
      billingInterval: plan.billingInterval,
      pricePaise: plan.pricePaise,
      active: plan.active,
    },
    permissionKeys: effective.permissions,
    limits: effective.limits,
    permissionOverrides,
    limitOverrides,
    customized:
      Object.keys(permissionOverrides).length > 0 ||
      Object.keys(limitOverrides).length > 0,
  };
}

export async function refreshAssignedBusinesses(
  tx: Prisma.TransactionClient,
  plan: PlanView,
) {
  await tx.planUpgradeRequest.deleteMany({
    where: {
      OR: [
        { planId: plan.id },
        { business: { entitlement: { planId: plan.id } } },
      ],
    },
  });
  await tx.businessEntitlement.updateMany({
    where: { planId: plan.id, customized: false },
    data: snapshot(plan),
  });
  const customized = await tx.businessEntitlement.findMany({
    where: { planId: plan.id, customized: true },
    select: {
      businessId: true,
      permissionOverrides: true,
      limitOverrides: true,
    },
  });
  for (const row of customized) {
    await tx.businessEntitlement.update({
      where: { businessId: row.businessId },
      data: snapshot(
        plan,
        readPermissionOverrides(row.permissionOverrides),
        readLimitValues(row.limitOverrides),
      ),
    });
  }
}

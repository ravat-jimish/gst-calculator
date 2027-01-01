import { todayInIndia } from "@/lib/period";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { readLimitValues } from "@/features/admin/billing/configuration";
import { planInclude, toPlanView } from "@/features/admin/billing/store";
import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";

import {
  isAllowedDuringPendingAgreement,
  permits,
  type BusinessAccess,
} from "./permissions";
import { effectiveDpaPolicy } from "@/features/legal/consent";
import {
  billingStatus,
  isPastDue,
} from "@/features/subscription/billing-policy";
export { permits, invoicePermission } from "./permissions";
export async function accessFor(
  businessId: string,
  userId: string,
  tx: Prisma.TransactionClient = db,
) {
  if (typeof businessId !== "string" || !businessId) return null;
  const dpa = await effectiveDpaPolicy(tx);
  const business = await tx.business.findFirst({
    where: {
      id: businessId,
      suspendedAt: null,
      owner: { suspendedAt: null, deletionScheduledAt: null },
      OR: [
        { ownerId: userId },
        {
          members: {
            some: {
              userId,
              status: "ACTIVE",
              user: { deletionScheduledAt: null },
            },
          },
        },
      ],
    },
    include: {
      entitlement: { include: { plan: { select: { name: true } } } },
      members: { where: { userId, status: "ACTIVE" }, include: { role: true } },
      owner: {
        select: {
          emailVerified: true,
          billingAccount: {
            select: {
              renewalAt: true,
              plan: { select: { billingInterval: true } },
            },
          },
        },
      },
    },
  });
  if (!business) return null;
  const owner = business.ownerId === userId;
  const acceptance = dpa
    ? await tx.businessLegalAcceptance.findUnique({
        where: {
          businessId_version: { businessId, version: dpa.version },
        },
        select: { businessId: true },
      })
    : null;
  const agreementPending =
    !!dpa && (!business.owner.emailVerified || !acceptance);
  const ownerBillingStatus = billingStatus(
    business.owner.billingAccount?.plan?.billingInterval ?? null,
    business.owner.billingAccount?.renewalAt ?? null,
  );
  const billingPastDue = isPastDue(ownerBillingStatus);
  const roleKeys = business.members[0]?.role.permissionKeys ?? [];
  const planKeys = business.entitlement?.permissionKeys;
  let permissions = owner
    ? (planKeys ?? null)
    : roleKeys.filter((key) => !planKeys || planKeys.includes(key));
  if (agreementPending || billingPastDue) {
    const unrestrictedKeys =
      permissions ??
      (
        await tx.businessPermission.findMany({
          where: { planned: false },
          select: { key: true },
        })
      ).map(({ key }) => key);
    permissions = unrestrictedKeys.filter(isAllowedDuringPendingAgreement);
  }
  const access: BusinessAccess = {
    owner,
    permissions,
    limits: readLimitValues(business.entitlement?.limits),
    plan: business.entitlement?.plan.name ?? null,
    agreementPending,
    billingPastDue,
  };
  return { business, access };
}

export async function sessionAccess(businessId: string, permission?: string) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return null;
  const result = await accessFor(businessId, session.user.id);
  if (!result || (permission && !permits(result.access, permission)))
    return null;
  return { ...result, actorId: session.user.id };
}

export function usageMonth() {
  return todayInIndia().slice(0, 7);
}

export async function businessAllowance(
  tx: Prisma.TransactionClient,
  ownerId: string,
) {
  const account = await tx.billingAccount.findUnique({
    where: { ownerId },
    include: {
      plan: { include: planInclude },
      owner: { select: { _count: { select: { businesses: true } } } },
    },
  });
  const plan = account?.plan ? toPlanView(account.plan) : null;
  if (account && !account.reviewRequired) {
    const paidStatus = billingStatus(
      account.plan?.billingInterval ?? null,
      account.renewalAt,
    );
    return {
      account,
      plan,
      used: account.owner._count.businesses,
      limit: plan?.limits.businesses ?? null,
      canCreate:
        !isPastDue(paidStatus) &&
        (!plan || plan.permissions.includes("business.create")),
    };
  }
  // Legacy accounts under review retain their strictest registration allowance.
  const owned = await tx.business.findMany({
    where: { ownerId },
    select: { entitlement: { select: { permissionKeys: true, limits: true } } },
  });
  let limit: number | null = null;
  let canCreate = true;
  for (const { entitlement } of owned) {
    if (!entitlement) continue;
    if (!entitlement.permissionKeys.includes("business.create"))
      canCreate = false;
    const cap = readLimitValues(entitlement.limits).businesses;
    if (cap != null && (limit === null || cap < limit)) limit = cap;
  }
  return { account, plan, used: owned.length, limit, canCreate };
}

export async function consumeMonthly(
  tx: Prisma.TransactionClient,
  businessId: string,
  access: BusinessAccess,
  key: string,
  amount = 1,
) {
  const limit = access.limits[key];
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 1000000 ||
    (limit != null && limit < amount)
  )
    return false;
  const periodKey = usageMonth();
  const where = {
    businessId_limitKey_periodKey: { businessId, limitKey: key, periodKey },
  };
  const counter = await tx.businessUsageCounter.findUnique({ where });
  if (limit != null && (counter?.used ?? 0n) + BigInt(amount) > BigInt(limit))
    return false;
  await tx.businessUsageCounter.upsert({
    where,
    create: { businessId, limitKey: key, periodKey, used: BigInt(amount) },
    update: { used: { increment: amount } },
  });
  return true;
}

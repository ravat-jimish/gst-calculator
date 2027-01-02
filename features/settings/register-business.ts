import {
  planInclude,
  snapshot,
  toPlanView,
} from "@/features/admin/billing/store";
import { businessAllowance } from "@/features/business-team/access";
import type { Prisma } from "@/generated/prisma/client";
import { cachedBusinessSelect } from "@/lib/ledger-data";
import type { InvoicePreferences } from "@/features/invoices/domain/invoice";
import type { BusinessDetails } from "@/lib/business";
import { defaultAccounts } from "@/features/payments/accounts/model";

export async function registerBusiness(
  tx: Prisma.TransactionClient,
  ownerId: string,
  data: Omit<BusinessDetails, "id">,
  preferences?: InvoicePreferences,
) {
  const owner = await tx.user.findUnique({
    where: { id: ownerId },
    select: { deletionScheduledAt: true },
  });
  if (!owner || owner.deletionScheduledAt) return null;
  const allowance = await businessAllowance(tx, ownerId);
  if (
    !allowance.canCreate ||
    (allowance.limit !== null && allowance.used >= allowance.limit)
  )
    return null;

  let plan = allowance.plan;
  if (!allowance.account && allowance.used === 0) {
    const free = await tx.subscriptionPlan.findFirst({
      where: {
        id: "plan_free",
        active: true,
        customerVisible: true,
        billingInterval: "FREE",
        pricePaise: 0,
      },
      include: planInclude,
    });
    if (free) {
      plan = toPlanView(free);
      if (
        plan.limits.businesses === 0 ||
        !plan.permissions.includes("business.create")
      )
        return null;
    }
  }
  if (
    preferences &&
    plan &&
    (!plan.permissions.includes("gst.settings.edit") ||
      !plan.permissions.includes("invoice.settings.template.edit"))
  )
    return null;
  await tx.billingAccount.upsert({
    where: { ownerId },
    create: {
      ownerId,
      planId: plan?.id,
      reviewRequired: allowance.used > 0,
    },
    update: { updatedAt: new Date() },
  });
  await tx.planUpgradeRequest.deleteMany({
    where: { accountOwnerId: ownerId },
  });
  return tx.business.create({
    data: {
      ...data,
      paymentAccounts: { create: defaultAccounts },
      ...(preferences && { invoicePreferences: preferences }),
      ownerId,
      ...(plan && {
        entitlement: { create: { planId: plan.id, ...snapshot(plan) } },
      }),
    },
    select: cachedBusinessSelect,
  });
}

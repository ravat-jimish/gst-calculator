"use server";

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import {
  catalogue,
  planInclude,
  toPlanView,
  snapshot,
} from "@/features/admin/billing/store";
import { upgradeRestriction } from "./upgrade";
import { revalidatePath } from "next/cache";
import {
  accessFor,
  businessAllowance,
  usageMonth,
} from "@/features/business-team/access";
import { documentBytes } from "./storage";

const monthlyKeys = [
  "monthly_invoices",
  "monthly_report_exports",
  "monthly_barcode_labels",
  "monthly_gstr2b_imports",
];

export async function loadSubscription(businessId: string) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId) return null;

  return db.$transaction(
    async (tx) => {
      const context = await accessFor(businessId, session.user.id, tx);
      if (!context) return null;
      const { business, access } = context;
      const assignment = business.entitlement;
      const snapshot = assignment?.planSnapshot;
      const plan =
        snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
          ? snapshot
          : null;
      const [{ features, limits }, available, pending] = await Promise.all([
        catalogue(tx),
        tx.subscriptionPlan.findMany({
          where: { active: true, customerVisible: true },
          include: planInclude,
          orderBy: [{ pricePaise: "asc" }, { name: "asc" }],
        }),
        access.owner
          ? tx.planUpgradeRequest.findUnique({
              where: { businessId },
              select: { planId: true, createdAt: true },
            })
          : null,
      ]);
      const permitted =
        access.permissions === null ? null : new Set(access.permissions);
      const featureList = features
        .map((feature) => ({
          key: feature.key,
          label: feature.label,
          section: feature.section,
          actions: feature.permissions.map((permission) => ({
            label: permission.label,
            key: permission.key,
            planned: permission.planned,
            enabled:
              !permission.planned &&
              (!permitted || permitted.has(permission.key)),
          })),
        }))
        .filter((feature) => feature.actions.length);
      const summary = {
        name: access.plan,
        planId: assignment?.planId ?? null,
        assignmentRevision: assignment?.updatedAt.toISOString() ?? "",
        pending: pending
          ? {
              planId: pending.planId,
              createdAt: pending.createdAt.toISOString(),
            }
          : null,
        plans: available.map(toPlanView),
        limits,
        owner: access.owner,
        customized: assignment?.customized ?? false,
        interval:
          typeof plan?.billingInterval === "string"
            ? plan.billingInterval
            : null,
        pricePaise:
          access.owner && typeof plan?.pricePaise === "number"
            ? plan.pricePaise
            : null,
        features: featureList,
        month: usageMonth(),
      };
      if (!access.owner)
        return { ...summary, usage: [], currentLimits: access.limits };

      const master = {
        userId: business.ownerId,
        OR: [{ teamBusinessId: businessId }, { teamBusinessId: null }],
      };
      const [
        registrations,
        employees,
        drafts,
        parties,
        items,
        bytes,
        counters,
      ] = await Promise.all([
        businessAllowance(tx, business.ownerId),
        tx.businessMember.count({
          where: { businessId, status: { in: ["ACTIVE", "INVITED"] } },
        }),
        tx.builtInvoice.count({ where: { businessId, status: "draft" } }),
        tx.tradingParty.groupBy({
          by: ["kind"],
          where: master,
          _count: { _all: true },
        }),
        tx.catalogItem.count({ where: master }),
        documentBytes(tx, businessId),
        tx.businessUsageCounter.findMany({
          where: {
            businessId,
            periodKey: summary.month,
            limitKey: { in: monthlyKeys },
          },
          select: { limitKey: true, used: true },
        }),
      ]);
      const used: Record<string, number> = {
        businesses: registrations.used,
        employees: employees + 1,
        active_drafts: drafts,
        customers:
          parties.find((party) => party.kind === "CUSTOMER")?._count._all ?? 0,
        suppliers:
          parties.find((party) => party.kind === "SUPPLIER")?._count._all ?? 0,
        inventory_items: items,
        document_storage_mb: bytes / (1024 * 1024),
      };
      for (const key of monthlyKeys)
        used[key] = Number(
          counters.find((row) => row.limitKey === key)?.used ?? 0n,
        );
      return {
        ...summary,
        currentLimits: {
          ...access.limits,
          businesses: registrations.limit,
        } as Record<string, number | null>,
        usage: limits.map((limit) => ({
          ...limit,
          limit:
            limit.key === "businesses"
              ? registrations.limit
              : (access.limits[limit.key] ?? null),
          used: used[limit.key] ?? null,
          blocked: limit.key === "businesses" && !registrations.canCreate,
        })),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function changePlan(
  businessId: string,
  planId: string,
  revision: number,
  assignmentRevision: string,
  cancelRequest?: string,
) {
  const session = await getCustomerSession({ headers: await headers() });
  if (
    !session ||
    typeof businessId !== "string" ||
    typeof planId !== "string" ||
    !Number.isSafeInteger(revision)
  )
    return "Sign in and select a valid plan.";
  try {
    const error = await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        if (!context?.access.owner)
          return "Only the business owner can change the plan.";
        const { business, access } = context;
        const assignment = business.entitlement;
        if ((assignment?.updatedAt.toISOString() ?? "") !== assignmentRevision)
          return "Your current plan changed. Refresh and compare again.";
        const request = await tx.planUpgradeRequest.findUnique({
          where: { businessId },
        });
        if (cancelRequest !== undefined) {
          if (
            !request ||
            request.planId !== planId ||
            request.createdAt.toISOString() !== cancelRequest
          )
            return "The request changed. Refresh to see its status.";
          await tx.planUpgradeRequest.delete({ where: { businessId } });
          return null;
        }
        if (request)
          return "An upgrade is already pending. Refresh to see its status.";
        const record = await tx.subscriptionPlan.findFirst({
          where: { id: planId, active: true, customerVisible: true, revision },
          include: planInclude,
        });
        if (!record)
          return "The plan changed or is unavailable. Refresh to compare again.";
        const plan = toPlanView(record);
        const restriction = upgradeRestriction(
          plan,
          assignment?.planId,
          access.permissions,
          access.limits,
        );
        if (restriction) return restriction;
        if (plan.billingInterval !== "FREE") {
          await tx.planUpgradeRequest.create({
            data: {
              businessId,
              planId,
              planRevision: revision,
              assignmentRevision,
            },
          });
          return null;
        }
        const data = { planId, ...snapshot(plan) };
        await tx.businessEntitlement.upsert({
          where: { businessId },
          create: { businessId, ...data },
          update: data,
        });
        await tx.businessTeamAudit.create({
          data: {
            businessId,
            actorId: session.user.id,
            action: "Plan activated",
            detail: plan.name,
          },
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (!error) {
      revalidatePath("/admin", "layout");
      revalidatePath("/settings/subscription");
    }
    return error;
  } catch {
    return "Could not confirm the change. Refresh to check the latest status.";
  }
}

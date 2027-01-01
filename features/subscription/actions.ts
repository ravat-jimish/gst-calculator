"use server";

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import {
  catalogue,
  planInclude,
  toPlanView,
  assignOwnerPlan,
} from "@/features/admin/billing/store";
import { upgradeRestriction } from "./upgrade";
import { revalidatePath } from "next/cache";
import {
  accessFor,
  businessAllowance,
  usageMonth,
} from "@/features/business-team/access";
import { documentBytes } from "./storage";
import { billingGraceEndsAt, billingStatus } from "./billing-policy";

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
      const registrations = access.owner
        ? await businessAllowance(tx, business.ownerId)
        : null;
      const account = registrations?.account;
      const currentBillingStatus = billingStatus(
        account?.plan?.billingInterval ?? null,
        account?.renewalAt ?? null,
      );
      const { features, limits } = await catalogue(tx);
      const available = await tx.subscriptionPlan.findMany({
        where: { active: true, customerVisible: true },
        include: planInclude,
        orderBy: [{ pricePaise: "asc" }, { name: "asc" }],
      });
      const pending = access.owner
        ? await tx.planUpgradeRequest.findUnique({
            where: { accountOwnerId: business.ownerId },
            select: { planId: true, createdAt: true },
          })
        : null;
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
        name: registrations?.plan?.name ?? access.plan,
        planId: registrations?.plan?.id ?? assignment?.planId ?? null,
        assignmentRevision: account?.updatedAt.toISOString() ?? "",
        reviewRequired: access.owner && (!account || account.reviewRequired),
        billing: {
          status: access.owner
            ? currentBillingStatus
            : access.billingPastDue
              ? "past_due"
              : null,
          pastDue: access.billingPastDue ?? false,
          renewalAt: account?.renewalAt?.toISOString().slice(0, 10) ?? null,
          graceEndsAt: billingGraceEndsAt(account?.renewalAt ?? null),
        },
        businessCount: registrations?.used ?? 0,
        accountPlan: registrations?.plan ?? null,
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
        pricePaise: registrations?.plan?.pricePaise ?? null,
        features: featureList,
        month: usageMonth(),
      };
      if (!registrations)
        return { ...summary, usage: [], currentLimits: access.limits };

      const master = {
        userId: business.ownerId,
        OR: [{ teamBusinessId: businessId }, { teamBusinessId: null }],
      };
      const employees = await tx.businessMember.count({
        where: {
          businessId,
          OR: [
            { status: "ACTIVE" },
            { status: "INVITED", expiresAt: { gt: new Date() } },
          ],
        },
      });
      const drafts = await tx.builtInvoice.count({
        where: { businessId, status: "draft" },
      });
      const parties = await tx.tradingParty.groupBy({
        by: ["kind"],
        where: master,
        _count: { _all: true },
      });
      const items = await tx.catalogItem.count({ where: master });
      const bytes = await documentBytes(tx, businessId);
      const counters = await tx.businessUsageCounter.findMany({
        where: {
          businessId,
          periodKey: summary.month,
          limitKey: { in: monthlyKeys },
        },
        select: { limitKey: true, used: true },
      });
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
    { isolationLevel: "RepeatableRead", timeout: 8_000 },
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
        if (context.access.agreementPending)
          return "Accept the required business DPA before changing the plan.";
        const { business } = context;
        const { account, plan: current } = await businessAllowance(
          tx,
          business.ownerId,
        );
        if (!account || account.reviewRequired)
          return "Your account needs an administrator review before changing plans.";
        if (account.updatedAt.toISOString() !== assignmentRevision)
          return "Your current plan changed. Refresh and compare again.";
        const request = await tx.planUpgradeRequest.findUnique({
          where: { accountOwnerId: business.ownerId },
        });
        if (cancelRequest !== undefined) {
          if (
            !request ||
            request.planId !== planId ||
            request.createdAt.toISOString() !== cancelRequest
          )
            return "The request changed. Refresh to see its status.";
          await tx.planUpgradeRequest.delete({
            where: { accountOwnerId: business.ownerId },
          });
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
        const status = billingStatus(
          account.plan?.billingInterval ?? null,
          account.renewalAt,
        );
        const restriction = upgradeRestriction(
          plan,
          current?.id,
          plan.id === current?.id &&
            (status === "grace" || status === "past_due"),
        );
        if (restriction) return restriction;
        if (plan.billingInterval !== "FREE") {
          await tx.planUpgradeRequest.create({
            data: {
              businessId,
              accountOwnerId: business.ownerId,
              planId,
              planRevision: revision,
              assignmentRevision,
            },
          });
          return null;
        }
        const problem = await assignOwnerPlan(tx, business.ownerId, plan);
        if (problem) return problem;
        const businessCount = await tx.business.count({
          where: { ownerId: business.ownerId },
        });
        await tx.businessTeamAudit.create({
          data: {
            businessId,
            actorId: session.user.id,
            action: "Plan activated",
            detail: `${plan.name} · ${businessCount} businesses`,
          },
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (!error) {
      revalidatePath("/", "layout");
    }
    return error;
  } catch {
    return "Could not confirm the change. Refresh to check the latest status.";
  }
}

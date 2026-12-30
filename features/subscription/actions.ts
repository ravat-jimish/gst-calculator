"use server";

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import { catalogue } from "@/features/admin/billing/store";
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
      const { features, limits } = await catalogue(tx);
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
      if (!access.owner) return { ...summary, usage: [] };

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

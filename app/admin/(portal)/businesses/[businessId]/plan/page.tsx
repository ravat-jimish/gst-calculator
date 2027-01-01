import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import { catalogue } from "@/features/admin/billing/store";
import { readLimitValues } from "@/features/admin/billing/configuration";
import { BusinessPlanEditor } from "@/features/admin/billing/plan-editor";
import { BillingOperations } from "@/features/admin/billing/operations";
import { billingStatus } from "@/features/subscription/billing-policy";

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const actor = await requireAdmin("businesses:read");
  await requireAdmin("plans:read");
  const { businessId } = await params;
  const [business, plans, { features, limits }] = await Promise.all([
    db.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        name: true,
        gstin: true,
        owner: {
          select: {
            id: true,
            name: true,
            email: true,
            businesses: {
              orderBy: { name: "asc" },
              select: {
                name: true,
                entitlement: {
                  select: {
                    customized: true,
                    plan: { select: { name: true } },
                  },
                },
                upgradeRequest: {
                  select: { plan: { select: { name: true } } },
                },
              },
            },
            billingAccount: {
              include: {
                plan: { select: { billingInterval: true } },
                upgradeRequest: {
                  select: {
                    planId: true,
                    createdAt: true,
                    plan: {
                      select: {
                        name: true,
                        pricePaise: true,
                        billingInterval: true,
                      },
                    },
                  },
                },
              },
            },
            billingPayments: {
              orderBy: { paidAt: "desc" },
              take: 30,
              include: {
                refunds: {
                  orderBy: { createdAt: "asc" },
                  select: {
                    id: true,
                    amountPaise: true,
                    refundReference: true,
                    note: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
        entitlement: {
          select: {
            planId: true,
            planRevision: true,
            permissionKeys: true,
            limits: true,
            customized: true,
            updatedAt: true,
            plan: { select: { name: true } },
          },
        },
      },
    }),
    db.subscriptionPlan.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        active: true,
        billingInterval: true,
        pricePaise: true,
      },
    }),
    catalogue(),
  ]);
  if (!business) notFound();
  const record = business.entitlement;
  const account = business.owner.billingAccount;
  const request = account?.upgradeRequest;
  const owned = business.owner.businesses;
  const assignment = record
    ? {
        planId: record.planId,
        planName: record.plan.name,
        revision: record.updatedAt.toISOString(),
        planRevision: record.planRevision,
        customized: record.customized,
        permissions: record.permissionKeys,
        limits: readLimitValues(record.limits),
      }
    : null;
  return (
    <>
      <Link
        className="admin-back-link"
        href={`/admin/businesses/${encodeURIComponent(business.id)}`}
      >
        ← Back to business
      </Link>
      <div className="admin-page-heading">
        <div>
          <h1>{business.name}</h1>
          <p className="admin-muted">
            {business.gstin} · Subscription configuration
          </p>
        </div>
        {hasAdminPermission(actor.access, "plans:manage") &&
          hasAdminPermission(actor.access, "businesses:entitlements") && (
            <Link
              className="admin-button-link"
              href={{
                pathname: "/admin/plans/new",
                query: { business: business.id },
              }}
            >
              Create custom plan
            </Link>
          )}
      </div>
      <section className="admin-card admin-config-section">
        <h2>
          {business.owner.name} · {owned.length}{" "}
          {owned.length === 1 ? "business" : "businesses"}
        </h2>
        {account?.reviewRequired && (
          <p role="alert">
            Review the existing plans and requests below. Applying one plan
            resolves this account and closes all listed requests.
          </p>
        )}
        {owned.map((row, index) => (
          <p key={index}>
            {row.name} · {row.entitlement?.plan.name ?? "Unassigned"}
            {row.entitlement?.customized && " · Customized"}
            {account?.reviewRequired &&
              row.upgradeRequest &&
              " · Requested " + row.upgradeRequest.plan.name}
          </p>
        ))}
      </section>
      {request && (
        <section className="admin-card admin-config-section">
          <h2>Pending upgrade request</h2>
          <p>
            {request.plan.name} · ₹{(request.plan.pricePaise ?? 0) / 100} ·{" "}
            {request.plan.billingInterval} ·{" "}
            {request.createdAt.toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}
          </p>
          <p>
            Verify payment before applying the requested template. Applying a
            plan closes the request.
          </p>
        </section>
      )}
      <BusinessPlanEditor
        key={account?.updatedAt.toISOString() ?? "unassigned"}
        accountRevision={account?.updatedAt.toISOString() ?? ""}
        reviewRequired={!!account?.reviewRequired}
        businessId={business.id}
        request={
          request
            ? {
                planId: request.planId,
                revision: request.createdAt.toISOString(),
              }
            : null
        }
        plans={plans}
        assignment={assignment}
        features={features}
        limits={limits}
        readOnly={!hasAdminPermission(actor.access, "businesses:entitlements")}
      />
      <BillingOperations
        ownerId={business.owner.id}
        ownerName={business.owner.name}
        ownerEmail={business.owner.email}
        accountRevision={
          business.owner.billingAccount?.updatedAt.toISOString() ?? ""
        }
        currentPlanId={business.owner.billingAccount?.planId ?? null}
        renewalAt={
          business.owner.billingAccount?.renewalAt
            ?.toISOString()
            .slice(0, 10) ?? null
        }
        status={billingStatus(
          business.owner.billingAccount?.plan?.billingInterval ?? null,
          business.owner.billingAccount?.renewalAt ?? null,
        )}
        request={
          request
            ? {
                planId: request.planId,
                revision: request.createdAt.toISOString(),
              }
            : null
        }
        plans={plans}
        payments={business.owner.billingPayments}
        readOnly={!hasAdminPermission(actor.access, "businesses:entitlements")}
      />
    </>
  );
}

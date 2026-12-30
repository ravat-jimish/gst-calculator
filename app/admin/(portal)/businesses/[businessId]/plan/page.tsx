import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import { catalogue } from "@/features/admin/billing/store";
import { readLimitValues } from "@/features/admin/billing/configuration";
import { BusinessPlanEditor } from "@/features/admin/billing/plan-editor";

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
        upgradeRequest: {
          select: {
            planId: true,
            createdAt: true,
            plan: {
              select: { name: true, pricePaise: true, billingInterval: true },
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
      select: { id: true, name: true, active: true },
    }),
    catalogue(),
  ]);
  if (!business) notFound();
  const record = business.entitlement;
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
      {business.upgradeRequest && (
        <section className="admin-card admin-config-section">
          <h2>Pending upgrade request</h2>
          <p>
            {business.upgradeRequest.plan.name} · ₹
            {(business.upgradeRequest.plan.pricePaise ?? 0) / 100} ·{" "}
            {business.upgradeRequest.plan.billingInterval} ·{" "}
            {business.upgradeRequest.createdAt.toLocaleDateString("en-IN", {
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
        key={record?.updatedAt.toISOString() ?? "unassigned"}
        businessId={business.id}
        request={
          business.upgradeRequest
            ? {
                planId: business.upgradeRequest.planId,
                revision: business.upgradeRequest.createdAt.toISOString(),
              }
            : null
        }
        plans={plans}
        assignment={assignment}
        features={features}
        limits={limits}
        readOnly={!hasAdminPermission(actor.access, "businesses:entitlements")}
      />
    </>
  );
}

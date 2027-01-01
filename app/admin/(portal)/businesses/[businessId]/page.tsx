import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { ManagementForm } from "@/features/admin/management-form";
import { StatusBadge } from "@/features/admin/directory";
import { db } from "@/lib/db";

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const actor = await requireAdmin("businesses:read");
  const { businessId } = await params;
  const business = await db.business.findUnique({
    where: { id: businessId },
    select: {
      id: true,
      name: true,
      gstin: true,
      ownerName: true,
      address: true,
      constitution: true,
      suspendedAt: true,
      suspensionReason: true,
      owner: { select: { id: true, name: true, suspendedAt: true } },
      _count: {
        select: {
          builtInvoices: { where: { status: "saved" } },
          paymentReceipts: true,
          stockMovements: true,
        },
      },
    },
  });
  if (!business) notFound();
  const planAccess = hasAdminPermission(actor.access, "plans:read");
  const entitlement = planAccess
    ? await db.businessEntitlement.findUnique({
        where: { businessId: business.id },
        select: { customized: true, plan: { select: { name: true } } },
      })
    : null;
  return (
    <>
      <Link className="admin-back-link" href="/admin/businesses">
        ← Back to businesses
      </Link>
      <div className="admin-detail-title">
        <h1>{business.name}</h1>
        <StatusBadge suspended={!!business.suspendedAt} />
      </div>
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Posted invoices</span>
          <strong>{business._count.builtInvoices}</strong>
        </div>
        <div className="admin-card">
          <span>Payment receipts</span>
          <strong>{business._count.paymentReceipts}</strong>
        </div>
        <div className="admin-card">
          <span>Stock movements</span>
          <strong>{business._count.stockMovements}</strong>
        </div>
      </div>
      {planAccess && (
        <section className="admin-card">
          <div className="admin-page-heading">
            <div>
              <h2>Subscription plan</h2>
              <p>
                {entitlement?.plan.name ?? "Unassigned"}
                {entitlement?.customized ? " · Custom configuration" : ""}
              </p>
            </div>
            <Link
              className="admin-button-link"
              href={`/admin/businesses/${encodeURIComponent(business.id)}/plan`}
            >
              {hasAdminPermission(actor.access, "businesses:entitlements")
                ? "Manage plan"
                : "View plan"}
            </Link>
          </div>
        </section>
      )}
      <div className="admin-detail-grid">
        <section className="admin-card">
          <h2>Registration details</h2>
          <dl className="admin-details">
            <dt>GSTIN</dt>
            <dd>{business.gstin}</dd>
            <dt>Constitution</dt>
            <dd>{business.constitution || "—"}</dd>
            <dt>Owner name</dt>
            <dd>{business.ownerName || "—"}</dd>
            <dt>Registered address</dt>
            <dd>{business.address || "—"}</dd>
            <dt>Account owner</dt>
            <dd>
              {hasAdminPermission(actor.access, "users:read") ? (
                <Link
                  href={`/admin/users/${encodeURIComponent(business.owner.id)}`}
                >
                  {business.owner.name}
                </Link>
              ) : (
                business.owner.name
              )}
              {business.owner.suspendedAt && (
                <small className="admin-muted admin-block">
                  Owner suspended
                </small>
              )}
            </dd>
          </dl>
        </section>
        <section className="admin-card">
          <h2>Business access</h2>
          <p className="admin-muted">
            {business.suspendedAt
              ? `Suspended on ${business.suspendedAt.toLocaleDateString("en-IN")}.`
              : "Suspending this business removes access to its workspace while preserving its records and other businesses owned by the same user."}
          </p>
          {business.suspensionReason && <p>{business.suspensionReason}</p>}
          {hasAdminPermission(actor.access, "businesses:manage") && (
            <ManagementForm
              target="business"
              id={business.id}
              suspended={!!business.suspendedAt}
            />
          )}
        </section>
      </div>
    </>
  );
}

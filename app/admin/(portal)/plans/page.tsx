import { AdminLink as Link } from "@/features/admin/admin-link";
import { Copy, Plus } from "lucide-react";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import { billingIntervals } from "@/features/admin/billing/configuration";

export default async function Page() {
  const actor = await requireAdmin("plans:read");
  const canEdit = hasAdminPermission(actor.access, "plans:manage");
  const plans = await db.subscriptionPlan.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      billingInterval: true,
      pricePaise: true,
      active: true,
      revision: true,
      limits: {
        where: { limitKey: "monthly_invoices" },
        select: { value: true },
      },
      _count: { select: { permissions: true, billingAccounts: true } },
    },
  });
  return (
    <>
      <div className="admin-page-heading">
        <h1>Subscription plans</h1>
        {canEdit && (
          <Link
            className="admin-button-link admin-primary-link"
            href="/admin/plans/new"
          >
            <Plus size={17} /> Create plan
          </Link>
        )}
      </div>
      <p className="admin-muted">
        Configure reusable templates for business permissions and quotas.
        Customer-side enforcement and billing will be introduced separately.
      </p>
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Active plans</span>
          <strong>{plans.filter((plan) => plan.active).length}</strong>
        </div>
        <div className="admin-card">
          <span>Inactive plans</span>
          <strong>{plans.filter((plan) => !plan.active).length}</strong>
        </div>
        <div className="admin-card">
          <span>Subscribed owners</span>
          <strong>
            {plans.reduce((sum, plan) => sum + plan._count.billingAccounts, 0)}
          </strong>
        </div>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Price</th>
              <th>Monthly invoices</th>
              <th>Permissions</th>
              <th>Owners</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((plan) => (
              <tr key={plan.id}>
                <td>
                  <strong>{plan.name}</strong>
                  <small className="admin-muted admin-block">
                    Revision {plan.revision}
                  </small>
                </td>
                <td>
                  {plan.pricePaise === null
                    ? "Unpriced"
                    : `₹${(plan.pricePaise / 100).toLocaleString("en-IN")}`}
                  <small className="admin-muted admin-block">
                    {billingIntervals[
                      plan.billingInterval as keyof typeof billingIntervals
                    ] ?? plan.billingInterval}
                  </small>
                </td>
                <td>
                  {plan.limits.length
                    ? (plan.limits[0].value ?? "Unlimited")
                    : "—"}
                </td>
                <td>{plan._count.permissions}</td>
                <td>{plan._count.billingAccounts}</td>
                <td>
                  <span
                    className={`admin-status ${plan.active ? "is-active" : "is-suspended"}`}
                  >
                    {plan.active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td>
                  <div className="admin-inline-actions">
                    <Link
                      className="admin-button-link"
                      href={`/admin/plans/${encodeURIComponent(plan.id)}`}
                    >
                      {canEdit ? "Edit" : "View"}
                    </Link>
                    {canEdit && (
                      <Link
                        className="admin-button-link"
                        href={{
                          pathname: "/admin/plans/new",
                          query: { copy: plan.id },
                        }}
                      >
                        <Copy size={14} /> Duplicate
                      </Link>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

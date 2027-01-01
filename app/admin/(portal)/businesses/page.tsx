import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import {
  directoryFilters,
  DirectoryPagination,
  DirectorySearch,
  pageSize,
  StatusBadge,
  type DirectoryParams,
} from "@/features/admin/directory";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<DirectoryParams>;
}) {
  const actor = await requireAdmin("businesses:read");
  const canViewPlan = hasAdminPermission(actor.access, "plans:read");
  const { query, page, status } = directoryFilters(await searchParams);
  const where = {
    ...(status === "all"
      ? {}
      : { suspendedAt: status === "active" ? null : { not: null } }),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { gstin: { contains: query, mode: "insensitive" as const } },
            {
              owner: {
                name: { contains: query, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  const [businesses, total, active, suspended] = await Promise.all([
    db.business.findMany({
      where,
      select: {
        id: true,
        name: true,
        gstin: true,
        constitution: true,
        suspendedAt: true,

        entitlement: {
          select: { customized: true, plan: { select: { name: true } } },
        },
        owner: {
          select: {
            name: true,
            suspendedAt: true,
            billingAccount: {
              select: {
                reviewRequired: true,
                upgradeRequest: {
                  select: { plan: { select: { name: true } } },
                },
              },
            },
          },
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.business.count({ where }),
    db.business.count({ where: { suspendedAt: null } }),
    db.business.count({ where: { suspendedAt: { not: null } } }),
  ]);
  return (
    <>
      <h1>Businesses</h1>
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Registered businesses</span>
          <strong>{active + suspended}</strong>
        </div>
        <div className="admin-card">
          <span>Active</span>
          <strong>{active}</strong>
        </div>
        <div className="admin-card">
          <span>Suspended</span>
          <strong>{suspended}</strong>
        </div>
      </div>
      <DirectorySearch
        query={query}
        status={status}
        path="/admin/businesses"
        placeholder="Search businesses"
      />
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Business</th>
              <th>GSTIN</th>
              <th>Owner</th>
              <th>Constitution</th>
              <th>Status</th>
              {canViewPlan && <th>Plan</th>}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {businesses.map((business) => (
              <tr key={business.id}>
                <td>{business.name}</td>
                <td>{business.gstin}</td>
                <td>
                  {business.owner.name}
                  {business.owner.suspendedAt && (
                    <small className="admin-muted admin-block">
                      Owner suspended
                    </small>
                  )}
                </td>
                <td>{business.constitution || "—"}</td>
                <td>
                  <StatusBadge suspended={!!business.suspendedAt} />
                </td>
                {canViewPlan && (
                  <td>
                    <Link
                      href={`/admin/businesses/${encodeURIComponent(business.id)}/plan`}
                    >
                      {business.entitlement?.plan.name ?? "Unassigned"}
                    </Link>
                    {business.entitlement?.customized && (
                      <small className="admin-muted admin-block">
                        Customized
                      </small>
                    )}
                    {business.owner.billingAccount?.reviewRequired && (
                      <small>Account review required</small>
                    )}
                    {business.owner.billingAccount?.upgradeRequest && (
                      <small className="admin-block">
                        Requested{" "}
                        {business.owner.billingAccount.upgradeRequest.plan.name}
                      </small>
                    )}
                  </td>
                )}
                <td>
                  <Link
                    className="admin-button-link"
                    href={`/admin/businesses/${encodeURIComponent(business.id)}`}
                  >
                    View
                  </Link>
                </td>
              </tr>
            ))}
            {!businesses.length && (
              <tr>
                <td colSpan={canViewPlan ? 7 : 6}>No businesses found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <DirectoryPagination
        page={page}
        total={total}
        query={query}
        status={status}
        path="/admin/businesses"
      />
    </>
  );
}

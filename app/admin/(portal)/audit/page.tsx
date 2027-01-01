import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import {
  DirectoryPagination,
  directoryFilters,
  pageSize,
} from "@/features/admin/directory";
import { hasAdminPermission } from "@/features/admin/permissions";

const labels: Record<string, string> = {
  LEGAL_PROFILE_UPDATED: "Updated legal operator details",
  LEGAL_SAVE: "Saved private legal draft",
  LEGAL_SUBMIT: "Submitted legal draft for review",
  LEGAL_APPROVE: "Approved private legal draft",
  LEGAL_PUBLISH: "Published legal policy",
  LEGAL_RETURN: "Returned legal draft for changes",
  ADMIN_CREATED: "Created administrator",
  ADMIN_ROLE_CHANGED: "Changed administrator role",
  ADMIN_SUSPENDED: "Suspended administrator",
  ADMIN_REACTIVATED: "Reactivated administrator",
  USER_SUSPENDED: "Suspended user",
  USER_REACTIVATED: "Reactivated user",
  BUSINESS_SUSPENDED: "Suspended business",
  BUSINESS_REACTIVATED: "Reactivated business",
  ROLE_CREATED: "Created role",
  ROLE_UPDATED: "Updated role permissions",
  FEATURE_UPDATED: "Updated permission master",
  PLAN_CREATED: "Created subscription plan",
  PLAN_UPDATED: "Updated subscription plan",
  BUSINESS_PLAN_ASSIGNED: "Assigned business plan",
  BUSINESS_ENTITLEMENTS_UPDATED: "Customized business entitlements",
  BUSINESS_FEATURE_CREATED: "Created business feature",
  BUSINESS_FEATURE_UPDATED: "Updated business feature",
  BUSINESS_PERMISSION_CREATED: "Created business permission",
  BUSINESS_PERMISSION_UPDATED: "Updated business permission",
  BUSINESS_LIMIT_UPDATED: "Updated limit definition",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requireAdmin("audit:read");
  const { page } = directoryFilters(await searchParams);
  const [events, total] = await Promise.all([
    db.adminAuditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        detail: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
    db.adminAuditLog.count(),
  ]);
  const targetType = (event: (typeof events)[number]) =>
    event.targetType ??
    (event.action.startsWith("ADMIN_") ? "administrator" : null);
  const ids = (type: string) => [
    ...new Set(
      events.flatMap((event) =>
        targetType(event) === type && event.targetId ? [event.targetId] : [],
      ),
    ),
  ];
  const [users, businesses, admins, roles, features] = await Promise.all([
    db.user.findMany({
      where: { id: { in: ids("user") } },
      select: { id: true, name: true },
    }),
    db.business.findMany({
      where: { id: { in: ids("business") } },
      select: { id: true, name: true },
    }),
    db.adminUser.findMany({
      where: { id: { in: ids("administrator") } },
      select: { id: true, name: true },
    }),
    db.adminRoleDefinition.findMany({
      where: { key: { in: ids("role") } },
      select: { key: true, label: true },
    }),
    db.adminFeature.findMany({
      where: { key: { in: ids("feature") } },
      select: { key: true, label: true },
    }),
  ]);
  const targets = new Map(
    [...users, ...businesses, ...admins].map((target) => [
      target.id,
      target.name,
    ]),
  );
  function target(event: (typeof events)[number]) {
    if (!event.targetId) return "—";
    const name =
      targets.get(event.targetId) ??
      roles.find((role) => role.key === event.targetId)?.label ??
      features.find((feature) => feature.key === event.targetId)?.label ??
      event.targetId;
    const type = targetType(event);
    if (type === "user" && hasAdminPermission(actor.access, "users:read"))
      return (
        <Link href={`/admin/users/${encodeURIComponent(event.targetId)}`}>
          {name}
        </Link>
      );
    if (
      type === "business" &&
      hasAdminPermission(actor.access, "businesses:read")
    )
      return (
        <Link href={`/admin/businesses/${encodeURIComponent(event.targetId)}`}>
          {name}
        </Link>
      );
    return name;
  }
  return (
    <>
      <h1>Audit history</h1>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Performed by</th>
              <th>Action</th>
              <th>Target</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td>
                  {event.createdAt.toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </td>
                <td>{event.actor.name}</td>
                <td>{labels[event.action] ?? event.action}</td>
                <td>{target(event)}</td>
                <td>{event.detail || "—"}</td>
              </tr>
            ))}
            {!events.length && (
              <tr>
                <td colSpan={5}>No administrative activity recorded.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <DirectoryPagination
        query=""
        page={page}
        total={total}
        path="/admin/audit"
      />
    </>
  );
}

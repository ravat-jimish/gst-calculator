import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";

export default async function Page() {
  const actor = await requireAdmin("overview:read");
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [
    users,
    businesses,
    recent,
    administrators,
    suspendedUsers,
    suspendedBusinesses,
  ] = await Promise.all([
    db.user.count(),
    db.business.count(),
    db.user.count({ where: { createdAt: { gte: since } } }),
    hasAdminPermission(actor.access, "administrators:manage")
      ? db.adminUser.count({ where: { banned: false, role: { not: "user" } } })
      : Promise.resolve(null),
    db.user.count({ where: { suspendedAt: { not: null } } }),
    db.business.count({ where: { suspendedAt: { not: null } } }),
  ]);
  const metrics = [
    ["Registered users", users],
    ["Registered businesses", businesses],
    ["New users · 30 days", recent],
    ["Suspended users", suspendedUsers],
    ["Suspended businesses", suspendedBusinesses],
    ...(administrators === null ? [] : [["Administrators", administrators]]),
  ];
  return (
    <>
      <h1>Overview</h1>
      <div className="admin-metrics">
        {metrics.map(([label, value]) => (
          <div className="admin-card" key={label}>
            <span>{label}</span>
            <strong>{Number(value).toLocaleString("en-IN")}</strong>
          </div>
        ))}
      </div>
    </>
  );
}

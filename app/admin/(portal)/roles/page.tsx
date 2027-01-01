import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import { effectivePermissions } from "@/features/admin/permissions";
import { LockKeyhole, Plus, Pencil } from "lucide-react";

export default async function Page() {
  await requireAdmin("roles:manage");
  const [roles, assignments] = await Promise.all([
    db.adminRoleDefinition.findMany({
      include: { grants: { select: { featureKey: true } } },
      orderBy: { label: "asc" },
    }),
    db.adminUser.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  return (
    <>
      <div className="admin-page-heading">
        <h1>Roles & permissions</h1>
        <Link
          className="admin-button-link admin-primary-link"
          href="/admin/roles/new"
        >
          <Plus size={17} /> Add role
        </Link>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Description</th>
              <th>Permissions</th>
              <th>Assigned admins</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {roles.map((role) => (
              <tr key={role.key}>
                <td>
                  <strong>{role.label}</strong>
                  {role.key === "admin" && (
                    <small className="admin-muted admin-block">Protected</small>
                  )}
                </td>
                <td>{role.description || "—"}</td>
                <td>
                  {
                    effectivePermissions(
                      role.key,
                      role.grants.map((grant) => grant.featureKey),
                    ).length
                  }
                </td>
                <td>
                  {assignments.find((row) => row.role === role.key)?._count
                    ._all ?? 0}
                </td>
                <td>
                  <Link
                    className="admin-button-link"
                    href={`/admin/roles/${encodeURIComponent(role.key)}`}
                  >
                    {role.key === "admin" ? (
                      <>
                        <LockKeyhole size={15} /> View
                      </>
                    ) : (
                      <>
                        <Pencil size={15} /> Edit
                      </>
                    )}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

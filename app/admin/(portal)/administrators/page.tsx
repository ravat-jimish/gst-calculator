import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import { CreateAdminForm } from "@/features/admin/create-admin-form";
import { ManagementForm } from "@/features/admin/management-form";
import { listRoleOptions } from "@/features/admin/role-store";
import { StatusBadge } from "@/features/admin/directory";

export default async function Page() {
  const actor = await requireAdmin("administrators:manage");
  const [admins, roles] = await Promise.all([
    db.adminUser.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        banned: true,
        twoFactorEnabled: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    listRoleOptions(),
  ]);
  return (
    <>
      <h1>Administrators</h1>
      <div className="admin-card">
        <CreateAdminForm roles={roles} />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Authenticator</th>
              <th>Manage</th>
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin.id}>
                <td>
                  {admin.name}
                  {admin.id === actor.id && (
                    <small className="admin-muted admin-block">
                      Your account
                    </small>
                  )}
                </td>
                <td>{admin.email}</td>
                <td>
                  {roles.find((role) => role.key === admin.role)?.label ??
                    "Unassigned"}
                </td>
                <td>
                  <StatusBadge suspended={admin.banned} />
                </td>
                <td>{admin.twoFactorEnabled ? "Enabled" : "Setup required"}</td>
                <td>
                  {admin.id !== actor.id ? (
                    <details className="admin-account-controls">
                      <summary>Manage</summary>
                      <ManagementForm
                        target="administrator"
                        id={admin.id}
                        role={admin.role}
                        roles={roles}
                        suspended={admin.banned}
                      />
                    </details>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

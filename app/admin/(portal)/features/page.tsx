import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import { FeatureEditor } from "@/features/admin/role-editor";
import {
  isAdminPermission,
  isProtectedPermission,
} from "@/features/admin/permissions";
import { LockKeyhole, Pencil } from "lucide-react";

export default async function Page() {
  await requireAdmin("roles:manage");
  const features = await db.adminFeature.findMany({
    orderBy: [{ section: "asc" }, { label: "asc" }],
    include: { _count: { select: { grants: true } } },
  });
  return (
    <>
      <div className="admin-page-heading">
        <h1>Permission master</h1>
      </div>
      <p className="admin-muted">
        Manage permission names and descriptions. System identifiers map to
        enforced platform actions.
      </p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Feature</th>
              <th>Group</th>
              <th>Roles</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {features.map((feature) => (
              <tr key={feature.key}>
                <td>
                  <strong>{feature.label}</strong>
                  <small className="admin-muted admin-block">
                    {feature.key}
                  </small>
                  {isAdminPermission(feature.key) &&
                    isProtectedPermission(feature.key) && (
                      <span className="admin-protected">
                        <LockKeyhole size={13} /> Super Admin only
                      </span>
                    )}
                </td>
                <td>{feature.section}</td>
                <td>{feature._count.grants}</td>
                <td>
                  <details className="admin-account-controls">
                    <summary>
                      <Pencil size={14} /> Edit
                    </summary>
                    <FeatureEditor feature={feature} />
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { db } from "@/lib/db";
import {
  FeatureForm,
  PermissionForm,
} from "@/features/admin/billing/catalogue-editor";

export default async function Page({
  params,
}: {
  params: Promise<{ featureKey: string }>;
}) {
  const actor = await requireAdmin("business_catalogue:read");
  const { featureKey } = await params;
  const canEdit = hasAdminPermission(actor.access, "business_catalogue:manage");
  const feature =
    featureKey === "new"
      ? null
      : await db.businessFeature.findUnique({
          where: { key: featureKey },
          include: { permissions: { orderBy: { label: "asc" } } },
        });
  if (!feature && (featureKey !== "new" || !canEdit)) notFound();
  return (
    <>
      <Link className="admin-back-link" href="/admin/business-catalogue">
        ← Back to catalogue
      </Link>
      <h1>{feature?.label ?? "New feature"}</h1>
      {canEdit ? (
        <FeatureForm feature={feature} />
      ) : (
        feature && (
          <p className="admin-muted">
            {feature.section} · {feature.description}
          </p>
        )
      )}
      {feature && (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Identifier</th>
                  <th>Availability</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {feature.permissions.map((permission) => (
                  <tr key={permission.key}>
                    <td>
                      <strong>{permission.label}</strong>
                      <small className="admin-block admin-muted">
                        {permission.description}
                      </small>
                    </td>
                    <td>{permission.key}</td>
                    <td>{permission.planned ? "Planned" : "Existing"}</td>
                    <td>
                      {canEdit && (
                        <details className="admin-account-controls">
                          <summary>Edit</summary>
                          <PermissionForm
                            featureKey={feature.key}
                            permission={permission}
                          />
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
                {!feature.permissions.length && (
                  <tr>
                    <td colSpan={4}>No actions configured.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <section className="admin-card admin-config-section">
              <h2>Add permission</h2>
              <p className="admin-muted">
                New actions are marked planned until customer-side enforcement
                is introduced.
              </p>
              <PermissionForm featureKey={feature.key} />
            </section>
          )}
        </>
      )}
    </>
  );
}

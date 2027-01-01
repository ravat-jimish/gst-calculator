import { AdminLink as Link } from "@/features/admin/admin-link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { catalogue } from "@/features/admin/billing/store";
import { CatalogueList } from "@/features/admin/billing/catalogue-editor";

export default async function Page() {
  const actor = await requireAdmin("business_catalogue:read");
  const { features, limits } = await catalogue();
  const canEdit = hasAdminPermission(actor.access, "business_catalogue:manage");
  return (
    <>
      <div className="admin-page-heading">
        <h1>Business catalogue</h1>
        {canEdit && (
          <Link
            className="admin-button-link admin-primary-link"
            href="/admin/business-catalogue/new"
          >
            <Plus size={17} /> Add feature
          </Link>
        )}
      </div>
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Features</span>
          <strong>{features.length}</strong>
        </div>
        <div className="admin-card">
          <span>Action permissions</span>
          <strong>
            {features.reduce(
              (count, feature) => count + feature.permissions.length,
              0,
            )}
          </strong>
        </div>
        <div className="admin-card">
          <span>Limit definitions</span>
          <strong>{limits.length}</strong>
        </div>
      </div>
      <CatalogueList features={features} limits={limits} canEdit={canEdit} />
    </>
  );
}

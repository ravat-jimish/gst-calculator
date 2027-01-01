import { AdminLink as Link } from "@/features/admin/admin-link";
import { hasAdminPermission } from "@/features/admin/permissions";
import { requireAdmin } from "@/features/admin/access";

export default async function Page() {
  const actor = await requireAdmin();
  return (
    <div className="admin-card">
      <h1>Access restricted</h1>
      <p>Your current administrator role cannot access this page.</p>
      {hasAdminPermission(actor.access, "overview:read") && (
        <Link href="/admin">Back to overview</Link>
      )}
    </div>
  );
}

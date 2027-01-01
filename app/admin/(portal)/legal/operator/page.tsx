import { notFound } from "next/navigation";
import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { OperatorForm } from "@/features/admin/legal/operator-form";
import { db } from "@/lib/db";
import "@/features/admin/legal/legal.css";

export default async function OperatorPage() {
  const user = await requireAdmin("legal:read");
  const profile = await db.legalProfile.findUnique({
    where: { id: "operator" },
  });
  if (!profile) notFound();
  return (
    <section className="admin-legal">
      <Link href="/admin/legal">← Legal &amp; Privacy</Link>
      <h1>Operator details</h1>
      <p className="admin-muted">
        Private reference for drafting. Update each document separately to
        replace its placeholders.
      </p>
      <OperatorForm
        profile={profile}
        canEdit={hasAdminPermission(user.access, "legal:edit")}
      />
    </section>
  );
}

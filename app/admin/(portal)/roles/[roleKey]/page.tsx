import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import { effectivePermissions } from "@/features/admin/permissions";
import { RoleEditor } from "@/features/admin/role-editor";

export default async function Page({
  params,
}: {
  params: Promise<{ roleKey: string }>;
}) {
  await requireAdmin("roles:manage");
  const { roleKey } = await params;
  const [record, features] = await Promise.all([
    roleKey === "new"
      ? Promise.resolve(null)
      : db.adminRoleDefinition.findUnique({
          where: { key: roleKey },
          include: { grants: { select: { featureKey: true } } },
        }),
    db.adminFeature.findMany({
      orderBy: [{ section: "asc" }, { label: "asc" }],
    }),
  ]);
  if (roleKey !== "new" && !record) notFound();
  const role = record
    ? {
        key: record.key,
        label: record.label,
        description: record.description,
        revision: record.updatedAt.toISOString(),
        permissions: effectivePermissions(
          record.key,
          record.grants.map((grant) => grant.featureKey),
        ),
      }
    : null;
  return (
    <>
      <Link className="admin-back-link" href="/admin/roles">
        ← Back to roles
      </Link>
      <h1>{role ? role.label : "New role"}</h1>
      <RoleEditor role={role} features={features} />
    </>
  );
}

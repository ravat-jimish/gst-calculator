import { AdminLink as Link } from "@/features/admin/admin-link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { ManagementForm } from "@/features/admin/management-form";
import { StatusBadge } from "@/features/admin/directory";
import { db } from "@/lib/db";
import { phoneOnlyEmailSuffix } from "@/lib/phone";

export default async function Page({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const actor = await requireAdmin("users:read");
  const { userId } = await params;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      phoneNumber: true,
      phoneNumberVerified: true,
      contactPhone: true,
      jobTitle: true,
      createdAt: true,
      suspendedAt: true,
      suspensionReason: true,
      businesses: {
        select: { id: true, name: true, gstin: true, suspendedAt: true },
        orderBy: { name: "asc" },
      },
      _count: {
        select: { sessions: { where: { expiresAt: { gt: new Date() } } } },
      },
    },
  });
  if (!user) notFound();
  return (
    <>
      <Link className="admin-back-link" href="/admin/users">
        ← Back to users
      </Link>
      <div className="admin-detail-title">
        <h1>{user.name}</h1>
        <StatusBadge suspended={!!user.suspendedAt} />
      </div>
      <div className="admin-detail-grid">
        <section className="admin-card">
          <h2>Account information</h2>
          <dl className="admin-details">
            <dt>Email</dt>
            <dd>
              {user.email.endsWith(phoneOnlyEmailSuffix)
                ? "Not linked"
                : user.email}
            </dd>
            <dt>Email verification</dt>
            <dd>{user.emailVerified ? "Verified" : "Pending"}</dd>
            <dt>Mobile</dt>
            <dd>{user.phoneNumber || user.contactPhone || "—"}</dd>
            <dt>Mobile verification</dt>
            <dd>{user.phoneNumberVerified ? "Verified" : "Pending"}</dd>
            <dt>Job title</dt>
            <dd>{user.jobTitle || "—"}</dd>
            <dt>Registered</dt>
            <dd>{user.createdAt.toLocaleDateString("en-IN")}</dd>
            <dt>Current sessions</dt>
            <dd>{user._count.sessions}</dd>
          </dl>
        </section>
        <section className="admin-card">
          <h2>Account access</h2>
          <p className="admin-muted">
            {user.suspendedAt
              ? `Suspended on ${user.suspendedAt.toLocaleDateString("en-IN")}.`
              : "Suspending this account ends its sign-in sessions and blocks further access to the customer workspace."}
          </p>
          {user.suspensionReason && <p>{user.suspensionReason}</p>}
          {hasAdminPermission(actor.access, "users:manage") && (
            <ManagementForm
              target="user"
              id={user.id}
              suspended={!!user.suspendedAt}
            />
          )}
        </section>
      </div>
      <section className="admin-table-wrap">
        <h2>Owned businesses ({user.businesses.length})</h2>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Business</th>
              <th>GSTIN</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {user.businesses.map((business) => (
              <tr key={business.id}>
                <td>
                  {hasAdminPermission(actor.access, "businesses:read") ? (
                    <Link
                      href={`/admin/businesses/${encodeURIComponent(business.id)}`}
                    >
                      {business.name}
                    </Link>
                  ) : (
                    business.name
                  )}
                </td>
                <td>{business.gstin}</td>
                <td>
                  <StatusBadge suspended={!!business.suspendedAt} />
                </td>
              </tr>
            ))}
            {!user.businesses.length && (
              <tr>
                <td colSpan={3}>No businesses registered.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}

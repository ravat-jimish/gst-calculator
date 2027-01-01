import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import { IncidentManager } from "@/features/admin/incidents/incident-manager";

export default async function Page() {
  await requireAdmin("administrators:manage");
  const [businesses, incidents] = await Promise.all([
    db.business.findMany({
      orderBy: { name: "asc" },
      take: 500,
      select: { id: true, name: true, gstin: true },
    }),
    db.securityIncident.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        notices: {
          orderBy: { createdAt: "asc" },
          select: {
            recipientEmail: true,
            emailSentAt: true,
            emailAttemptCount: true,
          },
        },
      },
    }),
  ]);
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Security incident notices</h1>
          <p className="admin-muted">
            Create an immutable notice for affected businesses and track
            delivery.
          </p>
        </div>
      </div>
      <IncidentManager businesses={businesses} incidents={incidents} />
    </>
  );
}

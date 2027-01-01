import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { hasPlaceholders, statuses } from "@/features/admin/legal/model";
import { db } from "@/lib/db";
import "@/features/admin/legal/legal.css";

export default async function LegalPage() {
  await requireAdmin("legal:read");
  const [documents, profile] = await Promise.all([
    db.legalDocument.findMany({
      orderBy: { title: "asc" },
      select: {
        key: true,
        title: true,
        status: true,
        revision: true,
        releases: {
          orderBy: { effectiveDate: "desc" },
          take: 1,
          select: { revision: true },
        },
        drafts: {
          orderBy: { revision: "desc" },
          take: 1,
          select: { content: true },
        },
      },
    }),
    db.legalProfile.findUnique({
      where: { id: "operator" },
      select: { operator: true, market: true, plans: true },
    }),
  ]);
  return (
    <section className="admin-legal">
      <div className="admin-page-heading">
        <div>
          <h1>Legal &amp; Privacy</h1>
          <p className="admin-muted">
            Drafts are private. Only an explicitly published version appears on
            the public site.
          </p>
        </div>
        {profile && (
          <Link className="admin-button-link" href="/admin/legal/operator">
            Operator details
          </Link>
        )}
      </div>
      {profile && (
        <p>
          {profile.operator} · {profile.market} · {profile.plans} plans
        </p>
      )}
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Documents</span>
          <strong>{documents.length}</strong>
        </div>
        <div className="admin-card">
          <span>In review</span>
          <strong>
            {documents.filter((doc) => doc.status === "IN_REVIEW").length}
          </strong>
        </div>
        <div className="admin-card">
          <span>Published policies</span>
          <strong>
            {documents.filter((doc) => doc.releases.length > 0).length}
          </strong>
        </div>
        <div className="admin-card">
          <span>With placeholders</span>
          <strong>
            {
              documents.filter((doc) => hasPlaceholders(doc.drafts[0].content))
                .length
            }
          </strong>
        </div>
      </div>
      <div className="admin-card legal-list">
        {documents.length === 0 && (
          <p>Waiting for the private document import.</p>
        )}
        {documents.map((doc) => {
          const published = doc.releases[0]?.revision === doc.revision;
          const statusClass = published
            ? "is-published"
            : doc.status === "IN_REVIEW"
              ? "is-review"
              : doc.status === "APPROVED"
                ? "is-approved"
                : "is-draft";
          return (
            <Link key={doc.key} href={"/admin/legal/" + doc.key}>
              <div>
                <b>{doc.title}</b>
                <p className="admin-muted">
                  Version {doc.revision}
                  {doc.releases.length > 0 &&
                    " · Published v" + doc.releases[0].revision}
                  {hasPlaceholders(doc.drafts[0].content) &&
                    " · Placeholders to resolve"}
                </p>
              </div>
              <span className={`admin-status ${statusClass}`}>
                {published
                  ? "Published"
                  : statuses[doc.status as keyof typeof statuses]}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

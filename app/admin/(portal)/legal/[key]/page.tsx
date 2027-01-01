import { notFound } from "next/navigation";
import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { hasAdminPermission } from "@/features/admin/permissions";
import { DraftEditor } from "@/features/admin/legal/editor";
import { statuses } from "@/features/admin/legal/model";
import { appPath } from "@/lib/app-path";
import { db } from "@/lib/db";
import {
  isPolicyKey,
  policyDate,
  policyPaths,
  policyVersionPath,
  todayForPolicies,
} from "@/lib/legal-releases";
import { PublishControl } from "@/features/admin/legal/publish-control";
import "@/features/admin/legal/legal.css";

export default async function DraftPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const user = await requireAdmin("legal:read");
  const { key } = await params;
  const document = await db.legalDocument.findUnique({
    where: { key },
    select: {
      title: true,
      status: true,
      revision: true,
      releases: {
        orderBy: { effectiveDate: "desc" },
        select: { revision: true, effectiveDate: true, publishedAt: true },
      },
      drafts: {
        orderBy: { revision: "desc" },
        select: {
          revision: true,
          content: true,
          contentHash: true,
          changeSummary: true,
          effectiveDate: true,
          requiresAcceptance: true,
          audience: true,
          createdAt: true,
        },
      },
    },
  });
  if (!document || !document.drafts.length) notFound();
  const current = document.drafts[0];
  const latest = document.releases[0];
  const published = latest?.revision === document.revision;
  const today = todayForPolicies();
  const history = await db.adminAuditLog.findMany({
    where: { targetType: "legal_document", targetId: key },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      action: true,
      detail: true,
      createdAt: true,
      actor: { select: { name: true } },
    },
  });
  const format = (date: Date) =>
    date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  return (
    <section className="admin-legal">
      <Link href="/admin/legal">← Legal &amp; Privacy</Link>
      <div className="admin-page-heading">
        <div>
          <h1>{document.title}</h1>
          <p className="admin-muted">
            {published
              ? "Published"
              : statuses[document.status as keyof typeof statuses]}{" "}
            · Version {document.revision}
          </p>
        </div>
        <a
          className="admin-button-link"
          href={appPath("/admin/legal/" + key + "/source")}
        >
          Download original PDF
        </a>
      </div>
      {isPolicyKey(key) && (
        <section className="admin-card admin-form">
          <div className="admin-page-heading">
            <h2>Public release</h2>
            <span>{policyPaths[key]}</span>
          </div>
          {document.releases.map((release) => (
            <div key={release.revision} className="admin-page-heading">
              <a
                href={appPath(policyVersionPath(key, release.revision))}
                target="_blank"
                rel="noopener noreferrer"
              >
                Version {release.revision} ·{" "}
                {release.effectiveDate > today ? "Upcoming" : "Effective"}{" "}
                {policyDate(release.effectiveDate)}
              </a>
              <span>Published {format(release.publishedAt)}</span>
            </div>
          ))}
          {!latest && (
            <p className="admin-muted">
              No version has been published from this workspace.
            </p>
          )}
          {!published && document.status !== "APPROVED" && (
            <p>
              Resolve review notes and obtain private approval before
              publishing.
            </p>
          )}
          {!published &&
            document.status === "APPROVED" &&
            (hasAdminPermission(user.access, "legal:publish") ? (
              <PublishControl
                key={current.revision}
                documentKey={key}
                title={document.title}
                version={current.revision}
                hash={current.contentHash}
                content={current.content}
                requiresAcceptance={current.requiresAcceptance}
                effectiveDate={
                  current.effectiveDate?.toISOString().slice(0, 10) ?? ""
                }
                lastDate={latest?.effectiveDate.toISOString().slice(0, 10)}
              />
            ) : (
              <p>Only a Super Admin can publish an approved version.</p>
            ))}
        </section>
      )}
      <DraftEditor
        key={key + document.revision + document.status}
        documentKey={key}
        status={document.status}
        published={published}
        canEdit={hasAdminPermission(user.access, "legal:edit")}
        canReview={hasAdminPermission(user.access, "legal:review")}
        versions={document.drafts.map((draft) => ({
          ...draft,
          effectiveDate: draft.effectiveDate?.toISOString().slice(0, 10) ?? "",
          createdAt: format(draft.createdAt),
        }))}
      />
      <details className="admin-card">
        <summary>Review history</summary>
        {history.map((event) => (
          <p key={event.id}>
            {format(event.createdAt)} · {event.actor.name} ·{" "}
            {event.action.slice(6).toLowerCase()} · {event.detail}
          </p>
        ))}
        <p>
          {format(document.drafts.at(-1)!.createdAt)} · Imported original PDF ·
          v1
        </p>
      </details>
    </section>
  );
}

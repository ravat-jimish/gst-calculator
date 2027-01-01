import { db } from "@/lib/db";
import { deliverEmail, escapeHtml } from "@/lib/auth-email";

const claimTimeoutMs = 10 * 60 * 1000;

function retryDelayMs(attempt: number) {
  return Math.min(5 * 2 ** Math.max(0, attempt - 1), 24 * 60) * 60 * 1000;
}

function incidentEmail({
  title,
  details,
  reportedAt,
  businessNames,
}: {
  title: string;
  details: string;
  reportedAt: Date;
  businessNames: string[];
}) {
  const date = reportedAt.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
  const text = [
    "Security incident notice",
    title,
    `Reported: ${date} IST`,
    `Affected business(es): ${businessNames.join(", ")}`,
    details,
    "This notice is being provided to the verified business owner and designated representatives.",
  ].join("\n\n");
  const html = `<!doctype html><html lang="en"><body><h1>${escapeHtml(title)}</h1><p>Security incident notice · reported ${escapeHtml(date)} IST</p><p><strong>Affected business(es):</strong> ${escapeHtml(businessNames.join(", "))}</p><p>${escapeHtml(details).replace(/\n/g, "<br>")}</p><p>This notice was sent to the verified business owner and designated representatives.</p></body></html>`;
  return { subject: `Security notice · ${title}`, text, html };
}

export async function deliverPendingIncidentEmails(
  incidentId?: string,
  now = new Date(),
  limit = 100,
) {
  const staleClaim = new Date(now.getTime() - claimTimeoutMs);
  const notices = await db.securityIncidentNotice.findMany({
    where: {
      ...(incidentId ? { incidentId } : {}),
      emailSentAt: null,
      emailNextAttemptAt: { lte: now },
      OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
    },
    orderBy: [{ emailNextAttemptAt: "asc" }, { createdAt: "asc" }],
    take: limit,
    select: {
      id: true,
      recipientEmail: true,
      businessNames: true,
      emailAttemptCount: true,
      incident: {
        select: { title: true, details: true, reportedAt: true },
      },
    },
  });
  let sent = 0;
  let failed = 0;
  for (const notice of notices) {
    const claimed = await db.securityIncidentNotice.updateMany({
      where: {
        id: notice.id,
        emailSentAt: null,
        emailNextAttemptAt: { lte: now },
        OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
      },
      data: {
        emailClaimedAt: now,
        emailAttemptCount: { increment: 1 },
      },
    });
    if (!claimed.count) continue;

    const content = incidentEmail({
      ...notice.incident,
      businessNames: notice.businessNames,
    });
    let delivered = false;
    try {
      delivered = await deliverEmail("noReply", {
        to: notice.recipientEmail,
        ...content,
      });
    } catch (error) {
      console.error("Incident notice email attempt failed.", {
        noticeId: notice.id,
        error,
      });
    }
    if (delivered) {
      await db.securityIncidentNotice.update({
        where: { id: notice.id },
        data: { emailSentAt: now, emailClaimedAt: null },
      });
      sent += 1;
    } else {
      const attempts = notice.emailAttemptCount + 1;
      await db.securityIncidentNotice.update({
        where: { id: notice.id },
        data: {
          emailClaimedAt: null,
          emailNextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)),
        },
      });
      console.error("Incident notice email queued for retry.", {
        noticeId: notice.id,
        attempts,
      });
      failed += 1;
    }
  }
  return { sent, failed };
}

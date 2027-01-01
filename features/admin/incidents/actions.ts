"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireCurrentPermission } from "../access";
import { phoneOnlyEmailSuffix } from "@/lib/phone";
import { deliverPendingIncidentEmails } from "@/features/security/incidents";

type ActionResult =
  { success: false; message: string } | { success: true; message: string };
const failure = (message: string): ActionResult => ({
  success: false,
  message,
});

type Recipient = {
  userId: string;
  email: string;
  businessNames: Set<string>;
};

export async function createSecurityIncident(
  _previous: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const actor = await requireAdmin("administrators:manage");
  const title = String(form.get("title") ?? "").trim();
  const details = String(form.get("details") ?? "").trim();
  const businessIds = [
    ...new Set(
      form
        .getAll("businessIds")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  if (
    title.length < 5 ||
    title.length > 120 ||
    details.length < 20 ||
    details.length > 5000 ||
    businessIds.length === 0 ||
    businessIds.length > 250 ||
    form.get("confirm") !== "on"
  )
    return failure(
      "Enter incident details, select 1–250 affected businesses and confirm sending notices.",
    );

  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "administrators:manage");
        const businesses = await tx.business.findMany({
          where: { id: { in: businessIds } },
          select: {
            id: true,
            name: true,
            owner: {
              select: {
                id: true,
                email: true,
                emailVerified: true,
              },
            },
            representatives: {
              where: {
                user: { suspendedAt: null, deletionScheduledAt: null },
              },
              select: {
                user: {
                  select: {
                    id: true,
                    email: true,
                    emailVerified: true,
                  },
                },
              },
            },
          },
        });
        if (businesses.length !== businessIds.length)
          return failure("One or more selected businesses are unavailable.");

        const recipients = new Map<string, Recipient>();
        for (const business of businesses) {
          const users = [
            business.owner,
            ...business.representatives.map(({ user }) => user),
          ].filter(
            (user) =>
              user.emailVerified && !user.email.endsWith(phoneOnlyEmailSuffix),
          );
          for (const user of users) {
            const recipient = recipients.get(user.id) ?? {
              userId: user.id,
              email: user.email,
              businessNames: new Set<string>(),
            };
            recipient.businessNames.add(business.name);
            recipients.set(user.id, recipient);
          }
        }
        if (!recipients.size)
          return failure(
            "No selected business has a verified owner or representative email.",
          );

        const incident = await tx.securityIncident.create({
          data: {
            title,
            details,
            reportedAt: new Date(),
            createdById: actor.id,
          },
          select: { id: true },
        });
        await tx.securityIncidentNotice.createMany({
          data: [...recipients.values()].map((recipient) => ({
            incidentId: incident.id,
            userId: recipient.userId,
            recipientEmail: recipient.email,
            businessNames: [...recipient.businessNames].sort(),
          })),
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "security_incident",
            targetId: incident.id,
            action: "SECURITY_INCIDENT_NOTICE_CREATED",
            detail: `${title} · ${recipients.size} recipients · ${businesses.length} businesses`,
          },
        });
        return {
          success: true,
          message: "",
          incidentId: incident.id,
          recipientCount: recipients.size,
        };
      },
      { isolationLevel: "Serializable", timeout: 20_000 },
    );
    if (!("incidentId" in result)) return result;
    let delivery = { sent: 0, failed: result.recipientCount };
    try {
      delivery = await deliverPendingIncidentEmails(result.incidentId);
    } catch (error) {
      console.error("Could not dispatch security incident email notices.", {
        incidentId: result.incidentId,
        error,
      });
    }
    revalidatePath("/admin", "layout");
    revalidatePath("/", "layout");
    return {
      success: true,
      message: `Incident created for ${result.recipientCount} recipients. ${delivery.sent} emails sent; ${result.recipientCount - delivery.sent} remain queued for retry.`,
    };
  } catch (error) {
    console.error("Could not create security incident notices.", { error });
    return failure("Could not create the incident. Refresh and try again.");
  }
}

export async function retrySecurityIncidentEmails(
  incidentId: string,
): Promise<ActionResult> {
  const actor = await requireAdmin("administrators:manage");
  if (!incidentId) return failure("Choose a security incident.");
  const now = new Date();
  const staleClaim = new Date(now.getTime() - 10 * 60 * 1000);
  const found = await db.$transaction(async (tx) => {
    await requireCurrentPermission(tx, actor.id, "administrators:manage");
    const incident = await tx.securityIncident.findUnique({
      where: { id: incidentId },
      select: { id: true },
    });
    if (!incident) return false;
    await tx.securityIncidentNotice.updateMany({
      where: {
        incidentId,
        emailSentAt: null,
        OR: [{ emailClaimedAt: null }, { emailClaimedAt: { lt: staleClaim } }],
      },
      data: { emailClaimedAt: null, emailNextAttemptAt: now },
    });
    return true;
  });
  if (!found) return failure("Security incident unavailable.");
  const result = await deliverPendingIncidentEmails(incidentId);
  revalidatePath("/admin", "layout");
  return {
    success: true,
    message: `${result.sent} emails sent; ${result.failed} failed and remain queued.`,
  };
}

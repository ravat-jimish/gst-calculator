import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { deleteInvoicePdf } from "@/features/invoices/server/invoice-storage";
import { deliverPendingIncidentEmails } from "@/features/security/incidents";

const cleanupBatchSize = 25;

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function snapshot(value: unknown) {
  const result = JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );
  if (result === undefined) throw new Error("Retention snapshot is invalid.");
  return result;
}

function publicId(value: Prisma.JsonValue | null) {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value))
    throw new Error("Invoice attachment metadata is invalid.");
  const id = value.publicId;
  if (typeof id !== "string" || !id)
    throw new Error("Invoice attachment metadata is invalid.");
  return id;
}

async function archiveAndDeleteDueUser(userId: string, now: Date) {
  return db.$transaction(
    async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: userId, deletionScheduledAt: { lte: now } },
        select: {
          id: true,
          email: true,
          emailVerified: true,
          legalAcceptances: true,
          policyAcknowledgements: true,
          billingAccount: {
            select: {
              planId: true,
              reviewRequired: true,
              updatedAt: true,
              plan: {
                select: {
                  name: true,
                  billingInterval: true,
                  pricePaise: true,
                },
              },
            },
          },
          billingPayments: {
            orderBy: { paidAt: "asc" },
            select: {
              planName: true,
              billingInterval: true,
              amountPaise: true,
              upiReference: true,
              paidAt: true,
              paidThrough: true,
              refunds: {
                orderBy: { createdAt: "asc" },
                select: {
                  amountPaise: true,
                  refundReference: true,
                  note: true,
                  recordedById: true,
                  createdAt: true,
                },
              },
            },
          },
          businesses: {
            select: {
              id: true,
              name: true,
              gstin: true,
              ownerName: true,
              address: true,
              constitution: true,
              invoicePreferences: true,
              entries: true,
              openingCredits: true,
              builtInvoices: { include: { allocations: true } },
              paymentReceipts: { include: { allocations: true } },
              paymentAccounts: { include: { entries: true, outgoing: true } },
              gstr2bImports: true,
            },
          },
        },
      });
      if (!user) return false;

      const businessIds = user.businesses.map(({ id }) => id);
      const businessAcceptances = await tx.businessLegalAcceptance.findMany({
        where: {
          OR: [
            { acceptedById: user.id },
            ...(businessIds.length
              ? [{ businessId: { in: businessIds } }]
              : []),
          ],
        },
      });
      const legalEvidence = [
        ...user.legalAcceptances.map((row) => ({
          sourceDigest: digest([
            "legacy-legal-acceptance",
            user.email,
            row.revision,
            row.acceptedAt,
            row.method,
          ]),
          kind: "LEGACY_LEGAL_ACCEPTANCE",
          policyKey: "legacy-terms",
          version: row.revision,
          acceptedByEmail: user.email,
          emailVerified: user.emailVerified,
          acceptedByRole: null,
          acceptedAt: row.acceptedAt,
          method: row.method,
        })),
        ...user.policyAcknowledgements.map((row) => ({
          sourceDigest: digest([
            "policy-acknowledgement",
            user.email,
            row.policyKey,
            row.version,
            row.acknowledgedAt,
            row.method,
          ]),
          kind: "POLICY_ACKNOWLEDGEMENT",
          policyKey: row.policyKey,
          version: row.version,
          acceptedByEmail: user.email,
          emailVerified: user.emailVerified,
          acceptedByRole: null,
          acceptedAt: row.acknowledgedAt,
          method: row.method,
        })),
        ...businessAcceptances.map((row) => ({
          sourceDigest: digest([
            "business-agreement",
            row.businessId,
            row.acceptedByEmail,
            row.version,
            row.acceptedAt,
            row.acceptedByRole,
          ]),
          kind: "BUSINESS_AGREEMENT",
          policyKey: "business-dpa",
          version: row.version,
          acceptedByEmail: row.acceptedByEmail,
          emailVerified: true,
          acceptedByRole: row.acceptedByRole,
          acceptedAt: row.acceptedAt,
          method: null,
        })),
      ];
      if (legalEvidence.length)
        await tx.retainedLegalAcceptance.createMany({
          data: legalEvidence,
          skipDuplicates: true,
        });

      if (user.billingAccount || user.billingPayments.length)
        await tx.retainedBillingRecord.createMany({
          data: [
            {
              sourceDigest: digest(["platform-billing", user.email]),
              kind: "PLATFORM_BILLING",
              ownerEmail: user.email,
              payload: snapshot({
                account: user.billingAccount,
                payments: user.billingPayments,
              }),
            },
          ],
          skipDuplicates: true,
        });

      const retainedBusinesses = user.businesses.map((business) => {
        const cloudinaryPublicIds = business.entries.flatMap((entry) => {
          const id = publicId(entry.invoiceDocument);
          return id ? [id] : [];
        });
        return {
          sourceDigest: digest(["business-gst-records", business.id]),
          kind: "BUSINESS_GST_RECORDS",
          ownerEmail: user.email,
          businessName: business.name,
          gstin: business.gstin,
          payload: snapshot(business),
          cloudinaryPublicIds: [...new Set(cloudinaryPublicIds)],
        };
      });
      if (retainedBusinesses.length)
        await tx.retainedBillingRecord.createMany({
          data: retainedBusinesses,
          skipDuplicates: true,
        });

      await tx.businessLegalAcceptance.deleteMany({
        where: {
          OR: [
            { acceptedById: user.id },
            ...(businessIds.length
              ? [{ businessId: { in: businessIds } }]
              : []),
          ],
        },
      });
      await tx.businessMember.deleteMany({
        where: {
          OR: [
            { userId: user.id },
            { email: user.email.toLowerCase(), status: "INVITED" },
          ],
        },
      });
      await tx.businessTeamAudit.updateMany({
        where: { actorId: user.id },
        data: { actorId: "deleted-user" },
      });
      await tx.businessTeamAudit.updateMany({
        where: { detail: user.email },
        data: { detail: "[redacted]" },
      });
      await tx.privacyRequest.updateMany({
        where: {
          userId: user.id,
          kind: "ACCOUNT_CLOSURE",
          status: { in: ["SCHEDULED", "READY_FOR_DELETION"] },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await tx.user.delete({ where: { id: user.id } });
      return true;
    },
    { isolationLevel: "Serializable", timeout: 30_000 },
  );
}

async function processDueAccounts(now: Date) {
  const users = await db.user.findMany({
    where: {
      deletionScheduledAt: { lte: now },
      OR: [
        { deletionCleanupAttemptedAt: null },
        {
          deletionCleanupAttemptedAt: {
            lt: new Date(now.getTime() - 60 * 60 * 1000),
          },
        },
      ],
    },
    orderBy: { deletionScheduledAt: "asc" },
    take: cleanupBatchSize,
    select: { id: true },
  });
  let deleted = 0;
  const errors: string[] = [];
  for (const { id } of users) {
    try {
      if (await archiveAndDeleteDueUser(id, now)) deleted += 1;
    } catch (error) {
      await db.user.updateMany({
        where: { id, deletionScheduledAt: { lte: now } },
        data: {
          deletionCleanupAttemptedAt: now,
          deletionCleanupAttempts: { increment: 1 },
        },
      });
      console.error("Privacy account cleanup failed.", { userId: id, error });
      errors.push(id);
    }
  }
  return { deleted, errors };
}

async function processExpiredInvitations(now: Date) {
  const result = await db.businessMember.deleteMany({
    where: {
      OR: [
        { status: "INVITED", expiresAt: { lte: now } },
        { status: "EXPIRED" },
      ],
    },
  });
  return result.count;
}

async function processExpiredLegalEvidence(now: Date) {
  const result = await db.retainedLegalAcceptance.deleteMany({
    where: { retentionExpiresAt: { lte: now } },
  });
  return result.count;
}

async function processExpiredBillingRecords(now: Date) {
  const records = await db.retainedBillingRecord.findMany({
    where: { retentionExpiresAt: { lte: now } },
    orderBy: { retainedAt: "asc" },
    take: cleanupBatchSize,
    select: { id: true, cloudinaryPublicIds: true },
  });
  let deleted = 0;
  const errors: string[] = [];
  for (const record of records) {
    try {
      for (const id of record.cloudinaryPublicIds) await deleteInvoicePdf(id);
      await db.retainedBillingRecord.delete({ where: { id: record.id } });
      deleted += 1;
    } catch (error) {
      console.error("Retained billing cleanup failed.", {
        recordId: record.id,
        error,
      });
      errors.push(record.id);
    }
  }
  return { deleted, errors };
}

export async function runRetentionCleanup(now = new Date()) {
  const invitationsDeleted = await processExpiredInvitations(now);
  const accounts = await processDueAccounts(now);
  const legalEvidence = await processExpiredLegalEvidence(now);
  const billing = await processExpiredBillingRecords(now);
  const incidentEmails = await deliverPendingIncidentEmails(undefined, now);
  const failures = [...accounts.errors, ...billing.errors];
  return {
    invitationsDeleted,
    accountsDeleted: accounts.deleted,
    legalEvidenceDeleted: legalEvidence,
    billingRecordsDeleted: billing.deleted,
    incidentEmailsSent: incidentEmails.sent,
    incidentEmailsQueued: incidentEmails.failed,
    failures,
  };
}

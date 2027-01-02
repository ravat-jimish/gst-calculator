import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import { invoiceDownloadUrl } from "@/features/invoices/server/invoice-storage";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

type ExportAttachment = {
  path: string;
  publicId: string;
};

function safePathSegment(value: string) {
  return value.replace(/[^A-Za-z0-9_-]/g, "_");
}

function publicId(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    if (value === null) return null;
    throw new Error("Invoice attachment metadata is invalid.");
  }
  const id = value.publicId;
  if (typeof id !== "string" || !id)
    throw new Error("Invoice attachment metadata is invalid.");
  return id;
}

export async function ownerDataExport(userId: string, signal: AbortSignal) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      contactPhone: true,
      phoneNumber: true,
      phoneNumberVerified: true,
      jobTitle: true,
      onboardingStep: true,
      onboardingDraft: true,
      createdAt: true,
      analyticsConsent: true,
      legalAcceptances: true,
      policyAcknowledgements: true,
      privacyRequests: {
        orderBy: { createdAt: "asc" },
        select: {
          kind: true,
          status: true,
          createdAt: true,
          verifiedAt: true,
          verificationMethod: true,
          exportUntil: true,
          skippedExportWindow: true,
          completedAt: true,
          cancelledAt: true,
        },
      },
      billingAccount: {
        select: { planId: true, reviewRequired: true, updatedAt: true },
      },
    },
  });
  const businesses = await db.business.findMany({
    where: { ownerId: userId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      gstin: true,
      ownerName: true,
      address: true,
      constitution: true,
      suspendedAt: true,
      suspensionReason: true,
      invoicePreferences: true,
      entries: {
        orderBy: [{ date: "asc" }, { id: "asc" }],
        select: {
          id: true,
          type: true,
          invoice: true,
          referenceName: true,
          date: true,
          taxablePaise: true,
          inclusivePaise: true,
          rateBps: true,
          interstate: true,
          claimCredit: true,
          invoiceDocument: true,
          invoiceExtraction: true,
          createdAt: true,
        },
      },
      openingCredits: true,
      builtInvoices: {
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        include: { allocations: true },
      },
      paymentAccounts: { include: { entries: true, outgoing: true } },
      paymentReceipts: {
        orderBy: [{ receivedOn: "asc" }, { id: "asc" }],
        include: { allocations: true },
      },
      stockMovements: { orderBy: [{ sequence: "asc" }] },
      stockLevels: true,
      gstr2bImports: true,
    },
  });
  const businessIds = businesses.map(({ id }) => id);
  const [items, parties, legalAcceptances] = await Promise.all([
    db.catalogItem.findMany({
      where: { userId },
      orderBy: { id: "asc" },
    }),
    db.tradingParty.findMany({
      where: { userId },
      orderBy: { id: "asc" },
    }),
    businessIds.length
      ? db.businessLegalAcceptance.findMany({
          where: { businessId: { in: businessIds } },
          orderBy: [{ businessId: "asc" }, { acceptedAt: "asc" }],
        })
      : Promise.resolve([]),
  ]);
  const attachments: ExportAttachment[] = [];
  const exportedBusinesses = businesses.map((business) => ({
    ...business,
    entries: business.entries.map((entry) => {
      const id = publicId(entry.invoiceDocument);
      if (!id) return { ...entry, invoiceDocument: undefined };
      const path = `invoice-pdfs/${safePathSegment(business.id)}/${safePathSegment(entry.id)}.pdf`;
      attachments.push({ path, publicId: id });
      return { ...entry, invoiceDocument: undefined, invoicePdfPath: path };
    }),
  }));
  const payload = {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    scope:
      "Account profile, consent evidence, and data for businesses owned by this account. Businesses where the account is only a team member are excluded.",
    account: user,
    catalogItems: items,
    tradingParties: parties,
    businesses: exportedBusinesses,
    businessLegalAcceptances: legalAcceptances,
    attachments: attachments.map(({ path }) => path),
  };
  const json = strToU8(
    JSON.stringify(
      payload,
      (_key, value: unknown) =>
        typeof value === "bigint" ? value.toString() : value,
      2,
    ),
  );
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let completed = false;
      const fail = (error: unknown) => {
        if (completed) return;
        completed = true;
        controller.error(error);
      };
      const archive = new Zip((error, chunk, final) => {
        if (error) {
          fail(error);
          return;
        }
        if (completed) return;
        if (chunk.length) controller.enqueue(chunk);
        if (final) {
          completed = true;
          controller.close();
        }
      });
      const jsonFile = new ZipDeflate("account-data.json", { level: 6 });
      archive.add(jsonFile);
      jsonFile.push(json, true);
      void (async () => {
        for (const attachment of attachments) {
          const response = await fetch(
            invoiceDownloadUrl(attachment.publicId),
            { cache: "no-store", signal },
          );
          if (!response.ok || !response.body)
            throw new Error(
              "An invoice PDF could not be included in the export.",
            );
          const bytes = new Uint8Array(await response.arrayBuffer());
          const file = new ZipPassThrough(attachment.path);
          archive.add(file);
          file.push(bytes, true);
        }
        archive.end();
      })().catch(fail);
    },
  });
  return body;
}

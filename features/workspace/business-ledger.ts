"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { cachedEntrySelect, cachedOpeningSelect, toCachedEntry, type BusinessLedgerData } from "@/lib/ledger-data";
import { cachedReceiptSelect, toCachedReceipt } from "@/features/payments/receivables";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";

const pageSize = 500;

async function readAllPages<T extends { id: string }>(fetchPage: (cursor?: string) => Promise<T[]>) {
  const result: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await fetchPage(cursor);
    result.push(...page.slice(0, pageSize));
    if (page.length <= pageSize) return result;
    cursor = page[pageSize - 1].id;
  }
}

export async function loadBusinessLedger(businessId: string): Promise<BusinessLedgerData | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId) return null;

  return db.$transaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId, ownerId: session.user.id }, select: { id: true },
    });
    if (!business) return null;

    const where = { businessId };
    const paging = (cursor?: string) => ({ take: pageSize + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    const [entries, openings, invoices, receipts, stockMovements, stockLevels] = await Promise.all([
      readAllPages((cursor) => tx.entry.findMany({ where, select: cachedEntrySelect, orderBy: { id: "asc" }, ...paging(cursor) })),
      tx.openingCredit.findMany({ where, select: cachedOpeningSelect }),
      readAllPages((cursor) => tx.builtInvoice.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: { id: true, businessId: true, document: true, status: true, template: true, totalMinor: true, entryId: true }, ...paging(cursor) })),
      readAllPages((cursor) => tx.paymentReceipt.findMany({ where, select: cachedReceiptSelect, orderBy: { id: "asc" }, ...paging(cursor) })),
      readAllPages((cursor) => tx.stockMovement.findMany({ where, orderBy: { sequence: "asc" }, ...paging(cursor) })),
      tx.stockLevel.findMany({ where, select: { businessId: true, itemId: true, reorderAtMilli: true } }),
    ]);
    const cachedEntries = entries.map(toCachedEntry);
    const attachments = new Map(cachedEntries.map(({ id, hasInvoicePdf }) => [id, hasInvoicePdf]));
    return {
      entries: cachedEntries, openings, receipts: receipts.map(toCachedReceipt), stockMovements, stockLevels,
      invoices: invoices.map(({ document, entryId, totalMinor, ...invoice }) => ({
        ...invoice, draft: document,
        ledgerSource: entryId ? { entryId, hasPdf: attachments.get(entryId) ?? false, total: totalMinor } : undefined,
      }) as InvoiceRecord),
    };
  }, { isolationLevel: "RepeatableRead", timeout: 20000 });
}

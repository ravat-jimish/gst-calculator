"use server";

import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import {
  cachedEntrySelect,
  cachedOpeningSelect,
  toCachedEntry,
  type BusinessLedgerData,
} from "@/lib/ledger-data";
import {
  cachedReceiptSelect,
  toCachedReceipt,
} from "@/features/payments/receivables";
import {
  accessFor,
  permits,
  invoicePermission,
} from "@/features/business-team/access";
import {
  cachedItemSelect,
  visibleCatalogItem,
} from "@/features/inventory/items/item-data";
import { cachedPartySelect } from "@/lib/ledger-data";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";

const pageSize = 500;

async function readAllPages<T extends { id: string }>(
  fetchPage: (cursor?: string) => Promise<T[]>,
) {
  const result: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await fetchPage(cursor);
    result.push(...page.slice(0, pageSize));
    if (page.length <= pageSize) return result;
    cursor = page[pageSize - 1].id;
  }
}

export async function loadBusinessLedger(
  businessId: string,
): Promise<BusinessLedgerData | null> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId) return null;

  return db.$transaction(
    async (tx) => {
      const context = await accessFor(businessId, session.user.id, tx);
      if (!context) return null;
      const { business, access } = context;
      const can = (key: string) => permits(access, key);

      const where = { businessId };
      const paging = (cursor?: string) => ({
        take: pageSize + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const [
        entries,
        openings,
        invoices,
        receipts,
        stockMovements,
        stockLevels,
      ] = await Promise.all([
        readAllPages((cursor) =>
          tx.entry.findMany({
            where,
            select: cachedEntrySelect,
            orderBy: { id: "asc" },
            ...paging(cursor),
          }),
        ),
        tx.openingCredit.findMany({ where, select: cachedOpeningSelect }),
        readAllPages((cursor) =>
          tx.builtInvoice.findMany({
            where,
            orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
            select: {
              id: true,
              businessId: true,
              document: true,
              status: true,
              template: true,
              totalMinor: true,
              entryId: true,
            },
            ...paging(cursor),
          }),
        ),
        readAllPages((cursor) =>
          tx.paymentReceipt.findMany({
            where,
            select: cachedReceiptSelect,
            orderBy: { id: "asc" },
            ...paging(cursor),
          }),
        ),
        readAllPages((cursor) =>
          tx.stockMovement.findMany({
            where,
            orderBy: { sequence: "asc" },
            ...paging(cursor),
          }),
        ),
        tx.stockLevel.findMany({
          where,
          select: { businessId: true, itemId: true, reorderAtMilli: true },
        }),
      ]);
      const permittedInvoices = invoices.filter((row) =>
        can(invoicePermission((row.document as InvoiceDraft).type, "view")),
      );
      const invoiceTypes = new Map(
        permittedInvoices.map((row) => [
          row.id,
          (row.document as InvoiceDraft).type,
        ]),
      );
      const linkedItems = [
        ...new Set([
          ...stockMovements.map((row) => row.itemId),
          ...stockLevels.map((row) => row.itemId),
          ...permittedInvoices.flatMap(
            (row) =>
              (row.document as InvoiceDraft).lines?.flatMap((line) =>
                line.catalogItemId ? [line.catalogItemId] : [],
              ) ?? [],
          ),
        ]),
      ];
      const linkedParties = [
        ...new Set(
          permittedInvoices.flatMap((row) => {
            const client = (row.document as InvoiceDraft).client;
            return [client.customerId, client.supplierId].filter(
              (id): id is string => !!id,
            );
          }),
        ),
      ];
      const masterScope = (linked: string[]) => ({
        userId: business.ownerId,
        OR: [
          { teamBusinessId: businessId },
          ...(access.owner
            ? [{ teamBusinessId: null }]
            : [{ teamBusinessId: null, id: { in: linked } }]),
        ],
      });
      const kinds = (["CUSTOMER", "SUPPLIER"] as const).filter((kind) =>
        can(kind === "CUSTOMER" ? "customers.view" : "suppliers.view"),
      );
      const [memberItems, memberContacts] = await Promise.all([
        can("inventory.items.view") ||
        can("barcode.view") ||
        can("inventory.movements.view")
          ? tx.catalogItem.findMany({
              where: masterScope(linkedItems),
              select: cachedItemSelect,
            })
          : [],
        kinds.length
          ? tx.tradingParty.findMany({
              where: { ...masterScope(linkedParties), kind: { in: kinds } },
              select: { ...cachedPartySelect, kind: true },
            })
          : [],
      ]);
      const cachedEntries = entries
        .filter((row) => can(invoicePermission(row.type, "view")))
        .map(toCachedEntry);
      const attachments = new Map(
        cachedEntries.map(({ id, hasInvoicePdf }) => [id, hasInvoicePdf]),
      );
      return {
        entries: cachedEntries,
        openings:
          can("gst.overview.view") ||
          can("gst.settlement.view") ||
          can("gst.filing.gstr3b.view") ||
          can("gst.filing.gstr9.view")
            ? openings
            : [],
        receipts: receipts
          .filter((row) =>
            row.allocations.every((a) => {
              const type = invoiceTypes.get(a.invoiceId);
              return (
                type &&
                (can("payments.history.view") ||
                  can("payments.invoice_balance.view") ||
                  can(
                    type === "SALE"
                      ? "payments.receivable.view"
                      : "payments.payable.view",
                  ))
              );
            }),
          )
          .map(toCachedReceipt),
        stockMovements:
          can("inventory.movements.view") || can("inventory.stock.view")
            ? stockMovements.map((row) => ({
                ...row,
                valuePaise: can("inventory.valuation.view")
                  ? row.valuePaise
                  : null,
                ...(!can("inventory.movements.view")
                  ? { reason: "", invoiceId: null, lineId: null }
                  : {}),
              }))
            : [],
        stockLevels: can("inventory.stock.view") ? stockLevels : [],
        memberItems: memberItems.map((item) =>
          visibleCatalogItem(item, access),
        ),
        memberContacts,
        invoices: permittedInvoices.map(
          ({ document, entryId, totalMinor, ...invoice }) =>
            ({
              ...invoice,
              draft: document,
              ledgerSource: entryId
                ? {
                    entryId,
                    hasPdf: attachments.get(entryId) ?? false,
                    total: totalMinor,
                  }
                : undefined,
            }) as InvoiceRecord,
        ),
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 20000 },
  );
}

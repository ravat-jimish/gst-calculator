import { calculateInvoice } from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { invoiceAmounts } from "@/lib/gst";
import type { CachedEntry } from "@/lib/ledger-data";
import { fiscalYearOf, validDate } from "@/lib/period";
import {
  gstr2bAmounts,
  normalizeGstin,
  validGstin,
  type Gstr2bInvoice,
  type Gstr2bStatement,
} from "./statement";

export const amountLabels = {
  taxable: "Taxable value",
  igst: "IGST",
  cgst: "CGST",
  sgst: "SGST / UTGST",
  cess: "Cess",
};
export const reconciliationLabels = {
  matched: "Matched",
  difference: "Differences",
  portalOnly: "Only in GSTR-2B",
  booksOnly: "Only in books",
  review: "Manual review",
} as const;
export type ReconciliationStatus = keyof typeof reconciliationLabels;
export type BookPurchase = {
  id: string;
  recordId?: string;
  gstin: string;
  supplier: string;
  number: string;
  date: string;
  amounts: Gstr2bInvoice["amounts"];
  reverseCharge: boolean | null;
  claimCredit: boolean;
};
export type ReconciliationRow = {
  id: string;
  status: ReconciliationStatus;
  portal?: Gstr2bInvoice;
  book?: BookPurchase;
  notes: string[];
};

function amounts(
  taxable: bigint,
  tax: { igst: bigint; cgst: bigint; state: bigint },
) {
  return {
    taxable: String(taxable),
    igst: String(tax.igst),
    cgst: String(tax.cgst),
    sgst: String(tax.state),
    cess: "0",
  };
}

export function bookPurchases(
  businessId: string,
  records: readonly InvoiceRecord[],
  entries: Iterable<CachedEntry>,
) {
  const linked = new Map<string, InvoiceRecord>();
  const result: BookPurchase[] = [];
  for (const record of records) {
    const { draft } = record;
    if (
      record.businessId !== businessId ||
      record.status !== "saved" ||
      draft.type !== "PURCHASE"
    )
      continue;
    if (record.ledgerSource) {
      linked.set(record.ledgerSource.entryId, record);
      continue;
    }
    if (
      !draft.postedToGst ||
      (draft.format?.currency ?? "INR") !== "INR" ||
      !validDate(draft.date)
    )
      continue;
    const totals = calculateInvoice(draft);
    result.push({
      id: record.id,
      recordId: record.id,
      gstin: normalizeGstin(draft.client.gstin),
      supplier: draft.client.name,
      number: draft.number,
      date: draft.date,
      amounts: amounts(totals.taxable, totals.tax),
      reverseCharge: Boolean(draft.reverseCharge),
      claimCredit: Boolean(draft.claimCredit) && !draft.reverseCharge,
    });
  }
  for (const entry of entries) {
    if (entry.businessId !== businessId || entry.type !== "PURCHASE") continue;
    const record = linked.get(entry.id);
    const calculated = invoiceAmounts(
      entry.inclusivePaise ?? entry.taxablePaise,
      entry.rateBps,
      entry.interstate,
      entry.inclusivePaise !== null,
    );
    result.push({
      id: entry.id,
      recordId: record?.id,
      gstin: normalizeGstin(record?.draft.client.gstin ?? ""),
      supplier: record?.draft.client.name || entry.referenceName || "",
      number: entry.invoice,
      date: entry.date.toISOString().slice(0, 10),
      amounts: amounts(calculated.taxablePaise, calculated.tax),
      reverseCharge: record ? Boolean(record.draft.reverseCharge) : null,
      claimCredit: entry.claimCredit,
    });
  }
  return result;
}

function keyFor(invoice: Pick<BookPurchase, "gstin" | "number" | "date">) {
  const number = invoice.number.trim().toUpperCase();
  return number && validGstin(invoice.gstin)
    ? JSON.stringify([invoice.gstin, number, fiscalYearOf(invoice.date)])
    : null;
}

function indexByKey<T extends Pick<BookPurchase, "gstin" | "number" | "date">>(
  invoices: readonly T[],
) {
  const index = new Map<string, T[]>();
  for (const invoice of invoices) {
    const key = keyFor(invoice);
    if (!key) continue;
    const group = index.get(key);
    if (group) group.push(invoice);
    else index.set(key, [invoice]);
  }
  return index;
}

export function reconcileGstr2b(
  statement: Gstr2bStatement,
  books: readonly BookPurchase[],
): ReconciliationRow[] {
  const bookIndex = indexByKey(books);
  const portalIndex = indexByKey(statement.invoices);
  const paired = new Set<BookPurchase>();
  const rows = statement.invoices.map((portal, index): ReconciliationRow => {
    const key = keyFor(portal)!;
    const candidates = bookIndex.get(key) ?? [];
    const base = { id: "portal-" + index, portal };
    if ((portalIndex.get(key)?.length ?? 0) > 1 || candidates.length > 1) {
      return {
        ...base,
        status: "review",
        notes: ["Duplicate invoice key. Check the records before matching."],
      };
    }
    const book = candidates[0];
    if (book) paired.add(book);
    const review = [];
    if (portal.documentType !== "R")
      review.push("Check the portal document type.");
    if (
      portal.reverseCharge !== false ||
      (book && book.reverseCharge !== false)
    )
      review.push("Check reverse charge.");
    if (portal.amounts.cess !== "0")
      review.push("Cess requires a manual check.");
    if (portal.date.slice(0, 7) > statement.period)
      review.push("Invoice date is after the statement month.");
    if (review.length)
      return { ...base, book, status: "review", notes: review };
    if (!book) return { ...base, status: "portalOnly", notes: [] };
    const differences = gstr2bAmounts
      .filter((amount) => portal.amounts[amount] !== book.amounts[amount])
      .map((amount) => amountLabels[amount]);
    if (portal.date !== book.date) differences.unshift("Invoice date");
    if (
      portal.total !== null &&
      portal.total !==
        gstr2bAmounts
          .reduce((sum, head) => sum + BigInt(book.amounts[head]), 0n)
          .toString()
    ) {
      differences.push("Invoice total");
    }
    return {
      ...base,
      book,
      status: differences.length ? "difference" : "matched",
      notes: differences,
    };
  });
  for (const book of books) {
    if (paired.has(book)) continue;
    const key = keyFor(book);
    if (
      book.date.slice(0, 7) !== statement.period &&
      (!key || !portalIndex.has(key))
    )
      continue;
    const notes = !key
      ? ["Add the supplier GSTIN and invoice number to match this entry."]
      : (bookIndex.get(key)?.length ?? 0) > 1 ||
          (portalIndex.get(key)?.length ?? 0) > 1
        ? ["Duplicate invoice key."]
        : book.reverseCharge
          ? ["Check reverse charge."]
          : [];
    rows.push({
      id: "book-" + book.id,
      book,
      status: notes.length ? "review" : "booksOnly",
      notes,
    });
  }
  return rows;
}

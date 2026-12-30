import { emptyTax, heads, invoiceAmounts, settle, totalTax } from "@/lib/gst";
import { calculateInvoice } from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { CachedEntry, CachedOpening } from "@/lib/ledger-data";

export function gstBook(
  businessId: string | undefined,
  start: Date,
  end: Date,
  businessEntries: ReadonlyMap<string, CachedEntry> | undefined,
  invoiceRecords: readonly InvoiceRecord[],
  openingRecord?: CachedOpening,
) {
  const ledgerInvoiceIds = new Map(
    invoiceRecords.flatMap((record) =>
      record.ledgerSource
        ? [[record.ledgerSource.entryId, record.id] as const]
        : [],
    ),
  );
  const entries = businessEntries
    ? [...businessEntries.values()]
        .filter((entry) => entry.date >= start && entry.date < end)
        .sort(
          (a, b) =>
            +b.date - +a.date ||
            +b.createdAt - +a.createdAt ||
            b.id.localeCompare(a.id),
        )
    : [];

  const output = emptyTax();
  const input = emptyTax();
  const registered = entries.map((entry) => {
    const { tax, totalPaise } = invoiceAmounts(
      entry.inclusivePaise ?? entry.taxablePaise,
      entry.rateBps,
      entry.interstate,
      entry.inclusivePaise !== null,
    );
    for (const head of heads) {
      if (entry.type === "SALE") output[head] += tax[head];
      if (entry.type === "PURCHASE" && entry.claimCredit)
        input[head] += tax[head];
    }
    return {
      ...entry,
      invoiceRecordId: ledgerInvoiceIds.get(entry.id),
      totalPaise,
      gstPaise: totalTax(tax),
      tax,
    };
  });
  for (const record of invoiceRecords) {
    const { draft } = record;
    if (
      record.businessId !== businessId ||
      record.status !== "saved" ||
      !draft.postedToGst ||
      record.ledgerSource ||
      (draft.format?.currency ?? "INR") !== "INR"
    )
      continue;
    const date = new Date(draft.date + "T00:00:00Z");
    if (!(date >= start && date < end)) continue;
    const totals = calculateInvoice(draft);
    const tax = draft.reverseCharge ? emptyTax() : totals.tax;
    const claimCredit =
      draft.type === "PURCHASE" &&
      Boolean(draft.claimCredit) &&
      !draft.reverseCharge;
    for (const head of heads) {
      if (draft.type === "SALE") output[head] += tax[head];
      if (claimCredit) input[head] += tax[head];
    }
    registered.push({
      id: record.id,
      invoiceRecordId: record.id,
      businessId: record.businessId,
      type: draft.type,
      invoice: draft.number,
      referenceName: draft.client.name,
      date,
      createdAt: date,
      taxablePaise: totals.taxable,
      inclusivePaise: null,
      rateBps: 0,
      interstate: draft.interstate,
      claimCredit,
      hasInvoicePdf: false,
      totalPaise: totals.total,
      gstPaise: totalTax(tax),
      tax,
    });
  }
  registered.sort(
    (a, b) =>
      +b.date - +a.date ||
      +b.createdAt - +a.createdAt ||
      b.id.localeCompare(a.id),
  );
  const opening = openingRecord ?? emptyTax();
  const available = {
    igst: input.igst + opening.igst,
    cgst: input.cgst + opening.cgst,
    state: input.state + opening.state,
  };
  const { payable, remaining } = settle(output, available);
  const sales = registered.filter((entry) => entry.type === "SALE");
  const purchases = registered.filter((entry) => entry.type === "PURCHASE");
  return {
    registered,
    sales,
    purchases,
    output,
    input,
    opening,
    available,
    payable,
    remaining,
  };
}

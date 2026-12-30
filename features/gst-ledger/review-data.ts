import { invoiceSupplyLabel } from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { invoiceCustomerKey } from "@/features/payments/receivables";
export function reviewData(
  records: readonly InvoiceRecord[],
  entries: GstEntry[],
  businessId: string,
  start: string,
  end: string,
  type: string,
  query: string,
  issue: string,
  drill: string | null,
) {
  const entriesById = new Map(
    entries.map((entry) => [entry.invoiceRecordId, entry]),
  );
  const rows = (() => {
    const posted = records.filter(
      (record) =>
        record.businessId === businessId &&
        record.status === "saved" &&
        (record.ledgerSource || record.draft.postedToGst),
    );
    const key = ({ id, draft }: InvoiceRecord) =>
      JSON.stringify([
        Number(draft.date.slice(0, 4)) -
          (draft.date.slice(5, 7) < "04" ? 1 : 0),
        draft.type,
        invoiceCustomerKey(draft.client, id),
        draft.number.trim().toUpperCase(),
      ]);
    const counts = new Map<string, number>();
    for (const record of posted)
      if (record.draft.number.trim())
        counts.set(key(record), (counts.get(key(record)) ?? 0) + 1);
    return posted
      .filter(({ draft }) => draft.date >= start && draft.date < end)
      .map((record) => {
        const { draft, id } = record;
        const entry = entriesById.get(id);
        const flags: Issue[] = [];
        if (draft.type === "PURCHASE" && !draft.client.gstin)
          flags.push("supplierGstin");
        if (!draft.placeOfSupply) flags.push("place");
        if (draft.placeOfSupply) {
          const supplier =
            draft.type === "SALE" ? draft.business : draft.client;
          const expected = /^\d{2}/.exec(supplier.gstin)?.[0];
          const actual = /\((\d{2})\)$/.exec(
            invoiceSupplyLabel(draft.placeOfSupply),
          )?.[1];
          if (expected && actual && (expected !== actual) !== draft.interstate)
            flags.push("mismatch");
        }
        if (draft.lines.some((line) => !line.hsn.trim())) flags.push("hsn");
        if ((counts.get(key(record)) ?? 0) > 1) flags.push("duplicate");
        if (
          draft.type === "PURCHASE" &&
          entry &&
          entry.gstPaise > 0n &&
          !entry.claimCredit &&
          !draft.reverseCharge
        )
          flags.push("itc");
        return {
          record,
          flags,
          gst: entry?.gstPaise,
          claimCredit: entry?.claimCredit,
        };
      });
  })();
  const term = query.trim().toLowerCase();
  const matched = rows.filter(
    ({ record: { draft } }) =>
      (!type || draft.type === type) &&
      (!term ||
        [draft.number, draft.client.name, draft.client.gstin].some((v) =>
          v.toLowerCase().includes(term),
        )),
  );
  const flagged = matched.filter(({ flags }) => flags.length);
  const drillRows = rows.filter(
    ({ record, gst, claimCredit }) =>
      (gst ?? 0n) > 0n &&
      (drill === "output"
        ? record.draft.type === "SALE"
        : record.draft.type === "PURCHASE" && claimCredit),
  );
  const visible = drill
    ? drillRows
    : matched.filter(
        ({ flags }) =>
          issue === "all" ||
          (issue === "queue" ? flags.length : flags.includes(issue as Issue)),
      );
  return { visible, flagged, matched, rows, drillRows };
}

export const issues = {
  supplierGstin: "Supplier GSTIN missing",
  place: "Place of supply missing",
  mismatch: "Supply type differs from state codes",
  hsn: "Items missing HSN/SAC",
  duplicate: "Possible duplicate invoice",
  itc: "Purchase GST without ITC claimed",
} as const;
export type Issue = keyof typeof issues;
export type GstEntry = {
  invoiceRecordId?: string;
  gstPaise: bigint;
  claimCredit: boolean;
};

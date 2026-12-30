import { emptyTax, heads } from "@/lib/gst";
import { invoiceSupplyLabel } from "@/features/invoices/domain/invoice";
import { invoiceCustomerKey } from "@/features/payments/receivables";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { GstBookEntry } from "./gst-register";
export function registerData(
  entries: GstBookEntry[],
  records: InvoiceRecord[],
  direction: "SALE" | "PURCHASE",
  search: string,
  source: string,
  rate: string,
  claim: string,
  party: string,
) {
  const indexed = new Map(records.map((record) => [record.id, record]));
  const directional = entries
    .filter((entry) => entry.type === direction)
    .map((entry) => {
      const record = indexed.get(entry.invoiceRecordId ?? "");
      const client = record?.draft.client;
      const rates =
        record && !record.ledgerSource
          ? [...new Set(record.draft.lines.map((line) => Number(line.rate)))]
          : [entry.rateBps / 100];
      return {
        ...entry,
        party: client?.name || entry.referenceName || "Unspecified party",
        gstin: client?.gstin || "",
        partyKey: client
          ? invoiceCustomerKey(client, entry.id)
          : entry.referenceName?.trim().toUpperCase() || entry.id,
        source:
          !record || record.ledgerSource
            ? record?.ledgerSource?.hasPdf
              ? "upload"
              : "recorded"
            : "built",
        rates,
        place: invoiceSupplyLabel(record?.draft.placeOfSupply ?? ""),
        reverseCharge: Boolean(record?.draft.reverseCharge),
      };
    });
  const rates = [...new Set(directional.flatMap((row) => row.rates))].sort(
    (a, b) => a - b,
  );
  const term = search.trim().toLowerCase();
  const matched = directional.filter(
    (row) =>
      (!source || source === row.source) &&
      (!rate || row.rates.includes(Number(rate))) &&
      (!claim || (claim === "claimed") === row.claimCredit) &&
      (!term ||
        [row.invoice, row.party, row.gstin].some((value) =>
          value.toLowerCase().includes(term),
        )),
  );
  const visible = matched.filter((row) => !party || row.partyKey === party);
  const groups = new Map<
    string,
    {
      name: string;
      gstin: string;
      count: number;
      taxable: bigint;
      tax: ReturnType<typeof emptyTax>;
    }
  >();
  for (const row of matched) {
    const current = groups.get(row.partyKey) ?? {
      name: row.party,
      gstin: row.gstin,
      count: 0,
      taxable: 0n,
      tax: emptyTax(),
    };
    current.count++;
    current.taxable += row.taxablePaise;
    for (const head of heads) current.tax[head] += row.tax[head];
    groups.set(row.partyKey, current);
  }
  const total = visible.reduce(
    (sum, row) => ({
      taxable: sum.taxable + row.taxablePaise,
      gst: sum.gst + row.gstPaise,
    }),
    { taxable: 0n, gst: 0n },
  );
  return { rates, visible, groups, total };
}

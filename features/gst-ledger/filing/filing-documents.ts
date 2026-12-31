import {
  calculateInvoice,
  invoiceSupplyLabel,
} from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { emptyTax, heads, totalTax } from "@/lib/gst";
import type { GstBookEntry } from "../gst-register";

type Tax = ReturnType<typeof emptyTax>;
export type FilingDocument = {
  title: string;
  note: string;
  columns: string[];
  rows: string[][];
  amountColumns: number[];
};
export type FilingKey = "outward" | "hsn" | "inward" | "summary" | "annual";

export const filingFeatures: Record<FilingKey, string> = {
  outward: "gst.filing.gstr1",
  hsn: "gst.filing.hsn",
  inward: "gst.filing.purchase_register",
  summary: "gst.filing.gstr3b",
  annual: "gst.filing.gstr9",
};

export const filingLabels: Record<FilingKey, string> = {
  outward: "GSTR-1 outward supplies",
  hsn: "GSTR-1 HSN/SAC working",
  inward: "Purchase register for GSTR-2B",
  summary: "GSTR-3B books summary",
  annual: "GSTR-9 annual books summary",
};

const amounts = ["Taxable value", "IGST", "CGST", "SGST / UTGST", "GST"];
const taxOnly = amounts.slice(1);
const money = (paise: bigint) => {
  const magnitude = paise < 0n ? -paise : paise;
  return (
    (paise < 0n ? "-" : "") +
    String(magnitude / 100n) +
    "." +
    String(magnitude % 100n).padStart(2, "0")
  );
};
const taxCells = (tax: Tax) =>
  [...heads.map((head) => tax[head]), totalTax(tax)].map(money);

function totals(rows: GstBookEntry[]) {
  const tax = emptyTax();
  let taxable = 0n;
  for (const row of rows) {
    taxable += row.taxablePaise;
    for (const head of heads) tax[head] += row.tax[head];
  }
  return [money(taxable), ...taxCells(tax)];
}

export function buildFilingDocument(
  key: FilingKey,
  entries: GstBookEntry[],
  records: InvoiceRecord[],
  settlement: { opening: Tax; payable: Tax },
): FilingDocument {
  const indexed = new Map(records.map((record) => [record.id, record]));
  const sales = entries.filter(({ type }) => type === "SALE");
  const purchases = entries.filter(({ type }) => type === "PURCHASE");
  const outward = key === "outward";
  const title = filingLabels[key];
  if (outward || key === "inward") {
    return {
      title,
      note: outward
        ? "Review GSTIN, place of supply, supply category and reverse charge before entering the return on the GST portal."
        : "Compare this purchase list with the portal’s GSTR-2B. Credit marked for claim in the books still needs eligibility and reconciliation checks.",
      columns: [
        "Invoice",
        "Date",
        outward ? "Customer" : "Supplier",
        outward ? "Recipient GSTIN" : "Supplier GSTIN",
        "Place of supply",
        "Supply type",
        "Reverse charge",
        ...amounts,
        "Invoice total",
        ...(outward ? [] : ["ITC in books", "GSTR-2B match"]),
      ],
      amountColumns: [7, 8, 9, 10, 11, 12],
      rows: (outward ? sales : purchases).map((entry) => {
        const draft = indexed.get(entry.invoiceRecordId ?? "")?.draft;
        return [
          entry.invoice,
          entry.date.toISOString().slice(0, 10),
          draft?.client.name || entry.referenceName || "",
          draft?.client.gstin || "",
          invoiceSupplyLabel(draft?.placeOfSupply ?? ""),
          entry.interstate ? "Interstate" : "Within state or UT",
          draft?.reverseCharge ? "Yes" : draft ? "No" : "Check invoice",
          money(entry.taxablePaise),
          ...taxCells(entry.tax),
          money(entry.totalPaise),
          ...(outward
            ? []
            : [
                entry.claimCredit ? "Marked for claim" : "Not marked for claim",
                "",
              ]),
        ];
      }),
    };
  }
  if (key === "hsn") {
    const rows: string[][] = [];
    for (const entry of sales) {
      const draft = indexed.get(entry.invoiceRecordId ?? "")?.draft;
      const items = draft?.lines.length ? calculateInvoice(draft) : undefined;
      if (
        !items ||
        items.taxable !== entry.taxablePaise ||
        (!draft?.reverseCharge &&
          heads.some((head) => items.tax[head] !== entry.tax[head]))
      ) {
        rows.push([
          entry.invoice,
          "Item details required",
          "",
          "",
          "",
          "",
          money(entry.taxablePaise),
          ...taxCells(entry.tax),
        ]);
        continue;
      }
      for (const line of items.lines) {
        rows.push([
          entry.invoice,
          line.hsn || "HSN/SAC required",
          line.description,
          line.unit,
          line.quantity,
          line.rate,
          money(line.taxablePaise),
          ...taxCells(draft?.reverseCharge ? emptyTax() : line.tax),
        ]);
      }
    }
    return {
      title,
      note: "Line-level worksheet. Verify the HSN/SAC, add missing item breakdowns from the original invoices, and complete the portal’s HSN summary.",
      columns: [
        "Invoice",
        "HSN/SAC",
        "Description",
        "Unit",
        "Quantity",
        "GST rate (%)",
        ...amounts,
      ],
      amountColumns: [4, 5, 6, 7, 8, 9, 10],
      rows,
    };
  }
  if (key === "annual") {
    const monthly = new Map<string, GstBookEntry[]>();
    for (const entry of entries) {
      const month = entry.date.toISOString().slice(0, 7);
      const bucket = monthly.get(month) ?? [];
      bucket.push(entry);
      monthly.set(month, bucket);
    }
    const monthlyRows = [...monthly]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([month, entries]) =>
        (["SALE", "PURCHASE"] as const).map((type) => {
          const rows = entries.filter((entry) => entry.type === type);
          return [
            month,
            type === "SALE" ? "Sales" : "Purchases",
            String(rows.length),
            ...totals(rows),
          ];
        }),
      );
    return {
      title,
      note: "Monthly books totals for the selected financial year. Compare with filed GSTR-1 and GSTR-3B and the GST portal’s annual-return data.",
      columns: ["Month", "Register", "Invoices", ...amounts],
      amountColumns: [2, 3, 4, 5, 6, 7],
      rows: [
        ...monthlyRows,
        ["Year total", "Sales", String(sales.length), ...totals(sales)],
        [
          "Year total",
          "Purchases",
          String(purchases.length),
          ...totals(purchases),
        ],
      ],
    };
  }
  const reverseCharge = (entry: GstBookEntry) =>
    indexed.get(entry.invoiceRecordId ?? "")?.draft.reverseCharge === true;
  return {
    title,
    note: "Books totals for comparison. Verify supply categories, reverse charge liability, eligible ITC and reversals against portal figures before filing.",
    columns: ["Books category", "Invoices", ...amounts],
    amountColumns: [1, 2, 3, 4, 5, 6],
    rows: [
      ...(
        [
          ["Outward supplies in books", sales],
          [
            "Outward supplies marked reverse charge",
            sales.filter(reverseCharge),
          ],
          ["Inward supplies in books", purchases],
          [
            "Inward supplies marked reverse charge",
            purchases.filter(reverseCharge),
          ],
          [
            "Purchases with ITC marked for claim",
            purchases.filter(({ claimCredit }) => claimCredit),
          ],
        ] as const
      ).map(([label, rows]) => [label, String(rows.length), ...totals(rows)]),
      ["Opening credit in LekhaVahi", "", "", ...taxCells(settlement.opening)],
      ["Estimated payable from books", "", "", ...taxCells(settlement.payable)],
    ],
  };
}

import { decimalToHundredths } from "@/lib/gst";
import { validDate } from "@/lib/period";

export const maxGstr2bBytes = 4 * 1024 * 1024;
const maxDocuments = 12_000;
export const gstr2bAmounts = [
  "taxable",
  "igst",
  "cgst",
  "sgst",
  "cess",
] as const;
export type Gstr2bAmount = (typeof gstr2bAmounts)[number];

export type Gstr2bInvoice = {
  gstin: string;
  supplier: string;
  number: string;
  date: string;
  documentType: string;
  amounts: Record<Gstr2bAmount, string>;
  total: string | null;
  reverseCharge: boolean | null;
  itc: "available" | "unavailable" | "unknown";
  reason: string;
};

export type Gstr2bStatement = {
  gstin: string;
  period: string;
  invoices: Gstr2bInvoice[];
  otherTables: string[];
};

export type SavedGstr2b = {
  digest: string;
  fileName: string;
  importedAt: string;
  statement: Gstr2bStatement;
};

export const validGstr2bPeriod = (period: string) =>
  /^20\d{2}-(0[1-9]|1[0-2])$/.test(period);
export const normalizeGstin = (value: string) => value.trim().toUpperCase();
export const validGstin = (value: string) =>
  /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(value);

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function field(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function invoiceDate(value: unknown) {
  const text = field(value);
  const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  const iso = date ? `${date[3]}-${date[2]}-${date[1]}` : text;
  return validDate(iso) ? iso : undefined;
}

function parseMoney(value: unknown) {
  const paise = decimalToHundredths(
    typeof value === "number" ? String(value) : field(value),
  );
  if (paise === null) throw new Error("Invalid tax amount or invoice value.");
  return paise;
}

function parseAmounts(invoice: Record<string, unknown>) {
  const amount = { taxable: 0n, igst: 0n, cgst: 0n, sgst: 0n, cess: 0n };
  const items = invoice.items ?? invoice.itms;
  // Portal payloads can provide totals directly or provide the tax details for each line.
  const rows =
    Array.isArray(items) && items.length
      ? items
      : invoice.txval !== undefined
        ? [invoice]
        : [];
  if (!rows.length || rows.length > 1000)
    throw new Error("Missing or unsupported invoice tax breakdown.");
  for (const value of rows) {
    const item = object(value);
    const line = object(item?.itm_det) ?? item;
    if (!line || line.txval === undefined)
      throw new Error("Missing taxable value.");
    for (const key of gstr2bAmounts) {
      const value = line[key === "taxable" ? "txval" : key];
      if (value === undefined) continue;
      amount[key] += parseMoney(value);
    }
  }
  if (rows[0] !== invoice)
    for (const key of gstr2bAmounts) {
      const reported = invoice[key === "taxable" ? "txval" : key];
      if (reported !== undefined && parseMoney(reported) !== amount[key]) {
        throw new Error("Invoice tax totals disagree with the line amounts.");
      }
    }
  return {
    taxable: amount.taxable.toString(),
    igst: amount.igst.toString(),
    cgst: amount.cgst.toString(),
    sgst: amount.sgst.toString(),
    cess: amount.cess.toString(),
  };
}

export function parseGstr2b(value: unknown): Gstr2bStatement {
  const envelope = object(value);
  const data = object(envelope?.data) ?? envelope;
  const gstin = normalizeGstin(field(data?.gstin));
  const returnPeriod = /^(0[1-9]|1[0-2])(20\d{2})$/.exec(field(data?.rtnprd));
  const docs = object(data?.docdata);
  if (!validGstin(gstin) || !returnPeriod || !docs) {
    throw new Error(
      "Use a GSTR-2B JSON download containing document details, GSTIN, and return period.",
    );
  }
  const period = `${returnPeriod[2]}-${returnPeriod[1]}`;
  const invoices: Gstr2bInvoice[] = [];
  const suppliers = docs.b2b ?? [];
  if (!Array.isArray(suppliers))
    throw new Error("The B2B table has an unsupported format.");

  for (const group of suppliers) {
    const supplier = object(group);
    const taxId = normalizeGstin(field(supplier?.ctin));
    if (!validGstin(taxId) || !Array.isArray(supplier?.inv))
      throw new Error("A B2B supplier has a missing GSTIN or invoice list.");
    for (const value of supplier.inv) {
      if (invoices.length >= maxDocuments)
        throw new Error("This file exceeds 12,000 B2B invoices.");
      const invoice = object(value);
      const number = field(invoice?.inum);
      const date = invoiceDate(invoice?.dt);
      if (!invoice || !number || number.length > 100 || !date)
        throw new Error("A B2B invoice has an invalid number or date.");
      const rev = field(invoice.rev).toUpperCase();
      const itc = field(invoice.itcavl).toUpperCase();
      invoices.push({
        gstin: taxId,
        supplier: field(supplier.trdnm).slice(0, 160),
        number,
        date,
        documentType: field(invoice.typ).toUpperCase().slice(0, 20),
        amounts: parseAmounts(invoice),
        total: invoice.val == null ? null : String(parseMoney(invoice.val)),
        reverseCharge: rev === "Y" ? true : rev === "N" ? false : null,
        itc:
          itc === "Y" ? "available" : itc === "N" ? "unavailable" : "unknown",
        reason: field(invoice.rsn).slice(0, 80),
      });
    }
  }
  const otherTables = Object.entries(docs)
    .filter(
      ([key, value]) =>
        key !== "b2b" &&
        (Array.isArray(value)
          ? value.length > 0
          : Boolean(object(value) && Object.keys(object(value)!).length)),
    )
    .map(([key]) => key.slice(0, 40).toUpperCase())
    .sort();
  return { gstin, period, invoices, otherTables };
}

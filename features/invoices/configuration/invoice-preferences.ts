import { configuredInvoiceNumber, invoiceCurrencies, invoiceDefaults, invoiceTemplates, type InvoicePreferences, type InvoiceNumbering, type InvoiceDraft } from "@/features/invoices/domain/invoice";

export const invoicePreferenceGroups = {
  salesNumbering: ["salesNumbering"],
  purchaseNumbering: ["purchaseNumbering"],
  currency: ["currency", "grouping"],
  template: ["template", "customAccent"],
  notes: ["notes"],
  delivery: ["paper", "delivery"],
} as const satisfies Record<string, readonly (keyof InvoicePreferences)[]>;

export type InvoicePreferenceGroup = keyof typeof invoicePreferenceGroups;

function parseNumbering(value: unknown): InvoiceNumbering | null {
  if (!value || typeof value !== "object") return null;
  const { prefix, suffix, startsAt, nextNumber, autoIncrement } = value as InvoiceNumbering;
  if (typeof prefix !== "string" || typeof suffix !== "string" || typeof autoIncrement !== "boolean"
    || !Number.isSafeInteger(startsAt) || startsAt < 1 || startsAt > 999999
    || !Number.isSafeInteger(nextNumber) || nextNumber < 1) return null;
  return { prefix, suffix, startsAt, nextNumber, autoIncrement };
}

export function parseInvoicePreferences(value: unknown): InvoicePreferences | null {
  if (!value || typeof value !== "object") return null;
  const p = value as InvoicePreferences;
  if (typeof p.currency !== "string" || !Object.hasOwn(invoiceCurrencies, p.currency)
    || typeof p.template !== "string" || !Object.hasOwn(invoiceTemplates, p.template)
    || !["indian", "international"].includes(p.grouping) || !["a4", "letter"].includes(p.paper)
    || !["download", "share"].includes(p.delivery)
    || typeof p.notes !== "string" || p.notes.length > 500
    || (p.customAccent !== undefined && (typeof p.customAccent !== "string" || !/^#[0-9a-f]{6}$/i.test(p.customAccent)))) return null;
  const legacy = p.salesNumbering === undefined && p.purchaseNumbering === undefined ? parseNumbering(p) : null;
  const salesNumbering = parseNumbering(p.salesNumbering) ?? legacy;
  const purchaseNumbering = parseNumbering(p.purchaseNumbering) ?? legacy;
  if (!salesNumbering || !purchaseNumbering) return null;
  const { currency, template, grouping, paper, delivery, notes, customAccent } = p;
  return { currency, template, grouping, paper, delivery, notes,
    salesNumbering: { ...salesNumbering }, purchaseNumbering: { ...purchaseNumbering },
    ...(customAccent === undefined ? {} : { customAccent }) };
}

export function readInvoicePreferences(value: unknown) {
  return parseInvoicePreferences(value) ?? invoiceDefaults;
}

export function validInvoiceNumbering(value: InvoiceNumbering, type: InvoiceDraft["type"]) {
  return [value.startsAt, value.nextNumber].every((number) =>
    /^[A-Za-z0-9/\-]{1,16}$/.test(configuredInvoiceNumber(value, type, number)));
}

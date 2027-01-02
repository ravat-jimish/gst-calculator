import { invoiceBankFields, type InvoiceBank } from "../domain/invoice-footer";
import {
  configuredInvoiceNumber,
  invoiceCurrencies,
  invoiceDefaults,
  invoiceTemplates,
  type InvoicePreferences,
  type InvoiceNumbering,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";

export const invoicePreferenceGroups = {
  salesNumbering: ["salesNumbering"],
  purchaseNumbering: ["purchaseNumbering"],
  currency: ["currency", "grouping"],
  template: ["template", "customAccent"],
  notes: ["notes"],
  signature: ["signatureImage"],
  bank: ["bankDetails", "defaultPaymentAccountId"],
  gst: ["gstReportingPeriod"],
  delivery: ["paper", "delivery"],
} as const satisfies Record<string, readonly (keyof InvoicePreferences)[]>;

export type InvoicePreferenceGroup = keyof typeof invoicePreferenceGroups;

function parseNumbering(value: unknown): InvoiceNumbering | null {
  if (!value || typeof value !== "object") return null;
  const { prefix, suffix, startsAt, nextNumber, autoIncrement } =
    value as InvoiceNumbering;
  if (
    typeof prefix !== "string" ||
    typeof suffix !== "string" ||
    typeof autoIncrement !== "boolean" ||
    !Number.isSafeInteger(startsAt) ||
    startsAt < 1 ||
    startsAt > 999999 ||
    !Number.isSafeInteger(nextNumber) ||
    nextNumber < 1
  )
    return null;
  return { prefix, suffix, startsAt, nextNumber, autoIncrement };
}

export function parseInvoicePreferences(
  value: unknown,
): InvoicePreferences | null {
  if (!value || typeof value !== "object") return null;
  const p = value as InvoicePreferences;
  if (
    typeof p.currency !== "string" ||
    !Object.hasOwn(invoiceCurrencies, p.currency) ||
    typeof p.template !== "string" ||
    !Object.hasOwn(invoiceTemplates, p.template) ||
    !["indian", "international"].includes(p.grouping) ||
    !["a4", "letter"].includes(p.paper) ||
    !["download", "share"].includes(p.delivery) ||
    typeof p.notes !== "string" ||
    p.notes.length > 500 ||
    (p.defaultPaymentAccountId !== undefined &&
      (typeof p.defaultPaymentAccountId !== "string" ||
        p.defaultPaymentAccountId.length > 128)) ||
    (p.customAccent !== undefined &&
      (typeof p.customAccent !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(p.customAccent)))
  )
    return null;
  const legacy =
    p.salesNumbering === undefined && p.purchaseNumbering === undefined
      ? parseNumbering(p)
      : null;
  const salesNumbering = parseNumbering(p.salesNumbering) ?? legacy;
  const purchaseNumbering = parseNumbering(p.purchaseNumbering) ?? legacy;
  if (!salesNumbering || !purchaseNumbering) return null;
  const bankDetails: InvoiceBank = {};
  for (const key of Object.keys(invoiceBankFields) as (keyof InvoiceBank)[]) {
    const value = p.bankDetails?.[key];
    if (
      value !== undefined &&
      (typeof value !== "string" || value.length > 100 || /[\r\n]/.test(value))
    )
      return null;
    if (value?.trim()) bankDetails[key] = value.trim();
  }
  const {
    currency,
    template,
    grouping,
    paper,
    delivery,
    notes,
    customAccent,
    signatureImage,
  } = p;
  return {
    currency,
    template,
    grouping,
    paper,
    delivery,
    notes,
    salesNumbering: { ...salesNumbering },
    purchaseNumbering: { ...purchaseNumbering },
    ...(typeof signatureImage === "string" &&
    signatureImage.length <= 180_000 &&
    /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(
      signatureImage,
    )
      ? { signatureImage }
      : {}),
    ...(p.gstReportingPeriod === "monthly" ||
    p.gstReportingPeriod === "quarterly"
      ? { gstReportingPeriod: p.gstReportingPeriod }
      : {}),
    ...(Object.keys(bankDetails).length ? { bankDetails } : {}),
    ...(p.defaultPaymentAccountId && {
      defaultPaymentAccountId: p.defaultPaymentAccountId,
    }),
    ...(customAccent === undefined ? {} : { customAccent }),
  };
}

export function readInvoicePreferences(value: unknown) {
  return parseInvoicePreferences(value) ?? invoiceDefaults;
}

export function invoiceFooterAccountId(
  draft: Pick<InvoiceDraft, "type" | "footerAccountId">,
  preferences: InvoicePreferences,
  isNew: boolean,
) {
  if (draft.type !== "SALE") return "";
  if (draft.footerAccountId !== undefined) return draft.footerAccountId;
  return isNew ? (preferences.defaultPaymentAccountId ?? "") : "";
}

export function validInvoiceNumbering(
  value: InvoiceNumbering,
  type: InvoiceDraft["type"],
) {
  return [value.startsAt, value.nextNumber].every((number) =>
    /^[A-Za-z0-9/\-]{1,16}$/.test(configuredInvoiceNumber(value, type, number)),
  );
}

import { buildInvoicePdf } from "@/features/invoices/pdf/invoice-pdf";
import {
  invoiceCurrencies,
  invoiceTemplates,
  type InvoiceDraft,
  type InvoiceTemplate,
} from "@/features/invoices/domain/invoice";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import { invoiceDocumentName } from "@/lib/document-name";
import { validDate } from "@/lib/period";
import type { InvoiceRequest } from "./contract";

export function invoiceFile(
  request: InvoiceRequest,
  business: {
    name: string;
    gstin: string;
    address: string | null;
    invoicePreferences: unknown;
  },
  saved?: { document: unknown; template: string },
) {
  const template = saved?.template ?? request.preview?.template;
  const draft = saved
    ? (saved.document as InvoiceDraft)
    : request.preview!.draft;
  if (
    !draft ||
    draft.type !== request.type ||
    !template ||
    !Object.hasOwn(invoiceTemplates, template) ||
    typeof draft.number !== "string" ||
    draft.number.length > 100 ||
    !validDate(draft.date) ||
    (draft.dueDate && !validDate(draft.dueDate)) ||
    !Array.isArray(draft.lines) ||
    draft.lines.length > 2000
  )
    throw new Error("Invalid invoice");
  if (!saved) {
    const preferences = readInvoicePreferences(business.invoicePreferences);
    const format = draft.format ?? preferences;
    if (
      !Object.hasOwn(invoiceCurrencies, format.currency) ||
      !["a4", "letter"].includes(format.paper) ||
      !["indian", "international"].includes(format.grouping) ||
      (format.customAccent && !/^#[0-9a-f]{6}$/i.test(format.customAccent)) ||
      JSON.stringify(draft).length > 1_000_000 ||
      draft.lines.some((line) =>
        [
          line.description,
          line.hsn,
          line.unit,
          line.price,
          line.quantity,
          line.rate,
        ].some((value) => typeof value !== "string" || value.length > 500),
      )
    )
      throw new Error("Invalid preview");
    draft.business = {
      name: business.name,
      gstin: business.gstin,
      address: business.address ?? "",
    };
    draft.signatureImage =
      draft.type === "SALE" ? preferences.signatureImage : undefined;
    draft.bankDetails =
      draft.type === "SALE" ? preferences.bankDetails : undefined;
  }
  const pdf = buildInvoicePdf(draft, template as InvoiceTemplate);
  return {
    name:
      invoiceDocumentName(business.name, draft.type, draft.number, draft.date) +
      ".pdf",
    bytes: new Uint8Array(pdf.output("arraybuffer")),
  };
}

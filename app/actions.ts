"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "../generated/prisma/client";
import { appPath } from "../lib/app-path";
import { auth } from "../lib/auth";
import { businessConstitutions, businessDetailsUrl } from "../lib/business";
import { db } from "../lib/db";
import { decimalToHundredths, invoiceAmounts } from "../lib/gst";
import { createInitialReceipt, initialPaymentDetails } from "../lib/initial-payment";
import type { InvoiceDraft } from "../lib/invoice-builder";
import { cachedReceiptSelect, invoicePaymentEditError, toCachedReceipt } from "../lib/receivables";
import { parseStockLines } from "../lib/inventory";
import { InventoryError, postInvoiceStock } from "../lib/inventory-posting";
import { cachedBusinessSelect, cachedEntrySelect, cachedOpeningSelect, toCachedEntry, type LedgerWrite } from "../lib/ledger-data";
import { maxInvoiceBytes } from "../lib/invoice-draft";
import { uploadInvoicePdf } from "../lib/invoice-storage";
import { isInvoicePdf, verifyInvoiceDraft } from "../lib/invoice-token";
import { reportingPeriod, validDate, type PeriodKind } from "../lib/period";
import { invoiceSectionUrl, viewUrl } from "../lib/views";

function redirectWithinApp(path: string): never {
  // An absolute URL works for both enhanced actions and ordinary form submissions.
  const origin = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;
  redirect(new URL(appPath(path), origin).href);
}

export async function updateProfile(form: FormData): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Sign in again to update your profile.";

  const name = String(form.get("name") ?? "").trim();
  const contactPhone = String(form.get("contactPhone") ?? "").trim();
  const jobTitle = String(form.get("jobTitle") ?? "").trim();
  if (!name || name.length > 100) return "Enter a name with up to 100 characters.";
  if (contactPhone.length > 32 || (contactPhone && !/^\+?[\d ().-]+$/.test(contactPhone))) {
    return "Enter a phone number using digits, spaces, or standard phone punctuation.";
  }
  if (contactPhone && contactPhone.replace(/\D/g, "").length < 5) return "Enter a valid phone number.";
  if (jobTitle.length > 100) return "Keep the job title to 100 characters or fewer.";

  const profile = await db.user.update({
    where: { id: session.user.id },
    data: { name, contactPhone: contactPhone || null, jobTitle: jobTitle || null },
    select: { name: true, contactPhone: true, jobTitle: true },
  });
  return { change: { kind: "profile", value: profile } };
}

export async function saveBusiness(
  context: { month: string; period: PeriodKind; activeBusinessId: string; fromSettings: boolean; editingId?: string },
  form: FormData,
): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Your session has expired. Sign in again to save this business.";
  const name = String(form.get("name") ?? "").trim();
  const gstin = String(form.get("gstin") ?? "")
    .trim()
    .toUpperCase();
  const ownerName = String(form.get("ownerName") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const constitution = String(form.get("constitution") ?? "");
  if (
    !name ||
    name.length > 100 ||
    !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)
  ) {
    return "Enter a business name and a 15-character GSTIN in the correct format.";
  }
  if (ownerName.length > 100 || address.length > 500) return "Use up to 100 characters for the owner name and 500 for the address.";
  if (constitution && !businessConstitutions.includes(constitution)) return "Choose a valid business type.";

  const data = { name, gstin, ownerName: ownerName || null, address: address || null, constitution: constitution || null };
  let business;
  try {
    business = context.editingId
      ? await db.business.update({
        where: { id: context.editingId, ownerId: session.user.id },
        data, select: cachedBusinessSelect,
      })
      : await db.business.create({ data: { ...data, ownerId: session.user.id }, select: cachedBusinessSelect });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return "That GSTIN is already registered on your account.";
      if (error.code === "P2025") return "This business is unavailable.";
      if (error.code === "P2003") return "Your account is unavailable. Sign in again to save this business.";
    }
    console.error("GST Ledger business write failed", {
      operation: context.editingId ? "update" : "create",
      errorName: error instanceof Error ? error.name : "UnknownError",
      code: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    return "Could not save the business. Try again in a moment.";
  }
  const destination = context.editingId
    ? businessDetailsUrl(business.id, context.activeBusinessId, context.month, false, context.period)
    : viewUrl(context.fromSettings ? "settings" : "dashboard", business.id, context.month, "business", context.period);
  return { change: { kind: "business", value: business }, destination };
}

export async function saveEntry(businessId: string, period: PeriodKind, editId: string | undefined, form: FormData): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const business = await db.business.findUnique({
    where: { id: businessId, ownerId: session.user.id },
  });
  if (!business) return "This business is unavailable.";

  const invoice = String(form.get("invoice") ?? "").trim();
  const referenceName = String(form.get("referenceName") ?? "").trim();
  const date = validDate(String(form.get("date") ?? ""));
  const type = form.get("type");
  const supply = form.get("supply");
  const amount = decimalToHundredths(String(form.get("amount") ?? ""));
  const includesGst = form.get("includesGst") === "on";
  const rate = decimalToHundredths(String(form.get("rate") ?? ""));
  if (
    !invoice ||
    invoice.length > 100 ||
    !date ||
    amount === null ||
    amount <= 0n ||
    rate === null ||
    rate > 10000n ||
    (type !== "SALE" && type !== "PURCHASE") ||
    (supply !== "intra" && supply !== "inter")
  ) {
    return "Check the invoice details. Use a positive amount and a GST rate from 0 to 100%.";
  }
  const rateBps = Number(rate);
  const inventoryLines = parseStockLines(String(form.get("inventoryLines") ?? ""));
  if (!inventoryLines) return "Check the item quantities, prices, and GST rates.";
  const interstate = supply === "inter";
  const { taxablePaise, totalPaise } = invoiceAmounts(amount, rateBps, interstate, includesGst);
  if (editId && !await db.entry.findUnique({ where: { id: editId, businessId: business.id, type }, select: { id: true } })) {
    return "This GST invoice is unavailable.";
  }
  const paymentInput = {
    status: editId ? "unpaid" : String(form.get("paymentStatus") ?? "unpaid"),
    amount: String(form.get("paymentAmount") ?? ""),
    date: String(form.get("paymentDate") ?? ""),
  };
  const paymentValidation = initialPaymentDetails(paymentInput, totalPaise);
  if (typeof paymentValidation === "string") return paymentValidation;
  const supplier = type === "PURCHASE";
  const partyId = String(form.get(supplier ? "supplierId" : "customerId") ?? "");
  const contact = partyId ? await db.tradingParty.findUnique({
    where: { id: partyId, userId: session.user.id, kind: supplier ? "SUPPLIER" : "CUSTOMER" },
  }) : null;
  if (partyId && !contact) return `The selected ${supplier ? "supplier" : "customer"} is unavailable.`;
  if (referenceName.length > 100) return "Keep the reference name to 100 characters or fewer.";
  const client = contact ? {
    name: contact.name, gstin: contact.gstin, address: contact.address,
    ...(supplier ? { supplierId: contact.id } : { customerId: contact.id }),
  }
    : { name: referenceName, gstin: "", address: "" };
  const data: Prisma.EntryUncheckedCreateInput = {
    businessId: business.id, invoice, referenceName: client.name || null, date, type,
    taxablePaise, inclusivePaise: includesGst ? amount : null, rateBps, interstate,
    claimCredit: type === "PURCHASE" && form.get("credit") === "on",
  };
  const pdf = form.get("invoicePdf");
  const token = form.get("invoiceDraft");
  const requestId = String(form.get("requestId") ?? "");
  if (!editId && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) return "Reopen the invoice form and try again.";
  let uploadId: string | undefined;
  let attachment: Pick<Prisma.EntryUncheckedCreateInput, "invoiceDocument" | "invoiceExtraction"> = {};
  try {
    if (pdf || token) {
      if (!(pdf instanceof File) || pdf.size > maxInvoiceBytes || typeof token !== "string" || !await isInvoicePdf(pdf)) {
        return "Select and scan the invoice PDF again.";
      }
      const bytes = new Uint8Array(await pdf.arrayBuffer());
      const draft = verifyInvoiceDraft(token, session.user.id, business.id, bytes);
      if (!draft) return "The PDF draft expired or changed. Scan it again before saving.";
      uploadId = draft.id;
      const existing = !editId && await db.entry.findUnique({ where: { id: draft.id, businessId: business.id }, select: { id: true } });
      if (!existing) attachment = {
        invoiceDocument: await uploadInvoicePdf(draft.id, pdf, bytes),
        invoiceExtraction: JSON.parse(JSON.stringify(draft.extraction)) as Prisma.InputJsonValue,
      };
    }

    const result = await db.$transaction(async (tx) => {
      const sourceId = editId ?? uploadId ?? requestId;
      const existing = sourceId ? await tx.builtInvoice.findUnique({
        where: { entryId: sourceId, businessId: business.id },
        include: { allocations: { select: { amountMinor: true } } },
      }) : null;
      const previous = existing?.document as InvoiceDraft | undefined;
      const ids = [...new Set(inventoryLines.flatMap((line) => line.catalogItemId ? [line.catalogItemId] : []))];
      if (ids.length) {
        const own = await tx.catalogItem.findMany({ where: { id: { in: ids }, userId: session.user.id }, select: { id: true, unit: true } });
        if (inventoryLines.some((line) => line.catalogItemId && !own.some((item) => item.id === line.catalogItemId && item.unit === line.unit)
          && !previous?.lines.some((old) => old.id === line.id && old.catalogItemId === line.catalogItemId && old.unit === line.unit))) {
          return "Choose items from your Item Master.";
        }
      }
      const linkedClient = editId && !contact && previous && previous.client.name === referenceName ? previous.client : client;
      if (editId && previous && existing) {
        const paid = existing.allocations.reduce((sum, line) => sum + line.amountMinor, 0n);
        const issue = invoicePaymentEditError(existing.id, previous, { ...previous, type, client: linkedClient }, paid, totalPaise);
        if (issue) return issue;
      }
      const entry = editId ? await tx.entry.update({
        where: { id: editId, businessId: business.id, type }, data: { ...data, ...attachment }, select: cachedEntrySelect,
      }) : await tx.entry.upsert({
        where: { id: sourceId, businessId: business.id }, create: { ...data, ...attachment, id: sourceId }, update: {}, select: cachedEntrySelect,
      });
      if (existing && !editId) {
        const receipt = await tx.paymentReceipt.findUnique({ where: { id: `initial:${existing.id}` }, select: cachedReceiptSelect });
        const movements = await tx.stockMovement.findMany({ where: { businessId: business.id, invoiceId: existing.id } });
        return { entry, linked: existing, receipt: receipt ? toCachedReceipt(receipt) : undefined, movements };
      }
      const total = invoiceAmounts(entry.inclusivePaise ?? entry.taxablePaise, entry.rateBps,
        entry.interstate, entry.inclusivePaise !== null).totalPaise;
      const payment = initialPaymentDetails(paymentInput, total);
      if (typeof payment === "string") throw new Error(payment);
      const savedName = entry.referenceName ?? "";
      const document: InvoiceDraft = {
        type: entry.type, number: entry.invoice, date: entry.date.toISOString().slice(0, 10), interstate: entry.interstate,
        client: linkedClient.name === savedName && entry.type === type ? linkedClient : { name: savedName, gstin: "", address: "" },
        business: { name: business.name, gstin: business.gstin, address: business.address ?? "" },
        placeOfSupply: "", reverseCharge: false, lines: inventoryLines,
        trackStock: form.get("inventoryTrack") === "on",
        stockDate: String(form.get("inventoryDate") ?? ""),
        allowNegativeStock: form.get("inventoryAllowNegative") === "on",
      };
      const linked = existing ? await tx.builtInvoice.update({ where: { id: existing.id }, data: { document, totalMinor: total } })
        : await tx.builtInvoice.create({ data: {
        id: `ledger:${entry.id}`, entryId: entry.id, businessId: business.id, document,
        template: "modern", status: "saved", totalMinor: total,
      } });
      const movements = document.trackStock || previous?.trackStock ? await postInvoiceStock(tx, business, linked.id, document) : undefined;
      const receipt = await createInitialReceipt(tx, business.id, linked.id, payment);
      return { entry, linked, receipt, movements };
    }, { isolationLevel: "Serializable" });
    if (typeof result === "string") return result;
    const { entry, linked, receipt, movements } = result;
    return {
      change: { kind: "entry", value: toCachedEntry(entry), receipt, movements, invoice: {
        id: linked.id, businessId: linked.businessId, draft: linked.document as InvoiceDraft, template: "modern", status: "saved",
        ledgerSource: { entryId: entry.id, hasPdf: entry.invoiceDocument != null, total: linked.totalMinor },
      } },
      destination: invoiceSectionUrl("create", business.id, entry.date.toISOString().slice(0, 7), period),
    };
  } catch (error) {
    if (error instanceof InventoryError) return error.message;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return "The invoice or its payments changed while saving. Try again.";
    return "Could not save the invoice and payment. Your form is still here. Try saving again.";
  }
}

export async function saveOpeningCredit(
  businessId: string,
  month: string,
  period: PeriodKind,
  form: FormData,
): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const business = await db.business.findUnique({
    where: { id: businessId, ownerId: session.user.id },
  });
  if (!business || reportingPeriod(month, period).startMonth !== month)
    return "This business or reporting month is unavailable.";

  const [igst, cgst, state] = ["igst", "cgst", "state"].map((head) =>
    decimalToHundredths(String(form.get(head) || "0")),
  );
  if (igst === null || cgst === null || state === null)
    return "Enter amounts with up to two decimal places.";
  const opening = await db.openingCredit.upsert({
    where: { businessId_month: { businessId: business.id, month } },
    create: { businessId: business.id, month, igst, cgst, state },
    update: { igst, cgst, state },
    select: cachedOpeningSelect,
  });
  return { change: { kind: "opening", value: opening } };
}

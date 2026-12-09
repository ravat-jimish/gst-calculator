"use server";

import { headers } from "next/headers";
import { Prisma } from "../generated/prisma/client";
import { auth } from "../lib/auth";
import { db } from "../lib/db";
import { readInvoicePreferences } from "../lib/invoice-preferences";
import { configuredInvoiceNumber, invoiceNumberingKey, type InvoicePreferences, calculateInvoice, invoiceQuantity, invoiceTemplates, type InvoiceDraft } from "../lib/invoice-builder";
import { todayInIndia, validDate } from "../lib/period";
import { cachedReceiptSelect, invoiceCustomerKey, invoicePaymentEditError, toCachedReceipt, type Receipt } from "../lib/receivables";
import type { InvoiceRecord } from "./invoice-builder";
import { createInitialReceipt, initialPaymentDetails, type InitialPayment } from "../lib/initial-payment";
import { InventoryError, postInvoiceStock } from "../lib/inventory-posting";
import { parseStockLines, type Movement } from "../lib/inventory";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function discardInvoiceDraft(id: string): Promise<string | null> {
  if (typeof id !== "string" || !uuid.test(id)) return "This draft is no longer available.";
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Sign in again to discard the draft.";
  const { count } = await db.builtInvoice.deleteMany({
    where: { id, status: "draft", entryId: null, business: { ownerId: session.user.id }, allocations: { none: {} } },
  });
  return count ? null : "This draft is no longer available.";
}

async function ownedBusiness(businessId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  return db.business.findFirst({ where: { id: businessId, ownerId: session.user.id } });
}

export async function persistInvoice(record: InvoiceRecord, initialPayment?: InitialPayment, editSaved = false, editDraft = false, generatedSequence?: number): Promise<string | { receipt?: Receipt; draft: InvoiceDraft; movements?: Movement[]; preferences?: InvoicePreferences }> {
  const business = await ownedBusiness(record.businessId);
  if (!business) return "Business unavailable.";
  const { id, status, template } = record;
  const draft: InvoiceDraft = { ...record.draft, business: { name: business.name, gstin: business.gstin, address: business.address ?? "" } };
  if (!uuid.test(id) || !Object.hasOwn(invoiceTemplates, template) || !["draft", "saved"].includes(status)
    || !["SALE", "PURCHASE"].includes(draft.type) || !Array.isArray(draft.lines)) return "Invalid invoice.";
  if (status === "saved" && (!validDate(draft.date) || !/^[A-Za-z0-9/\-]{1,16}$/.test(draft.number)
    || !draft.client.name.trim() || !draft.client.address.trim() || !draft.placeOfSupply || !draft.lines.length)) {
    return "Complete the invoice details before saving.";
  }
  if (status === "saved") {
    const lines = parseStockLines(JSON.stringify(draft.lines));
    if (!lines) return "Check the quantities, prices, GST rates, and stock quantities on your invoice.";
    draft.lines = lines;
  }
  const totalMinor = calculateInvoice(draft).total;
  if (totalMinor < 0n || totalMinor > 9223372036854775807n) return "Invoice amount is out of range.";
  const payment = status === "saved" && !editSaved && initialPayment ? initialPaymentDetails(initialPayment, totalMinor) : null;
  if (typeof payment === "string") return payment;

  const data = {
    businessId: business.id,
    document: draft,
    status,
    template,
    finalNumber: status === "saved" ? draft.number.toUpperCase() : null,
    totalMinor,
  };
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.builtInvoice.findUnique({ where: { id },
        include: { business: { select: { ownerId: true } }, allocations: { select: { amountMinor: true } } } });
      if (existing && existing.business.ownerId !== business.ownerId) return "Invoice unavailable.";
      if (editDraft && !existing) return "This draft is no longer available.";
      if (existing?.entryId) return "Edit this invoice in the GST ledger.";
      if (editSaved && existing?.status !== "saved") return "This saved invoice is unavailable.";
      if (existing?.status === "saved") {
        if (existing.businessId !== business.id || status !== "saved") return "A saved invoice must stay with its original business.";
        if (!editSaved) {
          const receipt = await tx.paymentReceipt.findUnique({ where: { id: `initial:${id}` }, select: cachedReceiptSelect });
          const movements = await tx.stockMovement.findMany({ where: { businessId: business.id, invoiceId: id } });
          return { draft: existing.document as InvoiceDraft, receipt: receipt ? toCachedReceipt(receipt) : undefined, movements };
        }
        const paid = existing.allocations.reduce((sum, line) => sum + line.amountMinor, 0n);
        const editError = invoicePaymentEditError(id, existing.document as InvoiceDraft, draft, paid, totalMinor);
        if (editError) return editError;
      }
      const previousDraft = existing?.document as InvoiceDraft | undefined;
      draft.postedToGst = status === "saved" && (draft.format?.currency ?? "INR") === "INR" &&
        (!editSaved || Boolean(previousDraft?.postedToGst));
      if (status === "saved" && draft.lines.some((line) => line.catalogItemId)) {
        const tracked = draft.lines.filter((line) => line.catalogItemId);
        const prior = previousDraft?.lines ?? [];
        const items = await tx.catalogItem.findMany({
          where: { userId: business.ownerId, id: { in: tracked.map((line) => line.catalogItemId!) } },
          select: { id: true, unit: true },
        });
        const units = new Map(items.map((item) => [item.id, item.unit]));
        if (tracked.some((line) => !invoiceQuantity(line.quantity) || (units.get(line.catalogItemId!) !== line.unit &&
          !prior.some((old) => old.id === line.id && old.catalogItemId === line.catalogItemId && old.unit === line.unit)))) {
          return "Use the saved Item Master unit for linked items.";
        }
      }
      if (existing) await tx.builtInvoice.update({ where: { id }, data });
      else await tx.builtInvoice.create({ data: { id, ...data } });
      const movements = status === "saved" && (draft.trackStock || previousDraft?.trackStock)
        && !(editSaved && previousDraft?.trackStock && !previousDraft.stockDate && !draft.stockDate)
        ? await postInvoiceStock(tx, business, id, draft) : undefined;
      const receipt = await createInitialReceipt(tx, business.id, id, payment);
      let preferences: InvoicePreferences | undefined;
      if (!editSaved && status === "saved" && generatedSequence !== undefined && Number.isSafeInteger(generatedSequence)) {
        const currentBusiness = await tx.business.findUniqueOrThrow({ where: { id: business.id }, select: { invoicePreferences: true } });
        const current = readInvoicePreferences(currentBusiness.invoicePreferences);
        const numberingKey = invoiceNumberingKey(draft.type);
        const numbering = current[numberingKey];
        if (numbering.autoIncrement && generatedSequence >= numbering.nextNumber && generatedSequence < Number.MAX_SAFE_INTEGER
          && configuredInvoiceNumber(numbering, draft.type, generatedSequence).toUpperCase() === data.finalNumber) {
          preferences = { ...current, [numberingKey]: { ...numbering, nextNumber: generatedSequence + 1 } };
          await tx.business.update({ where: { id: business.id }, data: { invoicePreferences: preferences } });
        }
      }
      return { receipt, draft, movements, preferences };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof InventoryError) return error.message;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "The invoice number is already in use. Check the invoice list.";
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return "The invoice or its payments changed while saving. Try again.";
    return "Could not save the invoice. Try again.";
  }
}

export async function recordReceipt(input: {
  id: string;
  businessId: string;
  date: string;
  reference: string;
  received: bigint;
  allocations: { invoiceId: string; amount: bigint }[];
}): Promise<string | Receipt> {
  const business = await ownedBusiness(input.businessId);
  if (!business) return "Business unavailable.";
  const { id, date, received, allocations } = input;
  const reference = input.reference.trim();
  if (!uuid.test(id) || !validDate(date) || date > todayInIndia() || reference.length > 120) return "Enter a valid receipt date and reference.";
  if (typeof received !== "bigint" || received <= 0n || !allocations.length
    || allocations.some(({ amount }) => typeof amount !== "bigint" || amount <= 0n)
    || allocations.reduce((sum, { amount }) => sum + amount, 0n) !== received) return "Allocate the full payment amount.";
  const ids = allocations.map(({ invoiceId }) => invoiceId);
  if (new Set(ids).size !== ids.length) return "Allocate each invoice only once.";

  try {
    return await db.$transaction(async (tx) => {
      const previous = await tx.paymentReceipt.findUnique({ where: { id }, select: cachedReceiptSelect });
      if (previous) {
        const sameReceipt = previous.businessId === business.id && previous.receivedOn === date
          && previous.reference === reference && previous.allocations.length === allocations.length
          && allocations.every(({ invoiceId, amount }) => previous.allocations.some((line) =>
            line.invoiceId === invoiceId && line.amountMinor === amount));
        return sameReceipt ? toCachedReceipt(previous) : "This receipt was already recorded with different details. Refresh and check payment history.";
      }
      const invoices = await tx.builtInvoice.findMany({
        where: { id: { in: ids }, businessId: business.id, status: "saved" },
        include: { allocations: { select: { amountMinor: true } } },
      });
      if (invoices.length !== ids.length) return "An invoice is no longer available.";
      const keys = new Set<string>();
      const byId = new Map(allocations.map(({ invoiceId, amount }) => [invoiceId, amount]));
      for (const invoice of invoices) {
        const draft = invoice.document as InvoiceDraft;
        keys.add(JSON.stringify([draft.type, invoiceCustomerKey(draft.client, invoice.id), draft.format?.currency ?? "INR"]));
        const paid = invoice.allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0n);
        if (byId.get(invoice.id)! > invoice.totalMinor - paid) return "A payment exceeds an invoice balance. Refresh the balances and try again.";
      }
      if (keys.size > 1) return "Choose invoices of the same type, party, and currency.";
      const receipt = await tx.paymentReceipt.create({
        data: { id, businessId: business.id, receivedOn: date, reference,
          allocations: { create: allocations.map(({ invoiceId, amount }) => ({ invoiceId, amountMinor: amount })) } },
        select: cachedReceiptSelect,
      });
      return toCachedReceipt(receipt);
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return "Balances changed while saving. Refresh and review the allocation.";
    return "Could not record the receipt. Try again.";
  }
}

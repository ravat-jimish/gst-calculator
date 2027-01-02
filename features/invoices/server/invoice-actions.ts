"use server";

import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import {
  configuredInvoiceNumber,
  invoiceNumberingKey,
  type InvoicePreferences,
  calculateInvoice,
  invoiceQuantity,
  invoiceTemplates,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";
import { validDate } from "@/lib/period";
import {
  cachedReceiptSelect,
  invoicePaymentEditError,
  toCachedReceipt,
  type Receipt,
} from "@/features/payments/receivables";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import {
  createInitialReceipt,
  initialPaymentDetails,
  type InitialPayment,
} from "@/features/payments/initial-payment";
import { validatePaymentAccount } from "@/features/payments/accounts/store";
import { paymentOptions, resolvePaymentFooter } from "./payment-footer";
import {
  InventoryError,
  postInvoiceStock,
} from "@/features/inventory/stock/invoice-stock-posting";
import {
  parseStockLines,
  type Movement,
} from "@/features/inventory/stock/stock-calculations";

import {
  itemInBusiness,
  partyInBusiness,
} from "@/features/business-team/master-scope";
import {
  sessionAccess,
  accessFor,
  permits,
  invoicePermission,
  consumeMonthly,
} from "@/features/business-team/access";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function loadInvoicePaymentOptions(businessId: string) {
  const context = await sessionAccess(businessId, "payments.accounts.view");
  if (
    !context ||
    !["create", "edit", "draft.save"].some((action) =>
      permits(context.access, invoicePermission("SALE", action)),
    )
  )
    return [];
  return paymentOptions(db, businessId, context.access);
}

export async function discardInvoiceDraft(id: string): Promise<string | null> {
  if (typeof id !== "string" || !uuid.test(id))
    return "This draft is no longer available.";
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again to discard the draft.";
  const row = await db.builtInvoice.findUnique({
    where: { id },
    select: { businessId: true, document: true },
  });
  if (
    !row ||
    !(await sessionAccess(
      row.businessId,
      invoicePermission((row.document as InvoiceDraft).type, "draft.delete"),
    ))
  )
    return "This draft is unavailable.";
  const { count } = await db.builtInvoice.deleteMany({
    where: {
      id,
      status: "draft",
      entryId: null,
      businessId: row.businessId,
      business: { suspendedAt: null },
      allocations: { none: {} },
    },
  });
  return count ? null : "This draft is no longer available.";
}

export async function persistInvoice(
  record: InvoiceRecord,
  initialPayment?: InitialPayment,
  editSaved = false,
  editDraft = false,
  generatedSequence?: number,
): Promise<
  | string
  | {
      receipt?: Receipt;
      draft: InvoiceDraft;
      movements?: Movement[];
      preferences?: InvoicePreferences;
    }
> {
  const context = await sessionAccess(record.businessId);
  if (!context) return "Business unavailable.";
  const { business, actorId } = context;
  const { id, status, template } = record;
  const draft: InvoiceDraft = {
    ...record.draft,
    business: {
      name: business.name,
      gstin: business.gstin,
      address: business.address ?? "",
    },
  };
  if (
    draft.dueDate &&
    (!validDate(draft.dueDate) || draft.dueDate < draft.date)
  )
    return "Enter a due date on or after the invoice date.";
  if (!draft.dueDate) delete draft.dueDate;
  delete draft.signatureImage;
  delete draft.bankDetails;
  delete draft.paymentFooter;
  if (
    draft.deliveryAddress !== undefined &&
    (typeof draft.deliveryAddress !== "string" ||
      draft.deliveryAddress.length > 500)
  )
    return "Check the delivery address.";
  if (
    !uuid.test(id) ||
    !Object.hasOwn(invoiceTemplates, template) ||
    !["draft", "saved"].includes(status) ||
    !["SALE", "PURCHASE"].includes(draft.type) ||
    !Array.isArray(draft.lines)
  )
    return "Invalid invoice.";
  if (
    status === "saved" &&
    (!validDate(draft.date) ||
      !/^[A-Za-z0-9/\-]{1,16}$/.test(draft.number) ||
      !draft.client.name.trim() ||
      !draft.client.address.trim() ||
      !draft.placeOfSupply ||
      !draft.lines.length)
  ) {
    return "Complete the invoice details before saving.";
  }
  if (
    status === "saved" &&
    draft.type === "SALE" &&
    !editSaved &&
    !draft.business.address.trim()
  ) {
    return "Add the supplier address in business settings before issuing this invoice.";
  }
  if (status === "saved") {
    const lines = parseStockLines(JSON.stringify(draft.lines));
    if (!lines)
      return "Check the quantities, prices, GST rates, and stock quantities on your invoice.";
    draft.lines = lines;
  }
  const totalMinor = calculateInvoice(draft).total;
  if (totalMinor < 0n || totalMinor > 9223372036854775807n)
    return "Invoice amount is out of range.";
  const payment =
    status === "saved" && !editSaved && initialPayment
      ? initialPaymentDetails(initialPayment, totalMinor)
      : null;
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
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(business.id, actorId, tx);
        if (!fresh) return "Business unavailable.";
        const { access } = fresh;
        const can = (action: string) =>
          permits(access, invoicePermission(draft.type, action));
        if (
          !can(
            editSaved ? "edit" : status === "draft" ? "draft.save" : "create",
          ) ||
          (status === "saved" && !editSaved && !can("post"))
        )
          return "Your role or plan does not allow this invoice action.";
        if (
          payment &&
          !permits(
            access,
            draft.type === "SALE"
              ? "payments.receive.create"
              : "payments.pay.create",
          )
        )
          return "You cannot record this payment.";
        if (payment) {
          const issue = await validatePaymentAccount(
            tx,
            access,
            business.id,
            payment.accountId,
            draft.format?.currency ?? "INR",
          );
          if (issue) return issue;
        }
        if (
          draft.trackStock &&
          !permits(
            access,
            draft.type === "SALE"
              ? "inventory.stock.issue"
              : "inventory.stock.receipt",
          )
        )
          return "You cannot record stock for this invoice.";
        if (
          draft.allowNegativeStock &&
          !permits(access, "inventory.stock.negative.allow")
        )
          return "Negative stock requires permission.";
        const existing = await tx.builtInvoice.findUnique({
          where: { id },
          include: {
            business: { select: { ownerId: true, suspendedAt: true } },
            allocations: { select: { amountMinor: true } },
          },
        });
        if (
          existing &&
          (existing.business.ownerId !== business.ownerId ||
            existing.business.suspendedAt ||
            existing.businessId !== business.id ||
            (existing.document as InvoiceDraft).type !== draft.type)
        )
          return "Invoice unavailable.";
        if (editDraft && !existing) return "This draft is no longer available.";
        if (existing?.entryId) return "Edit this invoice in the GST ledger.";
        if (editSaved && existing?.status !== "saved")
          return "This saved invoice is unavailable.";
        if (existing?.status === "saved") {
          if (existing.businessId !== business.id || status !== "saved")
            return "A saved invoice must stay with its original business.";
          if (!editSaved) {
            const receipt = await tx.paymentReceipt.findUnique({
              where: { id: `initial:${id}` },
              select: cachedReceiptSelect,
            });
            const movements = await tx.stockMovement.findMany({
              where: { businessId: business.id, invoiceId: id },
            });
            return {
              draft: existing.document as InvoiceDraft,
              receipt: receipt ? toCachedReceipt(receipt) : undefined,
              movements,
            };
          }
          const paid = existing.allocations.reduce(
            (sum, line) => sum + line.amountMinor,
            0n,
          );
          const editError = invoicePaymentEditError(
            id,
            existing.document as InvoiceDraft,
            draft,
            paid,
            totalMinor,
          );
          if (editError) return editError;
        }
        const previousDraft = existing?.document as InvoiceDraft | undefined;
        if (
          previousDraft?.trackStock &&
          !permits(
            access,
            draft.type === "SALE"
              ? "inventory.stock.issue"
              : "inventory.stock.receipt",
          )
        )
          return "You cannot change stock for this invoice.";
        if (
          editSaved &&
          previousDraft &&
          JSON.stringify(previousDraft.lines) !== JSON.stringify(draft.lines) &&
          !can("items.edit")
        )
          return "You cannot edit invoice items.";
        const configured = readInvoicePreferences(
          fresh.business.invoicePreferences,
        );
        const paymentError = await resolvePaymentFooter(
          tx,
          business.id,
          access,
          draft,
          configured.bankDetails,
          existing?.status === "saved" ? previousDraft : undefined,
        );
        if (paymentError) return paymentError;
        if (draft.type === "SALE" && status === "saved") {
          const footer =
            existing?.status === "saved" ? previousDraft : configured;
          if (footer?.signatureImage)
            draft.signatureImage = footer.signatureImage;
        }
        draft.postedToGst =
          status === "saved" &&
          (draft.format?.currency ?? "INR") === "INR" &&
          (!editSaved || Boolean(previousDraft?.postedToGst));
        const partyId =
          draft.type === "SALE"
            ? draft.client.customerId
            : draft.client.supplierId;
        const priorParty =
          draft.type === "SALE"
            ? previousDraft?.client.customerId
            : previousDraft?.client.supplierId;
        if (
          partyId &&
          partyId !== priorParty &&
          !permits(
            access,
            draft.type === "SALE" ? "customers.view" : "suppliers.view",
          )
        )
          return "This party is unavailable in this business.";
        if (
          !permits(access, "inventory.items.view") &&
          draft.lines.some(
            (line) =>
              line.catalogItemId &&
              !previousDraft?.lines.some(
                (old) => old.catalogItemId === line.catalogItemId,
              ),
          )
        )
          return "You cannot link items from the Item Master.";
        if (
          partyId &&
          !(await tx.tradingParty.findFirst({
            where: {
              id: partyId,
              userId: business.ownerId,
              kind: draft.type === "SALE" ? "CUSTOMER" : "SUPPLIER",
              OR: [{ teamBusinessId: business.id }, { teamBusinessId: null }],
            },
            select: { id: true },
          }))
        )
          return "This party is unavailable in this business.";
        if (!access.owner) {
          if (partyId && !(await partyInBusiness(tx, business.id, partyId)))
            return "This party is unavailable in this business.";
          for (const line of draft.lines)
            if (
              line.catalogItemId &&
              !(await itemInBusiness(tx, business.id, line.catalogItemId))
            )
              return "This item is unavailable in this business.";
        }
        if (draft.lines.some((line) => line.catalogItemId)) {
          const tracked = draft.lines.filter((line) => line.catalogItemId);
          const prior = previousDraft?.lines ?? [];
          const items = await tx.catalogItem.findMany({
            where: {
              userId: business.ownerId,
              OR: [{ teamBusinessId: business.id }, { teamBusinessId: null }],
              id: { in: tracked.map((line) => line.catalogItemId!) },
            },
            select: { id: true, unit: true },
          });
          const units = new Map(items.map((item) => [item.id, item.unit]));
          if (
            tracked.some(
              (line) =>
                !units.has(line.catalogItemId!) ||
                (status === "saved" &&
                  (!invoiceQuantity(line.quantity) ||
                    (units.get(line.catalogItemId!) !== line.unit &&
                      !prior.some(
                        (old) =>
                          old.id === line.id &&
                          old.catalogItemId === line.catalogItemId &&
                          old.unit === line.unit,
                      )))),
            )
          ) {
            return "Use the saved Item Master unit for linked items.";
          }
        }
        if (
          status === "draft" &&
          !existing &&
          access.limits.active_drafts != null &&
          (await tx.builtInvoice.count({
            where: { businessId: business.id, status: "draft" },
          })) >= access.limits.active_drafts
        )
          return "Your plan draft limit has been reached.";
        if (
          status === "saved" &&
          existing?.status !== "saved" &&
          !(await consumeMonthly(tx, business.id, access, "monthly_invoices"))
        )
          return "Your monthly invoice limit has been reached.";
        if (existing) await tx.builtInvoice.update({ where: { id }, data });
        else await tx.builtInvoice.create({ data: { id, ...data } });
        const legacyWithoutStockDate =
          editSaved &&
          Boolean(previousDraft?.trackStock) &&
          !previousDraft?.stockDate &&
          !draft.stockDate;
        const movements =
          status === "saved" && (draft.trackStock || previousDraft?.trackStock)
            ? await postInvoiceStock(
                tx,
                business,
                id,
                draft,
                legacyWithoutStockDate,
              )
            : undefined;
        const receipt = await createInitialReceipt(
          tx,
          business.id,
          id,
          payment,
        );
        let preferences: InvoicePreferences | undefined;
        if (
          !editSaved &&
          status === "saved" &&
          generatedSequence !== undefined &&
          Number.isSafeInteger(generatedSequence)
        ) {
          const currentBusiness = await tx.business.findUniqueOrThrow({
            where: { id: business.id },
            select: { invoicePreferences: true },
          });
          const current = readInvoicePreferences(
            currentBusiness.invoicePreferences,
          );
          const numberingKey = invoiceNumberingKey(draft.type);
          const numbering = current[numberingKey];
          if (
            numbering.autoIncrement &&
            generatedSequence >= numbering.nextNumber &&
            generatedSequence < Number.MAX_SAFE_INTEGER &&
            configuredInvoiceNumber(
              numbering,
              draft.type,
              generatedSequence,
            ).toUpperCase() === data.finalNumber
          ) {
            preferences = {
              ...current,
              [numberingKey]: {
                ...numbering,
                nextNumber: generatedSequence + 1,
              },
            };
            await tx.business.update({
              where: { id: business.id },
              data: { invoicePreferences: preferences },
            });
          }
        }
        return { receipt, draft, movements, preferences };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (error instanceof InventoryError) return error.message;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return "The invoice number is already in use. Check the invoice list.";
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return "The invoice or its payments changed while saving. Try again.";
    return "Could not save the invoice. Try again.";
  }
}

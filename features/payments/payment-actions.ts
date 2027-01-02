"use server";

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { todayInIndia, validDate } from "@/lib/period";
import {
  cachedReceiptSelect,
  invoiceCustomerKey,
  toCachedReceipt,
  type Receipt,
} from "./receivables";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";
import { validatePaymentAccount } from "./accounts/store";
import {
  sessionAccess,
  accessFor,
  permits,
} from "@/features/business-team/access";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function recordReceipt(input: {
  id: string;
  businessId: string;
  accountId?: string;
  date: string;
  reference: string;
  received: bigint;
  allocations: { invoiceId: string; amount: bigint }[];
}): Promise<string | Receipt> {
  const context = await sessionAccess(
    input.businessId,
    "payments.allocation.create",
  );
  if (!context) return "Business unavailable or payment permission missing.";
  const { business, actorId } = context;
  const { id, date, received, allocations } = input;
  const accountId = input.accountId || null;
  const reference = input.reference.trim();
  if (
    !uuid.test(id) ||
    !validDate(date) ||
    date > todayInIndia() ||
    reference.length > 120
  )
    return "Enter a valid receipt date and reference.";
  if (
    typeof received !== "bigint" ||
    received <= 0n ||
    !allocations.length ||
    allocations.some(
      ({ amount }) => typeof amount !== "bigint" || amount <= 0n,
    ) ||
    allocations.reduce((sum, { amount }) => sum + amount, 0n) !== received
  )
    return "Allocate the full payment amount.";
  const ids = allocations.map(({ invoiceId }) => invoiceId);
  if (new Set(ids).size !== ids.length)
    return "Allocate each invoice only once.";

  const checkRecordedReceipt = (
    previous: Parameters<typeof toCachedReceipt>[0],
  ) => {
    const sameReceipt =
      previous.businessId === business.id &&
      previous.accountId === accountId &&
      previous.receivedOn === date &&
      previous.reference === reference &&
      previous.allocations.length === allocations.length &&
      allocations.every(({ invoiceId, amount }) =>
        previous.allocations.some(
          (line) => line.invoiceId === invoiceId && line.amountMinor === amount,
        ),
      );
    return sameReceipt
      ? toCachedReceipt(previous)
      : "This receipt was already recorded with different details. Refresh and check payment history.";
  };

  try {
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(business.id, actorId, tx);
        if (!fresh || !permits(fresh.access, "payments.allocation.create"))
          return "Business unavailable.";
        const previous = await tx.paymentReceipt.findUnique({
          where: { id },
          select: cachedReceiptSelect,
        });
        const invoices = await tx.builtInvoice.findMany({
          where: { id: { in: ids }, businessId: business.id, status: "saved" },
          include: { allocations: { select: { amountMinor: true } } },
        });
        if (invoices.length !== ids.length)
          return "An invoice is no longer available.";
        const keys = new Set<string>();
        const byId = new Map(
          allocations.map(({ invoiceId, amount }) => [invoiceId, amount]),
        );
        for (const invoice of invoices) {
          const draft = invoice.document as InvoiceDraft;
          if (
            !permits(
              fresh.access,
              draft.type === "SALE"
                ? "sales.invoice.view"
                : "purchase.invoice.view",
            )
          )
            return "An invoice is no longer available.";
          if (
            !permits(
              fresh.access,
              draft.type === "SALE"
                ? "payments.receive.create"
                : "payments.pay.create",
            )
          )
            return "You cannot record this payment direction.";
          keys.add(
            JSON.stringify([
              draft.type,
              invoiceCustomerKey(draft.client, invoice.id),
              draft.format?.currency ?? "INR",
            ]),
          );
          const paid = invoice.allocations.reduce(
            (sum, allocation) => sum + allocation.amountMinor,
            0n,
          );
          if (!previous && byId.get(invoice.id)! > invoice.totalMinor - paid)
            return "A payment exceeds an invoice balance. Refresh the balances and try again.";
        }
        if (keys.size > 1)
          return "Choose invoices of the same type, party, and currency.";
        if (previous) return checkRecordedReceipt(previous);
        const currency =
          (invoices[0].document as InvoiceDraft).format?.currency ?? "INR";
        const issue = await validatePaymentAccount(
          tx,
          fresh.access,
          business.id,
          accountId,
          currency,
        );
        if (issue) return issue;
        const receipt = await tx.paymentReceipt.create({
          data: {
            id,
            businessId: business.id,
            accountId,
            receivedOn: date,
            reference,
            allocations: {
              create: allocations.map(({ invoiceId, amount }) => ({
                invoiceId,
                amountMinor: amount,
              })),
            },
          },
          select: cachedReceiptSelect,
        });
        return toCachedReceipt(receipt);
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2002")
    ) {
      // An identical submission may have committed while this transaction was running.
      const previous = await db.paymentReceipt
        .findUnique({
          where: { id, businessId: business.id },
          select: cachedReceiptSelect,
        })
        .catch(() => null);
      if (previous) return checkRecordedReceipt(previous);
      if (error.code === "P2034")
        return "Balances changed while saving. Refresh and review the allocation.";
    }
    return "Could not record the receipt. Try again.";
  }
}

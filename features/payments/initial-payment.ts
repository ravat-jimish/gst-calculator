import { decimalToHundredths } from "@/lib/gst";
import { todayInIndia, validDate } from "@/lib/period";
import type { Prisma } from "@/generated/prisma/client";
import { cachedReceiptSelect, toCachedReceipt } from "./receivables";

export type InitialPayment = {
  status: string;
  amount: string;
  date: string;
  accountId: string;
};

export function initialPaymentDetails(input: InitialPayment, total: bigint) {
  if (input.status === "unpaid") return null;
  if (input.status !== "paid" && input.status !== "partial")
    return "Choose a payment status.";
  if (!validDate(input.date) || input.date > todayInIndia())
    return "Enter the date the payment was made.";
  const amount =
    input.status === "paid" ? total : decimalToHundredths(input.amount);
  if (
    amount === null ||
    amount <= 0n ||
    (input.status === "partial" && amount >= total)
  ) {
    return "Enter a partial payment greater than zero and less than the invoice total.";
  }
  return { date: input.date, amount, accountId: input.accountId || null };
}

export async function createInitialReceipt(
  tx: Prisma.TransactionClient,
  businessId: string,
  invoiceId: string,
  payment: { date: string; amount: bigint; accountId: string | null } | null,
) {
  if (!payment) return;
  const receipt = await tx.paymentReceipt.create({
    data: {
      id: `initial:${invoiceId}`,
      businessId,
      accountId: payment.accountId,
      receivedOn: payment.date,
      reference: "",
      allocations: { create: { invoiceId, amountMinor: payment.amount } },
    },
    select: cachedReceiptSelect,
  });
  return toCachedReceipt(receipt);
}

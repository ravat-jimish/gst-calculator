import type { Prisma } from "@/generated/prisma/client";
import {
  invoicePermission,
  permits,
  type BusinessAccess,
} from "@/features/business-team/permissions";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";
import { accountSelect, type AccountBook, type Movement } from "./model";
import { missingDetails } from "./details";

const transferSelect = {
  id: true,
  amountMinor: true,
  date: true,
  createdAt: true,
  reference: true,
} as const;

export async function validatePaymentAccount(
  tx: Prisma.TransactionClient,
  access: BusinessAccess,
  businessId: string,
  accountId: string | null | undefined,
  currency: string,
) {
  if (!accountId) {
    if (!permits(access, "payments.accounts.view")) return null;
    const available = await tx.paymentAccount.findFirst({
      where: { businessId, currency, archived: false },
      select: { id: true },
    });
    return available ? "Select the account for this payment." : null;
  }
  if (
    typeof accountId !== "string" ||
    !permits(access, "payments.accounts.view")
  )
    return "You cannot use this payment account.";
  const account = await tx.paymentAccount.findFirst({
    where: { id: accountId, businessId, currency, archived: false },
    select: { id: true },
  });
  return account
    ? null
    : "Choose an active account for this business and currency.";
}

export async function readAccountBooks(
  tx: Prisma.TransactionClient,
  businessId: string,
  access: BusinessAccess,
  accountId?: string,
): Promise<AccountBook[]> {
  if (!permits(access, "payments.accounts.view")) return [];
  const accounts = await tx.paymentAccount.findMany({
    where: { businessId, id: accountId },
    orderBy: [{ archived: "asc" }, { name: "asc" }],
    select: {
      ...accountSelect,
      details: true,
      outgoing: {
        select: { ...transferSelect, destination: { select: { name: true } } },
      },
      incoming: {
        select: { ...transferSelect, source: { select: { name: true } } },
      },
      entries: {
        select: {
          id: true,
          date: true,
          createdAt: true,
          updatedAt: true,
          amountMinor: true,
          description: true,
          reference: true,
          direction: true,
        },
      },
      receipts: {
        select: {
          id: true,
          receivedOn: true,
          createdAt: true,
          reference: true,
          allocations: {
            select: {
              amountMinor: true,
              invoice: { select: { document: true } },
            },
          },
        },
      },
    },
  });
  return accounts.map(
    ({ entries, receipts, outgoing, incoming, details, ...account }) => {
      const movements: Movement[] = entries.map(
        ({ direction, amountMinor, ...entry }) => ({
          ...entry,
          manual: true,
          amount: direction === "CREDIT" ? amountMinor : -amountMinor,
        }),
      );
      for (const { amountMinor, destination, ...transfer } of outgoing) {
        movements.push({
          ...transfer,
          amount: -amountMinor,
          manual: false,
          description: "Transfer to " + destination.name,
        });
      }
      for (const { amountMinor, source, ...transfer } of incoming) {
        movements.push({
          ...transfer,
          amount: amountMinor,
          manual: false,
          description: "Transfer from " + source.name,
        });
      }
      for (const receipt of receipts) {
        const first = receipt.allocations[0]?.invoice.document as
          InvoiceDraft | undefined;
        if (!first) continue;
        const incoming = first.type === "SALE";
        const visible = permits(access, invoicePermission(first.type, "view"));
        const numbers = visible
          ? receipt.allocations
              .map((a) => (a.invoice.document as InvoiceDraft).number)
              .join(", ")
          : "";
        const total = receipt.allocations.reduce(
          (sum, a) => sum + a.amountMinor,
          0n,
        );
        movements.push({
          id: receipt.id,
          date: receipt.receivedOn,
          createdAt: receipt.createdAt,
          manual: false,
          amount: incoming ? total : -total,
          reference: receipt.reference,
          description:
            (incoming ? "Sale" : "Purchase") + (numbers ? " · " + numbers : ""),
        });
      }
      movements.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          +a.createdAt - +b.createdAt ||
          a.id.localeCompare(b.id),
      );
      const values = (details ?? {}) as Record<string, string>;
      const editable = permits(access, "payments.accounts.edit");
      const qr =
        account.kind === "UPI" &&
        account.currency === "INR" &&
        !account.archived &&
        permits(access, "payments.accounts.qr.print");
      return {
        ...account,
        movements,
        missing: missingDetails(account.kind, values),
        ...(editable && { details: values }),
        ...(qr && values.upiId && { upiId: values.upiId }),
      };
    },
  );
}

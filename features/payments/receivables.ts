import type {
  InvoiceDraft,
  InvoiceFormat,
} from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { calculateInvoice } from "@/features/invoices/domain/invoice";

export function invoiceCustomerKey(
  client: InvoiceDraft["client"],
  invoiceId: string,
) {
  const normalize = (value: string) =>
    value.trim().replace(/\s+/g, " ").toUpperCase();
  if (client.gstin.trim()) return `gstin:${normalize(client.gstin)}`;
  if (client.customerId) return `customer:${client.customerId}`;
  if (client.supplierId) return `supplier:${client.supplierId}`;
  if (!client.name.trim()) return `invoice:${invoiceId}`;
  return JSON.stringify([normalize(client.name), normalize(client.address)]);
}

export function invoicePaymentEditError(
  id: string,
  previous: InvoiceDraft,
  next: InvoiceDraft,
  paid: bigint,
  total: bigint,
) {
  if (total < paid)
    return "The invoice total cannot be lower than payments already recorded.";
  if (
    paid > 0n &&
    (previous.type !== next.type ||
      (previous.format?.currency ?? "INR") !==
        (next.format?.currency ?? "INR") ||
      invoiceCustomerKey(previous.client, id) !==
        invoiceCustomerKey(next.client, id))
  ) {
    return "The invoice type, currency, and customer or supplier must match the recorded payments.";
  }
  return null;
}

export type Receivable = {
  id: string;
  type: InvoiceDraft["type"];
  number: string;
  date: string;
  dueDate?: string;
  customer: string;
  customerKey: string;
  format?: InvoiceFormat;
  total: bigint;
  paid: bigint;
};

export type Receipt = {
  id: string;
  accountId?: string | null;
  businessId: string;
  createdAt: Date;
  date: string;
  reference: string;
  allocations: { invoiceId: string; amount: bigint }[];
};

export type Receivables = { invoices: Receivable[]; receipts: Receipt[] };

export const cachedReceiptSelect = {
  id: true,
  accountId: true,
  businessId: true,
  createdAt: true,
  receivedOn: true,
  reference: true,
  allocations: {
    select: { invoiceId: true, amountMinor: true },
    orderBy: { invoiceId: "asc" },
  },
} as const;

export function toCachedReceipt({
  receivedOn,
  allocations,
  ...receipt
}: Omit<Receipt, "date" | "allocations"> & {
  receivedOn: string;
  allocations: { invoiceId: string; amountMinor: bigint }[];
}): Receipt {
  return {
    ...receipt,
    date: receivedOn,
    allocations: allocations.map(({ invoiceId, amountMinor }) => ({
      invoiceId,
      amount: amountMinor,
    })),
  };
}

export function buildReceivables(
  records: readonly InvoiceRecord[],
  businessReceipts: Iterable<Receipt>,
  businessId?: string,
): Receivables {
  const receipts = [...businessReceipts].sort(
    (a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id),
  );
  const paid = new Map<string, bigint>();
  for (const receipt of receipts) {
    for (const { invoiceId, amount } of receipt.allocations)
      paid.set(invoiceId, (paid.get(invoiceId) ?? 0n) + amount);
  }
  const invoices = records
    .filter(
      (record) => record.businessId === businessId && record.status === "saved",
    )
    .map(({ id, draft, ledgerSource }) => ({
      id,
      type: draft.type,
      number: draft.number,
      date: draft.date,
      dueDate: draft.dueDate,
      customer: draft.client.name || "Unspecified party",
      customerKey: invoiceCustomerKey(draft.client, id),
      format: draft.format,
      total: ledgerSource?.total ?? calculateInvoice(draft).total,
      paid: paid.get(id) ?? 0n,
    }));
  return { invoices, receipts };
}
